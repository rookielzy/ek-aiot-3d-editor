import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial } from "three";
import { describe, expect, it } from "vitest";
import {
  addOrUpdateTimelineKeyframeAtTime,
  addTimelinePropertyTrack,
  AssetResolverBridge,
  buildDataConfigProblems,
  createDefaultSceneTimeline,
  createEditor,
  evaluateTimelineAtTime,
  getAvailableTimelinePropertiesForNode,
  getSceneTimelines,
  getTimelineTrackNodeCandidates,
  removeTimelineKeyframe,
  updateTimelineDuration,
  updateTimelineKeyframeColor,
  updateTimelineKeyframeEasing,
  updateTimelineKeyframeOpacity,
  updateTimelineKeyframeTime,
  updateTimelineKeyframeVectorAxis,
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
