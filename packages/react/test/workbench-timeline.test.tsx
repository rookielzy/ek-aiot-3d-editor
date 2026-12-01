import { render } from "@testing-library/react";
import { it } from "vitest";
import { verifyWorkbenchTimelineKeyframes } from "../../test/workbench-timeline";
import { EditorWorkbench } from "../src/components/EditorWorkbench";
import { selectInspectorOption } from "./support/inspector-controls";

it("authors multi-node property keyframes, scrubs deterministically, restores edit state, and round-trips in the React Workbench", async () => {
  await verifyWorkbenchTimelineKeyframes(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);
