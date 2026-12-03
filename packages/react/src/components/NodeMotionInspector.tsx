import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  addExplodeMotionPart, addFlowColorMappingRule, addPathMotionWaypoint, buildExplodePartOptions, buildNodeMotionFields, collectNodeMotionDataConnectionIds, createNodeMotionForNode, getAvailableGlbAnimationClips, getAvailableNodeMotionKindActions, getExplodePartCandidates, getExplodePartStatusForInspector, getFlowColorRuleOperators, getFlowColorRuleValueKind, getFlowColorRuleValueOptions, getNodeMotionDataProblemKey, getNodeMotionFieldProblemKey, getNodeMotionPreviewStatusKey, getNodeMotions, getNodeMotionTitleKey, isExplodePartStatusBroken, isNodeMotionCameraViewMissing, isNodeMotionClipMissing, isNodeMotionExplodePartsMissing, isNodeMotionFlowColorTargetTextureOnly, isNodeMotionFlowMissing, isNodeMotionPathMissing, isNodeMotionTargetMissing, isNodeMotionTriggerTargetMissing, isNodeMotionUvMaterialSlotMissing, removeExplodeMotionPart, removeFlowColorMappingRule, removePathMotionWaypoint, resolveNodeMotionDataInspectorState, resolveNodeMotionPreviewStates, updateExplodeMotionPartDirection, updateExplodeMotionPartDistance, updateExplodeMotionPartNode, updateFlowColorMappingRuleField, updateNodeMotionField, updatePathMotionWaypoint,
  type DataDeviceRealtimeState, type Editor, type EditorDataService, type EditorRuntime, type FlowColorDataMappingMotion, type NodeMotion, type NodeMotionBoundPropertyEnumEntry, type NodeMotionFieldId, type NodeMotionKind, type NodeMotionPreviewState, type SceneSnapshot
} from "@ek-aiot/3d-editor-core";
import { InspectorColorInput } from "./InspectorColorInput";
import { InspectorFieldControl } from "./InspectorFieldControl";
import { InspectorNumberInput } from "./InspectorNumberInput";
import { InspectorSelect } from "./InspectorSelect";
import { InspectorTextInput } from "./InspectorTextInput";
import { renderFieldLabel, type InspectorI18n } from "./inspector-i18n";

const VECTOR_AXES = ["X", "Y", "Z"] as const;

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
  const [invalidExplodePart, setInvalidExplodePart] = useState<{
    index: number;
    partIndex: number;
    field: "direction" | "distance";
    axisIndex?: number;
  } | null>(null);
  const [invalidFlowColorRule, setInvalidFlowColorRule] = useState<{
    index: number;
    ruleIndex: number;
    field: "value" | "max" | "color";
  } | null>(null);
  const [editFailed, setEditFailed] = useState(false);
  const dataService = editor.getDataService?.() ?? null;
  const dataConnectionIdsKey = collectNodeMotionDataConnectionIds(snapshot, nodeId).join("\0");
  const [, setRealtimeStates] = useState<ReadonlyMap<string, DataDeviceRealtimeState>>(() => new Map());
  const realtimeSubscriptionsRef = useRef(new Map<string, () => void>());
  const realtimeServiceRef = useRef<EditorDataService | null>(null);
  useEffect(() => {
    const subscriptions = realtimeSubscriptionsRef.current;
    if (realtimeServiceRef.current !== dataService) {
      for (const unsubscribe of subscriptions.values()) {
        unsubscribe();
      }
      subscriptions.clear();
      realtimeServiceRef.current = dataService;
      setRealtimeStates(new Map());
    }
    if (!dataService) {
      return;
    }
    const activeIds = dataConnectionIdsKey ? dataConnectionIdsKey.split("\0") : [];
    const nextIds = new Set(activeIds);
    for (const [connectionId, unsubscribe] of [...subscriptions.entries()]) {
      if (!nextIds.has(connectionId)) {
        unsubscribe();
        subscriptions.delete(connectionId);
        setRealtimeStates((previous) => {
          if (!previous.has(connectionId)) return previous;
          const next = new Map(previous);
          next.delete(connectionId);
          return next;
        });
      }
    }
    for (const connectionId of activeIds) {
      if (subscriptions.has(connectionId)) {
        continue;
      }
      const unsubscribe = dataService.subscribeDeviceRealtime(connectionId, (nextState) => {
        setRealtimeStates((previous) => {
          if (previous.get(connectionId) === nextState) return previous;
          const next = new Map(previous);
          next.set(connectionId, nextState);
          return next;
        });
      });
      subscriptions.set(connectionId, unsubscribe);
    }
  }, [dataService, dataConnectionIdsKey]);
  useEffect(() => () => {
    for (const unsubscribe of realtimeSubscriptionsRef.current.values()) {
      unsubscribe();
    }
    realtimeSubscriptionsRef.current.clear();
    realtimeServiceRef.current = null;
  }, []);
  const projectionVersionRef = useRef(0);
  const subscribeProjection = useCallback(
    (notify: () => void) => runtime?.subscribeProjection?.(() => {
      projectionVersionRef.current += 1;
      notify();
    }) ?? (() => {}),
    [runtime]
  );
  useSyncExternalStore(subscribeProjection, () => projectionVersionRef.current, () => 0);
  const { playing, allPlaying, items: previewItems } = resolveNodeMotionPreviewStates(runtime, nodeId, motions, state);
  const kindActions = getAvailableNodeMotionKindActions(snapshot, nodeId);
  const glbClips = getAvailableGlbAnimationClips(snapshot, nodeId, runtime);
  useLayoutEffect(() => () => runtime?.stopNodeMotionPreview?.(), [runtime]);

  function save(next: readonly NodeMotion[]) {
    const result = editor.dispatch({ type: "set-node-motions", nodeId, motions: next });
    if (result.ok) {
      setInvalidTarget(null);
      setInvalidWaypoint(null);
      setInvalidExplodePart(null);
      setInvalidFlowColorRule(null);
    }
    setEditFailed(!result.ok);
    return result.ok;
  }

  function add(kind: NodeMotionKind) {
    const latest = editor.getSnapshot();
    const current = getNodeMotions(latest.nodes[nodeId]);
    return save([...current, createNodeMotionForNode(kind, latest, nodeId, { runtime, dataService })]);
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
    const next = updateNodeMotionField(current, field, input, { nodeId, snapshot: latest, runtime, dataService });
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

  function updateExplodeMotion(index: number, updater: (motion: Extract<NodeMotion, { kind: "explode" }>, latest: SceneSnapshot) => NodeMotion | null) {
    const latest = editor.getSnapshot();
    const currentList = getNodeMotions(latest.nodes[nodeId]);
    const current = currentList[index];
    if (!current || current.kind !== "explode") return false;
    const next = updater(current, latest);
    if (next === null) return false;
    return save(currentList.map((entry, entryIndex) => entryIndex === index ? next : entry));
  }

  function addExplodePart(index: number) {
    return updateExplodeMotion(index, (current, latest) => addExplodeMotionPart(current, latest, nodeId, runtime));
  }

  function commitExplodePartNode(index: number, partIndex: number, nextNodeId: string) {
    return updateExplodeMotion(index, (current) => updateExplodeMotionPartNode(current, partIndex, nextNodeId));
  }

  function commitExplodePartDirection(index: number, partIndex: number, axisIndex: 0 | 1 | 2, input: string) {
    return updateExplodeMotion(index, (current) => {
      const next = updateExplodeMotionPartDirection(current, partIndex, axisIndex, input);
      setInvalidExplodePart(next ? null : { index, partIndex, field: "direction", axisIndex });
      return next;
    });
  }

  function commitExplodePartDistance(index: number, partIndex: number, input: string) {
    return updateExplodeMotion(index, (current) => {
      const next = updateExplodeMotionPartDistance(current, partIndex, input);
      setInvalidExplodePart(next ? null : { index, partIndex, field: "distance" });
      return next;
    });
  }

  function removeExplodePart(index: number, partIndex: number) {
    return updateExplodeMotion(index, (current) => removeExplodeMotionPart(current, partIndex));
  }

  function updateFlowColorMotion(
    index: number,
    updater: (motion: FlowColorDataMappingMotion, latest: SceneSnapshot) => NodeMotion | null
  ) {
    const latest = editor.getSnapshot();
    const currentList = getNodeMotions(latest.nodes[nodeId]);
    const current = currentList[index];
    if (!current || current.kind !== "data-mapping" || current.property !== "flow-color") return false;
    const next = updater(current, latest);
    if (next === null) return false;
    return save(currentList.map((entry, entryIndex) => entryIndex === index ? next : entry));
  }

  function addFlowColorRule(index: number) {
    return updateFlowColorMotion(index, (current, latest) => addFlowColorMappingRule(current, latest, nodeId, { dataService }));
  }

  function commitFlowColorRule(
    index: number,
    ruleIndex: number,
    field: "operator" | "value" | "max" | "color",
    input: string
  ) {
    return updateFlowColorMotion(index, (current, latest) => {
      const next = updateFlowColorMappingRuleField(current, ruleIndex, field, input, { snapshot: latest, nodeId, dataService });
      if (field !== "operator") {
        setInvalidFlowColorRule(next ? null : { index, ruleIndex, field });
      }
      return next;
    });
  }

  function removeFlowColorRule(index: number, ruleIndex: number) {
    return updateFlowColorMotion(index, (current) => removeFlowColorMappingRule(current, ruleIndex));
  }

  return (
    <section className="ek-inspector-section">
      {motions.length > 0 ? (
        <div className="ek-motion-list">
          {motions.map((motion, index) => {
            const { itemState, itemPlaying } = previewItems[index]!;
            const fields = buildNodeMotionFields(motion, playing ? "playing" : itemState, { snapshot, nodeId, runtime, glbClips, dataService });
            const fieldError = invalidTarget?.index === index ? invalidTarget.field : null;
            const waypointError = invalidWaypoint?.index === index ? invalidWaypoint : null;
            const explodePartError = invalidExplodePart?.index === index ? invalidExplodePart : null;
            const flowColorRuleError = invalidFlowColorRule?.index === index ? invalidFlowColorRule : null;
            const dataProblemKey = getNodeMotionDataProblemKey(snapshot, nodeId, motion);
            const dataInspectorState = resolveNodeMotionDataInspectorState(snapshot, nodeId, motion, { dataService });
            const showDataRefresh = Boolean(
              dataInspectorState &&
              dataInspectorState.configStatus === "ok" &&
              dataInspectorState.canRefresh &&
              dataInspectorState.connectionId &&
              dataService
            );
            const pathMissing = isNodeMotionPathMissing(snapshot, nodeId, motion);
            const flowMissing = isNodeMotionFlowMissing(snapshot, nodeId, motion);
            const flowColorTextureOnly = isNodeMotionFlowColorTargetTextureOnly(snapshot, nodeId, motion);
            const targetMissing = isNodeMotionTargetMissing(snapshot, nodeId, motion);
            const clipMissing = isNodeMotionClipMissing(snapshot, nodeId, motion, runtime);
            const partsMissing = isNodeMotionExplodePartsMissing(snapshot, motion, runtime);
            const cameraMissing = isNodeMotionCameraViewMissing(snapshot, motion);
            const uvMaterialSlotMissing = isNodeMotionUvMaterialSlotMissing(snapshot, nodeId, motion);
            const previewStatusKey = getNodeMotionPreviewStatusKey(playing, itemState, { pathMissing, flowMissing, flowColorTextureOnly, targetMissing, clipMissing, partsMissing, cameraMissing, uvMaterialSlotMissing });
            const canAddExplodePart = motion.kind === "explode"
              ? getExplodePartCandidates(snapshot, nodeId, runtime).some(
                (candidate) => !motion.parts.some((part) => part.nodeId === candidate.value)
              )
              : false;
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
                        {VECTOR_AXES.map((axis, axisIndex) => {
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
                {motion.kind === "explode" ? (
                  <div className="ek-motion-explode-parts">
                    <div className="ek-motion-waypoints__header">
                      <span>{i18n.t("inspector.motion.explodeParts")}</span>
                      <button type="button" disabled={playing || !canAddExplodePart} onClick={() => addExplodePart(index)}>
                        {i18n.t("inspector.motion.addExplodePart")}
                      </button>
                    </div>
                    {motion.parts.map((part, partIndex) => {
                      const partStatus = getExplodePartStatusForInspector(snapshot, part.nodeId, runtime);
                      const isPartBroken = isExplodePartStatusBroken(partStatus);
                      const partOptions = buildExplodePartOptions(snapshot, nodeId, motion, partIndex, runtime);
                      const isDistInvalid = explodePartError?.partIndex === partIndex && explodePartError.field === "distance";
                      return (
                        <div key={`${partIndex}:${part.nodeId}`} className="ek-motion-explode-part">
                          <div className="ek-motion-explode-part__header">
                            <span className="ek-motion-waypoint-index">#{partIndex + 1}</span>
                            <InspectorSelect
                              aria-label={i18n.t("inspector.motion.explodePartNode", { index: partIndex + 1 })}
                              disabled={playing}
                              value={part.nodeId}
                              i18n={i18n}
                              options={partOptions}
                              onCommit={(value) => commitExplodePartNode(index, partIndex, value)}
                            />
                            <button
                              type="button"
                              aria-label={i18n.t("inspector.motion.removeExplodePart", { index: partIndex + 1 })}
                              disabled={playing}
                              onClick={() => removeExplodePart(index, partIndex)}
                            >
                              ×
                            </button>
                          </div>
                          <div className="ek-motion-explode-part__params">
                            {VECTOR_AXES.map((axis, axisIndex) => {
                              const isDirInvalid = explodePartError?.partIndex === partIndex &&
                                explodePartError.field === "direction" &&
                                explodePartError.axisIndex === axisIndex;
                              return (
                                <InspectorNumberInput
                                  key={axis}
                                  aria-label={i18n.t("inspector.motion.explodePartDirectionAxis", { index: partIndex + 1, axis })}
                                  aria-invalid={isDirInvalid || undefined}
                                  aria-describedby={isDirInvalid ? `${problemId}-ep-${index}` : undefined}
                                  disabled={playing}
                                  value={String(part.direction[axisIndex])}
                                  step={0.1}
                                  onReset={() => setInvalidExplodePart((prev) => prev?.index === index ? null : prev)}
                                  onCommit={(value) => commitExplodePartDirection(index, partIndex, axisIndex as 0 | 1 | 2, value)}
                                />
                              );
                            })}
                            <InspectorNumberInput
                              aria-label={i18n.t("inspector.motion.explodePartDistance", { index: partIndex + 1 })}
                              aria-invalid={isDistInvalid || undefined}
                              aria-describedby={isDistInvalid ? `${problemId}-ep-${index}` : undefined}
                              disabled={playing}
                              value={String(part.distance)}
                              min={0}
                              step={0.1}
                              onReset={() => setInvalidExplodePart((prev) => prev?.index === index ? null : prev)}
                              onCommit={(value) => commitExplodePartDistance(index, partIndex, value)}
                            />
                          </div>
                          {isPartBroken ? (
                            <small className="ek-inspector-warning" role="status">
                              {i18n.t(
                                partStatus === "not-transformable"
                                  ? "inspector.motion.explodePartNotTransformable"
                                  : "inspector.motion.explodePartUnavailable"
                              )}
                            </small>
                          ) : null}
                        </div>
                      );
                    })}
                    {explodePartError ? (
                      <small className="ek-inspector-field-problem" id={`${problemId}-ep-${index}`} role="alert">
                        {i18n.t(
                          explodePartError.field === "direction"
                            ? "inspector.motion.invalidPartDirection"
                            : "inspector.motion.invalidPartDistance"
                        )}
                      </small>
                    ) : null}
                  </div>
                ) : null}
                {motion.kind === "data-mapping" && motion.property === "flow-color" ? (
                  <div className="ek-motion-color-rules">
                    <div className="ek-motion-waypoints__header">
                      <span>{i18n.t("inspector.motion.flowColorRules")}</span>
                      <button type="button" disabled={playing} onClick={() => addFlowColorRule(index)}>
                        {i18n.t("inspector.motion.addFlowColorRule")}
                      </button>
                    </div>
                    {(motion.colorRules ?? []).length === 0 ? (
                      <small className="ek-motion-hint">{i18n.t("inspector.motion.flowColorDirectHint")}</small>
                    ) : null}
                    {(motion.colorRules ?? []).map((rule, ruleIndex) => {
                      const allowedOperators = getFlowColorRuleOperators(snapshot, nodeId, motion, { dataService });
                      const operators = allowedOperators.includes(rule.operator)
                        ? allowedOperators
                        : [...allowedOperators, rule.operator];
                      const operatorOptions = operators.map((op) => ({
                        value: op,
                        label: i18n.t(`inspector.option.motion.dataOperator.${op}.label`)
                      }));
                      const valueOptions = getFlowColorRuleValueOptions(rule, snapshot, nodeId, motion, { dataService });
                      const valueKind = getFlowColorRuleValueKind(rule, snapshot, nodeId, motion, { dataService });
                      const isValueInvalid = flowColorRuleError?.ruleIndex === ruleIndex && flowColorRuleError.field === "value";
                      const isMaxInvalid = flowColorRuleError?.ruleIndex === ruleIndex && flowColorRuleError.field === "max";
                      const isColorInvalid = flowColorRuleError?.ruleIndex === ruleIndex && flowColorRuleError.field === "color";
                      return (
                        <div key={ruleIndex} className="ek-motion-color-rule">
                          <div className="ek-motion-color-rule__row">
                            <span className="ek-motion-waypoint-index">#{ruleIndex + 1}</span>
                            <InspectorSelect
                              aria-label={i18n.t("inspector.motion.flowColorRuleOperator", { index: ruleIndex + 1 })}
                              disabled={playing}
                              value={rule.operator}
                              i18n={i18n}
                              options={operatorOptions}
                              onCommit={(value) => commitFlowColorRule(index, ruleIndex, "operator", value)}
                            />
                            <button
                              type="button"
                              aria-label={i18n.t("inspector.motion.removeFlowColorRule", { index: ruleIndex + 1 })}
                              disabled={playing}
                              onClick={() => removeFlowColorRule(index, ruleIndex)}
                            >
                              ×
                            </button>
                          </div>
                          <div className="ek-motion-color-rule__params">
                            {valueOptions ? (
                              <InspectorSelect
                                aria-label={i18n.t("inspector.motion.flowColorRuleValue", { index: ruleIndex + 1 })}
                                disabled={playing}
                                value={String(rule.value)}
                                i18n={i18n}
                                options={valueOptions}
                                onCommit={(value) => commitFlowColorRule(index, ruleIndex, "value", value)}
                              />
                            ) : valueKind === "boolean" ? (
                              <InspectorSelect
                                aria-label={i18n.t("inspector.motion.flowColorRuleValue", { index: ruleIndex + 1 })}
                                disabled={playing}
                                value={String(Boolean(rule.value))}
                                i18n={i18n}
                                options={[
                                  { value: "true", label: i18n.t("inspector.option.motion.boolean.true.label") },
                                  { value: "false", label: i18n.t("inspector.option.motion.boolean.false.label") }
                                ]}
                                onCommit={(value) => commitFlowColorRule(index, ruleIndex, "value", value)}
                              />
                            ) : valueKind === "number" ? (
                              <InspectorNumberInput
                                aria-label={i18n.t("inspector.motion.flowColorRuleValue", { index: ruleIndex + 1 })}
                                aria-invalid={isValueInvalid || undefined}
                                aria-describedby={isValueInvalid ? `${problemId}-fcr-${index}` : undefined}
                                disabled={playing}
                                value={String(typeof rule.value === "number" ? rule.value : 0)}
                                step={1}
                                onReset={() => setInvalidFlowColorRule((prev) => prev?.index === index ? null : prev)}
                                onCommit={(value) => commitFlowColorRule(index, ruleIndex, "value", value)}
                              />
                            ) : (
                              <InspectorTextInput
                                aria-label={i18n.t("inspector.motion.flowColorRuleValue", { index: ruleIndex + 1 })}
                                aria-invalid={isValueInvalid || undefined}
                                aria-describedby={isValueInvalid ? `${problemId}-fcr-${index}` : undefined}
                                disabled={playing}
                                value={String(rule.value)}
                                onReset={() => setInvalidFlowColorRule((prev) => prev?.index === index ? null : prev)}
                                onCommit={(value) => commitFlowColorRule(index, ruleIndex, "value", value)}
                              />
                            )}
                            {rule.operator === "between" ? (
                              <InspectorNumberInput
                                aria-label={i18n.t("inspector.motion.flowColorRuleMax", { index: ruleIndex + 1 })}
                                aria-invalid={isMaxInvalid || undefined}
                                aria-describedby={isMaxInvalid ? `${problemId}-fcr-${index}` : undefined}
                                disabled={playing}
                                value={String(rule.max ?? (typeof rule.value === "number" ? rule.value : 0))}
                                step={1}
                                onReset={() => setInvalidFlowColorRule((prev) => prev?.index === index ? null : prev)}
                                onCommit={(value) => commitFlowColorRule(index, ruleIndex, "max", value)}
                              />
                            ) : null}
                            <InspectorColorInput
                              aria-label={i18n.t("inspector.motion.flowColorRuleColor", { index: ruleIndex + 1 })}
                              aria-invalid={isColorInvalid || undefined}
                              aria-describedby={isColorInvalid ? `${problemId}-fcr-${index}` : undefined}
                              disabled={playing}
                              value={rule.color}
                              i18n={i18n}
                              onReset={() => setInvalidFlowColorRule((prev) => prev?.index === index ? null : prev)}
                              onCommit={(value) => commitFlowColorRule(index, ruleIndex, "color", value)}
                            />
                          </div>
                        </div>
                      );
                    })}
                    {flowColorRuleError ? (
                      <small className="ek-inspector-field-problem" id={`${problemId}-fcr-${index}`} role="alert">
                        {i18n.t(
                          flowColorRuleError.field === "color"
                            ? "inspector.motion.invalidColor"
                            : flowColorRuleError.field === "max"
                              ? "inspector.motion.invalidDataMax"
                              : "inspector.motion.invalidDataValue"
                        )}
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
                {flowMissing ? (
                  <p className="ek-inspector-warning" role="status">{i18n.t("inspector.motion.flow-missing")}</p>
                ) : null}
                {flowColorTextureOnly ? (
                  <p className="ek-inspector-warning" role="status">{i18n.t("inspector.motion.flow-color-texture-unsupported")}</p>
                ) : null}
                {targetMissing ? (
                  <p className="ek-inspector-warning" role="status">{i18n.t("inspector.motion.target-missing")}</p>
                ) : null}
                {clipMissing ? (
                  <p className="ek-inspector-warning" role="status">{i18n.t("inspector.motion.clip-missing")}</p>
                ) : null}
                {partsMissing ? (
                  <p className="ek-inspector-warning" role="status">{i18n.t("inspector.motion.part-missing")}</p>
                ) : null}
                {cameraMissing ? (
                  <p className="ek-inspector-warning" role="status">{i18n.t("inspector.motion.camera-missing")}</p>
                ) : null}
                {uvMaterialSlotMissing ? (
                  <p className="ek-inspector-warning" role="status">{i18n.t("inspector.motion.material-slot-unresolved")}</p>
                ) : null}
                {dataInspectorState && (dataInspectorState.enumHints.length > 0 || dataInspectorState.hintKey || showDataRefresh) ? (
                  <div className="ek-motion-data-status">
                    {dataInspectorState.enumHints.length > 0 ? (
                      <small className="ek-motion-hint">{formatEnumHints(dataInspectorState.enumHints)}</small>
                    ) : null}
                    {dataInspectorState.hintKey ? (
                      <small className="ek-motion-hint" role="status">{i18n.t(dataInspectorState.hintKey)}</small>
                    ) : null}
                    {showDataRefresh && dataInspectorState.connectionId && dataService ? (
                      <div className="ek-inspector-button-row">
                        <button
                          type="button"
                          disabled={playing || dataInspectorState.refreshing}
                          onClick={() => void dataService.refreshDeviceRealtime(dataInspectorState.connectionId!)}
                        >
                          {i18n.t("inspector.motion.data-fields-refresh")}
                        </button>
                      </div>
                    ) : null}
                  </div>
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

function formatEnumHints(entries: readonly NodeMotionBoundPropertyEnumEntry[]): string {
  return entries.map((entry) => `${String(entry.value)}: ${entry.desc}`).join(" · ");
}
