import type { Problem } from "../problems/types";
import type { TextureSlotName } from "../materials/types";
import type { NodeMotionUvTextureSlot } from "../snapshot/node-motion";
import type { SceneImportedGlbNode } from "../snapshot/types";
import { createDisplayMessageDescriptor } from "../i18n/display-messages";
import type { RuntimeImportedTargetMatch } from "./imported-target-resolver";

export { createMissingAssetProblem } from "../assets/problems";
export type { Problem } from "../problems/types";

export type EnvironmentProjectionRole = "background" | "environment" | "background-cubemap-face" | "environment-cubemap-face";
export interface MaterialTextureProblemInput {
  materialId: string;
  objectId: string;
  slot: TextureSlotName;
  textureSlot: { assetId: string };
}

export function createEnvironmentAssetUnresolvedProblem(assetId: string, role: EnvironmentProjectionRole): Problem {
  return {
    id: `environment-asset-unresolved:${role}:${assetId}`,
    severity: "warning",
    code: "environment-asset-unresolved",
    assetId,
    source: "runtime",
    target: { kind: "environment", assetId },
    recoverability: "user-action",
    message: `${formatRole(role)} asset ${assetId} could not be resolved.`,
    display: {
      title: `${formatRole(role)} asset could not be resolved`,
      titleDescriptor: problemDescriptor("environment.assetUnresolved", "title", `${formatRole(role)} asset could not be resolved`, { assetId, role }),
      detail: `Asset ${assetId} is missing or unavailable.`,
      detailDescriptor: problemDescriptor("environment.assetUnresolved", "detail", "Asset {assetId} is missing or unavailable.", { assetId, role })
    },
    metadata: { role }
  };
}

export function createEnvironmentAssetLoadProblem(
  assetId: string,
  role: EnvironmentProjectionRole,
  error: unknown
): Problem {
  const message = error instanceof Error ? error.message : String(error);
  return {
    id: `environment-asset-load-failed:${role}:${assetId}`,
    severity: "error",
    code: "environment-asset-load-failed",
    assetId,
    source: "runtime",
    target: { kind: "environment", assetId },
    recoverability: "user-action",
    message,
    display: {
      title: `${formatRole(role)} asset failed to load`,
      titleDescriptor: problemDescriptor("environment.assetLoadFailed", "title", `${formatRole(role)} asset failed to load`, { assetId, role }),
      detail: message
    },
    metadata: { role }
  };
}

export function createEnvironmentAssetResolveProblem(
  assetId: string,
  role: EnvironmentProjectionRole,
  error: unknown
): Problem {
  const message = error instanceof Error ? error.message : String(error);
  return {
    id: `environment-asset-resolve-failed:${role}:${assetId}`,
    severity: "error",
    code: "environment-asset-resolve-failed",
    assetId,
    source: "runtime",
    target: { kind: "environment", assetId },
    recoverability: "user-action",
    message,
    display: {
      title: `${formatRole(role)} asset failed to resolve`,
      titleDescriptor: problemDescriptor("environment.assetResolveFailed", "title", `${formatRole(role)} asset failed to resolve`, { assetId, role }),
      detail: message
    },
    metadata: { role }
  };
}

export function createEnvironmentPmremProblem(assetId: string, role: EnvironmentProjectionRole, error: unknown): Problem {
  const message = error instanceof Error ? error.message : String(error);
  return {
    id: `environment-pmrem-failed:${role}:${assetId}`,
    severity: "error",
    code: "environment-pmrem-failed",
    assetId,
    source: "runtime",
    target: { kind: "environment", assetId },
    recoverability: "automatic",
    message,
    display: {
      title: `${formatRole(role)} PMREM generation failed`,
      titleDescriptor: problemDescriptor("environment.pmremFailed", "title", `${formatRole(role)} PMREM generation failed`, { assetId, role }),
      detail: message
    },
    metadata: { role }
  };
}

export function createEnvironmentUnsupportedSettingProblem(setting: string, role: EnvironmentProjectionRole, detail: string): Problem {
  return {
    id: `environment-unsupported-setting:${role}:${setting}`,
    severity: "info",
    code: "environment-unsupported-setting",
    source: "runtime",
    target: { kind: "environment" },
    recoverability: "automatic",
    message: detail,
    display: {
      title: `${formatRole(role)} setting is not supported`,
      titleDescriptor: problemDescriptor("environment.unsupportedSetting", "title", `${formatRole(role)} setting is not supported`, { role, setting }),
      detail,
      detailDescriptor: problemDescriptor("environment.unsupportedSetting", "detail", detail, { role, setting })
    },
    metadata: { role, setting }
  };
}

export function createMaterialTextureAssetUnresolvedProblem(input: MaterialTextureProblemInput): Problem {
  return {
    id: `material-texture-asset-unresolved:${input.materialId}:${input.slot}:${input.textureSlot.assetId}:${input.objectId}`,
    severity: "warning",
    code: "material-texture-asset-unresolved",
    objectId: input.objectId,
    assetId: input.textureSlot.assetId,
    source: "runtime",
    target: {
      kind: "texture-slot",
      materialId: input.materialId,
      slot: input.slot,
      assetId: input.textureSlot.assetId
    },
    recoverability: "user-action",
    message: `Material texture asset ${input.textureSlot.assetId} could not be resolved.`,
    display: {
      title: "Material texture asset could not be resolved",
      titleDescriptor: problemDescriptor("material.textureAssetUnresolved", "title", "Material texture asset could not be resolved", {
        materialId: input.materialId,
        objectId: input.objectId,
        slot: input.slot,
        assetId: input.textureSlot.assetId
      }),
      detail: `Texture slot ${input.slot} references missing or unavailable asset ${input.textureSlot.assetId}.`,
      detailDescriptor: problemDescriptor("material.textureAssetUnresolved", "detail", "Texture slot {slot} references missing or unavailable asset {assetId}.", {
        materialId: input.materialId,
        objectId: input.objectId,
        slot: input.slot,
        assetId: input.textureSlot.assetId
      })
    },
    metadata: { slot: input.slot }
  };
}

export function createMaterialTextureAssetLoadProblem(input: MaterialTextureProblemInput, error: unknown): Problem {
  const message = error instanceof Error ? error.message : String(error);
  return {
    id: `material-texture-asset-load-failed:${input.materialId}:${input.slot}:${input.textureSlot.assetId}:${input.objectId}`,
    severity: "error",
    code: "material-texture-asset-load-failed",
    objectId: input.objectId,
    assetId: input.textureSlot.assetId,
    source: "runtime",
    target: {
      kind: "texture-slot",
      materialId: input.materialId,
      slot: input.slot,
      assetId: input.textureSlot.assetId
    },
    recoverability: "user-action",
    message,
    display: {
      title: "Material texture asset failed to load",
      titleDescriptor: problemDescriptor("material.textureAssetLoadFailed", "title", "Material texture asset failed to load", {
        materialId: input.materialId,
        objectId: input.objectId,
        slot: input.slot,
        assetId: input.textureSlot.assetId
      }),
      detail: message
    },
    metadata: { slot: input.slot }
  };
}

export function createMaterialTextureAssetResolveProblem(input: MaterialTextureProblemInput, error: unknown): Problem {
  const message = error instanceof Error ? error.message : String(error);
  return {
    id: `material-texture-asset-resolve-failed:${input.materialId}:${input.slot}:${input.textureSlot.assetId}:${input.objectId}`,
    severity: "error",
    code: "material-texture-asset-resolve-failed",
    objectId: input.objectId,
    assetId: input.textureSlot.assetId,
    source: "runtime",
    target: {
      kind: "texture-slot",
      materialId: input.materialId,
      slot: input.slot,
      assetId: input.textureSlot.assetId
    },
    recoverability: "user-action",
    message,
    display: {
      title: "Material texture asset failed to resolve",
      titleDescriptor: problemDescriptor("material.textureAssetResolveFailed", "title", "Material texture asset failed to resolve", {
        materialId: input.materialId,
        objectId: input.objectId,
        slot: input.slot,
        assetId: input.textureSlot.assetId
      }),
      detail: message
    },
    metadata: { slot: input.slot }
  };
}

export function createImportedTargetMissingProblem(match: RuntimeImportedTargetMatch): Problem {
  return {
    id: `imported-target-missing:${match.ownerObjectId}:${match.node.id}:${match.importKey}`,
    severity: "warning",
    code: "imported-target-missing",
    objectId: match.ownerObjectId,
    source: "runtime",
    target: {
      kind: "imported-target",
      objectId: match.ownerObjectId,
      nodeId: match.node.id,
      importKey: match.importKey
    },
    recoverability: "user-action",
    message: match.message ?? `Imported target ${match.importKey} could not be matched in the loaded GLB.`,
    display: {
      title: "Imported target could not be matched",
      titleDescriptor: problemDescriptor("importedTarget.missing", "title", "Imported target could not be matched", { importKey: match.importKey, objectId: match.ownerObjectId }),
      detail: match.message ?? `The loaded GLB no longer exposes ${match.importKey}.`,
      detailDescriptor: match.message ? undefined : problemDescriptor("importedTarget.missing", "detail", "The loaded GLB no longer exposes {importKey}.", { importKey: match.importKey, objectId: match.ownerObjectId })
    },
    metadata: {
      importKey: match.importKey,
      sourceKind: match.source.kind,
      sourcePath: match.source.path
    }
  };
}

export function createImportedTargetUnresolvedProblem(node: SceneImportedGlbNode, assetId?: string): Problem {
  const previousImportKey = node.remap?.previousImportKey ?? node.importKey;
  const candidateImportKeys = node.remap?.candidateImportKeys ?? [];
  return {
    id: `imported-target-unresolved:${node.ownerObjectId}:${node.id}:${previousImportKey}`,
    severity: "warning",
    code: "imported-target-unresolved",
    objectId: node.ownerObjectId,
    ...(assetId ? { assetId } : {}),
    source: "runtime",
    target: {
      kind: "imported-target",
      objectId: node.ownerObjectId,
      nodeId: node.id,
      importKey: node.importKey
    },
    recoverability: "user-action",
    message: `Imported target ${previousImportKey} could not be remapped during GLB reimport.`,
    display: {
      title: "Imported target needs remap",
      titleDescriptor: problemDescriptor("importedTarget.needsRemap", "title", "Imported target needs remap", {
        importKey: node.importKey,
        previousImportKey,
        candidateCount: candidateImportKeys.length
      }),
      detail: candidateImportKeys.length > 0
        ? `Previous target ${previousImportKey} has ${candidateImportKeys.length} possible replacement targets.`
        : `Previous target ${previousImportKey} was not found in the replacement GLB.`,
      detailDescriptor: problemDescriptor("importedTarget.needsRemap", "detail", candidateImportKeys.length > 0
        ? "Previous target {previousImportKey} has {candidateCount} possible replacement targets."
        : "Previous target {previousImportKey} was not found in the replacement GLB.", {
        importKey: node.importKey,
        previousImportKey,
        candidateCount: candidateImportKeys.length
      }),
      actionLabel: "Review remap",
      actionLabelDescriptor: problemDescriptor("importedTarget.reviewRemap", "actionLabel", "Review remap", { importKey: node.importKey, previousImportKey })
    },
    metadata: {
      importKey: node.importKey,
      previousImportKey,
      candidateImportKeys,
      sourceKind: node.source.kind,
      sourcePath: node.source.path
    }
  };
}

export function createImportedMaterialSlotUnresolvedProblem(
  node: SceneImportedGlbNode,
  slotId: string,
  assetId?: string,
  reason: "slot-missing" | "runtime-target-missing" = "slot-missing"
): Problem {
  const runtimeTargetMissing = reason === "runtime-target-missing";
  return {
    id: `imported-material-slot-unresolved:${node.ownerObjectId}:${node.id}:${slotId}`,
    severity: "warning",
    code: "imported-material-slot-unresolved",
    objectId: node.ownerObjectId,
    ...(assetId ? { assetId } : {}),
    source: "runtime",
    target: {
      kind: "imported-material-slot",
      objectId: node.ownerObjectId,
      nodeId: node.id,
      importKey: node.importKey,
      slotId
    },
    recoverability: "user-action",
    message: runtimeTargetMissing
      ? `Imported material slot ${slotId} has no matched runtime target.`
      : `Imported material slot ${slotId} could not be remapped during GLB reimport.`,
    display: {
      title: runtimeTargetMissing ? "Imported material slot unavailable" : "Imported material slot needs remap",
      titleDescriptor: problemDescriptor(runtimeTargetMissing ? "importedMaterialSlot.unavailable" : "importedMaterialSlot.needsRemap", "title", runtimeTargetMissing ? "Imported material slot unavailable" : "Imported material slot needs remap", {
        importKey: node.importKey,
        slotId,
        reason
      }),
      detail: runtimeTargetMissing
        ? `Material assignment target ${slotId} remains durable but no runtime imported target was registered.`
        : `Material assignment target ${slotId} remains durable but no replacement slot was matched.`,
      detailDescriptor: problemDescriptor(runtimeTargetMissing ? "importedMaterialSlot.unavailable" : "importedMaterialSlot.needsRemap", "detail", runtimeTargetMissing
        ? "Material assignment target {slotId} remains durable but no runtime imported target was registered."
        : "Material assignment target {slotId} remains durable but no replacement slot was matched.", {
        importKey: node.importKey,
        slotId,
        reason
      }),
      actionLabel: runtimeTargetMissing ? "Review imported target" : "Review remap",
      actionLabelDescriptor: problemDescriptor(runtimeTargetMissing ? "importedMaterialSlot.reviewTarget" : "importedMaterialSlot.reviewRemap", "actionLabel", runtimeTargetMissing ? "Review imported target" : "Review remap", {
        importKey: node.importKey,
        slotId,
        reason
      })
    },
    metadata: {
      importKey: node.importKey,
      slotId,
      reason,
      previousImportKey: node.remap?.previousImportKey ?? node.importKey
    }
  };
}

export function createImportedMaterialSlotAssignmentUnresolvedProblem(
  objectId: string,
  slotId: string,
  assetId?: string,
  reason = `Imported material slot ${slotId} could not be resolved.`
): Problem {
  return {
    id: `imported-material-slot-unresolved:${objectId}:assignment:${slotId}`,
    severity: "warning",
    code: "imported-material-slot-unresolved",
    objectId,
    ...(assetId ? { assetId } : {}),
    source: "runtime",
    target: { kind: "object", objectId },
    recoverability: "user-action",
    message: reason,
    display: {
      title: "Imported material slot needs remap",
      titleDescriptor: problemDescriptor("importedMaterialSlot.assignmentNeedsRemap", "title", "Imported material slot needs remap", { objectId, slotId }),
      detail: `Material assignment target ${slotId} remains durable but no imported slot was matched.`,
      detailDescriptor: problemDescriptor("importedMaterialSlot.assignmentNeedsRemap", "detail", "Material assignment target {slotId} remains durable but no imported slot was matched.", { objectId, slotId }),
      actionLabel: "Review remap",
      actionLabelDescriptor: problemDescriptor("importedMaterialSlot.reviewRemap", "actionLabel", "Review remap", { objectId, slotId })
    },
    metadata: { slotId }
  };
}

export function createImportedMaterialSlotProjectionProblem(
  node: SceneImportedGlbNode,
  slotId: string,
  reason: string,
  assetId?: string
): Problem {
  return {
    id: `imported-material-slot-projection-failed:${node.ownerObjectId}:${node.id}:${slotId}`,
    severity: "warning",
    code: "imported-material-slot-projection-failed",
    objectId: node.ownerObjectId,
    ...(assetId ? { assetId } : {}),
    source: "runtime",
    target: {
      kind: "imported-material-slot",
      objectId: node.ownerObjectId,
      nodeId: node.id,
      importKey: node.importKey,
      slotId
    },
    recoverability: "user-action",
    message: reason,
    display: {
      title: "Imported material slot could not be projected",
      titleDescriptor: problemDescriptor("importedMaterialSlot.projectionFailed", "title", "Imported material slot could not be projected", { importKey: node.importKey, slotId }),
      detail: reason,
      actionLabel: "Review material slot",
      actionLabelDescriptor: problemDescriptor("importedMaterialSlot.reviewMaterialSlot", "actionLabel", "Review material slot", { importKey: node.importKey, slotId })
    },
    metadata: {
      importKey: node.importKey,
      slotId,
      sourceKind: node.source.kind,
      sourcePath: node.source.path
    }
  };
}

export function createImportedTargetAmbiguousProblem(match: RuntimeImportedTargetMatch): Problem {
  return {
    id: `imported-target-ambiguous:${match.ownerObjectId}:${match.node.id}:${match.importKey}`,
    severity: "warning",
    code: "imported-target-ambiguous",
    objectId: match.ownerObjectId,
    source: "runtime",
    target: {
      kind: "imported-target",
      objectId: match.ownerObjectId,
      nodeId: match.node.id,
      importKey: match.importKey
    },
    recoverability: "user-action",
    message: match.message ?? `Imported target ${match.importKey} matched multiple runtime objects.`,
    display: {
      title: "Imported target match is ambiguous",
      titleDescriptor: problemDescriptor("importedTarget.ambiguous", "title", "Imported target match is ambiguous", { importKey: match.importKey, objectId: match.ownerObjectId }),
      detail: match.message ?? `The runtime could not choose one loaded GLB object for ${match.importKey}.`,
      detailDescriptor: match.message ? undefined : problemDescriptor("importedTarget.ambiguous", "detail", "The runtime could not choose one loaded GLB object for {importKey}.", { importKey: match.importKey, objectId: match.ownerObjectId })
    },
    metadata: {
      importKey: match.importKey,
      sourceKind: match.source.kind,
      sourcePath: match.source.path
    }
  };
}

export function createImportedTargetNonTransformableProblem(match: RuntimeImportedTargetMatch): Problem {
  return {
    id: `imported-target-non-transformable:${match.ownerObjectId}:${match.node.id}:${match.importKey}`,
    severity: "info",
    code: "imported-target-non-transformable",
    objectId: match.ownerObjectId,
    source: "runtime",
    target: {
      kind: "imported-target",
      objectId: match.ownerObjectId,
      nodeId: match.node.id,
      importKey: match.importKey
    },
    recoverability: "automatic",
    message: `Imported target ${match.importKey} is linked to a shared runtime object and cannot be transformed independently.`,
    display: {
      title: "Imported target cannot be transformed independently",
      titleDescriptor: problemDescriptor("importedTarget.nonTransformable", "title", "Imported target cannot be transformed independently", { importKey: match.importKey, objectId: match.ownerObjectId }),
      detailDescriptor: problemDescriptor("importedTarget.nonTransformable", "detail", "Imported target {importKey} is linked to a shared runtime object and cannot be transformed independently.", { importKey: match.importKey, objectId: match.ownerObjectId })
    },
    metadata: {
      importKey: match.importKey,
      sourceKind: match.source.kind,
      sourcePath: match.source.path,
      aliasNodeIds: match.aliasNodeIds
    }
  };
}

export function createMotionGlbClipMissingProblem(
  nodeId: string,
  objectId: string,
  motionIndex: number,
  clipRef: string,
  assetId?: string
): Problem {
  return {
    id: `motion-glb-clip-missing:${nodeId}:${motionIndex}`,
    severity: "warning",
    code: "motion-glb-clip-missing",
    objectId,
    ...(assetId ? { assetId } : {}),
    source: "runtime",
    target: { kind: "object", objectId },
    recoverability: "user-action",
    message: `Motion on node ${nodeId} references GLB animation clip ${clipRef}, which is not available in the loaded asset.`,
    display: {
      title: "GLB animation clip is unavailable",
      titleDescriptor: problemDescriptor("motionGlbClip.missing", "title", "GLB animation clip is unavailable", {
        nodeId,
        objectId,
        clipRef,
        motionIndex
      }),
      detail: `Motion on node ${nodeId} references GLB animation clip ${clipRef}, which is not available in the loaded asset.`,
      detailDescriptor: problemDescriptor("motionGlbClip.missing", "detail", "Motion on node {nodeId} references GLB animation clip {clipRef}, which is not available in the loaded asset.", {
        nodeId,
        objectId,
        clipRef,
        motionIndex
      })
    },
    metadata: {
      nodeId,
      motionIndex,
      clipRef
    }
  };
}

export function createMotionExplodePartUnresolvedProblem(
  nodeId: string,
  objectId: string | undefined,
  motionIndex: number,
  partIndex: number,
  partNodeId: string,
  reason: "unresolved" | "not-transformable",
  assetId?: string,
  explicitTarget?: Problem["target"]
): Problem {
  const notTransformable = reason === "not-transformable";
  const detail = notTransformable
    ? `Explode motion on node ${nodeId} references part ${partNodeId}, which cannot be transformed independently.`
    : `Explode motion on node ${nodeId} references part ${partNodeId}, which could not be resolved in the loaded scene.`;
  return {
    id: `motion-explode-part-unresolved:${nodeId}:${motionIndex}:${partIndex}`,
    severity: "warning",
    code: "motion-explode-part-unresolved",
    ...(objectId ? { objectId } : {}),
    ...(assetId ? { assetId } : {}),
    source: "runtime",
    target: explicitTarget ?? (objectId ? { kind: "object", objectId } : { kind: "scene", sceneId: nodeId }),
    recoverability: "user-action",
    message: detail,
    display: {
      title: notTransformable ? "Explode part cannot be transformed independently" : "Explode part could not be resolved",
      titleDescriptor: problemDescriptor(
        notTransformable ? "motionExplodePart.notTransformable" : "motionExplodePart.unresolved",
        "title",
        notTransformable ? "Explode part cannot be transformed independently" : "Explode part could not be resolved",
        { nodeId, partNodeId, motionIndex, partIndex, reason }
      ),
      detail,
      detailDescriptor: problemDescriptor(
        notTransformable ? "motionExplodePart.notTransformable" : "motionExplodePart.unresolved",
        "detail",
        notTransformable
          ? "Explode motion on node {nodeId} references part {partNodeId}, which cannot be transformed independently."
          : "Explode motion on node {nodeId} references part {partNodeId}, which could not be resolved in the loaded scene.",
        { nodeId, partNodeId, motionIndex, partIndex, reason }
      )
    },
    metadata: {
      nodeId,
      motionIndex,
      partIndex,
      partNodeId,
      reason
    }
  };
}

const UV_TEXTURE_SLOT_LABELS: Record<NodeMotionUvTextureSlot, string> = {
  map: "Base color map",
  emissiveMap: "Emissive map",
  alphaMap: "Alpha map"
};

const UV_UNSUPPORTED_PROBLEM_SPECS = {
  "no-mesh": {
    code: "motion-uv-no-mesh",
    path: "motionUv.noMesh",
    title: "UV motion requires mesh geometry",
    detailTemplate: "UV motion on node {nodeId} was skipped because this object has no renderable mesh geometry."
  },
  "missing-uv": {
    code: "motion-uv-missing",
    path: "motionUv.missingUv",
    title: "UV motion requires vertex UV coordinates",
    detailTemplate: "UV motion on node {nodeId} was skipped because its mesh geometry has no vertex UV coordinates. Use Flow indicator instead."
  },
  "missing-texture": {
    code: "motion-uv-texture-missing",
    path: "motionUv.missingTexture",
    title: "UV motion requires a target texture",
    detailTemplate: "UV motion on node {nodeId} was skipped because no mesh has a valid texture in {textureSlotLabel}. Assign a texture or switch to Built-in pattern preset."
  },
  "material-slot-unresolved": {
    code: "motion-uv-material-slot-unresolved",
    path: "motionUv.materialSlotUnresolved",
    title: "UV motion material slot is unresolved",
    detailTemplate: "UV motion on node {nodeId} references material slot {materialSlotKey}, which could not be resolved in the current asset."
  }
} as const;

export interface MotionUvUnsupportedProblemOptions {
  assetId?: string;
  target?: Problem["target"];
  textureSlot?: NodeMotionUvTextureSlot;
  materialSlotKey?: string;
}

export function createMotionUvUnsupportedProblem(
  nodeId: string,
  objectId: string | undefined,
  motionIndex: number,
  reason: "no-mesh" | "missing-uv" | "missing-texture" | "material-slot-unresolved",
  options: MotionUvUnsupportedProblemOptions = {}
): Problem {
  const { assetId, target: explicitTarget, textureSlot, materialSlotKey } = options;
  const resolvedSlot = textureSlot ?? "map";
  const resolvedMaterialSlotKey = materialSlotKey ?? "(unknown)";
  const spec = UV_UNSUPPORTED_PROBLEM_SPECS[reason];
  const detailPath = reason === "missing-texture" ? `${spec.path}.${resolvedSlot}` : spec.path;
  const detailFallback = spec.detailTemplate
    .replace("{textureSlotLabel}", UV_TEXTURE_SLOT_LABELS[resolvedSlot]);
  const detail = detailFallback
    .replace("{nodeId}", nodeId)
    .replace("{materialSlotKey}", resolvedMaterialSlotKey);
  const descriptorValues = {
    nodeId,
    motionIndex,
    reason,
    ...(reason === "missing-texture" ? { textureSlot: resolvedSlot } : {}),
    ...(reason === "material-slot-unresolved" ? { materialSlotKey: resolvedMaterialSlotKey } : {})
  };
  return {
    id: `motion-uv-unsupported:${nodeId}:${motionIndex}`,
    severity: "warning",
    code: spec.code,
    ...(objectId ? { objectId } : {}),
    ...(assetId ? { assetId } : {}),
    source: "runtime",
    target: explicitTarget ?? (objectId ? { kind: "object", objectId } : { kind: "scene", sceneId: nodeId }),
    recoverability: "user-action",
    message: detail,
    display: {
      title: spec.title,
      titleDescriptor: problemDescriptor(spec.path, "title", spec.title, descriptorValues),
      detail,
      detailDescriptor: problemDescriptor(detailPath, "detail", detailFallback, descriptorValues)
    },
    metadata: descriptorValues
  };
}

function formatRole(role: EnvironmentProjectionRole): string {
  return role === "background" ? "Background" : "Environment";
}

function problemDescriptor(
  path: string,
  field: "title" | "detail" | "actionLabel",
  fallback: string,
  values?: Record<string, string | number | boolean | null | string[]>
) {
  return createDisplayMessageDescriptor({
    namespace: "problem",
    path,
    field,
    fallback,
    ...(values ? { values } : {})
  });
}
