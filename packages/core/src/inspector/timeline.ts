import { Euler } from "three";
import type { EditorRuntime } from "../runtime/editor-runtime";
import {
  cloneNodeMotionTrigger,
  getNodeMotions,
  isNodeMotionEasing,
  isNodeMotionTrigger,
  isTriggerableNodeMotion,
  supportsNodeMotion,
  type NodeMotionEasing,
  type NodeMotionTrigger,
  type TriggerableNodeMotion
} from "../snapshot/node-motion";
import { isColorString } from "../snapshot/primitives";
import {
  cloneSceneTimelines,
  evaluateTimelineTrackAtTime,
  getSupportedTimelineProperties,
  getTimelineActions,
  isTimelineDuration,
  isTimelineOpacityValue,
  isTimelineTime,
  resolveTimelineActionNaturalDurationSeconds,
  resolveTimelineCameraActionView,
  resolveTimelineNodeMotionAction,
  supportsTimelineProperty,
  type SceneTimeline,
  type TimelineCameraTransitionAction,
  type TimelineEvaluatedTrackValue,
  type TimelineKeyframeProperty,
  type TimelineNodeMotionAction,
  type TimelinePropertyTrack,
  type TimelineVectorValue
} from "../snapshot/timeline";
import type { SceneNode, SceneSnapshot } from "../snapshot/types";

const RAD_TO_DEG = 180 / Math.PI;
const DEFAULT_TIMELINE_DURATION_SECONDS = 5;

export interface TimelineTrackNodeCandidate {
  id: string;
  name: string;
  properties: readonly TimelineKeyframeProperty[];
}

export interface TimelineActionNodeMotionCandidate {
  key: string;
  nodeId: string;
  nodeName: string;
  motionIndex: number;
  motionId?: string;
  motionKind: TriggerableNodeMotion["kind"];
  motion: TriggerableNodeMotion;
}

export interface TimelineCameraViewCandidate {
  id: string;
  name: string;
}

export function getTimelineActionNodeMotionCandidates(
  snapshot: SceneSnapshot
): TimelineActionNodeMotionCandidate[] {
  const result: TimelineActionNodeMotionCandidate[] = [];
  const visited = new Set<string>();
  const visit = (nodeId: string) => {
    if (visited.has(nodeId)) return;
    visited.add(nodeId);
    const node = snapshot.nodes[nodeId];
    if (!node) return;
    if (supportsNodeMotion(node)) {
      const motions = getNodeMotions(node);
      for (let motionIndex = 0; motionIndex < motions.length; motionIndex += 1) {
        const motion = motions[motionIndex]!;
        if (!isTriggerableNodeMotion(motion)) continue;
        result.push({
          key: motion.id ? `${node.id}\0id:${motion.id}` : `${node.id}\0idx:${motionIndex}`,
          nodeId: node.id,
          nodeName: node.name || node.id,
          motionIndex,
          ...(motion.id ? { motionId: motion.id } : {}),
          motionKind: motion.kind,
          motion
        });
      }
    }
    for (const childId of node.children) {
      visit(childId);
    }
  };
  for (const rootId of snapshot.rootNodeIds) {
    visit(rootId);
  }
  for (const node of Object.values(snapshot.nodes)) {
    visit(node.id);
  }
  return result;
}

export function getTimelineCameraViewCandidates(
  snapshot: Pick<SceneSnapshot, "cameras">
): TimelineCameraViewCandidate[] {
  return Object.values(snapshot.cameras).map((view) => ({
    id: view.id,
    name: view.name || view.id
  }));
}

export function getTimelineTrackNodeCandidates(snapshot: SceneSnapshot): TimelineTrackNodeCandidate[] {
  const result: TimelineTrackNodeCandidate[] = [];
  const visited = new Set<string>();
  const visit = (nodeId: string) => {
    if (visited.has(nodeId)) return;
    visited.add(nodeId);
    const node = snapshot.nodes[nodeId];
    if (!node) return;
    const properties = getSupportedTimelineProperties(node);
    if (properties.length > 0) {
      result.push({ id: node.id, name: node.name || node.id, properties });
    }
    for (const childId of node.children) {
      visit(childId);
    }
  };
  for (const rootId of snapshot.rootNodeIds) {
    visit(rootId);
  }
  for (const node of Object.values(snapshot.nodes)) {
    visit(node.id);
  }
  return result;
}

export function getAvailableTimelinePropertiesForNode(
  snapshot: SceneSnapshot,
  timeline: SceneTimeline,
  nodeId: string
): readonly TimelineKeyframeProperty[] {
  const node = snapshot.nodes[nodeId];
  const supported = getSupportedTimelineProperties(node);
  const used = new Set(
    timeline.tracks
      .filter((track) => track.nodeId === nodeId)
      .map((track) => track.property)
  );
  return supported.filter((property) => !used.has(property));
}

export function createDefaultSceneTimeline(
  existing: readonly SceneTimeline[],
  options: { name?: string; durationSeconds?: number } = {}
): SceneTimeline {
  const id = createUniqueId("timeline", existing.map((entry) => entry.id));
  const index = existing.length + 1;
  return {
    id,
    name: options.name?.trim() || `Timeline ${index}`,
    durationSeconds: isTimelineDuration(options.durationSeconds)
      ? options.durationSeconds
      : DEFAULT_TIMELINE_DURATION_SECONDS,
    tracks: []
  };
}

export function createDefaultTimelineKeyframeValue(
  snapshot: SceneSnapshot,
  nodeId: string,
  property: TimelineKeyframeProperty,
  runtime?: EditorRuntime | null
): TimelineVectorValue | string | number {
  const node = snapshot.nodes[nodeId];
  if (property === "color") {
    const runtimeColor = runtime?.readNodeMaterialSnapshot?.(nodeId)?.color;
    if (runtimeColor && isColorString(runtimeColor)) return runtimeColor;
    const authored = findAuthoredMaterialForNode(snapshot, node);
    if (authored?.color && isColorString(authored.color)) return authored.color;
    return "#ffffff";
  }
  if (property === "opacity") {
    const runtimeOpacity = runtime?.readNodeMaterialSnapshot?.(nodeId)?.opacity;
    if (runtimeOpacity !== undefined && isTimelineOpacityValue(runtimeOpacity)) {
      return roundDisplayNumber(runtimeOpacity, 3);
    }
    const authored = findAuthoredMaterialForNode(snapshot, node);
    if (authored?.opacity !== undefined && isTimelineOpacityValue(authored.opacity)) {
      return roundDisplayNumber(authored.opacity, 3);
    }
    return 1;
  }

  const runtimeObject = runtime?.getNodeTarget(nodeId);
  if (runtimeObject) {
    if (property === "position") {
      return [
        roundDisplayNumber(runtimeObject.position.x, 3),
        roundDisplayNumber(runtimeObject.position.y, 3),
        roundDisplayNumber(runtimeObject.position.z, 3)
      ];
    }
    if (property === "rotation") {
      const euler = new Euler().setFromQuaternion(runtimeObject.quaternion, "XYZ");
      return [
        roundDisplayNumber(euler.x * RAD_TO_DEG, 2),
        roundDisplayNumber(euler.y * RAD_TO_DEG, 2),
        roundDisplayNumber(euler.z * RAD_TO_DEG, 2)
      ];
    }
    return [
      roundDisplayNumber(runtimeObject.scale.x, 3),
      roundDisplayNumber(runtimeObject.scale.y, 3),
      roundDisplayNumber(runtimeObject.scale.z, 3)
    ];
  }

  const transform = node && "transform" in node ? node.transform : undefined;
  if (property === "position") {
    const p = transform?.position ?? [0, 0, 0];
    return [p[0], p[1], p[2]];
  }
  if (property === "rotation") {
    const r = transform?.rotation ?? [0, 0, 0];
    return [
      roundDisplayNumber(r[0] * RAD_TO_DEG, 2),
      roundDisplayNumber(r[1] * RAD_TO_DEG, 2),
      roundDisplayNumber(r[2] * RAD_TO_DEG, 2)
    ];
  }
  const s = transform?.scale ?? [1, 1, 1];
  return [s[0], s[1], s[2]];
}

export function addTimelinePropertyTrack(
  timelines: readonly SceneTimeline[],
  timelineId: string,
  snapshot: SceneSnapshot,
  nodeId: string,
  property: TimelineKeyframeProperty
): { timelines: SceneTimeline[]; trackId: string } | null {
  const next = cloneSceneTimelines(timelines);
  const timeline = next.find((entry) => entry.id === timelineId);
  if (!timeline) return null;
  if (!supportsTimelineProperty(snapshot.nodes[nodeId], property)) return null;
  if (timeline.tracks.some((track) => track.nodeId === nodeId && track.property === property)) {
    return null;
  }
  const trackId = createUniqueId("track", timeline.tracks.map((track) => track.id));
  const track: TimelinePropertyTrack = property === "color"
    ? { id: trackId, kind: "property", nodeId, property: "color", keyframes: [] }
    : property === "opacity"
      ? { id: trackId, kind: "property", nodeId, property: "opacity", keyframes: [] }
      : { id: trackId, kind: "property", nodeId, property, keyframes: [] };
  timeline.tracks.push(track);
  return { timelines: next, trackId };
}

export function addTimelinePropertyTrackWithDefaults(
  timelines: readonly SceneTimeline[],
  timelineId: string,
  snapshot: SceneSnapshot,
  nodeId: string,
  property: TimelineKeyframeProperty,
  options: { runtime?: EditorRuntime | null; endTimeSeconds?: number } = {}
): { timelines: SceneTimeline[]; trackId: string; startKeyframeId: string; endKeyframeId: string } | null {
  const added = addTimelinePropertyTrack(timelines, timelineId, snapshot, nodeId, property);
  if (!added) return null;
  const timeline = added.timelines.find((entry) => entry.id === timelineId);
  const track = timeline?.tracks.find((entry) => entry.id === added.trackId);
  if (!timeline || !track) return null;

  const requestedEnd = options.endTimeSeconds;
  const endTime = requestedEnd !== undefined && isTimelineDuration(requestedEnd)
    ? roundDisplayNumber(requestedEnd, 3)
    : roundDisplayNumber(Math.min(2, timeline.durationSeconds), 3);

  const initialValue = createDefaultTimelineKeyframeValue(snapshot, nodeId, property, options.runtime);
  const startKeyframeId = "kf-1";
  const endKeyframeId = "kf-2";

  if (track.property === "color") {
    const colorValue = initialValue as string;
    track.keyframes.push(
      { id: startKeyframeId, timeSeconds: 0, value: colorValue, easing: "linear" },
      { id: endKeyframeId, timeSeconds: endTime, value: colorValue, easing: "linear" }
    );
  } else if (track.property === "opacity") {
    const opacityValue = initialValue as number;
    track.keyframes.push(
      { id: startKeyframeId, timeSeconds: 0, value: opacityValue, easing: "linear" },
      { id: endKeyframeId, timeSeconds: endTime, value: opacityValue, easing: "linear" }
    );
  } else {
    const vecValue = initialValue as TimelineVectorValue;
    track.keyframes.push(
      { id: startKeyframeId, timeSeconds: 0, value: [vecValue[0], vecValue[1], vecValue[2]], easing: "linear" },
      { id: endKeyframeId, timeSeconds: endTime, value: [vecValue[0], vecValue[1], vecValue[2]], easing: "linear" }
    );
  }

  if (endTime > timeline.durationSeconds) {
    timeline.durationSeconds = endTime;
  }
  return {
    timelines: added.timelines,
    trackId: added.trackId,
    startKeyframeId,
    endKeyframeId
  };
}

export function removeTimelineTrack(
  timelines: readonly SceneTimeline[],
  timelineId: string,
  trackId: string
): SceneTimeline[] {
  const next = cloneSceneTimelines(timelines);
  const timeline = next.find((entry) => entry.id === timelineId);
  if (!timeline) return next;
  timeline.tracks = timeline.tracks.filter((track) => track.id !== trackId);
  return next;
}

export function addOrUpdateTimelineKeyframeAtTime(
  timelines: readonly SceneTimeline[],
  timelineId: string,
  trackId: string,
  timeSeconds: number,
  snapshot: SceneSnapshot,
  runtime?: EditorRuntime | null
): { timelines: SceneTimeline[]; keyframeId: string } | null {
  if (!isTimelineTime(timeSeconds)) return null;
  const roundedTime = roundDisplayNumber(timeSeconds, 3);
  const next = cloneSceneTimelines(timelines);
  const timeline = next.find((entry) => entry.id === timelineId);
  const track = timeline?.tracks.find((entry) => entry.id === trackId);
  if (!timeline || !track) return null;

  const existing = track.keyframes.find((kf) => Math.abs(kf.timeSeconds - roundedTime) < 1e-6);
  if (existing) {
    return { timelines: next, keyframeId: existing.id };
  }

  const keyframeId = createUniqueId("kf", track.keyframes.map((kf) => kf.id));
  const evaluated = evaluateTimelineTrackAtTime(track, roundedTime);

  if (track.property === "color") {
    const value = evaluated && evaluated.property === "color"
      ? evaluated.value
      : createDefaultTimelineKeyframeValue(snapshot, track.nodeId, "color", runtime) as string;
    track.keyframes.push({ id: keyframeId, timeSeconds: roundedTime, value, easing: "linear" });
    track.keyframes.sort((a, b) => a.timeSeconds - b.timeSeconds);
  } else if (track.property === "opacity") {
    const value = evaluated && evaluated.property === "opacity"
      ? roundDisplayNumber(evaluated.value, 3)
      : createDefaultTimelineKeyframeValue(snapshot, track.nodeId, "opacity", runtime) as number;
    track.keyframes.push({ id: keyframeId, timeSeconds: roundedTime, value, easing: "linear" });
    track.keyframes.sort((a, b) => a.timeSeconds - b.timeSeconds);
  } else {
    const value = evaluated && evaluated.property === track.property
      ? [
        roundDisplayNumber(evaluated.value[0], 3),
        roundDisplayNumber(evaluated.value[1], 3),
        roundDisplayNumber(evaluated.value[2], 3)
      ] as TimelineVectorValue
      : createDefaultTimelineKeyframeValue(snapshot, track.nodeId, track.property, runtime) as TimelineVectorValue;
    track.keyframes.push({ id: keyframeId, timeSeconds: roundedTime, value, easing: "linear" });
    track.keyframes.sort((a, b) => a.timeSeconds - b.timeSeconds);
  }

  if (roundedTime > timeline.durationSeconds) {
    timeline.durationSeconds = roundedTime;
  }
  return { timelines: next, keyframeId };
}

export function updateTimelineKeyframeTime(
  timelines: readonly SceneTimeline[],
  timelineId: string,
  trackId: string,
  keyframeId: string,
  rawInput: string
): SceneTimeline[] | null {
  const parsed = parseStrictFiniteNumber(rawInput);
  if (parsed === null || !isTimelineTime(parsed)) return null;
  const rounded = roundDisplayNumber(parsed, 3);
  const next = cloneSceneTimelines(timelines);
  const timeline = next.find((entry) => entry.id === timelineId);
  const track = timeline?.tracks.find((entry) => entry.id === trackId);
  if (!timeline || !track) return null;
  const target = track.keyframes.find((kf) => kf.id === keyframeId);
  if (!target) return null;
  if (track.keyframes.some((kf) => kf.id !== keyframeId && kf.timeSeconds === rounded)) {
    return null;
  }
  target.timeSeconds = rounded;
  track.keyframes.sort((a, b) => a.timeSeconds - b.timeSeconds);
  if (rounded > timeline.durationSeconds) {
    timeline.durationSeconds = rounded;
  }
  return next;
}

export function updateTimelineKeyframeEasing(
  timelines: readonly SceneTimeline[],
  timelineId: string,
  trackId: string,
  keyframeId: string,
  easing: string
): SceneTimeline[] | null {
  if (!isNodeMotionEasing(easing)) return null;
  const next = cloneSceneTimelines(timelines);
  const track = next.find((entry) => entry.id === timelineId)?.tracks.find((entry) => entry.id === trackId);
  const target = track?.keyframes.find((kf) => kf.id === keyframeId);
  if (!target) return null;
  target.easing = easing as NodeMotionEasing;
  return next;
}

export function updateTimelineKeyframeVectorAxis(
  timelines: readonly SceneTimeline[],
  timelineId: string,
  trackId: string,
  keyframeId: string,
  axisIndex: 0 | 1 | 2,
  rawInput: string
): SceneTimeline[] | null {
  const parsed = parseStrictFiniteNumber(rawInput);
  if (parsed === null) return null;
  const next = cloneSceneTimelines(timelines);
  const track = next.find((entry) => entry.id === timelineId)?.tracks.find((entry) => entry.id === trackId);
  if (!track || track.property === "color" || track.property === "opacity") return null;
  const target = track.keyframes.find((kf) => kf.id === keyframeId);
  if (!target) return null;
  target.value[axisIndex] = parsed;
  return next;
}

export function updateTimelineKeyframeColor(
  timelines: readonly SceneTimeline[],
  timelineId: string,
  trackId: string,
  keyframeId: string,
  rawInput: string
): SceneTimeline[] | null {
  const trimmed = rawInput.trim();
  if (!isColorString(trimmed)) return null;
  const next = cloneSceneTimelines(timelines);
  const track = next.find((entry) => entry.id === timelineId)?.tracks.find((entry) => entry.id === trackId);
  if (!track || track.property !== "color") return null;
  const target = track.keyframes.find((kf) => kf.id === keyframeId);
  if (!target) return null;
  target.value = trimmed.toLowerCase();
  return next;
}

export function updateTimelineKeyframeOpacity(
  timelines: readonly SceneTimeline[],
  timelineId: string,
  trackId: string,
  keyframeId: string,
  rawInput: string
): SceneTimeline[] | null {
  const parsed = parseStrictFiniteNumber(rawInput);
  if (parsed === null || !isTimelineOpacityValue(parsed)) return null;
  const next = cloneSceneTimelines(timelines);
  const track = next.find((entry) => entry.id === timelineId)?.tracks.find((entry) => entry.id === trackId);
  if (!track || track.property !== "opacity") return null;
  const target = track.keyframes.find((kf) => kf.id === keyframeId);
  if (!target) return null;
  target.value = parsed;
  return next;
}

export function removeTimelineKeyframe(
  timelines: readonly SceneTimeline[],
  timelineId: string,
  trackId: string,
  keyframeId: string
): SceneTimeline[] {
  const next = cloneSceneTimelines(timelines);
  const track = next.find((entry) => entry.id === timelineId)?.tracks.find((entry) => entry.id === trackId);
  if (!track) return next;
  const keep = <T extends { id: string }>(items: T[]): T[] => items.filter((kf) => kf.id !== keyframeId);
  if (track.property === "color") track.keyframes = keep(track.keyframes);
  else if (track.property === "opacity") track.keyframes = keep(track.keyframes);
  else track.keyframes = keep(track.keyframes);
  return next;
}

export function updateTimelineDuration(
  timelines: readonly SceneTimeline[],
  timelineId: string,
  rawInput: string
): SceneTimeline[] | null {
  const parsed = parseStrictFiniteNumber(rawInput);
  if (parsed === null || !isTimelineDuration(parsed)) return null;
  const next = cloneSceneTimelines(timelines);
  const timeline = next.find((entry) => entry.id === timelineId);
  if (!timeline) return null;
  timeline.durationSeconds = parsed;
  return next;
}

export function updateTimelineName(
  timelines: readonly SceneTimeline[],
  timelineId: string,
  rawName: string
): SceneTimeline[] | null {
  const trimmed = rawName.trim();
  if (trimmed.length === 0) return null;
  const next = cloneSceneTimelines(timelines);
  const timeline = next.find((entry) => entry.id === timelineId);
  if (!timeline) return null;
  timeline.name = trimmed;
  return next;
}

export function getTimelineRulerTicks(durationSeconds: number): number[] {
  const safeDuration = Number.isFinite(durationSeconds) && durationSeconds > 0
    ? durationSeconds
    : DEFAULT_TIMELINE_DURATION_SECONDS;
  const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60];
  let step = steps.find((candidate) => safeDuration / candidate <= 8);
  if (!step) {
    step = Math.ceil(safeDuration / 6);
  }
  const ticks: number[] = [];
  const count = Math.floor(safeDuration / step + 1e-6);
  for (let index = 0; index <= count; index += 1) {
    const value = roundDisplayNumber(index * step, 3);
    if (value <= safeDuration + 1e-6) {
      ticks.push(value);
    }
  }
  const last = ticks[ticks.length - 1] ?? 0;
  if (safeDuration - last >= step * 0.45) {
    ticks.push(roundDisplayNumber(safeDuration, 3));
  }
  return ticks;
}

export function snapTimelineTime(
  timeSeconds: number,
  maxSeconds: number,
  stepSeconds = 0.1
): number {
  if (!Number.isFinite(timeSeconds)) return 0;
  const safeMax = Number.isFinite(maxSeconds) && maxSeconds > 0 ? maxSeconds : 0;
  const clamped = Math.min(Math.max(timeSeconds, 0), safeMax);
  if (!Number.isFinite(stepSeconds) || stepSeconds <= 0) {
    return roundDisplayNumber(clamped, 3);
  }
  const snapped = Math.round(clamped / stepSeconds) * stepSeconds;
  return roundDisplayNumber(Math.min(Math.max(snapped, 0), safeMax), 3);
}

export function moveTimelineKeyframeTime(
  timelines: readonly SceneTimeline[],
  timelineId: string,
  trackId: string,
  keyframeId: string,
  nextTimeSeconds: number
): SceneTimeline[] | null {
  if (!isTimelineTime(nextTimeSeconds)) return null;
  return updateTimelineKeyframeTime(timelines, timelineId, trackId, keyframeId, String(roundDisplayNumber(nextTimeSeconds, 3)));
}

export function moveTimelineActionStartTime(
  timelines: readonly SceneTimeline[],
  timelineId: string,
  actionId: string,
  nextStartTimeSeconds: number,
  snapshot?: Pick<SceneSnapshot, "nodes"> & Partial<Pick<SceneSnapshot, "objects" | "assets">>
): SceneTimeline[] | null {
  if (!isTimelineTime(nextStartTimeSeconds)) return null;
  return updateTimelineActionStartTime(timelines, timelineId, actionId, String(roundDisplayNumber(nextStartTimeSeconds, 3)), snapshot);
}

export function resizeTimelineActionDuration(
  timelines: readonly SceneTimeline[],
  timelineId: string,
  actionId: string,
  nextDurationSeconds: number
): SceneTimeline[] | null {
  if (!isTimelineDuration(nextDurationSeconds)) return null;
  return updateTimelineActionDuration(timelines, timelineId, actionId, String(roundDisplayNumber(nextDurationSeconds, 3)));
}

export function removeSceneTimeline(
  timelines: readonly SceneTimeline[],
  timelineId: string
): SceneTimeline[] {
  return cloneSceneTimelines(timelines).filter((entry) => entry.id !== timelineId);
}

export function addTimelineNodeMotionAction(
  timelines: readonly SceneTimeline[],
  timelineId: string,
  snapshot: SceneSnapshot,
  nodeId: string,
  motionIdOrIndex: string | number,
  startTimeSeconds: number,
  options: { durationSeconds?: number } = {}
): { timelines: SceneTimeline[]; actionId: string } | null {
  if (!isTimelineTime(startTimeSeconds)) return null;
  if (options.durationSeconds !== undefined && !isTimelineDuration(options.durationSeconds)) return null;
  const roundedStart = roundDisplayNumber(startTimeSeconds, 3);
  const next = cloneSceneTimelines(timelines);
  const timeline = next.find((entry) => entry.id === timelineId);
  if (!timeline) return null;

  const ref = typeof motionIdOrIndex === "string"
    ? { nodeId, motionId: motionIdOrIndex }
    : { nodeId, motionIndex: motionIdOrIndex };
  const resolved = resolveTimelineNodeMotionAction(snapshot, ref);
  if (!resolved) return null;

  const existingActions = timeline.actions ?? [];
  const actionId = createUniqueId("action", existingActions.map((entry) => entry.id));
  const action: TimelineNodeMotionAction = {
    id: actionId,
    kind: "node-motion",
    nodeId,
    ...(resolved.motion.id ? { motionId: resolved.motion.id } : { motionIndex: resolved.motionIndex }),
    startTimeSeconds: roundedStart,
    ...(options.durationSeconds !== undefined ? { durationSeconds: roundDisplayNumber(options.durationSeconds, 3) } : {})
  };
  timeline.actions = [...existingActions, action];
  const naturalSpan = action.durationSeconds ?? resolveTimelineActionNaturalDurationSeconds(action, snapshot) ?? 0;
  const actionEnd = roundDisplayNumber(roundedStart + naturalSpan, 3);
  if (actionEnd > timeline.durationSeconds) {
    timeline.durationSeconds = actionEnd;
  }
  return { timelines: next, actionId };
}

export function addTimelineCameraTransitionAction(
  timelines: readonly SceneTimeline[],
  timelineId: string,
  snapshot: Pick<SceneSnapshot, "cameras">,
  cameraViewId: string,
  startTimeSeconds: number,
  options: { durationSeconds?: number; easing?: NodeMotionEasing } = {}
): { timelines: SceneTimeline[]; actionId: string } | null {
  if (!isTimelineTime(startTimeSeconds)) return null;
  const durationSeconds = options.durationSeconds ?? 1;
  const easing = options.easing ?? "ease-in-out";
  if (!isTimelineDuration(durationSeconds) || !isNodeMotionEasing(easing)) return null;
  if (!resolveTimelineCameraActionView(snapshot, { cameraViewId })) return null;

  const roundedStart = roundDisplayNumber(startTimeSeconds, 3);
  const roundedDuration = roundDisplayNumber(durationSeconds, 3);
  const next = cloneSceneTimelines(timelines);
  const timeline = next.find((entry) => entry.id === timelineId);
  if (!timeline) return null;

  const existingActions = timeline.actions ?? [];
  const actionId = createUniqueId("action", existingActions.map((entry) => entry.id));
  const action: TimelineCameraTransitionAction = {
    id: actionId,
    kind: "camera-transition",
    cameraViewId,
    startTimeSeconds: roundedStart,
    durationSeconds: roundedDuration,
    easing
  };
  timeline.actions = [...existingActions, action];
  const actionEnd = roundDisplayNumber(roundedStart + roundedDuration, 3);
  if (actionEnd > timeline.durationSeconds) {
    timeline.durationSeconds = actionEnd;
  }
  return { timelines: next, actionId };
}

export function updateTimelineActionStartTime(
  timelines: readonly SceneTimeline[],
  timelineId: string,
  actionId: string,
  rawInput: string,
  snapshot?: Pick<SceneSnapshot, "nodes"> & Partial<Pick<SceneSnapshot, "objects" | "assets">>
): SceneTimeline[] | null {
  const parsed = parseStrictFiniteNumber(rawInput);
  if (parsed === null || !isTimelineTime(parsed)) return null;
  const rounded = roundDisplayNumber(parsed, 3);
  const next = cloneSceneTimelines(timelines);
  const timeline = next.find((entry) => entry.id === timelineId);
  const action = timeline?.actions?.find((entry) => entry.id === actionId);
  if (!timeline || !action) return null;
  action.startTimeSeconds = rounded;
  const span = action.durationSeconds ?? resolveTimelineActionNaturalDurationSeconds(action, snapshot) ?? 0;
  const actionEnd = roundDisplayNumber(rounded + span, 3);
  if (actionEnd > timeline.durationSeconds) {
    timeline.durationSeconds = actionEnd;
  }
  return next;
}

export function updateTimelineActionDuration(
  timelines: readonly SceneTimeline[],
  timelineId: string,
  actionId: string,
  rawInput: string
): SceneTimeline[] | null {
  const trimmed = rawInput.trim();
  const next = cloneSceneTimelines(timelines);
  const timeline = next.find((entry) => entry.id === timelineId);
  const action = timeline?.actions?.find((entry) => entry.id === actionId);
  if (!timeline || !action) return null;
  if (trimmed.length === 0) {
    if (action.kind === "camera-transition") return null;
    delete action.durationSeconds;
    return next;
  }
  const parsed = parseStrictFiniteNumber(trimmed);
  if (parsed === null || !isTimelineDuration(parsed)) return null;
  const rounded = roundDisplayNumber(parsed, 3);
  action.durationSeconds = rounded;
  const actionEnd = roundDisplayNumber(action.startTimeSeconds + rounded, 3);
  if (actionEnd > timeline.durationSeconds) {
    timeline.durationSeconds = actionEnd;
  }
  return next;
}

export function updateTimelineCameraActionEasing(
  timelines: readonly SceneTimeline[],
  timelineId: string,
  actionId: string,
  easing: string
): SceneTimeline[] | null {
  if (!isNodeMotionEasing(easing)) return null;
  const next = cloneSceneTimelines(timelines);
  const action = next.find((entry) => entry.id === timelineId)?.actions?.find((entry) => entry.id === actionId);
  if (!action || action.kind !== "camera-transition") return null;
  action.easing = easing;
  return next;
}

export function removeTimelineAction(
  timelines: readonly SceneTimeline[],
  timelineId: string,
  actionId: string
): SceneTimeline[] {
  const next = cloneSceneTimelines(timelines);
  const timeline = next.find((entry) => entry.id === timelineId);
  if (!timeline) return next;
  const remaining = getTimelineActions(timeline).filter((entry) => entry.id !== actionId);
  if (remaining.length === 0) {
    delete timeline.actions;
  } else {
    timeline.actions = remaining;
  }
  return next;
}

export function updateTimelineTrigger(
  timelines: readonly SceneTimeline[],
  timelineId: string,
  trigger: NodeMotionTrigger | undefined
): SceneTimeline[] | null {
  if (trigger !== undefined && !isNodeMotionTrigger(trigger)) return null;
  const next = cloneSceneTimelines(timelines);
  const timeline = next.find((entry) => entry.id === timelineId);
  if (!timeline) return null;
  if (trigger === undefined) {
    delete timeline.trigger;
  } else {
    timeline.trigger = cloneNodeMotionTrigger(trigger);
  }
  return next;
}

export function formatTimelineEvaluatedValue(value: TimelineEvaluatedTrackValue | undefined): string {
  if (!value) return "—";
  if (value.property === "color") return value.value;
  if (value.property === "opacity") return `${roundDisplayNumber(value.value, 2)}`;
  const unit = value.property === "rotation" ? "°" : "";
  return `${roundDisplayNumber(value.value[0], 2)}${unit}, ${roundDisplayNumber(value.value[1], 2)}${unit}, ${roundDisplayNumber(value.value[2], 2)}${unit}`;
}

function findAuthoredMaterialForNode(snapshot: SceneSnapshot, node: SceneNode | undefined) {
  if (!node || (node.kind !== "object" && node.kind !== "imported")) return undefined;
  const objectId = node.kind === "object" ? node.objectId : node.ownerObjectId;
  for (const assignment of Object.values(snapshot.materials.assignments)) {
    if (assignment.target.objectId === objectId) {
      return snapshot.materials.definitions[assignment.materialId]?.override;
    }
  }
  return undefined;
}

function parseStrictFiniteNumber(rawInput: string): number | null {
  const trimmed = rawInput.trim();
  if (trimmed.length === 0) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

function roundDisplayNumber(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function createUniqueId(prefix: string, existingIds: readonly string[]): string {
  const used = new Set(existingIds);
  let index = 1;
  let candidate = `${prefix}-${index}`;
  while (used.has(candidate)) {
    index += 1;
    candidate = `${prefix}-${index}`;
  }
  return candidate;
}
