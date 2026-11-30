import {
  areNodeMotionListsEqual,
  cloneNodeMotion,
  cloneNodeMotions,
  getNodeMotions,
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
  const previousTargetIds = new Set<string>(
    previousMotions.flatMap((motion) =>
      isTriggerableNodeMotion(motion) && motion.trigger?.kind === "click" && motion.trigger.targetNodeId
        ? [motion.trigger.targetNodeId]
        : []
    )
  );
  for (const motion of command.motions) {
    if (!supportsNodeMotionKind(node, motion.kind)) {
      throw new Error(`Node ${command.nodeId} does not support ${motion.kind} motions.`);
    }
    validateMotionTriggerTarget(snapshot, motion, previousTargetIds);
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
