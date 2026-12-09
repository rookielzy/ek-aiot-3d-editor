import { useSyncExternalStore } from "react";
import {
  applyViewportHelperFieldEdit,
  buildViewportHelpersInspectorFields,
  type Editor,
  type ViewportHelperFieldId
} from "@ek-aiot/3d-editor-core";
import { useInspectorProblem } from "../hooks/use-inspector-problem";
import { getViewportHelperStore, subscribeViewportHelperStore } from "../hooks/viewport-helper-store";
import { SceneInspectorFields } from "./SceneInspectorFields";
import { DEFAULT_INSPECTOR_I18N, type InspectorI18n } from "./inspector-i18n";

export interface ViewportHelpersInspectorProps {
  editor: Editor;
  i18n?: InspectorI18n;
}

export function ViewportHelpersInspector({ editor, i18n = DEFAULT_INSPECTOR_I18N }: ViewportHelpersInspectorProps) {
  const store = getViewportHelperStore(editor);
  const state = useSyncExternalStore(
    (listener) => subscribeViewportHelperStore(editor, store, listener),
    () => store.get(),
    () => store.get()
  );
  const fields = buildViewportHelpersInspectorFields(state);
  const [fieldProblem, setFieldProblem, clearField] = useInspectorProblem(fields.all, "viewport-helpers");

  function commit(fieldId: ViewportHelperFieldId, value: string): boolean {
    setFieldProblem(null);
    const result = applyViewportHelperFieldEdit(store, fieldId, value);
    if (!result.ok) {
      setFieldProblem(result.problem);
      return false;
    }
    return true;
  }

  function resetDefaults(): void {
    setFieldProblem(null);
    store.resetSettings();
  }

  return (
    <section className="ek-inspector-section">
      <header className="ek-inspector-section__header">
        <h2>{i18n.t("reactWorkbench.inspector.viewportHelpers.title")}</h2>
        <button
          type="button"
          className="ek-inspector-compact-action"
          onClick={resetDefaults}
        >
          {i18n.t("reactWorkbench.inspector.viewportHelpers.reset.label")}
        </button>
      </header>
      <details className="ek-inspector-fold" open>
        <summary>{i18n.t("reactWorkbench.inspector.viewportHelpers.grid.title")}</summary>
        <SceneInspectorFields
          fields={fields.grid}
          targetKey="viewport-helpers-grid"
          problem={fieldProblem}
          i18n={i18n}
          onReset={clearField}
          onCommit={(fieldId, value) => commit(fieldId as ViewportHelperFieldId, value)}
        />
      </details>
      <details className="ek-inspector-fold" open>
        <summary>{i18n.t("reactWorkbench.inspector.viewportHelpers.floor.title")}</summary>
        <SceneInspectorFields
          fields={fields.floor}
          targetKey="viewport-helpers-floor"
          problem={fieldProblem}
          i18n={i18n}
          onReset={clearField}
          onCommit={(fieldId, value) => commit(fieldId as ViewportHelperFieldId, value)}
        />
      </details>
    </section>
  );
}
