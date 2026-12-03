import { runMenuCommand } from "./support/workbench-menu";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { markRaw, nextTick } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  attachGlbImportManifestMetadata,
  buildDataConfigProblems,
  buildSaveDataDeviceEndpointCommand,
  buildSaveNodeDeviceBindingCommand,
  createEditor,
  createGlbImportManifest,
  findBoundNodeIdsByDevice,
  getNodeDeviceBinding,
  listNodeDeviceBindings,
  type RendererLike
} from "@ek-aiot/3d-editor-core";
import { decodeArchiveJson, defaultArchiveAdapter, encodeArchiveJson } from "../../core/src/project/archive-adapter";
import { PROJECT_SCENE_PATH } from "../../core/src/project/package-types";
import EditorWorkbench from "../src/components/EditorWorkbench.vue";
import "./support/inspector-controls";

/**
 * Mirror of the React handoff suite: a v11 project authored with standard
 * device endpoints, top-level and internal child device bindings, and data
 * display cards opens in the Vue Workbench, reports reconnect when credentials
 * are missing, stays editable, and recovers through host capabilities without
 * duplicating any core algorithm in the adapter.
 */
describe("Vue Workbench receives a project authored in another host", () => {
  let wrapper: VueWrapper | null = null;
  let editor: ReturnType<typeof createEditor> | null = null;

  beforeEach(() => {
    window.localStorage.removeItem("ek-aiot.workbench.locale");
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
    editor?.dispose();
    editor = null;
    vi.unstubAllGlobals();
  });

  it("opens a foreign v11 project, reports the reconnect, and repairs it with host capabilities", async () => {
    const { bytes: packageBytes, childNodeId } = authoredProjectPackage();
    const urls: string[] = [];
    editor = createEditor({ credentials: [{ ref: "plant-token", label: "Plant token", available: false }] });
    wrapper = mount(EditorWorkbench, {
      props: { editor: markRaw(editor), rendererFactory: fakeRenderer, locale: "en" },
      attachTo: document.body
    });

    await openPackage(wrapper, packageBytes);

    // Restore feedback names a reconnect and preserves top-level + child bindings.
    expect(projectStatus(wrapper).textContent).toMatch(/reconnection required/i);
    expect(editor.getSnapshot().dataSources.bindings["plant-pump"]).toEqual({
      nodeId: "plant-pump",
      connectionId: "plant-api",
      deviceId: "pump-01"
    });
    expect(editor.getSnapshot().dataSources.bindings[childNodeId]).toEqual({
      nodeId: childNodeId,
      connectionId: "plant-api",
      deviceId: "impeller-01"
    });

    // The data panel opens for repair with standard endpoints only (no legacy query rows).
    await clickButton(wrapper, /^Data \d/);
    expect(wrapper.text()).toContain("Plant API");
    expect(wrapper.find('[aria-label="Configure device list for Plant API"]').exists()).toBe(true);
    expect(wrapper.find('[aria-label="Configure device realtime data for Plant API"]').exists()).toBe(true);
    expect(wrapper.find(".ek-workbench__data-queries").exists()).toBe(false);
    expect(wrapper.findAll("button").some((b) => b.text().trim() === "Start data preview")).toBe(false);

    // Host repair happens outside reactive props; the workbench and core service follow it.
    editor.getDataService().setHostCapabilities({
      executor: async (request) => {
        urls.push(request.url);
        const headers: Record<string, string> = { ...request.headers };
        if (request.credentialRef === "plant-token") headers.Authorization = "Bearer plant-secret";
        if (request.url.endsWith("/devices")) {
          return okListResponse();
        }
        return okRealtimeResponse();
      },
      credentials: [{ ref: "plant-token", label: "Plant token", available: true }]
    });

    await editor.getDataService().refreshDeviceRealtime("plant-api");
    const liveOwner = editor.getDataService().getNodeDeviceRealtime("plant-pump");
    expect(liveOwner.status).toBe("ready");
    expect(liveOwner.device?.deviceId).toBe("pump-01");
    expect(liveOwner.data.find((field) => field.key === "temperature")?.value).toBe(41.5);

    const liveChild = editor.getDataService().getNodeDeviceRealtime(childNodeId);
    expect(liveChild.status).toBe("ready");
    expect(liveChild.device?.deviceId).toBe("impeller-01");
    expect(urls.some((url) => url.endsWith("/realtime"))).toBe(true);

    expect(editor.getSnapshot().dataSources.connections["plant-api"]?.auth).toEqual({
      kind: "bearer",
      credentialRef: "plant-token"
    });
    expect(JSON.stringify(editor.serialize())).not.toContain("plant-secret");
  }, 20000);

  it("reports damaged durable data configuration as repairable damage, not a bad file", async () => {
    const { bytes } = authoredProjectPackage();
    const broken = stripConnectionFromPackage(bytes);
    editor = createEditor({ credentials: [] });
    wrapper = mount(EditorWorkbench, {
      props: { editor: markRaw(editor), rendererFactory: fakeRenderer, locale: "en" },
      attachTo: document.body
    });

    await openPackage(wrapper, broken);

    const status = projectStatus(wrapper);
    expect(status.textContent).toMatch(/damaged/i);
    expect(status.textContent).not.toMatch(/Project open failed/i);
    // The scene still opens so the user can repair it.
    expect(editor.getSnapshot().objects["plant-pump"]).toBeDefined();
    expect(buildDataConfigProblems(editor.getSnapshot()).some((problem) => problem.code === "config-connection-missing")).toBe(true);
  }, 20000);

  it("round-trips v11 snapshots and cross-editor clipboard payloads including GLB internal child bindings", async () => {
    const { snapshot: foreignSnapshot, childNodeId } = authoredProjectPackage();
    const foreign = createEditor({
      snapshot: foreignSnapshot,
      credentials: [{ ref: "plant-token", label: "Plant token", available: true }]
    });

    // 1. v11 snapshot serialize/restore inside Vue Workbench preserves all connections, bindings, and cards.
    editor = createEditor({
      snapshot: foreign.serialize(),
      credentials: [{ ref: "plant-token", label: "Plant token", available: true }]
    });
    wrapper = mount(EditorWorkbench, {
      props: { editor: markRaw(editor), rendererFactory: fakeRenderer, locale: "en" },
      attachTo: document.body
    });
    await settle();

    expect(editor.getSnapshot().version).toBe(11);
    expect(editor.getSnapshot().dataSources).toEqual(foreign.getSnapshot().dataSources);
    expect(listNodeDeviceBindings(editor.getSnapshot())).toEqual([
      { nodeId: "plant-pump", connectionId: "plant-api", deviceId: "pump-01" },
      { nodeId: childNodeId, connectionId: "plant-api", deviceId: "impeller-01" }
    ]);
    expect(findBoundNodeIdsByDevice(editor.getSnapshot(), "plant-api", "impeller-01")).toEqual([childNodeId]);

    // 2. Cross-editor clipboard copy from foreign editor -> paste into fresh Vue-hosted editor
    // carries top-level GLB object, internal child node, both device bindings, and data source.
    foreign.dispatch({ type: "select-node", nodeId: "plant-pump" });
    const clipboardPayload = foreign.operations.copy();
    expect(clipboardPayload).not.toBeNull();
    expect(JSON.stringify(clipboardPayload)).not.toContain("plant-secret");

    wrapper.unmount();
    wrapper = null;
    editor.dispose();

    editor = createEditor({ credentials: [{ ref: "plant-token", label: "Plant token", available: true }] });
    const sourceAsset = foreign.getSnapshot().assets["plant-pump-model"]!;
    expect(editor.dispatch({
      type: "register-asset",
      asset: {
        ...sourceAsset,
        source: new Uint8Array([103, 108, 84, 70])
      }
    }).ok).toBe(true);
    wrapper = mount(EditorWorkbench, {
      props: { editor: markRaw(editor), rendererFactory: fakeRenderer, locale: "en" },
      attachTo: document.body
    });
    await settle();

    const pasted = editor.operations.paste(clipboardPayload!);
    expect(pasted.ok, pasted.error).toBe(true);
    await settle();

    const pastedSnap = editor.getSnapshot();
    expect(pastedSnap.dataSources.connections["plant-api"]).toEqual(foreign.getSnapshot().dataSources.connections["plant-api"]);
    const pastedObject = Object.values(pastedSnap.nodes).find((node) => node.kind === "object" && node.name === "Plant pump");
    const pastedChild = Object.values(pastedSnap.nodes).find((node) => node.kind === "imported" && node.source.kind === "node");
    expect(pastedObject).toBeDefined();
    expect(pastedChild).toBeDefined();
    expect(getNodeDeviceBinding(pastedSnap, pastedObject!.id)).toEqual({
      nodeId: pastedObject!.id,
      connectionId: "plant-api",
      deviceId: "pump-01"
    });
    expect(getNodeDeviceBinding(pastedSnap, pastedChild!.id)).toEqual({
      nodeId: pastedChild!.id,
      connectionId: "plant-api",
      deviceId: "impeller-01"
    });

    const exportedBack = editor.exportProject().packageBytes as Uint8Array;
    const roundTrip = createEditor({ credentials: [{ ref: "plant-token", label: "Plant token", available: true }] });
    const restored = roundTrip.importProject(new Uint8Array(exportedBack));
    expect(restored.ok).toBe(true);
    expect(restored.outcome).toMatchObject({ kind: "none", missingCredentialCount: 0 });
    expect(roundTrip.getSnapshot().dataSources).toEqual(pastedSnap.dataSources);

    roundTrip.dispose();
    foreign.dispose();
  }, 20000);

  it("opens packages with incomplete-endpoint data sources non-fatally with warnings and allows endpoint repair", async () => {
    const { bytes, childNodeId } = authoredProjectPackage();
    const incomplete = stripRealtimeEndpointFromPackage(bytes);
    editor = createEditor({ credentials: [{ ref: "plant-token", label: "Plant token", available: true }] });
    wrapper = mount(EditorWorkbench, {
      props: { editor: markRaw(editor), rendererFactory: fakeRenderer, locale: "en" },
      attachTo: document.body
    });

    await openPackage(wrapper, incomplete);

    const status = projectStatus(wrapper);
    expect(status.textContent).toMatch(/damaged/i);
    expect(status.textContent).not.toMatch(/Project open failed/i);
    expect(editor.getSnapshot().objects["plant-pump"]).toBeDefined();
    expect(getNodeDeviceBinding(editor.getSnapshot(), "plant-pump")?.deviceId).toBe("pump-01");
    expect(getNodeDeviceBinding(editor.getSnapshot(), childNodeId)?.deviceId).toBe("impeller-01");
    expect(
      buildDataConfigProblems(editor.getSnapshot()).some((problem) => problem.code === "config-connection-endpoints-incomplete")
    ).toBe(true);

    const repair = buildSaveDataDeviceEndpointCommand(editor.getSnapshot(), "plant-api", "deviceRealtime", {
      method: "GET",
      readOnly: true,
      path: "/realtime",
      parameters: []
    });
    expect(repair.ok).toBe(true);
    if (repair.ok) {
      expect(editor.dispatch(repair.command).ok).toBe(true);
    }
    expect(
      buildDataConfigProblems(editor.getSnapshot()).some((problem) => problem.code === "config-connection-endpoints-incomplete")
    ).toBe(false);
  }, 20000);
});

/** Remove `deviceRealtime` from the saved connection so its dual endpoints are incomplete. */
function stripRealtimeEndpointFromPackage(bytes: Uint8Array): Uint8Array {
  const entries = defaultArchiveAdapter.read(bytes);
  const sceneEntry = entries.find((entry) => entry.path === PROJECT_SCENE_PATH)!;
  const scene = decodeArchiveJson(sceneEntry.bytes) as {
    dataSources: {
      connections: Record<string, { deviceEndpoints?: Record<string, unknown> }>;
    };
  };
  delete scene.dataSources.connections["plant-api"]?.deviceEndpoints?.deviceRealtime;
  return defaultArchiveAdapter.write(entries.map((entry) => entry.path === PROJECT_SCENE_PATH
    ? { path: entry.path, bytes: encodeArchiveJson(scene) }
    : entry));
}

/** Remove the saved connection so the bindings dangle, keeping everything else intact. */
function stripConnectionFromPackage(bytes: Uint8Array): Uint8Array {
  const entries = defaultArchiveAdapter.read(bytes);
  const sceneEntry = entries.find((entry) => entry.path === PROJECT_SCENE_PATH)!;
  const scene = decodeArchiveJson(sceneEntry.bytes) as {
    dataSources: { connections: Record<string, unknown> };
  };
  scene.dataSources.connections = {};
  return defaultArchiveAdapter.write(entries.map((entry) => entry.path === PROJECT_SCENE_PATH
    ? { path: entry.path, bytes: encodeArchiveJson(scene) }
    : entry));
}

function authoredProjectPackage(): { bytes: Uint8Array; snapshot: ReturnType<ReturnType<typeof createEditor>["serialize"]>; childNodeId: string } {
  const source = createEditor();
  const connection = source.dispatch({
    type: "create-data-connection",
    connection: {
      id: "plant-api",
      name: "Plant API",
      baseUrl: "https://plant.example.test/__fixtures__/http-data-source",
      auth: { kind: "bearer", credentialRef: "plant-token" },
      headers: {},
      timeoutMs: 10_000,
      deviceEndpoints: {
        deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
        deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] }
      }
    }
  });
  if (!connection.ok) throw new Error(connection.error);
  const imported = source.dispatch({
    type: "import-glb",
    objectId: "plant-pump",
    name: "Plant pump",
    expandImportedTargets: true,
    asset: {
      id: "plant-pump-model",
      source: new Uint8Array([103, 108, 84, 70]),
      metadata: attachGlbImportManifestMetadata(undefined, createGlbImportManifest({
        gltf: {
          parser: {
            json: {
              nodes: [{ name: "Impeller", mesh: 0 }],
              meshes: [{ name: "ImpellerMesh", primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
              materials: [{ name: "Default" }]
            }
          }
        }
      }))
    }
  });
  if (!imported.ok) throw new Error(imported.error);
  const childNode = Object.values(source.getSnapshot().nodes).find((node) =>
    node.kind === "imported" && node.ownerObjectId === "plant-pump" && node.source.kind === "node"
  );
  if (!childNode) throw new Error("Expected an imported child node.");

  const ownerBinding = buildSaveNodeDeviceBindingCommand(source.getSnapshot(), {
    nodeId: "plant-pump",
    connectionId: "plant-api",
    deviceId: "pump-01"
  });
  if (!ownerBinding.ok) throw new Error(ownerBinding.problems.map((problem) => problem.message).join("\n"));
  if (!source.dispatch(ownerBinding.command).ok) throw new Error("Failed to save owner binding.");

  const childBinding = buildSaveNodeDeviceBindingCommand(source.getSnapshot(), {
    nodeId: childNode.id,
    connectionId: "plant-api",
    deviceId: "impeller-01"
  });
  if (!childBinding.ok) throw new Error(childBinding.problems.map((problem) => problem.message).join("\n"));
  if (!source.dispatch(childBinding.command).ok) throw new Error("Failed to save child binding.");

  if (!source.dispatch({
    type: "create-data-display",
    nodeId: "card-temp",
    name: "Plant pump · Temperature",
    source: { connectionId: "plant-api", deviceId: "pump-01", fieldKey: "temperature" }
  }).ok) {
    throw new Error("Failed to create data display card.");
  }

  const snapshot = source.serialize();
  const bytes = source.exportProject().packageBytes;
  if (!(bytes instanceof Uint8Array)) throw new Error("Expected a synchronous project package.");
  source.dispose();
  return { bytes, snapshot, childNodeId: childNode.id };
}

function okListResponse() {
  return {
    status: 200,
    contentType: "application/json",
    body: JSON.stringify([
      { deviceId: "pump-01", deviceName: "Plant pump" },
      { deviceId: "impeller-01", deviceName: "Impeller sensor" }
    ])
  };
}

function okRealtimeResponse() {
  return {
    status: 200,
    contentType: "application/json",
    body: JSON.stringify([
      {
        deviceId: "pump-01",
        runningStatus: 1,
        runningStatusEnum: [{ value: 1, desc: "Running" }],
        data: [{ key: "temperature", desc: "Temperature", valueType: "number", value: 41.5, unit: "°C" }]
      },
      {
        deviceId: "impeller-01",
        runningStatus: 1,
        runningStatusEnum: [{ value: 1, desc: "Spinning" }],
        data: [{ key: "vibration", desc: "Vibration", valueType: "number", value: 2.4, unit: "mm/s" }]
      }
    ])
  };
}

async function openPackage(wrapper: VueWrapper, bytes: Uint8Array): Promise<void> {
  await runMenuCommand(wrapper, "Project menu", "Open");
  const input = wrapper.get(".ek-workbench__file-input");
  const file = new File([bytes], "handoff.ek3d", { type: "application/octet-stream" });
  Object.defineProperty(input.element, "files", { value: [file as unknown as File], configurable: true });
  await input.trigger("change");
  await waitFor(() => !/Opening/.test(projectStatus(wrapper).textContent ?? ""));
}

function projectStatus(wrapper: VueWrapper): HTMLElement {
  return wrapper.get(".ek-workbench__toolbar-status").element as HTMLElement;
}

async function clickButton(wrapper: VueWrapper, label: string | RegExp): Promise<void> {
  const button = wrapper.findAll("button").find((candidate) => {
    const accessible = candidate.attributes("aria-label") ?? candidate.text().trim();
    return typeof label === "string" ? accessible === label : label.test(accessible);
  });
  if (!button) {
    throw new Error(`Button ${String(label)} not found. Buttons: ${
      wrapper.findAll("button").map((item) => item.attributes("aria-label") ?? item.text().trim()).join(" | ")
    }`);
  }
  await button.trigger("click");
  await settle();
}

async function waitFor(assertion: () => boolean, timeout = 4000): Promise<void> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeout) {
    if (assertion()) return;
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  await settle();
  if (!assertion()) {
    throw new Error("Condition never became true");
  }
}

async function settle(): Promise<void> {
  await flushPromises();
  await nextTick();
  await nextTick();
}

function fakeRenderer(container: HTMLElement): RendererLike {
  return {
    domElement: container.ownerDocument.createElement("canvas"),
    setSize() {},
    render() {},
    dispose() {}
  };
}
