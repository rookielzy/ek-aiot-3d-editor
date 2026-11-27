import { isPlainRecord } from "./json";
import type { SceneImportedGlbNode, SceneNode, SceneObjectNode } from "./types";

export const NODE_MOTION_AXES = ["x", "y", "z"] as const;

export type NodeMotionAxis = (typeof NODE_MOTION_AXES)[number];

export const NODE_MOTION_EASINGS = ["linear", "ease-in", "ease-out", "ease-in-out"] as const;

export type NodeMotionEasing = (typeof NODE_MOTION_EASINGS)[number];

export const NODE_MOTION_PLAYBACK_MODES = ["once", "loop", "ping-pong"] as const;

export type NodeMotionPlaybackMode = (typeof NODE_MOTION_PLAYBACK_MODES)[number];

export const NODE_MOTION_END_BEHAVIORS = ["hold", "reset"] as const;

export type NodeMotionEndBehavior = (typeof NODE_MOTION_END_BEHAVIORS)[number];

export interface NodeMotionPlayback {
  mode: NodeMotionPlaybackMode;
  delaySeconds: number;
  endBehavior: NodeMotionEndBehavior;
}

export const NODE_MOTION_TRIGGER_KINDS = ["click", "scene-load"] as const;

export type NodeMotionTriggerKind = (typeof NODE_MOTION_TRIGGER_KINDS)[number];

export interface NodeMotionClickTrigger {
  kind: "click";
  targetNodeId?: string;
}

export interface NodeMotionSceneLoadTrigger {
  kind: "scene-load";
}

export type NodeMotionTrigger = NodeMotionClickTrigger | NodeMotionSceneLoadTrigger;

export const NODE_MOTION_KINDS = [
  "continuous-spin",
  "ping-pong-translation",
  "fixed-rotation",
  "one-way-translation"
] as const;

export type NodeMotionKind = (typeof NODE_MOTION_KINDS)[number];

export interface ContinuousSpinMotion {
  kind: "continuous-spin";
  axis: NodeMotionAxis;
  degreesPerSecond: number;
  trigger?: NodeMotionTrigger;
}

export interface PingPongTranslationMotion {
  kind: "ping-pong-translation";
  axis: NodeMotionAxis;
  distance: number;
  durationSeconds: number;
  trigger?: NodeMotionTrigger;
}

export interface FixedRotationMotion {
  kind: "fixed-rotation";
  axis: NodeMotionAxis;
  degrees: number;
  durationSeconds: number;
  easing: NodeMotionEasing;
  playback?: NodeMotionPlayback;
  trigger?: NodeMotionTrigger;
}

export interface OneWayTranslationMotion {
  kind: "one-way-translation";
  axis: NodeMotionAxis;
  distance: number;
  durationSeconds: number;
  easing: NodeMotionEasing;
  playback?: NodeMotionPlayback;
  trigger?: NodeMotionTrigger;
}

export type BoundedNodeMotion = FixedRotationMotion | OneWayTranslationMotion;

export type NodeMotion =
  | ContinuousSpinMotion
  | PingPongTranslationMotion
  | FixedRotationMotion
  | OneWayTranslationMotion;

export const DEFAULT_NODE_MOTION_PLAYBACK: Readonly<NodeMotionPlayback> = Object.freeze({
  mode: "once",
  delaySeconds: 0,
  endBehavior: "hold"
});

export const DEFAULT_NODE_MOTION_TRIGGER: Readonly<NodeMotionClickTrigger> = Object.freeze({
  kind: "click"
});

export const DEFAULT_CONTINUOUS_SPIN_MOTION: Readonly<ContinuousSpinMotion> = Object.freeze({
  kind: "continuous-spin",
  axis: "y",
  degreesPerSecond: 90
});

export const DEFAULT_PING_PONG_TRANSLATION_MOTION: Readonly<PingPongTranslationMotion> = Object.freeze({
  kind: "ping-pong-translation",
  axis: "x",
  distance: 1,
  durationSeconds: 2
});

export const DEFAULT_FIXED_ROTATION_MOTION: Readonly<FixedRotationMotion> = Object.freeze({
  kind: "fixed-rotation",
  axis: "y",
  degrees: 90,
  durationSeconds: 1,
  easing: "ease-in-out"
});

export const DEFAULT_ONE_WAY_TRANSLATION_MOTION: Readonly<OneWayTranslationMotion> = Object.freeze({
  kind: "one-way-translation",
  axis: "x",
  distance: 1,
  durationSeconds: 1,
  easing: "ease-in-out"
});

export const DEFAULT_NODE_MOTION: Readonly<NodeMotion> = DEFAULT_CONTINUOUS_SPIN_MOTION;

export function createDefaultNodeMotion(kind: NodeMotionKind): NodeMotion {
  if (kind === "ping-pong-translation") return { ...DEFAULT_PING_PONG_TRANSLATION_MOTION };
  if (kind === "fixed-rotation") return { ...DEFAULT_FIXED_ROTATION_MOTION };
  if (kind === "one-way-translation") return { ...DEFAULT_ONE_WAY_TRANSLATION_MOTION };
  return { ...DEFAULT_CONTINUOUS_SPIN_MOTION };
}

export function supportsNodeMotion(node: SceneNode | undefined): node is SceneObjectNode | SceneImportedGlbNode {
  return node?.kind === "object" || (node?.kind === "imported" &&
    (node.source?.kind === "node" || node.source?.kind === "mesh" || node.source?.kind === "camera"));
}

export function supportsNodeMotionTriggerTarget(node: SceneNode | undefined): boolean {
  return node?.kind === "object" || node?.kind === "group" || (node?.kind === "imported" &&
    (node.source?.kind === "node" || node.source?.kind === "mesh"));
}

export function supportsNodeMotionPlayback(motion: NodeMotion): motion is BoundedNodeMotion {
  return motion.kind === "fixed-rotation" || motion.kind === "one-way-translation";
}

export function resolveNodeMotionPlayback(motion: BoundedNodeMotion): NodeMotionPlayback {
  return motion.playback ? { ...motion.playback } : { ...DEFAULT_NODE_MOTION_PLAYBACK };
}

function cloneNodeMotionTrigger(trigger: NodeMotionTrigger): NodeMotionTrigger {
  if (trigger.kind === "scene-load") return { kind: "scene-load" };
  return trigger.targetNodeId !== undefined
    ? { kind: "click", targetNodeId: trigger.targetNodeId }
    : { kind: "click" };
}

export function resolveNodeMotionTrigger(motion: NodeMotion): NodeMotionTrigger {
  return motion.trigger ? cloneNodeMotionTrigger(motion.trigger) : { ...DEFAULT_NODE_MOTION_TRIGGER };
}

export function cloneNodeMotion(motion: NodeMotion): NodeMotion {
  const trigger = motion.trigger ? cloneNodeMotionTrigger(motion.trigger) : undefined;
  if (supportsNodeMotionPlayback(motion)) {
    const playback = motion.playback ? { ...motion.playback } : undefined;
    return {
      ...motion,
      ...(playback ? { playback } : {}),
      ...(trigger ? { trigger } : {})
    };
  }
  return {
    ...motion,
    ...(trigger ? { trigger } : {})
  };
}

export function remapNodeMotionTriggerTarget(
  motion: NodeMotion,
  idMap: Readonly<Record<string, string>>
): NodeMotion {
  const cloned = cloneNodeMotion(motion);
  if (cloned.trigger?.kind === "click" && cloned.trigger.targetNodeId && idMap[cloned.trigger.targetNodeId]) {
    return {
      ...cloned,
      trigger: { kind: "click", targetNodeId: idMap[cloned.trigger.targetNodeId] }
    };
  }
  return cloned;
}

export function isNodeMotionKind(value: unknown): value is NodeMotionKind {
  return NODE_MOTION_KINDS.some((kind) => kind === value);
}

export function isNodeMotionAxis(value: unknown): value is NodeMotionAxis {
  return NODE_MOTION_AXES.some((axis) => axis === value);
}

export function isNodeMotionEasing(value: unknown): value is NodeMotionEasing {
  return NODE_MOTION_EASINGS.some((easing) => easing === value);
}

export function isNodeMotionPlaybackMode(value: unknown): value is NodeMotionPlaybackMode {
  return NODE_MOTION_PLAYBACK_MODES.some((mode) => mode === value);
}

export function isNodeMotionEndBehavior(value: unknown): value is NodeMotionEndBehavior {
  return NODE_MOTION_END_BEHAVIORS.some((behavior) => behavior === value);
}

export function isNodeMotionTriggerKind(value: unknown): value is NodeMotionTriggerKind {
  return NODE_MOTION_TRIGGER_KINDS.some((kind) => kind === value);
}

function isFiniteNonZeroNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value !== 0;
}

export function isNodeMotionSpeed(value: unknown): value is number {
  return isFiniteNonZeroNumber(value);
}

export function isNodeMotionDegrees(value: unknown): value is number {
  return isFiniteNonZeroNumber(value);
}

export function isNodeMotionDistance(value: unknown): value is number {
  return isFiniteNonZeroNumber(value);
}

export function isNodeMotionDuration(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export function isNodeMotionDelay(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function isNodeMotionPlayback(value: unknown): value is NodeMotionPlayback {
  if (!isPlainRecord(value)) return false;
  const keys = Object.keys(value);
  return keys.length === 3 &&
    isNodeMotionPlaybackMode(value.mode) &&
    isNodeMotionDelay(value.delaySeconds) &&
    isNodeMotionEndBehavior(value.endBehavior);
}

export function isNodeMotionTrigger(value: unknown): value is NodeMotionTrigger {
  if (!isPlainRecord(value)) return false;
  const keys = Object.keys(value);
  if (value.kind === "scene-load") {
    return keys.length === 1;
  }
  if (value.kind === "click") {
    if (keys.length === 1) return true;
    return keys.length === 2 &&
      "targetNodeId" in value &&
      typeof value.targetNodeId === "string" &&
      value.targetNodeId.trim().length > 0;
  }
  return false;
}

export function evaluateNodeMotionEasing(easing: NodeMotionEasing, progress: number): number {
  const t = Math.min(Math.max(progress, 0), 1);
  if (easing === "linear") return t;
  if (easing === "ease-in") return t * t * t;
  if (easing === "ease-out") return 1 - (1 - t) ** 3;
  return (1 - Math.cos(Math.PI * t)) / 2;
}

export function evaluateBoundedMotionFrame(
  elapsedMs: number,
  durationSeconds: number,
  easing: NodeMotionEasing,
  playback: NodeMotionPlayback
): { progress: number; active: boolean } {
  const elapsed = Math.max(0, elapsedMs);
  const delayMs = playback.delaySeconds * 1000;
  if (delayMs > 0 && elapsed < delayMs) {
    return { progress: 0, active: true };
  }
  const activeElapsed = Math.max(0, elapsed - delayMs);
  const durationMs = durationSeconds * 1000;
  if (playback.mode === "once") {
    if (activeElapsed >= durationMs) {
      return {
        progress: playback.endBehavior === "reset" ? 0 : 1,
        active: false
      };
    }
    return {
      progress: evaluateNodeMotionEasing(easing, activeElapsed / durationMs),
      active: true
    };
  }
  if (playback.mode === "loop") {
    const cycleElapsed = activeElapsed % durationMs;
    return {
      progress: evaluateNodeMotionEasing(easing, cycleElapsed / durationMs),
      active: true
    };
  }
  const cycleElapsed = activeElapsed % (durationMs * 2);
  const legProgress = cycleElapsed <= durationMs
    ? cycleElapsed / durationMs
    : 2 - cycleElapsed / durationMs;
  return {
    progress: evaluateNodeMotionEasing(easing, legProgress),
    active: true
  };
}

function hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

export function isNodeMotion(value: unknown): value is NodeMotion {
  if (!isPlainRecord(value) || !isNodeMotionAxis(value.axis)) return false;
  if ("trigger" in value && !isNodeMotionTrigger(value.trigger)) return false;
  if (value.kind === "continuous-spin") {
    return isNodeMotionSpeed(value.degreesPerSecond) &&
      hasOnlyKeys(value, ["kind", "axis", "degreesPerSecond", "trigger"]);
  }
  if (value.kind === "ping-pong-translation") {
    return isNodeMotionDistance(value.distance) &&
      isNodeMotionDuration(value.durationSeconds) &&
      hasOnlyKeys(value, ["kind", "axis", "distance", "durationSeconds", "trigger"]);
  }
  if ("playback" in value && !isNodeMotionPlayback(value.playback)) return false;
  if (value.kind === "fixed-rotation") {
    return isNodeMotionDegrees(value.degrees) &&
      isNodeMotionDuration(value.durationSeconds) &&
      isNodeMotionEasing(value.easing) &&
      hasOnlyKeys(value, ["kind", "axis", "degrees", "durationSeconds", "easing", "playback", "trigger"]);
  }
  if (value.kind === "one-way-translation") {
    return isNodeMotionDistance(value.distance) &&
      isNodeMotionDuration(value.durationSeconds) &&
      isNodeMotionEasing(value.easing) &&
      hasOnlyKeys(value, ["kind", "axis", "distance", "durationSeconds", "easing", "playback", "trigger"]);
  }
  return false;
}

function areNodeMotionPlaybacksEqual(
  left: NodeMotionPlayback | undefined,
  right: NodeMotionPlayback | undefined
): boolean {
  if (left === undefined || right === undefined) return left === right;
  return left.mode === right.mode &&
    left.delaySeconds === right.delaySeconds &&
    left.endBehavior === right.endBehavior;
}

function areNodeMotionTriggersEqual(
  left: NodeMotionTrigger | undefined,
  right: NodeMotionTrigger | undefined
): boolean {
  if (left === undefined || right === undefined) return left === right;
  if (left.kind !== right.kind) return false;
  if (left.kind === "scene-load") return true;
  return right.kind === "click" && left.targetNodeId === right.targetNodeId;
}

export function areNodeMotionsEqual(left: NodeMotion | undefined, right: NodeMotion | undefined): boolean {
  if (!left || !right || left.kind !== right.kind || left.axis !== right.axis) return false;
  if (!areNodeMotionTriggersEqual(left.trigger, right.trigger)) return false;
  if (left.kind === "continuous-spin") {
    return right.kind === "continuous-spin" && left.degreesPerSecond === right.degreesPerSecond;
  }
  if (left.kind === "ping-pong-translation") {
    return right.kind === "ping-pong-translation" && left.distance === right.distance && left.durationSeconds === right.durationSeconds;
  }
  if (left.kind === "fixed-rotation") {
    return right.kind === "fixed-rotation" &&
      left.degrees === right.degrees &&
      left.durationSeconds === right.durationSeconds &&
      left.easing === right.easing &&
      areNodeMotionPlaybacksEqual(left.playback, right.playback);
  }
  return right.kind === "one-way-translation" &&
    left.distance === right.distance &&
    left.durationSeconds === right.durationSeconds &&
    left.easing === right.easing &&
    areNodeMotionPlaybacksEqual(left.playback, right.playback);
}
