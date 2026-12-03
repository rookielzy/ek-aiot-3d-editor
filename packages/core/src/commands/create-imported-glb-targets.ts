import { attachGlbImportManifestMetadata, getGlbImportManifestFromMetadata } from "../assets/import-pipeline";
import { createImportedGlbNodesFromManifest } from "../imported-targets/create";
import { collectNodeSubtreeIds, removeNodesFromHierarchy } from "../snapshot/hierarchy";
import type { SceneSnapshot } from "../snapshot/types";
import { syncPayloadsFromNodes } from "./node-state";
import type { CreateImportedGlbTargetsCommand } from "./types";

export function applyCreateImportedGlbTargets(
  snapshot: SceneSnapshot,
  command: CreateImportedGlbTargetsCommand
): SceneSnapshot {
  const object = snapshot.objects[command.ownerObjectId];
  if (!object) {
    throw new Error(`Owner object ${command.ownerObjectId} does not exist.`);
  }
  if (object.kind !== "glb") {
    throw new Error(`Owner object ${command.ownerObjectId} must be GLB-backed.`);
  }

  let workingSnapshot = snapshot;
  const manifestToAttach = command.manifest ?? (
    !getGlbImportManifestFromMetadata(object.asset.metadata)
      ? getGlbImportManifestFromMetadata(snapshot.assets[object.asset.id]?.metadata)
      : null
  );
  if (manifestToAttach) {
    const assetEntry = snapshot.assets[object.asset.id];
    const nextAsset = {
      ...(assetEntry ?? object.asset),
      metadata: attachGlbImportManifestMetadata(assetEntry?.metadata ?? object.asset.metadata, manifestToAttach)
    };
    const nextObjectAsset = {
      ...object.asset,
      metadata: attachGlbImportManifestMetadata(object.asset.metadata, manifestToAttach)
    };
    workingSnapshot = {
      ...snapshot,
      assets: assetEntry
        ? {
            ...snapshot.assets,
            [object.asset.id]: nextAsset
          }
        : snapshot.assets,
      objects: {
        ...snapshot.objects,
        [command.ownerObjectId]: {
          ...object,
          asset: nextObjectAsset
        }
      }
    };
  }

  const { ownerNode, nodes: importedNodes } = createImportedGlbNodesFromManifest(workingSnapshot, command.ownerObjectId);
  if (!command.replaceExisting && ownerNode.children.some((childId) => workingSnapshot.nodes[childId]?.kind === "imported")) {
    throw new Error(`Owner object ${command.ownerObjectId} already has imported targets.`);
  }

  const removedNodeIds = new Set<string>();
  if (command.replaceExisting) {
    for (const childId of ownerNode.children) {
      if (workingSnapshot.nodes[childId]?.kind === "imported") {
        for (const subtreeNodeId of collectNodeSubtreeIds(workingSnapshot, childId)) {
          removedNodeIds.add(subtreeNodeId);
        }
      }
    }
  }

  const removed = removedNodeIds.size > 0
    ? removeNodesFromHierarchy(workingSnapshot, removedNodeIds)
    : { nodes: workingSnapshot.nodes, rootNodeIds: workingSnapshot.rootNodeIds };
  const existingNodes = removed.nodes;

  for (const nodeId of Object.keys(importedNodes)) {
    if (existingNodes[nodeId]) {
      throw new Error(`Imported target node ${nodeId} already exists.`);
    }
  }

  const childIds = Object.values(importedNodes)
    .filter((node) => node.parentId === ownerNode.id)
    .map((node) => node.id);
  const nextOwnerNode = existingNodes[ownerNode.id];
  if (!nextOwnerNode || nextOwnerNode.kind !== "object") {
    throw new Error(`Owner object ${command.ownerObjectId} does not have an object node.`);
  }

  const bindings = removedNodeIds.size > 0
    ? Object.fromEntries(
        Object.entries(workingSnapshot.dataSources.bindings)
          .filter(([nodeId]) => !removedNodeIds.has(nodeId))
      )
    : workingSnapshot.dataSources.bindings;

  return syncPayloadsFromNodes({
    ...workingSnapshot,
    nodes: {
      ...existingNodes,
      [ownerNode.id]: {
        ...nextOwnerNode,
        children: [...nextOwnerNode.children, ...childIds]
      },
      ...importedNodes
    },
    rootNodeIds: removed.rootNodeIds,
    dataSources: {
      ...workingSnapshot.dataSources,
      bindings
    }
  });
}
