import { render } from "@testing-library/react";
import { it } from "vitest";
import {
  verifyWorkbenchTimelineActionSequencing,
  verifyWorkbenchTimelineKeyframes,
  verifyWorkbenchTimelineUvMotion
} from "../../test/workbench-timeline";
import { EditorWorkbench } from "../src/components/EditorWorkbench";
import { selectInspectorOption } from "./support/inspector-controls";

it("authors multi-node property keyframes, scrubs deterministically, restores edit state, and round-trips in the React Workbench", async () => {
  await verifyWorkbenchTimelineKeyframes(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);

it("schedules camera transitions and node motions on a timeline, scrubs, exports, and triggers in React presentation mode", async () => {
  await verifyWorkbenchTimelineActionSequencing(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);

it("schedules multi-slot and windowed UV motions on a timeline, scrubs deterministically, exports, and plays in React presentation mode", async () => {
  await verifyWorkbenchTimelineUvMotion(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);
