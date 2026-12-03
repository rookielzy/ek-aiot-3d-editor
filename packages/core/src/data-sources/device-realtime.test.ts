import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  attachGlbImportManifestMetadata,
  createEditor,
  createEmptySnapshot,
  createGlbImportManifest,
  hasStandardDeviceEndpoints,
  type DataConnection,
  type DataCredentialDescriptor,
  type DataDeviceRealtimeDeviceState,
  type DataDeviceRealtimeItem,
  type DataDeviceRealtimeState,
  type DataNodeDeviceRealtimeState,
  type DataRequestDescriptor,
  type DataRequestExecutor,
  type DataResponseDescriptor,
  type SceneImportedGlbNode
} from "../index";

describe("Core unified deviceRealtime service", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-01T08:00:00.000Z"));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("deduplicates concurrent subscribers on one connection, caches records for host reads, and stops on last unsubscribe", async () => {
    const requests: DataRequestDescriptor[] = [];
    let resolveFirst!: (response: DataResponseDescriptor) => void;
    const executor = vi.fn<DataRequestExecutor>((request) => {
      requests.push(request);
      if (requests.length === 1) {
        return new Promise<DataResponseDescriptor>((resolve) => {
          resolveFirst = resolve;
        });
      }
      return jsonResponse(sampleRealtimePayload(26.5));
    });
    const editor = createRealtimeEditor({ executor });
    const service = editor.getDataService!();
    const beforeSnapshot = editor.serialize();
    const beforeHistory = editor.getHistoryState();

    expect(hasStandardDeviceEndpoints(editor.getSnapshot().dataSources.connections["connection-a"])).toBe(true);
    expect(service.getDeviceRealtimeState("connection-a")).toMatchObject({
      connectionId: "connection-a",
      status: "idle",
      phase: "idle",
      refreshing: false,
      records: [],
      subscriberCount: 0
    });

    const connEvents: DataDeviceRealtimeState[] = [];
    const deviceEvents: DataDeviceRealtimeDeviceState[] = [];
    const missingDeviceEvents: DataDeviceRealtimeDeviceState[] = [];

    const unsubConn1 = service.subscribeDeviceRealtime("connection-a", (state) => connEvents.push(state));
    const unsubConn2 = service.subscribeDeviceRealtime("connection-a", () => {});
    const unsubDevice = service.subscribeDeviceRealtimeDevice("connection-a", "pump-01", (state) => deviceEvents.push(state));
    const unsubMissing = service.subscribeDeviceRealtimeDevice("connection-a", "pump-99", (state) => missingDeviceEvents.push(state));

    expect(executor).toHaveBeenCalledTimes(1);
    expect(Object.isFrozen(requests[0])).toBe(true);
    expect(requests[0]).toMatchObject({
      method: "GET",
      readOnly: true,
      url: "https://api.example.test/v1/devices/realtime"
    });
    expect(service.getDeviceRealtimeState("connection-a")).toMatchObject({
      status: "loading",
      phase: "requesting",
      refreshing: true,
      subscriberCount: 4
    });

    resolveFirst(jsonResponse(sampleRealtimePayload(24.5)));
    await flushPromises();

    const ready = service.getDeviceRealtimeState("connection-a");
    expect(ready).toMatchObject({
      connectionId: "connection-a",
      status: "ready",
      phase: "waiting",
      refreshing: false,
      method: "GET",
      subscriberCount: 4,
      paused: null,
      problems: []
    });
    expect(ready.records).toHaveLength(1);
    expect(ready.recordsByDeviceId["pump-01"]?.runningStatus).toBe(1);
    expect(ready.receivedAt).toBe(Date.now());
    expect(ready.lastCompletedAt).toBe(Date.now());

    const device = service.getDeviceRealtime("connection-a", "pump-01");
    expect(device).toMatchObject({
      connectionId: "connection-a",
      deviceId: "pump-01",
      status: "ready",
      phase: "waiting",
      refreshing: false,
      runningStatus: 1,
      runningStatusEnum: [
        { value: 0, desc: "Stopped" },
        { value: 1, desc: "Running" }
      ],
      data: [
        { key: "temperature", desc: "Temperature", valueType: "number", value: 24.5, unit: "°C" }
      ],
      observedAt: "2026-04-01T08:00:00.000Z",
      receivedAt: Date.now(),
      paused: null,
      problems: []
    });
    expect(deviceEvents.at(-1)).toEqual(device);

    const missing = service.getDeviceRealtime("connection-a", "pump-99");
    expect(missing).toMatchObject({
      connectionId: "connection-a",
      deviceId: "pump-99",
      status: "missing-device",
      device: null,
      runningStatus: null,
      runningStatusEnum: [],
      data: [],
      observedAt: null
    });
    expect(missingDeviceEvents.at(-1)?.status).toBe("missing-device");

    // Late subscriber receives cached state immediately without triggering another request.
    const lateEvents: DataDeviceRealtimeState[] = [];
    const unsubLate = service.subscribeDeviceRealtime("connection-a", (state) => lateEvents.push(state));
    expect(executor).toHaveBeenCalledTimes(1);
    expect(lateEvents).toHaveLength(1);
    expect(lateEvents[0]).toMatchObject({ status: "ready", subscriberCount: 5 });

    // Unsubscribe all subscribers: polling must stop.
    unsubConn1();
    unsubConn2();
    unsubDevice();
    unsubMissing();
    unsubLate();
    expect(service.getDeviceRealtimeState("connection-a").subscriberCount).toBe(0);
    expect(service.getDeviceRealtimeState("connection-a").nextRefreshAt).toBeNull();

    await vi.advanceTimersByTimeAsync(20_000);
    expect(executor).toHaveBeenCalledTimes(1);

    // Durable snapshot and history are never touched by realtime state.
    expect(editor.serialize()).toEqual(beforeSnapshot);
    expect(editor.getHistoryState()).toEqual(beforeHistory);
    expect(globalThis.fetch).not.toHaveBeenCalled();

    editor.dispose();
  });

  it("aborts an in-flight request when the last subscriber unsubscribes", async () => {
    const signals: AbortSignal[] = [];
    const executor = vi.fn<DataRequestExecutor>((request) => {
      signals.push(request.signal);
      return new Promise<DataResponseDescriptor>(() => {});
    });
    const editor = createRealtimeEditor({ executor });
    const service = editor.getDataService!();

    const unsubA = service.subscribeDeviceRealtime("connection-a", () => {});
    const unsubB = service.subscribeDeviceRealtime("connection-a", () => {});
    expect(signals).toHaveLength(1);
    expect(signals[0]!.aborted).toBe(false);

    unsubA();
    expect(signals[0]!.aborted).toBe(false);

    unsubB();
    expect(signals[0]!.aborted).toBe(true);
    expect(service.getDeviceRealtimeState("connection-a")).toMatchObject({
      status: "idle",
      phase: "idle",
      refreshing: false,
      subscriberCount: 0
    });

    editor.dispose();
  });

  it("polls GET every 5 seconds while subscribed without flickering ready state, and stops after unsubscribe", async () => {
    let temperature = 20;
    let resolveSecond!: (response: DataResponseDescriptor) => void;
    const executor = vi.fn<DataRequestExecutor>(() => {
      if (executor.mock.calls.length === 2) {
        return new Promise<DataResponseDescriptor>((resolve) => {
          resolveSecond = resolve;
        });
      }
      temperature += 1;
      return jsonResponse(sampleRealtimePayload(temperature));
    });
    const editor = createRealtimeEditor({ executor, method: "GET" });
    const service = editor.getDataService!();

    const unsub = service.subscribeDeviceRealtime("connection-a", () => {});
    await flushPromises();
    expect(executor).toHaveBeenCalledTimes(1);
    expect(service.getDeviceRealtime("connection-a", "pump-01").data[0]?.value).toBe(21);
    expect(service.getDeviceRealtimeState("connection-a").nextRefreshAt).toBe(Date.now() + 5_000);

    await vi.advanceTimersByTimeAsync(4_999);
    expect(executor).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(executor).toHaveBeenCalledTimes(2);
    // Keeps ready records while refreshing in the background.
    expect(service.getDeviceRealtimeState("connection-a")).toMatchObject({
      status: "ready",
      phase: "requesting",
      refreshing: true
    });
    expect(service.getDeviceRealtime("connection-a", "pump-01").data[0]?.value).toBe(21);

    resolveSecond(jsonResponse(sampleRealtimePayload(22)));
    await flushPromises();
    expect(service.getDeviceRealtime("connection-a", "pump-01").data[0]?.value).toBe(22);

    await vi.advanceTimersByTimeAsync(5_000);
    await flushPromises();
    expect(executor).toHaveBeenCalledTimes(3);

    unsub();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(executor).toHaveBeenCalledTimes(3);
    editor.dispose();
  });

  it("executes POST once on demand, never auto-polls or auto-retries, and refreshes explicitly", async () => {
    let temperature = 30;
    let failNext = false;
    const executor = vi.fn<DataRequestExecutor>(async () => {
      if (failNext) {
        return jsonResponse({ error: "temporary" }, { status: 503 });
      }
      temperature += 1;
      return jsonResponse(sampleRealtimePayload(temperature));
    });
    const editor = createRealtimeEditor({ executor, method: "POST" });
    const service = editor.getDataService!();

    const unsub1 = service.subscribeDeviceRealtime("connection-a", () => {});
    await flushPromises();
    expect(executor).toHaveBeenCalledTimes(1);
    expect(service.getDeviceRealtimeState("connection-a")).toMatchObject({
      status: "ready",
      phase: "waiting",
      method: "POST",
      nextRefreshAt: null
    });
    expect(service.getDeviceRealtime("connection-a", "pump-01").data[0]?.value).toBe(31);

    await vi.advanceTimersByTimeAsync(30_000);
    expect(executor).toHaveBeenCalledTimes(1);

    // Unsubscribing and resubscribing reuses valid cached POST records without re-issuing POST.
    unsub1();
    const unsub2 = service.subscribeDeviceRealtime("connection-a", () => {});
    await flushPromises();
    expect(executor).toHaveBeenCalledTimes(1);
    expect(service.getDeviceRealtime("connection-a", "pump-01").data[0]?.value).toBe(31);

    // Explicit refresh runs POST again.
    const refreshed = await service.refreshDeviceRealtime("connection-a");
    expect(executor).toHaveBeenCalledTimes(2);
    expect(refreshed.recordsByDeviceId["pump-01"]?.data[0]?.value).toBe(32);

    // Transient 503 on POST does not auto-retry.
    failNext = true;
    const failed = await service.refreshDeviceRealtime("connection-a");
    expect(failed).toMatchObject({ status: "error", nextRefreshAt: null, retryBackoffMs: null });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(executor).toHaveBeenCalledTimes(3);

    // Explicit refresh recovers.
    failNext = false;
    const recovered = await service.refreshDeviceRealtime("connection-a");
    expect(recovered.status).toBe("ready");
    expect(recovered.recordsByDeviceId["pump-01"]?.data[0]?.value).toBe(33);

    unsub2();
    editor.dispose();
  });

  it("coalesces manual refresh onto an in-flight request and supports one-shot unsubscribed refresh", async () => {
    let resolveRequest!: (response: DataResponseDescriptor) => void;
    const executor = vi.fn<DataRequestExecutor>(() => new Promise<DataResponseDescriptor>((resolve) => {
      resolveRequest = resolve;
    }));
    const editor = createRealtimeEditor({ executor, method: "GET" });
    const service = editor.getDataService!();

    // Unsubscribed one-shot refresh populates cache without scheduling polling.
    const oneShotPromise = service.refreshDeviceRealtime("connection-a");
    const coalescedPromise = service.refreshDeviceRealtime("connection-a");
    expect(executor).toHaveBeenCalledTimes(1);

    resolveRequest(jsonResponse(sampleRealtimePayload(41)));
    const [first, second] = await Promise.all([oneShotPromise, coalescedPromise]);
    expect(first.status).toBe("ready");
    expect(second.status).toBe("ready");
    expect(first.recordsByDeviceId["pump-01"]?.data[0]?.value).toBe(41);
    expect(first.nextRefreshAt).toBeNull();

    await vi.advanceTimersByTimeAsync(20_000);
    expect(executor).toHaveBeenCalledTimes(1);
    editor.dispose();
  });

  it("caps concurrent realtime requests at four and drains queued connections in order", async () => {
    const connections: Record<string, DataConnection> = {};
    for (let i = 1; i <= 6; i += 1) {
      connections[`conn-${i}`] = {
        id: `conn-${i}`,
        name: `Conn ${i}`,
        baseUrl: `https://api-${i}.example.test`,
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 5_000,
        deviceEndpoints: {
          deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
          deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] }
        }
      };
    }
    const resolvers = new Map<string, (response: DataResponseDescriptor) => void>();
    const startedUrls: string[] = [];
    const executor = vi.fn<DataRequestExecutor>((request) => {
      startedUrls.push(request.url);
      return new Promise<DataResponseDescriptor>((resolve) => {
        resolvers.set(request.url, resolve);
      });
    });
    const editor = createRealtimeEditor({ executor, connections });
    const service = editor.getDataService!();

    const unsubs = Object.keys(connections).map((id) => service.subscribeDeviceRealtime(id, () => {}));
    expect(startedUrls).toEqual([
      "https://api-1.example.test/realtime",
      "https://api-2.example.test/realtime",
      "https://api-3.example.test/realtime",
      "https://api-4.example.test/realtime"
    ]);
    expect(service.getDeviceRealtimeState("conn-5")).toMatchObject({ status: "loading", phase: "queued" });
    expect(service.getDeviceRealtimeState("conn-6")).toMatchObject({ status: "loading", phase: "queued" });

    resolvers.get("https://api-1.example.test/realtime")!(jsonResponse(sampleRealtimePayload(10)));
    await flushPromises();
    expect(startedUrls).toHaveLength(5);
    expect(startedUrls[4]).toBe("https://api-5.example.test/realtime");

    resolvers.get("https://api-2.example.test/realtime")!(jsonResponse(sampleRealtimePayload(20)));
    await flushPromises();
    expect(startedUrls).toHaveLength(6);
    expect(startedUrls[5]).toBe("https://api-6.example.test/realtime");

    for (const unsub of unsubs) unsub();
    editor.dispose();
  });

  it("aborts timed-out requests and retries GET with exponential backoff", async () => {
    const signals: AbortSignal[] = [];
    const executor = vi.fn<DataRequestExecutor>((request) => {
      signals.push(request.signal);
      return new Promise<DataResponseDescriptor>(() => {});
    });
    const editor = createRealtimeEditor({ executor, method: "GET", timeoutMs: 1_500 });
    const service = editor.getDataService!();

    const unsub = service.subscribeDeviceRealtime("connection-a", () => {});
    expect(executor).toHaveBeenCalledTimes(1);
    expect(signals[0]!.aborted).toBe(false);

    await vi.advanceTimersByTimeAsync(1_500);
    expect(signals[0]!.aborted).toBe(true);
    expect(service.getDeviceRealtimeState("connection-a")).toMatchObject({
      status: "error",
      phase: "waiting",
      retryBackoffMs: 5_000,
      problems: [expect.objectContaining({ code: "request-timeout" })]
    });

    // Retry fires after 5s backoff.
    await vi.advanceTimersByTimeAsync(5_000);
    expect(executor).toHaveBeenCalledTimes(2);
    // Second timeout doubles backoff to 10s.
    await vi.advanceTimersByTimeAsync(1_500);
    expect(service.getDeviceRealtimeState("connection-a").retryBackoffMs).toBe(10_000);

    unsub();
    editor.dispose();
  });

  it("pauses on 401 and 403 and resumes automatically when host auth capabilities change", async () => {
    let status = 401;
    const executor = vi.fn<DataRequestExecutor>(async () =>
      status === 200
        ? jsonResponse(sampleRealtimePayload(28))
        : jsonResponse({ error: "unauthorized" }, { status })
    );
    const editor = createRealtimeEditor({
      executor,
      credentials: [{ ref: "cred-a", label: "Plant token", available: true }],
      connections: {
        "connection-a": {
          id: "connection-a",
          name: "Plant API",
          baseUrl: "https://api.example.test/v1",
          auth: { kind: "bearer", credentialRef: "cred-a" },
          headers: {},
          timeoutMs: 5_000,
          deviceEndpoints: {
            deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
            deviceRealtime: { method: "GET", readOnly: true, path: "/devices/realtime", parameters: [] }
          }
        }
      }
    });
    const service = editor.getDataService!();

    const unsub = service.subscribeDeviceRealtime("connection-a", () => {});
    await flushPromises();
    expect(executor).toHaveBeenCalledTimes(1);
    expect(service.getDeviceRealtimeState("connection-a")).toMatchObject({
      status: "paused",
      phase: "paused",
      paused: { kind: "authentication", status: 401 },
      nextRefreshAt: null,
      records: [],
      problems: [expect.objectContaining({ code: "response-auth", status: 401 })]
    });
    expect(service.getDeviceRealtime("connection-a", "pump-01")).toMatchObject({
      status: "paused",
      paused: { kind: "authentication", status: 401 },
      device: null
    });

    // Polling stays paused across time.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(executor).toHaveBeenCalledTimes(1);

    // 403 on explicit refresh also pauses.
    status = 403;
    const forbidden = await service.refreshDeviceRealtime("connection-a");
    expect(forbidden).toMatchObject({
      status: "paused",
      paused: { kind: "authentication", status: 403 }
    });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(executor).toHaveBeenCalledTimes(2);

    // Auth revision change automatically resumes GET polling.
    status = 200;
    service.setHostCapabilities({ authRevision: 1 });
    await flushPromises();
    expect(executor).toHaveBeenCalledTimes(3);
    expect(service.getDeviceRealtimeState("connection-a")).toMatchObject({
      status: "ready",
      phase: "waiting",
      paused: null,
      authRevision: 1
    });
    expect(service.getDeviceRealtime("connection-a", "pump-01").data[0]?.value).toBe(28);

    unsub();
    editor.dispose();
  });

  it("preserves GET 401/403 authentication pause across unsubscribe and resubscribe until auth changes or manual refresh", async () => {
    let status = 401;
    const executor = vi.fn<DataRequestExecutor>(async () =>
      status === 200
        ? jsonResponse(sampleRealtimePayload(34))
        : jsonResponse({ error: "unauthorized" }, { status })
    );
    const editor = createRealtimeEditor({
      executor,
      method: "GET",
      credentials: [{ ref: "cred-a", label: "Plant token", available: true }],
      connections: {
        "connection-a": {
          id: "connection-a",
          name: "Plant API",
          baseUrl: "https://api.example.test/v1",
          auth: { kind: "bearer", credentialRef: "cred-a" },
          headers: {},
          timeoutMs: 5_000,
          deviceEndpoints: {
            deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
            deviceRealtime: { method: "GET", readOnly: true, path: "/devices/realtime", parameters: [] }
          }
        }
      }
    });
    const service = editor.getDataService!();

    const unsub1 = service.subscribeDeviceRealtime("connection-a", () => {});
    await flushPromises();
    expect(executor).toHaveBeenCalledTimes(1);
    expect(service.getDeviceRealtimeState("connection-a")).toMatchObject({
      status: "paused",
      phase: "paused",
      paused: { kind: "authentication", status: 401 }
    });

    // Drop to zero subscribers and resubscribe before host auth changes: must stay paused without issuing a request.
    unsub1();
    const resubEvents: DataDeviceRealtimeState[] = [];
    const unsub2 = service.subscribeDeviceRealtime("connection-a", (state) => resubEvents.push(state));
    await flushPromises();
    expect(executor).toHaveBeenCalledTimes(1);
    expect(resubEvents.at(-1)).toMatchObject({
      status: "paused",
      phase: "paused",
      paused: { kind: "authentication", status: 401 },
      subscriberCount: 1,
      nextRefreshAt: null
    });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(executor).toHaveBeenCalledTimes(1);

    // Explicit manual refresh still attempts the request and preserves 403 pause across another resubscribe.
    status = 403;
    const refreshedForbidden = await service.refreshDeviceRealtime("connection-a");
    expect(executor).toHaveBeenCalledTimes(2);
    expect(refreshedForbidden).toMatchObject({
      status: "paused",
      phase: "paused",
      paused: { kind: "authentication", status: 403 }
    });
    unsub2();
    const unsub3 = service.subscribeDeviceRealtime("connection-a", () => {});
    await flushPromises();
    expect(executor).toHaveBeenCalledTimes(2);
    expect(service.getDeviceRealtimeState("connection-a")).toMatchObject({
      status: "paused",
      phase: "paused",
      paused: { kind: "authentication", status: 403 }
    });

    // Host auth update resumes GET polling cleanly.
    status = 200;
    service.setHostCapabilities({ authRevision: 1 });
    await flushPromises();
    expect(executor).toHaveBeenCalledTimes(3);
    expect(service.getDeviceRealtimeState("connection-a")).toMatchObject({
      status: "ready",
      phase: "waiting",
      paused: null,
      authRevision: 1
    });
    expect(service.getDeviceRealtime("connection-a", "pump-01").data[0]?.value).toBe(34);

    unsub3();
    editor.dispose();
  });

  it("backs off exponentially with Retry-After up to 60s and stops polling on non-retryable errors", async () => {
    let response: DataResponseDescriptor = jsonResponse({ error: "busy" }, { status: 429, headers: { "Retry-After": "12" } });
    const executor = vi.fn<DataRequestExecutor>(async () => response);
    const editor = createRealtimeEditor({ executor, method: "GET" });
    const service = editor.getDataService!();

    const unsub = service.subscribeDeviceRealtime("connection-a", () => {});
    await flushPromises();
    expect(executor).toHaveBeenCalledTimes(1);
    expect(service.getDeviceRealtimeState("connection-a")).toMatchObject({
      status: "error",
      retryBackoffMs: 12_000
    });

    await vi.advanceTimersByTimeAsync(11_999);
    expect(executor).toHaveBeenCalledTimes(1);

    // Second failure with HTTP 500 uses exponential backoff (10s).
    response = jsonResponse({ error: "down" }, { status: 500 });
    await vi.advanceTimersByTimeAsync(1);
    await flushPromises();
    expect(executor).toHaveBeenCalledTimes(2);
    expect(service.getDeviceRealtimeState("connection-a").retryBackoffMs).toBe(10_000);

    // Advance through 20s, 40s, 60s cap.
    await vi.advanceTimersByTimeAsync(10_000);
    await flushPromises();
    expect(service.getDeviceRealtimeState("connection-a").retryBackoffMs).toBe(20_000);

    await vi.advanceTimersByTimeAsync(20_000);
    await flushPromises();
    expect(service.getDeviceRealtimeState("connection-a").retryBackoffMs).toBe(40_000);

    await vi.advanceTimersByTimeAsync(40_000);
    await flushPromises();
    expect(service.getDeviceRealtimeState("connection-a").retryBackoffMs).toBe(60_000);

    await vi.advanceTimersByTimeAsync(60_000);
    await flushPromises();
    expect(service.getDeviceRealtimeState("connection-a").retryBackoffMs).toBe(60_000);

    // Non-retryable contract violation stops polling.
    response = jsonResponse({ invalid: true }, { status: 200 });
    await vi.advanceTimersByTimeAsync(60_000);
    await flushPromises();
    const callsAtContractError = executor.mock.calls.length;
    expect(service.getDeviceRealtimeState("connection-a")).toMatchObject({
      status: "error",
      nextRefreshAt: null,
      retryBackoffMs: null,
      problems: [expect.objectContaining({ code: "response-device-contract", responsePath: "$" })]
    });

    await vi.advanceTimersByTimeAsync(120_000);
    expect(executor).toHaveBeenCalledTimes(callsAtContractError);

    unsub();
    editor.dispose();
  });

  it("aborts in-flight requests and ignores late responses on config change, host capability swap, restore, and dispose", async () => {
    const pending: Array<{ url: string; signal: AbortSignal; resolve: (response: DataResponseDescriptor) => void }> = [];
    const executor = vi.fn<DataRequestExecutor>((request) => new Promise<DataResponseDescriptor>((resolve) => {
      pending.push({ url: request.url, signal: request.signal, resolve });
    }));
    const editor = createRealtimeEditor({ executor, method: "GET" });
    const service = editor.getDataService!();

    const unsub = service.subscribeDeviceRealtime("connection-a", () => {});
    expect(pending).toHaveLength(1);
    const first = pending[0]!;

    // Renaming connection or changing deviceList does NOT abort deviceRealtime.
    const currentConn = editor.getSnapshot().dataSources.connections["connection-a"]!;
    expect(editor.dispatch({
      type: "update-data-connection",
      connectionId: "connection-a",
      connection: {
        name: "Plant API Renamed",
        baseUrl: currentConn.baseUrl,
        auth: currentConn.auth,
        headers: currentConn.headers,
        timeoutMs: currentConn.timeoutMs,
        deviceEndpoints: currentConn.deviceEndpoints
      }
    }).ok).toBe(true);
    expect(first.signal.aborted).toBe(false);
    expect(pending).toHaveLength(1);

    // Changing baseUrl aborts in-flight request and starts fresh one; late response is ignored.
    expect(editor.dispatch({
      type: "update-data-connection",
      connectionId: "connection-a",
      connection: {
        name: "Plant API Renamed",
        baseUrl: "https://api-v2.example.test/v2",
        auth: currentConn.auth,
        headers: currentConn.headers,
        timeoutMs: currentConn.timeoutMs,
        deviceEndpoints: currentConn.deviceEndpoints
      }
    }).ok).toBe(true);
    expect(first.signal.aborted).toBe(true);
    expect(pending).toHaveLength(2);
    expect(pending[1]!.url).toBe("https://api-v2.example.test/v2/devices/realtime");
    first.resolve(jsonResponse(sampleRealtimePayload(999)));
    await flushPromises();
    expect(service.getDeviceRealtimeState("connection-a").status).toBe("loading");

    // Replacing executor aborts the second request and ignores its late response.
    const second = pending[1]!;
    const replacementExecutor = vi.fn<DataRequestExecutor>(async () => jsonResponse(sampleRealtimePayload(55)));
    service.setHostCapabilities({ executor: replacementExecutor });
    expect(second.signal.aborted).toBe(true);
    second.resolve(jsonResponse(sampleRealtimePayload(888)));
    await flushPromises();
    expect(replacementExecutor).toHaveBeenCalledTimes(1);
    expect(service.getDeviceRealtime("connection-a", "pump-01").data[0]?.value).toBe(55);

    // maxResponseBytes-only update does NOT clear cached values or trigger a refetch.
    service.setHostCapabilities({ maxResponseBytes: 65_536 });
    expect(replacementExecutor).toHaveBeenCalledTimes(1);
    expect(service.getDeviceRealtime("connection-a", "pump-01").data[0]?.value).toBe(55);

    // editor.restore() resets device reads and refetches for active subscribers.
    const saved = editor.serialize();
    editor.restore(saved);
    await flushPromises();
    expect(replacementExecutor).toHaveBeenCalledTimes(2);

    // Dispose aborts any active run and stops all future timers.
    const disposePending: AbortSignal[] = [];
    service.setHostCapabilities({
      executor: (request) => {
        disposePending.push(request.signal);
        return new Promise<DataResponseDescriptor>(() => {});
      }
    });
    expect(disposePending).toHaveLength(1);
    expect(disposePending[0]!.aborted).toBe(false);
    editor.dispose();
    expect(disposePending[0]!.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    unsub();
  });

  it("reports missing endpoint or credential cleanly and recovers when configured", async () => {
    const executor = vi.fn<DataRequestExecutor>(async () => jsonResponse(sampleRealtimePayload(19)));
    const editor = createRealtimeEditor({
      executor,
      credentials: [],
      connections: {
        "connection-a": {
          id: "connection-a",
          name: "Plant API",
          baseUrl: "https://api.example.test/v1",
          auth: { kind: "bearer", credentialRef: "cred-a" },
          headers: {},
          timeoutMs: 5_000
        }
      }
    });
    const service = editor.getDataService!();

    const unsub = service.subscribeDeviceRealtime("connection-a", () => {});
    expect(service.getDeviceRealtimeState("connection-a")).toMatchObject({
      status: "error",
      problems: [expect.objectContaining({ code: "endpoint-not-configured" })]
    });

    // Configure deviceRealtime endpoint: now surfaces missing credential.
    const current = editor.getSnapshot().dataSources.connections["connection-a"]!;
    expect(editor.dispatch({
      type: "update-data-connection",
      connectionId: "connection-a",
      connection: {
        name: current.name,
        baseUrl: current.baseUrl,
        auth: current.auth,
        headers: current.headers,
        timeoutMs: current.timeoutMs,
        deviceEndpoints: {
          deviceRealtime: { method: "GET", readOnly: true, path: "/devices/realtime", parameters: [] }
        }
      }
    }).ok).toBe(true);
    expect(service.getDeviceRealtimeState("connection-a")).toMatchObject({
      status: "error",
      problems: [expect.objectContaining({ code: "credential-unavailable" })]
    });

    // Provide credential via setHostCapabilities: automatically fetches and transitions to ready.
    service.setHostCapabilities({
      credentials: [{ ref: "cred-a", label: "Plant token", available: true }]
    });
    await flushPromises();
    expect(executor).toHaveBeenCalledTimes(1);
    expect(service.getDeviceRealtimeState("connection-a").status).toBe("ready");
    expect(service.getDeviceRealtime("connection-a", "pump-01").data[0]?.value).toBe(19);

    unsub();
    editor.dispose();
  });

  it("handles POST config/auth invalidation, transport errors, HTTP-date Retry-After, connection deletion, and dispose waiters", async () => {
    // 1. POST aborts and clears without auto-rerunning on config or host capability change.
    const postSignals: AbortSignal[] = [];
    const postExecutor = vi.fn<DataRequestExecutor>((request) => {
      postSignals.push(request.signal);
      if (postSignals.length === 1) {
        return Promise.resolve(jsonResponse(sampleRealtimePayload(10)));
      }
      return new Promise<DataResponseDescriptor>(() => {});
    });
    const postEditor = createRealtimeEditor({ executor: postExecutor, method: "POST" });
    const postService = postEditor.getDataService!();
    const unsubPost = postService.subscribeDeviceRealtime("connection-a", () => {});
    await flushPromises();
    expect(postExecutor).toHaveBeenCalledTimes(1);
    expect(postService.getDeviceRealtimeState("connection-a").status).toBe("ready");

    // Start manual POST refresh, then change host auth while in-flight.
    const pendingRefresh = postService.refreshDeviceRealtime("connection-a");
    expect(postExecutor).toHaveBeenCalledTimes(2);
    postService.setHostCapabilities({ authRevision: 2 });
    expect(postSignals[1]!.aborted).toBe(true);
    const settledAfterHostChange = await pendingRefresh;
    expect(settledAfterHostChange).toMatchObject({ status: "idle", phase: "waiting", records: [] });
    expect(postExecutor).toHaveBeenCalledTimes(2);

    // Changing connection URL while subscribed to POST does not auto-run POST.
    const postConn = postEditor.getSnapshot().dataSources.connections["connection-a"]!;
    expect(postEditor.dispatch({
      type: "update-data-connection",
      connectionId: "connection-a",
      connection: { ...postConn, baseUrl: "https://api-next.example.test/v1" }
    }).ok).toBe(true);
    expect(postExecutor).toHaveBeenCalledTimes(2);
    unsubPost();
    postEditor.dispose();

    // 2. Transport error retries GET with backoff, HTTP-date Retry-After is respected,
    //    and deleting a subscribed connection transitions to connection-not-found.
    let mode: "throw" | "retry-date" | "hang" = "throw";
    const getExecutor = vi.fn<DataRequestExecutor>(async () => {
      if (mode === "throw") {
        throw new Error("socket reset");
      }
      if (mode === "retry-date") {
        return jsonResponse({ error: "busy" }, {
          status: 503,
          headers: { "Retry-After": new Date(Date.now() + 18_000).toUTCString() }
        });
      }
      return new Promise<DataResponseDescriptor>(() => {});
    });
    const getEditor = createRealtimeEditor({ executor: getExecutor, method: "GET" });
    const getService = getEditor.getDataService!();
    const unsubGet = getService.subscribeDeviceRealtime("connection-a", () => {});
    await flushPromises();
    expect(getService.getDeviceRealtimeState("connection-a")).toMatchObject({
      status: "error",
      retryBackoffMs: 5_000,
      problems: [expect.objectContaining({ code: "request-failed", message: "socket reset" })]
    });

    mode = "retry-date";
    await vi.advanceTimersByTimeAsync(5_000);
    await flushPromises();
    expect(getService.getDeviceRealtimeState("connection-a").retryBackoffMs).toBe(18_000);

    // Deleting the subscribed connection clears timers and reports connection-not-found.
    expect(getEditor.dispatch({ type: "delete-data-connection", connectionId: "connection-a" }).ok).toBe(true);
    expect(getService.getDeviceRealtimeState("connection-a")).toMatchObject({
      status: "error",
      problems: [expect.objectContaining({ code: "connection-not-found" })]
    });

    // Dispose resolves any in-flight refresh waiter cleanly.
    mode = "hang";
    const disposeEditor = createRealtimeEditor({ executor: getExecutor, method: "GET" });
    const disposeService = disposeEditor.getDataService!();
    const refreshWaiter = disposeService.refreshDeviceRealtime("connection-a");
    disposeEditor.dispose();
    const afterDispose = await refreshWaiter;
    expect(afterDispose.phase).toBe("idle");

    unsubGet();
    getEditor.dispose();
  });

  it("reads and subscribes bound object and imported nodes over the shared deviceRealtime channel and tracks dynamic binding changes", async () => {
    let connACalls = 0;
    let connBCalls = 0;
    const executor = vi.fn<DataRequestExecutor>(async (request) => {
      if (request.url.startsWith("https://api-b.example.test")) {
        connBCalls += 1;
        return jsonResponse([
          {
            deviceId: "chiller-01",
            runningStatus: 2,
            runningStatusEnum: [{ value: 2, desc: "Alarm" }],
            observedAt: "2026-04-01T08:05:00.000Z",
            data: [{ key: "pressure", desc: "Pressure", valueType: "number", value: 9.4, unit: "bar" }]
          }
        ]);
      }
      connACalls += 1;
      return jsonResponse([
        ...sampleRealtimePayload(25.5),
        {
          deviceId: "impeller-02",
          runningStatus: 0,
          runningStatusEnum: [
            { value: 0, desc: "Stopped" },
            { value: 1, desc: "Running" }
          ],
          observedAt: "2026-04-01T08:01:00.000Z",
          data: [{ key: "rpm", desc: "Speed", valueType: "number", value: 1450, unit: "rpm" }]
        }
      ]);
    });
    const editor = createRealtimeEditor({
      executor,
      connections: {
        "connection-a": {
          id: "connection-a",
          name: "Plant API A",
          baseUrl: "https://api-a.example.test/v1",
          auth: { kind: "none" },
          headers: {},
          timeoutMs: 5_000,
          deviceEndpoints: {
            deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
            deviceRealtime: { method: "GET", readOnly: true, path: "/devices/realtime", parameters: [] }
          }
        },
        "connection-b": {
          id: "connection-b",
          name: "Plant API B",
          baseUrl: "https://api-b.example.test/v1",
          auth: { kind: "none" },
          headers: {},
          timeoutMs: 5_000,
          deviceEndpoints: {
            deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
            deviceRealtime: { method: "GET", readOnly: true, path: "/devices/realtime", parameters: [] }
          }
        }
      }
    });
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

    const service = editor.getDataService();

    // Unbound node read + subscribe emit "unbound" without firing network requests.
    expect(service.getNodeDeviceRealtime("object-a")).toMatchObject({
      nodeId: "object-a",
      connectionId: null,
      deviceId: null,
      status: "unbound",
      device: null,
      data: []
    });
    const objectEvents: DataNodeDeviceRealtimeState[] = [];
    const childEvents: DataNodeDeviceRealtimeState[] = [];
    const unsubObject = service.subscribeNodeDeviceRealtime("object-a", (state) => objectEvents.push(state));
    const unsubChild = service.subscribeNodeDeviceRealtime(importedChild.id, (state) => childEvents.push(state));
    expect(objectEvents.at(-1)?.status).toBe("unbound");
    expect(childEvents.at(-1)?.status).toBe("unbound");
    expect(executor).toHaveBeenCalledTimes(0);

    // Binding the object node AND the imported child node AND a data-display card subscriber
    // on the same connection shares ONE deviceRealtime request.
    const unsubCard = service.subscribeDeviceRealtimeDevice("connection-a", "pump-01", () => {});
    expect(editor.dispatch({
      type: "set-node-device-binding",
      binding: { nodeId: "object-a", connectionId: "connection-a", deviceId: "pump-01" }
    }).ok).toBe(true);
    expect(editor.dispatch({
      type: "set-node-device-binding",
      binding: { nodeId: importedChild.id, connectionId: "connection-a", deviceId: "impeller-02" }
    }).ok).toBe(true);
    await flushPromises();

    expect(connACalls).toBe(1);
    expect(executor).toHaveBeenCalledTimes(1);
    expect(service.getNodeDeviceRealtime("object-a")).toMatchObject({
      nodeId: "object-a",
      connectionId: "connection-a",
      deviceId: "pump-01",
      status: "ready",
      runningStatus: 1,
      data: [{ key: "temperature", desc: "Temperature", valueType: "number", value: 25.5, unit: "°C" }]
    });
    expect(objectEvents.at(-1)).toEqual(service.getNodeDeviceRealtime("object-a"));
    expect(service.getNodeDeviceRealtime(importedChild.id)).toMatchObject({
      nodeId: importedChild.id,
      connectionId: "connection-a",
      deviceId: "impeller-02",
      status: "ready",
      runningStatus: 0,
      data: [{ key: "rpm", desc: "Speed", valueType: "number", value: 1450, unit: "rpm" }]
    });
    expect(childEvents.at(-1)).toEqual(service.getNodeDeviceRealtime(importedChild.id));

    // Rebinding object-a to another device on the SAME connection emits immediately with ZERO extra requests.
    expect(editor.dispatch({
      type: "set-node-device-binding",
      binding: { nodeId: "object-a", connectionId: "connection-a", deviceId: "impeller-02" }
    }).ok).toBe(true);
    expect(connACalls).toBe(1);
    expect(objectEvents.at(-1)).toMatchObject({
      nodeId: "object-a",
      connectionId: "connection-a",
      deviceId: "impeller-02",
      status: "ready",
      data: [{ key: "rpm", value: 1450 }]
    });

    // Rebinding object-a to a DIFFERENT connection switches channels cleanly.
    unsubCard();
    unsubChild();
    expect(editor.dispatch({
      type: "set-node-device-binding",
      binding: { nodeId: "object-a", connectionId: "connection-b", deviceId: "chiller-01" }
    }).ok).toBe(true);
    await flushPromises();

    expect(connBCalls).toBe(1);
    expect(service.getDeviceRealtimeState("connection-a").subscriberCount).toBe(0);
    expect(objectEvents.at(-1)).toMatchObject({
      nodeId: "object-a",
      connectionId: "connection-b",
      deviceId: "chiller-01",
      status: "ready",
      runningStatus: 2,
      data: [{ key: "pressure", value: 9.4, unit: "bar" }]
    });

    // Unbinding transitions to "unbound" and stops polling on connection-b.
    expect(editor.dispatch({ type: "delete-node-device-binding", nodeId: "object-a" }).ok).toBe(true);
    expect(objectEvents.at(-1)).toMatchObject({
      nodeId: "object-a",
      connectionId: null,
      deviceId: null,
      status: "unbound"
    });
    expect(service.getDeviceRealtimeState("connection-b").subscriberCount).toBe(0);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(connACalls).toBe(1);
    expect(connBCalls).toBe(1);

    // Deleting a bound model node also transitions active subscribers to "unbound".
    expect(editor.dispatch({
      type: "set-node-device-binding",
      binding: { nodeId: "object-a", connectionId: "connection-a", deviceId: "pump-01" }
    }).ok).toBe(true);
    await flushPromises();
    expect(objectEvents.at(-1)?.status).toBe("ready");
    expect(editor.dispatch({ type: "delete-nodes", nodeIds: ["object-a"] }).ok).toBe(true);
    expect(objectEvents.at(-1)?.status).toBe("unbound");
    expect(service.getDeviceRealtimeState("connection-a").subscriberCount).toBe(0);

    unsubObject();
    editor.dispose();
  });
});

function sampleRealtimePayload(temperature: number): DataDeviceRealtimeItem[] {
  return [
    {
      deviceId: "pump-01",
      runningStatus: 1,
      runningStatusEnum: [
        { value: 0, desc: "Stopped" },
        { value: 1, desc: "Running" }
      ],
      observedAt: "2026-04-01T08:00:00.000Z",
      data: [
        { key: "temperature", desc: "Temperature", valueType: "number", value: temperature, unit: "°C" }
      ]
    }
  ];
}

function jsonResponse(body: unknown, options: { status?: number; headers?: Record<string, string> } = {}): DataResponseDescriptor {
  return {
    status: options.status ?? 200,
    contentType: "application/json",
    headers: options.headers ?? {},
    body: JSON.stringify(body)
  };
}

function createRealtimeEditor(options: {
  executor?: DataRequestExecutor | null;
  credentials?: readonly DataCredentialDescriptor[];
  connections?: Record<string, DataConnection>;
  method?: "GET" | "POST";
  timeoutMs?: number;
} = {}) {
  const method = options.method ?? "GET";
  const connections = options.connections ?? {
    "connection-a": {
      id: "connection-a",
      name: "Plant API",
      baseUrl: "https://api.example.test/v1",
      auth: { kind: "none" },
      headers: {},
      timeoutMs: options.timeoutMs ?? 5_000,
      deviceEndpoints: {
        deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
        deviceRealtime: { method, readOnly: true, path: "/devices/realtime", parameters: [] }
      }
    }
  };
  return createEditor({
    executor: options.executor ?? null,
    credentials: options.credentials,
    snapshot: {
      ...createEmptySnapshot("scene-a"),
      dataSources: {
        connections,
        bindings: {}
      }
    }
  });
}

async function flushPromises(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}
