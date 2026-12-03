import React, { act } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  attachGlbImportManifestMetadata,
  buildSaveNodeDeviceBindingCommand,
  createEditor,
  createGlbImportManifest,
  type DataDeviceEndpointRequest,
  type DataRequestExecutor,
  type RendererLike
} from "@ek-aiot/3d-editor-core";
import { EditorWorkbench } from "../src/components/EditorWorkbench";
import { selectWorkbenchOption, workbenchOptionLabels } from "./support/workbench-select";

describe("React object device binding", () => {
  beforeEach(() => {
    window.localStorage.removeItem("ek-aiot.workbench.locale");
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("supports single selection of GLB top-level and internal child nodes directly while guiding unsupported and multi selections", () => {
    const editor = createEditor();
    seedGlbWithImportedChild(editor, "object-a", "Pump object", "Impeller");
    seedConnection(editor, {
      id: "conn-ready",
      name: "Plant API",
      deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
      deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] }
    });
    expect(editor.dispatch({ type: "create-group", nodeId: "group-a", name: "Pump group" }).ok).toBe(true);
    expect(editor.dispatch({
      type: "add-light",
      light: { id: "light-a", kind: "point", name: "Key light" }
    }).ok).toBe(true);
    expect(editor.dispatch({
      type: "create-camera-view",
      view: {
        id: "camera-a",
        name: "Front view",
        projection: { kind: "perspective", fov: 50 },
        position: [0, 2, 6],
        target: [0, 0, 0],
        near: 0.1,
        far: 100
      }
    }).ok).toBe(true);
    expect(editor.dispatch({
      type: "create-data-display",
      nodeId: "card-a",
      name: "Pump 1 · Temperature",
      source: { connectionId: "conn-ready", deviceId: "pump-1", fieldKey: "temperature" }
    }).ok).toBe(true);
    expect(editor.dispatch({ type: "select-node", nodeId: null }).ok).toBe(true);

    const imported = Object.values(editor.getSnapshot().nodes).find((node) =>
      node.kind === "imported" && node.ownerObjectId === "object-a" && node.source.kind === "node"
    );
    if (!imported) throw new Error("Expected an imported child node.");

    const view = render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} />);
    const inspector = within(screen.getByLabelText("Scene inspector"));
    fireEvent.click(inspector.getByRole("tab", { name: "Device data" }));

    // Empty selection
    expect(inspector.getByText("Select a single GLB object or internal child node to bind a device.")).toBeTruthy();

    // Top-level GLB object -> renders binding form directly
    fireEvent.click(screen.getByTitle("Pump object"));
    expect(inspector.getByRole("combobox", { name: "Data source" })).toBeTruthy();

    // GLB internal child node -> renders binding form directly (no redirect to owner object)
    fireEvent.click(screen.getByRole("button", { name: "Expand Pump object" }));
    fireEvent.click(screen.getByTitle("Impeller"));
    expect(editor.getSnapshot().selection.nodeId).toBe(imported.id);
    expect(inspector.queryByRole("button", { name: /Select owner/i })).toBeNull();
    expect(inspector.getByRole("combobox", { name: "Data source" })).toBeTruthy();

    // Multi-selection -> single-selection guidance
    fireEvent.click(screen.getByTitle("Pump object"), { ctrlKey: true });
    expect(inspector.getByText("Device binding is available for one model node at a time. Select a single node.")).toBeTruthy();
    expect(inspector.queryByRole("combobox", { name: "Data source" })).toBeNull();

    // Group -> unsupported guidance
    fireEvent.click(screen.getByTitle("Pump group"));
    expect(inspector.getByText("Groups cannot carry a device binding. Select a GLB object or internal child node.")).toBeTruthy();

    // Light -> unsupported guidance
    const lightNode = Object.values(editor.getSnapshot().nodes).find((node) => node.kind === "light")!;
    act(() => {
      editor.dispatch({ type: "select-node", nodeId: lightNode.id });
    });
    fireEvent.click(inspector.getByRole("tab", { name: "Device data" }));
    expect(inspector.getByText("Lights cannot carry a device binding. Select a GLB object or internal child node.")).toBeTruthy();

    // Camera -> unsupported guidance
    const cameraNode = Object.values(editor.getSnapshot().nodes).find((node) => node.kind === "camera")!;
    act(() => {
      editor.dispatch({ type: "select-node", nodeId: cameraNode.id });
    });
    fireEvent.click(inspector.getByRole("tab", { name: "Device data" }));
    expect(inspector.getByText("Cameras cannot carry a device binding. Select a GLB object or internal child node.")).toBeTruthy();

    // Data display card -> explicit data-display unsupported guidance
    act(() => {
      editor.dispatch({ type: "select-node", nodeId: "card-a" });
    });
    fireEvent.click(inspector.getByRole("tab", { name: "Properties" }));
    fireEvent.click(inspector.getByRole("tab", { name: "Device data" }));
    expect(inspector.getByText("Data display cards manage their own device field independently. Select a GLB object or internal child node.")).toBeTruthy();

    view.unmount();
    editor.dispose();
  });

  it("lists only dual-endpoint data sources and offers a one-click jump to Data sources when none are ready", () => {
    const editor = createEditor();
    seedGlbWithImportedChild(editor, "object-a", "Pump object", "Impeller");
    const view = render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} />);
    const inspector = within(screen.getByLabelText("Scene inspector"));
    fireEvent.click(screen.getByTitle("Pump object"));
    fireEvent.click(inspector.getByRole("tab", { name: "Device data" }));

    // Collapse left panel to verify one-click jump expands it AND switches to Data sources.
    fireEvent.click(screen.getByRole("button", { name: "Collapse left panel" }));
    expect(screen.getByLabelText("Project panel").hasAttribute("hidden")).toBe(true);

    // No connections yet -> empty-state guidance + Open Data sources button, no query buttons
    expect(inspector.getByText("No ready data sources")).toBeTruthy();
    expect(inspector.queryByRole("combobox", { name: "Data source" })).toBeNull();
    expect(inspector.queryByRole("button", { name: /Create query/i })).toBeNull();

    fireEvent.click(inspector.getByRole("button", { name: "Open Data sources" }));
    const projectPanel = screen.getByLabelText("Project panel");
    expect(projectPanel.hasAttribute("hidden")).toBe(false);
    expect(within(projectPanel).getByRole("heading", { name: "Data sources" }).closest("section")?.hasAttribute("hidden")).toBe(false);

    // Add incomplete connections (0 endpoints, list-only, realtime-only) -> still shows incomplete guidance
    act(() => {
      seedConnection(editor, { id: "conn-none", name: "No Endpoints" });
      seedConnection(editor, {
        id: "conn-list",
        name: "List Only",
        deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] }
      });
      seedConnection(editor, {
        id: "conn-rt",
        name: "Realtime Only",
        deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] }
      });
    });
    expect(inspector.getByText("No ready data sources")).toBeTruthy();
    expect(inspector.getByText(/must configure both Device list and Device realtime data endpoints/i)).toBeTruthy();
    expect(inspector.queryByRole("combobox", { name: "Data source" })).toBeNull();

    // Add one dual-endpoint connection -> ONLY that connection appears in the Data source picker
    act(() => {
      seedConnection(editor, {
        id: "conn-ready",
        name: "Plant API",
        deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
        deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] }
      });
    });
    const sourceSelect = inspector.getByRole("combobox", { name: "Data source" });
    const labels = workbenchOptionLabels(sourceSelect);
    expect(labels).toContain("Plant API");
    expect(labels).not.toContain("No Endpoints");
    expect(labels).not.toContain("List Only");
    expect(labels).not.toContain("Realtime Only");

    view.unmount();
    editor.dispose();
  });

  it("fetches deviceList automatically, filters large lists by name and ID, commits immediate undoable bindings, preserves saved binding on source switch, refreshes manually, and removes legacy UI", async () => {
    const requestedUrls: string[] = [];
    let plantBDevices = [{ deviceId: "valve-1", deviceName: "Inlet valve" }];
    const plantADevices = Array.from({ length: 500 }, (_, index) => ({
      deviceId: `pump-${index}`,
      deviceName: `Water pump ${index}`
    }));
    const executor = vi.fn<DataRequestExecutor>(async (request) => {
      requestedUrls.push(request.url);
      if (request.url.startsWith("https://plant-a.example.test")) {
        return jsonResponse(plantADevices);
      }
      return jsonResponse(plantBDevices);
    });

    const editor = createEditor({ executor });
    seedGlbWithImportedChild(editor, "object-a", "Pump object", "Impeller");
    seedConnection(editor, {
      id: "conn-a",
      name: "Plant A",
      baseUrl: "https://plant-a.example.test",
      deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
      deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] }
    });
    seedConnection(editor, {
      id: "conn-b",
      name: "Plant B",
      baseUrl: "https://plant-b.example.test",
      deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
      deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] }
    });

    const view = render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} />);
    const inspector = within(screen.getByLabelText("Scene inspector"));
    fireEvent.click(screen.getByTitle("Pump object"));
    // No requests before opening Device data tab or choosing a data source.
    expect(requestedUrls).toEqual([]);

    fireEvent.click(inspector.getByRole("tab", { name: "Device data" }));
    expect(requestedUrls).toEqual([]);

    // Confirm legacy preview bar, detail card, and legacy form sections are absent.
    expect(screen.queryByRole("button", { name: "Start data preview" })).toBeNull();
    expect(screen.queryByLabelText("Device details")).toBeNull();
    expect(inspector.queryByText("Click details")).toBeNull();
    expect(inspector.queryByText("Status color")).toBeNull();
    expect(inspector.queryByRole("button", { name: "Save binding" })).toBeNull();
    expect(inspector.queryByRole("button", { name: "Create binding" })).toBeNull();

    // Selecting Plant A automatically requests deviceList.
    selectWorkbenchOption(inspector.getByRole("combobox", { name: "Data source" }), "Plant A");
    const deviceCombobox = await inspector.findByRole("combobox", { name: "Search by device name or ID" });
    expect(requestedUrls).toEqual(["https://plant-a.example.test/devices"]);

    // Large list stays virtualized (< 100 DOM options for 500 devices).
    openDeviceCombobox(deviceCombobox);
    const listbox = await screen.findByRole("listbox");
    await waitFor(() => expect(within(listbox).getAllByRole("option").length).toBeGreaterThan(0));
    expect(within(listbox).getAllByRole("option").length).toBeLessThan(100);

    // Search by device name
    fireEvent.change(deviceCombobox, { target: { value: "Water pump 12" } });
    expect(await within(listbox).findByRole("option", { name: /^Water pump 12\s*pump-12$/ })).toBeTruthy();

    // Search by device ID and pick immediately (no Save/Cancel button needed).
    const historyBeforeBind = editor.getHistoryState();
    fireEvent.change(deviceCombobox, { target: { value: "pump-499" } });
    fireEvent.click(await within(listbox).findByRole("option", { name: /^Water pump 499\s*pump-499$/ }));

    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "conn-a",
      deviceId: "pump-499"
    });
    expect(editor.getHistoryState()).toEqual({ undoCount: historyBeforeBind.undoCount + 1, redoCount: 0 });
    expect(JSON.stringify(editor.serialize())).not.toContain("Water pump 499");

    // Bound summary shows data source + device name + device ID + Unbind button.
    const summary = inspector.getByRole("region", { name: "Current binding" });
    expect(summary.textContent).toContain("Plant A");
    expect(summary.textContent).toContain("Water pump 499");
    expect(summary.textContent).toContain("pump-499");
    expect(within(summary).getByRole("button", { name: "Unbind" })).toBeTruthy();

    // Switching local data source dropdown before picking a new device preserves existing saved binding.
    const historyBeforeSwitch = editor.getHistoryState();
    selectWorkbenchOption(inspector.getByRole("combobox", { name: "Data source" }), "Plant B");
    await waitFor(() => expect(requestedUrls).toEqual([
      "https://plant-a.example.test/devices",
      "https://plant-b.example.test/devices"
    ]));
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "conn-a",
      deviceId: "pump-499"
    });
    expect(editor.getHistoryState()).toEqual(historyBeforeSwitch);
    expect(inspector.getByRole("region", { name: "Current binding" }).textContent).toContain("Plant A");
    expect(inspector.getByRole("region", { name: "Current binding" }).textContent).toContain("pump-499");

    // Picking a device from Plant B replaces the saved binding in one undoable step.
    const plantBCombobox = await inspector.findByRole("combobox", { name: "Search by device name or ID" });
    openDeviceCombobox(plantBCombobox);
    const plantBListbox = await screen.findByRole("listbox");
    fireEvent.click(await within(plantBListbox).findByRole("option", { name: /Inlet valve.*valve-1/ }));
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "conn-b",
      deviceId: "valve-1"
    });
    expect(editor.getHistoryState()).toEqual({ undoCount: historyBeforeSwitch.undoCount + 1, redoCount: 0 });

    // Undo / Redo switching binding
    act(() => { editor.undo(); });
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "conn-a",
      deviceId: "pump-499"
    });
    act(() => { editor.redo(); });
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "conn-b",
      deviceId: "valve-1"
    });

    // Manual Refresh fetches newly added backend devices.
    await inspector.findByRole("combobox", { name: "Search by device name or ID" });
    const countBeforeRefresh = requestedUrls.length;
    plantBDevices = [
      { deviceId: "valve-1", deviceName: "Inlet valve" },
      { deviceId: "valve-2", deviceName: "Outlet valve" }
    ];
    fireEvent.click(inspector.getByRole("button", { name: "Refresh list" }));
    await waitFor(() => expect(requestedUrls).toHaveLength(countBeforeRefresh + 1));
    const refreshedCombobox = await inspector.findByRole("combobox", { name: "Search by device name or ID" });
    openDeviceCombobox(refreshedCombobox);
    const refreshedListbox = await screen.findByRole("listbox");
    fireEvent.change(refreshedCombobox, { target: { value: "Outlet" } });
    expect(await within(refreshedListbox).findByRole("option", { name: /Outlet valve.*valve-2/ })).toBeTruthy();
    fireEvent.keyDown(refreshedCombobox, { key: "Escape" });

    // Unbind is immediate and undoable/redoable.
    fireEvent.click(await inspector.findByRole("button", { name: "Unbind" }));
    expect(editor.getSnapshot().dataSources.bindings).toEqual({});
    expect(inspector.queryByRole("region", { name: "Current binding" })).toBeNull();
    act(() => { editor.undo(); });
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "conn-b",
      deviceId: "valve-1"
    });
    act(() => { editor.redo(); });
    expect(editor.getSnapshot().dataSources.bindings).toEqual({});

    view.unmount();
    editor.dispose();
  });

  it("binds a GLB internal child node directly and allows binding the same device to multiple nodes", async () => {
    const executor = vi.fn<DataRequestExecutor>(async () => jsonResponse([
      { deviceId: "pump-1", deviceName: "Main pump" }
    ]));
    const editor = createEditor({ executor });
    seedGlbWithImportedChild(editor, "object-a", "Pump object", "Impeller");
    seedConnection(editor, {
      id: "conn-a",
      name: "Plant A",
      baseUrl: "https://plant-a.example.test",
      deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
      deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] }
    });
    const imported = Object.values(editor.getSnapshot().nodes).find((node) =>
      node.kind === "imported" && node.ownerObjectId === "object-a" && node.source.kind === "node"
    )!;

    const view = render(<EditorWorkbench editor={editor} rendererFactory={fakeRenderer} />);
    const inspector = within(screen.getByLabelText("Scene inspector"));
    fireEvent.click(inspector.getByRole("tab", { name: "Device data" }));

    // Bind top-level object to pump-1
    fireEvent.click(screen.getByTitle("Pump object"));
    selectWorkbenchOption(inspector.getByRole("combobox", { name: "Data source" }), "Plant A");
    const ownerCombo = await inspector.findByRole("combobox", { name: "Search by device name or ID" });
    openDeviceCombobox(ownerCombo);
    const ownerListbox = await screen.findByRole("listbox");
    fireEvent.click(await within(ownerListbox).findByRole("option", { name: /Main pump.*pump-1/ }));
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "conn-a",
      deviceId: "pump-1"
    });

    // Bind internal child directly to the SAME device pump-1
    fireEvent.click(screen.getByRole("button", { name: "Expand Pump object" }));
    fireEvent.click(screen.getByTitle("Impeller"));
    selectWorkbenchOption(inspector.getByRole("combobox", { name: "Data source" }), "Plant A");
    const childCombo = await inspector.findByRole("combobox", { name: "Search by device name or ID" });
    openDeviceCombobox(childCombo);
    const childListbox = await screen.findByRole("listbox");
    fireEvent.click(await within(childListbox).findByRole("option", { name: /Main pump.*pump-1/ }));

    expect(editor.getSnapshot().dataSources.bindings[imported.id]).toEqual({
      nodeId: imported.id,
      connectionId: "conn-a",
      deviceId: "pump-1"
    });
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "conn-a",
      deviceId: "pump-1"
    });

    // Unbinding the internal child leaves the owner binding untouched and is undoable
    fireEvent.click(inspector.getByRole("button", { name: "Unbind" }));
    expect(editor.getSnapshot().dataSources.bindings[imported.id]).toBeUndefined();
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "conn-a",
      deviceId: "pump-1"
    });
    act(() => { editor.undo(); });
    expect(editor.getSnapshot().dataSources.bindings[imported.id]).toEqual({
      nodeId: imported.id,
      connectionId: "conn-a",
      deviceId: "pump-1"
    });

    view.unmount();
    editor.dispose();
  });

  it("tolerantly retains the saved binding with inline guidance and retry/refresh when deviceList fails or omits the saved device", async () => {
    let phase: "fail" | "omitted" | "restored" = "fail";
    let requestCount = 0;
    const executor = vi.fn<DataRequestExecutor>(async () => {
      requestCount += 1;
      if (phase === "fail") {
        return jsonResponse({ error: "offline" }, 503);
      }
      if (phase === "omitted") {
        return jsonResponse([{ deviceId: "pump-2", deviceName: "Backup pump" }]);
      }
      return jsonResponse([
        { deviceId: "pump-1", deviceName: "Primary pump" },
        { deviceId: "pump-2", deviceName: "Backup pump" }
      ]);
    });

    const editor = createEditor({ executor });
    seedGlbWithImportedChild(editor, "object-a", "Pump object", "Impeller");
    seedConnection(editor, {
      id: "conn-a",
      name: "Plant A",
      baseUrl: "https://plant-a.example.test",
      deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
      deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] }
    });
    const builtBinding = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
      nodeId: "object-a",
      connectionId: "conn-a",
      deviceId: "pump-1"
    });
    if (!builtBinding.ok) throw new Error(builtBinding.problems.map((problem) => problem.message).join("\n"));
    expect(editor.dispatch(builtBinding.command).ok).toBe(true);

    const view = render(<EditorWorkbench editor={editor} locale="en" rendererFactory={fakeRenderer} />);
    const inspector = within(screen.getByLabelText("Scene inspector"));
    fireEvent.click(screen.getByTitle("Pump object"));
    fireEvent.click(inspector.getByRole("tab", { name: "Device data" }));

    // 1. deviceList fails -> binding stays intact & visible with error alert + Retry button
    const alert = await inspector.findByRole("alert");
    expect(alert.textContent).toContain("Could not load device list");
    expect(alert.textContent).toContain("HTTP 503");
    const summaryOnFail = inspector.getByRole("region", { name: "Current binding" });
    expect(summaryOnFail.textContent).toContain("Plant A");
    expect(summaryOnFail.textContent).toContain("pump-1");
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "conn-a",
      deviceId: "pump-1"
    });

    // 2. Retry returns a device list that omits pump-1 -> keeps binding + shows missing-device notice with inline Retry
    phase = "omitted";
    fireEvent.click(within(alert).getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(requestCount).toBe(2));
    const missingText = await inspector.findByText(/Saved device pump-1 was not found in the latest device list/i);
    const missingNotice = missingText.closest(".ek-workbench__binding-notice") as HTMLElement | null;
    expect(missingNotice).toBeTruthy();
    expect(inspector.getByRole("region", { name: "Current binding" }).textContent).toContain("pump-1");
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "conn-a",
      deviceId: "pump-1"
    });

    // 3. Inline Retry inside missing-device notice refreshes deviceList -> resolves display name & clears notice
    phase = "restored";
    fireEvent.click(within(missingNotice!).getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(requestCount).toBe(3));
    await waitFor(() => {
      expect(inspector.getByRole("region", { name: "Current binding" }).textContent).toContain("Primary pump");
    });
    expect(inspector.queryByText(/Saved device pump-1 was not found/i)).toBeNull();

    // 4. Localized zh-CN copy renders cleanly
    view.rerender(<EditorWorkbench editor={editor} locale="zh-CN" rendererFactory={fakeRenderer} />);
    expect(inspector.getByRole("region", { name: "当前设备绑定" }).textContent).toContain("Primary pump");
    expect(inspector.getByRole("button", { name: "解除绑定" })).toBeTruthy();
    expect(inspector.getByRole("button", { name: "刷新列表" })).toBeTruthy();

    view.unmount();
    editor.dispose();
  });
});

function openDeviceCombobox(input: HTMLElement): void {
  fireEvent.mouseDown(input);
  fireEvent.click(input);
}

function seedGlbWithImportedChild(
  editor: ReturnType<typeof createEditor>,
  objectId: string,
  objectName: string,
  childName: string
): void {
  const imported = editor.dispatch({
    type: "import-glb",
    objectId,
    name: objectName,
    expandImportedTargets: true,
    asset: {
      id: `asset-${objectId}`,
      metadata: attachGlbImportManifestMetadata(undefined, createGlbImportManifest({
        gltf: {
          parser: {
            json: {
              nodes: [{ name: childName, mesh: 0 }],
              meshes: [{ name: `${childName}Mesh`, primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
              materials: [{ name: "Default" }]
            }
          }
        }
      }))
    }
  });
  if (!imported.ok) throw new Error(imported.error);
}

function seedConnection(
  editor: ReturnType<typeof createEditor>,
  options: {
    id: string;
    name: string;
    baseUrl?: string;
    deviceList?: DataDeviceEndpointRequest;
    deviceRealtime?: DataDeviceEndpointRequest;
  }
): void {
  const deviceEndpoints: Partial<Record<"deviceList" | "deviceRealtime", DataDeviceEndpointRequest>> = {};
  if (options.deviceList) deviceEndpoints.deviceList = options.deviceList;
  if (options.deviceRealtime) deviceEndpoints.deviceRealtime = options.deviceRealtime;
  const result = editor.dispatch({
    type: "create-data-connection",
    connection: {
      id: options.id,
      name: options.name,
      baseUrl: options.baseUrl ?? "https://api.example.test/v1",
      auth: { kind: "none" },
      headers: {},
      timeoutMs: 10_000,
      ...(Object.keys(deviceEndpoints).length > 0 ? { deviceEndpoints } : {})
    }
  });
  if (!result.ok) throw new Error(result.error);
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
