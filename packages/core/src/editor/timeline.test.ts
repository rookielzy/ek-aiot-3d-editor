import {
  AnimationClip,
  BoxGeometry,
  ClampToEdgeWrapping,
  Color,
  Group,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  RepeatWrapping,
  ShaderMaterial,
  Texture,
  Vector3,
  VectorKeyframeTrack
} from "three";
import { describe, expect, it } from "vitest";
import {
  addOrUpdateTimelineKeyframeAtTime,
  addTimelineCameraTransitionAction,
  addTimelineNodeMotionAction,
  addTimelinePropertyTrack,
  addTimelinePropertyTrackWithDefaults,
  AssetResolverBridge,
  attachGlbImportManifestMetadata,
  buildDataConfigProblems,
  createDefaultSceneTimeline,
  createEditor,
  createGlbImportManifest,
  evaluateTimelineAtTime,
  getAvailableTimelinePropertiesForNode,
  getNodeAvailableMaterialSlots,
  getSceneTimelines,
  getTimelineActionNodeMotionCandidates,
  getTimelineActions,
  getTimelineCameraViewCandidates,
  getTimelineRulerTicks,
  getTimelineTrackNodeCandidates,
  moveTimelineActionStartTime,
  moveTimelineKeyframeTime,
  removeTimelineAction,
  removeTimelineKeyframe,
  resizeTimelineActionDuration,
  resolveTimelineNodeMotionAction,
  snapTimelineTime,
  updateTimelineActionDuration,
  updateTimelineActionStartTime,
  updateTimelineCameraActionEasing,
  updateTimelineDuration,
  updateTimelineKeyframeColor,
  updateTimelineKeyframeEasing,
  updateTimelineKeyframeOpacity,
  updateTimelineKeyframeTime,
  updateTimelineKeyframeVectorAxis,
  updateTimelineName,
  updateTimelineTrigger,
  type RendererLike,
  type SceneTimeline
} from "../index";

function createMultiNodeEditor(includePayloads = false) {
  const editor = createEditor();
  editor.dispatch({
    type: "import-glb",
    objectId: "door",
    name: "Door",
    asset: includePayloads
      ? { id: "door-asset", source: { bytes: new Uint8Array([1, 2, 3, 4]) } }
      : { id: "door-asset" }
  });
  editor.dispatch({
    type: "import-glb",
    objectId: "lamp",
    name: "Lamp",
    asset: includePayloads
      ? { id: "lamp-asset", source: { bytes: new Uint8Array([5, 6, 7, 8]) } }
      : { id: "lamp-asset" }
  });
  return editor;
}

describe("scene timelines and property keyframes", () => {
  it("supports adding, updating, deleting multi-node property tracks and keyframes with undo/redo and project round-trip", () => {
    const editor = createMultiNodeEditor(true);
    expect(getSceneTimelines(editor.getSnapshot())).toEqual([]);

    const timeline: SceneTimeline = {
      id: "tl-1",
      name: "Sequence 1",
      durationSeconds: 4,
      tracks: [
        {
          id: "tr-door-pos",
          kind: "property",
          nodeId: "door",
          property: "position",
          keyframes: [
            { id: "kf-2", timeSeconds: 2, value: [4, 2, -2], easing: "linear" },
            { id: "kf-1", timeSeconds: 0, value: [0, 0, 0], easing: "linear" }
          ]
        },
        {
          id: "tr-door-rot",
          kind: "property",
          nodeId: "door",
          property: "rotation",
          keyframes: [
            { id: "kf-r1", timeSeconds: 0, value: [0, 0, 0] },
            { id: "kf-r2", timeSeconds: 2, value: [0, 90, 0], easing: "ease-in-out" }
          ]
        },
        {
          id: "tr-door-scale",
          kind: "property",
          nodeId: "door",
          property: "scale",
          keyframes: [
            { id: "kf-s1", timeSeconds: 0, value: [1, 1, 1] },
            { id: "kf-s2", timeSeconds: 2, value: [2, 1.5, 0.5] }
          ]
        },
        {
          id: "tr-lamp-color",
          kind: "property",
          nodeId: "lamp",
          property: "color",
          keyframes: [
            { id: "kf-c1", timeSeconds: 0, value: "#000000" },
            { id: "kf-c2", timeSeconds: 2, value: "#ffffff" }
          ]
        },
        {
          id: "tr-lamp-opacity",
          kind: "property",
          nodeId: "lamp",
          property: "opacity",
          keyframes: [
            { id: "kf-o1", timeSeconds: 0, value: 1 },
            { id: "kf-o2", timeSeconds: 2, value: 0.2 }
          ]
        }
      ]
    };

    const created = editor.dispatch({ type: "set-timelines", timelines: [timeline] });
    expect(created.ok).toBe(true);
    const saved = getSceneTimelines(editor.getSnapshot());
    expect(saved).toHaveLength(1);
    // Keyframes are normalized in ascending time order.
    expect(saved[0]!.tracks[0]!.keyframes.map((kf) => kf.timeSeconds)).toEqual([0, 2]);

    // Update a keyframe value and delete another keyframe.
    const updatedTimeline: SceneTimeline = {
      ...saved[0]!,
      tracks: saved[0]!.tracks.map((track) => {
        if (track.id === "tr-door-pos" && track.property === "position") {
          return {
            ...track,
            keyframes: track.keyframes.map((kf) => kf.id === "kf-2" ? { ...kf, value: [10, 0, 0] as [number, number, number] } : kf)
          };
        }
        if (track.id === "tr-lamp-opacity" && track.property === "opacity") {
          return {
            ...track,
            keyframes: track.keyframes.filter((kf) => kf.id !== "kf-o2")
          };
        }
        return track;
      })
    };
    const updated = editor.dispatch({ type: "set-timelines", timelines: [updatedTimeline] });
    expect(updated.ok).toBe(true);
    expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks[0]!.keyframes[1]!.value).toEqual([10, 0, 0]);
    expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks[4]!.keyframes).toHaveLength(1);

    // Undo restores previous keyframes; redo re-applies update.
    expect(editor.undo().ok).toBe(true);
    expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks[0]!.keyframes[1]!.value).toEqual([4, 2, -2]);
    expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks[4]!.keyframes).toHaveLength(2);
    expect(editor.redo().ok).toBe(true);
    expect(getSceneTimelines(editor.getSnapshot())[0]!.tracks[0]!.keyframes[1]!.value).toEqual([10, 0, 0]);

    // Serialize/restore round-trip.
    const serialized = editor.serialize();
    const restored = createEditor({ snapshot: serialized });
    expect(getSceneTimelines(restored.getSnapshot())).toEqual(getSceneTimelines(editor.getSnapshot()));

    // Export/import .ek3d package round-trip.
    const exported = editor.exportProject();
    expect(exported.ok).toBe(true);
    const reopened = createEditor();
    const imported = reopened.importProject(exported.packageBytes!);
    expect(imported.ok).toBe(true);
    expect(getSceneTimelines(reopened.getSnapshot())).toEqual(getSceneTimelines(editor.getSnapshot()));

    editor.dispose();
    restored.dispose();
    reopened.dispose();
  });

  it("evaluates keyframe values deterministically at exact frames, between frames, and outside bounds", () => {
    const timeline: SceneTimeline = {
      id: "tl-eval",
      name: "Eval",
      durationSeconds: 4,
      tracks: [
        {
          id: "tr-pos",
          kind: "property",
          nodeId: "door",
          property: "position",
          keyframes: [
            { id: "p1", timeSeconds: 1, value: [0, 0, 0] },
            { id: "p2", timeSeconds: 3, value: [4, 2, -6], easing: "linear" }
          ]
        },
        {
          id: "tr-rot",
          kind: "property",
          nodeId: "door",
          property: "rotation",
          keyframes: [
            { id: "r1", timeSeconds: 1, value: [0, 0, 0] },
            { id: "r2", timeSeconds: 3, value: [0, 90, 0], easing: "ease-in" }
          ]
        },
        {
          id: "tr-scale",
          kind: "property",
          nodeId: "door",
          property: "scale",
          keyframes: [
            { id: "s1", timeSeconds: 1, value: [1, 1, 1] },
            { id: "s2", timeSeconds: 3, value: [3, 2, 1], easing: "linear" }
          ]
        },
        {
          id: "tr-color",
          kind: "property",
          nodeId: "lamp",
          property: "color",
          keyframes: [
            { id: "c1", timeSeconds: 1, value: "#000000" },
            { id: "c2", timeSeconds: 3, value: "#ffffff", easing: "linear" }
          ]
        },
        {
          id: "tr-opacity",
          kind: "property",
          nodeId: "lamp",
          property: "opacity",
          keyframes: [
            { id: "o1", timeSeconds: 1, value: 1 },
            { id: "o2", timeSeconds: 3, value: 0.2, easing: "linear" }
          ]
        }
      ]
    };

    // Before first keyframe holds first keyframe value.
    const before = evaluateTimelineAtTime(timeline, 0);
    expect(before.get("tr-pos")).toEqual({ nodeId: "door", property: "position", value: [0, 0, 0] });
    expect(before.get("tr-opacity")).toEqual({ nodeId: "lamp", property: "opacity", value: 1 });

    // Halfway between t=1 and t=3 => u = 0.5; cubic ease-in(0.5) = 0.125 => 11.25 deg.
    const mid = evaluateTimelineAtTime(timeline, 2);
    expect(mid.get("tr-pos")).toEqual({ nodeId: "door", property: "position", value: [2, 1, -3] });
    expect(mid.get("tr-rot")).toEqual({ nodeId: "door", property: "rotation", value: [0, 11.25, 0] });
    expect(mid.get("tr-scale")).toEqual({ nodeId: "door", property: "scale", value: [2, 1.5, 1] });
    expect(mid.get("tr-opacity")?.value).toBeCloseTo(0.6, 5);
    expect(mid.get("tr-color")?.value).toMatch(/^#[0-9a-f]{6}$/);
    expect(mid.get("tr-color")?.value).not.toBe("#000000");
    expect(mid.get("tr-color")?.value).not.toBe("#ffffff");

    // After last keyframe holds last keyframe value.
    const after = evaluateTimelineAtTime(timeline, 5);
    expect(after.get("tr-pos")).toEqual({ nodeId: "door", property: "position", value: [4, 2, -6] });
    expect(after.get("tr-rot")).toEqual({ nodeId: "door", property: "rotation", value: [0, 90, 0] });
    expect(after.get("tr-color")?.value).toBe("#ffffff");
    expect(after.get("tr-opacity")?.value).toBeCloseTo(0.2, 5);

    // Repeated evaluation at the same timestamp returns identical values.
    expect(evaluateTimelineAtTime(timeline, 2)).toEqual(mid);
  });

  it("rejects duplicate property tracks for the same node and duplicate timestamps, and reports missing targets as config problems", () => {
    const editor = createMultiNodeEditor();
    const dupTrack = editor.dispatch({
      type: "set-timelines",
      timelines: [{
        id: "tl-1",
        name: "T1",
        durationSeconds: 3,
        tracks: [
          { id: "tr-1", kind: "property", nodeId: "door", property: "position", keyframes: [] },
          { id: "tr-2", kind: "property", nodeId: "door", property: "position", keyframes: [] }
        ]
      }]
    });
    expect(dupTrack.ok).toBe(false);

    const dupTime = editor.dispatch({
      type: "set-timelines",
      timelines: [{
        id: "tl-1",
        name: "T1",
        durationSeconds: 3,
        tracks: [
          {
            id: "tr-1",
            kind: "property",
            nodeId: "door",
            property: "opacity",
            keyframes: [
              { id: "k1", timeSeconds: 1, value: 0.5 },
              { id: "k2", timeSeconds: 1, value: 0.8 }
            ]
          }
        ]
      }]
    });
    expect(dupTime.ok).toBe(false);

    // Valid timeline, then delete target node => timeline stays durable, config problem reported.
    expect(editor.dispatch({
      type: "set-timelines",
      timelines: [{
        id: "tl-1",
        name: "T1",
        durationSeconds: 3,
        tracks: [
          {
            id: "tr-1",
            kind: "property",
            nodeId: "door",
            property: "position",
            keyframes: [{ id: "k1", timeSeconds: 0, value: [0, 0, 0] }]
          }
        ]
      }]
    }).ok).toBe(true);
    expect(editor.dispatch({ type: "delete-nodes", nodeIds: ["door"] }).ok).toBe(true);
    expect(getSceneTimelines(editor.getSnapshot())).toHaveLength(1);
    const problems = buildDataConfigProblems(editor.getSnapshot());
    expect(problems.some((problem) => problem.code === "config-timeline-target-missing")).toBe(true);
    editor.dispose();
  });

  it("scrubs, plays, repeats seek deterministically, and restores edit state on stop across multiple nodes and all 5 properties", async () => {
    const editor = createMultiNodeEditor();
    const doorMesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: "#336699", opacity: 1, transparent: false }));
    const lampMesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: "#112233", opacity: 0.9, transparent: true }));
    const originalDoorMaterial = doorMesh.material;
    const originalLampMaterial = lampMesh.material;
    const frames = new Map<number, FrameRequestCallback>();
    let nextHandle = 1;
    const container = document.createElement("div");

    editor.dispatch({
      type: "set-node-transform",
      nodeId: "door",
      transform: { position: [1, 2, 3], rotation: [0, 0, 0], scale: [1, 1, 1] }
    });
    editor.dispatch({
      type: "set-timelines",
      timelines: [{
        id: "tl-1",
        name: "Main",
        durationSeconds: 2,
        tracks: [
          {
            id: "tr-door-pos",
            kind: "property",
            nodeId: "door",
            property: "position",
            keyframes: [
              { id: "p0", timeSeconds: 0, value: [1, 2, 3] },
              { id: "p1", timeSeconds: 2, value: [5, 6, 7] }
            ]
          },
          {
            id: "tr-door-rot",
            kind: "property",
            nodeId: "door",
            property: "rotation",
            keyframes: [
              { id: "r0", timeSeconds: 0, value: [0, 0, 0] },
              { id: "r1", timeSeconds: 2, value: [0, 90, 0] }
            ]
          },
          {
            id: "tr-door-scale",
            kind: "property",
            nodeId: "door",
            property: "scale",
            keyframes: [
              { id: "s0", timeSeconds: 0, value: [1, 1, 1] },
              { id: "s1", timeSeconds: 2, value: [3, 2, 1] }
            ]
          },
          {
            id: "tr-lamp-color",
            kind: "property",
            nodeId: "lamp",
            property: "color",
            keyframes: [
              { id: "c0", timeSeconds: 0, value: "#ff0000" },
              { id: "c1", timeSeconds: 2, value: "#0000ff" }
            ]
          },
          {
            id: "tr-lamp-opacity",
            kind: "property",
            nodeId: "lamp",
            property: "opacity",
            keyframes: [
              { id: "o0", timeSeconds: 0, value: 1 },
              { id: "o1", timeSeconds: 2, value: 0.2 }
            ]
          }
        ]
      }]
    });

    const runtime = editor.mountRuntime({
      container,
      resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
      loader: {
        load: async (asset) => {
          const group = new Group();
          group.add(asset.uri === "/door-asset.glb" ? doorMesh : lampMesh);
          return group;
        }
      },
      rendererFactory: (): RendererLike => ({
        domElement: document.createElement("canvas"),
        setSize() {},
        render() {},
        dispose() {}
      }),
      scheduleFrame: (cb) => {
        const id = nextHandle++;
        frames.set(id, cb);
        return id;
      },
      cancelFrame: (id) => {
        frames.delete(id);
      }
    });
    const flushFrame = (timeMs: number) => {
      const pending = [...frames.entries()];
      frames.clear();
      for (const [, cb] of pending) cb(timeMs);
    };

    await runtime.project();
    const doorObj = runtime.getNodeTarget("door")!;
    const lampObj = runtime.getNodeTarget("lamp")!;

    // Scrub to midpoint t=1.
    expect(runtime.seekTimelinePreview?.("tl-1", 1)).toBe(true);
    expect(runtime.getTimelinePreviewState?.()).toEqual({
      timelineId: "tl-1",
      timeSeconds: 1,
      durationSeconds: 2,
      playing: false
    });
    expect(doorObj.position.toArray()).toEqual([3, 4, 5]);
    expect(doorObj.rotation.y).toBeCloseTo(Math.PI / 4, 5);
    expect(doorObj.scale.toArray()).toEqual([2, 1.5, 1]);
    const midLampMat = lampMesh.material as MeshStandardMaterial;
    expect(midLampMat).not.toBe(originalLampMaterial);
    const expectedMidColor = new Color("#ff0000").lerp(new Color("#0000ff"), 0.5);
    expect(midLampMat.color.getHexString()).toBe(expectedMidColor.getHexString());
    expect(midLampMat.opacity).toBeCloseTo(0.6, 5);
    expect(midLampMat.transparent).toBe(true);

    // Direct node transform edit is locked while timeline preview is active.
    expect(editor.dispatch({ type: "set-node-transform", nodeId: "door", transform: { position: [9, 9, 9] } }).ok).toBe(false);

    // Repeated seeking to t=2, t=0, and back to t=1 yields identical values.
    expect(runtime.seekTimelinePreview?.("tl-1", 2)).toBe(true);
    expect(doorObj.position.toArray()).toEqual([5, 6, 7]);
    expect(doorObj.rotation.y).toBeCloseTo(Math.PI / 2, 5);
    expect(runtime.seekTimelinePreview?.("tl-1", 0)).toBe(true);
    expect(doorObj.position.toArray()).toEqual([1, 2, 3]);
    expect(runtime.seekTimelinePreview?.("tl-1", 1)).toBe(true);
    expect(doorObj.position.toArray()).toEqual([3, 4, 5]);
    expect(doorObj.rotation.y).toBeCloseTo(Math.PI / 4, 5);
    expect(doorObj.scale.toArray()).toEqual([2, 1.5, 1]);
    expect((lampMesh.material as MeshStandardMaterial).color.getHexString()).toBe(expectedMidColor.getHexString());
    expect((lampMesh.material as MeshStandardMaterial).opacity).toBeCloseTo(0.6, 5);

    // Playback advances via rAF and pause holds current frame.
    expect(runtime.startTimelinePreview?.("tl-1", 0)).toBe(true);
    flushFrame(1000);
    flushFrame(2000);
    expect(runtime.getTimelinePreviewState?.()?.timeSeconds).toBeCloseTo(1, 5);
    expect(doorObj.position.x).toBeCloseTo(3, 4);
    runtime.pauseTimelinePreview?.();
    expect(runtime.getTimelinePreviewState?.()?.playing).toBe(false);

    // Stop preview cleanly restores exact edit state (transform + authored materials) and unlocks edits.
    runtime.stopTimelinePreview?.();
    expect(runtime.getTimelinePreviewState?.()).toBeNull();
    expect(doorObj.position.toArray()).toEqual([1, 2, 3]);
    expect(doorObj.rotation.y).toBeCloseTo(0, 6);
    expect(doorObj.scale.toArray()).toEqual([1, 1, 1]);
    expect(doorMesh.material).toBe(originalDoorMaterial);
    expect(lampMesh.material).toBe(originalLampMaterial);
    expect(originalLampMaterial.color.getHexString()).toBe("112233");
    expect(originalLampMaterial.opacity).toBeCloseTo(0.9, 5);
    expect(editor.dispatch({ type: "set-node-transform", nodeId: "door", transform: { position: [2, 2, 2] } }).ok).toBe(true);

    editor.dispose();
  });

  it("enforces property control rules: real-time data mapping and data color win on conflicting channels while parallel channels keep animating", async () => {
    const editor = createMultiNodeEditor();
    const doorMesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: "#224466", opacity: 1, transparent: false }));
    const frames = new Map<number, FrameRequestCallback>();
    let nextHandle = 1;

    editor.dispatch({
      type: "set-node-motions",
      nodeId: "door",
      motions: [{
        id: "dm-rot",
        kind: "data-mapping",
        propertyKey: "valve",
        property: "rotation",
        axis: "y",
        inputMin: 0,
        inputMax: 100,
        outputMin: 0,
        outputMax: 90
      }, {
        id: "click-pos",
        kind: "one-way-translation",
        axis: "x",
        distance: 10,
        durationSeconds: 1,
        easing: "linear",
        trigger: { kind: "click" }
      }]
    });
    editor.dispatch({
      type: "set-timelines",
      timelines: [{
        id: "tl-ctrl",
        name: "Control",
        durationSeconds: 2,
        tracks: [
          {
            id: "tr-rot",
            kind: "property",
            nodeId: "door",
            property: "rotation",
            keyframes: [
              { id: "r0", timeSeconds: 0, value: [0, 0, 0] },
              { id: "r1", timeSeconds: 2, value: [0, 180, 0] }
            ]
          },
          {
            id: "tr-pos",
            kind: "property",
            nodeId: "door",
            property: "position",
            keyframes: [
              { id: "p0", timeSeconds: 0, value: [0, 0, 0] },
              { id: "p1", timeSeconds: 2, value: [4, 0, 0] }
            ]
          },
          {
            id: "tr-color",
            kind: "property",
            nodeId: "door",
            property: "color",
            keyframes: [
              { id: "c0", timeSeconds: 0, value: "#00ff00" },
              { id: "c1", timeSeconds: 2, value: "#0000ff" }
            ]
          },
          {
            id: "tr-opacity",
            kind: "property",
            nodeId: "door",
            property: "opacity",
            keyframes: [
              { id: "o0", timeSeconds: 0, value: 1 },
              { id: "o1", timeSeconds: 2, value: 0.3 }
            ]
          }
        ]
      }]
    });

    const runtime = editor.mountRuntime({
      container: document.createElement("div"),
      resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
      loader: {
        load: async (asset) => {
          const group = new Group();
          group.add(
            asset.uri === "/door-asset.glb"
              ? doorMesh
              : new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial())
          );
          return group;
        }
      },
      rendererFactory: (): RendererLike => ({
        domElement: document.createElement("canvas"),
        setSize() {},
        render() {},
        dispose() {}
      }),
      scheduleFrame: (cb) => {
        const id = nextHandle++;
        frames.set(id, cb);
        return id;
      },
      cancelFrame: (id) => {
        frames.delete(id);
      }
    });
    const flushFrame = (timeMs: number) => {
      const pending = [...frames.entries()];
      frames.clear();
      for (const [, cb] of pending) cb(timeMs);
    };

    await runtime.project();
    const doorObj = runtime.getNodeTarget("door")!;

    // Apply live data mapping (rotation=45deg).
    runtime.setDataMotionMappings?.([{
      nodeId: "door",
      property: "rotation",
      axis: "y",
      value: 45
    }]);

    // Scrub timeline to t=1: rotation stays at 45deg (data mapping wins),
    // while position (2), color, and opacity (0.65) are driven by the timeline!
    expect(runtime.seekTimelinePreview?.("tl-ctrl", 1)).toBe(true);
    expect(doorObj.rotation.y).toBeCloseTo(Math.PI / 4, 5);
    expect(doorObj.position.x).toBeCloseTo(2, 5);
    expect((doorMesh.material as MeshStandardMaterial).color.getHexString()).toBe("00bcbc");
    expect((doorMesh.material as MeshStandardMaterial).opacity).toBeCloseTo(0.65, 5);

    runtime.stopTimelinePreview?.();
    expect(doorObj.position.x).toBeCloseTo(0, 5);
    expect(doorObj.rotation.y).toBeCloseTo(Math.PI / 4, 5);

    // Presentation mode: trigger timeline, then trigger click position motion mid-way => handoff on position while opacity continues!
    runtime.setPresentationMode?.(true);
    runtime.setDataMotionMappings?.([{
      nodeId: "door",
      property: "rotation",
      axis: "y",
      value: 45
    }]);
    expect(runtime.triggerPresentationTimeline?.("tl-ctrl")).toBe(true);
    flushFrame(1000);
    flushFrame(2000); // t=1s => position x=2, opacity=0.65, rotation still 45deg
    expect(doorObj.position.x).toBeCloseTo(2, 4);
    expect(doorObj.rotation.y).toBeCloseTo(Math.PI / 4, 5);
    expect((doorMesh.material as MeshStandardMaterial).opacity).toBeCloseTo(0.65, 4);

    // Trigger node's click translation motion on position channel: takes over from x=2 toward x=10!
    expect(runtime.triggerPresentationNode?.("door", "click-pos")).toBe(true);
    flushFrame(2000);
    flushFrame(2500); // 0.5s into 1s linear translation from 2 -> 10 => x=6, while timeline opacity reaches t=1.5s => 0.475!
    expect(doorObj.position.x).toBeCloseTo(6, 3);
    expect((doorMesh.material as MeshStandardMaterial).opacity).toBeCloseTo(0.475, 3);

    runtime.setPresentationMode?.(false);
    expect(doorObj.position.x).toBeCloseTo(0, 5);
    expect((doorMesh.material as MeshStandardMaterial).opacity).toBeCloseTo(1, 5);

    editor.dispose();
  });

  it("provides pure timeline inspector helpers for multi-node track and keyframe authoring", () => {
    const editor = createMultiNodeEditor();
    const candidates = getTimelineTrackNodeCandidates(editor.getSnapshot());
    expect(candidates.map((c) => c.id)).toEqual(["door", "lamp"]);

    const initial = createDefaultSceneTimeline([]);
    let timelines: SceneTimeline[] = [initial];
    const addedPos = addTimelinePropertyTrack(timelines, initial.id, editor.getSnapshot(), "door", "position")!;
    timelines = addedPos.timelines;
    expect(getAvailableTimelinePropertiesForNode(editor.getSnapshot(), timelines[0]!, "door")).not.toContain("position");

    const addedColor = addTimelinePropertyTrack(timelines, initial.id, editor.getSnapshot(), "lamp", "color")!;
    timelines = addedColor.timelines;
    const addedOpacity = addTimelinePropertyTrack(timelines, initial.id, editor.getSnapshot(), "lamp", "opacity")!;
    timelines = addedOpacity.timelines;

    const kf0 = addOrUpdateTimelineKeyframeAtTime(timelines, initial.id, addedPos.trackId, 0, editor.getSnapshot())!;
    timelines = kf0.timelines;
    const kf1 = addOrUpdateTimelineKeyframeAtTime(timelines, initial.id, addedPos.trackId, 2, editor.getSnapshot())!;
    timelines = kf1.timelines;

    timelines = updateTimelineKeyframeVectorAxis(timelines, initial.id, addedPos.trackId, kf1.keyframeId, 0, "5")!;
    timelines = updateTimelineKeyframeEasing(timelines, initial.id, addedPos.trackId, kf1.keyframeId, "ease-out")!;
    expect(updateTimelineKeyframeTime(timelines, initial.id, addedPos.trackId, kf1.keyframeId, "0")).toBeNull();
    timelines = updateTimelineKeyframeTime(timelines, initial.id, addedPos.trackId, kf1.keyframeId, "6")!;
    expect(timelines[0]!.durationSeconds).toBe(6);

    const kfc = addOrUpdateTimelineKeyframeAtTime(timelines, initial.id, addedColor.trackId, 1, editor.getSnapshot())!;
    timelines = updateTimelineKeyframeColor(kfc.timelines, initial.id, addedColor.trackId, kfc.keyframeId, "#00ff88")!;
    expect(updateTimelineKeyframeColor(timelines, initial.id, addedColor.trackId, kfc.keyframeId, "invalid")).toBeNull();

    const kfo = addOrUpdateTimelineKeyframeAtTime(timelines, initial.id, addedOpacity.trackId, 1, editor.getSnapshot())!;
    timelines = updateTimelineKeyframeOpacity(kfo.timelines, initial.id, addedOpacity.trackId, kfo.keyframeId, "0.4")!;
    expect(updateTimelineKeyframeOpacity(timelines, initial.id, addedOpacity.trackId, kfo.keyframeId, "2")).toBeNull();

    timelines = updateTimelineDuration(timelines, initial.id, "8")!;
    expect(timelines[0]!.durationSeconds).toBe(8);
    expect(updateTimelineDuration(timelines, initial.id, "0")).toBeNull();

    timelines = removeTimelineKeyframe(timelines, initial.id, addedPos.trackId, kf0.keyframeId);
    expect(timelines[0]!.tracks[0]!.keyframes).toHaveLength(1);

    expect(editor.dispatch({ type: "set-timelines", timelines }).ok).toBe(true);
    editor.dispose();
  });

  it("preserves true edit base when data mappings arrive mid-scrub and hands off cleanly from finished held timelines and to explode motions", async () => {
    const editor = createMultiNodeEditor();
    const doorMesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: "#335577" }));
    const lampMesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: "#775533" }));
    const frames = new Map<number, FrameRequestCallback>();
    let nextHandle = 1;

    editor.dispatch({
      type: "set-node-transform",
      nodeId: "door",
      transform: { position: [1, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }
    });
    editor.dispatch({
      type: "set-node-motions",
      nodeId: "door",
      motions: [{
        id: "scale-up",
        kind: "scale",
        fromScale: 0.5,
        toScale: 4,
        origin: "center",
        durationSeconds: 1,
        easing: "linear",
        trigger: { kind: "click" }
      }, {
        id: "explode-lamp",
        kind: "explode",
        action: "explode",
        parts: [{ nodeId: "lamp", direction: [0, 1, 0], distance: 10 }],
        durationSeconds: 1,
        staggerSeconds: 0,
        easing: "linear",
        trigger: { kind: "click" }
      }]
    });
    editor.dispatch({
      type: "set-timelines",
      timelines: [{
        id: "tl-handoff",
        name: "Handoff",
        durationSeconds: 1,
        tracks: [
          {
            id: "tr-door-pos",
            kind: "property",
            nodeId: "door",
            property: "position",
            keyframes: [
              { id: "p0", timeSeconds: 0, value: [1, 0, 0] },
              { id: "p1", timeSeconds: 1, value: [9, 0, 0] }
            ]
          },
          {
            id: "tr-door-scale",
            kind: "property",
            nodeId: "door",
            property: "scale",
            keyframes: [
              { id: "s0", timeSeconds: 0, value: [1, 1, 1] },
              { id: "s1", timeSeconds: 1, value: [2, 2, 2] }
            ]
          },
          {
            id: "tr-lamp-pos",
            kind: "property",
            nodeId: "lamp",
            property: "position",
            keyframes: [
              { id: "lp0", timeSeconds: 0, value: [0, 0, 0] },
              { id: "lp1", timeSeconds: 1, value: [5, 0, 0] }
            ]
          }
        ]
      }]
    });

    const runtime = editor.mountRuntime({
      container: document.createElement("div"),
      resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
      loader: {
        load: async (asset) => {
          const group = new Group();
          group.add(asset.uri === "/door-asset.glb" ? doorMesh : lampMesh);
          return group;
        }
      },
      rendererFactory: (): RendererLike => ({
        domElement: document.createElement("canvas"),
        setSize() {},
        render() {},
        dispose() {}
      }),
      scheduleFrame: (cb) => {
        const id = nextHandle++;
        frames.set(id, cb);
        return id;
      },
      cancelFrame: (id) => {
        frames.delete(id);
      }
    });
    const flushFrame = (timeMs: number) => {
      const pending = [...frames.entries()];
      frames.clear();
      for (const [, cb] of pending) cb(timeMs);
    };

    await runtime.project();
    const doorObj = runtime.getNodeTarget("door")!;
    const lampObj = runtime.getNodeTarget("lamp")!;

    // 1. Scrub first (door moves from base x=1 to scrubbed x=5), THEN a live data mapping arrives on rotation.
    expect(runtime.seekTimelinePreview?.("tl-handoff", 0.5)).toBe(true);
    expect(doorObj.position.x).toBeCloseTo(5, 4);
    runtime.setDataMotionMappings?.([{
      nodeId: "door",
      property: "rotation",
      axis: "y",
      value: 30
    }]);
    runtime.stopTimelinePreview?.();
    runtime.setDataMotionMappings?.([]);
    // Must restore true authored base position x=1 (not scrubbed x=5)!
    expect(doorObj.position.x).toBeCloseTo(1, 5);
    expect(doorObj.rotation.y).toBeCloseTo(0, 5);

    // 2. Presentation mode: let once+hold timeline finish at t=1 (scale=2, lamp x=5).
    runtime.setPresentationMode?.(true);
    expect(runtime.triggerPresentationTimeline?.("tl-handoff")).toBe(true);
    flushFrame(0);
    flushFrame(1000);
    expect(doorObj.scale.x).toBeCloseTo(2, 4);

    // Trigger scale-up (fromScale=0.5 -> toScale=4) AFTER timeline finished holding:
    // Handoff must continue from held scale 2 -> 4 (midpoint 3), NOT snap to 0.5!
    expect(runtime.triggerPresentationNode?.("door", "scale-up")).toBe(true);
    flushFrame(1000);
    flushFrame(1500);
    expect(doorObj.scale.x).toBeCloseTo(3, 3);

    // 3. Restart timeline, then trigger explode-lamp mid-flight: explode must win lamp's position!
    expect(runtime.triggerPresentationTimeline?.("tl-handoff")).toBe(true);
    flushFrame(2000);
    flushFrame(2200); // t=0.2s => door scale=1.2, lamp x=1
    expect(runtime.triggerPresentationNode?.("door", "explode-lamp")).toBe(true);
    flushFrame(2200);
    flushFrame(2700); // 0.5s into 1s linear explode (+Y*10 scaled by door's 1.2 => +12*0.5 = 6); timeline does not overwrite!
    expect(lampObj.position.y).toBeCloseTo(6, 3);
    expect(lampObj.position.x).toBeCloseTo(0.5, 3);

    runtime.setPresentationMode?.(false);
    expect(doorObj.position.x).toBeCloseTo(1, 5);
    expect(doorObj.scale.x).toBeCloseTo(1, 5);
    expect(lampObj.position.y).toBeCloseTo(0, 5);
    editor.dispose();
  });
});

describe("timeline action sequencing", () => {
  it("schedules node motions, GLB clips, and camera transitions on a timeline with undo/redo, round-trip, validation, and diagnostics", () => {
    const editor = createMultiNodeEditor(true);
    editor.dispatch({
      type: "import-glb",
      objectId: "conveyor",
      name: "Conveyor",
      asset: { id: "conveyor-asset", source: { bytes: new Uint8Array([9, 10, 11, 12]) } }
    });
    editor.dispatch({
      type: "import-glb",
      objectId: "forklift",
      name: "Forklift",
      asset: {
        id: "forklift-asset",
        source: { bytes: new Uint8Array([13, 14, 15, 16]) },
        metadata: {
          glbImport: {
            version: 1,
            nodes: [],
            meshes: [],
            materials: [],
            animations: [{ id: "anim-0", index: 0, name: "Lift", durationSeconds: 2 }]
          }
        }
      }
    });
    expect(editor.dispatch({
      type: "create-camera-view",
      view: {
        id: "cam-workstation",
        name: "Workstation",
        projection: { kind: "perspective", fov: 45 },
        position: [6, 4, 6],
        target: [0, 1, 0],
        near: 0.1,
        far: 100
      }
    }).ok).toBe(true);
    editor.dispatch({
      type: "set-node-motions",
      nodeId: "door",
      motions: [
        {
          id: "door-open",
          kind: "fixed-rotation",
          axis: "y",
          degrees: 90,
          durationSeconds: 1,
          easing: "linear"
        },
        {
          id: "door-map",
          kind: "data-mapping",
          propertyKey: "angle",
          property: "rotation",
          axis: "y",
          inputMin: 0,
          inputMax: 100,
          outputMin: 0,
          outputMax: 90
        }
      ]
    });
    editor.dispatch({
      type: "set-node-motion",
      nodeId: "conveyor",
      motion: {
        id: "conveyor-flow",
        kind: "flow-indicator",
        shape: "linear-plane",
        axis: "x",
        direction: "forward",
        color: "#22c55e",
        speed: 1.5
      }
    });
    editor.dispatch({
      type: "set-node-motion",
      nodeId: "forklift",
      motion: {
        id: "forklift-lift",
        kind: "glb-clip",
        clipName: "Lift",
        clipIndex: 0,
        speed: 1
      }
    });

    const timeline: SceneTimeline = {
      id: "tl-demo",
      name: "Workstation Demo",
      durationSeconds: 4,
      trigger: { kind: "scene-load" },
      tracks: [
        {
          id: "tr-lamp-opacity",
          kind: "property",
          nodeId: "lamp",
          property: "opacity",
          keyframes: [
            { id: "o0", timeSeconds: 0, value: 1 },
            { id: "o1", timeSeconds: 2, value: 0.5 }
          ]
        }
      ],
      actions: [
        {
          id: "act-cam",
          kind: "camera-transition",
          cameraViewId: "cam-workstation",
          startTimeSeconds: 0,
          durationSeconds: 1,
          easing: "ease-in-out"
        },
        {
          id: "act-door",
          kind: "node-motion",
          nodeId: "door",
          motionId: "door-open",
          startTimeSeconds: 1
        },
        {
          id: "act-conveyor",
          kind: "node-motion",
          nodeId: "conveyor",
          motionId: "conveyor-flow",
          startTimeSeconds: 2,
          durationSeconds: 2
        },
        {
          id: "act-forklift",
          kind: "node-motion",
          nodeId: "forklift",
          motionIndex: 0,
          startTimeSeconds: 1.5
        }
      ]
    };

    const setResult = editor.dispatch({ type: "set-timelines", timelines: [timeline] });
    expect(setResult.ok).toBe(true);
    expect(getSceneTimelines(editor.getSnapshot())[0]!.actions).toHaveLength(4);

    // Reject scheduling a non-triggerable data-mapping motion.
    const badMappingResult = editor.dispatch({
      type: "set-timelines",
      timelines: [{
        ...timeline,
        actions: [
          ...timeline.actions!,
          { id: "act-bad-map", kind: "node-motion", nodeId: "door", motionId: "door-map", startTimeSeconds: 0 }
        ]
      }]
    });
    expect(badMappingResult.ok).toBe(false);

    // Reject scheduling a nonexistent camera view.
    const badCamResult = editor.dispatch({
      type: "set-timelines",
      timelines: [{
        ...timeline,
        actions: [
          ...timeline.actions!,
          { id: "act-bad-cam", kind: "camera-transition", cameraViewId: "cam-missing", startTimeSeconds: 0, durationSeconds: 1, easing: "linear" }
        ]
      }]
    });
    expect(badCamResult.ok).toBe(false);

    // Undo / redo
    expect(editor.undo().ok).toBe(true);
    expect(getSceneTimelines(editor.getSnapshot())).toHaveLength(0);
    expect(editor.redo().ok).toBe(true);
    expect(getSceneTimelines(editor.getSnapshot())[0]!.actions).toHaveLength(4);

    // Export / import round-trip preserves actions and references
    const exported = editor.exportProject();
    expect(exported.ok).toBe(true);
    const reopened = createEditor();
    expect(reopened.importProject(exported.packageBytes!).ok).toBe(true);
    expect(getSceneTimelines(reopened.getSnapshot())).toEqual(getSceneTimelines(editor.getSnapshot()));

    // Remove the referenced motion and camera view -> config is preserved and diagnostics flag broken refs
    reopened.dispatch({ type: "set-node-motion", nodeId: "conveyor", motion: null });
    reopened.dispatch({ type: "delete-camera-view", viewId: "cam-workstation" });
    const problems = buildDataConfigProblems(reopened.getSnapshot());
    expect(problems.some((problem) => problem.code === "config-timeline-action-missing")).toBe(true);
    expect(problems.some((problem) => problem.code === "config-timeline-camera-missing")).toBe(true);
    // Preserved action config still allows unrelated timeline edits without blocking
    const repaired = reopened.dispatch({
      type: "set-timelines",
      timelines: [{
        ...getSceneTimelines(reopened.getSnapshot())[0]!,
        durationSeconds: 5
      }]
    });
    expect(repaired.ok).toBe(true);
    expect(getSceneTimelines(reopened.getSnapshot())[0]!.durationSeconds).toBe(5);

    reopened.dispose();
    editor.dispose();
  });

  it("provides pure inspector helpers for scheduling, re-timing, triggering, and removing timeline actions", () => {
    const editor = createMultiNodeEditor();
    editor.dispatch({
      type: "create-camera-view",
      view: {
        id: "cam-1",
        name: "Entry View",
        projection: { kind: "perspective", fov: 45 },
        position: [5, 3, 5],
        target: [0, 0, 0],
        near: 0.1,
        far: 100
      }
    });
    editor.dispatch({
      type: "set-node-motions",
      nodeId: "door",
      motions: [
        { id: "open-door", kind: "fixed-rotation", axis: "y", degrees: 90, durationSeconds: 1, easing: "linear" },
        { kind: "data-mapping", propertyKey: "deg", property: "rotation", axis: "y", inputMin: 0, inputMax: 1, outputMin: 0, outputMax: 90 }
      ]
    });
    editor.dispatch({
      type: "set-node-motion",
      nodeId: "lamp",
      motion: { kind: "material-transition", property: "color", color: "#22c55e", durationSeconds: 1, easing: "linear" }
    });

    const snapshot = editor.getSnapshot();
    const motionCandidates = getTimelineActionNodeMotionCandidates(snapshot);
    expect(motionCandidates).toHaveLength(2);
    expect(motionCandidates[0]).toMatchObject({ nodeId: "door", motionId: "open-door", motionIndex: 0, motionKind: "fixed-rotation" });
    expect(motionCandidates[1]).toMatchObject({ nodeId: "lamp", motionIndex: 0, motionKind: "material-transition" });

    const cameraCandidates = getTimelineCameraViewCandidates(snapshot);
    expect(cameraCandidates).toEqual([{ id: "cam-1", name: "Entry View" }]);

    let timelines: SceneTimeline[] = [createDefaultSceneTimeline([], { durationSeconds: 2 })];
    const tlId = timelines[0]!.id;

    const addedCam = addTimelineCameraTransitionAction(timelines, tlId, snapshot, "cam-1", 0);
    expect(addedCam).not.toBeNull();
    timelines = addedCam!.timelines;

    const addedDoor = addTimelineNodeMotionAction(timelines, tlId, snapshot, "door", "open-door", 1);
    expect(addedDoor).not.toBeNull();
    timelines = addedDoor!.timelines;
    expect(timelines[0]!.actions![1]).toMatchObject({ nodeId: "door", motionId: "open-door", startTimeSeconds: 1 });

    // Adding an action without motion.id stores motionIndex
    const addedLamp = addTimelineNodeMotionAction(timelines, tlId, snapshot, "lamp", 0, 2.5);
    expect(addedLamp).not.toBeNull();
    timelines = addedLamp!.timelines;
    expect(timelines[0]!.actions![2]).toMatchObject({ nodeId: "lamp", motionIndex: 0, startTimeSeconds: 2.5 });
    // Auto-extended timeline duration to cover action end (2.5 + 1 = 3.5)
    expect(timelines[0]!.durationSeconds).toBe(3.5);

    // Update start time, duration, easing, and trigger
    timelines = updateTimelineActionStartTime(timelines, tlId, addedDoor!.actionId, "1.5", snapshot)!;
    expect(timelines[0]!.actions![1]!.startTimeSeconds).toBe(1.5);
    expect(updateTimelineActionStartTime(timelines, tlId, addedDoor!.actionId, "-1", snapshot)).toBeNull();

    timelines = updateTimelineActionDuration(timelines, tlId, addedCam!.actionId, "1.2")!;
    expect(timelines[0]!.actions![0]!.durationSeconds).toBe(1.2);
    expect(updateTimelineActionDuration(timelines, tlId, addedCam!.actionId, "")).toBeNull();

    timelines = updateTimelineActionDuration(timelines, tlId, addedDoor!.actionId, "2")!;
    expect(timelines[0]!.actions![1]!.durationSeconds).toBe(2);
    // Clearing optional duration on node-motion action is allowed
    timelines = updateTimelineActionDuration(timelines, tlId, addedDoor!.actionId, "")!;
    expect(timelines[0]!.actions![1]!.durationSeconds).toBeUndefined();

    timelines = updateTimelineCameraActionEasing(timelines, tlId, addedCam!.actionId, "ease-out")!;
    expect(timelines[0]!.actions![0]!.kind === "camera-transition" && timelines[0]!.actions![0]!.easing).toBe("ease-out");

    timelines = updateTimelineTrigger(timelines, tlId, { kind: "click", targetNodeId: "door" })!;
    expect(timelines[0]!.trigger).toEqual({ kind: "click", targetNodeId: "door" });
    timelines = updateTimelineTrigger(timelines, tlId, undefined)!;
    expect(timelines[0]!.trigger).toBeUndefined();

    timelines = removeTimelineAction(timelines, tlId, addedLamp!.actionId);
    expect(timelines[0]!.actions).toHaveLength(2);
    expect(editor.dispatch({ type: "set-timelines", timelines }).ok).toBe(true);
    editor.dispose();
  });

  it("plays and scrubs 'camera transition -> door open -> conveyor flow' sequentially and triggers in presentation mode", async () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "door", name: "Door", asset: { id: "door-asset" } });
    editor.dispatch({ type: "import-glb", objectId: "conveyor", name: "Conveyor", asset: { id: "conveyor-asset" } });
    editor.dispatch({
      type: "create-camera-view",
      view: {
        id: "cam-workstation",
        name: "Workstation",
        projection: { kind: "perspective", fov: 40 },
        position: [10, 6, 10],
        target: [2, 1, 0],
        near: 0.1,
        far: 200
      }
    });
    editor.dispatch({
      type: "set-node-motion",
      nodeId: "door",
      motion: {
        id: "door-open",
        kind: "fixed-rotation",
        axis: "y",
        degrees: 90,
        durationSeconds: 1,
        easing: "linear"
      }
    });
    editor.dispatch({
      type: "set-node-motion",
      nodeId: "conveyor",
      motion: {
        id: "conveyor-flow",
        kind: "flow-indicator",
        shape: "linear-plane",
        axis: "x",
        direction: "forward",
        color: "#22c55e",
        speed: 2,
        trigger: { kind: "click" }
      }
    });
    expect(editor.dispatch({
      type: "set-timelines",
      timelines: [{
        id: "tl-sequence",
        name: "Workstation Sequence",
        durationSeconds: 3,
        trigger: { kind: "scene-load" },
        tracks: [],
        actions: [
          {
            id: "act-cam",
            kind: "camera-transition",
            cameraViewId: "cam-workstation",
            startTimeSeconds: 0,
            durationSeconds: 1,
            easing: "linear"
          },
          {
            id: "act-door",
            kind: "node-motion",
            nodeId: "door",
            motionId: "door-open",
            startTimeSeconds: 1
          },
          {
            id: "act-conveyor",
            kind: "node-motion",
            nodeId: "conveyor",
            motionId: "conveyor-flow",
            startTimeSeconds: 2
          }
        ]
      }]
    }).ok).toBe(true);

    const doorMesh = new Mesh(new BoxGeometry(1, 2, 0.2), new MeshStandardMaterial({ color: "#cccccc" }));
    const conveyorMesh = new Mesh(new BoxGeometry(4, 0.4, 1), new MeshStandardMaterial({ color: "#475569" }));
    const frames = new Map<number, FrameRequestCallback>();
    let nextHandle = 1;
    const runtime = editor.mountRuntime({
      container: document.createElement("div"),
      resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
      loader: {
        load: async (asset) => {
          const group = new Group();
          group.add(asset.uri === "/door-asset.glb" ? doorMesh : conveyorMesh);
          return group;
        }
      },
      rendererFactory: (): RendererLike => ({
        domElement: document.createElement("canvas"),
        setSize() {},
        render() {},
        dispose() {}
      }),
      scheduleFrame: (cb) => {
        const id = nextHandle++;
        frames.set(id, cb);
        return id;
      },
      cancelFrame: (id) => {
        frames.delete(id);
      }
    });
    const flushFrame = (timeMs: number) => {
      const pending = [...frames.entries()];
      frames.clear();
      for (const [, cb] of pending) cb(timeMs);
    };
    const findFlowMesh = () => {
      let found: Mesh | null = null;
      runtime.scene.traverse((obj) => {
        if (obj instanceof Mesh && obj.userData?.runtimeMotionEffect === "flow-indicator") {
          found = obj;
        }
      });
      return found as Mesh | null;
    };

    await runtime.project();
    const doorObj = runtime.getNodeTarget("door")!;
    const initialCamPos = runtime.camera.position.clone();
    const initialCamFov = runtime.camera.fov;

    // 1. Sequential playback in edit preview: Camera (0..1s) -> Door (1..2s) -> Conveyor flow (2..3s)
    expect(runtime.startTimelinePreview?.("tl-sequence", 0)).toBe(true);
    flushFrame(0);
    expect(runtime.camera.position.distanceTo(initialCamPos)).toBeCloseTo(0, 4);
    expect(doorObj.rotation.y).toBeCloseTo(0, 4);
    expect(findFlowMesh()).toBeNull();

    // t = 0.5s: camera halfway, door not started, conveyor not started
    flushFrame(500);
    expect(runtime.camera.position.x).toBeCloseTo((initialCamPos.x + 10) / 2, 3);
    expect(runtime.camera.position.y).toBeCloseTo((initialCamPos.y + 6) / 2, 3);
    expect(doorObj.rotation.y).toBeCloseTo(0, 4);
    expect(findFlowMesh()).toBeNull();

    // t = 1.5s: camera finished at workstation, door halfway (45 deg), conveyor still off
    flushFrame(1500);
    expect(runtime.camera.position.x).toBeCloseTo(10, 3);
    expect(runtime.camera.position.y).toBeCloseTo(6, 3);
    expect(runtime.camera.position.z).toBeCloseTo(10, 3);
    expect(runtime.camera.fov).toBeCloseTo(40, 3);
    expect(doorObj.rotation.y).toBeCloseTo(Math.PI / 4, 3);
    expect(findFlowMesh()).toBeNull();

    // t = 2.5s: camera holds workstation, door holds 90 deg, conveyor flow running at elapsed 0.5s (phase = 1.0)
    flushFrame(2500);
    expect(doorObj.rotation.y).toBeCloseTo(Math.PI / 2, 3);
    const flowAt25 = findFlowMesh();
    expect(flowAt25).not.toBeNull();
    const phaseAt25 = (flowAt25!.material as ShaderMaterial).uniforms.uPhase!.value as number;
    expect(phaseAt25).toBeCloseTo(1, 3);

    // 2. Deterministic backward & forward scrubbing
    expect(runtime.seekTimelinePreview?.("tl-sequence", 0.5)).toBe(true);
    expect(runtime.camera.position.x).toBeCloseTo((initialCamPos.x + 10) / 2, 3);
    expect(doorObj.rotation.y).toBeCloseTo(0, 4);
    expect(findFlowMesh()).toBeNull();

    expect(runtime.seekTimelinePreview?.("tl-sequence", 2.75)).toBe(true);
    expect(runtime.camera.position.x).toBeCloseTo(10, 3);
    expect(doorObj.rotation.y).toBeCloseTo(Math.PI / 2, 3);
    const flowAt275 = findFlowMesh();
    expect(flowAt275).not.toBeNull();
    expect((flowAt275!.material as ShaderMaterial).uniforms.uPhase!.value).toBeCloseTo(1.5, 3);

    // Stop preview cleanly restores edit camera, door rotation, and removes flow overlay
    runtime.stopTimelinePreview?.();
    expect(runtime.camera.position.distanceTo(initialCamPos)).toBeCloseTo(0, 4);
    expect(runtime.camera.fov).toBeCloseTo(initialCamFov, 4);
    expect(doorObj.rotation.y).toBeCloseTo(0, 5);
    expect(findFlowMesh()).toBeNull();

    // 3. Presentation mode scene-load trigger plays full sequence and keeps conveyor flowing past t=3s
    runtime.setPresentationMode?.(true);
    flushFrame(10000);
    flushFrame(11500); // t=1.5s
    expect(runtime.camera.position.x).toBeCloseTo(10, 3);
    expect(doorObj.rotation.y).toBeCloseTo(Math.PI / 4, 3);
    expect(findFlowMesh()).toBeNull();

    flushFrame(12500); // t=2.5s
    expect(doorObj.rotation.y).toBeCloseTo(Math.PI / 2, 3);
    const presFlow1 = findFlowMesh();
    expect(presFlow1).not.toBeNull();
    const presPhase1 = (presFlow1!.material as ShaderMaterial).uniforms.uPhase!.value as number;
    expect(presPhase1).toBeCloseTo(1, 3);

    flushFrame(13500); // t=3.5s (past timeline duration 3s -> door holds, conveyor keeps flowing!)
    expect(doorObj.rotation.y).toBeCloseTo(Math.PI / 2, 3);
    const presFlow2 = findFlowMesh();
    expect(presFlow2).not.toBeNull();
    const presPhase2 = (presFlow2!.material as ShaderMaterial).uniforms.uPhase!.value as number;
    expect(presPhase2).toBeGreaterThan(presPhase1);

    // Exiting presentation restores everything cleanly
    runtime.setPresentationMode?.(false);
    expect(runtime.camera.position.distanceTo(initialCamPos)).toBeCloseTo(0, 4);
    expect(doorObj.rotation.y).toBeCloseTo(0, 5);
    expect(findFlowMesh()).toBeNull();

    editor.dispose();
  });

  it("starts scheduled GLB animation clips at their configured timeline start time and scrubs deterministically", async () => {
    const editor = createEditor();
    editor.dispatch({
      type: "import-glb",
      objectId: "forklift",
      name: "Forklift",
      asset: {
        id: "forklift-asset",
        metadata: {
          glbImport: {
            version: 1,
            nodes: [],
            meshes: [],
            materials: [],
            animations: [{ id: "anim-0", index: 0, name: "Lift", durationSeconds: 2 }]
          }
        }
      }
    });
    editor.dispatch({
      type: "set-node-motion",
      nodeId: "forklift",
      motion: {
        id: "lift-clip",
        kind: "glb-clip",
        clipName: "Lift",
        clipIndex: 0,
        speed: 1
      }
    });
    expect(editor.dispatch({
      type: "set-timelines",
      timelines: [{
        id: "tl-glb",
        name: "Forklift Sequence",
        durationSeconds: 4,
        tracks: [],
        actions: [{
          id: "act-lift",
          kind: "node-motion",
          nodeId: "forklift",
          motionId: "lift-clip",
          startTimeSeconds: 1.5
        }]
      }]
    }).ok).toBe(true);

    const forkMesh = new Mesh(new BoxGeometry(1, 0.2, 1), new MeshStandardMaterial({ color: "#f59e0b" }));
    forkMesh.name = "Fork";
    const liftClip = new AnimationClip("Lift", 2, [
      new VectorKeyframeTrack("Fork.position", [0, 2], [0, 0, 0, 0, 4, 0])
    ]);

    const runtime = editor.mountRuntime({
      container: document.createElement("div"),
      resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
      loader: {
        load: async () => {
          const group = new Group();
          group.add(forkMesh);
          return group;
        },
        analyze: async () => {
          const group = new Group();
          group.add(forkMesh);
          return { scene: group, animations: [liftClip] };
        }
      },
      rendererFactory: (): RendererLike => ({
        domElement: document.createElement("canvas"),
        setSize() {},
        render() {},
        dispose() {}
      })
    });

    await runtime.project();

    // Before startTimeSeconds=1.5 -> Fork stays at y=0
    expect(runtime.seekTimelinePreview?.("tl-glb", 1.0)).toBe(true);
    expect(forkMesh.position.y).toBeCloseTo(0, 4);

    // At t=2.5s (1.0s into 2s clip) -> Fork at y=2
    expect(runtime.seekTimelinePreview?.("tl-glb", 2.5)).toBe(true);
    expect(forkMesh.position.y).toBeCloseTo(2, 3);

    // At t=3.5s (end of clip) -> Fork holds y=4
    expect(runtime.seekTimelinePreview?.("tl-glb", 3.5)).toBe(true);
    expect(forkMesh.position.y).toBeCloseTo(4, 3);

    // Scrubbing backwards before start restores Fork to y=0
    expect(runtime.seekTimelinePreview?.("tl-glb", 0.5)).toBe(true);
    expect(forkMesh.position.y).toBeCloseTo(0, 4);

    // Scrubbing forward again reproduces y=2 deterministically
    expect(runtime.seekTimelinePreview?.("tl-glb", 2.5)).toBe(true);
    expect(forkMesh.position.y).toBeCloseTo(2, 3);

    // Stop preview restores Fork to y=0
    runtime.stopTimelinePreview?.();
    expect(forkMesh.position.y).toBeCloseTo(0, 5);
    editor.dispose();
  });

  it("enforces ADR 0002 property control for overlapping timeline actions, real-time data mapping, and presentation triggers", async () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "door", name: "Door", asset: { id: "door-asset" } });
    editor.dispatch({
      type: "set-node-motions",
      nodeId: "door",
      motions: [
        {
          id: "open-90",
          kind: "fixed-rotation",
          axis: "y",
          degrees: 90,
          durationSeconds: 2,
          easing: "linear"
        },
        {
          id: "close-0",
          kind: "fixed-rotation",
          axis: "y",
          degrees: 0,
          durationSeconds: 1,
          easing: "linear"
        },
        {
          id: "turn-red",
          kind: "material-transition",
          property: "color",
          color: "#ff0000",
          durationSeconds: 1,
          easing: "linear"
        },
        {
          id: "open-180",
          kind: "fixed-rotation",
          axis: "y",
          degrees: 180,
          durationSeconds: 1,
          easing: "linear"
        }
      ]
    });
    expect(editor.dispatch({
      type: "set-timelines",
      timelines: [{
        id: "tl-overlap",
        name: "Overlap Demo",
        durationSeconds: 2,
        tracks: [],
        actions: [
          { id: "a-open", kind: "node-motion", nodeId: "door", motionId: "open-90", startTimeSeconds: 0 },
          { id: "a-color", kind: "node-motion", nodeId: "door", motionId: "turn-red", startTimeSeconds: 0.5 },
          { id: "a-close", kind: "node-motion", nodeId: "door", motionId: "close-0", startTimeSeconds: 1 }
        ]
      }]
    }).ok).toBe(true);

    const doorMaterial = new MeshStandardMaterial({ color: "#0000ff" });
    const doorMesh = new Mesh(new BoxGeometry(1, 2, 0.2), doorMaterial);
    const frames = new Map<number, FrameRequestCallback>();
    let nextHandle = 1;
    const runtime = editor.mountRuntime({
      container: document.createElement("div"),
      resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
      loader: {
        load: async () => {
          const group = new Group();
          group.add(doorMesh);
          return group;
        }
      },
      rendererFactory: (): RendererLike => ({
        domElement: document.createElement("canvas"),
        setSize() {},
        render() {},
        dispose() {}
      }),
      scheduleFrame: (cb) => {
        const id = nextHandle++;
        frames.set(id, cb);
        return id;
      },
      cancelFrame: (id) => {
        frames.delete(id);
      }
    });
    const flushFrame = (timeMs: number) => {
      const pending = [...frames.entries()];
      frames.clear();
      for (const [, cb] of pending) cb(timeMs);
    };

    await runtime.project();
    const doorObj = runtime.getNodeTarget("door")!;

    // 1. Overlapping different channels (rotation + color) run in parallel; overlapping same channel (open-90 -> close-0 at t=1) hands off from 45 deg!
    expect(runtime.seekTimelinePreview?.("tl-overlap", 0.5)).toBe(true);
    expect(doorObj.rotation.y).toBeCloseTo((22.5 * Math.PI) / 180, 3);

    expect(runtime.seekTimelinePreview?.("tl-overlap", 1.0)).toBe(true);
    expect(doorObj.rotation.y).toBeCloseTo((45 * Math.PI) / 180, 3);
    const expectedMidColor = new Color("#0000ff").lerp(new Color("#ff0000"), 0.5).getHexString();
    expect((doorMesh.material as MeshStandardMaterial).color.getHexString()).toBe(expectedMidColor);

    // At t=1.5s: close-0 is halfway from handoff 45 deg -> 0 deg => 22.5 deg, while color finished at #ff0000!
    expect(runtime.seekTimelinePreview?.("tl-overlap", 1.5)).toBe(true);
    expect(doorObj.rotation.y).toBeCloseTo((22.5 * Math.PI) / 180, 3);
    expect((doorMesh.material as MeshStandardMaterial).color.getHexString()).toBe("ff0000");

    // 2. Real-time data mapping on rotation takes control; parallel color action still runs!
    runtime.setDataMotionMappings?.([{
      nodeId: "door",
      property: "rotation",
      axis: "y",
      value: 30
    }]);
    expect(runtime.seekTimelinePreview?.("tl-overlap", 1.5)).toBe(true);
    expect(doorObj.rotation.y).toBeCloseTo((30 * Math.PI) / 180, 3);
    expect((doorMesh.material as MeshStandardMaterial).color.getHexString()).toBe("ff0000");

    runtime.stopTimelinePreview?.();
    runtime.setDataMotionMappings?.([]);
    expect(doorObj.rotation.y).toBeCloseTo(0, 5);
    expect(doorMesh.material).toBe(doorMaterial);

    // 3. Presentation mode external trigger mid-timeline yields rotation channel and hands off from live angle!
    runtime.setPresentationMode?.(true);
    expect(runtime.triggerPresentationTimeline?.("tl-overlap")).toBe(true);
    flushFrame(0);
    flushFrame(500); // t=0.5s => open-90 at 22.5 deg
    expect(doorObj.rotation.y).toBeCloseTo((22.5 * Math.PI) / 180, 3);
    // User clicks door to trigger open-180 (duration 1s linear): hands off from 22.5 deg -> 180 deg!
    expect(runtime.triggerPresentationNode?.("door", "open-180")).toBe(true);
    flushFrame(500);
    flushFrame(1000); // 0.5s later => 22.5 + (180 - 22.5)*0.5 = 101.25 deg; timeline's close-0 does NOT overwrite!
    const expectedHandoffQuat = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (101.25 * Math.PI) / 180);
    expect(doorObj.quaternion.angleTo(expectedHandoffQuat)).toBeLessThan(0.02);
    // Meanwhile timeline's parallel color action (0.5..1.5s) is still running (at t=1.0s => 50% red)!
    expect((doorMesh.material as MeshStandardMaterial).color.getHexString()).toBe(expectedMidColor);

    runtime.setPresentationMode?.(false);
    expect(doorObj.rotation.y).toBeCloseTo(0, 5);
    expect(doorMesh.material).toBe(doorMaterial);
    editor.dispose();
  });

  it("hands off live presentation material state cleanly and resets GLB clip targets on endBehavior reset", async () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "door", name: "Door", asset: { id: "door-asset" } });
    editor.dispatch({
      type: "import-glb",
      objectId: "forklift",
      name: "Forklift",
      asset: {
        id: "forklift-asset",
        metadata: {
          glbImport: {
            version: 1,
            nodes: [],
            meshes: [],
            materials: [],
            animations: [{ id: "anim-0", index: 0, name: "Lift", durationSeconds: 1 }]
          }
        }
      }
    });
    editor.dispatch({
      type: "set-node-motions",
      nodeId: "door",
      motions: [
        { id: "to-green", kind: "material-transition", property: "color", color: "#00ff00", durationSeconds: 1, easing: "linear" },
        { id: "to-red", kind: "material-transition", property: "color", color: "#ff0000", durationSeconds: 1, easing: "linear" }
      ]
    });
    editor.dispatch({
      type: "set-node-motion",
      nodeId: "forklift",
      motion: { id: "lift", kind: "glb-clip", clipName: "Lift", clipIndex: 0, speed: 1 }
    });
    expect(editor.dispatch({
      type: "set-timelines",
      timelines: [{
        id: "tl-reset",
        name: "Reset & Material Handoff",
        durationSeconds: 1,
        playback: { mode: "once", delaySeconds: 0, endBehavior: "reset" },
        tracks: [],
        actions: [
          { id: "a-red", kind: "node-motion", nodeId: "door", motionId: "to-red", startTimeSeconds: 0 },
          { id: "a-lift", kind: "node-motion", nodeId: "forklift", motionId: "lift", startTimeSeconds: 0 }
        ]
      }]
    }).ok).toBe(true);

    const doorMat = new MeshStandardMaterial({ color: "#0000ff" });
    const doorMesh = new Mesh(new BoxGeometry(1, 1, 1), doorMat);
    const forkMesh = new Mesh(new BoxGeometry(1, 0.2, 1), new MeshStandardMaterial({ color: "#f59e0b" }));
    forkMesh.name = "Fork";
    const liftClip = new AnimationClip("Lift", 1, [
      new VectorKeyframeTrack("Fork.position", [0, 1], [0, 0, 0, 0, 4, 0])
    ]);
    const frames = new Map<number, FrameRequestCallback>();
    let nextHandle = 1;
    const runtime = editor.mountRuntime({
      container: document.createElement("div"),
      resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
      loader: {
        load: async (asset) => {
          const group = new Group();
          group.add(asset.uri === "/door-asset.glb" ? doorMesh : forkMesh);
          return group;
        },
        analyze: async (asset) => {
          const group = new Group();
          if (asset.uri === "/door-asset.glb") {
            group.add(doorMesh);
            return { scene: group, animations: [] };
          }
          group.add(forkMesh);
          return { scene: group, animations: [liftClip] };
        }
      },
      rendererFactory: (): RendererLike => ({
        domElement: document.createElement("canvas"),
        setSize() {},
        render() {},
        dispose() {}
      }),
      scheduleFrame: (cb) => {
        const id = nextHandle++;
        frames.set(id, cb);
        return id;
      },
      cancelFrame: (id) => {
        frames.delete(id);
      }
    });
    const flushFrame = (timeMs: number) => {
      const pending = [...frames.entries()];
      frames.clear();
      for (const [, cb] of pending) cb(timeMs);
    };

    await runtime.project();
    runtime.setPresentationMode?.(true);

    // First tint door to pure green (#00ff00) via standalone trigger.
    expect(runtime.triggerPresentationNode?.("door", "to-green")).toBe(true);
    flushFrame(0);
    flushFrame(1000);
    expect((doorMesh.material as MeshStandardMaterial).color.getHexString()).toBe("00ff00");

    // Now trigger timeline: door color must continue from live #00ff00 -> #ff0000 (NOT snap back to base #0000ff)!
    expect(runtime.triggerPresentationTimeline?.("tl-reset")).toBe(true);
    flushFrame(1000);
    flushFrame(1500); // midpoint between #00ff00 and #ff0000
    const expectedMid = new Color("#00ff00").lerp(new Color("#ff0000"), 0.5).getHexString();
    expect((doorMesh.material as MeshStandardMaterial).color.getHexString()).toBe(expectedMid);
    expect(forkMesh.position.y).toBeCloseTo(2, 3);

    // At t=1.0s (endBehavior: "reset"), GLB clip target Fork must reset back to y=0!
    flushFrame(2000);
    expect(forkMesh.position.y).toBeCloseTo(0, 4);

    runtime.setPresentationMode?.(false);
    expect(doorMesh.material).toBe(doorMat);
    editor.dispose();
  });

  it("exposes uv-motion actions as timeline candidates with undo/redo, .ek3d round-trip, and missing-motion diagnostics", () => {
    const editor = createMultiNodeEditor(true);
    editor.dispatch({
      type: "set-node-motions",
      nodeId: "door",
      motions: [
        {
          id: "uv-start",
          kind: "uv-motion",
          source: "preset",
          preset: "arrows",
          color: "#38bdf8",
          opacity: 0.85,
          axis: "u",
          direction: "forward",
          speed: 1.5,
          repeatAlong: 4,
          repeatAcross: 1,
          action: "start"
        },
        {
          id: "uv-stop",
          kind: "uv-motion",
          source: "preset",
          preset: "arrows",
          color: "#38bdf8",
          opacity: 0.85,
          axis: "u",
          direction: "forward",
          speed: 1.5,
          repeatAlong: 4,
          repeatAcross: 1,
          action: "stop"
        }
      ]
    });

    const snapshot = editor.getSnapshot();
    const candidates = getTimelineActionNodeMotionCandidates(snapshot);
    expect(candidates).toHaveLength(2);
    expect(candidates[0]).toMatchObject({ nodeId: "door", motionId: "uv-start", motionIndex: 0, motionKind: "uv-motion" });
    expect(candidates[1]).toMatchObject({ nodeId: "door", motionId: "uv-stop", motionIndex: 1, motionKind: "uv-motion" });
    expect(resolveTimelineNodeMotionAction(snapshot, { nodeId: "door", motionId: "uv-start" })?.motion.kind).toBe("uv-motion");
    expect(resolveTimelineNodeMotionAction(snapshot, { nodeId: "door", motionIndex: 1 })?.motion.kind).toBe("uv-motion");

    let timelines: SceneTimeline[] = [createDefaultSceneTimeline([], { durationSeconds: 4 })];
    const tlId = timelines[0]!.id;
    const addedStart = addTimelineNodeMotionAction(timelines, tlId, snapshot, "door", "uv-start", 0.5, { durationSeconds: 1.5 });
    expect(addedStart).not.toBeNull();
    timelines = addedStart!.timelines;
    const addedStop = addTimelineNodeMotionAction(timelines, tlId, snapshot, "door", "uv-stop", 2.5);
    expect(addedStop).not.toBeNull();
    timelines = addedStop!.timelines;

    expect(editor.dispatch({ type: "set-timelines", timelines }).ok).toBe(true);
    expect(buildDataConfigProblems(editor.getSnapshot())).toEqual([]);
    expect(getTimelineActions(getSceneTimelines(editor.getSnapshot())[0])).toEqual([
      { id: addedStart!.actionId, kind: "node-motion", nodeId: "door", motionId: "uv-start", startTimeSeconds: 0.5, durationSeconds: 1.5 },
      { id: addedStop!.actionId, kind: "node-motion", nodeId: "door", motionId: "uv-stop", startTimeSeconds: 2.5 }
    ]);

    // Undo / redo restores timeline UV actions cleanly
    expect(editor.undo().ok).toBe(true);
    expect(getSceneTimelines(editor.getSnapshot())).toEqual([]);
    expect(editor.redo().ok).toBe(true);
    expect(getTimelineActions(getSceneTimelines(editor.getSnapshot())[0])).toHaveLength(2);

    // .ek3d round-trip preserves UV motion timeline actions
    const exported = editor.exportProject();
    expect(exported.ok).toBe(true);
    const reopened = createEditor();
    expect(reopened.importProject(exported.packageBytes!).ok).toBe(true);
    expect(getSceneTimelines(reopened.getSnapshot())).toEqual(getSceneTimelines(editor.getSnapshot()));
    expect(buildDataConfigProblems(reopened.getSnapshot())).toEqual([]);

    // Removing the referenced UV motion surfaces config-timeline-action-missing
    expect(reopened.dispatch({ type: "set-node-motions", nodeId: "door", motions: [] }).ok).toBe(true);
    const problems = buildDataConfigProblems(reopened.getSnapshot());
    expect(problems.filter((p) => p.code === "config-timeline-action-missing")).toHaveLength(2);

    reopened.dispose();
    editor.dispose();
  });

  it("plays, windows, stops/resumes, and deterministically scrubs preset and node-texture uv-motion timeline actions", async () => {
    const editor = createEditor();
    for (const [id, name] of [
      ["pipe-preset", "Pipe Preset"],
      ["pipe-window", "Pipe Window"],
      ["belt-tex", "Belt Texture"],
      ["window-tex", "Window Texture"],
      ["idle-belt", "Idle Belt"]
    ] as const) {
      editor.dispatch({ type: "import-glb", objectId: id, name, asset: { id: `${id}-asset` } });
    }

    editor.dispatch({
      type: "set-node-motions",
      nodeId: "pipe-preset",
      motions: [
        {
          id: "uv-preset-start",
          kind: "uv-motion",
          source: "preset",
          preset: "arrows",
          color: "#38bdf8",
          opacity: 0.85,
          axis: "u",
          direction: "forward",
          speed: 0.5,
          repeatAlong: 4,
          repeatAcross: 1,
          action: "start"
        },
        {
          id: "uv-preset-stop",
          kind: "uv-motion",
          source: "preset",
          preset: "arrows",
          color: "#38bdf8",
          opacity: 0.85,
          axis: "u",
          direction: "forward",
          speed: 0.5,
          repeatAlong: 4,
          repeatAcross: 1,
          action: "stop"
        }
      ]
    });
    editor.dispatch({
      type: "set-node-motion",
      nodeId: "pipe-window",
      motion: {
        id: "uv-window-toggle",
        kind: "uv-motion",
        source: "preset",
        preset: "water",
        color: "#22c55e",
        opacity: 0.8,
        axis: "v",
        direction: "reverse",
        speed: 0.4,
        repeatAlong: 4,
        repeatAcross: 1,
        action: "toggle"
      }
    });
    editor.dispatch({
      type: "set-node-motions",
      nodeId: "belt-tex",
      motions: [
        {
          id: "uv-tex-start",
          kind: "uv-motion",
          source: "texture",
          preset: "water",
          color: "#38bdf8",
          opacity: 0.85,
          textureSlot: "map",
          axis: "u",
          direction: "forward",
          speed: 0.5,
          repeatAlong: 2,
          repeatAcross: 1,
          action: "start"
        },
        {
          id: "uv-tex-stop",
          kind: "uv-motion",
          source: "texture",
          preset: "water",
          color: "#38bdf8",
          opacity: 0.85,
          textureSlot: "map",
          axis: "u",
          direction: "forward",
          speed: 0.5,
          repeatAlong: 2,
          repeatAcross: 1,
          action: "stop"
        }
      ]
    });
    editor.dispatch({
      type: "set-node-motion",
      nodeId: "window-tex",
      motion: {
        id: "uv-tex-window",
        kind: "uv-motion",
        source: "texture",
        preset: "water",
        color: "#38bdf8",
        opacity: 0.85,
        textureSlot: "map",
        axis: "v",
        direction: "forward",
        speed: 0.5,
        repeatAlong: 1,
        repeatAcross: 1,
        action: "start"
      }
    });

    expect(editor.dispatch({
      type: "set-timelines",
      timelines: [
        {
          id: "tl-uv",
          name: "UV Sequence",
          durationSeconds: 3,
          tracks: [
            {
              id: "tr-belt-color",
              kind: "property",
              nodeId: "belt-tex",
              property: "color",
              keyframes: [
                { id: "c0", timeSeconds: 0, value: "#0000ff" },
                { id: "c1", timeSeconds: 2, value: "#ff0000" }
              ]
            }
          ],
          actions: [
            { id: "a-preset-start", kind: "node-motion", nodeId: "pipe-preset", motionId: "uv-preset-start", startTimeSeconds: 0.5 },
            { id: "a-preset-stop", kind: "node-motion", nodeId: "pipe-preset", motionId: "uv-preset-stop", startTimeSeconds: 2.0 },
            { id: "a-window-toggle", kind: "node-motion", nodeId: "pipe-window", motionId: "uv-window-toggle", startTimeSeconds: 1.0, durationSeconds: 1.0 },
            { id: "a-tex-start", kind: "node-motion", nodeId: "belt-tex", motionId: "uv-tex-start", startTimeSeconds: 0.5 },
            { id: "a-tex-stop", kind: "node-motion", nodeId: "belt-tex", motionId: "uv-tex-stop", startTimeSeconds: 1.5 },
            { id: "a-tex-resume", kind: "node-motion", nodeId: "belt-tex", motionId: "uv-tex-start", startTimeSeconds: 2.0 },
            { id: "a-tex-window", kind: "node-motion", nodeId: "window-tex", motionId: "uv-tex-window", startTimeSeconds: 1.0, durationSeconds: 1.0 }
          ]
        },
        {
          id: "tl-continuous",
          name: "Continuous UV",
          durationSeconds: 2,
          trigger: { kind: "scene-load" },
          tracks: [],
          actions: [
            { id: "a-cont", kind: "node-motion", nodeId: "pipe-preset", motionId: "uv-preset-start", startTimeSeconds: 0.5 }
          ]
        }
      ]
    }).ok).toBe(true);

    const sharedBeltTexture = new Texture();
    sharedBeltTexture.wrapS = ClampToEdgeWrapping;
    sharedBeltTexture.wrapT = ClampToEdgeWrapping;
    const windowTexture = new Texture();
    windowTexture.wrapS = ClampToEdgeWrapping;
    windowTexture.wrapT = ClampToEdgeWrapping;

    const pipePresetMesh = new Mesh(new BoxGeometry(2, 0.5, 0.5), new MeshStandardMaterial({ color: "#94a3b8" }));
    const pipeWindowMesh = new Mesh(new BoxGeometry(2, 0.5, 0.5), new MeshStandardMaterial({ color: "#94a3b8" }));
    const beltMat = new MeshStandardMaterial({ color: "#0000ff", map: sharedBeltTexture });
    const idleBeltMat = new MeshStandardMaterial({ color: "#0000ff", map: sharedBeltTexture });
    const windowMat = new MeshStandardMaterial({ color: "#ffffff", map: windowTexture });
    const beltMesh = new Mesh(new BoxGeometry(3, 0.2, 1), beltMat);
    const idleBeltMesh = new Mesh(new BoxGeometry(3, 0.2, 1), idleBeltMat);
    const windowTexMesh = new Mesh(new BoxGeometry(3, 0.2, 1), windowMat);

    const meshByUri: Record<string, Mesh> = {
      "/pipe-preset-asset.glb": pipePresetMesh,
      "/pipe-window-asset.glb": pipeWindowMesh,
      "/belt-tex-asset.glb": beltMesh,
      "/window-tex-asset.glb": windowTexMesh,
      "/idle-belt-asset.glb": idleBeltMesh
    };

    const frames = new Map<number, FrameRequestCallback>();
    let nextHandle = 1;
    const runtime = editor.mountRuntime({
      container: document.createElement("div"),
      resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
      loader: {
        load: async (asset) => {
          const group = new Group();
          group.add(meshByUri[asset.uri]!);
          return group;
        }
      },
      rendererFactory: (): RendererLike => ({
        domElement: document.createElement("canvas"),
        setSize() {},
        render() {},
        dispose() {}
      }),
      scheduleFrame: (cb) => {
        const id = nextHandle++;
        frames.set(id, cb);
        return id;
      },
      cancelFrame: (id) => {
        frames.delete(id);
      }
    });
    const flushFrame = (timeMs: number) => {
      const pending = [...frames.entries()];
      frames.clear();
      for (const [, cb] of pending) cb(timeMs);
    };
    const findUvOverlays = (nodeId: string) => {
      const matches: Mesh[] = [];
      runtime.scene.traverse((obj) => {
        if (obj instanceof Mesh && obj.userData?.runtimeMotionEffect === "uv-motion" && obj.userData?.nodeId === nodeId) {
          matches.push(obj);
        }
      });
      return matches;
    };

    await runtime.project();

    // t = 0.2s: before all UV actions -> no overlays, texture at base
    expect(runtime.seekTimelinePreview?.("tl-uv", 0.2)).toBe(true);
    expect(findUvOverlays("pipe-preset")).toHaveLength(0);
    expect(findUvOverlays("pipe-window")).toHaveLength(0);
    expect((beltMesh.material as MeshStandardMaterial).map).toBe(sharedBeltTexture);
    expect(windowTexMesh.material).toBe(windowMat);

    // t = 1.0s: pipe-preset running (elapsed 0.5s -> phase 0.25), pipe-window starting (phase 0), belt-tex scrolled & colored in parallel!
    expect(runtime.seekTimelinePreview?.("tl-uv", 1.0)).toBe(true);
    const presetAt1 = findUvOverlays("pipe-preset");
    expect(presetAt1).toHaveLength(1);
    expect((presetAt1[0]!.material as ShaderMaterial).uniforms.uPhase!.value).toBeCloseTo(0.25, 4);
    expect((presetAt1[0]!.material as ShaderMaterial).uniforms.uFlowDir!.value).toBe(1);

    const windowAt1 = findUvOverlays("pipe-window");
    expect(windowAt1).toHaveLength(1);
    expect((windowAt1[0]!.material as ShaderMaterial).uniforms.uPhase!.value).toBeCloseTo(0, 4);
    expect((windowAt1[0]!.material as ShaderMaterial).uniforms.uFlowDir!.value).toBe(-1);

    const beltMatAt1 = beltMesh.material as MeshStandardMaterial;
    expect(beltMatAt1).not.toBe(beltMat);
    expect(beltMatAt1.map).not.toBe(sharedBeltTexture);
    expect(beltMatAt1.map!.wrapS).toBe(RepeatWrapping);
    expect(beltMatAt1.map!.repeat.x).toBeCloseTo(2, 4);
    expect(beltMatAt1.map!.offset.x).toBeCloseTo(0.75, 4);
    const expectedMidColor = new Color("#0000ff").lerp(new Color("#ff0000"), 0.5).getHexString();
    expect(beltMatAt1.color.getHexString()).toBe(expectedMidColor);
    // Sibling sharing the same Texture is completely untouched!
    expect(idleBeltMesh.material).toBe(idleBeltMat);
    expect(sharedBeltTexture.offset.x).toBeCloseTo(0, 5);
    expect(sharedBeltTexture.wrapS).toBe(ClampToEdgeWrapping);

    // t = 1.5s: pipe-preset phase 0.5, pipe-window phase wrap(-0.2) = 0.8, belt-tex paused at phase 0.5, window-tex at 0.75
    expect(runtime.seekTimelinePreview?.("tl-uv", 1.5)).toBe(true);
    expect((findUvOverlays("pipe-preset")[0]!.material as ShaderMaterial).uniforms.uPhase!.value).toBeCloseTo(0.5, 4);
    expect((findUvOverlays("pipe-window")[0]!.material as ShaderMaterial).uniforms.uPhase!.value).toBeCloseTo(0.8, 4);
    expect((beltMesh.material as MeshStandardMaterial).map!.offset.x).toBeCloseTo(0.5, 4);
    expect((windowTexMesh.material as MeshStandardMaterial).map!.offset.y).toBeCloseTo(0.75, 4);

    // t = 1.8s: belt-tex remains frozen in place at offset 0.5 while stopped
    expect(runtime.seekTimelinePreview?.("tl-uv", 1.8)).toBe(true);
    expect((beltMesh.material as MeshStandardMaterial).map!.offset.x).toBeCloseTo(0.5, 4);

    // t = 2.5s: pipe-preset stopped (hidden), pipe-window outside [1,2] (hidden), window-tex outside [1,2] (restored), belt-tex resumed (+0.25 -> phase 0.75 -> offset 0.25)
    expect(runtime.seekTimelinePreview?.("tl-uv", 2.5)).toBe(true);
    expect(findUvOverlays("pipe-preset")).toHaveLength(0);
    expect(findUvOverlays("pipe-window")).toHaveLength(0);
    expect(windowTexMesh.material).toBe(windowMat);
    expect(windowTexture.offset.y).toBeCloseTo(0, 5);
    expect((beltMesh.material as MeshStandardMaterial).map!.offset.x).toBeCloseTo(0.25, 4);

    // Scrub backwards to t = 1.0s -> deterministic phases restored identically!
    expect(runtime.seekTimelinePreview?.("tl-uv", 1.0)).toBe(true);
    expect((findUvOverlays("pipe-preset")[0]!.material as ShaderMaterial).uniforms.uPhase!.value).toBeCloseTo(0.25, 4);
    expect((findUvOverlays("pipe-window")[0]!.material as ShaderMaterial).uniforms.uPhase!.value).toBeCloseTo(0, 4);
    expect((beltMesh.material as MeshStandardMaterial).map!.offset.x).toBeCloseTo(0.75, 4);
    expect((windowTexMesh.material as MeshStandardMaterial).map!.offset.y).toBeCloseTo(0, 4);

    // Stop preview restores exact edit state & original materials/textures
    runtime.stopTimelinePreview?.();
    expect(runtime.scene.getObjectByName("runtime-uv-motion-effects")).toBeUndefined();
    expect(beltMesh.material).toBe(beltMat);
    expect(windowTexMesh.material).toBe(windowMat);
    expect(sharedBeltTexture.offset.x).toBeCloseTo(0, 5);
    expect(sharedBeltTexture.repeat.x).toBeCloseTo(1, 5);
    expect(windowTexture.offset.y).toBeCloseTo(0, 5);

    // Presentation mode: indefinite UV timeline keeps flowing continuously past timeline duration (2s)
    runtime.setPresentationMode?.(true);
    flushFrame(0);
    flushFrame(1500); // t=1.5s -> elapsed 1.0s -> phase 0.5
    const presAt15 = findUvOverlays("pipe-preset");
    expect(presAt15).toHaveLength(1);
    expect((presAt15[0]!.material as ShaderMaterial).uniforms.uPhase!.value).toBeCloseTo(0.5, 3);

    flushFrame(2500); // t=2.5s (past duration=2.0s) -> elapsed 2.0s -> phase wraps back to 0, then at 2.8s -> 0.15
    flushFrame(2800);
    expect((findUvOverlays("pipe-preset")[0]!.material as ShaderMaterial).uniforms.uPhase!.value).toBeCloseTo(0.15, 3);

    runtime.setPresentationMode?.(false);
    expect(runtime.scene.getObjectByName("runtime-uv-motion-effects")).toBeUndefined();
    expect(beltMesh.material).toBe(beltMat);
    editor.dispose();
  });

  it("supports multi-slot parallel UV timelines, presentation channel handoff, and live flow-speed/flow-color overrides", async () => {
    const manifest = createGlbImportManifest({
      gltf: {
        parser: {
          json: {
            nodes: [{ name: "DualPipe", mesh: 0 }],
            meshes: [
              {
                name: "DualPipeMesh",
                primitives: [
                  { attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 0 },
                  { attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 1 }
                ]
              }
            ],
            materials: [{ name: "ColdSlot" }, { name: "HotSlot" }]
          }
        }
      }
    });

    const editor = createEditor();
    expect(editor.dispatch({
      type: "import-glb",
      objectId: "pipe",
      name: "Pipe",
      asset: { id: "pipe-asset", metadata: attachGlbImportManifestMetadata(undefined, manifest) },
      expandImportedTargets: true
    }).ok).toBe(true);

    const slots = getNodeAvailableMaterialSlots(editor.getSnapshot(), "pipe");
    expect(slots.map((slot) => slot.label)).toEqual(["ColdSlot", "HotSlot"]);
    const coldSlotKey = slots[0]!.slotKey;
    const hotSlotKey = slots[1]!.slotKey;

    editor.dispatch({
      type: "set-node-motions",
      nodeId: "pipe",
      motions: [
        {
          id: "uv-cold",
          kind: "uv-motion",
          source: "preset",
          preset: "arrows",
          materialSlotKey: coldSlotKey,
          color: "#38bdf8",
          opacity: 0.85,
          axis: "u",
          direction: "forward",
          speed: 0.5,
          repeatAlong: 4,
          repeatAcross: 1,
          action: "start"
        },
        {
          id: "uv-hot",
          kind: "uv-motion",
          source: "texture",
          preset: "water",
          materialSlotKey: hotSlotKey,
          textureSlot: "map",
          color: "#38bdf8",
          opacity: 0.85,
          axis: "u",
          direction: "forward",
          speed: 0.4,
          repeatAlong: 1,
          repeatAcross: 1,
          action: "start"
        },
        {
          id: "uv-cold-alt",
          kind: "uv-motion",
          source: "preset",
          preset: "stripes",
          materialSlotKey: coldSlotKey,
          color: "#f97316",
          opacity: 0.9,
          axis: "u",
          direction: "forward",
          speed: 1.0,
          repeatAlong: 4,
          repeatAcross: 1,
          action: "start"
        },
        {
          id: "uv-all",
          kind: "uv-motion",
          source: "preset",
          preset: "water",
          color: "#a855f7",
          opacity: 0.85,
          axis: "u",
          direction: "forward",
          speed: 0.5,
          repeatAlong: 4,
          repeatAcross: 1,
          action: "start"
        },
        {
          id: "uv-cold-stop",
          kind: "uv-motion",
          source: "preset",
          preset: "arrows",
          materialSlotKey: coldSlotKey,
          color: "#38bdf8",
          opacity: 0.85,
          axis: "u",
          direction: "forward",
          speed: 0.5,
          repeatAlong: 4,
          repeatAcross: 1,
          action: "stop"
        }
      ]
    });

    expect(editor.dispatch({
      type: "set-timelines",
      timelines: [
        {
          id: "tl-parallel",
          name: "Parallel Slots",
          durationSeconds: 3,
          tracks: [],
          actions: [
            { id: "a-cold", kind: "node-motion", nodeId: "pipe", motionId: "uv-cold", startTimeSeconds: 0 },
            { id: "a-hot", kind: "node-motion", nodeId: "pipe", motionId: "uv-hot", startTimeSeconds: 0 },
            { id: "a-all", kind: "node-motion", nodeId: "pipe", motionId: "uv-all", startTimeSeconds: 2 }
          ]
        },
        {
          id: "tl-cold",
          name: "Cold Flow",
          durationSeconds: 3,
          tracks: [],
          actions: [{ id: "ac-1", kind: "node-motion", nodeId: "pipe", motionId: "uv-cold", startTimeSeconds: 0 }]
        },
        {
          id: "tl-hot",
          name: "Hot Flow",
          durationSeconds: 3,
          tracks: [],
          actions: [{ id: "ah-1", kind: "node-motion", nodeId: "pipe", motionId: "uv-hot", startTimeSeconds: 0 }]
        },
        {
          id: "tl-cold-alt",
          name: "Cold Alt",
          durationSeconds: 3,
          tracks: [],
          actions: [{ id: "aca-1", kind: "node-motion", nodeId: "pipe", motionId: "uv-cold-alt", startTimeSeconds: 0 }]
        }
      ]
    }).ok).toBe(true);

    const hotTexture = new Texture();
    hotTexture.wrapS = ClampToEdgeWrapping;
    hotTexture.wrapT = ClampToEdgeWrapping;
    const coldMat = new MeshStandardMaterial({ name: "ColdSlot", color: "#94a3b8" });
    const hotMat = new MeshStandardMaterial({ name: "HotSlot", color: "#cbd5e1", map: hotTexture });
    const dualGeom = new BoxGeometry(2, 1, 1);
    dualGeom.clearGroups();
    dualGeom.addGroup(0, 18, 0);
    dualGeom.addGroup(18, 18, 1);
    const dualMesh = new Mesh(dualGeom, [coldMat, hotMat]);
    dualMesh.name = "DualPipe";

    const frames = new Map<number, FrameRequestCallback>();
    let nextHandle = 1;
    const runtime = editor.mountRuntime({
      container: document.createElement("div"),
      resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
      loader: {
        load: async () => {
          const group = new Group();
          group.add(dualMesh);
          return group;
        }
      },
      rendererFactory: (): RendererLike => ({
        domElement: document.createElement("canvas"),
        setSize() {},
        render() {},
        dispose() {}
      }),
      scheduleFrame: (cb) => {
        const id = nextHandle++;
        frames.set(id, cb);
        return id;
      },
      cancelFrame: (id) => {
        frames.delete(id);
      }
    });
    const flushFrame = (timeMs: number) => {
      const pending = [...frames.entries()];
      frames.clear();
      for (const [, cb] of pending) cb(timeMs);
    };
    const findPipeOverlays = () => {
      const matches: Mesh[] = [];
      runtime.scene.traverse((obj) => {
        if (obj instanceof Mesh && obj.userData?.runtimeMotionEffect === "uv-motion" && obj.userData?.nodeId === "pipe") {
          matches.push(obj);
        }
      });
      return matches;
    };
    const readOverlayShader = (overlay: Mesh): ShaderMaterial => {
      if (Array.isArray(overlay.material)) {
        return overlay.material.find((mat): mat is ShaderMaterial => mat instanceof ShaderMaterial)!;
      }
      return overlay.material as ShaderMaterial;
    };

    await runtime.project();

    // 1. Same timeline: ColdSlot preset + HotSlot texture run in parallel at t=1.0, then whole-node takes over at t=2.5!
    expect(runtime.seekTimelinePreview?.("tl-parallel", 1.0)).toBe(true);
    const overlaysAt1 = findPipeOverlays();
    expect(overlaysAt1).toHaveLength(1);
    expect(overlaysAt1[0]!.userData.materialSlotKey).toBe(coldSlotKey);
    expect(readOverlayShader(overlaysAt1[0]!).uniforms.uPhase!.value).toBeCloseTo(0.5, 4);
    const dualMatsAt1 = dualMesh.material as MeshStandardMaterial[];
    expect(dualMatsAt1[1]!.map).not.toBe(hotTexture);
    expect(dualMatsAt1[1]!.map!.offset.x).toBeCloseTo(0.6, 4); // wrap(0 - 0.4)

    expect(runtime.seekTimelinePreview?.("tl-parallel", 2.5)).toBe(true);
    const overlaysAt25 = findPipeOverlays();
    expect(overlaysAt25).toHaveLength(1);
    expect(overlaysAt25[0]!.userData.materialSlotKey).toBeUndefined();
    expect((readOverlayShader(overlaysAt25[0]!).uniforms.uColor!.value as Color).getHexString()).toBe("a855f7");
    expect(readOverlayShader(overlaysAt25[0]!).uniforms.uPhase!.value).toBeCloseTo(0.25, 4);
    expect(dualMesh.material).toEqual([coldMat, hotMat]);

    // Paused timeline preview updates immediately when real-time flow-color override arrives!
    expect(runtime.seekTimelinePreview?.("tl-cold", 0.5)).toBe(true);
    expect((readOverlayShader(findPipeOverlays()[0]!).uniforms.uColor!.value as Color).getHexString()).toBe("38bdf8");
    runtime.setDataMotionMappings?.([
      { nodeId: "pipe", property: "flow-color", flowMotionIndex: 0, value: null, colorValue: "#ef4444" }
    ]);
    expect((readOverlayShader(findPipeOverlays()[0]!).uniforms.uColor!.value as Color).getHexString()).toBe("ef4444");
    runtime.setDataMotionMappings?.([]);
    expect((readOverlayShader(findPipeOverlays()[0]!).uniforms.uColor!.value as Color).getHexString()).toBe("38bdf8");

    runtime.stopTimelinePreview?.();
    expect(findPipeOverlays()).toHaveLength(0);
    expect(dualMesh.material).toEqual([coldMat, hotMat]);

    // 2. Presentation mode: two timelines run ColdSlot and HotSlot in parallel, then hand off overlapping scopes cleanly!
    runtime.setPresentationMode?.(true);
    expect(runtime.triggerPresentationTimeline?.("tl-cold")).toBe(true);
    expect(runtime.triggerPresentationTimeline?.("tl-hot")).toBe(true);
    flushFrame(0);
    flushFrame(500); // t=0.5s: ColdSlot phase 0.25, HotSlot offset wrap(-0.2) = 0.8
    expect(findPipeOverlays()).toHaveLength(1);
    expect(readOverlayShader(findPipeOverlays()[0]!).uniforms.uPhase!.value).toBeCloseTo(0.25, 3);
    expect((dualMesh.material as MeshStandardMaterial[])[1]!.map!.offset.x).toBeCloseTo(0.8, 3);

    // Live flow-speed & flow-color real-time mappings override running timeline UV motion!
    runtime.setDataMotionMappings?.([
      { nodeId: "pipe", property: "flow-speed", flowMotionIndex: 0, value: 2.0 },
      { nodeId: "pipe", property: "flow-color", flowMotionIndex: 0, value: null, colorValue: "#ef4444" },
      // flow-color on texture-mode HotSlot (index 1) must be ignored while flow-speed applies!
      { nodeId: "pipe", property: "flow-color", flowMotionIndex: 1, value: null, colorValue: "#ef4444" }
    ]);
    // Color updates immediately on ColdSlot overlay, while HotSlot material base color remains untouched!
    expect((readOverlayShader(findPipeOverlays()[0]!).uniforms.uColor!.value as Color).getHexString()).toBe("ef4444");
    expect((dualMesh.material as MeshStandardMaterial[])[1]!.color.getHexString()).toBe("cbd5e1");

    flushFrame(750); // +0.25s at speed 2.0 => phase 0.25 + 0.50 = 0.75
    expect(readOverlayShader(findPipeOverlays()[0]!).uniforms.uPhase!.value).toBeCloseTo(0.75, 3);
    expect(readOverlayShader(findPipeOverlays()[0]!).uniforms.uFlowDir!.value).toBe(1);

    // Zero flow-speed holds current phase in place without hiding overlay!
    runtime.setDataMotionMappings?.([
      { nodeId: "pipe", property: "flow-speed", flowMotionIndex: 0, value: 0 },
      { nodeId: "pipe", property: "flow-color", flowMotionIndex: 0, value: null, colorValue: "#ef4444" }
    ]);
    flushFrame(1250); // +0.5s at speed 0 => still phase 0.75, visible, flowDir still 1
    expect(findPipeOverlays()).toHaveLength(1);
    expect(readOverlayShader(findPipeOverlays()[0]!).uniforms.uPhase!.value).toBeCloseTo(0.75, 3);
    expect(readOverlayShader(findPipeOverlays()[0]!).uniforms.uFlowDir!.value).toBe(1);

    // Negative flow-speed reverses smoothly from current phase and flips uFlowDir to -1!
    runtime.setDataMotionMappings?.([
      { nodeId: "pipe", property: "flow-speed", flowMotionIndex: 0, value: -1.0 }
    ]);
    expect((readOverlayShader(findPipeOverlays()[0]!).uniforms.uColor!.value as Color).getHexString()).toBe("38bdf8");
    flushFrame(1500); // +0.25s at speed -1.0 => phase 0.75 - 0.25 = 0.50, uFlowDir = -1
    expect(readOverlayShader(findPipeOverlays()[0]!).uniforms.uPhase!.value).toBeCloseTo(0.5, 3);
    expect(readOverlayShader(findPipeOverlays()[0]!).uniforms.uFlowDir!.value).toBe(-1);

    // Clearing mappings restores base speed & direction
    runtime.setDataMotionMappings?.([]);
    expect(readOverlayShader(findPipeOverlays()[0]!).uniforms.uFlowDir!.value).toBe(1);

    // Triggering tl-cold-alt takes over ColdSlot from tl-cold while tl-hot keeps running in parallel!
    expect(runtime.triggerPresentationTimeline?.("tl-cold-alt")).toBe(true);
    flushFrame(1500);
    flushFrame(1750);
    const altOverlays = findPipeOverlays();
    expect(altOverlays).toHaveLength(1);
    expect((readOverlayShader(altOverlays[0]!).uniforms.uColor!.value as Color).getHexString()).toBe("f97316");
    expect((dualMesh.material as MeshStandardMaterial[])[1]!.map).not.toBe(hotTexture);

    // Standalone presentation 'stop' trigger on ColdSlot yields tl-cold-alt while tl-hot STILL keeps running!
    expect(runtime.triggerPresentationNode?.("pipe", "uv-cold-stop")).toBe(true);
    flushFrame(2000);
    expect(findPipeOverlays()).toHaveLength(0);
    expect((dualMesh.material as MeshStandardMaterial[])[1]!.map).not.toBe(hotTexture);

    // Standalone whole-node UV trigger yields tl-hot as well!
    expect(runtime.triggerPresentationNode?.("pipe", "uv-all")).toBe(true);
    flushFrame(2000);
    flushFrame(2500);
    const wholeOverlays = findPipeOverlays();
    expect(wholeOverlays).toHaveLength(1);
    expect(wholeOverlays[0]!.userData.materialSlotKey).toBeUndefined();
    expect((readOverlayShader(wholeOverlays[0]!).uniforms.uColor!.value as Color).getHexString()).toBe("a855f7");
    expect(dualMesh.material).toEqual([coldMat, hotMat]);

    runtime.setPresentationMode?.(false);
    expect(runtime.scene.getObjectByName("runtime-uv-motion-effects")).toBeUndefined();
    expect(dualMesh.material).toEqual([coldMat, hotMat]);
    editor.dispose();
  });

  it("handles single-slot yield isolation, back-to-back window toggle, explicitEnd overrides, cross-source texture handoff, and post-end data colors", async () => {
    const manifest = createGlbImportManifest({
      gltf: {
        parser: {
          json: {
            nodes: [{ name: "DualPipe", mesh: 0 }],
            meshes: [
              {
                name: "DualPipeMesh",
                primitives: [
                  { attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 0 },
                  { attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 1 }
                ]
              }
            ],
            materials: [{ name: "ColdSlot" }, { name: "HotSlot" }]
          }
        }
      }
    });

    const editor = createEditor();
    expect(editor.dispatch({
      type: "import-glb",
      objectId: "pipe",
      name: "Pipe",
      asset: { id: "pipe-asset", metadata: attachGlbImportManifestMetadata(undefined, manifest) },
      expandImportedTargets: true
    }).ok).toBe(true);

    const slots = getNodeAvailableMaterialSlots(editor.getSnapshot(), "pipe");
    const coldSlotKey = slots[0]!.slotKey;
    const hotSlotKey = slots[1]!.slotKey;

    editor.dispatch({
      type: "set-node-motions",
      nodeId: "pipe",
      motions: [
        {
          id: "uv-all",
          kind: "uv-motion",
          source: "preset",
          preset: "water",
          color: "#a855f7",
          opacity: 0.85,
          axis: "u",
          direction: "forward",
          speed: 0.5,
          repeatAlong: 4,
          repeatAcross: 1,
          action: "start"
        },
        {
          id: "uv-cold",
          kind: "uv-motion",
          source: "preset",
          preset: "arrows",
          materialSlotKey: coldSlotKey,
          color: "#38bdf8",
          opacity: 0.85,
          axis: "u",
          direction: "forward",
          speed: 0.5,
          repeatAlong: 4,
          repeatAcross: 1,
          action: "start"
        },
        {
          id: "uv-hot-tex",
          kind: "uv-motion",
          source: "texture",
          preset: "water",
          materialSlotKey: hotSlotKey,
          textureSlot: "map",
          color: "#38bdf8",
          opacity: 0.85,
          axis: "u",
          direction: "forward",
          speed: 0.5,
          repeatAlong: 1,
          repeatAcross: 1,
          action: "start"
        },
        {
          id: "uv-hot-toggle",
          kind: "uv-motion",
          source: "texture",
          preset: "water",
          materialSlotKey: hotSlotKey,
          textureSlot: "map",
          color: "#38bdf8",
          opacity: 0.85,
          axis: "u",
          direction: "forward",
          speed: 0.5,
          repeatAlong: 1,
          repeatAcross: 1,
          action: "toggle"
        },
        {
          id: "uv-hot-stop",
          kind: "uv-motion",
          source: "texture",
          preset: "water",
          materialSlotKey: hotSlotKey,
          textureSlot: "map",
          color: "#38bdf8",
          opacity: 0.85,
          axis: "u",
          direction: "forward",
          speed: 0.5,
          repeatAlong: 1,
          repeatAcross: 1,
          action: "stop"
        },
        {
          id: "uv-cold-toggle",
          kind: "uv-motion",
          source: "preset",
          preset: "arrows",
          materialSlotKey: coldSlotKey,
          color: "#22c55e",
          opacity: 0.85,
          axis: "u",
          direction: "forward",
          speed: 0.5,
          repeatAlong: 4,
          repeatAcross: 1,
          action: "toggle"
        }
      ]
    });

    expect(editor.dispatch({
      type: "set-timelines",
      timelines: [
        // 1. Back-to-back window [0, 1] + toggle at t=1.0
        {
          id: "tl-back-to-back",
          name: "Back-to-back Toggle",
          durationSeconds: 2,
          tracks: [],
          actions: [
            { id: "b1", kind: "node-motion", nodeId: "pipe", motionId: "uv-cold", startTimeSeconds: 0, durationSeconds: 1 },
            { id: "b2", kind: "node-motion", nodeId: "pipe", motionId: "uv-cold-toggle", startTimeSeconds: 1 }
          ]
        },
        // 2. Windowed start [0, 1] extended by indefinite same-motion start at t=0.5
        {
          id: "tl-extend",
          name: "Extend Window",
          durationSeconds: 1.5,
          tracks: [],
          actions: [
            { id: "e1", kind: "node-motion", nodeId: "pipe", motionId: "uv-cold", startTimeSeconds: 0, durationSeconds: 1 },
            { id: "e2", kind: "node-motion", nodeId: "pipe", motionId: "uv-cold", startTimeSeconds: 0.5 }
          ]
        },
        // 3. Whole-node UV at t=0 + HotSlot texture UV at t=0.5 (single-slot ColdSlot claim must NOT kill HotSlot!)
        {
          id: "tl-whole-and-hot",
          name: "Whole and Hot",
          durationSeconds: 2,
          tracks: [],
          actions: [
            { id: "wh-all", kind: "node-motion", nodeId: "pipe", motionId: "uv-all", startTimeSeconds: 0 },
            { id: "wh-hot", kind: "node-motion", nodeId: "pipe", motionId: "uv-hot-tex", startTimeSeconds: 0.5 }
          ]
        },
        // 4. HotSlot texture timeline for standalone stop/toggle/handoff tests
        {
          id: "tl-hot-only",
          name: "Hot Only",
          durationSeconds: 1,
          tracks: [],
          actions: [
            { id: "ho-1", kind: "node-motion", nodeId: "pipe", motionId: "uv-hot-tex", startTimeSeconds: 0 }
          ]
        },
        // 5. Second HotSlot texture timeline to test cross-timeline texture phase handoff
        {
          id: "tl-hot-handoff",
          name: "Hot Handoff",
          durationSeconds: 2,
          tracks: [],
          actions: [
            { id: "hh-1", kind: "node-motion", nodeId: "pipe", motionId: "uv-hot-tex", startTimeSeconds: 0 }
          ]
        }
      ]
    }).ok).toBe(true);

    const hotTexture = new Texture();
    hotTexture.wrapS = ClampToEdgeWrapping;
    hotTexture.wrapT = ClampToEdgeWrapping;
    const coldMat = new MeshStandardMaterial({ name: "ColdSlot", color: "#94a3b8" });
    const hotMat = new MeshStandardMaterial({ name: "HotSlot", color: "#cbd5e1", map: hotTexture });
    const dualGeom = new BoxGeometry(2, 1, 1);
    dualGeom.clearGroups();
    dualGeom.addGroup(0, 18, 0);
    dualGeom.addGroup(18, 18, 1);
    const dualMesh = new Mesh(dualGeom, [coldMat, hotMat]);
    dualMesh.name = "DualPipe";

    const frames = new Map<number, FrameRequestCallback>();
    let nextHandle = 1;
    const runtime = editor.mountRuntime({
      container: document.createElement("div"),
      resolver: new AssetResolverBridge((asset) => ({ uri: `/${asset.id}.glb` })),
      loader: {
        load: async () => {
          const group = new Group();
          group.add(dualMesh);
          return group;
        }
      },
      rendererFactory: (): RendererLike => ({
        domElement: document.createElement("canvas"),
        setSize() {},
        render() {},
        dispose() {}
      }),
      scheduleFrame: (cb) => {
        const id = nextHandle++;
        frames.set(id, cb);
        return id;
      },
      cancelFrame: (id) => {
        frames.delete(id);
      }
    });
    const flushFrame = (timeMs: number) => {
      const pending = [...frames.entries()];
      frames.clear();
      for (const [, cb] of pending) cb(timeMs);
    };
    const findPipeOverlays = () => {
      const matches: Mesh[] = [];
      runtime.scene.traverse((obj) => {
        if (obj instanceof Mesh && obj.userData?.runtimeMotionEffect === "uv-motion" && obj.userData?.nodeId === "pipe") {
          matches.push(obj);
        }
      });
      return matches;
    };
    const readOverlayShader = (overlay: Mesh): ShaderMaterial => (
      Array.isArray(overlay.material)
        ? overlay.material.find((mat): mat is ShaderMaterial => mat instanceof ShaderMaterial)!
        : overlay.material as ShaderMaterial
    );

    await runtime.project();

    // 1. Back-to-back window [0, 1] + toggle at t=1.0 -> toggle turns ON at t=1.5 (phase 0.25, color #22c55e)
    expect(runtime.seekTimelinePreview?.("tl-back-to-back", 1.5)).toBe(true);
    const b2bOverlays = findPipeOverlays();
    expect(b2bOverlays).toHaveLength(1);
    expect((readOverlayShader(b2bOverlays[0]!).uniforms.uColor!.value as Color).getHexString()).toBe("22c55e");
    expect(readOverlayShader(b2bOverlays[0]!).uniforms.uPhase!.value).toBeCloseTo(0.25, 4);
    runtime.stopTimelinePreview?.();

    // 2. Extending windowed start with indefinite same-motion start flows continuously past durationSeconds
    runtime.setPresentationMode?.(true);
    expect(runtime.triggerPresentationTimeline?.("tl-extend")).toBe(true);
    flushFrame(0);
    flushFrame(2000); // t=2.0s (past duration=1.5s) -> elapsed 2.0s * 0.5 = 1.0 -> wrap 0, then at 2.4s -> 0.2
    flushFrame(2400);
    expect(findPipeOverlays()).toHaveLength(1);
    expect(readOverlayShader(findPipeOverlays()[0]!).uniforms.uPhase!.value).toBeCloseTo(0.2, 3);
    runtime.setPresentationMode?.(false);

    // 3. Single-slot ColdSlot claim against tl-whole-and-hot yields whole-node WITHOUT killing sibling HotSlot!
    runtime.setPresentationMode?.(true);
    expect(runtime.triggerPresentationTimeline?.("tl-whole-and-hot")).toBe(true);
    flushFrame(0);
    // Standalone ColdSlot claims uv-motion:coldSlot at t=0.25 -> yields whole-node action, leaves HotSlot scheduled at t=0.5 intact!
    expect(runtime.triggerPresentationNode?.("pipe", "uv-cold")).toBe(true);
    flushFrame(0);
    flushFrame(1000); // t=1.0s: ColdSlot standalone active AND tl-whole-and-hot's HotSlot texture active (elapsed 0.5s -> offset 0.75)!
    expect(findPipeOverlays()).toHaveLength(1);
    expect(findPipeOverlays()[0]!.userData.materialSlotKey).toBe(coldSlotKey);
    expect((dualMesh.material as MeshStandardMaterial[])[1]!.map).not.toBe(hotTexture);
    expect((dualMesh.material as MeshStandardMaterial[])[1]!.map!.offset.x).toBeCloseTo(0.75, 3);
    runtime.setPresentationMode?.(false);

    // 4. Standalone stop freezes timeline texture in place; cross-timeline handoff preserves phase!
    runtime.setPresentationMode?.(true);
    expect(runtime.triggerPresentationTimeline?.("tl-hot-only")).toBe(true);
    flushFrame(0);
    flushFrame(1400); // t=1.4s (post-end of 1s timeline!) -> phase 0.7 -> offset 0.3
    expect((dualMesh.material as MeshStandardMaterial[])[1]!.map!.offset.x).toBeCloseTo(0.3, 3);

    // Triggering tl-hot-handoff continues smoothly from live phase 0.7 (not snapping to 0)!
    expect(runtime.triggerPresentationTimeline?.("tl-hot-handoff")).toBe(true);
    flushFrame(1400);
    flushFrame(1600); // +0.2s * 0.5 = +0.1 -> phase 0.8 -> offset 0.2!
    expect((dualMesh.material as MeshStandardMaterial[])[1]!.map!.offset.x).toBeCloseTo(0.2, 3);

    // Standalone 'stop' freezes timeline texture in place at offset 0.2 instead of snapping to 0!
    expect(runtime.triggerPresentationNode?.("pipe", "uv-hot-stop")).toBe(true);
    flushFrame(2200);
    expect((dualMesh.material as MeshStandardMaterial[])[1]!.map!.offset.x).toBeCloseTo(0.2, 3);

    // Restarting tl-hot-only continues smoothly from frozen standalone phase 0.2 -> phase 0.8 + 0.1 = 0.9 -> offset 0.1!
    expect(runtime.triggerPresentationTimeline?.("tl-hot-only")).toBe(true);
    flushFrame(2200);
    flushFrame(2400);
    expect((dualMesh.material as MeshStandardMaterial[])[1]!.map!.offset.x).toBeCloseTo(0.1, 3);

    // Standalone 'toggle' on running timeline toggles it OFF in place at offset 0.1!
    expect(runtime.triggerPresentationNode?.("pipe", "uv-hot-toggle")).toBe(true);
    flushFrame(3000);
    expect((dualMesh.material as MeshStandardMaterial[])[1]!.map!.offset.x).toBeCloseTo(0.1, 3);

    runtime.setPresentationMode?.(false);
    expect(dualMesh.material).toEqual([coldMat, hotMat]);
    expect(hotTexture.offset.x).toBeCloseTo(0, 5);
    editor.dispose();
  });

  it("provides beginner-friendly track seeding, timeline rename, ruler ticks, and drag-move/resize helpers", () => {
    const editor = createMultiNodeEditor();
    editor.dispatch({
      type: "create-camera-view",
      view: {
        id: "cam-front",
        name: "Front View",
        projection: { kind: "perspective", fov: 45 },
        position: [0, 3, 8],
        target: [0, 0, 0],
        near: 0.1,
        far: 100
      }
    });

    const created = createDefaultSceneTimeline([]);
    let timelines = [created];

    // Rename validation
    expect(updateTimelineName(timelines, created.id, "   ")).toBeNull();
    const renamed = updateTimelineName(timelines, created.id, "  Startup Demo  ");
    expect(renamed?.[0]?.name).toBe("Startup Demo");
    timelines = renamed!;

    // Auto-seeded property track creates 0s and 2s keyframes atomically
    const seeded = addTimelinePropertyTrackWithDefaults(timelines, created.id, editor.getSnapshot(), "door", "position");
    expect(seeded).not.toBeNull();
    expect(seeded!.timelines[0]!.tracks).toHaveLength(1);
    const track = seeded!.timelines[0]!.tracks[0]!;
    expect(track.keyframes).toHaveLength(2);
    expect(track.keyframes[0]!.id).toBe(seeded!.startKeyframeId);
    expect(track.keyframes[0]!.timeSeconds).toBe(0);
    expect(track.keyframes[1]!.id).toBe(seeded!.endKeyframeId);
    expect(track.keyframes[1]!.timeSeconds).toBe(2);
    timelines = seeded!.timelines;

    // Move keyframe via numeric helper, rejecting duplicate timestamp collisions
    expect(moveTimelineKeyframeTime(timelines, created.id, track.id, seeded!.endKeyframeId, 0)).toBeNull();
    const movedKf = moveTimelineKeyframeTime(timelines, created.id, track.id, seeded!.endKeyframeId, 3.5);
    expect(movedKf?.[0]?.tracks[0]?.keyframes[1]?.timeSeconds).toBe(3.5);
    timelines = movedKf!;

    // Add camera action and move/resize via numeric helpers
    const addedCam = addTimelineCameraTransitionAction(timelines, created.id, editor.getSnapshot(), "cam-front", 0, { durationSeconds: 1 });
    expect(addedCam).not.toBeNull();
    const movedCam = moveTimelineActionStartTime(addedCam!.timelines, created.id, addedCam!.actionId, 1.2, editor.getSnapshot());
    expect(movedCam?.[0]?.actions?.[0]?.startTimeSeconds).toBe(1.2);
    const resizedCam = resizeTimelineActionDuration(movedCam!, created.id, addedCam!.actionId, 2.4);
    expect(resizedCam?.[0]?.actions?.[0]?.durationSeconds).toBe(2.4);

    // Ruler ticks and snapping stay clean and readable
    expect(getTimelineRulerTicks(5)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(getTimelineRulerTicks(2)).toEqual([0, 0.5, 1, 1.5, 2]);
    expect(getTimelineRulerTicks(10)).toEqual([0, 2, 4, 6, 8, 10]);
    expect(snapTimelineTime(1.24, 5, 0.1)).toBe(1.2);
    expect(snapTimelineTime(-0.5, 5, 0.1)).toBe(0);
    expect(snapTimelineTime(9, 5, 0.1)).toBe(5);
    editor.dispose();
  });
});
