import { DOMWrapper, mount } from "@vue/test-utils";
import { markRaw } from "vue";
import { it } from "vitest";
import {
  verifyWorkbenchCameraTransition,
  verifyWorkbenchDeviceDataMotion,
  verifyWorkbenchExplodeAndReassemble,
  verifyWorkbenchFollowAndLookAt,
  verifyWorkbenchGlbAnimationClips,
  verifyWorkbenchMultiMotionAndMaterial,
  verifyWorkbenchNodeMotion,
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
import { selectInspectorOption } from "./support/inspector-controls";

it("authors, switches, and stops node motion in the Vue Workbench", async () => {
  await verifyWorkbenchNodeMotion(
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
}, 20_000);
