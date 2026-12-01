import type { MaterialAssignment } from "../materials/types";
import type { Problem } from "../problems/types";
import {
  getNodeMotions,
  isNodeMotionUvMaterialSlotResolvedInSnapshot,
  isUvMotion,
  supportsNodeUvMotion
} from "../snapshot/node-motion";
import type { SceneImportedGlbNode, SceneSnapshot } from "../snapshot/types";
import {
  createImportedMaterialSlotUnresolvedProblem,
  createImportedTargetUnresolvedProblem,
  createMotionUvUnsupportedProblem
} from "./problems";

export function deriveImportedRemapProblems(snapshot: SceneSnapshot): Problem[] {
  const problems: Problem[] = [];
  for (const node of Object.values(snapshot.nodes)) {
    if (node.kind === "imported" && node.remap?.status === "unresolved") {
      const assetId = snapshot.objects[node.ownerObjectId]?.asset.id;
      problems.push(createImportedTargetUnresolvedProblem(node, assetId));
    }
    if (!supportsNodeUvMotion(node)) continue;
    const motions = getNodeMotions(node);
    const ownerObjectId = node.kind === "object" ? node.objectId : node.ownerObjectId;
    const assetId = snapshot.objects[ownerObjectId]?.asset.id;
    const target: Problem["target"] = node.kind === "imported"
      ? { kind: "imported-target", objectId: node.ownerObjectId, nodeId: node.id, importKey: node.importKey }
      : { kind: "object", objectId: node.objectId };
    for (let motionIndex = 0; motionIndex < motions.length; motionIndex += 1) {
      const motion = motions[motionIndex]!;
      if (!isUvMotion(motion) || !motion.materialSlotKey) continue;
      if (!isNodeMotionUvMaterialSlotResolvedInSnapshot(snapshot, node.id, motion)) {
        problems.push(createMotionUvUnsupportedProblem(
          node.id,
          ownerObjectId,
          motionIndex,
          "material-slot-unresolved",
          { assetId, target, materialSlotKey: motion.materialSlotKey }
        ));
      }
    }
  }

  for (const assignment of Object.values(snapshot.materials.assignments)) {
    const problem = deriveUnresolvedSlotProblem(snapshot, assignment);
    if (problem) {
      problems.push(problem);
    }
  }

  return uniqueProblems(problems);
}

function deriveUnresolvedSlotProblem(snapshot: SceneSnapshot, assignment: MaterialAssignment): Problem | null {
  const target = assignment.target;
  if (target.kind !== "material-slot") {
    return null;
  }

  const node = Object.values(snapshot.nodes).find((candidate): candidate is SceneImportedGlbNode =>
    candidate.kind === "imported" &&
    candidate.ownerObjectId === target.objectId &&
    (
      getUnresolvedMaterialSlots(candidate).includes(target.slotId) ||
      (
        candidate.remap?.status === "unresolved" &&
        candidate.materialSlots?.some((slot) => slot.slotKey === target.slotId) === true
      )
    )
  );
  if (!node) {
    return null;
  }
  return createImportedMaterialSlotUnresolvedProblem(
    node,
    target.slotId,
    snapshot.objects[node.ownerObjectId]?.asset.id
  );
}

function getUnresolvedMaterialSlots(node: SceneImportedGlbNode): string[] {
  const value = node.remap?.metadata?.unresolvedMaterialSlots;
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
}

function uniqueProblems(problems: readonly Problem[]): Problem[] {
  const byId = new Map<string, Problem>();
  for (const problem of problems) {
    byId.set(problem.id, problem);
  }
  return [...byId.values()].sort((left, right) => left.id.localeCompare(right.id));
}
