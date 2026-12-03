import { isBindableDeviceNode } from "@ek-aiot/3d-editor-core";
import type { ResolvedWorkbenchContext } from "../hooks/use-workbench";
import { DataBindingForm } from "./DataBindingForm";

export function DataBindingInspector({
  context,
  active = true,
  onOpenDataSources
}: {
  context: ResolvedWorkbenchContext;
  active?: boolean;
  onOpenDataSources?(): void;
}) {
  const t = context.i18n.t;
  const { selection, snapshot } = context;
  const node = selection.nodeId ? snapshot.nodes[selection.nodeId] ?? null : null;

  let content;
  if (selection.count === 0 || !node) {
    content = <p className="ek-inspector-empty">{t("dataBinding.empty.selection")}</p>;
  } else if (selection.count > 1) {
    content = <p className="ek-inspector-empty">{t("dataBinding.empty.multi")}</p>;
  } else if (isBindableDeviceNode(node)) {
    content = (
      <DataBindingForm
        key={node.id}
        context={context}
        nodeId={node.id}
        active={active}
        onOpenDataSources={onOpenDataSources}
      />
    );
  } else {
    const unsupportedKey = node.kind === "group"
      ? "dataBinding.unsupported.group"
      : node.kind === "light"
        ? "dataBinding.unsupported.light"
        : node.kind === "data-display"
          ? "dataBinding.unsupported.dataDisplay"
          : "dataBinding.unsupported.camera";
    content = (
      <p className="ek-inspector-empty">{t(unsupportedKey)}</p>
    );
  }

  return (
    <section className="ek-inspector-section">
      <header className="ek-inspector-section__header">
        <h2>{t("dataBinding.section.label")}</h2>
      </header>
      {content}
    </section>
  );
}
