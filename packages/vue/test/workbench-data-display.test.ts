import { mount } from "@vue/test-utils";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from "three";
import { markRaw, nextTick } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AssetResolverBridge,
  attachGlbImportManifestMetadata,
  buildSaveNodeDeviceBindingCommand,
  createEditor,
  createGlbImportManifest,
  type DataDeviceRealtimeItem,
  type DataRequestExecutor,
  type EditorRuntime,
  type RendererLike
} from "@ek-aiot/3d-editor-core";
import EditorWorkbench from "../src/components/EditorWorkbench.vue";

describe("Vue data display unified realtime subscription", () => {
  beforeEach(() => {
    window.localStorage.removeItem("ek-aiot.workbench.locale");
    vi.stubGlobal("fetch", vi.fn());
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("shares a single core deviceRealtime request across multiple cards, inspector browsing, and host subscribers", async () => {
    let temperature = 21.5;
    const realtimePaths: string[] = [];
    const executor = vi.fn<DataRequestExecutor>(async (request) => {
      const path = new URL(request.url).pathname;
      if (path === "/realtime") {
        realtimePaths.push(path);
        return jsonResponse(realtimePayload(temperature));
      }
      return jsonResponse([{ deviceId: "pump-1", deviceName: "Water pump 1" }]);
    });
    const editor = createEditor({ executor });
    seedConnection(editor, "GET");
    editor.dispatch({
      type: "create-data-display",
      nodeId: "card-temp",
      name: "Water pump 1 · Temperature",
      source: { connectionId: "plant", deviceId: "pump-1", fieldKey: "temperature" }
    });
    editor.dispatch({
      type: "create-data-display",
      nodeId: "card-status",
      name: "Water pump 1 · Running status",
      source: { connectionId: "plant", deviceId: "pump-1", fieldKey: null }
    });

    const hostReads: number[] = [];
    const unsubHost = editor.getDataService!().subscribeDeviceRealtimeDevice("plant", "pump-1", (state) => {
      const temp = state.data.find((field) => field.key === "temperature")?.value;
      if (typeof temp === "number") hostReads.push(temp);
    });

    const wrapper = mount(EditorWorkbench, {
      props: { editor: markRaw(editor), locale: "en", rendererFactory: fakeRenderer },
      attachTo: document.body
    });
    await flushVue();

    // Two data-display cards + host subscriber share ONE single /realtime request.
    expect(realtimePaths).toHaveLength(1);
    expect(hostReads).toEqual([21.5]);

    await clickTab(wrapper, "Data display");
    expect(realtimePaths).toHaveLength(1);
    expect(wrapper.get('[aria-label="Canvas text"]').text().trim()).toBe("Running");

    await clickButton(wrapper, "Water pump 1 · Temperature");
    expect(realtimePaths).toHaveLength(1);
    expect(wrapper.get('[aria-label="Canvas text"]').text().trim()).toBe("21.5");

    // Core polls once at 5 seconds and updates both card preview and host subscriber.
    temperature = 25.0;
    await vi.advanceTimersByTimeAsync(5_000);
    await flushVue();
    expect(realtimePaths).toHaveLength(2);
    expect(wrapper.get('[aria-label="Canvas text"]').text().trim()).toBe("25");
    expect(hostReads.at(-1)).toBe(25.0);

    // Manual Refresh button delegates to core.
    temperature = 27.5;
    await clickButton(wrapper, "Refresh values");
    expect(realtimePaths).toHaveLength(3);
    expect(wrapper.get('[aria-label="Canvas text"]').text().trim()).toBe("27.5");

    // Restoring a snapshot resets device reads and refreshes active subscriptions.
    temperature = 29.0;
    const saved = editor.serialize();
    expect(JSON.stringify(saved)).not.toContain("runningStatusEnum");
    editor.restore(saved);
    await flushVue();
    expect(realtimePaths).toHaveLength(4);
    expect(wrapper.get('[aria-label="Canvas text"]').text().trim()).toBe("29");

    // Removing cards + unsubscribing host stops polling completely.
    editor.dispatch({ type: "delete-nodes", nodeIds: ["card-temp", "card-status"] });
    unsubHost();
    await flushVue();
    await vi.advanceTimersByTimeAsync(20_000);
    await flushVue();
    expect(realtimePaths).toHaveLength(4);

    wrapper.unmount();
    editor.dispose();
  });

  it("runs POST deviceRealtime once on demand without auto-polling and refreshes explicitly", async () => {
    let temperature = 15;
    let realtimeCalls = 0;
    const executor = vi.fn<DataRequestExecutor>(async (request) => {
      const path = new URL(request.url).pathname;
      if (path === "/realtime") {
        realtimeCalls += 1;
        return jsonResponse(realtimePayload(temperature));
      }
      return jsonResponse([{ deviceId: "pump-1", deviceName: "Water pump 1" }]);
    });
    const editor = createEditor({ executor });
    seedConnection(editor, "POST");
    editor.dispatch({
      type: "create-data-display",
      nodeId: "card-temp",
      name: "Water pump 1 · Temperature",
      source: { connectionId: "plant", deviceId: "pump-1", fieldKey: "temperature" }
    });

    const wrapper = mount(EditorWorkbench, {
      props: { editor: markRaw(editor), locale: "en", rendererFactory: fakeRenderer },
      attachTo: document.body
    });
    await flushVue();
    expect(realtimeCalls).toBe(1);

    await clickTab(wrapper, "Data display");
    expect(wrapper.get('[aria-label="Canvas text"]').text().trim()).toBe("15");

    await vi.advanceTimersByTimeAsync(20_000);
    await flushVue();
    expect(realtimeCalls).toBe(1);

    temperature = 19;
    await clickButton(wrapper, "Refresh values");
    expect(realtimeCalls).toBe(2);
    expect(wrapper.get('[aria-label="Canvas text"]').text().trim()).toBe("19");

    wrapper.unmount();
    editor.dispose();
  });

  it("pauses on 401 and recovers when host updates auth capabilities", async () => {
    let status = 401;
    let realtimeCalls = 0;
    const executor = vi.fn<DataRequestExecutor>(async (request) => {
      const path = new URL(request.url).pathname;
      if (path === "/realtime") {
        realtimeCalls += 1;
        return status === 200
          ? jsonResponse(realtimePayload(31))
          : jsonResponse({ error: "unauthorized" }, status);
      }
      return jsonResponse([{ deviceId: "pump-1", deviceName: "Water pump 1" }]);
    });
    const editor = createEditor({ executor });
    seedConnection(editor, "GET");
    editor.dispatch({
      type: "create-data-display",
      nodeId: "card-temp",
      name: "Water pump 1 · Temperature",
      source: { connectionId: "plant", deviceId: "pump-1", fieldKey: "temperature" }
    });

    const wrapper = mount(EditorWorkbench, {
      props: { editor: markRaw(editor), locale: "en", rendererFactory: fakeRenderer },
      attachTo: document.body
    });
    await clickTab(wrapper, "Data display");
    await flushVue();

    expect(realtimeCalls).toBe(1);
    expect(wrapper.get('[role="alert"]').text()).toContain("HTTP 401");

    await vi.advanceTimersByTimeAsync(20_000);
    await flushVue();
    expect(realtimeCalls).toBe(1);

    status = 200;
    editor.getDataService!().setHostCapabilities({ authRevision: 1 });
    await flushVue();
    expect(realtimeCalls).toBe(2);
    expect(wrapper.get('[aria-label="Canvas text"]').text().trim()).toBe("31");

    wrapper.unmount();
    editor.dispose();
  });

  it("shares a single deviceRealtime request between a data display card and data-driven node motion in presentation mode", async () => {
    let temperature = 50;
    const realtimePaths: string[] = [];
    const executor = vi.fn<DataRequestExecutor>(async (request) => {
      const path = new URL(request.url).pathname;
      if (path === "/realtime") {
        realtimePaths.push(path);
        return jsonResponse(realtimePayload(temperature));
      }
      return jsonResponse([{ deviceId: "pump-1", deviceName: "Water pump 1" }]);
    });
    const editor = createEditor({ executor });
    seedConnection(editor, "GET");

    const manifest = createGlbImportManifest({
      gltf: {
        parser: {
          json: {
            scenes: [{ nodes: [0] }],
            nodes: [{ name: "ValveHandle", mesh: 0 }],
            meshes: [{ name: "ValveHandleMesh", primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
            materials: [{ name: "Metal" }]
          }
        }
      }
    });
    expect(editor.dispatch({
      type: "import-glb",
      objectId: "valve-station",
      name: "Valve Station",
      expandImportedTargets: true,
      asset: {
        id: "valve-station-glb",
        metadata: attachGlbImportManifestMetadata(undefined, manifest)
      }
    }).ok).toBe(true);
    const valveHandleId = Object.values(editor.getSnapshot().nodes).find(
      (node) => node.kind === "imported" && node.ownerObjectId === "valve-station" && node.source.kind === "node"
    )!.id;

    // Bind the GLB internal child node directly to the same data source & device as the card.
    const binding = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
      nodeId: valveHandleId,
      connectionId: "plant",
      deviceId: "pump-1"
    });
    expect(binding.ok).toBe(true);
    if (binding.ok) {
      expect(editor.dispatch(binding.command).ok).toBe(true);
    }

    expect(editor.dispatch({
      type: "set-node-motion",
      nodeId: valveHandleId,
      motion: {
        kind: "data-mapping",
        property: "rotation",
        axis: "y",
        propertyKey: "temperature",
        inputMin: 0,
        inputMax: 100,
        outputMin: 0,
        outputMax: 90,
        clamp: true
      }
    }).ok).toBe(true);

    expect(editor.dispatch({
      type: "create-data-display",
      nodeId: "card-temp",
      name: "Water pump 1 · Temperature",
      source: { connectionId: "plant", deviceId: "pump-1", fieldKey: "temperature" }
    }).ok).toBe(true);

    const resolver = new AssetResolverBridge((asset) => asset.id === "valve-station-glb" ? { uri: "/valve.glb" } : null);
    const loader = {
      async load() {
        const root = new Group();
        const handle = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
        handle.name = "ValveHandle";
        root.add(handle);
        return root;
      }
    };
    let runtime: EditorRuntime | null = null;

    const wrapper = mount(EditorWorkbench, {
      props: {
        editor: markRaw(editor),
        locale: "en",
        resolver: markRaw(resolver),
        loader: markRaw(loader),
        rendererFactory: fakeRenderer,
        onRuntimeReady: (value: EditorRuntime | null) => { runtime = value; }
      },
      attachTo: document.body
    });
    await flushVue();
    await flushVue();

    // Edit mode: data display card triggers exactly ONE /realtime request; motion stays at base pose.
    expect(realtimePaths).toHaveLength(1);
    const handleObj = runtime!.getNodeTarget(valveHandleId)!;
    expect(handleObj).toBeTruthy();
    const baseQuat = handleObj.quaternion.clone();
    const angleDeg = () => handleObj.quaternion.angleTo(baseQuat) * (180 / Math.PI);
    expect(angleDeg()).toBeLessThan(0.5);

    await clickTab(wrapper, "Data display");
    expect(wrapper.get('[aria-label="Canvas text"]').text().trim()).toBe("50");
    expect(realtimePaths).toHaveLength(1);

    // Enter presentation mode: node motion controller joins the SAME core realtime channel -> NO duplicate request!
    await clickButton(wrapper, "Presentation mode");
    expect(runtime!.isPresentationMode?.()).toBe(true);
    expect(realtimePaths).toHaveLength(1);
    expect(angleDeg()).toBeCloseTo(45, 1);

    // Next 5s poll cycle issues ONE shared /realtime request and updates BOTH motion AND card state consistently.
    temperature = 80;
    await vi.advanceTimersByTimeAsync(5_000);
    await flushVue();
    expect(realtimePaths).toHaveLength(2);
    expect(angleDeg()).toBeCloseTo(72, 1);
    expect(editor.getDataService().getDeviceRealtime("plant", "pump-1").data.find((f) => f.key === "temperature")?.value).toBe(80);

    // Exit presentation mode: motion restores base pose, card keeps the shared reading without extra request.
    await clickButton(wrapper, "Exit presentation");
    expect(runtime!.isPresentationMode?.()).toBe(false);
    expect(angleDeg()).toBeLessThan(0.5);
    expect(realtimePaths).toHaveLength(2);
    expect(wrapper.get('[aria-label="Canvas text"]').text().trim()).toBe("80");

    // Subsequent poll updates card while motion stays at base pose in edit mode.
    temperature = 90;
    await vi.advanceTimersByTimeAsync(5_000);
    await flushVue();
    expect(realtimePaths).toHaveLength(3);
    expect(wrapper.get('[aria-label="Canvas text"]').text().trim()).toBe("90");
    expect(angleDeg()).toBeLessThan(0.5);

    wrapper.unmount();
    editor.dispose();
  });
});

function seedConnection(editor: ReturnType<typeof createEditor>, method: "GET" | "POST") {
  expect(editor.dispatch({
    type: "create-data-connection",
    connection: {
      id: "plant",
      name: "Plant API",
      baseUrl: "https://example.test",
      auth: { kind: "none" },
      headers: {},
      timeoutMs: 5_000,
      deviceEndpoints: {
        deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
        deviceRealtime: { method, readOnly: true, path: "/realtime", parameters: [] }
      }
    }
  }).ok).toBe(true);
}

function realtimePayload(temperature: number): DataDeviceRealtimeItem[] {
  return [
    {
      deviceId: "pump-1",
      runningStatus: 1,
      runningStatusEnum: [{ value: 1, desc: "Running" }],
      data: [{ key: "temperature", desc: "Temperature", valueType: "number", value: temperature, unit: "°C" }]
    }
  ];
}

function jsonResponse(body: unknown, status = 200) {
  return {
    status,
    contentType: "application/json",
    body: JSON.stringify(body)
  };
}

async function clickTab(wrapper: ReturnType<typeof mount>, label: string) {
  const tab = wrapper.findAll('[role="tab"]').find((candidate) => candidate.text().trim() === label);
  if (!tab) throw new Error(`Tab "${label}" not found`);
  await tab.trigger("click");
  await flushVue();
}

async function clickButton(wrapper: ReturnType<typeof mount>, label: string) {
  const button = wrapper.findAll("button").find((candidate) =>
    candidate.attributes("aria-label") === label || candidate.text().trim() === label
  );
  if (!button) throw new Error(`Button "${label}" not found`);
  await button.trigger("click");
  await flushVue();
}

function fakeRenderer(container: HTMLElement): RendererLike {
  return {
    domElement: container.ownerDocument.createElement("canvas"),
    setSize() {},
    render() {},
    dispose() {}
  };
}

async function flushVue() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
