import {
  AnimationClip,
  BoxGeometry,
  Color,
  Group,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  ShaderMaterial,
  Vector3,
  VectorKeyframeTrack
} from "three";
import { describe, expect, it } from "vitest";
import {
  addOrUpdateTimelineKeyframeAtTime,
  addTimelineCameraTransitionAction,
  addTimelineNodeMotionAction,
  addTimelinePropertyTrack,
  AssetResolverBridge,
  buildDataConfigProblems,
  createDefaultSceneTimeline,
  createEditor,
  evaluateTimelineAtTime,
  getAvailableTimelinePropertiesForNode,
  getSceneTimelines,
  getTimelineActionNodeMotionCandidates,
  getTimelineCameraViewCandidates,
  getTimelineTrackNodeCandidates,
  removeTimelineAction,
  removeTimelineKeyframe,
  updateTimelineActionDuration,
  updateTimelineActionStartTime,
  updateTimelineCameraActionEasing,
  updateTimelineDuration,
  updateTimelineKeyframeColor,
  updateTimelineKeyframeEasing,
  updateTimelineKeyframeOpacity,
  updateTimelineKeyframeTime,
  updateTimelineKeyframeVectorAxis,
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

    // Apply live data mapping (rotation=45deg) and live data color (#ff0000).
    runtime.setDataMotionMappings?.([{
      nodeId: "door",
      property: "rotation",
      axis: "y",
      value: 45
    }]);
    runtime.setDataColors?.([{
      objectNodeId: "door",
      color: "#ff0000"
    }]);

    // Scrub timeline to t=1: rotation stays at 45deg (data mapping wins), color stays at #ff0000 (data color wins),
    // while position (2) and opacity (0.65) are driven by the timeline!
    expect(runtime.seekTimelinePreview?.("tl-ctrl", 1)).toBe(true);
    expect(doorObj.rotation.y).toBeCloseTo(Math.PI / 4, 5);
    expect(doorObj.position.x).toBeCloseTo(2, 5);
    expect((doorMesh.material as MeshStandardMaterial).color.getHexString()).toBe("ff0000");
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
});
