import { useId, useLayoutEffect, useState } from "react";
import {
  buildNodeMotionFields, createNodeMotionForNode, getAvailableNodeMotionKindActions, getNodeMotionDataProblemKey, getNodeMotionFieldProblemKey, getNodeMotions, getNodeMotionTitleKey, isNodeMotionTriggerTargetMissing, resolveNodeMotionPreviewStates, updateNodeMotionField,
  type Editor, type EditorRuntime, type NodeMotion, type NodeMotionFieldId, type NodeMotionKind, type NodeMotionPreviewState, type SceneSnapshot
} from "@ek-aiot/3d-editor-core";
import { InspectorFieldControl } from "./InspectorFieldControl";
import { renderFieldLabel, type InspectorI18n } from "./inspector-i18n";

interface NodeMotionInspectorProps {
  editor: Editor;
  snapshot: SceneSnapshot;
  runtime: EditorRuntime | null;
  nodeId: string;
  motions: readonly NodeMotion[];
  state: NodeMotionPreviewState;
  i18n: InspectorI18n;
}

export function NodeMotionInspector({ editor, snapshot, runtime, nodeId, motions, state, i18n }: NodeMotionInspectorProps) {
  const problemId = useId();
  const [invalidTarget, setInvalidTarget] = useState<{ index: number; field: NodeMotionFieldId } | null>(null);
  const [editFailed, setEditFailed] = useState(false);
  const { playing, allPlaying, items: previewItems } = resolveNodeMotionPreviewStates(runtime, nodeId, motions, state);
  const kindActions = getAvailableNodeMotionKindActions(snapshot, nodeId);
  useLayoutEffect(() => () => runtime?.stopNodeMotionPreview?.(), [runtime]);

  function save(next: readonly NodeMotion[]) {
    const result = editor.dispatch({ type: "set-node-motions", nodeId, motions: next });
    if (result.ok) setInvalidTarget(null);
    setEditFailed(!result.ok);
    return result.ok;
  }

  function add(kind: NodeMotionKind) {
    const latest = editor.getSnapshot();
    const current = getNodeMotions(latest.nodes[nodeId]);
    return save([...current, createNodeMotionForNode(kind, latest, nodeId)]);
  }

  function remove(index: number) {
    const current = getNodeMotions(editor.getSnapshot().nodes[nodeId]);
    return save(current.filter((_, entryIndex) => entryIndex !== index));
  }

  function commit(index: number, field: NodeMotionFieldId, input: string) {
    const latest = editor.getSnapshot();
    const currentList = getNodeMotions(latest.nodes[nodeId]);
    const current = currentList[index];
    if (!current) return false;
    const next = updateNodeMotionField(current, field, input, { nodeId, snapshot: latest });
    setInvalidTarget(next ? null : { index, field });
    if (next === null) return false;
    return save(currentList.map((entry, entryIndex) => entryIndex === index ? next : entry));
  }

  return (
    <section className="ek-inspector-section">
      {motions.length > 0 ? (
        <div className="ek-motion-list">
          {motions.map((motion, index) => {
            const { itemState, itemPlaying } = previewItems[index]!;
            const fields = buildNodeMotionFields(motion, playing ? "playing" : itemState, { snapshot, nodeId });
            const fieldError = invalidTarget?.index === index ? invalidTarget.field : null;
            const dataProblemKey = getNodeMotionDataProblemKey(snapshot, nodeId, motion);
            return (
              <article key={motion.id ?? `${index}:${motion.kind}`} className="ek-motion-item" data-motion-index={index}>
                <header className="ek-inspector-section__header">
                  <h2>{i18n.t(getNodeMotionTitleKey(motion.kind))}</h2>
                </header>
                <div className="ek-inspector-grid ek-scene-fields">
                  {fields.map((field) => (
                    <label key={field.id} className="ek-inspector-field">
                      <span>{renderFieldLabel(i18n, field)}</span>
                      <InspectorFieldControl field={field} i18n={i18n} invalid={fieldError === field.id}
                        descriptionId={fieldError === field.id ? `${problemId}-${index}` : undefined}
                        onCommit={(value) => commit(index, field.id, value)}
                        onReset={() => setInvalidTarget((prev) => prev?.index === index ? null : prev)} />
                      {fieldError === field.id ? (
                        <small className="ek-inspector-field-problem" id={`${problemId}-${index}`} role="alert">
                          {i18n.t(getNodeMotionFieldProblemKey(field.id, motion))}
                        </small>
                      ) : null}
                    </label>
                  ))}
                </div>
                <div className="ek-inspector-button-row">
                  <button type="button" data-ek-discard-draft disabled={!itemPlaying && (playing || itemState !== "ready")}
                    onClick={() => itemPlaying ? runtime?.stopNodeMotionPreview?.() : runtime?.startNodeMotionPreview?.(nodeId, index)}>
                    {i18n.t(itemPlaying ? "inspector.motion.stop" : "inspector.motion.preview")}
                  </button>
                  <button type="button" data-ek-discard-draft disabled={playing} onClick={() => remove(index)}>
                    {i18n.t("inspector.motion.remove")}
                  </button>
                </div>
                {!playing && itemState !== "ready" ? (
                  <p className="ek-inspector-warning" role="status">{i18n.t(`inspector.motion.${itemState}`)}</p>
                ) : null}
                {isNodeMotionTriggerTargetMissing(snapshot, motion) ? (
                  <p className="ek-inspector-warning" role="status">{i18n.t("inspector.motion.trigger-target-missing")}</p>
                ) : null}
                {dataProblemKey ? (
                  <p className="ek-inspector-warning" role="status">{i18n.t(dataProblemKey)}</p>
                ) : null}
              </article>
            );
          })}
          {motions.length >= 2 ? (
            <div className="ek-inspector-button-row">
              <button type="button" data-ek-discard-draft disabled={!allPlaying && (playing || state !== "ready")}
                onClick={() => allPlaying ? runtime?.stopNodeMotionPreview?.() : runtime?.startNodeMotionPreview?.(nodeId)}>
                {i18n.t(allPlaying ? "inspector.motion.stop" : "inspector.motion.previewAll")}
              </button>
            </div>
          ) : null}
          {playing ? <p className="ek-inspector-warning" role="status">{i18n.t("inspector.motion.playing")}</p> : null}
        </div>
      ) : null}
      <div className="ek-inspector-button-row">
        {kindActions.map(({ kind, addKey }) => (
          <button key={kind} type="button" disabled={playing} onClick={() => add(kind)}>{i18n.t(addKey)}</button>
        ))}
      </div>
      {editFailed ? <p className="ek-inspector-field-problem" role="alert">{i18n.t("inspector.motion.editFailed")}</p> : null}
    </section>
  );
}
