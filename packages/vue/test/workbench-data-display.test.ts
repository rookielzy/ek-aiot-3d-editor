import { mount } from "@vue/test-utils";
import { markRaw, nextTick } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createEditor,
  type DataDeviceRealtimeItem,
  type DataRequestExecutor,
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
