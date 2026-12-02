import { buildWorkbenchNodeCapability, collectNodeSubtreeIds, createClipboardPayload, createNodeClipboardPayload } from "@ek-aiot/3d-editor-core";
import type { ResolvedWorkbenchContext } from "../composables/use-workbench";

const nodeActions = [
  { key: "copy", capability: "canCopy", binding: "+C" },
  { key: "paste", capability: "canPaste", binding: "+V", scene: true },
  { key: "duplicate", capability: "canDuplicate", binding: "+D" },
  { key: "delete", capability: "canDelete", binding: "Delete Backspace" },
  { key: "group", capability: "canGroup", binding: "+G" },
  { key: "ungroup", capability: "canUngroup", binding: "+Shift+G" },
  { key: "select-all", capability: "canSelectAll", binding: "+A", scene: true },
  { key: "clear-selection", capability: "canClearSelection", binding: "Escape", scene: true }
] as const;

export function workbenchNodeCommands(
  context: ResolvedWorkbenchContext,
  options: { primary: string } | { nodeId: string; onExpandModelNodes?(): void }
) {
  const nodeId = "nodeId" in options ? options.nodeId : undefined;
  const target = nodeId
    ? buildWorkbenchNodeCapability(context.snapshot, nodeId, {
        hasAssetSource: (assetId, objectId) => Boolean(
          context.assets.payloads?.some((payload) => payload.assetId === assetId && payload.available)
          || context.runtime?.getLoadedGlbManifest?.(objectId)
        )
      })
    : undefined;
  const toolbar = context.model.toolbar;
  const expandCommand = target?.showExpandModelNodes
    ? [{
        key: "expand-model-nodes" as const,
        icon: "group" as const,
        label: "reactWorkbench.leftPanel.hierarchy.expandModelNodes.label" as const,
        title: "reactWorkbench.leftPanel.hierarchy.expandModelNodes.title" as const,
        shortcut: undefined,
        disabled: !target.canExpandModelNodes,
        reason: target.reasons.expandModelNodes,
        onClick: () => {
          if ("onExpandModelNodes" in options) {
            options.onExpandModelNodes?.();
          }
        }
      }]
    : [];
  return [
    ...expandCommand,
    ...nodeActions.flatMap((action) => {
      const scoped = !("scene" in action);
      if (target && !scoped) return [];
      const label = action.key === "select-all" ? "selectAll" : action.key === "clear-selection" ? "clear" : action.key;
      return [{
        key: action.key,
        icon: action.key,
        label: `reactWorkbench.toolbar.node.${label}.label` as const,
        title: `reactWorkbench.toolbar.node.${label}.title` as const,
        shortcut: "primary" in options
          ? action.binding.startsWith("+") ? `${options.primary}${action.binding}` : action.binding
          : undefined,
        disabled: !(target && scoped ? target[action.capability] : toolbar[action.capability]),
        reason: target && scoped ? target.reasons[action.key] : toolbar.disabledReasons?.[action.capability],
        onClick: () => {
          if (nodeId && scoped) {
            runNodeAction(context, nodeId, action.key);
            return;
          }
          context.runAction(action.key);
        }
      }];
    })
  ];
}

function runNodeAction(context: ResolvedWorkbenchContext, nodeId: string, action: "copy" | "duplicate" | "delete" | "group" | "ungroup"): void {
  const snapshot = context.editor.getSnapshot();
  const node = snapshot.nodes[nodeId];
  if (!node || node.kind === "imported") return;

  if (action === "copy" || action === "duplicate") {
    const payload = node.kind === "object" && collectNodeSubtreeIds(snapshot, node.id).every((id) => snapshot.nodes[id].kind === "object")
      ? createClipboardPayload(snapshot, [node.objectId])
      : createNodeClipboardPayload(snapshot, [node.id]);
    if (action === "copy") return context.setClipboard(payload);
    context.dispatch(payload.kind === "ek-aiot-3d-editor-nodes"
      ? { type: "paste-objects", payload }
      : { type: "duplicate-objects", objectIds: payload.rootObjectIds });
    return;
  }

  if (action === "ungroup" && node.kind === "group") {
    context.dispatch({ type: "ungroup-nodes", nodeId: node.id });
    return;
  }
  if (node.kind !== "object") return;
  if (action === "delete") context.dispatch({ type: "delete-objects", objectIds: [node.objectId] });
  if (action === "ungroup") context.dispatch({ type: "ungroup-objects", objectId: node.objectId });
}
