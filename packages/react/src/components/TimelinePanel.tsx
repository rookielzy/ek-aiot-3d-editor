import { useEffect, useId, useLayoutEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  addOrUpdateTimelineKeyframeAtTime,
  addTimelineCameraTransitionAction,
  addTimelineNodeMotionAction,
  addTimelinePropertyTrack,
  createDefaultSceneTimeline,
  evaluateTimelineAtTime,
  formatTimelineActionMotionRef,
  formatTimelineEvaluatedValue,
  getAvailableTimelinePropertiesForNode,
  getSceneTimelines,
  getTimelineActionNodeMotionCandidates,
  getTimelineActions,
  getTimelineCameraViewCandidates,
  getTimelineEffectiveDurationSeconds,
  getTimelineTrackNodeCandidates,
  NODE_MOTION_EASINGS,
  removeSceneTimeline,
  removeTimelineAction,
  removeTimelineKeyframe,
  removeTimelineTrack,
  resolveNodeUvMaterialSlot,
  resolveTimelineActionNaturalDurationSeconds,
  resolveTimelineCameraActionView,
  resolveTimelineNodeMotionAction,
  updateTimelineActionDuration,
  updateTimelineActionStartTime,
  updateTimelineCameraActionEasing,
  updateTimelineDuration,
  updateTimelineKeyframeColor,
  updateTimelineKeyframeEasing,
  updateTimelineKeyframeOpacity,
  updateTimelineKeyframeTime,
  updateTimelineKeyframeVectorAxis,
  updateTimelineTrigger,
  type Editor,
  type EditorRuntime,
  type RuntimeTimelinePreviewState,
  type SceneSnapshot,
  type SceneTimeline,
  type TimelineAction,
  type TimelineKeyframeProperty,
  type TriggerableNodeMotion
} from "@ek-aiot/3d-editor-core";
import { InspectorNumberInput } from "./InspectorNumberInput";
import { InspectorSelect } from "./InspectorSelect";
import type { InspectorI18n } from "./inspector-i18n";

export interface TimelinePanelProps {
  editor: Editor;
  snapshot: SceneSnapshot;
  runtime: EditorRuntime | null;
  i18n: InspectorI18n;
}

const VECTOR_AXIS_KEYS = [
  "reactWorkbench.timeline.keyframe.axisX",
  "reactWorkbench.timeline.keyframe.axisY",
  "reactWorkbench.timeline.keyframe.axisZ"
] as const;

export function TimelinePanel({ editor, snapshot, runtime, i18n }: TimelinePanelProps) {
  const t = i18n.t;
  const errorId = useId();
  const timelines = getSceneTimelines(snapshot);
  const [selectedTimelineId, setSelectedTimelineId] = useState<string | null>(timelines[0]?.id ?? null);
  const activeTimeline = timelines.find((entry) => entry.id === selectedTimelineId) ?? timelines[0] ?? null;

  const previewState = useSyncExternalStore<RuntimeTimelinePreviewState | null>(
    (subscribe) => runtime?.subscribeTimelinePreview?.(subscribe) ?? (() => {}),
    () => runtime?.getTimelinePreviewState?.() ?? null,
    () => null
  );

  const [playheadSeconds, setPlayheadSeconds] = useState(0);
  const [selectedKeyframe, setSelectedKeyframe] = useState<{ trackId: string; keyframeId: string } | null>(null);
  const [selectedActionId, setSelectedActionId] = useState<string | null>(null);
  const [draftNodeId, setDraftNodeId] = useState<string>("");
  const [draftProperty, setDraftProperty] = useState<TimelineKeyframeProperty>("position");
  const [draftMotionKey, setDraftMotionKey] = useState<string>("");
  const [draftCameraViewId, setDraftCameraViewId] = useState<string>("");
  type TimelineMessageKey = Parameters<typeof t>[0];
  const [invalidKey, setInvalidKey] = useState<TimelineMessageKey | null>(null);

  useLayoutEffect(() => () => {
    runtime?.stopTimelinePreview?.();
  }, [runtime]);

  useEffect(() => {
    if (previewState && activeTimeline && previewState.timelineId === activeTimeline.id) {
      setPlayheadSeconds(previewState.timeSeconds);
    }
  }, [previewState, activeTimeline?.id]);

  const candidates = useMemo(() => getTimelineTrackNodeCandidates(snapshot), [snapshot]);
  const resolvedNodeId = useMemo(() => {
    if (draftNodeId && candidates.some((candidate) => candidate.id === draftNodeId)) {
      return draftNodeId;
    }
    const selectedId = snapshot.selection.nodeId;
    if (selectedId && candidates.some((candidate) => candidate.id === selectedId)) {
      return selectedId;
    }
    return candidates[0]?.id ?? "";
  }, [candidates, draftNodeId, snapshot.selection.nodeId]);

  const availableProperties = useMemo(() => {
    if (!activeTimeline || !resolvedNodeId) return [];
    return getAvailableTimelinePropertiesForNode(snapshot, activeTimeline, resolvedNodeId);
  }, [activeTimeline, resolvedNodeId, snapshot]);

  const resolvedProperty: TimelineKeyframeProperty | "" = availableProperties.includes(draftProperty)
    ? draftProperty
    : (availableProperties[0] ?? "");

  const motionCandidates = useMemo(() => getTimelineActionNodeMotionCandidates(snapshot), [snapshot]);
  const resolvedMotionKey = useMemo(() => {
    if (draftMotionKey && motionCandidates.some((candidate) => candidate.key === draftMotionKey)) {
      return draftMotionKey;
    }
    return motionCandidates[0]?.key ?? "";
  }, [draftMotionKey, motionCandidates]);

  const cameraCandidates = useMemo(() => getTimelineCameraViewCandidates(snapshot), [snapshot]);
  const resolvedCameraViewId = useMemo(() => {
    if (draftCameraViewId && cameraCandidates.some((candidate) => candidate.id === draftCameraViewId)) {
      return draftCameraViewId;
    }
    return cameraCandidates[0]?.id ?? "";
  }, [cameraCandidates, draftCameraViewId]);

  const effectiveDuration = activeTimeline ? getTimelineEffectiveDurationSeconds(activeTimeline, snapshot) : 5;
  const clampedPlayhead = Math.min(Math.max(playheadSeconds, 0), effectiveDuration);
  const evaluatedMap = useMemo(
    () => activeTimeline ? evaluateTimelineAtTime(activeTimeline, clampedPlayhead) : new Map(),
    [activeTimeline, clampedPlayhead]
  );

  const actions = activeTimeline ? getTimelineActions(activeTimeline) : [];
  const activeTrack = activeTimeline && selectedKeyframe
    ? activeTimeline.tracks.find((track) => track.id === selectedKeyframe.trackId) ?? null
    : null;
  const activeKeyframe = activeTrack && selectedKeyframe
    ? activeTrack.keyframes.find((kf) => kf.id === selectedKeyframe.keyframeId) ?? null
    : null;
  const activeAction = activeTimeline && selectedActionId
    ? actions.find((entry) => entry.id === selectedActionId) ?? null
    : null;

  const isPreviewActive = Boolean(previewState && activeTimeline && previewState.timelineId === activeTimeline.id);
  const isPlaying = Boolean(isPreviewActive && previewState?.playing);

  function saveTimelines(next: readonly SceneTimeline[]): boolean {
    const result = editor.dispatch({ type: "set-timelines", timelines: next });
    if (result.ok) {
      setInvalidKey(null);
    }
    return result.ok;
  }

  function handleCreateTimeline() {
    const latest = getSceneTimelines(editor.getSnapshot());
    const created = createDefaultSceneTimeline(latest);
    if (saveTimelines([...latest, created])) {
      setSelectedTimelineId(created.id);
      setSelectedKeyframe(null);
      setSelectedActionId(null);
      setPlayheadSeconds(0);
    }
  }

  function handleDeleteTimeline() {
    if (!activeTimeline) return;
    runtime?.stopTimelinePreview?.();
    const latest = getSceneTimelines(editor.getSnapshot());
    const next = removeSceneTimeline(latest, activeTimeline.id);
    if (saveTimelines(next)) {
      setSelectedTimelineId(next[0]?.id ?? null);
      setSelectedKeyframe(null);
      setSelectedActionId(null);
      setPlayheadSeconds(0);
    }
  }

  function handleDurationCommit(rawValue: string): boolean {
    if (!activeTimeline) return false;
    const latest = getSceneTimelines(editor.getSnapshot());
    const next = updateTimelineDuration(latest, activeTimeline.id, rawValue);
    if (!next) {
      setInvalidKey("reactWorkbench.timeline.invalid.duration");
      return false;
    }
    return saveTimelines(next);
  }

  function handleTriggerModeChange(mode: string): boolean {
    if (!activeTimeline) return false;
    const latestSnap = editor.getSnapshot();
    const latest = getSceneTimelines(latestSnap);
    if (mode === "none") {
      const next = updateTimelineTrigger(latest, activeTimeline.id, undefined);
      return next ? saveTimelines(next) : false;
    }
    if (mode === "scene-load") {
      const next = updateTimelineTrigger(latest, activeTimeline.id, { kind: "scene-load" });
      return next ? saveTimelines(next) : false;
    }
    const targetNodeId = activeTimeline.trigger?.kind === "click" && activeTimeline.trigger.targetNodeId
      ? activeTimeline.trigger.targetNodeId
      : (candidates[0]?.id ?? undefined);
    const next = updateTimelineTrigger(
      latest,
      activeTimeline.id,
      targetNodeId ? { kind: "click", targetNodeId } : { kind: "click" }
    );
    return next ? saveTimelines(next) : false;
  }

  function handleTriggerTargetChange(targetNodeId: string): boolean {
    if (!activeTimeline) return false;
    const latest = getSceneTimelines(editor.getSnapshot());
    const next = updateTimelineTrigger(latest, activeTimeline.id, { kind: "click", targetNodeId });
    return next ? saveTimelines(next) : false;
  }

  function handleScrub(nextTime: number) {
    if (!activeTimeline || !Number.isFinite(nextTime)) return;
    const clamped = Math.min(Math.max(nextTime, 0), effectiveDuration);
    setPlayheadSeconds(clamped);
    runtime?.seekTimelinePreview?.(activeTimeline.id, clamped);
  }

  function handlePlayPause() {
    if (!activeTimeline || !runtime) return;
    if (isPlaying) {
      runtime.pauseTimelinePreview?.();
    } else {
      const startFrom = clampedPlayhead >= effectiveDuration ? 0 : clampedPlayhead;
      runtime.startTimelinePreview?.(activeTimeline.id, startFrom);
    }
  }

  function handleStopPreview() {
    runtime?.stopTimelinePreview?.();
    setPlayheadSeconds(0);
  }

  function handleAddTrack() {
    if (!activeTimeline || !resolvedNodeId || !resolvedProperty) return;
    const latestSnap = editor.getSnapshot();
    const latest = getSceneTimelines(latestSnap);
    const added = addTimelinePropertyTrack(latest, activeTimeline.id, latestSnap, resolvedNodeId, resolvedProperty);
    if (!added) return;
    saveTimelines(added.timelines);
  }

  function handleRemoveTrack(trackId: string) {
    if (!activeTimeline) return;
    const latest = getSceneTimelines(editor.getSnapshot());
    const next = removeTimelineTrack(latest, activeTimeline.id, trackId);
    if (saveTimelines(next) && selectedKeyframe?.trackId === trackId) {
      setSelectedKeyframe(null);
    }
  }

  function handleAddKeyframe(trackId: string) {
    if (!activeTimeline) return;
    const latestSnap = editor.getSnapshot();
    const latest = getSceneTimelines(latestSnap);
    const added = addOrUpdateTimelineKeyframeAtTime(
      latest,
      activeTimeline.id,
      trackId,
      clampedPlayhead,
      latestSnap,
      runtime
    );
    if (!added) return;
    if (saveTimelines(added.timelines)) {
      setSelectedActionId(null);
      setSelectedKeyframe({ trackId, keyframeId: added.keyframeId });
    }
  }

  function handleSelectMarker(trackId: string, keyframeId: string, timeSeconds: number) {
    setSelectedActionId(null);
    setSelectedKeyframe({ trackId, keyframeId });
    handleScrub(timeSeconds);
  }

  function handleAddMotionAction() {
    if (!activeTimeline || !resolvedMotionKey) return;
    const candidate = motionCandidates.find((entry) => entry.key === resolvedMotionKey);
    if (!candidate) return;
    const latestSnap = editor.getSnapshot();
    const latest = getSceneTimelines(latestSnap);
    const added = addTimelineNodeMotionAction(
      latest,
      activeTimeline.id,
      latestSnap,
      candidate.nodeId,
      candidate.motionId ?? candidate.motionIndex,
      clampedPlayhead
    );
    if (!added) return;
    if (saveTimelines(added.timelines)) {
      setSelectedKeyframe(null);
      setSelectedActionId(added.actionId);
    }
  }

  function handleAddCameraAction() {
    if (!activeTimeline || !resolvedCameraViewId) return;
    const latestSnap = editor.getSnapshot();
    const latest = getSceneTimelines(latestSnap);
    const added = addTimelineCameraTransitionAction(
      latest,
      activeTimeline.id,
      latestSnap,
      resolvedCameraViewId,
      clampedPlayhead
    );
    if (!added) return;
    if (saveTimelines(added.timelines)) {
      setSelectedKeyframe(null);
      setSelectedActionId(added.actionId);
    }
  }

  function handleRemoveAction(actionId: string) {
    if (!activeTimeline) return;
    const latest = getSceneTimelines(editor.getSnapshot());
    const next = removeTimelineAction(latest, activeTimeline.id, actionId);
    if (saveTimelines(next) && selectedActionId === actionId) {
      setSelectedActionId(null);
    }
  }

  function handleSelectAction(action: TimelineAction) {
    setSelectedKeyframe(null);
    setSelectedActionId(action.id);
    handleScrub(action.startTimeSeconds);
  }

  function handleCommitActionStart(rawValue: string): boolean {
    if (!activeTimeline || !activeAction) return false;
    const latestSnap = editor.getSnapshot();
    const latest = getSceneTimelines(latestSnap);
    const next = updateTimelineActionStartTime(latest, activeTimeline.id, activeAction.id, rawValue, latestSnap);
    if (!next) {
      setInvalidKey("reactWorkbench.timeline.invalid.actionStart");
      return false;
    }
    const ok = saveTimelines(next);
    if (ok) {
      const parsed = Number(rawValue);
      if (Number.isFinite(parsed)) setPlayheadSeconds(parsed);
    }
    return ok;
  }

  function handleCommitActionDuration(rawValue: string): boolean {
    if (!activeTimeline || !activeAction) return false;
    const latest = getSceneTimelines(editor.getSnapshot());
    const next = updateTimelineActionDuration(latest, activeTimeline.id, activeAction.id, rawValue);
    if (!next) {
      setInvalidKey("reactWorkbench.timeline.invalid.actionDuration");
      return false;
    }
    return saveTimelines(next);
  }

  function handleCommitActionEasing(easing: string): boolean {
    if (!activeTimeline || !activeAction || activeAction.kind !== "camera-transition") return false;
    const latest = getSceneTimelines(editor.getSnapshot());
    const next = updateTimelineCameraActionEasing(latest, activeTimeline.id, activeAction.id, easing);
    return next ? saveTimelines(next) : false;
  }

  function handleCommitKeyframeTime(rawValue: string): boolean {
    if (!activeTimeline || !activeTrack || !activeKeyframe) return false;
    const latest = getSceneTimelines(editor.getSnapshot());
    const next = updateTimelineKeyframeTime(latest, activeTimeline.id, activeTrack.id, activeKeyframe.id, rawValue);
    if (!next) {
      setInvalidKey("reactWorkbench.timeline.invalid.time");
      return false;
    }
    const ok = saveTimelines(next);
    if (ok) {
      const parsed = Number(rawValue);
      if (Number.isFinite(parsed)) setPlayheadSeconds(parsed);
    }
    return ok;
  }

  function handleCommitKeyframeEasing(easing: string) {
    if (!activeTimeline || !activeTrack || !activeKeyframe) return;
    const latest = getSceneTimelines(editor.getSnapshot());
    const next = updateTimelineKeyframeEasing(latest, activeTimeline.id, activeTrack.id, activeKeyframe.id, easing);
    if (next) saveTimelines(next);
  }

  function handleCommitKeyframeAxis(axisIndex: 0 | 1 | 2, rawValue: string): boolean {
    if (!activeTimeline || !activeTrack || !activeKeyframe) return false;
    const latest = getSceneTimelines(editor.getSnapshot());
    const next = updateTimelineKeyframeVectorAxis(
      latest,
      activeTimeline.id,
      activeTrack.id,
      activeKeyframe.id,
      axisIndex,
      rawValue
    );
    if (!next) {
      setInvalidKey("reactWorkbench.timeline.invalid.value");
      return false;
    }
    return saveTimelines(next);
  }

  function handleCommitKeyframeColor(rawValue: string) {
    if (!activeTimeline || !activeTrack || !activeKeyframe) return;
    const latest = getSceneTimelines(editor.getSnapshot());
    const next = updateTimelineKeyframeColor(latest, activeTimeline.id, activeTrack.id, activeKeyframe.id, rawValue);
    if (!next) {
      setInvalidKey("reactWorkbench.timeline.invalid.color");
      return;
    }
    saveTimelines(next);
  }

  function handleCommitKeyframeOpacity(rawValue: string): boolean {
    if (!activeTimeline || !activeTrack || !activeKeyframe) return false;
    const latest = getSceneTimelines(editor.getSnapshot());
    const next = updateTimelineKeyframeOpacity(latest, activeTimeline.id, activeTrack.id, activeKeyframe.id, rawValue);
    if (!next) {
      setInvalidKey("reactWorkbench.timeline.invalid.opacity");
      return false;
    }
    return saveTimelines(next);
  }

  function handleDeleteKeyframe() {
    if (!activeTimeline || !activeTrack || !activeKeyframe) return;
    const latest = getSceneTimelines(editor.getSnapshot());
    const next = removeTimelineKeyframe(latest, activeTimeline.id, activeTrack.id, activeKeyframe.id);
    if (saveTimelines(next)) {
      setSelectedKeyframe(null);
    }
  }

  function propertyLabel(property: TimelineKeyframeProperty): string {
    return t(`reactWorkbench.timeline.property.${property}`);
  }

  function nodeDisplayName(nodeId: string): string {
    const node = snapshot.nodes[nodeId];
    return node ? (node.name || node.id) : t("reactWorkbench.timeline.track.missingNode", { nodeId });
  }

  function formatMotionKindLabel(nodeId: string, motion: TriggerableNodeMotion): string {
    const baseKindLabel = t(`inspector.option.motion.kind.${motion.kind}.label` as TimelineMessageKey);
    if (motion.kind === "glb-clip" && motion.clipName) {
      return `${baseKindLabel} (${motion.clipName})`;
    }
    if (motion.kind === "uv-motion") {
      const details: string[] = [];
      if (motion.materialSlotKey) {
        const slot = resolveNodeUvMaterialSlot(snapshot, nodeId, motion.materialSlotKey);
        details.push(slot?.label ?? motion.materialSlotKey);
      }
      if (motion.action === "stop") {
        details.push(t("inspector.option.motion.uvAction.stop.label"));
      } else if (motion.action === "toggle") {
        details.push(t("inspector.option.motion.uvAction.toggle.label"));
      }
      return details.length > 0 ? `${baseKindLabel} (${details.join(" · ")})` : baseKindLabel;
    }
    return baseKindLabel;
  }

  function describeAction(action: TimelineAction): { targetLabel: string; kindLabel: string; missing: boolean } {
    if (action.kind === "camera-transition") {
      const view = resolveTimelineCameraActionView(snapshot, action);
      return {
        targetLabel: view ? (view.name || view.id) : t("reactWorkbench.timeline.action.missingCamera", { cameraViewId: action.cameraViewId }),
        kindLabel: t("reactWorkbench.timeline.action.cameraKind"),
        missing: !view
      };
    }
    const resolved = resolveTimelineNodeMotionAction(snapshot, action);
    if (!resolved) {
      return {
        targetLabel: nodeDisplayName(action.nodeId),
        kindLabel: t("reactWorkbench.timeline.action.missingMotion", { motionRef: formatTimelineActionMotionRef(action) }),
        missing: true
      };
    }
    return {
      targetLabel: nodeDisplayName(action.nodeId),
      kindLabel: formatMotionKindLabel(action.nodeId, resolved.motion),
      missing: false
    };
  }

  function formatActionSpan(action: TimelineAction): string {
    const span = action.durationSeconds ?? resolveTimelineActionNaturalDurationSeconds(action, snapshot);
    if (span !== null) {
      return `${action.startTimeSeconds.toFixed(2)}s–${(action.startTimeSeconds + span).toFixed(2)}s`;
    }
    return `${action.startTimeSeconds.toFixed(2)}s+`;
  }

  function actionBarStyle(action: TimelineAction): { left: string; width: string } {
    const duration = Math.max(effectiveDuration, 1e-6);
    const leftPercent = Math.min(Math.max((action.startTimeSeconds / duration) * 100, 0), 100);
    const span = action.durationSeconds ?? resolveTimelineActionNaturalDurationSeconds(action, snapshot);
    const endTime = span !== null ? Math.min(action.startTimeSeconds + span, duration) : duration;
    const widthPercent = Math.max(((endTime - action.startTimeSeconds) / duration) * 100, 4);
    return {
      left: `${leftPercent}%`,
      width: `${Math.min(widthPercent, 100 - leftPercent)}%`
    };
  }

  if (!activeTimeline) {
    return (
      <section className="ek-workbench__timeline-dock" aria-label={t("reactWorkbench.timeline.panel.label")}>
        <div className="ek-timeline__empty">
          <p>{t("reactWorkbench.timeline.empty")}</p>
          <button type="button" className="ek-workbench__command-button ek-workbench__command-button--primary" onClick={handleCreateTimeline}>
            {t("reactWorkbench.timeline.create")}
          </button>
        </div>
      </section>
    );
  }

  const triggerMode = activeTimeline.trigger?.kind ?? "none";
  const triggerTargetNodeId = activeTimeline.trigger?.kind === "click"
    ? (activeTimeline.trigger.targetNodeId ?? candidates[0]?.id ?? "")
    : "";

  return (
    <section className="ek-workbench__timeline-dock" aria-label={t("reactWorkbench.timeline.panel.label")}>
      <div className="ek-timeline">
        <div className="ek-timeline__header">
          <div className="ek-timeline__transport">
            {timelines.length > 1 ? (
              <InspectorSelect
                aria-label={t("reactWorkbench.timeline.select")}
                value={activeTimeline.id}
                i18n={i18n}
                options={timelines.map((entry) => ({ value: entry.id, label: entry.name }))}
                onCommit={(value) => {
                  runtime?.stopTimelinePreview?.();
                  setSelectedTimelineId(value);
                  setSelectedKeyframe(null);
                  setSelectedActionId(null);
                  setPlayheadSeconds(0);
                  return true;
                }}
              />
            ) : (
              <strong className="ek-timeline__title">{activeTimeline.name}</strong>
            )}
            <button type="button" className="ek-workbench__command-button" onClick={handlePlayPause} disabled={!runtime}>
              {t(isPlaying ? "reactWorkbench.timeline.pause" : "reactWorkbench.timeline.play")}
            </button>
            <button type="button" className="ek-workbench__command-button" onClick={handleStopPreview} disabled={!isPreviewActive}>
              {t("reactWorkbench.timeline.stopPreview")}
            </button>
            <label className="ek-timeline__inline-field">
              <span>{t("reactWorkbench.timeline.duration")}</span>
              <InspectorNumberInput
                key={`${activeTimeline.id}:duration`}
                aria-label={t("reactWorkbench.timeline.duration")}
                value={activeTimeline.durationSeconds}
                min={0.1}
                step={0.5}
                onCommit={handleDurationCommit}
              />
            </label>
            <label className="ek-timeline__inline-field">
              <span>{t("reactWorkbench.timeline.trigger.label")}</span>
              <InspectorSelect
                aria-label={t("reactWorkbench.timeline.trigger.label")}
                value={triggerMode}
                i18n={i18n}
                options={[
                  { value: "none", label: t("reactWorkbench.timeline.trigger.none") },
                  { value: "scene-load", label: t("reactWorkbench.timeline.trigger.sceneLoad") },
                  { value: "click", label: t("reactWorkbench.timeline.trigger.click") }
                ]}
                onCommit={handleTriggerModeChange}
              />
            </label>
            {triggerMode === "click" && candidates.length > 0 ? (
              <InspectorSelect
                aria-label={t("reactWorkbench.timeline.trigger.target")}
                value={triggerTargetNodeId}
                i18n={i18n}
                options={candidates.map((candidate) => ({ value: candidate.id, label: candidate.name }))}
                onCommit={handleTriggerTargetChange}
              />
            ) : null}
          </div>

          <div className="ek-timeline__scrubber">
            <input
              type="range"
              className="ek-timeline__range"
              aria-label={t("reactWorkbench.timeline.playhead.label")}
              min={0}
              max={effectiveDuration}
              step={0.05}
              value={clampedPlayhead}
              onChange={(event) => handleScrub(Number(event.currentTarget.value))}
            />
            <span className="ek-timeline__time-readout">
              {`${clampedPlayhead.toFixed(2)}s / ${effectiveDuration.toFixed(2)}s`}
            </span>
          </div>

          <div className="ek-timeline__actions">
            <button type="button" className="ek-workbench__command-button" onClick={handleCreateTimeline}>
              {t("reactWorkbench.timeline.new")}
            </button>
            <button type="button" className="ek-workbench__command-button" onClick={handleDeleteTimeline}>
              {t("reactWorkbench.timeline.delete")}
            </button>
          </div>
        </div>

        <div className="ek-timeline__track-adder">
          <InspectorSelect
            aria-label={t("reactWorkbench.timeline.track.node")}
            value={resolvedNodeId}
            disabled={candidates.length === 0}
            i18n={i18n}
            options={candidates.map((candidate) => ({ value: candidate.id, label: candidate.name }))}
            onCommit={(value) => {
              setDraftNodeId(value);
              return true;
            }}
          />
          <InspectorSelect
            aria-label={t("reactWorkbench.timeline.track.property")}
            value={resolvedProperty}
            disabled={availableProperties.length === 0}
            i18n={i18n}
            options={availableProperties.map((property) => ({ value: property, label: propertyLabel(property) }))}
            onCommit={(value) => {
              setDraftProperty(value as TimelineKeyframeProperty);
              return true;
            }}
          />
          <button
            type="button"
            className="ek-workbench__command-button"
            disabled={!resolvedNodeId || !resolvedProperty}
            onClick={handleAddTrack}
          >
            {t("reactWorkbench.timeline.track.add")}
          </button>
        </div>

        <div className="ek-timeline__action-adder">
          <InspectorSelect
            aria-label={t("reactWorkbench.timeline.action.motion")}
            value={resolvedMotionKey}
            disabled={motionCandidates.length === 0}
            i18n={i18n}
            options={motionCandidates.map((candidate) => ({
              value: candidate.key,
              label: `${candidate.nodeName} · ${formatMotionKindLabel(candidate.nodeId, candidate.motion)}`
            }))}
            onCommit={(value) => {
              setDraftMotionKey(value);
              return true;
            }}
          />
          <button
            type="button"
            className="ek-workbench__command-button"
            disabled={!resolvedMotionKey}
            onClick={handleAddMotionAction}
          >
            {t("reactWorkbench.timeline.action.addMotion")}
          </button>
          <InspectorSelect
            aria-label={t("reactWorkbench.timeline.action.camera")}
            value={resolvedCameraViewId}
            disabled={cameraCandidates.length === 0}
            i18n={i18n}
            options={cameraCandidates.map((view) => ({ value: view.id, label: view.name }))}
            onCommit={(value) => {
              setDraftCameraViewId(value);
              return true;
            }}
          />
          <button
            type="button"
            className="ek-workbench__command-button"
            disabled={!resolvedCameraViewId}
            onClick={handleAddCameraAction}
          >
            {t("reactWorkbench.timeline.action.addCamera")}
          </button>
        </div>

        <div className="ek-timeline__tracks">
          {activeTimeline.tracks.length === 0 && actions.length === 0 ? (
            <p className="ek-timeline__tracks-empty">{t("reactWorkbench.timeline.track.empty")}</p>
          ) : null}
          {actions.map((action) => {
            const info = describeAction(action);
            const selected = selectedActionId === action.id;
            const barStyle = actionBarStyle(action);
            return (
              <div key={action.id} className="ek-timeline__track-row" data-missing={info.missing || undefined}>
                <div className="ek-timeline__track-meta">
                  <span className="ek-timeline__track-name">{info.targetLabel}</span>
                  <span className="ek-timeline__track-prop">{info.kindLabel}</span>
                  <span className="ek-timeline__track-val">{formatActionSpan(action)}</span>
                </div>
                <div className="ek-timeline__track-controls">
                  <button
                    type="button"
                    className="ek-workbench__command-button"
                    aria-label={`${t("reactWorkbench.timeline.action.remove")} ${info.targetLabel} ${info.kindLabel}`}
                    onClick={() => handleRemoveAction(action.id)}
                  >
                    {t("reactWorkbench.timeline.action.remove")}
                  </button>
                </div>
                <div className="ek-timeline__lane">
                  <span
                    className="ek-timeline__playhead-line"
                    style={{ left: `${effectiveDuration > 0 ? (clampedPlayhead / effectiveDuration) * 100 : 0}%` }}
                  />
                  <button
                    type="button"
                    className={`ek-timeline__action-bar${action.kind === "camera-transition" ? " ek-timeline__action-bar--camera" : ""}${selected ? " ek-timeline__action-bar--selected" : ""}`}
                    style={barStyle}
                    aria-label={t("reactWorkbench.timeline.action.bar", {
                      label: `${info.targetLabel} ${info.kindLabel}`,
                      time: action.startTimeSeconds
                    })}
                    aria-pressed={selected}
                    onClick={() => handleSelectAction(action)}
                  >
                    {info.kindLabel}
                  </button>
                </div>
              </div>
            );
          })}
          {activeTimeline.tracks.map((track) => {
            const evaluated = evaluatedMap.get(track.id);
            const nodeLabel = nodeDisplayName(track.nodeId);
            const propLabel = propertyLabel(track.property);
            const isMissingNode = !snapshot.nodes[track.nodeId];
            return (
              <div key={track.id} className="ek-timeline__track-row" data-missing={isMissingNode || undefined}>
                <div className="ek-timeline__track-meta">
                  <span className="ek-timeline__track-name">{nodeLabel}</span>
                  <span className="ek-timeline__track-prop">{propLabel}</span>
                  <span className="ek-timeline__track-val">{formatTimelineEvaluatedValue(evaluated)}</span>
                </div>
                <div className="ek-timeline__track-controls">
                  <button
                    type="button"
                    className="ek-workbench__command-button"
                    onClick={() => handleAddKeyframe(track.id)}
                  >
                    {t("reactWorkbench.timeline.keyframe.add")}
                  </button>
                  <button
                    type="button"
                    className="ek-workbench__command-button"
                    aria-label={`${t("reactWorkbench.timeline.track.remove")} ${nodeLabel} ${propLabel}`}
                    onClick={() => handleRemoveTrack(track.id)}
                  >
                    {t("reactWorkbench.timeline.track.remove")}
                  </button>
                </div>
                <div className="ek-timeline__lane">
                  <span
                    className="ek-timeline__playhead-line"
                    style={{ left: `${effectiveDuration > 0 ? (clampedPlayhead / effectiveDuration) * 100 : 0}%` }}
                  />
                  {track.keyframes.map((kf) => {
                    const selected = selectedKeyframe?.trackId === track.id && selectedKeyframe.keyframeId === kf.id;
                    const leftPercent = effectiveDuration > 0 ? Math.min(Math.max((kf.timeSeconds / effectiveDuration) * 100, 0), 100) : 0;
                    return (
                      <button
                        key={kf.id}
                        type="button"
                        className={`ek-timeline__marker${selected ? " ek-timeline__marker--selected" : ""}`}
                        style={{ left: `${leftPercent}%` }}
                        aria-label={t("reactWorkbench.timeline.keyframe.marker", {
                          node: nodeLabel,
                          property: propLabel,
                          time: kf.timeSeconds
                        })}
                        aria-pressed={selected}
                        onClick={() => handleSelectMarker(track.id, kf.id, kf.timeSeconds)}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {activeAction ? (
          <div className="ek-timeline__keyframe-editor">
            <span className="ek-timeline__keyframe-label">
              {(() => {
                const info = describeAction(activeAction);
                return `${info.targetLabel} · ${info.kindLabel}`;
              })()}
            </span>
            <label className="ek-timeline__inline-field">
              <span>{t("reactWorkbench.timeline.action.start")}</span>
              <InspectorNumberInput
                key={`${activeAction.id}:start`}
                aria-label={t("reactWorkbench.timeline.action.start")}
                value={activeAction.startTimeSeconds}
                min={0}
                step={0.1}
                onCommit={handleCommitActionStart}
              />
            </label>
            {activeAction.kind === "camera-transition" ? (
              <>
                <label className="ek-timeline__inline-field">
                  <span>{t("reactWorkbench.timeline.action.duration")}</span>
                  <InspectorNumberInput
                    key={`${activeAction.id}:duration`}
                    aria-label={t("reactWorkbench.timeline.action.duration")}
                    value={activeAction.durationSeconds}
                    min={0.1}
                    step={0.1}
                    onCommit={handleCommitActionDuration}
                  />
                </label>
                <label className="ek-timeline__inline-field">
                  <span>{t("reactWorkbench.timeline.action.easing")}</span>
                  <InspectorSelect
                    aria-label={t("reactWorkbench.timeline.action.easing")}
                    value={activeAction.easing}
                    i18n={i18n}
                    options={NODE_MOTION_EASINGS.map((easing) => ({
                      value: easing,
                      label: t(`inspector.option.motion.easing.${easing}.label`)
                    }))}
                    onCommit={handleCommitActionEasing}
                  />
                </label>
              </>
            ) : (
              <label className="ek-timeline__inline-field">
                <span>{t("reactWorkbench.timeline.action.duration")}</span>
                <InspectorNumberInput
                  key={`${activeAction.id}:duration`}
                  aria-label={t("reactWorkbench.timeline.action.duration")}
                  value={activeAction.durationSeconds ?? ""}
                  min={0.1}
                  step={0.1}
                  onCommit={handleCommitActionDuration}
                />
              </label>
            )}
            <button type="button" className="ek-workbench__command-button" onClick={() => handleRemoveAction(activeAction.id)}>
              {t("reactWorkbench.timeline.action.delete")}
            </button>
          </div>
        ) : null}

        {activeTrack && activeKeyframe ? (
          <div className="ek-timeline__keyframe-editor">
            <span className="ek-timeline__keyframe-label">
              {`${nodeDisplayName(activeTrack.nodeId)} · ${propertyLabel(activeTrack.property)}`}
            </span>
            <label className="ek-timeline__inline-field">
              <span>{t("reactWorkbench.timeline.keyframe.time")}</span>
              <InspectorNumberInput
                key={`${activeTrack.id}:${activeKeyframe.id}:time`}
                aria-label={t("reactWorkbench.timeline.keyframe.time")}
                value={activeKeyframe.timeSeconds}
                min={0}
                step={0.1}
                onCommit={handleCommitKeyframeTime}
              />
            </label>
            <label className="ek-timeline__inline-field">
              <span>{t("reactWorkbench.timeline.keyframe.easing")}</span>
              <InspectorSelect
                aria-label={t("reactWorkbench.timeline.keyframe.easing")}
                value={activeKeyframe.easing ?? "linear"}
                i18n={i18n}
                options={NODE_MOTION_EASINGS.map((easing) => ({
                  value: easing,
                  label: t(`inspector.option.motion.easing.${easing}.label`)
                }))}
                onCommit={(easing) => {
                  handleCommitKeyframeEasing(easing);
                  return true;
                }}
              />
            </label>
            {activeTrack.property === "color" ? (
              <label className="ek-timeline__inline-field">
                <span>{t("reactWorkbench.timeline.keyframe.color")}</span>
                <input
                  type="color"
                  aria-label={t("reactWorkbench.timeline.keyframe.color")}
                  value={typeof activeKeyframe.value === "string" ? activeKeyframe.value : "#ffffff"}
                  onChange={(event) => handleCommitKeyframeColor(event.currentTarget.value)}
                />
              </label>
            ) : activeTrack.property === "opacity" ? (
              <label className="ek-timeline__inline-field">
                <span>{t("reactWorkbench.timeline.keyframe.opacity")}</span>
                <InspectorNumberInput
                  key={`${activeTrack.id}:${activeKeyframe.id}:opacity`}
                  aria-label={t("reactWorkbench.timeline.keyframe.opacity")}
                  value={typeof activeKeyframe.value === "number" ? activeKeyframe.value : 1}
                  min={0}
                  max={1}
                  step={0.05}
                  onCommit={handleCommitKeyframeOpacity}
                />
              </label>
            ) : (
              ([0, 1, 2] as const).map((axisIndex) => (
                <label key={axisIndex} className="ek-timeline__inline-field">
                  <span>{["X", "Y", "Z"][axisIndex]}</span>
                  <InspectorNumberInput
                    key={`${activeTrack.id}:${activeKeyframe.id}:axis:${axisIndex}`}
                    aria-label={t(VECTOR_AXIS_KEYS[axisIndex])}
                    value={Array.isArray(activeKeyframe.value) ? activeKeyframe.value[axisIndex] : 0}
                    step={activeTrack.property === "rotation" ? 1 : 0.1}
                    onCommit={(raw) => handleCommitKeyframeAxis(axisIndex, raw)}
                  />
                </label>
              ))
            )}
            <button type="button" className="ek-workbench__command-button" onClick={handleDeleteKeyframe}>
              {t("reactWorkbench.timeline.keyframe.delete")}
            </button>
          </div>
        ) : null}

        {invalidKey ? (
          <p id={errorId} className="ek-timeline__error" role="alert">
            {t(invalidKey)}
          </p>
        ) : null}
      </div>
    </section>
  );
}
