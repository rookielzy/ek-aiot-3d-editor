import { describe, expect, it } from "vitest";
import {
  attachGlbImportManifestMetadata,
  buildSaveNodeDeviceBindingCommand,
  createEditor,
  createGlbImportManifest,
  type SceneImportedGlbNode
} from "../index";
import { createLegacyProofLoopSnapshot } from "../../test/fixtures/legacy-proof-loop";
import { decodeArchiveJson, defaultArchiveAdapter } from "./archive-adapter";
import { PROJECT_MANIFEST_PATH, PROJECT_SCENE_PATH } from "./package-types";

describe("data configuration project round-trip (v11)", () => {
  it("keeps connections and object + imported child bindings equivalent through JSON and .ek3d", () => {
    const source = createEditor();
    const childId = seedMultiSourceConfiguration(source);
    const serialized = source.serialize();

    const fromJson = createEditor({ snapshot: JSON.parse(JSON.stringify(serialized)) });
    const packageBytes = source.exportProject().packageBytes as Uint8Array;
    const fromPackage = createEditor();
    expect(fromPackage.importProject(packageBytes).ok).toBe(true);

    expect(fromJson.getSnapshot().dataSources).toEqual(serialized.dataSources);
    expect(fromPackage.getSnapshot().dataSources).toEqual(serialized.dataSources);
    expect(fromJson.serialize().dataSources).toEqual(serialized.dataSources);
    expect(fromPackage.serialize().dataSources).toEqual(serialized.dataSources);

    expect(Object.keys(fromPackage.getSnapshot().dataSources.bindings).sort()).toEqual(
      ["object-a", "object-b", childId].sort()
    );
    expect(fromPackage.getSnapshot().dataSources.bindings[childId]).toEqual({
      nodeId: childId,
      connectionId: "connection-a",
      deviceId: "valve-07"
    });
    expect(fromPackage.getSnapshot().dataSources.connections["connection-b"]?.auth).toEqual({
      kind: "api-key",
      credentialRef: "line-token",
      headerName: "X-API-Key"
    });

    fromJson.dispose();
    fromPackage.dispose();
    source.dispose();
  });

  it("keeps the project container layout unchanged while carrying v11 dataSources", () => {
    const source = createEditor();
    seedMultiSourceConfiguration(source);

    const exported = source.exportProject();

    expect(exported.manifest).toMatchObject({ version: 1, scenePath: "scene.json", completeness: "complete" });
    const entries = defaultArchiveAdapter.read(exported.packageBytes as Uint8Array);
    expect(entries.map((entry) => entry.path).sort()).toEqual([
      "assets/asset-a.glb",
      "assets/asset-b.glb",
      PROJECT_MANIFEST_PATH,
      PROJECT_SCENE_PATH
    ]);
    const scene = decodeArchiveJson(entries.find((entry) => entry.path === PROJECT_SCENE_PATH)!.bytes) as {
      version: number;
      dataSources: Record<string, unknown>;
    };
    expect(scene.version).toBe(11);
    expect(scene.dataSources).toEqual(source.serialize().dataSources);
    expect("queries" in scene.dataSources).toBe(false);
    source.dispose();
  });

  it("exports no runtime realtime responses, device names, test overrides, or credential secrets", async () => {
    const source = createEditor({
      credentials: [{ ref: "plant-token", label: "Plant token", available: true }],
      executor: async () => ({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([{
          deviceId: "pump-01",
          runningStatus: 1,
          runningStatusEnum: [{ value: 1, desc: "Running" }],
          data: [{ key: "temperature", desc: "Temperature", valueType: "number", value: 42.6, unit: "°C" }]
        }])
      })
    });
    seedMultiSourceConfiguration(source);
    await source.getDataService().refreshDeviceRealtime("connection-a");
    expect(source.getDataService().getNodeDeviceRealtime("object-a").status).toBe("ready");

    const run = source.getDataService().executeQueryDraft({
      connectionId: "connection-a",
      method: "GET",
      readOnly: true,
      path: "/devices",
      parameters: [{ name: "areaId", type: "string", defaultValue: "A" }]
    }, { overrides: { areaId: "SECRET-TEST-PARAM" } });
    expect(run.id).toBeTruthy();

    const exported = source.exportProject();
    const text = packageText(exported.packageBytes as Uint8Array);

    expect(exported.ok).toBe(true);
    expect(text).not.toContain("SECRET-TEST-PARAM");
    expect(text).not.toContain("runningStatusEnum");
    expect(text).not.toContain("42.6");
    expect(text).not.toContain("receivedAt");
    expect(text).not.toContain("deviceName");
    expect(text).not.toContain("executor");
    expect(text).not.toContain("AbortController");
    expect(text).toContain("plant-token");
    source.dispose();
  });

  it("exports a valid configuration while the service is unreachable", async () => {
    const source = createEditor({
      executor: async () => {
        throw new Error("network is down");
      }
    });
    seedMultiSourceConfiguration(source);
    await source.getDataService().refreshDeviceRealtime("connection-a");
    expect(source.getDataService().getNodeDeviceRealtime("object-a").status).toBe("error");

    const exported = source.exportProject();
    const restored = createEditor();
    const imported = restored.importProject(exported.packageBytes as Uint8Array);

    expect(exported.ok).toBe(true);
    expect(imported.ok).toBe(true);
    expect(restored.getSnapshot().dataSources).toEqual(source.getSnapshot().dataSources);
    expect(restored.getDataService().getNodeDeviceRealtime("object-a").status).toBe("idle");
    restored.dispose();
    source.dispose();
  });

  it("keeps previously authored assets, materials, and camera views through the same round-trip", () => {
    const source = createEditor();
    seedMultiSourceConfiguration(source);
    source.dispatch({
      type: "set-material",
      target: { kind: "object", objectId: "object-a" },
      material: { color: "#123456" }
    });
    source.dispatch({
      type: "create-camera-view",
      view: {
        id: "view-a",
        name: "Hero view",
        projection: { kind: "perspective", fov: 50 },
        position: [1, 2, 3],
        target: [0, 0, 0],
        near: 0.1,
        far: 100
      }
    });
    const packageBytes = source.exportProject().packageBytes as Uint8Array;
    const restored = createEditor();

    expect(restored.importProject(packageBytes).ok).toBe(true);
    expect(restored.getSnapshot().materials.assignments["object:object-a"]).toBeTruthy();
    expect(restored.getSnapshot().cameras["view-a"]).toMatchObject({ name: "Hero view" });
    expect(restored.getSnapshot().assets["asset-a"]).toMatchObject({ kind: "glb" });
    restored.dispose();
    source.dispose();
  });
});

describe("data configuration migration", () => {
  it("migrates a v1 scene without data sources and keeps the old scene", () => {
    const migrated = createEditor({ snapshot: createLegacyProofLoopSnapshot() }).getSnapshot();

    expect(migrated.version).toBe(11);
    expect(migrated.dataSources).toEqual({ connections: {}, bindings: {} });
    expect(migrated.objects["object-a"]).toMatchObject({ asset: { id: "asset-a" } });
    expect(migrated.nodes["object-a"].transform.position).toEqual([4, 5, 6]);
  });

  it("does not synthesize connections or bindings for v2-v8 snapshots", () => {
    const editor = createEditor();
    seedMultiSourceConfiguration(editor);
    const current = editor.serialize();
    const previousVersions = [8, 7, 6, 5, 4, 3, 2] as const;

    for (const version of previousVersions) {
      const { dataSources: _dataSources, ...rest } = current as unknown as Record<string, unknown>;
      const snapshot = { ...rest, version };
      const restored = createEditor({ snapshot: snapshot as never });
      expect(restored.getSnapshot().version).toBe(11);
      expect(restored.getSnapshot().dataSources).toEqual({ connections: {}, bindings: {} });
      expect(restored.getSnapshot().objects["object-a"]).toMatchObject({ asset: { id: "asset-a" } });
      expect(restored.getSnapshot().cameras["view-a"]).toBeUndefined();
      restored.dispose();
    }
    editor.dispose();
  });
});

function seedMultiSourceConfiguration(editor: ReturnType<typeof createEditor>): string {
  createConnection(editor, {
    id: "connection-a",
    name: "Plant API",
    baseUrl: "https://api.example.test/v1",
    auth: { kind: "bearer", credentialRef: "plant-token" }
  });
  createConnection(editor, {
    id: "connection-b",
    name: "Line API",
    baseUrl: "https://line.example.test",
    auth: { kind: "api-key", credentialRef: "line-token", headerName: "X-API-Key" }
  });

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
  const importedA = editor.dispatch({
    type: "import-glb",
    objectId: "object-a",
    name: "Pump A",
    asset: {
      id: "asset-a",
      source: new Uint8Array([1, 2, 3]),
      metadata: attachGlbImportManifestMetadata(undefined, manifest)
    },
    expandImportedTargets: true
  });
  if (!importedA.ok) throw new Error(importedA.error);
  const importedB = editor.dispatch({
    type: "import-glb",
    objectId: "object-b",
    name: "Line B",
    asset: { id: "asset-b", source: new Uint8Array([4, 5, 6]) }
  });
  if (!importedB.ok) throw new Error(importedB.error);

  const childNode = Object.values(editor.getSnapshot().nodes).find((node): node is SceneImportedGlbNode =>
    node.kind === "imported" && node.ownerObjectId === "object-a" && node.source.kind === "node"
  );
  if (!childNode) throw new Error("Expected imported child node.");

  for (const [nodeId, connectionId, deviceId] of [
    ["object-a", "connection-a", "pump-01"],
    [childNode.id, "connection-a", "valve-07"],
    ["object-b", "connection-b", "line-01"]
  ] as const) {
    const binding = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), { nodeId, connectionId, deviceId });
    if (!binding.ok) throw new Error(binding.problems.map((problem) => problem.message).join("\n"));
    const saved = editor.dispatch(binding.command);
    if (!saved.ok) throw new Error(saved.error);
  }
  return childNode.id;
}

function createConnection(
  editor: ReturnType<typeof createEditor>,
  connection: {
    id: string;
    name: string;
    baseUrl: string;
    auth: { kind: "bearer"; credentialRef: string } | { kind: "api-key"; credentialRef: string; headerName: string };
  }
): void {
  const result = editor.dispatch({
    type: "create-data-connection",
    connection: {
      ...connection,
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

function packageText(bytes: Uint8Array): string {
  const decoder = new TextDecoder();
  return defaultArchiveAdapter.read(bytes).map((entry) => decoder.decode(entry.bytes)).join("\n");
}
