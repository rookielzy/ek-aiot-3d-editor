import { useId, useLayoutEffect, useState } from "react";
import {
  buildNodeMotionFields, createDefaultNodeMotion, getNodeMotionFieldProblemKey, getNodeMotionTitleKey, isNodeMotionTriggerTargetMissing, NODE_MOTION_KIND_ACTIONS, updateNodeMotionField,
  type Editor, type EditorRuntime, type NodeMotion, type NodeMotionFieldId, type NodeMotionPreviewState, type SceneSnapshot
} from "@ek-aiot/3d-editor-core";
import { InspectorFieldControl } from "./InspectorFieldControl";
import { renderFieldLabel, type InspectorI18n } from "./inspector-i18n";

interface NodeMotionInspectorProps {
  editor: Editor;
  snapshot: SceneSnapshot;
  runtime: EditorRuntime | null;
  nodeId: string;
  motion?: NodeMotion;
  state: NodeMotionPreviewState;
  i18n: InspectorI18n;
}

export function NodeMotionInspector({ editor, snapshot, runtime, nodeId, motion, state, i18n }: NodeMotionInspectorProps) {
  const problemId = useId();
  const [invalidField, setInvalidField] = useState<NodeMotionFieldId | null>(null);
  const [editFailed, setEditFailed] = useState(false);
  const playing = state === "playing";
  useLayoutEffect(() => () => runtime?.stopNodeMotionPreview?.(), [runtime]);

  function save(next: NodeMotion | null) {
    const result = editor.dispatch({ type: "set-node-motion", nodeId, motion: next });
    if (result.ok) setInvalidField(null);
    setEditFailed(!result.ok);
    return result.ok;
  }

  function commit(field: NodeMotionFieldId, input: string) {
    const current = editor.getSnapshot().nodes[nodeId];
    if (!current || !("motion" in current) || !current.motion) return false;
    const next = updateNodeMotionField(current.motion, field, input, { nodeId });
    setInvalidField(next ? null : field);
    return next !== null && save(next);
  }

  return (
    <section className="ek-inspector-section">
      {motion ? (
        <>
          <header className="ek-inspector-section__header">
            <h2>{i18n.t(getNodeMotionTitleKey(motion.kind))}</h2>
          </header>
          <div className="ek-inspector-grid ek-scene-fields">
            {buildNodeMotionFields(motion, state, { snapshot, nodeId }).map((field) => (
              <label key={field.id} className="ek-inspector-field">
                <span>{renderFieldLabel(i18n, field)}</span>
                <InspectorFieldControl field={field} i18n={i18n} invalid={invalidField === field.id}
                  descriptionId={invalidField === field.id ? problemId : undefined}
                  onCommit={(value) => commit(field.id, value)} onReset={() => setInvalidField(null)} />
                {invalidField === field.id ? (
                  <small className="ek-inspector-field-problem" id={problemId} role="alert">
                    {i18n.t(getNodeMotionFieldProblemKey(field.id))}
                  </small>
                ) : null}
              </label>
            ))}
          </div>
          <div className="ek-inspector-button-row">
            <button type="button" data-ek-discard-draft disabled={!playing && state !== "ready"}
              onClick={() => playing ? runtime?.stopNodeMotionPreview?.() : runtime?.startNodeMotionPreview?.(nodeId)}>
              {i18n.t(playing ? "inspector.motion.stop" : "inspector.motion.preview")}
            </button>
            <button type="button" data-ek-discard-draft disabled={playing} onClick={() => save(null)}>{i18n.t("inspector.motion.remove")}</button>
          </div>
          {state !== "ready" ? <p className="ek-inspector-warning" role="status">{i18n.t(`inspector.motion.${state}`)}</p> : null}
          {isNodeMotionTriggerTargetMissing(snapshot, motion) ? (
            <p className="ek-inspector-warning" role="status">{i18n.t("inspector.motion.trigger-target-missing")}</p>
          ) : null}
        </>
      ) : (
        <div className="ek-inspector-button-row">
          {NODE_MOTION_KIND_ACTIONS.map(({ kind, addKey }) => (
            <button key={kind} type="button" onClick={() => save(createDefaultNodeMotion(kind))}>{i18n.t(addKey)}</button>
          ))}
        </div>
      )}
      {editFailed ? <p className="ek-inspector-field-problem" role="alert">{i18n.t("inspector.motion.editFailed")}</p> : null}
    </section>
  );
}
