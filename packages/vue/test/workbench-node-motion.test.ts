import { DOMWrapper, flushPromises, mount } from "@vue/test-utils";
import { markRaw, nextTick } from "vue";
import { expect, it, vi } from "vitest";
import {
  attachGlbImportManifestMetadata,
  buildSaveDataConnectionCommand,
  buildSaveNodeDeviceBindingCommand,
  createEditor,
  createGlbImportManifest,
  getNodeMotions,
  type DataRequestExecutor,
  type RendererLike
} from "@ek-aiot/3d-editor-core";
import {
  verifyWorkbenchCameraTransition,
  verifyWorkbenchDeviceDataMotion,
  verifyWorkbenchExplodeAndReassemble,
  verifyWorkbenchFollowAndLookAt,
  verifyWorkbenchGlbAnimationClips,
  verifyWorkbenchMultiMotionAndMaterial,
  verifyWorkbenchNodeMotion,
  verifyWorkbenchNodeMotionPicker,
  verifyWorkbenchOneWayMotionAndTriggers,
  verifyWorkbenchParticleMotion,
  verifyWorkbenchPathMotion,
  verifyWorkbenchPresentationRoundtrip,
  verifyWorkbenchScaleMotion,
  verifyWorkbenchScanLightAndFlow,
  verifyWorkbenchMaterialSlotUvMotion,
  verifyWorkbenchNodeTextureUvMotion,
  verifyWorkbenchUvMotion,
  verifyWorkbenchUvRealtimeDataMapping
} from "../../test/workbench-node-motion";
import EditorWorkbench from "../src/components/EditorWorkbench.vue";
import { inspectorOptions, selectInspectorOption } from "./support/inspector-controls";

it("authors, switches, and stops node motion in the Vue Workbench", async () => {
  await verifyWorkbenchNodeMotion(
    "zh-CN",
    (props, host) =>
      mount(EditorWorkbench, { attachTo: host, props: { ...props, editor: markRaw(props.editor), resolver: markRaw(props.resolver) } }),
    (trigger, value) => selectInspectorOption(new DOMWrapper(trigger), value)
  );
}, 20_000);

it("browses, searches, filters, and switches motions with animated SVG previews in the Vue Workbench", async () => {
  await verifyWorkbenchNodeMotionPicker(
    "zh-CN",
    (props, host) =>
      mount(EditorWorkbench, { attachTo: host, props: { ...props, editor: markRaw(props.editor), resolver: markRaw(props.resolver) } }),
    (trigger, value) => selectInspectorOption(new DOMWrapper(trigger), value)
  );
}, 20_000);

it("authors one-way translation, playback settings, and triggers in the Vue Workbench", async () => {
  await verifyWorkbenchOneWayMotionAndTriggers(
    "zh-CN",
    (props, host) =>
      mount(EditorWorkbench, { attachTo: host, props: { ...props, editor: markRaw(props.editor), resolver: markRaw(props.resolver) } }),
    (trigger, value) => selectInspectorOption(new DOMWrapper(trigger), value)
  );
});

it("restores a door .ek3d project and plays click-to-open in Vue presentation mode", async () => {
  await verifyWorkbenchPresentationRoundtrip(
    "zh-CN",
    (props, host) =>
      mount(EditorWorkbench, { attachTo: host, props: { ...props, editor: markRaw(props.editor), resolver: markRaw(props.resolver) } })
  );
});

it("authors multiple motions and material transitions with parallel playback in the Vue Workbench", async () => {
  await verifyWorkbenchMultiMotionAndMaterial(
    "zh-CN",
    (props, host) =>
      mount(EditorWorkbench, { attachTo: host, props: { ...props, editor: markRaw(props.editor), resolver: markRaw(props.resolver) } }),
    (trigger, value) => selectInspectorOption(new DOMWrapper(trigger), value)
  );
}, 20_000);

it("authors scale motion with origin, elastic easing, and parallel color playback in the Vue Workbench", async () => {
  await verifyWorkbenchScaleMotion(
    "zh-CN",
    (props, host) =>
      mount(EditorWorkbench, { attachTo: host, props: { ...props, editor: markRaw(props.editor), resolver: markRaw(props.resolver) } }),
    (trigger, value) => selectInspectorOption(new DOMWrapper(trigger), value)
  );
});

it("authors device data-condition triggers and real-time mapping with channel control in the Vue Workbench", async () => {
  await verifyWorkbenchDeviceDataMotion(
    "zh-CN",
    (props, host) =>
      mount(EditorWorkbench, { attachTo: host, props: { ...props, editor: markRaw(props.editor), resolver: markRaw(props.resolver) } }),
    (trigger, value) => selectInspectorOption(new DOMWrapper(trigger), value)
  );
});

it("authors path motion with waypoints, speed, orient-to-path, and real-time path positioning in the Vue Workbench", async () => {
  await verifyWorkbenchPathMotion(
    "zh-CN",
    (props, host) =>
      mount(EditorWorkbench, { attachTo: host, props: { ...props, editor: markRaw(props.editor), resolver: markRaw(props.resolver) } }),
    (trigger, value) => selectInspectorOption(new DOMWrapper(trigger), value)
  );
});

it("authors follow and look-at motions with axes, offset, damping, and target diagnostics in the Vue Workbench", async () => {
  await verifyWorkbenchFollowAndLookAt(
    "zh-CN",
    (props, host) =>
      mount(EditorWorkbench, { attachTo: host, props: { ...props, editor: markRaw(props.editor), resolver: markRaw(props.resolver) } }),
    (trigger, value) => selectInspectorOption(new DOMWrapper(trigger), value)
  );
}, 20_000);

it("authors GLB animation clips with clip selection, speed, loop count, hold, and missing-clip diagnostics in the Vue Workbench", async () => {
  await verifyWorkbenchGlbAnimationClips(
    "zh-CN",
    (props, host) =>
      mount(EditorWorkbench, { attachTo: host, props: { ...props, editor: markRaw(props.editor), resolver: markRaw(props.resolver) } }),
    (trigger, value) => selectInspectorOption(new DOMWrapper(trigger), value)
  );
}, 20_000);

it("authors explode and reassemble with part offsets, stagger, toggle playback, and missing-part diagnostics in the Vue Workbench", async () => {
  await verifyWorkbenchExplodeAndReassemble(
    "zh-CN",
    (props, host) =>
      mount(EditorWorkbench, { attachTo: host, props: { ...props, editor: markRaw(props.editor), resolver: markRaw(props.resolver) } }),
    (trigger, value) => selectInspectorOption(new DOMWrapper(trigger), value)
  );
}, 20_000);

it("authors scan light and flow indicator with live speed/color data rules in the Vue Workbench", async () => {
  await verifyWorkbenchScanLightAndFlow(
    "zh-CN",
    (props, host) =>
      mount(EditorWorkbench, { attachTo: host, props: { ...props, editor: markRaw(props.editor), resolver: markRaw(props.resolver) } }),
    (trigger, value) => selectInspectorOption(new DOMWrapper(trigger), value)
  );
}, 20_000);

it("authors particle emission parameters, previews steam, and toggles start/stop in the Vue Workbench", async () => {
  await verifyWorkbenchParticleMotion(
    "zh-CN",
    (props, host) =>
      mount(EditorWorkbench, { attachTo: host, props: { ...props, editor: markRaw(props.editor), resolver: markRaw(props.resolver) } }),
    (trigger, value) => selectInspectorOption(new DOMWrapper(trigger), value)
  );
}, 20_000);

it("authors camera transitions between saved views, previews and restores browsing state, and diagnoses missing views in the Vue Workbench", async () => {
  await verifyWorkbenchCameraTransition(
    "zh-CN",
    (props, host) =>
      mount(EditorWorkbench, { attachTo: host, props: { ...props, editor: markRaw(props.editor), resolver: markRaw(props.resolver) } }),
    (trigger, value) => selectInspectorOption(new DOMWrapper(trigger), value)
  );
}, 20_000);

it("authors preset UV motion, previews/toggles flow alongside material transitions, and diagnoses missing UVs in the Vue Workbench", async () => {
  await verifyWorkbenchUvMotion(
    "zh-CN",
    (props, host) =>
      mount(EditorWorkbench, { attachTo: host, props: { ...props, editor: markRaw(props.editor), resolver: markRaw(props.resolver) } }),
    (trigger, value) => selectInspectorOption(new DOMWrapper(trigger), value)
  );
}, 20_000);

it("authors node-texture UV motion with shared-texture isolation, pause/resume, and missing-texture diagnostics in the Vue Workbench", async () => {
  await verifyWorkbenchNodeTextureUvMotion(
    "zh-CN",
    (props, host) =>
      mount(EditorWorkbench, { attachTo: host, props: { ...props, editor: markRaw(props.editor), resolver: markRaw(props.resolver) } }),
    (trigger, value) => selectInspectorOption(new DOMWrapper(trigger), value)
  );
}, 20_000);

it("authors material-slot scoped UV motions with parallel multi-slot playback, overlap handoff, and remap diagnostics in the Vue Workbench", async () => {
  await verifyWorkbenchMaterialSlotUvMotion(
    "zh-CN",
    (props, host) =>
      mount(EditorWorkbench, { attachTo: host, props: { ...props, editor: markRaw(props.editor), resolver: markRaw(props.resolver) } }),
    (trigger, value) => selectInspectorOption(new DOMWrapper(trigger), value)
  );
}, 20_000);

it("links UV motions to flow-speed and flow-color real-time mappings with zero freeze, negative reversal, and texture-mode color protection in the Vue Workbench", async () => {
  await verifyWorkbenchUvRealtimeDataMapping(
    "zh-CN",
    (props, host) =>
      mount(EditorWorkbench, { attachTo: host, props: { ...props, editor: markRaw(props.editor), resolver: markRaw(props.resolver) } }),
    (trigger, value) => selectInspectorOption(new DOMWrapper(trigger), value)
  );
}, 30_000);

it("discovers dynamic realtime fields with enum hints, bound child sources, offline retention + refresh, and shares one request with data display cards in the Vue Workbench", async () => {
  window.localStorage?.removeItem?.("ek-aiot.workbench.locale");
  vi.useFakeTimers();
  let mode: "offline" | "omitted" | "ready" = "offline";
  let realtimeRequestCount = 0;
  const executor: DataRequestExecutor = async (request) => {
    const path = new URL(request.url).pathname;
    if (path === "/devices") {
      return {
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          { deviceId: "pump-main", deviceName: "Main Pump" },
          { deviceId: "impeller-sensor", deviceName: "Impeller Sensor" }
        ])
      };
    }
    realtimeRequestCount += 1;
    if (mode === "offline") {
      return { status: 503, contentType: "application/json", body: JSON.stringify({ error: "offline" }) };
    }
    const pumpData = mode === "omitted"
      ? [{ key: "rpm", desc: "RPM", valueType: "number", value: 1200, unit: "rpm" }]
      : [
        { key: "rpm", desc: "RPM", valueType: "number", value: 1200, unit: "rpm" },
        {
          key: "mode",
          desc: "Mode",
          valueType: "string",
          value: "auto",
          valueEnum: [
            { value: "auto", desc: "Automatic" },
            { value: "manual", desc: "Manual" }
          ]
        },
        { key: "alarm", desc: "Alarm", valueType: "boolean", value: false },
        { key: "legacyField", desc: "Legacy Field", valueType: "number", value: 10 }
      ];
    return {
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([
        {
          deviceId: "pump-main",
          runningStatus: 1,
          runningStatusEnum: [
            { value: 0, desc: "Stopped" },
            { value: 1, desc: "Running" },
            { value: 2, desc: "Fault" }
          ],
          data: pumpData
        },
        {
          deviceId: "impeller-sensor",
          runningStatus: 1,
          runningStatusEnum: [
            { value: 0, desc: "Idle" },
            { value: 1, desc: "Spinning" }
          ],
          data: [
            { key: "vibration", desc: "Vibration", valueType: "number", value: 3.4, unit: "mm/s" }
          ]
        }
      ])
    };
  };

  const editor = createEditor({ executor });
  editor.dispatch({
    type: "import-glb",
    objectId: "pump",
    name: "Pump",
    expandImportedTargets: true,
    asset: {
      id: "pump-asset",
      metadata: attachGlbImportManifestMetadata(undefined, createGlbImportManifest({
        gltf: {
          parser: {
            json: {
              nodes: [
                { name: "Impeller", mesh: 0 },
                { name: "Casing", mesh: 0 }
              ],
              meshes: [{ name: "PumpMesh", primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
              materials: [{ name: "Default" }]
            }
          }
        }
      }))
    }
  });
  const impellerId = Object.values(editor.getSnapshot().nodes).find((n) => n.name === "Impeller")!.id;
  const casingId = Object.values(editor.getSnapshot().nodes).find((n) => n.name === "Casing")!.id;

  const conn = buildSaveDataConnectionCommand(editor.getSnapshot(), {
    id: "conn-plant",
    name: "Plant API",
    baseUrl: "https://plant.example.test",
    auth: { kind: "none" },
    headers: {},
    timeoutMs: 5_000,
    deviceEndpoints: {
      deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
      deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] }
    }
  });
  if (!conn.ok) throw new Error("conn failed");
  expect(editor.dispatch(conn.command).ok).toBe(true);

  const bindPump = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
    nodeId: "pump",
    connectionId: "conn-plant",
    deviceId: "pump-main"
  });
  if (!bindPump.ok) throw new Error("bindPump failed");
  expect(editor.dispatch(bindPump.command).ok).toBe(true);

  const bindImpeller = buildSaveNodeDeviceBindingCommand(editor.getSnapshot(), {
    nodeId: impellerId,
    connectionId: "conn-plant",
    deviceId: "impeller-sensor"
  });
  if (!bindImpeller.ok) throw new Error("bindImpeller failed");
  expect(editor.dispatch(bindImpeller.command).ok).toBe(true);

  // Add a Data Display card on the same data source so we verify shared single /realtime request.
  expect(editor.dispatch({
    type: "create-data-display",
    nodeId: "card-rpm",
    name: "Pump RPM",
    source: { connectionId: "conn-plant", deviceId: "pump-main", fieldKey: "rpm" }
  }).ok).toBe(true);

  // Seed a saved data-mapping motion on Casing (unbound child -> falls back to Pump) referencing legacyField.
  expect(editor.dispatch({
    type: "set-node-motions",
    nodeId: casingId,
    motions: [
      {
        kind: "data-mapping",
        propertyKey: "legacyField",
        property: "rotation",
        axis: "y",
        inputMin: 0,
        inputMax: 100,
        outputMin: 0,
        outputMax: 90,
        clamp: true
      },
      {
        kind: "continuous-spin",
        axis: "y",
        degreesPerSecond: 90,
        trigger: {
          kind: "data-condition",
          propertyKey: "runningStatus",
          operator: "eq",
          value: 1
        }
      }
    ]
  }).ok).toBe(true);

  expect(editor.dispatch({ type: "select-node", nodeId: casingId }).ok).toBe(true);
  const wrapper = mount(EditorWorkbench, {
    attachTo: document.body,
    props: { editor: markRaw(editor), locale: "en", rendererFactory: fakeRenderer }
  });
  const inspector = () => wrapper.get('aside[aria-label="Scene inspector"]');
  const motionPanel = () => inspector().get('[role="tabpanel"][id$="-panel-motion"]');
  const getCards = () => motionPanel().findAll("[data-motion-index]");

  async function waitFor(condition: () => boolean, attempts = 80): Promise<void> {
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      if (condition()) return;
      await flushPromises();
      await nextTick();
      await Promise.resolve();
    }
    await flushPromises();
    await nextTick();
    if (!condition()) throw new Error("Condition timed out");
  }

  async function optionValues(trigger: DOMWrapper<Element>): Promise<string[]> {
    const options = await inspectorOptions(trigger);
    const values = options.map((option) => option.attributes("data-ek-value") ?? "");
    const popup = document.querySelector('[role="listbox"]');
    if (popup) {
      await new DOMWrapper(popup).trigger("keydown", { key: "Escape" });
    }
    await flushPromises();
    return values;
  }

  async function clickButton(root: DOMWrapper<Element>, label: string): Promise<void> {
    const button = root.findAll("button").find(
      (candidate) => (candidate.attributes("aria-label") ?? candidate.text()).trim() === label
    );
    if (!button) throw new Error(`Button "${label}" not found`);
    await button.trigger("click");
    await flushPromises();
    await nextTick();
  }

  try {
    // 1. Offline mode: open Motion tab -> saved propertyKey is preserved with offline hint + Refresh fields button.
    const motionTab = inspector().findAll('[role="tab"]').find((tab) => tab.text().trim() === "Motion");
    if (!motionTab) throw new Error("Motion tab not found");
    await motionTab.trigger("click");
    await flushPromises();
    await nextTick();

    await waitFor(() => /Device real-time endpoint is currently unavailable/i.test(getCards()[0]!.text()));
    const offlineInput = getCards()[0]!.get('input[aria-label="Device field"]').element as HTMLInputElement;
    expect(offlineInput.value).toBe("legacyField");
    // Data display card + NodeMotionInspector share the same core channel (1 request so far, not 2).
    expect(realtimeRequestCount).toBe(1);

    // 2. Backend comes online omitting legacyField -> preserved in select with omitted hint, numeric-only filtering applies.
    mode = "omitted";
    await clickButton(getCards()[0]!, "Refresh fields");
    await waitFor(() => realtimeRequestCount === 2);
    await waitFor(() => /not present in the latest device response/i.test(getCards()[0]!.text()));
    const omittedValues = await optionValues(getCards()[0]!.get('[role="combobox"][aria-label="Device field"]'));
    expect(omittedValues).toContain("legacyField");
    expect(omittedValues).toContain("rpm");
    expect(omittedValues).not.toContain("runningStatus");

    // 3. Backend returns full payload -> numeric mapping filters out runningStatus/mode/alarm,
    //    while data-condition shows runningStatus + all fields + enum dropdown & enum hints!
    mode = "ready";
    await clickButton(getCards()[0]!, "Refresh fields");
    await waitFor(() => realtimeRequestCount === 3);
    await waitFor(() => !/not present in the latest device response/i.test(getCards()[0]!.text()));
    const numericFieldValues = await optionValues(getCards()[0]!.get('[role="combobox"][aria-label="Device field"]'));
    expect(numericFieldValues).toEqual(["rpm", "legacyField"]);

    // Bound GLB internal child node (Impeller) is selectable as a data source object!
    const sourceValues = await optionValues(getCards()[0]!.get('[role="combobox"][aria-label="Data source object"]'));
    expect(sourceValues).toContain(impellerId);
    await selectInspectorOption(getCards()[0]!.get('[role="combobox"][aria-label="Data source object"]'), impellerId);
    await waitFor(() => getNodeMotions(editor.getSnapshot().nodes[casingId])[0]?.kind === "data-mapping"
      && (getNodeMotions(editor.getSnapshot().nodes[casingId])[0] as { propertyKey?: string }).propertyKey === "vibration");
    expect(getNodeMotions(editor.getSnapshot().nodes[casingId])[0]).toMatchObject({
      sourceNodeId: impellerId,
      propertyKey: "vibration"
    });

    // Trigger card on Casing (falls back to Pump) shows runningStatus + mode + alarm + enum options & hints!
    const triggerFieldValues = await optionValues(getCards()[1]!.get('[role="combobox"][aria-label="Device field"]'));
    expect(triggerFieldValues).toEqual(expect.arrayContaining(["runningStatus", "rpm", "mode", "alarm"]));
    expect(getCards()[1]!.text()).toContain("0: Stopped");
    expect(getCards()[1]!.text()).toContain("1: Running");
    expect(getCards()[1]!.text()).toContain("2: Fault");
    await selectInspectorOption(getCards()[1]!.get('[role="combobox"][aria-label="Threshold"]'), "2");
    await waitFor(() => {
      const m = getNodeMotions(editor.getSnapshot().nodes[casingId])[1];
      return m?.kind === "continuous-spin" && m.trigger?.kind === "data-condition" && m.trigger.value === 2;
    });

    // Switching trigger field to string enum `mode` exposes enum value options and hints.
    await selectInspectorOption(getCards()[1]!.get('[role="combobox"][aria-label="Device field"]'), "mode");
    await waitFor(() => getCards()[1]!.text().includes("auto: Automatic"));
    await selectInspectorOption(getCards()[1]!.get('[role="combobox"][aria-label="Threshold"]'), "manual");
    await waitFor(() => {
      const m = getNodeMotions(editor.getSnapshot().nodes[casingId])[1];
      return m?.kind === "continuous-spin" && m.trigger?.kind === "data-condition" && m.trigger.propertyKey === "mode" && m.trigger.value === "manual";
    });

    // Flow-color rule shows enum hints on numeric operators and switches to enum dropdown for eq/ne (`runningStatus`).
    await clickButton(motionPanel(), "Add motion");
    await clickButton(new DOMWrapper(document.body), "Add flow indicator");
    await clickButton(motionPanel(), "Add motion");
    await clickButton(new DOMWrapper(document.body), "Add real-time mapping");
    await waitFor(() => getCards().length === 4);
    await selectInspectorOption(getCards()[3]!.get('[role="combobox"][aria-label="Target property"]'), "flow-color");
    await selectInspectorOption(getCards()[3]!.get('[role="combobox"][aria-label="Device field"]'), "runningStatus");
    await waitFor(() => getCards()[3]!.text().includes("0: Stopped · 1: Running · 2: Fault"));
    await selectInspectorOption(getCards()[3]!.get('[role="combobox"][aria-label="Rule 1 condition"]'), "eq");
    await waitFor(() => getCards()[3]!.find('[role="combobox"][aria-label="Rule 1 value"]').exists());
    await selectInspectorOption(getCards()[3]!.get('[role="combobox"][aria-label="Rule 1 value"]'), "2");
    await waitFor(() => {
      const m = getNodeMotions(editor.getSnapshot().nodes[casingId])[3];
      return m?.kind === "data-mapping" && m.property === "flow-color" && m.colorRules?.[0]?.value === 2;
    });
    expect(getNodeMotions(editor.getSnapshot().nodes[casingId])[3]).toMatchObject({
      kind: "data-mapping",
      property: "flow-color",
      propertyKey: "runningStatus",
      colorRules: [{ operator: "eq", value: 2, color: "#ef4444" }]
    });

    // Switching selection to Impeller (bound child) uses Impeller's own binding ("vibration") without firing an extra request!
    const requestsBeforeImpeller = realtimeRequestCount;
    editor.dispatch({ type: "select-node", nodeId: impellerId });
    await flushPromises();
    await nextTick();
    await clickButton(motionPanel(), "Add real-time mapping");
    await waitFor(() => getNodeMotions(editor.getSnapshot().nodes[impellerId])[0]?.kind === "data-mapping");
    expect(getNodeMotions(editor.getSnapshot().nodes[impellerId])[0]).toMatchObject({
      kind: "data-mapping",
      propertyKey: "vibration"
    });
    expect(realtimeRequestCount).toBe(requestsBeforeImpeller);
  } finally {
    wrapper.unmount();
    editor.dispose();
    vi.useRealTimers();
  }
}, 20_000);

function fakeRenderer(container: HTMLElement): RendererLike {
  return {
    domElement: container.ownerDocument.createElement("canvas"),
    setSize() {},
    render() {},
    dispose() {}
  };
}
