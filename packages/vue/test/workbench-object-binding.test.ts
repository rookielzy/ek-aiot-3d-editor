import { DOMWrapper, flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { markRaw, nextTick } from "vue";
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
import EditorWorkbench from "../src/components/EditorWorkbench.vue";
import { inspectorOptions, selectInspectorOption } from "./support/inspector-controls";

describe("Vue object device binding", () => {
  beforeEach(() => {
    window.localStorage.removeItem("ek-aiot.workbench.locale");
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("supports single selection of GLB top-level and internal child nodes directly while guiding unsupported and multi selections", async () => {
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

    const wrapper = mountWorkbench(editor);
    const inspector = () => wrapper.get("aside.ek-inspector");
    const dataPanel = () => inspector().get('[role="tabpanel"][id$="-panel-data"]');
    await clickTab(inspector(), "Device data");

    // Empty selection
    expect(dataPanel().text()).toContain("Select a single GLB object or internal child node to bind a device.");

    // Top-level GLB object -> renders binding form directly
    await selectNode(wrapper, "Pump object");
    expect(dataPanel().find('[role="combobox"][aria-label="Data source"]').exists()).toBe(true);

    // GLB internal child node -> renders binding form directly (no redirect to owner object)
    await clickButton(wrapper, "Expand Pump object");
    await selectNode(wrapper, "Impeller");
    expect(editor.getSnapshot().selection.nodeId).toBe(imported.id);
    expect(dataPanel().findAll("button").some((button) => /Select owner/i.test(button.text()))).toBe(false);
    expect(dataPanel().find('[role="combobox"][aria-label="Data source"]').exists()).toBe(true);

    // Multi-selection -> single-selection guidance
    const pumpRow = findTreeRow(wrapper, "Pump object");
    await pumpRow.trigger("click", { ctrlKey: true });
    await settle();
    expect(dataPanel().text()).toContain("Device binding is available for one model node at a time. Select a single node.");
    expect(dataPanel().find('[role="combobox"][aria-label="Data source"]').exists()).toBe(false);

    // Group -> unsupported guidance
    await selectNode(wrapper, "Pump group");
    expect(dataPanel().text()).toContain("Groups cannot carry a device binding. Select a GLB object or internal child node.");

    // Light -> unsupported guidance
    const lightNode = Object.values(editor.getSnapshot().nodes).find((node) => node.kind === "light")!;
    editor.dispatch({ type: "select-node", nodeId: lightNode.id });
    await settle();
    await clickTab(inspector(), "Device data");
    expect(dataPanel().text()).toContain("Lights cannot carry a device binding. Select a GLB object or internal child node.");

    // Camera -> unsupported guidance
    const cameraNode = Object.values(editor.getSnapshot().nodes).find((node) => node.kind === "camera")!;
    editor.dispatch({ type: "select-node", nodeId: cameraNode.id });
    await settle();
    await clickTab(inspector(), "Device data");
    expect(dataPanel().text()).toContain("Cameras cannot carry a device binding. Select a GLB object or internal child node.");

    // Data display card -> explicit data-display unsupported guidance
    editor.dispatch({ type: "select-node", nodeId: "card-a" });
    await settle();
    await clickTab(inspector(), "Properties");
    await clickTab(inspector(), "Device data");
    expect(dataPanel().text()).toContain("Data display cards manage their own device field independently. Select a GLB object or internal child node.");

    wrapper.unmount();
    editor.dispose();
  });

  it("lists only dual-endpoint data sources and offers a one-click jump to Data sources when none are ready", async () => {
    const editor = createEditor();
    seedGlbWithImportedChild(editor, "object-a", "Pump object", "Impeller");
    const wrapper = mountWorkbench(editor);
    const inspector = () => wrapper.get("aside.ek-inspector");
    const dataPanel = () => inspector().get('[role="tabpanel"][id$="-panel-data"]');
    await selectNode(wrapper, "Pump object");
    await clickTab(inspector(), "Device data");

    // Collapse left panel to verify one-click jump expands it AND switches to Data sources.
    await clickButton(wrapper, "Collapse left panel");
    expect(wrapper.get('[aria-label="Project panel"]').element.hasAttribute("hidden")).toBe(true);

    // No connections yet -> empty-state guidance + Open Data sources button, no query buttons
    expect(dataPanel().text()).toContain("No ready data sources");
    expect(dataPanel().find('[role="combobox"][aria-label="Data source"]').exists()).toBe(false);
    expect(dataPanel().findAll("button").some((button) => /Create query/i.test(button.text()))).toBe(false);

    await clickButton(dataPanel(), "Open Data sources");
    const projectPanel = wrapper.get('[aria-label="Project panel"]');
    expect(projectPanel.element.hasAttribute("hidden")).toBe(false);
    const dataSection = projectPanel.get('section[aria-label="Data sources"]');
    expect(dataSection.element.hasAttribute("hidden")).toBe(false);

    // Add incomplete connections (0 endpoints, list-only, realtime-only) -> still shows incomplete guidance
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
    await settle();

    expect(dataPanel().text()).toContain("No ready data sources");
    expect(dataPanel().text()).toMatch(/must configure both Device list and Device realtime data endpoints/i);
    expect(dataPanel().find('[role="combobox"][aria-label="Data source"]').exists()).toBe(false);

    // Add one dual-endpoint connection -> ONLY that connection appears in the Data source picker
    seedConnection(editor, {
      id: "conn-ready",
      name: "Plant API",
      deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
      deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] }
    });
    await settle();

    const sourceSelect = dataPanel().get('[role="combobox"][aria-label="Data source"]');
    const options = await inspectorOptions(sourceSelect);
    const labels = options.map((option) => option.text().trim());
    expect(labels).toContain("Plant API");
    expect(labels).not.toContain("No Endpoints");
    expect(labels).not.toContain("List Only");
    expect(labels).not.toContain("Realtime Only");

    wrapper.unmount();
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

    const wrapper = mountWorkbench(editor);
    const inspector = () => wrapper.get("aside.ek-inspector");
    const dataPanel = () => inspector().get('[role="tabpanel"][id$="-panel-data"]');
    await selectNode(wrapper, "Pump object");
    // No requests before opening Device data tab or choosing a data source.
    expect(requestedUrls).toEqual([]);

    await clickTab(inspector(), "Device data");
    expect(requestedUrls).toEqual([]);

    // Confirm legacy preview bar, detail card, and legacy form sections are absent.
    expect(findButton(wrapper, "Start data preview")).toBeUndefined();
    expect(wrapper.find('[aria-label="Device details"]').exists()).toBe(false);
    expect(dataPanel().text()).not.toContain("Click details");
    expect(dataPanel().text()).not.toContain("Status color");
    expect(findButton(dataPanel(), "Save binding")).toBeUndefined();
    expect(findButton(dataPanel(), "Create binding")).toBeUndefined();

    // Selecting Plant A automatically requests deviceList.
    await selectInspectorOption(dataPanel().get('[role="combobox"][aria-label="Data source"]'), "conn-a");
    await waitFor(() => dataPanel().find('[aria-label="Search by device name or ID"]').exists());
    expect(requestedUrls).toEqual(["https://plant-a.example.test/devices"]);

    // Large list stays virtualized (< 100 DOM options for 500 devices).
    const deviceCombobox = dataPanel().get('[aria-label="Search by device name or ID"]');
    await openDeviceCombobox(deviceCombobox);
    await waitFor(() => document.querySelectorAll('[role="option"]').length > 0);
    expect(document.querySelectorAll('[role="option"]').length).toBeLessThan(100);

    // Search by device name
    await deviceCombobox.setValue("Water pump 12");
    await settle();
    await waitFor(() => Boolean(findDeviceOption(/^Water pump 12\s*pump-12$/)));

    // Search by device ID and pick immediately (no Save/Cancel button needed).
    const historyBeforeBind = editor.getHistoryState();
    await deviceCombobox.setValue("pump-499");
    await settle();
    await waitFor(() => Boolean(findDeviceOption(/^Water pump 499\s*pump-499$/)));
    await pickDeviceOption(/^Water pump 499\s*pump-499$/);

    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "conn-a",
      deviceId: "pump-499"
    });
    expect(editor.getHistoryState()).toEqual({ undoCount: historyBeforeBind.undoCount + 1, redoCount: 0 });
    expect(JSON.stringify(editor.serialize())).not.toContain("Water pump 499");

    // Bound summary shows data source + device name + device ID + Unbind button (no live values table).
    const summary = dataPanel().get('section[aria-label="Current binding"]');
    expect(summary.text()).toContain("Plant A");
    expect(summary.text()).toContain("Water pump 499");
    expect(summary.text()).toContain("pump-499");
    expect(findButton(summary, "Unbind")).toBeTruthy();

    // Switching local data source dropdown before picking a new device preserves existing saved binding.
    const historyBeforeSwitch = editor.getHistoryState();
    await selectInspectorOption(dataPanel().get('[role="combobox"][aria-label="Data source"]'), "conn-b");
    await waitFor(() => requestedUrls.length === 2);
    expect(requestedUrls).toEqual([
      "https://plant-a.example.test/devices",
      "https://plant-b.example.test/devices"
    ]);
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "conn-a",
      deviceId: "pump-499"
    });
    expect(editor.getHistoryState()).toEqual(historyBeforeSwitch);
    expect(dataPanel().get('section[aria-label="Current binding"]').text()).toContain("Plant A");
    expect(dataPanel().get('section[aria-label="Current binding"]').text()).toContain("pump-499");
    expect(dataPanel().text()).toContain("Plant B");

    // Picking a device from Plant B replaces the saved binding in one undoable step.
    await waitFor(() => dataPanel().find('[aria-label="Search by device name or ID"]').exists());
    const plantBCombobox = dataPanel().get('[aria-label="Search by device name or ID"]');
    await openDeviceCombobox(plantBCombobox);
    await waitFor(() => Boolean(findDeviceOption(/Inlet valve.*valve-1/)));
    await pickDeviceOption(/Inlet valve.*valve-1/);
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "conn-b",
      deviceId: "valve-1"
    });
    expect(editor.getHistoryState()).toEqual({ undoCount: historyBeforeSwitch.undoCount + 1, redoCount: 0 });

    // Undo / Redo switching binding
    editor.undo();
    await settle();
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "conn-a",
      deviceId: "pump-499"
    });
    editor.redo();
    await settle();
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "conn-b",
      deviceId: "valve-1"
    });

    // Manual Refresh fetches newly added backend devices.
    await waitFor(() => dataPanel().find('[aria-label="Search by device name or ID"]').exists());
    const countBeforeRefresh = requestedUrls.length;
    plantBDevices = [
      { deviceId: "valve-1", deviceName: "Inlet valve" },
      { deviceId: "valve-2", deviceName: "Outlet valve" }
    ];
    await clickButton(dataPanel(), "Refresh list");
    await waitFor(() => requestedUrls.length === countBeforeRefresh + 1);
    await waitFor(() => dataPanel().find('[aria-label="Search by device name or ID"]').exists());
    const refreshedCombobox = dataPanel().get('[aria-label="Search by device name or ID"]');
    await openDeviceCombobox(refreshedCombobox);
    await refreshedCombobox.setValue("Outlet");
    await settle();
    await waitFor(() => Boolean(findDeviceOption(/Outlet valve.*valve-2/)));
    await refreshedCombobox.trigger("keydown", { key: "Escape" });
    await settle();

    // Unbind is immediate and undoable/redoable.
    await clickButton(dataPanel(), "Unbind");
    expect(editor.getSnapshot().dataSources.bindings).toEqual({});
    expect(dataPanel().find('section[aria-label="Current binding"]').exists()).toBe(false);
    editor.undo();
    await settle();
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "conn-b",
      deviceId: "valve-1"
    });
    editor.redo();
    await settle();
    expect(editor.getSnapshot().dataSources.bindings).toEqual({});

    wrapper.unmount();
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

    const wrapper = mountWorkbench(editor);
    const inspector = () => wrapper.get("aside.ek-inspector");
    const dataPanel = () => inspector().get('[role="tabpanel"][id$="-panel-data"]');
    await clickTab(inspector(), "Device data");

    // Bind top-level object to pump-1
    await selectNode(wrapper, "Pump object");
    await selectInspectorOption(dataPanel().get('[role="combobox"][aria-label="Data source"]'), "conn-a");
    await waitFor(() => dataPanel().find('[aria-label="Search by device name or ID"]').exists());
    const ownerCombo = dataPanel().get('[aria-label="Search by device name or ID"]');
    await openDeviceCombobox(ownerCombo);
    await waitFor(() => Boolean(findDeviceOption(/Main pump.*pump-1/)));
    await pickDeviceOption(/Main pump.*pump-1/);
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "conn-a",
      deviceId: "pump-1"
    });

    // Bind internal child directly to the SAME device pump-1
    await clickButton(wrapper, "Expand Pump object");
    await selectNode(wrapper, "Impeller");
    await selectInspectorOption(dataPanel().get('[role="combobox"][aria-label="Data source"]'), "conn-a");
    await waitFor(() => dataPanel().find('[aria-label="Search by device name or ID"]').exists());
    const childCombo = dataPanel().get('[aria-label="Search by device name or ID"]');
    await openDeviceCombobox(childCombo);
    await waitFor(() => Boolean(findDeviceOption(/Main pump.*pump-1/)));
    await pickDeviceOption(/Main pump.*pump-1/);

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
    await clickButton(dataPanel(), "Unbind");
    expect(editor.getSnapshot().dataSources.bindings[imported.id]).toBeUndefined();
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "conn-a",
      deviceId: "pump-1"
    });
    editor.undo();
    await settle();
    expect(editor.getSnapshot().dataSources.bindings[imported.id]).toEqual({
      nodeId: imported.id,
      connectionId: "conn-a",
      deviceId: "pump-1"
    });

    wrapper.unmount();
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

    const wrapper = mountWorkbench(editor, { locale: "en" });
    const inspector = () => wrapper.get("aside.ek-inspector");
    const dataPanel = () => inspector().get('[role="tabpanel"][id$="-panel-data"]');
    await selectNode(wrapper, "Pump object");
    await clickTab(inspector(), "Device data");

    // 1. deviceList fails -> binding stays intact & visible with error alert + Retry button
    await waitFor(() => dataPanel().find('[role="alert"]').exists());
    const alert = dataPanel().get('[role="alert"]');
    expect(alert.text()).toContain("Could not load device list");
    expect(alert.text()).toContain("HTTP 503");
    const summaryOnFail = dataPanel().get('section[aria-label="Current binding"]');
    expect(summaryOnFail.text()).toContain("Plant A");
    expect(summaryOnFail.text()).toContain("pump-1");
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "conn-a",
      deviceId: "pump-1"
    });

    // 2. Retry returns a device list that omits pump-1 -> keeps binding + shows missing-device notice with inline Retry
    phase = "omitted";
    await clickButton(alert, "Retry");
    await waitFor(() => requestCount === 2);
    await waitFor(() => /Saved device pump-1 was not found in the latest device list/i.test(dataPanel().text()));
    const missingNotice = dataPanel().findAll(".ek-workbench__binding-notice")
      .find((notice) => /Saved device pump-1 was not found/i.test(notice.text()));
    expect(missingNotice).toBeTruthy();
    expect(dataPanel().get('section[aria-label="Current binding"]').text()).toContain("pump-1");
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "conn-a",
      deviceId: "pump-1"
    });

    // 3. Inline Retry inside missing-device notice refreshes deviceList -> resolves display name & clears notice
    phase = "restored";
    await clickButton(missingNotice!, "Retry");
    await waitFor(() => requestCount === 3);
    await waitFor(() => dataPanel().get('section[aria-label="Current binding"]').text().includes("Primary pump"));
    expect(dataPanel().text()).not.toMatch(/Saved device pump-1 was not found/i);

    // 4. Localized zh-CN copy renders cleanly without mutating snapshot
    const snapshotBefore = editor.getSnapshot().dataSources;
    await wrapper.setProps({ locale: "zh-CN" });
    await settle();
    expect(dataPanel().get('section[aria-label="当前设备绑定"]').text()).toContain("Primary pump");
    expect(findButton(dataPanel(), "解除绑定")).toBeTruthy();
    expect(findButton(dataPanel(), "刷新列表")).toBeTruthy();
    expect(editor.getSnapshot().dataSources).toEqual(snapshotBefore);

    wrapper.unmount();
    editor.dispose();
  });

  it("keeps the highlighted option scrolled into view during virtualized keyboard navigation (ArrowDown, ArrowUp, Home, End)", async () => {
    const devices = Array.from({ length: 500 }, (_, index) => ({
      deviceId: `pump-${index}`,
      deviceName: `Water pump ${index}`
    }));
    const executor = vi.fn<DataRequestExecutor>(async () => jsonResponse(devices));
    const editor = createEditor({ executor });
    seedGlbWithImportedChild(editor, "object-a", "Pump object", "Impeller");
    seedConnection(editor, {
      id: "conn-a",
      name: "Plant A",
      baseUrl: "https://plant-a.example.test",
      deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
      deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] }
    });

    const wrapper = mountWorkbench(editor);
    const inspector = () => wrapper.get("aside.ek-inspector");
    const dataPanel = () => inspector().get('[role="tabpanel"][id$="-panel-data"]');
    await selectNode(wrapper, "Pump object");
    await clickTab(inspector(), "Device data");
    await selectInspectorOption(dataPanel().get('[role="combobox"][aria-label="Data source"]'), "conn-a");
    await waitFor(() => dataPanel().find('[aria-label="Search by device name or ID"]').exists());

    const combobox = dataPanel().get('[aria-label="Search by device name or ID"]');
    await openDeviceCombobox(combobox);
    await waitFor(() => document.querySelectorAll('[role="option"]').length > 0);
    const scrollContainer = document.querySelector<HTMLElement>(".ek-device-select-scroll");
    expect(scrollContainer).toBeTruthy();

    // End jumps to the final virtualized option (index 499) and scrolls the viewport down.
    await combobox.trigger("keydown", { key: "End" });
    await settle();
    expect(scrollContainer!.scrollTop).toBeGreaterThan(0);
    const highlightedEnd = document.querySelector<HTMLElement>('[role="option"][data-highlighted]');
    expect(highlightedEnd?.textContent).toContain("pump-499");

    // ArrowUp moves to index 498 and keeps it highlighted inside the scrolled window.
    await combobox.trigger("keydown", { key: "ArrowUp" });
    await settle();
    const highlightedPrev = document.querySelector<HTMLElement>('[role="option"][data-highlighted]');
    expect(highlightedPrev?.textContent).toContain("pump-498");

    // Home jumps back to index 0 and scrolls viewport back to the top.
    await combobox.trigger("keydown", { key: "Home" });
    await settle();
    expect(scrollContainer!.scrollTop).toBe(0);
    const highlightedHome = document.querySelector<HTMLElement>('[role="option"][data-highlighted]');
    expect(highlightedHome?.textContent).toContain("pump-0");

    // Repeated ArrowDown past the 256px viewport scrolls the virtual window forward and allows Enter to commit.
    for (let step = 0; step < 12; step += 1) {
      await combobox.trigger("keydown", { key: "ArrowDown" });
      await settle();
    }
    expect(scrollContainer!.scrollTop).toBeGreaterThan(0);
    const highlightedTwelfth = document.querySelector<HTMLElement>('[role="option"][data-highlighted]');
    expect(highlightedTwelfth?.textContent).toContain("pump-12");

    await combobox.trigger("keydown", { key: "Enter" });
    await settle();
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "conn-a",
      deviceId: "pump-12"
    });

    wrapper.unmount();
    editor.dispose();
  });
});

function mountWorkbench(
  editor: ReturnType<typeof createEditor>,
  props: Record<string, unknown> = {}
): VueWrapper {
  return mount(EditorWorkbench, {
    props: { editor: markRaw(editor), rendererFactory: fakeRenderer, locale: "en", ...props },
    attachTo: document.body
  });
}

async function openDeviceCombobox(input: DOMWrapper<Element>): Promise<void> {
  await input.trigger("click");
  await settle();
}

function findDeviceOption(pattern: RegExp): HTMLElement | null {
  const options = [...document.querySelectorAll<HTMLElement>('[role="option"]')];
  return options.find((option) => pattern.test((option.textContent ?? "").trim())) ?? null;
}

async function pickDeviceOption(pattern: RegExp): Promise<void> {
  const option = findDeviceOption(pattern);
  if (!option) {
    const labels = [...document.querySelectorAll('[role="option"]')].map((el) => el.textContent?.trim()).join(" | ");
    throw new Error(`Device option ${pattern} not found. Options: ${labels}`);
  }
  await new DOMWrapper(option).trigger("click");
  await settle();
}

function findTreeRow(wrapper: VueWrapper, title: string): DOMWrapper<Element> {
  const row = wrapper.findAll("button.ek-workbench__tree-row")
    .find((candidate) => candidate.attributes("title") === title);
  if (!row) throw new Error(`Tree row "${title}" not found`);
  return row;
}

async function selectNode(wrapper: VueWrapper, title: string): Promise<void> {
  await findTreeRow(wrapper, title).trigger("click");
  await settle();
}

async function clickTab(root: DOMWrapper<Element>, label: string): Promise<void> {
  const tab = root.findAll('[role="tab"]').find((candidate) => candidate.text().trim() === label);
  if (!tab) {
    throw new Error(`Tab "${label}" not found. Tabs: ${root.findAll('[role="tab"]').map((item) => item.text().trim()).join(" | ")}`);
  }
  await tab.trigger("click");
  await settle();
}

function findButton(root: Pick<DOMWrapper<Element>, "findAll">, label: string) {
  return root.findAll("button").find((button) =>
    button.attributes("aria-label") === label || button.text().trim() === label
  );
}

async function clickButton(root: Pick<DOMWrapper<Element>, "findAll">, label: string): Promise<void> {
  const button = findButton(root, label);
  if (!button) {
    throw new Error(`Button "${label}" not found. Buttons: ${
      root.findAll("button").map((item) => item.attributes("aria-label") ?? item.text().trim()).join(" | ")
    }`);
  }
  await button.trigger("click");
  await settle();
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

async function settle(): Promise<void> {
  await flushPromises();
  await nextTick();
  await nextTick();
}

async function waitFor(condition: () => boolean, timeout = 3000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (condition()) return;
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  await settle();
  if (!condition()) {
    throw new Error("Condition timed out");
  }
}

function fakeRenderer(container: HTMLElement): RendererLike {
  return {
    domElement: container.ownerDocument.createElement("canvas"),
    setSize() {},
    render() {},
    dispose() {}
  };
}
