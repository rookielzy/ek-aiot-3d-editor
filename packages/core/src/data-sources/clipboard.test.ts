import { describe, expect, it } from "vitest";
import {
  attachGlbImportManifestMetadata,
  buildDataSourcesWorkspaceModel,
  buildSaveNodeDeviceBindingCommand,
  createClipboardPayload,
  createEditor,
  createGlbImportManifest,
  createNodeClipboardPayload,
  type DataConnection,
  type EditorClipboardPayload,
  type SceneImportedGlbNode
} from "../index";

describe("data source clipboard (v11)", () => {
  it("duplicates a top-level object binding while keeping the original connection and device", () => {
    const editor = createSourceEditor();

    const result = editor.dispatch({
      type: "duplicate-objects",
      objectIds: ["object-a"],
      objectIdMap: { "object-a": "object-copy-a" }
    });

    expect(result.ok).toBe(true);
    expect(result.snapshot.dataSources.bindings["object-copy-a"]).toEqual({
      nodeId: "object-copy-a",
      connectionId: "connection-a",
      deviceId: "pump-01"
    });
    expect(result.snapshot.dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "connection-a",
      deviceId: "pump-01"
    });
    expect(Object.keys(result.snapshot.dataSources.connections)).toEqual(["connection-a"]);

    editor.undo();
    expect(editor.getSnapshot().dataSources.bindings["object-copy-a"]).toBeUndefined();
    editor.redo();
    expect(editor.getSnapshot().dataSources.bindings["object-copy-a"]).toEqual({
      nodeId: "object-copy-a",
      connectionId: "connection-a",
      deviceId: "pump-01"
    });
    editor.dispose();
  });

  it("duplicates a GLB object with bound imported child nodes and remaps both top-level and child bindings", () => {
    const editor = createSourceEditor({ withImportedTargets: true });
    const child = findImportedChildNode(editor, "object-a");
    saveBinding(editor, child.id, "valve-01");

    const duplicated = editor.dispatch({
      type: "duplicate-objects",
      objectIds: ["object-a"],
      objectIdMap: { "object-a": "object-copy-a" }
    });

    expect(duplicated.ok).toBe(true);
    const copiedChild = findImportedChildNode(editor, "object-copy-a");
    expect(copiedChild.id).not.toBe(child.id);
    expect(duplicated.snapshot.dataSources.bindings["object-copy-a"]).toEqual({
      nodeId: "object-copy-a",
      connectionId: "connection-a",
      deviceId: "pump-01"
    });
    expect(duplicated.snapshot.dataSources.bindings[copiedChild.id]).toEqual({
      nodeId: copiedChild.id,
      connectionId: "connection-a",
      deviceId: "valve-01"
    });

    // Undo restores to only original bindings in one step.
    editor.undo();
    expect(editor.getSnapshot().dataSources.bindings["object-copy-a"]).toBeUndefined();
    expect(editor.getSnapshot().dataSources.bindings[copiedChild.id]).toBeUndefined();
    expect(editor.getSnapshot().dataSources.bindings[child.id]?.deviceId).toBe("valve-01");

    // operations.copy(["object-a"]) + operations.paste() also carries imported child bindings.
    const copied = editor.operations.copy(["object-a"]);
    expect(copied?.kind).toBe("ek-aiot-3d-editor-nodes");
    const pasted = editor.operations.paste(copied);
    expect(pasted.ok).toBe(true);
    const pastedRootId = pasted.snapshot.selection.nodeId!;
    const pastedObjectId = pasted.snapshot.nodes[pastedRootId]?.kind === "object"
      ? pasted.snapshot.nodes[pastedRootId].objectId
      : "";
    const pastedChild = findImportedChildNode(editor, pastedObjectId);
    expect(pasted.snapshot.dataSources.bindings[pastedRootId]).toEqual({
      nodeId: pastedRootId,
      connectionId: "connection-a",
      deviceId: "pump-01"
    });
    expect(pasted.snapshot.dataSources.bindings[pastedChild.id]).toEqual({
      nodeId: pastedChild.id,
      connectionId: "connection-a",
      deviceId: "valve-01"
    });
    editor.dispose();
  });

  it("copies bindings for every object in a duplicated subtree", () => {
    const editor = createSourceEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-b", parentId: "object-a", asset: { id: "asset-b" } });
    saveBinding(editor, "object-b", "pump-02");

    const result = editor.dispatch({
      type: "duplicate-objects",
      objectIds: ["object-a"],
      objectIdMap: { "object-a": "object-copy-a", "object-b": "object-copy-b" }
    });

    expect(result.ok).toBe(true);
    expect(Object.keys(result.snapshot.dataSources.bindings).sort()).toEqual([
      "object-a",
      "object-b",
      "object-copy-a",
      "object-copy-b"
    ]);
    expect(result.snapshot.dataSources.bindings["object-copy-b"]).toEqual({
      nodeId: "object-copy-b",
      connectionId: "connection-a",
      deviceId: "pump-02"
    });
    editor.dispose();
  });

  it("copies bindings for nested objects and imported children in node clipboard payloads", () => {
    const editor = createSourceEditor({ withImportedTargets: true });
    const child = findImportedChildNode(editor, "object-a");
    saveBinding(editor, child.id, "valve-01");
    editor.dispatch({ type: "create-group", nodeId: "group-a", name: "Assembly" });
    editor.dispatch({ type: "reparent-node", nodeId: "object-a", parentId: "group-a" });

    const payload = createNodeClipboardPayload(editor.getSnapshot(), ["group-a"]);
    const result = editor.dispatch({
      type: "paste-objects",
      payload,
      objectIdMap: { "object-a": "object-copy-a" }
    });

    expect(payload.version).toBe(3);
    expect(payload.dataSources?.bindings["object-a"]).toBeTruthy();
    expect(payload.dataSources?.bindings[child.id]).toBeTruthy();
    expect(result.ok).toBe(true);
    const copiedChild = findImportedChildNode(editor, "object-copy-a");
    expect(result.snapshot.dataSources.bindings["object-copy-a"]).toEqual({
      nodeId: "object-copy-a",
      connectionId: "connection-a",
      deviceId: "pump-01"
    });
    expect(result.snapshot.dataSources.bindings[copiedChild.id]).toEqual({
      nodeId: copiedChild.id,
      connectionId: "connection-a",
      deviceId: "valve-01"
    });
    editor.dispose();
  });

  it("reuses identical connection definitions across editors whether IDs match or differ", () => {
    const source = createSourceEditor({ withImportedTargets: true });
    const sourceChild = findImportedChildNode(source, "object-a");
    saveBinding(source, sourceChild.id, "valve-01");
    const payload = createNodeClipboardPayload(source.getSnapshot(), ["object-a"]);

    // Case 1: same ID and identical structure (including deviceEndpoints)
    const targetSameId = createSourceEditorWithAssets("connection-a");
    const sameResult = targetSameId.dispatch({
      type: "paste-objects",
      payload,
      objectIdMap: { "object-a": "object-copy-a" }
    });
    expect(sameResult.ok).toBe(true);
    expect(Object.keys(sameResult.snapshot.dataSources.connections)).toEqual(["connection-a"]);
    expect(sameResult.snapshot.dataSources.bindings["object-copy-a"]).toEqual({
      nodeId: "object-copy-a",
      connectionId: "connection-a",
      deviceId: "pump-01"
    });
    const sameChild = findImportedChildNode(targetSameId, "object-copy-a");
    expect(sameResult.snapshot.dataSources.bindings[sameChild.id]).toEqual({
      nodeId: sameChild.id,
      connectionId: "connection-a",
      deviceId: "valve-01"
    });

    // Case 2: different ID in target, but structurally identical connection (URL/auth/headers/timeout/deviceEndpoints)
    const targetDiffId = createSourceEditorWithAssets("connection-target");
    const diffResult = targetDiffId.dispatch({
      type: "paste-objects",
      payload,
      objectIdMap: { "object-a": "object-copy-a" }
    });
    expect(diffResult.ok).toBe(true);
    expect(Object.keys(diffResult.snapshot.dataSources.connections)).toEqual(["connection-target"]);
    expect(diffResult.snapshot.dataSources.bindings["object-copy-a"]).toEqual({
      nodeId: "object-copy-a",
      connectionId: "connection-target",
      deviceId: "pump-01"
    });
    const diffChild = findImportedChildNode(targetDiffId, "object-copy-a");
    expect(diffResult.snapshot.dataSources.bindings[diffChild.id]).toEqual({
      nodeId: diffChild.id,
      connectionId: "connection-target",
      deviceId: "valve-01"
    });

    source.dispose();
    targetSameId.dispose();
    targetDiffId.dispose();
  });

  it("clones conflicting connections when baseUrl or deviceEndpoints differ and rewrites bindings", () => {
    const source = createSourceEditor();
    const payload = createClipboardPayload(source.getSnapshot(), ["object-a"]);

    // Conflict on baseUrl
    const targetUrlConflict = createSourceEditorWithAssets("connection-a", {
      baseUrl: "https://other.example.test/v1"
    });
    const urlResult = targetUrlConflict.dispatch({
      type: "paste-objects",
      payload,
      objectIdMap: { "object-a": "object-copy-a" }
    });
    expect(urlResult.ok).toBe(true);
    expect(urlResult.snapshot.dataSources.connections["connection-a"]?.baseUrl).toBe("https://other.example.test/v1");
    const clonedForUrl = Object.values(urlResult.snapshot.dataSources.connections)
      .find((connection) => connection.id !== "connection-a");
    expect(clonedForUrl).toMatchObject({
      name: "Plant API 2",
      baseUrl: "https://api.example.test/v1"
    });
    expect(urlResult.snapshot.dataSources.bindings["object-copy-a"]).toEqual({
      nodeId: "object-copy-a",
      connectionId: clonedForUrl!.id,
      deviceId: "pump-01"
    });

    // Conflict ONLY on deviceEndpoints (same baseUrl/auth/headers/timeout)
    const targetEndpointConflict = createSourceEditorWithAssets("connection-a", {
      deviceEndpoints: {
        deviceList: { method: "GET", readOnly: true, path: "/v2/devices", parameters: [] },
        deviceRealtime: { method: "GET", readOnly: true, path: "/v2/devices/realtime", parameters: [] }
      }
    });
    const endpointResult = targetEndpointConflict.dispatch({
      type: "paste-objects",
      payload,
      objectIdMap: { "object-a": "object-copy-a" }
    });
    expect(endpointResult.ok).toBe(true);
    expect(Object.keys(endpointResult.snapshot.dataSources.connections)).toHaveLength(2);
    const clonedForEndpoints = Object.values(endpointResult.snapshot.dataSources.connections)
      .find((connection) => connection.id !== "connection-a");
    expect(clonedForEndpoints).toMatchObject({
      name: "Plant API 2",
      deviceEndpoints: {
        deviceList: { path: "/devices" },
        deviceRealtime: { path: "/devices/realtime" }
      }
    });
    expect(endpointResult.snapshot.dataSources.bindings["object-copy-a"]?.connectionId).toBe(clonedForEndpoints!.id);

    source.dispose();
    targetUrlConflict.dispose();
    targetEndpointConflict.dispose();
  });

  it("deduplicates connection names when the source id is free", () => {
    const source = createSourceEditor();
    const target = createEditor();
    target.dispatch({ type: "register-asset", asset: { id: "asset-a" } });
    target.dispatch({
      type: "create-data-connection",
      connection: {
        id: "connection-other",
        name: "Plant API",
        baseUrl: "https://other.example.test",
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 10_000,
        deviceEndpoints: standardEndpoints()
      }
    });
    const payload = createClipboardPayload(source.getSnapshot(), ["object-a"]);

    const result = target.dispatch({
      type: "paste-objects",
      payload,
      objectIdMap: { "object-a": "object-copy-a" }
    });

    expect(result.ok).toBe(true);
    expect(result.snapshot.dataSources.connections["connection-a"]).toMatchObject({
      name: "Plant API 2",
      baseUrl: "https://api.example.test/v1"
    });
    expect(result.snapshot.dataSources.bindings["object-copy-a"]).toEqual({
      nodeId: "object-copy-a",
      connectionId: "connection-a",
      deviceId: "pump-01"
    });
    source.dispose();
    target.dispose();
  });

  it.each(["object", "node"] as const)("keeps legacy %s payloads readable without copying bindings", (kind) => {
    const source = createSourceEditor();
    const payload: EditorClipboardPayload = kind === "object"
      ? { ...createClipboardPayload(source.getSnapshot(), ["object-a"]), version: 1, dataSources: undefined }
      : { ...createNodeClipboardPayload(source.getSnapshot(), ["object-a"]), version: 2, dataSources: undefined };
    const target = createEditor();
    target.dispatch({ type: "register-asset", asset: { id: "asset-a" } });

    const result = target.dispatch({
      type: "paste-objects",
      payload,
      objectIdMap: { "object-a": "object-copy-a" }
    });

    expect(result.ok).toBe(true);
    expect(result.snapshot.objects["object-copy-a"]).toBeTruthy();
    expect(result.snapshot.dataSources.bindings).toEqual({});
    source.dispose();
    target.dispose();
  });

  it("keeps pasted configuration editable when the target host lacks its credential and carries only credentialRef", () => {
    const source = createSourceEditor();
    const target = createEditor();
    target.dispatch({ type: "register-asset", asset: { id: "asset-a" } });
    const payload = createClipboardPayload(source.getSnapshot(), ["object-a"]);
    const serialized = JSON.stringify(payload.dataSources);

    expect(payload.dataSources?.connections["connection-a"]?.auth).toEqual({
      kind: "bearer",
      credentialRef: "credential-host"
    });
    expect(serialized).not.toContain("secret");
    expect(serialized).not.toContain("executor");
    expect(serialized).not.toContain("deviceName");

    const result = target.dispatch({
      type: "paste-objects",
      payload,
      objectIdMap: { "object-a": "object-copy-a" }
    });

    expect(result.ok).toBe(true);
    const workspace = buildDataSourcesWorkspaceModel(target.getSnapshot(), {
      credentials: target.getDataCredentials()
    });
    expect(workspace.connections).toContainEqual(expect.objectContaining({
      id: "connection-a",
      missingCredential: true,
      referenced: true
    }));
    source.dispose();
    target.dispose();
  });

  it("remaps bindings by node identity when node ids differ from object ids or collide in target", () => {
    const source = createSourceEditor();
    const renamed = renameObjectNode(source, "object-a", "node-a");
    source.dispose();

    const duplicated = renamed.dispatch({
      type: "duplicate-objects",
      objectIds: ["object-a"],
      objectIdMap: { "object-a": "object-copy-a" }
    });
    expect(duplicated.ok).toBe(true);
    expect(duplicated.snapshot.dataSources.bindings["object-copy-a"]).toEqual({
      nodeId: "object-copy-a",
      connectionId: "connection-a",
      deviceId: "pump-01"
    });

    const payload = createNodeClipboardPayload(renamed.getSnapshot(), ["node-a"]);
    const pasted = renamed.dispatch({
      type: "paste-objects",
      payload,
      objectIdMap: { "object-a": "object-copy-b" }
    });
    expect(pasted.ok).toBe(true);
    const pastedObjectNode = Object.values(pasted.snapshot.nodes).find((node) =>
      node.kind === "object" && node.objectId === "object-copy-b"
    );
    expect(pastedObjectNode).toBeTruthy();
    expect(pasted.snapshot.dataSources.bindings[pastedObjectNode!.id]).toEqual({
      nodeId: pastedObjectNode!.id,
      connectionId: "connection-a",
      deviceId: "pump-01"
    });
    renamed.dispose();

    // Node ID collision in target
    const collisionSource = createSourceEditor();
    const collisionPayload = createNodeClipboardPayload(collisionSource.getSnapshot(), ["object-a"]);
    const target = createEditor();
    target.dispatch({ type: "register-asset", asset: { id: "asset-a" } });
    target.dispatch({ type: "create-group", nodeId: "object-copy-a" });
    const collisionResult = target.dispatch({
      type: "paste-objects",
      payload: collisionPayload,
      objectIdMap: { "object-a": "object-copy-a" }
    });
    expect(collisionResult.ok).toBe(true);
    const collidedNode = Object.values(collisionResult.snapshot.nodes).find((node) =>
      node.kind === "object" && node.objectId === "object-copy-a"
    );
    expect(collidedNode).toBeTruthy();
    expect(collidedNode!.id).not.toBe("object-copy-a");
    expect(collisionResult.snapshot.dataSources.bindings[collidedNode!.id]).toEqual({
      nodeId: collidedNode!.id,
      connectionId: "connection-a",
      deviceId: "pump-01"
    });
    collisionSource.dispose();
    target.dispose();
  });
});

function standardEndpoints(): NonNullable<DataConnection["deviceEndpoints"]> {
  return {
    deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
    deviceRealtime: { method: "GET", readOnly: true, path: "/devices/realtime", parameters: [] }
  };
}

function createPanelManifest() {
  return createGlbImportManifest({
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
}

function createSourceEditor(options: { withImportedTargets?: boolean } = {}) {
  const editor = createEditor();
  const asset = options.withImportedTargets
    ? { id: "asset-a", metadata: attachGlbImportManifestMetadata(undefined, createPanelManifest()) }
    : { id: "asset-a" };
  editor.dispatch({
    type: "import-glb",
    objectId: "object-a",
    name: "Pump A",
    asset,
    expandImportedTargets: Boolean(options.withImportedTargets)
  });
  editor.dispatch({
    type: "create-data-connection",
    connection: {
      id: "connection-a",
      name: "Plant API",
      baseUrl: "https://api.example.test/v1",
      auth: { kind: "bearer", credentialRef: "credential-host" },
      headers: { "X-Tenant": "plant-1" },
      timeoutMs: 10_000,
      deviceEndpoints: standardEndpoints()
    }
  });
  saveBinding(editor, "object-a", "pump-01");
  return editor;
}

function createSourceEditorWithAssets(
  connectionId: string,
  patch: Partial<Omit<DataConnection, "id">> = {}
) {
  const editor = createEditor();
  editor.dispatch({
    type: "register-asset",
    asset: {
      id: "asset-a",
      metadata: attachGlbImportManifestMetadata(undefined, createPanelManifest())
    }
  });
  editor.dispatch({
    type: "create-data-connection",
    connection: {
      id: connectionId,
      name: "Plant API",
      baseUrl: "https://api.example.test/v1",
      auth: { kind: "bearer", credentialRef: "credential-host" },
      headers: { "X-Tenant": "plant-1" },
      timeoutMs: 10_000,
      deviceEndpoints: standardEndpoints(),
      ...patch
    }
  });
  return editor;
}

function findImportedChildNode(
  editor: ReturnType<typeof createEditor>,
  ownerObjectId: string
): SceneImportedGlbNode {
  const node = Object.values(editor.getSnapshot().nodes).find((candidate): candidate is SceneImportedGlbNode =>
    candidate.kind === "imported" &&
    candidate.ownerObjectId === ownerObjectId &&
    candidate.source.kind === "node"
  );
  if (!node) throw new Error(`Expected imported node for ${ownerObjectId}`);
  return node;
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

function renameObjectNode(
  editor: ReturnType<typeof createEditor>,
  oldNodeId: string,
  newNodeId: string
) {
  const snapshot = JSON.parse(JSON.stringify(editor.serialize()));
  const node = snapshot.nodes[oldNodeId];
  delete snapshot.nodes[oldNodeId];
  snapshot.nodes[newNodeId] = { ...node, id: newNodeId };
  snapshot.rootNodeIds = snapshot.rootNodeIds.map((id: string) => (id === oldNodeId ? newNodeId : id));
  if (snapshot.selection.nodeId === oldNodeId) snapshot.selection.nodeId = newNodeId;
  snapshot.selection.nodeIds = snapshot.selection.nodeIds.map((id: string) => (id === oldNodeId ? newNodeId : id));
  const binding = snapshot.dataSources.bindings[oldNodeId];
  if (binding) {
    delete snapshot.dataSources.bindings[oldNodeId];
    snapshot.dataSources.bindings[newNodeId] = { ...binding, nodeId: newNodeId };
  }
  return createEditor({ snapshot });
}
