import { useEffect, useId, useLayoutEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  addOrUpdateTimelineKeyframeAtTime,
  addTimelinePropertyTrack,
  createDefaultSceneTimeline,
  evaluateTimelineAtTime,
  formatTimelineEvaluatedValue,
  getAvailableTimelinePropertiesForNode,
  getSceneTimelines,
  getTimelineEffectiveDurationSeconds,
  getTimelineTrackNodeCandidates,
  NODE_MOTION_EASINGS,
  removeSceneTimeline,
  removeTimelineKeyframe,
  removeTimelineTrack,
  updateTimelineDuration,
  updateTimelineKeyframeColor,
  updateTimelineKeyframeEasing,
  updateTimelineKeyframeOpacity,
  updateTimelineKeyframeTime,
  updateTimelineKeyframeVectorAxis,
  type Editor,
  type EditorRuntime,
  type RuntimeTimelinePreviewState,
  type SceneSnapshot,
  type SceneTimeline,
  type TimelineKeyframeProperty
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
  const [draftNodeId, setDraftNodeId] = useState<string>("");
  const [draftProperty, setDraftProperty] = useState<TimelineKeyframeProperty>("position");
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

  const effectiveDuration = activeTimeline ? getTimelineEffectiveDurationSeconds(activeTimeline) : 5;
  const clampedPlayhead = Math.min(Math.max(playheadSeconds, 0), effectiveDuration);
  const evaluatedMap = useMemo(
    () => activeTimeline ? evaluateTimelineAtTime(activeTimeline, clampedPlayhead) : new Map(),
    [activeTimeline, clampedPlayhead]
  );

  const activeTrack = activeTimeline && selectedKeyframe
    ? activeTimeline.tracks.find((track) => track.id === selectedKeyframe.trackId) ?? null
    : null;
  const activeKeyframe = activeTrack && selectedKeyframe
    ? activeTrack.keyframes.find((kf) => kf.id === selectedKeyframe.keyframeId) ?? null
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
      setSelectedKeyframe({ trackId, keyframeId: added.keyframeId });
    }
  }

  function handleSelectMarker(trackId: string, keyframeId: string, timeSeconds: number) {
    setSelectedKeyframe({ trackId, keyframeId });
    handleScrub(timeSeconds);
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

        <div className="ek-timeline__tracks">
          {activeTimeline.tracks.length === 0 ? (
            <p className="ek-timeline__tracks-empty">{t("reactWorkbench.timeline.track.empty")}</p>
          ) : activeTimeline.tracks.map((track) => {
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
