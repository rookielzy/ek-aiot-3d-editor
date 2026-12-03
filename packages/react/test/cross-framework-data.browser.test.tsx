import React from "react";
import { createRoot } from "react-dom/client";
import { createApp, markRaw, type App as VueApp } from "vue";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import {
  attachGlbImportManifestMetadata,
  buildSaveNodeDeviceBindingCommand,
  createEditor,
  createGlbImportManifest,
  findBoundNodeIdsByDevice,
  getNodeDeviceBinding,
  type DataCredentialDescriptor,
  type DataRequestExecutor,
  type EditorWithGlbImport,
  type SupportedLocale
} from "@ek-aiot/3d-editor-core";
import { EditorWorkbench as ReactWorkbench } from "../src/components/EditorWorkbench";
import { defaultArchiveAdapter } from "../../core/src/project/archive-adapter";
import { PROJECT_SCENE_PATH } from "../../core/src/project/package-types";
import toyCarUrl from "../../../examples/showcase/assets/ToyCar.glb?url";
import { EditorWorkbench as VueWorkbench } from "@ek-aiot/3d-editor-vue";
import ReactWorkbenchStyles from "../src/components/workbench.css?raw";
import ReactInspectorStyles from "../src/components/inspector.css?raw";
import VueWorkbenchStyles from "../../vue/src/components/workbench.css?raw";
import VueInspectorStyles from "../../vue/src/components/inspector.css?raw";

/**
 * Cross-framework delivery acceptance (v11): one project authored in a React
 * host with standard `deviceList`/`deviceRealtime` endpoints, top-level GLB
 * object and internal child node bindings, and a data display card is exported,
 * restored in a Vue host, exported again, and finally read/executed by a
 * framework-free host. Every host presents a real GLB through a real WebGL
 * renderer and talks to the same same-origin HTTP fixture.
 */

const FIXTURE_BASE = `${window.location.origin}/__fixtures__/http-data-source`;
const DESKTOP_LAYOUTS: Array<[number, number]> = [[1440, 900], [1920, 1080], [1100, 800]];
const CONNECTION_ID = "plant-api";
const OBJECT_ID = "plant-pump";
const OWNER_DEVICE_ID = "pump-01";
const CHILD_DEVICE_ID = "pump-02";
const CREDENTIAL_REF = "plant-token";
const SECRET = "plant-secret-value";
const PROBE_HEADER = "cross-framework";

describe("cross-framework data source delivery (v11)", () => {
  let cleanup: (() => void) | null = null;
  let originalViewport: { width: number; height: number } | null = null;

  beforeEach(() => {
    window.localStorage.removeItem("ek-aiot.workbench.locale");
    originalViewport = { width: window.innerWidth, height: window.innerHeight };
  });

  afterEach(async () => {
    cleanup?.();
    cleanup = null;
    document.body.innerHTML = "";
    if (originalViewport) {
      await page.viewport(originalViewport.width, originalViewport.height);
      originalViewport = null;
    }
  });

  it("carries a React-authored v11 project (top-level + child bindings) to Vue and vanilla over real HTTP and WebGL", async () => {
    await page.viewport(1440, 900);
    installStyles("cross-framework-styles", [
      ReactWorkbenchStyles,
      ReactInspectorStyles,
      VueWorkbenchStyles,
      VueInspectorStyles
    ]);

    // 1. React configures a dual-endpoint data source, binds top-level + internal child nodes, and adds a data display card.
    const react = await mountFrameworkHost("react");
    cleanup = react.cleanup;
    const { childNodeId } = configureProject(react.editor, { withCard: true });

    // The data display card drives core's unified deviceRealtime channel automatically;
    // top-level and internal child bindings share that exact channel.
    const reactData = react.editor.getDataService!();
    await waitForCondition(
      () => reactData.getNodeDeviceRealtime(OBJECT_ID).status === "ready",
      "React unified realtime ready"
    );
    const reactOwnerLive = reactData.getNodeDeviceRealtime(OBJECT_ID);
    const reactChildLive = reactData.getNodeDeviceRealtime(childNodeId);
    expect(reactOwnerLive.device?.deviceId).toBe(OWNER_DEVICE_ID);
    expect(reactOwnerLive.data.find((field) => field.key === "temperature")?.value).toBe(24.6);
    expect(reactChildLive.device?.deviceId).toBe(CHILD_DEVICE_ID);
    expect(reactChildLive.data.find((field) => field.key === "temperature")?.value).toBe(12.2);

    // Real WebGL viewport and real imported GLB stay mounted.
    const canvas = react.host.querySelector("canvas") as HTMLCanvasElement | null;
    expect(canvas, "React host canvas").toBeTruthy();
    expect(canvas!.getContext("webgl2") ?? canvas!.getContext("webgl"), "real WebGL context").toBeTruthy();
    expect(canvas!.width, "canvas has a real drawing buffer").toBeGreaterThan(0);
    expect(react.editor.getRuntime(), "runtime must be mounted").toBeTruthy();
    expect(react.editor.getSnapshot().assets["toy-car"], "real GLB stays registered").toMatchObject({ kind: "glb" });

    // Confirm legacy preview bar and floating detail card are gone.
    expect(react.host.querySelector("[aria-label='Device details']")).toBeNull();

    // 2. Export the project package from the React host.
    const reactDataSources = react.editor.getSnapshot().dataSources;
    const packageBytes = react.editor.exportProject().packageBytes;
    expect(packageBytes, "React host must export a project package").toBeInstanceOf(Uint8Array);
    const exportedScene = readSceneJson(packageBytes as Uint8Array);
    expect(exportedScene).toContain(PROBE_HEADER);
    expect(exportedScene).toContain(CREDENTIAL_REF);
    expect(exportedScene).not.toContain(SECRET);
    expect(exportedScene).not.toContain("runningStatusEnum");

    // 3. Vue restores the exact same durable v11 configuration without credentials yet.
    react.cleanup();
    cleanup = null;
    document.body.innerHTML = "";

    const vue = await mountFrameworkHost("vue", copyBytes(packageBytes as Uint8Array));
    cleanup = vue.cleanup;
    expect(vue.editor.getSnapshot().dataSources).toEqual(reactDataSources);
    expect(getNodeDeviceBinding(vue.editor.getSnapshot(), OBJECT_ID)).toEqual({
      nodeId: OBJECT_ID,
      connectionId: CONNECTION_ID,
      deviceId: OWNER_DEVICE_ID
    });
    expect(getNodeDeviceBinding(vue.editor.getSnapshot(), childNodeId)).toEqual({
      nodeId: childNodeId,
      connectionId: CONNECTION_ID,
      deviceId: CHILD_DEVICE_ID
    });
    expect(vue.editor.getSnapshot().dataSources.connections[CONNECTION_ID]?.auth).toEqual({
      kind: "bearer",
      credentialRef: CREDENTIAL_REF
    });

    // Without the credential the Vue host stays offline and reports credential-unavailable.
    const vueData = vue.editor.getDataService!();
    await waitForCondition(
      () => vueData.getNodeDeviceRealtime(OBJECT_ID).status === "error",
      "Vue credential gap"
    );
    expect(
      vueData.getNodeDeviceRealtime(OBJECT_ID).problems.map((problem) => problem.code)
    ).toContain("credential-unavailable");

    // Supplying host capabilities repairs the same open project in place.
    vueData.setHostCapabilities({
      executor: browserExecutor(),
      credentials: [{ ref: CREDENTIAL_REF, label: "Plant token", available: true }],
      authRevision: vueData.getAuthRevision() + 1
    });
    await waitForCondition(
      () => vueData.getNodeDeviceRealtime(OBJECT_ID).status === "ready",
      "Vue realtime ready after repair"
    );
    expect(vueData.getNodeDeviceRealtime(OBJECT_ID).data.find((f) => f.key === "temperature")?.value).toBe(24.6);
    expect(vueData.getNodeDeviceRealtime(childNodeId).data.find((f) => f.key === "temperature")?.value).toBe(12.2);
    expect(JSON.stringify(vue.editor.serialize())).not.toContain(SECRET);

    // 4. A framework-free vanilla host reads and subscribes to the exact same v11 snapshot.
    const vueBytes = vue.editor.exportProject().packageBytes;
    expect(vueBytes, "Vue host must re-export a project package").toBeInstanceOf(Uint8Array);
    const vueSnapshot = vue.editor.serialize();
    vue.cleanup();
    cleanup = null;
    document.body.innerHTML = "";

    const vanilla = createEditor({
      snapshot: vueSnapshot,
      executor: browserExecutor(),
      credentials: [{ ref: CREDENTIAL_REF, label: "Plant token", available: true }]
    });
    cleanup = () => vanilla.dispose();
    expect(vanilla.getSnapshot().dataSources).toEqual(reactDataSources);
    expect(findBoundNodeIdsByDevice(vanilla.getSnapshot(), CONNECTION_ID, OWNER_DEVICE_ID)).toEqual([OBJECT_ID]);
    expect(findBoundNodeIdsByDevice(vanilla.getSnapshot(), CONNECTION_ID, CHILD_DEVICE_ID)).toEqual([childNodeId]);

    const vanillaData = vanilla.getDataService!();
    const unsubOwner = vanillaData.subscribeNodeDeviceRealtime(OBJECT_ID, () => {});
    const unsubChild = vanillaData.subscribeNodeDeviceRealtime(childNodeId, () => {});
    try {
      await waitForCondition(
        () => vanillaData.getNodeDeviceRealtime(OBJECT_ID).status === "ready",
        "vanilla realtime ready"
      );
      const vanillaOwner = vanillaData.getNodeDeviceRealtime(OBJECT_ID);
      const vanillaChild = vanillaData.getNodeDeviceRealtime(childNodeId);
      expect(vanillaOwner.device?.deviceId).toBe(OWNER_DEVICE_ID);
      expect(vanillaOwner.data.find((field) => field.key === "temperature")?.value).toBe(24.6);
      expect(vanillaChild.device?.deviceId).toBe(CHILD_DEVICE_ID);
      expect(vanillaChild.data.find((field) => field.key === "temperature")?.value).toBe(12.2);
      expect(JSON.stringify(vanilla.getSnapshot())).not.toContain("runningStatusEnum");
    } finally {
      unsubOwner();
      unsubChild();
    }
  }, 60000);

  it("keeps v11 data configuration reachable at every delivery layout without horizontal occlusion", async () => {
    await page.viewport(1440, 900);
    installStyles("cross-framework-layout-styles", [
      ReactWorkbenchStyles,
      ReactInspectorStyles,
      VueWorkbenchStyles,
      VueInspectorStyles
    ]);

    for (const framework of ["react", "vue"] as const) {
      const mounted = await mountFrameworkHost(framework);
      cleanup = mounted.cleanup;
      configureProject(mounted.editor, { withCard: false });

      for (const [width, height] of DESKTOP_LAYOUTS) {
        await page.viewport(width, height);
        await openDataWorkspace(mounted.host);
        const panel = dataPanel(mounted.host);
        expect(panel, `${framework} data panel at ${width}×${height}`).toBeTruthy();
        assertNoHorizontalOcclusion(panel!, `${framework} data panel at ${width}×${height}`);

        // The connection row and standard dual-endpoint buttons stay reachable without legacy query rows.
        const row = panel!.querySelector(`[aria-label*="Plant API"]`) as HTMLElement | null;
        expect(row, `${framework} connection row at ${width}×${height}`).toBeTruthy();
        assertNoHorizontalOcclusion(row!, `${framework} connection row at ${width}×${height}`);

        const listEndpointButton = panel!.querySelector("[aria-label='Configure device list for Plant API']") as HTMLElement | null;
        const realtimeEndpointButton = panel!.querySelector("[aria-label='Configure device realtime data for Plant API']") as HTMLElement | null;
        expect(listEndpointButton, `${framework} deviceList button at ${width}×${height}`).toBeTruthy();
        expect(realtimeEndpointButton, `${framework} deviceRealtime button at ${width}×${height}`).toBeTruthy();
        assertNoHorizontalOcclusion(listEndpointButton!, `${framework} deviceList button at ${width}×${height}`);
        assertNoHorizontalOcclusion(realtimeEndpointButton!, `${framework} deviceRealtime button at ${width}×${height}`);

        // The Inspector for the bound object stays reachable and unclipped.
        mounted.editor.dispatch({ type: "select-node", nodeId: OBJECT_ID });
        const inspector = await waitForElement(
          mounted.host,
          "[aria-label='Inspector panel'], [aria-label='检查器面板']",
          `${framework} inspector at ${width}×${height}`
        );
        assertNoHorizontalOcclusion(inspector, `${framework} inspector at ${width}×${height}`);

        // The status/problem drawer opens and its entry point is reachable.
        const problemEntry = await openProblemDrawer(mounted.host);
        assertNoHorizontalOcclusion(problemEntry, `${framework} problem entry at ${width}×${height}`);
        await closeProblemDrawer(mounted.host);
      }

      // Bilingual labels stay intact at the narrowest desktop layout.
      await page.viewport(1100, 800);
      const zh = await remountInChinese(framework, mounted.editor.serialize());
      cleanup = zh.cleanup;
      await openDataWorkspace(zh.host);
      const zhPanel = dataPanel(zh.host);
      expect(zhPanel, "zh-CN data panel").toBeTruthy();
      expect(zhPanel!.textContent, "zh-CN data panel chrome").toMatch(/数据源|设备列表|设备实时数据/);
      expect(zhPanel!.textContent, "no English data chrome").not.toMatch(/\bConnections\b|\bDevice list\b|\bTest request\b/);
      expect(zh.host.textContent, "zh-CN workbench chrome").toMatch(/数据|项目|场景/);
      expect(
        zh.host.querySelector("[aria-label='Inspector panel']"),
        "no English shell label under zh-CN"
      ).toBeNull();
      const zhInspector = await waitForElement(
        zh.host,
        "[aria-label='检查器面板']",
        `${framework} zh-CN inspector`
      );
      assertNoHorizontalOcclusion(zhInspector, `${framework} zh-CN inspector`);
      assertNoHorizontalOcclusion(zhPanel!, `${framework} zh-CN data panel`);

      zh.cleanup();
      cleanup = null;
      document.body.innerHTML = "";
    }
  }, 90000);

  it("shares one deviceRealtime request across 100 bound objects and keeps explicit refresh cycles to one request each", async () => {
    await page.viewport(1440, 900);
    installStyles("cross-framework-perf-styles", [
      ReactWorkbenchStyles,
      ReactInspectorStyles,
      VueWorkbenchStyles,
      VueInspectorStyles
    ]);

    const requests: string[] = [];
    const executor: DataRequestExecutor = async (request) => {
      requests.push(request.url);
      return browserExecutor()(request);
    };
    const editor = createEditor({ executor, credentials: [] });
    cleanup = () => editor.dispose();
    seedLargeProject(editor);

    const state = editor.getSnapshot().dataSources;
    expect(Object.keys(state.connections)).toHaveLength(1);
    expect(Object.keys(state.bindings)).toHaveLength(100);

    const dataService = editor.getDataService!();
    const unsubscribers = Array.from({ length: 100 }, (_, index) =>
      dataService.subscribeNodeDeviceRealtime(`pump-${index}`, () => {})
    );
    try {
      await waitForCondition(
        () => dataService.getDeviceRealtimeState(CONNECTION_ID).status === "ready",
        "100 bound objects ready"
      );

      // One shared deviceRealtime request for all 100 bound nodes.
      expect(requests, "one request for 100 objects sharing a data source").toHaveLength(1);
      for (let index = 0; index < 100; index += 1) {
        const live = dataService.getNodeDeviceRealtime(`pump-${index}`);
        expect(live.status).toBe("ready");
        expect(live.data.find((field) => field.key === "temperature")?.value).toBeTypeOf("number");
      }

      let previous = requests.length;
      for (let cycle = 0; cycle < 3; cycle += 1) {
        await dataService.refreshDeviceRealtime(CONNECTION_ID);
        await frame();
        await frame();
        expect(requests.length, `duplicate requests in refresh cycle ${cycle + 1}`).toBe(previous + 1);
        previous = requests.length;
      }

      expect(requests).toHaveLength(4);
    } finally {
      for (const unsubscribe of unsubscribers) {
        unsubscribe();
      }
    }
  }, 90000);
});

// --- hosts -----------------------------------------------------------------

interface MountedHost {
  host: HTMLElement;
  editor: EditorWithGlbImport;
  cleanup(): void;
}

async function mountFrameworkHost(
  framework: "react" | "vue",
  packageBytes?: Uint8Array,
  locale: SupportedLocale = "en"
): Promise<MountedHost> {
  const host = document.createElement("div");
  host.id = "app";
  document.body.appendChild(host);
  const credentials: readonly DataCredentialDescriptor[] = framework === "react"
    ? [{ ref: CREDENTIAL_REF, label: "Plant token", available: true }]
    : [];
  const editor = await createRealEditor(packageBytes, credentials);

  if (framework === "react") {
    const root = createRoot(host);
    root.render(<ReactWorkbench editor={editor} locale={locale} />);
    await waitForCondition(() => host.querySelector("canvas") !== null, "React canvas");
    return {
      host,
      editor,
      cleanup() {
        root.unmount();
        editor.dispose();
        host.remove();
      }
    };
  }

  const app: VueApp = createApp(VueWorkbench, {
    editor: markRaw(editor),
    locale,
    viewportClassName: "starter-viewport"
  });
  app.mount(host);
  await waitForCondition(() => host.querySelector("canvas") !== null, "Vue canvas");
  return {
    host,
    editor,
    cleanup() {
      app.unmount();
      editor.dispose();
      host.remove();
    }
  };
}

async function remountInChinese(
  framework: "react" | "vue",
  snapshot: ReturnType<EditorWithGlbImport["serialize"]>
): Promise<MountedHost> {
  const editor = createEditor({ snapshot, executor: browserExecutor(), credentials: [] });
  const host = document.createElement("div");
  host.id = "app";
  document.body.appendChild(host);
  if (framework === "react") {
    const root = createRoot(host);
    root.render(<ReactWorkbench editor={editor} locale="zh-CN" />);
    await waitForCondition(() => host.querySelector("canvas") !== null, "React zh-CN canvas");
    return { host, editor, cleanup() { root.unmount(); editor.dispose(); host.remove(); } };
  }
  const app: VueApp = createApp(VueWorkbench, {
    editor: markRaw(editor),
    locale: "zh-CN",
    viewportClassName: "starter-viewport"
  });
  app.mount(host);
  await waitForCondition(() => host.querySelector("canvas") !== null, "Vue zh-CN canvas");
  return { host, editor, cleanup() { app.unmount(); editor.dispose(); host.remove(); } };
}

/** A real editor: the package's default WebGL renderer and a real GLB loader. */
async function createRealEditor(
  packageBytes?: Uint8Array,
  credentials: readonly DataCredentialDescriptor[] = []
): Promise<EditorWithGlbImport> {
  const editor = createEditor({ executor: browserExecutor(), credentials });
  const response = await fetch(toyCarUrl);
  expect(response.ok, "ToyCar.glb must be fetchable").toBe(true);
  const bytes = new Uint8Array(await response.arrayBuffer());
  expect(new TextDecoder().decode(bytes.subarray(0, 4)), "real GLB magic").toBe("glTF");
  const imported = await editor.importGlbAsset({
    asset: { id: "toy-car", kind: "glb", label: "ToyCar.glb", source: bytes }
  });
  expect(imported.ok, "import the real GLB").toBe(true);
  if (packageBytes) {
    const result = editor.importProject(packageBytes);
    expect(result.ok, "import project package").toBe(true);
  }
  return editor;
}

/** The host executor contract: copy the frozen headers, then inject the secret. */
function browserExecutor(): DataRequestExecutor {
  return async (request) => {
    const headers: Record<string, string> = { ...request.headers };
    if (request.auth.kind === "bearer" && request.credentialRef === CREDENTIAL_REF) {
      headers.Authorization = `Bearer ${SECRET}`;
    }
    const response = await fetch(request.url, {
      method: request.method,
      headers,
      body: request.body === null ? undefined : JSON.stringify(request.body),
      signal: request.signal
    });
    return {
      status: response.status,
      contentType: response.headers.get("content-type"),
      body: await response.text()
    };
  };
}

// --- project fixtures ------------------------------------------------------

function configureProject(
  editor: EditorWithGlbImport,
  options: { withCard: boolean }
): { childNodeId: string } {
  const connection = editor.dispatch({
    type: "create-data-connection",
    connection: {
      id: CONNECTION_ID,
      name: "Plant API",
      baseUrl: FIXTURE_BASE,
      auth: { kind: "bearer", credentialRef: CREDENTIAL_REF },
      headers: { "X-Fixture-Probe": PROBE_HEADER },
      timeoutMs: 10_000,
      deviceEndpoints: {
        deviceList: { method: "GET", readOnly: true, path: "/standard-device-list", parameters: [] },
        deviceRealtime: { method: "GET", readOnly: true, path: "/standard-device-realtime", parameters: [] }
      }
    }
  });
  expect(connection.ok, "create connection").toBe(true);
  const imported = editor.dispatch({
    type: "import-glb",
    objectId: OBJECT_ID,
    name: "Plant pump",
    expandImportedTargets: true,
    asset: {
      id: "plant-pump-model",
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
  expect(imported.ok, "import GLB").toBe(true);
  editor.registerAsset({
    id: "plant-pump-model",
    kind: "glb",
    label: "plant-pump.glb",
    source: new Uint8Array([103, 108, 84, 70])
  });

  const childNode = Object.values(editor.getSnapshot().nodes).find((node) =>
    node.kind === "imported" && node.ownerObjectId === OBJECT_ID && node.source.kind === "node"
  );
  expect(childNode, "imported child node").toBeDefined();

  const ownerBinding = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
    nodeId: OBJECT_ID,
    connectionId: CONNECTION_ID,
    deviceId: OWNER_DEVICE_ID
  });
  expect(ownerBinding.ok, "build owner binding").toBe(true);
  if (ownerBinding.ok) {
    expect(editor.dispatch(ownerBinding.command).ok, "save owner binding").toBe(true);
  }

  const childBinding = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
    nodeId: childNode!.id,
    connectionId: CONNECTION_ID,
    deviceId: CHILD_DEVICE_ID
  });
  expect(childBinding.ok, "build child binding").toBe(true);
  if (childBinding.ok) {
    expect(editor.dispatch(childBinding.command).ok, "save child binding").toBe(true);
  }

  if (options.withCard) {
    const card = editor.dispatch({
      type: "create-data-display",
      nodeId: "card-temp",
      name: "Plant pump · Temperature",
      source: { connectionId: CONNECTION_ID, deviceId: OWNER_DEVICE_ID, fieldKey: "temperature" }
    });
    expect(card.ok, "create data display card").toBe(true);
  }

  return { childNodeId: childNode!.id };
}

function seedLargeProject(editor: EditorWithGlbImport): void {
  const connection = editor.dispatch({
    type: "create-data-connection",
    connection: {
      id: CONNECTION_ID,
      name: "Plant API",
      baseUrl: FIXTURE_BASE,
      auth: { kind: "none" },
      headers: {},
      timeoutMs: 10_000,
      deviceEndpoints: {
        deviceList: { method: "GET", readOnly: true, path: "/standard-device-list", parameters: [] },
        deviceRealtime: { method: "GET", readOnly: true, path: "/standard-device-realtime", parameters: [] }
      }
    }
  });
  expect(connection.ok).toBe(true);

  for (let index = 0; index < 100; index += 1) {
    const objectId = `pump-${index}`;
    const imported = editor.dispatch({
      type: "import-glb",
      objectId,
      name: `Pump ${index}`,
      asset: { id: `pump-model-${index}` }
    });
    expect(imported.ok).toBe(true);
    const binding = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
      nodeId: objectId,
      connectionId: CONNECTION_ID,
      deviceId: index % 2 === 0 ? OWNER_DEVICE_ID : CHILD_DEVICE_ID
    });
    expect(binding.ok).toBe(true);
    if (binding.ok) {
      expect(editor.dispatch(binding.command).ok).toBe(true);
    }
  }
}

// --- assertions ------------------------------------------------------------

function assertNoHorizontalOcclusion(element: HTMLElement, label: string): void {
  const rect = element.getBoundingClientRect();
  const viewportWidth = document.documentElement.clientWidth;
  expect(rect.width, `${label} has no width`).toBeGreaterThan(0);
  expect(rect.left, `${label} starts left of the viewport`).toBeGreaterThanOrEqual(-1);
  expect(rect.right, `${label} extends past the viewport`).toBeLessThanOrEqual(viewportWidth + 1);
  expect(
    element.scrollWidth,
    `${label} clips content horizontally`
  ).toBeLessThanOrEqual(element.clientWidth + 1);
}

async function openDataWorkspace(host: HTMLElement): Promise<void> {
  const tabs = [...host.querySelectorAll<HTMLButtonElement>(".ek-workbench__panel-tab, .ek-workbench__nav-button")];
  expect(tabs.length, "Expected workspace tabs").toBeGreaterThan(0);
  const target = tabs.find((candidate) => /^(Data|数据) \d+$/.test(candidate.getAttribute("aria-label") ?? ""));
  expect(target, `Expected the data workspace tab; got ${tabs.map((candidate) => candidate.getAttribute("aria-label")).join(", ")}`).toBeTruthy();
  if (target!.getAttribute("aria-pressed") !== "true") {
    target!.click();
  }
  await waitForCondition(
    () => dataPanel(host) !== null,
    "data workspace panel"
  );
}

function dataPanel(host: HTMLElement): HTMLElement | null {
  return host.querySelector(".ek-workbench__data-panel, .ek-workbench__data-sources");
}

async function waitForCondition(assertion: () => boolean, label: string, timeout = 10_000): Promise<void> {
  const startedAt = performance.now();
  while (performance.now() - startedAt < timeout) {
    if (assertion()) return;
    await frame();
  }
  throw new Error(`Timed out waiting for ${label}`);
}

function frame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

async function waitForElement(host: HTMLElement, selector: string, label: string): Promise<HTMLElement> {
  await waitForCondition(() => host.querySelector(selector) !== null, label);
  return host.querySelector(selector) as HTMLElement;
}

async function clickStatusChip(trigger: HTMLElement): Promise<void> {
  trigger.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

const PROBLEM_TRIGGER_SELECTOR =
  "button[aria-label='Problem details'], button[aria-label='问题详情']";

async function openProblemDrawer(host: HTMLElement): Promise<HTMLElement> {
  const trigger = await waitForElement(host, PROBLEM_TRIGGER_SELECTOR, "problem drawer trigger");
  trigger.scrollIntoView({ block: "nearest" });
  await clickStatusChip(trigger);
  await waitForCondition(
    () => trigger.getAttribute("aria-expanded") === "true",
    "problem drawer opens"
  );
  return trigger;
}

async function closeProblemDrawer(host: HTMLElement): Promise<void> {
  const trigger = host.querySelector(PROBLEM_TRIGGER_SELECTOR) as HTMLElement | null;
  if (trigger?.getAttribute("aria-expanded") === "true") {
    await clickStatusChip(trigger);
    await waitForCondition(() => trigger.getAttribute("aria-expanded") !== "true", "problem drawer closes");
  }
}

function copyBytes(bytes: Uint8Array): Uint8Array {
  return new Uint8Array(bytes);
}

function readSceneJson(packageBytes: Uint8Array): string {
  const entries = defaultArchiveAdapter.read(packageBytes);
  const scene = entries.find((entry) => entry.path === PROJECT_SCENE_PATH);
  expect(scene, "exported package must contain the scene").toBeTruthy();
  return new TextDecoder().decode(scene!.bytes);
}

function installStyles(id: string, blocks: string[]): void {
  document.getElementById(id)?.remove();
  const style = document.createElement("style");
  style.id = id;
  style.textContent = blocks.join("\n");
  document.head.appendChild(style);
}
