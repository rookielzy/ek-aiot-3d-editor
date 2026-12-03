import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildSaveNodeDeviceBindingCommand,
  createEditor,
  type DataRequestExecutor,
  type DataResponseDescriptor
} from "../index";

describe("data runtime across project restore (v11)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-28T00:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("resets cached realtime reads when a snapshot is restored", async () => {
    const executor = vi.fn<DataRequestExecutor>(async () => jsonResponse(realtimeRecords(42)));
    const editor = createHarness(executor);

    await editor.getDataService().refreshDeviceRealtime("connection-a");
    expect(editor.getDataService().getNodeDeviceRealtime("object-a")).toMatchObject({
      status: "ready",
      deviceId: "pump-01"
    });

    editor.restore(editor.serialize());

    expect(editor.getDataService().getNodeDeviceRealtime("object-a")).toMatchObject({
      status: "idle",
      device: null
    });
    editor.dispose();
  });

  it("cancels an in-flight realtime request and ignores its late response after restore", async () => {
    const pending: Array<(response: DataResponseDescriptor) => void> = [];
    const signals: AbortSignal[] = [];
    const executor = vi.fn<DataRequestExecutor>((request) => {
      signals.push(request.signal);
      return new Promise((resolve) => pending.push(resolve));
    });
    const editor = createHarness(executor);
    const refreshing = editor.getDataService().refreshDeviceRealtime("connection-a");
    expect(pending).toHaveLength(1);

    const restored = JSON.parse(JSON.stringify(editor.serialize()));
    restored.dataSources.bindings["object-a"].deviceId = "pump-restored";
    editor.restore(restored);
    expect(signals[0]!.aborted).toBe(true);

    pending[0]!(jsonResponse(realtimeRecords(999, "pump-restored")));
    await refreshing;
    await flush();

    expect(editor.getDataService().getNodeDeviceRealtime("object-a")).toMatchObject({
      status: "idle",
      device: null
    });
    expect(editor.getSnapshot().dataSources.bindings["object-a"]?.deviceId).toBe("pump-restored");
    editor.dispose();
  });

  it("ignores a late old response that arrives after a project import replaced the scene", async () => {
    const pending: Array<(response: DataResponseDescriptor) => void> = [];
    const executor = vi.fn<DataRequestExecutor>(() => new Promise((resolve) => pending.push(resolve)));
    const editor = createHarness(executor);
    const refreshing = editor.getDataService().refreshDeviceRealtime("connection-a");

    const other = createEditor();
    other.dispatch({ type: "import-glb", objectId: "object-z", asset: { id: "asset-z", source: new Uint8Array([1]) } });
    const packageBytes = other.exportProject().packageBytes as Uint8Array;
    other.dispose();

    const imported = editor.importProject(packageBytes);
    expect(imported.ok).toBe(true);
    pending[0]!(jsonResponse(realtimeRecords(999)));
    await refreshing;
    await flush();

    expect(editor.getSnapshot().objects["object-z"]).toBeTruthy();
    expect(editor.getSnapshot().objects["object-a"]).toBeUndefined();
    expect(editor.getDataService().getNodeDeviceRealtime("object-a").status).toBe("unbound");
    editor.dispose();
  });

  it("obtains current values automatically when the host re-provides an executor while subscribed", async () => {
    const source = createHarness(null);
    const packageBytes = source.exportProject({ partial: true }).packageBytes as Uint8Array;
    source.dispose();

    const restored = createEditor();
    expect(restored.importProject(packageBytes).ok).toBe(true);
    expect(restored.getDataService().getState().executorAvailable).toBe(false);

    const states: string[] = [];
    const unsubscribe = restored.getDataService().subscribeNodeDeviceRealtime("object-a", (state) => {
      states.push(state.status);
    });
    expect(restored.getDataService().getNodeDeviceRealtime("object-a")).toMatchObject({
      status: "error",
      problems: [expect.objectContaining({ code: "executor-unavailable" })]
    });

    const executor = vi.fn<DataRequestExecutor>(async () => jsonResponse(realtimeRecords(36.5)));
    restored.getDataService().setHostCapabilities({ executor });
    await flush();

    expect(executor).toHaveBeenCalledTimes(1);
    expect(restored.getDataService().getNodeDeviceRealtime("object-a")).toMatchObject({
      status: "ready",
      deviceId: "pump-01",
      runningStatus: 1
    });
    expect(states.at(-1)).toBe("ready");
    unsubscribe();
    restored.dispose();
  });
});

function createHarness(executor: DataRequestExecutor | null) {
  const editor = createEditor({ executor });
  const connection = editor.dispatch({
    type: "create-data-connection",
    connection: {
      id: "connection-a",
      name: "Plant API",
      baseUrl: "https://api.example.test/v1",
      auth: { kind: "none" },
      headers: {},
      timeoutMs: 10_000,
      deviceEndpoints: {
        deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
        deviceRealtime: { method: "GET", readOnly: true, path: "/devices/realtime", parameters: [] }
      }
    }
  });
  if (!connection.ok) throw new Error(connection.error);

  const imported = editor.dispatch({
    type: "import-glb",
    objectId: "object-a",
    name: "Pump A",
    asset: { id: "asset-a", source: new Uint8Array([1, 2, 3]) }
  });
  if (!imported.ok) throw new Error(imported.error);

  const binding = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
    nodeId: "object-a",
    connectionId: "connection-a",
    deviceId: "pump-01"
  });
  if (!binding.ok) throw new Error(binding.problems.map((problem) => problem.message).join("\n"));
  const saved = editor.dispatch(binding.command);
  if (!saved.ok) throw new Error(saved.error);
  return editor;
}

function realtimeRecords(temperature: number, deviceId = "pump-01") {
  return [{
    deviceId,
    runningStatus: 1,
    runningStatusEnum: [{ value: 1, desc: "Running" }],
    data: [{ key: "temperature", desc: "Temperature", valueType: "number", value: temperature, unit: "°C" }]
  }];
}

function jsonResponse(body: unknown): DataResponseDescriptor {
  return {
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(body)
  };
}

async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}
