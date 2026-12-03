import { describe, expect, it } from "vitest";
import {
  attachGlbImportManifestMetadata,
  buildDataConnectionReferenceModel,
  buildSaveNodeDeviceBindingCommand,
  createEditor,
  createGlbImportManifest,
  findBoundNodeIdsByDevice,
  getNodeDeviceBinding,
  listNodeDeviceBindings,
  type SceneImportedGlbNode
} from "../index";

describe("data source reference locations and host binding lookups", () => {
  it("looks up individual, listed, and reverse-indexed bindings across object and imported nodes", () => {
    const editor = createEditor();
    createStandardConnection(editor, "connection-a", "Plant API");
    createStandardConnection(editor, "connection-b", "HVAC API");
    const importedA = importObjectWithChild(editor, "object-a", "Pump A", "Impeller A");
    const importedB = importObjectWithChild(editor, "object-b", "Pump B", "Valve B");

    saveBinding(editor, "object-b", "connection-a", "pump-01");
    saveBinding(editor, importedA.id, "connection-a", "pump-01");
    saveBinding(editor, "object-a", "connection-b", "ahu-02");

    const snapshot = editor.getSnapshot();
    expect(getNodeDeviceBinding(snapshot, "object-b")).toEqual({
      nodeId: "object-b",
      connectionId: "connection-a",
      deviceId: "pump-01"
    });
    expect(getNodeDeviceBinding(snapshot, importedA.id)).toEqual({
      nodeId: importedA.id,
      connectionId: "connection-a",
      deviceId: "pump-01"
    });
    expect(getNodeDeviceBinding(snapshot, importedB.id)).toBeNull();

    expect(listNodeDeviceBindings(snapshot)).toEqual([
      { nodeId: importedA.id, connectionId: "connection-a", deviceId: "pump-01" },
      { nodeId: "object-a", connectionId: "connection-b", deviceId: "ahu-02" },
      { nodeId: "object-b", connectionId: "connection-a", deviceId: "pump-01" }
    ].sort((left, right) => left.nodeId.localeCompare(right.nodeId)));

    expect(findBoundNodeIdsByDevice(snapshot, "connection-a", "pump-01")).toEqual(
      [importedA.id, "object-b"].sort((left, right) => left.localeCompare(right))
    );
    expect(findBoundNodeIdsByDevice(snapshot, "connection-b", "ahu-02")).toEqual(["object-a"]);
    expect(findBoundNodeIdsByDevice(snapshot, "connection-a", "missing-device")).toEqual([]);
    editor.dispose();
  });

  it("locates bound object nodes, bound imported child nodes, and data display cards for a connection", () => {
    const editor = createEditor();
    createStandardConnection(editor, "connection-a", "Plant API");
    const importedA = importObjectWithChild(editor, "object-a", "Pump A", "Impeller A");
    saveBinding(editor, "object-a", "connection-a", "pump-01");
    saveBinding(editor, importedA.id, "connection-a", "impeller-01");
    expect(editor.dispatch({
      type: "create-data-display",
      nodeId: "card-temp",
      name: "Pump A · Temperature",
      source: { connectionId: "connection-a", deviceId: "pump-01", fieldKey: "temperature" }
    }).ok).toBe(true);

    const model = buildDataConnectionReferenceModel(editor.getSnapshot(), "connection-a");

    expect(model).toEqual({
      connectionId: "connection-a",
      bindings: [
        {
          nodeId: importedA.id,
          nodeName: importedA.name,
          nodeKind: "imported",
          ownerObjectId: "object-a",
          connectionId: "connection-a",
          deviceId: "impeller-01"
        },
        {
          nodeId: "object-a",
          nodeName: "Pump A",
          nodeKind: "object",
          connectionId: "connection-a",
          deviceId: "pump-01"
        }
      ].sort((left, right) => left.nodeId.localeCompare(right.nodeId)),
      dataDisplays: [
        {
          nodeId: "card-temp",
          name: "Pump A · Temperature",
          deviceId: "pump-01",
          fieldKey: "temperature"
        }
      ]
    });
    editor.dispose();
  });

  it("returns empty reference models and lookup results for unknown identifiers", () => {
    const editor = createEditor();
    const snapshot = editor.getSnapshot();

    expect(getNodeDeviceBinding(snapshot, "node-missing")).toBeNull();
    expect(listNodeDeviceBindings(snapshot)).toEqual([]);
    expect(findBoundNodeIdsByDevice(snapshot, "connection-missing", "pump-01")).toEqual([]);
    expect(buildDataConnectionReferenceModel(snapshot, "connection-missing")).toEqual({
      connectionId: "connection-missing",
      bindings: [],
      dataDisplays: []
    });
    editor.dispose();
  });
});

function createStandardConnection(
  editor: ReturnType<typeof createEditor>,
  id: string,
  name: string
): void {
  const result = editor.dispatch({
    type: "create-data-connection",
    connection: {
      id,
      name,
      baseUrl: `https://${id}.example.test/v1`,
      auth: { kind: "none" },
      headers: {},
      timeoutMs: 10_000,
      deviceEndpoints: {
        deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
        deviceRealtime: { method: "GET", readOnly: true, path: "/devices/realtime", parameters: [] }
      }
    }
  });
  if (!result.ok) throw new Error(result.error);
}

function importObjectWithChild(
  editor: ReturnType<typeof createEditor>,
  objectId: string,
  objectName: string,
  importedName: string
): SceneImportedGlbNode {
  const manifest = createGlbImportManifest({
    gltf: {
      parser: {
        json: {
          nodes: [{ name: importedName, mesh: 0 }],
          meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
          materials: [{ name: "Metal" }]
        }
      }
    }
  });
  const imported = editor.dispatch({
    type: "import-glb",
    objectId,
    name: objectName,
    asset: {
      id: `asset-${objectId}`,
      metadata: attachGlbImportManifestMetadata(undefined, manifest)
    },
    expandImportedTargets: true
  });
  if (!imported.ok) throw new Error(imported.error);

  const node = Object.values(editor.getSnapshot().nodes).find((candidate): candidate is SceneImportedGlbNode =>
    candidate.kind === "imported" &&
    candidate.ownerObjectId === objectId &&
    candidate.importKey.includes("/node:nodes/")
  );
  if (!node) throw new Error(`Expected imported child node under ${objectId}.`);
  return node;
}

function saveBinding(
  editor: ReturnType<typeof createEditor>,
  nodeId: string,
  connectionId: string,
  deviceId: string
): void {
  const built = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
    nodeId,
    connectionId,
    deviceId
  });
  if (!built.ok) throw new Error(built.problems.map((problem) => problem.message).join("\n"));
  const dispatched = editor.dispatch(built.command);
  if (!dispatched.ok) throw new Error(dispatched.error);
}
