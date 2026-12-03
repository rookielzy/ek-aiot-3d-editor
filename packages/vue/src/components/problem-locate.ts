import type { ProblemTarget, WorkbenchHierarchyRow, WorkbenchModel, WorkbenchProblemItem } from "@ek-aiot/3d-editor-core";

export type ProblemLocateRequest =
  | { kind: "node"; nodeId: string }
  | { kind: "asset"; assetId: string };
export type PanelLocateRequest = ProblemLocateRequest;

export function locateProblemRequest(problem: WorkbenchProblemItem, model: WorkbenchModel): ProblemLocateRequest | null {
  const dataRequest = dataRequestFor(problem.target, model);
  if (dataRequest) return dataRequest;
  const assetId = problem.assetId ?? assetIdOf(problem.target);
  const assetListed = assetId !== null && Boolean(model.assets.workspace?.items.some((item) => item.id === assetId));
  if (assetId !== null && assetListed && problem.recoverability === "user-action") return { kind: "asset", assetId };
  const row = model.hierarchy.rows.reduce<WorkbenchHierarchyRow | null>((best, current) => {
    if (!current.problemIds.includes(problem.id)) return best;
    if (!best || current.depth > best.depth) return current;
    if (current.depth === best.depth && problem.objectId && current.objectId === problem.objectId && best.objectId !== problem.objectId) return current;
    return best;
  }, null);
  return row ? { kind: "node", nodeId: row.id } : assetId !== null && assetListed ? { kind: "asset", assetId } : null;
}

function dataRequestFor(target: ProblemTarget, model: WorkbenchModel): ProblemLocateRequest | null {
  if (target.kind === "data-object") {
    return model.hierarchy.rows.some((row) => row.id === target.nodeId)
      ? { kind: "node", nodeId: target.nodeId }
      : null;
  }
  return null;
}

function assetIdOf(target: ProblemTarget): string | null {
  if (target.kind === "asset" || target.kind === "texture-slot" || target.kind === "environment") return target.assetId ?? null;
  return null;
}
