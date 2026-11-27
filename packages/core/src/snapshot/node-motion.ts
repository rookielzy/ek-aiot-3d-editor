import { isPlainRecord } from "./json";
import type { SceneImportedGlbNode, SceneNode, SceneObjectNode } from "./types";

export const NODE_MOTION_AXES = ["x", "y", "z"] as const;

export type NodeMotionAxis = (typeof NODE_MOTION_AXES)[number];

export const NODE_MOTION_EASINGS = ["linear", "ease-in", "ease-out", "ease-in-out"] as const;

export type NodeMotionEasing = (typeof NODE_MOTION_EASINGS)[number];

export const NODE_MOTION_KINDS = ["continuous-spin", "ping-pong-translation", "fixed-rotation"] as const;

export type NodeMotionKind = (typeof NODE_MOTION_KINDS)[number];

export interface ContinuousSpinMotion {
  kind: "continuous-spin";
  axis: NodeMotionAxis;
  degreesPerSecond: number;
}

export interface PingPongTranslationMotion {
  kind: "ping-pong-translation";
  axis: NodeMotionAxis;
  distance: number;
  durationSeconds: number;
}

export interface FixedRotationMotion {
  kind: "fixed-rotation";
  axis: NodeMotionAxis;
  degrees: number;
  durationSeconds: number;
  easing: NodeMotionEasing;
}

export type NodeMotion = ContinuousSpinMotion | PingPongTranslationMotion | FixedRotationMotion;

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

export const DEFAULT_NODE_MOTION: Readonly<NodeMotion> = DEFAULT_CONTINUOUS_SPIN_MOTION;

export function createDefaultNodeMotion(kind: NodeMotionKind): NodeMotion {
  if (kind === "ping-pong-translation") return { ...DEFAULT_PING_PONG_TRANSLATION_MOTION };
  if (kind === "fixed-rotation") return { ...DEFAULT_FIXED_ROTATION_MOTION };
  return { ...DEFAULT_CONTINUOUS_SPIN_MOTION };
}

export function supportsNodeMotion(node: SceneNode | undefined): node is SceneObjectNode | SceneImportedGlbNode {
  return node?.kind === "object" || (node?.kind === "imported" &&
    (node.source?.kind === "node" || node.source?.kind === "mesh" || node.source?.kind === "camera"));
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

export function evaluateNodeMotionEasing(easing: NodeMotionEasing, progress: number): number {
  const t = Math.min(Math.max(progress, 0), 1);
  if (easing === "linear") return t;
  if (easing === "ease-in") return t * t * t;
  if (easing === "ease-out") return 1 - (1 - t) ** 3;
  return (1 - Math.cos(Math.PI * t)) / 2;
}

export function isNodeMotion(value: unknown): value is NodeMotion {
  if (!isPlainRecord(value) || !isNodeMotionAxis(value.axis)) return false;
  if (value.kind === "continuous-spin") {
    return isNodeMotionSpeed(value.degreesPerSecond) && Object.keys(value).length === 3;
  }
  if (value.kind === "ping-pong-translation") {
    return isNodeMotionDistance(value.distance) && isNodeMotionDuration(value.durationSeconds) && Object.keys(value).length === 4;
  }
  if (value.kind === "fixed-rotation") {
    return isNodeMotionDegrees(value.degrees) && isNodeMotionDuration(value.durationSeconds) &&
      isNodeMotionEasing(value.easing) && Object.keys(value).length === 5;
  }
  return false;
}

export function areNodeMotionsEqual(left: NodeMotion | undefined, right: NodeMotion | undefined): boolean {
  if (!left || !right || left.kind !== right.kind || left.axis !== right.axis) return false;
  if (left.kind === "continuous-spin") {
    return right.kind === "continuous-spin" && left.degreesPerSecond === right.degreesPerSecond;
  }
  if (left.kind === "ping-pong-translation") {
    return right.kind === "ping-pong-translation" && left.distance === right.distance && left.durationSeconds === right.durationSeconds;
  }
  return right.kind === "fixed-rotation" && left.degrees === right.degrees &&
    left.durationSeconds === right.durationSeconds && left.easing === right.easing;
}
