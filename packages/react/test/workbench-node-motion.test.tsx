import { render } from "@testing-library/react";
import { it } from "vitest";
import {
  verifyWorkbenchMultiMotionAndMaterial,
  verifyWorkbenchNodeMotion,
  verifyWorkbenchOneWayMotionAndTriggers,
  verifyWorkbenchPresentationRoundtrip
} from "../../test/workbench-node-motion";
import { EditorWorkbench } from "../src/components/EditorWorkbench";
import { selectInspectorOption } from "./support/inspector-controls";

it("authors, switches, and stops node motion in the React Workbench", async () => {
  await verifyWorkbenchNodeMotion(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);

it("authors one-way translation, playback settings, and triggers in the React Workbench", async () => {
  await verifyWorkbenchOneWayMotionAndTriggers(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
});

it("restores a door .ek3d project and plays click-to-open in React presentation mode", async () => {
  await verifyWorkbenchPresentationRoundtrip(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host })
  );
});

it("authors multiple motions and material transitions with parallel playback in the React Workbench", async () => {
  await verifyWorkbenchMultiMotionAndMaterial(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
});
