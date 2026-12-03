import { describe, expect, it } from "vitest";
import {
  attachGlbImportManifestMetadata,
  buildDeleteNodeDeviceBindingCommand,
  buildSaveNodeDeviceBindingCommand,
  createEditor,
  createGlbImportManifest,
  isBindableDeviceNode,
  validateNodeDeviceBindingInput,
  type NodeDeviceBindingInput,
  type SceneImportedGlbNode
} from "../index";

describe("v11 node device bindings", () => {
  it("binds a top-level GLB object node with only nodeId, connectionId, and deviceId and supports atomic undo/redo", () => {
    const editor = createBoundSceneEditor();
    const undoBefore = editor.getHistoryState().undoCount;

    const built = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
      nodeId: "object-a",
      connectionId: "connection-a",
      deviceId: "pump-01"
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.command).toEqual({
      type: "set-node-device-binding",
      binding: {
        nodeId: "object-a",
        connectionId: "connection-a",
        deviceId: "pump-01"
      }
    });

    const applied = editor.dispatch(built.command);
    expect(applied.ok).toBe(true);
    expect(editor.getHistoryState().undoCount).toBe(undoBefore + 1);
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "connection-a",
      deviceId: "pump-01"
    });
    expect(Object.keys(editor.getSnapshot().dataSources.bindings["object-a"]!).sort()).toEqual([
      "connectionId",
      "deviceId",
      "nodeId"
    ]);

    expect(editor.undo().ok).toBe(true);
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toBeUndefined();

    expect(editor.redo().ok).toBe(true);
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "connection-a",
      deviceId: "pump-01"
    });
    editor.dispose();
  });

  it("binds a GLB internal child (imported) node directly and supports atomic undo/redo", () => {
    const editor = createBoundSceneEditor();
    const importedNode = findImportedNode(editor);
    expect(isBindableDeviceNode(editor.getSnapshot().nodes["object-a"])).toBe(true);
    expect(isBindableDeviceNode(importedNode)).toBe(true);

    const built = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
      nodeId: importedNode.id,
      connectionId: "connection-a",
      deviceId: "valve-07"
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;

    const undoBefore = editor.getHistoryState().undoCount;
    expect(editor.dispatch(built.command).ok).toBe(true);
    expect(editor.getHistoryState().undoCount).toBe(undoBefore + 1);
    expect(editor.getSnapshot().dataSources.bindings[importedNode.id]).toEqual({
      nodeId: importedNode.id,
      connectionId: "connection-a",
      deviceId: "valve-07"
    });

    editor.undo();
    expect(editor.getSnapshot().dataSources.bindings[importedNode.id]).toBeUndefined();
    editor.redo();
    expect(editor.getSnapshot().dataSources.bindings[importedNode.id]).toEqual({
      nodeId: importedNode.id,
      connectionId: "connection-a",
      deviceId: "valve-07"
    });
    editor.dispose();
  });

  it("replaces an existing node binding atomically and allows the same device on multiple nodes", () => {
    const editor = createBoundSceneEditor();
    const importedNode = findImportedNode(editor);

    saveBinding(editor, { nodeId: "object-a", connectionId: "connection-a", deviceId: "pump-01" });
    saveBinding(editor, { nodeId: importedNode.id, connectionId: "connection-a", deviceId: "pump-01" });
    saveBinding(editor, { nodeId: "object-b", connectionId: "connection-a", deviceId: "pump-01" });

    expect(Object.keys(editor.getSnapshot().dataSources.bindings).sort()).toEqual(
      ["object-a", "object-b", importedNode.id].sort()
    );

    const undoBeforeReplace = editor.getHistoryState().undoCount;
    saveBinding(editor, { nodeId: "object-a", connectionId: "connection-b", deviceId: "pump-99" });
    expect(editor.getHistoryState().undoCount).toBe(undoBeforeReplace + 1);
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "connection-b",
      deviceId: "pump-99"
    });

    editor.undo();
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "connection-a",
      deviceId: "pump-01"
    });
    editor.dispose();
  });

  it("deletes a device binding atomically with undo/redo and rejects deleting an unbound node", () => {
    const editor = createBoundSceneEditor();
    const importedNode = findImportedNode(editor);
    saveBinding(editor, { nodeId: importedNode.id, connectionId: "connection-a", deviceId: "valve-07" });

    const missing = buildDeleteNodeDeviceBindingCommand(editor.getSnapshot(), "object-a");
    expect(missing).toMatchObject({
      ok: false,
      problems: [expect.objectContaining({ code: "binding-not-found" })]
    });

    const remove = buildDeleteNodeDeviceBindingCommand(editor.getSnapshot(), importedNode.id);
    expect(remove.ok).toBe(true);
    if (!remove.ok) return;

    const undoBefore = editor.getHistoryState().undoCount;
    expect(editor.dispatch(remove.command).ok).toBe(true);
    expect(editor.getHistoryState().undoCount).toBe(undoBefore + 1);
    expect(editor.getSnapshot().dataSources.bindings[importedNode.id]).toBeUndefined();

    editor.undo();
    expect(editor.getSnapshot().dataSources.bindings[importedNode.id]).toEqual({
      nodeId: importedNode.id,
      connectionId: "connection-a",
      deviceId: "valve-07"
    });
    editor.redo();
    expect(editor.getSnapshot().dataSources.bindings[importedNode.id]).toBeUndefined();
    editor.dispose();
  });

  it("rejects non-model nodes (group, light, camera, data-display) and missing nodes", () => {
    const editor = createBoundSceneEditor();
    expect(editor.dispatch({ type: "create-group", nodeId: "group-a", name: "Group A" }).ok).toBe(true);
    expect(editor.dispatch({ type: "add-light", light: { kind: "point", id: "light-a", name: "Point" } }).ok).toBe(true);
    expect(editor.dispatch({
      type: "create-camera-view",
      view: {
        id: "camera-a",
        name: "View A",
        projection: { kind: "perspective", fov: 50 },
        position: [1, 2, 3],
        target: [0, 0, 0],
        near: 0.1,
        far: 100
      }
    }).ok).toBe(true);
    expect(editor.dispatch({
      type: "create-data-display",
      nodeId: "card-a",
      name: "Card A",
      source: { connectionId: "connection-a", deviceId: "pump-01", fieldKey: "temperature" }
    }).ok).toBe(true);

    const snapshot = editor.getSnapshot();
    for (const [nodeId, expectedKind] of [
      ["group-a", "group"],
      ["light-a", "light"],
      ["camera-a", "camera"],
      ["card-a", "data-display"]
    ] as const) {
      expect(isBindableDeviceNode(snapshot.nodes[nodeId])).toBe(false);
      const result = buildSaveNodeDeviceBindingCommand(snapshot, {
        nodeId,
        connectionId: "connection-a",
        deviceId: "pump-01"
      });
      expect(result).toMatchObject({
        ok: false,
        problems: [expect.objectContaining({
          field: "node",
          code: "target-unsupported",
          targetKind: expectedKind
        })]
      });
      expect(editor.dispatch({
        type: "set-node-device-binding",
        binding: { nodeId, connectionId: "connection-a", deviceId: "pump-01" }
      }).ok).toBe(false);
    }

    expect(buildSaveNodeDeviceBindingCommand(snapshot, {
      nodeId: "node-missing",
      connectionId: "connection-a",
      deviceId: "pump-01"
    })).toMatchObject({
      ok: false,
      problems: [expect.objectContaining({ field: "node", code: "target-not-found" })]
    });
    editor.dispose();
  });

  it("rejects missing connections, connections without both standard device endpoints, and invalid device IDs", () => {
    const editor = createBoundSceneEditor();
    expect(editor.dispatch({
      type: "create-data-connection",
      connection: {
        id: "connection-incomplete",
        name: "Incomplete API",
        baseUrl: "https://incomplete.example.test",
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 10_000,
        deviceEndpoints: {
          deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] }
        }
      }
    }).ok).toBe(true);

    expect(validateNodeDeviceBindingInput(editor.getSnapshot(), {
      nodeId: "object-a",
      connectionId: "connection-missing",
      deviceId: "pump-01"
    })).toMatchObject({
      ok: false,
      problems: [expect.objectContaining({ field: "connection", code: "connection-not-found" })]
    });

    expect(validateNodeDeviceBindingInput(editor.getSnapshot(), {
      nodeId: "object-a",
      connectionId: "connection-incomplete",
      deviceId: "pump-01"
    })).toMatchObject({
      ok: false,
      problems: [expect.objectContaining({ field: "connection", code: "connection-endpoints-incomplete" })]
    });

    for (const invalidDeviceId of ["", "   ", "pump\n01", "pump\u00001"]) {
      expect(validateNodeDeviceBindingInput(editor.getSnapshot(), {
        nodeId: "object-a",
        connectionId: "connection-a",
        deviceId: invalidDeviceId
      })).toMatchObject({
        ok: false,
        problems: [expect.objectContaining({ field: "device", code: "device-required" })]
      });
    }

    // Extra metadata fields must never leak into the normalized persisted binding.
    const extraInput = {
      nodeId: "object-a",
      connectionId: "connection-a",
      deviceId: " pump-01 ",
      deviceName: "Pump 1",
      properties: [{ key: "temp" }]
    } as unknown as NodeDeviceBindingInput;
    const normalized = validateNodeDeviceBindingInput(editor.getSnapshot(), extraInput);
    expect(normalized).toEqual({
      ok: true,
      problems: [],
      value: {
        nodeId: "object-a",
        connectionId: "connection-a",
        deviceId: "pump-01"
      }
    });
    editor.dispose();
  });
});

function createBoundSceneEditor() {
  const editor = createEditor();
  const manifest = createGlbImportManifest({
    gltf: {
      parser: {
        json: {
          nodes: [{ name: "Valve", mesh: 0 }],
          meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
          materials: [{ name: "Steel" }]
        }
      }
    }
  });
  for (const [id, name] of [["connection-a", "Plant API"], ["connection-b", "Line API"]] as const) {
    const result = editor.dispatch({
      type: "create-data-connection",
      connection: {
        id,
        name,
        baseUrl: `https://${id}.example.test`,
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
  const imported = editor.dispatch({
    type: "import-glb",
    objectId: "object-a",
    name: "Pump Unit",
    asset: {
      id: "asset-a",
      metadata: attachGlbImportManifestMetadata(undefined, manifest)
    },
    expandImportedTargets: true
  });
  if (!imported.ok) throw new Error(imported.error);
  const second = editor.dispatch({
    type: "import-glb",
    objectId: "object-b",
    name: "Standby Pump",
    asset: { id: "asset-b" }
  });
  if (!second.ok) throw new Error(second.error);
  return editor;
}

function findImportedNode(editor: ReturnType<typeof createEditor>): SceneImportedGlbNode {
  const node = Object.values(editor.getSnapshot().nodes).find((candidate): candidate is SceneImportedGlbNode =>
    candidate.kind === "imported" && candidate.source.kind === "node"
  );
  if (!node) throw new Error("Expected imported node.");
  return node;
}

function saveBinding(editor: ReturnType<typeof createEditor>, input: NodeDeviceBindingInput): void {
  const built = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), input);
  if (!built.ok) throw new Error(built.problems.map((problem) => problem.message).join("\n"));
  const applied = editor.dispatch(built.command);
  if (!applied.ok) throw new Error(applied.error);
}
