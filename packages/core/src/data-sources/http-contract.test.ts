import { describe, expect, it } from "vitest";
import {
  buildDataQueryRequest,
  buildDataSourcesWorkspaceModel,
  buildSaveDataConnectionCommand,
  buildSaveDataDeviceEndpointCommand,
  createEditor
} from "../index";

describe("HTTP read request contract", () => {
  it("builds a read-only POST with typed body values, connection headers, and auth by reference", () => {
    const editor = createEditor({
      credentials: [{ ref: "credential-ops", label: "Operations key", available: true }]
    });
    const connection = editor.dispatch({
      type: "create-data-connection",
      connection: {
        id: "connection-a",
        name: "Plant API",
        baseUrl: "https://api.example.test/v1",
        auth: { kind: "api-key", credentialRef: "credential-ops", headerName: "X-Api-Key" },
        headers: { "X-Tenant": "plant-a", "X-Source": "connection" },
        timeoutMs: 12_000
      }
    });
    expect(connection.ok).toBe(true);

    const result = buildDataQueryRequest(editor.getSnapshot(), {
      connectionId: "connection-a",
      method: "POST",
      readOnly: true,
      path: "/search/{areaId}/pumps",
      parameters: [
        { name: "areaId", type: "string", defaultValue: "A B", location: "path" },
        { name: "tag", type: "string", defaultValue: "a b", location: "query" },
        { name: "enabled", type: "boolean", defaultValue: false, location: "body" },
        { name: "offset", type: "number", defaultValue: 0, location: "body" },
        { name: "note", type: "string", defaultValue: "", location: "body" }
      ]
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.problems.map((problem) => problem.message).join("\n"));
    expect(result.summary.method).toBe("POST");
    expect(result.summary.url).toBe("https://api.example.test/v1/search/A%20B/pumps?tag=a+b");
    expect(result.summary.body).toEqual({ enabled: false, offset: 0, note: "" });
    expect(result.summary.headers).toEqual({
      "X-Tenant": "plant-a",
      "X-Source": "connection",
      "Content-Type": "application/json"
    });
    expect(result.summary.auth).toEqual({
      kind: "api-key",
      credentialRef: "credential-ops",
      headerName: "X-Api-Key"
    });
    expect(result.summary.credentialRef).toBe("credential-ops");
    expect(result.summary.parameters).toEqual({
      areaId: "A B",
      tag: "a b",
      enabled: false,
      offset: 0,
      note: ""
    });
    expect(JSON.stringify(result.summary)).not.toContain("secret");
    editor.dispose();
  });

  it("refuses unconfirmed POST, misplaced parameters, and auth header overrides", () => {
    const editor = createEditor();
    editor.dispatch({
      type: "create-data-connection",
      connection: {
        id: "connection-a",
        name: "Plant API",
        baseUrl: "https://api.example.test/v1",
        auth: { kind: "api-key", credentialRef: "credential-ops", headerName: "X-Api-Key" },
        headers: {},
        timeoutMs: 10_000
      }
    });

    const build = (draft: Parameters<typeof buildDataQueryRequest>[1]) =>
      buildDataQueryRequest(editor.getSnapshot(), draft);

    expect(problemCodes(build({
      connectionId: "connection-a",
      method: "POST",
      path: "/devices",
      parameters: []
    }))).toEqual(["post-read-only-required"]);

    expect(problemCodes(build({
      connectionId: "connection-a",
      path: "/devices",
      parameters: [{ name: "payload", type: "string", defaultValue: "x", location: "body" }]
    }))).toEqual(["parameter-location-invalid"]);

    expect(problemCodes(build({
      connectionId: "connection-a",
      path: "/devices",
      parameters: [{ name: "area", type: "string", defaultValue: "A", location: "path" }]
    }))).toEqual(["parameter-location-invalid"]);

    const baseSnapshot = editor.getSnapshot();
    const snapshotWithReservedHeaders = {
      ...baseSnapshot,
      dataSources: {
        ...baseSnapshot.dataSources,
        connections: {
          ...baseSnapshot.dataSources.connections,
          "connection-a": {
            ...baseSnapshot.dataSources.connections["connection-a"]!,
            headers: { Authorization: "Bearer raw-secret", "x-api-key": "raw-secret" }
          }
        }
      }
    };
    expect(problemCodes(buildDataQueryRequest(snapshotWithReservedHeaders, {
      connectionId: "connection-a",
      method: "POST",
      readOnly: true,
      path: "/devices",
      parameters: []
    }))).toEqual(["header-reserved", "header-reserved"]);
    editor.dispose();
  });

  it("keeps GET path/query encoding and typed 0, false, and empty values unchanged", () => {
    const editor = createEditor();
    editor.dispatch({
      type: "create-data-connection",
      connection: {
        id: "connection-a",
        name: "Plant API",
        baseUrl: "https://api.example.test/v1",
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 10_000
      }
    });

    const result = buildDataQueryRequest(editor.getSnapshot(), {
      connectionId: "connection-a",
      path: "/devices/{area}",
      parameters: [
        { name: "area", type: "string", defaultValue: "A/B" },
        { name: "offset", type: "number", defaultValue: 0 },
        { name: "enabled", type: "boolean", defaultValue: false },
        { name: "q", type: "string", defaultValue: "" }
      ]
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected a built request.");
    expect(result.summary.method).toBe("GET");
    expect(result.summary.body).toBeNull();
    expect(result.summary.readOnly).toBe(true);
    expect(result.summary.url).toBe(
      "https://api.example.test/v1/devices/A%2FB?offset=0&enabled=false&q="
    );
    expect(result.summary.parameters).toEqual({
      area: "A/B",
      offset: 0,
      enabled: false,
      q: ""
    });
    editor.dispose();
  });

  it("validates API key connections and exposes their reference through the workspace model", () => {
    const editor = createEditor({
      credentials: [{ ref: "credential-zone", label: "Zone key", available: false }]
    });
    const missingHeader = buildSaveDataConnectionCommand(editor.getSnapshot(), {
      name: "Plant API",
      baseUrl: "https://api.example.test/v1",
      auth: { kind: "api-key", credentialRef: "credential-zone", headerName: " " },
      headers: {},
      timeoutMs: 10_000
    });
    expect(missingHeader.ok).toBe(false);
    expect(!missingHeader.ok && missingHeader.problems.map((problem) => problem.code)).toEqual(["auth-invalid"]);

    const reservedHeader = buildSaveDataConnectionCommand(editor.getSnapshot(), {
      name: "Plant API",
      baseUrl: "https://api.example.test/v1",
      auth: { kind: "api-key", credentialRef: "credential-zone", headerName: "X-Zone-Key" },
      headers: { "x-zone-key": "raw-secret" },
      timeoutMs: 10_000
    });
    expect(reservedHeader.ok).toBe(false);
    expect(!reservedHeader.ok && reservedHeader.problems.map((problem) => problem.code)).toEqual(["header-reserved"]);

    const saved = editor.dispatch({
      type: "create-data-connection",
      connection: {
        id: "connection-a",
        name: "Plant API",
        baseUrl: "https://api.example.test/v1",
        auth: { kind: "api-key", credentialRef: "credential-zone", headerName: "X-Zone-Key" },
        headers: { "X-Tenant": "plant-a" },
        timeoutMs: 10_000
      }
    });
    expect(saved.ok).toBe(true);
    const model = buildDataSourcesWorkspaceModel(editor.getSnapshot(), {
      credentials: editor.getDataCredentials()
    });
    expect(model.connections[0]).toMatchObject({
      authKind: "api-key",
      credentialRef: "credential-zone",
      credentialHeaderName: "X-Zone-Key",
      credentialLabel: "Zone key",
      credentialAvailable: false,
      missingCredential: true
    });
    expect(JSON.stringify(editor.serialize())).not.toContain("raw-secret");
    editor.dispose();
  });

  it("refuses connection auth changes that would reserve an existing connection header", () => {
    const editor = createEditor();
    editor.dispatch({
      type: "create-data-connection",
      connection: {
        id: "connection-a",
        name: "Plant API",
        baseUrl: "https://api.example.test/v1",
        auth: { kind: "none" },
        headers: { "X-Trace": "trace-1" },
        timeoutMs: 10_000
      }
    });

    const auth = {
      kind: "api-key" as const,
      credentialRef: "credential-ops",
      headerName: "x-trace"
    };
    const update = buildSaveDataConnectionCommand(editor.getSnapshot(), {
      name: "Plant API",
      baseUrl: "https://api.example.test/v1",
      auth,
      headers: { "X-Trace": "trace-1" },
      timeoutMs: 10_000
    }, { connectionId: "connection-a" });
    expect(update.ok).toBe(false);
    expect(!update.ok && update.problems.map((problem) => problem.code)).toEqual(["header-reserved"]);

    const history = editor.getHistoryState();
    const applied = editor.dispatch({
      type: "update-data-connection",
      connectionId: "connection-a",
      connection: {
        name: "Plant API",
        baseUrl: "https://api.example.test/v1",
        auth,
        headers: { "X-Trace": "trace-1" },
        timeoutMs: 10_000
      }
    });
    expect(applied.ok).toBe(false);
    expect(editor.getSnapshot().dataSources.connections["connection-a"]?.auth).toEqual({ kind: "none" });
    expect(editor.getHistoryState()).toEqual(history);
    editor.dispose();
  });

  it("normalizes and persists POST standard device endpoint request fields", () => {
    const editor = createEditor();
    editor.dispatch({
      type: "create-data-connection",
      connection: {
        id: "connection-a",
        name: "Plant API",
        baseUrl: "https://api.example.test/v1",
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 10_000
      }
    });

    const unconfirmed = buildSaveDataDeviceEndpointCommand(editor.getSnapshot(), "connection-a", "deviceRealtime", {
      method: "POST",
      readOnly: false as never,
      path: "/search",
      parameters: []
    });
    expect(unconfirmed.ok).toBe(false);

    const saved = buildSaveDataDeviceEndpointCommand(editor.getSnapshot(), "connection-a", "deviceRealtime", {
      method: "POST",
      readOnly: true,
      path: "/search/{areaId}",
      parameters: [
        { name: "areaId", type: "string", defaultValue: "A", location: "auto" },
        { name: "tag", type: "string", defaultValue: "a b", location: "query" },
        { name: "enabled", type: "boolean", defaultValue: false, location: "body" }
      ]
    });
    if (!saved.ok) throw new Error(saved.problems.map((problem) => problem.message).join("\n"));
    expect(editor.dispatch(saved.command).ok).toBe(true);
    const endpoint = editor.getSnapshot().dataSources.connections["connection-a"]?.deviceEndpoints?.deviceRealtime;
    expect(endpoint).toEqual({
      method: "POST",
      readOnly: true,
      path: "/search/{areaId}",
      parameters: [
        { name: "areaId", type: "string", defaultValue: "A", location: "auto" },
        { name: "tag", type: "string", defaultValue: "a b", location: "query" },
        { name: "enabled", type: "boolean", defaultValue: false, location: "body" }
      ]
    });

    const roundTrip = createEditor({ snapshot: editor.serialize() });
    expect(roundTrip.getSnapshot().dataSources.connections["connection-a"]?.deviceEndpoints?.deviceRealtime).toEqual(endpoint);
    roundTrip.dispose();
    editor.dispose();
  });
});

function problemCodes(result: ReturnType<typeof buildDataQueryRequest>): string[] {
  return result.ok ? [] : result.problems.map((problem) => problem.code);
}
