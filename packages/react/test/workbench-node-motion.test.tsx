import { render } from "@testing-library/react";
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
}, 20_000);

it("authors scale motion with origin, elastic easing, and parallel color playback in the React Workbench", async () => {
  await verifyWorkbenchScaleMotion(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
});

it("authors device data-condition triggers and real-time mapping with channel control in the React Workbench", async () => {
  await verifyWorkbenchDeviceDataMotion(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
});

it("authors path motion with waypoints, speed, orient-to-path, and real-time path positioning in the React Workbench", async () => {
  await verifyWorkbenchPathMotion(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
});

it("authors follow and look-at motions with axes, offset, damping, and target diagnostics in the React Workbench", async () => {
  await verifyWorkbenchFollowAndLookAt(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);

it("authors GLB animation clips with clip selection, speed, loop count, hold, and missing-clip diagnostics in the React Workbench", async () => {
  await verifyWorkbenchGlbAnimationClips(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);

it("authors explode and reassemble with part offsets, stagger, toggle playback, and missing-part diagnostics in the React Workbench", async () => {
  await verifyWorkbenchExplodeAndReassemble(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);

it("authors scan light and flow indicator with live speed/color data rules in the React Workbench", async () => {
  await verifyWorkbenchScanLightAndFlow(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);

it("authors particle emission parameters, previews steam, and toggles start/stop in the React Workbench", async () => {
  await verifyWorkbenchParticleMotion(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);

it("authors camera transitions between saved views, previews and restores browsing state, and diagnoses missing views in the React Workbench", async () => {
  await verifyWorkbenchCameraTransition(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);

it("authors preset UV motion, previews/toggles flow alongside material transitions, and diagnoses missing UVs in the React Workbench", async () => {
  await verifyWorkbenchUvMotion(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);

it("authors node-texture UV motion with shared-texture isolation, pause/resume, and missing-texture diagnostics in the React Workbench", async () => {
  await verifyWorkbenchNodeTextureUvMotion(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);

it("authors material-slot scoped UV motions with parallel multi-slot playback, overlap handoff, and remap diagnostics in the React Workbench", async () => {
  await verifyWorkbenchMaterialSlotUvMotion(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);

it("links UV motions to flow-speed and flow-color real-time mappings with zero freeze, negative reversal, and texture-mode color protection in the React Workbench", async () => {
  await verifyWorkbenchUvRealtimeDataMapping(
    "en",
    (props, host) => render(<EditorWorkbench {...props} />, { container: host }),
    (trigger, value) => selectInspectorOption(trigger, value)
  );
}, 20_000);
