import { describe, expect, it } from "vitest";
import {
  attachGlbImportManifestMetadata,
  buildSaveNodeDeviceBindingCommand,
  createEditor,
  createEmptySnapshot,
  createGlbImportManifest,
  getNodeDeviceBinding,
  type DataNodeDeviceRealtimeState,
  type DataRequestDescriptor,
  type DataRequestExecutor,
  type DataResponseDescriptor,
  type Editor,
  type SceneDataSources,
  type SceneImportedGlbNode
} from "../index";
import { decodeArchiveJson, defaultArchiveAdapter } from "../project/archive-adapter";
import { PROJECT_SCENE_PATH } from "../project/package-types";

/**
 * Cross-framework delivery contract.
 *
 * No framework appears in this file on purpose. React, Vue, and vanilla hosts
 * are all clients of the same durable v11 `dataSources` domain, the same host
 * executor seam, and the same unified `deviceRealtime` service. A project
 * configured in one host must restore in the next one with identical IDs,
 * device bindings, and live records, and a restored project must stay offline
 * until a host explicitly subscribes or refreshes.
 */
const CONNECTION_ID = "plant-api";
const OBJECT_ID = "plant-pump";
const DEVICE_ID = "plant-pump";
const CHILD_DEVICE_ID = "plant-impeller";
const SECRET = "plant-secret";

describe("cross-framework data source delivery", () => {
  it("carries a React-authored v11 project into a Vue host and a vanilla host with identical bindings and realtime reads", async () => {
    const reactHost = createConnectedHost();
    const authored = await authorDataProject(reactHost);
    const projectBytes = reactHost.editor.exportProject().packageBytes;
    expect(projectBytes).toBeInstanceOf(Uint8Array);

    // Vue receives the project package, not a reference to React's editor state.
    // The Vue host knows the credential reference but not the secret yet.
    const vueHost = createEditor({ credentials: [{ ref: "plant-token", label: "Plant token", available: false }] });
    const vueImport = vueHost.importProject(copyBytes(projectBytes as Uint8Array));
    expect(vueImport.ok).toBe(true);
    expect(vueImport.outcome).toEqual({ kind: "reconnect", missingCredentialCount: 1 });
    expect(vueHost.getSnapshot().dataSources).toEqual(authored.dataSources);
    expect(getNodeDeviceBinding(vueHost.getSnapshot(), OBJECT_ID)).toEqual({
      nodeId: OBJECT_ID,
      connectionId: CONNECTION_ID,
      deviceId: DEVICE_ID
    });
    expect(getNodeDeviceBinding(vueHost.getSnapshot(), authored.childId)).toEqual({
      nodeId: authored.childId,
      connectionId: CONNECTION_ID,
      deviceId: CHILD_DEVICE_ID
    });
    expect(reactHost.urls).toHaveLength(1);

    // Vue has no executor yet: configuration stays editable and subscribing surfaces
    // the missing host capability as a runtime problem, not a broken snapshot.
    const unsubVueOffline = vueHost.getDataService().subscribeNodeDeviceRealtime(OBJECT_ID, () => {});
    const offline = vueHost.getDataService().getNodeDeviceRealtime(OBJECT_ID);
    expect(offline.status).toBe("error");
    expect(offline.problems.map((problem) => problem.code)).toContain("executor-unavailable");
    expect(reactHost.urls).toHaveLength(1);

    // Supplying host capabilities repairs the live channel in place.
    const vueUrls: string[] = [];
    vueHost.getDataService().setHostCapabilities({
      executor: credentialCheckingExecutor(vueUrls),
      credentials: CREDENTIALS
    });
    await waitForNodeReady(vueHost, OBJECT_ID);
    expect(vueUrls).toEqual([authored.url]);
    expectNodeReadings(vueHost, authored);
    expect(vueHost.getSnapshot().dataSources).toEqual(authored.dataSources);
    unsubVueOffline();

    // The descriptor each host builds is the same request, not a reimplementation.
    expect(reactHost.requests).toHaveLength(1);
    expect(reactHost.requests[0]).toMatchObject({
      method: "GET",
      readOnly: true,
      credentialRef: "plant-token",
      auth: { kind: "bearer", credentialRef: "plant-token" }
    });

    // The same v11 JSON snapshot is all a vanilla (no DOM, no framework) host needs,
    // and remains completely offline until a consumer explicitly subscribes.
    const vanillaUrls: string[] = [];
    const vanilla = createEditor({
      snapshot: vueHost.serialize(),
      executor: credentialCheckingExecutor(vanillaUrls),
      credentials: CREDENTIALS
    });
    expect(vanilla.getSnapshot()).toEqual(vueHost.getSnapshot());
    expect(vanillaUrls).toEqual([]);

    const unsubVanilla = vanilla.getDataService().subscribeNodeDeviceRealtime(OBJECT_ID, () => {});
    const unsubVanillaChild = vanilla.getDataService().subscribeNodeDeviceRealtime(authored.childId, () => {});
    await waitForNodeReady(vanilla, OBJECT_ID);
    expect(vanillaUrls).toEqual([authored.url]);
    expectNodeReadings(vanilla, authored);
    expect(vanilla.getSnapshot().dataSources).toEqual(authored.dataSources);
    unsubVanilla();
    unsubVanillaChild();

    reactHost.editor.dispose();
    vueHost.dispose();
    vanilla.dispose();
  });

  it.each(["react", "vue", "vanilla"] as const)(
    "keeps a project arriving from a %s host repairable when its credential is missing",
    async (origin) => {
      const source = createConnectedHost();
      await authorDataProject(source);
      const bytes = copyBytes(source.editor.exportProject().packageBytes as Uint8Array);
      const arrivingSnapshot = origin === "vanilla" ? source.editor.serialize() : undefined;
      source.editor.dispose();

      // The receiving host knows the reference but cannot resolve the secret.
      const receiving = createEditor({
        ...(arrivingSnapshot ? { snapshot: arrivingSnapshot } : {}),
        credentials: [{ ref: "plant-token", label: "Plant token", available: false }]
      });
      if (!arrivingSnapshot) {
        const imported = receiving.importProject(bytes);
        expect(imported.ok).toBe(true);
        expect(imported.outcome).toEqual({ kind: "reconnect", missingCredentialCount: 1 });
      }
      expect(receiving.getSnapshot().dataSources.connections[CONNECTION_ID]?.auth).toEqual({
        kind: "bearer",
        credentialRef: "plant-token"
      });
      const urls: string[] = [];
      receiving.getDataService().setHostCapabilities({ executor: credentialCheckingExecutor(urls), credentials: [] });

      const unsub = receiving.getDataService().subscribeNodeDeviceRealtime(OBJECT_ID, () => {});
      const blocked = receiving.getDataService().getNodeDeviceRealtime(OBJECT_ID);
      expect(blocked.status).toBe("error");
      expect(blocked.problems.map((problem) => problem.code)).toContain("credential-unavailable");
      // A missing credential is a host capability gap, not a network call.
      expect(urls).toEqual([]);

      // Repair: the host supplies the credential and bumps the auth revision.
      receiving.getDataService().setHostCapabilities({
        credentials: [{ ref: "plant-token", label: "Plant token", available: true }],
        authRevision: receiving.getDataService().getAuthRevision() + 1
      });
      await waitForNodeReady(receiving, OBJECT_ID);
      expect(urls).toHaveLength(1);
      expect(fieldValue(receiving.getDataService().getNodeDeviceRealtime(OBJECT_ID), "temperature")).toBe(41.5);

      const serialized = JSON.stringify(receiving.serialize());
      expect(serialized).not.toContain(SECRET);
      expect(serialized).not.toContain("fixture-request-");
      unsub();
      receiving.dispose();
    }
  );

  it("keeps hosts without connections at zero requests on every entry point", () => {
    const requestedUrls: string[] = [];
    const countingExecutor: DataRequestExecutor = async (request) => {
      requestedUrls.push(request.url);
      return okResponse();
    };
    const emptySnapshotEditor = createEditor({ snapshot: createEmptySnapshot("empty-restored") });
    const serializedEmpty = emptySnapshotEditor.serialize();
    emptySnapshotEditor.dispose();
    const editors = ["fresh", "empty", "restored"].map((label) => createEditor({
      executor: countingExecutor,
      ...(label === "empty" ? { snapshot: createEmptySnapshot("empty-host") } : {}),
      ...(label === "restored" ? { snapshot: serializedEmpty } : {})
    }));
    for (const editor of editors) {
      expect(editor.getSnapshot().dataSources).toEqual({ connections: {}, bindings: {} });
      expect(editor.getDataService().getNodeDeviceRealtime("missing-node").status).toBe("unbound");
      const unsub = editor.getDataService().subscribeNodeDeviceRealtime("missing-node", () => {});
      unsub();
      editor.dispose();
    }
    const bare = createEditor();
    expect(bare.getDataService().getState().executorAvailable).toBe(false);
    expect(bare.getDataService().getNodeDeviceRealtime("missing-node").status).toBe("unbound");
    bare.dispose();
    expect(requestedUrls).toEqual([]);
  });

  it("keeps runtime realtime records and secrets out of snapshot, project package, and clipboard", async () => {
    const host = createConnectedHost();
    const authored = await authorDataProject(host);
    // Live subscription stays active briefly while checking runtime vs durable boundary.
    const unsub = host.editor.getDataService().subscribeNodeDeviceRealtime(OBJECT_ID, () => {});
    await waitForNodeReady(host.editor, OBJECT_ID);

    expect(host.editor.getSnapshot().dataSources).toEqual(authored.dataSources);

    const durable = JSON.stringify(host.editor.serialize());
    for (const forbidden of [SECRET, "fixture-request-", "41.5", "observedAt"]) {
      expect(durable).not.toContain(forbidden);
    }

    // The project package carries only the durable scene, never runtime values.
    const packageBytes = host.editor.exportProject().packageBytes;
    expect(packageBytes).toBeInstanceOf(Uint8Array);
    const packageEntries = defaultArchiveAdapter.read(packageBytes as Uint8Array);
    const sceneEntry = packageEntries.find((entry) => entry.path === PROJECT_SCENE_PATH)!;
    expect(decodeArchiveJson(sceneEntry.bytes)).toEqual(JSON.parse(durable));
    const packageText = new TextDecoder().decode(packageBytes as Uint8Array);
    for (const forbidden of [SECRET, "fixture-request-"]) {
      expect(packageText).not.toContain(forbidden);
    }

    // The runtime state genuinely holds the received sample while the durable domain does not.
    const runtime = host.editor.getDataService().getNodeDeviceRealtime(OBJECT_ID);
    expect(runtime.status).toBe("ready");
    expect(runtime.receivedAt).not.toBeNull();
    expect(fieldValue(runtime, "temperature")).toBe(41.5);

    host.editor.dispatch({ type: "select-node", nodeId: OBJECT_ID });
    const clipboardPayload = host.editor.operations.copy();
    expect(clipboardPayload).not.toBeNull();
    expect(clipboardPayload?.dataSources?.connections[CONNECTION_ID]?.auth).toEqual({
      kind: "bearer",
      credentialRef: "plant-token"
    });
    expect(Object.keys(clipboardPayload?.dataSources?.bindings ?? {}).sort()).toEqual(
      [authored.childId, OBJECT_ID].sort()
    );
    const clipboardText = JSON.stringify(clipboardPayload);
    for (const forbidden of [SECRET, "fixture-request-", "41.5"]) {
      expect(clipboardText).not.toContain(forbidden);
    }
    expect(host.editor.getSnapshot().dataSources).toEqual(authored.dataSources);
    unsub();
    host.editor.dispose();
  });
});

interface ConnectedHost {
  editor: Editor;
  urls: string[];
  requests: DataRequestDescriptor[];
}

const CREDENTIALS = [{ ref: "plant-token", label: "Plant token", available: true }] as const;

function createConnectedHost(): ConnectedHost {
  const urls: string[] = [];
  const requests: DataRequestDescriptor[] = [];
  const executor: DataRequestExecutor = async (request) => {
    requests.push(request);
    return credentialCheckingExecutor(urls)(request);
  };
  return { editor: createEditor({ executor, credentials: CREDENTIALS }), urls, requests };
}

async function authorDataProject(host: ConnectedHost): Promise<{
  dataSources: SceneDataSources;
  childId: string;
  url: string;
  temperature: number;
  rpm: number;
}> {
  const editor = host.editor;
  const connection = editor.dispatch({
    type: "create-data-connection",
    connection: {
      id: CONNECTION_ID,
      name: "Plant API",
      baseUrl: "https://plant.example.test/__fixtures__/http-data-source",
      auth: { kind: "bearer", credentialRef: "plant-token" },
      headers: { "X-Fixture-Probe": "cross-framework" },
      timeoutMs: 10_000,
      deviceEndpoints: {
        deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
        deviceRealtime: { method: "GET", readOnly: true, path: "/devices/realtime", parameters: [] }
      }
    }
  });
  if (!connection.ok) throw new Error(connection.error);
  const manifest = createGlbImportManifest({
    gltf: {
      parser: {
        json: {
          nodes: [{ name: "Impeller", mesh: 0 }],
          meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
          materials: [{ name: "Metal" }]
        }
      }
    }
  });
  const imported = editor.dispatch({
    type: "import-glb",
    objectId: OBJECT_ID,
    name: "Plant pump",
    asset: {
      id: "plant-pump-model",
      metadata: attachGlbImportManifestMetadata(undefined, manifest)
    },
    expandImportedTargets: true
  });
  if (!imported.ok) throw new Error(imported.error);
  const childNode = Object.values(editor.getSnapshot().nodes).find((node): node is SceneImportedGlbNode =>
    node.kind === "imported" && node.ownerObjectId === OBJECT_ID && node.importKey.includes("/node:nodes/")
  );
  if (!childNode) throw new Error("Expected imported child node.");
  editor.registerAsset({ id: "plant-pump-model", kind: "glb", label: "Plant pump.glb", source: new Uint8Array([103, 108, 84, 70]) });

  for (const [nodeId, deviceId] of [[OBJECT_ID, DEVICE_ID], [childNode.id, CHILD_DEVICE_ID]] as const) {
    const built = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
      nodeId,
      connectionId: CONNECTION_ID,
      deviceId
    });
    if (!built.ok) throw new Error(built.problems.map((problem) => problem.message).join("\n"));
    if (!editor.dispatch(built.command).ok) throw new Error("Failed to save binding.");
  }

  const unsub = editor.getDataService().subscribeNodeDeviceRealtime(OBJECT_ID, () => {});
  await waitForNodeReady(editor, OBJECT_ID);
  const objectState = editor.getDataService().getNodeDeviceRealtime(OBJECT_ID);
  const childState = editor.getDataService().getNodeDeviceRealtime(childNode.id);
  unsub();
  return {
    dataSources: editor.getSnapshot().dataSources,
    childId: childNode.id,
    url: host.urls[0]!,
    temperature: fieldValue(objectState, "temperature") as number,
    rpm: fieldValue(childState, "rpm") as number
  };
}

function credentialCheckingExecutor(urls: string[]): DataRequestExecutor {
  return async (request) => {
    urls.push(request.url);
    const headers: Record<string, string> = { ...request.headers };
    if (request.auth.kind === "bearer" && request.credentialRef === "plant-token") {
      headers.Authorization = `Bearer ${SECRET}`;
    }
    if (headers.Authorization !== `Bearer ${SECRET}`) {
      return { status: 401, contentType: "application/json", body: JSON.stringify({ error: "unauthorized" }) };
    }
    return okResponse(urls.length);
  };
}

function okResponse(requestCount = 1): DataResponseDescriptor {
  return {
    status: 200,
    contentType: "application/json",
    body: JSON.stringify([
      {
        deviceId: "valve-2",
        runningStatus: 0,
        runningStatusEnum: [{ value: 0, desc: "Stopped" }, { value: 1, desc: "Running" }],
        observedAt: "2026-04-01T08:00:00.000Z",
        data: [{ key: "temperature", desc: "Temperature", valueType: "number", value: 18, unit: "°C" }]
      },
      {
        deviceId: DEVICE_ID,
        runningStatus: 1,
        runningStatusEnum: [{ value: 0, desc: "Stopped" }, { value: 1, desc: "Running" }],
        observedAt: "2026-04-01T08:00:00.000Z",
        data: [
          { key: "temperature", desc: "Temperature", valueType: "number", value: 41.5, unit: "°C" },
          { key: "marker", desc: "Marker", valueType: "string", value: `fixture-request-${requestCount}` }
        ]
      },
      {
        deviceId: CHILD_DEVICE_ID,
        runningStatus: 1,
        runningStatusEnum: [{ value: 0, desc: "Stopped" }, { value: 1, desc: "Running" }],
        observedAt: "2026-04-01T08:00:00.000Z",
        data: [{ key: "rpm", desc: "Speed", valueType: "number", value: 1800, unit: "rpm" }]
      }
    ])
  };
}

function expectNodeReadings(editor: Editor, expected: { childId: string; temperature: number; rpm: number }): void {
  const objectState = editor.getDataService().getNodeDeviceRealtime(OBJECT_ID);
  const childState = editor.getDataService().getNodeDeviceRealtime(expected.childId);
  expect(objectState.status).toBe("ready");
  expect(objectState.deviceId).toBe(DEVICE_ID);
  expect(objectState.runningStatus).toBe(1);
  expect(fieldValue(objectState, "temperature")).toBe(expected.temperature);
  expect(childState.status).toBe("ready");
  expect(childState.deviceId).toBe(CHILD_DEVICE_ID);
  expect(fieldValue(childState, "rpm")).toBe(expected.rpm);
}

function fieldValue(state: DataNodeDeviceRealtimeState, key: string): string | number | boolean | null {
  const field = state.data.find((candidate) => candidate.key === key);
  if (!field) throw new Error(`Field ${key} is not part of realtime data for ${state.nodeId}.`);
  return field.value;
}

async function waitForNodeReady(editor: Editor, nodeId: string): Promise<void> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < 2_000) {
    if (editor.getDataService().getNodeDeviceRealtime(nodeId).status === "ready") {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`Node ${nodeId} never became ready: ${JSON.stringify(editor.getDataService().getNodeDeviceRealtime(nodeId))}`);
}

function copyBytes(bytes: Uint8Array): Uint8Array {
  return new Uint8Array(bytes);
}
