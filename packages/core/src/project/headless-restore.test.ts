import { describe, expect, it, vi } from "vitest";
import {
  buildDataSourcesWorkspaceModel,
  buildSaveNodeDeviceBindingCommand,
  createEditor,
  getNodeDeviceBinding,
  type DataRequestExecutor
} from "../index";

describe("headless host restore (v11)", () => {
  it("restores a v11 data configuration in a new host without a DOM or WebGL and reads bound node realtime data", async () => {
    const source = createEditor();
    seedConfiguration(source);
    const packageBytes = source.exportProject().packageBytes as Uint8Array;
    source.dispose();

    // A fresh host: no container, no renderer, no runtime.
    const host = createEditor({ credentials: [{ ref: "plant-token", label: "Plant token", available: true }] });
    expect(host.getRuntime()).toBeNull();
    const result = host.importProject(packageBytes);

    expect(result.ok).toBe(true);
    expect(host.getRuntime()).toBeNull();
    expect(host.getSnapshot().dataSources.connections["connection-a"]).toMatchObject({ name: "Plant API" });
    expect(getNodeDeviceBinding(host.getSnapshot(), "object-a")).toEqual({
      nodeId: "object-a",
      connectionId: "connection-a",
      deviceId: "pump-01"
    });
    expect(buildDataSourcesWorkspaceModel(host.getSnapshot(), {
      credentials: host.getDataCredentials()
    })).toMatchObject({
      totalCount: 1,
      missingCredentialCount: 0,
      referencedCount: 1
    });

    const executor = vi.fn<DataRequestExecutor>(async () => ({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([{
        deviceId: "pump-01",
        runningStatus: 1,
        runningStatusEnum: [{ value: 1, desc: "Running" }],
        data: [{ key: "temperature", desc: "Temperature", valueType: "number", value: 42.6, unit: "°C" }]
      }])
    }));
    host.getDataService().setHostCapabilities({ executor });
    await host.getDataService().refreshDeviceRealtime("connection-a");

    expect(executor).toHaveBeenCalledTimes(1);
    expect(host.getDataService().getNodeDeviceRealtime("object-a")).toMatchObject({
      nodeId: "object-a",
      connectionId: "connection-a",
      deviceId: "pump-01",
      status: "ready",
      runningStatus: 1,
      data: [expect.objectContaining({ key: "temperature", value: 42.6 })]
    });
    host.dispose();
  });
});

function seedConfiguration(editor: ReturnType<typeof createEditor>): void {
  const connection = editor.dispatch({
    type: "create-data-connection",
    connection: {
      id: "connection-a",
      name: "Plant API",
      baseUrl: "https://api.example.test/v1",
      auth: { kind: "bearer", credentialRef: "plant-token" },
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
    asset: { id: "asset-a", source: new Uint8Array([1, 2, 3]) }
  });
  if (!imported.ok) throw new Error(imported.error);
  const binding = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
    nodeId: "object-a",
    connectionId: "connection-a",
    deviceId: "pump-01"
  });
  if (!binding.ok) throw new Error(binding.problems.map((problem) => problem.message).join("\n"));
  const savedBinding = editor.dispatch(binding.command);
  if (!savedBinding.ok) throw new Error(savedBinding.error);
}
