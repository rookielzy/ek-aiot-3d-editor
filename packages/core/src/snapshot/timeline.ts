import { Color } from "three";
import { isPlainRecord } from "./json";
import {
  cloneNodeMotionPlayback,
  cloneNodeMotionTrigger,
  evaluateNodeMotionEasing,
  isNodeMotionEasing,
  isNodeMotionPlayback,
  isNodeMotionTrigger,
  supportsNodeMaterialMotion,
  supportsNodeMotion,
  type NodeMotionEasing,
  type NodeMotionPlayback,
  type NodeMotionPropertyChannel,
  type NodeMotionTrigger
} from "./node-motion";
import { isColorString, isFiniteNumber, isFiniteRange, isVector } from "./primitives";
import type { NodeId, SceneNode, SceneSnapshot } from "./types";

export const TIMELINE_KEYFRAME_PROPERTIES = [
  "position",
  "rotation",
  "scale",
  "color",
  "opacity"
] as const;

export type TimelineKeyframeProperty = (typeof TIMELINE_KEYFRAME_PROPERTIES)[number];

export type TimelineVectorValue = [number, number, number];

export interface TimelineVectorKeyframe {
  id: string;
  timeSeconds: number;
  value: TimelineVectorValue;
  easing?: NodeMotionEasing;
}

export interface TimelineColorKeyframe {
  id: string;
  timeSeconds: number;
  value: string;
  easing?: NodeMotionEasing;
}

export interface TimelineNumberKeyframe {
  id: string;
  timeSeconds: number;
  value: number;
  easing?: NodeMotionEasing;
}

export type TimelinePropertyKeyframe =
  | TimelineVectorKeyframe
  | TimelineColorKeyframe
  | TimelineNumberKeyframe;

export interface TimelineVectorTrack {
  id: string;
  kind: "property";
  nodeId: NodeId;
  property: "position" | "rotation" | "scale";
  keyframes: TimelineVectorKeyframe[];
}

export interface TimelineColorTrack {
  id: string;
  kind: "property";
  nodeId: NodeId;
  property: "color";
  keyframes: TimelineColorKeyframe[];
}

export interface TimelineOpacityTrack {
  id: string;
  kind: "property";
  nodeId: NodeId;
  property: "opacity";
  keyframes: TimelineNumberKeyframe[];
}

export type TimelinePropertyTrack =
  | TimelineVectorTrack
  | TimelineColorTrack
  | TimelineOpacityTrack;

export type TimelineTrack = TimelinePropertyTrack;

export interface SceneTimeline {
  id: string;
  name: string;
  durationSeconds: number;
  playback?: NodeMotionPlayback;
  trigger?: NodeMotionTrigger;
  tracks: TimelineTrack[];
}

export type TimelineEvaluatedTrackValue =
  | {
    nodeId: NodeId;
    property: "position" | "rotation" | "scale";
    value: TimelineVectorValue;
  }
  | {
    nodeId: NodeId;
    property: "color";
    value: string;
  }
  | {
    nodeId: NodeId;
    property: "opacity";
    value: number;
  };

export function getSceneTimelines(snapshot: Pick<SceneSnapshot, "timelines"> | undefined): readonly SceneTimeline[] {
  return snapshot?.timelines ?? [];
}

export function getTimelineById(
  snapshot: Pick<SceneSnapshot, "timelines"> | undefined,
  timelineId: string
): SceneTimeline | undefined {
  return getSceneTimelines(snapshot).find((timeline) => timeline.id === timelineId);
}

export function isTimelineKeyframeProperty(value: unknown): value is TimelineKeyframeProperty {
  return typeof value === "string" && (TIMELINE_KEYFRAME_PROPERTIES as readonly string[]).includes(value);
}

export function isTimelineVectorProperty(
  property: TimelineKeyframeProperty
): property is "position" | "rotation" | "scale" {
  return property === "position" || property === "rotation" || property === "scale";
}

export function getTimelinePropertyChannel(property: TimelineKeyframeProperty): NodeMotionPropertyChannel {
  switch (property) {
    case "position":
      return "position";
    case "rotation":
      return "rotation";
    case "scale":
      return "scale";
    case "color":
      return "material.color";
    case "opacity":
      return "material.opacity";
  }
}

export function supportsTimelineNode(node: SceneNode | undefined): boolean {
  if (!node) return false;
  return node.kind === "group" || supportsNodeMotion(node);
}

export function supportsTimelineProperty(node: SceneNode | undefined, property: TimelineKeyframeProperty): boolean {
  if (!node) return false;
  if (property === "color" || property === "opacity") {
    return supportsNodeMaterialMotion(node);
  }
  return supportsTimelineNode(node);
}

export function getSupportedTimelineProperties(node: SceneNode | undefined): readonly TimelineKeyframeProperty[] {
  if (!supportsTimelineNode(node)) return [];
  if (supportsNodeMaterialMotion(node)) {
    return TIMELINE_KEYFRAME_PROPERTIES;
  }
  return ["position", "rotation", "scale"];
}

export function getTimelineEffectiveDurationSeconds(timeline: SceneTimeline): number {
  let maxTime = timeline.durationSeconds;
  for (const track of timeline.tracks) {
    for (const keyframe of track.keyframes) {
      if (keyframe.timeSeconds > maxTime) {
        maxTime = keyframe.timeSeconds;
      }
    }
  }
  return maxTime;
}

export function isTimelineTime(value: unknown): value is number {
  return isFiniteNumber(value) && value >= 0;
}

export function isTimelineDuration(value: unknown): value is number {
  return isFiniteNumber(value) && value > 0;
}

export function isTimelineOpacityValue(value: unknown): value is number {
  return isFiniteRange(value, 0, 1);
}

export function timelineNodePropertyKey(nodeId: NodeId, property: TimelineKeyframeProperty): string {
  return `${nodeId}\0${property}`;
}

export function isTimelineKeyframeId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function isTimelinePropertyTrack(value: unknown): value is TimelinePropertyTrack {
  if (!isPlainRecord(value)) return false;
  if (!isTimelineKeyframeId(value.id)) return false;
  if (value.kind !== "property") return false;
  if (typeof value.nodeId !== "string" || value.nodeId.trim().length === 0) return false;
  if (!isTimelineKeyframeProperty(value.property)) return false;
  if (!Array.isArray(value.keyframes)) return false;

  const seenIds = new Set<string>();
  const seenTimes = new Set<number>();
  for (const keyframe of value.keyframes) {
    if (!isPlainRecord(keyframe)) return false;
    if (!isTimelineKeyframeId(keyframe.id) || seenIds.has(keyframe.id)) return false;
    seenIds.add(keyframe.id);
    if (!isTimelineTime(keyframe.timeSeconds) || seenTimes.has(keyframe.timeSeconds)) return false;
    seenTimes.add(keyframe.timeSeconds);
    if ("easing" in keyframe && keyframe.easing !== undefined && !isNodeMotionEasing(keyframe.easing)) {
      return false;
    }
    if (value.property === "color") {
      if (!isColorString(keyframe.value)) return false;
    } else if (value.property === "opacity") {
      if (!isTimelineOpacityValue(keyframe.value)) return false;
    } else {
      if (!isVector(keyframe.value, 3)) return false;
    }
  }
  return true;
}

export function isSceneTimeline(value: unknown): value is SceneTimeline {
  if (!isPlainRecord(value)) return false;
  if (!isTimelineKeyframeId(value.id)) return false;
  if (typeof value.name !== "string" || value.name.trim().length === 0) return false;
  if (!isTimelineDuration(value.durationSeconds)) return false;
  if ("playback" in value && value.playback !== undefined && !isNodeMotionPlayback(value.playback)) {
    return false;
  }
  if ("trigger" in value && value.trigger !== undefined && !isNodeMotionTrigger(value.trigger)) {
    return false;
  }
  if (!Array.isArray(value.tracks)) return false;

  const seenTrackIds = new Set<string>();
  const seenNodeProps = new Set<string>();
  for (const track of value.tracks) {
    if (!isTimelinePropertyTrack(track)) return false;
    if (seenTrackIds.has(track.id)) return false;
    seenTrackIds.add(track.id);
    const nodePropKey = timelineNodePropertyKey(track.nodeId, track.property);
    if (seenNodeProps.has(nodePropKey)) return false;
    seenNodeProps.add(nodePropKey);
  }
  return true;
}

export function isSceneTimelineList(value: unknown): value is SceneTimeline[] {
  if (!Array.isArray(value)) return false;
  const seenIds = new Set<string>();
  for (const entry of value) {
    if (!isSceneTimeline(entry)) return false;
    if (seenIds.has(entry.id)) return false;
    seenIds.add(entry.id);
  }
  return true;
}

export function cloneTimelineTrack(track: TimelineTrack): TimelineTrack {
  if (track.property === "color") {
    return {
      id: track.id,
      kind: "property",
      nodeId: track.nodeId,
      property: "color",
      keyframes: [...track.keyframes]
        .sort((left, right) => left.timeSeconds - right.timeSeconds)
        .map((kf) => ({
          id: kf.id,
          timeSeconds: kf.timeSeconds,
          value: kf.value,
          ...(kf.easing ? { easing: kf.easing } : {})
        }))
    };
  }
  if (track.property === "opacity") {
    return {
      id: track.id,
      kind: "property",
      nodeId: track.nodeId,
      property: "opacity",
      keyframes: [...track.keyframes]
        .sort((left, right) => left.timeSeconds - right.timeSeconds)
        .map((kf) => ({
          id: kf.id,
          timeSeconds: kf.timeSeconds,
          value: kf.value,
          ...(kf.easing ? { easing: kf.easing } : {})
        }))
    };
  }
  return {
    id: track.id,
    kind: "property",
    nodeId: track.nodeId,
    property: track.property,
    keyframes: [...track.keyframes]
      .sort((left, right) => left.timeSeconds - right.timeSeconds)
      .map((kf) => ({
        id: kf.id,
        timeSeconds: kf.timeSeconds,
        value: [kf.value[0], kf.value[1], kf.value[2]],
        ...(kf.easing ? { easing: kf.easing } : {})
      }))
  };
}

export function cloneSceneTimeline(timeline: SceneTimeline): SceneTimeline {
  return {
    id: timeline.id,
    name: timeline.name,
    durationSeconds: timeline.durationSeconds,
    ...(timeline.playback ? { playback: cloneNodeMotionPlayback(timeline.playback) } : {}),
    ...(timeline.trigger ? { trigger: cloneNodeMotionTrigger(timeline.trigger) } : {}),
    tracks: timeline.tracks.map((track) => cloneTimelineTrack(track))
  };
}

export function cloneSceneTimelines(timelines: readonly SceneTimeline[]): SceneTimeline[] {
  return timelines.map((timeline) => cloneSceneTimeline(timeline));
}

export function areSceneTimelineListsEqual(
  left: readonly SceneTimeline[],
  right: readonly SceneTimeline[]
): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function evaluateTimelineTrackAtTime(
  track: TimelineTrack,
  timeSeconds: number
): TimelineEvaluatedTrackValue | null {
  if (track.keyframes.length === 0) return null;
  const clampedTime = Number.isFinite(timeSeconds) ? Math.max(0, timeSeconds) : 0;

  if (track.property === "color") {
    const keyframes = sortedKeyframes(track.keyframes);
    const first = keyframes[0]!;
    if (keyframes.length === 1 || clampedTime <= first.timeSeconds) {
      return { nodeId: track.nodeId, property: "color", value: normalizeHexColor(first.value) };
    }
    const last = keyframes[keyframes.length - 1]!;
    if (clampedTime >= last.timeSeconds) {
      return { nodeId: track.nodeId, property: "color", value: normalizeHexColor(last.value) };
    }
    const [prev, next] = findKeyframeSpan(keyframes, clampedTime);
    const rawProgress = (clampedTime - prev.timeSeconds) / (next.timeSeconds - prev.timeSeconds);
    const eased = clamp01(evaluateNodeMotionEasing(next.easing ?? "linear", rawProgress));
    return {
      nodeId: track.nodeId,
      property: "color",
      value: lerpHexColor(prev.value, next.value, eased)
    };
  }

  if (track.property === "opacity") {
    const keyframes = sortedKeyframes(track.keyframes);
    const first = keyframes[0]!;
    if (keyframes.length === 1 || clampedTime <= first.timeSeconds) {
      return { nodeId: track.nodeId, property: "opacity", value: clamp01(first.value) };
    }
    const last = keyframes[keyframes.length - 1]!;
    if (clampedTime >= last.timeSeconds) {
      return { nodeId: track.nodeId, property: "opacity", value: clamp01(last.value) };
    }
    const [prev, next] = findKeyframeSpan(keyframes, clampedTime);
    const rawProgress = (clampedTime - prev.timeSeconds) / (next.timeSeconds - prev.timeSeconds);
    const eased = clamp01(evaluateNodeMotionEasing(next.easing ?? "linear", rawProgress));
    return {
      nodeId: track.nodeId,
      property: "opacity",
      value: clamp01(prev.value + (next.value - prev.value) * eased)
    };
  }

  const keyframes = sortedKeyframes(track.keyframes);
  const first = keyframes[0]!;
  if (keyframes.length === 1 || clampedTime <= first.timeSeconds) {
    return {
      nodeId: track.nodeId,
      property: track.property,
      value: [first.value[0], first.value[1], first.value[2]]
    };
  }
  const last = keyframes[keyframes.length - 1]!;
  if (clampedTime >= last.timeSeconds) {
    return {
      nodeId: track.nodeId,
      property: track.property,
      value: [last.value[0], last.value[1], last.value[2]]
    };
  }
  const [prev, next] = findKeyframeSpan(keyframes, clampedTime);
  const rawProgress = (clampedTime - prev.timeSeconds) / (next.timeSeconds - prev.timeSeconds);
  const eased = evaluateNodeMotionEasing(next.easing ?? "linear", rawProgress);
  return {
    nodeId: track.nodeId,
    property: track.property,
    value: [
      prev.value[0] + (next.value[0] - prev.value[0]) * eased,
      prev.value[1] + (next.value[1] - prev.value[1]) * eased,
      prev.value[2] + (next.value[2] - prev.value[2]) * eased
    ]
  };
}

export function evaluateTimelineAtTime(
  timeline: SceneTimeline,
  timeSeconds: number
): Map<string, TimelineEvaluatedTrackValue> {
  const result = new Map<string, TimelineEvaluatedTrackValue>();
  for (const track of timeline.tracks) {
    const evaluated = evaluateTimelineTrackAtTime(track, timeSeconds);
    if (evaluated) {
      result.set(track.id, evaluated);
    }
  }
  return result;
}

function sortedKeyframes<T extends { timeSeconds: number }>(keyframes: readonly T[]): readonly T[] {
  for (let index = 1; index < keyframes.length; index += 1) {
    if (keyframes[index]!.timeSeconds < keyframes[index - 1]!.timeSeconds) {
      return [...keyframes].sort((left, right) => left.timeSeconds - right.timeSeconds);
    }
  }
  return keyframes;
}

function findKeyframeSpan<T extends { timeSeconds: number }>(keyframes: readonly T[], timeSeconds: number): [T, T] {
  for (let index = 0; index < keyframes.length - 1; index += 1) {
    const current = keyframes[index]!;
    const next = keyframes[index + 1]!;
    if (timeSeconds <= next.timeSeconds) {
      return [current, next];
    }
  }
  return [keyframes[keyframes.length - 2]!, keyframes[keyframes.length - 1]!];
}

function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}

function normalizeHexColor(value: string): string {
  return `#${new Color(value).getHexString()}`;
}

function lerpHexColor(from: string, to: string, alpha: number): string {
  return `#${new Color(from).lerp(new Color(to), alpha).getHexString()}`;
}
