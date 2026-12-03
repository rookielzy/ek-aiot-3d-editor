import { describe, expect, it } from "vitest";
import {
  attachGlbImportManifestMetadata,
  buildDataConfigProblems,
  buildSaveNodeDeviceBindingCommand,
  buildWorkbenchModel,
  createEditor,
  createGlbImportManifest,
  planGlbImportRemap,
  type SceneImportedGlbNode,
  type SceneSnapshot
} from "../index";

describe("node operations keep v11 device bindings on stable object and imported node identities", () => {
  it("keeps bindings on object and imported child nodes when moving under a group and back", () => {
    const editor = createEditorWithImportedTarget();
    const importedNode = findImportedNode(editor.getSnapshot());
    editor.dispatch({ type: "create-group", nodeId: "group-a" });
    saveBinding(editor, "object-a", "pump-01");
    saveBinding(editor, importedNode.id, "valve-01");

    expect(editor.dispatch({ type: "reparent-node", nodeId: "object-a", parentId: "group-a" }).ok).toBe(true);
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "connection-a",
      deviceId: "pump-01"
    });
    expect(editor.getSnapshot().dataSources.bindings[importedNode.id]).toEqual({
      nodeId: importedNode.id,
      connectionId: "connection-a",
      deviceId: "valve-01"
    });

    expect(editor.dispatch({ type: "reparent-node", nodeId: "object-a", parentId: null }).ok).toBe(true);
    expect(editor.getSnapshot().dataSources.bindings["object-a"]?.deviceId).toBe("pump-01");
    expect(editor.getSnapshot().dataSources.bindings[importedNode.id]?.deviceId).toBe("valve-01");
    editor.dispose();
  });

  it("keeps bindings when objects with bound imported children are grouped and ungrouped", () => {
    const editor = createEditorWithImportedTarget();
    const importedNode = findImportedNode(editor.getSnapshot());
    editor.dispatch({ type: "import-glb", objectId: "object-b", asset: { id: "asset-b" } });
    saveBinding(editor, "object-a", "pump-01");
    saveBinding(editor, importedNode.id, "valve-01");

    const grouped = editor.dispatch({
      type: "group-nodes",
      nodeIds: ["object-a", "object-b"],
      nodeId: "group-a"
    });
    expect(grouped.ok).toBe(true);
    expect(grouped.snapshot.dataSources.bindings["object-a"]?.deviceId).toBe("pump-01");
    expect(grouped.snapshot.dataSources.bindings[importedNode.id]?.deviceId).toBe("valve-01");

    expect(editor.dispatch({ type: "ungroup-nodes", nodeId: "group-a" }).ok).toBe(true);
    expect(editor.getSnapshot().dataSources.bindings["object-a"]?.deviceId).toBe("pump-01");
    expect(editor.getSnapshot().dataSources.bindings[importedNode.id]?.deviceId).toBe("valve-01");
    editor.dispose();
  });

  it("cascades binding deletion across top-level object and imported child nodes and restores all in one undo", () => {
    const editor = createEditorWithImportedTarget();
    const importedNode = findImportedNode(editor.getSnapshot());
    editor.dispatch({ type: "import-glb", objectId: "object-b", parentId: "object-a", asset: { id: "asset-b" } });
    saveBinding(editor, "object-a", "pump-01");
    saveBinding(editor, importedNode.id, "valve-01");
    saveBinding(editor, "object-b", "sensor-02");
    const undoBeforeDelete = editor.getHistoryState().undoCount;

    expect(editor.dispatch({ type: "delete-nodes", nodeIds: ["object-a"] }).ok).toBe(true);
    expect(editor.getSnapshot().dataSources.bindings).toEqual({});
    expect(editor.getHistoryState().undoCount).toBe(undoBeforeDelete + 1);

    expect(editor.undo().ok).toBe(true);
    expect(editor.getSnapshot().dataSources.bindings).toEqual({
      "object-a": { nodeId: "object-a", connectionId: "connection-a", deviceId: "pump-01" },
      [importedNode.id]: { nodeId: importedNode.id, connectionId: "connection-a", deviceId: "valve-01" },
      "object-b": { nodeId: "object-b", connectionId: "connection-a", deviceId: "sensor-02" }
    });
    editor.dispose();
  });

  it("removes a deleted imported child node's binding and restores it on undo", () => {
    const editor = createEditorWithImportedTarget();
    const importedNode = findImportedNode(editor.getSnapshot());
    saveBinding(editor, "object-a", "pump-01");
    saveBinding(editor, importedNode.id, "valve-01");

    expect(editor.dispatch({ type: "delete-nodes", nodeIds: [importedNode.id] }).ok).toBe(true);
    expect(editor.getSnapshot().dataSources.bindings["object-a"]?.deviceId).toBe("pump-01");
    expect(editor.getSnapshot().dataSources.bindings[importedNode.id]).toBeUndefined();

    expect(editor.undo().ok).toBe(true);
    expect(editor.getSnapshot().dataSources.bindings[importedNode.id]).toEqual({
      nodeId: importedNode.id,
      connectionId: "connection-a",
      deviceId: "valve-01"
    });
    editor.dispose();
  });

  it("prunes bindings on removed imported targets when recreating imported targets with replaceExisting", () => {
    const editor = createEditorWithImportedTarget();
    const importedNode = findImportedNode(editor.getSnapshot());
    saveBinding(editor, "object-a", "pump-01");
    saveBinding(editor, importedNode.id, "valve-01");

    const replaced = editor.dispatch({
      type: "create-imported-glb-targets",
      ownerObjectId: "object-a",
      replaceExisting: true,
      manifest: createPanelManifest("Replacement Panel")
    });

    expect(replaced.ok).toBe(true);
    expect(replaced.snapshot.dataSources.bindings["object-a"]?.deviceId).toBe("pump-01");
    expect(replaced.snapshot.dataSources.bindings[importedNode.id]).toBeUndefined();
    editor.dispose();
  });

  it("preserves matched object and imported child bindings through a rename-only GLB reimport", () => {
    const editor = createEditorWithImportedTarget();
    const importedNodes = findImportedNodes(editor.getSnapshot());
    const importedNode = findImportedNode(editor.getSnapshot());
    saveBinding(editor, "object-a", "pump-01");
    saveBinding(editor, importedNode.id, "valve-01");

    const renamed = createPanelManifest("Panel renamed");
    const remap = planGlbImportRemap({
      ownerObjectId: "object-a",
      currentTargets: importedNodes,
      replacementManifest: renamed
    });

    const result = editor.dispatch({
      type: "reimport-glb",
      ownerObjectId: "object-a",
      assetId: "asset-a",
      manifest: renamed,
      remap
    });

    expect(result.error).toBeUndefined();
    expect(result.ok).toBe(true);
    expect(result.snapshot.nodes[importedNode.id]).toMatchObject({
      id: importedNode.id,
      name: "Panel renamed"
    });
    expect(result.snapshot.dataSources.bindings["object-a"]?.deviceId).toBe("pump-01");
    expect(result.snapshot.dataSources.bindings[importedNode.id]).toEqual({
      nodeId: importedNode.id,
      connectionId: "connection-a",
      deviceId: "valve-01"
    });
    expect(buildDataConfigProblems(result.snapshot)).toEqual([]);
    editor.dispose();
  });

  it("retains bindings on unresolved imported child nodes after GLB replacement and emits a non-fatal diagnostic", () => {
    const editor = createEditorWithImportedTarget();
    const importedNodes = findImportedNodes(editor.getSnapshot());
    const meshNode = importedNodes.find((node) => node.importKey.includes("meshes"))!;
    saveBinding(editor, "object-a", "pump-01");
    saveBinding(editor, meshNode.id, "valve-01");

    const replacement = createGlbImportManifest({
      gltf: { parser: { json: { nodes: [{ name: "Preview camera", camera: 0 }], cameras: [{ name: "Camera" }] } } }
    });
    const remap = planGlbImportRemap({
      ownerObjectId: "object-a",
      currentTargets: importedNodes,
      replacementManifest: replacement
    });

    const result = editor.dispatch({
      type: "reimport-glb",
      ownerObjectId: "object-a",
      assetId: "asset-a",
      manifest: replacement,
      remap
    });

    expect(result.error).toBeUndefined();
    expect(result.ok).toBe(true);
    expect(result.snapshot.nodes[meshNode.id]).toMatchObject({
      id: meshNode.id,
      remap: { status: "unresolved" }
    });
    expect(result.snapshot.dataSources.bindings["object-a"]?.deviceId).toBe("pump-01");
    expect(result.snapshot.dataSources.bindings[meshNode.id]).toEqual({
      nodeId: meshNode.id,
      connectionId: "connection-a",
      deviceId: "valve-01"
    });

    const configProblems = buildDataConfigProblems(result.snapshot);
    expect(configProblems).toContainEqual(expect.objectContaining({
      severity: "warning",
      code: "config-binding-target-unresolved",
      source: "data",
      target: expect.objectContaining({
        kind: "imported-target",
        objectId: "object-a",
        nodeId: meshNode.id
      })
    }));

    const workbench = buildWorkbenchModel(result.snapshot);
    expect(workbench.problems.items).toContainEqual(expect.objectContaining({
      code: "config-binding-target-unresolved",
      severity: "warning",
      data: true
    }));
    const ownerRow = workbench.hierarchy.rows.find((row) => row.id === "object-a");
    expect(ownerRow?.problemCount).toBeGreaterThan(0);
    editor.dispose();
  });
});

function createEditorWithImportedTarget() {
  const editor = createEditor();
  const connection = editor.dispatch({
    type: "create-data-connection",
    connection: {
      id: "connection-a",
      name: "Plant API",
      baseUrl: "https://api.example.test/v1",
      auth: { kind: "none" },
      headers: {},
      timeoutMs: 10_000,
      deviceEndpoints: {
        deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
        deviceRealtime: { method: "GET", readOnly: true, path: "/devices/realtime", parameters: [] }
      }
    }
  });
  if (!connection.ok) throw new Error(connection.error);
  const manifest = createPanelManifest("Panel");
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
  return editor;
}

function saveBinding(editor: ReturnType<typeof createEditor>, nodeId: string, deviceId: string): void {
  const built = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
    nodeId,
    connectionId: "connection-a",
    deviceId
  });
  if (!built.ok) throw new Error(built.problems.map((problem) => problem.message).join("\n"));
  const result = editor.dispatch(built.command);
  if (!result.ok) throw new Error(result.error);
}

function createPanelManifest(name: string) {
  return createGlbImportManifest({
    gltf: {
      parser: {
        json: {
          nodes: [{ name, mesh: 0 }],
          meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
          materials: [{ name: "Red" }]
        }
      }
    }
  });
}

function findImportedNodes(snapshot: SceneSnapshot): SceneImportedGlbNode[] {
  return Object.values(snapshot.nodes).filter((node): node is SceneImportedGlbNode =>
    node.kind === "imported" && node.ownerObjectId === "object-a"
  );
}

function findImportedNode(snapshot: SceneSnapshot): SceneImportedGlbNode {
  const node = findImportedNodes(snapshot).find((entry) => entry.importKey.includes("/node:nodes/"));
  if (!node) throw new Error("Expected imported node.");
  return node;
}
