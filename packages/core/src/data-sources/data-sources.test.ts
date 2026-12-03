import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  attachGlbImportManifestMetadata,
  buildDataSourcesWorkspaceModel,
  buildDeleteDataConnectionCommand,
  buildDuplicateDataConnectionCommand,
  buildSaveDataConnectionCommand,
  buildSaveNodeDeviceBindingCommand,
  buildWorkbenchModel,
  countDataConnectionReferences,
  createEditor,
  createEmptySnapshot,
  createGlbImportManifest,
  filterDataConnectionItems,
  validateDataConnectionDraft,
  validateSceneSnapshot,
  validateSerializedSceneSnapshot,
  type DataConnectionDraft,
  type DataConnectionProblemCode,
  type SceneImportedGlbNode
} from "../index";

const BASE_CONNECTION = {
  name: "Plant API",
  baseUrl: "https://api.example.test/v1/",
  auth: { kind: "none" as const },
  headers: {},
  timeoutMs: 10_000
} satisfies DataConnectionDraft;

const STANDARD_ENDPOINTS = {
  deviceList: { method: "GET" as const, readOnly: true as const, path: "/devices", parameters: [] },
  deviceRealtime: { method: "GET" as const, readOnly: true as const, path: "/devices/realtime", parameters: [] }
};

describe("data source connections", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps a default editor empty and offline at snapshot version 11", () => {
    const editor = createEditor();
    const restored = createEditor({ snapshot: editor.serialize() });

    expect(editor.getSnapshot().version).toBe(11);
    expect(editor.getSnapshot().dataSources).toEqual({ connections: {}, bindings: {} });
    expect(restored.getSnapshot().dataSources).toEqual({ connections: {}, bindings: {} });
    expect(globalThis.fetch).not.toHaveBeenCalled();
    editor.dispose();
    restored.dispose();
  });

  it("creates a connection as one history entry and round-trips it", () => {
    const editor = createEditor();
    const result = editor.dispatch({
      type: "create-data-connection",
      connection: { id: "connection-api", ...BASE_CONNECTION, name: "  Plant API  " }
    });

    expect(result.ok).toBe(true);
    expect(editor.getSnapshot().dataSources.connections["connection-api"]).toEqual({
      id: "connection-api",
      ...BASE_CONNECTION,
      name: "Plant API",
      baseUrl: "https://api.example.test/v1"
    });
    expect(editor.getHistoryState()).toEqual({ undoCount: 1, redoCount: 0 });

    const serialized = editor.serialize();
    const restored = createEditor({ snapshot: serialized });
    expect(restored.getSnapshot().dataSources).toEqual(editor.getSnapshot().dataSources);

    expect(editor.undo().ok).toBe(true);
    expect(editor.getSnapshot().dataSources.connections).toEqual({});
    expect(editor.redo().ok).toBe(true);
    expect(editor.getSnapshot().dataSources.connections["connection-api"]?.name).toBe("Plant API");
    editor.dispose();
    restored.dispose();
  });

  it.each<{
    label: string;
    draft: DataConnectionDraft;
    code: DataConnectionProblemCode;
  }>([
    { label: "empty name", draft: { ...BASE_CONNECTION, name: "   " }, code: "name-required" },
    { label: "relative URL", draft: { ...BASE_CONNECTION, baseUrl: "/api" }, code: "base-url-invalid" },
    { label: "non-HTTP URL", draft: { ...BASE_CONNECTION, baseUrl: "ftp://api.example.test" }, code: "base-url-invalid" },
    { label: "URL credentials", draft: { ...BASE_CONNECTION, baseUrl: "https://user:secret@api.example.test" }, code: "base-url-credentials" },
    { label: "URL query secret", draft: { ...BASE_CONNECTION, baseUrl: "https://api.example.test?api_key=secret" }, code: "base-url-query" },
    { label: "zero timeout", draft: { ...BASE_CONNECTION, timeoutMs: 0 }, code: "timeout-invalid" },
    { label: "negative timeout", draft: { ...BASE_CONNECTION, timeoutMs: -5 }, code: "timeout-invalid" },
    { label: "fractional timeout", draft: { ...BASE_CONNECTION, timeoutMs: 10.5 }, code: "timeout-invalid" },
    { label: "bearer without credential", draft: { ...BASE_CONNECTION, auth: { kind: "bearer", credentialRef: "  " } }, code: "credential-required" }
  ])("rejects $label without changing snapshot or history", ({ draft, code }) => {
    const editor = createEditor();
    editor.dispatch({ type: "create-data-connection", connection: { id: "connection-existing", ...BASE_CONNECTION } });
    const before = editor.serialize();
    const history = editor.getHistoryState();

    const result = editor.dispatch({
      type: "create-data-connection",
      connection: { id: "connection-new", ...BASE_CONNECTION, ...draft }
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain(code);
    expect(editor.serialize()).toEqual(before);
    expect(editor.getHistoryState()).toEqual(history);
    editor.dispose();
  });

  it("rejects duplicate names case-insensitively on create and update", () => {
    const editor = createEditor();
    editor.dispatch({ type: "create-data-connection", connection: { id: "connection-a", ...BASE_CONNECTION } });

    const duplicate = editor.dispatch({
      type: "create-data-connection",
      connection: { id: "connection-b", ...BASE_CONNECTION, name: "plant api", baseUrl: "https://other.example.test" }
    });
    expect(duplicate.ok).toBe(false);
    expect(duplicate.error).toContain("name-duplicate");

    editor.dispatch({ type: "create-data-connection", connection: { id: "connection-b", ...BASE_CONNECTION, name: "Other API", baseUrl: "https://other.example.test" } });
    const update = editor.dispatch({
      type: "update-data-connection",
      connectionId: "connection-b",
      connection: { ...BASE_CONNECTION, name: "PLANT API" }
    });
    expect(update.ok).toBe(false);
    expect(update.error).toContain("name-duplicate");

    expect(editor.getSnapshot().dataSources.connections["connection-a"].name).toBe("Plant API");
    expect(editor.getSnapshot().dataSources.connections["connection-b"].name).toBe("Other API");
    editor.dispose();
  });

  it("updates a connection atomically and restores it through undo and redo", () => {
    const editor = createEditor();
    editor.dispatch({ type: "create-data-connection", connection: { id: "connection-a", ...BASE_CONNECTION } });
    const update = editor.dispatch({
      type: "update-data-connection",
      connectionId: "connection-a",
      connection: {
        ...BASE_CONNECTION,
        name: "Plant API v2",
        auth: { kind: "bearer", credentialRef: "credential-ops" },
        timeoutMs: 15_000
      }
    });

    expect(update.ok).toBe(true);
    expect(editor.getSnapshot().dataSources.connections["connection-a"]).toMatchObject({
      id: "connection-a",
      name: "Plant API v2",
      auth: { kind: "bearer", credentialRef: "credential-ops" },
      timeoutMs: 15_000
    });
    expect(editor.getHistoryState()).toEqual({ undoCount: 2, redoCount: 0 });
    expect(createEditor({ snapshot: editor.serialize() }).getSnapshot().dataSources.connections["connection-a"].name).toBe("Plant API v2");

    editor.undo();
    expect(editor.getSnapshot().dataSources.connections["connection-a"].name).toBe("Plant API");
    editor.redo();
    expect(editor.getSnapshot().dataSources.connections["connection-a"].name).toBe("Plant API v2");
    editor.dispose();
  });

  it("duplicates a connection with a new id and unique name preserving device endpoints without copying bindings", () => {
    const editor = createEditor();
    editor.dispatch({
      type: "create-data-connection",
      connection: { id: "connection-a", ...BASE_CONNECTION, deviceEndpoints: STANDARD_ENDPOINTS }
    });
    editor.dispatch({ type: "import-glb", objectId: "pump-a", name: "Pump A", asset: { id: "asset-pump-a" } });
    editor.dispatch({
      type: "set-node-device-binding",
      binding: { nodeId: "pump-a", connectionId: "connection-a", deviceId: "pump-01" }
    });

    const first = editor.dispatch({ type: "duplicate-data-connection", connectionId: "connection-a", id: "connection-b" });
    expect(first.ok).toBe(true);
    expect(editor.getSnapshot().dataSources.connections["connection-b"]).toMatchObject({
      name: "Plant API copy",
      baseUrl: "https://api.example.test/v1",
      deviceEndpoints: STANDARD_ENDPOINTS
    });

    const second = editor.dispatch({ type: "duplicate-data-connection", connectionId: "connection-a", id: "connection-c" });
    expect(second.ok).toBe(true);
    expect(editor.getSnapshot().dataSources.connections["connection-c"]?.name).toBe("Plant API copy 2");
    expect(Object.keys(editor.getSnapshot().dataSources.bindings)).toEqual(["pump-a"]);
    expect(editor.getHistoryState()).toEqual({ undoCount: 5, redoCount: 0 });

    editor.undo();
    expect(Object.keys(editor.getSnapshot().dataSources.connections).sort()).toEqual(["connection-a", "connection-b"]);
    editor.dispose();
  });

  it("deletes unreferenced connections and blocks connections referenced by object bindings, imported child bindings, and data display cards", () => {
    const editor = createEditor();
    editor.dispatch({
      type: "create-data-connection",
      connection: { id: "connection-a", ...BASE_CONNECTION, deviceEndpoints: STANDARD_ENDPOINTS }
    });
    const deleted = editor.dispatch({ type: "delete-data-connection", connectionId: "connection-a" });
    expect(deleted.ok).toBe(true);
    expect(editor.getSnapshot().dataSources.connections).toEqual({});
    editor.undo();
    expect(editor.getSnapshot().dataSources.connections["connection-a"]).toBeTruthy();

    // Add a top-level GLB object binding, an imported child binding, and a data display card.
    const manifest = createGlbImportManifest({
      gltf: {
        parser: {
          json: {
            nodes: [{ name: "Impeller A", mesh: 0 }],
            meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
            materials: [{ name: "Metal" }]
          }
        }
      }
    });
    expect(editor.dispatch({
      type: "import-glb",
      objectId: "object-a",
      name: "Pump A",
      asset: { id: "asset-a", metadata: attachGlbImportManifestMetadata(undefined, manifest) },
      expandImportedTargets: true
    }).ok).toBe(true);
    const importedChild = Object.values(editor.getSnapshot().nodes).find((node): node is SceneImportedGlbNode =>
      node.kind === "imported" && node.ownerObjectId === "object-a" && node.importKey.includes("/node:nodes/")
    );
    if (!importedChild) throw new Error("Expected imported child node.");
    const saveObjectBinding = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
      nodeId: "object-a",
      connectionId: "connection-a",
      deviceId: "pump-01"
    });
    if (!saveObjectBinding.ok) throw new Error("Expected valid object binding.");
    expect(editor.dispatch(saveObjectBinding.command).ok).toBe(true);

    const saveChildBinding = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
      nodeId: importedChild.id,
      connectionId: "connection-a",
      deviceId: "impeller-01"
    });
    if (!saveChildBinding.ok) throw new Error("Expected valid imported binding.");
    expect(editor.dispatch(saveChildBinding.command).ok).toBe(true);

    expect(editor.dispatch({
      type: "create-data-display",
      nodeId: "card-1",
      name: "Pump A · Temperature",
      source: { connectionId: "connection-a", deviceId: "pump-01", fieldKey: "temperature" }
    }).ok).toBe(true);

    const snapshot = editor.getSnapshot();
    expect(countDataConnectionReferences(snapshot.dataSources, "connection-a", snapshot.nodes)).toEqual({
      bindingCount: 2,
      dataDisplayCount: 1
    });
    expect(buildDataSourcesWorkspaceModel(snapshot).connections[0]).toMatchObject({
      id: "connection-a",
      bindingCount: 2,
      dataDisplayCount: 1,
      hasStandardDeviceEndpoints: true,
      referenced: true
    });

    // Blocked while all three references exist.
    const before = editor.serialize();
    const historyBefore = editor.getHistoryState();
    expect(buildDeleteDataConnectionCommand(snapshot, "connection-a")).toMatchObject({
      ok: false,
      problems: [expect.objectContaining({ code: "connection-in-use" })]
    });
    const blockedAll = editor.dispatch({ type: "delete-data-connection", connectionId: "connection-a" });
    expect(blockedAll.ok).toBe(false);
    expect(blockedAll.error).toContain("connection-in-use");
    expect(editor.serialize()).toEqual(before);
    expect(editor.getHistoryState()).toEqual(historyBefore);

    // Removing the object binding still blocks because imported child binding + card remain.
    expect(editor.dispatch({ type: "delete-node-device-binding", nodeId: "object-a" }).ok).toBe(true);
    expect(countDataConnectionReferences(editor.getSnapshot().dataSources, "connection-a", editor.getSnapshot().nodes)).toEqual({
      bindingCount: 1,
      dataDisplayCount: 1
    });
    expect(editor.dispatch({ type: "delete-data-connection", connectionId: "connection-a" }).ok).toBe(false);

    // Removing the data display card still blocks because imported child binding remains.
    expect(editor.dispatch({ type: "delete-nodes", nodeIds: ["card-1"] }).ok).toBe(true);
    expect(countDataConnectionReferences(editor.getSnapshot().dataSources, "connection-a", editor.getSnapshot().nodes)).toEqual({
      bindingCount: 1,
      dataDisplayCount: 0
    });
    expect(editor.dispatch({ type: "delete-data-connection", connectionId: "connection-a" }).ok).toBe(false);

    // Removing the imported child binding unblocks deletion.
    expect(editor.dispatch({ type: "delete-node-device-binding", nodeId: importedChild.id }).ok).toBe(true);
    expect(countDataConnectionReferences(editor.getSnapshot().dataSources, "connection-a", editor.getSnapshot().nodes)).toEqual({
      bindingCount: 0,
      dataDisplayCount: 0
    });
    expect(buildDeleteDataConnectionCommand(editor.getSnapshot(), "connection-a").ok).toBe(true);
    expect(editor.dispatch({ type: "delete-data-connection", connectionId: "connection-a" }).ok).toBe(true);
    expect(editor.getSnapshot().dataSources.connections).toEqual({});
    editor.dispose();
  });

  it("builds save, duplicate, and delete commands with field-level problems", () => {
    const editor = createEditor();
    const snapshot = editor.getSnapshot();
    const invalid = buildSaveDataConnectionCommand(snapshot, { ...BASE_CONNECTION, name: "" });
    expect(invalid.ok).toBe(false);
    expect(!invalid.ok && invalid.problems.map((problem) => problem.code)).toEqual(["name-required"]);

    const create = buildSaveDataConnectionCommand(snapshot, { id: "connection-a", ...BASE_CONNECTION });
    expect(create.ok && create.command.type).toBe("create-data-connection");
    if (!create.ok) throw new Error("Expected a create command.");
    editor.dispatch(create.command);

    const update = buildSaveDataConnectionCommand(editor.getSnapshot(), { ...BASE_CONNECTION, name: "Plant API 2" }, { connectionId: "connection-a" });
    expect(update.ok && update.command.type).toBe("update-data-connection");

    const duplicate = buildDuplicateDataConnectionCommand(editor.getSnapshot(), "connection-a", { name: "Plant API copy" });
    expect(duplicate.ok && duplicate.command.type).toBe("duplicate-data-connection");

    const remove = buildDeleteDataConnectionCommand(editor.getSnapshot(), "connection-a");
    expect(remove.ok && remove.command.type).toBe("delete-data-connection");
    editor.dispose();
  });

  it("keeps credential descriptions in host capabilities, never in the snapshot", () => {
    const editor = createEditor({
      credentials: [
        { ref: "credential-ops", label: "Operations token", available: true },
        { ref: "credential-retired", label: "Retired token", available: false }
      ]
    });

    expect(editor.getDataCredentials()).toEqual([
      { ref: "credential-ops", label: "Operations token", available: true },
      { ref: "credential-retired", label: "Retired token", available: false }
    ]);
    expect(JSON.stringify(editor.serialize())).not.toContain("Operations token");
    expect(editor.dispatch({
      type: "create-data-connection",
      connection: { id: "connection-a", ...BASE_CONNECTION, auth: { kind: "bearer", credentialRef: "credential-missing" } }
    }).ok).toBe(true);
    expect(JSON.stringify(editor.serialize())).not.toContain("credential-retired");
    editor.dispose();
  });

  it.each([
    { kind: "none", token: "raw-secret" } as const,
    { kind: "bearer", credentialRef: "credential-host", token: "raw-secret" } as const
  ])("rejects extra authentication fields at snapshot and command boundaries: $kind", (auth) => {
    const editor = createEditor();
    editor.dispatch({ type: "create-data-connection", connection: { id: "connection-a", ...BASE_CONNECTION } });
    const before = editor.serialize();
    const history = editor.getHistoryState();
    const snapshot = {
      ...editor.getSnapshot(),
      dataSources: {
        ...editor.getSnapshot().dataSources,
        connections: {
          "connection-a": { id: "connection-a", ...BASE_CONNECTION, auth }
        }
      }
    };

    expect(validateSceneSnapshot(snapshot).ok).toBe(false);
    expect(validateSerializedSceneSnapshot(snapshot).ok).toBe(false);
    expect(() => createEditor({ snapshot })).toThrow("auth-invalid");
    expect(() => editor.restore(snapshot)).toThrow("auth-invalid");
    const result = editor.dispatch({
      type: "update-data-connection",
      connectionId: "connection-a",
      connection: { ...BASE_CONNECTION, auth }
    });
    expect(result.ok).toBe(false);
    expect(result.error).toContain("auth-invalid");
    expect(result.error).not.toContain("raw-secret");
    expect(editor.serialize()).toEqual(before);
    expect(editor.getHistoryState()).toEqual(history);
    editor.dispose();
  });

  it.each(["Plant API", "  plant api  ", "Other API"])("rejects duplicate copy names consistently: %s", (name) => {
    const editor = createEditor();
    editor.dispatch({ type: "create-data-connection", connection: { id: "connection-a", ...BASE_CONNECTION } });
    editor.dispatch({ type: "create-data-connection", connection: { id: "connection-b", ...BASE_CONNECTION, name: "Other API" } });
    const before = editor.serialize();
    const history = editor.getHistoryState();

    const built = buildDuplicateDataConnectionCommand(editor.getSnapshot(), "connection-a", { name });
    expect(built.ok).toBe(false);
    expect(!built.ok && built.problems.map((problem) => problem.code)).toEqual(["name-duplicate"]);
    const dispatched = editor.dispatch({ type: "duplicate-data-connection", connectionId: "connection-a", name });
    expect(dispatched.ok).toBe(false);
    expect(dispatched.error).toContain("name-duplicate");
    expect(editor.serialize()).toEqual(before);
    expect(editor.getHistoryState()).toEqual(history);

    const valid = buildDuplicateDataConnectionCommand(editor.getSnapshot(), "connection-a", { name: "Fresh API" });
    if (!valid.ok) throw new Error("Expected a valid duplicate command.");
    expect(editor.dispatch(valid.command).ok).toBe(true);
    expect(Object.values(editor.getSnapshot().dataSources.connections).map((connection) => connection.name)).toContain("Fresh API");
    editor.dispose();
  });

  it("reports connection usage, endpoint readiness, credential availability, and searchable fields", () => {
    const editor = createEditor({
      credentials: [
        { ref: "credential-ops", label: "Operations token", available: true },
        { ref: "credential-retired", label: "Retired token", available: false }
      ]
    });
    editor.dispatch({
      type: "create-data-connection",
      connection: {
        id: "connection-a",
        ...BASE_CONNECTION,
        name: "Zone A",
        auth: { kind: "bearer", credentialRef: "credential-ops" },
        deviceEndpoints: STANDARD_ENDPOINTS
      }
    });
    editor.dispatch({
      type: "create-data-connection",
      connection: {
        id: "connection-b",
        ...BASE_CONNECTION,
        name: "Zone B",
        baseUrl: "https://zone-b.example.test",
        auth: { kind: "bearer", credentialRef: "credential-retired" }
      }
    });
    editor.dispatch({
      type: "create-data-connection",
      connection: {
        id: "connection-c",
        ...BASE_CONNECTION,
        name: "Zone C",
        baseUrl: "https://zone-c.example.test"
      }
    });

    const model = buildDataSourcesWorkspaceModel(editor.getSnapshot(), { credentials: editor.getDataCredentials() });
    expect(model.totalCount).toBe(3);
    expect(model.empty).toBe(false);
    expect(model.connections.map((connection) => connection.name)).toEqual(["Zone A", "Zone B", "Zone C"]);
    expect(model.connections[0]).toMatchObject({
      credentialLabel: "Operations token",
      credentialAvailable: true,
      missingCredential: false,
      bindingCount: 0,
      dataDisplayCount: 0,
      hasStandardDeviceEndpoints: true,
      referenced: false
    });
    expect("queryCount" in model.connections[0]!).toBe(false);
    expect(model.connections[1]).toMatchObject({
      credentialLabel: "Retired token",
      credentialAvailable: false,
      missingCredential: true,
      hasStandardDeviceEndpoints: false
    });
    expect(model.connections[2]).toMatchObject({
      credentialLabel: null,
      credentialAvailable: null,
      missingCredential: false,
      hasStandardDeviceEndpoints: false
    });
    expect(model.missingCredentialCount).toBe(1);
    expect(filterDataConnectionItems(model.connections, { query: "Retired token" }).map((connection) => connection.name)).toEqual(["Zone B"]);
    expect(filterDataConnectionItems(model.connections, { query: "zone-c" }).map((connection) => connection.name)).toEqual(["Zone C"]);
    expect(filterDataConnectionItems(model.connections, { query: "nothing" })).toEqual([]);
    editor.dispose();
  });

  it("exposes the connection workspace through the framework-neutral workbench model", () => {
    const editor = createEditor({
      credentials: [{ ref: "credential-ops", label: "Operations token", available: true }]
    });
    editor.dispatch({
      type: "create-data-connection",
      connection: {
        id: "connection-a",
        ...BASE_CONNECTION,
        auth: { kind: "bearer", credentialRef: "credential-ops" }
      }
    });

    const model = buildWorkbenchModel(editor.getSnapshot(), { dataCredentials: editor.getDataCredentials() });

    expect(model.dataSources.totalCount).toBe(1);
    expect(model.dataSources.connections[0]).toMatchObject({
      name: "Plant API",
      credentialLabel: "Operations token",
      credentialAvailable: true,
      referenced: false
    });
    editor.dispose();
  });

  it("returns field-level draft validation results with normalized values", () => {
    const editor = createEditor();
    const validated = validateDataConnectionDraft(editor.getSnapshot(), {
      ...BASE_CONNECTION,
      name: "  Plant API ",
      baseUrl: "https://api.example.test/v1/",
      headers: { "X-Client": "editor" }
    });

    expect(validated.ok).toBe(true);
    expect(validated.value).toEqual({
      ...BASE_CONNECTION,
      name: "Plant API",
      baseUrl: "https://api.example.test/v1",
      headers: { "X-Client": "editor" }
    });
    expect(validateDataConnectionDraft(editor.getSnapshot(), {
      ...BASE_CONNECTION,
      headers: { Authorization: "secret" }
    }).problems.map((problem) => problem.code)).toEqual(["header-reserved"]);
    editor.dispose();
  });

  it("validates closed connection and v11 binding fields through the snapshot entry", () => {
    const base = createEmptySnapshot("scene-a");
    const connection = {
      id: "connection-a",
      ...BASE_CONNECTION,
      baseUrl: "https://api.example.test/v1",
      deviceEndpoints: STANDARD_ENDPOINTS
    };
    const valid = {
      ...base,
      dataSources: {
        connections: { "connection-a": connection },
        bindings: {}
      }
    };
    expect(validateSceneSnapshot(valid)).toEqual({ ok: true, errors: [], danglingDataReferences: [] });

    const { dataSources: _missingDataSources, ...withoutDataSources } = base;
    expect(validateSceneSnapshot(withoutDataSources).ok).toBe(false);

    const withLegacyQueries = {
      ...valid,
      dataSources: {
        ...valid.dataSources,
        queries: {}
      }
    };
    expect(validateSceneSnapshot(withLegacyQueries).ok).toBe(false);

    const missingAuth = {
      ...valid,
      dataSources: {
        ...valid.dataSources,
        connections: { "connection-a": { ...connection, auth: undefined } }
      }
    };
    expect(validateSceneSnapshot(missingAuth).ok).toBe(false);

    const duplicateNames = {
      ...valid,
      dataSources: {
        ...valid.dataSources,
        connections: {
          ...valid.dataSources.connections,
          "connection-b": {
            ...connection,
            id: "connection-b",
            name: "plant api",
            baseUrl: "https://b.example.test"
          }
        }
      }
    };
    expect(validateSceneSnapshot(duplicateNames).ok).toBe(false);
    expect(validateSceneSnapshot(duplicateNames).errors.join("\n")).toContain("name-duplicate");

    const reservedHeader = {
      ...valid,
      dataSources: {
        ...valid.dataSources,
        connections: {
          "connection-a": { ...connection, headers: { Authorization: "secret" } }
        }
      }
    };
    expect(validateSceneSnapshot(reservedHeader).ok).toBe(false);
    expect(validateSceneSnapshot(reservedHeader).errors.join("\n")).toContain("header-reserved");

    const invalidBindingTarget = {
      ...valid,
      dataSources: {
        ...valid.dataSources,
        bindings: {
          "object-missing": { nodeId: "object-missing", connectionId: "connection-a", deviceId: "pump-01" }
        }
      }
    };
    const bindingErrors = validateSceneSnapshot(invalidBindingTarget);
    expect(bindingErrors.ok).toBe(false);
    expect(bindingErrors.errors.join("\n")).toContain("model node");

    const bindingWithExtraMetadata = {
      ...valid,
      nodes: {
        ...valid.nodes,
        "object-a": {
          id: "object-a",
          kind: "object" as const,
          name: "Pump A",
          parentId: valid.rootId,
          childIds: [],
          visible: true,
          locked: false,
          transform: { position: [0, 0, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], scale: [1, 1, 1] as [number, number, number] },
          asset: { id: "asset-a" }
        }
      },
      dataSources: {
        ...valid.dataSources,
        bindings: {
          "object-a": {
            nodeId: "object-a",
            connectionId: "connection-a",
            deviceId: "pump-01",
            deviceName: "Pump 01"
          }
        }
      }
    };
    expect(validateSceneSnapshot(bindingWithExtraMetadata).ok).toBe(false);
  });

  it("migrates v1-v8 snapshots to an empty v11 data domain", () => {
    const { dataSources: _dataSources, ...v8 } = createEmptySnapshot("scene-a");
    const editor = createEditor({ snapshot: { ...v8, version: 8 } });

    expect(editor.getSnapshot().version).toBe(11);
    expect(editor.getSnapshot().dataSources).toEqual({ connections: {}, bindings: {} });
    editor.dispose();
  });

  it("blocks deleting a data source referenced by data display cards and reports dataDisplayCount", () => {
    const editor = createEditor();
    expect(editor.dispatch({
      type: "create-data-connection",
      connection: { id: "connection-a", ...BASE_CONNECTION }
    }).ok).toBe(true);
    expect(editor.dispatch({
      type: "create-data-display",
      nodeId: "card-1",
      name: "Pump 1 · Temperature",
      source: { connectionId: "connection-a", deviceId: "pump-1", fieldKey: "temperature" }
    }).ok).toBe(true);
    expect(editor.dispatch({
      type: "create-data-display",
      nodeId: "card-2",
      name: "Pump 1 · Status",
      source: { connectionId: "connection-a", deviceId: "pump-1", fieldKey: null }
    }).ok).toBe(true);

    const snapshot = editor.getSnapshot();
    expect(countDataConnectionReferences(snapshot.dataSources, "connection-a", snapshot.nodes)).toEqual({
      bindingCount: 0,
      dataDisplayCount: 2
    });
    const workspace = buildDataSourcesWorkspaceModel(snapshot);
    expect(workspace.referencedCount).toBe(1);
    expect(workspace.connections[0]).toMatchObject({
      id: "connection-a",
      bindingCount: 0,
      dataDisplayCount: 2,
      referenced: true
    });

    const built = buildDeleteDataConnectionCommand(snapshot, "connection-a");
    expect(built.ok).toBe(false);
    expect(!built.ok && built.problems.map((problem) => problem.code)).toEqual(["connection-in-use"]);

    const before = editor.serialize();
    const historyBefore = editor.getHistoryState();
    const blocked = editor.dispatch({ type: "delete-data-connection", connectionId: "connection-a" });
    expect(blocked.ok).toBe(false);
    expect(blocked.error).toContain("connection-in-use");
    expect(editor.serialize()).toEqual(before);
    expect(editor.getHistoryState()).toEqual(historyBefore);

    // Deleting both cards unblocks connection deletion.
    expect(editor.dispatch({ type: "delete-nodes", nodeIds: ["card-1", "card-2"] }).ok).toBe(true);
    expect(buildDataSourcesWorkspaceModel(editor.getSnapshot()).connections[0]).toMatchObject({
      dataDisplayCount: 0,
      referenced: false
    });
    const unblocked = buildDeleteDataConnectionCommand(editor.getSnapshot(), "connection-a");
    expect(unblocked.ok).toBe(true);
    expect(editor.dispatch({ type: "delete-data-connection", connectionId: "connection-a" }).ok).toBe(true);
    expect(editor.getSnapshot().dataSources.connections).toEqual({});
    editor.dispose();
  });
});
