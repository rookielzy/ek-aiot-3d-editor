import { createClipboardPayload, createNodeClipboardPayload } from "../clipboard/create-clipboard";
import { getSelectedObjectIds } from "../selection/selection";
import { findObjectNodeId } from "../snapshot/nodes";
import type { SceneSnapshot } from "../snapshot/types";
import { applyPasteObjects } from "./paste-objects";
import type { DuplicateObjectsCommand } from "./types";

export function applyDuplicateObjects(snapshot: SceneSnapshot, command: DuplicateObjectsCommand): SceneSnapshot {
  const targetObjectIds = command.objectIds ?? getSelectedObjectIds(snapshot);
  const targetNodeIds = targetObjectIds
    .map((objectId) => findObjectNodeId(snapshot, objectId))
    .filter((nodeId): nodeId is string => Boolean(nodeId));
  const payload = containsImportedDescendants(snapshot, targetNodeIds)
    ? createNodeClipboardPayload(snapshot, targetNodeIds)
    : createClipboardPayload(snapshot, command.objectIds);
  return applyPasteObjects(snapshot, {
    type: "paste-objects",
    payload,
    objectIdMap: command.objectIdMap
  });
}

function containsImportedDescendants(snapshot: SceneSnapshot, nodeIds: readonly string[]): boolean {
  const pending = [...nodeIds];
  while (pending.length > 0) {
    const nodeId = pending.pop()!;
    const node = snapshot.nodes[nodeId];
    if (!node) {
      continue;
    }
    for (const childId of node.children) {
      const child = snapshot.nodes[childId];
      if (child?.kind === "imported") {
        return true;
      }
      pending.push(childId);
    }
  }
  return false;
}
