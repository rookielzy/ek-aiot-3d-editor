import { describe, expect, it } from "vitest";
import { createEditor } from "../editor/create-editor";
import type { SceneSnapshot } from "../snapshot/types";
import {
  buildSaveDataDeviceEndpointCommand,
  buildSaveNodeDeviceBindingCommand
} from "../index";
import { encodeArchiveJson, defaultArchiveAdapter } from "./archive-adapter";
import type { DataCredentialDescriptor } from "../data-sources/types";

const PROJECT_MANIFEST = {
  version: 1,
  scenePath: "scene.json",
  completeness: "complete",
  assets: {}
};

describe("project restore reporting (v11)", () => {
  it("opens a scene with a binding pointing to a missing connection as a non-fatal warning and allows repair", () => {
    const editor = createEditor();
    const packageBytes = packageWithScene(withMissingConnectionBinding(healthyScene()));

    const result = editor.importProject(packageBytes);

    expect(result.ok).toBe(true);
    expect(result.outcome?.kind).toBe("config-error");
    expect(result.problems).toMatchObject([expect.objectContaining({
      code: "project-data-config-invalid",
      source: "validation"
    })]);
    expect(result.problems[0]!.message).toContain("connection-missing");
    expect(editor.getSnapshot().objects["object-a"]).toBeDefined();
    expect(editor.getSnapshot().dataSources.bindings["object-a"]?.connectionId).toBe("connection-missing");

    // User can repair inside the editor by unbinding or recreating the connection.
    expect(editor.dispatch({ type: "delete-node-device-binding", nodeId: "object-a" }).ok).toBe(true);
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toBeUndefined();
    editor.dispose();
  });

  it("opens a scene whose bound connection lacks standard endpoints as a non-fatal warning and allows step-by-step repair", () => {
    const editor = createEditor();
    const scene = healthyScene();
    const incompleteScene: SceneSnapshot = {
      ...scene,
      dataSources: {
        ...scene.dataSources,
        connections: {
          "connection-a": {
            ...scene.dataSources.connections["connection-a"]!,
            deviceEndpoints: {}
          }
        }
      }
    };

    const result = editor.importProject(packageWithScene(incompleteScene));

    expect(result.ok).toBe(true);
    expect(result.outcome?.kind).toBe("config-error");
    expect(result.problems).toMatchObject([expect.objectContaining({
      code: "project-data-config-invalid",
      source: "validation"
    })]);
    expect(editor.getSnapshot().dataSources.bindings["object-a"]?.deviceId).toBe("pump-01");

    // Step 1: configure deviceList (still incomplete until deviceRealtime is also saved)
    const saveList = buildSaveDataDeviceEndpointCommand(editor.getSnapshot(), "connection-a", "deviceList", {
      method: "GET",
      readOnly: true,
      path: "/devices",
      parameters: []
    });
    expect(saveList.ok).toBe(true);
    if (saveList.ok) {
      expect(editor.dispatch(saveList.command).ok).toBe(true);
    }

    // Step 2: configure deviceRealtime -> configuration is now completely healthy
    const saveRealtime = buildSaveDataDeviceEndpointCommand(editor.getSnapshot(), "connection-a", "deviceRealtime", {
      method: "GET",
      readOnly: true,
      path: "/devices/realtime",
      parameters: []
    });
    expect(saveRealtime.ok).toBe(true);
    if (saveRealtime.ok) {
      expect(editor.dispatch(saveRealtime.command).ok).toBe(true);
    }
    expect(editor.getSnapshot().dataSources.connections["connection-a"]?.deviceEndpoints?.deviceRealtime?.path).toBe("/devices/realtime");
    editor.dispose();
  });

  it("reports a corrupt archive as a package problem rather than a config error", () => {
    const editor = createEditor();

    const result = editor.importProject(new Uint8Array([0, 1, 2]));

    expect(result.ok).toBe(false);
    expect(result.outcome?.kind).toBe("package-error");
    expect(result.problems).toMatchObject([expect.objectContaining({ code: "project-archive-invalid" })]);
    editor.dispose();
  });

  it("rejects structurally corrupt data configuration (id mismatch, extra binding fields, or legacy queries) as package-error", () => {
    const editor = createEditor();
    const scene = healthyScene();

    const idMismatch = {
      ...scene,
      dataSources: {
        ...scene.dataSources,
        connections: {
          "connection-a": { ...scene.dataSources.connections["connection-a"]!, id: "connection-other" }
        }
      }
    };
    const r1 = editor.importProject(packageWithScene(idMismatch));
    expect(r1.ok).toBe(false);
    expect(r1.outcome?.kind).toBe("package-error");
    expect(r1.problems).toMatchObject([expect.objectContaining({ code: "project-scene-invalid" })]);

    const extraBindingField = {
      ...scene,
      dataSources: {
        ...scene.dataSources,
        bindings: {
          "object-a": {
            ...scene.dataSources.bindings["object-a"]!,
            deviceName: "Pump 1"
          }
        }
      }
    };
    const r2 = editor.importProject(packageWithScene(extraBindingField));
    expect(r2.ok).toBe(false);
    expect(r2.outcome?.kind).toBe("package-error");

    const legacyQueries = {
      ...scene,
      dataSources: {
        ...scene.dataSources,
        queries: {}
      }
    };
    const r3 = editor.importProject(packageWithScene(legacyQueries));
    expect(r3.ok).toBe(false);
    expect(r3.outcome?.kind).toBe("package-error");

    editor.dispose();
  });

  it("restores a valid configuration without credentials and reports that a reconnect is required", () => {
    const source = createEditor();
    seedRestorableConfiguration(source);
    const packageBytes = source.exportProject().packageBytes as Uint8Array;
    source.dispose();

    const editor = createEditor({ credentials: [] });
    const result = editor.importProject(packageBytes);

    expect(result.ok).toBe(true);
    expect(result.outcome).toMatchObject({ kind: "reconnect", missingCredentialCount: 1 });
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "connection-a",
      deviceId: "pump-01"
    });
    editor.dispose();
  });

  it("restores a valid configuration with its credential as clean", () => {
    const source = createEditor();
    seedRestorableConfiguration(source);
    const packageBytes = source.exportProject().packageBytes as Uint8Array;
    source.dispose();

    const editor = createEditor({
      credentials: [credential(true)]
    });
    const result = editor.importProject(packageBytes);

    expect(result.ok).toBe(true);
    expect(result.outcome).toMatchObject({ kind: "none", missingCredentialCount: 0 });
    editor.dispose();
  });

  it("reports a restored configuration as clean when it needs no credential", () => {
    const source = createEditor();
    seedRestorableConfiguration(source, { auth: { kind: "none" } });
    const packageBytes = source.exportProject().packageBytes as Uint8Array;
    source.dispose();

    const editor = createEditor();
    const result = editor.importProject(packageBytes);

    expect(result.outcome).toMatchObject({ kind: "none", missingCredentialCount: 0 });
    editor.dispose();
  });
});

function credential(available: boolean): DataCredentialDescriptor {
  return { ref: "plant-token", label: "Plant token", available };
}

function healthyScene(): SceneSnapshot {
  const editor = createEditor();
  seedRestorableConfiguration(editor);
  const snapshot = editor.getSnapshot();
  editor.dispose();
  return snapshot;
}

function seedRestorableConfiguration(
  editor: ReturnType<typeof createEditor>,
  options: { auth?: { kind: "none" } | { kind: "bearer"; credentialRef: string } } = {}
): void {
  const connection = editor.dispatch({
    type: "create-data-connection",
    connection: {
      id: "connection-a",
      name: "Plant API",
      baseUrl: "https://api.example.test/v1",
      auth: options.auth ?? { kind: "bearer", credentialRef: "plant-token" },
      headers: {},
      timeoutMs: 10_000,
      deviceEndpoints: {
        deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
        deviceRealtime: { method: "GET", readOnly: true, path: "/devices/realtime", parameters: [] }
      }
    }
  });
  if (!connection.ok) throw new Error(connection.error);
  editor.dispatch({
    type: "import-glb",
    objectId: "object-a",
    name: "Pump A",
    asset: { id: "asset-a", source: new Uint8Array([1, 2, 3]) }
  });
  const binding = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
    nodeId: "object-a",
    connectionId: "connection-a",
    deviceId: "pump-01"
  });
  if (!binding.ok) throw new Error(binding.problems.map((problem) => problem.message).join("\n"));
  const savedBinding = editor.dispatch(binding.command);
  if (!savedBinding.ok) throw new Error(savedBinding.error);
}

function withMissingConnectionBinding(scene: SceneSnapshot): SceneSnapshot {
  return {
    ...scene,
    dataSources: {
      ...scene.dataSources,
      bindings: {
        "object-a": {
          nodeId: "object-a",
          connectionId: "connection-missing",
          deviceId: "pump-01"
        }
      }
    }
  };
}

function packageWithScene(scene: unknown): Uint8Array {
  const assets = scene && typeof scene === "object" && "assets" in scene && scene.assets && typeof scene.assets === "object"
    ? Object.fromEntries(Object.entries(scene.assets).map(([assetId, asset]) => [assetId, {
      id: assetId,
      kind: (asset as { kind: string }).kind,
      payloadPath: `assets/${assetId}.bin`
    }]))
    : {};
  return defaultArchiveAdapter.write([
    { path: "project.json", bytes: encodeArchiveJson({ ...PROJECT_MANIFEST, assets }) },
    { path: "scene.json", bytes: encodeArchiveJson(scene) },
    ...Object.keys(assets).map((assetId) => ({ path: `assets/${assetId}.bin`, bytes: new Uint8Array([1, 2, 3]) }))
  ]);
}
