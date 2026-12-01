import {
  areNodeMotionListsEqual,
  cloneNodeMotion,
  cloneNodeMotions,
  getNodeMotions,
  isCameraTransitionMotion,
  isExplodeMotion,
  isNodeMotion,
  isNodeMotionCameraViewResolved,
  isNodeMotionExplodePartResolved,
  isNodeMotionFollowTargetResolved,
  isTargetConstraintMotion,
  isTriggerableNodeMotion,
  supportsNodeMotion,
  supportsNodeMotionKind,
  supportsNodeMotionTriggerTarget,
  type NodeMotion
} from "../snapshot/node-motion";
import type { SceneSnapshot } from "../snapshot/types";
import type { SetNodeMotionCommand, SetNodeMotionsCommand } from "./types";

export function applySetNodeMotion(snapshot: SceneSnapshot, command: SetNodeMotionCommand): SceneSnapshot {
  return applySetNodeMotions(snapshot, {
    type: "set-node-motions",
    nodeId: command.nodeId,
    motions: command.motion === null ? [] : [command.motion]
  });
}

export function applySetNodeMotions(snapshot: SceneSnapshot, command: SetNodeMotionsCommand): SceneSnapshot {
  const node = snapshot.nodes[command.nodeId];
  if (!supportsNodeMotion(node)) {
    throw new Error(`Node ${command.nodeId} does not support motion.`);
  }
  const previousMotions = getNodeMotions(node);
  const previousTriggerTargetIds = new Set<string>(
    previousMotions.flatMap((motion) =>
      isTriggerableNodeMotion(motion) && motion.trigger?.kind === "click" && motion.trigger.targetNodeId
        ? [motion.trigger.targetNodeId]
        : []
    )
  );
  const previousMotionTargetIds = new Set<string>(
    previousMotions.flatMap((motion) =>
      isTargetConstraintMotion(motion) && motion.targetNodeId
        ? [motion.targetNodeId]
        : []
    )
  );
  const previousExplodePartIds = new Set<string>(
    previousMotions.flatMap((motion) =>
      isExplodeMotion(motion)
        ? motion.parts.map((part) => part.nodeId)
        : []
    )
  );
  const previousCameraViewIds = new Set<string>(
    previousMotions.flatMap((motion) =>
      isCameraTransitionMotion(motion) && motion.cameraViewId
        ? [motion.cameraViewId]
        : []
    )
  );
  for (const motion of command.motions) {
    if (!isNodeMotion(motion)) {
      throw new Error(`Invalid motion payload for node ${command.nodeId}.`);
    }
    if (!supportsNodeMotionKind(node, motion.kind)) {
      throw new Error(`Node ${command.nodeId} does not support ${motion.kind} motions.`);
    }
    validateMotionTriggerTarget(snapshot, motion, previousTriggerTargetIds);
    validateMotionFollowTarget(snapshot, command.nodeId, motion, previousMotionTargetIds);
    validateMotionExplodeParts(snapshot, motion, previousExplodePartIds);
    validateMotionCameraView(snapshot, motion, previousCameraViewIds);
  }
  if (areNodeMotionListsEqual(previousMotions, command.motions)) {
    return snapshot;
  }
  const next = { ...node };
  delete next.motion;
  delete next.motions;
  if (command.motions.length === 1) {
    next.motion = cloneNodeMotion(command.motions[0]!);
  } else if (command.motions.length > 1) {
    next.motions = cloneNodeMotions(command.motions);
  }
  return { ...snapshot, nodes: { ...snapshot.nodes, [node.id]: next } };
}

function validateMotionTriggerTarget(
  snapshot: SceneSnapshot,
  motion: NodeMotion,
  previousTargetIds: ReadonlySet<string>
): void {
  const nextTargetId = isTriggerableNodeMotion(motion) && motion.trigger?.kind === "click"
    ? motion.trigger.targetNodeId
    : undefined;
  if (nextTargetId !== undefined && !previousTargetIds.has(nextTargetId)) {
    const triggerTarget = snapshot.nodes[nextTargetId];
    if (!supportsNodeMotionTriggerTarget(triggerTarget)) {
      throw new Error(`Node ${nextTargetId} cannot be used as a motion click trigger target.`);
    }
  }
}

function validateMotionFollowTarget(
  snapshot: SceneSnapshot,
  nodeId: string,
  motion: NodeMotion,
  previousTargetIds: ReadonlySet<string>
): void {
  if (!isTargetConstraintMotion(motion)) return;
  const nextTargetId = motion.targetNodeId;
  if (nextTargetId === undefined) return;
  if (nextTargetId === nodeId) {
    throw new Error(`Node ${nodeId} cannot target itself for ${motion.kind} motion.`);
  }
  if (!previousTargetIds.has(nextTargetId) && !isNodeMotionFollowTargetResolved(snapshot, nodeId, nextTargetId)) {
    throw new Error(`Node ${nextTargetId} cannot be used as a ${motion.kind} motion target.`);
  }
}

function validateMotionExplodeParts(
  snapshot: SceneSnapshot,
  motion: NodeMotion,
  previousPartIds: ReadonlySet<string>
): void {
  if (!isExplodeMotion(motion)) return;
  for (const part of motion.parts) {
    if (!previousPartIds.has(part.nodeId) && !isNodeMotionExplodePartResolved(snapshot, part.nodeId)) {
      throw new Error(`Node ${part.nodeId} cannot be used as an explode motion part.`);
    }
  }
}

function validateMotionCameraView(
  snapshot: SceneSnapshot,
  motion: NodeMotion,
  previousCameraViewIds: ReadonlySet<string>
): void {
  if (!isCameraTransitionMotion(motion)) return;
  const nextCameraViewId = motion.cameraViewId;
  if (nextCameraViewId === undefined) return;
  if (!previousCameraViewIds.has(nextCameraViewId) && !isNodeMotionCameraViewResolved(snapshot, nextCameraViewId)) {
    throw new Error(`Camera view ${nextCameraViewId} does not exist for camera-transition motion.`);
  }
}
