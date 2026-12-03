import React from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createEditor,
  type DataDeviceRealtimeItem,
  type DataRequestExecutor,
  type RendererLike
} from "@ek-aiot/3d-editor-core";
import { EditorWorkbench } from "../src/components/EditorWorkbench";

describe("React data display unified realtime subscription", () => {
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

    const view = render(<EditorWorkbench editor={editor} locale="en" rendererFactory={fakeRenderer} />);
    await flushReact();

    // Two data-display cards + host subscriber share ONE single /realtime request.
    expect(realtimePaths).toHaveLength(1);
    expect(hostReads).toEqual([21.5]);

    // Switching to Data display tab and previewing selected card does not fire a second /realtime request.
    fireEvent.click(screen.getByRole("tab", { name: "Data display" }));
    await flushReact();
    expect(realtimePaths).toHaveLength(1);
    expect(screen.getByLabelText("Canvas text").textContent?.trim()).toBe("Running");

    // Select temperature card: shows 21.5 immediately from shared cache without extra request.
    fireEvent.click(screen.getByRole("button", { name: "Water pump 1 · Temperature", exact: true }));
    await flushReact();
    expect(realtimePaths).toHaveLength(1);
    expect(screen.getByLabelText("Canvas text").textContent?.trim()).toBe("21.5");

    // Advance 5 seconds: core polls once and updates both the card preview and host subscriber.
    temperature = 25.0;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
      await flushPromises();
    });
    expect(realtimePaths).toHaveLength(2);
    expect(screen.getByLabelText("Canvas text").textContent?.trim()).toBe("25");
    expect(hostReads.at(-1)).toBe(25.0);

    // Manual Refresh button delegates to core and updates immediately.
    temperature = 27.5;
    fireEvent.click(screen.getByRole("button", { name: "Refresh values" }));
    await flushReact();
    expect(realtimePaths).toHaveLength(3);
    expect(screen.getByLabelText("Canvas text").textContent?.trim()).toBe("27.5");

    // Restoring a snapshot resets device reads and refreshes active subscriptions.
    temperature = 29.0;
    const saved = editor.serialize();
    expect(JSON.stringify(saved)).not.toContain("runningStatusEnum");
    act(() => {
      editor.restore(saved);
    });
    await flushReact();
    expect(realtimePaths).toHaveLength(4);
    expect(screen.getByLabelText("Canvas text").textContent?.trim()).toBe("29");

    // Remove all cards and unsubscribe host -> polling stops completely.
    act(() => {
      editor.dispatch({ type: "delete-nodes", nodeIds: ["card-temp", "card-status"] });
      unsubHost();
    });
    await flushReact();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
      await flushPromises();
    });
    expect(realtimePaths).toHaveLength(4);

    view.unmount();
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

    const view = render(<EditorWorkbench editor={editor} locale="en" rendererFactory={fakeRenderer} />);
    await flushReact();
    expect(realtimeCalls).toBe(1);

    fireEvent.click(screen.getByRole("tab", { name: "Data display" }));
    await flushReact();
    expect(screen.getByLabelText("Canvas text").textContent?.trim()).toBe("15");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
      await flushPromises();
    });
    expect(realtimeCalls).toBe(1);

    temperature = 19;
    fireEvent.click(screen.getByRole("button", { name: "Refresh values" }));
    await flushReact();
    expect(realtimeCalls).toBe(2);
    expect(screen.getByLabelText("Canvas text").textContent?.trim()).toBe("19");

    view.unmount();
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

    const view = render(<EditorWorkbench editor={editor} locale="en" rendererFactory={fakeRenderer} />);
    fireEvent.click(screen.getByRole("tab", { name: "Data display" }));
    await flushReact();

    expect(realtimeCalls).toBe(1);
    expect(screen.getByRole("alert").textContent).toContain("HTTP 401");

    // Stays paused while unauthorized.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
      await flushPromises();
    });
    expect(realtimeCalls).toBe(1);

    // Updating host auth revision resumes core polling and updates preview.
    status = 200;
    act(() => {
      editor.getDataService!().setHostCapabilities({ authRevision: 1 });
    });
    await flushReact();
    expect(realtimeCalls).toBe(2);
    expect(screen.getByLabelText("Canvas text").textContent?.trim()).toBe("31");

    view.unmount();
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

function fakeRenderer(container: HTMLElement): RendererLike {
  return {
    domElement: container.ownerDocument.createElement("canvas"),
    setSize() {},
    render() {},
    dispose() {}
  };
}

async function flushPromises() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

async function flushReact() {
  await act(async () => {
    await flushPromises();
  });
}
