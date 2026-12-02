import { describe, expect, it } from "vitest";
import { BoxGeometry, ClampToEdgeWrapping, Color, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Points, RepeatWrapping, Texture, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { AssetResolverBridge, attachGlbImportManifestMetadata, buildDataConfigProblems, buildNodeMotionFields, buildSaveDataConnectionCommand, buildSaveDataObjectBindingCommand, buildSaveDataQueryCommand, buildWorkbenchModel, computeExplodePartOffset, computePathMotionLength, createDefaultDataQueryUpdatePolicy, createDefaultParticleMotion, createDefaultUvMotion, createEditor, createGlbImportManifest, createNodeClipboardPayload, createNodeMotionForNode, DEFAULT_CAMERA_TRANSITION_MOTION, DEFAULT_DATA_MAPPING_MOTION, DEFAULT_EXPLODE_MOTION, DEFAULT_FLOW_INDICATOR_MOTION, DEFAULT_FOLLOW_MOTION, DEFAULT_GLB_CLIP_MOTION, DEFAULT_LOOK_AT_MOTION, DEFAULT_PARTICLE_MOTION, DEFAULT_PATH_MOTION, DEFAULT_SCALE_MOTION, DEFAULT_SCAN_LIGHT_MOTION, DEFAULT_UV_MOTION, doNodeMotionPropertyChannelsOverlap, evaluateExplodeFrame, evaluateFlowIndicatorPhaseDelta, evaluateGlbClipFrame, evaluateNodeMotionDataCondition, evaluateNodeMotionDataMapping, evaluateNodeMotionFlowColorMapping, evaluatePathMotionSample, evaluateScanLightBandCenter, evaluateUvMotionPhaseDelta, getGlbAnimationClipsFromSnapshot, getNodeAvailableMaterialSlots, getNodeMotionPropertyChannel, getNodeMotionPropertyChannels, getNodeMotions, getNodeMotionPreviewStatusKey, getTimelineActionNodeMotionCandidates, isCameraTransitionMotion, isNodeMotionCameraViewResolved, isNodeMotionClipMissing, isNodeMotionClipResolvedInSnapshot, isNodeMotionExplodePartResolved, isNodeMotionFlowColorTargetTextureOnly, isNodeMotionFlowMissing, isNodeMotionFollowTargetResolved, isNodeMotionTargetMissing, isNodeMotionTriggerTargetMissing, isNodeMotionUvMaterialSlotMissing, isNodeMotionUvMaterialSlotResolvedInSnapshot, isUvMotion, NODE_MOTION_DATA_MAPPING_PROPERTIES, NODE_MOTION_DATA_OPERATORS, NODE_MOTION_EASINGS, NODE_MOTION_EXPLODE_ACTIONS, NODE_MOTION_FLOW_DIRECTIONS, NODE_MOTION_FLOW_SHAPES, NODE_MOTION_FOLLOW_AXES, NODE_MOTION_KINDS, NODE_MOTION_LOOK_AT_AXES, NODE_MOTION_PARTICLE_ACTIONS, NODE_MOTION_PARTICLE_MAX_COUNT, NODE_MOTION_PARTICLE_PRESETS, NODE_MOTION_PATH_FORWARD_AXES, NODE_MOTION_PATH_TIMING_MODES, NODE_MOTION_SCALE_ORIGINS, NODE_MOTION_SCAN_DIRECTIONS, NODE_MOTION_TRIGGER_KINDS, NODE_MOTION_UV_ACTIONS, NODE_MOTION_UV_AXES, NODE_MOTION_UV_DIRECTIONS, NODE_MOTION_UV_PRESETS, NODE_MOTION_UV_SOURCES, NODE_MOTION_UV_TEXTURE_SLOTS, planGlbImportRemap, resolveGlbAnimationClip, resolveNodeMotionCameraView, resolveNodeMotionFlowTarget, resolveNodeMotionParticleAction, resolveNodeMotionPathTarget, resolveNodeMotionTrigger, resolveNodeMotionUvAction, resolveNodeMotionUvTextureSlot, resolvePathMotionDurationSeconds, resolveTimelineNodeMotionAction, supportsNodeExplodeMotion, supportsNodeFlowIndicatorMotion, supportsNodeGlbClipMotion, supportsNodeParticleMotion, supportsNodeScaleMotion, supportsNodeScanLightMotion, supportsNodeUvMotion, updateNodeMotionField, validateSceneSnapshot, wrapUvMotionPhase, type CameraTransitionMotion, type DataMappingMotion, type DataRequestExecutor, type DataResponseDescriptor, type Editor, type ExplodeMotion, type FlowColorDataMappingMotion, type FlowIndicatorMotion, type FollowMotion, type GlbClipMotion, type LookAtMotion, type NodeMotion, type NodeMotionDataConditionTrigger, type NodeMotionUvTextureSlot, type ParticleMotion, type PathMotion, type ScaleMotion, type ScanLightMotion, type SceneImportedGlbNode, type UvMotion } from "../index";

describe("node motion authoring", () => {
  it("commits, validates, copies, removes, and restores motion through Editor", () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "fan", asset: { id: "fan-asset" } });
    const legacy = createEditor({ snapshot: { ...editor.getSnapshot(), version: 9 } });
    expect(legacy.getSnapshot().version).toBe(10);
    expect(legacy.getSnapshot().nodes.fan).not.toHaveProperty("motion");

    const initial: NodeMotion = { kind: "continuous-spin", axis: "y", degreesPerSecond: 90 };
    const changed: NodeMotion = { kind: "continuous-spin", axis: "z", degreesPerSecond: -45 };
    expect(editor.dispatch({ type: "set-node-motion", nodeId: "fan", motion: initial }).ok).toBe(true);
    expect(createEditor({ snapshot: { ...editor.getSnapshot(), version: 9 } }).getSnapshot().nodes.fan).not.toHaveProperty("motion");
    expect(editor.dispatch({ type: "set-node-motion", nodeId: "fan", motion: changed }).ok).toBe(true);
    const committed = editor.getSnapshot();
    for (const degreesPerSecond of [0, NaN, Infinity]) {
      expect(editor.dispatch({
        type: "set-node-motion", nodeId: "fan", motion: { ...changed, degreesPerSecond }
      }).ok).toBe(false);
    }
    expect(editor.getSnapshot()).toBe(committed);
    expect(editor.undo().snapshot.nodes.fan).toHaveProperty("motion", initial);
    expect(editor.redo().snapshot.nodes.fan).toHaveProperty("motion", changed);

    const duplicated = editor.dispatch({ type: "duplicate-objects", objectIds: ["fan"], objectIdMap: { fan: "fan-copy" } });
    expect(duplicated.ok).toBe(true);
    expect(duplicated.snapshot.nodes["fan-copy"]).toHaveProperty("motion", changed);
    expect(editor.dispatch({ type: "set-node-motion", nodeId: "fan-copy", motion: null }).ok).toBe(true);
    expect(editor.getSnapshot().nodes.fan).toHaveProperty("motion", changed);
    expect(editor.getSnapshot().nodes["fan-copy"]).not.toHaveProperty("motion");
    expect(editor.undo().snapshot.nodes["fan-copy"]).toHaveProperty("motion", changed);
    expect(editor.redo().snapshot.nodes["fan-copy"]).not.toHaveProperty("motion");

    expect(createEditor({ snapshot: JSON.parse(JSON.stringify(editor.serialize())) }).getSnapshot().nodes.fan)
      .toHaveProperty("motion", changed);
    expect(editor.dispatch({ type: "delete-nodes", nodeIds: ["fan"] }).snapshot.nodes.fan).toBeUndefined();
    expect(editor.undo().snapshot.nodes.fan).toHaveProperty("motion", changed);
  });

  it("validates ping-pong translation, switches kinds with single undo, and restores through Editor", () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "slider", asset: { id: "slider-asset" } });
    const spin: NodeMotion = { kind: "continuous-spin", axis: "z", degreesPerSecond: -45 };
    const pingPong: NodeMotion = { kind: "ping-pong-translation", axis: "x", distance: 1, durationSeconds: 2 };
    const reversed: NodeMotion = { kind: "ping-pong-translation", axis: "y", distance: -2.5, durationSeconds: 0.5 };

    expect(editor.dispatch({ type: "set-node-motion", nodeId: "slider", motion: spin }).ok).toBe(true);
    expect(editor.dispatch({ type: "set-node-motion", nodeId: "slider", motion: pingPong }).ok).toBe(true);
    expect(editor.getSnapshot().nodes.slider).toHaveProperty("motion", pingPong);
    expect(editor.undo().snapshot.nodes.slider).toHaveProperty("motion", spin);
    expect(editor.redo().snapshot.nodes.slider).toHaveProperty("motion", pingPong);

    expect(editor.dispatch({ type: "set-node-motion", nodeId: "slider", motion: reversed }).ok).toBe(true);
    expect(updateNodeMotionField(reversed, "motion.kind", "ping-pong-translation")).toBe(reversed);
    expect(updateNodeMotionField(reversed, "motion.kind", "continuous-spin")).toEqual({
      kind: "continuous-spin",
      axis: "y",
      degreesPerSecond: 90
    });
    const committed = editor.getSnapshot();
    for (const distance of [0, NaN, Infinity, -Infinity]) {
      expect(editor.dispatch({
        type: "set-node-motion", nodeId: "slider", motion: { ...reversed, distance }
      }).ok).toBe(false);
    }
    for (const durationSeconds of [0, -1, NaN, Infinity]) {
      expect(editor.dispatch({
        type: "set-node-motion", nodeId: "slider", motion: { ...reversed, durationSeconds }
      }).ok).toBe(false);
    }
    expect(editor.getSnapshot()).toBe(committed);

    const duplicated = editor.dispatch({ type: "duplicate-objects", objectIds: ["slider"], objectIdMap: { slider: "slider-copy" } });
    expect(duplicated.ok).toBe(true);
    expect(duplicated.snapshot.nodes["slider-copy"]).toHaveProperty("motion", reversed);
    expect(createEditor({ snapshot: JSON.parse(JSON.stringify(editor.serialize())) }).getSnapshot().nodes.slider)
      .toHaveProperty("motion", reversed);
  });

  it("validates fixed rotation, switches kinds with single undo, and restores through Editor", () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "door", asset: { id: "door-asset" } });
    const spin: NodeMotion = { kind: "continuous-spin", axis: "y", degreesPerSecond: 90 };
    const doorOpen: NodeMotion = { kind: "fixed-rotation", axis: "y", degrees: 90, durationSeconds: 1, easing: "ease-in-out" };
    const doorReverse: NodeMotion = { kind: "fixed-rotation", axis: "z", degrees: -120, durationSeconds: 2.5, easing: "ease-out" };

    expect(editor.dispatch({ type: "set-node-motion", nodeId: "door", motion: spin }).ok).toBe(true);
    expect(editor.dispatch({ type: "set-node-motion", nodeId: "door", motion: doorOpen }).ok).toBe(true);
    expect(editor.getSnapshot().nodes.door).toHaveProperty("motion", doorOpen);
    expect(editor.undo().snapshot.nodes.door).toHaveProperty("motion", spin);
    expect(editor.redo().snapshot.nodes.door).toHaveProperty("motion", doorOpen);

    expect(editor.dispatch({ type: "set-node-motion", nodeId: "door", motion: doorReverse }).ok).toBe(true);
    expect(updateNodeMotionField(doorReverse, "motion.kind", "fixed-rotation")).toBe(doorReverse);
    expect(updateNodeMotionField(doorReverse, "motion.degrees", "90")).toEqual({ ...doorReverse, degrees: 90 });
    expect(updateNodeMotionField(doorReverse, "motion.duration", "1.5")).toEqual({ ...doorReverse, durationSeconds: 1.5 });
    expect(updateNodeMotionField(doorReverse, "motion.easing", "linear")).toEqual({ ...doorReverse, easing: "linear" });
    expect(updateNodeMotionField(doorReverse, "motion.degrees", "0")).toEqual({ ...doorReverse, degrees: 0 });
    expect(updateNodeMotionField(doorReverse, "motion.degrees", "")).toBeNull();
    expect(updateNodeMotionField(doorReverse, "motion.easing", "bounce")).toBeNull();

    const committed = editor.getSnapshot();
    for (const degrees of [NaN, Infinity, -Infinity]) {
      expect(editor.dispatch({
        type: "set-node-motion", nodeId: "door", motion: { ...doorReverse, degrees }
      }).ok).toBe(false);
    }
    for (const durationSeconds of [0, -1, NaN, Infinity]) {
      expect(editor.dispatch({
        type: "set-node-motion", nodeId: "door", motion: { ...doorReverse, durationSeconds }
      }).ok).toBe(false);
    }
    expect(editor.dispatch({
      type: "set-node-motion",
      nodeId: "door",
      motion: { ...doorReverse, easing: "bounce" as never }
    }).ok).toBe(false);
    expect(editor.getSnapshot()).toBe(committed);

    const duplicated = editor.dispatch({ type: "duplicate-objects", objectIds: ["door"], objectIdMap: { door: "door-copy" } });
    expect(duplicated.ok).toBe(true);
    expect(duplicated.snapshot.nodes["door-copy"]).toHaveProperty("motion", doorReverse);
    expect(createEditor({ snapshot: JSON.parse(JSON.stringify(editor.serialize())) }).getSnapshot().nodes.door)
      .toHaveProperty("motion", doorReverse);
  });

  it("validates one-way translation, playback settings, and triggers with undo, duplicate, and restore through Editor", () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "button", name: "Button", asset: { id: "button-asset" } });
    editor.dispatch({ type: "import-glb", objectId: "cylinder", name: "Cylinder", asset: { id: "cylinder-asset" } });
    editor.dispatch({ type: "add-light", light: { id: "fill", kind: "ambient", name: "Fill" } });

    const oneWay: NodeMotion = {
      kind: "one-way-translation",
      axis: "x",
      distance: 1.5,
      durationSeconds: 1,
      easing: "ease-in-out",
      playback: { mode: "once", delaySeconds: 0.25, endBehavior: "hold" },
      trigger: { kind: "click", targetNodeId: "button" }
    };
    const pingPongPlayback: NodeMotion = {
      kind: "one-way-translation",
      axis: "z",
      distance: -2,
      durationSeconds: 0.8,
      easing: "ease-out",
      playback: { mode: "ping-pong", delaySeconds: 0, endBehavior: "reset" },
      trigger: { kind: "scene-load" }
    };

    expect(editor.dispatch({ type: "set-node-motion", nodeId: "cylinder", motion: oneWay }).ok).toBe(true);
    expect(editor.getSnapshot().nodes.cylinder).toHaveProperty("motion", oneWay);
    expect(editor.dispatch({ type: "set-node-motion", nodeId: "cylinder", motion: pingPongPlayback }).ok).toBe(true);
    expect(editor.getSnapshot().nodes.cylinder).toHaveProperty("motion", pingPongPlayback);
    expect(editor.undo().snapshot.nodes.cylinder).toHaveProperty("motion", oneWay);
    expect(editor.redo().snapshot.nodes.cylinder).toHaveProperty("motion", pingPongPlayback);
    expect(editor.undo().snapshot.nodes.cylinder).toHaveProperty("motion", oneWay);

    const committed = editor.getSnapshot();
    // Invalid distance, duration, easing, delay, playback mode, endBehavior, trigger target.
    for (const distance of [NaN, Infinity, -Infinity]) {
      expect(editor.dispatch({ type: "set-node-motion", nodeId: "cylinder", motion: { ...oneWay, distance } }).ok).toBe(false);
    }
    for (const durationSeconds of [0, -1, NaN, Infinity]) {
      expect(editor.dispatch({ type: "set-node-motion", nodeId: "cylinder", motion: { ...oneWay, durationSeconds } }).ok).toBe(false);
    }
    for (const delaySeconds of [-0.1, NaN, Infinity, -Infinity]) {
      expect(editor.dispatch({
        type: "set-node-motion",
        nodeId: "cylinder",
        motion: { ...oneWay, playback: { mode: "once", delaySeconds, endBehavior: "hold" } }
      }).ok).toBe(false);
    }
    expect(editor.dispatch({
      type: "set-node-motion",
      nodeId: "cylinder",
      motion: { ...oneWay, playback: { mode: "bounce" as never, delaySeconds: 0, endBehavior: "hold" } }
    }).ok).toBe(false);
    expect(editor.dispatch({
      type: "set-node-motion",
      nodeId: "cylinder",
      motion: { ...oneWay, playback: { mode: "once", delaySeconds: 0, endBehavior: "freeze" as never } }
    }).ok).toBe(false);
    expect(editor.dispatch({
      type: "set-node-motion",
      nodeId: "cylinder",
      motion: { ...oneWay, trigger: { kind: "click", targetNodeId: "missing-node" } }
    }).ok).toBe(false);
    expect(editor.dispatch({
      type: "set-node-motion",
      nodeId: "cylinder",
      motion: { ...oneWay, trigger: { kind: "click", targetNodeId: "fill" } }
    }).ok).toBe(false);
    // Playback is only valid on bounded motions (fixed-rotation, one-way-translation).
    expect(editor.dispatch({
      type: "set-node-motion",
      nodeId: "cylinder",
      motion: { kind: "continuous-spin", axis: "y", degreesPerSecond: 90, playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" } } as unknown as NodeMotion
    }).ok).toBe(false);
    expect(editor.getSnapshot()).toBe(committed);

    // Trigger is supported on continuous-spin and ping-pong-translation as well.
    const autoSpin: NodeMotion = { kind: "continuous-spin", axis: "y", degreesPerSecond: 60, trigger: { kind: "scene-load" } };
    expect(editor.dispatch({ type: "set-node-motion", nodeId: "button", motion: autoSpin }).ok).toBe(true);
    expect(editor.getSnapshot().nodes.button).toHaveProperty("motion", autoSpin);
    editor.undo();

    // Duplicating both button and cylinder together remaps trigger.targetNodeId to the duplicated button.
    const duplicatedBoth = editor.dispatch({
      type: "duplicate-objects",
      objectIds: ["button", "cylinder"],
      objectIdMap: { button: "button-copy", cylinder: "cylinder-copy" }
    });
    expect(duplicatedBoth.ok).toBe(true);
    expect(duplicatedBoth.snapshot.nodes["cylinder-copy"]).toHaveProperty("motion", {
      ...oneWay,
      trigger: { kind: "click", targetNodeId: "button-copy" }
    });
    editor.undo();

    // Serialization / project roundtrip preserves playback and trigger settings.
    const serialized = JSON.parse(JSON.stringify(editor.serialize()));
    expect(createEditor({ snapshot: serialized }).getSnapshot().nodes.cylinder).toHaveProperty("motion", oneWay);

    // Deleting the trigger button preserves cylinder's saved config without corrupting snapshot or blocking unrelated edits.
    expect(isNodeMotionTriggerTargetMissing(editor.getSnapshot(), oneWay)).toBe(false);
    expect(updateNodeMotionField(oneWay, "motion.trigger", "click")).toBe(oneWay);
    expect(updateNodeMotionField(oneWay, "motion.delay", "")).toBeNull();
    expect(updateNodeMotionField(oneWay, "motion.delay", "   ")).toBeNull();
    expect(editor.dispatch({ type: "delete-nodes", nodeIds: ["button"] }).ok).toBe(true);
    expect(isNodeMotionTriggerTargetMissing(editor.getSnapshot(), oneWay)).toBe(true);
    expect(editor.getSnapshot().nodes.cylinder).toHaveProperty("motion", oneWay);
    expect(editor.dispatch({ type: "set-node-motion", nodeId: "cylinder", motion: { ...oneWay, distance: 2.5 } }).ok).toBe(true);
    expect(createEditor({ snapshot: JSON.parse(JSON.stringify(editor.serialize())) }).getSnapshot().nodes.cylinder)
      .toHaveProperty("motion", { ...oneWay, distance: 2.5 });
    editor.dispose();
  });

  it("authors multiple motions and material transitions on one node with undo/redo, duplicate, validation, and .ek3d roundtrip", () => {
    const editor = createEditor();
    const payload = new Uint8Array([103, 108, 84, 70]);
    editor.dispatch({ type: "import-glb", objectId: "alarmBtn", name: "Alarm Button", asset: { id: "btn-asset", source: payload } });
    editor.dispatch({ type: "import-glb", objectId: "fan", name: "Fan", asset: { id: "fan-asset", source: payload } });

    const spin: NodeMotion = { kind: "continuous-spin", axis: "y", degreesPerSecond: 180, trigger: { kind: "scene-load" } };
    const colorAlert: NodeMotion = {
      kind: "material-transition",
      property: "color",
      color: "#ef4444",
      durationSeconds: 0.5,
      easing: "ease-out",
      trigger: { kind: "click", targetNodeId: "alarmBtn" }
    };
    const highlightAlert: NodeMotion = {
      kind: "material-transition",
      property: "highlight",
      color: "#f59e0b",
      emissiveIntensity: 1.5,
      durationSeconds: 0.4,
      easing: "ease-in-out",
      playback: { mode: "ping-pong", delaySeconds: 0, endBehavior: "hold" }
    };
    const fadeOut: NodeMotion = {
      kind: "material-transition",
      property: "opacity",
      opacity: 0.25,
      durationSeconds: 0.6,
      easing: "linear",
      playback: { mode: "once", delaySeconds: 0.1, endBehavior: "reset" }
    };

    // Single motion via set-node-motions normalizes to legacy node.motion for backwards compatibility.
    expect(editor.dispatch({ type: "set-node-motions", nodeId: "fan", motions: [spin] }).ok).toBe(true);
    expect(editor.getSnapshot().nodes.fan).toHaveProperty("motion", spin);
    expect(editor.getSnapshot().nodes.fan).not.toHaveProperty("motions");
    expect(getNodeMotions(editor.getSnapshot().nodes.fan)).toEqual([spin]);

    // Adding a second motion stores node.motions without node.motion; single undo restores single motion.
    expect(editor.dispatch({ type: "set-node-motions", nodeId: "fan", motions: [spin, colorAlert] }).ok).toBe(true);
    expect(editor.getSnapshot().nodes.fan).not.toHaveProperty("motion");
    expect(editor.getSnapshot().nodes.fan).toHaveProperty("motions", [spin, colorAlert]);
    expect(getNodeMotions(editor.getSnapshot().nodes.fan)).toEqual([spin, colorAlert]);
    expect(editor.undo().snapshot.nodes.fan).toHaveProperty("motion", spin);
    expect(editor.redo().snapshot.nodes.fan).toHaveProperty("motions", [spin, colorAlert]);

    // Adding highlight & opacity transitions and editing one independently preserves the others.
    expect(editor.dispatch({ type: "set-node-motions", nodeId: "fan", motions: [spin, colorAlert, highlightAlert, fadeOut] }).ok).toBe(true);
    const editedColor = updateNodeMotionField(colorAlert, "motion.color", "#22c55e")!;
    expect(editedColor).toEqual({ ...colorAlert, color: "#22c55e" });
    expect(updateNodeMotionField(highlightAlert, "motion.emissiveIntensity", "2.2")).toEqual({ ...highlightAlert, emissiveIntensity: 2.2 });
    expect(updateNodeMotionField(fadeOut, "motion.opacity", "0.5")).toEqual({ ...fadeOut, opacity: 0.5 });
    expect(updateNodeMotionField(fadeOut, "motion.opacity", "1.5")).toBeNull();
    expect(updateNodeMotionField(fadeOut, "motion.opacity", "-0.1")).toBeNull();
    expect(updateNodeMotionField(highlightAlert, "motion.emissiveIntensity", "-1")).toBeNull();
    expect(updateNodeMotionField(colorAlert, "motion.color", "not-a-color")).toBeNull();
    expect(updateNodeMotionField(colorAlert, "motion.materialProperty", "opacity")).toMatchObject({
      kind: "material-transition",
      property: "opacity",
      opacity: 0.35
    });

    // Validation rejects invalid material transition parameters and invalid snapshot shapes.
    const committed = editor.getSnapshot();
    expect(editor.dispatch({
      type: "set-node-motions",
      nodeId: "fan",
      motions: [{ ...colorAlert, color: "red" }]
    }).ok).toBe(false);
    expect(editor.dispatch({
      type: "set-node-motions",
      nodeId: "fan",
      motions: [{ ...fadeOut, opacity: 1.2 }]
    }).ok).toBe(false);
    expect(editor.dispatch({
      type: "set-node-motions",
      nodeId: "fan",
      motions: [{ ...highlightAlert, emissiveIntensity: -0.5 }]
    }).ok).toBe(false);
    expect(editor.dispatch({
      type: "set-node-motions",
      nodeId: "fan",
      motions: [
        { ...spin, id: "dup" },
        { ...colorAlert, id: "dup" }
      ]
    }).ok).toBe(false);
    expect(editor.getSnapshot()).toBe(committed);

    const bothMotionFields = JSON.parse(JSON.stringify(editor.serialize()));
    bothMotionFields.nodes.fan.motion = spin;
    expect(validateSceneSnapshot(bothMotionFields).ok).toBe(false);

    // Duplicating alarmBtn + fan together remaps trigger targets inside motions[].
    const duplicated = editor.dispatch({
      type: "duplicate-objects",
      objectIds: ["alarmBtn", "fan"],
      objectIdMap: { alarmBtn: "alarmBtn-copy", fan: "fan-copy" }
    });
    expect(duplicated.ok).toBe(true);
    expect(getNodeMotions(duplicated.snapshot.nodes["fan-copy"])[1]).toEqual({
      ...colorAlert,
      trigger: { kind: "click", targetNodeId: "alarmBtn-copy" }
    });
    editor.undo();

    // .ek3d export & reopen preserves all motions on the node.
    const exported = editor.exportProject();
    expect(exported.ok).toBe(true);
    const reopened = createEditor();
    expect(reopened.importProject(exported.packageBytes!).ok).toBe(true);
    expect(getNodeMotions(reopened.getSnapshot().nodes.fan)).toEqual([spin, colorAlert, highlightAlert, fadeOut]);

    // Removing motions one by one down to 1 normalizes to node.motion, and down to 0 clears both.
    expect(editor.dispatch({ type: "set-node-motions", nodeId: "fan", motions: [colorAlert] }).ok).toBe(true);
    expect(editor.getSnapshot().nodes.fan).toHaveProperty("motion", colorAlert);
    expect(editor.getSnapshot().nodes.fan).not.toHaveProperty("motions");
    expect(editor.dispatch({ type: "set-node-motions", nodeId: "fan", motions: [] }).ok).toBe(true);
    expect(editor.getSnapshot().nodes.fan).not.toHaveProperty("motion");
    expect(editor.getSnapshot().nodes.fan).not.toHaveProperty("motions");
    expect(editor.undo().snapshot.nodes.fan).toHaveProperty("motion", colorAlert);

    reopened.dispose();
    editor.dispose();
  });

  it("rotates a GLB door leaf to 90 degrees with easing in edit preview, holds until stopped, and restores base pose", async () => {
    const gltf = {
      asset: { version: "2.0" },
      scenes: [{ nodes: [0, 1] }],
      nodes: [
        { name: "DoorLeaf", translation: [0.5, 0, 0] },
        { name: "DoorFrame", translation: [0, 0, 0] }
      ]
    };
    const glb = encodeGlb(gltf);
    const manifest = createGlbImportManifest({ gltf: { parser: { json: gltf } } });
    const editor = createEditor();
    const reopened = createEditor();
    const { frames, mount, frame } = createMotionRuntimeHarness(glb, "/door.glb");
    try {
      editor.dispatch({
        type: "import-glb", objectId: "door", expandImportedTargets: true,
        asset: { id: "door-asset", source: glb, metadata: attachGlbImportManifestMetadata(undefined, manifest) }
      });
      const leafId = Object.values(editor.getSnapshot().nodes).find((node) => node.name === "DoorLeaf")!.id;
      const frameId = Object.values(editor.getSnapshot().nodes).find((node) => node.name === "DoorFrame")!.id;
      const motion: NodeMotion = { kind: "fixed-rotation", axis: "y", degrees: 90, durationSeconds: 2, easing: "ease-in-out" };
      editor.dispatch({ type: "set-node-motion", nodeId: leafId, motion });
      const runtime = mount(editor);
      runtime.pickNode(leafId);
      await runtime.project();
      const leaf = runtime.getNodeTarget(leafId)!;
      const frameObj = runtime.getNodeTarget(frameId)!;
      const baseQuat = leaf.quaternion.clone();
      const framePose = frameObj.matrix.clone();
      frame(100);
      expect(frames.size).toBe(0);

      const snapshot = editor.getSnapshot();
      const history = editor.getHistoryState();
      expect(runtime.startNodeMotionPreview?.(leafId)).toBe(true);
      frame(1000);
      expect(leaf.quaternion.equals(baseQuat)).toBe(true);

      // Quarter way (0.5s / 2s): ease-in-out progresses slower than linear (22.5 deg).
      frame(1500);
      const quarterDeg = leaf.quaternion.angleTo(baseQuat) * (180 / Math.PI);
      expect(quarterDeg).toBeGreaterThan(0);
      expect(quarterDeg).toBeLessThan(22.5);

      // Halfway (1s / 2s): ease-in-out is at 45 deg.
      frame(2000);
      expect(leaf.quaternion.angleTo(baseQuat) * (180 / Math.PI)).toBeCloseTo(45, 3);

      // Completed (2s / 2s): reaches 90 deg, holds, stops scheduling rAF while staying in playing preview state.
      frame(3000);
      expect(new Vector3(1, 0, 0).applyQuaternion(leaf.quaternion).z).toBeCloseTo(-1);
      expect(new Vector3(1, 0, 0).applyQuaternion(leaf.quaternion).x).toBeCloseTo(0);
      expect(frameObj.matrix).toEqual(framePose);
      expect(frames.size).toBe(0);
      expect(runtime.getNodeMotionPreviewState?.(leafId)).toBe("playing");
      expect(editor.dispatch({ type: "set-node-transform", nodeId: leafId, transform: { rotation: [0, 0.5, 0] } }).ok).toBe(false);
      expect(editor.dispatch({ type: "set-node-motion", nodeId: leafId, motion: null }).ok).toBe(false);

      // Exporting during preview still preserves the edit base pose and motion config.
      const exported = editor.exportProject();
      expect(exported.ok).toBe(true);
      expect(reopened.importProject(exported.packageBytes!).ok).toBe(true);
      expect(reopened.getSnapshot().nodes[leafId]).toMatchObject({ motion });
      expect(reopened.getSnapshot().nodes[leafId]).not.toHaveProperty("transform");
      expect(editor.getSnapshot()).toBe(snapshot);
      expect(editor.getHistoryState()).toEqual(history);

      // Stopping restores base pose cleanly.
      runtime.stopNodeMotionPreview?.();
      expect(leaf.quaternion.equals(baseQuat)).toBe(true);
      expect(runtime.getNodeMotionPreviewState?.(leafId)).toBe("ready");
      frame(3016);
      expect(frames.size).toBe(0);

      // Verify linear, ease-in, and ease-out curves at the midpoint (1s / 2s).
      for (const [easing, check] of [
        ["linear", (deg: number) => expect(deg).toBeCloseTo(45, 3)],
        ["ease-in", (deg: number) => { expect(deg).toBeGreaterThan(0); expect(deg).toBeLessThan(30); }],
        ["ease-out", (deg: number) => { expect(deg).toBeGreaterThan(60); expect(deg).toBeLessThan(90); }]
      ] as const) {
        expect(editor.dispatch({ type: "set-node-motion", nodeId: leafId, motion: { ...motion, easing } }).ok).toBe(true);
        await runtime.project();
        frame(4000);
        expect(runtime.startNodeMotionPreview?.(leafId)).toBe(true);
        frame(5000);
        frame(6000);
        check(leaf.quaternion.angleTo(baseQuat) * (180 / Math.PI));
        runtime.stopNodeMotionPreview?.();
        expect(leaf.quaternion.equals(baseQuat)).toBe(true);
        frame(6016);
      }
    } finally {
      editor.dispose();
      reopened.dispose();
    }
  });

  it("spins a GLB blade around its local axis and restores the base pose on preview exit", async () => {
    const gltf = {
      asset: { version: "2.0" },
      scenes: [{ nodes: [0, 1] }],
      nodes: [
        { name: "Blade", rotation: [0.7071067811865475, 0, 0, 0.7071067811865476] },
        { name: "Housing", translation: [3, 0, 0] }
      ]
    };
    const glb = encodeGlb(gltf);
    const manifest = createGlbImportManifest({ gltf: { parser: { json: gltf } } });
    const editor = createEditor();
    const reopened = createEditor();
    const { frames, mount, frame } = createMotionRuntimeHarness(glb, "/fan.glb");
    try {
      editor.dispatch({
        type: "import-glb", objectId: "fan", expandImportedTargets: true,
        asset: { id: "fan-asset", source: glb, metadata: attachGlbImportManifestMetadata(undefined, manifest) }
      });
      const bladeId = Object.values(editor.getSnapshot().nodes).find((node) => node.name === "Blade")!.id;
      const housingId = Object.values(editor.getSnapshot().nodes).find((node) => node.name === "Housing")!.id;
      const motion: NodeMotion = { kind: "continuous-spin", axis: "y", degreesPerSecond: 90 };
      editor.dispatch({ type: "set-node-motion", nodeId: bladeId, motion });
      editor.dispatch({ type: "select-node", nodeId: "fan" });
      const duplicated = editor.operations.duplicate();
      expect(duplicated.ok).toBe(true);
      const copiedBlade = Object.values(duplicated.snapshot.nodes).find((node) => node.kind === "imported" &&
        node.name === "Blade" && node.ownerObjectId !== "fan");
      expect(copiedBlade).toHaveProperty("motion", motion);
      editor.undo();
      const runtime = mount(editor);
      runtime.pickNode(bladeId);
      await runtime.project();
      const blade = runtime.getNodeTarget(bladeId)!;
      const housing = runtime.getNodeTarget(housingId)!;
      expect(housing, JSON.stringify(runtime.getProblems())).toBeDefined();
      const base = blade.quaternion.clone();
      const housingPose = housing.matrix.clone();
      expect(new Vector3(0, 1, 0).applyQuaternion(base).z).toBeCloseTo(1);
      frame(100);
      expect(frames.size).toBe(0);

      const snapshot = editor.getSnapshot();
      const history = editor.getHistoryState();
      expect(runtime.startNodeMotionPreview?.(bladeId)).toBe(true);
      frame(1000);
      expect(blade.quaternion.equals(base)).toBe(true);
      frame(2000);
      expect(new Vector3(1, 0, 0).applyQuaternion(blade.quaternion).y).toBeCloseTo(1);
      expect(housing.matrix).toEqual(housingPose);
      expect(editor.dispatch({ type: "set-node-transform", nodeId: bladeId, transform: { position: [1, 0, 0] } }).ok).toBe(false);
      expect(editor.dispatch({ type: "reparent-node", nodeId: bladeId, parentId: "fan", preserveWorldTransform: true }).error).toMatch(/^motion-preview-locked:/);
      expect(editor.dispatch({ type: "set-node-motion", nodeId: bladeId, motion: null }).ok).toBe(false);

      const exported = editor.exportProject();
      expect(exported.ok).toBe(true);
      expect(reopened.importProject(exported.packageBytes!).ok).toBe(true);
      expect(reopened.getSnapshot().nodes[bladeId]).toMatchObject({ motion });
      expect(reopened.getSnapshot().nodes[bladeId]).not.toHaveProperty("transform");
      expect(editor.getSnapshot()).toBe(snapshot);
      expect(editor.getHistoryState()).toEqual(history);

      frame(5000);
      expect(blade.quaternion.equals(base)).toBe(true);
      frame(6000);
      runtime.stopNodeMotionPreview?.();
      expect(blade.quaternion.equals(base)).toBe(true);
      frame(6016);
      expect(frames.size).toBe(0);
      expect(editor.getSnapshot()).toBe(snapshot);
      expect(editor.getHistoryState()).toEqual(history);

      editor.dispatch({ type: "set-node-transform", nodeId: bladeId, transform: { rotation: [0, 0, 0] } });
      await runtime.project();
      expect(runtime.startNodeMotionPreview?.(bladeId)).toBe(true);
      frame(7000);
      expect(blade.quaternion.w).toBe(1);
      frame(8000);
      expect(new Vector3(1, 0, 0).applyQuaternion(blade.quaternion).z).toBeCloseTo(-1);
      runtime.pickNode(housingId);
      expect(blade.quaternion.w).toBe(1);
      await runtime.project();
      expect(runtime.getNodeMotionPreviewState?.(bladeId)).toBe("ready");
      editor.dispose();
      expect(frames.size).toBe(0);

      const fresh = mount(reopened);
      await fresh.project();
      expect(fresh.startNodeMotionPreview?.(bladeId)).toBe(true);
      frame(9000);
      frame(10000);
      expect(new Vector3(1, 0, 0).applyQuaternion(fresh.getNodeTarget(bladeId)!.quaternion).y).toBeCloseTo(1);
      const reprojection = fresh.project();
      expect(new Vector3(1, 0, 0).applyQuaternion(fresh.getNodeTarget(bladeId)!.quaternion).x).toBeCloseTo(1);
      await reprojection;
      expect(fresh.startNodeMotionPreview?.(bladeId)).toBe(true);
      reopened.dispose();
      expect(frames.size).toBe(0);
    } finally {
      editor.dispose();
      reopened.dispose();
    }
  });

  it("translates a slider along its rotated parent axis with ease-in-out ping-pong and restores on exit", async () => {
    const gltf = {
      asset: { version: "2.0" },
      scenes: [{ nodes: [0, 2] }],
      nodes: [
        { name: "Rail", rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2], children: [1] },
        { name: "Carriage", translation: [1, 0, 0], rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2] },
        { name: "Frame", translation: [0, 0, 5] }
      ]
    };
    const glb = encodeGlb(gltf);
    const manifest = createGlbImportManifest({ gltf: { parser: { json: gltf } } });
    const editor = createEditor();
    const reopened = createEditor();
    const { frames, mount, frame } = createMotionRuntimeHarness(glb, "/slider.glb");
    try {
      editor.dispatch({
        type: "import-glb", objectId: "slider", expandImportedTargets: true,
        asset: { id: "slider-asset", source: glb, metadata: attachGlbImportManifestMetadata(undefined, manifest) }
      });
      const carriageId = Object.values(editor.getSnapshot().nodes).find((node) => node.name === "Carriage")!.id;
      const frameId = Object.values(editor.getSnapshot().nodes).find((node) => node.name === "Frame")!.id;
      const motion: NodeMotion = { kind: "ping-pong-translation", axis: "x", distance: 1, durationSeconds: 2 };
      editor.dispatch({ type: "set-node-motion", nodeId: carriageId, motion });
      const runtime = mount(editor);
      runtime.pickNode(carriageId);
      await runtime.project();
      const carriage = runtime.getNodeTarget(carriageId)!;
      const frameObj = runtime.getNodeTarget(frameId)!;
      const basePos = carriage.position.clone();
      const framePose = frameObj.matrix.clone();
      frame(100);
      expect(frames.size).toBe(0);

      const snapshot = editor.getSnapshot();
      const history = editor.getHistoryState();
      expect(runtime.startNodeMotionPreview?.(carriageId)).toBe(true);
      frame(1000);
      expect(carriage.position.equals(basePos)).toBe(true);
      expect(carriage.getWorldPosition(new Vector3()).z).toBeCloseTo(-1);

      frame(1500);
      const quarterOffset = carriage.position.x - basePos.x;
      expect(quarterOffset).toBeGreaterThan(0);
      expect(quarterOffset).toBeLessThan(0.25);

      frame(2000);
      expect(carriage.position.x).toBeCloseTo(1.5);

      frame(2500);
      const threeQuarterOffset = carriage.position.x - basePos.x;
      expect(threeQuarterOffset).toBeGreaterThan(0.75);
      expect(threeQuarterOffset).toBeLessThan(1);

      frame(3000);
      expect(carriage.position.x).toBeCloseTo(2);
      expect(carriage.position.y).toBeCloseTo(0);
      expect(carriage.position.z).toBeCloseTo(0);
      const endpointWorld = carriage.getWorldPosition(new Vector3());
      expect(endpointWorld.x).toBeCloseTo(0);
      expect(endpointWorld.y).toBeCloseTo(0);
      expect(endpointWorld.z).toBeCloseTo(-2);
      expect(frameObj.matrix).toEqual(framePose);

      // Camera navigation remains available while previewing, and edits stay locked.
      runtime.applyCameraView({
        id: "check",
        name: "Check",
        position: [4, 5, 6],
        target: [0, 0, 0],
        near: 0.1,
        far: 1000,
        projection: {
          kind: "perspective",
          fov: 50
        }
      });
      expect(runtime.captureCameraView().view.position).toEqual([4, 5, 6]);
      expect(runtime.getNodeMotionPreviewState?.(carriageId)).toBe("playing");
      expect(editor.dispatch({ type: "set-node-transform", nodeId: carriageId, transform: { position: [5, 0, 0] } }).ok).toBe(false);
      expect(editor.dispatch({ type: "set-node-motion", nodeId: carriageId, motion: null }).ok).toBe(false);

      const exported = editor.exportProject();
      expect(exported.ok).toBe(true);
      expect(reopened.importProject(exported.packageBytes!).ok).toBe(true);
      expect(reopened.getSnapshot().nodes[carriageId]).toMatchObject({ motion });
      expect(reopened.getSnapshot().nodes[carriageId]).not.toHaveProperty("transform");
      expect(editor.getSnapshot()).toBe(snapshot);
      expect(editor.getHistoryState()).toEqual(history);

      frame(5000);
      expect(carriage.position.x).toBeCloseTo(1);
      expect(carriage.getWorldPosition(new Vector3()).z).toBeCloseTo(-1);

      frame(7000);
      expect(carriage.position.x).toBeCloseTo(2);

      runtime.stopNodeMotionPreview?.();
      expect(carriage.position.equals(basePos)).toBe(true);
      expect(carriage.getWorldPosition(new Vector3()).z).toBeCloseTo(-1);
      frame(7016);
      expect(frames.size).toBe(0);

      // Re-preview starts from the base position again.
      expect(runtime.startNodeMotionPreview?.(carriageId)).toBe(true);
      frame(8000);
      expect(carriage.position.equals(basePos)).toBe(true);
      frame(9000);
      expect(carriage.position.x).toBeCloseTo(1.5);
      runtime.pickNode(frameId);
      expect(carriage.position.equals(basePos)).toBe(true);
      await runtime.project();
      expect(runtime.getNodeMotionPreviewState?.(carriageId)).toBe("ready");

      // Negative displacement moves in the opposite direction along the rotated parent axis.
      const railId = Object.values(editor.getSnapshot().nodes).find((node) => node.name === "Rail")!.id;
      expect(editor.dispatch({ type: "set-node-transform", nodeId: railId, transform: { rotation: [0, Math.PI, 0] } }).ok).toBe(true);
      runtime.pickNode(carriageId);
      await runtime.project();
      const reverseMotion: NodeMotion = { kind: "ping-pong-translation", axis: "x", distance: -1.5, durationSeconds: 2 };
      expect(editor.dispatch({ type: "set-node-motion", nodeId: carriageId, motion: reverseMotion }).ok).toBe(true);
      await runtime.project();
      expect(runtime.startNodeMotionPreview?.(carriageId)).toBe(true);
      frame(10000);
      expect(carriage.getWorldPosition(new Vector3()).x).toBeCloseTo(-1);
      frame(12000);
      expect(carriage.position.x).toBeCloseTo(-0.5);
      expect(carriage.getWorldPosition(new Vector3()).x).toBeCloseTo(0.5);
      expect(carriage.getWorldPosition(new Vector3()).z).toBeCloseTo(0);
      runtime.stopNodeMotionPreview?.();

      // GLB child with a transform override uses the overridden position as base pose.
      expect(editor.dispatch({ type: "set-node-transform", nodeId: carriageId, transform: { position: [3, 2, 0] } }).ok).toBe(true);
      await runtime.project();
      expect(runtime.startNodeMotionPreview?.(carriageId)).toBe(true);
      frame(12500);
      expect(carriage.position.toArray()).toEqual([3, 2, 0]);
      frame(14500);
      expect(carriage.position.x).toBeCloseTo(1.5);
      expect(carriage.position.y).toBeCloseTo(2);
      runtime.stopNodeMotionPreview?.();
      expect(carriage.position.toArray()).toEqual([3, 2, 0]);
      editor.dispose();
      expect(frames.size).toBe(0);

      const fresh = mount(reopened);
      await fresh.project();
      expect(fresh.startNodeMotionPreview?.(carriageId)).toBe(true);
      frame(13000);
      frame(15000);
      const freshCarriage = fresh.getNodeTarget(carriageId)!;
      expect(freshCarriage.position.x).toBeCloseTo(2);
      expect(freshCarriage.getWorldPosition(new Vector3()).z).toBeCloseTo(-2);
      reopened.dispose();
      expect(frames.size).toBe(0);
    } finally {
      editor.dispose();
      reopened.dispose();
    }
  });

  it("plays click-triggered door rotation in presentation mode, ignores camera drags, and restores base pose on exit", async () => {
    const gltf = {
      asset: { version: "2.0" },
      scenes: [{ nodes: [0, 2] }],
      nodes: [
        { name: "DoorLeaf", children: [1] },
        { name: "DoorPanelMesh" },
        { name: "DoorFrame", translation: [2, 0, 0] }
      ]
    };
    const glb = encodeGlb(gltf);
    const manifest = createGlbImportManifest({ gltf: { parser: { json: gltf } } });
    const editor = createEditor();
    const reopened = createEditor();
    const frames = new Map<number, FrameRequestCallback>();
    let handle = 0;
    const frame = (time: number) => {
      expect(frames.size).toBe(1);
      const pending = [...frames.values()][0];
      frames.clear();
      pending(time);
    };
    let mountedCanvas: HTMLCanvasElement | null = null;
    const mountInteractive = (host: Editor) => {
      const container = document.createElement("div");
      container.getBoundingClientRect = () => new DOMRect(0, 0, 240, 240);
      return host.mountRuntime({
        container,
        interactions: { camera: true, pointerSelection: true, marqueeSelection: true, selectionVisuals: true, viewportHelpers: true },
        resolver: new AssetResolverBridge(() => ({ uri: "/door.glb" })),
        loader: {
          load: async () => {
            const scene = (await new GLTFLoader().parseAsync(glb.buffer, "")).scene;
            const panelNode = scene.getObjectByName("DoorPanelMesh")!;
            const mesh = new Mesh(new BoxGeometry(1.5, 2, 0.2), new MeshBasicMaterial());
            mesh.name = panelNode.name;
            panelNode.parent!.add(mesh);
            panelNode.parent!.remove(panelNode);
            return scene;
          }
        },
        rendererFactory: (hostContainer) => {
          const canvas = hostContainer.ownerDocument.createElement("canvas");
          canvas.setPointerCapture = () => {};
          canvas.releasePointerCapture = () => {};
          mountedCanvas = canvas;
          return { domElement: canvas, setSize() {}, render() {}, dispose() {} };
        },
        scheduleFrame: (callback) => {
          frames.set(++handle, callback);
          return handle;
        },
        cancelFrame: (id) => { frames.delete(id); }
      });
    };
    try {
      editor.dispatch({
        type: "import-glb", objectId: "door", expandImportedTargets: true,
        asset: { id: "door-asset", source: glb, metadata: attachGlbImportManifestMetadata(undefined, manifest) }
      });
      const leafId = Object.values(editor.getSnapshot().nodes).find((node) => node.name === "DoorLeaf")!.id;
      const motion: NodeMotion = { kind: "fixed-rotation", axis: "y", degrees: 90, durationSeconds: 1, easing: "ease-in-out" };
      expect(editor.dispatch({ type: "set-node-motion", nodeId: leafId, motion }).ok).toBe(true);

      // Export .ek3d and reopen in a fresh editor before entering presentation mode.
      const exported = editor.exportProject();
      expect(exported.ok).toBe(true);
      expect(reopened.importProject(exported.packageBytes!).ok).toBe(true);

      const runtime = mountInteractive(reopened);
      await runtime.project();
      frame(100);
      expect(frames.size).toBe(0);

      const leaf = runtime.getNodeTarget(leafId)!;
      const baseQuat = leaf.quaternion.clone();
      const canvas = mountedCanvas!;
      const snapshotBefore = reopened.getSnapshot();
      const historyBefore = reopened.getHistoryState();

      // Enter presentation mode: stops preview eligibility, preserves snapshot/history, subscribes cleanly.
      const modeEvents: boolean[] = [];
      const unsubscribe = runtime.subscribePresentationMode?.(() => {
        modeEvents.push(Boolean(runtime.isPresentationMode?.()));
      });
      runtime.setPresentationMode?.(true);
      expect(runtime.isPresentationMode?.()).toBe(true);
      expect(modeEvents).toEqual([true]);
      expect(runtime.startNodeMotionPreview?.(leafId)).toBe(false);
      frame(200);
      expect(frames.size).toBe(0);

      // Camera drag across the door (even looping back to the start point) must NOT trigger door opening.
      canvas.dispatchEvent(new MouseEvent("pointerdown", { clientX: 120, clientY: 120, button: 0, bubbles: true }));
      canvas.dispatchEvent(new MouseEvent("pointermove", { clientX: 160, clientY: 120, button: 0, buttons: 1, bubbles: true }));
      canvas.dispatchEvent(new MouseEvent("pointerup", { clientX: 160, clientY: 120, button: 0, bubbles: true }));
      expect(frames.size).toBe(0);
      expect(leaf.quaternion.equals(baseQuat)).toBe(true);
      canvas.dispatchEvent(new MouseEvent("pointerdown", { clientX: 120, clientY: 120, button: 0, bubbles: true }));
      canvas.dispatchEvent(new MouseEvent("pointermove", { clientX: 150, clientY: 120, button: 0, buttons: 1, bubbles: true }));
      canvas.dispatchEvent(new MouseEvent("pointermove", { clientX: 120, clientY: 120, button: 0, buttons: 1, bubbles: true }));
      canvas.dispatchEvent(new MouseEvent("pointerup", { clientX: 120, clientY: 120, button: 0, bubbles: true }));
      expect(frames.size).toBe(0);
      expect(leaf.quaternion.equals(baseQuat)).toBe(true);

      // Clean click on the door panel mesh resolves ancestor DoorLeaf and starts opening without selecting it.
      canvas.dispatchEvent(new MouseEvent("pointerdown", { clientX: 120, clientY: 120, button: 0, bubbles: true }));
      canvas.dispatchEvent(new MouseEvent("pointerup", { clientX: 120, clientY: 120, button: 0, bubbles: true }));
      expect(reopened.getSnapshot()).toBe(snapshotBefore);
      expect(reopened.getHistoryState()).toEqual(historyBefore);
      expect(reopened.getSnapshot().selection.nodeId).toBeNull();

      // Door opens smoothly to 90 degrees and holds.
      frame(1000);
      expect(leaf.quaternion.equals(baseQuat)).toBe(true);
      frame(1500);
      expect(leaf.quaternion.angleTo(baseQuat) * (180 / Math.PI)).toBeCloseTo(45, 3);
      frame(2000);
      expect(new Vector3(1, 0, 0).applyQuaternion(leaf.quaternion).z).toBeCloseTo(-1);
      expect(frames.size).toBe(0);

      // Clicking again while held open keeps it open at 90 degrees without snapping back.
      expect(runtime.triggerPresentationClickFromPointer?.({ clientX: 120, clientY: 120 })).toBe(leafId);
      expect(new Vector3(1, 0, 0).applyQuaternion(leaf.quaternion).z).toBeCloseTo(-1);

      // Project export during presentation mode still saves edit base pose.
      const exportedDuringPresentation = reopened.exportProject();
      expect(exportedDuringPresentation.ok).toBe(true);
      const checkReopened = createEditor();
      expect(checkReopened.importProject(exportedDuringPresentation.packageBytes!).ok).toBe(true);
      expect(checkReopened.getSnapshot().nodes[leafId]).toMatchObject({ motion });
      expect(checkReopened.getSnapshot().nodes[leafId]).not.toHaveProperty("transform");
      checkReopened.dispose();

      // Exiting presentation mode restores edit base pose and stops all playback.
      runtime.setPresentationMode?.(false);
      expect(runtime.isPresentationMode?.()).toBe(false);
      expect(modeEvents).toEqual([true, false]);
      expect(leaf.quaternion.equals(baseQuat)).toBe(true);
      expect(reopened.getSnapshot()).toBe(snapshotBefore);
      expect(reopened.getHistoryState()).toEqual(historyBefore);
      frame(2100);
      expect(frames.size).toBe(0);
      unsubscribe?.();

      // Presentation-only hosts with pointerSelection disabled still trigger click-to-open in presentation mode.
      const viewerContainer = document.createElement("div");
      viewerContainer.getBoundingClientRect = () => new DOMRect(0, 0, 240, 240);
      let viewerCanvas: HTMLCanvasElement | null = null;
      const viewerRuntime = reopened.mountRuntime({
        container: viewerContainer,
        interactions: { camera: true, pointerSelection: false },
        resolver: new AssetResolverBridge(() => ({ uri: "/door.glb" })),
        loader: {
          load: async () => {
            const scene = (await new GLTFLoader().parseAsync(glb.buffer, "")).scene;
            const panelNode = scene.getObjectByName("DoorPanelMesh")!;
            const mesh = new Mesh(new BoxGeometry(1.5, 2, 0.2), new MeshBasicMaterial());
            mesh.name = panelNode.name;
            panelNode.parent!.add(mesh);
            panelNode.parent!.remove(panelNode);
            return scene;
          }
        },
        rendererFactory: (hostContainer) => {
          const domCanvas = hostContainer.ownerDocument.createElement("canvas");
          domCanvas.setPointerCapture = () => {};
          domCanvas.releasePointerCapture = () => {};
          viewerCanvas = domCanvas;
          return { domElement: domCanvas, setSize() {}, render() {}, dispose() {} };
        },
        scheduleFrame: (callback) => {
          frames.set(++handle, callback);
          return handle;
        },
        cancelFrame: (id) => { frames.delete(id); }
      });
      await viewerRuntime.project();
      frame(3000);
      viewerRuntime.setPresentationMode?.(true);
      frame(3100);
      const viewerLeaf = viewerRuntime.getNodeTarget(leafId)!;
      const viewerBase = viewerLeaf.quaternion.clone();
      viewerCanvas!.dispatchEvent(new MouseEvent("pointerdown", { clientX: 120, clientY: 120, button: 0, bubbles: true }));
      viewerCanvas!.dispatchEvent(new MouseEvent("pointerup", { clientX: 120, clientY: 120, button: 0, bubbles: true }));
      frame(4000);
      frame(5000);
      expect(new Vector3(1, 0, 0).applyQuaternion(viewerLeaf.quaternion).z).toBeCloseTo(-1);
      viewerRuntime.setPresentationMode?.(false);
      expect(viewerLeaf.quaternion.equals(viewerBase)).toBe(true);
      frame(5100);
      expect(frames.size).toBe(0);
    } finally {
      editor.dispose();
      reopened.dispose();
    }
  });

  it("translates a cylinder to its endpoint with easing and playback modes (once/loop/ping-pong, delay, endBehavior) and restores base pose on stop", async () => {
    const gltf = {
      asset: { version: "2.0" },
      scenes: [{ nodes: [0] }],
      nodes: [
        { name: "Rail", rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2], children: [1] },
        { name: "Slider", translation: [1, 0, 0] }
      ]
    };
    const glb = encodeGlb(gltf);
    const manifest = createGlbImportManifest({ gltf: { parser: { json: gltf } } });
    const editor = createEditor();
    const { frames, mount, frame } = createMotionRuntimeHarness(glb, "/cylinder.glb");
    try {
      editor.dispatch({
        type: "import-glb", objectId: "station", expandImportedTargets: true,
        asset: { id: "station-asset", source: glb, metadata: attachGlbImportManifestMetadata(undefined, manifest) }
      });
      const sliderId = Object.values(editor.getSnapshot().nodes).find((node) => node.name === "Slider")!.id;
      const runtime = mount(editor);
      runtime.pickNode(sliderId);
      await runtime.project();
      const slider = runtime.getNodeTarget(sliderId)!;
      const basePos = slider.position.clone();
      frame(100);

      // 1. One-way translation with signed distance, easing, default once+hold playback.
      const extend: NodeMotion = {
        kind: "one-way-translation",
        axis: "x",
        distance: 2,
        durationSeconds: 1,
        easing: "ease-in-out"
      };
      expect(editor.dispatch({ type: "set-node-motion", nodeId: sliderId, motion: extend }).ok).toBe(true);
      await runtime.project();
      frame(200);
      expect(runtime.startNodeMotionPreview?.(sliderId)).toBe(true);
      frame(1000);
      expect(slider.position.equals(basePos)).toBe(true);
      frame(1250);
      expect(slider.position.x - basePos.x).toBeGreaterThan(0);
      expect(slider.position.x - basePos.x).toBeLessThan(0.5);
      frame(1500);
      expect(slider.position.x).toBeCloseTo(2, 3);
      frame(2000);
      expect(slider.position.x).toBeCloseTo(3, 3);
      expect(slider.getWorldPosition(new Vector3()).z).toBeCloseTo(-3, 3);
      // Holds at endpoint without scheduling further rAF.
      expect(frames.size).toBe(0);
      expect(runtime.getNodeMotionPreviewState?.(sliderId)).toBe("playing");
      runtime.stopNodeMotionPreview?.();
      expect(slider.position.equals(basePos)).toBe(true);
      frame(2100);
      expect(frames.size).toBe(0);

      // 2. Negative signed distance with start delay and endBehavior: reset.
      const retractReset: NodeMotion = {
        kind: "one-way-translation",
        axis: "x",
        distance: -1.5,
        durationSeconds: 1,
        easing: "linear",
        playback: { mode: "once", delaySeconds: 0.5, endBehavior: "reset" }
      };
      expect(editor.dispatch({ type: "set-node-motion", nodeId: sliderId, motion: retractReset }).ok).toBe(true);
      await runtime.project();
      frame(3000);
      expect(runtime.startNodeMotionPreview?.(sliderId)).toBe(true);
      frame(4000);
      expect(slider.position.equals(basePos)).toBe(true);
      // Still in delay window (0.4s < 0.5s).
      frame(4400);
      expect(slider.position.equals(basePos)).toBe(true);
      // Halfway through active travel (0.5s delay + 0.5s travel = 1.0s).
      frame(5000);
      expect(slider.position.x).toBeCloseTo(basePos.x - 0.75, 3);
      // Completed (0.5s delay + 1.0s travel = 1.5s): resets to base position and stops rAF.
      frame(5500);
      expect(slider.position.equals(basePos)).toBe(true);
      expect(frames.size).toBe(0);
      runtime.stopNodeMotionPreview?.();
      frame(5600);

      // 3. Same slider in loop playback replays from start after reaching duration.
      const loopMotion: NodeMotion = {
        kind: "one-way-translation",
        axis: "x",
        distance: 2,
        durationSeconds: 1,
        easing: "linear",
        playback: { mode: "loop", delaySeconds: 0.2, endBehavior: "hold" }
      };
      expect(editor.dispatch({ type: "set-node-motion", nodeId: sliderId, motion: loopMotion }).ok).toBe(true);
      await runtime.project();
      frame(6000);
      expect(runtime.startNodeMotionPreview?.(sliderId)).toBe(true);
      frame(7000);
      frame(7100);
      expect(slider.position.equals(basePos)).toBe(true);
      // 0.2s delay + 0.75s = 0.95s -> progress 0.75 -> x = 1 + 1.5 = 2.5.
      frame(7950);
      expect(slider.position.x).toBeCloseTo(2.5, 3);
      // 0.2s delay + 1.25s = 1.45s -> second loop at 0.25 -> x = 1 + 0.5 = 1.5.
      frame(8450);
      expect(slider.position.x).toBeCloseTo(1.5, 3);
      expect(frames.size).toBe(1);
      runtime.stopNodeMotionPreview?.();
      expect(slider.position.equals(basePos)).toBe(true);
      frame(8500);

      // 4. Same slider in ping-pong playback moves to endpoint and smoothly returns to start.
      const pingPongMotion: NodeMotion = {
        kind: "one-way-translation",
        axis: "x",
        distance: 2,
        durationSeconds: 1,
        easing: "linear",
        playback: { mode: "ping-pong", delaySeconds: 0, endBehavior: "hold" }
      };
      expect(editor.dispatch({ type: "set-node-motion", nodeId: sliderId, motion: pingPongMotion }).ok).toBe(true);
      await runtime.project();
      frame(9000);
      expect(runtime.startNodeMotionPreview?.(sliderId)).toBe(true);
      frame(10000);
      expect(slider.position.x).toBeCloseTo(1, 3);
      frame(11000);
      expect(slider.position.x).toBeCloseTo(3, 3);
      frame(11500);
      expect(slider.position.x).toBeCloseTo(2, 3);
      frame(12000);
      expect(slider.position.x).toBeCloseTo(1, 3);
      expect(frames.size).toBe(1);
      runtime.stopNodeMotionPreview?.();
      expect(slider.position.equals(basePos)).toBe(true);
      frame(12100);
      expect(frames.size).toBe(0);
    } finally {
      editor.dispose();
    }
  });

  it("supports scene-load auto-start and separate click trigger target (button -> cylinder) in presentation mode", async () => {
    const gltf = {
      asset: { version: "2.0" },
      scenes: [{ nodes: [0, 2, 3] }],
      nodes: [
        { name: "StartButton", translation: [-1.5, 0, 0], children: [1] },
        { name: "ButtonCapMesh" },
        { name: "Cylinder", translation: [1.5, 0, 0] },
        { name: "AutoSlider", translation: [0, 1.5, 0] }
      ]
    };
    const glb = encodeGlb(gltf);
    const manifest = createGlbImportManifest({ gltf: { parser: { json: gltf } } });
    const editor = createEditor();
    const reopened = createEditor();
    const frames = new Map<number, FrameRequestCallback>();
    let handle = 0;
    const frame = (time: number) => {
      expect(frames.size).toBe(1);
      const pending = [...frames.values()][0];
      frames.clear();
      pending(time);
    };
    let mountedCanvas: HTMLCanvasElement | null = null;
    const mountInteractive = (host: Editor) => {
      const container = document.createElement("div");
      container.getBoundingClientRect = () => new DOMRect(0, 0, 240, 240);
      return host.mountRuntime({
        container,
        interactions: { camera: true, pointerSelection: true, viewportHelpers: true },
        resolver: new AssetResolverBridge(() => ({ uri: "/station.glb" })),
        loader: {
          load: async () => {
            const scene = (await new GLTFLoader().parseAsync(glb.buffer, "")).scene;
            for (const name of ["ButtonCapMesh", "Cylinder", "AutoSlider"]) {
              const target = scene.getObjectByName(name)!;
              const mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
              mesh.name = target.name;
              mesh.position.copy(target.position);
              target.parent!.add(mesh);
              target.parent!.remove(target);
            }
            return scene;
          }
        },
        rendererFactory: (hostContainer) => {
          const canvas = hostContainer.ownerDocument.createElement("canvas");
          canvas.setPointerCapture = () => {};
          canvas.releasePointerCapture = () => {};
          mountedCanvas = canvas;
          return { domElement: canvas, setSize() {}, render() {}, dispose() {} };
        },
        scheduleFrame: (callback) => {
          frames.set(++handle, callback);
          return handle;
        },
        cancelFrame: (id) => { frames.delete(id); }
      });
    };
    try {
      editor.dispatch({
        type: "import-glb", objectId: "station", expandImportedTargets: true,
        asset: { id: "station-asset", source: glb, metadata: attachGlbImportManifestMetadata(undefined, manifest) }
      });
      const nodes = Object.values(editor.getSnapshot().nodes);
      const buttonId = nodes.find((node) => node.name === "StartButton")!.id;
      const cylinderId = nodes.find((node) => node.name === "Cylinder")!.id;
      const sliderId = nodes.find((node) => node.name === "AutoSlider")!.id;

      // Cylinder is triggered by clicking StartButton, with once+reset so it can also replay on next click.
      const cylinderMotion: NodeMotion = {
        kind: "one-way-translation",
        axis: "y",
        distance: 2,
        durationSeconds: 1,
        easing: "linear",
        playback: { mode: "once", delaySeconds: 0, endBehavior: "reset" },
        trigger: { kind: "click", targetNodeId: buttonId }
      };
      // AutoSlider starts automatically upon entering presentation mode and loops.
      const sliderMotion: NodeMotion = {
        kind: "one-way-translation",
        axis: "x",
        distance: 2,
        durationSeconds: 1,
        easing: "linear",
        playback: { mode: "loop", delaySeconds: 0, endBehavior: "hold" },
        trigger: { kind: "scene-load" }
      };
      expect(editor.dispatch({ type: "set-node-motion", nodeId: cylinderId, motion: cylinderMotion }).ok).toBe(true);
      expect(editor.dispatch({ type: "set-node-motion", nodeId: sliderId, motion: sliderMotion }).ok).toBe(true);

      const exported = editor.exportProject();
      expect(exported.ok).toBe(true);
      expect(reopened.importProject(exported.packageBytes!).ok).toBe(true);

      const runtime = mountInteractive(reopened);
      await runtime.project();
      frame(100);

      const buttonObj = runtime.getNodeTarget(buttonId)!;
      const cylinderObj = runtime.getNodeTarget(cylinderId)!;
      const sliderObj = runtime.getNodeTarget(sliderId)!;
      const cylinderBase = cylinderObj.position.clone();
      const sliderBase = sliderObj.position.clone();
      const canvas = mountedCanvas!;

      const projectClientPoint = (worldPos: Vector3) => {
        const ndc = worldPos.clone().project(runtime.camera);
        return {
          clientX: ((ndc.x + 1) / 2) * 240,
          clientY: ((1 - ndc.y) / 2) * 240
        };
      };
      const buttonPoint = projectClientPoint(buttonObj.getWorldPosition(new Vector3()));
      const cylinderPoint = projectClientPoint(cylinderObj.getWorldPosition(new Vector3()));

      // Entering presentation mode auto-starts AutoSlider (scene-load), while Cylinder waits for StartButton click.
      runtime.setPresentationMode?.(true);
      frame(1000);
      expect(sliderObj.position.equals(sliderBase)).toBe(true);
      expect(cylinderObj.position.equals(cylinderBase)).toBe(true);
      frame(1500);
      expect(sliderObj.position.x).toBeCloseTo(sliderBase.x + 1, 3);
      expect(cylinderObj.position.equals(cylinderBase)).toBe(true);

      // Clicking Cylinder directly must NOT trigger Cylinder because its trigger target is StartButton.
      canvas.dispatchEvent(new MouseEvent("pointerdown", { ...cylinderPoint, button: 0, bubbles: true }));
      canvas.dispatchEvent(new MouseEvent("pointerup", { ...cylinderPoint, button: 0, bubbles: true }));
      frame(1750);
      expect(cylinderObj.position.equals(cylinderBase)).toBe(true);

      // Clicking StartButton (hitting child ButtonCapMesh) triggers Cylinder!
      canvas.dispatchEvent(new MouseEvent("pointerdown", { ...buttonPoint, button: 0, bubbles: true }));
      canvas.dispatchEvent(new MouseEvent("pointerup", { ...buttonPoint, button: 0, bubbles: true }));
      frame(2000);
      expect(cylinderObj.position.equals(cylinderBase)).toBe(true);
      frame(2500);
      expect(cylinderObj.position.y).toBeCloseTo(cylinderBase.y + 1, 3);
      // At 3000ms, Cylinder finishes and resets (endBehavior: reset), while AutoSlider keeps looping!
      frame(3000);
      expect(cylinderObj.position.equals(cylinderBase)).toBe(true);
      expect(frames.size).toBe(1);

      // Clicking StartButton again replays Cylinder after once+reset finished.
      expect(runtime.triggerPresentationClickFromPointer?.(buttonPoint)).toBe(cylinderId);
      frame(3500);
      frame(4000);
      expect(cylinderObj.position.y).toBeCloseTo(cylinderBase.y + 1, 3);

      // Exiting presentation mode restores both Cylinder and AutoSlider to their base poses.
      runtime.setPresentationMode?.(false);
      expect(cylinderObj.position.equals(cylinderBase)).toBe(true);
      expect(sliderObj.position.equals(sliderBase)).toBe(true);
      frame(4100);
      expect(frames.size).toBe(0);
    } finally {
      editor.dispose();
      reopened.dispose();
    }
  });

  it("previews material color, highlight, and opacity transitions independently without mutating shared materials and restores edit materials on stop", async () => {
    const gltf = {
      asset: { version: "2.0" },
      scenes: [{ nodes: [0, 1, 2] }],
      nodes: [
        { name: "Housing" },
        { name: "Sibling" },
        { name: "BasicPart" }
      ]
    };
    const glb = encodeGlb(gltf);
    const manifest = createGlbImportManifest({ gltf: { parser: { json: gltf } } });
    const editor = createEditor();
    const frames = new Map<number, FrameRequestCallback>();
    let handle = 0;
    const frame = (time: number) => {
      expect(frames.size).toBe(1);
      const pending = [...frames.values()][0];
      frames.clear();
      pending(time);
    };
    const sharedStandard = new MeshStandardMaterial({ color: "#ffffff", emissive: "#000000", emissiveIntensity: 1, opacity: 1, transparent: false });
    const basicMat = new MeshBasicMaterial({ color: "#ffffff" });
    try {
      editor.dispatch({
        type: "import-glb", objectId: "device", expandImportedTargets: true,
        asset: { id: "device-asset", source: glb, metadata: attachGlbImportManifestMetadata(undefined, manifest) }
      });
      const nodes = Object.values(editor.getSnapshot().nodes);
      const housingId = nodes.find((node) => node.name === "Housing")!.id;
      const siblingId = nodes.find((node) => node.name === "Sibling")!.id;
      const basicId = nodes.find((node) => node.name === "BasicPart")!.id;

      const runtime = editor.mountRuntime({
        container: document.createElement("div"),
        resolver: new AssetResolverBridge(() => ({ uri: "/device.glb" })),
        loader: {
          load: async () => {
            const scene = (await new GLTFLoader().parseAsync(glb.buffer, "")).scene;
            for (const [name, mat] of [["Housing", sharedStandard], ["Sibling", sharedStandard], ["BasicPart", basicMat]] as const) {
              const target = scene.getObjectByName(name)!;
              const mesh = new Mesh(new BoxGeometry(1, 1, 1), mat);
              mesh.name = target.name;
              target.parent!.add(mesh);
              target.parent!.remove(target);
            }
            return scene;
          }
        },
        rendererFactory: (container) => ({
          domElement: container.ownerDocument.createElement("canvas"),
          setSize() {}, render() {}, dispose() {}
        }),
        scheduleFrame: (callback) => {
          frames.set(++handle, callback);
          return handle;
        },
        cancelFrame: (id) => { frames.delete(id); }
      });

      const motions: NodeMotion[] = [
        { kind: "material-transition", property: "color", color: "#ff0000", durationSeconds: 1, easing: "linear" },
        { kind: "material-transition", property: "highlight", color: "#00ff00", emissiveIntensity: 2, durationSeconds: 1, easing: "linear" },
        { kind: "material-transition", property: "opacity", opacity: 0.2, durationSeconds: 1, easing: "linear" }
      ];
      expect(editor.dispatch({ type: "set-node-motions", nodeId: housingId, motions }).ok).toBe(true);
      expect(editor.dispatch({
        type: "set-node-motion",
        nodeId: basicId,
        motion: { kind: "material-transition", property: "highlight", color: "#ff9900", emissiveIntensity: 1, durationSeconds: 1, easing: "linear" }
      }).ok).toBe(true);
      runtime.pickNode(housingId);
      await runtime.project();
      frame(100);

      const housingMesh = runtime.getNodeTarget(housingId) as Mesh;
      const siblingMesh = runtime.getNodeTarget(siblingId) as Mesh;
      expect(housingMesh.material).toBe(sharedStandard);
      expect(siblingMesh.material).toBe(sharedStandard);
      // MeshBasicMaterial does not support emissive highlight transitions.
      expect(runtime.getNodeMotionPreviewState?.(basicId, 0)).toBe("material-unsupported");

      // 1. Preview color transition (index 0) independently.
      expect(runtime.startNodeMotionPreview?.(housingId, 0)).toBe(true);
      expect(runtime.getNodeMotionPreviewState?.(housingId, 0)).toBe("playing");
      expect(runtime.getActiveNodeMotionPreview?.()).toEqual({ nodeId: housingId, motionIndex: 0 });
      frame(1000);
      frame(1500);
      const midColorMat = housingMesh.material as MeshStandardMaterial;
      expect(midColorMat).not.toBe(sharedStandard);
      expect(midColorMat.color.r).toBeCloseTo(1, 3);
      expect(midColorMat.color.g).toBeCloseTo(0.5, 2);
      expect(midColorMat.color.b).toBeCloseTo(0.5, 2);
      // Sibling sharing the same original material is untouched.
      expect((siblingMesh.material as MeshStandardMaterial).color.getHex()).toBe(0xffffff);
      frame(2000);
      expect((housingMesh.material as MeshStandardMaterial).color.getHex()).toBe(0xff0000);
      expect(frames.size).toBe(0);
      runtime.stopNodeMotionPreview?.();
      expect(housingMesh.material).toBe(sharedStandard);
      expect(sharedStandard.color.getHex()).toBe(0xffffff);
      frame(2100);

      // 2. Preview highlight transition (index 1) independently.
      expect(runtime.startNodeMotionPreview?.(housingId, 1)).toBe(true);
      frame(3000);
      frame(3500);
      const midHighlightMat = housingMesh.material as MeshStandardMaterial;
      expect(midHighlightMat.emissive.g).toBeCloseTo(0.5, 2);
      expect(midHighlightMat.emissiveIntensity).toBeCloseTo(1.5, 2);
      frame(4000);
      expect((housingMesh.material as MeshStandardMaterial).emissive.getHex()).toBe(0x00ff00);
      expect((housingMesh.material as MeshStandardMaterial).emissiveIntensity).toBeCloseTo(2, 3);
      runtime.stopNodeMotionPreview?.();
      expect(housingMesh.material).toBe(sharedStandard);
      expect(sharedStandard.emissive.getHex()).toBe(0x000000);
      expect(sharedStandard.emissiveIntensity).toBe(1);
      frame(4100);

      // 3. Preview opacity transition (index 2) independently and restore transparent=false on stop.
      expect(runtime.startNodeMotionPreview?.(housingId, 2)).toBe(true);
      frame(5000);
      frame(5500);
      const midOpacityMat = housingMesh.material as MeshStandardMaterial;
      expect(midOpacityMat.opacity).toBeCloseTo(0.6, 3);
      expect(midOpacityMat.transparent).toBe(true);
      frame(6000);
      expect((housingMesh.material as MeshStandardMaterial).opacity).toBeCloseTo(0.2, 3);
      runtime.stopNodeMotionPreview?.();
      expect(housingMesh.material).toBe(sharedStandard);
      expect(sharedStandard.opacity).toBe(1);
      expect(sharedStandard.transparent).toBe(false);
      frame(6100);
      expect(frames.size).toBe(0);
    } finally {
      sharedStandard.dispose();
      basicMat.dispose();
      editor.dispose();
    }
  });

  it("plays fan blade spin and color change in parallel alongside another node's motion in presentation mode", async () => {
    const gltf = {
      asset: { version: "2.0" },
      scenes: [{ nodes: [0, 1, 2] }],
      nodes: [
        { name: "Blade" },
        { name: "AlarmButton", translation: [-2, 0, 0] },
        { name: "Indicator", translation: [2, 0, 0] }
      ]
    };
    const glb = encodeGlb(gltf);
    const manifest = createGlbImportManifest({ gltf: { parser: { json: gltf } } });
    const editor = createEditor();
    const frames = new Map<number, FrameRequestCallback>();
    let handle = 0;
    const frame = (time: number) => {
      expect(frames.size).toBe(1);
      const pending = [...frames.values()][0];
      frames.clear();
      pending(time);
    };
    try {
      editor.dispatch({
        type: "import-glb", objectId: "fan-unit", expandImportedTargets: true,
        asset: { id: "fan-unit-asset", source: glb, metadata: attachGlbImportManifestMetadata(undefined, manifest) }
      });
      const nodes = Object.values(editor.getSnapshot().nodes);
      const bladeId = nodes.find((node) => node.name === "Blade")!.id;
      const alarmBtnId = nodes.find((node) => node.name === "AlarmButton")!.id;
      const indicatorId = nodes.find((node) => node.name === "Indicator")!.id;

      // Blade spins on scene-load AND changes color on AlarmButton click; Indicator slides on scene-load.
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: bladeId,
        motions: [
          { kind: "continuous-spin", axis: "y", degreesPerSecond: 180, trigger: { kind: "scene-load" } },
          { kind: "material-transition", property: "color", color: "#ef4444", durationSeconds: 1, easing: "linear", trigger: { kind: "click", targetNodeId: alarmBtnId } }
        ]
      }).ok).toBe(true);
      expect(editor.dispatch({
        type: "set-node-motion",
        nodeId: indicatorId,
        motion: { kind: "one-way-translation", axis: "y", distance: 1, durationSeconds: 1, easing: "linear", trigger: { kind: "scene-load" } }
      }).ok).toBe(true);

      const bladeBaseMat = new MeshStandardMaterial({ color: "#ffffff" });
      const indicatorBaseMat = new MeshStandardMaterial({ color: "#cccccc" });
      const runtime = editor.mountRuntime({
        container: document.createElement("div"),
        resolver: new AssetResolverBridge(() => ({ uri: "/fan-unit.glb" })),
        loader: {
          load: async () => {
            const scene = (await new GLTFLoader().parseAsync(glb.buffer, "")).scene;
            for (const [name, mat] of [["Blade", bladeBaseMat], ["AlarmButton", new MeshStandardMaterial()], ["Indicator", indicatorBaseMat]] as const) {
              const target = scene.getObjectByName(name)!;
              const mesh = new Mesh(new BoxGeometry(1, 1, 1), mat);
              mesh.name = target.name;
              mesh.position.copy(target.position);
              target.parent!.add(mesh);
              target.parent!.remove(target);
            }
            return scene;
          }
        },
        rendererFactory: (container) => ({
          domElement: container.ownerDocument.createElement("canvas"),
          setSize() {}, render() {}, dispose() {}
        }),
        scheduleFrame: (callback) => {
          frames.set(++handle, callback);
          return handle;
        },
        cancelFrame: (id) => { frames.delete(id); }
      });
      await runtime.project();
      frame(100);

      const blade = runtime.getNodeTarget(bladeId) as Mesh;
      const indicator = runtime.getNodeTarget(indicatorId) as Mesh;
      const bladeBaseQuat = blade.quaternion.clone();
      const indicatorBasePos = indicator.position.clone();

      // Enter presentation mode: Blade spins and Indicator translates simultaneously.
      runtime.setPresentationMode?.(true);
      frame(1000);
      frame(1250); // 0.25s: blade at 45 deg, indicator at +0.25 Y
      expect(blade.quaternion.angleTo(bladeBaseQuat) * (180 / Math.PI)).toBeCloseTo(45, 2);
      expect(indicator.position.y).toBeCloseTo(indicatorBasePos.y + 0.25, 3);
      expect((blade.material as MeshStandardMaterial).color.getHex()).toBe(0xffffff);

      // Trigger color transition on Blade while it is spinning!
      expect(runtime.triggerPresentationNode?.(bladeId, 1)).toBe(true);
      frame(1500); // Blade at 90 deg, indicator at +0.5 Y, color starts (progress 0)
      expect(blade.quaternion.angleTo(bladeBaseQuat) * (180 / Math.PI)).toBeCloseTo(90, 2);
      expect(indicator.position.y).toBeCloseTo(indicatorBasePos.y + 0.5, 3);

      frame(2000); // Blade at 180 deg, indicator finished at +1 Y, color halfway to #ef4444
      const expectedMid = new Color("#ffffff").lerp(new Color("#ef4444"), 0.5);
      expect(blade.quaternion.angleTo(bladeBaseQuat) * (180 / Math.PI)).toBeCloseTo(180, 2);
      expect(indicator.position.y).toBeCloseTo(indicatorBasePos.y + 1, 3);
      expect((blade.material as MeshStandardMaterial).color.r).toBeCloseTo(expectedMid.r, 2);
      expect((blade.material as MeshStandardMaterial).color.g).toBeCloseTo(expectedMid.g, 2);
      expect((blade.material as MeshStandardMaterial).color.b).toBeCloseTo(expectedMid.b, 2);

      frame(2500); // Color finished at #ef4444 while blade keeps spinning!
      expect((blade.material as MeshStandardMaterial).color.getHex()).toBe(0xef4444);
      expect(blade.quaternion.angleTo(bladeBaseQuat) * (180 / Math.PI)).toBeCloseTo(90, 2); // 270 deg -> 90 deg shortest angle
      expect(frames.size).toBe(1); // continuous-spin keeps running

      // Exiting presentation mode restores blade rotation, blade material, and indicator position.
      runtime.setPresentationMode?.(false);
      expect(blade.quaternion.equals(bladeBaseQuat)).toBe(true);
      expect(blade.material).toBe(bladeBaseMat);
      expect(indicator.position.equals(indicatorBasePos)).toBe(true);
      frame(2600);
      expect(frames.size).toBe(0);
      bladeBaseMat.dispose();
      indicatorBaseMat.dispose();
    } finally {
      editor.dispose();
    }
  });

  it("hands off same-property rotation smoothly when closing a door mid-open and cancels the interrupted motion", async () => {
    const gltf = {
      asset: { version: "2.0" },
      scenes: [{ nodes: [0, 1, 2] }],
      nodes: [
        { name: "DoorLeaf" },
        { name: "OpenButton", translation: [-2, 0, 0] },
        { name: "CloseButton", translation: [2, 0, 0] }
      ]
    };
    const glb = encodeGlb(gltf);
    const manifest = createGlbImportManifest({ gltf: { parser: { json: gltf } } });
    const editor = createEditor();
    const frames = new Map<number, FrameRequestCallback>();
    let handle = 0;
    const frame = (time: number) => {
      expect(frames.size).toBe(1);
      const pending = [...frames.values()][0];
      frames.clear();
      pending(time);
    };
    try {
      editor.dispatch({
        type: "import-glb", objectId: "door", expandImportedTargets: true,
        asset: { id: "door-asset", source: glb, metadata: attachGlbImportManifestMetadata(undefined, manifest) }
      });
      const nodes = Object.values(editor.getSnapshot().nodes);
      const leafId = nodes.find((node) => node.name === "DoorLeaf")!.id;
      const openBtnId = nodes.find((node) => node.name === "OpenButton")!.id;
      const closeBtnId = nodes.find((node) => node.name === "CloseButton")!.id;

      // Two rotation motions on DoorLeaf: Open (+90°) and Close (0°), plus two color motions to test material handoff.
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: leafId,
        motions: [
          { id: "open", kind: "fixed-rotation", axis: "y", degrees: 90, durationSeconds: 1, easing: "linear", trigger: { kind: "click", targetNodeId: openBtnId } },
          { id: "close", kind: "fixed-rotation", axis: "y", degrees: 0, durationSeconds: 1, easing: "linear", trigger: { kind: "click", targetNodeId: closeBtnId } },
          { id: "red", kind: "material-transition", property: "color", color: "#ff0000", durationSeconds: 1, easing: "linear" },
          { id: "blue", kind: "material-transition", property: "color", color: "#0000ff", durationSeconds: 1, easing: "linear" }
        ]
      }).ok).toBe(true);

      const leafMat = new MeshStandardMaterial({ color: "#ffffff" });
      const runtime = editor.mountRuntime({
        container: document.createElement("div"),
        resolver: new AssetResolverBridge(() => ({ uri: "/door.glb" })),
        loader: {
          load: async () => {
            const scene = (await new GLTFLoader().parseAsync(glb.buffer, "")).scene;
            for (const name of ["DoorLeaf", "OpenButton", "CloseButton"]) {
              const target = scene.getObjectByName(name)!;
              const mesh = new Mesh(new BoxGeometry(1, 1, 1), name === "DoorLeaf" ? leafMat : new MeshStandardMaterial());
              mesh.name = target.name;
              mesh.position.copy(target.position);
              target.parent!.add(mesh);
              target.parent!.remove(target);
            }
            return scene;
          }
        },
        rendererFactory: (container) => ({
          domElement: container.ownerDocument.createElement("canvas"),
          setSize() {}, render() {}, dispose() {}
        }),
        scheduleFrame: (callback) => {
          frames.set(++handle, callback);
          return handle;
        },
        cancelFrame: (id) => { frames.delete(id); }
      });
      await runtime.project();
      frame(100);

      const leaf = runtime.getNodeTarget(leafId) as Mesh;
      const baseQuat = leaf.quaternion.clone();
      const angleDeg = () => leaf.quaternion.angleTo(baseQuat) * (180 / Math.PI);

      runtime.setPresentationMode?.(true);
      frame(200);

      // Start opening the door (+90° over 1s).
      expect(runtime.triggerPresentationNode?.(leafId, "open")).toBe(true);
      frame(1000);
      expect(angleDeg()).toBeCloseTo(0, 3);
      frame(1250); // Door has opened to +22.5°.
      expect(angleDeg()).toBeCloseTo(22.5, 2);

      // Trigger Close mid-open! Door must reverse smoothly from +22.5° to 0° and cancel Open completely.
      expect(runtime.triggerPresentationNode?.(leafId, "close")).toBe(true);
      frame(1300); // First frame of Close starts at +22.5° without snapping.
      expect(angleDeg()).toBeCloseTo(22.5, 2);
      frame(1800); // Halfway through Close (0.5s): +11.25°, NOT continuing toward +90°.
      expect(angleDeg()).toBeCloseTo(11.25, 2);
      frame(2300); // End of Close (1.0s): back at 0° (exact base pose) and stops scheduling frames.
      expect(angleDeg()).toBeCloseTo(0, 3);
      expect(leaf.quaternion.equals(baseQuat)).toBe(true);
      expect(frames.size).toBe(0);

      // Re-opening after close works cleanly from 0° to +90°.
      expect(runtime.triggerPresentationNode?.(leafId, "open")).toBe(true);
      frame(3000);
      frame(4000);
      expect(angleDeg()).toBeCloseTo(90, 2);
      expect(frames.size).toBe(0);

      // Same-property material color handoff: halfway to red (#ff8080), hand off to blue (#0000ff).
      expect(runtime.triggerPresentationNode?.(leafId, "red")).toBe(true);
      frame(5000);
      frame(5500); // rgb(1, 0.5, 0.5)
      const handoffStart = (leaf.material as MeshStandardMaterial).color.clone();
      expect(handoffStart.r).toBeCloseTo(1, 2);
      expect(handoffStart.g).toBeCloseTo(0.5, 2);
      expect(runtime.triggerPresentationNode?.(leafId, "blue")).toBe(true);
      frame(5600); // Starts smoothly at handoffStart without snapping back to white.
      expect((leaf.material as MeshStandardMaterial).color.r).toBeCloseTo(handoffStart.r, 2);
      expect((leaf.material as MeshStandardMaterial).color.g).toBeCloseTo(handoffStart.g, 2);
      frame(6100); // Halfway between handoffStart and blue (#0000ff).
      expect((leaf.material as MeshStandardMaterial).color.r).toBeCloseTo(handoffStart.r * 0.5, 2);
      expect((leaf.material as MeshStandardMaterial).color.g).toBeCloseTo(handoffStart.g * 0.5, 2);
      expect((leaf.material as MeshStandardMaterial).color.b).toBeCloseTo((handoffStart.b + 1) * 0.5, 2);
      frame(6600);
      expect((leaf.material as MeshStandardMaterial).color.getHex()).toBe(0x0000ff);
      expect(frames.size).toBe(0);

      runtime.setPresentationMode?.(false);
      expect(leaf.quaternion.equals(baseQuat)).toBe(true);
      expect(leaf.material).toBe(leafMat);
      leafMat.dispose();
    } finally {
      editor.dispose();
    }
  });

  it("enforces camera material-motion rejection, idempotent active re-trigger, ping-pong base return, and real-time data color priority", async () => {
    const gltf = {
      asset: { version: "2.0" },
      scenes: [{ nodes: [0, 2] }],
      cameras: [{ name: "Cam", type: "perspective", perspective: { aspectRatio: 1, yfov: 0.7, znear: 0.1, zfar: 100 } }],
      nodes: [
        { name: "Panel", children: [1] },
        { name: "PanelMesh" },
        { name: "CamNode", camera: 0 }
      ]
    };
    const glb = encodeGlb(gltf);
    const manifest = createGlbImportManifest({ gltf: { parser: { json: gltf } } });
    const editor = createEditor();
    const frames = new Map<number, FrameRequestCallback>();
    let handle = 0;
    const frame = (time: number) => {
      expect(frames.size).toBe(1);
      const pending = [...frames.values()][0];
      frames.clear();
      pending(time);
    };
    const panelMat = new MeshStandardMaterial({ color: "#ffffff" });
    try {
      editor.dispatch({
        type: "import-glb", objectId: "unit", expandImportedTargets: true,
        asset: { id: "unit-asset", source: glb, metadata: attachGlbImportManifestMetadata(undefined, manifest) }
      });
      const nodes = Object.values(editor.getSnapshot().nodes);
      const panelId = nodes.find((node) => node.name === "Panel")!.id;
      const camId = nodes.find((node) => node.kind === "imported" && node.source?.kind === "camera")!.id;

      // Imported camera node rejects material-transition via Core command and snapshot validation.
      const colorMotion: NodeMotion = { kind: "material-transition", property: "color", color: "#ef4444", durationSeconds: 1, easing: "linear" };
      expect(editor.dispatch({ type: "set-node-motion", nodeId: camId, motion: colorMotion }).ok).toBe(false);
      const invalidCameraSnap = JSON.parse(JSON.stringify(editor.serialize()));
      invalidCameraSnap.nodes[camId].motion = colorMotion;
      expect(validateSceneSnapshot(invalidCameraSnap).ok).toBe(false);

      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: panelId,
        motions: [
          { id: "open", kind: "fixed-rotation", axis: "y", degrees: 90, durationSeconds: 1, easing: "linear" },
          { id: "swing", kind: "fixed-rotation", axis: "y", degrees: 60, durationSeconds: 1, easing: "linear", playback: { mode: "ping-pong", delaySeconds: 0, endBehavior: "hold" } },
          { id: "alert", kind: "material-transition", property: "color", color: "#ef4444", durationSeconds: 1, easing: "linear" }
        ]
      }).ok).toBe(true);

      const runtime = editor.mountRuntime({
        container: document.createElement("div"),
        resolver: new AssetResolverBridge(() => ({ uri: "/unit.glb" })),
        loader: {
          load: async () => {
            const scene = (await new GLTFLoader().parseAsync(glb.buffer, "")).scene;
            const target = scene.getObjectByName("PanelMesh")!;
            const mesh = new Mesh(new BoxGeometry(1, 1, 1), panelMat);
            mesh.name = target.name;
            target.parent!.add(mesh);
            target.parent!.remove(target);
            return scene;
          }
        },
        rendererFactory: (container) => ({
          domElement: container.ownerDocument.createElement("canvas"),
          setSize() {}, render() {}, dispose() {}
        }),
        scheduleFrame: (callback) => {
          frames.set(++handle, callback);
          return handle;
        },
        cancelFrame: (id) => { frames.delete(id); }
      });
      await runtime.project();
      frame(100);

      const panel = runtime.getNodeTarget(panelId)!;
      const panelMesh = panel.getObjectByName("PanelMesh") as Mesh;
      const baseQuat = panel.quaternion.clone();
      const angleDeg = () => panel.quaternion.angleTo(baseQuat) * (180 / Math.PI);

      runtime.setPresentationMode?.(true);
      frame(200);

      // Re-triggering the same active motion does not restart its timer mid-flight.
      expect(runtime.triggerPresentationNode?.(panelId, "open")).toBe(true);
      frame(1000);
      frame(1500);
      expect(angleDeg()).toBeCloseTo(45, 2);
      expect(runtime.triggerPresentationNode?.(panelId, "open")).toBe(true);
      frame(2000);
      expect(angleDeg()).toBeCloseTo(90, 2);
      expect(frames.size).toBe(0);

      // Taking over with ping-pong returns to base (0°) on the return leg rather than locking to 90°.
      expect(runtime.triggerPresentationNode?.(panelId, "swing")).toBe(true);
      frame(3000);
      expect(angleDeg()).toBeCloseTo(90, 2);
      frame(4000); // End of first leg: target 60°
      expect(angleDeg()).toBeCloseTo(60, 2);
      frame(5000); // End of return leg: back to base 0°
      expect(angleDeg()).toBeCloseTo(0, 2);

      // Real-time data color holds control over material.color (ADR 0002) and cleans up cleanly.
      runtime.setDataColors?.([{ objectNodeId: "unit", color: "#00ff00" }]);
      frame(5100);
      expect((panelMesh.material as MeshStandardMaterial).color.getHex()).toBe(0x00ff00);
      expect(runtime.triggerPresentationNode?.(panelId, "alert")).toBe(false);
      expect((panelMesh.material as MeshStandardMaterial).color.getHex()).toBe(0x00ff00);

      runtime.setDataColors?.([]);
      runtime.setPresentationMode?.(false);
      expect(panelMesh.material).toBe(panelMat);
      expect(panel.quaternion.equals(baseQuat)).toBe(true);
    } finally {
      panelMat.dispose();
      editor.dispose();
    }
  });

  it("commits, validates, roundtrips, and rejects inapplicable nodes for scale motions", () => {
    const gltf = {
      asset: { version: "2.0" },
      scenes: [{ nodes: [0, 1] }],
      nodes: [
        { name: "Marker" },
        { name: "SceneCam", camera: 0 }
      ],
      cameras: [{ type: "perspective", perspective: { yfov: 0.7, znear: 0.1 } }]
    };
    const glb = encodeGlb(gltf);
    const manifest = createGlbImportManifest({ gltf: { parser: { json: gltf } } });
    const editor = createEditor();
    try {
      editor.dispatch({
        type: "import-glb",
        objectId: "poi",
        expandImportedTargets: true,
        asset: { id: "poi-asset", source: glb, metadata: attachGlbImportManifestMetadata(undefined, manifest) }
      });
      const nodes = Object.values(editor.getSnapshot().nodes);
      const markerId = nodes.find((node) => node.name === "Marker")!.id;
      const camId = nodes.find((node) => node.kind === "imported" && node.source?.kind === "camera")!.id;

      expect(NODE_MOTION_SCALE_ORIGINS).toEqual(["center", "bottom", "top", "pivot"]);
      expect(NODE_MOTION_EASINGS).toContain("ease-out-back");
      expect(NODE_MOTION_EASINGS).toContain("ease-out-elastic");
      expect(supportsNodeScaleMotion(editor.getSnapshot().nodes[markerId])).toBe(true);
      expect(supportsNodeScaleMotion(editor.getSnapshot().nodes.poi)).toBe(true);
      expect(supportsNodeScaleMotion(editor.getSnapshot().nodes[camId])).toBe(false);

      const popIn: ScaleMotion = {
        ...DEFAULT_SCALE_MOTION,
        fromScale: 0,
        toScale: 1,
        origin: "bottom",
        durationSeconds: 0.6,
        easing: "ease-out-elastic",
        playback: { mode: "once", delaySeconds: 0.1, endBehavior: "hold" },
        trigger: { kind: "scene-load" }
      };
      const pulse: ScaleMotion = {
        kind: "scale",
        fromScale: 1,
        toScale: 1.25,
        origin: "center",
        durationSeconds: 0.8,
        easing: "ease-out-back",
        playback: { mode: "ping-pong", delaySeconds: 0, endBehavior: "hold" },
        trigger: { kind: "click" }
      };
      const alertColor: NodeMotion = {
        kind: "material-transition",
        property: "color",
        color: "#ef4444",
        durationSeconds: 0.5,
        easing: "linear"
      };
      expect(getNodeMotionPropertyChannel(popIn)).toBe("scale");

      expect(editor.dispatch({ type: "set-node-motion", nodeId: markerId, motion: popIn }).ok).toBe(true);
      expect(editor.getSnapshot().nodes[markerId]).toHaveProperty("motion", popIn);

      // Update to multi-motion (scale + color) and verify undo/redo.
      expect(editor.dispatch({ type: "set-node-motions", nodeId: markerId, motions: [pulse, alertColor] }).ok).toBe(true);
      expect(getNodeMotions(editor.getSnapshot().nodes[markerId])).toEqual([pulse, alertColor]);
      expect(editor.undo().snapshot.nodes[markerId]).toHaveProperty("motion", popIn);
      expect(getNodeMotions(editor.redo().snapshot.nodes[markerId])).toEqual([pulse, alertColor]);

      // Rejects invalid scale factors, origins, durations, and imported camera targets.
      const committed = editor.getSnapshot();
      for (const invalid of [
        { ...popIn, fromScale: -0.1 },
        { ...popIn, toScale: -1 },
        { ...popIn, fromScale: Number.NaN },
        { ...popIn, toScale: Number.POSITIVE_INFINITY },
        { ...popIn, durationSeconds: 0 },
        { ...popIn, origin: "left" as unknown as ScaleMotion["origin"] }
      ]) {
        expect(editor.dispatch({ type: "set-node-motion", nodeId: markerId, motion: invalid }).ok).toBe(false);
      }
      expect(editor.dispatch({ type: "set-node-motion", nodeId: camId, motion: popIn }).ok).toBe(false);
      const invalidCameraSnap = JSON.parse(JSON.stringify(editor.serialize()));
      invalidCameraSnap.nodes[camId].motion = popIn;
      expect(validateSceneSnapshot(invalidCameraSnap).ok).toBe(false);
      expect(editor.getSnapshot()).toBe(committed);

      // Export & import .ek3d roundtrip preserves scale + color motions cleanly.
      const exported = editor.exportProject();
      expect(exported.ok).toBe(true);
      const reopened = createEditor();
      expect(reopened.importProject(exported.packageBytes!).ok).toBe(true);
      expect(getNodeMotions(reopened.getSnapshot().nodes[markerId])).toEqual([pulse, alertColor]);
      reopened.dispose();
    } finally {
      editor.dispose();
    }
  });

  it("previews elastic scale from bottom, top, center, and pivot origins and restores base transform on stop", async () => {
    const gltf = {
      asset: { version: "2.0" },
      scenes: [{ nodes: [0, 2] }],
      nodes: [
        { name: "Marker", translation: [0, 2, 0], children: [1] },
        { name: "MarkerBox" },
        { name: "OffCenterHost", children: [3] },
        { name: "OffsetBox", translation: [0, 3, 0] }
      ]
    };
    const glb = encodeGlb(gltf);
    const manifest = createGlbImportManifest({ gltf: { parser: { json: gltf } } });
    const editor = createEditor();
    const frames = new Map<number, FrameRequestCallback>();
    let handle = 0;
    const frame = (time: number) => {
      expect(frames.size).toBe(1);
      const pending = [...frames.values()][0];
      frames.clear();
      pending(time);
    };
    try {
      editor.dispatch({
        type: "import-glb",
        objectId: "markers",
        expandImportedTargets: true,
        asset: { id: "markers-asset", source: glb, metadata: attachGlbImportManifestMetadata(undefined, manifest) }
      });
      const nodes = Object.values(editor.getSnapshot().nodes);
      const markerId = nodes.find((node) => node.name === "Marker")!.id;
      const offCenterId = nodes.find((node) => node.name === "OffCenterHost")!.id;

      const runtime = editor.mountRuntime({
        container: document.createElement("div"),
        resolver: new AssetResolverBridge(() => ({ uri: "/markers.glb" })),
        loader: {
          load: async () => {
            const scene = (await new GLTFLoader().parseAsync(glb.buffer, "")).scene;
            for (const name of ["MarkerBox", "OffsetBox"]) {
              const target = scene.getObjectByName(name)!;
              const mesh = new Mesh(new BoxGeometry(1, 2, 1), new MeshStandardMaterial());
              mesh.name = target.name;
              mesh.position.copy(target.position);
              target.parent!.add(mesh);
              target.parent!.remove(target);
            }
            return scene;
          }
        },
        rendererFactory: (container) => ({
          domElement: container.ownerDocument.createElement("canvas"),
          setSize() {}, render() {}, dispose() {}
        }),
        scheduleFrame: (callback) => {
          frames.set(++handle, callback);
          return handle;
        },
        cancelFrame: (id) => { frames.delete(id); }
      });

      // 1. Elastic pop-in from bottom origin: scale 0 -> elastic overshoot (>1) -> 1 while bottom stays pinned at Y=1.
      expect(editor.dispatch({
        type: "set-node-motion",
        nodeId: markerId,
        motion: { kind: "scale", fromScale: 0, toScale: 1, origin: "bottom", durationSeconds: 1, easing: "ease-out-elastic" }
      }).ok).toBe(true);
      runtime.pickNode(markerId);
      await runtime.project();
      frame(100);

      const marker = runtime.getNodeTarget(markerId)!;
      const basePos = marker.position.clone();
      const baseScale = marker.scale.clone();

      expect(runtime.startNodeMotionPreview?.(markerId)).toBe(true);
      frame(1000); // t=0: collapsed at bottom (Y=1)
      expect(marker.scale.x).toBeCloseTo(0, 4);
      expect(marker.position.y).toBeCloseTo(1, 4);

      frame(1150); // t=0.15s: elastic overshoot above 1.0, bottom stays pinned at Y=1
      expect(marker.scale.y).toBeGreaterThan(1.3);
      expect(marker.position.y - marker.scale.y).toBeCloseTo(1, 3);

      frame(1300); // t=0.30s: elastic rebound below 1.0, bottom still pinned at Y=1
      expect(marker.scale.y).toBeLessThan(1);
      expect(marker.position.y - marker.scale.y).toBeCloseTo(1, 3);

      frame(2000); // t=1.0s: settles at scale 1, position (0,2,0)
      expect(marker.scale.y).toBeCloseTo(1, 4);
      expect(marker.position.y).toBeCloseTo(2, 4);
      expect(frames.size).toBe(0);

      runtime.stopNodeMotionPreview?.();
      expect(marker.scale.equals(baseScale)).toBe(true);
      expect(marker.position.equals(basePos)).toBe(true);
      frame(2100);

      // 2. Ease-out-back enlarge from top origin: top stays pinned at Y=3 and Stop mid-flight restores base transform.
      expect(editor.dispatch({
        type: "set-node-motion",
        nodeId: markerId,
        motion: { kind: "scale", fromScale: 1, toScale: 1.5, origin: "top", durationSeconds: 1, easing: "ease-out-back" }
      }).ok).toBe(true);
      await runtime.project();
      frame(2200);
      const markerTop = runtime.getNodeTarget(markerId)!;
      expect(runtime.startNodeMotionPreview?.(markerId)).toBe(true);
      frame(3000);
      frame(3500); // t=0.5s: ease-out-back overshoots target 1.5, top stays pinned at Y=3
      expect(markerTop.scale.y).toBeGreaterThan(1.52);
      expect(markerTop.position.y + markerTop.scale.y).toBeCloseTo(3, 3);
      runtime.stopNodeMotionPreview?.();
      expect(markerTop.scale.equals(baseScale)).toBe(true);
      expect(markerTop.position.equals(basePos)).toBe(true);
      frame(3600);

      // 3. Center vs pivot origin on OffCenterHost (child mesh centered at local Y=3).
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: offCenterId,
        motions: [
          { kind: "scale", fromScale: 1, toScale: 2, origin: "center", durationSeconds: 1, easing: "linear" },
          { kind: "scale", fromScale: 1, toScale: 2, origin: "pivot", durationSeconds: 1, easing: "linear" }
        ]
      }).ok).toBe(true);
      runtime.pickNode(offCenterId);
      await runtime.project();
      frame(3700);
      const hostObj = runtime.getNodeTarget(offCenterId)!;
      expect(runtime.startNodeMotionPreview?.(offCenterId, 0)).toBe(true);
      frame(4000);
      frame(5000); // center origin at scale 2 shifts host Y by (1 - 2) * 3 = -3 so child center stays at Y=3
      expect(hostObj.scale.y).toBeCloseTo(2, 4);
      expect(hostObj.position.y).toBeCloseTo(-3, 3);
      runtime.stopNodeMotionPreview?.();
      expect(hostObj.position.y).toBeCloseTo(0, 4);
      expect(hostObj.scale.y).toBeCloseTo(1, 4);
      frame(5100);

      expect(runtime.startNodeMotionPreview?.(offCenterId, 1)).toBe(true);
      frame(6000);
      frame(7000); // pivot origin leaves host position at 0
      expect(hostObj.scale.y).toBeCloseTo(2, 4);
      expect(hostObj.position.y).toBeCloseTo(0, 4);
      runtime.stopNodeMotionPreview?.();
      expect(hostObj.scale.y).toBeCloseTo(1, 4);
    } finally {
      editor.dispose();
    }
  });

  it("plays scale pop-in and loop in presentation mode in parallel with color, supports scale handoff, and restores on exit", async () => {
    const gltf = {
      asset: { version: "2.0" },
      scenes: [{ nodes: [0, 1, 2] }],
      nodes: [
        { name: "Beacon", translation: [0, 1, 0] },
        { name: "PopMarker", translation: [2, 1, 0] },
        { name: "TriggerBtn", translation: [-2, 0, 0] }
      ]
    };
    const glb = encodeGlb(gltf);
    const manifest = createGlbImportManifest({ gltf: { parser: { json: gltf } } });
    const author = createEditor();
    const reopened = createEditor();
    const frames = new Map<number, FrameRequestCallback>();
    let handle = 0;
    const frame = (time: number) => {
      expect(frames.size).toBe(1);
      const pending = [...frames.values()][0];
      frames.clear();
      pending(time);
    };
    const beaconMat = new MeshStandardMaterial({ color: "#ffffff" });
    try {
      author.dispatch({
        type: "import-glb",
        objectId: "markers",
        expandImportedTargets: true,
        asset: { id: "markers-asset", source: glb, metadata: attachGlbImportManifestMetadata(undefined, manifest) }
      });
      const nodes = Object.values(author.getSnapshot().nodes);
      const beaconId = nodes.find((node) => node.name === "Beacon")!.id;
      const popMarkerId = nodes.find((node) => node.name === "PopMarker")!.id;
      const triggerBtnId = nodes.find((node) => node.name === "TriggerBtn")!.id;

      // Beacon: ping-pong looping scale (scene-load) + color transition (click TriggerBtn) in parallel.
      expect(author.dispatch({
        type: "set-node-motions",
        nodeId: beaconId,
        motions: [
          {
            id: "pulse",
            kind: "scale",
            fromScale: 1,
            toScale: 1.4,
            origin: "bottom",
            durationSeconds: 1,
            easing: "linear",
            playback: { mode: "ping-pong", delaySeconds: 0, endBehavior: "hold" },
            trigger: { kind: "scene-load" }
          },
          {
            id: "alarm",
            kind: "material-transition",
            property: "color",
            color: "#ef4444",
            durationSeconds: 1,
            easing: "linear",
            trigger: { kind: "click", targetNodeId: triggerBtnId }
          }
        ]
      }).ok).toBe(true);

      // PopMarker: single elastic pop-in (click TriggerBtn) + shrink handoff motion.
      expect(author.dispatch({
        type: "set-node-motions",
        nodeId: popMarkerId,
        motions: [
          {
            id: "pop-in",
            kind: "scale",
            fromScale: 0,
            toScale: 1,
            origin: "bottom",
            durationSeconds: 1,
            easing: "linear",
            playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" },
            trigger: { kind: "click", targetNodeId: triggerBtnId }
          },
          {
            id: "shrink",
            kind: "scale",
            fromScale: 1,
            toScale: 0.2,
            origin: "bottom",
            durationSeconds: 1,
            easing: "linear",
            playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" }
          }
        ]
      }).ok).toBe(true);

      const exported = author.exportProject();
      expect(exported.ok).toBe(true);
      expect(reopened.importProject(exported.packageBytes!).ok).toBe(true);

      const runtime = reopened.mountRuntime({
        container: document.createElement("div"),
        resolver: new AssetResolverBridge(() => ({ uri: "/markers.glb" })),
        loader: {
          load: async () => {
            const scene = (await new GLTFLoader().parseAsync(glb.buffer, "")).scene;
            for (const [name, mat] of [["Beacon", beaconMat], ["PopMarker", new MeshStandardMaterial()], ["TriggerBtn", new MeshStandardMaterial()]] as const) {
              const target = scene.getObjectByName(name)!;
              const mesh = new Mesh(new BoxGeometry(1, 2, 1), mat);
              mesh.name = target.name;
              mesh.position.copy(target.position);
              target.parent!.add(mesh);
              target.parent!.remove(target);
            }
            return scene;
          }
        },
        rendererFactory: (container) => ({
          domElement: container.ownerDocument.createElement("canvas"),
          setSize() {}, render() {}, dispose() {}
        }),
        scheduleFrame: (callback) => {
          frames.set(++handle, callback);
          return handle;
        },
        cancelFrame: (id) => { frames.delete(id); }
      });
      await runtime.project();
      frame(100);

      const beacon = runtime.getNodeTarget(beaconId) as Mesh;
      const popMarker = runtime.getNodeTarget(popMarkerId) as Mesh;
      const beaconBasePos = beacon.position.clone();
      const beaconBaseScale = beacon.scale.clone();
      const popBasePos = popMarker.position.clone();
      const popBaseScale = popMarker.scale.clone();

      // Enter presentation mode: Beacon auto-starts ping-pong scale loop while PopMarker stays at base scale.
      runtime.setPresentationMode?.(true);
      frame(1000);
      frame(1500); // 0.5s: Beacon scale = 1.2, bottom pinned at Y=0 (1 - 1 = 0)
      expect(beacon.scale.y).toBeCloseTo(1.2, 3);
      expect(beacon.position.y - beacon.scale.y).toBeCloseTo(0, 3);
      expect(popMarker.scale.equals(popBaseScale)).toBe(true);

      // Trigger color alarm on Beacon AND pop-in on PopMarker simultaneously.
      expect(runtime.triggerPresentationNode?.(beaconId, "alarm")).toBe(true);
      expect(runtime.triggerPresentationNode?.(popMarkerId, "pop-in")).toBe(true);
      frame(2000); // Beacon at peak 1.4, color & pop-in start (t=0 -> popMarker at scale 0)
      expect(beacon.scale.y).toBeCloseTo(1.4, 3);
      expect(popMarker.scale.y).toBeCloseTo(0, 3);

      frame(2500); // Beacon returning to 1.2 AND halfway to #ef4444; PopMarker at 0.5
      expect(beacon.scale.y).toBeCloseTo(1.2, 3);
      const expectedMid = new Color("#ffffff").lerp(new Color("#ef4444"), 0.5);
      expect((beacon.material as MeshStandardMaterial).color.r).toBeCloseTo(expectedMid.r, 2);
      expect((beacon.material as MeshStandardMaterial).color.g).toBeCloseTo(expectedMid.g, 2);
      expect(popMarker.scale.y).toBeCloseTo(0.5, 3);

      // Same-channel scale handoff: trigger shrink (to 0.2) while PopMarker is at 0.5 -> smoothly interpolates 0.5 -> 0.2!
      expect(runtime.triggerPresentationNode?.(popMarkerId, "shrink")).toBe(true);
      frame(3000); // Beacon back at 1.0, color finished at #ef4444; shrink starts at 0.5 without snapping to 1.0
      expect(beacon.scale.y).toBeCloseTo(1.0, 3);
      expect((beacon.material as MeshStandardMaterial).color.getHex()).toBe(0xef4444);
      expect(popMarker.scale.y).toBeCloseTo(0.5, 3);

      frame(3500); // Halfway through shrink: 0.5 + (0.2 - 0.5) * 0.5 = 0.35; Beacon pulsing back up to 1.2
      expect(popMarker.scale.y).toBeCloseTo(0.35, 3);
      expect(beacon.scale.y).toBeCloseTo(1.2, 3);

      frame(4000); // Shrink finished at 0.2 and holds; Beacon keeps looping
      expect(popMarker.scale.y).toBeCloseTo(0.2, 3);
      expect(frames.size).toBe(1);

      // Exit presentation mode restores all scales, positions, and materials cleanly.
      runtime.setPresentationMode?.(false);
      expect(beacon.scale.equals(beaconBaseScale)).toBe(true);
      expect(beacon.position.equals(beaconBasePos)).toBe(true);
      expect(beacon.material).toBe(beaconMat);
      expect(popMarker.scale.equals(popBaseScale)).toBe(true);
      expect(popMarker.position.equals(popBasePos)).toBe(true);
      frame(4100);
      expect(frames.size).toBe(0);
    } finally {
      beaconMat.dispose();
      author.dispose();
      reopened.dispose();
    }
  });

  it("avoids position teleport on cross-origin scale handoff and respects fromScale after once+reset finishes", async () => {
    const gltf = {
      asset: { version: "2.0" },
      scenes: [{ nodes: [0] }],
      nodes: [{ name: "Marker", translation: [0, 2, 0] }]
    };
    const glb = encodeGlb(gltf);
    const manifest = createGlbImportManifest({ gltf: { parser: { json: gltf } } });
    const editor = createEditor();
    const frames = new Map<number, FrameRequestCallback>();
    let handle = 0;
    const frame = (time: number) => {
      expect(frames.size).toBe(1);
      const pending = [...frames.values()][0];
      frames.clear();
      pending(time);
    };
    try {
      editor.dispatch({
        type: "import-glb",
        objectId: "marker-obj",
        expandImportedTargets: true,
        asset: { id: "marker-asset", source: glb, metadata: attachGlbImportManifestMetadata(undefined, manifest) }
      });
      const markerId = Object.values(editor.getSnapshot().nodes).find((node) => node.name === "Marker")!.id;
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: markerId,
        motions: [
          {
            id: "pulse-reset",
            kind: "scale",
            fromScale: 1,
            toScale: 1.5,
            origin: "bottom",
            durationSeconds: 1,
            easing: "linear",
            playback: { mode: "once", delaySeconds: 0, endBehavior: "reset" }
          },
          {
            id: "pop-in",
            kind: "scale",
            fromScale: 0,
            toScale: 1,
            origin: "bottom",
            durationSeconds: 1,
            easing: "linear",
            playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" }
          },
          {
            id: "top-enlarge",
            kind: "scale",
            fromScale: 1,
            toScale: 2,
            origin: "top",
            durationSeconds: 1,
            easing: "linear",
            playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" }
          }
        ]
      }).ok).toBe(true);

      const runtime = editor.mountRuntime({
        container: document.createElement("div"),
        resolver: new AssetResolverBridge(() => ({ uri: "/marker.glb" })),
        loader: {
          load: async () => {
            const scene = (await new GLTFLoader().parseAsync(glb.buffer, "")).scene;
            const target = scene.getObjectByName("Marker")!;
            const mesh = new Mesh(new BoxGeometry(1, 2, 1), new MeshStandardMaterial());
            mesh.name = target.name;
            mesh.position.copy(target.position);
            target.parent!.add(mesh);
            target.parent!.remove(target);
            return scene;
          }
        },
        rendererFactory: (container) => ({
          domElement: container.ownerDocument.createElement("canvas"),
          setSize() {}, render() {}, dispose() {}
        }),
        scheduleFrame: (callback) => {
          frames.set(++handle, callback);
          return handle;
        },
        cancelFrame: (id) => { frames.delete(id); }
      });
      await runtime.project();
      frame(100);

      const marker = runtime.getNodeTarget(markerId)!;
      runtime.setPresentationMode?.(true);
      frame(200);

      // 1. Complete a once+reset scale motion, then trigger pop-in (0 -> 1): pop-in must start from its fromScale=0!
      expect(runtime.triggerPresentationNode?.(markerId, "pulse-reset")).toBe(true);
      frame(1000);
      frame(1500);
      expect(marker.scale.y).toBeCloseTo(1.25, 3);
      frame(2000); // Finished and reset to base scale 1, position Y=2
      expect(marker.scale.y).toBeCloseTo(1, 4);
      expect(marker.position.y).toBeCloseTo(2, 4);

      expect(runtime.triggerPresentationNode?.(markerId, "pop-in")).toBe(true);
      frame(3000); // Starts cleanly at fromScale = 0 (not 1!)
      expect(marker.scale.y).toBeCloseTo(0, 4);
      expect(marker.position.y).toBeCloseTo(1, 4);
      frame(3500); // Mid-flight: scale = 0.5, bottom origin offset -> position Y = 2 + (1 - 0.5)*(-1) = 1.5
      expect(marker.scale.y).toBeCloseTo(0.5, 4);
      expect(marker.position.y).toBeCloseTo(1.5, 4);

      // 2. Cross-origin handoff (bottom -> top) mid-flight: position at progress=0 must NOT teleport!
      const posBeforeHandoff = marker.position.y;
      expect(runtime.triggerPresentationNode?.(markerId, "top-enlarge")).toBe(true);
      frame(3600); // progress=0: stays at exact scale 0.5 and position Y=1.5
      expect(marker.scale.y).toBeCloseTo(0.5, 4);
      expect(marker.position.y).toBeCloseTo(posBeforeHandoff, 4);
      frame(4600); // progress=1: arrives at scale 2 with top origin pinned at Y=3 -> position Y = 2 + (1 - 2)*(+1) = 1
      expect(marker.scale.y).toBeCloseTo(2, 4);
      expect(marker.position.y).toBeCloseTo(1, 4);

      runtime.setPresentationMode?.(false);
    } finally {
      editor.dispose();
    }
  });
});

describe("device data motion authoring, evaluation, and diagnostics", () => {
  it("validates, persists, undoes, duplicates, and evaluates data-condition triggers and data-mapping motions", () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "sensor", name: "Sensor", asset: { id: "sensor-asset" } });
    editor.dispatch({ type: "import-glb", objectId: "valve", name: "Valve", asset: { id: "valve-asset" } });

    expect(NODE_MOTION_TRIGGER_KINDS).toContain("data-condition");
    expect(NODE_MOTION_DATA_OPERATORS).toEqual(["gt", "gte", "lt", "lte", "eq", "ne", "between"]);
    expect(NODE_MOTION_DATA_MAPPING_PROPERTIES).toEqual(["rotation", "position", "path-progress", "flow-speed", "flow-color"]);
    expect(DEFAULT_DATA_MAPPING_MOTION).toEqual({
      kind: "data-mapping",
      propertyKey: "",
      property: "rotation",
      axis: "y",
      inputMin: 0,
      inputMax: 100,
      outputMin: 0,
      outputMax: 90,
      clamp: true
    });

    const alarmTrigger: NodeMotionDataConditionTrigger = {
      kind: "data-condition",
      sourceNodeId: "sensor",
      propertyKey: "temperature",
      operator: "gt",
      value: 80
    };
    const alarmMotion: NodeMotion = {
      id: "temp-alarm",
      kind: "material-transition",
      property: "highlight",
      color: "#ef4444",
      emissiveIntensity: 1.5,
      durationSeconds: 0.4,
      easing: "ease-in-out",
      trigger: alarmTrigger
    };
    const valveMapping: DataMappingMotion = {
      id: "valve-angle",
      kind: "data-mapping",
      propertyKey: "opening",
      property: "rotation",
      axis: "y",
      inputMin: 0,
      inputMax: 100,
      outputMin: 0,
      outputMax: 90,
      clamp: true
    };
    const sliderMapping: DataMappingMotion = {
      id: "slider-pos",
      kind: "data-mapping",
      propertyKey: "stroke",
      property: "position",
      axis: "x",
      inputMin: 0,
      inputMax: 10,
      outputMin: -2,
      outputMax: 3,
      clamp: false
    };

    expect(getNodeMotionPropertyChannel(valveMapping)).toBe("rotation");
    expect(getNodeMotionPropertyChannel(sliderMapping)).toBe("position");

    // Evaluation math: 0-100% -> 0-90° gives 42% -> 37.8°
    expect(evaluateNodeMotionDataMapping(valveMapping, 42)).toBeCloseTo(37.8, 6);
    expect(evaluateNodeMotionDataMapping(valveMapping, 0)).toBeCloseTo(0, 6);
    expect(evaluateNodeMotionDataMapping(valveMapping, 100)).toBeCloseTo(90, 6);
    expect(evaluateNodeMotionDataMapping(valveMapping, 150)).toBeCloseTo(90, 6);
    expect(evaluateNodeMotionDataMapping(valveMapping, -10)).toBeCloseTo(0, 6);
    expect(evaluateNodeMotionDataMapping(sliderMapping, 12)).toBeCloseTo(4, 6);

    // Condition evaluation across operators
    expect(evaluateNodeMotionDataCondition(alarmTrigger, 79.9)).toBe(false);
    expect(evaluateNodeMotionDataCondition(alarmTrigger, 80)).toBe(false);
    expect(evaluateNodeMotionDataCondition(alarmTrigger, 80.1)).toBe(true);
    expect(evaluateNodeMotionDataCondition({ kind: "data-condition", propertyKey: "temperature", operator: "gte", value: 80 }, 80)).toBe(true);
    expect(evaluateNodeMotionDataCondition({ kind: "data-condition", propertyKey: "temperature", operator: "between", value: 60, max: 80 }, 70)).toBe(true);
    expect(evaluateNodeMotionDataCondition({ kind: "data-condition", propertyKey: "temperature", operator: "between", value: 60, max: 80 }, 85)).toBe(false);
    expect(evaluateNodeMotionDataCondition({ kind: "data-condition", propertyKey: "running", operator: "eq", value: true }, true)).toBe(true);
    expect(evaluateNodeMotionDataCondition({ kind: "data-condition", propertyKey: "mode", operator: "ne", value: "idle" }, "alarm")).toBe(true);

    // Commit, undo/redo, serialize/restore
    expect(editor.dispatch({ type: "set-node-motions", nodeId: "valve", motions: [valveMapping, alarmMotion] }).ok).toBe(true);
    expect(getNodeMotions(editor.getSnapshot().nodes.valve)).toEqual([valveMapping, alarmMotion]);
    expect(editor.undo().ok).toBe(true);
    expect(getNodeMotions(editor.getSnapshot().nodes.valve)).toEqual([]);
    expect(editor.redo().ok).toBe(true);
    expect(getNodeMotions(editor.getSnapshot().nodes.valve)).toEqual([valveMapping, alarmMotion]);

    // Invalid inputs rejected without mutating snapshot
    const committed = editor.getSnapshot();
    expect(editor.dispatch({ type: "set-node-motion", nodeId: "valve", motion: { ...valveMapping, inputMin: 50, inputMax: 50 } }).ok).toBe(false);
    expect(editor.dispatch({ type: "set-node-motion", nodeId: "valve", motion: { ...valveMapping, inputMax: Number.NaN } }).ok).toBe(false);
    expect(editor.dispatch({ type: "set-node-motion", nodeId: "valve", motion: { ...valveMapping, outputMax: Number.POSITIVE_INFINITY } }).ok).toBe(false);
    expect(editor.dispatch({
      type: "set-node-motion",
      nodeId: "valve",
      motion: { ...alarmMotion, trigger: { kind: "data-condition", propertyKey: "temperature", operator: "between", value: 90, max: 80 } }
    }).ok).toBe(false);
    expect(editor.dispatch({
      type: "set-node-motion",
      nodeId: "valve",
      motion: { ...alarmMotion, trigger: { kind: "data-condition", propertyKey: "temperature", operator: "gt", value: "hot" as unknown as number } }
    }).ok).toBe(false);
    expect(editor.getSnapshot()).toBe(committed);

    // Duplicate remaps sourceNodeId when both source and target are duplicated together
    const duplicated = editor.dispatch({
      type: "duplicate-objects",
      objectIds: ["sensor", "valve"],
      objectIdMap: { sensor: "sensor-copy", valve: "valve-copy" }
    });
    expect(duplicated.ok).toBe(true);
    expect(getNodeMotions(duplicated.snapshot.nodes["valve-copy"])[1]).toMatchObject({
      trigger: { kind: "data-condition", sourceNodeId: "sensor-copy", propertyKey: "temperature", operator: "gt", value: 80 }
    });

    // Serialize / restore preserves exact configuration
    const restored = createEditor({ snapshot: JSON.parse(JSON.stringify(editor.serialize())) });
    expect(validateSceneSnapshot(restored.getSnapshot()).ok).toBe(true);
    expect(getNodeMotions(restored.getSnapshot().nodes.valve)).toEqual([valveMapping, alarmMotion]);

    restored.dispose();
    editor.dispose();
  });

  it("triggers alarm motion on temperature rising edge, maps valve angle 42% -> 37.8° in real time, and protects mapped channels from demo triggers", async () => {
    const glb = encodeGlb({
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ name: "ValveHandle" }]
    });
    const frames = new Map<number, FrameRequestCallback>();
    let handle = 0;
    const frame = (time: number) => {
      const pending = [...frames.values()][0];
      expect(pending).toBeTypeOf("function");
      frames.clear();
      pending!(time);
    };

    let currentPayload: Record<string, unknown> = {
      items: [{ id: "valve-01", temp: 45, opening: 42, stroke: 25 }]
    };
    let responseStatus = 200;
    const executor: DataRequestExecutor = async (): Promise<DataResponseDescriptor> => ({
      status: responseStatus,
      body: JSON.stringify(currentPayload)
    });

    const editor = createEditor({ executor });
    try {
      const imported = await editor.importGlbAsset({
        objectId: "valve",
        name: "Valve",
        expandImportedTargets: true,
        asset: { id: "valve-glb", kind: "glb", label: "valve.glb", source: glb },
        loader: { load: async () => (await new GLTFLoader().parseAsync(glb.buffer, "")).scene }
      });
      expect(imported.ok).toBe(true);
      const handleId = Object.values(editor.getSnapshot().nodes).find((node) => node.name === "ValveHandle")!.id;

      // Configure data connection, query, and binding on owner object "valve"
      const connCmd = buildSaveDataConnectionCommand(editor.getSnapshot(), {
        id: "conn-plant",
        name: "Plant API",
        baseUrl: "https://plant.example.test",
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 5_000
      });
      expect(connCmd.ok).toBe(true);
      expect(editor.dispatch(connCmd.ok ? connCmd.command : { type: "select-node", nodeId: null }).ok).toBe(true);

      const queryCmd = buildSaveDataQueryCommand(editor.getSnapshot(), {
        id: "query-valve",
        connectionId: "conn-plant",
        name: "Valve Telemetry",
        path: "/api/valves",
        parameters: [],
        updatePolicy: createDefaultDataQueryUpdatePolicy(),
        mapping: {
          mode: "array",
          root: [{ kind: "key", key: "items" }],
          identity: { kind: "path", path: [{ kind: "key", key: "id" }], valueType: "string" },
          displayName: null,
          observedAt: null,
          sourceQuality: null,
          properties: [
            {
              key: "temperature",
              label: "Temperature",
              type: "number",
              nullable: false,
              unit: "°C",
              source: [{ kind: "key", key: "temp" }],
              transform: { kind: "raw" },
              range: null,
              allowed: null
            },
            {
              key: "opening",
              label: "Opening",
              type: "number",
              nullable: false,
              unit: "%",
              source: [{ kind: "key", key: "opening" }],
              transform: { kind: "raw" },
              range: null,
              allowed: null
            },
            {
              key: "stroke",
              label: "Stroke",
              type: "number",
              nullable: false,
              unit: "%",
              source: [{ kind: "key", key: "stroke" }],
              transform: { kind: "raw" },
              range: null,
              allowed: null
            }
          ]
        }
      });
      expect(queryCmd.ok).toBe(true);
      expect(editor.dispatch(queryCmd.ok ? queryCmd.command : { type: "select-node", nodeId: null }).ok).toBe(true);

      const bindingCmd = buildSaveDataObjectBindingCommand(editor.getSnapshot(), {
        objectNodeId: "valve",
        queryId: "query-valve",
        deviceId: "valve-01",
        enabled: true,
        details: [{ key: "temperature" }, { key: "opening" }]
      });
      expect(bindingCmd.ok).toBe(true);
      expect(editor.dispatch(bindingCmd.ok ? bindingCmd.command : { type: "select-node", nodeId: null }).ok).toBe(true);

      // Attach on ValveHandle (imported child of bound object "valve"):
      // 1) Real-time rotation mapping: 0-100% -> 0-90°
      // 2) Competing demo click fixed-rotation on rotation (must be blocked by real-time mapping per ADR 0002)
      // 3) Parallel click translation on position (must still work!)
      // 4) Temperature > 80 threshold trigger -> highlight red alarm (once + reset so re-crossing can be observed)
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: handleId,
        motions: [
          {
            id: "valve-rt-angle",
            kind: "data-mapping",
            propertyKey: "opening",
            property: "rotation",
            axis: "y",
            inputMin: 0,
            inputMax: 100,
            outputMin: 0,
            outputMax: 90,
            clamp: true
          },
          {
            id: "demo-rotate",
            kind: "fixed-rotation",
            axis: "y",
            degrees: 90,
            durationSeconds: 0.5,
            easing: "linear",
            trigger: { kind: "click" }
          },
          {
            id: "demo-lift",
            kind: "one-way-translation",
            axis: "y",
            distance: 1,
            durationSeconds: 0.5,
            easing: "linear",
            trigger: { kind: "click" }
          },
          {
            id: "temp-alarm",
            kind: "material-transition",
            property: "highlight",
            color: "#ef4444",
            emissiveIntensity: 1.5,
            durationSeconds: 0.5,
            easing: "linear",
            playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" },
            trigger: { kind: "data-condition", propertyKey: "temperature", operator: "gt", value: 80 }
          }
        ]
      }).ok).toBe(true);

      expect(buildDataConfigProblems(editor.getSnapshot())).toEqual([]);

      const runtime = editor.mountRuntime({
        container: document.createElement("div"),
        resolver: new AssetResolverBridge(() => ({ uri: "/valve.glb" })),
        loader: {
          load: async () => {
            const scene = (await new GLTFLoader().parseAsync(glb.buffer, "")).scene;
            const target = scene.getObjectByName("ValveHandle")!;
            const mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: "#cbd5e1" }));
            mesh.name = target.name;
            target.parent!.add(mesh);
            target.parent!.remove(target);
            return scene;
          }
        },
        rendererFactory: (container) => ({
          domElement: container.ownerDocument.createElement("canvas"),
          setSize() {}, render() {}, dispose() {}
        }),
        scheduleFrame: (callback) => {
          frames.set(++handle, callback);
          return handle;
        },
        cancelFrame: (id) => { frames.delete(id); }
      });
      await runtime.project();
      frame(0);

      const valveHandle = runtime.getNodeTarget(handleId)! as Mesh;
      const baseQuat = valveHandle.quaternion.clone();
      const basePosY = valveHandle.position.y;
      const authoredMaterial = valveHandle.material as MeshStandardMaterial;
      const angleDegrees = () => valveHandle.quaternion.angleTo(baseQuat) * (180 / Math.PI);

      // Edit preview of data-mapping sweeps and restores cleanly on Stop
      editor.dispatch({ type: "select-node", nodeId: handleId });
      await runtime.project();
      frame(10);
      expect(runtime.startNodeMotionPreview?.(handleId, 0)).toBe(true);
      frame(100);
      frame(1100);
      expect(angleDegrees()).toBeGreaterThan(20);
      runtime.stopNodeMotionPreview?.();
      expect(angleDegrees()).toBeCloseTo(0, 4);

      // Enter presentation mode -> auto-starts data preview and applies initial reading (temp=45, opening=42)
      runtime.setPresentationMode?.(true);
      await editor.getDataService!().refreshPreview();

      // Valve opening 42% maps to 37.8°; temperature 45 <= 80 so alarm has NOT started
      expect(angleDegrees()).toBeCloseTo(37.8, 2);
      expect(valveHandle.material).toBe(authoredMaterial);
      expect((valveHandle.material as MeshStandardMaterial).emissive.getHexString()).toBe("000000");

      // Demo trigger on valve: rotation must stay controlled by real-time mapping (37.8°),
      // while position (demo-lift) runs in parallel!
      expect(runtime.triggerPresentationNode?.(handleId, "demo-rotate")).toBe(false);
      expect(runtime.triggerPresentationNode?.(handleId, "demo-lift")).toBe(true);
      frame(2000);
      frame(2500);
      expect(angleDegrees()).toBeCloseTo(37.8, 2);
      expect(valveHandle.position.y).toBeCloseTo(basePosY + 1, 3);

      // New reading arrives: opening changes 42% -> 80% (72°), temperature rises 45 -> 85 (> 80 triggers alarm!)
      currentPayload = { items: [{ id: "valve-01", temp: 85, opening: 80, stroke: 75 }] };
      await editor.getDataService!().refreshPreview();
      expect(angleDegrees()).toBeCloseTo(72, 2);
      expect(valveHandle.position.y).toBeCloseTo(basePosY + 1, 3);
      frame(3000);
      frame(3500);
      const alarmMaterial = valveHandle.material as MeshStandardMaterial;
      expect(alarmMaterial.emissive.getHexString()).toBe("ef4444");
      expect(alarmMaterial.emissiveIntensity).toBeCloseTo(1.5, 3);

      // Staying above threshold (temp=92) does not re-trigger / reset the held alarm
      currentPayload = { items: [{ id: "valve-01", temp: 92, opening: 10, stroke: 75 }] };
      await editor.getDataService!().refreshPreview();
      expect(angleDegrees()).toBeCloseTo(9, 2);
      expect((valveHandle.material as MeshStandardMaterial).emissiveIntensity).toBeCloseTo(1.5, 3);

      // Transport error restores mapped angle to base pose; recovery re-applies live reading
      responseStatus = 500;
      await editor.getDataService!().refreshPreview();
      expect(angleDegrees()).toBeCloseTo(0, 2);

      responseStatus = 200;
      currentPayload = { items: [{ id: "valve-01", temp: 50, opening: 50, stroke: 50 }] };
      await editor.getDataService!().refreshPreview();
      expect(angleDegrees()).toBeCloseTo(45, 2);

      // Exit presentation mode restores edit pose, authored material, and stops auto-started preview
      runtime.setPresentationMode?.(false);
      expect(angleDegrees()).toBeCloseTo(0, 4);
      expect(valveHandle.position.y).toBeCloseTo(basePosY, 4);
      expect(valveHandle.material).toBe(authoredMaterial);
      expect(editor.getDataService!().getObjectDataState().preview.enabled).toBe(false);
    } finally {
      editor.dispose();
    }
  });

  it("round-trips device-linked motions through .ek3d and resumes live readings after host credential reconnect", async () => {
    const glb = encodeGlb({
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ name: "ValveHandle" }]
    });
    const author = createEditor({
      credentials: [{ ref: "plant-token", label: "Plant Token", available: true }]
    });
    const imported = await author.importGlbAsset({
      objectId: "valve",
      name: "Valve",
      expandImportedTargets: true,
      asset: { id: "valve-glb", kind: "glb", label: "valve.glb", source: glb },
      loader: { load: async () => (await new GLTFLoader().parseAsync(glb.buffer, "")).scene }
    });
    expect(imported.ok).toBe(true);
    const handleId = Object.values(author.getSnapshot().nodes).find((node) => node.name === "ValveHandle")!.id;

    const connCmd = buildSaveDataConnectionCommand(author.getSnapshot(), {
      id: "conn-plant",
      name: "Plant API",
      baseUrl: "https://plant.example.test",
      auth: { kind: "bearer", credentialRef: "plant-token" },
      headers: {},
      timeoutMs: 5_000
    });
    expect(connCmd.ok).toBe(true);
    expect(author.dispatch(connCmd.ok ? connCmd.command : { type: "select-node", nodeId: null }).ok).toBe(true);

    const queryCmd = buildSaveDataQueryCommand(author.getSnapshot(), {
      id: "query-valve",
      connectionId: "conn-plant",
      name: "Valve Telemetry",
      path: "/api/valves",
      parameters: [],
      updatePolicy: createDefaultDataQueryUpdatePolicy(),
      mapping: {
        mode: "array",
        root: [{ kind: "key", key: "items" }],
        identity: { kind: "path", path: [{ kind: "key", key: "id" }], valueType: "string" },
        displayName: null,
        observedAt: null,
        sourceQuality: null,
        properties: [
          {
            key: "opening",
            label: "Opening",
            type: "number",
            nullable: false,
            unit: "%",
            source: [{ kind: "key", key: "opening" }],
            transform: { kind: "raw" },
            range: null,
            allowed: null
          }
        ]
      }
    });
    expect(queryCmd.ok).toBe(true);
    expect(author.dispatch(queryCmd.ok ? queryCmd.command : { type: "select-node", nodeId: null }).ok).toBe(true);

    const bindingCmd = buildSaveDataObjectBindingCommand(author.getSnapshot(), {
      objectNodeId: "valve",
      queryId: "query-valve",
      deviceId: "valve-01",
      enabled: true,
      details: [{ key: "opening" }]
    });
    expect(bindingCmd.ok).toBe(true);
    expect(author.dispatch(bindingCmd.ok ? bindingCmd.command : { type: "select-node", nodeId: null }).ok).toBe(true);

    expect(author.dispatch({
      type: "set-node-motion",
      nodeId: handleId,
      motion: {
        kind: "data-mapping",
        propertyKey: "opening",
        property: "rotation",
        axis: "y",
        inputMin: 0,
        inputMax: 100,
        outputMin: 0,
        outputMax: 90,
        clamp: true
      }
    }).ok).toBe(true);

    const exported = author.exportProject();
    expect(exported.ok).toBe(true);
    const packageBytes = new Uint8Array(exported.packageBytes!);
    author.dispose();

    // Reopen without credentials -> host reconnect outcome, saved field config intact
    const reopened = createEditor();
    try {
      const restored = reopened.importProject(packageBytes);
      expect(restored.ok).toBe(true);
      expect(restored.outcome).toEqual({ kind: "reconnect", missingCredentialCount: 1 });
      expect(getNodeMotions(reopened.getSnapshot().nodes[handleId])).toEqual([
        {
          kind: "data-mapping",
          propertyKey: "opening",
          property: "rotation",
          axis: "y",
          inputMin: 0,
          inputMax: 100,
          outputMin: 0,
          outputMax: 90,
          clamp: true
        }
      ]);

      // Host supplies credentials and executor, mounts runtime, enters presentation mode -> live angle restores!
      reopened.getDataService!().setHostCapabilities({
        executor: async () => ({
          status: 200,
          body: JSON.stringify({ items: [{ id: "valve-01", opening: 42 }] })
        }),
        credentials: [{ ref: "plant-token", label: "Plant Token", available: true }],
        authRevision: 1
      });
      const harness = createMotionRuntimeHarness(glb, "/valve.glb");
      const runtime = harness.mount(reopened);
      await runtime.project();
      harness.frame(0);
      const valveHandle = runtime.getNodeTarget(handleId)!;
      const baseQuat = valveHandle.quaternion.clone();

      runtime.setPresentationMode?.(true);
      await reopened.getDataService!().refreshPreview();
      expect(valveHandle.quaternion.angleTo(baseQuat) * (180 / Math.PI)).toBeCloseTo(37.8, 2);
      runtime.setPresentationMode?.(false);
    } finally {
      reopened.dispose();
    }
  });

  it("stops auto-started preview on runtime unmount, avoids auto-starting for non-data-motion scenes, and retries condition triggers once projection settles", async () => {
    const glb = encodeGlb({
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ name: "AlarmHead" }]
    });
    let resolveLoad!: () => void;
    let loadGate: Promise<void> = Promise.resolve();
    const executor: DataRequestExecutor = async () => ({
      status: 200,
      body: JSON.stringify({ items: [{ id: "sensor-1", temp: 95 }] })
    });

    const editor = createEditor({ executor });
    try {
      const imported = await editor.importGlbAsset({
        objectId: "sensor",
        name: "Sensor",
        expandImportedTargets: true,
        asset: { id: "sensor-glb", kind: "glb", label: "sensor.glb", source: glb },
        loader: { load: async () => (await new GLTFLoader().parseAsync(glb.buffer, "")).scene }
      });
      expect(imported.ok).toBe(true);
      const headId = Object.values(editor.getSnapshot().nodes).find((node) => node.name === "AlarmHead")!.id;

      const connCmd = buildSaveDataConnectionCommand(editor.getSnapshot(), {
        id: "conn-1",
        name: "Plant",
        baseUrl: "https://plant.example.test",
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 5_000
      });
      expect(connCmd.ok && editor.dispatch(connCmd.command).ok).toBe(true);
      const queryCmd = buildSaveDataQueryCommand(editor.getSnapshot(), {
        id: "query-1",
        connectionId: "conn-1",
        name: "Telemetry",
        path: "/api/telemetry",
        parameters: [],
        updatePolicy: createDefaultDataQueryUpdatePolicy(),
        mapping: {
          mode: "array",
          root: [{ kind: "key", key: "items" }],
          identity: { kind: "path", path: [{ kind: "key", key: "id" }], valueType: "string" },
          displayName: null,
          observedAt: null,
          sourceQuality: null,
          properties: [{
            key: "temperature",
            label: "Temperature",
            type: "number",
            nullable: false,
            unit: "°C",
            source: [{ kind: "key", key: "temp" }],
            transform: { kind: "raw" },
            range: null,
            allowed: null
          }]
        }
      });
      expect(queryCmd.ok && editor.dispatch(queryCmd.command).ok).toBe(true);
      const bindingCmd = buildSaveDataObjectBindingCommand(editor.getSnapshot(), {
        objectNodeId: "sensor",
        queryId: "query-1",
        deviceId: "sensor-1",
        enabled: true,
        details: [{ key: "temperature" }]
      });
      expect(bindingCmd.ok && editor.dispatch(bindingCmd.command).ok).toBe(true);

      // 1. Without any data-linked motions, entering presentation mode must NOT auto-start data preview
      const frames = new Map<number, FrameRequestCallback>();
      let handle = 0;
      const mount = () => editor.mountRuntime({
        container: document.createElement("div"),
        resolver: new AssetResolverBridge(() => ({ uri: "/sensor.glb" })),
        loader: {
          load: async () => {
            await loadGate;
            const scene = (await new GLTFLoader().parseAsync(glb.buffer, "")).scene;
            const target = scene.getObjectByName("AlarmHead")!;
            const mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial());
            mesh.name = target.name;
            target.parent!.add(mesh);
            target.parent!.remove(target);
            return scene;
          }
        },
        rendererFactory: (container) => ({
          domElement: container.ownerDocument.createElement("canvas"),
          setSize() {}, render() {}, dispose() {}
        }),
        scheduleFrame: (cb) => { frames.set(++handle, cb); return handle; },
        cancelFrame: (id) => { frames.delete(id); }
      });

      const runtime1 = mount();
      await runtime1.project();
      runtime1.setPresentationMode?.(true);
      expect(editor.getDataService!().getObjectDataState().preview.enabled).toBe(false);
      runtime1.setPresentationMode?.(false);

      // 2. With a data-condition motion, if a high reading arrives while projection is still pending,
      //    it must NOT prematurely latch true; once projection settles, the trigger fires cleanly!
      expect(editor.dispatch({
        type: "set-node-motion",
        nodeId: headId,
        motion: {
          kind: "fixed-rotation",
          axis: "y",
          degrees: 90,
          durationSeconds: 0.2,
          easing: "linear",
          trigger: { kind: "data-condition", propertyKey: "temperature", operator: "gt", value: 80 }
        }
      }).ok).toBe(true);

      loadGate = new Promise<void>((resolve) => { resolveLoad = resolve; });
      const runtime2 = mount();
      const pendingProject = runtime2.project();
      runtime2.setPresentationMode?.(true);
      await editor.getDataService!().refreshPreview(); // temp=95 arrives while projection is still pending!
      expect(editor.getDataService!().getObjectDataState().preview.enabled).toBe(true);

      resolveLoad();
      await pendingProject;
      const head = runtime2.getNodeTarget(headId)!;
      const baseQuat = head.quaternion.clone();
      const step = (time: number) => {
        const pending = [...frames.values()][0];
        expect(pending).toBeTypeOf("function");
        frames.clear();
        pending!(time);
      };
      step(100);
      step(300);
      expect(head.quaternion.angleTo(baseQuat) * (180 / Math.PI)).toBeCloseTo(90, 1);

      // 3. Remounting / unmounting runtime during presentation stops auto-started preview cleanly
      loadGate = Promise.resolve();
      const runtime3 = mount();
      expect(editor.getDataService!().getObjectDataState().preview.enabled).toBe(false);
      await runtime3.project();
    } finally {
      editor.dispose();
    }
  });

  it("validates, persists, undoes, duplicates, and evaluates path motion and path-progress data mappings", () => {
    expect(NODE_MOTION_PATH_TIMING_MODES).toEqual(["duration", "speed"]);
    expect(NODE_MOTION_PATH_FORWARD_AXES).toEqual(["+z", "-z", "+x", "-x"]);
    expect(NODE_MOTION_DATA_MAPPING_PROPERTIES).toEqual(["rotation", "position", "path-progress", "flow-speed", "flow-color"]);

    const route: PathMotion = {
      id: "agv-route-1",
      kind: "path",
      waypoints: [
        [0, 0, 0],
        [4, 0, 0],
        [4, 0, 4]
      ],
      startProgress: 0,
      endProgress: 1,
      timingMode: "speed",
      durationSeconds: 4,
      speed: 2,
      orientToPath: true,
      forwardAxis: "+z",
      easing: "linear",
      playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" },
      trigger: { kind: "click" }
    };
    const pathMapping: DataMappingMotion = {
      id: "agv-progress-map",
      kind: "data-mapping",
      propertyKey: "progress",
      property: "path-progress",
      pathMotionId: "agv-route-1",
      inputMin: 0,
      inputMax: 100,
      outputMin: 0,
      outputMax: 100,
      clamp: true
    };

    // Arc-length math on turning route (0,0,0) -> (4,0,0) -> (4,0,4), total length = 8
    expect(computePathMotionLength(route.waypoints)).toBeCloseTo(8, 5);
    expect(resolvePathMotionDurationSeconds(route)).toBeCloseTo(4, 5);
    expect(resolvePathMotionDurationSeconds({ ...route, startProgress: 0.25, endProgress: 0.75 })).toBeCloseTo(2, 5);
    expect(resolvePathMotionDurationSeconds({ ...route, timingMode: "duration", durationSeconds: 6 })).toBeCloseTo(6, 5);

    const at42 = evaluatePathMotionSample(route.waypoints, 0.42);
    expect(at42.position[0]).toBeCloseTo(3.36, 4);
    expect(at42.position[1]).toBeCloseTo(0, 4);
    expect(at42.position[2]).toBeCloseTo(0, 4);
    expect(at42.tangent).toEqual([1, 0, 0]);

    const atCorner = evaluatePathMotionSample(route.waypoints, 0.5);
    expect(atCorner.position).toEqual([4, 0, 0]);
    expect(atCorner.tangent).toEqual([0, 0, 1]);

    const afterCorner = evaluatePathMotionSample(route.waypoints, 0.75);
    expect(afterCorner.position[0]).toBeCloseTo(4, 4);
    expect(afterCorner.position[1]).toBeCloseTo(0, 4);
    expect(afterCorner.position[2]).toBeCloseTo(2, 4);
    expect(afterCorner.tangent).toEqual([0, 0, 1]);

    const reversed = evaluatePathMotionSample(route.waypoints, 0.75, { reverseDirection: true });
    expect(reversed.position[2]).toBeCloseTo(2, 4);
    expect(reversed.tangent).toEqual([0, 0, -1]);

    const degenerate = evaluatePathMotionSample([[1, 2, 3], [1, 2, 3]], 0.5);
    expect(degenerate.position).toEqual([1, 2, 3]);
    expect(degenerate.tangent).toBeNull();
    expect(degenerate.totalLength).toBe(0);

    // Channels: orientToPath=true owns position+rotation, orientToPath=false owns position only
    expect(getNodeMotionPropertyChannel(route)).toBe("position");
    expect(getNodeMotionPropertyChannels(route)).toEqual(["position", "rotation"]);
    expect(getNodeMotionPropertyChannels({ ...route, orientToPath: false })).toEqual(["position"]);

    const editor = createEditor();
    try {
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "agv",
        name: "AGV",
        asset: { id: "agv-asset" }
      }).ok).toBe(true);

      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "agv",
        motions: [route, pathMapping]
      }).ok).toBe(true);

      const snapshot = editor.getSnapshot();
      expect(validateSceneSnapshot(snapshot).ok).toBe(true);
      expect(getNodeMotions(snapshot.nodes.agv)).toEqual([route, pathMapping]);
      expect(resolveNodeMotionPathTarget(snapshot.nodes.agv, "agv-route-1")).toEqual(route);
      expect(resolveNodeMotionPathTarget(snapshot.nodes.agv)).toEqual(route);
      expect(resolveNodeMotionPathTarget(snapshot.nodes.agv, "missing-route")).toBeNull();
      expect(getNodeMotionPropertyChannels(pathMapping, snapshot.nodes.agv)).toEqual(["position", "rotation"]);

      // Mutating caller waypoints does not mutate snapshot
      route.waypoints[0]![0] = 999;
      expect((getNodeMotions(editor.getSnapshot().nodes.agv)[0] as PathMotion).waypoints[0]).toEqual([0, 0, 0]);

      // Reject invalid path motions and invalid path-progress data mappings in snapshot validation
      const invalidCases: unknown[] = [
        { ...DEFAULT_PATH_MOTION, waypoints: [[0, 0, 0]] },
        { ...DEFAULT_PATH_MOTION, waypoints: [[0, 0, Number.NaN], [1, 0, 0]] },
        { ...DEFAULT_PATH_MOTION, startProgress: -0.1 },
        { ...DEFAULT_PATH_MOTION, endProgress: 1.5 },
        { ...DEFAULT_PATH_MOTION, speed: 0 },
        { ...DEFAULT_PATH_MOTION, durationSeconds: -1 },
        { ...DEFAULT_PATH_MOTION, timingMode: "invalid" },
        { ...DEFAULT_PATH_MOTION, forwardAxis: "+y" },
        { ...pathMapping, axis: "y" },
        { ...pathMapping, pathMotionId: "" },
        { ...DEFAULT_DATA_MAPPING_MOTION, property: "rotation", axis: undefined }
      ];
      for (const bad of invalidCases) {
        const candidate = structuredClone(editor.getSnapshot());
        (candidate.nodes.agv as Extract<typeof candidate.nodes.agv, { kind: "object" }>).motions = [bad as NodeMotion];
        expect(validateSceneSnapshot(candidate).ok).toBe(false);
      }

      // Undo / redo and duplicate preserve waypoints & pathMotionId cleanly
      expect(editor.dispatch({ type: "duplicate-objects", objectIds: ["agv"] }).ok).toBe(true);
      const duplicated = Object.values(editor.getSnapshot().nodes).find((n) => n.kind === "object" && n.id !== "agv");
      expect(duplicated).toBeTruthy();
      expect(getNodeMotions(duplicated)).toHaveLength(2);
      expect((getNodeMotions(duplicated)[0] as PathMotion).waypoints).toEqual([[0, 0, 0], [4, 0, 0], [4, 0, 4]]);
      expect(editor.undo().ok).toBe(true);
      expect(editor.undo().ok).toBe(true);
      expect(getNodeMotions(editor.getSnapshot().nodes.agv)).toEqual([]);
      expect(editor.redo().ok).toBe(true);
      expect(getNodeMotions(editor.getSnapshot().nodes.agv)).toHaveLength(2);
    } finally {
      editor.dispose();
    }
  });

  it("plays turning path routes with speed/duration, start/end progress, orientToPath, ping-pong, and restores edit state on stop", async () => {
    const glb = encodeGlb({
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ name: "AgvBody" }]
    });
    const editor = createEditor();
    try {
      const imported = await editor.importGlbAsset({
        objectId: "agv",
        name: "AGV",
        asset: { id: "agv-glb", kind: "glb", label: "agv.glb", source: glb },
        loader: { load: async () => (await new GLTFLoader().parseAsync(glb.buffer, "")).scene }
      });
      expect(imported.ok).toBe(true);
      expect(editor.dispatch({
        type: "set-node-transform",
        nodeId: "agv",
        transform: { position: [1, 0, 2], rotation: [0, 0, 0], scale: [1, 1, 1] }
      }).ok).toBe(true);
      expect(editor.dispatch({ type: "select-node", nodeId: "agv" }).ok).toBe(true);

      const harness = createMotionRuntimeHarness(glb, "/agv.glb");
      const runtime = harness.mount(editor);
      await runtime.project();
      harness.frame(0);

      const agv = runtime.getNodeTarget("agv")!;
      const forwardDir = () => new Vector3(0, 0, 1).applyQuaternion(agv.quaternion);

      // 1. Speed mode (2 units/s along length 8 = 4s) with orientToPath=true
      const turningRoute: PathMotion = {
        kind: "path",
        waypoints: [
          [0, 0, 0],
          [4, 0, 0],
          [4, 0, 4]
        ],
        startProgress: 0,
        endProgress: 1,
        timingMode: "speed",
        durationSeconds: 10,
        speed: 2,
        orientToPath: true,
        forwardAxis: "+z",
        easing: "linear",
        playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" }
      };
      expect(editor.dispatch({ type: "set-node-motion", nodeId: "agv", motion: turningRoute }).ok).toBe(true);
      await runtime.project();
      harness.frame(50);
      expect(runtime.startNodeMotionPreview?.("agv")).toBe(true);

      harness.frame(100);
      expect(agv.position.toArray()).toEqual([0, 0, 0]);
      expect(forwardDir().x).toBeCloseTo(1, 3);
      expect(forwardDir().z).toBeCloseTo(0, 3);

      // 1s later at 2 units/s -> distance 2 -> (2, 0, 0), facing +X
      harness.frame(1100);
      expect(agv.position.x).toBeCloseTo(2, 3);
      expect(agv.position.z).toBeCloseTo(0, 3);
      expect(forwardDir().x).toBeCloseTo(1, 3);
      expect(forwardDir().z).toBeCloseTo(0, 3);

      // 3s later at 2 units/s -> distance 6 -> (4, 0, 2), turned to face +Z!
      harness.frame(3100);
      expect(agv.position.x).toBeCloseTo(4, 3);
      expect(agv.position.z).toBeCloseTo(2, 3);
      expect(forwardDir().x).toBeCloseTo(0, 3);
      expect(forwardDir().z).toBeCloseTo(1, 3);

      // Stop preview -> exact edit transform restored
      runtime.stopNodeMotionPreview?.();
      expect(agv.position.x).toBeCloseTo(1, 4);
      expect(agv.position.y).toBeCloseTo(0, 4);
      expect(agv.position.z).toBeCloseTo(2, 4);
      expect(forwardDir().x).toBeCloseTo(0, 4);
      expect(forwardDir().z).toBeCloseTo(1, 4);

      // 2. Duration mode with sub-range [0.25, 0.75] and orientToPath=false preserves base rotation
      expect(editor.dispatch({
        type: "set-node-motion",
        nodeId: "agv",
        motion: {
          ...turningRoute,
          startProgress: 0.25,
          endProgress: 0.75,
          timingMode: "duration",
          durationSeconds: 2,
          orientToPath: false
        }
      }).ok).toBe(true);
      await runtime.project();
      harness.frame(50);
      expect(runtime.startNodeMotionPreview?.("agv")).toBe(true);
      harness.frame(100);
      expect(agv.position.x).toBeCloseTo(2, 3);
      expect(agv.position.z).toBeCloseTo(0, 3);
      expect(forwardDir().z).toBeCloseTo(1, 4); // rotation untouched!
      harness.frame(1100);
      expect(agv.position.x).toBeCloseTo(4, 3);
      expect(agv.position.z).toBeCloseTo(0, 3);
      harness.frame(2100);
      expect(agv.position.x).toBeCloseTo(4, 3);
      expect(agv.position.z).toBeCloseTo(2, 3);
      expect(forwardDir().z).toBeCloseTo(1, 4);
      runtime.stopNodeMotionPreview?.();
      expect(agv.position.x).toBeCloseTo(1, 4);
      expect(agv.position.z).toBeCloseTo(2, 4);

      // 3. Ping-pong with orientToPath=true flips heading on return leg
      expect(editor.dispatch({
        type: "set-node-motion",
        nodeId: "agv",
        motion: {
          ...turningRoute,
          timingMode: "duration",
          durationSeconds: 2,
          orientToPath: true,
          playback: { mode: "ping-pong", delaySeconds: 0, endBehavior: "hold" }
        }
      }).ok).toBe(true);
      await runtime.project();
      harness.frame(50);
      expect(runtime.startNodeMotionPreview?.("agv")).toBe(true);
      harness.frame(0);
      harness.frame(1500); // forward leg at 75% -> (4, 0, 2) facing +Z
      expect(agv.position.x).toBeCloseTo(4, 3);
      expect(agv.position.z).toBeCloseTo(2, 3);
      expect(forwardDir().z).toBeCloseTo(1, 3);
      harness.frame(2500); // return leg at 75% -> (4, 0, 2) facing -Z
      expect(agv.position.x).toBeCloseTo(4, 3);
      expect(agv.position.z).toBeCloseTo(2, 3);
      expect(forwardDir().z).toBeCloseTo(-1, 3);
      runtime.stopNodeMotionPreview?.();
      expect(agv.position.x).toBeCloseTo(1, 4);
      expect(agv.position.z).toBeCloseTo(2, 4);
    } finally {
      editor.dispose();
    }
  });

  it("positions an AGV at 42% and past a turn via real-time path-progress data mapping, preserves channel authority, and round-trips through .ek3d", async () => {
    const glb = encodeGlb({
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ name: "AgvHull" }]
    });
    let progressReading = 42;
    const executor: DataRequestExecutor = async () => ({
      status: 200,
      body: JSON.stringify({
        items: [{ id: "agv-01", progress: progressReading }]
      })
    });

    const author = createEditor({ executor });
    try {
      const imported = await author.importGlbAsset({
        objectId: "agv",
        name: "AGV",
        asset: { id: "agv-glb", kind: "glb", label: "agv.glb", source: glb },
        loader: { load: async () => (await new GLTFLoader().parseAsync(glb.buffer, "")).scene }
      });
      expect(imported.ok).toBe(true);
      expect(author.dispatch({
        type: "set-node-transform",
        nodeId: "agv",
        transform: { position: [0, 0, -2], rotation: [0, 0, 0], scale: [1, 1, 1] }
      }).ok).toBe(true);

      const connCmd = buildSaveDataConnectionCommand(author.getSnapshot(), {
        id: "conn-agv",
        name: "Fleet API",
        baseUrl: "https://fleet.example.test",
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 5_000
      });
      expect(connCmd.ok && author.dispatch(connCmd.command).ok).toBe(true);
      const queryCmd = buildSaveDataQueryCommand(author.getSnapshot(), {
        id: "query-agv",
        connectionId: "conn-agv",
        name: "AGV Telemetry",
        path: "/api/agv",
        parameters: [],
        updatePolicy: createDefaultDataQueryUpdatePolicy(),
        mapping: {
          mode: "array",
          root: [{ kind: "key", key: "items" }],
          identity: { kind: "path", path: [{ kind: "key", key: "id" }], valueType: "string" },
          displayName: null,
          observedAt: null,
          sourceQuality: null,
          properties: [{
            key: "progress",
            label: "Route progress",
            type: "number",
            nullable: false,
            unit: "%",
            source: [{ kind: "key", key: "progress" }],
            transform: { kind: "raw" },
            range: null,
            allowed: null
          }]
        }
      });
      expect(queryCmd.ok && author.dispatch(queryCmd.command).ok).toBe(true);
      const bindingCmd = buildSaveDataObjectBindingCommand(author.getSnapshot(), {
        objectNodeId: "agv",
        queryId: "query-agv",
        deviceId: "agv-01",
        enabled: true,
        details: [{ key: "progress" }]
      });
      expect(bindingCmd.ok && author.dispatch(bindingCmd.command).ok).toBe(true);

      const route: PathMotion = {
        id: "route-main",
        kind: "path",
        waypoints: [
          [0, 0, 0],
          [4, 0, 0],
          [4, 0, 4]
        ],
        startProgress: 0,
        endProgress: 1,
        timingMode: "duration",
        durationSeconds: 2,
        speed: 4,
        orientToPath: true,
        forwardAxis: "+z",
        easing: "linear",
        playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" },
        trigger: { kind: "click" }
      };
      const progressMapping: DataMappingMotion = {
        kind: "data-mapping",
        propertyKey: "progress",
        property: "path-progress",
        pathMotionId: "route-main",
        inputMin: 0,
        inputMax: 100,
        outputMin: 0,
        outputMax: 100,
        clamp: true
      };
      const beaconHighlight: NodeMotion = {
        kind: "material-transition",
        property: "highlight",
        color: "#f59e0b",
        emissiveIntensity: 1,
        durationSeconds: 0.2,
        easing: "linear",
        trigger: { kind: "click" }
      };
      expect(author.dispatch({
        type: "set-node-motions",
        nodeId: "agv",
        motions: [route, progressMapping, beaconHighlight]
      }).ok).toBe(true);

      // Export .ek3d and reopen in a fresh editor to verify waypoints, references, and settings survive round-trip
      const exported = author.exportProject();
      expect(exported.ok).toBe(true);
      const packageBytes = new Uint8Array(exported.packageBytes!);
      author.dispose();

      const reopened = createEditor({ executor });
      try {
        const restored = reopened.importProject(packageBytes);
        expect(restored.ok).toBe(true);
        expect(getNodeMotions(reopened.getSnapshot().nodes.agv)).toEqual([route, progressMapping, beaconHighlight]);
        expect(reopened.dispatch({ type: "select-node", nodeId: "agv" }).ok).toBe(true);

        const frames = new Map<number, FrameRequestCallback>();
        let handle = 0;
        const runtime = reopened.mountRuntime({
          container: document.createElement("div"),
          resolver: new AssetResolverBridge(() => ({ uri: "/agv.glb" })),
          loader: {
            load: async () => {
              const scene = (await new GLTFLoader().parseAsync(glb.buffer, "")).scene;
              const mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial());
              mesh.name = "AgvHullMesh";
              scene.children[0]!.add(mesh);
              return scene;
            }
          },
          rendererFactory: (container) => ({
            domElement: container.ownerDocument.createElement("canvas"),
            setSize() {}, render() {}, dispose() {}
          }),
          scheduleFrame: (cb) => { frames.set(++handle, cb); return handle; },
          cancelFrame: (id) => { frames.delete(id); }
        });
        const frame = (time: number) => {
          const pending = [...frames.values()][0];
          expect(pending).toBeTypeOf("function");
          frames.clear();
          pending!(time);
        };
        await runtime.project();
        frame(0);

        const agv = runtime.getNodeTarget("agv")!;
        const hullMesh = agv.getObjectByName("AgvHullMesh") as Mesh;
        const baseMat = hullMesh.material;
        const forwardDir = () => new Vector3(0, 0, 1).applyQuaternion(agv.quaternion);

        // Edit preview of path-progress data mapping sweeps along route and restores edit pose on stop
        expect(runtime.startNodeMotionPreview?.("agv", 1)).toBe(true);
        frame(0);
        frame(1000); // halfway through 2s sweep -> 50% -> corner (4, 0, 0)
        expect(agv.position.x).toBeCloseTo(4, 2);
        runtime.stopNodeMotionPreview?.();
        expect(agv.position.x).toBeCloseTo(0, 4);
        expect(agv.position.z).toBeCloseTo(-2, 4);

        // Presentation mode: live progress 42% -> (3.36, 0, 0) facing +X
        runtime.setPresentationMode?.(true);
        await reopened.getDataService!().refreshPreview();
        expect(agv.position.x).toBeCloseTo(3.36, 3);
        expect(agv.position.y).toBeCloseTo(0, 3);
        expect(agv.position.z).toBeCloseTo(0, 3);
        expect(forwardDir().x).toBeCloseTo(1, 3);
        expect(forwardDir().z).toBeCloseTo(0, 3);

        // Triggering click on AGV cannot override position/rotation (owned by path-progress data mapping),
        // while parallel material highlight DOES play!
        expect(runtime.triggerPresentationNode?.("agv", 0)).toBe(false);
        expect(runtime.triggerPresentationNode?.("agv", 2)).toBe(true);
        frame(100);
        frame(300);
        expect((hullMesh.material as MeshStandardMaterial).emissive.getHex()).toBe(0xf59e0b);
        expect(agv.position.x).toBeCloseTo(3.36, 3);

        // Live progress moves past the turn to 75% -> (4, 0, 2) facing +Z!
        progressReading = 75;
        await reopened.getDataService!().refreshPreview();
        expect(agv.position.x).toBeCloseTo(4, 3);
        expect(agv.position.z).toBeCloseTo(2, 3);
        expect(forwardDir().x).toBeCloseTo(0, 3);
        expect(forwardDir().z).toBeCloseTo(1, 3);

        // Exit presentation restores base pose and authored material
        runtime.setPresentationMode?.(false);
        expect(agv.position.x).toBeCloseTo(0, 4);
        expect(agv.position.z).toBeCloseTo(-2, 4);
        expect(forwardDir().z).toBeCloseTo(1, 4);
        expect(hullMesh.material).toBe(baseMat);

        // Remove data mapping -> now clicking plays the route cleanly in presentation mode!
        expect(reopened.dispatch({ type: "set-node-motions", nodeId: "agv", motions: [route] }).ok).toBe(true);
        await runtime.project();
        frame(0);
        runtime.setPresentationMode?.(true);
        expect(runtime.triggerPresentationNode?.("agv", 0)).toBe(true);
        frame(0);
        frame(1500); // 75% of 2s -> (4, 0, 2) facing +Z
        expect(agv.position.x).toBeCloseTo(4, 3);
        expect(agv.position.z).toBeCloseTo(2, 3);
        expect(forwardDir().z).toBeCloseTo(1, 3);
        runtime.setPresentationMode?.(false);
        expect(agv.position.z).toBeCloseTo(-2, 4);
      } finally {
        reopened.dispose();
      }
    } finally {
      author.dispose();
    }
  });

  it("handles path channel handoff without teleporting, yields rotation to competing rotation tracks, restores rotation when orientToPath turns off, and assigns unique IDs to UI-created paths", async () => {
    const glb = encodeGlb({
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ name: "AgvHull" }]
    });
    const executor: DataRequestExecutor = async () => ({
      status: 200,
      body: JSON.stringify({ items: [{ id: "agv-01", progress: 25 }] })
    });
    const editor = createEditor({ executor });
    try {
      const imported = await editor.importGlbAsset({
        objectId: "agv",
        name: "AGV",
        asset: { id: "agv-glb", kind: "glb", label: "agv.glb", source: glb },
        loader: { load: async () => (await new GLTFLoader().parseAsync(glb.buffer, "")).scene }
      });
      expect(imported.ok).toBe(true);

      // 1. UI-created paths receive unique IDs selectable in path-progress target path options
      const p1 = createNodeMotionForNode("path", editor.getSnapshot(), "agv") as PathMotion;
      expect(p1.id).toBe("path-1");
      expect(editor.dispatch({ type: "set-node-motions", nodeId: "agv", motions: [p1] }).ok).toBe(true);
      const p2 = createNodeMotionForNode("path", editor.getSnapshot(), "agv") as PathMotion;
      expect(p2.id).toBe("path-2");
      const mapMotion: DataMappingMotion = {
        kind: "data-mapping",
        propertyKey: "progress",
        property: "path-progress",
        inputMin: 0,
        inputMax: 100,
        outputMin: 0,
        outputMax: 100
      };
      expect(editor.dispatch({ type: "set-node-motions", nodeId: "agv", motions: [p1, p2, mapMotion] }).ok).toBe(true);
      const pathField = buildNodeMotionFields(mapMotion, "ready", { snapshot: editor.getSnapshot(), nodeId: "agv" })
        .find((field) => field.id === "motion.pathMotion");
      expect(pathField?.options?.map((option) => option.value)).toEqual(["", "path-1", "path-2"]);

      // 2. Handoff between two path motions continues smoothly from current position (no teleport)
      const forwardRoute: PathMotion = {
        id: "route-fwd",
        kind: "path",
        waypoints: [[0, 0, 0], [4, 0, 0], [4, 0, 4]],
        startProgress: 0,
        endProgress: 1,
        timingMode: "duration",
        durationSeconds: 2,
        speed: 4,
        orientToPath: true,
        forwardAxis: "+z",
        easing: "linear",
        playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" },
        trigger: { kind: "click" }
      };
      const returnRoute: PathMotion = {
        ...forwardRoute,
        id: "route-back",
        startProgress: 1,
        endProgress: 0
      };
      const spinTurret: NodeMotion = {
        kind: "fixed-rotation",
        axis: "y",
        degrees: 180,
        durationSeconds: 1,
        easing: "linear",
        trigger: { kind: "click" }
      };
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "agv",
        motions: [forwardRoute, returnRoute, spinTurret]
      }).ok).toBe(true);

      const harness = createMotionRuntimeHarness(glb, "/agv.glb");
      const runtime = harness.mount(editor);
      await runtime.project();
      harness.frame(0);
      const agv = runtime.getNodeTarget("agv")!;
      const forwardDir = () => new Vector3(0, 0, 1).applyQuaternion(agv.quaternion);

      runtime.setPresentationMode?.(true);
      expect(runtime.triggerPresentationNode?.("agv", 0)).toBe(true);
      harness.frame(0);
      harness.frame(500); // 25% of forward route -> (2, 0, 0), facing +X
      expect(agv.position.x).toBeCloseTo(2, 3);
      expect(agv.position.z).toBeCloseTo(0, 3);

      // Interrupt mid-route with returnRoute (startProgress=1 -> (4,0,4)): must NOT jump to (4,0,4)!
      expect(runtime.triggerPresentationNode?.("agv", 1)).toBe(true);
      harness.frame(500); // t=0 of handoff -> exact current position (2, 0, 0)
      expect(agv.position.x).toBeCloseTo(2, 3);
      expect(agv.position.z).toBeCloseTo(0, 3);
      harness.frame(2500); // t=2s -> arrives at exact destination (0, 0, 0)
      expect(agv.position.x).toBeCloseTo(0, 3);
      expect(agv.position.z).toBeCloseTo(0, 3);

      // 3. Competing rotation motion yields rotation on orientToPath path without halting path translation
      expect(runtime.triggerPresentationNode?.("agv", 0)).toBe(true);
      harness.frame(3000);
      harness.frame(3500); // 25% -> (2, 0, 0)
      expect(runtime.triggerPresentationNode?.("agv", 2)).toBe(true); // rotation motion triggers
      harness.frame(4000); // path reaches 50% (4, 0, 0) while rotation runs in parallel!
      expect(agv.position.x).toBeCloseTo(4, 2);
      harness.frame(5000); // path finishes at (4, 0, 4) and rotation finishes at 180 deg (-Z)
      expect(agv.position.x).toBeCloseTo(4, 2);
      expect(agv.position.z).toBeCloseTo(4, 2);
      expect(forwardDir().z).toBeCloseTo(-1, 2);
      runtime.setPresentationMode?.(false);

      // 4. Toggling orientToPath true -> false during live data preview restores base rotation cleanly
      const connCmd = buildSaveDataConnectionCommand(editor.getSnapshot(), {
        id: "conn-1",
        name: "Fleet",
        baseUrl: "https://fleet.example.test",
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 5_000
      });
      expect(connCmd.ok && editor.dispatch(connCmd.command).ok).toBe(true);
      const queryCmd = buildSaveDataQueryCommand(editor.getSnapshot(), {
        id: "query-1",
        connectionId: "conn-1",
        name: "AGV",
        path: "/agv",
        parameters: [],
        updatePolicy: createDefaultDataQueryUpdatePolicy(),
        mapping: {
          mode: "array",
          root: [{ kind: "key", key: "items" }],
          identity: { kind: "path", path: [{ kind: "key", key: "id" }], valueType: "string" },
          displayName: null,
          observedAt: null,
          sourceQuality: null,
          properties: [{
            key: "progress",
            label: "Progress",
            type: "number",
            nullable: false,
            unit: "%",
            source: [{ kind: "key", key: "progress" }],
            transform: { kind: "raw" },
            range: null,
            allowed: null
          }]
        }
      });
      expect(queryCmd.ok && editor.dispatch(queryCmd.command).ok).toBe(true);
      const bindingCmd = buildSaveDataObjectBindingCommand(editor.getSnapshot(), {
        objectNodeId: "agv",
        queryId: "query-1",
        deviceId: "agv-01",
        enabled: true,
        details: [{ key: "progress" }]
      });
      expect(bindingCmd.ok && editor.dispatch(bindingCmd.command).ok).toBe(true);
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "agv",
        motions: [forwardRoute, { ...mapMotion, pathMotionId: "route-fwd" }]
      }).ok).toBe(true);
      await runtime.project();
      harness.frame(6000);

      await editor.getDataService!().startPreview();
      expect(agv.position.x).toBeCloseTo(2, 2);
      expect(forwardDir().x).toBeCloseTo(1, 2); // turned to +X

      // In-place toggle orientToPath true -> false via setDataMotionMappings immediately restores rotation
      runtime.setDataMotionMappings?.([{
        nodeId: "agv",
        motionIndex: 1,
        property: "path-progress",
        pathMotion: { ...forwardRoute, orientToPath: false },
        value: 25
      }]);
      expect(agv.position.x).toBeCloseTo(2, 2);
      expect(forwardDir().x).toBeCloseTo(0, 2);
      expect(forwardDir().z).toBeCloseTo(1, 2);

      // Re-enable then disable through editor dispatch + projection -> position stays at 25%, rotation restored!
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "agv",
        motions: [{ ...forwardRoute, orientToPath: false }, { ...mapMotion, pathMotionId: "route-fwd" }]
      }).ok).toBe(true);
      await runtime.project();
      expect(agv.position.x).toBeCloseTo(2, 2);
      expect(forwardDir().x).toBeCloseTo(0, 2);
      expect(forwardDir().z).toBeCloseTo(1, 2);
      editor.getDataService!().stopPreview();
    } finally {
      editor.dispose();
    }
  });

  it("validates, persists, undoes, duplicates, and diagnoses follow and look-at motions", () => {
    expect(NODE_MOTION_FOLLOW_AXES).toEqual(["xyz", "xz", "xy", "yz", "x", "y", "z"]);
    expect(NODE_MOTION_LOOK_AT_AXES).toEqual(["all", "y", "x", "z"]);

    const follow: FollowMotion = {
      id: "marker-follow",
      kind: "follow",
      targetNodeId: "agv",
      axes: "xz",
      offset: [0.5, 2, -1],
      damping: 0.25
    };
    const lookAt: LookAtMotion = {
      id: "detector-look",
      kind: "look-at",
      targetNodeId: "agv",
      axis: "y",
      forwardAxis: "+z",
      damping: 0.15
    };

    expect(getNodeMotionPropertyChannel(follow)).toBe("position");
    expect(getNodeMotionPropertyChannels(follow)).toEqual(["position"]);
    expect(getNodeMotionPropertyChannel(lookAt)).toBe("rotation");
    expect(getNodeMotionPropertyChannels(lookAt)).toEqual(["rotation"]);
    expect(resolveNodeMotionTrigger(follow)).toEqual({ kind: "scene-load" });
    expect(resolveNodeMotionTrigger(lookAt)).toEqual({ kind: "scene-load" });

    const editor = createEditor();
    try {
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "agv",
        name: "AGV",
        asset: { id: "agv-asset" }
      }).ok).toBe(true);
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "marker",
        name: "Marker",
        asset: { id: "marker-asset" }
      }).ok).toBe(true);

      // Reject self-targeting and unknown new target in command
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "marker",
        motions: [{ ...follow, targetNodeId: "marker" }]
      }).ok).toBe(false);
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "marker",
        motions: [{ ...follow, targetNodeId: "non-existent" }]
      }).ok).toBe(false);

      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "marker",
        motions: [follow, lookAt]
      }).ok).toBe(true);

      const snapshot = editor.getSnapshot();
      expect(validateSceneSnapshot(snapshot).ok).toBe(true);
      expect(getNodeMotions(snapshot.nodes.marker)).toEqual([follow, lookAt]);
      expect(isNodeMotionFollowTargetResolved(snapshot, "marker", "agv")).toBe(true);
      expect(isNodeMotionTargetMissing(snapshot, "marker", follow)).toBe(false);
      expect(buildDataConfigProblems(snapshot)).toEqual([]);

      // Mutating caller offset array does not mutate snapshot
      follow.offset[0] = 999;
      expect((getNodeMotions(editor.getSnapshot().nodes.marker)[0] as FollowMotion).offset).toEqual([0.5, 2, -1]);

      // Reject invalid follow/look-at motions in snapshot validation
      const invalidCases: unknown[] = [
        { ...DEFAULT_FOLLOW_MOTION, axes: "invalid" },
        { ...DEFAULT_FOLLOW_MOTION, offset: [0, Number.NaN, 0] },
        { ...DEFAULT_FOLLOW_MOTION, offset: [0, 1] },
        { ...DEFAULT_FOLLOW_MOTION, damping: -0.1 },
        { ...DEFAULT_FOLLOW_MOTION, targetNodeId: "" },
        { ...DEFAULT_LOOK_AT_MOTION, axis: "xz" },
        { ...DEFAULT_LOOK_AT_MOTION, axis: "z", forwardAxis: "+z" },
        { ...DEFAULT_LOOK_AT_MOTION, axis: "x", forwardAxis: "-x" },
        { ...DEFAULT_LOOK_AT_MOTION, forwardAxis: "+y" },
        { ...DEFAULT_LOOK_AT_MOTION, damping: -1 },
        { ...DEFAULT_LOOK_AT_MOTION, targetNodeId: "   " }
      ];
      for (const bad of invalidCases) {
        const candidate = structuredClone(editor.getSnapshot());
        (candidate.nodes.marker as Extract<typeof candidate.nodes.marker, { kind: "object" }>).motions = [bad as NodeMotion];
        expect(validateSceneSnapshot(candidate).ok).toBe(false);
      }

      // Switching look-at axis to "z" auto-adjusts collinear "+z" forwardAxis to "+x" and filters options
      const switchedToZ = updateNodeMotionField(lookAt, "motion.lookAtAxis", "z", { nodeId: "marker", snapshot }) as LookAtMotion;
      expect(switchedToZ).toMatchObject({ kind: "look-at", axis: "z", forwardAxis: "+x" });
      expect(updateNodeMotionField(switchedToZ, "motion.forwardAxis", "+z", { nodeId: "marker", snapshot })).toBeNull();
      const zFields = buildNodeMotionFields(switchedToZ, "ready", { nodeId: "marker", snapshot });
      const forwardField = zFields.find((f) => f.id === "motion.forwardAxis");
      expect(forwardField && "options" in forwardField ? forwardField.options?.map((o) => o.value) : []).toEqual(["+x", "-x"]);

      // Duplicating both AGV and Marker together remaps targetNodeId to the duplicated AGV
      expect(editor.dispatch({ type: "duplicate-objects", objectIds: ["agv", "marker"] }).ok).toBe(true);
      const dupNodes = Object.values(editor.getSnapshot().nodes).filter(
        (n) => n.kind === "object" && n.id !== "agv" && n.id !== "marker"
      );
      const dupAgv = dupNodes.find((n) => n.name.includes("AGV"));
      const dupMarker = dupNodes.find((n) => n.name.includes("Marker"));
      expect(dupAgv).toBeTruthy();
      expect(dupMarker).toBeTruthy();
      expect((getNodeMotions(dupMarker)[0] as FollowMotion).targetNodeId).toBe(dupAgv!.id);
      expect((getNodeMotions(dupMarker)[1] as LookAtMotion).targetNodeId).toBe(dupAgv!.id);
      expect(editor.undo().ok).toBe(true);

      // Deleting the target preserves the saved reference and surfaces config-motion-target-missing
      expect(editor.dispatch({ type: "delete-nodes", nodeIds: ["agv"] }).ok).toBe(true);
      const afterDelete = editor.getSnapshot();
      expect((getNodeMotions(afterDelete.nodes.marker)[0] as FollowMotion).targetNodeId).toBe("agv");
      expect(isNodeMotionTargetMissing(afterDelete, "marker", getNodeMotions(afterDelete.nodes.marker)[0])).toBe(true);
      expect(buildDataConfigProblems(afterDelete).map((problem) => problem.code)).toEqual([
        "config-motion-target-missing",
        "config-motion-target-missing"
      ]);
      expect(buildWorkbenchModel(afterDelete).problems.items.filter((p) => p.code === "config-motion-target-missing")).toHaveLength(2);

      // Editing damping while target is temporarily missing preserves the reference
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "marker",
        motions: [{ ...(getNodeMotions(afterDelete.nodes.marker)[0] as FollowMotion), damping: 0.5 }, lookAt]
      }).ok).toBe(true);

      // Restoring target via undo clears the problem and makes the reference valid again
      expect(editor.undo().ok).toBe(true);
      expect(editor.undo().ok).toBe(true);
      expect(buildDataConfigProblems(editor.getSnapshot())).toEqual([]);
      expect(isNodeMotionTargetMissing(editor.getSnapshot(), "marker", getNodeMotions(editor.getSnapshot().nodes.marker)[0])).toBe(false);
    } finally {
      editor.dispose();
    }
  });

  it("tracks a moving target with follow axes/offset/damping and look-at axis constraints in preview and presentation", async () => {
    const glb = encodeGlb({
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ name: "Unit" }]
    });
    const editor = createEditor();
    try {
      for (const [objectId, name, position] of [
        ["agv", "AGV", [0, 0, 0]],
        ["marker-xz", "MarkerXZ", [0, 1.5, 0]],
        ["marker-smooth", "MarkerSmooth", [0, 0, 0]],
        ["detector-y", "DetectorY", [0, 0, 0]],
        ["detector-free", "DetectorFree", [0, 0, 0]],
        ["detector-x", "DetectorX", [0, 0, 0]]
      ] as const) {
        expect(editor.dispatch({
          type: "import-glb",
          objectId,
          name,
          asset: { id: `${objectId}-asset` },
          transform: { position: [...position], rotation: [0, 0, 0], scale: [1, 1, 1] }
        }).ok).toBe(true);
      }

      // AGV moves in 3D from (0,0,0) to (4,2,4) over 2 seconds on presentation enter
      expect(editor.dispatch({
        type: "set-node-motion",
        nodeId: "agv",
        motion: {
          id: "agv-route",
          kind: "path",
          waypoints: [[0, 0, 0], [4, 2, 4]],
          startProgress: 0,
          endProgress: 1,
          timingMode: "duration",
          durationSeconds: 2,
          speed: 2,
          orientToPath: false,
          easing: "linear",
          playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" },
          trigger: { kind: "scene-load" }
        }
      }).ok).toBe(true);

      // XZ-constrained marker keeps base Y=1.5 while tracking AGV X and Z with offset [1, 99, -0.5]
      expect(editor.dispatch({
        type: "set-node-motion",
        nodeId: "marker-xz",
        motion: {
          kind: "follow",
          targetNodeId: "agv",
          axes: "xz",
          offset: [1, 99, -0.5],
          damping: 0
        }
      }).ok).toBe(true);

      // Smooth 3D marker tracks AGV with offset [0, 2, 0] and damping 0.5s
      expect(editor.dispatch({
        type: "set-node-motion",
        nodeId: "marker-smooth",
        motion: {
          kind: "follow",
          targetNodeId: "agv",
          axes: "xyz",
          offset: [0, 2, 0],
          damping: 0.5
        }
      }).ok).toBe(true);

      // Y-only detector pans horizontally (zero pitch/roll)
      expect(editor.dispatch({
        type: "set-node-motion",
        nodeId: "detector-y",
        motion: {
          kind: "look-at",
          targetNodeId: "agv",
          axis: "y",
          forwardAxis: "+z",
          damping: 0
        }
      }).ok).toBe(true);

      // Free 3D detector aims directly at AGV in 3D
      expect(editor.dispatch({
        type: "set-node-motion",
        nodeId: "detector-free",
        motion: {
          kind: "look-at",
          targetNodeId: "agv",
          axis: "all",
          forwardAxis: "+z",
          damping: 0
        }
      }).ok).toBe(true);

      // X-only detector tilts only around X in the Y-Z plane
      expect(editor.dispatch({
        type: "set-node-motion",
        nodeId: "detector-x",
        motion: {
          kind: "look-at",
          targetNodeId: "agv",
          axis: "x",
          forwardAxis: "+z",
          damping: 0
        }
      }).ok).toBe(true);

      const harness = createMotionRuntimeHarness(glb, "memory://unit.glb");
      const runtime = harness.mount(editor);
      await runtime.project();
      harness.frame(0);

      // Edit preview moves marker-xz immediately to target + offset (keeping base Y=1.5), and restores on stop
      expect(editor.dispatch({ type: "select-node", nodeId: "marker-xz" }).ok).toBe(true);
      await runtime.project();
      harness.frame(10);
      expect(runtime.getNodeMotionPreviewState!("marker-xz", 0)).toBe("ready");
      expect(runtime.startNodeMotionPreview!("marker-xz", 0)).toBe(true);
      harness.frame(20);
      const markerXzObj = runtime.getNodeTarget("marker-xz")!;
      expect(markerXzObj.position.x).toBeCloseTo(1, 3);
      expect(markerXzObj.position.y).toBeCloseTo(1.5, 3);
      expect(markerXzObj.position.z).toBeCloseTo(-0.5, 3);
      runtime.stopNodeMotionPreview!();
      expect(markerXzObj.position.toArray()).toEqual([0, 1.5, 0]);
      harness.frame(30);

      // Presentation mode: AGV moves along path; markers & detectors track it on the same frame
      runtime.setPresentationMode!(true);
      harness.frame(100);
      harness.frame(1100); // AGV is halfway at (2, 1, 2)
      const agvObj = runtime.getNodeTarget("agv")!;
      expect(agvObj.position.x).toBeCloseTo(2, 3);
      expect(agvObj.position.y).toBeCloseTo(1, 3);
      expect(agvObj.position.z).toBeCloseTo(2, 3);

      // MarkerXZ keeps base Y=1.5 and tracks AGV X/Z with offset [1, *, -0.5] on the exact same frame
      expect(markerXzObj.position.x).toBeCloseTo(3, 3);
      expect(markerXzObj.position.y).toBeCloseTo(1.5, 3);
      expect(markerXzObj.position.z).toBeCloseTo(1.5, 3);

      // MarkerSmooth lags smoothly behind desired (2, 3, 2) due to damping=0.5
      const markerSmoothObj = runtime.getNodeTarget("marker-smooth")!;
      expect(markerSmoothObj.position.x).toBeGreaterThan(0.5);
      expect(markerSmoothObj.position.x).toBeLessThan(2);
      expect(markerSmoothObj.position.y).toBeGreaterThan(1);
      expect(markerSmoothObj.position.y).toBeLessThan(3);

      // Advance to t=2100 (AGV reaches (4, 2, 4))
      harness.frame(2100);
      expect(agvObj.position.x).toBeCloseTo(4, 3);
      expect(agvObj.position.y).toBeCloseTo(2, 3);
      expect(agvObj.position.z).toBeCloseTo(4, 3);
      expect(markerXzObj.position.x).toBeCloseTo(5, 3);
      expect(markerXzObj.position.y).toBeCloseTo(1.5, 3);
      expect(markerXzObj.position.z).toBeCloseTo(3.5, 3);

      // DetectorY forward (+Z) points horizontally along (sqrt(2)/2, 0, sqrt(2)/2) with Y=0
      const detectorYForward = new Vector3(0, 0, 1).applyQuaternion(runtime.getNodeTarget("detector-y")!.quaternion);
      expect(detectorYForward.x).toBeCloseTo(Math.SQRT1_2, 3);
      expect(detectorYForward.y).toBeCloseTo(0, 3);
      expect(detectorYForward.z).toBeCloseTo(Math.SQRT1_2, 3);

      // DetectorFree forward (+Z) points directly at (4, 2, 4) normalized = (2/3, 1/3, 2/3)
      const detectorFreeForward = new Vector3(0, 0, 1).applyQuaternion(runtime.getNodeTarget("detector-free")!.quaternion);
      expect(detectorFreeForward.x).toBeCloseTo(4 / 6, 3);
      expect(detectorFreeForward.y).toBeCloseTo(2 / 6, 3);
      expect(detectorFreeForward.z).toBeCloseTo(4 / 6, 3);

      // DetectorX forward (+Z) tilts only in the Y-Z plane toward (0, 2, 4) normalized
      const detectorXForward = new Vector3(0, 0, 1).applyQuaternion(runtime.getNodeTarget("detector-x")!.quaternion);
      const yzLen = Math.hypot(2, 4);
      expect(detectorXForward.x).toBeCloseTo(0, 3);
      expect(detectorXForward.y).toBeCloseTo(2 / yzLen, 3);
      expect(detectorXForward.z).toBeCloseTo(4 / yzLen, 3);

      // After AGV settles, smooth marker converges to (4, 4, 4)
      harness.frame(6100);
      expect(markerSmoothObj.position.x).toBeCloseTo(4, 2);
      expect(markerSmoothObj.position.y).toBeCloseTo(4, 2);
      expect(markerSmoothObj.position.z).toBeCloseTo(4, 2);

      // Exiting presentation mode restores every node to its authored edit transform
      runtime.setPresentationMode!(false);
      expect(markerXzObj.position.toArray()).toEqual([0, 1.5, 0]);
      expect(markerSmoothObj.position.toArray()).toEqual([0, 0, 0]);
      expect(new Vector3(0, 0, 1).applyQuaternion(runtime.getNodeTarget("detector-y")!.quaternion).z).toBeCloseTo(1, 3);
      expect(new Vector3(0, 0, 1).applyQuaternion(runtime.getNodeTarget("detector-free")!.quaternion).z).toBeCloseTo(1, 3);
    } finally {
      editor.dispose();
    }
  });

  it("enforces property control for follow and look-at, round-trips through .ek3d, and recovers when target returns", async () => {
    const glb = encodeGlb({
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ name: "Unit" }]
    });
    const payload = { items: [{ id: "mapped-01", value: 40 }] };
    const executor: DataRequestExecutor = async (): Promise<DataResponseDescriptor> => ({
      ok: true,
      status: 200,
      body: JSON.stringify(payload)
    });
    const editor = createEditor({ executor });
    try {
      for (const [objectId, name, position] of [
        ["target", "Target", [5, 0, 0]],
        ["tracker", "Tracker", [0, 0, 0]],
        ["mapped", "MappedTracker", [0, 0, 0]]
      ] as const) {
        const imported = await editor.importGlbAsset({
          objectId,
          name,
          asset: { id: `${objectId}-asset`, kind: "glb", label: `${objectId}.glb`, source: glb },
          loader: { load: async () => (await new GLTFLoader().parseAsync(glb.buffer, "")).scene }
        });
        expect(imported.ok).toBe(true);
        if (position[0] !== 0 || position[1] !== 0 || position[2] !== 0) {
          expect(editor.dispatch({
            type: "set-node-transform",
            nodeId: objectId,
            transform: { position: [...position], rotation: [0, 0, 0], scale: [1, 1, 1] }
          }).ok).toBe(true);
        }
      }

      // Tracker runs follow (position) + look-at (rotation) in parallel, plus a click-triggered fixed-rotation handoff
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "tracker",
        motions: [
          {
            id: "tracker-follow",
            kind: "follow",
            targetNodeId: "target",
            axes: "xyz",
            offset: [0, 2, 0],
            damping: 0
          },
          {
            id: "tracker-look",
            kind: "look-at",
            targetNodeId: "target",
            axis: "y",
            forwardAxis: "+z",
            damping: 0
          },
          {
            id: "tracker-override",
            kind: "fixed-rotation",
            axis: "y",
            degrees: 180,
            durationSeconds: 1,
            easing: "linear",
            playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" },
            trigger: { kind: "click" }
          }
        ]
      }).ok).toBe(true);

      // Bind real-time data mapping on "mapped" position -> real-time mapping wins over follow
      const connCmd = buildSaveDataConnectionCommand(editor.getSnapshot(), {
        id: "conn-1",
        name: "API",
        baseUrl: "https://api.example.test",
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 5000
      });
      expect(connCmd.ok).toBe(true);
      expect(editor.dispatch(connCmd.ok ? connCmd.command : { type: "select-node", nodeId: null }).ok).toBe(true);
      const queryCmd = buildSaveDataQueryCommand(editor.getSnapshot(), {
        id: "query-1",
        name: "Live",
        connectionId: "conn-1",
        path: "/live",
        parameters: [],
        mapping: {
          mode: "array",
          root: [{ kind: "key", key: "items" }],
          identity: { kind: "path", path: [{ kind: "key", key: "id" }], valueType: "string" },
          displayName: null,
          observedAt: null,
          sourceQuality: null,
          properties: [{
            key: "value",
            label: "Value",
            type: "number",
            nullable: false,
            unit: "",
            source: [{ kind: "key", key: "value" }],
            transform: { kind: "raw" },
            range: null,
            allowed: null
          }]
        },
        updatePolicy: createDefaultDataQueryUpdatePolicy()
      });
      expect(queryCmd.ok).toBe(true);
      expect(editor.dispatch(queryCmd.ok ? queryCmd.command : { type: "select-node", nodeId: null }).ok).toBe(true);
      const bindingCmd = buildSaveDataObjectBindingCommand(editor.getSnapshot(), {
        objectNodeId: "mapped",
        queryId: "query-1",
        deviceId: "mapped-01",
        enabled: true,
        details: [{ key: "value" }]
      });
      expect(bindingCmd.ok).toBe(true);
      expect(editor.dispatch(bindingCmd.ok ? bindingCmd.command : { type: "select-node", nodeId: null }).ok).toBe(true);
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "mapped",
        motions: [
          {
            kind: "data-mapping",
            propertyKey: "value",
            property: "position",
            axis: "x",
            inputMin: 0,
            inputMax: 100,
            outputMin: 0,
            outputMax: 10,
            clamp: true
          },
          {
            kind: "follow",
            targetNodeId: "target",
            axes: "xyz",
            offset: [0, 3, 0],
            damping: 0
          }
        ]
      }).ok).toBe(true);

      const harness = createMotionRuntimeHarness(glb, "memory://unit.glb");
      const runtime = harness.mount(editor);
      await runtime.project();
      harness.frame(0);

      runtime.setPresentationMode!(true);
      await editor.getDataService!().refreshPreview();
      harness.frame(10);

      // Parallel follow + look-at on tracker: moves to (5, 2, 0)
      const trackerObj = runtime.getNodeTarget("tracker")!;
      expect(trackerObj.position.x).toBeCloseTo(5, 3);
      expect(trackerObj.position.y).toBeCloseTo(2, 3);

      // Real-time data mapping controls mapped.x = 4 (40/100 * 10); follow is blocked on position channel!
      const mappedObj = runtime.getNodeTarget("mapped")!;
      expect(mappedObj.position.x).toBeCloseTo(4, 3);
      expect(mappedObj.position.y).toBeCloseTo(0, 3);

      // Trigger fixed-rotation on tracker -> evicts look-at on rotation channel while follow keeps position channel!
      expect(runtime.triggerPresentationNode!("tracker", "tracker-override")).toBe(true);
      harness.frame(100);
      harness.frame(1100);
      expect(trackerObj.position.x).toBeCloseTo(5, 3);
      expect(trackerObj.position.y).toBeCloseTo(2, 3);
      const overriddenForward = new Vector3(0, 0, 1).applyQuaternion(trackerObj.quaternion);
      expect(overriddenForward.z).toBeCloseTo(-1, 2);

      runtime.setPresentationMode!(false);
      editor.getDataService!().stopPreview();

      // Missing target runtime state -> reports target-missing, blocks preview, and recovers when target is restored
      expect(editor.dispatch({ type: "select-node", nodeId: "tracker" }).ok).toBe(true);
      expect(editor.dispatch({ type: "delete-nodes", nodeIds: ["target"] }).ok).toBe(true);
      await runtime.project();
      expect(runtime.getNodeMotionPreviewState!("tracker", 0)).toBe("target-missing");
      expect(runtime.getNodeMotionPreviewState!("tracker", 1)).toBe("target-missing");
      expect(runtime.startNodeMotionPreview!("tracker", 0)).toBe(false);
      expect(buildDataConfigProblems(editor.getSnapshot()).some((p) => p.code === "config-motion-target-missing")).toBe(true);

      // Undo restores target -> preview state returns to ready
      expect(editor.undo().ok).toBe(true);
      await runtime.project();
      expect(runtime.getNodeMotionPreviewState!("tracker", 0)).toBe("ready");
      expect(runtime.getNodeMotionPreviewState!("tracker", 1)).toBe("ready");

      // Export .ek3d and restore in a fresh editor -> target references survive and track immediately
      const exported = editor.exportProject();
      expect(exported.ok).toBe(true);
      const restored = createEditor();
      try {
        expect(restored.importProject(new Uint8Array(exported.packageBytes!)).ok).toBe(true);
        const restoredHarness = createMotionRuntimeHarness(glb, "memory://unit.glb");
        const restoredRuntime = restoredHarness.mount(restored);
        await restoredRuntime.project();
        restoredHarness.frame(0);
        restoredRuntime.setPresentationMode!(true);
        restoredHarness.frame(10);
        expect(restoredRuntime.getNodeTarget("tracker")!.position.x).toBeCloseTo(5, 3);
        expect(restoredRuntime.getNodeTarget("tracker")!.position.y).toBeCloseTo(2, 3);
      } finally {
        restored.dispose();
      }
    } finally {
      editor.dispose();
    }
  });

  it("handles rotated parent space, look-at damping, path rotation yielding to look-at, and placeholder target diagnostics", async () => {
    const glb = encodeGlb({
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ name: "Unit" }]
    });
    const editor = createEditor();
    try {
      expect(editor.dispatch({
        type: "create-group",
        nodeId: "mount-group",
        name: "MountGroup",
        transform: { position: [2, 0, 0], rotation: [0, Math.PI / 2, 0], scale: [1, 1, 1] }
      }).ok).toBe(true);
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "target",
        name: "Target",
        asset: { id: "target-asset" },
        transform: { position: [6, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }
      }).ok).toBe(true);
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "child-marker",
        name: "ChildMarker",
        asset: { id: "marker-asset" },
        parentId: "mount-group",
        transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }
      }).ok).toBe(true);
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "turret",
        name: "Turret",
        asset: { id: "turret-asset" },
        transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }
      }).ok).toBe(true);

      // ChildMarker under rotated/translated MountGroup follows Target with offset [0, 1, 0]
      expect(editor.dispatch({
        type: "set-node-motion",
        nodeId: "child-marker",
        motion: {
          kind: "follow",
          targetNodeId: "target",
          axes: "xyz",
          offset: [0, 1, 0],
          damping: 0
        }
      }).ok).toBe(true);

      // Turret moves along a path with orientToPath=true, then yields rotation when look-at (with damping) triggers
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "turret",
        motions: [
          {
            id: "turret-path",
            kind: "path",
            waypoints: [[0, 0, 0], [0, 0, 6]],
            startProgress: 0,
            endProgress: 1,
            timingMode: "duration",
            durationSeconds: 2,
            speed: 3,
            orientToPath: true,
            forwardAxis: "+z",
            easing: "linear",
            playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" },
            trigger: { kind: "scene-load" }
          },
          {
            id: "turret-aim",
            kind: "look-at",
            targetNodeId: "target",
            axis: "y",
            forwardAxis: "+z",
            damping: 0.4,
            trigger: { kind: "click" }
          }
        ]
      }).ok).toBe(true);

      let allowTargetLoad = true;
      const frames = new Map<number, FrameRequestCallback>();
      let handle = 0;
      const frame = (time: number) => {
        expect(frames.size).toBe(1);
        const pending = [...frames.values()][0]!;
        frames.clear();
        pending(time);
      };
      const runtime = editor.mountRuntime({
        container: document.createElement("div"),
        resolver: new AssetResolverBridge((asset) => {
          if (asset.id === "target-asset" && !allowTargetLoad) {
            return null;
          }
          return { uri: `memory://${asset.id}.glb` };
        }),
        loader: { load: async () => (await new GLTFLoader().parseAsync(glb.buffer, "")).scene },
        rendererFactory: (container) => ({
          domElement: container.ownerDocument.createElement("canvas"),
          setSize() {}, render() {}, dispose() {}
        }),
        scheduleFrame: (callback) => {
          frames.set(++handle, callback);
          return handle;
        },
        cancelFrame: (id) => { frames.delete(id); }
      });
      await runtime.project();
      // Start presentation immediately before any render pass so rotated/translated MountGroup
      // world matrix must be refreshed by follow math on frame 0 (no stale parent matrix).
      runtime.setPresentationMode!(true);
      frame(0);
      const childWorldFrame0 = runtime.getNodeTarget("child-marker")!.getWorldPosition(new Vector3());
      expect(childWorldFrame0.x).toBeCloseTo(6, 3);
      expect(childWorldFrame0.y).toBeCloseTo(1, 3);
      expect(childWorldFrame0.z).toBeCloseTo(0, 3);
      frame(1000); // Turret halfway along +Z at (0,0,3), ChildMarker world position matches Target + (0,1,0) = (6,1,0)

      const childWorld = runtime.getNodeTarget("child-marker")!.getWorldPosition(new Vector3());
      expect(childWorld.x).toBeCloseTo(6, 3);
      expect(childWorld.y).toBeCloseTo(1, 3);
      expect(childWorld.z).toBeCloseTo(0, 3);

      const turretObj = runtime.getNodeTarget("turret")!;
      expect(turretObj.position.z).toBeCloseTo(3, 3);

      // Trigger look-at on Turret: path keeps position (advances to z=6), while look-at smoothly takes rotation!
      expect(runtime.triggerPresentationNode!("turret", "turret-aim")).toBe(true);
      frame(1100); // First frame of look-at with damping=0.4 (dt=0 -> smooth start, no teleport)
      const fwdStart = new Vector3(0, 0, 1).applyQuaternion(turretObj.quaternion);
      expect(fwdStart.z).toBeCloseTo(1, 2);

      frame(1500); // dt=0.4s -> partially turned (~80° of ~127°) toward Target at (6,0,0), still has positive Z
      const fwdMid = new Vector3(0, 0, 1).applyQuaternion(turretObj.quaternion);
      expect(fwdMid.x).toBeGreaterThan(0.5);
      expect(fwdMid.z).toBeGreaterThan(0.05);

      frame(2000); // Turret reaches path end (0,0,6) while continuing to aim at (6,0,0)
      expect(turretObj.position.z).toBeCloseTo(6, 3);
      frame(6000); // Converged aiming from (0,0,6) toward (6,0,0) => direction (sqrt(2)/2, 0, -sqrt(2)/2)
      const fwdEnd = new Vector3(0, 0, 1).applyQuaternion(turretObj.quaternion);
      expect(fwdEnd.x).toBeCloseTo(Math.SQRT1_2, 2);
      expect(fwdEnd.y).toBeCloseTo(0, 3);
      expect(fwdEnd.z).toBeCloseTo(-Math.SQRT1_2, 2);

      runtime.setPresentationMode!(false);

      // When target's asset fails to load (runtime placeholder), preview state reports target-missing!
      allowTargetLoad = false;
      runtime.dispose();
      const missingRuntime = editor.mountRuntime({
        container: document.createElement("div"),
        resolver: new AssetResolverBridge((asset) => {
          if (asset.id === "target-asset" && !allowTargetLoad) {
            return null;
          }
          return { uri: `memory://${asset.id}.glb` };
        }),
        loader: { load: async () => (await new GLTFLoader().parseAsync(glb.buffer, "")).scene },
        rendererFactory: (container) => ({
          domElement: container.ownerDocument.createElement("canvas"),
          setSize() {}, render() {}, dispose() {}
        }),
        scheduleFrame: (callback) => {
          frames.set(++handle, callback);
          return handle;
        },
        cancelFrame: (id) => { frames.delete(id); }
      });
      await missingRuntime.project();
      expect(missingRuntime.getNodeMotionPreviewState!("child-marker", 0)).toBe("target-missing");
      expect(missingRuntime.getNodeMotionPreviewState!("turret", 1)).toBe("target-missing");
    } finally {
      editor.dispose();
    }
  });

  it("validates, evaluates, resolves, persists, undoes, and diagnoses glb-clip motions", () => {
    expect(NODE_MOTION_KINDS).toContain("glb-clip");

    const clipMotion: GlbClipMotion = {
      id: "lift-clip",
      kind: "glb-clip",
      clipName: "LiftForks",
      clipIndex: 0,
      speed: 2,
      playback: { mode: "ping-pong", delaySeconds: 0.5, endBehavior: "hold" },
      repetitions: 2,
      trigger: { kind: "click" }
    };
    expect(getNodeMotionPropertyChannel(clipMotion)).toBe("glb-clip");
    expect(getNodeMotionPropertyChannels(clipMotion)).toEqual(["glb-clip"]);
    expect(resolveNodeMotionTrigger(clipMotion)).toEqual({ kind: "click" });

    // Pure clip resolution: exact match, duplicate name disambiguation, index shift by name, missing name never silently falls back to wrong clip
    const v1Clips = [
      { id: "animations/0", index: 0, name: "LiftForks" },
      { id: "animations/1", index: 1, name: "TiltMast" },
      { id: "animations/2", index: 2, name: "TiltMast" },
      { id: "animations/3", index: 3 }
    ];
    expect(resolveGlbAnimationClip(v1Clips, { clipName: "LiftForks", clipIndex: 0 })?.index).toBe(0);
    expect(resolveGlbAnimationClip(v1Clips, { clipName: "TiltMast", clipIndex: 2 })?.index).toBe(2);
    expect(resolveGlbAnimationClip(v1Clips, { clipIndex: 3 })?.index).toBe(3);
    const reorderedClips = [
      { id: "animations/0", index: 0, name: "Drive" },
      { id: "animations/1", index: 1, name: "LiftForks" }
    ];
    expect(resolveGlbAnimationClip(reorderedClips, { clipName: "LiftForks", clipIndex: 0 })?.index).toBe(1);
    expect(resolveGlbAnimationClip([{ id: "animations/0", index: 0, name: "Drive" }], { clipName: "LiftForks", clipIndex: 0 })).toBeNull();

    // Pure frame evaluator: once, loop (infinite + finite), ping-pong (infinite + finite), delay, speed, hold/reset
    expect(evaluateGlbClipFrame(250, 2, 2, { mode: "once", delaySeconds: 0.5, endBehavior: "hold" })).toEqual({
      clipTimeSeconds: 0, active: true, inDelay: true, inFirstLeg: true, handoffProgress: 0, resetToBase: false
    });
    expect(evaluateGlbClipFrame(1000, 2, 2, { mode: "once", delaySeconds: 0.5, endBehavior: "hold" })).toMatchObject({
      clipTimeSeconds: 1, active: true, inDelay: false, inFirstLeg: true, resetToBase: false
    });
    expect(evaluateGlbClipFrame(1500, 2, 2, { mode: "once", delaySeconds: 0.5, endBehavior: "hold" })).toMatchObject({
      clipTimeSeconds: 2, active: false, resetToBase: false
    });
    expect(evaluateGlbClipFrame(1500, 2, 2, { mode: "once", delaySeconds: 0.5, endBehavior: "reset" })).toMatchObject({
      clipTimeSeconds: 2, active: false, resetToBase: true
    });
    // Loop x2 at 2x speed on 2s clip -> finishes at 2.0s wall clock
    expect(evaluateGlbClipFrame(1250, 2, 2, { mode: "loop", delaySeconds: 0, endBehavior: "hold" }, 2)).toMatchObject({
      clipTimeSeconds: 0.5, active: true, inFirstLeg: false, resetToBase: false
    });
    expect(evaluateGlbClipFrame(2000, 2, 2, { mode: "loop", delaySeconds: 0, endBehavior: "hold" }, 2)).toMatchObject({
      clipTimeSeconds: 2, active: false, resetToBase: false
    });
    expect(evaluateGlbClipFrame(2000, 2, 2, { mode: "loop", delaySeconds: 0, endBehavior: "reset" }, 2)).toMatchObject({
      clipTimeSeconds: 2, active: false, resetToBase: true
    });
    // Ping-pong x1 at 2x speed on 2s clip -> peak at 1.0s (clipTime=2), return halfway at 1.5s (clipTime=1), done at 2.0s (clipTime=0)
    expect(evaluateGlbClipFrame(1000, 2, 2, { mode: "ping-pong", delaySeconds: 0, endBehavior: "hold" }, 1)).toMatchObject({
      clipTimeSeconds: 2, active: true
    });
    expect(evaluateGlbClipFrame(1500, 2, 2, { mode: "ping-pong", delaySeconds: 0, endBehavior: "hold" }, 1)).toMatchObject({
      clipTimeSeconds: 1, active: true
    });
    expect(evaluateGlbClipFrame(2000, 2, 2, { mode: "ping-pong", delaySeconds: 0, endBehavior: "hold" }, 1)).toMatchObject({
      clipTimeSeconds: 0, active: false, resetToBase: false
    });

    const manifest = createGlbImportManifest({
      gltf: {
        parser: {
          json: {
            asset: { version: "2.0" },
            nodes: [{ name: "Fork" }, { name: "Mast" }],
            animations: [
              { name: "LiftForks", channels: [{}], samplers: [{}] },
              { name: "TiltMast", channels: [{}], samplers: [{}] }
            ]
          }
        }
      }
    });

    const editor = createEditor();
    try {
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "forklift",
        name: "Forklift",
        expandImportedTargets: true,
        asset: {
          id: "forklift-asset",
          metadata: attachGlbImportManifestMetadata(undefined, manifest)
        }
      }).ok).toBe(true);

      const forkNode = Object.values(editor.getSnapshot().nodes).find(
        (node) => node.kind === "imported" && node.name === "Fork"
      )!;
      expect(supportsNodeGlbClipMotion(editor.getSnapshot().nodes.forklift)).toBe(true);
      expect(supportsNodeGlbClipMotion(forkNode)).toBe(false);

      // Imported subnode cannot author glb-clip; GLB owner object can
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: forkNode.id,
        motions: [clipMotion]
      }).ok).toBe(false);

      const created = createNodeMotionForNode("glb-clip", editor.getSnapshot(), "forklift") as GlbClipMotion;
      expect(created).toEqual({ kind: "glb-clip", clipName: "LiftForks", clipIndex: 0, speed: 1 });
      expect(getGlbAnimationClipsFromSnapshot(editor.getSnapshot(), "forklift").map((c) => c.name)).toEqual([
        "LiftForks",
        "TiltMast"
      ]);

      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "forklift",
        motions: [clipMotion]
      }).ok).toBe(true);
      expect(validateSceneSnapshot(editor.getSnapshot()).ok).toBe(true);
      expect(isNodeMotionClipResolvedInSnapshot(editor.getSnapshot(), "forklift", clipMotion)).toBe(true);
      expect(isNodeMotionClipMissing(editor.getSnapshot(), "forklift", clipMotion)).toBe(false);
      expect(buildDataConfigProblems(editor.getSnapshot())).toEqual([]);

      // Field updates: select second clip, change mode to once (strips repetitions), set invalid values
      const switchedClip = updateNodeMotionField(clipMotion, "motion.clip", "animations/1", {
        snapshot: editor.getSnapshot(),
        nodeId: "forklift"
      }) as GlbClipMotion;
      expect(switchedClip).toMatchObject({ clipName: "TiltMast", clipIndex: 1 });

      const switchedOnce = updateNodeMotionField(switchedClip, "motion.playbackMode", "once", {
        snapshot: editor.getSnapshot(),
        nodeId: "forklift"
      }) as GlbClipMotion;
      expect(switchedOnce.playback?.mode).toBe("once");
      expect(switchedOnce.repetitions).toBeUndefined();

      const onceFields = buildNodeMotionFields(switchedOnce, "ready", { snapshot: editor.getSnapshot(), nodeId: "forklift" });
      expect(onceFields.some((f) => f.id === "motion.repetitions")).toBe(false);
      expect(onceFields.some((f) => f.id === "motion.endBehavior")).toBe(true);

      const infiniteLoop = updateNodeMotionField(clipMotion, "motion.repetitions", "0", {
        snapshot: editor.getSnapshot(),
        nodeId: "forklift"
      }) as GlbClipMotion;
      expect(infiniteLoop.repetitions).toBeUndefined();
      const infFields = buildNodeMotionFields(infiniteLoop, "ready", { snapshot: editor.getSnapshot(), nodeId: "forklift" });
      expect(infFields.some((f) => f.id === "motion.repetitions")).toBe(true);
      expect(infFields.some((f) => f.id === "motion.endBehavior")).toBe(false);

      expect(updateNodeMotionField(clipMotion, "motion.clipSpeed", "0")).toBeNull();
      expect(updateNodeMotionField(clipMotion, "motion.clipSpeed", "-1")).toBeNull();
      expect(updateNodeMotionField(clipMotion, "motion.repetitions", "-1")).toBeNull();
      expect(updateNodeMotionField(clipMotion, "motion.repetitions", "1.5")).toBeNull();

      // Snapshot validation rejects malformed glb-clip motions
      const invalidCases: unknown[] = [
        { ...DEFAULT_GLB_CLIP_MOTION, speed: 0 },
        { ...DEFAULT_GLB_CLIP_MOTION, speed: -2 },
        { ...DEFAULT_GLB_CLIP_MOTION, clipName: "   " },
        { ...DEFAULT_GLB_CLIP_MOTION, clipIndex: -1 },
        { ...DEFAULT_GLB_CLIP_MOTION, clipIndex: 0.5 },
        { ...DEFAULT_GLB_CLIP_MOTION, repetitions: 2 },
        { ...DEFAULT_GLB_CLIP_MOTION, playback: { mode: "loop", delaySeconds: 0, endBehavior: "hold" }, repetitions: 0 },
        { ...DEFAULT_GLB_CLIP_MOTION, playback: { mode: "loop", delaySeconds: 0, endBehavior: "hold" }, repetitions: 1.5 }
      ];
      for (const bad of invalidCases) {
        const candidate = structuredClone(editor.getSnapshot());
        (candidate.nodes.forklift as Extract<typeof candidate.nodes.forklift, { kind: "object" }>).motion = bad as NodeMotion;
        expect(validateSceneSnapshot(candidate).ok).toBe(false);
      }

      // Undo/redo works cleanly
      expect(editor.undo().ok).toBe(true);
      expect(getNodeMotions(editor.getSnapshot().nodes.forklift)).toEqual([]);
      expect(editor.redo().ok).toBe(true);
      expect(getNodeMotions(editor.getSnapshot().nodes.forklift)).toEqual([clipMotion]);
    } finally {
      editor.dispose();
    }
  });

  it("previews and plays multi-clip forklift GLB with speed, loop/ping-pong repetitions, hold/reset, and .ek3d round-trip", async () => {
    const forkliftGlb = createAnimatedForkliftGlb();
    const loader = createGlbParseLoader(forkliftGlb);
    const editor = createEditor();
    try {
      const imported = await editor.importGlbAsset({
        objectId: "forklift",
        name: "Forklift",
        expandImportedTargets: true,
        loader,
        asset: { id: "forklift-glb", kind: "glb", label: "forklift.glb", source: forkliftGlb }
      });
      expect(imported.ok).toBe(true);
      const forkNodeId = Object.values(editor.getSnapshot().nodes).find(
        (node) => node.kind === "imported" && node.name === "Fork"
      )!.id;
      const mastNodeId = Object.values(editor.getSnapshot().nodes).find(
        (node) => node.kind === "imported" && node.name === "Mast"
      )!.id;

      const harness = createAnimatedGlbRuntimeHarness(() => forkliftGlb);
      const runtime = harness.mount(editor);
      await runtime.project();
      expect(runtime.getGlbAnimationClips!("forklift").map((clip) => clip.name)).toEqual([
        "LiftForks",
        "TiltMast",
        "LowerForks",
        "LiftAndTilt"
      ]);

      // 1. Edit preview: LiftForks (2s, Fork.y 0 -> 2) at 2x speed, once + hold
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "forklift",
        motions: [{
          id: "lift",
          kind: "glb-clip",
          clipName: "LiftForks",
          clipIndex: 0,
          speed: 2,
          playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" },
          trigger: { kind: "click" }
        }]
      }).ok).toBe(true);
      expect(editor.dispatch({ type: "select-node", nodeId: "forklift" }).ok).toBe(true);
      await runtime.project();

      const forkObj = runtime.getNodeTarget(forkNodeId)!;
      const mastObj = runtime.getNodeTarget(mastNodeId)!;
      expect(forkObj.position.y).toBeCloseTo(0, 5);
      expect(runtime.startNodeMotionPreview!("forklift", 0)).toBe(true);
      harness.frame(0);
      expect(forkObj.position.y).toBeCloseTo(0, 4);
      harness.frame(500); // 0.5s * 2x = 1.0s clip time -> y = 1.0
      expect(forkObj.position.y).toBeCloseTo(1.0, 3);
      harness.frame(1000); // 1.0s * 2x = 2.0s clip time -> y = 2.0 (completed & held)
      expect(forkObj.position.y).toBeCloseTo(2.0, 3);
      expect(harness.frames.size).toBe(0);

      // Stopping edit preview restores edit pose cleanly
      runtime.stopNodeMotionPreview!();
      expect(forkObj.position.y).toBeCloseTo(0, 5);
      expect(mastObj.rotation.x).toBeCloseTo(0, 5);

      // 2. Ping-pong with 1 repetition at 2x speed -> lifts up to 2.0 at 1s, returns to 0.0 at 2s and stops
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "forklift",
        motions: [{
          id: "lift-cycle",
          kind: "glb-clip",
          clipName: "LiftForks",
          clipIndex: 0,
          speed: 2,
          playback: { mode: "ping-pong", delaySeconds: 0, endBehavior: "hold" },
          repetitions: 1,
          trigger: { kind: "click" }
        }]
      }).ok).toBe(true);
      await runtime.project();
      expect(runtime.startNodeMotionPreview!("forklift", 0)).toBe(true);
      harness.frame(0);
      harness.frame(1000); // Peak of round-trip
      expect(forkObj.position.y).toBeCloseTo(2.0, 3);
      harness.frame(1500); // Halfway back down
      expect(forkObj.position.y).toBeCloseTo(1.0, 3);
      harness.frame(2000); // Completed 1 round-trip -> stops at bottom
      expect(forkObj.position.y).toBeCloseTo(0.0, 3);
      expect(harness.frames.size).toBe(0);
      runtime.stopNodeMotionPreview!();

      // 3. Loop x2 with reset endBehavior -> resets back to edit pose after 2 cycles
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "forklift",
        motions: [{
          id: "lift-twice",
          kind: "glb-clip",
          clipName: "LiftForks",
          clipIndex: 0,
          speed: 2,
          playback: { mode: "loop", delaySeconds: 0, endBehavior: "reset" },
          repetitions: 2,
          trigger: { kind: "click" }
        }]
      }).ok).toBe(true);
      await runtime.project();
      expect(runtime.startNodeMotionPreview!("forklift", 0)).toBe(true);
      harness.frame(0);
      harness.frame(1500); // Middle of 2nd cycle (scaledTime=3.0 -> clipTime=1.0)
      expect(forkObj.position.y).toBeCloseTo(1.0, 3);
      harness.frame(2000); // Finished 2 cycles -> reset to edit pose (0)
      expect(forkObj.position.y).toBeCloseTo(0.0, 3);
      expect(harness.frames.size).toBe(0);
      runtime.stopNodeMotionPreview!();

      // 4. Configure LiftForks (once + hold) for .ek3d export & presentation restore
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "forklift",
        motions: [{
          id: "lift",
          kind: "glb-clip",
          clipName: "LiftForks",
          clipIndex: 0,
          speed: 2,
          playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" },
          trigger: { kind: "click" }
        }]
      }).ok).toBe(true);
      const exported = editor.exportProject();
      expect(exported.ok).toBe(true);

      const restoredEditor = createEditor();
      try {
        expect(restoredEditor.importProject(new Uint8Array(exported.packageBytes!)).ok).toBe(true);
        const restoredHarness = createAnimatedGlbRuntimeHarness(() => forkliftGlb);
        const restoredRuntime = restoredHarness.mount(restoredEditor);
        await restoredRuntime.project();

        const restoredFork = restoredRuntime.getNodeTarget(forkNodeId)!;
        restoredRuntime.setPresentationMode!(true);
        expect(restoredRuntime.triggerPresentationNode!("forklift", "lift")).toBe(true);
        restoredHarness.frame(0);
        restoredHarness.frame(1000);
        expect(restoredFork.position.y).toBeCloseTo(2.0, 3);
        expect(restoredHarness.frames.size).toBe(0);

        // Exiting presentation mode restores edit state cleanly
        restoredRuntime.setPresentationMode!(false);
        expect(restoredFork.position.y).toBeCloseTo(0, 5);
      } finally {
        restoredEditor.dispose();
      }
    } finally {
      editor.dispose();
    }
  });

  it("enforces ADR 0002 property control: parallel clips/motions, real-time data-mapping precedence, and smooth same-property handoff", async () => {
    const forkliftGlb = createAnimatedForkliftGlb();
    const loader = createGlbParseLoader(forkliftGlb);
    const editor = createEditor();
    try {
      const imported = await editor.importGlbAsset({
        objectId: "forklift",
        name: "Forklift",
        expandImportedTargets: true,
        loader,
        asset: { id: "forklift-glb", kind: "glb", label: "forklift.glb", source: forkliftGlb }
      });
      expect(imported.ok).toBe(true);
      const forkNodeId = Object.values(editor.getSnapshot().nodes).find(
        (node) => node.kind === "imported" && node.name === "Fork"
      )!.id;
      const mastNodeId = Object.values(editor.getSnapshot().nodes).find(
        (node) => node.kind === "imported" && node.name === "Mast"
      )!.id;

      // Author parallel clips (LiftForks + TiltMast) + LowerForks + combined LiftAndTilt on forklift
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "forklift",
        motions: [
          { id: "lift", kind: "glb-clip", clipName: "LiftForks", clipIndex: 0, speed: 1, playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" } },
          { id: "tilt", kind: "glb-clip", clipName: "TiltMast", clipIndex: 1, speed: 1, playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" } },
          { id: "lower", kind: "glb-clip", clipName: "LowerForks", clipIndex: 2, speed: 1, playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" } },
          { id: "combo", kind: "glb-clip", clipName: "LiftAndTilt", clipIndex: 3, speed: 1, playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" } }
        ]
      }).ok).toBe(true);
      // Author parametric one-way translation on Fork (position) and fixed-rotation on Fork (rotation)
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: forkNodeId,
        motions: [
          { id: "fork-move", kind: "one-way-translation", axis: "y", distance: 4, durationSeconds: 1, easing: "linear" },
          { id: "fork-spin", kind: "fixed-rotation", axis: "y", degrees: 90, durationSeconds: 1, easing: "linear" }
        ]
      }).ok).toBe(true);

      const harness = createAnimatedGlbRuntimeHarness(() => forkliftGlb);
      const runtime = harness.mount(editor);
      await runtime.project();
      const forkObj = runtime.getNodeTarget(forkNodeId)!;
      const mastObj = runtime.getNodeTarget(mastNodeId)!;
      const baseMastQuat = mastObj.quaternion.clone();

      runtime.setPresentationMode!(true);

      // 1. Parallel non-conflicting clips (LiftForks on Fork.position + TiltMast on Mast.rotation) + Fork.rotation
      expect(runtime.triggerPresentationNode!("forklift", "lift")).toBe(true);
      expect(runtime.triggerPresentationNode!("forklift", "tilt")).toBe(true);
      expect(runtime.triggerPresentationNode!(forkNodeId, "fork-spin")).toBe(true);
      harness.frame(0);
      harness.frame(1000); // LiftForks at t=1s -> y=1.0; TiltMast at t=1s -> 30°; Fork spin -> 90°
      expect(forkObj.position.y).toBeCloseTo(1.0, 2);
      expect(mastObj.quaternion.angleTo(baseMastQuat) * (180 / Math.PI)).toBeCloseTo(30, 1);
      expect(forkObj.rotation.y * (180 / Math.PI)).toBeCloseTo(90, 1);

      // 2. Smooth same-property handoff: LowerForks (2 -> 0) triggered while Fork is at y = 1.0 (no jump to 2.0!)
      expect(runtime.triggerPresentationNode!("forklift", "lower")).toBe(true);
      harness.frame(1000); // First frame of LowerForks: stays at y = 1.0 (continuous handoff!)
      expect(forkObj.position.y).toBeCloseTo(1.0, 2);
      harness.frame(2000); // Midpoint of LowerForks (t=1s): smoothly between 1.0 and 0.0 -> 0.5
      expect(forkObj.position.y).toBeCloseTo(0.5, 2);
      harness.frame(3000); // End of LowerForks: arrives at 0.0
      expect(forkObj.position.y).toBeCloseTo(0.0, 2);

      // 3. GLB clip -> parametric motion handoff on Fork.position
      expect(runtime.triggerPresentationNode!("forklift", "lift")).toBe(true);
      harness.frame(3000);
      harness.frame(4000); // Fork at y = 1.0
      expect(forkObj.position.y).toBeCloseTo(1.0, 2);
      expect(runtime.triggerPresentationNode!(forkNodeId, "fork-move")).toBe(true);
      harness.frame(4000); // Parametric starts from y = 1.0
      expect(forkObj.position.y).toBeCloseTo(1.0, 2);
      harness.frame(4500); // Halfway from 1.0 to 4.0 -> 2.5
      expect(forkObj.position.y).toBeCloseTo(2.5, 2);

      // 4. Parametric -> GLB clip handoff on Fork.position
      expect(runtime.triggerPresentationNode!("forklift", "lower")).toBe(true);
      harness.frame(4500); // LowerForks starts from live y = 2.5 (no jump to 2.0!)
      expect(forkObj.position.y).toBeCloseTo(2.5, 2);
      harness.frame(6500); // Finishes cleanly at 0.0
      expect(forkObj.position.y).toBeCloseTo(0.0, 2);

      // 5. Re-triggering a partially-yielded multi-track GLB clip reclaims the yielded channel from a competing demo motion
      runtime.setPresentationMode!(false);
      runtime.setPresentationMode!(true);
      expect(runtime.triggerPresentationNode!("forklift", "combo")).toBe(true); // LiftAndTilt (Fork.position + Mast.rotation)
      harness.frame(0);
      harness.frame(500); // Fork y=1.0, Mast 15°
      expect(forkObj.position.y).toBeCloseTo(1.0, 2);
      // LowerForks takes over Fork.position, leaving LiftAndTilt holding only Mast.rotation
      expect(runtime.triggerPresentationNode!("forklift", "lower")).toBe(true);
      harness.frame(500);
      harness.frame(1500); // Fork moves down toward 0.5 while LiftAndTilt finishes Mast at 30°
      expect(forkObj.position.y).toBeCloseTo(0.5, 2);
      // Re-triggering LiftAndTilt reclaims Fork.position smoothly from 0.5 back up to 2.0!
      expect(runtime.triggerPresentationNode!("forklift", "combo")).toBe(true);
      harness.frame(1500);
      expect(forkObj.position.y).toBeCloseTo(0.5, 2);
      harness.frame(2500);
      expect(forkObj.position.y).toBeCloseTo(2.0, 2);

      // 6. Real-time data mapping takes precedence over GLB clip on Fork.position while non-conflicting Mast.rotation still plays
      runtime.setPresentationMode!(false);
      expect(forkObj.position.y).toBeCloseTo(0, 5);
      expect(mastObj.quaternion.angleTo(baseMastQuat)).toBeCloseTo(0, 5);

      runtime.setPresentationMode!(true);
      runtime.setDataMotionMappings!([{
        nodeId: forkNodeId,
        motionIndex: 0,
        property: "position",
        axis: "y",
        value: 1.75
      }]);
      expect(forkObj.position.y).toBeCloseTo(1.75, 4);

      // Pure Fork.position clip is blocked by active data-mapping
      expect(runtime.triggerPresentationNode!("forklift", "lift")).toBe(false);
      expect(forkObj.position.y).toBeCloseTo(1.75, 4);

      // Multi-track clip LiftAndTilt: Fork.position yields to data-mapping (stays 1.75), Mast.rotation still plays to 30°!
      expect(runtime.triggerPresentationNode!("forklift", "combo")).toBe(true);
      harness.frame(0);
      harness.frame(1000);
      expect(forkObj.position.y).toBeCloseTo(1.75, 4);
      expect(mastObj.quaternion.angleTo(baseMastQuat) * (180 / Math.PI)).toBeCloseTo(30, 1);

      // Exit presentation restores everything cleanly
      runtime.setPresentationMode!(false);
      expect(forkObj.position.y).toBeCloseTo(0, 5);
      expect(mastObj.quaternion.angleTo(baseMastQuat)).toBeCloseTo(0, 5);
    } finally {
      editor.dispose();
    }
  });

  it("preserves glb-clip config and reports locatable problems when asset replacement removes a clip, then recovers", async () => {
    const forkliftV1 = createAnimatedForkliftGlb();
    const forkliftV2NoLift = createForkliftWithoutLiftGlb();
    let currentGlb = forkliftV1;
    const editor = createEditor();
    try {
      const imported = await editor.importGlbAsset({
        objectId: "forklift",
        name: "Forklift",
        expandImportedTargets: true,
        loader: createGlbParseLoader(forkliftV1),
        asset: { id: "forklift-glb", kind: "glb", label: "forklift.glb", source: forkliftV1 }
      });
      expect(imported.ok).toBe(true);

      const savedClip: GlbClipMotion = {
        id: "lift",
        kind: "glb-clip",
        clipName: "LiftForks",
        clipIndex: 0,
        speed: 1.5,
        playback: { mode: "loop", delaySeconds: 0.2, endBehavior: "hold" },
        repetitions: 3
      };
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "forklift",
        motions: [savedClip]
      }).ok).toBe(true);

      const harness = createAnimatedGlbRuntimeHarness(() => currentGlb);
      const runtime = harness.mount(editor);
      await runtime.project();
      expect(runtime.getNodeMotionPreviewState!("forklift", 0)).toBe("ready");
      expect(runtime.getProblems().filter((p) => p.code === "motion-glb-clip-missing")).toEqual([]);

      // 1. Replace asset via reimportGlbAsset -> manifest updated, config preserved, config-motion-clip-missing reported
      currentGlb = forkliftV2NoLift;
      const reimported = await editor.reimportGlbAsset({
        assetId: "forklift-glb",
        ownerObjectId: "forklift",
        source: forkliftV2NoLift,
        loader: createGlbParseLoader(forkliftV2NoLift)
      });
      expect(reimported.ok).toBe(true);
      await runtime.project();

      // Saved config is preserved intact
      expect(getNodeMotions(editor.getSnapshot().nodes.forklift)).toEqual([savedClip]);
      expect(runtime.getNodeMotionPreviewState!("forklift", 0)).toBe("clip-missing");
      expect(isNodeMotionClipMissing(editor.getSnapshot(), "forklift", savedClip, runtime)).toBe(true);
      // Headless workbench reports config-motion-clip-missing (with assetId); live runtime reports motion-glb-clip-missing without duplicates
      const headlessProblems = buildWorkbenchModel(editor.getSnapshot()).problems.items;
      expect(headlessProblems.filter((p) => p.code === "config-motion-clip-missing")).toMatchObject([
        { code: "config-motion-clip-missing", assetId: "forklift-glb" }
      ]);
      const liveProblems = buildWorkbenchModel(editor.getSnapshot(), {
        runtimeReady: true,
        runtimeProblems: runtime.getProblems()
      }).problems.items;
      expect(liveProblems.filter((p) => p.code === "motion-glb-clip-missing")).toHaveLength(1);
      expect(liveProblems.filter((p) => p.code === "config-motion-clip-missing")).toHaveLength(0);

      // 2. Recovering via replaceAsset (without reimport) clears live workbench problems completely
      currentGlb = forkliftV1;
      const recoveredViaReplace = await editor.replaceAsset({
        assetId: "forklift-glb",
        kind: "glb",
        source: forkliftV1
      });
      expect(recoveredViaReplace.ok).toBe(true);
      await runtime.project();
      expect(runtime.getNodeMotionPreviewState!("forklift", 0)).toBe("ready");
      expect(
        buildWorkbenchModel(editor.getSnapshot(), {
          runtimeReady: true,
          runtimeProblems: runtime.getProblems()
        }).problems.items.filter((p) => p.code === "motion-glb-clip-missing" || p.code === "config-motion-clip-missing")
      ).toEqual([]);

      // 3. Restore original GLB via reimportGlbAsset -> config problem also clears
      const restored = await editor.reimportGlbAsset({
        assetId: "forklift-glb",
        ownerObjectId: "forklift",
        source: forkliftV1,
        loader: createGlbParseLoader(forkliftV1)
      });
      expect(restored.ok).toBe(true);
      await runtime.project();
      expect(runtime.getNodeMotionPreviewState!("forklift", 0)).toBe("ready");
      expect(buildDataConfigProblems(editor.getSnapshot())).toEqual([]);
      expect(runtime.getProblems().filter((p) => p.code === "motion-glb-clip-missing")).toEqual([]);

      // 4. Replace asset bytes via replaceAsset (without reimport manifest update) -> runtime reports motion-glb-clip-missing
      currentGlb = forkliftV2NoLift;
      const replaced = await editor.replaceAsset({
        assetId: "forklift-glb",
        kind: "glb",
        source: forkliftV2NoLift
      });
      expect(replaced.ok).toBe(true);
      await runtime.project();
      expect(getNodeMotions(editor.getSnapshot().nodes.forklift)).toEqual([savedClip]);
      expect(runtime.getNodeMotionPreviewState!("forklift", 0)).toBe("clip-missing");
      expect(runtime.getProblems().filter((p) => p.code === "motion-glb-clip-missing")).toMatchObject([
        {
          code: "motion-glb-clip-missing",
          target: { kind: "object", objectId: "forklift" },
          metadata: { nodeId: "forklift", motionIndex: 0, clipRef: "LiftForks" }
        }
      ]);
    } finally {
      editor.dispose();
    }
  });
});

describe("explode and reassemble motions", () => {
  it("evaluates normalized part offsets, staggered explode/reassemble frames, playback modes, and validates/persists/remaps explode config", () => {
    expect(NODE_MOTION_KINDS).toContain("explode");
    expect(NODE_MOTION_EXPLODE_ACTIONS).toEqual(["toggle", "explode", "reassemble"]);
    expect(DEFAULT_EXPLODE_MOTION).toMatchObject({
      kind: "explode",
      parts: [],
      durationSeconds: 1,
      staggerSeconds: 0.15,
      easing: "ease-in-out"
    });
    expect(getNodeMotionPropertyChannel(DEFAULT_EXPLODE_MOTION)).toBe("explode");

    // Offset normalizes arbitrary 3D direction vector before scaling by distance
    expect(computeExplodePartOffset([0, 2, 0], 1.5)).toEqual([0, 1.5, 0]);
    const diag = computeExplodePartOffset([3, 4, 0], 5);
    expect(diag[0]).toBeCloseTo(3, 6);
    expect(diag[1]).toBeCloseTo(4, 6);
    expect(diag[2]).toBeCloseTo(0, 6);

    // Pure staggered explode: 2 parts, duration=1s, stagger=0.5s -> total span=1.5s
    const onceHold = { mode: "once", delaySeconds: 0, endBehavior: "hold" } as const;
    expect(evaluateExplodeFrame(0, 2, 1, 0.5, "linear", onceHold, "explode")).toEqual({
      partProgress: [0, 0],
      active: true,
      inDelay: false,
      inFirstLeg: true,
      reversing: false,
      resetToBase: false
    });
    expect(evaluateExplodeFrame(500, 2, 1, 0.5, "linear", onceHold, "explode")).toEqual({
      partProgress: [0.5, 0],
      active: true,
      inDelay: false,
      inFirstLeg: true,
      reversing: false,
      resetToBase: false
    });
    expect(evaluateExplodeFrame(1000, 2, 1, 0.5, "linear", onceHold, "explode")).toEqual({
      partProgress: [1, 0.5],
      active: true,
      inDelay: false,
      inFirstLeg: true,
      reversing: false,
      resetToBase: false
    });
    expect(evaluateExplodeFrame(1500, 2, 1, 0.5, "linear", onceHold, "explode")).toEqual({
      partProgress: [1, 1],
      active: false,
      inDelay: false,
      inFirstLeg: true,
      reversing: false,
      resetToBase: false
    });

    // Reassemble reverses stagger order: part 1 starts at 0ms, part 0 starts at 500ms
    expect(evaluateExplodeFrame(500, 2, 1, 0.5, "linear", onceHold, "reassemble")).toEqual({
      partProgress: [0, 0.5],
      active: true,
      inDelay: false,
      inFirstLeg: true,
      reversing: false,
      resetToBase: false
    });
    expect(evaluateExplodeFrame(1000, 2, 1, 0.5, "linear", onceHold, "reassemble")).toEqual({
      partProgress: [0.5, 1],
      active: true,
      inDelay: false,
      inFirstLeg: true,
      reversing: false,
      resetToBase: false
    });
    expect(evaluateExplodeFrame(1500, 2, 1, 0.5, "linear", onceHold, "reassemble")).toEqual({
      partProgress: [1, 1],
      active: false,
      inDelay: false,
      inFirstLeg: true,
      reversing: false,
      resetToBase: false
    });

    // Delay + once reset
    const onceReset = { mode: "once", delaySeconds: 0.25, endBehavior: "reset" } as const;
    expect(evaluateExplodeFrame(100, 2, 1, 0.5, "linear", onceReset, "explode")).toMatchObject({
      partProgress: [0, 0],
      active: true,
      inDelay: true,
      resetToBase: false
    });
    expect(evaluateExplodeFrame(1750, 2, 1, 0.5, "linear", onceReset, "explode")).toMatchObject({
      partProgress: [0, 0],
      active: false,
      resetToBase: true
    });

    // Ping-pong: forward leg [0..1500ms] explodes, return leg [1500..3000ms] reassembles in reverse stagger
    const pingPong = { mode: "ping-pong", delaySeconds: 0, endBehavior: "hold" } as const;
    expect(evaluateExplodeFrame(2000, 2, 1, 0.5, "linear", pingPong, "explode")).toEqual({
      partProgress: [1, 0.5],
      active: true,
      inDelay: false,
      inFirstLeg: false,
      reversing: true,
      resetToBase: false
    });
    expect(evaluateExplodeFrame(2500, 2, 1, 0.5, "linear", pingPong, "explode")).toEqual({
      partProgress: [0.5, 0],
      active: true,
      inDelay: false,
      inFirstLeg: false,
      reversing: true,
      resetToBase: false
    });

    // Authoring via Editor: validation, undo/redo, duplicate remapping, .ek3d round-trip
    const editor = createEditor();
    const manifest = createGlbImportManifest({
      gltf: {
        parser: {
          json: {
            asset: { version: "2.0" },
            scenes: [{ nodes: [0, 1, 2] }],
            nodes: [{ name: "TopCover" }, { name: "Rotor" }, { name: "Base" }]
          }
        }
      }
    });
    expect(editor.dispatch({
      type: "import-glb",
      objectId: "motor",
      name: "Motor",
      expandImportedTargets: true,
      asset: {
        id: "motor-asset",
        source: new Uint8Array([103, 108, 84, 70]),
        metadata: attachGlbImportManifestMetadata(undefined, manifest)
      }
    }).ok).toBe(true);
    const snap = editor.getSnapshot();
    const coverId = Object.values(snap.nodes).find((n) => n.name === "TopCover")!.id;
    const rotorId = Object.values(snap.nodes).find((n) => n.name === "Rotor")!.id;
    const baseId = Object.values(snap.nodes).find((n) => n.name === "Base")!.id;

    expect(supportsNodeExplodeMotion(snap.nodes.motor)).toBe(true);
    expect(supportsNodeExplodeMotion(snap.nodes[coverId])).toBe(true);
    expect(isNodeMotionExplodePartResolved(snap, coverId)).toBe(true);
    expect(isNodeMotionExplodePartResolved(snap, "missing-part")).toBe(false);

    const explode: ExplodeMotion = {
      id: "explode-motor",
      kind: "explode",
      action: "toggle",
      parts: [
        { nodeId: coverId, direction: [0, 1, 0], distance: 2 },
        { nodeId: rotorId, direction: [1, 0, 0], distance: 1.5 },
        { nodeId: baseId, direction: [0, -1, 0], distance: 1 }
      ],
      durationSeconds: 0.8,
      staggerSeconds: 0.2,
      easing: "ease-out",
      playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" },
      trigger: { kind: "click" }
    };

    expect(editor.dispatch({ type: "set-node-motion", nodeId: "motor", motion: explode }).ok).toBe(true);
    expect(getNodeMotions(editor.getSnapshot().nodes.motor)).toEqual([explode]);
    expect(validateSceneSnapshot(editor.getSnapshot()).ok).toBe(true);

    // Reject invalid explode configurations
    const invalidCases: unknown[] = [
      { ...explode, parts: [{ nodeId: coverId, direction: [0, 0, 0], distance: 1 }] },
      { ...explode, parts: [{ nodeId: coverId, direction: [0, 1, 0], distance: -0.5 }] },
      { ...explode, parts: [{ nodeId: coverId, direction: [0, 1, 0], distance: 1 }, { nodeId: coverId, direction: [1, 0, 0], distance: 1 }] },
      { ...explode, durationSeconds: 0 },
      { ...explode, staggerSeconds: -0.1 },
      { ...explode, action: "invalid" },
      { ...explode, parts: [{ nodeId: "missing-part", direction: [0, 1, 0], distance: 1 }] }
    ];
    for (const invalid of invalidCases) {
      expect(editor.dispatch({ type: "set-node-motion", nodeId: "motor", motion: invalid as NodeMotion }).ok).toBe(false);
    }

    // Undo/redo
    expect(editor.undo().ok).toBe(true);
    expect(getNodeMotions(editor.getSnapshot().nodes.motor)).toEqual([]);
    expect(editor.redo().ok).toBe(true);
    expect(getNodeMotions(editor.getSnapshot().nodes.motor)).toEqual([explode]);

    // Copy/paste selected node remaps part nodeIds to the duplicated imported child nodes
    const clipboard = createNodeClipboardPayload(editor.getSnapshot(), ["motor"]);
    const pasted = editor.dispatch({ type: "paste-objects", payload: clipboard, objectIdMap: { motor: "motor-copy" } });
    expect(pasted.ok).toBe(true);
    const copiedMotion = getNodeMotions(pasted.snapshot.nodes["motor-copy"])[0] as ExplodeMotion;
    expect(copiedMotion.kind).toBe("explode");
    expect(copiedMotion.parts).toHaveLength(3);
    expect(copiedMotion.parts.map((p) => p.nodeId)).not.toEqual([coverId, rotorId, baseId]);
    for (const part of copiedMotion.parts) {
      const copiedPartNode = pasted.snapshot.nodes[part.nodeId];
      expect(copiedPartNode?.kind === "imported" && copiedPartNode.ownerObjectId === "motor-copy").toBe(true);
    }

    // .ek3d export/import round-trip preserves exact explode config
    const exported = editor.exportProject();
    expect(exported.problems).toEqual([]);
    expect(exported.ok).toBe(true);
    const reopened = createEditor();
    const restored = reopened.importProject(new Uint8Array(exported.packageBytes!));
    expect(restored.ok).toBe(true);
    expect(getNodeMotions(reopened.getSnapshot().nodes.motor)).toEqual([explode]);
    reopened.dispose();
    editor.dispose();
  });

  it("previews staggered explode and reassemble in edit mode, restores edit poses on stop, and plays toggle/explicit explode and reassemble after .ek3d restore", async () => {
    const motorGlb = createMotorAssemblyGlb();
    const author = createEditor();
    try {
      const imported = await author.importGlbAsset({
        objectId: "motor",
        name: "Motor",
        expandImportedTargets: true,
        loader: createGlbParseLoader(motorGlb),
        asset: { id: "motor-glb", kind: "glb", label: "motor.glb", source: motorGlb }
      });
      expect(imported.ok).toBe(true);
      const snap = author.getSnapshot();
      const coverId = Object.values(snap.nodes).find((n) => n.kind === "imported" && n.name === "TopCover")!.id;
      const rotorId = Object.values(snap.nodes).find((n) => n.kind === "imported" && n.name === "Rotor")!.id;
      const capId = Object.values(snap.nodes).find((n) => n.kind === "imported" && n.name === "BottomCap")!.id;

      const toggleExplode: ExplodeMotion = {
        id: "motor-toggle",
        kind: "explode",
        action: "toggle",
        parts: [
          { nodeId: coverId, direction: [0, 1, 0], distance: 2 },
          { nodeId: rotorId, direction: [1, 0, 0], distance: 1.5 },
          { nodeId: capId, direction: [0, -1, 0], distance: 1 }
        ],
        durationSeconds: 1,
        staggerSeconds: 0.5,
        easing: "linear",
        playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" },
        trigger: { kind: "click" }
      };
      const explicitExplode: ExplodeMotion = {
        ...toggleExplode,
        id: "motor-explode",
        action: "explode"
      };
      const explicitReassemble: ExplodeMotion = {
        ...toggleExplode,
        id: "motor-reassemble",
        action: "reassemble"
      };

      expect(author.dispatch({
        type: "set-node-motions",
        nodeId: "motor",
        motions: [toggleExplode, explicitExplode, explicitReassemble]
      }).ok).toBe(true);
      expect(author.dispatch({ type: "select-node", nodeId: "motor" }).ok).toBe(true);

      const authorHarness = createAnimatedGlbRuntimeHarness(() => motorGlb);
      const authorRuntime = authorHarness.mount(author);
      await authorRuntime.project();
      expect(authorRuntime.getNodeMotionPreviewState!("motor", 0)).toBe("ready");

      const coverObj = authorRuntime.getNodeTarget(coverId)!;
      const rotorObj = authorRuntime.getNodeTarget(rotorId)!;
      const capObj = authorRuntime.getNodeTarget(capId)!;
      expect(coverObj.position.toArray()).toEqual([0, 1, 0]);
      expect(rotorObj.position.toArray()).toEqual([0, 0, 0]);
      expect(capObj.position.toArray()).toEqual([0, -1, 0]);

      // 1. Edit preview: staggered explode -> Cover starts at 0ms, Rotor at 500ms, BottomCap at 1000ms
      expect(authorRuntime.startNodeMotionPreview!("motor", 0)).toBe(true);
      authorHarness.frame(0);
      expect(coverObj.position.y).toBeCloseTo(1, 3);
      expect(rotorObj.position.x).toBeCloseTo(0, 3);
      expect(capObj.position.y).toBeCloseTo(-1, 3);

      authorHarness.frame(500);
      expect(coverObj.position.y).toBeCloseTo(2, 3);
      expect(rotorObj.position.x).toBeCloseTo(0, 3);
      expect(capObj.position.y).toBeCloseTo(-1, 3);

      authorHarness.frame(1000);
      expect(coverObj.position.y).toBeCloseTo(3, 3);
      expect(rotorObj.position.x).toBeCloseTo(0.75, 3);
      expect(capObj.position.y).toBeCloseTo(-1, 3);

      authorHarness.frame(2000);
      expect(coverObj.position.y).toBeCloseTo(3, 3);
      expect(rotorObj.position.x).toBeCloseTo(1.5, 3);
      expect(capObj.position.y).toBeCloseTo(-2, 3);

      // Stop edit preview restores all parts to exact base edit poses
      authorRuntime.stopNodeMotionPreview!();
      expect(coverObj.position.toArray()).toEqual([0, 1, 0]);
      expect(rotorObj.position.toArray()).toEqual([0, 0, 0]);
      expect(capObj.position.toArray()).toEqual([0, -1, 0]);

      // Preview explicit reassemble starts from exploded pose and returns to base pose
      expect(authorRuntime.startNodeMotionPreview!("motor", 2)).toBe(true);
      authorHarness.frame(0);
      expect(coverObj.position.y).toBeCloseTo(3, 3);
      expect(rotorObj.position.x).toBeCloseTo(1.5, 3);
      expect(capObj.position.y).toBeCloseTo(-2, 3);
      authorHarness.frame(500);
      expect(capObj.position.y).toBeCloseTo(-1.5, 3);
      expect(rotorObj.position.x).toBeCloseTo(1.5, 3);
      expect(coverObj.position.y).toBeCloseTo(3, 3);
      authorHarness.frame(2000);
      expect(coverObj.position.y).toBeCloseTo(1, 3);
      expect(rotorObj.position.x).toBeCloseTo(0, 3);
      expect(capObj.position.y).toBeCloseTo(-1, 3);
      authorRuntime.stopNodeMotionPreview!();
      expect(coverObj.position.toArray()).toEqual([0, 1, 0]);

      // 2. Save .ek3d and reopen in a clean editor for presentation mode verification
      const exported = author.exportProject();
      expect(exported.ok).toBe(true);
      const reopened = createEditor();
      try {
        expect(reopened.importProject(new Uint8Array(exported.packageBytes!)).ok).toBe(true);
        const harness = createAnimatedGlbRuntimeHarness(() => motorGlb);
        const runtime = harness.mount(reopened);
        await runtime.project();
        const cover = runtime.getNodeTarget(coverId)!;
        const rotor = runtime.getNodeTarget(rotorId)!;
        const cap = runtime.getNodeTarget(capId)!;

        runtime.setPresentationMode!(true);

        // First trigger on toggle motion -> explodes with stagger and holds
        expect(runtime.triggerPresentationNode!("motor", "motor-toggle")).toBe(true);
        harness.frame(0);
        harness.frame(2000);
        expect(cover.position.y).toBeCloseTo(3, 3);
        expect(rotor.position.x).toBeCloseTo(1.5, 3);
        expect(cap.position.y).toBeCloseTo(-2, 3);

        // Second trigger on same toggle motion -> reassembles in reverse stagger back to exact base poses
        expect(runtime.triggerPresentationNode!("motor", "motor-toggle")).toBe(true);
        harness.frame(2100);
        expect(cover.position.y).toBeCloseTo(3, 3);
        expect(rotor.position.x).toBeCloseTo(1.5, 3);
        expect(cap.position.y).toBeCloseTo(-2, 3);
        harness.frame(2600); // 500ms into reassemble: cap halfway back, rotor/cover still waiting
        expect(cap.position.y).toBeCloseTo(-1.5, 3);
        expect(rotor.position.x).toBeCloseTo(1.5, 3);
        expect(cover.position.y).toBeCloseTo(3, 3);
        harness.frame(4100); // 2000ms into reassemble: all back at exact base poses
        expect(cover.position.y).toBeCloseTo(1, 3);
        expect(rotor.position.x).toBeCloseTo(0, 3);
        expect(cap.position.y).toBeCloseTo(-1, 3);

        // Mid-flight toggle reversal: explode halfway (750ms) then toggle -> smooth handoff without teleport!
        expect(runtime.triggerPresentationNode!("motor", "motor-toggle")).toBe(true);
        harness.frame(5000);
        harness.frame(5750); // Cover at 75% (y=2.5), Rotor at 25% (x=0.375), Cap still at base (y=-1)
        expect(cover.position.y).toBeCloseTo(2.5, 3);
        expect(rotor.position.x).toBeCloseTo(0.375, 3);
        expect(cap.position.y).toBeCloseTo(-1, 3);

        expect(runtime.triggerPresentationNode!("motor", "motor-toggle")).toBe(true);
        harness.frame(5800); // t=0 of reassemble: stays at exact live positions (zero jump!)
        expect(cover.position.y).toBeCloseTo(2.5, 3);
        expect(rotor.position.x).toBeCloseTo(0.375, 3);
        expect(cap.position.y).toBeCloseTo(-1, 3);
        harness.frame(7800); // Completed reassemble: all back to exact base poses
        expect(cover.position.y).toBeCloseTo(1, 3);
        expect(rotor.position.x).toBeCloseTo(0, 3);
        expect(cap.position.y).toBeCloseTo(-1, 3);

        // Explicit separate Explode and Reassemble motions hand off smoothly too
        expect(runtime.triggerPresentationNode!("motor", "motor-explode")).toBe(true);
        harness.frame(8000);
        harness.frame(9000); // Cover at 3, Rotor at 0.75, Cap at -1
        expect(cover.position.y).toBeCloseTo(3, 3);
        expect(rotor.position.x).toBeCloseTo(0.75, 3);
        expect(runtime.triggerPresentationNode!("motor", "motor-reassemble")).toBe(true);
        harness.frame(9100); // Continuous from live pose
        expect(cover.position.y).toBeCloseTo(3, 3);
        expect(rotor.position.x).toBeCloseTo(0.75, 3);
        harness.frame(11100);
        expect(cover.position.y).toBeCloseTo(1, 3);
        expect(rotor.position.x).toBeCloseTo(0, 3);
        expect(cap.position.y).toBeCloseTo(-1, 3);

        // Explode again then exit presentation mode mid-exploded -> restores edit transforms cleanly
        expect(runtime.triggerPresentationNode!("motor", "motor-explode")).toBe(true);
        harness.frame(12000);
        harness.frame(14000);
        expect(cover.position.y).toBeCloseTo(3, 3);
        runtime.setPresentationMode!(false);
        expect(cover.position.toArray()).toEqual([0, 1, 0]);
        expect(rotor.position.toArray()).toEqual([0, 0, 0]);
        expect(cap.position.toArray()).toEqual([0, -1, 0]);
      } finally {
        reopened.dispose();
      }
    } finally {
      author.dispose();
    }
  });

  it("enforces ADR 0002 for explode: parallel rotation on parts, data-mapping precedence on part position, and smooth handoff with parametric position motions", async () => {
    const motorGlb = createMotorAssemblyGlb();
    const editor = createEditor();
    try {
      const imported = await editor.importGlbAsset({
        objectId: "motor",
        name: "Motor",
        expandImportedTargets: true,
        loader: createGlbParseLoader(motorGlb),
        asset: { id: "motor-glb", kind: "glb", label: "motor.glb", source: motorGlb }
      });
      expect(imported.ok).toBe(true);
      const snap = editor.getSnapshot();
      const coverId = Object.values(snap.nodes).find((n) => n.kind === "imported" && n.name === "TopCover")!.id;
      const rotorId = Object.values(snap.nodes).find((n) => n.kind === "imported" && n.name === "Rotor")!.id;

      // Motor has explode (Cover +Y 2, Rotor +X 1.5); Rotor also spins on Y (parallel channel!) and has a slide-position motion.
      expect(editor.dispatch({
        type: "set-node-motion",
        nodeId: "motor",
        motion: {
          id: "explode-all",
          kind: "explode",
          action: "explode",
          parts: [
            { nodeId: coverId, direction: [0, 1, 0], distance: 2 },
            { nodeId: rotorId, direction: [1, 0, 0], distance: 1.5 }
          ],
          durationSeconds: 1,
          staggerSeconds: 0,
          easing: "linear",
          trigger: { kind: "click" }
        }
      }).ok).toBe(true);
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: rotorId,
        motions: [
          { id: "spin", kind: "continuous-spin", axis: "y", degreesPerSecond: 180, trigger: { kind: "scene-load" } },
          { id: "slide", kind: "one-way-translation", axis: "x", distance: 4, durationSeconds: 1, easing: "linear", trigger: { kind: "click" } }
        ]
      }).ok).toBe(true);

      const harness = createAnimatedGlbRuntimeHarness(() => motorGlb);
      const runtime = harness.mount(editor);
      await runtime.project();
      const cover = runtime.getNodeTarget(coverId)!;
      const rotor = runtime.getNodeTarget(rotorId)!;
      const baseRotorQuat = rotor.quaternion.clone();

      runtime.setPresentationMode!(true);

      // 1. Trigger explode while Rotor is spinning -> both run in parallel!
      expect(runtime.triggerPresentationNode!("motor", "explode-all")).toBe(true);
      harness.frame(0);
      harness.frame(500);
      expect(cover.position.y).toBeCloseTo(2, 3);
      expect(rotor.position.x).toBeCloseTo(0.75, 3);
      expect(rotor.quaternion.angleTo(baseRotorQuat) * (180 / Math.PI)).toBeCloseTo(90, 1);

      // 2. Parametric position motion on Rotor ("slide") takes over Rotor.position smoothly from x=0.75 while Cover finishes exploding!
      expect(runtime.triggerPresentationNode!(rotorId, "slide")).toBe(true);
      harness.frame(500); // First frame of slide: continuous at x=0.75 (no jump to 0!)
      expect(rotor.position.x).toBeCloseTo(0.75, 3);
      harness.frame(1000); // Cover reached exploded y=3, Rotor halfway from 0.75 to 4 -> 2.375
      expect(cover.position.y).toBeCloseTo(3, 3);
      expect(rotor.position.x).toBeCloseTo(2.375, 2);

      // 3. Real-time data-mapping on Rotor.position preempts explode on Rotor while Cover still explodes!
      runtime.setPresentationMode!(false);
      runtime.setPresentationMode!(true);
      runtime.setDataMotionMappings!([
        { nodeId: rotorId, motionIndex: 99, property: "position", axis: "x", pathMotion: null, value: 0.4 }
      ]);
      expect(rotor.position.x).toBeCloseTo(0.4, 3);
      expect(runtime.triggerPresentationNode!("motor", "explode-all")).toBe(true);
      harness.frame(2000);
      harness.frame(3000);
      expect(cover.position.y).toBeCloseTo(3, 3); // Unblocked part explodes normally
      expect(rotor.position.x).toBeCloseTo(0.4, 3); // Data-mapped part stays under real-time mapping control

      runtime.setPresentationMode!(false);
      expect(cover.position.y).toBeCloseTo(1, 3);
      expect(rotor.position.x).toBeCloseTo(0, 3);
    } finally {
      editor.dispose();
    }
  });

  it("preserves explode config and reports locatable problems when a part becomes unresolvable on GLB reimport, then recovers", async () => {
    const motorV1 = createMotorAssemblyGlb();
    const motorV2NoCap = createMotorWithoutBottomCapGlb();
    let activeGlb = motorV1;

    const editor = createEditor();
    try {
      const imported = await editor.importGlbAsset({
        objectId: "motor",
        name: "Motor",
        expandImportedTargets: true,
        loader: createGlbParseLoader(motorV1),
        asset: { id: "motor-glb", kind: "glb", label: "motor.glb", source: motorV1 }
      });
      expect(imported.ok).toBe(true);
      const snap = editor.getSnapshot();
      const coverId = Object.values(snap.nodes).find((n) => n.kind === "imported" && n.name === "TopCover")!.id;
      const rotorId = Object.values(snap.nodes).find((n) => n.kind === "imported" && n.name === "Rotor")!.id;
      const capId = Object.values(snap.nodes).find((n) => n.kind === "imported" && n.name === "BottomCap")!.id;

      const savedExplode: ExplodeMotion = {
        id: "explode-motor",
        kind: "explode",
        action: "toggle",
        parts: [
          { nodeId: coverId, direction: [0, 1, 0], distance: 2 },
          { nodeId: rotorId, direction: [1, 0, 0], distance: 1.5 },
          { nodeId: capId, direction: [0, -1, 0], distance: 1 }
        ],
        durationSeconds: 1,
        staggerSeconds: 0.2,
        easing: "ease-out"
      };
      expect(editor.dispatch({ type: "set-node-motion", nodeId: "motor", motion: savedExplode }).ok).toBe(true);

      const harness = createAnimatedGlbRuntimeHarness(() => activeGlb);
      const runtime = harness.mount(editor);
      await runtime.project();
      expect(runtime.getNodeMotionPreviewState!("motor", 0)).toBe("ready");

      // Reimport replacement GLB without BottomCap (nodes/2) -> BottomCap becomes unresolved, config preserved, problem reported
      activeGlb = motorV2NoCap;
      const reimported = await editor.reimportGlbAsset({
        assetId: "motor-glb",
        ownerObjectId: "motor",
        source: motorV2NoCap,
        loader: createGlbParseLoader(motorV2NoCap)
      });
      expect(reimported.ok).toBe(true);
      await runtime.project();

      expect(getNodeMotions(editor.getSnapshot().nodes.motor)).toEqual([savedExplode]);
      expect(runtime.getNodeMotionPreviewState!("motor", 0)).toBe("part-missing");
      expect(runtime.getExplodePartStatus!(capId)).toBe("unresolved");
      expect(buildDataConfigProblems(editor.getSnapshot()).filter((p) => p.code === "config-motion-part-missing")).toMatchObject([
        {
          code: "config-motion-part-missing",
          target: { kind: "object", objectId: "motor" },
          metadata: { nodeId: "motor", partNodeId: capId, partIndex: 2, motionIndex: 0 }
        }
      ]);

      // Restore original GLB -> problem clears and explode is ready again!
      activeGlb = motorV1;
      const restored = await editor.reimportGlbAsset({
        assetId: "motor-glb",
        ownerObjectId: "motor",
        source: motorV1,
        loader: createGlbParseLoader(motorV1)
      });
      expect(restored.ok).toBe(true);
      await runtime.project();

      expect(buildDataConfigProblems(editor.getSnapshot()).filter((p) => p.code === "config-motion-part-missing")).toEqual([]);
      expect(runtime.getExplodePartStatus!(capId)).toBe("ready");
      expect(runtime.getNodeMotionPreviewState!("motor", 0)).toBe("ready");
    } finally {
      editor.dispose();
    }
  });

  it("explodes parts inside rotated/scaled nested sub-groups along owner axes and settles cleanly on reassemble even in loop mode", async () => {
    const nestedGlb = encodeBinaryGlb(
      {
        asset: { version: "2.0" },
        scene: 0,
        scenes: [{ nodes: [0] }],
        nodes: [
          // SubAssembly rotated +90° around Y and scaled by 2x
          { name: "SubAssembly", rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2], scale: [2, 2, 2], children: [1] },
          { name: "NestedCover", translation: [0, 0.5, 0] }
        ]
      },
      []
    );
    const editor = createEditor();
    try {
      const imported = await editor.importGlbAsset({
        objectId: "motor",
        name: "Motor",
        expandImportedTargets: true,
        loader: createGlbParseLoader(nestedGlb),
        asset: { id: "nested-glb", kind: "glb", label: "nested.glb", source: nestedGlb }
      });
      expect(imported.ok).toBe(true);
      const coverId = Object.values(editor.getSnapshot().nodes).find((n) => n.kind === "imported" && n.name === "NestedCover")!.id;

      // Loop mode + toggle: explode along Motor +X by 2 units, then toggle to reassemble -> must settle at base!
      expect(editor.dispatch({
        type: "set-node-motion",
        nodeId: "motor",
        motion: {
          id: "nested-loop-toggle",
          kind: "explode",
          action: "toggle",
          parts: [{ nodeId: coverId, direction: [1, 0, 0], distance: 2 }],
          durationSeconds: 1,
          staggerSeconds: 0,
          easing: "linear",
          playback: { mode: "loop", delaySeconds: 0, endBehavior: "hold" }
        }
      }).ok).toBe(true);

      const harness = createAnimatedGlbRuntimeHarness(() => nestedGlb);
      const runtime = harness.mount(editor);
      await runtime.project();
      const coverObj = runtime.getNodeTarget(coverId)!;
      const baseWorld = coverObj.getWorldPosition(new Vector3());

      runtime.setPresentationMode!(true);
      expect(runtime.triggerPresentationNode!("motor", "nested-loop-toggle")).toBe(true);
      harness.frame(0);
      harness.frame(500); // Halfway along Motor +X (1 unit in world space!)
      const midWorld = coverObj.getWorldPosition(new Vector3());
      expect(midWorld.x - baseWorld.x).toBeCloseTo(1, 2);
      expect(midWorld.y - baseWorld.y).toBeCloseTo(0, 2);
      expect(midWorld.z - baseWorld.z).toBeCloseTo(0, 2);

      // Toggle while looping -> reassemble plays ONCE and settles at exact base pose!
      expect(runtime.triggerPresentationNode!("motor", "nested-loop-toggle")).toBe(true);
      harness.frame(600);
      harness.frame(1600); // Reassemble complete
      const settledWorld = coverObj.getWorldPosition(new Vector3());
      expect(settledWorld.distanceTo(baseWorld)).toBeLessThan(0.01);
      expect(harness.frames.size).toBe(0); // Settled, no endless loop frames scheduled!
    } finally {
      editor.dispose();
    }
  });
});

describe("scan light and flow indicator motions", () => {
  it("validates, evaluates, and round-trips scan-light, flow-indicator, and flow data mappings", () => {
    expect(NODE_MOTION_KINDS).toContain("scan-light");
    expect(NODE_MOTION_KINDS).toContain("flow-indicator");
    expect(NODE_MOTION_SCAN_DIRECTIONS).toEqual(["forward", "reverse"]);
    expect(NODE_MOTION_FLOW_SHAPES).toEqual(["linear-plane", "linear-cylinder", "circular-cylinder"]);
    expect(NODE_MOTION_FLOW_DIRECTIONS).toEqual(["forward", "reverse"]);
    expect(NODE_MOTION_DATA_MAPPING_PROPERTIES).toEqual([
      "rotation",
      "position",
      "path-progress",
      "flow-speed",
      "flow-color"
    ]);

    // Pure scan-light sweep math: sweeps from -bandLength/2 to 1 + bandLength/2
    expect(evaluateScanLightBandCenter(0, 0.5, 0.2, "forward")).toBeCloseTo(-0.1, 5);
    expect(evaluateScanLightBandCenter(1000, 0.5, 0.2, "forward")).toBeCloseTo(0.5, 5);
    expect(evaluateScanLightBandCenter(0, 0.5, 0.2, "reverse")).toBeCloseTo(1.1, 5);
    expect(evaluateScanLightBandCenter(1000, 0.5, 0.2, "reverse")).toBeCloseTo(0.5, 5);
    // Double speed reaches midpoint in half the time
    expect(evaluateScanLightBandCenter(500, 1, 0.2, "forward")).toBeCloseTo(0.5, 5);

    // Pure flow phase delta math: forward (+), reverse (-), zero pauses, negative speed reverses
    expect(evaluateFlowIndicatorPhaseDelta(0.5, 2, "forward")).toBeCloseTo(1, 5);
    expect(evaluateFlowIndicatorPhaseDelta(0.5, 2, "reverse")).toBeCloseTo(-1, 5);
    expect(evaluateFlowIndicatorPhaseDelta(0.5, 0, "forward")).toBeCloseTo(0, 5);
    expect(evaluateFlowIndicatorPhaseDelta(0.5, -2, "forward")).toBeCloseTo(-1, 5);

    // Pure flow color mapping evaluation: ordered rules + fallback + direct #rrggbb string
    const ruleColorMapping: FlowColorDataMappingMotion = {
      kind: "data-mapping",
      propertyKey: "temperature",
      property: "flow-color",
      colorRules: [
        { operator: "gte", value: 80, color: "#ef4444" },
        { operator: "between", value: 50, max: 79, color: "#f59e0b" }
      ]
    };
    expect(evaluateNodeMotionFlowColorMapping(ruleColorMapping, 85)).toBe("#ef4444");
    expect(evaluateNodeMotionFlowColorMapping(ruleColorMapping, 60)).toBe("#f59e0b");
    expect(evaluateNodeMotionFlowColorMapping(ruleColorMapping, 25)).toBeNull();
    expect(evaluateNodeMotionFlowColorMapping({ kind: "data-mapping", propertyKey: "hex", property: "flow-color" }, "#38BDF8")).toBe("#38bdf8");
    expect(evaluateNodeMotionFlowColorMapping({ kind: "data-mapping", propertyKey: "hex", property: "flow-color" }, "not-a-color")).toBeNull();

    // Property channels & default trigger
    expect(getNodeMotionPropertyChannel(DEFAULT_SCAN_LIGHT_MOTION)).toBe("scan-light");
    expect(getNodeMotionPropertyChannel(DEFAULT_FLOW_INDICATOR_MOTION)).toBe("flow-indicator");
    expect(resolveNodeMotionTrigger({ kind: "scan-light", axis: "y", direction: "forward", color: "#38bdf8", bandLength: 0.25, speed: 0.5 })).toEqual({ kind: "scene-load" });
    expect(resolveNodeMotionTrigger({ kind: "flow-indicator", shape: "linear-plane", axis: "x", direction: "forward", color: "#22c55e", speed: 1 })).toEqual({ kind: "scene-load" });

    const editor = createEditor();
    try {
      const pipeManifest = createGlbImportManifest({
        gltf: {
          parser: {
            json: {
              asset: { version: "2.0" },
              scenes: [{ nodes: [0, 1] }],
              nodes: [{ name: "PipeMesh" }, { name: "PipeCam", camera: 0 }],
              cameras: [{ name: "PipeCam", type: "perspective" }]
            }
          }
        }
      });
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "pipe",
        name: "Pipe",
        expandImportedTargets: true,
        asset: { id: "pipe-glb", metadata: attachGlbImportManifestMetadata(undefined, pipeManifest) }
      }).ok).toBe(true);

      const snapshot0 = editor.getSnapshot();
      const meshNode = Object.values(snapshot0.nodes).find((n) => n.kind === "imported" && n.name === "PipeMesh")!;
      const camNode = Object.values(snapshot0.nodes).find((n) => n.kind === "imported" && n.source.kind === "camera")!;
      expect(supportsNodeScanLightMotion(snapshot0.nodes.pipe)).toBe(true);
      expect(supportsNodeScanLightMotion(meshNode)).toBe(true);
      expect(supportsNodeScanLightMotion(camNode)).toBe(false);
      expect(supportsNodeFlowIndicatorMotion(snapshot0.nodes.pipe)).toBe(true);
      expect(supportsNodeFlowIndicatorMotion(meshNode)).toBe(true);
      expect(supportsNodeFlowIndicatorMotion(camNode)).toBe(false);

      // Camera node rejects scan-light and flow-indicator
      expect(editor.dispatch({ type: "set-node-motion", nodeId: camNode.id, motion: DEFAULT_SCAN_LIGHT_MOTION }).ok).toBe(false);
      expect(editor.dispatch({ type: "set-node-motion", nodeId: camNode.id, motion: DEFAULT_FLOW_INDICATOR_MOTION }).ok).toBe(false);

      const scanMotion: ScanLightMotion = {
        id: "scan-1",
        kind: "scan-light",
        axis: "y",
        direction: "reverse",
        color: "#06b6d4",
        bandLength: 0.3,
        speed: 0.8,
        trigger: { kind: "scene-load" }
      };
      const flowMotion: FlowIndicatorMotion = {
        id: "flow-1",
        kind: "flow-indicator",
        shape: "linear-cylinder",
        axis: "x",
        direction: "forward",
        color: "#22c55e",
        speed: 1.5,
        trigger: { kind: "scene-load" }
      };
      const speedMap: DataMappingMotion = {
        id: "speed-map",
        kind: "data-mapping",
        propertyKey: "flowRate",
        property: "flow-speed",
        flowMotionId: "flow-1",
        inputMin: 0,
        inputMax: 100,
        outputMin: 0,
        outputMax: 4,
        clamp: true
      };
      const colorMap: FlowColorDataMappingMotion = {
        id: "color-map",
        kind: "data-mapping",
        propertyKey: "temperature",
        property: "flow-color",
        flowMotionId: "flow-1",
        colorRules: [{ operator: "gte", value: 80, color: "#ef4444" }]
      };

      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "pipe",
        motions: [scanMotion, flowMotion, speedMap, colorMap]
      }).ok).toBe(true);
      expect(validateSceneSnapshot(editor.getSnapshot()).ok).toBe(true);
      expect(resolveNodeMotionFlowTarget(editor.getSnapshot().nodes.pipe, "flow-1")?.motion).toEqual(flowMotion);
      expect(isNodeMotionFlowMissing(editor.getSnapshot(), "pipe", speedMap)).toBe(false);
      expect(getNodeMotionPropertyChannels(speedMap)).toEqual(["flow-speed"]);
      expect(getNodeMotionPropertyChannels(colorMap)).toEqual(["flow-color"]);

      // Round-trip through serialize / restore
      const serialized = editor.serialize();
      const restored = createEditor();
      try {
        restored.restore(serialized);
        expect(getNodeMotions(restored.getSnapshot().nodes.pipe)).toEqual([scanMotion, flowMotion, speedMap, colorMap]);
      } finally {
        restored.dispose();
      }

      // Reject malformed scan-light, flow-indicator, and flow data mappings in snapshot validation
      const invalidCases: unknown[] = [
        { ...scanMotion, bandLength: 0 },
        { ...scanMotion, bandLength: 1.2 },
        { ...scanMotion, speed: 0 },
        { ...scanMotion, speed: -1 },
        { ...scanMotion, color: "cyan" },
        { ...scanMotion, direction: "sideways" },
        { ...flowMotion, shape: "sphere" },
        { ...flowMotion, speed: -0.5 },
        { ...flowMotion, color: "#12345" },
        { ...speedMap, axis: "x" },
        { ...colorMap, inputMin: 0 },
        { ...colorMap, colorRules: [{ operator: "gte", value: 50, color: "red" }] },
        { ...colorMap, colorRules: [{ operator: "between", value: 80, max: 40, color: "#ef4444" }] }
      ];
      for (const bad of invalidCases) {
        const candidate = structuredClone(editor.getSnapshot());
        (candidate.nodes.pipe as Extract<typeof candidate.nodes.pipe, { kind: "object" }>).motions = [bad as NodeMotion];
        expect(validateSceneSnapshot(candidate).ok).toBe(false);
      }

      // Undo/redo works
      expect(editor.undo().ok).toBe(true);
      expect(getNodeMotions(editor.getSnapshot().nodes.pipe)).toEqual([]);
      expect(editor.redo().ok).toBe(true);
      expect(getNodeMotions(editor.getSnapshot().nodes.pipe)).toHaveLength(4);
    } finally {
      editor.dispose();
    }
  });

  it("previews scan-light with axis, direction, color, bandLength, and speed changes, runs alongside spin, and cleans up on stop", async () => {
    const boxGlb = createMeshBoxGlb("MachineBody", [2, 4, 2]);
    const editor = createEditor();
    const harness = createMotionRuntimeHarness(boxGlb, "/machine.glb");
    try {
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "machine",
        name: "Machine",
        asset: { id: "machine-glb", source: boxGlb }
      }).ok).toBe(true);
      expect(editor.dispatch({ type: "select-node", nodeId: "machine" }).ok).toBe(true);

      const scanForward: ScanLightMotion = {
        id: "scan-1",
        kind: "scan-light",
        axis: "y",
        direction: "forward",
        color: "#06b6d4",
        bandLength: 0.25,
        speed: 0.5,
        trigger: { kind: "scene-load" }
      };
      expect(editor.dispatch({ type: "set-node-motion", nodeId: "machine", motion: scanForward }).ok).toBe(true);

      const runtime = harness.mount(editor);
      await runtime.project();
      expect(runtime.getNodeMotionPreviewState?.("machine", 0)).toBe("ready");

      const machineObj = runtime.getNodeTarget("machine")!;
      let sourceMesh: Mesh | null = null;
      machineObj.traverse((child) => {
        if (!sourceMesh && (child as Mesh).isMesh) sourceMesh = child as Mesh;
      });
      expect(sourceMesh).not.toBeNull();
      const authoredMaterial = sourceMesh!.material;

      const findScanOverlays = () => {
        const overlays: Mesh[] = [];
        runtime.scene.traverse((obj) => {
          if ((obj as Mesh).isMesh && obj.userData.runtimeMotionEffect === "scan-light") {
            overlays.push(obj as Mesh);
          }
        });
        return overlays;
      };

      expect(findScanOverlays()).toHaveLength(0);
      expect(runtime.startNodeMotionPreview?.("machine", 0)).toBe(true);
      harness.frame(0);
      const overlays1 = findScanOverlays();
      expect(overlays1.length).toBeGreaterThan(0);
      // Authored material is never mutated or replaced
      expect(sourceMesh!.material).toBe(authoredMaterial);

      const mat1 = overlays1[0]!.material as { uniforms: Record<string, { value: unknown }> };
      expect((mat1.uniforms.uAxisVec!.value as Vector3).toArray()).toEqual([0, 1, 0]);
      expect(mat1.uniforms.uDirection!.value).toBe(1);
      expect(mat1.uniforms.uBandLength!.value).toBeCloseTo(0.25, 5);
      expect((mat1.uniforms.uColor!.value as Color).getHexString()).toBe("06b6d4");
      const center0 = mat1.uniforms.uBandCenter!.value as number;
      expect(center0).toBeCloseTo(-0.125, 4);

      harness.frame(1000); // 1s * 0.5 cycles/s = 0.5 cycle -> midpoint 0.5
      const center1 = mat1.uniforms.uBandCenter!.value as number;
      expect(center1).toBeCloseTo(0.5, 4);

      // Stopping edit preview cleans up all temporary scan-light overlays
      runtime.stopNodeMotionPreview?.();
      expect(findScanOverlays()).toHaveLength(0);
      expect(sourceMesh!.material).toBe(authoredMaterial);

      // Parameter changes: axis -> x, direction -> reverse, color -> #f97316, bandLength -> 0.4, speed -> 1.5 + parallel spin
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "machine",
        motions: [
          {
            id: "scan-1",
            kind: "scan-light",
            axis: "x",
            direction: "reverse",
            color: "#f97316",
            bandLength: 0.4,
            speed: 1.5,
            trigger: { kind: "scene-load" }
          },
          { kind: "continuous-spin", axis: "y", degreesPerSecond: 90 }
        ]
      }).ok).toBe(true);
      await runtime.project();

      expect(runtime.startNodeMotionPreview?.("machine")).toBe(true);
      harness.frame(0);
      const overlays2 = findScanOverlays();
      expect(overlays2.length).toBeGreaterThan(0);
      const mat2 = overlays2[0]!.material as { uniforms: Record<string, { value: unknown }> };
      expect((mat2.uniforms.uAxisVec!.value as Vector3).toArray()).toEqual([1, 0, 0]);
      expect(mat2.uniforms.uDirection!.value).toBe(-1);
      expect(mat2.uniforms.uBandLength!.value).toBeCloseTo(0.4, 5);
      expect((mat2.uniforms.uColor!.value as Color).getHexString()).toBe("f97316");
      const revStart = mat2.uniforms.uBandCenter!.value as number;
      expect(revStart).toBeCloseTo(1.2, 4);

      harness.frame(200); // 0.2s * 1.5 cycles/s = 0.3 cycle in reverse -> 1.2 - 0.3 * 1.4 = 0.78
      const revMid = mat2.uniforms.uBandCenter!.value as number;
      expect(revMid).toBeCloseTo(0.78, 4);
      // Spin also ran in parallel
      expect(Math.abs(machineObj.rotation.y)).toBeGreaterThan(0.1);

      runtime.stopNodeMotionPreview?.();
      expect(findScanOverlays()).toHaveLength(0);
      expect(machineObj.rotation.y).toBeCloseTo(0, 5);
    } finally {
      editor.dispose();
    }
  });

  it("previews flow-indicator shapes and directions on pipe and conveyor, updates speed and color from live device data in presentation mode, and cleans up", async () => {
    const pipeGlb = createMeshBoxGlb("PipeBody", [6, 1, 1]);
    let telemetry = { flowRate: 25, temperature: 30 };
    const executor: DataRequestExecutor = async () => ({
      ok: true,
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ deviceId: "pipe-01", flowRate: telemetry.flowRate, temperature: telemetry.temperature })
    } as DataResponseDescriptor);

    const editor = createEditor({
      executor,
      credentials: [{ ref: "cred-1", label: "API", available: true }]
    });
    const harness = createMotionRuntimeHarness(pipeGlb, "/pipe.glb");
    try {
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "pipe",
        name: "Pipe",
        asset: { id: "pipe-glb", source: pipeGlb }
      }).ok).toBe(true);
      expect(editor.dispatch({ type: "select-node", nodeId: "pipe" }).ok).toBe(true);

      // Wire device data connection, query, and binding
      const connCmd = buildSaveDataConnectionCommand(editor.getSnapshot(), {
        id: "conn-1",
        name: "Telemetry",
        baseUrl: "https://telemetry.example.com",
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 5000
      });
      expect(connCmd.ok && editor.dispatch(connCmd.command).ok).toBe(true);

      const queryCmd = buildSaveDataQueryCommand(editor.getSnapshot(), {
        id: "query-pipe",
        connectionId: "conn-1",
        name: "Pipe Telemetry",
        method: "GET",
        readOnly: true,
        path: "/pipes/pipe-01",
        headers: {},
        parameters: [],
        successCondition: null,
        mapping: {
          mode: "single",
          root: [],
          identity: { kind: "path", path: [{ kind: "key", key: "deviceId" }], valueType: "string" },
          displayName: null,
          properties: [
            { key: "flowRate", label: "Flow rate", type: "number", nullable: false, unit: "L/min", source: [{ kind: "key", key: "flowRate" }], transform: { kind: "number" }, range: null, allowed: null },
            { key: "temperature", label: "Temperature", type: "number", nullable: false, unit: "°C", source: [{ kind: "key", key: "temperature" }], transform: { kind: "number" }, range: null, allowed: null }
          ],
          observedAt: null,
          sourceQuality: null
        },
        updatePolicy: createDefaultDataQueryUpdatePolicy()
      });
      expect(queryCmd.ok && editor.dispatch(queryCmd.command).ok).toBe(true);

      const bindCmd = buildSaveDataObjectBindingCommand(editor.getSnapshot(), {
        objectNodeId: "pipe",
        queryId: "query-pipe",
        deviceId: "pipe-01",
        enabled: true,
        parameterOverrides: {},
        details: [{ key: "flowRate" }, { key: "temperature" }],
        color: null
      });
      expect(bindCmd.ok && editor.dispatch(bindCmd.command).ok).toBe(true);

      const flowMotion: FlowIndicatorMotion = {
        id: "flow-1",
        kind: "flow-indicator",
        shape: "linear-cylinder",
        axis: "x",
        direction: "forward",
        color: "#22c55e",
        speed: 1,
        trigger: { kind: "scene-load" }
      };
      const speedMapping: DataMappingMotion = {
        id: "map-speed",
        kind: "data-mapping",
        propertyKey: "flowRate",
        property: "flow-speed",
        flowMotionId: "flow-1",
        inputMin: 0,
        inputMax: 100,
        outputMin: 0,
        outputMax: 4,
        clamp: true
      };
      const colorMapping: FlowColorDataMappingMotion = {
        id: "map-color",
        kind: "data-mapping",
        propertyKey: "temperature",
        property: "flow-color",
        flowMotionId: "flow-1",
        colorRules: [
          { operator: "gte", value: 80, color: "#ef4444" },
          { operator: "gte", value: 50, color: "#f59e0b" }
        ]
      };
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "pipe",
        motions: [flowMotion, speedMapping, colorMapping]
      }).ok).toBe(true);

      const runtime = harness.mount(editor);
      await runtime.project();

      const findFlowOverlays = () => {
        const overlays: Mesh[] = [];
        runtime.scene.traverse((obj) => {
          if ((obj as Mesh).isMesh && obj.userData.runtimeMotionEffect === "flow-indicator") {
            overlays.push(obj as Mesh);
          }
        });
        return overlays;
      };

      // 1. Edit preview of linear-cylinder forward along X
      expect(runtime.startNodeMotionPreview?.("pipe", 0)).toBe(true);
      harness.frame(0);
      const editOverlays = findFlowOverlays();
      expect(editOverlays).toHaveLength(1);
      const editMat = editOverlays[0]!.material as { uniforms: Record<string, { value: unknown }> };
      expect(editMat.uniforms.uShapeMode!.value).toBe(1); // linear-cylinder
      expect(editMat.uniforms.uArrowDir!.value).toBe(1);
      expect((editMat.uniforms.uColor!.value as Color).getHexString()).toBe("22c55e");
      const p0 = editMat.uniforms.uPhase!.value as number;
      harness.frame(500);
      expect((editMat.uniforms.uPhase!.value as number) - p0).toBeCloseTo(0.5, 4);
      runtime.stopNodeMotionPreview?.();
      expect(findFlowOverlays()).toHaveLength(0);

      // 2. Edit preview of linear-plane reverse along X (conveyor)
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "pipe",
        motions: [{ ...flowMotion, shape: "linear-plane", direction: "reverse" }, speedMapping, colorMapping]
      }).ok).toBe(true);
      await runtime.project();
      expect(runtime.startNodeMotionPreview?.("pipe", 0)).toBe(true);
      harness.frame(0);
      const planeOverlays = findFlowOverlays();
      expect(planeOverlays).toHaveLength(1);
      const planeMat = planeOverlays[0]!.material as { uniforms: Record<string, { value: unknown }> };
      expect(planeMat.uniforms.uShapeMode!.value).toBe(0); // linear-plane
      expect(planeMat.uniforms.uArrowDir!.value).toBe(-1);
      const pp0 = planeMat.uniforms.uPhase!.value as number;
      harness.frame(500);
      expect((planeMat.uniforms.uPhase!.value as number) - pp0).toBeCloseTo(-0.5, 4);
      runtime.stopNodeMotionPreview?.();
      expect(findFlowOverlays()).toHaveLength(0);

      // Restore linear-cylinder forward for presentation + .ek3d round-trip test
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "pipe",
        motions: [flowMotion, speedMapping, colorMapping]
      }).ok).toBe(true);
      await runtime.project();

      // 3. Export .ek3d, restore into a fresh editor, and verify live device data speed & color in presentation mode
      const exported = editor.exportProject();
      expect(exported.ok).toBe(true);
      const reopened = createEditor({
        executor,
        credentials: [{ ref: "cred-1", label: "API", available: true }]
      });
      const harness2 = createMotionRuntimeHarness(pipeGlb, "/pipe.glb");
      try {
        const imported = reopened.importProject(exported.packageBytes!);
        expect(imported.ok).toBe(true);
        const runtime2 = harness2.mount(reopened);
        await runtime2.project();

        const findFlowOverlays2 = () => {
          const overlays: Mesh[] = [];
          runtime2.scene.traverse((obj) => {
            if ((obj as Mesh).isMesh && obj.userData.runtimeMotionEffect === "flow-indicator") {
              overlays.push(obj as Mesh);
            }
          });
          return overlays;
        };

        // Enter presentation mode: flow-indicator auto-starts and data service polls initial telemetry (flowRate=25 -> speed=1, temp=30 -> base #22c55e)
        runtime2.setPresentationMode?.(true);
        await new Promise((resolve) => setTimeout(resolve, 20));
        harness2.frame(0);
        const presOverlays = findFlowOverlays2();
        expect(presOverlays).toHaveLength(1);
        const presMat = presOverlays[0]!.material as { uniforms: Record<string, { value: unknown }> };
        expect((presMat.uniforms.uColor!.value as Color).getHexString()).toBe("22c55e");
        const phaseA = presMat.uniforms.uPhase!.value as number;
        harness2.frame(500); // speed = 1 -> +0.5
        const phaseB = presMat.uniforms.uPhase!.value as number;
        expect(phaseB - phaseA).toBeCloseTo(0.5, 3);

        // Update device speed ONLY: flowRate = 75 -> speed = 3 cycles/s, temp stays 30 -> color stays #22c55e
        telemetry = { flowRate: 75, temperature: 30 };
        await reopened.getDataService!().refreshPreview();
        harness2.frame(1000); // dt = 0.5s at speed = 3 -> +1.5 from phaseB (smooth continuation!)
        const phaseC = presMat.uniforms.uPhase!.value as number;
        expect(phaseC - phaseB).toBeCloseTo(1.5, 3);
        expect((presMat.uniforms.uColor!.value as Color).getHexString()).toBe("22c55e");

        // Update device speed to 0 -> pauses phase progression
        telemetry = { flowRate: 0, temperature: 30 };
        await reopened.getDataService!().refreshPreview();
        harness2.frame(1500);
        const phaseD = presMat.uniforms.uPhase!.value as number;
        expect(phaseD).toBeCloseTo(phaseC, 4);

        // Update device color to alarm (>= 80 -> #ef4444) and restore speed (flowRate = 50 -> speed = 2)
        telemetry = { flowRate: 50, temperature: 85 };
        await reopened.getDataService!().refreshPreview();
        expect((presMat.uniforms.uColor!.value as Color).getHexString()).toBe("ef4444");
        harness2.frame(2000); // dt = 0.5s at speed = 2 -> +1.0
        const phaseE = presMat.uniforms.uPhase!.value as number;
        expect(phaseE - phaseD).toBeCloseTo(1.0, 3);

        // Update device color to warning (>= 50 -> #f59e0b) then back to normal (< 50 -> base #22c55e)
        telemetry = { flowRate: 50, temperature: 60 };
        await reopened.getDataService!().refreshPreview();
        expect((presMat.uniforms.uColor!.value as Color).getHexString()).toBe("f59e0b");

        telemetry = { flowRate: 50, temperature: 25 };
        await reopened.getDataService!().refreshPreview();
        expect((presMat.uniforms.uColor!.value as Color).getHexString()).toBe("22c55e");

        // Exit presentation mode -> cleans up all temporary flow indicator overlays
        runtime2.setPresentationMode?.(false);
        expect(findFlowOverlays2()).toHaveLength(0);
      } finally {
        reopened.dispose();
      }
    } finally {
      editor.dispose();
    }
  });

  it("handles circular-cylinder flow, edit preview of flow data mappings without duplicate overlays, direct hex color strings, and unsupported/missing states", async () => {
    const drumGlb = createMeshBoxGlb("DrumBody", [2, 2, 2]);
    const emptyGlb = encodeGlb({ asset: { version: "2.0" }, scenes: [{ nodes: [0] }], nodes: [{ name: "EmptyNode" }] });
    let statusColor = "#a855f7";
    const executor: DataRequestExecutor = async () => ({
      ok: true,
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ deviceId: "drum-01", indicatorColor: statusColor })
    } as DataResponseDescriptor);

    const editor = createEditor({ executor });
    const harness = createMotionRuntimeHarness(drumGlb, "/drum.glb");
    try {
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "drum",
        name: "Drum",
        asset: { id: "drum-glb", source: drumGlb }
      }).ok).toBe(true);
      expect(editor.dispatch({ type: "select-node", nodeId: "drum" }).ok).toBe(true);

      const connCmd = buildSaveDataConnectionCommand(editor.getSnapshot(), {
        id: "conn-d",
        name: "Drum API",
        baseUrl: "https://drum.example.com",
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 5000
      });
      expect(connCmd.ok && editor.dispatch(connCmd.command).ok).toBe(true);
      const queryCmd = buildSaveDataQueryCommand(editor.getSnapshot(), {
        id: "query-d",
        connectionId: "conn-d",
        name: "Drum Color",
        method: "GET",
        readOnly: true,
        path: "/drum",
        headers: {},
        parameters: [],
        successCondition: null,
        mapping: {
          mode: "single",
          root: [],
          identity: { kind: "path", path: [{ kind: "key", key: "deviceId" }], valueType: "string" },
          displayName: null,
          properties: [
            { key: "indicatorColor", label: "Indicator color", type: "string", nullable: false, unit: null, source: [{ kind: "key", key: "indicatorColor" }], transform: { kind: "raw" }, range: null, allowed: null },
            { key: "temperature", label: "Temperature", type: "number", nullable: false, unit: null, source: [{ kind: "key", key: "temperature" }], transform: { kind: "raw" }, range: null, allowed: null }
          ],
          observedAt: null,
          sourceQuality: null
        },
        updatePolicy: createDefaultDataQueryUpdatePolicy()
      });
      expect(queryCmd.ok && editor.dispatch(queryCmd.command).ok).toBe(true);
      const bindCmd = buildSaveDataObjectBindingCommand(editor.getSnapshot(), {
        objectNodeId: "drum",
        queryId: "query-d",
        deviceId: "drum-01",
        enabled: true,
        details: [{ key: "indicatorColor" }, { key: "temperature" }]
      });
      expect(bindCmd.ok && editor.dispatch(bindCmd.command).ok).toBe(true);

      // Missing flow target reports flow-missing
      const orphanColorMap: FlowColorDataMappingMotion = {
        id: "orphan-color",
        kind: "data-mapping",
        propertyKey: "indicatorColor",
        property: "flow-color",
        flowMotionId: "missing-flow"
      };
      expect(editor.dispatch({ type: "set-node-motion", nodeId: "drum", motion: orphanColorMap }).ok).toBe(true);
      const runtime = harness.mount(editor);
      await runtime.project();
      expect(runtime.getNodeMotionPreviewState?.("drum", 0)).toBe("flow-missing");

      // Add circular-cylinder flow + speed mapping + direct-hex color mapping
      const circularFlow: FlowIndicatorMotion = {
        id: "flow-1",
        kind: "flow-indicator",
        shape: "circular-cylinder",
        axis: "y",
        direction: "forward",
        color: "#22c55e",
        speed: 1,
        trigger: { kind: "scene-load" }
      };
      const directColorMap: FlowColorDataMappingMotion = {
        id: "direct-color",
        kind: "data-mapping",
        propertyKey: "indicatorColor",
        property: "flow-color",
        flowMotionId: "flow-1"
      };
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "drum",
        motions: [circularFlow, directColorMap]
      }).ok).toBe(true);
      await runtime.project();

      const findFlowOverlays = () => {
        const overlays: Mesh[] = [];
        runtime.scene.traverse((obj) => {
          if ((obj as Mesh).isMesh && obj.userData.runtimeMotionEffect === "flow-indicator") {
            overlays.push(obj as Mesh);
          }
        });
        return overlays;
      };

      // Preview All deduplicates overlay to 1 shared flow mesh even when flow data-mapping precedes flow-indicator
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "drum",
        motions: [directColorMap, circularFlow]
      }).ok).toBe(true);
      await runtime.project();
      expect(runtime.startNodeMotionPreview?.("drum")).toBe(true);
      harness.frame(0);
      const allOverlays = findFlowOverlays();
      expect(allOverlays).toHaveLength(1);
      const allMat = allOverlays[0]!.material as { uniforms: Record<string, { value: unknown }> };
      expect(allMat.uniforms.uShapeMode!.value).toBe(2); // circular-cylinder
      runtime.stopNodeMotionPreview?.();
      expect(findFlowOverlays()).toHaveLength(0);

      // Switching flow-color dataProperty from a numeric field to a string field normalizes numeric rules
      const numericColorRuleMotion: FlowColorDataMappingMotion = {
        id: "rule-color",
        kind: "data-mapping",
        propertyKey: "temperature",
        property: "flow-color",
        flowMotionId: "flow-1",
        colorRules: [{ operator: "gte", value: 50, color: "#ef4444" }]
      };
      const normalizedAfterPropertySwitch = updateNodeMotionField(
        numericColorRuleMotion,
        "motion.dataProperty",
        "indicatorColor",
        { snapshot: editor.getSnapshot(), nodeId: "drum" }
      );
      expect(normalizedAfterPropertySwitch).toMatchObject({
        kind: "data-mapping",
        property: "flow-color",
        propertyKey: "indicatorColor",
        colorRules: [{ operator: "eq", value: "", color: "#ef4444" }]
      });

      // Restore [circularFlow, directColorMap] for presentation mode verification
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "drum",
        motions: [circularFlow, directColorMap]
      }).ok).toBe(true);
      await runtime.project();

      // Direct hex string color drives flow color in presentation mode
      runtime.setPresentationMode?.(true);
      await new Promise((resolve) => setTimeout(resolve, 20));
      harness.frame(0);
      const presOverlays = findFlowOverlays();
      expect(presOverlays).toHaveLength(1);
      const presMat = presOverlays[0]!.material as { uniforms: Record<string, { value: unknown }> };
      expect((presMat.uniforms.uColor!.value as Color).getHexString()).toBe("a855f7");
      statusColor = "#0ea5e9";
      await editor.getDataService!().refreshPreview();
      expect((presMat.uniforms.uColor!.value as Color).getHexString()).toBe("0ea5e9");
      runtime.setPresentationMode?.(false);
      expect(findFlowOverlays()).toHaveLength(0);
    } finally {
      editor.dispose();
    }

    // Mesh-less node reports mesh-unsupported for scan-light and flow-indicator
    const emptyEditor = createEditor();
    const emptyHarness = createMotionRuntimeHarness(emptyGlb, "/empty.glb");
    try {
      expect(emptyEditor.dispatch({
        type: "import-glb",
        objectId: "empty",
        name: "Empty",
        asset: { id: "empty-glb", source: emptyGlb }
      }).ok).toBe(true);
      expect(emptyEditor.dispatch({
        type: "set-node-motions",
        nodeId: "empty",
        motions: [DEFAULT_SCAN_LIGHT_MOTION, DEFAULT_FLOW_INDICATOR_MOTION]
      }).ok).toBe(true);
      const emptyRuntime = emptyHarness.mount(emptyEditor);
      await emptyRuntime.project();
      expect(emptyRuntime.getNodeMotionPreviewState?.("empty", 0)).toBe("mesh-unsupported");
      expect(emptyRuntime.getNodeMotionPreviewState?.("empty", 1)).toBe("mesh-unsupported");
    } finally {
      emptyEditor.dispose();
    }
  });
});

describe("particle motions", () => {
  it("validates, persists, previews, and triggers start/stop particle effects (steam, droplets, smoke)", async () => {
    expect(NODE_MOTION_KINDS).toContain("particle");
    expect(NODE_MOTION_PARTICLE_PRESETS).toEqual(["steam", "droplets", "smoke"]);
    expect(NODE_MOTION_PARTICLE_ACTIONS).toEqual(["toggle", "start", "stop"]);
    expect(getNodeMotionPropertyChannel(DEFAULT_PARTICLE_MOTION)).toBe("particle");
    expect(resolveNodeMotionParticleAction(DEFAULT_PARTICLE_MOTION)).toBe("toggle");
    expect(resolveNodeMotionTrigger(DEFAULT_PARTICLE_MOTION)).toEqual({ kind: "click" });

    const dropletsDefault = createDefaultParticleMotion("droplets");
    expect(dropletsDefault.preset).toBe("droplets");
    expect(dropletsDefault.direction).toEqual([0, -1, 0]);
    const smokeDefault = createDefaultParticleMotion("smoke");
    expect(smokeDefault.preset).toBe("smoke");

    const boilerGlb = createMeshBoxGlb("Boiler", [1, 1, 1]);
    const emptyGlb = encodeGlb({
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ name: "SteamNozzle" }]
    });

    // 1. Validation, undo/redo, and .ek3d round-trip
    const editor = createEditor();
    try {
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "boiler",
        name: "Boiler",
        asset: { id: "boiler-glb", source: boilerGlb }
      }).ok).toBe(true);
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "start-btn",
        name: "StartButton",
        asset: { id: "boiler-glb", source: boilerGlb }
      }).ok).toBe(true);
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "stop-btn",
        name: "StopButton",
        asset: { id: "boiler-glb", source: boilerGlb }
      }).ok).toBe(true);
      expect(supportsNodeParticleMotion(editor.getSnapshot().nodes.boiler)).toBe(true);

      const steamMotion: ParticleMotion = {
        id: "steam-1",
        kind: "particle",
        preset: "steam",
        action: "toggle",
        emissionRange: 0.4,
        count: 48,
        lifetimeSeconds: 1.5,
        speed: 1.2,
        direction: [0, 1, 0],
        color: "#e2e8f0",
        trigger: { kind: "click" }
      };
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "boiler",
        motions: [steamMotion]
      }).ok).toBe(true);
      const committed = editor.getSnapshot();

      // Reject invalid particle parameters
      const invalidVariants: unknown[] = [
        { ...steamMotion, preset: "fire" },
        { ...steamMotion, action: "pause" },
        { ...steamMotion, emissionRange: -0.1 },
        { ...steamMotion, emissionRange: Number.NaN },
        { ...steamMotion, count: 0 },
        { ...steamMotion, count: 10.5 },
        { ...steamMotion, count: NODE_MOTION_PARTICLE_MAX_COUNT + 1 },
        { ...steamMotion, lifetimeSeconds: 0 },
        { ...steamMotion, lifetimeSeconds: -1 },
        { ...steamMotion, speed: -0.5 },
        { ...steamMotion, direction: [0, 0, 0] },
        { ...steamMotion, color: "white" }
      ];
      for (const bad of invalidVariants) {
        expect(editor.dispatch({
          type: "set-node-motions",
          nodeId: "boiler",
          motions: [bad as NodeMotion]
        }).ok).toBe(false);
      }
      expect(editor.getSnapshot()).toBe(committed);
      expect(validateSceneSnapshot(committed).ok).toBe(true);

      // Undo & redo
      expect(editor.undo().ok).toBe(true);
      expect(getNodeMotions(editor.getSnapshot().nodes.boiler)).toEqual([]);
      expect(editor.redo().ok).toBe(true);
      expect(getNodeMotions(editor.getSnapshot().nodes.boiler)).toEqual([steamMotion]);

      // 2. Edit preview: verify emissionRange, count, lifetime, speed, direction, and clean restore on stop
      const harness = createMotionRuntimeHarness(boilerGlb, "/boiler.glb");
      const runtime = harness.mount(editor);
      await runtime.project();

      const findParticlePoints = (): Points[] => {
        const result: Points[] = [];
        runtime.scene.traverse((obj) => {
          if ((obj as Points).isPoints && obj.userData.runtimeMotionEffect === "particle") {
            result.push(obj as Points);
          }
        });
        return result;
      };

      const readAliveStats = (points: Points) => {
        const pos = points.geometry.getAttribute("position");
        const alpha = points.geometry.getAttribute("aAlpha");
        let alive = 0;
        let sumX = 0;
        let sumY = 0;
        let sumZ = 0;
        let maxRadius = 0;
        for (let i = 0; i < pos.count; i += 1) {
          if (alpha.getX(i) > 0.001) {
            const x = pos.getX(i);
            const y = pos.getY(i);
            const z = pos.getZ(i);
            alive += 1;
            sumX += x;
            sumY += y;
            sumZ += z;
            const r = Math.hypot(x, y, z);
            if (r > maxRadius) maxRadius = r;
          }
        }
        return {
          alive,
          meanY: alive > 0 ? sumY / alive : 0,
          meanX: alive > 0 ? sumX / alive : 0,
          meanZ: alive > 0 ? sumZ / alive : 0,
          maxRadius
        };
      };

      expect(editor.dispatch({ type: "select-node", nodeId: "boiler" }).ok).toBe(true);
      await runtime.project();
      expect(runtime.getNodeMotionPreviewState?.("boiler", 0)).toBe("ready");
      const boilerTarget = runtime.getNodeTarget("boiler")!;
      const initialBoilerPos = boilerTarget.position.clone();
      const initialChildCount = boilerTarget.children.length;

      expect(runtime.startNodeMotionPreview?.("boiler", 0)).toBe(true);
      harness.frame(0);
      const previewPts = findParticlePoints();
      expect(previewPts).toHaveLength(1);
      expect(previewPts[0]!.userData.runtimeOnly).toBe(true);
      expect(previewPts[0]!.userData.emitting).toBe(true);
      expect(previewPts[0]!.geometry.getAttribute("position").count).toBe(48);

      // Initial frame spawns particles within emissionRange around origin
      const t0Stats = readAliveStats(previewPts[0]!);
      expect(t0Stats.alive).toBeGreaterThan(0);
      expect(t0Stats.maxRadius).toBeLessThanOrEqual(0.4 + 1e-4);

      // Advance 600ms -> steam particles rise strongly in +Y
      harness.frame(600);
      const t600Stats = readAliveStats(previewPts[0]!);
      expect(t600Stats.alive).toBeGreaterThan(t0Stats.alive);
      expect(t600Stats.meanY).toBeGreaterThan(0.2);

      // Authored object untouched during preview
      expect(boilerTarget.position.distanceTo(initialBoilerPos)).toBe(0);
      expect(boilerTarget.children.length).toBe(initialChildCount);

      // Stop edit preview -> immediately cleans up runtime particle object and restores edit state
      runtime.stopNodeMotionPreview?.();
      expect(findParticlePoints()).toHaveLength(0);
      expect(runtime.getNodeMotionPreviewState?.("boiler", 0)).toBe("ready");

      // Changing emissionRange, direction (+X), speed, and count visibly changes simulation
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "boiler",
        motions: [{
          ...steamMotion,
          preset: "smoke",
          emissionRange: 1.8,
          count: 90,
          lifetimeSeconds: 1.0,
          speed: 3.0,
          direction: [1, 0, 0],
          color: "#64748b"
        }]
      }).ok).toBe(true);
      await runtime.project();
      expect(runtime.startNodeMotionPreview?.("boiler", 0)).toBe(true);
      harness.frame(0);
      const widePts = findParticlePoints()[0]!;
      expect(widePts.geometry.getAttribute("position").count).toBe(90);
      const wide0 = readAliveStats(widePts);
      expect(wide0.maxRadius).toBeGreaterThan(0.4);
      expect(wide0.maxRadius).toBeLessThanOrEqual(1.8 + 1e-4);
      harness.frame(500);
      const wide500 = readAliveStats(widePts);
      expect(wide500.meanX).toBeGreaterThan(0.5);
      runtime.stopNodeMotionPreview?.();
      expect(findParticlePoints()).toHaveLength(0);

      // 3. Presentation mode: toggle start & stop on steam motion
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "boiler",
        motions: [steamMotion]
      }).ok).toBe(true);
      await runtime.project();

      runtime.setPresentationMode?.(true);
      expect(findParticlePoints()).toHaveLength(0);

      // First trigger starts steam emission
      expect(runtime.triggerPresentationNode?.("boiler", 0)).toBe(true);
      harness.frame(100);
      harness.frame(500);
      const liveSteam = findParticlePoints();
      expect(liveSteam).toHaveLength(1);
      expect(liveSteam[0]!.userData.emitting).toBe(true);
      const beforeStop = readAliveStats(liveSteam[0]!);
      expect(beforeStop.alive).toBeGreaterThan(0);

      // Second trigger stops steam emission; existing particles drain and clean up after lifetimeSeconds
      expect(runtime.triggerPresentationNode?.("boiler", 0)).toBe(true);
      expect(liveSteam[0]!.userData.emitting).toBe(false);
      harness.frame(1000);
      expect(findParticlePoints()).toHaveLength(1);
      harness.frame(2600);
      expect(findParticlePoints()).toHaveLength(0);

      // Third trigger starts steam again, then exiting presentation mode cleans up immediately
      expect(runtime.triggerPresentationNode?.("boiler", 0)).toBe(true);
      harness.frame(3000);
      expect(findParticlePoints()).toHaveLength(1);
      runtime.setPresentationMode?.(false);
      expect(findParticlePoints()).toHaveLength(0);

      // 4. Separate start and stop triggers + .ek3d export/reopen round-trip
      const startSteam: ParticleMotion = {
        id: "steam-start",
        kind: "particle",
        preset: "steam",
        action: "start",
        emissionRange: 0.3,
        count: 40,
        lifetimeSeconds: 1.0,
        speed: 1.5,
        direction: [0, 1, 0],
        color: "#e2e8f0",
        trigger: { kind: "click", targetNodeId: "start-btn" }
      };
      const stopSteam: ParticleMotion = {
        id: "steam-stop",
        kind: "particle",
        preset: "steam",
        action: "stop",
        emissionRange: 0.3,
        count: 40,
        lifetimeSeconds: 1.0,
        speed: 1.5,
        direction: [0, 1, 0],
        color: "#e2e8f0",
        trigger: { kind: "click", targetNodeId: "stop-btn" }
      };
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "boiler",
        motions: [startSteam, stopSteam]
      }).ok).toBe(true);
      await runtime.project();

      // Previewing an explicit stop motion pre-warms particles and lets them dissipate
      expect(runtime.startNodeMotionPreview?.("boiler", 1)).toBe(true);
      harness.frame(0);
      const stopPreviewPts = findParticlePoints();
      expect(stopPreviewPts).toHaveLength(1);
      expect(stopPreviewPts[0]!.userData.emitting).toBe(false);
      expect(readAliveStats(stopPreviewPts[0]!).alive).toBeGreaterThan(0);
      runtime.stopNodeMotionPreview?.();
      expect(findParticlePoints()).toHaveLength(0);

      // "Preview all" on paired start + stop particle motions preserves the active emitting start track
      expect(runtime.startNodeMotionPreview?.("boiler")).toBe(true);
      harness.frame(0);
      const allPreviewPts = findParticlePoints();
      expect(allPreviewPts).toHaveLength(1);
      expect(allPreviewPts[0]!.userData.emitting).toBe(true);
      expect(readAliveStats(allPreviewPts[0]!).alive).toBeGreaterThan(0);
      runtime.stopNodeMotionPreview?.();
      expect(findParticlePoints()).toHaveLength(0);

      const exported = editor.exportProject();
      expect(exported.ok).toBe(true);
      if (!exported.ok || !exported.packageBytes) return;

      const reopened = createEditor();
      try {
        const imported = reopened.importProject(exported.packageBytes);
        expect(imported.ok).toBe(true);
        expect(getNodeMotions(reopened.getSnapshot().nodes.boiler)).toEqual([startSteam, stopSteam]);

        const reopenedHarness = createMotionRuntimeHarness(boilerGlb, "/boiler.glb");
        const reopenedRuntime = reopenedHarness.mount(reopened);
        await reopenedRuntime.project();

        const findReopenedParticles = (): Points[] => {
          const result: Points[] = [];
          reopenedRuntime.scene.traverse((obj) => {
            if ((obj as Points).isPoints && obj.userData.runtimeMotionEffect === "particle") {
              result.push(obj as Points);
            }
          });
          return result;
        };

        reopenedRuntime.setPresentationMode?.(true);
        expect(reopenedRuntime.triggerPresentationNode?.("boiler", 0)).toBe(true);
        reopenedHarness.frame(0);
        reopenedHarness.frame(300);
        expect(findReopenedParticles()).toHaveLength(1);
        expect(findReopenedParticles()[0]!.userData.emitting).toBe(true);

        // Stop motion stops the active emitter on the same node
        expect(reopenedRuntime.triggerPresentationNode?.("boiler", 1)).toBe(true);
        expect(findReopenedParticles()[0]!.userData.emitting).toBe(false);
        reopenedHarness.frame(1500);
        expect(findReopenedParticles()).toHaveLength(0);

        reopenedRuntime.setPresentationMode?.(false);
      } finally {
        reopened.dispose();
      }
    } finally {
      editor.dispose();
    }

    // 5. Data-condition start/stop triggers & empty node (mesh-less nozzle) support
    let temp = 40;
    const dataEditor = createEditor({
      executor: async (): Promise<DataResponseDescriptor> => ({
        ok: true,
        status: 200,
        body: JSON.stringify({ items: [{ id: "boiler-01", temperature: temp }] })
      })
    });
    try {
      expect(dataEditor.dispatch({
        type: "import-glb",
        objectId: "nozzle",
        name: "SteamNozzle",
        asset: { id: "nozzle-glb", source: emptyGlb }
      }).ok).toBe(true);
      const conn = buildSaveDataConnectionCommand(dataEditor.getSnapshot(), {
        id: "conn-p",
        name: "Boiler API",
        baseUrl: "https://boiler.example.test",
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 5000
      });
      expect(conn.ok && dataEditor.dispatch(conn.command).ok).toBe(true);
      const query = buildSaveDataQueryCommand(dataEditor.getSnapshot(), {
        id: "query-p",
        name: "Boiler Telemetry",
        connectionId: "conn-p",
        path: "/telemetry",
        parameters: [],
        mapping: {
          mode: "array",
          root: [{ kind: "key", key: "items" }],
          identity: { kind: "path", path: [{ kind: "key", key: "id" }], valueType: "string" },
          displayName: null,
          observedAt: null,
          sourceQuality: null,
          properties: [{
            key: "temperature",
            label: "Temperature",
            type: "number",
            nullable: false,
            unit: "C",
            source: [{ kind: "key", key: "temperature" }],
            transform: { kind: "raw" },
            range: null,
            allowed: null
          }]
        },
        updatePolicy: createDefaultDataQueryUpdatePolicy()
      });
      expect(query.ok && dataEditor.dispatch(query.command).ok).toBe(true);
      const binding = buildSaveDataObjectBindingCommand(dataEditor.getSnapshot(), {
        objectNodeId: "nozzle",
        queryId: "query-p",
        deviceId: "boiler-01",
        enabled: true,
        details: [{ key: "temperature" }]
      });
      expect(binding.ok && dataEditor.dispatch(binding.command).ok).toBe(true);
      expect(dataEditor.dispatch({
        type: "set-node-motions",
        nodeId: "nozzle",
        motions: [
          {
            ...DEFAULT_PARTICLE_MOTION,
            id: "steam-high-temp",
            action: "start",
            lifetimeSeconds: 1.0,
            trigger: { kind: "data-condition", propertyKey: "temperature", operator: "gt", value: 80 }
          },
          {
            ...DEFAULT_PARTICLE_MOTION,
            id: "steam-cool-down",
            action: "stop",
            lifetimeSeconds: 1.0,
            trigger: { kind: "data-condition", propertyKey: "temperature", operator: "lte", value: 80 }
          }
        ]
      }).ok).toBe(true);

      const nozzleHarness = createMotionRuntimeHarness(emptyGlb, "/nozzle.glb");
      const nozzleRuntime = nozzleHarness.mount(dataEditor);
      await nozzleRuntime.project();

      // Empty node (no mesh) is still ready for particles!
      expect(nozzleRuntime.getNodeMotionPreviewState?.("nozzle", 0)).toBe("ready");

      const findNozzleParticles = (): Points[] => {
        const result: Points[] = [];
        nozzleRuntime.scene.traverse((obj) => {
          if ((obj as Points).isPoints && obj.userData.runtimeMotionEffect === "particle") {
            result.push(obj as Points);
          }
        });
        return result;
      };

      nozzleRuntime.setPresentationMode?.(true);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(findNozzleParticles()).toHaveLength(0);

      // Overheating (> 80) starts steam
      temp = 95;
      await dataEditor.getDataService!().refreshPreview();
      nozzleHarness.frame(0);
      expect(findNozzleParticles()).toHaveLength(1);
      expect(findNozzleParticles()[0]!.userData.emitting).toBe(true);

      // Cooling down (<= 80) stops steam
      temp = 60;
      await dataEditor.getDataService!().refreshPreview();
      expect(findNozzleParticles()[0]!.userData.emitting).toBe(false);
      nozzleHarness.frame(1200);
      expect(findNozzleParticles()).toHaveLength(0);

      nozzleRuntime.setPresentationMode?.(false);
    } finally {
      dataEditor.dispose();
    }
  });

  it("runs droplets and steam in parallel with transform motions, resumes mid-drain, and supports scene-load + click stop", async () => {
    const unitGlb = createMeshBoxGlb("Unit", [1, 1, 1]);
    const editor = createEditor();
    try {
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "pipe",
        name: "Pipe",
        asset: { id: "unit-glb", source: unitGlb }
      }).ok).toBe(true);
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "valve",
        name: "Valve",
        asset: { id: "unit-glb", source: unitGlb }
      }).ok).toBe(true);

      // Scene-load starts droplets on pipe; clicking valve stops them; pipe also translates along +X
      const slideMotion: NodeMotion = {
        id: "pipe-slide",
        kind: "one-way-translation",
        axis: "x",
        distance: 4,
        durationSeconds: 1,
        easing: "linear",
        playback: { mode: "once", delaySeconds: 0, endBehavior: "hold" },
        trigger: { kind: "scene-load" }
      };
      const dropletsStart: ParticleMotion = {
        id: "droplets-start",
        kind: "particle",
        preset: "droplets",
        action: "start",
        emissionRange: 0.2,
        count: 30,
        lifetimeSeconds: 1.0,
        speed: 1.0,
        direction: [0, -1, 0],
        color: "#38bdf8",
        trigger: { kind: "scene-load" }
      };
      const dropletsStop: ParticleMotion = {
        id: "droplets-stop",
        kind: "particle",
        preset: "droplets",
        action: "stop",
        emissionRange: 0.2,
        count: 30,
        lifetimeSeconds: 1.0,
        speed: 1.0,
        direction: [0, -1, 0],
        color: "#38bdf8",
        trigger: { kind: "click", targetNodeId: "valve" }
      };
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "pipe",
        motions: [slideMotion, dropletsStart, dropletsStop]
      }).ok).toBe(true);

      // Duplicating pipe + valve remaps trigger target cleanly
      const duplicated = editor.dispatch({
        type: "duplicate-objects",
        objectIds: ["pipe", "valve"],
        objectIdMap: { pipe: "pipe-2", valve: "valve-2" }
      });
      expect(duplicated.ok).toBe(true);
      const copiedStop = getNodeMotions(editor.getSnapshot().nodes["pipe-2"])[2];
      expect(copiedStop?.kind === "particle" && copiedStop.trigger?.kind === "click" && copiedStop.trigger.targetNodeId).toBe("valve-2");
      expect(editor.undo().ok).toBe(true);

      const harness = createMotionRuntimeHarness(unitGlb, "/unit.glb");
      const runtime = harness.mount(editor);
      await runtime.project();

      const findPipeParticles = (): Points[] => {
        const result: Points[] = [];
        runtime.scene.traverse((obj) => {
          if ((obj as Points).isPoints && obj.userData.runtimeMotionEffect === "particle" && obj.userData.nodeId === "pipe") {
            result.push(obj as Points);
          }
        });
        return result;
      };

      // Entering presentation mode auto-starts both translation and droplets
      runtime.setPresentationMode?.(true);
      harness.frame(0);
      harness.frame(1000);
      const pipeObj = runtime.getNodeTarget("pipe")!;
      expect(pipeObj.position.x).toBeCloseTo(4, 3);
      const pts = findPipeParticles();
      expect(pts).toHaveLength(1);
      expect(pts[0]!.userData.emitting).toBe(true);

      // Newly spawned particles at x=4 emit around the moved pipe and fall downward (-Y)
      harness.frame(1500);
      const pos = pts[0]!.geometry.getAttribute("position");
      const alpha = pts[0]!.geometry.getAttribute("aAlpha");
      let minY = Infinity;
      let maxX = -Infinity;
      for (let i = 0; i < pos.count; i += 1) {
        if (alpha.getX(i) > 0.001) {
          minY = Math.min(minY, pos.getY(i));
          maxX = Math.max(maxX, pos.getX(i));
        }
      }
      expect(maxX).toBeGreaterThan(3.5);
      expect(minY).toBeLessThan(-0.3);

      // Stop droplets, partially drain (300ms), then resume mid-drain
      expect(runtime.triggerPresentationNode?.("pipe", 2)).toBe(true);
      expect(pts[0]!.userData.emitting).toBe(false);
      harness.frame(1800);
      expect(findPipeParticles()).toHaveLength(1);

      expect(runtime.triggerPresentationNode?.("pipe", 1)).toBe(true);
      expect(pts[0]!.userData.emitting).toBe(true);
      harness.frame(3000);
      expect(findPipeParticles()).toHaveLength(1);
      expect(pts[0]!.userData.aliveCount).toBeGreaterThan(0);

      // Exiting presentation mode cleans up both particles and restores pipe transform
      runtime.setPresentationMode?.(false);
      expect(findPipeParticles()).toHaveLength(0);
      expect(pipeObj.position.x).toBeCloseTo(0, 5);
    } finally {
      editor.dispose();
    }
  });
});

describe("camera transition motions", () => {
  it("validates, commits, undoes/redoes, and round-trips camera transition motions across project export/import", async () => {
    expect(NODE_MOTION_KINDS).toContain("camera-transition");
    expect(DEFAULT_CAMERA_TRANSITION_MOTION).toEqual({
      kind: "camera-transition",
      durationSeconds: 1,
      easing: "ease-in-out"
    });
    expect(getNodeMotionPropertyChannel(DEFAULT_CAMERA_TRANSITION_MOTION)).toBe("camera");
    expect(getNodeMotionPropertyChannels(DEFAULT_CAMERA_TRANSITION_MOTION)).toEqual(["camera"]);

    const unitGlb = createMeshBoxGlb("Pump", [1, 1, 1]);
    const editor = createEditor();
    try {
      editor.dispatch({ type: "import-glb", objectId: "pump", name: "Pump", asset: { id: "pump-asset", source: unitGlb } });
      editor.dispatch({
        type: "create-camera-view",
        view: {
          id: "view-pump",
          name: "Pump Close-up",
          projection: { kind: "perspective", fov: 35 },
          position: [4, 3, 6],
          target: [0, 1, 0],
          near: 0.2,
          far: 150
        }
      });

      const transition: CameraTransitionMotion = {
        id: "cam-to-pump",
        kind: "camera-transition",
        cameraViewId: "view-pump",
        durationSeconds: 1.5,
        easing: "ease-in-out",
        delaySeconds: 0.25,
        trigger: { kind: "click" }
      };

      expect(isCameraTransitionMotion(transition)).toBe(true);
      expect(isNodeMotionCameraViewResolved(editor.getSnapshot(), "view-pump")).toBe(true);
      expect(resolveNodeMotionCameraView(editor.getSnapshot(), "view-pump")?.name).toBe("Pump Close-up");

      // Brand-new reference to a non-existent camera view is rejected by command validation.
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "pump",
        motions: [{ ...transition, cameraViewId: "view-nonexistent" }]
      }).ok).toBe(false);

      // Valid camera transition commits, validates, and supports undo/redo.
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "pump",
        motions: [transition]
      }).ok).toBe(true);
      expect(validateSceneSnapshot(editor.getSnapshot()).ok).toBe(true);
      expect(getNodeMotions(editor.getSnapshot().nodes.pump)).toEqual([transition]);

      // Invalid parameter variants fail snapshot validation.
      for (const bad of [
        { ...transition, durationSeconds: 0 },
        { ...transition, durationSeconds: -1 },
        { ...transition, easing: "bounce" },
        { ...transition, delaySeconds: -0.5 },
        { ...transition, cameraViewId: "   " },
        { ...transition, extra: true }
      ]) {
        const snapshot = editor.getSnapshot();
        const result = validateSceneSnapshot({
          ...snapshot,
          nodes: {
            ...snapshot.nodes,
            pump: { ...snapshot.nodes.pump, motion: bad as unknown as NodeMotion }
          }
        });
        expect(result.ok).toBe(false);
      }

      // Undo & redo
      expect(editor.undo().ok).toBe(true);
      expect(getNodeMotions(editor.getSnapshot().nodes.pump)).toEqual([]);
      expect(editor.redo().ok).toBe(true);
      expect(getNodeMotions(editor.getSnapshot().nodes.pump)).toEqual([transition]);

      // Export & import .ek3d round-trip preserves camera view and transition config.
      const exported = editor.exportProject();
      expect(exported.ok).toBe(true);
      const restored = createEditor();
      try {
        const imported = restored.importProject(exported.packageBytes!);
        expect(imported.ok).toBe(true);
        expect(restored.getSnapshot().cameras["view-pump"]).toMatchObject({
          id: "view-pump",
          name: "Pump Close-up",
          position: [4, 3, 6],
          target: [0, 1, 0],
          projection: { kind: "perspective", fov: 35 }
        });
        expect(getNodeMotions(restored.getSnapshot().nodes.pump)).toEqual([transition]);
        expect(buildDataConfigProblems(restored.getSnapshot())).toEqual([]);
      } finally {
        restored.dispose();
      }
    } finally {
      editor.dispose();
    }
  });

  it("smoothly previews a camera transition and restores the prior browsing state when preview stops", async () => {
    const unitGlb = createMeshBoxGlb("Pump", [1, 1, 1]);
    const editor = createEditor();
    try {
      editor.dispatch({ type: "import-glb", objectId: "pump", name: "Pump", asset: { id: "pump-asset", source: unitGlb } });
      editor.dispatch({
        type: "create-camera-view",
        view: {
          id: "view-pump",
          name: "Pump Close-up",
          projection: { kind: "perspective", fov: 35 },
          position: [10, 4, 0],
          target: [2, 1, 0],
          near: 0.5,
          far: 250
        }
      });
      editor.dispatch({
        type: "set-node-motions",
        nodeId: "pump",
        motions: [{
          kind: "camera-transition",
          cameraViewId: "view-pump",
          durationSeconds: 1,
          easing: "linear",
          delaySeconds: 0.2
        }]
      });
      editor.dispatch({ type: "select-node", nodeId: "pump" });

      const harness = createMotionRuntimeHarness(unitGlb, "/unit.glb");
      const runtime = harness.mount(editor, { interactions: { camera: true } });
      await runtime.project();

      // Establish a custom edit browsing camera state before previewing.
      runtime.applyCameraView({
        id: "browse-start",
        name: "Browse",
        projection: { kind: "perspective", fov: 55 },
        position: [0, 2, 10],
        target: [0, 0, 0],
        near: 0.1,
        far: 100
      });
      if (harness.frames.size > 0) harness.frame(0);

      expect(runtime.getNodeMotionPreviewState?.("pump", 0)).toBe("ready");
      expect(runtime.startNodeMotionPreview?.("pump", 0)).toBe(true);
      expect(runtime.getNodeMotionPreviewState?.("pump", 0)).toBe("playing");

      // At t=0 and during delay (t=100ms), camera stays at browsing start.
      harness.frame(0);
      expect(runtime.camera.position.x).toBeCloseTo(0, 4);
      expect(runtime.camera.position.z).toBeCloseTo(10, 4);
      expect(runtime.camera.fov).toBeCloseTo(55, 4);

      harness.frame(100);
      expect(runtime.camera.position.x).toBeCloseTo(0, 4);
      expect(runtime.camera.fov).toBeCloseTo(55, 4);

      // Midpoint of 1s linear transition after 200ms delay is t=700ms (progress=0.5).
      harness.frame(700);
      expect(runtime.camera.position.x).toBeCloseTo(5, 3);
      expect(runtime.camera.position.y).toBeCloseTo(3, 3);
      expect(runtime.camera.position.z).toBeCloseTo(5, 3);
      expect(runtime.camera.fov).toBeCloseTo(45, 3);
      expect(runtime.camera.near).toBeCloseTo(0.3, 3);
      expect(runtime.camera.far).toBeCloseTo(175, 2);

      // Stopping mid-transition restores the prior browsing state cleanly.
      runtime.stopNodeMotionPreview?.();
      expect(runtime.camera.position.x).toBeCloseTo(0, 4);
      expect(runtime.camera.position.y).toBeCloseTo(2, 4);
      expect(runtime.camera.position.z).toBeCloseTo(10, 4);
      expect(runtime.camera.fov).toBeCloseTo(55, 4);
      expect(runtime.camera.near).toBeCloseTo(0.1, 4);
      expect(runtime.camera.far).toBeCloseTo(100, 3);

      // Preview to completion and then stop: reaches target view, then restores browsing state.
      expect(runtime.startNodeMotionPreview?.("pump", 0)).toBe(true);
      harness.frame(1000);
      harness.frame(2200);
      expect(runtime.camera.position.x).toBeCloseTo(10, 4);
      expect(runtime.camera.position.y).toBeCloseTo(4, 4);
      expect(runtime.camera.position.z).toBeCloseTo(0, 4);
      expect(runtime.camera.fov).toBeCloseTo(35, 4);
      const capturedAtEnd = runtime.captureCameraView();
      expect(capturedAtEnd.ok).toBe(true);
      if (capturedAtEnd.ok) {
        expect(capturedAtEnd.view.target?.[0]).toBeCloseTo(2, 3);
        expect(capturedAtEnd.view.target?.[1]).toBeCloseTo(1, 3);
        expect(capturedAtEnd.view.target?.[2]).toBeCloseTo(0, 3);
      }

      runtime.stopNodeMotionPreview?.();
      expect(runtime.camera.position.x).toBeCloseTo(0, 4);
      expect(runtime.camera.position.y).toBeCloseTo(2, 4);
      expect(runtime.camera.position.z).toBeCloseTo(10, 4);
      expect(runtime.camera.fov).toBeCloseTo(55, 4);
      const capturedAfterStop = runtime.captureCameraView();
      expect(capturedAfterStop.ok).toBe(true);
      if (capturedAfterStop.ok) {
        expect(capturedAfterStop.view.target?.[0]).toBeCloseTo(0, 3);
        expect(capturedAfterStop.view.target?.[1]).toBeCloseTo(0, 3);
        expect(capturedAfterStop.view.target?.[2]).toBeCloseTo(0, 3);
      }
    } finally {
      editor.dispose();
    }
  });

  it("smoothly transitions between saved camera views on presentation triggers, hands off mid-flight, runs in parallel with node motion, and restores on exit", async () => {
    const unitGlb = createMeshBoxGlb("Device", [1, 1, 1]);
    const editor = createEditor();
    try {
      editor.dispatch({ type: "import-glb", objectId: "device-a", name: "Device A", asset: { id: "dev-asset" } });
      editor.dispatch({ type: "import-glb", objectId: "device-b", name: "Device B", asset: { id: "dev-asset" } });
      editor.dispatch({
        type: "create-camera-view",
        view: {
          id: "view-a",
          name: "View A",
          projection: { kind: "perspective", fov: 40 },
          position: [10, 0, 0],
          target: [0, 0, 0],
          near: 0.1,
          far: 100
        }
      });
      editor.dispatch({
        type: "create-camera-view",
        view: {
          id: "view-b",
          name: "View B",
          projection: { kind: "perspective", fov: 60 },
          position: [0, 10, 0],
          target: [0, 2, 0],
          near: 0.1,
          far: 100
        }
      });
      editor.dispatch({
        type: "set-node-motions",
        nodeId: "device-a",
        motions: [
          { kind: "camera-transition", cameraViewId: "view-a", durationSeconds: 1, easing: "linear", trigger: { kind: "click" } },
          { kind: "fixed-rotation", axis: "y", degrees: 90, durationSeconds: 1, easing: "linear", trigger: { kind: "click" } }
        ]
      });
      editor.dispatch({
        type: "set-node-motions",
        nodeId: "device-b",
        motions: [
          { kind: "camera-transition", cameraViewId: "view-b", durationSeconds: 1, easing: "linear", trigger: { kind: "click" } }
        ]
      });

      const harness = createMotionRuntimeHarness(unitGlb, "/unit.glb");
      const runtime = harness.mount(editor, { interactions: { camera: true } });
      await runtime.project();

      runtime.applyCameraView({
        id: "initial",
        name: "Initial",
        projection: { kind: "perspective", fov: 50 },
        position: [0, 0, 10],
        target: [0, 0, 0],
        near: 0.1,
        far: 100
      });
      if (harness.frames.size > 0) harness.frame(0);

      runtime.setPresentationMode?.(true);
      if (harness.frames.size > 0) harness.frame(0);

      // Trigger device-a: camera moves toward View A while device-a rotates in parallel.
      expect(runtime.triggerPresentationNode?.("device-a")).toBe(true);
      harness.frame(0);
      harness.frame(500);
      expect(runtime.camera.position.x).toBeCloseTo(5, 3);
      expect(runtime.camera.position.z).toBeCloseTo(5, 3);
      expect(runtime.camera.fov).toBeCloseTo(45, 3);
      expect(runtime.getNodeTarget("device-a")!.rotation.y).toBeCloseTo(Math.PI / 4, 3);

      // Mid-flight handoff: trigger device-b while halfway to View A -> smoothly interpolates from [5, 0, 5] to [0, 10, 0].
      expect(runtime.triggerPresentationNode?.("device-b", 0)).toBe(true);
      harness.frame(500);
      harness.frame(1000);
      expect(runtime.camera.position.x).toBeCloseTo(2.5, 3);
      expect(runtime.camera.position.y).toBeCloseTo(5, 3);
      expect(runtime.camera.position.z).toBeCloseTo(2.5, 3);
      // Device-a rotation finishes in parallel without interference.
      expect(runtime.getNodeTarget("device-a")!.rotation.y).toBeCloseTo(Math.PI / 2, 3);

      harness.frame(1500);
      expect(runtime.camera.position.x).toBeCloseTo(0, 4);
      expect(runtime.camera.position.y).toBeCloseTo(10, 4);
      expect(runtime.camera.position.z).toBeCloseTo(0, 4);
      expect(runtime.camera.fov).toBeCloseTo(60, 4);

      // If user moves camera away and re-triggers device-b, it smoothly transitions back to View B.
      runtime.applyCameraView({
        id: "manual",
        name: "Manual",
        projection: { kind: "perspective", fov: 50 },
        position: [0, 0, 10],
        target: [0, 0, 0],
        near: 0.1,
        far: 100
      });
      if (harness.frames.size > 0) harness.frame(1600);
      expect(runtime.triggerPresentationNode?.("device-b", 0)).toBe(true);
      harness.frame(2000);
      harness.frame(2500);
      expect(runtime.camera.position.y).toBeCloseTo(5, 3);
      expect(runtime.camera.position.z).toBeCloseTo(5, 3);

      // Explicit applyCameraView cancels in-flight transition cleanly.
      runtime.applyCameraView({
        id: "override",
        name: "Override",
        projection: { kind: "perspective", fov: 48 },
        position: [3, 3, 3],
        target: [0, 0, 0],
        near: 0.1,
        far: 100
      });
      if (harness.frames.size > 0) harness.frame(2800);
      expect(runtime.camera.position.x).toBeCloseTo(3, 4);
      expect(runtime.camera.position.y).toBeCloseTo(3, 4);
      expect(runtime.camera.position.z).toBeCloseTo(3, 4);

      // Exiting presentation mode restores initial camera browsing state and device transform.
      runtime.setPresentationMode?.(false);
      expect(runtime.camera.position.x).toBeCloseTo(0, 4);
      expect(runtime.camera.position.y).toBeCloseTo(0, 4);
      expect(runtime.camera.position.z).toBeCloseTo(10, 4);
      expect(runtime.camera.fov).toBeCloseTo(50, 4);
      expect(runtime.getNodeTarget("device-a")!.rotation.y).toBeCloseTo(0, 4);
    } finally {
      editor.dispose();
    }
  });

  it("retains camera transition config when the target view is deleted, surfaces a locatable problem, and recovers on restore", async () => {
    const unitGlb = createMeshBoxGlb("Pump", [1, 1, 1]);
    const editor = createEditor();
    try {
      editor.dispatch({ type: "import-glb", objectId: "pump", name: "Pump", asset: { id: "pump-asset", source: unitGlb } });
      editor.dispatch({
        type: "create-camera-view",
        view: {
          id: "view-pump",
          name: "Pump View",
          projection: { kind: "perspective", fov: 45 },
          position: [4, 2, 4],
          target: [0, 0, 0],
          near: 0.1,
          far: 100
        }
      });
      const transition: CameraTransitionMotion = {
        kind: "camera-transition",
        cameraViewId: "view-pump",
        durationSeconds: 1.2,
        easing: "ease-out"
      };
      expect(editor.dispatch({ type: "set-node-motions", nodeId: "pump", motions: [transition] }).ok).toBe(true);
      editor.dispatch({ type: "select-node", nodeId: "pump" });

      // Deleting the saved camera view keeps the saved transition config intact.
      expect(editor.dispatch({ type: "delete-camera-view", viewId: "view-pump" }).ok).toBe(true);
      expect(getNodeMotions(editor.getSnapshot().nodes.pump)).toEqual([transition]);
      expect(validateSceneSnapshot(editor.getSnapshot()).ok).toBe(true);

      // Config problem is reported and linked to the pump node row in the workbench model.
      const problems = buildDataConfigProblems(editor.getSnapshot());
      expect(problems).toMatchObject([{
        code: "config-motion-camera-missing",
        target: { kind: "object", objectId: "pump" },
        metadata: { nodeId: "pump", cameraViewId: "view-pump", motionIndex: 0 }
      }]);
      const workbench = buildWorkbenchModel(editor.getSnapshot(), { runtimeReady: true });
      const pumpRow = workbench.hierarchy.rows.find((row) => row.id === "pump");
      expect(pumpRow?.problemIds).toContain(problems[0]!.id);

      // Editing non-target parameters while view is temporarily missing still works.
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "pump",
        motions: [{ ...transition, durationSeconds: 2 }]
      }).ok).toBe(true);

      // Runtime reports camera-missing state and refuses preview/trigger until restored.
      const harness = createMotionRuntimeHarness(unitGlb, "/unit.glb");
      const runtime = harness.mount(editor);
      await runtime.project();
      expect(runtime.getNodeMotionPreviewState?.("pump", 0)).toBe("camera-missing");
      expect(runtime.startNodeMotionPreview?.("pump", 0)).toBe(false);
      runtime.setPresentationMode?.(true);
      expect(runtime.triggerPresentationNode?.("pump", 0)).toBe(false);
      runtime.setPresentationMode?.(false);

      // Recreating the missing camera view clears the problem and restores playback readiness.
      expect(editor.dispatch({
        type: "create-camera-view",
        view: {
          id: "view-pump",
          name: "Pump View",
          projection: { kind: "perspective", fov: 45 },
          position: [4, 2, 4],
          target: [0, 0, 0],
          near: 0.1,
          far: 100
        }
      }).ok).toBe(true);
      await runtime.project();
      expect(buildDataConfigProblems(editor.getSnapshot())).toEqual([]);
      expect(runtime.getNodeMotionPreviewState?.("pump", 0)).toBe("ready");
      expect(runtime.startNodeMotionPreview?.("pump", 0)).toBe(true);
      runtime.stopNodeMotionPreview?.();
    } finally {
      editor.dispose();
    }
  });
});

describe("uv motions", () => {
  it("validates, persists, undoes/redoes, copies/pastes, and .ek3d round-trips preset uv-motion on root objects and GLB children", () => {
    expect(NODE_MOTION_KINDS).toContain("uv-motion");
    expect(NODE_MOTION_UV_SOURCES).toEqual(["preset", "texture"]);
    expect(NODE_MOTION_UV_TEXTURE_SLOTS).toEqual(["map", "emissiveMap", "alphaMap"]);
    expect(NODE_MOTION_UV_PRESETS).toEqual(["water", "arrows", "stripes"]);
    expect(NODE_MOTION_UV_AXES).toEqual(["u", "v"]);
    expect(NODE_MOTION_UV_DIRECTIONS).toEqual(["forward", "reverse"]);
    expect(NODE_MOTION_UV_ACTIONS).toEqual(["start", "stop", "toggle"]);
    expect(DEFAULT_UV_MOTION).toMatchObject({
      kind: "uv-motion",
      source: "preset",
      preset: "water",
      axis: "u",
      direction: "forward",
      speed: 1,
      repeatAlong: 4,
      repeatAcross: 1,
      opacity: 0.85,
      action: "start",
      trigger: { kind: "scene-load" }
    });
    expect(isUvMotion(DEFAULT_UV_MOTION)).toBe(true);
    expect(getNodeMotionPropertyChannel(DEFAULT_UV_MOTION)).toBe("uv-motion");
    expect(resolveNodeMotionUvAction({ action: undefined })).toBe("start");
    expect(resolveNodeMotionUvAction({ action: "toggle" })).toBe("toggle");
    expect(resolveNodeMotionTrigger({
      kind: "uv-motion",
      source: "preset",
      preset: "water",
      axis: "u",
      direction: "forward",
      speed: 1,
      repeatAlong: 4,
      repeatAcross: 1,
      color: "#38bdf8",
      opacity: 0.85
    })).toEqual({ kind: "scene-load" });
    expect(evaluateUvMotionPhaseDelta(0.5, 2, "forward")).toBeCloseTo(1, 6);
    expect(evaluateUvMotionPhaseDelta(0.5, 2, "reverse")).toBeCloseTo(-1, 6);
    expect(evaluateUvMotionPhaseDelta(0.5, 0, "forward")).toBe(0);
    expect(wrapUvMotionPhase(1.25)).toBeCloseTo(0.25, 6);
    expect(wrapUvMotionPhase(-0.25)).toBeCloseTo(0.75, 6);
    expect(wrapUvMotionPhase(0)).toBe(0);

    const pipeGlb = createUvMeshBoxGlb("PipeRoot", [4, 1, 1]);
    const pipeManifest = createGlbImportManifest({
      gltf: {
        parser: {
          json: {
            asset: { version: "2.0" },
            scenes: [{ nodes: [0, 1] }],
            nodes: [{ name: "PipeElbow" }, { name: "PipeCamera", camera: 0 }],
            cameras: [{ name: "PipeCamera", type: "perspective" }]
          }
        }
      }
    });
    const editor = createEditor();
    try {
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "pipe",
        name: "Pipe",
        expandImportedTargets: true,
        asset: { id: "pipe-glb", source: pipeGlb, metadata: attachGlbImportManifestMetadata(undefined, pipeManifest) }
      }).ok).toBe(true);
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "valve",
        name: "Valve",
        asset: { id: "valve-glb", source: pipeGlb }
      }).ok).toBe(true);

      const snapshot0 = editor.getSnapshot();
      const elbowNode = Object.values(snapshot0.nodes).find((node) => node.kind === "imported" && node.name === "PipeElbow")!;
      const camNode = Object.values(snapshot0.nodes).find((node) => node.kind === "imported" && node.source.kind === "camera")!;

      expect(supportsNodeUvMotion(snapshot0.nodes.pipe)).toBe(true);
      expect(supportsNodeUvMotion(elbowNode)).toBe(true);
      expect(supportsNodeUvMotion(camNode)).toBe(false);
      // Existing flow-indicator support remains intact
      expect(supportsNodeFlowIndicatorMotion(snapshot0.nodes.pipe)).toBe(true);

      // Camera node rejects uv-motion
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: camNode.id,
        motions: [DEFAULT_UV_MOTION]
      }).ok).toBe(false);

      const uvMotion: UvMotion = {
        id: "uv-1",
        kind: "uv-motion",
        source: "preset",
        preset: "arrows",
        axis: "v",
        direction: "reverse",
        speed: 1.5,
        repeatAlong: 6,
        repeatAcross: 2,
        color: "#22c55e",
        opacity: 0.75,
        action: "toggle",
        trigger: { kind: "click", targetNodeId: "valve" }
      };
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "pipe",
        motions: [uvMotion]
      }).ok).toBe(true);
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: elbowNode.id,
        motions: [{ ...DEFAULT_UV_MOTION, id: "uv-1", preset: "stripes" }]
      }).ok).toBe(true);
      const committed = editor.getSnapshot();

      // Reject invalid UV motion configurations without mutating committed snapshot
      const invalidVariants: unknown[] = [
        { ...uvMotion, source: "unknown" },
        { ...uvMotion, preset: "bubbles" },
        { ...uvMotion, axis: "x" },
        { ...uvMotion, direction: "sideways" },
        { ...uvMotion, speed: -0.1 },
        { ...uvMotion, speed: Number.NaN },
        { ...uvMotion, repeatAlong: 0 },
        { ...uvMotion, repeatAlong: -2 },
        { ...uvMotion, repeatAcross: 0 },
        { ...uvMotion, repeatAcross: Number.POSITIVE_INFINITY },
        { ...uvMotion, color: "cyan" },
        { ...uvMotion, opacity: -0.05 },
        { ...uvMotion, opacity: 1.2 },
        { ...uvMotion, action: "pause" },
        { ...uvMotion, runtimePhase: 0.5 }
      ];
      for (const bad of invalidVariants) {
        expect(editor.dispatch({
          type: "set-node-motions",
          nodeId: "pipe",
          motions: [bad as NodeMotion]
        }).ok).toBe(false);
      }
      expect(editor.getSnapshot()).toBe(committed);
      expect(validateSceneSnapshot(committed).ok).toBe(true);

      // UV motions are exposed as timeline action candidates and resolvable by ID or index
      expect(getTimelineActionNodeMotionCandidates(committed).filter((c) => c.motionKind === "uv-motion")).toHaveLength(2);
      expect(resolveTimelineNodeMotionAction(committed, { nodeId: "pipe", motionId: "uv-1" })?.motion.kind).toBe("uv-motion");
      expect(resolveTimelineNodeMotionAction(committed, { nodeId: "pipe", motionIndex: 0 })?.motion.kind).toBe("uv-motion");

      // Undo & redo
      expect(editor.undo().ok).toBe(true);
      expect(getNodeMotions(editor.getSnapshot().nodes[elbowNode.id])).toEqual([]);
      expect(editor.redo().ok).toBe(true);
      expect(getNodeMotions(editor.getSnapshot().nodes[elbowNode.id])).toEqual([{ ...DEFAULT_UV_MOTION, id: "uv-1", preset: "stripes" }]);

      // Clipboard copy & paste preserves uv-motion and remaps trigger target when pasted together
      const clipboard = createNodeClipboardPayload(editor.getSnapshot(), ["pipe", "valve"]);
      expect(clipboard).not.toBeNull();
      const pasted = editor.dispatch({ type: "paste-objects", payload: clipboard! });
      expect(pasted.ok).toBe(true);
      const pastedPipe = Object.values(editor.getSnapshot().nodes).find(
        (node) => node.kind === "object" && node.id !== "pipe" && node.id !== "valve" && getNodeMotions(node)[0]?.kind === "uv-motion"
      );
      const pastedValve = Object.values(editor.getSnapshot().nodes).find(
        (node) => node.kind === "object" && node.id !== "pipe" && node.id !== "valve" && node.id !== pastedPipe?.id
      );
      expect(pastedPipe).toBeDefined();
      expect(pastedValve).toBeDefined();
      const pastedMotion = getNodeMotions(pastedPipe)[0] as UvMotion;
      expect(pastedMotion).toMatchObject({
        ...uvMotion,
        trigger: { kind: "click", targetNodeId: pastedValve!.id }
      });

      // .ek3d export & restore round-trip
      const exported = editor.exportProject();
      expect(exported.ok).toBe(true);
      const reopened = createEditor();
      try {
        expect(reopened.importProject(exported.packageBytes!).ok).toBe(true);
        expect(getNodeMotions(reopened.getSnapshot().nodes.pipe)).toEqual([uvMotion]);
        expect(getNodeMotions(reopened.getSnapshot().nodes[elbowNode.id])).toEqual([
          { ...DEFAULT_UV_MOTION, id: "uv-1", preset: "stripes" }
        ]);
      } finally {
        reopened.dispose();
      }
    } finally {
      editor.dispose();
    }
  });

  it("previews built-in preset UV overlays on root and GLB child meshes, supports stop/selection/presentation/dispose cleanup, and never mutates materials or snapshots", async () => {
    const pipeGlb = createUvPipeWithChildGlb();
    const pipeManifest = createGlbImportManifest({
      gltf: {
        parser: {
          json: {
            asset: { version: "2.0" },
            scenes: [{ nodes: [0] }],
            nodes: [
              { name: "PipeRoot", children: [1] },
              { name: "PipeElbow", mesh: 0 }
            ],
            meshes: [{ name: "ElbowMesh", primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 } }] }]
          }
        }
      }
    });
    const editor = createEditor();
    try {
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "pipe",
        name: "Pipe",
        expandImportedTargets: true,
        asset: { id: "pipe-glb", source: pipeGlb, metadata: attachGlbImportManifestMetadata(undefined, pipeManifest) }
      }).ok).toBe(true);
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "valve",
        name: "Valve",
        asset: { id: "valve-glb", source: pipeGlb }
      }).ok).toBe(true);

      const elbowNode = Object.values(editor.getSnapshot().nodes).find((n) => n.kind === "imported" && n.name === "PipeElbow")!;
      // Configure an explicit stop action + click trigger to verify single-item edit preview STILL plays immediately
      const stopClickUv: UvMotion = {
        id: "uv-1",
        kind: "uv-motion",
        source: "preset",
        preset: "arrows",
        axis: "v",
        direction: "reverse",
        speed: 2,
        repeatAlong: 6,
        repeatAcross: 2,
        color: "#22c55e",
        opacity: 0.7,
        action: "stop",
        trigger: { kind: "click", targetNodeId: "valve" }
      };
      expect(editor.dispatch({ type: "set-node-motions", nodeId: "pipe", motions: [stopClickUv] }).ok).toBe(true);
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: elbowNode.id,
        motions: [{ ...DEFAULT_UV_MOTION, id: "uv-child", preset: "stripes", axis: "u", direction: "forward", speed: 1.5, color: "#f59e0b", opacity: 0.9 }]
      }).ok).toBe(true);

      const harness = createMotionRuntimeHarness(pipeGlb, "/pipe.glb");
      const runtime = harness.mount(editor);
      await runtime.project();

      const findUvOverlays = (): Mesh[] => {
        const meshes: Mesh[] = [];
        runtime.scene.traverse((obj) => {
          if ((obj as Mesh).isMesh && obj.userData.runtimeMotionEffect === "uv-motion") {
            meshes.push(obj as Mesh);
          }
        });
        return meshes;
      };

      const pipeObject = runtime.getNodeTarget("pipe")!;
      let sourceMesh: Mesh | null = null;
      pipeObject.traverse((obj) => {
        if (!sourceMesh && (obj as Mesh).isMesh) sourceMesh = obj as Mesh;
      });
      expect(sourceMesh).not.toBeNull();
      const originalMaterial = sourceMesh!.material;

      // 1. Single-item edit preview on root (even with action="stop" & click trigger) renders immediately
      expect(editor.dispatch({ type: "select-node", nodeId: "pipe" }).ok).toBe(true);
      await runtime.project();
      expect(runtime.getNodeMotionPreviewState?.("pipe", 0)).toBe("ready");
      expect(runtime.startNodeMotionPreview?.("pipe", 0)).toBe(true);
      expect(runtime.getNodeMotionPreviewState?.("pipe", 0)).toBe("playing");

      const overlays = findUvOverlays();
      expect(overlays.length).toBeGreaterThan(0);
      const overlay = overlays[0]!;
      expect(overlay.userData.runtimeOnly).toBe(true);
      expect(overlay.geometry).toBe(sourceMesh!.geometry);
      expect(sourceMesh!.material).toBe(originalMaterial);
      const mat = overlay.material as {
        transparent: boolean;
        depthWrite: boolean;
        polygonOffset: boolean;
        uniforms: Record<string, { value: unknown }>;
      };
      expect(mat.transparent).toBe(true);
      expect(mat.depthWrite).toBe(false);
      expect(mat.polygonOffset).toBe(true);
      expect(mat.uniforms.uPreset!.value).toBe(1); // arrows
      expect(mat.uniforms.uAxisMode!.value).toBe(1); // v
      expect(mat.uniforms.uFlowDir!.value).toBe(-1); // reverse
      expect(mat.uniforms.uRepeatAlong!.value).toBe(6);
      expect(mat.uniforms.uRepeatAcross!.value).toBe(2);
      expect(mat.uniforms.uOpacity!.value).toBeCloseTo(0.7, 5);
      expect((mat.uniforms.uColor!.value as Color).getHexString()).toBe("22c55e");

      // Advance frames: phase wraps smoothly in reverse direction
      harness.frame(0);
      expect(mat.uniforms.uPhase!.value).toBe(0);
      harness.frame(200); // 0.2s * 2 cycles/s * -1 = -0.4 -> wrapped 0.6
      expect(mat.uniforms.uPhase!.value).toBeCloseTo(0.6, 5);
      harness.frame(400); // another -0.4 -> 0.2
      expect(mat.uniforms.uPhase!.value).toBeCloseTo(0.2, 5);

      // Persisted snapshot contains zero runtime shader/mesh/phase leakage
      expect(JSON.stringify(editor.getSnapshot())).not.toContain("runtimeMotionEffect");
      expect(JSON.stringify(editor.getSnapshot())).not.toContain("uPhase");

      // Stop preview removes all overlays and restores edit state
      runtime.stopNodeMotionPreview?.();
      expect(findUvOverlays()).toHaveLength(0);
      expect(runtime.scene.getObjectByName("runtime-uv-motion-effects")).toBeUndefined();
      expect(sourceMesh!.material).toBe(originalMaterial);

      // 2. Preview on renderable GLB child node + cleanup on selection switch
      expect(editor.dispatch({ type: "select-node", nodeId: elbowNode.id }).ok).toBe(true);
      await runtime.project();
      expect(runtime.getNodeMotionPreviewState?.(elbowNode.id, 0)).toBe("ready");
      expect(runtime.startNodeMotionPreview?.(elbowNode.id, 0)).toBe(true);
      const childOverlays = findUvOverlays();
      expect(childOverlays).toHaveLength(1);
      const childMat = childOverlays[0]!.material as { uniforms: Record<string, { value: unknown }> };
      expect(childMat.uniforms.uPreset!.value).toBe(2); // stripes
      expect(childMat.uniforms.uAxisMode!.value).toBe(0); // u
      expect(childMat.uniforms.uFlowDir!.value).toBe(1); // forward
      harness.frame(0);
      harness.frame(200); // 0.2s * 1.5 = 0.3
      expect(childMat.uniforms.uPhase!.value).toBeCloseTo(0.3, 5);

      // Switching selected node stops preview and removes overlays
      expect(editor.dispatch({ type: "select-node", nodeId: "valve" }).ok).toBe(true);
      await runtime.project();
      expect(findUvOverlays()).toHaveLength(0);

      // 3. Entering presentation mode stops active edit preview cleanly
      expect(editor.dispatch({ type: "select-node", nodeId: "pipe" }).ok).toBe(true);
      await runtime.project();
      expect(runtime.startNodeMotionPreview?.("pipe", 0)).toBe(true);
      expect(findUvOverlays().length).toBeGreaterThan(0);
      runtime.setPresentationMode?.(true);
      // pipe has click trigger (not scene-load), while elbowNode has scene-load -> only elbowNode's presentation overlay remains
      const afterEnterOverlays = findUvOverlays();
      expect(afterEnterOverlays.every((m) => m.userData.nodeId === elbowNode.id)).toBe(true);

      // 4. Disposing runtime removes all remaining overlays cleanly
      runtime.dispose();
      expect(findUvOverlays()).toHaveLength(0);

      // 5. Transform interaction guards: preview detaches gizmo & locks target transform edits, and active drag blocks preview
      const dragListeners: Record<string, Set<() => void>> = { change: new Set(), mouseDown: new Set(), mouseUp: new Set(), objectChange: new Set() };
      const dragHelper = new Group();
      let attachedTarget: unknown = null;
      const dragRuntime = editor.mountRuntime({
        container: document.createElement("div"),
        resolver: new AssetResolverBridge(() => ({ uri: "/pipe.glb" })),
        loader: { load: async () => (await new GLTFLoader().parseAsync(pipeGlb.buffer, "")).scene },
        rendererFactory: (container) => ({
          domElement: container.ownerDocument.createElement("canvas"),
          setSize() {}, render() {}, dispose() {}
        }),
        interactions: { transform: true },
        transformControlsFactory: () => ({
          attach(obj) { attachedTarget = obj; },
          detach() { attachedTarget = null; },
          dispose() {},
          getHelper: () => dragHelper,
          setMode() {},
          setTranslationSnap() {},
          setRotationSnap() {},
          setScaleSnap() {},
          addEventListener(type, listener) { dragListeners[type]?.add(listener); },
          removeEventListener(type, listener) { dragListeners[type]?.delete(listener); }
        })
      });
      try {
        expect(editor.dispatch({ type: "select-node", nodeId: "pipe" }).ok).toBe(true);
        await dragRuntime.project();
        expect(attachedTarget).not.toBeNull();
        expect(dragRuntime.startNodeMotionPreview?.("pipe", 0)).toBe(true);
        expect(attachedTarget).toBeNull();
        expect(dragRuntime.scene.getObjectByName("runtime-uv-motion-effects")).toBeDefined();

        // While previewing, target transform edits are locked until preview stops
        const lockedResult = editor.dispatch({ type: "set-node-transform", nodeId: "pipe", transform: { position: [1, 0, 0] } });
        expect(lockedResult.ok).toBe(false);
        expect(lockedResult.error).toContain("motion-preview-locked");

        // Stopping UV preview removes overlays, re-attaches gizmo, and unlocks transforms
        dragRuntime.stopNodeMotionPreview?.();
        expect(dragRuntime.scene.getObjectByName("runtime-uv-motion-effects")).toBeUndefined();
        expect(attachedTarget).not.toBeNull();

        // Active transform drag blocks starting UV preview until drag ends
        for (const listener of [...dragListeners.mouseDown!]) listener();
        expect(dragRuntime.startNodeMotionPreview?.("pipe", 0)).toBe(false);
        expect(dragRuntime.scene.getObjectByName("runtime-uv-motion-effects")).toBeUndefined();
        for (const listener of [...dragListeners.mouseUp!]) listener();
        expect(dragRuntime.startNodeMotionPreview?.("pipe", 0)).toBe(true);
        dragRuntime.stopNodeMotionPreview?.();
      } finally {
        dragRuntime.dispose();
      }
    } finally {
      editor.dispose();
    }
  });

  it("supports scene-load auto-flow, valve click toggle/stop, data-condition triggers, and parallel material/data-color playback in presentation mode", async () => {
    const pipeGlb = createUvMeshBoxGlb("PipeMesh", [4, 1, 1]);
    let telemetry: { valveOpen: boolean; temp: number } = { valveOpen: false, temp: 25 };
    const executor: DataRequestExecutor = async () => ({
      ok: true,
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ deviceId: "pipe-c", valveOpen: telemetry.valveOpen, temp: telemetry.temp })
    } as DataResponseDescriptor);
    const editor = createEditor({ executor });
    try {
      expect(editor.dispatch({ type: "import-glb", objectId: "auto-pipe", name: "AutoPipe", asset: { id: "pipe-a", source: pipeGlb } }).ok).toBe(true);
      expect(editor.dispatch({ type: "import-glb", objectId: "valved-pipe", name: "ValvedPipe", asset: { id: "pipe-b", source: pipeGlb } }).ok).toBe(true);
      expect(editor.dispatch({ type: "import-glb", objectId: "valve", name: "Valve", asset: { id: "valve-asset", source: pipeGlb } }).ok).toBe(true);
      expect(editor.dispatch({ type: "import-glb", objectId: "data-pipe", name: "DataPipe", asset: { id: "pipe-c", source: pipeGlb } }).ok).toBe(true);

      // Setup data source for data-pipe
      const connCmd = buildSaveDataConnectionCommand(editor.getSnapshot(), {
        id: "conn-1",
        name: "Plant API",
        baseUrl: "https://api.example.test",
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 5000
      });
      expect(connCmd.ok && editor.dispatch(connCmd.command).ok).toBe(true);
      const queryCmd = buildSaveDataQueryCommand(editor.getSnapshot(), {
        id: "query-1",
        name: "Pipe Status",
        connectionId: "conn-1",
        method: "GET",
        readOnly: true,
        path: "/pipe",
        headers: {},
        parameters: [],
        successCondition: null,
        updatePolicy: createDefaultDataQueryUpdatePolicy(),
        mapping: {
          mode: "single",
          root: [],
          identity: { kind: "path", path: [{ kind: "key", key: "deviceId" }], valueType: "string" },
          displayName: null,
          properties: [
            { key: "valveOpen", label: "Valve Open", type: "boolean", nullable: false, unit: null, source: [{ kind: "key", key: "valveOpen" }], transform: { kind: "raw" }, range: null, allowed: null },
            { key: "temp", label: "Temp", type: "number", nullable: false, unit: "°C", source: [{ kind: "key", key: "temp" }], transform: { kind: "number" }, range: null, allowed: null }
          ],
          observedAt: null,
          sourceQuality: null
        }
      });
      expect(queryCmd.ok && editor.dispatch(queryCmd.command).ok).toBe(true);
      const bindCmd = buildSaveDataObjectBindingCommand(editor.getSnapshot(), {
        objectNodeId: "data-pipe",
        queryId: "query-1",
        deviceId: "pipe-c",
        enabled: true,
        parameterOverrides: {},
        details: [{ key: "valveOpen" }, { key: "temp" }],
        color: {
          propertyKey: "temp",
          rules: [{ operator: "gte", value: 80, color: "#ef4444" }]
        }
      });
      expect(bindCmd.ok && editor.dispatch(bindCmd.command).ok).toBe(true);

      // 1. auto-pipe: default scene-load water UV motion + parallel material transitions (color, highlight, opacity)
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "auto-pipe",
        motions: [
          { ...DEFAULT_UV_MOTION, id: "uv-auto", preset: "water", speed: 1, color: "#38bdf8", opacity: 0.85 },
          { id: "mat-color", kind: "material-transition", property: "color", color: "#ef4444", durationSeconds: 1, easing: "linear", trigger: { kind: "scene-load" } },
          { id: "mat-highlight", kind: "material-transition", property: "highlight", color: "#f59e0b", emissiveIntensity: 1.5, durationSeconds: 1, easing: "linear", trigger: { kind: "scene-load" } },
          { id: "mat-opacity", kind: "material-transition", property: "opacity", opacity: 0.4, durationSeconds: 1, easing: "linear", trigger: { kind: "scene-load" } }
        ]
      }).ok).toBe(true);

      // 2. valved-pipe: click valve -> toggle UV motion, plus an explicit stop UV motion
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "valved-pipe",
        motions: [
          {
            ...DEFAULT_UV_MOTION,
            id: "uv-toggle",
            preset: "arrows",
            axis: "u",
            direction: "forward",
            speed: 2,
            action: "toggle",
            trigger: { kind: "click", targetNodeId: "valve" }
          },
          {
            ...DEFAULT_UV_MOTION,
            id: "uv-stop",
            action: "stop",
            trigger: { kind: "click", targetNodeId: "valved-pipe" }
          }
        ]
      }).ok).toBe(true);

      // 3. data-pipe: data-condition start when valveOpen === true, stop when valveOpen === false
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "data-pipe",
        motions: [
          {
            ...DEFAULT_UV_MOTION,
            id: "uv-data-start",
            preset: "stripes",
            action: "start",
            trigger: { kind: "data-condition", propertyKey: "valveOpen", operator: "eq", value: true }
          },
          {
            ...DEFAULT_UV_MOTION,
            id: "uv-data-stop",
            preset: "stripes",
            action: "stop",
            trigger: { kind: "data-condition", propertyKey: "valveOpen", operator: "eq", value: false }
          }
        ]
      }).ok).toBe(true);

      const harness = createMotionRuntimeHarness(pipeGlb, "/pipe.glb");
      const runtime = harness.mount(editor);
      await runtime.project();

      const findUvOverlaysFor = (targetNodeId: string): Mesh[] => {
        const meshes: Mesh[] = [];
        runtime.scene.traverse((obj) => {
          if ((obj as Mesh).isMesh && obj.userData.runtimeMotionEffect === "uv-motion" && obj.userData.nodeId === targetNodeId) {
            meshes.push(obj as Mesh);
          }
        });
        return meshes;
      };

      const getFirstMesh = (targetNodeId: string): Mesh => {
        let found: Mesh | null = null;
        runtime.getNodeTarget(targetNodeId)!.traverse((obj) => {
          if (!found && (obj as Mesh).isMesh) found = obj as Mesh;
        });
        return found!;
      };

      const autoOriginalMat = getFirstMesh("auto-pipe").material;
      const dataOriginalMat = getFirstMesh("data-pipe").material;

      // Enter presentation mode
      runtime.setPresentationMode?.(true);
      await new Promise((resolve) => setTimeout(resolve, 20));

      // auto-pipe starts UV flow AND all 3 material transitions in parallel!
      expect(findUvOverlaysFor("auto-pipe")).toHaveLength(1);
      expect(findUvOverlaysFor("valved-pipe")).toHaveLength(0);
      expect(findUvOverlaysFor("data-pipe")).toHaveLength(0);

      harness.frame(0);
      harness.frame(1000);
      // Both UV overlay phase AND material color/highlight/opacity transitions progressed simultaneously!
      expect(findUvOverlaysFor("auto-pipe")).toHaveLength(1);
      const autoActiveMat = getFirstMesh("auto-pipe").material as MeshStandardMaterial;
      expect(autoActiveMat.color.getHexString()).toBe("ef4444");
      expect(autoActiveMat.emissive.getHexString()).toBe("f59e0b");
      expect(autoActiveMat.emissiveIntensity).toBeCloseTo(1.5, 4);
      expect(autoActiveMat.opacity).toBeCloseTo(0.4, 4);

      // valved-pipe: trigger toggle ON -> overlay appears and animates
      expect(runtime.triggerPresentationNode?.("valved-pipe", 0)).toBe(true);
      expect(findUvOverlaysFor("valved-pipe")).toHaveLength(1);
      const valvedMat = findUvOverlaysFor("valved-pipe")[0]!.material as { uniforms: Record<string, { value: number }> };
      harness.frame(1100);
      harness.frame(1200);
      expect(valvedMat.uniforms.uPhase!.value).toBeCloseTo(0.2, 5);

      // trigger toggle OFF -> overlay hidden/removed, clean pipe wall restored
      expect(runtime.triggerPresentationNode?.("valved-pipe", 0)).toBe(true);
      expect(findUvOverlaysFor("valved-pipe")).toHaveLength(0);

      // trigger toggle ON again, then explicit STOP action -> overlay removed
      expect(runtime.triggerPresentationNode?.("valved-pipe", 0)).toBe(true);
      expect(findUvOverlaysFor("valved-pipe")).toHaveLength(1);
      expect(runtime.triggerPresentationNode?.("valved-pipe", 1)).toBe(true);
      expect(findUvOverlaysFor("valved-pipe")).toHaveLength(0);

      // data-pipe: data-condition valveOpen=true starts UV flow + data color rule temp=90 turns pipe red in parallel!
      telemetry = { valveOpen: true, temp: 90 };
      await editor.getDataService!().refreshPreview();
      expect(findUvOverlaysFor("data-pipe")).toHaveLength(1);
      const dataActiveMat = getFirstMesh("data-pipe").material as MeshStandardMaterial;
      expect(dataActiveMat.color.getHexString()).toBe("ef4444");

      // Re-triggering start while active preserves continuous phase instead of resetting
      harness.frame(1300);
      harness.frame(1550);
      const dataUvMat = findUvOverlaysFor("data-pipe")[0]!.material as { uniforms: Record<string, { value: number }> };
      const phaseMidFlow = dataUvMat.uniforms.uPhase!.value;
      expect(phaseMidFlow).toBeCloseTo(0.25, 5);
      expect(runtime.triggerPresentationNode?.("data-pipe", 0)).toBe(true);
      expect(dataUvMat.uniforms.uPhase!.value).toBeCloseTo(phaseMidFlow, 5);

      // data-condition valveOpen=false triggers stop -> UV overlay removed while data color stays red!
      telemetry = { valveOpen: false, temp: 90 };
      await editor.getDataService!().refreshPreview();
      expect(findUvOverlaysFor("data-pipe")).toHaveLength(0);
      expect((getFirstMesh("data-pipe").material as MeshStandardMaterial).color.getHexString()).toBe("ef4444");

      // Exit presentation mode -> all overlays removed and edit materials cleanly restored
      runtime.setPresentationMode?.(false);
      expect(findUvOverlaysFor("auto-pipe")).toHaveLength(0);
      expect(findUvOverlaysFor("valved-pipe")).toHaveLength(0);
      expect(findUvOverlaysFor("data-pipe")).toHaveLength(0);
      expect(getFirstMesh("auto-pipe").material).toBe(autoOriginalMat);
      expect(getFirstMesh("data-pipe").material).toBe(dataOriginalMat);
    } finally {
      editor.dispose();
    }
  });

  it("retains uv-motion config, surfaces bilingual diagnostics and problems when meshes lack UVs or no mesh exists, and skips safely without throwing", async () => {
    const noUvGlb = createMeshBoxGlb("NoUvPipe", [2, 1, 1]);
    const emptyGlb = encodeGlb({
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ name: "EmptyAnchor" }]
    });

    const editor = createEditor();
    try {
      expect(editor.dispatch({ type: "import-glb", objectId: "no-uv-pipe", name: "NoUvPipe", asset: { id: "no-uv-asset" } }).ok).toBe(true);
      expect(editor.dispatch({ type: "import-glb", objectId: "empty-node", name: "EmptyNode", asset: { id: "empty-asset" } }).ok).toBe(true);

      // Config saves cleanly even on UV-less and mesh-less nodes
      expect(editor.dispatch({ type: "set-node-motions", nodeId: "no-uv-pipe", motions: [DEFAULT_UV_MOTION] }).ok).toBe(true);
      expect(editor.dispatch({ type: "set-node-motions", nodeId: "empty-node", motions: [DEFAULT_UV_MOTION] }).ok).toBe(true);

      // Also verify mixed sibling meshes (one with UVs, one without UVs) overlay ONLY the UV-bearing mesh cleanly
      expect(editor.dispatch({ type: "import-glb", objectId: "mixed-pipe", name: "MixedPipe", asset: { id: "mixed-asset" } }).ok).toBe(true);
      expect(editor.dispatch({ type: "set-node-motions", nodeId: "mixed-pipe", motions: [DEFAULT_UV_MOTION] }).ok).toBe(true);
      const mixedRoot = new Group();
      const uvGeom = new BoxGeometry(2, 1, 1);
      const uvMesh = new Mesh(uvGeom, new MeshStandardMaterial());
      uvMesh.name = "UvSegment";
      const plainGeom = new BoxGeometry(1, 1, 1);
      plainGeom.deleteAttribute("uv");
      const plainMesh = new Mesh(plainGeom, new MeshStandardMaterial());
      plainMesh.name = "PlainFlange";
      mixedRoot.add(uvMesh, plainMesh);

      const glbs: Record<string, Uint8Array<ArrayBuffer>> = {
        "/no-uv-asset.glb": noUvGlb,
        "/empty-asset.glb": emptyGlb
      };
      const runtime = editor.mountRuntime({
        container: document.createElement("div"),
        resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
        loader: {
          load: async (resolved) => resolved.uri === "/mixed-asset.glb"
            ? mixedRoot
            : (await new GLTFLoader().parseAsync(glbs[resolved.uri]!.buffer, "")).scene
        },
        rendererFactory: (container) => ({
          domElement: container.ownerDocument.createElement("canvas"),
          setSize() {}, render() {}, dispose() {}
        })
      });
      await runtime.project();

      // Mixed node is ready with no UV problem and creates an overlay ONLY for the UV-bearing mesh
      expect(runtime.getNodeMotionPreviewState?.("mixed-pipe", 0)).toBe("ready");
      expect(runtime.getProblems().filter((p) => p.objectId === "mixed-pipe")).toEqual([]);
      expect(editor.dispatch({ type: "select-node", nodeId: "mixed-pipe" }).ok).toBe(true);
      await runtime.project();
      expect(runtime.startNodeMotionPreview?.("mixed-pipe", 0)).toBe(true);
      const mixedOverlays: Mesh[] = [];
      runtime.scene.traverse((obj) => {
        if ((obj as Mesh).isMesh && obj.userData.runtimeMotionEffect === "uv-motion") {
          mixedOverlays.push(obj as Mesh);
        }
      });
      expect(mixedOverlays).toHaveLength(1);
      expect(mixedOverlays[0]!.geometry).toBe(uvGeom);
      runtime.stopNodeMotionPreview?.();

      // Preview states clearly distinguish missing UV vs missing mesh
      expect(runtime.getNodeMotionPreviewState?.("no-uv-pipe", 0)).toBe("uv-missing");
      expect(runtime.getNodeMotionPreviewState?.("empty-node", 0)).toBe("mesh-unsupported");

      // Runtime problems surface both issues for the Problems panel
      const problems = runtime.getProblems();
      expect(problems.find((p) => p.code === "motion-uv-missing")).toMatchObject({
        severity: "warning",
        code: "motion-uv-missing",
        objectId: "no-uv-pipe",
        display: {
          titleDescriptor: { key: "problem.motionUv.missingUv.title" },
          detailDescriptor: { key: "problem.motionUv.missingUv.detail" }
        }
      });
      expect(problems.find((p) => p.code === "motion-uv-no-mesh")).toMatchObject({
        severity: "warning",
        code: "motion-uv-no-mesh",
        objectId: "empty-node",
        display: {
          titleDescriptor: { key: "problem.motionUv.noMesh.title" },
          detailDescriptor: { key: "problem.motionUv.noMesh.detail" }
        }
      });

      // Preview and presentation playback skip safely without throwing
      expect(editor.dispatch({ type: "select-node", nodeId: "no-uv-pipe" }).ok).toBe(true);
      await runtime.project();
      expect(runtime.startNodeMotionPreview?.("no-uv-pipe", 0)).toBe(false);
      expect(() => runtime.setPresentationMode?.(true)).not.toThrow();
      expect(runtime.triggerPresentationNode?.("no-uv-pipe", 0)).toBe(false);
      expect(runtime.triggerPresentationNode?.("empty-node", 0)).toBe(false);
      runtime.setPresentationMode?.(false);

      // Removing uv-motion clears the runtime problems
      expect(editor.dispatch({ type: "set-node-motions", nodeId: "no-uv-pipe", motions: [] }).ok).toBe(true);
      expect(editor.dispatch({ type: "set-node-motions", nodeId: "empty-node", motions: [] }).ok).toBe(true);
      await runtime.project();
      expect(runtime.getProblems().filter((p) => p.code === "motion-uv-missing" || p.code === "motion-uv-no-mesh")).toEqual([]);
    } finally {
      editor.dispose();
    }
  });

  it("supports switching UV motion between preset and node-texture modes, updates inspector fields and default repeats, and persists/round-trips texture UV configs", () => {
    const defaultTextureUv = createDefaultUvMotion("texture");
    expect(defaultTextureUv).toMatchObject({
      kind: "uv-motion",
      source: "texture",
      textureSlot: "map",
      axis: "u",
      direction: "forward",
      speed: 1,
      repeatAlong: 1,
      repeatAcross: 1,
      action: "start",
      trigger: { kind: "scene-load" }
    });
    expect(resolveNodeMotionUvTextureSlot({ textureSlot: undefined })).toBe("map");
    expect(resolveNodeMotionUvTextureSlot({ textureSlot: "emissiveMap" })).toBe("emissiveMap");
    expect(resolveNodeMotionUvTextureSlot({ textureSlot: "alphaMap" })).toBe("alphaMap");

    // Switching from default preset (4x1) -> texture resets repeat to 1x1 and sets textureSlot to "map"
    const switchedToTexture = updateNodeMotionField(DEFAULT_UV_MOTION, "motion.uvSource", "texture") as UvMotion;
    expect(switchedToTexture).not.toBeNull();
    expect(switchedToTexture.source).toBe("texture");
    expect(switchedToTexture.textureSlot).toBe("map");
    expect(switchedToTexture.repeatAlong).toBe(1);
    expect(switchedToTexture.repeatAcross).toBe(1);

    // Inspector hides preset, overlay color, and opacity in texture mode and exposes texture slot
    const textureFieldIds = buildNodeMotionFields(switchedToTexture, "ready").map((field) => field.id);
    expect(textureFieldIds).toContain("motion.uvSource");
    expect(textureFieldIds).toContain("motion.uvTextureSlot");
    expect(textureFieldIds).not.toContain("motion.uvPreset");
    expect(textureFieldIds).not.toContain("motion.uvColor");
    expect(textureFieldIds).not.toContain("motion.uvOpacity");
    // Preset-only fields reject updates while in texture mode
    expect(updateNodeMotionField(switchedToTexture, "motion.uvPreset", "arrows")).toBeNull();
    expect(updateNodeMotionField(switchedToTexture, "motion.uvColor", "#ff0000")).toBeNull();
    expect(updateNodeMotionField(switchedToTexture, "motion.uvOpacity", "0.5")).toBeNull();
    expect(updateNodeMotionField(switchedToTexture, "motion.uvTextureSlot", "normalMap")).toBeNull();

    const emissiveUv = updateNodeMotionField(switchedToTexture, "motion.uvTextureSlot", "emissiveMap") as UvMotion;
    expect(emissiveUv?.textureSlot).toBe("emissiveMap");

    // Switching back from default texture (1x1) -> preset restores 4x1 repeat and hides textureSlot
    const switchedBackToPreset = updateNodeMotionField(emissiveUv, "motion.uvSource", "preset") as UvMotion;
    expect(switchedBackToPreset.source).toBe("preset");
    expect(switchedBackToPreset.textureSlot).toBeUndefined();
    expect(switchedBackToPreset.repeatAlong).toBe(4);
    expect(switchedBackToPreset.repeatAcross).toBe(1);
    const presetFieldIds = buildNodeMotionFields(switchedBackToPreset, "ready").map((field) => field.id);
    expect(presetFieldIds).toContain("motion.uvPreset");
    expect(presetFieldIds).toContain("motion.uvColor");
    expect(presetFieldIds).toContain("motion.uvOpacity");
    expect(presetFieldIds).not.toContain("motion.uvTextureSlot");
    expect(updateNodeMotionField(switchedBackToPreset, "motion.uvTextureSlot", "alphaMap")).toBeNull();

    // Custom repeat values are preserved when switching source mode
    const customRepeatTexture = updateNodeMotionField(
      updateNodeMotionField(switchedToTexture, "motion.uvRepeatAlong", "2.5")!,
      "motion.uvRepeatAcross",
      "1.5"
    ) as UvMotion;
    const customSwitchedBack = updateNodeMotionField(customRepeatTexture, "motion.uvSource", "preset") as UvMotion;
    expect(customSwitchedBack.repeatAlong).toBe(2.5);
    expect(customSwitchedBack.repeatAcross).toBe(1.5);

    // Editor validation, undo/redo, copy/paste, and .ek3d round-trip for texture UV motion
    const pipeGlb = createUvMeshBoxGlb("BeltRoot", [4, 1, 1]);
    const editor = createEditor();
    try {
      expect(editor.dispatch({ type: "import-glb", objectId: "belt", name: "Belt", asset: { id: "belt-glb", source: pipeGlb } }).ok).toBe(true);
      const textureUv: UvMotion = {
        ...createDefaultUvMotion("texture"),
        id: "uv-belt",
        textureSlot: "alphaMap" as NodeMotionUvTextureSlot,
        axis: "v",
        direction: "reverse",
        speed: 0.75,
        repeatAlong: 2,
        repeatAcross: 1.5,
        action: "toggle",
        trigger: { kind: "click" }
      };
      expect(editor.dispatch({ type: "set-node-motions", nodeId: "belt", motions: [textureUv] }).ok).toBe(true);
      const committed = editor.getSnapshot();
      // Reject invalid texture slots and runtime texture leakage
      for (const bad of [
        { ...textureUv, textureSlot: "normalMap" },
        { ...textureUv, textureSlot: "" },
        { ...textureUv, runtimeTexture: {} }
      ]) {
        expect(editor.dispatch({ type: "set-node-motions", nodeId: "belt", motions: [bad as NodeMotion] }).ok).toBe(false);
      }
      expect(editor.getSnapshot()).toBe(committed);
      expect(validateSceneSnapshot(committed).ok).toBe(true);

      expect(editor.undo().ok).toBe(true);
      expect(getNodeMotions(editor.getSnapshot().nodes.belt)).toEqual([]);
      expect(editor.redo().ok).toBe(true);
      expect(getNodeMotions(editor.getSnapshot().nodes.belt)).toEqual([textureUv]);

      const exported = editor.exportProject();
      expect(exported.ok).toBe(true);
      const reopened = createEditor();
      try {
        expect(reopened.importProject(exported.packageBytes!).ok).toBe(true);
        expect(getNodeMotions(reopened.getSnapshot().nodes.belt)).toEqual([textureUv]);
      } finally {
        reopened.dispose();
      }
    } finally {
      editor.dispose();
    }
  });

  it("scrolls node textures on map/emissiveMap/alphaMap with repeat multipliers, RepeatWrapping, modulo phase wrap, shared material/texture isolation, and clean restore", async () => {
    const sharedMapImage = { width: 16, height: 16 } as unknown as HTMLImageElement;
    const sharedEmissiveImage = { width: 16, height: 16 } as unknown as HTMLImageElement;
    const sharedAlphaImage = { width: 16, height: 16 } as unknown as HTMLImageElement;

    const sharedMap = new Texture(sharedMapImage);
    sharedMap.wrapS = ClampToEdgeWrapping;
    sharedMap.wrapT = ClampToEdgeWrapping;
    sharedMap.repeat.set(2, 3);
    sharedMap.offset.set(0.2, 0.4);

    const sharedEmissive = new Texture(sharedEmissiveImage);
    sharedEmissive.wrapS = ClampToEdgeWrapping;
    sharedEmissive.wrapT = ClampToEdgeWrapping;
    sharedEmissive.repeat.set(3, 4);
    sharedEmissive.offset.set(0.15, 0.25);

    const sharedAlpha = new Texture(sharedAlphaImage);
    sharedAlpha.wrapS = ClampToEdgeWrapping;
    sharedAlpha.wrapT = ClampToEdgeWrapping;
    sharedAlpha.repeat.set(1, 2);
    sharedAlpha.offset.set(0.1, 0.3);

    const sharedMaterial = new MeshStandardMaterial({
      color: "#336699",
      emissive: "#112233",
      emissiveIntensity: 0.7,
      opacity: 0.9,
      transparent: true,
      map: sharedMap,
      emissiveMap: sharedEmissive,
      alphaMap: sharedAlpha
    });
    const plainMaterial = new MeshStandardMaterial({ color: "#999999" });
    const multiMaterials = [sharedMaterial, plainMaterial];

    const meshA = new Mesh(new BoxGeometry(4, 1, 1), sharedMaterial);
    const rootA = new Group();
    rootA.add(meshA);

    const meshB = new Mesh(new BoxGeometry(4, 1, 1), sharedMaterial);
    const rootB = new Group();
    rootB.add(meshB);

    const meshMulti = new Mesh(new BoxGeometry(2, 1, 1), multiMaterials);
    const rootMulti = new Group();
    rootMulti.add(meshMulti);

    const editor = createEditor();
    try {
      expect(editor.dispatch({ type: "import-glb", objectId: "pipe-a", name: "PipeA", asset: { id: "asset-a" } }).ok).toBe(true);
      expect(editor.dispatch({ type: "import-glb", objectId: "pipe-b", name: "PipeB", asset: { id: "asset-b" } }).ok).toBe(true);
      expect(editor.dispatch({ type: "import-glb", objectId: "pipe-multi", name: "PipeMulti", asset: { id: "asset-multi" } }).ok).toBe(true);

      const mapMotionU: UvMotion = {
        ...createDefaultUvMotion("texture"),
        id: "uv-map-u",
        textureSlot: "map",
        axis: "u",
        direction: "forward",
        speed: 2,
        repeatAlong: 1.5,
        repeatAcross: 2
      };
      const emissiveMotionV: UvMotion = {
        ...createDefaultUvMotion("texture"),
        id: "uv-emissive-v",
        textureSlot: "emissiveMap",
        axis: "v",
        direction: "reverse",
        speed: 1,
        repeatAlong: 2,
        repeatAcross: 0.5
      };
      const alphaMotion: UvMotion = {
        ...createDefaultUvMotion("texture"),
        id: "uv-alpha",
        textureSlot: "alphaMap",
        axis: "u",
        direction: "forward",
        speed: 1,
        repeatAlong: 1,
        repeatAcross: 1
      };

      expect(editor.dispatch({ type: "set-node-motions", nodeId: "pipe-a", motions: [mapMotionU, emissiveMotionV] }).ok).toBe(true);
      expect(editor.dispatch({ type: "set-node-motions", nodeId: "pipe-b", motions: [emissiveMotionV] }).ok).toBe(true);
      expect(editor.dispatch({ type: "set-node-motions", nodeId: "pipe-multi", motions: [alphaMotion] }).ok).toBe(true);

      const frames = new Map<number, FrameRequestCallback>();
      let handle = 0;
      const runFrame = (time: number) => {
        const queued = [...frames.entries()];
        frames.clear();
        for (const [, cb] of queued) cb(time);
      };
      const roots: Record<string, Group> = {
        "/asset-a.glb": rootA,
        "/asset-b.glb": rootB,
        "/asset-multi.glb": rootMulti
      };
      const runtime = editor.mountRuntime({
        container: document.createElement("div"),
        resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
        loader: { load: async (resolved) => roots[resolved.uri]! },
        rendererFactory: (container) => ({
          domElement: container.ownerDocument.createElement("canvas"),
          setSize() {}, render() {}, dispose() {}
        }),
        scheduleFrame: (cb) => {
          const next = ++handle;
          frames.set(next, cb);
          return next;
        },
        cancelFrame: (id) => { frames.delete(id); }
      });
      await runtime.project();

      const initialMapSourceVersion = sharedMap.source.version;
      const initialEmissiveSourceVersion = sharedEmissive.source.version;
      const initialAlphaSourceVersion = sharedAlpha.source.version;

      // 1. Preview pipe-a motion 0 (map, U, forward, repeat 1.5x2) while pipe-b stays untouched
      expect(editor.dispatch({ type: "select-node", nodeId: "pipe-a" }).ok).toBe(true);
      await runtime.project();
      expect(runtime.getNodeMotionPreviewState?.("pipe-a", 0)).toBe("ready");
      expect(runtime.startNodeMotionPreview?.("pipe-a", 0)).toBe(true);

      expect(meshA.material).not.toBe(sharedMaterial);
      const clonedMatA = meshA.material as MeshStandardMaterial;
      const clonedMapA = clonedMatA.map!;
      expect(clonedMapA).not.toBe(sharedMap);
      expect(clonedMapA.source).toBe(sharedMap.source);
      expect(clonedMapA.image).toBe(sharedMapImage);
      expect(sharedMap.source.version).toBe(initialMapSourceVersion);
      expect(clonedMapA.wrapS).toBe(RepeatWrapping);
      expect(clonedMapA.wrapT).toBe(RepeatWrapping);
      expect(clonedMapA.repeat.x).toBeCloseTo(3, 5); // 2 * 1.5
      expect(clonedMapA.repeat.y).toBeCloseTo(6, 5); // 3 * 2
      // Untouched slots and material properties remain intact
      expect(clonedMatA.emissiveMap).toBe(sharedEmissive);
      expect(clonedMatA.alphaMap).toBe(sharedAlpha);
      expect(clonedMatA.color.getHexString()).toBe("336699");
      expect(clonedMatA.emissive.getHexString()).toBe("112233");
      expect(clonedMatA.emissiveIntensity).toBeCloseTo(0.7, 5);
      expect(clonedMatA.opacity).toBeCloseTo(0.9, 5);

      // Visual forward (+U) decreases UV sampling offset (sampledUv = repeat * uv + offset), matching preset mode
      runFrame(0);
      expect(clonedMapA.offset.x).toBeCloseTo(0.2, 5);
      expect(clonedMapA.offset.y).toBeCloseTo(0.4, 5);
      runFrame(200); // phase +0.4 -> wrap(0.2 - 0.4) = 0.8
      expect(clonedMapA.offset.x).toBeCloseTo(0.8, 5);
      expect(clonedMapA.offset.y).toBeCloseTo(0.4, 5);
      runFrame(450); // phase +0.5 (total 0.9) -> wrap(0.2 - 0.9) = 0.3
      expect(clonedMapA.offset.x).toBeCloseTo(0.3, 5);
      expect(clonedMapA.offset.y).toBeCloseTo(0.4, 5);
      runFrame(100450); // +200.0 cycles -> stays wrapped in [0, 1) at 0.3
      expect(clonedMapA.offset.x).toBeCloseTo(0.3, 5);

      // pipe-b sharing the exact same material/texture is completely unaffected
      expect(meshB.material).toBe(sharedMaterial);
      expect(sharedMaterial.map).toBe(sharedMap);
      expect(sharedMap.wrapS).toBe(ClampToEdgeWrapping);
      expect(sharedMap.wrapT).toBe(ClampToEdgeWrapping);
      expect(sharedMap.repeat.x).toBe(2);
      expect(sharedMap.repeat.y).toBe(3);
      expect(sharedMap.offset.x).toBe(0.2);
      expect(sharedMap.offset.y).toBe(0.4);

      // Stop preview restores exact original material reference
      runtime.stopNodeMotionPreview?.();
      expect(meshA.material).toBe(sharedMaterial);
      expect(sharedMaterial.map).toBe(sharedMap);

      // 2. Preview pipe-a motion 1 (emissiveMap, V, reverse, repeatAlong=2 -> Y, repeatAcross=0.5 -> X)
      expect(runtime.startNodeMotionPreview?.("pipe-a", 1)).toBe(true);
      const clonedMatEmissive = meshA.material as MeshStandardMaterial;
      const clonedEmissiveA = clonedMatEmissive.emissiveMap!;
      expect(clonedEmissiveA).not.toBe(sharedEmissive);
      expect(clonedEmissiveA.source).toBe(sharedEmissive.source);
      expect(sharedEmissive.source.version).toBe(initialEmissiveSourceVersion);
      expect(clonedEmissiveA.wrapS).toBe(RepeatWrapping);
      expect(clonedEmissiveA.wrapT).toBe(RepeatWrapping);
      expect(clonedEmissiveA.repeat.x).toBeCloseTo(1.5, 5); // 3 * 0.5
      expect(clonedEmissiveA.repeat.y).toBeCloseTo(8, 5); // 4 * 2
      expect(clonedMatEmissive.map).toBe(sharedMap);
      runFrame(0);
      expect(clonedEmissiveA.offset.x).toBeCloseTo(0.15, 5);
      expect(clonedEmissiveA.offset.y).toBeCloseTo(0.25, 5);
      runFrame(400); // reverse phase -0.4 -> wrap(0.25 - (-0.4)) = 0.65
      expect(clonedEmissiveA.offset.x).toBeCloseTo(0.15, 5);
      expect(clonedEmissiveA.offset.y).toBeCloseTo(0.65, 5);
      runtime.stopNodeMotionPreview?.();
      expect(meshA.material).toBe(sharedMaterial);

      // 3. Multi-material mesh scrolls alphaMap on slot 0 while safely skipping textureless slot 1
      expect(editor.dispatch({ type: "select-node", nodeId: "pipe-multi" }).ok).toBe(true);
      await runtime.project();
      expect(runtime.startNodeMotionPreview?.("pipe-multi", 0)).toBe(true);
      expect(Array.isArray(meshMulti.material)).toBe(true);
      const multiCloned = meshMulti.material as MeshStandardMaterial[];
      expect(multiCloned[0]!.alphaMap).not.toBe(sharedAlpha);
      expect(multiCloned[0]!.alphaMap!.source).toBe(sharedAlpha.source);
      expect(sharedAlpha.source.version).toBe(initialAlphaSourceVersion);
      expect(multiCloned[0]!.alphaMap!.repeat.x).toBeCloseTo(1, 5);
      expect(multiCloned[0]!.alphaMap!.repeat.y).toBeCloseTo(2, 5);
      expect(multiCloned[1]!.alphaMap).toBeNull();
      runFrame(0);
      runFrame(300); // phase +0.3 -> wrap(0.1 - 0.3) = 0.8
      expect(multiCloned[0]!.alphaMap!.offset.x).toBeCloseTo(0.8, 5);
      expect(multiCloned[0]!.alphaMap!.offset.y).toBeCloseTo(0.3, 5);
      runtime.stopNodeMotionPreview?.();
      expect(meshMulti.material).toBe(multiMaterials);

      // 4. Presentation mode: pipe-a (map U) and pipe-b (emissiveMap V) run independently in parallel from shared material
      // Keep only motion 0 on pipe-a so pipe-a runs map U while pipe-b runs emissiveMap V
      expect(editor.dispatch({ type: "set-node-motions", nodeId: "pipe-a", motions: [mapMotionU] }).ok).toBe(true);
      await runtime.project();
      runtime.setPresentationMode?.(true);
      const presMatA = meshA.material as MeshStandardMaterial;
      const presMatB = meshB.material as MeshStandardMaterial;
      expect(presMatA).not.toBe(sharedMaterial);
      expect(presMatB).not.toBe(sharedMaterial);
      expect(presMatA).not.toBe(presMatB);
      expect(presMatA.map).not.toBe(sharedMap);
      expect(presMatB.map).toBe(sharedMap);
      expect(presMatB.emissiveMap).not.toBe(sharedEmissive);
      expect(presMatA.emissiveMap).toBe(sharedEmissive);
      expect(sharedMap.source.version).toBe(initialMapSourceVersion);
      expect(sharedEmissive.source.version).toBe(initialEmissiveSourceVersion);

      runFrame(0);
      runFrame(250);
      expect(presMatA.map!.offset.x).toBeCloseTo(0.7, 5); // wrap(0.2 - 0.5) = 0.7
      expect(presMatB.emissiveMap!.offset.y).toBeCloseTo(0.5, 5); // wrap(0.25 - (-0.25)) = 0.5
      expect(sharedMap.offset.x).toBe(0.2);
      expect(sharedEmissive.offset.y).toBe(0.25);

      // Dispose cleans up and restores all original material references
      runtime.dispose();
      expect(meshA.material).toBe(sharedMaterial);
      expect(meshB.material).toBe(sharedMaterial);
      expect(meshMulti.material).toBe(multiMaterials);
      expect(sharedMap.wrapS).toBe(ClampToEdgeWrapping);
      expect(sharedEmissive.wrapS).toBe(ClampToEdgeWrapping);
      expect(sharedAlpha.wrapS).toBe(ClampToEdgeWrapping);
    } finally {
      editor.dispose();
    }
  });

  it("pauses node-texture UV scrolling in place on stop/toggle-off, resumes smoothly from current offset, and coexists with material transitions and live data colors", async () => {
    const mapImage = { width: 8, height: 8 } as unknown as HTMLImageElement;
    const baseMap = new Texture(mapImage);
    baseMap.wrapS = ClampToEdgeWrapping;
    baseMap.wrapT = ClampToEdgeWrapping;
    baseMap.repeat.set(2, 1);
    baseMap.offset.set(0.1, 0.2);

    const origMatBelt = new MeshStandardMaterial({ color: "#cbd5e1", opacity: 1, map: baseMap });
    const meshBelt = new Mesh(new BoxGeometry(4, 1, 1), origMatBelt);
    const rootBelt = new Group();
    rootBelt.add(meshBelt);

    const origMatDataPipe = new MeshStandardMaterial({ color: "#cbd5e1", opacity: 1, map: baseMap });
    const meshDataPipe = new Mesh(new BoxGeometry(4, 1, 1), origMatDataPipe);
    const rootDataPipe = new Group();
    rootDataPipe.add(meshDataPipe);

    const origMatOrderTest = new MeshStandardMaterial({ color: "#cbd5e1", opacity: 1, map: baseMap });
    const meshOrderTest = new Mesh(new BoxGeometry(4, 1, 1), origMatOrderTest);
    const rootOrderTest = new Group();
    rootOrderTest.add(meshOrderTest);

    const origMatNested = new MeshStandardMaterial({ color: "#cbd5e1", opacity: 1, map: baseMap });
    const meshNested = new Mesh(new BoxGeometry(2, 1, 1), origMatNested);
    meshNested.name = "Segment";
    const rootNested = new Group();
    rootNested.add(meshNested);
    const initialBaseSourceVersion = baseMap.source.version;

    let telemetry: { running: boolean; temp: number } = { running: false, temp: 25 };
    const executor: DataRequestExecutor = async () => ({
      ok: true,
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ deviceId: "data-belt", running: telemetry.running, temp: telemetry.temp })
    } as DataResponseDescriptor);
    const editor = createEditor({ executor });
    try {
      expect(editor.dispatch({ type: "import-glb", objectId: "belt", name: "Belt", asset: { id: "belt-asset" } }).ok).toBe(true);
      expect(editor.dispatch({ type: "import-glb", objectId: "data-belt", name: "DataBelt", asset: { id: "data-belt-asset" } }).ok).toBe(true);
      expect(editor.dispatch({ type: "import-glb", objectId: "order-belt", name: "OrderBelt", asset: { id: "order-belt-asset" } }).ok).toBe(true);
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "nested-pipe",
        name: "NestedPipe",
        expandImportedTargets: true,
        asset: {
          id: "nested-pipe-asset",
          metadata: attachGlbImportManifestMetadata(undefined, createGlbImportManifest({
            gltf: {
              parser: {
                json: {
                  asset: { version: "2.0" },
                  scenes: [{ nodes: [0] }],
                  nodes: [{ name: "Segment" }]
                }
              }
            }
          }))
        }
      }).ok).toBe(true);
      const nestedSegmentId = Object.values(editor.getSnapshot().nodes).find((node) => node.name === "Segment")!.id;

      // Data source binding with alarm color rule (temp >= 80 -> #ef4444)
      const connCmd = buildSaveDataConnectionCommand(editor.getSnapshot(), {
        id: "conn-1",
        name: "Plant API",
        baseUrl: "https://api.example.test",
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 5000
      });
      expect(connCmd.ok && editor.dispatch(connCmd.command).ok).toBe(true);
      const queryCmd = buildSaveDataQueryCommand(editor.getSnapshot(), {
        id: "query-1",
        name: "Belt Telemetry",
        connectionId: "conn-1",
        method: "GET",
        readOnly: true,
        path: "/belt",
        headers: {},
        parameters: [],
        successCondition: null,
        updatePolicy: createDefaultDataQueryUpdatePolicy(),
        mapping: {
          mode: "single",
          root: [],
          identity: { kind: "path", path: [{ kind: "key", key: "deviceId" }], valueType: "string" },
          displayName: null,
          properties: [
            { key: "running", label: "Running", type: "boolean", nullable: false, unit: null, source: [{ kind: "key", key: "running" }], transform: { kind: "raw" }, range: null, allowed: null },
            { key: "temp", label: "Temp", type: "number", nullable: false, unit: "°C", source: [{ kind: "key", key: "temp" }], transform: { kind: "number" }, range: null, allowed: null }
          ],
          observedAt: null,
          sourceQuality: null
        }
      });
      expect(queryCmd.ok && editor.dispatch(queryCmd.command).ok).toBe(true);
      const bindCmd = buildSaveDataObjectBindingCommand(editor.getSnapshot(), {
        objectNodeId: "data-belt",
        queryId: "query-1",
        deviceId: "data-belt",
        enabled: true,
        parameterOverrides: {},
        details: [{ key: "running" }, { key: "temp" }],
        color: {
          propertyKey: "temp",
          rules: [{ operator: "gte", value: 80, color: "#ef4444" }]
        }
      });
      expect(bindCmd.ok && editor.dispatch(bindCmd.command).ok).toBe(true);

      // 1. belt: toggle texture UV motion + explicit stop motion + parallel material color/highlight/opacity transitions (UV starts first, material transitions second)
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "belt",
        motions: [
          { ...createDefaultUvMotion("texture"), id: "uv-toggle", textureSlot: "map", axis: "u", direction: "forward", speed: 1, action: "toggle", trigger: { kind: "click" } },
          { ...createDefaultUvMotion("texture"), id: "uv-stop", textureSlot: "map", action: "stop", trigger: { kind: "click" } },
          { id: "mat-color", kind: "material-transition", property: "color", color: "#22c55e", durationSeconds: 0.5, easing: "linear", trigger: { kind: "click" } },
          { id: "mat-highlight", kind: "material-transition", property: "highlight", color: "#f59e0b", emissiveIntensity: 1.2, durationSeconds: 0.5, easing: "linear", trigger: { kind: "click" } },
          { id: "mat-opacity", kind: "material-transition", property: "opacity", opacity: 0.5, durationSeconds: 0.5, easing: "linear", trigger: { kind: "click" } }
        ]
      }).ok).toBe(true);

      // 2. data-belt: data-condition start/stop texture UV motion + parallel data color rule
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "data-belt",
        motions: [
          { ...createDefaultUvMotion("texture"), id: "uv-start", textureSlot: "map", axis: "u", direction: "forward", speed: 1, action: "start", trigger: { kind: "data-condition", propertyKey: "running", operator: "eq", value: true } },
          { ...createDefaultUvMotion("texture"), id: "uv-stop", textureSlot: "map", axis: "u", direction: "forward", speed: 1, action: "stop", trigger: { kind: "data-condition", propertyKey: "running", operator: "eq", value: false } }
        ]
      }).ok).toBe(true);

      // 3. order-belt: material color transition starts FIRST (on scene-load), texture UV starts SECOND (on click)
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "order-belt",
        motions: [
          { id: "mat-first", kind: "material-transition", property: "color", color: "#3b82f6", durationSeconds: 0.5, easing: "linear", trigger: { kind: "scene-load" } },
          { ...createDefaultUvMotion("texture"), id: "uv-second", textureSlot: "map", axis: "u", direction: "forward", speed: 1, action: "start", trigger: { kind: "click" } }
        ]
      }).ok).toBe(true);

      // 4. nested-pipe + Segment: root and imported subnode overlap on the same mesh; disposing Segment's texture track restores root's surviving binding
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "nested-pipe",
        motions: [
          { ...createDefaultUvMotion("texture"), id: "uv-root", textureSlot: "map", axis: "u", direction: "forward", speed: 1, action: "start", trigger: { kind: "scene-load" } }
        ]
      }).ok).toBe(true);
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: nestedSegmentId,
        motions: [
          { ...createDefaultUvMotion("texture"), id: "uv-seg-tex", textureSlot: "map", axis: "u", direction: "forward", speed: 2, action: "start", trigger: { kind: "click" } },
          { ...createDefaultUvMotion("preset"), id: "uv-seg-preset", action: "start", trigger: { kind: "click" } }
        ]
      }).ok).toBe(true);

      const frames = new Map<number, FrameRequestCallback>();
      let handle = 0;
      const runFrame = (time: number) => {
        const queued = [...frames.entries()];
        frames.clear();
        for (const [, cb] of queued) cb(time);
      };
      const roots: Record<string, Group> = {
        "/belt-asset.glb": rootBelt,
        "/data-belt-asset.glb": rootDataPipe,
        "/order-belt-asset.glb": rootOrderTest,
        "/nested-pipe-asset.glb": rootNested
      };
      const runtime = editor.mountRuntime({
        container: document.createElement("div"),
        resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
        loader: { load: async (resolved) => roots[resolved.uri]! },
        rendererFactory: (container) => ({
          domElement: container.ownerDocument.createElement("canvas"),
          setSize() {}, render() {}, dispose() {}
        }),
        scheduleFrame: (cb) => {
          const next = ++handle;
          frames.set(next, cb);
          return next;
        },
        cancelFrame: (id) => { frames.delete(id); }
      });
      await runtime.project();

      runtime.setPresentationMode?.(true);
      await new Promise((resolve) => setTimeout(resolve, 20));

      // A. belt: toggle ON -> scrolls visually forward (offset decreases from 0.1 to 0.75), then material transitions start in parallel!
      expect(runtime.triggerPresentationNode?.("belt", 0)).toBe(true);
      const beltMat = meshBelt.material as MeshStandardMaterial;
      expect(beltMat).not.toBe(origMatBelt);
      expect(beltMat.color.getHexString()).toBe("cbd5e1");
      runFrame(0);
      runFrame(350); // phase +0.35 -> wrap(0.1 - 0.35) = 0.75
      expect(beltMat.map!.offset.x).toBeCloseTo(0.75, 5);

      // Start color, highlight, and opacity transitions on the SAME node while UV scrolling is active
      expect(runtime.triggerPresentationNode?.("belt", 2)).toBe(true);
      expect(runtime.triggerPresentationNode?.("belt", 3)).toBe(true);
      expect(runtime.triggerPresentationNode?.("belt", 4)).toBe(true);
      // Same cloned material hosts BOTH the scrolled texture and material transitions
      expect(meshBelt.material).toBe(beltMat);
      runFrame(500); // phase 0.50 -> offset 0.60, material t=0
      runFrame(1000); // phase 1.00 -> wrap(0.10 - 0.00) = 0.10
      expect(beltMat.map!.offset.x).toBeCloseTo(0.1, 5);
      expect(beltMat.color.getHexString()).toBe("22c55e");
      expect(beltMat.emissive.getHexString()).toBe("f59e0b");
      expect(beltMat.emissiveIntensity).toBeCloseTo(1.2, 5);
      expect(beltMat.opacity).toBeCloseTo(0.5, 5);

      // Advance slightly to 0.85, then toggle OFF -> texture pauses IN PLACE at 0.85 without disappearing!
      runFrame(1250); // phase 0.25 -> wrap(0.10 - 0.25) = 0.85
      expect(beltMat.map!.offset.x).toBeCloseTo(0.85, 5);
      expect(runtime.triggerPresentationNode?.("belt", 0)).toBe(true); // toggle OFF
      expect((meshBelt.material as MeshStandardMaterial).map).not.toBeNull();
      expect((meshBelt.material as MeshStandardMaterial).map!.offset.x).toBeCloseTo(0.85, 5);

      // Large time gap while paused (5 seconds pass!) -> offset stays frozen at 0.85
      runFrame(6250);
      expect((meshBelt.material as MeshStandardMaterial).map!.offset.x).toBeCloseTo(0.85, 5);

      // Toggle ON again -> resumes smoothly from 0.85 with ZERO jump!
      expect(runtime.triggerPresentationNode?.("belt", 0)).toBe(true);
      runFrame(6250); // first resumed frame: dt=0 -> stays 0.85
      expect((meshBelt.material as MeshStandardMaterial).map!.offset.x).toBeCloseTo(0.85, 5);
      runFrame(6450); // phase +0.20 (total 0.45) -> wrap(0.10 - 0.45) = 0.65
      expect((meshBelt.material as MeshStandardMaterial).map!.offset.x).toBeCloseTo(0.65, 5);

      // Explicit STOP action (motion 1) also pauses in place at 0.65 while preserving material transitions!
      expect(runtime.triggerPresentationNode?.("belt", 1)).toBe(true);
      runFrame(8000);
      expect((meshBelt.material as MeshStandardMaterial).map!.offset.x).toBeCloseTo(0.65, 5);
      expect((meshBelt.material as MeshStandardMaterial).color.getHexString()).toBe("22c55e");

      // B. order-belt: material transition started FIRST (blue), now trigger texture UV SECOND
      expect((meshOrderTest.material as MeshStandardMaterial).color.getHexString()).toBe("3b82f6");
      expect(runtime.triggerPresentationNode?.("order-belt", 1)).toBe(true);
      const orderMat = meshOrderTest.material as MeshStandardMaterial;
      expect(orderMat.color.getHexString()).toBe("3b82f6");
      expect(orderMat.map).not.toBe(baseMap);
      runFrame(8100);
      runFrame(8300); // phase +0.20 -> wrap(0.10 - 0.20) = 0.90
      expect(orderMat.map!.offset.x).toBeCloseTo(0.9, 5);
      expect(orderMat.color.getHexString()).toBe("3b82f6");

      // C. data-belt: telemetry running=true & temp=25 -> UV starts; then temp=90 turns pipe RED while UV keeps current phase!
      telemetry = { running: true, temp: 25 };
      await editor.getDataService!().refreshPreview();
      runFrame(8400);
      runFrame(8650); // phase +0.25 -> wrap(0.10 - 0.25) = 0.85
      expect((meshDataPipe.material as MeshStandardMaterial).map!.offset.x).toBeCloseTo(0.85, 5);
      expect((meshDataPipe.material as MeshStandardMaterial).color.getHexString()).toBe("cbd5e1");

      telemetry = { running: true, temp: 90 };
      await editor.getDataService!().refreshPreview();
      // Pipe turns red AND cloned texture immediately retains offset 0.85!
      const redClonedMap = (meshDataPipe.material as MeshStandardMaterial).map!;
      expect((meshDataPipe.material as MeshStandardMaterial).color.getHexString()).toBe("ef4444");
      expect(redClonedMap).not.toBe(baseMap);
      expect(redClonedMap.offset.x).toBeCloseTo(0.85, 5);

      // Redundant telemetry poll with identical color does NOT re-clone textures or bump shared source.version
      await editor.getDataService!().refreshPreview();
      expect((meshDataPipe.material as MeshStandardMaterial).map).toBe(redClonedMap);
      expect(baseMap.source.version).toBe(initialBaseSourceVersion);

      runFrame(8850); // phase +0.20 (total 0.45) -> wrap(0.10 - 0.45) = 0.65
      expect((meshDataPipe.material as MeshStandardMaterial).map!.offset.x).toBeCloseTo(0.65, 5);
      expect((meshDataPipe.material as MeshStandardMaterial).color.getHexString()).toBe("ef4444");

      // Telemetry running=false pauses texture at 0.65 while red alarm stays; then temp=25 clears red alarm while texture STAYS paused at 0.65!
      telemetry = { running: false, temp: 90 };
      await editor.getDataService!().refreshPreview();
      runFrame(9500);
      expect((meshDataPipe.material as MeshStandardMaterial).map!.offset.x).toBeCloseTo(0.65, 5);
      expect((meshDataPipe.material as MeshStandardMaterial).color.getHexString()).toBe("ef4444");

      telemetry = { running: false, temp: 25 };
      await editor.getDataService!().refreshPreview();
      expect((meshDataPipe.material as MeshStandardMaterial).color.getHexString()).toBe("cbd5e1");
      expect((meshDataPipe.material as MeshStandardMaterial).map!.offset.x).toBeCloseTo(0.65, 5);

      // Telemetry running=true resumes from 0.65!
      telemetry = { running: true, temp: 25 };
      await editor.getDataService!().refreshPreview();
      runFrame(9600); // first resumed frame: dt=0 -> stays 0.65
      expect((meshDataPipe.material as MeshStandardMaterial).map!.offset.x).toBeCloseTo(0.65, 5);
      runFrame(9800); // phase +0.20 (total 0.65) -> wrap(0.10 - 0.65) = 0.45
      expect((meshDataPipe.material as MeshStandardMaterial).map!.offset.x).toBeCloseTo(0.45, 5);

      // D. nested-pipe + Segment overlapping bindings: root's surviving texture binding stays attached after Segment replaces its texture track
      const rootClonedMap = (meshNested.material as MeshStandardMaterial).map!;
      expect(rootClonedMap).not.toBe(baseMap);
      expect(runtime.triggerPresentationNode?.(nestedSegmentId, 0)).toBe(true);
      const segClonedMap = (meshNested.material as MeshStandardMaterial).map!;
      expect(segClonedMap).not.toBe(rootClonedMap);
      // Handoff Segment to preset motion disposes Segment's texture binding -> material restores rootClonedMap (not authored baseMap)
      expect(runtime.triggerPresentationNode?.(nestedSegmentId, 1)).toBe(true);
      expect((meshNested.material as MeshStandardMaterial).map).toBe(rootClonedMap);
      const offsetBeforeSurvivingStep = rootClonedMap.offset.x;
      runFrame(10000);
      expect((meshNested.material as MeshStandardMaterial).map).toBe(rootClonedMap);
      expect(rootClonedMap.offset.x).not.toBeCloseTo(offsetBeforeSurvivingStep, 4);

      // Exit presentation mode -> every mesh restores its exact original authored material and untouched baseMap!
      runtime.setPresentationMode?.(false);
      expect(meshBelt.material).toBe(origMatBelt);
      expect(meshDataPipe.material).toBe(origMatDataPipe);
      expect(meshOrderTest.material).toBe(origMatOrderTest);
      expect(meshNested.material).toBe(origMatNested);
      expect(baseMap.source.version).toBe(initialBaseSourceVersion);
      expect(baseMap.offset.x).toBe(0.1);
      expect(baseMap.offset.y).toBe(0.2);
      expect(baseMap.repeat.x).toBe(2);
      expect(baseMap.repeat.y).toBe(1);
      expect(baseMap.wrapS).toBe(ClampToEdgeWrapping);
      expect(baseMap.wrapT).toBe(ClampToEdgeWrapping);
    } finally {
      editor.dispose();
    }
  });

  it("retains node-texture UV config, reports bilingual texture-missing diagnostics and problems, skips textureless meshes safely, and recovers when a texture is mounted", async () => {
    const plainMaterial = new MeshStandardMaterial({ color: "#cbd5e1" });
    const plainMesh = new Mesh(new BoxGeometry(2, 1, 1), plainMaterial);
    const plainRoot = new Group();
    plainRoot.add(plainMesh);

    const mixedTex = new Texture({ width: 8, height: 8 } as unknown as HTMLImageElement);
    mixedTex.wrapS = ClampToEdgeWrapping;
    mixedTex.wrapT = ClampToEdgeWrapping;
    const mixedTexMat = new MeshStandardMaterial({ color: "#ffffff", map: mixedTex });
    const mixedPlainMat = new MeshStandardMaterial({ color: "#64748b" });
    const mixedTexMesh = new Mesh(new BoxGeometry(2, 1, 1), mixedTexMat);
    const mixedPlainMesh = new Mesh(new BoxGeometry(1, 1, 1), mixedPlainMat);
    const mixedRoot = new Group();
    mixedRoot.add(mixedTexMesh, mixedPlainMesh);

    const assignedTex = new Texture({ width: 8, height: 8 } as unknown as HTMLImageElement);
    assignedTex.wrapS = ClampToEdgeWrapping;
    assignedTex.wrapT = ClampToEdgeWrapping;

    const dummyGlb = createUvMeshBoxGlb("Dummy", [2, 1, 1]);
    const mapUv: UvMotion = { ...createDefaultUvMotion("texture"), id: "uv-map", textureSlot: "map" };
    const emissiveUv: UvMotion = { ...createDefaultUvMotion("texture"), id: "uv-emissive", textureSlot: "emissiveMap" };

    // Missing-texture config saves, undoes/redoes, and .ek3d round-trips cleanly
    const roundtripEditor = createEditor();
    try {
      expect(roundtripEditor.dispatch({ type: "import-glb", objectId: "plain-pipe", name: "PlainPipe", asset: { id: "plain-asset", source: dummyGlb } }).ok).toBe(true);
      expect(roundtripEditor.dispatch({ type: "set-node-motions", nodeId: "plain-pipe", motions: [mapUv] }).ok).toBe(true);
      expect(roundtripEditor.undo().ok).toBe(true);
      expect(roundtripEditor.redo().ok).toBe(true);
      const exported = roundtripEditor.exportProject();
      expect(exported.ok).toBe(true);
      const reopened = createEditor();
      try {
        expect(reopened.importProject(exported.packageBytes!).ok).toBe(true);
        expect(getNodeMotions(reopened.getSnapshot().nodes["plain-pipe"])).toEqual([mapUv]);
      } finally {
        reopened.dispose();
      }
    } finally {
      roundtripEditor.dispose();
    }

    const editor = createEditor();
    try {
      expect(editor.dispatch({ type: "import-glb", objectId: "plain-pipe", name: "PlainPipe", asset: { id: "plain-asset" } }).ok).toBe(true);
      expect(editor.dispatch({ type: "import-glb", objectId: "mixed-tex-pipe", name: "MixedTexPipe", asset: { id: "mixed-tex-asset" } }).ok).toBe(true);
      expect(editor.dispatch({ type: "register-asset", asset: { id: "water-tex", kind: "texture", label: "water.png" } }).ok).toBe(true);
      expect(editor.dispatch({ type: "set-node-motions", nodeId: "plain-pipe", motions: [mapUv] }).ok).toBe(true);
      expect(editor.dispatch({ type: "set-node-motions", nodeId: "mixed-tex-pipe", motions: [mapUv, emissiveUv] }).ok).toBe(true);

      const roots: Record<string, Group> = {
        "/plain-asset.glb": plainRoot,
        "/mixed-tex-asset.glb": mixedRoot
      };
      const runtime = editor.mountRuntime({
        container: document.createElement("div"),
        resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.${asset.kind === "texture" ? "png" : "glb"}` })),
        loader: { load: async (resolved) => roots[resolved.uri]! },
        textureLoader: { load: async () => assignedTex.clone() },
        rendererFactory: (container) => ({
          domElement: container.ownerDocument.createElement("canvas"),
          setSize() {}, render() {}, dispose() {}
        })
      });
      await runtime.project();

      // plain-pipe lacks map texture -> texture-missing preview state + runtime problem
      expect(runtime.getNodeMotionPreviewState?.("plain-pipe", 0)).toBe("texture-missing");
      // mixed-tex-pipe has map on one mesh (ready!) but lacks emissiveMap on all meshes (texture-missing!)
      expect(runtime.getNodeMotionPreviewState?.("mixed-tex-pipe", 0)).toBe("ready");
      expect(runtime.getNodeMotionPreviewState?.("mixed-tex-pipe", 1)).toBe("texture-missing");

      const problems = runtime.getProblems();
      expect(problems.find((p) => p.code === "motion-uv-texture-missing" && p.objectId === "plain-pipe")).toMatchObject({
        severity: "warning",
        code: "motion-uv-texture-missing",
        objectId: "plain-pipe",
        display: {
          titleDescriptor: { key: "problem.motionUv.missingTexture.title" },
          detailDescriptor: { key: "problem.motionUv.missingTexture.map.detail" }
        },
        metadata: { textureSlot: "map" }
      });
      expect(problems.find((p) => p.code === "motion-uv-texture-missing" && p.objectId === "mixed-tex-pipe")).toMatchObject({
        severity: "warning",
        code: "motion-uv-texture-missing",
        objectId: "mixed-tex-pipe",
        display: {
          titleDescriptor: { key: "problem.motionUv.missingTexture.title" },
          detailDescriptor: { key: "problem.motionUv.missingTexture.emissiveMap.detail" }
        },
        metadata: { textureSlot: "emissiveMap" }
      });

      // Preview & presentation skip missing-texture motions safely without throwing
      expect(editor.dispatch({ type: "select-node", nodeId: "plain-pipe" }).ok).toBe(true);
      await runtime.project();
      expect(runtime.startNodeMotionPreview?.("plain-pipe", 0)).toBe(false);
      expect(() => runtime.setPresentationMode?.(true)).not.toThrow();
      expect(runtime.triggerPresentationNode?.("plain-pipe", 0)).toBe(false);
      expect(plainMesh.material).toBe(plainMaterial);
      // On mixed-tex-pipe, textured mesh scrolls while textureless sibling mesh stays untouched!
      expect(mixedTexMesh.material).not.toBe(mixedTexMat);
      expect(mixedPlainMesh.material).toBe(mixedPlainMat);
      runtime.setPresentationMode?.(false);
      expect(mixedTexMesh.material).toBe(mixedTexMat);

      // Assigning a map texture to plain-pipe via Material override resolves the diagnostic automatically!
      expect(editor.dispatch({
        type: "set-material",
        target: { kind: "object", objectId: "plain-pipe" },
        material: { textures: { map: { assetId: "water-tex" } } }
      }).ok).toBe(true);
      await runtime.project();
      expect(runtime.getNodeMotionPreviewState?.("plain-pipe", 0)).toBe("ready");
      expect(runtime.getProblems().filter((p) => p.code === "motion-uv-texture-missing" && p.objectId === "plain-pipe")).toEqual([]);
      expect(runtime.startNodeMotionPreview?.("plain-pipe", 0)).toBe(true);
      runtime.stopNodeMotionPreview?.();
    } finally {
      editor.dispose();
    }
  });

  it("validates, scopes channels, exposes inspector slot options, remaps on copy/paste and GLB reimport, diagnoses unresolved slots, and round-trips .ek3d", () => {
    const manifest = createGlbImportManifest({
      gltf: {
        parser: {
          json: {
            nodes: [
              { name: "MainPipe", mesh: 0 },
              { name: "AuxPipe", mesh: 1 }
            ],
            meshes: [
              {
                name: "MainPipeMesh",
                primitives: [
                  { attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 0 },
                  { attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 1 }
                ]
              },
              {
                name: "AuxPipeMesh",
                primitives: [
                  { attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 2 }
                ]
              }
            ],
            materials: [{ name: "Flange" }, { name: "PipeBody" }, { name: "HotWater" }]
          }
        }
      }
    });

    const editor = createEditor();
    try {
      const dummyGlb = createUvMeshBoxGlb("Pipe", [2, 1, 1]);
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "pipe",
        name: "Pipe",
        asset: { id: "pipe-asset", source: dummyGlb, metadata: attachGlbImportManifestMetadata(undefined, manifest) },
        expandImportedTargets: true
      }).ok).toBe(true);
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "plain",
        name: "Plain",
        asset: { id: "plain-asset", source: dummyGlb }
      }).ok).toBe(true);

      const snapshot = editor.getSnapshot();
      const rootSlots = getNodeAvailableMaterialSlots(snapshot, "pipe");
      expect(rootSlots.map((slot) => slot.label)).toEqual(["Flange", "PipeBody", "HotWater"]);

      const mainPipeNode = Object.values(snapshot.nodes).find(
        (node): node is SceneImportedGlbNode => node.kind === "imported" && node.name === "MainPipe"
      )!;
      const auxPipeNode = Object.values(snapshot.nodes).find(
        (node): node is SceneImportedGlbNode => node.kind === "imported" && node.name === "AuxPipe"
      )!;
      expect(getNodeAvailableMaterialSlots(snapshot, mainPipeNode.id).map((slot) => slot.label)).toEqual(["Flange", "PipeBody"]);
      expect(getNodeAvailableMaterialSlots(snapshot, auxPipeNode.id).map((slot) => slot.label)).toEqual(["HotWater"]);
      expect(getNodeAvailableMaterialSlots(snapshot, "plain")).toEqual([]);

      const flangeSlotKey = rootSlots[0]!.slotKey;
      const pipeBodySlotKey = rootSlots[1]!.slotKey;
      const hotWaterSlotKey = rootSlots[2]!.slotKey;

      // Channel identity & overlap semantics
      const allMeshesUv: UvMotion = { ...createDefaultUvMotion("preset"), id: "uv-all" };
      const bodyUv: UvMotion = { ...createDefaultUvMotion("preset"), id: "uv-body", materialSlotKey: pipeBodySlotKey };
      const flangeUv: UvMotion = { ...createDefaultUvMotion("texture"), id: "uv-flange", materialSlotKey: flangeSlotKey };

      expect(getNodeMotionPropertyChannel(allMeshesUv)).toBe("uv-motion");
      expect(getNodeMotionPropertyChannel(bodyUv)).toBe(`uv-motion:${pipeBodySlotKey}`);
      expect(getNodeMotionPropertyChannel(flangeUv)).toBe(`uv-motion:${flangeSlotKey}`);

      expect(doNodeMotionPropertyChannelsOverlap("uv-motion", "uv-motion")).toBe(true);
      expect(doNodeMotionPropertyChannelsOverlap(`uv-motion:${pipeBodySlotKey}`, `uv-motion:${pipeBodySlotKey}`)).toBe(true);
      expect(doNodeMotionPropertyChannelsOverlap(`uv-motion:${pipeBodySlotKey}`, `uv-motion:${flangeSlotKey}`)).toBe(false);
      expect(doNodeMotionPropertyChannelsOverlap("uv-motion", `uv-motion:${pipeBodySlotKey}`)).toBe(true);
      expect(doNodeMotionPropertyChannelsOverlap(`uv-motion:${pipeBodySlotKey}`, "uv-motion")).toBe(true);
      expect(doNodeMotionPropertyChannelsOverlap(`uv-motion:${pipeBodySlotKey}`, "material.color")).toBe(false);

      // Inspector shows scope field on root and child with slots, hides on plain object without slots
      const plainFields = buildNodeMotionFields(allMeshesUv, "ready", { snapshot, nodeId: "plain" });
      expect(plainFields.map((field) => field.id)).not.toContain("motion.uvMaterialSlot");

      const rootFields = buildNodeMotionFields(allMeshesUv, "ready", { snapshot, nodeId: "pipe" });
      const rootSlotField = rootFields.find((field) => field.id === "motion.uvMaterialSlot");
      expect(rootSlotField?.value).toBe("");
      expect(rootSlotField?.options?.map((o) => o.value)).toEqual(["", flangeSlotKey, pipeBodySlotKey, hotWaterSlotKey]);
      expect(rootSlotField?.options?.[0]?.label).toBe("All meshes");

      const childFields = buildNodeMotionFields(allMeshesUv, "ready", { snapshot, nodeId: mainPipeNode.id });
      const childSlotField = childFields.find((field) => field.id === "motion.uvMaterialSlot");
      expect(childSlotField?.options?.map((o) => o.value)).toEqual(["", flangeSlotKey, pipeBodySlotKey]);

      // Duplicate material names on sibling primitives of the same mesh get unique disambiguated option labels
      const duplicateLabelManifest = createGlbImportManifest({
        gltf: {
          parser: {
            json: {
              nodes: [{ name: "SplitWall", mesh: 0 }],
              meshes: [{
                name: "SplitWallMesh",
                primitives: [
                  { attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 0 },
                  { attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 0 }
                ]
              }],
              materials: [{ name: "SharedWall" }]
            }
          }
        }
      });
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "dup-wall",
        name: "DupWall",
        asset: { id: "dup-wall-asset", source: createUvMeshBoxGlb("SplitWall", [2, 1, 1]), metadata: attachGlbImportManifestMetadata(undefined, duplicateLabelManifest) },
        expandImportedTargets: true
      }).ok).toBe(true);
      const dupSlotOptions = buildNodeMotionFields(allMeshesUv, "ready", { snapshot: editor.getSnapshot(), nodeId: "dup-wall" })
        .find((field) => field.id === "motion.uvMaterialSlot")?.options ?? [];
      expect(dupSlotOptions).toHaveLength(3);
      expect(new Set(dupSlotOptions.map((option) => option.label)).size).toBe(3);
      expect(dupSlotOptions[1]!.label).toContain("#1");
      expect(dupSlotOptions[2]!.label).toContain("#2");

      // Updating scope sets/clears materialSlotKey and preserves it when switching preset <-> texture
      const scoped = updateNodeMotionField(allMeshesUv, "motion.uvMaterialSlot", pipeBodySlotKey, { snapshot, nodeId: "pipe" }) as UvMotion;
      expect(scoped.materialSlotKey).toBe(pipeBodySlotKey);
      const switchedTexture = updateNodeMotionField(scoped, "motion.uvSource", "texture", { snapshot, nodeId: "pipe" }) as UvMotion;
      expect(switchedTexture.materialSlotKey).toBe(pipeBodySlotKey);
      const cleared = updateNodeMotionField(switchedTexture, "motion.uvMaterialSlot", "", { snapshot, nodeId: "pipe" }) as UvMotion;
      expect(cleared.materialSlotKey).toBeUndefined();

      // Validation rejects empty/whitespace/non-string materialSlotKey
      for (const bad of [
        { ...bodyUv, materialSlotKey: "" },
        { ...bodyUv, materialSlotKey: "   " },
        { ...bodyUv, materialSlotKey: 123 }
      ]) {
        expect(editor.dispatch({ type: "set-node-motions", nodeId: "pipe", motions: [bad as NodeMotion] }).ok).toBe(false);
      }

      // Commit scoped UV motions on root and child; undo/redo & .ek3d round-trip
      expect(editor.dispatch({ type: "set-node-motions", nodeId: "pipe", motions: [bodyUv, flangeUv] }).ok).toBe(true);
      expect(editor.dispatch({ type: "set-node-motions", nodeId: mainPipeNode.id, motions: [bodyUv] }).ok).toBe(true);
      expect(validateSceneSnapshot(editor.getSnapshot()).ok).toBe(true);
      expect(isNodeMotionUvMaterialSlotResolvedInSnapshot(editor.getSnapshot(), "pipe", bodyUv)).toBe(true);
      expect(isNodeMotionUvMaterialSlotResolvedInSnapshot(editor.getSnapshot(), auxPipeNode.id, bodyUv)).toBe(false);

      expect(editor.undo().ok).toBe(true);
      expect(getNodeMotions(editor.getSnapshot().nodes[mainPipeNode.id])).toEqual([]);
      expect(editor.redo().ok).toBe(true);
      expect(getNodeMotions(editor.getSnapshot().nodes[mainPipeNode.id])).toEqual([bodyUv]);

      // Copy & paste remaps materialSlotKey owner prefix to pasted copy on both root and child
      const clipboard = createNodeClipboardPayload(editor.getSnapshot(), ["pipe"]);
      expect(editor.dispatch({ type: "paste-objects", payload: clipboard, objectIdMap: { pipe: "pipe-copy" } }).ok).toBe(true);
      const pastedRootMotions = getNodeMotions(editor.getSnapshot().nodes["pipe-copy"]) as UvMotion[];
      expect(pastedRootMotions).toHaveLength(2);
      expect(pastedRootMotions[0]!.materialSlotKey).toBe(pipeBodySlotKey.replace("glb:pipe/", "glb:pipe-copy/"));
      expect(pastedRootMotions[1]!.materialSlotKey).toBe(flangeSlotKey.replace("glb:pipe/", "glb:pipe-copy/"));
      expect(isNodeMotionUvMaterialSlotResolvedInSnapshot(editor.getSnapshot(), "pipe-copy", pastedRootMotions[0]!)).toBe(true);
      const pastedChild = Object.values(editor.getSnapshot().nodes).find(
        (node): node is SceneImportedGlbNode => node.kind === "imported" && node.ownerObjectId === "pipe-copy" && node.name === "MainPipe"
      )!;
      expect((getNodeMotions(pastedChild)[0] as UvMotion).materialSlotKey).toBe(pipeBodySlotKey.replace("glb:pipe/", "glb:pipe-copy/"));

      // GLB reimport remaps materialSlotKey when primitive path changes
      const renamedManifest = {
        ...manifest,
        meshes: [
          {
            ...manifest.meshes[0]!,
            primitives: [
              manifest.meshes[0]!.primitives[0]!,
              { ...manifest.meshes[0]!.primitives[1]!, path: "meshes/pipe-body/primitives/1" }
            ]
          },
          manifest.meshes[1]!
        ]
      };
      const renameRemap = planGlbImportRemap({
        ownerObjectId: "pipe",
        currentTargets: Object.values(editor.getSnapshot().nodes).filter(
          (node): node is SceneImportedGlbNode => node.kind === "imported" && node.ownerObjectId === "pipe"
        ),
        replacementManifest: renamedManifest
      });
      expect(editor.dispatch({
        type: "reimport-glb",
        ownerObjectId: "pipe",
        assetId: "pipe-asset",
        manifest: renamedManifest,
        remap: renameRemap
      }).ok).toBe(true);

      const remappedSlotKey = "glb:pipe/slot:meshes/pipe-body/primitives/1:material-1";
      expect((getNodeMotions(editor.getSnapshot().nodes.pipe)[0] as UvMotion).materialSlotKey).toBe(remappedSlotKey);
      expect((getNodeMotions(editor.getSnapshot().nodes[mainPipeNode.id])[0] as UvMotion).materialSlotKey).toBe(remappedSlotKey);
      expect(isNodeMotionUvMaterialSlotResolvedInSnapshot(editor.getSnapshot(), "pipe", getNodeMotions(editor.getSnapshot().nodes.pipe)[0] as UvMotion)).toBe(true);

      // GLB reimport where slot disappears preserves saved materialSlotKey, retains option in Inspector, and emits unresolved problem
      const brokenManifest = createGlbImportManifest({
        gltf: {
          parser: {
            json: {
              nodes: [{ name: "MainPipe", mesh: 0 }],
              meshes: [{
                name: "MainPipeMesh",
                primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 0 }]
              }],
              materials: [{ name: "Flange" }]
            }
          }
        }
      });
      const brokenRemap = planGlbImportRemap({
        ownerObjectId: "pipe",
        currentTargets: Object.values(editor.getSnapshot().nodes).filter(
          (node): node is SceneImportedGlbNode => node.kind === "imported" && node.ownerObjectId === "pipe"
        ),
        replacementManifest: brokenManifest
      });
      expect(editor.dispatch({
        type: "reimport-glb",
        ownerObjectId: "pipe",
        assetId: "pipe-asset",
        manifest: brokenManifest,
        remap: brokenRemap
      }).ok).toBe(true);

      const brokenSnapshot = editor.getSnapshot();
      const brokenMotion = getNodeMotions(brokenSnapshot.nodes.pipe)[0] as UvMotion;
      expect(brokenMotion.materialSlotKey).toBe(remappedSlotKey);
      expect(isNodeMotionUvMaterialSlotResolvedInSnapshot(brokenSnapshot, "pipe", brokenMotion)).toBe(false);
      expect(isNodeMotionUvMaterialSlotMissing(brokenSnapshot, "pipe", brokenMotion)).toBe(true);

      const brokenSlotField = buildNodeMotionFields(brokenMotion, "material-slot-unresolved", {
        snapshot: brokenSnapshot,
        nodeId: "pipe"
      }).find((field) => field.id === "motion.uvMaterialSlot");
      expect(brokenSlotField?.value).toBe(remappedSlotKey);
      expect(brokenSlotField?.options?.some((o) => o.value === remappedSlotKey)).toBe(true);

      const brokenWorkbench = buildWorkbenchModel(brokenSnapshot);
      expect(brokenWorkbench.problems.items.some(
        (problem) => problem.code === "motion-uv-material-slot-unresolved" && problem.objectId === "pipe"
      )).toBe(true);

      // .ek3d round-trip preserves saved materialSlotKey cleanly (even while unresolved)
      const exported = editor.exportProject();
      expect(exported.ok).toBe(true);
      const reopened = createEditor();
      try {
        expect(reopened.importProject(exported.packageBytes!).ok).toBe(true);
        expect((getNodeMotions(reopened.getSnapshot().nodes.pipe)[0] as UvMotion).materialSlotKey).toBe(remappedSlotKey);
      } finally {
        reopened.dispose();
      }

      // Reimporting repaired asset restores the slot and clears the unresolved problem!
      const repairRemap = planGlbImportRemap({
        ownerObjectId: "pipe",
        currentTargets: Object.values(editor.getSnapshot().nodes).filter(
          (node): node is SceneImportedGlbNode => node.kind === "imported" && node.ownerObjectId === "pipe"
        ),
        replacementManifest: renamedManifest
      });
      expect(editor.dispatch({
        type: "reimport-glb",
        ownerObjectId: "pipe",
        assetId: "pipe-asset",
        manifest: renamedManifest,
        remap: repairRemap
      }).ok).toBe(true);

      const repairedSnapshot = editor.getSnapshot();
      const repairedMotion = getNodeMotions(repairedSnapshot.nodes.pipe)[0] as UvMotion;
      expect(repairedMotion.materialSlotKey).toBe(remappedSlotKey);
      expect(isNodeMotionUvMaterialSlotResolvedInSnapshot(repairedSnapshot, "pipe", repairedMotion)).toBe(true);
      expect(isNodeMotionUvMaterialSlotMissing(repairedSnapshot, "pipe", repairedMotion)).toBe(false);
      expect(buildWorkbenchModel(repairedSnapshot).problems.items.filter(
        (problem) => problem.code === "motion-uv-material-slot-unresolved" && problem.objectId === "pipe"
      )).toEqual([]);
    } finally {
      editor.dispose();
    }
  });

  it("scopes preset overlays and node-texture UV scrolling to a single material slot on multi-material and multi-primitive meshes without affecting flange slots", async () => {
    const img = { width: 16, height: 16 } as unknown as HTMLImageElement;
    const flangeTex = new Texture(img);
    flangeTex.wrapS = ClampToEdgeWrapping;
    flangeTex.wrapT = ClampToEdgeWrapping;
    flangeTex.repeat.set(1, 1);
    flangeTex.offset.set(0.2, 0.3);

    const bodyTex = new Texture(img);
    bodyTex.wrapS = ClampToEdgeWrapping;
    bodyTex.wrapT = ClampToEdgeWrapping;
    bodyTex.repeat.set(2, 1);
    bodyTex.offset.set(0.1, 0.0);

    const flangeMat = new MeshStandardMaterial({ color: "#64748b", map: flangeTex });
    const bodyMat = new MeshStandardMaterial({ color: "#94a3b8", map: bodyTex });
    const texturelessFlangeMat = new MeshStandardMaterial({ color: "#475569" });
    const mergedMesh = new Mesh(new BoxGeometry(3, 1, 1), [flangeMat, bodyMat]);
    mergedMesh.name = "MergedPipeMesh";

    const splitFlangeMat = new MeshStandardMaterial({ color: "#64748b", map: flangeTex });
    const splitBodyMat = new MeshStandardMaterial({ color: "#94a3b8", map: bodyTex });
    const splitFlangeMesh = new Mesh(new BoxGeometry(0.4, 1.2, 1.2), splitFlangeMat);
    splitFlangeMesh.name = "FlangePrim";
    const splitBodyMesh = new Mesh(new BoxGeometry(2.6, 0.8, 0.8), splitBodyMat);
    splitBodyMesh.name = "BodyPrim";

    const texturelessCheckMesh = new Mesh(new BoxGeometry(2, 1, 1), [texturelessFlangeMat, bodyMat]);
    texturelessCheckMesh.name = "TexCheckMesh";

    const twoSlotManifest = createGlbImportManifest({
      gltf: {
        parser: {
          json: {
            nodes: [{ name: "PipeNode", mesh: 0 }],
            meshes: [{
              name: "PipeMesh",
              primitives: [
                { attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 0 },
                { attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 1 }
              ]
            }],
            materials: [{ name: "Flange" }, { name: "PipeBody" }]
          }
        }
      }
    });

    const editor = createEditor();
    const frames = new Map<number, FrameRequestCallback>();
    let handle = 0;
    const runFrame = (ts: number) => {
      for (const [id, cb] of [...frames]) {
        frames.delete(id);
        cb(ts);
      }
    };
    try {
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "merged-pipe",
        name: "MergedPipe",
        asset: { id: "merged-asset", metadata: attachGlbImportManifestMetadata(undefined, twoSlotManifest) },
        expandImportedTargets: true
      }).ok).toBe(true);
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "split-pipe",
        name: "SplitPipe",
        asset: { id: "split-asset", metadata: attachGlbImportManifestMetadata(undefined, twoSlotManifest) },
        expandImportedTargets: true
      }).ok).toBe(true);
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "tex-check",
        name: "TexCheck",
        asset: { id: "tex-check-asset", metadata: attachGlbImportManifestMetadata(undefined, twoSlotManifest) },
        expandImportedTargets: true
      }).ok).toBe(true);

      const mergedSlots = getNodeAvailableMaterialSlots(editor.getSnapshot(), "merged-pipe");
      const mergedBodySlotKey = mergedSlots.find((slot) => slot.label === "PipeBody")!.slotKey;
      const splitSlots = getNodeAvailableMaterialSlots(editor.getSnapshot(), "split-pipe");
      const splitBodySlotKey = splitSlots.find((slot) => slot.label === "PipeBody")!.slotKey;
      const texCheckSlots = getNodeAvailableMaterialSlots(editor.getSnapshot(), "tex-check");
      const texCheckFlangeSlotKey = texCheckSlots.find((slot) => slot.label === "Flange")!.slotKey;

      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "merged-pipe",
        motions: [
          { ...createDefaultUvMotion("preset"), id: "uv-merged-preset", materialSlotKey: mergedBodySlotKey, preset: "arrows", color: "#38bdf8", speed: 1 },
          { ...createDefaultUvMotion("texture"), id: "uv-merged-tex", materialSlotKey: mergedBodySlotKey, textureSlot: "map", axis: "u", direction: "forward", speed: 1, repeatAlong: 1.5, repeatAcross: 2 }
        ]
      }).ok).toBe(true);
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "split-pipe",
        motions: [
          { ...createDefaultUvMotion("preset"), id: "uv-split-preset", materialSlotKey: splitBodySlotKey, preset: "water", speed: 1 },
          { ...createDefaultUvMotion("texture"), id: "uv-split-tex", materialSlotKey: splitBodySlotKey, textureSlot: "map", speed: 1 }
        ]
      }).ok).toBe(true);
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "tex-check",
        motions: [
          { ...createDefaultUvMotion("texture"), id: "uv-flange-missing-tex", materialSlotKey: texCheckFlangeSlotKey, textureSlot: "map" }
        ]
      }).ok).toBe(true);

      const runtime = editor.mountRuntime({
        container: document.createElement("div"),
        resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
        loader: {
          load: async (asset) => {
            const root = new Group();
            if (asset.uri === "/merged-asset.glb") {
              root.add(mergedMesh);
            } else if (asset.uri === "/split-asset.glb") {
              const meshGroup = new Group();
              meshGroup.name = "PipeNode";
              meshGroup.add(splitFlangeMesh, splitBodyMesh);
              root.add(meshGroup);
            } else {
              root.add(texturelessCheckMesh);
            }
            return root;
          }
        },
        rendererFactory: (container) => ({ domElement: container.ownerDocument.createElement("canvas"), setSize() {}, render() {}, dispose() {} }),
        scheduleFrame: (cb) => {
          const next = ++handle;
          frames.set(next, cb);
          return next;
        },
        cancelFrame: (id) => { frames.delete(id); }
      });
      await runtime.project();

      // 1. Single multi-material mesh: preset overlay masks Flange (index 0 invisible) and flows ONLY PipeBody (index 1 visible ShaderMaterial)
      expect(editor.dispatch({ type: "select-node", nodeId: "merged-pipe" }).ok).toBe(true);
      await runtime.project();
      expect(runtime.getNodeMotionPreviewState?.("merged-pipe", 0)).toBe("ready");
      expect(runtime.startNodeMotionPreview?.("merged-pipe", 0)).toBe(true);
      const mergedOverlays: Mesh[] = [];
      runtime.scene.traverse((obj) => {
        if ((obj as Mesh).isMesh && obj.userData.runtimeMotionEffect === "uv-motion") {
          mergedOverlays.push(obj as Mesh);
        }
      });
      expect(mergedOverlays).toHaveLength(1);
      expect(mergedOverlays[0]!.geometry).toBe(mergedMesh.geometry);
      expect(Array.isArray(mergedOverlays[0]!.material)).toBe(true);
      const overlayMats = mergedOverlays[0]!.material as MeshBasicMaterial[];
      expect(overlayMats).toHaveLength(2);
      expect(overlayMats[0]!.visible).toBe(false);
      expect(overlayMats[1]!.visible).toBe(true);
      expect((overlayMats[1] as unknown as { uniforms?: Record<string, { value: unknown }> }).uniforms?.uPhase).toBeDefined();
      runFrame(0);
      runFrame(250);
      expect((overlayMats[1] as unknown as { uniforms: { uPhase: { value: number } } }).uniforms.uPhase.value).toBeCloseTo(0.25, 5);
      runtime.stopNodeMotionPreview?.();
      expect(runtime.scene.getObjectByName("runtime-uv-motion-effects")).toBeUndefined();

      // 2. Single multi-material mesh: node-texture scrolling ONLY clones/scrolls PipeBody (index 1); Flange (index 0) texture stays completely untouched
      expect(runtime.getNodeMotionPreviewState?.("merged-pipe", 1)).toBe("ready");
      expect(runtime.startNodeMotionPreview?.("merged-pipe", 1)).toBe(true);
      const clonedArray = mergedMesh.material as MeshStandardMaterial[];
      expect(clonedArray[0]!.map).toBe(flangeTex);
      expect(clonedArray[1]!.map).not.toBe(bodyTex);
      expect(clonedArray[1]!.map!.source).toBe(bodyTex.source);
      expect(clonedArray[1]!.map!.wrapS).toBe(RepeatWrapping);
      expect(clonedArray[1]!.map!.repeat.x).toBeCloseTo(3, 5);
      expect(clonedArray[1]!.map!.repeat.y).toBeCloseTo(2, 5);
      runFrame(300);
      runFrame(550); // phase +0.25 -> wrap(0.1 - 0.25) = 0.85
      expect(clonedArray[1]!.map!.offset.x).toBeCloseTo(0.85, 5);
      expect(flangeTex.offset.x).toBe(0.2);
      expect(flangeTex.offset.y).toBe(0.3);
      expect(flangeTex.wrapS).toBe(ClampToEdgeWrapping);
      expect(bodyTex.offset.x).toBe(0.1);
      runtime.stopNodeMotionPreview?.();
      expect(mergedMesh.material).toEqual([flangeMat, bodyMat]);

      // 3. Multi-primitive GLB: preset overlay & texture scrolling target ONLY BodyPrim, leaving FlangePrim untouched
      expect(editor.dispatch({ type: "select-node", nodeId: "split-pipe" }).ok).toBe(true);
      await runtime.project();
      expect(runtime.startNodeMotionPreview?.("split-pipe", 0)).toBe(true);
      const splitOverlays: Mesh[] = [];
      runtime.scene.traverse((obj) => {
        if ((obj as Mesh).isMesh && obj.userData.runtimeMotionEffect === "uv-motion") {
          splitOverlays.push(obj as Mesh);
        }
      });
      expect(splitOverlays).toHaveLength(1);
      expect(splitOverlays[0]!.geometry).toBe(splitBodyMesh.geometry);
      runtime.stopNodeMotionPreview?.();

      expect(runtime.startNodeMotionPreview?.("split-pipe", 1)).toBe(true);
      expect(splitFlangeMesh.material).toBe(splitFlangeMat);
      expect(splitBodyMesh.material).not.toBe(splitBodyMat);
      expect((splitBodyMesh.material as MeshStandardMaterial).map).not.toBe(bodyTex);
      runtime.stopNodeMotionPreview?.();
      expect(splitBodyMesh.material).toBe(splitBodyMat);

      // 4. Targeting a textureless Flange slot reports texture-missing even though sibling PipeBody slot has a texture
      expect(runtime.getNodeMotionPreviewState?.("tex-check", 0)).toBe("texture-missing");
      expect(runtime.getProblems().some((p) => p.code === "motion-uv-texture-missing" && p.objectId === "tex-check")).toBe(true);
    } finally {
      editor.dispose();
    }
  });

  it("runs independent UV motions on different material slots in parallel during Preview All and presentation, and enforces overlapping scope handoff", async () => {
    const img = { width: 16, height: 16 } as unknown as HTMLImageElement;
    const flangeTex = new Texture(img);
    flangeTex.wrapS = ClampToEdgeWrapping;
    flangeTex.offset.set(0.05, 0.05);
    const coldTex = new Texture(img);
    coldTex.wrapS = ClampToEdgeWrapping;
    coldTex.offset.set(0.1, 0);
    const hotTex = new Texture(img);
    hotTex.wrapS = ClampToEdgeWrapping;
    hotTex.offset.set(0.2, 0);

    const flangeMat = new MeshStandardMaterial({ color: "#64748b", map: flangeTex });
    const coldMat = new MeshStandardMaterial({ color: "#0ea5e9", map: coldTex });
    const hotMat = new MeshStandardMaterial({ color: "#f97316", map: hotTex });
    const authoredMaterials = [flangeMat, coldMat, hotMat];
    const dualMesh = new Mesh(new BoxGeometry(4, 1, 1), authoredMaterials);
    dualMesh.name = "DualPipeMesh";

    const threeSlotManifest = createGlbImportManifest({
      gltf: {
        parser: {
          json: {
            nodes: [{ name: "DualPipe", mesh: 0 }],
            meshes: [{
              name: "DualPipeMesh",
              primitives: [
                { attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 0 },
                { attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 1 },
                { attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 2 }
              ]
            }],
            materials: [{ name: "Flange" }, { name: "ColdPipe" }, { name: "HotPipe" }]
          }
        }
      }
    });

    const editor = createEditor();
    const frames = new Map<number, FrameRequestCallback>();
    let handle = 0;
    const runFrame = (ts: number) => {
      for (const [id, cb] of [...frames]) {
        frames.delete(id);
        cb(ts);
      }
    };
    try {
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "dual-pipe",
        name: "DualPipe",
        asset: { id: "dual-asset", metadata: attachGlbImportManifestMetadata(undefined, threeSlotManifest) },
        expandImportedTargets: true
      }).ok).toBe(true);

      const slots = getNodeAvailableMaterialSlots(editor.getSnapshot(), "dual-pipe");
      const coldSlotKey = slots.find((slot) => slot.label === "ColdPipe")!.slotKey;
      const hotSlotKey = slots.find((slot) => slot.label === "HotPipe")!.slotKey;

      const findUvOverlays = () => {
        const list: Mesh[] = [];
        runtime.scene.traverse((obj) => {
          if ((obj as Mesh).isMesh && obj.userData.runtimeMotionEffect === "uv-motion") {
            list.push(obj as Mesh);
          }
        });
        return list;
      };

      // A. Preview All with two distinct preset slots (Cold forward blue + Hot reverse red)
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "dual-pipe",
        motions: [
          { ...createDefaultUvMotion("preset"), id: "uv-cold", materialSlotKey: coldSlotKey, preset: "water", color: "#38bdf8", direction: "forward", speed: 1 },
          { ...createDefaultUvMotion("preset"), id: "uv-hot", materialSlotKey: hotSlotKey, preset: "arrows", color: "#ef4444", direction: "reverse", speed: 2 }
        ]
      }).ok).toBe(true);
      expect(editor.dispatch({ type: "select-node", nodeId: "dual-pipe" }).ok).toBe(true);

      const runtime = editor.mountRuntime({
        container: document.createElement("div"),
        resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
        loader: {
          load: async () => {
            const root = new Group();
            root.add(dualMesh);
            return root;
          }
        },
        rendererFactory: (container) => ({ domElement: container.ownerDocument.createElement("canvas"), setSize() {}, render() {}, dispose() {} }),
        scheduleFrame: (cb) => {
          const next = ++handle;
          frames.set(next, cb);
          return next;
        },
        cancelFrame: (id) => { frames.delete(id); }
      });
      await runtime.project();

      expect(runtime.startNodeMotionPreview?.("dual-pipe")).toBe(true);
      const previewOverlays = findUvOverlays();
      expect(previewOverlays).toHaveLength(2);
      const coldOverlay = previewOverlays.find((m) => m.userData.materialSlotKey === coldSlotKey)!;
      const hotOverlay = previewOverlays.find((m) => m.userData.materialSlotKey === hotSlotKey)!;
      const coldMats = coldOverlay.material as MeshBasicMaterial[];
      const hotMats = hotOverlay.material as MeshBasicMaterial[];
      expect(coldMats[0]!.visible).toBe(false);
      expect(coldMats[1]!.visible).toBe(true);
      expect(coldMats[2]!.visible).toBe(false);
      expect(hotMats[0]!.visible).toBe(false);
      expect(hotMats[1]!.visible).toBe(false);
      expect(hotMats[2]!.visible).toBe(true);

      runFrame(0);
      runFrame(250);
      const coldUniforms = (coldMats[1] as unknown as { uniforms: { uPhase: { value: number }; uColor: { value: Color } } }).uniforms;
      const hotUniforms = (hotMats[2] as unknown as { uniforms: { uPhase: { value: number }; uColor: { value: Color } } }).uniforms;
      expect(coldUniforms.uColor.value.getHexString()).toBe("38bdf8");
      expect(hotUniforms.uColor.value.getHexString()).toBe("ef4444");
      expect(coldUniforms.uPhase.value).toBeCloseTo(0.25, 5);
      expect(hotUniforms.uPhase.value).toBeCloseTo(0.5, 5); // wrap(-0.5) = 0.5
      runtime.stopNodeMotionPreview?.();
      expect(findUvOverlays()).toHaveLength(0);

      // B. Preview All with two distinct texture slots (Cold forward + Hot reverse, Flange untouched)
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "dual-pipe",
        motions: [
          { ...createDefaultUvMotion("texture"), id: "uv-cold-tex", materialSlotKey: coldSlotKey, textureSlot: "map", direction: "forward", speed: 1 },
          { ...createDefaultUvMotion("texture"), id: "uv-hot-tex", materialSlotKey: hotSlotKey, textureSlot: "map", direction: "reverse", speed: 2 }
        ]
      }).ok).toBe(true);
      await runtime.project();
      expect(runtime.startNodeMotionPreview?.("dual-pipe")).toBe(true);
      const texPreviewMats = dualMesh.material as MeshStandardMaterial[];
      expect(texPreviewMats[0]!.map).toBe(flangeTex);
      expect(texPreviewMats[1]!.map).not.toBe(coldTex);
      expect(texPreviewMats[2]!.map).not.toBe(hotTex);
      runFrame(300);
      runFrame(500); // dt=0.2s -> cold phase +0.2 -> offset wrap(0.1 - 0.2)=0.9; hot phase -0.4 -> offset wrap(0.2 - (-0.4))=0.6
      expect(texPreviewMats[1]!.map!.offset.x).toBeCloseTo(0.9, 5);
      expect(texPreviewMats[2]!.map!.offset.x).toBeCloseTo(0.6, 5);
      expect(flangeTex.offset.x).toBe(0.05);
      runtime.stopNodeMotionPreview?.();
      expect(dualMesh.material).toBe(authoredMaterials);

      // C. Presentation mode: parallel Cold preset + Hot texture, then same-slot takeover, single-slot stop, all-meshes takeover, single-slot takeover from all-meshes, and all-meshes stop
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "dual-pipe",
        motions: [
          { ...createDefaultUvMotion("preset"), id: "uv-cold-start", materialSlotKey: coldSlotKey, color: "#38bdf8", direction: "forward", speed: 1, action: "start", trigger: { kind: "scene-load" } },
          { ...createDefaultUvMotion("texture"), id: "uv-hot-start", materialSlotKey: hotSlotKey, textureSlot: "map", direction: "reverse", speed: 1, action: "start", trigger: { kind: "scene-load" } },
          { ...createDefaultUvMotion("preset"), id: "uv-cold-takeover", materialSlotKey: coldSlotKey, color: "#22c55e", direction: "reverse", speed: 1.5, action: "start", trigger: { kind: "click" } },
          { ...createDefaultUvMotion("texture"), id: "uv-hot-stop", materialSlotKey: hotSlotKey, textureSlot: "map", action: "stop", trigger: { kind: "click" } },
          { ...createDefaultUvMotion("preset"), id: "uv-all-takeover", color: "#a855f7", direction: "forward", speed: 1, action: "start", trigger: { kind: "click" } },
          { ...createDefaultUvMotion("preset"), id: "uv-cold-from-all", materialSlotKey: coldSlotKey, color: "#f59e0b", direction: "forward", speed: 1, action: "start", trigger: { kind: "click" } },
          { ...createDefaultUvMotion("preset"), id: "uv-all-stop", action: "stop", trigger: { kind: "click" } },
          { ...createDefaultUvMotion("preset"), id: "uv-cold-toggle", materialSlotKey: coldSlotKey, color: "#06b6d4", direction: "forward", speed: 1, action: "toggle", trigger: { kind: "click" } }
        ]
      }).ok).toBe(true);
      await runtime.project();

      runtime.setPresentationMode?.(true);
      await new Promise((resolve) => setTimeout(resolve, 20));
      // Cold blue preset + Hot reverse texture both active in parallel; Flange untouched
      expect(findUvOverlays()).toHaveLength(1);
      expect(findUvOverlays()[0]!.userData.materialSlotKey).toBe(coldSlotKey);
      const presMats = dualMesh.material as MeshStandardMaterial[];
      expect(presMats[0]!.map).toBe(flangeTex);
      expect(presMats[1]!.map).toBe(coldTex);
      expect(presMats[2]!.map).not.toBe(hotTex);
      runFrame(1000);
      runFrame(1200); // dt=0.2 -> hot offset wrap(0.2 - (-0.2)) = 0.4
      expect(presMats[2]!.map!.offset.x).toBeCloseTo(0.4, 5);

      // Same-slot takeover on ColdPipe: replaces blue overlay with green overlay; HotPipe texture keeps running!
      expect(runtime.triggerPresentationNode?.("dual-pipe", 2)).toBe(true);
      const afterColdTakeover = findUvOverlays();
      expect(afterColdTakeover).toHaveLength(1);
      const greenUniforms = ((afterColdTakeover[0]!.material as MeshBasicMaterial[])[1] as unknown as { uniforms: { uColor: { value: Color } } }).uniforms;
      expect(greenUniforms.uColor.value.getHexString()).toBe("22c55e");
      runFrame(1400); // dt=0.2 -> hot offset advances to 0.6
      expect(presMats[2]!.map!.offset.x).toBeCloseTo(0.6, 5);

      // Single-slot stop on HotPipe: pauses HotPipe at 0.6 while ColdPipe green overlay keeps running!
      expect(runtime.triggerPresentationNode?.("dual-pipe", 3)).toBe(true);
      runFrame(1700);
      expect(presMats[2]!.map!.offset.x).toBeCloseTo(0.6, 5);
      expect(findUvOverlays()).toHaveLength(1);

      // All-meshes takeover: evicts BOTH ColdPipe overlay and HotPipe texture (restoring authored materials!), installs single whole-mesh purple overlay
      expect(runtime.triggerPresentationNode?.("dual-pipe", 4)).toBe(true);
      expect(dualMesh.material).toBe(authoredMaterials);
      const afterAllTakeover = findUvOverlays();
      expect(afterAllTakeover).toHaveLength(1);
      expect(afterAllTakeover[0]!.userData.materialSlotKey).toBeUndefined();
      expect(Array.isArray(afterAllTakeover[0]!.material)).toBe(false);
      expect((afterAllTakeover[0]!.material as unknown as { uniforms: { uColor: { value: Color } } }).uniforms.uColor.value.getHexString()).toBe("a855f7");

      // Single-slot takeover from all-meshes: evicts whole-mesh purple overlay, activates amber overlay ONLY on ColdPipe (index 1)
      expect(runtime.triggerPresentationNode?.("dual-pipe", 5)).toBe(true);
      const afterSlotFromAll = findUvOverlays();
      expect(afterSlotFromAll).toHaveLength(1);
      expect(afterSlotFromAll[0]!.userData.materialSlotKey).toBe(coldSlotKey);
      const amberMats = afterSlotFromAll[0]!.material as MeshBasicMaterial[];
      expect(amberMats[0]!.visible).toBe(false);
      expect(amberMats[1]!.visible).toBe(true);
      expect(amberMats[2]!.visible).toBe(false);
      expect((amberMats[1] as unknown as { uniforms: { uColor: { value: Color } } }).uniforms.uColor.value.getHexString()).toBe("f59e0b");

      // Same-slot toggle stops an active same-slot start motion on the first click, then starts on the second click
      expect(runtime.triggerPresentationNode?.("dual-pipe", 7)).toBe(true);
      expect(findUvOverlays()).toHaveLength(0);
      expect(runtime.triggerPresentationNode?.("dual-pipe", 7)).toBe(true);
      expect(findUvOverlays()).toHaveLength(1);
      expect(findUvOverlays()[0]!.userData.materialSlotKey).toBe(coldSlotKey);

      // All-meshes stop cleans up the active slot overlay
      expect(runtime.triggerPresentationNode?.("dual-pipe", 6)).toBe(true);
      expect(findUvOverlays()).toHaveLength(0);

      runtime.setPresentationMode?.(false);
      expect(dualMesh.material).toBe(authoredMaterials);
      expect(findUvOverlays()).toHaveLength(0);
    } finally {
      editor.dispose();
    }
  });

  it("reports runtime material-slot-unresolved diagnostics and safely skips playback after GLB reimport drops a slot, then recovers when repaired", async () => {
    const twoSlotManifest = createGlbImportManifest({
      gltf: {
        parser: {
          json: {
            nodes: [{ name: "PipeNode", mesh: 0 }],
            meshes: [{
              name: "PipeMesh",
              primitives: [
                { attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 0 },
                { attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 1 }
              ]
            }],
            materials: [{ name: "Flange" }, { name: "PipeBody" }]
          }
        }
      }
    });
    const brokenManifest = createGlbImportManifest({
      gltf: {
        parser: {
          json: {
            nodes: [{ name: "PipeNode", mesh: 0 }],
            meshes: [{
              name: "PipeMesh",
              primitives: [
                { attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 0 }
              ]
            }],
            materials: [{ name: "Flange" }]
          }
        }
      }
    });

    let assetVersion = 1;
    const editor = createEditor();
    try {
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "pipe",
        name: "Pipe",
        asset: { id: "pipe-asset", metadata: attachGlbImportManifestMetadata(undefined, twoSlotManifest) },
        expandImportedTargets: true
      }).ok).toBe(true);

      const bodySlotKey = getNodeAvailableMaterialSlots(editor.getSnapshot(), "pipe").find((slot) => slot.label === "PipeBody")!.slotKey;
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "pipe",
        motions: [
          { ...createDefaultUvMotion("preset"), id: "uv-body", materialSlotKey: bodySlotKey, action: "start", trigger: { kind: "scene-load" } }
        ]
      }).ok).toBe(true);
      expect(editor.dispatch({ type: "select-node", nodeId: "pipe" }).ok).toBe(true);

      const runtime = editor.mountRuntime({
        container: document.createElement("div"),
        resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}-v${assetVersion}.glb` })),
        loader: {
          load: async () => {
            const root = new Group();
            const mats = assetVersion === 2
              ? [new MeshStandardMaterial({ color: "#64748b" })]
              : [new MeshStandardMaterial({ color: "#64748b" }), new MeshStandardMaterial({ color: "#94a3b8" })];
            const mesh = new Mesh(new BoxGeometry(2, 1, 1), mats.length === 1 ? mats[0]! : mats);
            mesh.name = "PipeNode";
            root.add(mesh);
            return root;
          }
        },
        rendererFactory: (container) => ({ domElement: container.ownerDocument.createElement("canvas"), setSize() {}, render() {}, dispose() {} })
      });
      await runtime.project();

      expect(runtime.getNodeMotionPreviewState?.("pipe", 0)).toBe("ready");
      expect(runtime.getProblems().filter((p) => p.code === "motion-uv-material-slot-unresolved")).toEqual([]);

      // Reimport broken GLB missing PipeBody slot
      assetVersion = 2;
      const brokenRemap = planGlbImportRemap({
        ownerObjectId: "pipe",
        currentTargets: Object.values(editor.getSnapshot().nodes).filter(
          (node): node is SceneImportedGlbNode => node.kind === "imported" && node.ownerObjectId === "pipe"
        ),
        replacementManifest: brokenManifest
      });
      expect(editor.dispatch({
        type: "reimport-glb",
        ownerObjectId: "pipe",
        assetId: "pipe-asset",
        manifest: brokenManifest,
        remap: brokenRemap
      }).ok).toBe(true);
      await runtime.project();

      expect(runtime.getNodeMotionPreviewState?.("pipe", 0)).toBe("material-slot-unresolved");
      expect(runtime.getProblems().find((p) => p.code === "motion-uv-material-slot-unresolved" && p.objectId === "pipe")).toMatchObject({
        severity: "warning",
        code: "motion-uv-material-slot-unresolved",
        objectId: "pipe",
        display: {
          titleDescriptor: { key: "problem.motionUv.materialSlotUnresolved.title" },
          detailDescriptor: { key: "problem.motionUv.materialSlotUnresolved.detail" }
        },
        metadata: { materialSlotKey: bodySlotKey }
      });
      expect(runtime.startNodeMotionPreview?.("pipe", 0)).toBe(false);
      expect(() => runtime.setPresentationMode?.(true)).not.toThrow();
      expect(runtime.triggerPresentationNode?.("pipe", 0)).toBe(false);
      runtime.setPresentationMode?.(false);

      // Reimport repaired GLB restoring PipeBody slot
      assetVersion = 3;
      const repairRemap = planGlbImportRemap({
        ownerObjectId: "pipe",
        currentTargets: Object.values(editor.getSnapshot().nodes).filter(
          (node): node is SceneImportedGlbNode => node.kind === "imported" && node.ownerObjectId === "pipe"
        ),
        replacementManifest: twoSlotManifest
      });
      expect(editor.dispatch({
        type: "reimport-glb",
        ownerObjectId: "pipe",
        assetId: "pipe-asset",
        manifest: twoSlotManifest,
        remap: repairRemap
      }).ok).toBe(true);
      await runtime.project();

      expect(runtime.getNodeMotionPreviewState?.("pipe", 0)).toBe("ready");
      expect(runtime.getProblems().filter((p) => p.code === "motion-uv-material-slot-unresolved")).toEqual([]);
      expect(runtime.startNodeMotionPreview?.("pipe", 0)).toBe(true);
      runtime.stopNodeMotionPreview?.();
    } finally {
      editor.dispose();
    }
  });

  it("drives preset UV motion speed (positive, zero freeze visible, negative reversal) and color rules via live flow-speed/flow-color mappings, restores base on stop/error, and .ek3d round-trips", async () => {
    const pipeGlb = createUvMeshBoxGlb("PipeBody", [3, 0.8, 0.8]);
    let telemetry: { flowRate: number; temperature: number } = { flowRate: 25, temperature: 30 };
    let responseStatus = 200;
    const executor: DataRequestExecutor = async () => ({
      ok: responseStatus === 200,
      status: responseStatus,
      contentType: "application/json",
      body: responseStatus === 200
        ? JSON.stringify({ deviceId: "pipe-uv-01", ...telemetry })
        : JSON.stringify({ error: "offline" })
    } as DataResponseDescriptor);

    const editor = createEditor({
      executor,
      credentials: [{ ref: "cred-1", label: "API", available: true }]
    });
    const harness = createMotionRuntimeHarness(pipeGlb, "/pipe-uv.glb");
    try {
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "pipe",
        name: "Pipe",
        asset: { id: "pipe-uv-glb", source: pipeGlb }
      }).ok).toBe(true);
      expect(editor.dispatch({ type: "select-node", nodeId: "pipe" }).ok).toBe(true);

      const connCmd = buildSaveDataConnectionCommand(editor.getSnapshot(), {
        id: "conn-uv",
        name: "Pipe Telemetry",
        baseUrl: "https://pipe-uv.example.com",
        auth: { kind: "bearer", credentialRef: "cred-1" },
        headers: {},
        timeoutMs: 5000
      });
      expect(connCmd.ok && editor.dispatch(connCmd.command).ok).toBe(true);

      const queryCmd = buildSaveDataQueryCommand(editor.getSnapshot(), {
        id: "query-uv",
        connectionId: "conn-uv",
        name: "Pipe Flow",
        method: "GET",
        readOnly: true,
        path: "/pipe",
        headers: {},
        parameters: [],
        successCondition: null,
        mapping: {
          mode: "single",
          root: [],
          identity: { kind: "path", path: [{ kind: "key", key: "deviceId" }], valueType: "string" },
          displayName: null,
          properties: [
            { key: "flowRate", label: "Flow rate", type: "number", nullable: false, unit: "m3/h", source: [{ kind: "key", key: "flowRate" }], transform: { kind: "raw" }, range: null, allowed: null },
            { key: "temperature", label: "Temperature", type: "number", nullable: false, unit: "C", source: [{ kind: "key", key: "temperature" }], transform: { kind: "raw" }, range: null, allowed: null }
          ],
          observedAt: null,
          sourceQuality: null
        },
        updatePolicy: createDefaultDataQueryUpdatePolicy()
      });
      expect(queryCmd.ok && editor.dispatch(queryCmd.command).ok).toBe(true);

      const bindCmd = buildSaveDataObjectBindingCommand(editor.getSnapshot(), {
        objectNodeId: "pipe",
        queryId: "query-uv",
        deviceId: "pipe-uv-01",
        enabled: true,
        parameterOverrides: {},
        details: [{ key: "flowRate" }, { key: "temperature" }],
        color: null
      });
      expect(bindCmd.ok && editor.dispatch(bindCmd.command).ok).toBe(true);

      const uvPreset: UvMotion = {
        id: "uv-1",
        kind: "uv-motion",
        source: "preset",
        preset: "arrows",
        axis: "u",
        direction: "forward",
        speed: 0.5,
        repeatAlong: 4,
        repeatAcross: 1,
        color: "#0ea5e9",
        opacity: 0.85,
        trigger: { kind: "scene-load" }
      };
      // Maps flowRate [-100..100] -> [-4..4] cycles/s
      const speedMapping: DataMappingMotion = {
        id: "map-uv-speed",
        kind: "data-mapping",
        propertyKey: "flowRate",
        property: "flow-speed",
        flowMotionId: "uv-1",
        inputMin: -100,
        inputMax: 100,
        outputMin: -4,
        outputMax: 4,
        clamp: true
      };
      const colorMapping: FlowColorDataMappingMotion = {
        id: "map-uv-color",
        kind: "data-mapping",
        propertyKey: "temperature",
        property: "flow-color",
        flowMotionId: "uv-1",
        colorRules: [
          { operator: "gte", value: 80, color: "#ef4444" },
          { operator: "gte", value: 50, color: "#f59e0b" }
        ]
      };
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "pipe",
        motions: [uvPreset, speedMapping, colorMapping]
      }).ok).toBe(true);
      expect(buildDataConfigProblems(editor.getSnapshot())).toEqual([]);

      const runtime = harness.mount(editor);
      await runtime.project();
      expect(runtime.getNodeMotionPreviewState?.("pipe", 1)).toBe("ready");
      expect(runtime.getNodeMotionPreviewState?.("pipe", 2)).toBe("ready");

      const findUvOverlays = (rt: typeof runtime) => {
        const overlays: Mesh[] = [];
        rt.scene.traverse((obj) => {
          if ((obj as Mesh).isMesh && obj.userData.runtimeMotionEffect === "uv-motion") {
            overlays.push(obj as Mesh);
          }
        });
        return overlays;
      };

      // 1. Edit-mode data preview drives preset UV overlay live and cleans up completely on stopPreview()
      telemetry = { flowRate: 50, temperature: 85 }; // speed = +2.0, color = #ef4444
      await editor.getDataService!().startPreview();
      harness.frame(0);
      const editDataOverlays = findUvOverlays(runtime);
      expect(editDataOverlays).toHaveLength(1);
      const editDataMat = editDataOverlays[0]!.material as { uniforms: Record<string, { value: unknown }> };
      expect((editDataMat.uniforms.uColor!.value as Color).getHexString()).toBe("ef4444");
      expect(editDataMat.uniforms.uFlowDir!.value).toBe(1);
      const ep0 = editDataMat.uniforms.uPhase!.value as number;
      harness.frame(100); // dt = 0.1s at speed 2.0 -> +0.2
      expect((editDataMat.uniforms.uPhase!.value as number) - ep0).toBeCloseTo(0.2, 4);
      editor.getDataService!().stopPreview();
      expect(findUvOverlays(runtime)).toHaveLength(0);

      // 2. Edit preview of flow-speed / flow-color mapping cards works and Preview All deduplicates to 1 overlay
      expect(runtime.startNodeMotionPreview?.("pipe")).toBe(true);
      harness.frame(0);
      expect(findUvOverlays(runtime)).toHaveLength(1);
      runtime.stopNodeMotionPreview?.();
      expect(findUvOverlays(runtime)).toHaveLength(0);

      // 3. Export .ek3d, reopen in fresh editor, verify presentation mode live positive/zero/negative speed & color rules
      const exported = editor.exportProject();
      expect(exported.ok).toBe(true);
      expect(JSON.stringify(editor.serialize())).not.toContain("runtimeMotionEffect");

      telemetry = { flowRate: 25, temperature: 30 }; // speed = +1.0, base color #0ea5e9
      const reopened = createEditor({
        executor,
        credentials: [{ ref: "cred-1", label: "API", available: true }]
      });
      const harness2 = createMotionRuntimeHarness(pipeGlb, "/pipe-uv.glb");
      try {
        expect(reopened.importProject(exported.packageBytes!).ok).toBe(true);
        const runtime2 = harness2.mount(reopened);
        await runtime2.project();

        runtime2.setPresentationMode?.(true);
        await new Promise((resolve) => setTimeout(resolve, 20));
        harness2.frame(0);
        const overlays = findUvOverlays(runtime2);
        expect(overlays).toHaveLength(1);
        const mat = overlays[0]!.material as { uniforms: Record<string, { value: unknown }> };
        expect(overlays[0]!.visible).toBe(true);
        expect((mat.uniforms.uColor!.value as Color).getHexString()).toBe("0ea5e9");
        expect(mat.uniforms.uFlowDir!.value).toBe(1);

        // Positive speed = +1.0 cycles/s
        const p0 = mat.uniforms.uPhase!.value as number;
        harness2.frame(200); // dt = 0.2s -> +0.2
        const p1 = mat.uniforms.uPhase!.value as number;
        expect(p1 - p0).toBeCloseTo(0.2, 4);

        // Zero speed = 0 -> phase freezes in place and overlay remains VISIBLE
        telemetry = { flowRate: 0, temperature: 30 };
        await reopened.getDataService!().refreshPreview();
        harness2.frame(500);
        expect(overlays[0]!.visible).toBe(true);
        expect(mat.uniforms.uPhase!.value as number).toBeCloseTo(p1, 4);
        expect(mat.uniforms.uFlowDir!.value).toBe(1);

        // Negative speed = -2.0 (flowRate = -50) -> reverses smoothly from p1 & flips uFlowDir to -1!
        telemetry = { flowRate: -50, temperature: 60 }; // speed = -2.0, color = #f59e0b
        await reopened.getDataService!().refreshPreview();
        expect(mat.uniforms.uFlowDir!.value).toBe(-1);
        expect((mat.uniforms.uColor!.value as Color).getHexString()).toBe("f59e0b");
        harness2.frame(600); // dt = 0.1s at -2.0 -> -0.2 (wraps from p1=0.2 to 0.0)
        const p2 = mat.uniforms.uPhase!.value as number;
        expect(p2).toBeCloseTo(wrapUvMotionPhase(p1 - 0.2), 4);
        harness2.frame(700); // dt = 0.1s at -2.0 -> another -0.2 (wraps to 0.8)
        const p3 = mat.uniforms.uPhase!.value as number;
        expect(p3).toBeCloseTo(wrapUvMotionPhase(p2 - 0.2), 4);

        // Alarm color (>= 80 -> #ef4444)
        telemetry = { flowRate: -50, temperature: 90 };
        await reopened.getDataService!().refreshPreview();
        expect((mat.uniforms.uColor!.value as Color).getHexString()).toBe("ef4444");

        // Zero after negative flow stays frozen with uFlowDir preserved (-1)
        telemetry = { flowRate: 0, temperature: 90 };
        await reopened.getDataService!().refreshPreview();
        harness2.frame(900);
        expect(mat.uniforms.uPhase!.value as number).toBeCloseTo(p3, 4);
        expect(mat.uniforms.uFlowDir!.value).toBe(-1);
        expect(overlays[0]!.visible).toBe(true);

        // Unavailable reading (HTTP 500) restores base speed (0.5 forward, uFlowDir=+1) and base color (#0ea5e9)
        responseStatus = 500;
        await reopened.getDataService!().refreshPreview();
        expect((mat.uniforms.uColor!.value as Color).getHexString()).toBe("0ea5e9");
        expect(mat.uniforms.uFlowDir!.value).toBe(1);
        harness2.frame(1100); // dt = 0.2s at base speed 0.5 -> +0.1
        const p4 = mat.uniforms.uPhase!.value as number;
        expect(p4).toBeCloseTo(wrapUvMotionPhase(p3 + 0.1), 4);

        // Recover reading then stopPreview() -> restores base speed (0.5) and base color (#0ea5e9) while staying active in presentation
        responseStatus = 200;
        telemetry = { flowRate: -75, temperature: 90 }; // speed = -3.0, color = #ef4444
        await reopened.getDataService!().refreshPreview();
        expect((mat.uniforms.uColor!.value as Color).getHexString()).toBe("ef4444");
        expect(mat.uniforms.uFlowDir!.value).toBe(-1);
        reopened.getDataService!().stopPreview();
        expect((mat.uniforms.uColor!.value as Color).getHexString()).toBe("0ea5e9");
        expect(mat.uniforms.uFlowDir!.value).toBe(1);
        harness2.frame(1300); // dt = 0.2s at base speed 0.5 -> +0.1
        expect(mat.uniforms.uPhase!.value as number).toBeCloseTo(wrapUvMotionPhase(p4 + 0.1), 4);

        // Exit presentation mode -> cleans up all overlays
        runtime2.setPresentationMode?.(false);
        expect(findUvOverlays(runtime2)).toHaveLength(0);
      } finally {
        reopened.dispose();
      }
    } finally {
      editor.dispose();
    }
  });

  it("drives node-texture UV scrolling speed (positive, zero freeze, negative reversal) via flow-speed, ignores flow-color to preserve material/data color authority, and isolates multi-target bindings on one node", async () => {
    const sharedTexture = new Texture();
    sharedTexture.wrapS = ClampToEdgeWrapping;
    sharedTexture.wrapT = ClampToEdgeWrapping;
    sharedTexture.offset.set(0.15, 0.25);
    sharedTexture.repeat.set(2, 1);
    const sharedMat = new MeshStandardMaterial({ color: 0x3b82f6, map: sharedTexture });
    const otherMat = new MeshStandardMaterial({ color: 0x64748b, map: sharedTexture });

    const createPipeScene = (mat: MeshStandardMaterial, name: string) => {
      const root = new Group();
      const mesh = new Mesh(new BoxGeometry(3, 0.8, 0.8), mat);
      mesh.name = name;
      root.add(mesh);
      return root;
    };

    let telemetry = { beltSpeed: 2, coldSpeed: 1, alarmTemp: 90, directColor: "#14b8a6" };
    const executor: DataRequestExecutor = async () => ({
      ok: true,
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ deviceId: "conveyor-01", ...telemetry })
    } as DataResponseDescriptor);

    const editor = createEditor({ executor });
    const frames = new Map<number, FrameRequestCallback>();
    let handle = 0;
    try {
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "belt-a",
        name: "Belt A",
        asset: { id: "belt-a-glb" }
      }).ok).toBe(true);
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "belt-b",
        name: "Belt B",
        asset: { id: "belt-b-glb" }
      }).ok).toBe(true);

      const connCmd = buildSaveDataConnectionCommand(editor.getSnapshot(), {
        id: "conn-belt",
        name: "Belt API",
        baseUrl: "https://belt.example.com",
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 5000
      });
      expect(connCmd.ok && editor.dispatch(connCmd.command).ok).toBe(true);

      const queryCmd = buildSaveDataQueryCommand(editor.getSnapshot(), {
        id: "query-belt",
        connectionId: "conn-belt",
        name: "Belt Telemetry",
        method: "GET",
        readOnly: true,
        path: "/belt",
        headers: {},
        parameters: [],
        successCondition: null,
        mapping: {
          mode: "single",
          root: [],
          identity: { kind: "path", path: [{ kind: "key", key: "deviceId" }], valueType: "string" },
          displayName: null,
          properties: [
            { key: "beltSpeed", label: "Belt speed", type: "number", nullable: false, unit: "c/s", source: [{ kind: "key", key: "beltSpeed" }], transform: { kind: "raw" }, range: null, allowed: null },
            { key: "coldSpeed", label: "Cold speed", type: "number", nullable: false, unit: "c/s", source: [{ kind: "key", key: "coldSpeed" }], transform: { kind: "raw" }, range: null, allowed: null },
            { key: "alarmTemp", label: "Alarm temp", type: "number", nullable: false, unit: "C", source: [{ kind: "key", key: "alarmTemp" }], transform: { kind: "raw" }, range: null, allowed: null },
            { key: "directColor", label: "Direct color", type: "string", nullable: false, unit: null, source: [{ kind: "key", key: "directColor" }], transform: { kind: "raw" }, range: null, allowed: null }
          ],
          observedAt: null,
          sourceQuality: null
        },
        updatePolicy: createDefaultDataQueryUpdatePolicy()
      });
      expect(queryCmd.ok && editor.dispatch(queryCmd.command).ok).toBe(true);

      const bindCmd = buildSaveDataObjectBindingCommand(editor.getSnapshot(), {
        objectNodeId: "belt-a",
        queryId: "query-belt",
        deviceId: "conveyor-01",
        enabled: true,
        parameterOverrides: {},
        details: [{ key: "beltSpeed" }, { key: "alarmTemp" }, { key: "directColor" }],
        color: {
          propertyKey: "alarmTemp",
          rules: [{ operator: "gte", value: 120, color: "#a855f7" }]
        }
      });
      expect(bindCmd.ok && editor.dispatch(bindCmd.command).ok).toBe(true);

      // Same node hosts: (0) node-texture UV motion, (1) flow-indicator, (2) flow-speed -> uv-tex,
      // (3) flow-color -> uv-tex (must be ignored!), (4) flow-speed -> flow-1, (5) flow-color -> flow-1 (direct hex)
      const uvTex: UvMotion = {
        id: "uv-tex",
        kind: "uv-motion",
        source: "texture",
        preset: "water",
        textureSlot: "map",
        axis: "u",
        direction: "forward",
        speed: 0.5,
        repeatAlong: 1,
        repeatAcross: 1,
        color: "#38bdf8",
        opacity: 0.85,
        trigger: { kind: "scene-load" }
      };
      const flowInd: FlowIndicatorMotion = {
        id: "flow-1",
        kind: "flow-indicator",
        shape: "linear-plane",
        axis: "x",
        direction: "reverse",
        color: "#22c55e",
        speed: 1,
        trigger: { kind: "scene-load" }
      };
      const speedToTex: DataMappingMotion = {
        id: "map-tex-speed",
        kind: "data-mapping",
        propertyKey: "beltSpeed",
        property: "flow-speed",
        flowMotionId: "uv-tex",
        inputMin: -5,
        inputMax: 5,
        outputMin: -5,
        outputMax: 5,
        clamp: true
      };
      const colorToTex: FlowColorDataMappingMotion = {
        id: "map-tex-color",
        kind: "data-mapping",
        propertyKey: "alarmTemp",
        property: "flow-color",
        flowMotionId: "uv-tex",
        colorRules: [{ operator: "gte", value: 80, color: "#ef4444" }]
      };
      const speedToInd: DataMappingMotion = {
        id: "map-ind-speed",
        kind: "data-mapping",
        propertyKey: "coldSpeed",
        property: "flow-speed",
        flowMotionId: "flow-1",
        inputMin: -5,
        inputMax: 5,
        outputMin: -5,
        outputMax: 5,
        clamp: true
      };
      const colorToInd: FlowColorDataMappingMotion = {
        id: "map-ind-color",
        kind: "data-mapping",
        propertyKey: "directColor",
        property: "flow-color",
        flowMotionId: "flow-1"
      };
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "belt-a",
        motions: [uvTex, flowInd, speedToTex, colorToTex, speedToInd, colorToInd]
      }).ok).toBe(true);

      const runtime = editor.mountRuntime({
        container: document.createElement("div"),
        resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
        loader: {
          load: async (resolved) => resolved.uri.includes("belt-a")
            ? createPipeScene(sharedMat, "BeltAMesh")
            : createPipeScene(otherMat, "BeltBMesh")
        },
        rendererFactory: (container) => ({
          domElement: container.ownerDocument.createElement("canvas"),
          setSize() {}, render() {}, dispose() {}
        }),
        scheduleFrame: (callback) => { frames.set(++handle, callback); return handle; },
        cancelFrame: (id) => { frames.delete(id); }
      });
      await runtime.project();

      const step = (time: number) => {
        expect(frames.size).toBe(1);
        const pending = [...frames.values()][0]!;
        frames.clear();
        pending(time);
      };

      expect(runtime.getNodeMotionPreviewState?.("belt-a", 2)).toBe("ready");
      expect(runtime.getNodeMotionPreviewState?.("belt-a", 3)).toBe("flow-color-texture-unsupported");
      expect(runtime.getNodeMotionPreviewState?.("belt-a", 4)).toBe("ready");
      expect(runtime.getNodeMotionPreviewState?.("belt-a", 5)).toBe("ready");

      const meshA = runtime.getNodeTarget("belt-a")!.children[0] as Mesh;
      const meshB = runtime.getNodeTarget("belt-b")!.children[0] as Mesh;
      const findFlowInd = () => {
        let found: Mesh | null = null;
        runtime.scene.traverse((obj) => {
          if (!found && (obj as Mesh).isMesh && obj.userData.runtimeMotionEffect === "flow-indicator") {
            found = obj as Mesh;
          }
        });
        return found as Mesh | null;
      };

      runtime.setPresentationMode?.(true);
      await new Promise((resolve) => setTimeout(resolve, 20));
      step(0);

      // Belt A texture cloned & isolated; Belt B untouched; flow-color on uv-tex IGNORED (material stays authored #3b82f6!)
      const activeMatA = meshA.material as MeshStandardMaterial;
      expect(activeMatA).not.toBe(sharedMat);
      expect(activeMatA.color.getHexString()).toBe("3b82f6");
      expect(activeMatA.map).not.toBe(sharedTexture);
      expect(meshB.material).toBe(otherMat);
      expect((meshB.material as MeshStandardMaterial).map).toBe(sharedTexture);
      expect(sharedTexture.offset.x).toBe(0.15);

      // Flow indicator independently reflects its own direct hex color (#14b8a6) & reverse direction (-1)
      const indMesh = findFlowInd();
      expect(indMesh).not.toBeNull();
      const indMat = indMesh!.material as { uniforms: Record<string, { value: unknown }> };
      expect((indMat.uniforms.uColor!.value as Color).getHexString()).toBe("14b8a6");
      expect(indMat.uniforms.uArrowDir!.value).toBe(-1);

      // Positive speed (+2.0): offset decreases along U (baseOffset.x - phase)
      const off0 = activeMatA.map!.offset.x;
      step(100); // dt = 0.1s at +2.0 -> phase +0.2 -> offset 0.15 - 0.2 -> wraps to 0.95
      const off1 = activeMatA.map!.offset.x;
      expect(off1).toBeCloseTo(wrapUvMotionPhase(off0 - 0.2), 4);

      // Zero speed (0): texture UV freezes at off1 while flow-indicator keeps moving at coldSpeed=1
      telemetry = { beltSpeed: 0, coldSpeed: -2, alarmTemp: 90, directColor: "#14b8a6" };
      await editor.getDataService!().refreshPreview();
      expect(indMat.uniforms.uArrowDir!.value).toBe(1); // reverse + negative speed -> flipped to +1
      step(300);
      expect(activeMatA.map!.offset.x).toBeCloseTo(off1, 4);
      expect(activeMatA.color.getHexString()).toBe("3b82f6"); // still untouched by flow-color!

      // Negative speed (-1.5): texture smoothly reverses from off1 (offset increases along +U)
      telemetry = { beltSpeed: -1.5, coldSpeed: 1, alarmTemp: 130, directColor: "#14b8a6" };
      await editor.getDataService!().refreshPreview();
      // Data color (>= 120 -> #a855f7) takes effect cleanly alongside texture UV scrolling while flow-color (#ef4444) stays ignored!
      const recoloredMatA = meshA.material as MeshStandardMaterial;
      expect(recoloredMatA.color.getHexString()).toBe("a855f7");
      step(500); // dt = 0.2s at -1.5 -> phase delta -0.3 -> offset +0.3 from off1
      const off2 = recoloredMatA.map!.offset.x;
      expect(off2).toBeCloseTo(wrapUvMotionPhase(off1 + 0.3), 4);

      // Stop data preview -> texture UV reverts to configured base speed (0.5 forward) & data color restores authored #3b82f6
      editor.getDataService!().stopPreview();
      const restoredColorMatA = meshA.material as MeshStandardMaterial;
      expect(restoredColorMatA.color.getHexString()).toBe("3b82f6");
      step(700); // dt = 0.2s at base speed 0.5 -> phase +0.1 -> offset -0.1 from off2
      expect(restoredColorMatA.map!.offset.x).toBeCloseTo(wrapUvMotionPhase(off2 - 0.1), 4);

      // Exit presentation mode -> complete restore of authored material and shared texture
      runtime.setPresentationMode?.(false);
      expect(meshA.material).toBe(sharedMat);
      expect(sharedMat.color.getHexString()).toBe("3b82f6");
      expect(sharedTexture.offset.x).toBe(0.15);
      expect(sharedTexture.wrapS).toBe(ClampToEdgeWrapping);
    } finally {
      editor.dispose();
      sharedMat.dispose();
      otherMat.dispose();
      sharedTexture.dispose();
    }
  });

  it("exposes flow-indicator and UV motion targets in Inspector flow selectors, filters texture UV targets for flow-color, and reports texture-mode applicability feedback", () => {
    const editor = createEditor();
    try {
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "pipe",
        name: "Pipe",
        asset: { id: "pipe-glb" }
      }).ok).toBe(true);

      const flowInd: FlowIndicatorMotion = { ...DEFAULT_FLOW_INDICATOR_MOTION, id: "flow-1" };
      const uvPreset: UvMotion = { ...createDefaultUvMotion("preset"), id: "uv-1" };
      const uvTex: UvMotion = { ...createDefaultUvMotion("texture"), id: "uv-2" };
      const speedMap: DataMappingMotion = {
        id: "map-speed",
        kind: "data-mapping",
        propertyKey: "flowRate",
        property: "flow-speed",
        flowMotionId: "uv-1",
        inputMin: 0,
        inputMax: 100,
        outputMin: 0,
        outputMax: 4
      };
      const colorMap: FlowColorDataMappingMotion = {
        id: "map-color",
        kind: "data-mapping",
        propertyKey: "temperature",
        property: "flow-color",
        flowMotionId: "uv-1",
        colorRules: [{ operator: "gte", value: 80, color: "#ef4444" }]
      };

      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "pipe",
        motions: [flowInd, uvPreset, uvTex, speedMap, colorMap]
      }).ok).toBe(true);

      const snapshot = editor.getSnapshot();
      const speedFields = buildNodeMotionFields(speedMap, "ready", { snapshot, nodeId: "pipe" });
      const speedTargetField = speedFields.find((field) => field.id === "motion.flowMotion");
      expect(speedTargetField && "options" in speedTargetField ? speedTargetField.options.map((o) => o.value) : []).toEqual([
        "",
        "flow-1",
        "uv-1",
        "uv-2"
      ]);

      const colorFields = buildNodeMotionFields(colorMap, "ready", { snapshot, nodeId: "pipe" });
      const colorTargetField = colorFields.find((field) => field.id === "motion.flowMotion");
      // Unbound texture-mode uv-2 is excluded from flow-color options to avoid misleading recoloring
      expect(colorTargetField && "options" in colorTargetField ? colorTargetField.options.map((o) => o.value) : []).toEqual([
        "",
        "flow-1",
        "uv-1"
      ]);
      expect(isNodeMotionFlowMissing(snapshot, "pipe", colorMap)).toBe(false);
      expect(isNodeMotionFlowColorTargetTextureOnly(snapshot, "pipe", colorMap)).toBe(false);

      // Switching bound uv-1 from preset to texture preserves its option entry and triggers applicability notice
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "pipe",
        motions: [flowInd, { ...uvPreset, source: "texture" }, uvTex, speedMap, colorMap]
      }).ok).toBe(true);
      const switchedSnapshot = editor.getSnapshot();
      const switchedColorFields = buildNodeMotionFields(colorMap, "flow-color-texture-unsupported", { snapshot: switchedSnapshot, nodeId: "pipe" });
      const switchedTargetField = switchedColorFields.find((field) => field.id === "motion.flowMotion");
      expect(switchedTargetField && "options" in switchedTargetField ? switchedTargetField.options.map((o) => o.value) : []).toEqual([
        "",
        "flow-1",
        "uv-1"
      ]);
      expect(isNodeMotionFlowMissing(switchedSnapshot, "pipe", colorMap)).toBe(false);
      expect(isNodeMotionFlowColorTargetTextureOnly(switchedSnapshot, "pipe", colorMap)).toBe(true);
      expect(getNodeMotionPreviewStatusKey(false, "flow-color-texture-unsupported", {
        pathMissing: false,
        targetMissing: false,
        clipMissing: false,
        flowColorTextureOnly: true
      })).toBeNull();
      expect(getNodeMotionPreviewStatusKey(false, "flow-color-texture-unsupported", {
        pathMissing: false,
        targetMissing: false,
        clipMissing: false,
        flowColorTextureOnly: false
      })).toBe("inspector.motion.flow-color-texture-unsupported");

      // Auto-target flow-color skips texture UV when a preset UV exists, and warns when only texture UV exists
      const autoColorMap: FlowColorDataMappingMotion = {
        id: "map-color-auto",
        kind: "data-mapping",
        propertyKey: "temperature",
        property: "flow-color",
        colorRules: [{ operator: "gte", value: 80, color: "#ef4444" }]
      };
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "pipe",
        motions: [uvTex, uvPreset, autoColorMap]
      }).ok).toBe(true);
      expect(resolveNodeMotionFlowTarget(editor.getSnapshot().nodes.pipe, undefined, "flow-color")?.motion.id).toBe("uv-1");
      expect(isNodeMotionFlowColorTargetTextureOnly(editor.getSnapshot(), "pipe", autoColorMap)).toBe(false);

      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "pipe",
        motions: [uvTex, autoColorMap]
      }).ok).toBe(true);
      expect(isNodeMotionFlowMissing(editor.getSnapshot(), "pipe", autoColorMap)).toBe(false);
      expect(isNodeMotionFlowColorTargetTextureOnly(editor.getSnapshot(), "pipe", autoColorMap)).toBe(true);

      // Deleting the bound UV target reports flow-missing cleanly
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "pipe",
        motions: [speedMap, colorMap]
      }).ok).toBe(true);
      expect(isNodeMotionFlowMissing(editor.getSnapshot(), "pipe", speedMap)).toBe(true);
      expect(isNodeMotionFlowMissing(editor.getSnapshot(), "pipe", colorMap)).toBe(true);
    } finally {
      editor.dispose();
    }
  });

  it("handles edit-mode data preview edge cases: skips unusable readings, avoids phase thrash on overlapping UV channels, retains pre-projection flow-color overrides, and restores edit flow tracks after failed preview", async () => {
    const pipeGlb = createUvMeshBoxGlb("PipeBody", [3, 0.8, 0.8]);
    let telemetry = { flowRate: 50, temperature: 90 };
    let responseStatus = 500;
    const executor: DataRequestExecutor = async () => ({
      ok: responseStatus === 200,
      status: responseStatus,
      contentType: "application/json",
      body: responseStatus === 200
        ? JSON.stringify({ deviceId: "edge-pipe-01", ...telemetry })
        : JSON.stringify({ error: "offline" })
    } as DataResponseDescriptor);

    const editor = createEditor({ executor });
    const harness = createMotionRuntimeHarness(pipeGlb, "/edge-pipe.glb");
    try {
      expect(editor.dispatch({
        type: "import-glb",
        objectId: "pipe",
        name: "Pipe",
        asset: { id: "edge-pipe-glb", source: pipeGlb }
      }).ok).toBe(true);
      expect(editor.dispatch({ type: "select-node", nodeId: "pipe" }).ok).toBe(true);

      const connCmd = buildSaveDataConnectionCommand(editor.getSnapshot(), {
        id: "conn-edge",
        name: "Edge API",
        baseUrl: "https://edge.example.com",
        auth: { kind: "none" },
        headers: {},
        timeoutMs: 5000
      });
      expect(connCmd.ok && editor.dispatch(connCmd.command).ok).toBe(true);
      const queryCmd = buildSaveDataQueryCommand(editor.getSnapshot(), {
        id: "query-edge",
        connectionId: "conn-edge",
        name: "Edge Telemetry",
        method: "GET",
        readOnly: true,
        path: "/edge",
        headers: {},
        parameters: [],
        successCondition: null,
        mapping: {
          mode: "single",
          root: [],
          identity: { kind: "path", path: [{ kind: "key", key: "deviceId" }], valueType: "string" },
          displayName: null,
          properties: [
            { key: "flowRate", label: "Flow rate", type: "number", nullable: false, unit: "m3/h", source: [{ kind: "key", key: "flowRate" }], transform: { kind: "raw" }, range: null, allowed: null },
            { key: "temperature", label: "Temperature", type: "number", nullable: false, unit: "C", source: [{ kind: "key", key: "temperature" }], transform: { kind: "raw" }, range: null, allowed: null }
          ],
          observedAt: null,
          sourceQuality: null
        },
        updatePolicy: createDefaultDataQueryUpdatePolicy()
      });
      expect(queryCmd.ok && editor.dispatch(queryCmd.command).ok).toBe(true);
      const bindCmd = buildSaveDataObjectBindingCommand(editor.getSnapshot(), {
        objectNodeId: "pipe",
        queryId: "query-edge",
        deviceId: "edge-pipe-01",
        enabled: true,
        details: [{ key: "flowRate" }, { key: "temperature" }]
      });
      expect(bindCmd.ok && editor.dispatch(bindCmd.command).ok).toBe(true);

      const uv1: UvMotion = { ...createDefaultUvMotion("preset"), id: "uv-1", preset: "water", speed: 1, color: "#0ea5e9" };
      const uv2: UvMotion = { ...createDefaultUvMotion("preset"), id: "uv-2", preset: "arrows", speed: 1, color: "#22c55e" };
      const speed1: DataMappingMotion = {
        id: "map-speed-1",
        kind: "data-mapping",
        propertyKey: "flowRate",
        property: "flow-speed",
        flowMotionId: "uv-1",
        inputMin: 0,
        inputMax: 100,
        outputMin: 0,
        outputMax: 4
      };
      const speed2: DataMappingMotion = {
        id: "map-speed-2",
        kind: "data-mapping",
        propertyKey: "flowRate",
        property: "flow-speed",
        flowMotionId: "uv-2",
        inputMin: 0,
        inputMax: 100,
        outputMin: 0,
        outputMax: 4
      };
      const color2: FlowColorDataMappingMotion = {
        id: "map-color-2",
        kind: "data-mapping",
        propertyKey: "temperature",
        property: "flow-color",
        flowMotionId: "uv-2",
        colorRules: [{ operator: "gte", value: 80, color: "#ef4444" }]
      };
      const brokenColor: FlowColorDataMappingMotion = {
        id: "map-broken-color",
        kind: "data-mapping",
        propertyKey: "temperature",
        property: "flow-color",
        flowMotionId: "missing-uv",
        colorRules: [{ operator: "gte", value: 80, color: "#ef4444" }]
      };
      expect(editor.dispatch({
        type: "set-node-motions",
        nodeId: "pipe",
        motions: [uv1, uv2, speed1, speed2, color2, brokenColor]
      }).ok).toBe(true);

      // Pre-projection flow-color override (delivered while project() is still loading)
      // must NOT be dropped before project() settles!
      let resolveGate!: () => void;
      const loadGate = new Promise<void>((resolve) => { resolveGate = resolve; });
      const gatedFrames = new Map<number, FrameRequestCallback>();
      let gatedHandle = 0;
      const gatedRuntime = editor.mountRuntime({
        container: document.createElement("div"),
        resolver: new AssetResolverBridge(() => ({ uri: "/edge-pipe.glb" })),
        loader: {
          load: async () => {
            await loadGate;
            return (await new GLTFLoader().parseAsync(pipeGlb.buffer, "")).scene;
          }
        },
        rendererFactory: (container) => ({
          domElement: container.ownerDocument.createElement("canvas"),
          setSize() {}, render() {}, dispose() {}
        }),
        scheduleFrame: (cb) => { gatedFrames.set(++gatedHandle, cb); return gatedHandle; },
        cancelFrame: (id) => { gatedFrames.delete(id); }
      });
      const findGatedUvOverlays = () => {
        const overlays: Mesh[] = [];
        gatedRuntime.scene.traverse((obj) => {
          if ((obj as Mesh).isMesh && obj.userData.runtimeMotionEffect === "uv-motion") {
            overlays.push(obj as Mesh);
          }
        });
        return overlays;
      };
      responseStatus = 200;
      gatedRuntime.setPresentationMode?.(true);
      await editor.getDataService!().refreshPreview(); // arrives while #projectedSnapshot is still null!
      resolveGate();
      await gatedRuntime.project();
      const preProjOverlays = findGatedUvOverlays();
      expect(preProjOverlays).toHaveLength(1);
      const preProjMat = preProjOverlays[0]!.material as { uniforms: Record<string, { value: unknown }> };
      expect((preProjMat.uniforms.uColor!.value as Color).getHexString()).toBe("ef4444");
      gatedRuntime.setPresentationMode?.(false);

      const runtime = harness.mount(editor);
      await runtime.project();
      const findUvOverlays = () => {
        const overlays: Mesh[] = [];
        runtime.scene.traverse((obj) => {
          if ((obj as Mesh).isMesh && obj.userData.runtimeMotionEffect === "uv-motion") {
            overlays.push(obj as Mesh);
          }
        });
        return overlays;
      };

      // 1. Edit-mode data preview with failing/unusable readings (HTTP 500) must NOT mount overlays
      responseStatus = 500;
      await editor.getDataService!().startPreview();
      expect(findUvOverlays()).toHaveLength(0);

      // 2. Recover to usable readings: overlapping uv-1 & uv-2 resolve deterministically (last-wins uv-2)
      //    and repeated polls preserve phase without resetting to 0!
      responseStatus = 200;
      telemetry = { flowRate: 50, temperature: 90 }; // speed = 2.0, color = #ef4444
      await editor.getDataService!().refreshPreview();
      harness.frame(0);
      const overlays1 = findUvOverlays();
      expect(overlays1).toHaveLength(1);
      expect(overlays1[0]!.userData.preset).toBe("arrows");
      const mat1 = overlays1[0]!.material as { uniforms: Record<string, { value: unknown }> };
      expect((mat1.uniforms.uColor!.value as Color).getHexString()).toBe("ef4444");
      harness.frame(200); // dt = 0.2s at speed 2.0 -> phase = 0.4
      const phaseBeforePoll = mat1.uniforms.uPhase!.value as number;
      expect(phaseBeforePoll).toBeCloseTo(0.4, 4);

      // Second poll with overlapping mappings must NOT recreate overlay or reset phase to 0!
      await editor.getDataService!().refreshPreview();
      const overlays2 = findUvOverlays();
      expect(overlays2).toHaveLength(1);
      expect(overlays2[0]).toBe(overlays1[0]);
      expect(mat1.uniforms.uPhase!.value as number).toBeCloseTo(phaseBeforePoll, 4);

      // 3. Failed startNodeMotionPreview (index 5 = brokenColor -> flow-missing) must restore active edit flow track!
      expect(runtime.startNodeMotionPreview?.("pipe", 5)).toBe(false);
      expect(findUvOverlays()).toHaveLength(1);

      // 4. Failing reading in edit mode cleanly removes edit-mode overlay
      responseStatus = 500;
      await editor.getDataService!().refreshPreview();
      expect(findUvOverlays()).toHaveLength(0);

      editor.getDataService!().stopPreview();
    } finally {
      editor.dispose();
    }
  });
});

function createMotorAssemblyGlb(): Uint8Array<ArrayBuffer> {
  return encodeBinaryGlb(
    {
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0, 1, 2] }],
      nodes: [
        { name: "TopCover", translation: [0, 1, 0] },
        { name: "Rotor", translation: [0, 0, 0] },
        { name: "BottomCap", translation: [0, -1, 0] }
      ]
    },
    []
  );
}

function createMotorWithoutBottomCapGlb(): Uint8Array<ArrayBuffer> {
  return encodeBinaryGlb(
    {
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0, 1] }],
      nodes: [
        { name: "TopCover", translation: [0, 1, 0] },
        { name: "Rotor", translation: [0, 0, 0] }
      ]
    },
    []
  );
}

function createGlbParseLoader(glb: Uint8Array<ArrayBuffer>) {
  return {
    load: async () => (await new GLTFLoader().parseAsync(glb.buffer, "")).scene,
    analyze: async () => {
      const gltf = await new GLTFLoader().parseAsync(glb.buffer, "");
      const manifest = createGlbImportManifest({
        gltf,
        scene: gltf.scene,
        animations: gltf.animations
      });
      return { scene: gltf.scene, animations: gltf.animations, manifest, diagnostics: manifest.diagnostics };
    }
  };
}

function createAnimatedGlbRuntimeHarness(getGlb: () => Uint8Array<ArrayBuffer>) {
  const frames = new Map<number, FrameRequestCallback>();
  let handle = 0;
  let version = 0;
  let lastBytes: Uint8Array | null = null;
  return {
    frames,
    mount: (host: Editor) => host.mountRuntime({
      container: document.createElement("div"),
      resolver: new AssetResolverBridge((asset) => {
        const bytes = getGlb();
        if (bytes !== lastBytes) {
          lastBytes = bytes;
          version += 1;
        }
        return { uri: `/${asset.id}.glb?v=${version}`, metadata: { byteSize: bytes.byteLength, checksum: `v${version}` } };
      }),
      loader: {
        load: async () => (await new GLTFLoader().parseAsync(getGlb().buffer, "")).scene,
        analyze: async () => {
          const gltf = await new GLTFLoader().parseAsync(getGlb().buffer, "");
          const manifest = createGlbImportManifest({
            gltf,
            scene: gltf.scene,
            animations: gltf.animations
          });
          return { scene: gltf.scene, animations: gltf.animations, manifest, diagnostics: manifest.diagnostics };
        }
      },
      rendererFactory: (container) => ({
        domElement: container.ownerDocument.createElement("canvas"),
        setSize() {}, render() {}, dispose() {}
      }),
      scheduleFrame: (callback) => {
        frames.set(++handle, callback);
        return handle;
      },
      cancelFrame: (id) => { frames.delete(id); }
    }),
    frame: (time: number) => {
      expect(frames.size).toBe(1);
      const pending = [...frames.values()][0];
      frames.clear();
      pending(time);
    }
  };
}

function createAnimatedForkliftGlb(): Uint8Array<ArrayBuffer> {
  // Forklift with Fork (node 0), Mast (node 1), Chassis (node 2)
  // Clips:
  // 0: LiftForks (2s): Fork.translation [0,0,0] -> [0,2,0]
  // 1: TiltMast (1s): Mast.rotation identity -> 30° around X
  // 2: LowerForks (2s): Fork.translation [0,2,0] -> [0,0,0]
  // 3: LiftAndTilt (1s): Fork.translation [0,0,0] -> [0,2,0] AND Mast.rotation identity -> 30° around X
  const halfAngle = (30 * Math.PI / 180) / 2;
  const sinHalf = Math.sin(halfAngle);
  const cosHalf = Math.cos(halfAngle);

  const times2s = new Float32Array([0, 2]);
  const times1s = new Float32Array([0, 1]);
  const liftPos = new Float32Array([0, 0, 0, 0, 2, 0]);
  const lowerPos = new Float32Array([0, 2, 0, 0, 0, 0]);
  const tiltQuat = new Float32Array([0, 0, 0, 1, sinHalf, 0, 0, cosHalf]);

  return encodeBinaryGlb(
    {
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0, 1, 2] }],
      nodes: [
        { name: "Fork" },
        { name: "Mast" },
        { name: "Chassis" }
      ],
      animations: [
        {
          name: "LiftForks",
          channels: [{ sampler: 0, target: { node: 0, path: "translation" } }],
          samplers: [{ input: 0, interpolation: "LINEAR", output: 2 }]
        },
        {
          name: "TiltMast",
          channels: [{ sampler: 0, target: { node: 1, path: "rotation" } }],
          samplers: [{ input: 1, interpolation: "LINEAR", output: 4 }]
        },
        {
          name: "LowerForks",
          channels: [{ sampler: 0, target: { node: 0, path: "translation" } }],
          samplers: [{ input: 0, interpolation: "LINEAR", output: 3 }]
        },
        {
          name: "LiftAndTilt",
          channels: [
            { sampler: 0, target: { node: 0, path: "translation" } },
            { sampler: 1, target: { node: 1, path: "rotation" } }
          ],
          samplers: [
            { input: 1, interpolation: "LINEAR", output: 2 },
            { input: 1, interpolation: "LINEAR", output: 4 }
          ]
        }
      ],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 2, type: "SCALAR", min: [0], max: [2] },
        { bufferView: 1, componentType: 5126, count: 2, type: "SCALAR", min: [0], max: [1] },
        { bufferView: 2, componentType: 5126, count: 2, type: "VEC3", min: [0, 0, 0], max: [0, 2, 0] },
        { bufferView: 3, componentType: 5126, count: 2, type: "VEC3", min: [0, 0, 0], max: [0, 2, 0] },
        { bufferView: 4, componentType: 5126, count: 2, type: "VEC4" }
      ]
    },
    [times2s, times1s, liftPos, lowerPos, tiltQuat]
  );
}

function createForkliftWithoutLiftGlb(): Uint8Array<ArrayBuffer> {
  const times1s = new Float32Array([0, 1]);
  const drivePos = new Float32Array([0, 0, 0, 0, 0, 3]);
  return encodeBinaryGlb(
    {
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0, 1, 2] }],
      nodes: [
        { name: "Fork" },
        { name: "Mast" },
        { name: "Chassis" }
      ],
      animations: [
        {
          name: "Drive",
          channels: [{ sampler: 0, target: { node: 2, path: "translation" } }],
          samplers: [{ input: 0, interpolation: "LINEAR", output: 1 }]
        }
      ],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 2, type: "SCALAR", min: [0], max: [1] },
        { bufferView: 1, componentType: 5126, count: 2, type: "VEC3", min: [0, 0, 0], max: [0, 0, 3] }
      ]
    },
    [times1s, drivePos]
  );
}

function encodeBinaryGlb(gltf: Record<string, unknown>, views: readonly Float32Array[]): Uint8Array<ArrayBuffer> {
  const bufferViews: { buffer: number; byteOffset: number; byteLength: number }[] = [];
  let offset = 0;
  for (const view of views) {
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: view.byteLength });
    offset += view.byteLength;
  }
  const binPadded = Math.ceil(offset / 4) * 4;
  const binBuffer = new ArrayBuffer(binPadded);
  for (let i = 0; i < views.length; i += 1) {
    new Uint8Array(binBuffer, bufferViews[i]!.byteOffset, views[i]!.byteLength).set(
      new Uint8Array(views[i]!.buffer, views[i]!.byteOffset, views[i]!.byteLength)
    );
  }
  const fullGltf = { ...gltf, buffers: [{ byteLength: offset }], bufferViews };
  const jsonBytes = new TextEncoder().encode(JSON.stringify(fullGltf));
  const jsonPadded = Math.ceil(jsonBytes.byteLength / 4) * 4;
  const totalLength = 12 + 8 + jsonPadded + 8 + binPadded;
  const glb = new Uint8Array(new ArrayBuffer(totalLength));
  const dv = new DataView(glb.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, totalLength, true);
  dv.setUint32(12, jsonPadded, true);
  dv.setUint32(16, 0x4e4f534a, true);
  glb.set(jsonBytes, 20);
  for (let i = jsonBytes.byteLength; i < jsonPadded; i += 1) glb[20 + i] = 0x20;
  const binOffset = 20 + jsonPadded;
  dv.setUint32(binOffset, binPadded, true);
  dv.setUint32(binOffset + 4, 0x004e4942, true);
  glb.set(new Uint8Array(binBuffer), binOffset + 8);
  return glb;
}

function createMotionRuntimeHarness(glb: Uint8Array<ArrayBuffer>, uri: string) {
  const frames = new Map<number, FrameRequestCallback>();
  let handle = 0;
  return {
    frames,
    mount: (host: Editor, extraOptions: { interactions?: boolean | { camera?: boolean } } = {}) => host.mountRuntime({
      container: document.createElement("div"),
      resolver: new AssetResolverBridge(() => ({ uri })),
      loader: { load: async () => (await new GLTFLoader().parseAsync(glb.buffer, "")).scene },
      rendererFactory: (container) => ({
        domElement: container.ownerDocument.createElement("canvas"),
        setSize() {}, render() {}, dispose() {}
      }),
      ...extraOptions,
      scheduleFrame: (callback) => {
        frames.set(++handle, callback);
        return handle;
      },
      cancelFrame: (id) => { frames.delete(id); }
    }),
    frame: (time: number) => {
      expect(frames.size).toBe(1);
      const pending = [...frames.values()][0];
      frames.clear();
      pending(time);
    }
  };
}

function encodeGlb(gltf: object): Uint8Array<ArrayBuffer> {
  const json = JSON.stringify(gltf);
  const chunk = new TextEncoder().encode(json.padEnd(Math.ceil(json.length / 4) * 4));
  const bytes = new Uint8Array(20 + chunk.length);
  const header = new DataView(bytes.buffer);
  header.setUint32(0, 0x46546c67, true);
  header.setUint32(4, 2, true);
  header.setUint32(8, bytes.length, true);
  header.setUint32(12, chunk.length, true);
  header.setUint32(16, 0x4e4f534a, true);
  bytes.set(chunk, 20);
  return bytes;
}

function createMeshBoxGlb(name: string, size: readonly [number, number, number]): Uint8Array<ArrayBuffer> {
  const hx = size[0] / 2;
  const hy = size[1] / 2;
  const hz = size[2] / 2;
  const positions = new Float32Array([
    -hx, -hy, -hz,  hx, -hy, -hz,  hx,  hy, -hz, -hx,  hy, -hz,
    -hx, -hy,  hz,  hx, -hy,  hz,  hx,  hy,  hz, -hx,  hy,  hz
  ]);
  const indices = new Uint16Array([
    0, 2, 1, 0, 3, 2,
    4, 5, 6, 4, 6, 7,
    0, 1, 5, 0, 5, 4,
    2, 3, 7, 2, 7, 6,
    0, 4, 7, 0, 7, 3,
    1, 2, 6, 1, 6, 5
  ]);
  const binLength = positions.byteLength + indices.byteLength;
  const binPadded = Math.ceil(binLength / 4) * 4;
  const binBuffer = new ArrayBuffer(binPadded);
  new Uint8Array(binBuffer, 0, positions.byteLength).set(new Uint8Array(positions.buffer));
  new Uint8Array(binBuffer, positions.byteLength, indices.byteLength).set(new Uint8Array(indices.buffer));
  const gltf = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    meshes: [{ name: `${name}Mesh`, primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    buffers: [{ byteLength: binLength }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.byteLength, target: 34962 },
      { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength, target: 34963 }
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 8, type: "VEC3", min: [-hx, -hy, -hz], max: [hx, hy, hz] },
      { bufferView: 1, componentType: 5123, count: 36, type: "SCALAR", min: [0], max: [7] }
    ]
  };
  const jsonBytes = new TextEncoder().encode(JSON.stringify(gltf));
  const jsonPadded = Math.ceil(jsonBytes.byteLength / 4) * 4;
  const totalLength = 12 + 8 + jsonPadded + 8 + binPadded;
  const glb = new Uint8Array(new ArrayBuffer(totalLength));
  const dv = new DataView(glb.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, totalLength, true);
  dv.setUint32(12, jsonPadded, true);
  dv.setUint32(16, 0x4e4f534a, true);
  glb.set(jsonBytes, 20);
  for (let i = jsonBytes.byteLength; i < jsonPadded; i += 1) glb[20 + i] = 0x20;
  const binOffset = 20 + jsonPadded;
  dv.setUint32(binOffset, binPadded, true);
  dv.setUint32(binOffset + 4, 0x004e4942, true);
  glb.set(new Uint8Array(binBuffer), binOffset + 8);
  return glb;
}

function createUvMeshBoxGlb(name: string, size: readonly [number, number, number]): Uint8Array<ArrayBuffer> {
  const hx = size[0] / 2;
  const hy = size[1] / 2;
  const hz = size[2] / 2;
  const positions = new Float32Array([
    -hx, -hy, -hz,  hx, -hy, -hz,  hx,  hy, -hz, -hx,  hy, -hz,
    -hx, -hy,  hz,  hx, -hy,  hz,  hx,  hy,  hz, -hx,  hy,  hz
  ]);
  const uvs = new Float32Array([
    0, 0,  1, 0,  1, 1,  0, 1,
    0, 0,  1, 0,  1, 1,  0, 1
  ]);
  const indices = new Uint16Array([
    0, 2, 1, 0, 3, 2,
    4, 5, 6, 4, 6, 7,
    0, 1, 5, 0, 5, 4,
    2, 3, 7, 2, 7, 6,
    0, 4, 7, 0, 7, 3,
    1, 2, 6, 1, 6, 5
  ]);
  const binLength = positions.byteLength + uvs.byteLength + indices.byteLength;
  const binPadded = Math.ceil(binLength / 4) * 4;
  const binBuffer = new ArrayBuffer(binPadded);
  new Uint8Array(binBuffer, 0, positions.byteLength).set(new Uint8Array(positions.buffer));
  new Uint8Array(binBuffer, positions.byteLength, uvs.byteLength).set(new Uint8Array(uvs.buffer));
  new Uint8Array(binBuffer, positions.byteLength + uvs.byteLength, indices.byteLength).set(new Uint8Array(indices.buffer));
  const gltf = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    meshes: [{ name: `${name}Mesh`, primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2 }] }],
    buffers: [{ byteLength: binLength }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.byteLength, target: 34962 },
      { buffer: 0, byteOffset: positions.byteLength, byteLength: uvs.byteLength, target: 34962 },
      { buffer: 0, byteOffset: positions.byteLength + uvs.byteLength, byteLength: indices.byteLength, target: 34963 }
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 8, type: "VEC3", min: [-hx, -hy, -hz], max: [hx, hy, hz] },
      { bufferView: 1, componentType: 5126, count: 8, type: "VEC2", min: [0, 0], max: [1, 1] },
      { bufferView: 2, componentType: 5123, count: 36, type: "SCALAR", min: [0], max: [7] }
    ]
  };
  const jsonBytes = new TextEncoder().encode(JSON.stringify(gltf));
  const jsonPadded = Math.ceil(jsonBytes.byteLength / 4) * 4;
  const totalLength = 12 + 8 + jsonPadded + 8 + binPadded;
  const glb = new Uint8Array(new ArrayBuffer(totalLength));
  const dv = new DataView(glb.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, totalLength, true);
  dv.setUint32(12, jsonPadded, true);
  dv.setUint32(16, 0x4e4f534a, true);
  glb.set(jsonBytes, 20);
  for (let i = jsonBytes.byteLength; i < jsonPadded; i += 1) glb[20 + i] = 0x20;
  const binOffset = 20 + jsonPadded;
  dv.setUint32(binOffset, binPadded, true);
  dv.setUint32(binOffset + 4, 0x004e4942, true);
  glb.set(new Uint8Array(binBuffer), binOffset + 8);
  return glb;
}

function createUvPipeWithChildGlb(): Uint8Array<ArrayBuffer> {
  const hx = 1.5;
  const hy = 0.5;
  const hz = 0.5;
  const positions = new Float32Array([
    -hx, -hy, -hz,  hx, -hy, -hz,  hx,  hy, -hz, -hx,  hy, -hz,
    -hx, -hy,  hz,  hx, -hy,  hz,  hx,  hy,  hz, -hx,  hy,  hz
  ]);
  const uvs = new Float32Array([
    0, 0,  1, 0,  1, 1,  0, 1,
    0, 0,  1, 0,  1, 1,  0, 1
  ]);
  const indices = new Uint16Array([
    0, 2, 1, 0, 3, 2,
    4, 5, 6, 4, 6, 7,
    0, 1, 5, 0, 5, 4,
    2, 3, 7, 2, 7, 6,
    0, 4, 7, 0, 7, 3,
    1, 2, 6, 1, 6, 5
  ]);
  const binLength = positions.byteLength + uvs.byteLength + indices.byteLength;
  const binPadded = Math.ceil(binLength / 4) * 4;
  const binBuffer = new ArrayBuffer(binPadded);
  new Uint8Array(binBuffer, 0, positions.byteLength).set(new Uint8Array(positions.buffer));
  new Uint8Array(binBuffer, positions.byteLength, uvs.byteLength).set(new Uint8Array(uvs.buffer));
  new Uint8Array(binBuffer, positions.byteLength + uvs.byteLength, indices.byteLength).set(new Uint8Array(indices.buffer));
  const gltf = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [
      { name: "PipeRoot", children: [1] },
      { name: "PipeElbow", mesh: 0 }
    ],
    meshes: [{ name: "ElbowMesh", primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2 }] }],
    buffers: [{ byteLength: binLength }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.byteLength, target: 34962 },
      { buffer: 0, byteOffset: positions.byteLength, byteLength: uvs.byteLength, target: 34962 },
      { buffer: 0, byteOffset: positions.byteLength + uvs.byteLength, byteLength: indices.byteLength, target: 34963 }
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 8, type: "VEC3", min: [-hx, -hy, -hz], max: [hx, hy, hz] },
      { bufferView: 1, componentType: 5126, count: 8, type: "VEC2", min: [0, 0], max: [1, 1] },
      { bufferView: 2, componentType: 5123, count: 36, type: "SCALAR", min: [0], max: [7] }
    ]
  };
  const jsonBytes = new TextEncoder().encode(JSON.stringify(gltf));
  const jsonPadded = Math.ceil(jsonBytes.byteLength / 4) * 4;
  const totalLength = 12 + 8 + jsonPadded + 8 + binPadded;
  const glb = new Uint8Array(new ArrayBuffer(totalLength));
  const dv = new DataView(glb.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, totalLength, true);
  dv.setUint32(12, jsonPadded, true);
  dv.setUint32(16, 0x4e4f534a, true);
  glb.set(jsonBytes, 20);
  for (let i = jsonBytes.byteLength; i < jsonPadded; i += 1) glb[20 + i] = 0x20;
  const binOffset = 20 + jsonPadded;
  dv.setUint32(binOffset, binPadded, true);
  dv.setUint32(binOffset + 4, 0x004e4942, true);
  glb.set(new Uint8Array(binBuffer), binOffset + 8);
  return glb;
}
