import { DOMWrapper, mount } from "@vue/test-utils";
import { markRaw } from "vue";
import { it } from "vitest";
import {
  verifyWorkbenchTimelineActionSequencing,
  verifyWorkbenchTimelineKeyframes,
  verifyWorkbenchTimelineUvMotion
} from "../../test/workbench-timeline";
import EditorWorkbench from "../src/components/EditorWorkbench.vue";
import { selectInspectorOption } from "./support/inspector-controls";

it("authors multi-node property keyframes, scrubs deterministically, restores edit state, and round-trips in the Vue Workbench", async () => {
  await verifyWorkbenchTimelineKeyframes(
    "zh-CN",
    (props, host) =>
      mount(EditorWorkbench, { attachTo: host, props: { ...props, editor: markRaw(props.editor), resolver: markRaw(props.resolver) } }),
    (trigger, value) => selectInspectorOption(new DOMWrapper(trigger), value)
  );
}, 20_000);

it("schedules camera transitions and node motions on a timeline, scrubs, exports, and triggers in Vue presentation mode", async () => {
  await verifyWorkbenchTimelineActionSequencing(
    "zh-CN",
    (props, host) =>
      mount(EditorWorkbench, { attachTo: host, props: { ...props, editor: markRaw(props.editor), resolver: markRaw(props.resolver) } }),
    (trigger, value) => selectInspectorOption(new DOMWrapper(trigger), value)
  );
}, 20_000);

it("schedules multi-slot and windowed UV motions on a timeline, scrubs deterministically, exports, and plays in Vue presentation mode", async () => {
  await verifyWorkbenchTimelineUvMotion(
    "zh-CN",
    (props, host) =>
      mount(EditorWorkbench, { attachTo: host, props: { ...props, editor: markRaw(props.editor), resolver: markRaw(props.resolver) } }),
    (trigger, value) => selectInspectorOption(new DOMWrapper(trigger), value)
  );
}, 20_000);
