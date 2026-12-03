import { DOMWrapper, flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { markRaw, nextTick } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  attachGlbImportManifestMetadata,
  buildSaveNodeDeviceBindingCommand,
  createEditor,
  createGlbImportManifest,
  type DataRequestExecutor,
  type RendererLike
} from "@ek-aiot/3d-editor-core";
import { defaultArchiveAdapter, encodeArchiveJson } from "../../core/src/project/archive-adapter";
import EditorWorkbench from "../src/components/EditorWorkbench.vue";
import { runMenuCommand } from "./support/workbench-menu";
import "./support/inspector-controls";

describe("Vue data binding lifecycle and references", () => {
  beforeEach(() => {
    window.localStorage.removeItem("ek-aiot.workbench.locale");
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("cascades binding deletion when deleting a bound node and restores it on undo", async () => {
    const editor = createSeedEditor();
    const imported = Object.values(editor.getSnapshot().nodes).find((node) =>
      node.kind === "imported" && node.ownerObjectId === "object-a" && node.source.kind === "node"
    )!;
    saveBinding(editor, "object-a", "pump-01");
    saveBinding(editor, imported.id, "pump-02");

    const wrapper = mountWorkbench(editor);
    expect(Object.keys(editor.getSnapshot().dataSources.bindings)).toHaveLength(2);

    await selectNode(wrapper, "Pump object");
    await runMenuCommand(wrapper, "Node operations", "Delete");
    await settle();

    expect(editor.getSnapshot().dataSources.bindings).toEqual({});

    editor.undo();
    await settle();
    expect(editor.getSnapshot().dataSources.bindings["object-a"]).toEqual({
      nodeId: "object-a",
      connectionId: "connection-a",
      deviceId: "pump-01"
    });
    expect(editor.getSnapshot().dataSources.bindings[imported.id]).toEqual({
      nodeId: imported.id,
      connectionId: "connection-a",
      deviceId: "pump-02"
    });

    wrapper.unmount();
    editor.dispose();
  });

  it("tells the user that a duplicated object stays linked to the same device and dismisses the notice", async () => {
    const editor = createSeedEditor();
    saveBinding(editor, "object-a", "pump-01");
    const wrapper = mountWorkbench(editor);

    await selectNode(wrapper, "Pump object");
    await runMenuCommand(wrapper, "Node operations", "Duplicate");
    await settle();

    const bindings = editor.getSnapshot().dataSources.bindings;
    expect(Object.keys(bindings)).toHaveLength(2);
    expect(Object.values(bindings).map((binding) => binding.deviceId)).toEqual(["pump-01", "pump-01"]);
    expect(wrapper.text()).toContain(
      "This copy stays linked to the same device: pump-01. Change it in Device data if needed."
    );

    await clickButton(wrapper, "Dismiss");
    expect(wrapper.text()).not.toContain(
      "This copy stays linked to the same device: pump-01. Change it in Device data if needed."
    );

    wrapper.unmount();
    editor.dispose();
  });

  it("re-subscribes device binding state cleanly when the editor prop is replaced without disposing external editors", async () => {
    const executor = vi.fn<DataRequestExecutor>(async () => jsonResponse([
      { deviceId: "pump-01", deviceName: "Pump 1" },
      { deviceId: "pump-02", deviceName: "Pump 2" }
    ]));
    const first = createSeedEditor(executor);
    const second = createSeedEditor(executor);
    saveBinding(first, "object-a", "pump-01");
    saveBinding(second, "object-a", "pump-02");

    const wrapper = mount(EditorWorkbench, {
      props: { editor: markRaw(first), rendererFactory: fakeRenderer, locale: "en" },
      attachTo: document.body
    });
    const inspector = () => wrapper.get("aside.ek-inspector");
    const dataPanel = () => inspector().get('[role="tabpanel"][id$="-panel-data"]');

    await selectNode(wrapper, "Pump object");
    await clickTab(inspector(), "Device data");
    await waitFor(() => dataPanel().text().includes("pump-01"));
    expect(dataPanel().text()).toContain("Pump 1");

    await wrapper.setProps({ editor: markRaw(second) });
    await settle();
    await selectNode(wrapper, "Pump object");
    await waitFor(() => dataPanel().text().includes("pump-02"));
    expect(dataPanel().text()).toContain("Pump 2");

    wrapper.unmount();
    expect(first.disposed).toBe(false);
    expect(second.disposed).toBe(false);
    expect(first.getSnapshot().dataSources.bindings["object-a"]?.deviceId).toBe("pump-01");
    expect(second.getSnapshot().dataSources.bindings["object-a"]?.deviceId).toBe("pump-02");
    first.dispose();
    second.dispose();
  });

  it("shows tolerant notices with Open Data sources CTA for missing saved connection or incomplete endpoints", async () => {
    const source = createSeedEditor();
    saveBinding(source, "object-a", "pump-01");
    const validScene = source.getSnapshot();
    source.dispose();

    const makeDamagedPackage = (connections: typeof validScene.dataSources.connections) => defaultArchiveAdapter.write([
      {
        path: "project.json",
        bytes: encodeArchiveJson({
          version: 1,
          scenePath: "scene.json",
          completeness: "complete",
          assets: {
            "asset-object-a": {
              id: "asset-object-a",
              kind: "glb",
              byteSize: 3,
              payloadPath: "assets/asset-object-a.glb"
            }
          }
        })
      },
      {
        path: "scene.json",
        bytes: encodeArchiveJson({
          ...validScene,
          dataSources: {
            ...validScene.dataSources,
            connections
          }
        })
      },
      { path: "assets/asset-object-a.glb", bytes: new Uint8Array([1, 2, 3]) }
    ]);

    const editor = createEditor();
    expect(editor.importProject(makeDamagedPackage({})).ok).toBe(true);
    const wrapper = mountWorkbench(editor);
    const inspector = () => wrapper.get("aside.ek-inspector");
    const dataPanel = () => inspector().get('[role="tabpanel"][id$="-panel-data"]');

    await selectNode(wrapper, "Pump object");
    await clickTab(inspector(), "Device data");
    expect(dataPanel().text()).toContain("pump-01");
    expect(dataPanel().text()).toContain("The saved data source (connection-a) no longer exists.");

    // Incomplete endpoints on saved connection
    expect(editor.importProject(makeDamagedPackage({
      "connection-a": {
        id: "connection-a",
        name: "Plant API",
        baseUrl: "https://api.example.test/v1",
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 10_000
      }
    })).ok).toBe(true);
    await settle();
    await selectNode(wrapper, "Pump object");
    expect(dataPanel().text()).toContain("Plant API");
    expect(dataPanel().text()).toContain("Data source Plant API is missing the Device list or Device realtime data endpoint.");

    // Clicking Open Data sources in notice navigates to Data sources view
    await clickButton(dataPanel(), "Open Data sources");
    expect(wrapper.get('section[aria-label="Data sources"]').element.hasAttribute("hidden")).toBe(false);

    wrapper.unmount();
    editor.dispose();
  });

  it("renders Device data in zh-CN and switches back to en without mutating the snapshot", async () => {
    const executor = vi.fn<DataRequestExecutor>(async () => jsonResponse([
      { deviceId: "pump-01", deviceName: "Pump 1" }
    ]));
    const editor = createSeedEditor(executor);
    saveBinding(editor, "object-a", "pump-01");
    const dataSourcesBefore = editor.getSnapshot().dataSources;

    const wrapper = mountWorkbench(editor, { locale: "zh-CN" });
    const inspector = () => wrapper.get("aside.ek-inspector");
    const dataPanel = () => inspector().get('[role="tabpanel"][id$="-panel-data"]');

    await selectNode(wrapper, "Pump object");
    await clickTab(inspector(), "设备数据");
    await waitFor(() => dataPanel().text().includes("Pump 1"));
    expect(dataPanel().text()).toContain("当前设备绑定");
    expect(dataPanel().text()).toContain("pump-01");
    expect(editor.getSnapshot().dataSources).toEqual(dataSourcesBefore);
    const serializedZh = JSON.stringify(editor.getSnapshot());
    expect(serializedZh).not.toContain("设备数据");
    expect(serializedZh).not.toContain("Pump 1");

    await wrapper.setProps({ locale: "en" });
    await settle();
    expect(dataPanel().text()).toContain("Current binding");
    expect(dataPanel().text()).toContain("pump-01");
    expect(editor.getSnapshot().dataSources).toEqual(dataSourcesBefore);

    wrapper.unmount();
    editor.dispose();
  });
});

function createSeedEditor(executor?: DataRequestExecutor) {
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
        deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] }
      }
    }
  });
  if (!connection.ok) throw new Error(connection.error);
  const imported = editor.dispatch({
    type: "import-glb",
    objectId: "object-a",
    name: "Pump object",
    expandImportedTargets: true,
    asset: {
      id: "asset-object-a",
      source: new Uint8Array([1, 2, 3]),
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
  return editor;
}

function saveBinding(editor: ReturnType<typeof createEditor>, nodeId: string, deviceId: string): void {
  const binding = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
    nodeId,
    connectionId: "connection-a",
    deviceId
  });
  if (!binding.ok) throw new Error(binding.problems.map((problem) => problem.message).join("\n"));
  if (!editor.dispatch(binding.command).ok) throw new Error("Failed to save binding.");
}

function jsonResponse(body: unknown) {
  return {
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(body)
  };
}

function mountWorkbench(
  editor: ReturnType<typeof createEditor>,
  props: Record<string, unknown> = {}
): VueWrapper {
  return mount(EditorWorkbench, {
    props: { editor: markRaw(editor), rendererFactory: fakeRenderer, locale: "en", ...props },
    attachTo: document.body
  });
}

async function selectNode(wrapper: VueWrapper, title: string): Promise<void> {
  const row = wrapper.findAll("button.ek-workbench__tree-row")
    .find((candidate) => candidate.attributes("title") === title);
  if (!row) throw new Error(`Node row "${title}" not found`);
  await row.trigger("click");
  await settle();
}

async function clickTab(root: DOMWrapper<Element>, label: string): Promise<void> {
  const tab = root.findAll('[role="tab"]').find((candidate) => candidate.text().trim() === label);
  if (!tab) throw new Error(`Tab "${label}" not found`);
  await tab.trigger("click");
  await settle();
}

async function clickButton(root: Pick<DOMWrapper<Element>, "findAll">, label: string): Promise<void> {
  const button = root.findAll("button")
    .find((candidate) => candidate.attributes("aria-label") === label || candidate.text().trim() === label);
  if (!button) throw new Error(`Button "${label}" not found`);
  await button.trigger("click");
  await settle();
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
  if (!condition()) throw new Error("Condition timed out");
}

function fakeRenderer(container: HTMLElement): RendererLike {
  return {
    domElement: container.ownerDocument.createElement("canvas"),
    setSize() {},
    render() {},
    dispose() {}
  };
}
