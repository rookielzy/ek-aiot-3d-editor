import { useId, useLayoutEffect, useState, useSyncExternalStore } from "react";
import {
  addPathMotionWaypoint, buildNodeMotionFields, createNodeMotionForNode, getAvailableGlbAnimationClips, getAvailableNodeMotionKindActions, getNodeMotionDataProblemKey, getNodeMotionFieldProblemKey, getNodeMotionPreviewStatusKey, getNodeMotions, getNodeMotionTitleKey, isNodeMotionClipMissing, isNodeMotionPathMissing, isNodeMotionTargetMissing, isNodeMotionTriggerTargetMissing, removePathMotionWaypoint, resolveNodeMotionPreviewStates, updateNodeMotionField, updatePathMotionWaypoint,
  type Editor, type EditorRuntime, type NodeMotion, type NodeMotionFieldId, type NodeMotionKind, type NodeMotionPreviewState, type SceneSnapshot
} from "@ek-aiot/3d-editor-core";
import { InspectorFieldControl } from "./InspectorFieldControl";
import { InspectorNumberInput } from "./InspectorNumberInput";
import { renderFieldLabel, type InspectorI18n } from "./inspector-i18n";

const WAYPOINT_AXES = ["X", "Y", "Z"] as const;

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
  const [invalidWaypoint, setInvalidWaypoint] = useState<{ index: number; waypointIndex: number; axisIndex: number } | null>(null);
  const [editFailed, setEditFailed] = useState(false);
  useSyncExternalStore(
    (notify) => runtime?.subscribeProjection?.(notify) ?? (() => {}),
    () => runtime?.getGlbAnimationClips?.(nodeId).map((clip) => `${clip.id}:${clip.name ?? ""}`).join("|") ?? "",
    () => ""
  );
  const { playing, allPlaying, items: previewItems } = resolveNodeMotionPreviewStates(runtime, nodeId, motions, state);
  const kindActions = getAvailableNodeMotionKindActions(snapshot, nodeId);
  const glbClips = getAvailableGlbAnimationClips(snapshot, nodeId, runtime);
  useLayoutEffect(() => () => runtime?.stopNodeMotionPreview?.(), [runtime]);

  function save(next: readonly NodeMotion[]) {
    const result = editor.dispatch({ type: "set-node-motions", nodeId, motions: next });
    if (result.ok) {
      setInvalidTarget(null);
      setInvalidWaypoint(null);
    }
    setEditFailed(!result.ok);
    return result.ok;
  }

  function add(kind: NodeMotionKind) {
    const latest = editor.getSnapshot();
    const current = getNodeMotions(latest.nodes[nodeId]);
    return save([...current, createNodeMotionForNode(kind, latest, nodeId, { runtime })]);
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
    const next = updateNodeMotionField(current, field, input, { nodeId, snapshot: latest, runtime });
    setInvalidTarget(next ? null : { index, field });
    if (next === null) return false;
    return save(currentList.map((entry, entryIndex) => entryIndex === index ? next : entry));
  }

  function updatePathMotion(index: number, updater: (motion: Extract<NodeMotion, { kind: "path" }>) => NodeMotion | null) {
    const latest = editor.getSnapshot();
    const currentList = getNodeMotions(latest.nodes[nodeId]);
    const current = currentList[index];
    if (!current || current.kind !== "path") return false;
    const next = updater(current);
    if (next === null) return false;
    return save(currentList.map((entry, entryIndex) => entryIndex === index ? next : entry));
  }

  function commitWaypoint(index: number, waypointIndex: number, axisIndex: 0 | 1 | 2, input: string) {
    return updatePathMotion(index, (current) => {
      const next = updatePathMotionWaypoint(current, waypointIndex, axisIndex, input);
      setInvalidWaypoint(next ? null : { index, waypointIndex, axisIndex });
      return next;
    });
  }

  function addWaypoint(index: number) {
    return updatePathMotion(index, (current) => addPathMotionWaypoint(current));
  }

  function removeWaypoint(index: number, waypointIndex: number) {
    return updatePathMotion(index, (current) => removePathMotionWaypoint(current, waypointIndex));
  }

  return (
    <section className="ek-inspector-section">
      {motions.length > 0 ? (
        <div className="ek-motion-list">
          {motions.map((motion, index) => {
            const { itemState, itemPlaying } = previewItems[index]!;
            const fields = buildNodeMotionFields(motion, playing ? "playing" : itemState, { snapshot, nodeId, runtime, glbClips });
            const fieldError = invalidTarget?.index === index ? invalidTarget.field : null;
            const waypointError = invalidWaypoint?.index === index ? invalidWaypoint : null;
            const dataProblemKey = getNodeMotionDataProblemKey(snapshot, nodeId, motion);
            const pathMissing = isNodeMotionPathMissing(snapshot, nodeId, motion);
            const targetMissing = isNodeMotionTargetMissing(snapshot, nodeId, motion);
            const clipMissing = isNodeMotionClipMissing(snapshot, nodeId, motion, runtime);
            const previewStatusKey = getNodeMotionPreviewStatusKey(playing, itemState, { pathMissing, targetMissing, clipMissing });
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
                        onReset={() => setInvalidTarget((prev) => prev?.index === index && prev.field === field.id ? null : prev)} />
                      {fieldError === field.id ? (
                        <small className="ek-inspector-field-problem" id={`${problemId}-${index}`} role="alert">
                          {i18n.t(getNodeMotionFieldProblemKey(field.id, motion))}
                        </small>
                      ) : null}
                    </label>
                  ))}
                </div>
                {motion.kind === "path" ? (
                  <div className="ek-motion-waypoints">
                    <div className="ek-motion-waypoints__header">
                      <span>{i18n.t("inspector.motion.waypoints")}</span>
                      <button type="button" disabled={playing} onClick={() => addWaypoint(index)}>
                        {i18n.t("inspector.motion.addWaypoint")}
                      </button>
                    </div>
                    {motion.waypoints.map((point, wpIndex) => (
                      <div key={wpIndex} className="ek-motion-waypoint-row">
                        <span className="ek-motion-waypoint-index">#{wpIndex + 1}</span>
                        {WAYPOINT_AXES.map((axis, axisIndex) => {
                          const isInvalid = waypointError?.waypointIndex === wpIndex && waypointError.axisIndex === axisIndex;
                          return (
                            <InspectorNumberInput
                              key={axis}
                              aria-label={i18n.t("inspector.motion.waypointAxis", { index: wpIndex + 1, axis })}
                              aria-invalid={isInvalid || undefined}
                              aria-describedby={isInvalid ? `${problemId}-wp-${index}` : undefined}
                              disabled={playing}
                              value={String(point[axisIndex])}
                              step={0.1}
                              onReset={() => setInvalidWaypoint((prev) => prev?.index === index ? null : prev)}
                              onCommit={(value) => commitWaypoint(index, wpIndex, axisIndex as 0 | 1 | 2, value)}
                            />
                          );
                        })}
                        <button
                          type="button"
                          aria-label={i18n.t("inspector.motion.removeWaypoint", { index: wpIndex + 1 })}
                          disabled={playing || motion.waypoints.length <= 2}
                          onClick={() => removeWaypoint(index, wpIndex)}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                    {waypointError ? (
                      <small className="ek-inspector-field-problem" id={`${problemId}-wp-${index}`} role="alert">
                        {i18n.t("inspector.motion.invalidWaypoint")}
                      </small>
                    ) : null}
                  </div>
                ) : null}
                <div className="ek-inspector-button-row">
                  <button type="button" data-ek-discard-draft disabled={!itemPlaying && (playing || itemState !== "ready")}
                    onClick={() => itemPlaying ? runtime?.stopNodeMotionPreview?.() : runtime?.startNodeMotionPreview?.(nodeId, index)}>
                    {i18n.t(itemPlaying ? "inspector.motion.stop" : "inspector.motion.preview")}
                  </button>
                  <button type="button" data-ek-discard-draft disabled={playing} onClick={() => remove(index)}>
                    {i18n.t("inspector.motion.remove")}
                  </button>
                </div>
                {previewStatusKey ? (
                  <p className="ek-inspector-warning" role="status">{i18n.t(previewStatusKey)}</p>
                ) : null}
                {isNodeMotionTriggerTargetMissing(snapshot, motion) ? (
                  <p className="ek-inspector-warning" role="status">{i18n.t("inspector.motion.trigger-target-missing")}</p>
                ) : null}
                {pathMissing ? (
                  <p className="ek-inspector-warning" role="status">{i18n.t("inspector.motion.path-missing")}</p>
                ) : null}
                {targetMissing ? (
                  <p className="ek-inspector-warning" role="status">{i18n.t("inspector.motion.target-missing")}</p>
                ) : null}
                {clipMissing ? (
                  <p className="ek-inspector-warning" role="status">{i18n.t("inspector.motion.clip-missing")}</p>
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
