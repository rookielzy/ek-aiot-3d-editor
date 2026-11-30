import { Matrix4, Vector3, type Object3D } from "three";
import {
  computeExplodePartOffset,
  evaluateExplodeFrame,
  resolveNodeMotionPlayback,
  type ExplodeMotion,
  type ExplodePhase
} from "../snapshot/node-motion";

export interface ExplodePartMotionBase {
  readonly nodeId: string;
  readonly object: Object3D;
  readonly basePosition: Vector3;
  readonly currentAnimatedPosition: Vector3;
}

export interface ExplodePartRuntimeBinding<TBase extends ExplodePartMotionBase = ExplodePartMotionBase> {
  readonly partIndex: number;
  readonly nodeId: string;
  readonly object: Object3D;
  readonly base: TBase;
  readonly startPosition: Vector3;
  readonly explodedPosition: Vector3;
  readonly targetPosition: Vector3;
  yielded: boolean;
}

export interface ActiveExplodeTrack<TBase extends ExplodePartMotionBase = ExplodePartMotionBase> {
  readonly nodeId: string;
  readonly motionIndex: number;
  readonly motion: ExplodeMotion;
  readonly phase: ExplodePhase;
  readonly parts: ExplodePartRuntimeBinding<TBase>[];
}

export interface CreateExplodeTrackOptions<TBase extends ExplodePartMotionBase> {
  nodeId: string;
  motionIndex: number;
  ownerObject?: Object3D;
  motion: ExplodeMotion;
  phase: ExplodePhase;
  /** When true (edit preview of explicit reassemble), parts start at exploded positions and animate to base. */
  startFromExploded?: boolean;
  resolvePartBase(partNodeId: string): TBase | null;
  isPartBlocked?(partNodeId: string): boolean;
}

const TEMP_WORLD_BASE = new Vector3();
const TEMP_WORLD_OFFSET = new Vector3();
const TEMP_OWNER_ORIGIN = new Vector3();
const TEMP_OWNER_TARGET = new Vector3();
const TEMP_INV_PARENT = new Matrix4();

function computeExplodedLocalPosition(
  partObject: Object3D,
  basePosition: Vector3,
  offset: readonly [number, number, number],
  ownerObject?: Object3D
): Vector3 {
  const parent = partObject.parent;
  if (!parent || !ownerObject || parent === ownerObject) {
    return new Vector3(
      basePosition.x + offset[0],
      basePosition.y + offset[1],
      basePosition.z + offset[2]
    );
  }
  ownerObject.updateWorldMatrix(true, false);
  parent.updateWorldMatrix(true, false);
  TEMP_OWNER_ORIGIN.set(0, 0, 0).applyMatrix4(ownerObject.matrixWorld);
  TEMP_OWNER_TARGET.set(offset[0], offset[1], offset[2]).applyMatrix4(ownerObject.matrixWorld);
  TEMP_WORLD_OFFSET.subVectors(TEMP_OWNER_TARGET, TEMP_OWNER_ORIGIN);
  TEMP_WORLD_BASE.copy(basePosition).applyMatrix4(parent.matrixWorld);
  TEMP_WORLD_BASE.add(TEMP_WORLD_OFFSET);
  TEMP_INV_PARENT.copy(parent.matrixWorld).invert();
  return TEMP_WORLD_BASE.clone().applyMatrix4(TEMP_INV_PARENT);
}

export function createActiveExplodeTrack<TBase extends ExplodePartMotionBase>(
  options: CreateExplodeTrackOptions<TBase>
): ActiveExplodeTrack<TBase> | null {
  const bindings: ExplodePartRuntimeBinding<TBase>[] = [];
  let unblockedCount = 0;

  for (let partIndex = 0; partIndex < options.motion.parts.length; partIndex += 1) {
    const part = options.motion.parts[partIndex]!;
    const base = options.resolvePartBase(part.nodeId);
    if (!base) {
      return null;
    }
    const offset = computeExplodePartOffset(part.direction, part.distance);
    const explodedPosition = computeExplodedLocalPosition(
      base.object,
      base.basePosition,
      offset,
      options.ownerObject
    );
    const yielded = Boolean(options.isPartBlocked?.(part.nodeId));
    if (!yielded) {
      unblockedCount += 1;
    }
    const startPosition = options.startFromExploded
      ? explodedPosition.clone()
      : base.currentAnimatedPosition.clone();
    const targetPosition = options.phase === "explode"
      ? explodedPosition.clone()
      : base.basePosition.clone();

    bindings.push({
      partIndex,
      nodeId: part.nodeId,
      object: base.object,
      base,
      startPosition,
      explodedPosition,
      targetPosition,
      yielded
    });
  }

  if (bindings.length === 0 || unblockedCount === 0) {
    return null;
  }

  return {
    nodeId: options.nodeId,
    motionIndex: options.motionIndex,
    motion: options.motion,
    phase: options.phase,
    parts: bindings
  };
}

export function yieldExplodeTrackParts<TBase extends ExplodePartMotionBase>(
  track: ActiveExplodeTrack<TBase>,
  shouldYield: (binding: ExplodePartRuntimeBinding<TBase>) => boolean
): { yieldedAny: boolean; remaining: boolean } {
  let yieldedAny = false;
  let remaining = false;
  for (const binding of track.parts) {
    if (binding.yielded) continue;
    if (shouldYield(binding)) {
      binding.yielded = true;
      yieldedAny = true;
    } else {
      remaining = true;
    }
  }
  return { yieldedAny, remaining };
}

export function applyExplodeTrackFrame<TBase extends ExplodePartMotionBase>(
  track: ActiveExplodeTrack<TBase>,
  elapsedMs: number,
  syncPosition: (base: TBase) => void
): { active: boolean; updatedObjects: Object3D[] } {
  const configuredPlayback = resolveNodeMotionPlayback(track.motion);
  // Reassemble always settles once at the base pose rather than looping back to exploded.
  const playback = track.phase === "reassemble"
    ? { mode: "once" as const, delaySeconds: configuredPlayback.delaySeconds, endBehavior: "hold" as const }
    : configuredPlayback;
  const frame = evaluateExplodeFrame(
    elapsedMs,
    track.parts.length,
    track.motion.durationSeconds,
    track.motion.staggerSeconds,
    track.motion.easing,
    playback,
    track.phase
  );
  const updatedObjects: Object3D[] = [];

  for (let index = 0; index < track.parts.length; index += 1) {
    const binding = track.parts[index]!;
    if (binding.yielded) continue;

    if (frame.resetToBase) {
      binding.base.currentAnimatedPosition.copy(binding.base.basePosition);
    } else {
      const progress = frame.partProgress[index] ?? 0;
      if (frame.inFirstLeg) {
        binding.base.currentAnimatedPosition.lerpVectors(binding.startPosition, binding.targetPosition, progress);
      } else {
        const from = track.phase === "explode" ? binding.base.basePosition : binding.explodedPosition;
        const to = track.phase === "explode" ? binding.explodedPosition : binding.base.basePosition;
        binding.base.currentAnimatedPosition.lerpVectors(from, to, progress);
      }
    }
    syncPosition(binding.base);
    updatedObjects.push(binding.object);
  }

  return { active: frame.active, updatedObjects };
}
