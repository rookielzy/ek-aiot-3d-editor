import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent
} from "react";
import {
  ArrowClockwise,
  ArrowsOutCardinal,
  Camera,
  Check,
  CornersOut,
  DropHalf,
  FilmSlate,
  Palette,
  Pause,
  PencilSimple,
  Play,
  Plus,
  SlidersHorizontal,
  Sparkle,
  Stop,
  Trash,
  X
} from "@phosphor-icons/react";
import {
  addOrUpdateTimelineKeyframeAtTime,
  addTimelineCameraTransitionAction,
  addTimelineNodeMotionAction,
  addTimelinePropertyTrackWithDefaults,
  createDefaultSceneTimeline,
  evaluateTimelineAtTime,
  formatTimelineActionMotionRef,
  formatTimelineEvaluatedValue,
  getAvailableTimelinePropertiesForNode,
  getSceneTimelines,
  getSupportedTimelineProperties,
  getTimelineActionNodeMotionCandidates,
  getTimelineActions,
  getTimelineCameraViewCandidates,
  getTimelineEffectiveDurationSeconds,
  getTimelineRulerTicks,
  getTimelineTrackNodeCandidates,
  moveTimelineActionStartTime,
  moveTimelineKeyframeTime,
  NODE_MOTION_EASINGS,
  removeSceneTimeline,
  removeTimelineAction,
  removeTimelineKeyframe,
  removeTimelineTrack,
  resizeTimelineActionDuration,
  resolveNodeUvMaterialSlot,
  resolveTimelineActionNaturalDurationSeconds,
  resolveTimelineCameraActionView,
  resolveTimelineNodeMotionAction,
  snapTimelineTime,
  updateTimelineActionDuration,
  updateTimelineActionStartTime,
  updateTimelineCameraActionEasing,
  updateTimelineDuration,
  updateTimelineKeyframeColor,
  updateTimelineKeyframeEasing,
  updateTimelineKeyframeOpacity,
  updateTimelineKeyframeTime,
  updateTimelineKeyframeVectorAxis,
  updateTimelineName,
  updateTimelineTrigger,
  type Editor,
  type EditorRuntime,
  type RuntimeTimelinePreviewState,
  type SceneSnapshot,
  type SceneTimeline,
  type TimelineAction,
  type TimelineKeyframeProperty,
  type TimelinePropertyTrack,
  type TriggerableNodeMotion
} from "@ek-aiot/3d-editor-core";
import { InspectorNumberInput } from "./InspectorNumberInput";
import { InspectorSelect } from "./InspectorSelect";
import { Popover, PopoverContent, PopoverTrigger, getPortalTheme } from "./ui/Popover";
import type { InspectorI18n } from "./inspector-i18n";

export interface TimelinePanelProps {
  editor: Editor;
  snapshot: SceneSnapshot;
  runtime: EditorRuntime | null;
  i18n: InspectorI18n;
}

type PickerTab = "property" | "motion" | "camera";

type DragPreview =
  | { kind: "action-move"; actionId: string; startTimeSeconds: number }
  | { kind: "action-resize"; actionId: string; durationSeconds: number }
  | { kind: "keyframe-move"; trackId: string; keyframeId: string; timeSeconds: number };

const VECTOR_AXIS_KEYS = [
  "reactWorkbench.timeline.keyframe.axisX",
  "reactWorkbench.timeline.keyframe.axisY",
  "reactWorkbench.timeline.keyframe.axisZ"
] as const;

function PropertyIcon({ property, size = 13 }: { property: TimelineKeyframeProperty; size?: number }) {
  switch (property) {
    case "position":
      return <ArrowsOutCardinal size={size} aria-hidden="true" />;
    case "rotation":
      return <ArrowClockwise size={size} aria-hidden="true" />;
    case "scale":
      return <CornersOut size={size} aria-hidden="true" />;
    case "color":
      return <Palette size={size} aria-hidden="true" />;
    case "opacity":
      return <DropHalf size={size} aria-hidden="true" />;
  }
}

function formatTickSeconds(seconds: number): string {
  if (Number.isInteger(seconds)) return `${seconds}s`;
  return `${Number(seconds.toFixed(2))}s`;
}

function formatShortSeconds(seconds: number): string {
  return `${Number(seconds.toFixed(1))}s`;
}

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
  const [seededTrackId, setSeededTrackId] = useState<string | null>(null);

  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");

  const [addOpen, setAddOpen] = useState(false);
  const [pickerTab, setPickerTab] = useState<PickerTab>("property");
  const [pickerTheme, setPickerTheme] = useState<CSSProperties>({});
  const addTriggerRef = useRef<HTMLButtonElement | null>(null);

  const [draftNodeId, setDraftNodeId] = useState<string>("");
  const [draftProperty, setDraftProperty] = useState<TimelineKeyframeProperty>("position");
  const [dragPreview, setDragPreview] = useState<DragPreview | null>(null);
  const suppressClickRef = useRef(false);
  const cleanupActiveDragRef = useRef<(() => void) | null>(null);

  type TimelineMessageKey = Parameters<typeof t>[0];
  const [invalidKey, setInvalidKey] = useState<TimelineMessageKey | null>(null);

  useLayoutEffect(() => () => {
    cleanupActiveDragRef.current?.();
    cleanupActiveDragRef.current = null;
    runtime?.stopTimelinePreview?.();
  }, [runtime]);

  useEffect(() => {
    if (previewState && activeTimeline && previewState.timelineId === activeTimeline.id) {
      setPlayheadSeconds(previewState.timeSeconds);
    }
  }, [previewState, activeTimeline?.id]);

  const candidates = useMemo(() => getTimelineTrackNodeCandidates(snapshot), [snapshot]);
  const candidateLabels = useMemo(() => {
    const counts = new Map<string, number>();
    for (const candidate of candidates) {
      counts.set(candidate.name, (counts.get(candidate.name) ?? 0) + 1);
    }
    const seen = new Map<string, number>();
    const map = new Map<string, string>();
    for (const candidate of candidates) {
      if ((counts.get(candidate.name) ?? 0) > 1) {
        const idx = (seen.get(candidate.name) ?? 0) + 1;
        seen.set(candidate.name, idx);
        map.set(candidate.id, `${candidate.name} (${idx})`);
      } else {
        map.set(candidate.id, candidate.name);
      }
    }
    return map;
  }, [candidates]);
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

  const supportedProperties = useMemo(() => {
    if (!resolvedNodeId) return [];
    return getSupportedTimelineProperties(snapshot.nodes[resolvedNodeId]);
  }, [resolvedNodeId, snapshot]);

  const availableProperties = useMemo(() => {
    if (!activeTimeline || !resolvedNodeId) return [];
    return getAvailableTimelinePropertiesForNode(snapshot, activeTimeline, resolvedNodeId);
  }, [activeTimeline, resolvedNodeId, snapshot]);

  const resolvedProperty: TimelineKeyframeProperty | "" = availableProperties.includes(draftProperty)
    ? draftProperty
    : (availableProperties[0] ?? "");

  const motionCandidates = useMemo(() => getTimelineActionNodeMotionCandidates(snapshot), [snapshot]);
  const cameraCandidates = useMemo(() => getTimelineCameraViewCandidates(snapshot), [snapshot]);

  const effectiveDuration = activeTimeline ? getTimelineEffectiveDurationSeconds(activeTimeline, snapshot) : 5;
  const clampedPlayhead = Math.min(Math.max(playheadSeconds, 0), effectiveDuration);
  const rulerTicks = useMemo(() => getTimelineRulerTicks(effectiveDuration), [effectiveDuration]);
  const evaluatedMap = useMemo(
    () => activeTimeline ? evaluateTimelineAtTime(activeTimeline, clampedPlayhead) : new Map(),
    [activeTimeline, clampedPlayhead]
  );

  const actions = activeTimeline ? getTimelineActions(activeTimeline) : [];
  const totalItemsCount = (activeTimeline?.tracks.length ?? 0) + actions.length;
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
  const defaultPropertyEndTime = activeTimeline
    ? (clampedPlayhead > 0.05 ? Number(clampedPlayhead.toFixed(1)) : Number(Math.min(2, activeTimeline.durationSeconds).toFixed(1)))
    : 2;

  function saveTimelines(next: readonly SceneTimeline[]): boolean {
    const result = editor.dispatch({ type: "set-timelines", timelines: next });
    if (result.ok) {
      setInvalidKey(null);
    }
    return result.ok;
  }

  function openAddPicker(tab?: PickerTab) {
    if (tab) setPickerTab(tab);
    setPickerTheme(getPortalTheme(addTriggerRef.current));
    setAddOpen(true);
  }

  function handleAddOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setPickerTheme(getPortalTheme(addTriggerRef.current));
    }
    setAddOpen(nextOpen);
  }

  function handleCreateTimeline() {
    const latest = getSceneTimelines(editor.getSnapshot());
    const created = createDefaultSceneTimeline(latest);
    if (saveTimelines([...latest, created])) {
      setSelectedTimelineId(created.id);
      setSelectedKeyframe(null);
      setSelectedActionId(null);
      setSeededTrackId(null);
      setRenaming(false);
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
      setSeededTrackId(null);
      setRenaming(false);
      setPlayheadSeconds(0);
    }
  }

  function handleStartRename() {
    if (!activeTimeline) return;
    setRenameDraft(activeTimeline.name);
    setRenaming(true);
  }

  function handleCommitRename() {
    if (!activeTimeline) {
      setRenaming(false);
      return;
    }
    const trimmed = renameDraft.trim();
    if (trimmed.length === 0) {
      setInvalidKey("reactWorkbench.timeline.invalid.name");
      setRenaming(false);
      return;
    }
    if (trimmed !== activeTimeline.name) {
      const latest = getSceneTimelines(editor.getSnapshot());
      const next = updateTimelineName(latest, activeTimeline.id, trimmed);
      if (next) {
        saveTimelines(next);
      }
    }
    setRenaming(false);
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

  function handleAddPropertyTrack() {
    if (!activeTimeline || !resolvedNodeId || !resolvedProperty) return;
    const latestSnap = editor.getSnapshot();
    const latest = getSceneTimelines(latestSnap);
    const added = addTimelinePropertyTrackWithDefaults(
      latest,
      activeTimeline.id,
      latestSnap,
      resolvedNodeId,
      resolvedProperty,
      { runtime, endTimeSeconds: defaultPropertyEndTime }
    );
    if (!added) return;
    if (saveTimelines(added.timelines)) {
      setSelectedActionId(null);
      setSelectedKeyframe({ trackId: added.trackId, keyframeId: added.endKeyframeId });
      setSeededTrackId(added.trackId);
      setPlayheadSeconds(defaultPropertyEndTime);
      setAddOpen(false);
    }
  }

  function handleRemoveTrack(trackId: string) {
    if (!activeTimeline) return;
    const latest = getSceneTimelines(editor.getSnapshot());
    const next = removeTimelineTrack(latest, activeTimeline.id, trackId);
    if (saveTimelines(next)) {
      if (selectedKeyframe?.trackId === trackId) setSelectedKeyframe(null);
      if (seededTrackId === trackId) setSeededTrackId(null);
    }
  }

  function handleAddKeyframe(trackId: string, explicitTimeSeconds?: number) {
    if (!activeTimeline) return;
    const timeSeconds = explicitTimeSeconds ?? clampedPlayhead;
    const latestSnap = editor.getSnapshot();
    const latest = getSceneTimelines(latestSnap);
    const added = addOrUpdateTimelineKeyframeAtTime(
      latest,
      activeTimeline.id,
      trackId,
      timeSeconds,
      latestSnap,
      runtime
    );
    if (!added) return;
    if (saveTimelines(added.timelines)) {
      setSelectedActionId(null);
      setSeededTrackId(null);
      setSelectedKeyframe({ trackId, keyframeId: added.keyframeId });
      setPlayheadSeconds(timeSeconds);
    }
  }

  function handleLaneDoubleClick(track: TimelinePropertyTrack, event: ReactMouseEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest(".ek-timeline__marker")) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1);
    const snapped = snapTimelineTime(ratio * effectiveDuration, effectiveDuration, 0.1);
    handleAddKeyframe(track.id, snapped);
  }

  function handleSelectMarker(trackId: string, keyframeId: string, timeSeconds: number) {
    setSelectedActionId(null);
    if (seededTrackId !== trackId) setSeededTrackId(null);
    setSelectedKeyframe({ trackId, keyframeId });
    handleScrub(timeSeconds);
  }

  function handleAddMotionCandidate(candidateKey: string) {
    if (!activeTimeline) return;
    const candidate = motionCandidates.find((entry) => entry.key === candidateKey);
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
      setSeededTrackId(null);
      setSelectedActionId(added.actionId);
      setAddOpen(false);
    }
  }

  function handleAddCameraCandidate(cameraViewId: string) {
    if (!activeTimeline) return;
    const latestSnap = editor.getSnapshot();
    const latest = getSceneTimelines(latestSnap);
    const added = addTimelineCameraTransitionAction(
      latest,
      activeTimeline.id,
      latestSnap,
      cameraViewId,
      clampedPlayhead
    );
    if (!added) return;
    if (saveTimelines(added.timelines)) {
      setSelectedKeyframe(null);
      setSeededTrackId(null);
      setSelectedActionId(added.actionId);
      setAddOpen(false);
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
    setSeededTrackId(null);
    setSelectedActionId(action.id);
    handleScrub(action.startTimeSeconds);
  }

  function startActionMoveDrag(action: TimelineAction, event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || !activeTimeline) return;
    if ((event.target as HTMLElement).closest(".ek-timeline__action-resize")) return;
    const lane = event.currentTarget.closest(".ek-timeline__lane");
    const laneWidth = lane?.getBoundingClientRect().width ?? 0;
    if (laneWidth <= 0) return;

    const startClientX = event.clientX;
    const initialStart = action.startTimeSeconds;
    let latestStart = initialStart;
    let moved = false;

    const handleMove = (moveEvent: PointerEvent) => {
      const deltaPx = moveEvent.clientX - startClientX;
      if (!moved && Math.abs(deltaPx) <= 3) return;
      moved = true;
      const deltaSeconds = (deltaPx / laneWidth) * effectiveDuration;
      latestStart = snapTimelineTime(initialStart + deltaSeconds, effectiveDuration, 0.1);
      setDragPreview({ kind: "action-move", actionId: action.id, startTimeSeconds: latestStart });
    };

    const cleanup = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      cleanupActiveDragRef.current = null;
    };

    const handleUp = () => {
      cleanup();
      setDragPreview(null);
      if (moved) {
        suppressClickRef.current = true;
        window.setTimeout(() => { suppressClickRef.current = false; }, 0);
        const latestSnap = editor.getSnapshot();
        const latest = getSceneTimelines(latestSnap);
        const next = moveTimelineActionStartTime(latest, activeTimeline.id, action.id, latestStart, latestSnap);
        if (next && saveTimelines(next)) {
          setSelectedKeyframe(null);
          setSelectedActionId(action.id);
          setPlayheadSeconds(latestStart);
        }
      }
    };

    cleanupActiveDragRef.current?.();
    cleanupActiveDragRef.current = cleanup;
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
  }

  function startActionResizeDrag(action: TimelineAction, event: ReactPointerEvent<HTMLSpanElement>) {
    if (event.button !== 0 || !activeTimeline) return;
    event.stopPropagation();
    const lane = event.currentTarget.closest(".ek-timeline__lane");
    const laneWidth = lane?.getBoundingClientRect().width ?? 0;
    if (laneWidth <= 0) return;

    const startClientX = event.clientX;
    const natural = action.durationSeconds ?? resolveTimelineActionNaturalDurationSeconds(action, snapshot) ?? Math.max(0.5, effectiveDuration - action.startTimeSeconds);
    const initialDuration = Math.max(0.1, natural);
    let latestDuration = initialDuration;
    let moved = false;

    const handleMove = (moveEvent: PointerEvent) => {
      const deltaPx = moveEvent.clientX - startClientX;
      if (!moved && Math.abs(deltaPx) <= 3) return;
      moved = true;
      const deltaSeconds = (deltaPx / laneWidth) * effectiveDuration;
      latestDuration = Math.max(0.1, snapTimelineTime(initialDuration + deltaSeconds, Math.max(effectiveDuration * 2, initialDuration + 10), 0.1));
      setDragPreview({ kind: "action-resize", actionId: action.id, durationSeconds: latestDuration });
    };

    const cleanup = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      cleanupActiveDragRef.current = null;
    };

    const handleUp = () => {
      cleanup();
      setDragPreview(null);
      if (moved) {
        suppressClickRef.current = true;
        window.setTimeout(() => { suppressClickRef.current = false; }, 0);
        const latest = getSceneTimelines(editor.getSnapshot());
        const next = resizeTimelineActionDuration(latest, activeTimeline.id, action.id, latestDuration);
        if (next && saveTimelines(next)) {
          setSelectedKeyframe(null);
          setSelectedActionId(action.id);
        }
      }
    };

    cleanupActiveDragRef.current?.();
    cleanupActiveDragRef.current = cleanup;
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
  }

  function startKeyframeDrag(trackId: string, keyframeId: string, initialTime: number, event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || !activeTimeline) return;
    const lane = event.currentTarget.closest(".ek-timeline__lane");
    const laneWidth = lane?.getBoundingClientRect().width ?? 0;
    if (laneWidth <= 0) return;

    const startClientX = event.clientX;
    let latestTime = initialTime;
    let moved = false;

    const handleMove = (moveEvent: PointerEvent) => {
      const deltaPx = moveEvent.clientX - startClientX;
      if (!moved && Math.abs(deltaPx) <= 3) return;
      moved = true;
      const deltaSeconds = (deltaPx / laneWidth) * effectiveDuration;
      latestTime = snapTimelineTime(initialTime + deltaSeconds, effectiveDuration, 0.1);
      setDragPreview({ kind: "keyframe-move", trackId, keyframeId, timeSeconds: latestTime });
    };

    const cleanup = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      cleanupActiveDragRef.current = null;
    };

    const handleUp = () => {
      cleanup();
      setDragPreview(null);
      if (moved) {
        suppressClickRef.current = true;
        window.setTimeout(() => { suppressClickRef.current = false; }, 0);
        const latest = getSceneTimelines(editor.getSnapshot());
        const next = moveTimelineKeyframeTime(latest, activeTimeline.id, trackId, keyframeId, latestTime);
        if (!next) {
          setInvalidKey("reactWorkbench.timeline.invalid.time");
          return;
        }
        if (saveTimelines(next)) {
          setSelectedActionId(null);
          setSelectedKeyframe({ trackId, keyframeId });
          setPlayheadSeconds(latestTime);
        }
      }
    };

    cleanupActiveDragRef.current?.();
    cleanupActiveDragRef.current = cleanup;
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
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
    setSeededTrackId(null);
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
    setSeededTrackId(null);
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
    setSeededTrackId(null);
    return saveTimelines(next);
  }

  function handleDeleteKeyframe() {
    if (!activeTimeline || !activeTrack || !activeKeyframe) return;
    const latest = getSceneTimelines(editor.getSnapshot());
    const next = removeTimelineKeyframe(latest, activeTimeline.id, activeTrack.id, activeKeyframe.id);
    if (saveTimelines(next)) {
      setSelectedKeyframe(null);
      setSeededTrackId(null);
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

  function getDisplayedActionTiming(action: TimelineAction): { start: number; span: number | null } {
    const start = dragPreview?.kind === "action-move" && dragPreview.actionId === action.id
      ? dragPreview.startTimeSeconds
      : action.startTimeSeconds;
    const span = dragPreview?.kind === "action-resize" && dragPreview.actionId === action.id
      ? dragPreview.durationSeconds
      : (action.durationSeconds ?? resolveTimelineActionNaturalDurationSeconds(action, snapshot));
    return { start, span };
  }

  function formatActionSpan(action: TimelineAction): string {
    const { start, span } = getDisplayedActionTiming(action);
    if (span !== null) {
      return `${formatShortSeconds(start)}–${formatShortSeconds(start + span)}`;
    }
    return `${formatShortSeconds(start)} · ${t("reactWorkbench.timeline.action.continuous")}`;
  }

  function actionBarStyle(action: TimelineAction): { style: CSSProperties; continuous: boolean } {
    const duration = Math.max(effectiveDuration, 1e-6);
    const { start, span } = getDisplayedActionTiming(action);
    const leftPercent = Math.min(Math.max((start / duration) * 100, 0), 100);
    const endTime = span !== null ? Math.min(start + span, duration) : duration;
    const widthPercent = Math.max(((endTime - start) / duration) * 100, 4);
    return {
      style: {
        left: `${leftPercent}%`,
        width: `${Math.min(widthPercent, 100 - leftPercent)}%`
      },
      continuous: span === null
    };
  }

  function getDisplayedKeyframeTime(trackId: string, keyframeId: string, timeSeconds: number): number {
    if (dragPreview?.kind === "keyframe-move" && dragPreview.trackId === trackId && dragPreview.keyframeId === keyframeId) {
      return dragPreview.timeSeconds;
    }
    return timeSeconds;
  }

  function getTrackSpanStyle(track: TimelinePropertyTrack): CSSProperties | null {
    if (track.keyframes.length < 2 || effectiveDuration <= 0) return null;
    const points = track.keyframes
      .map((kf) => ({
        time: getDisplayedKeyframeTime(track.id, kf.id, kf.timeSeconds),
        value: kf.value
      }))
      .sort((a, b) => a.time - b.time);
    const firstTime = points[0]!.time;
    const lastTime = points[points.length - 1]!.time;
    const left = Math.min(Math.max((firstTime / effectiveDuration) * 100, 0), 100);
    const right = Math.min(Math.max((lastTime / effectiveDuration) * 100, 0), 100);
    const width = Math.max(right - left, 0.5);
    const style: CSSProperties = { left: `${left}%`, width: `${width}%` };
    if (track.property === "color") {
      const range = Math.max(lastTime - firstTime, 1e-6);
      const stops = points.map((pt) => `${String(pt.value)} ${(((pt.time - firstTime) / range) * 100).toFixed(1)}%`);
      style.background = `linear-gradient(90deg, ${stops.join(", ")})`;
    }
    return style;
  }

  if (!activeTimeline) {
    return (
      <section className="ek-workbench__timeline-dock" aria-label={t("reactWorkbench.timeline.panel.label")}>
        <div className="ek-timeline-empty-card">
          <div className="ek-timeline-empty-card__icon" aria-hidden="true">
            <FilmSlate size={20} weight="duotone" />
          </div>
          <div className="ek-timeline-empty-card__copy">
            <strong>{t("reactWorkbench.timeline.emptyTitle")}</strong>
            <p>{t("reactWorkbench.timeline.empty")}</p>
          </div>
          <button
            type="button"
            className="ek-timeline__primary-btn"
            onClick={handleCreateTimeline}
          >
            <Plus size={14} weight="bold" aria-hidden="true" />
            <span>{t("reactWorkbench.timeline.create")}</span>
          </button>
        </div>
      </section>
    );
  }

  const triggerMode = activeTimeline.trigger?.kind ?? "none";
  const triggerTargetNodeId = activeTimeline.trigger?.kind === "click"
    ? (activeTimeline.trigger.targetNodeId ?? candidates[0]?.id ?? "")
    : "";
  const playheadPercent = effectiveDuration > 0 ? (clampedPlayhead / effectiveDuration) * 100 : 0;

  return (
    <section className="ek-workbench__timeline-dock" aria-label={t("reactWorkbench.timeline.panel.label")}>
      <div className="ek-timeline">
        <div className="ek-timeline__topbar">
          <div className="ek-timeline__identity">
            {renaming ? (
              <input
                type="text"
                className="ek-timeline__rename-input"
                aria-label={t("reactWorkbench.timeline.rename")}
                placeholder={t("reactWorkbench.timeline.namePlaceholder")}
                value={renameDraft}
                autoFocus
                onChange={(event) => setRenameDraft(event.currentTarget.value)}
                onBlur={handleCommitRename}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    handleCommitRename();
                  } else if (event.key === "Escape") {
                    event.preventDefault();
                    setRenaming(false);
                  }
                }}
              />
            ) : timelines.length > 1 ? (
              <>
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
                    setSeededTrackId(null);
                    setPlayheadSeconds(0);
                    return true;
                  }}
                />
                <button
                  type="button"
                  className="ek-timeline__icon-btn"
                  aria-label={t("reactWorkbench.timeline.rename")}
                  title={t("reactWorkbench.timeline.rename")}
                  onClick={handleStartRename}
                >
                  <PencilSimple size={14} aria-hidden="true" />
                </button>
              </>
            ) : (
              <button
                type="button"
                className="ek-timeline__title-btn"
                aria-label={t("reactWorkbench.timeline.rename")}
                title={t("reactWorkbench.timeline.rename")}
                onClick={handleStartRename}
              >
                <span className="ek-timeline__title">{activeTimeline.name}</span>
                <PencilSimple size={12} className="ek-timeline__title-edit-icon" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              className="ek-timeline__icon-btn"
              aria-label={t("reactWorkbench.timeline.new")}
              title={t("reactWorkbench.timeline.new")}
              onClick={handleCreateTimeline}
            >
              <Plus size={14} weight="bold" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="ek-timeline__icon-btn ek-timeline__icon-btn--danger"
              aria-label={t("reactWorkbench.timeline.delete")}
              title={t("reactWorkbench.timeline.delete")}
              onClick={handleDeleteTimeline}
            >
              <Trash size={14} aria-hidden="true" />
            </button>
          </div>

          <div className="ek-timeline__transport">
            <button
              type="button"
              className="ek-timeline__play-btn"
              onClick={handlePlayPause}
              disabled={!runtime}
            >
              {isPlaying ? <Pause size={13} weight="fill" aria-hidden="true" /> : <Play size={13} weight="fill" aria-hidden="true" />}
              <span>{t(isPlaying ? "reactWorkbench.timeline.pause" : "reactWorkbench.timeline.play")}</span>
            </button>
            <button
              type="button"
              className={`ek-timeline__stop-btn${isPreviewActive ? " ek-timeline__stop-btn--active" : ""}`}
              onClick={handleStopPreview}
              disabled={!isPreviewActive}
            >
              <Stop size={12} weight="fill" aria-hidden="true" />
              <span>{t("reactWorkbench.timeline.stopPreview")}</span>
            </button>
            {isPreviewActive ? (
              <span className="ek-timeline__preview-badge">
                <span className="ek-timeline__preview-dot" aria-hidden="true" />
                {t("reactWorkbench.timeline.previewing")}
              </span>
            ) : null}
            <span className="ek-timeline__time-pill">
              {`${clampedPlayhead.toFixed(2)}s / ${effectiveDuration.toFixed(1)}s`}
            </span>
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

          <div className="ek-timeline__right-controls">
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

            <Popover open={addOpen} onOpenChange={handleAddOpenChange}>
              <PopoverTrigger asChild>
                <button
                  ref={addTriggerRef}
                  type="button"
                  className="ek-timeline__add-btn"
                  aria-expanded={addOpen}
                >
                  <Plus size={13} weight="bold" aria-hidden="true" />
                  <span>{t("reactWorkbench.timeline.add.button")}</span>
                </button>
              </PopoverTrigger>
              <PopoverContent
                side="top"
                align="end"
                sideOffset={8}
                collisionPadding={12}
                style={pickerTheme}
                className="ek-timeline-picker"
              >
                <header className="ek-timeline-picker__header">
                  <div>
                    <h3>{t("reactWorkbench.timeline.add.title")}</h3>
                    <p>{t("reactWorkbench.timeline.add.subtitle")}</p>
                  </div>
                  <button
                    type="button"
                    className="ek-timeline__icon-btn"
                    aria-label={t("reactWorkbench.timeline.add.close")}
                    onClick={() => setAddOpen(false)}
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </header>

                <div className="ek-timeline-picker__tabs" role="tablist" aria-label={t("reactWorkbench.timeline.add.title")}>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={pickerTab === "property"}
                    className="ek-timeline-picker__tab"
                    onClick={() => setPickerTab("property")}
                  >
                    <SlidersHorizontal size={13} aria-hidden="true" />
                    <span>{t("reactWorkbench.timeline.add.tab.property")}</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={pickerTab === "motion"}
                    className="ek-timeline-picker__tab"
                    onClick={() => setPickerTab("motion")}
                  >
                    <Sparkle size={13} aria-hidden="true" />
                    <span>{t("reactWorkbench.timeline.add.tab.motion")}</span>
                    {motionCandidates.length > 0 ? <span className="ek-timeline-picker__count">{motionCandidates.length}</span> : null}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={pickerTab === "camera"}
                    className="ek-timeline-picker__tab"
                    onClick={() => setPickerTab("camera")}
                  >
                    <Camera size={13} aria-hidden="true" />
                    <span>{t("reactWorkbench.timeline.add.tab.camera")}</span>
                    {cameraCandidates.length > 0 ? <span className="ek-timeline-picker__count">{cameraCandidates.length}</span> : null}
                  </button>
                </div>

                <div className="ek-timeline-picker__content">
                  {pickerTab === "property" ? (
                    candidates.length === 0 ? (
                      <p className="ek-timeline-picker__empty">{t("reactWorkbench.timeline.add.noNodes")}</p>
                    ) : (
                      <div className="ek-timeline-picker__property-form">
                        <div className="ek-timeline-picker__section">
                          <span className="ek-timeline-picker__section-label">{t("reactWorkbench.timeline.track.node")}</span>
                          <div className="ek-timeline-picker__chips" role="group" aria-label={t("reactWorkbench.timeline.track.node")}>
                            {candidates.map((candidate) => {
                              const selected = candidate.id === resolvedNodeId;
                              return (
                                <button
                                  key={candidate.id}
                                  type="button"
                                  className="ek-timeline-picker__chip"
                                  aria-pressed={selected}
                                  onClick={() => setDraftNodeId(candidate.id)}
                                >
                                  {selected ? <Check size={12} weight="bold" aria-hidden="true" /> : null}
                                  <span>{candidateLabels.get(candidate.id) ?? candidate.name}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="ek-timeline-picker__section">
                          <span className="ek-timeline-picker__section-label">{t("reactWorkbench.timeline.track.property")}</span>
                          {availableProperties.length === 0 ? (
                            <p className="ek-timeline-picker__empty">{t("reactWorkbench.timeline.add.noAvailableProps")}</p>
                          ) : (
                            <div className="ek-timeline-picker__chips" role="group" aria-label={t("reactWorkbench.timeline.track.property")}>
                              {supportedProperties.map((property) => {
                                const used = !availableProperties.includes(property);
                                const selected = !used && property === resolvedProperty;
                                return (
                                  <button
                                    key={property}
                                    type="button"
                                    className="ek-timeline-picker__chip"
                                    disabled={used}
                                    aria-pressed={selected}
                                    onClick={() => setDraftProperty(property)}
                                  >
                                    <PropertyIcon property={property} size={13} />
                                    <span>{propertyLabel(property)}</span>
                                    {used ? <span className="ek-timeline-picker__added-tag">{t("reactWorkbench.timeline.add.propertyAdded")}</span> : null}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {availableProperties.length > 0 ? (
                          <>
                            <p className="ek-timeline-picker__hint">
                              {t("reactWorkbench.timeline.add.propertyHint", { endTime: defaultPropertyEndTime })}
                            </p>
                            <button
                              type="button"
                              className="ek-timeline__primary-btn ek-timeline-picker__submit"
                              disabled={!resolvedNodeId || !resolvedProperty}
                              onClick={handleAddPropertyTrack}
                            >
                              <Plus size={13} weight="bold" aria-hidden="true" />
                              <span>{t("reactWorkbench.timeline.add.propertyConfirm")}</span>
                            </button>
                          </>
                        ) : null}
                      </div>
                    )
                  ) : pickerTab === "motion" ? (
                    <div className="ek-timeline-picker__list-wrap">
                      {motionCandidates.length === 0 ? (
                        <p className="ek-timeline-picker__empty">{t("reactWorkbench.timeline.add.noMotions")}</p>
                      ) : (
                        <>
                          <span className="ek-timeline-picker__insert-note">
                            {t("reactWorkbench.timeline.add.insertAt", { time: Number(clampedPlayhead.toFixed(1)) })}
                          </span>
                          <div className="ek-timeline-picker__list">
                            {motionCandidates.map((candidate) => {
                              const kindLabel = formatMotionKindLabel(candidate.nodeId, candidate.motion);
                              return (
                                <button
                                  key={candidate.key}
                                  type="button"
                                  className="ek-timeline-picker__item"
                                  onClick={() => handleAddMotionCandidate(candidate.key)}
                                >
                                  <span className="ek-timeline-picker__item-icon ek-timeline-picker__item-icon--motion" aria-hidden="true">
                                    <Sparkle size={14} weight="fill" />
                                  </span>
                                  <span className="ek-timeline-picker__item-text">
                                    <strong>{candidate.nodeName}</strong>
                                    <span>{kindLabel}</span>
                                  </span>
                                  <span className="ek-timeline-picker__item-cta">{t("reactWorkbench.timeline.add.clickToAdd")}</span>
                                </button>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="ek-timeline-picker__list-wrap">
                      {cameraCandidates.length === 0 ? (
                        <p className="ek-timeline-picker__empty">{t("reactWorkbench.timeline.add.noCameras")}</p>
                      ) : (
                        <>
                          <span className="ek-timeline-picker__insert-note">
                            {t("reactWorkbench.timeline.add.insertAt", { time: Number(clampedPlayhead.toFixed(1)) })}
                          </span>
                          <div className="ek-timeline-picker__list">
                            {cameraCandidates.map((view) => (
                              <button
                                key={view.id}
                                type="button"
                                className="ek-timeline-picker__item"
                                onClick={() => handleAddCameraCandidate(view.id)}
                              >
                                <span className="ek-timeline-picker__item-icon ek-timeline-picker__item-icon--camera" aria-hidden="true">
                                  <Camera size={14} weight="fill" />
                                </span>
                                <span className="ek-timeline-picker__item-text">
                                  <strong>{view.name}</strong>
                                  <span>{t("reactWorkbench.timeline.action.cameraKind")}</span>
                                </span>
                                <span className="ek-timeline-picker__item-cta">{t("reactWorkbench.timeline.add.clickToAdd")}</span>
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </div>

        {totalItemsCount === 0 ? (
          <div className="ek-timeline-starter">
            <span className="ek-timeline-starter__heading">{t("reactWorkbench.timeline.starter.title")}</span>
            <div className="ek-timeline-starter__grid">
              <button
                type="button"
                className="ek-timeline-starter__card"
                onClick={() => openAddPicker("property")}
              >
                <span className="ek-timeline-starter__badge ek-timeline-starter__badge--property" aria-hidden="true">
                  <SlidersHorizontal size={16} />
                </span>
                <span className="ek-timeline-starter__copy">
                  <strong>{t("reactWorkbench.timeline.add.tab.property")}</strong>
                  <span>{t("reactWorkbench.timeline.starter.propertyDesc")}</span>
                </span>
                <span className="ek-timeline-starter__status">
                  {candidates.length > 0
                    ? t("reactWorkbench.timeline.starter.countAvailable", { count: candidates.length })
                    : t("reactWorkbench.timeline.starter.needNode")}
                </span>
              </button>

              <button
                type="button"
                className="ek-timeline-starter__card"
                data-empty-source={motionCandidates.length === 0 ? "true" : undefined}
                onClick={() => openAddPicker("motion")}
              >
                <span className="ek-timeline-starter__badge ek-timeline-starter__badge--motion" aria-hidden="true">
                  <Sparkle size={16} weight="fill" />
                </span>
                <span className="ek-timeline-starter__copy">
                  <strong>{t("reactWorkbench.timeline.add.tab.motion")}</strong>
                  <span>{t("reactWorkbench.timeline.starter.motionDesc")}</span>
                </span>
                <span className="ek-timeline-starter__status">
                  {motionCandidates.length > 0
                    ? t("reactWorkbench.timeline.starter.countAvailable", { count: motionCandidates.length })
                    : t("reactWorkbench.timeline.starter.needMotion")}
                </span>
              </button>

              <button
                type="button"
                className="ek-timeline-starter__card"
                data-empty-source={cameraCandidates.length === 0 ? "true" : undefined}
                onClick={() => openAddPicker("camera")}
              >
                <span className="ek-timeline-starter__badge ek-timeline-starter__badge--camera" aria-hidden="true">
                  <Camera size={16} weight="fill" />
                </span>
                <span className="ek-timeline-starter__copy">
                  <strong>{t("reactWorkbench.timeline.add.tab.camera")}</strong>
                  <span>{t("reactWorkbench.timeline.starter.cameraDesc")}</span>
                </span>
                <span className="ek-timeline-starter__status">
                  {cameraCandidates.length > 0
                    ? t("reactWorkbench.timeline.starter.countAvailable", { count: cameraCandidates.length })
                    : t("reactWorkbench.timeline.starter.needCamera")}
                </span>
              </button>
            </div>
          </div>
        ) : (
          <div className="ek-timeline__canvas">
            <div className="ek-timeline__ruler-row">
              <div className="ek-timeline__ruler-sidebar">
                <span>{t("reactWorkbench.timeline.itemsHeader", { count: totalItemsCount })}</span>
              </div>
              <div className="ek-timeline__ruler">
                {rulerTicks.map((tick) => {
                  const left = effectiveDuration > 0 ? (tick / effectiveDuration) * 100 : 0;
                  return (
                    <span
                      key={tick}
                      className="ek-timeline__tick"
                      style={{ left: `${left}%` }}
                      data-edge={left <= 1 ? "start" : left >= 99 ? "end" : undefined}
                    >
                      <span className="ek-timeline__tick-label">{formatTickSeconds(tick)}</span>
                    </span>
                  );
                })}
                <span className="ek-timeline__playhead-cap" style={{ left: `${playheadPercent}%` }} aria-hidden="true" />
                <input
                  type="range"
                  className="ek-timeline__ruler-input"
                  aria-label={t("reactWorkbench.timeline.playhead.label")}
                  aria-valuetext={`${clampedPlayhead.toFixed(2)}s / ${effectiveDuration.toFixed(2)}s`}
                  min={0}
                  max={effectiveDuration}
                  step={0.05}
                  value={clampedPlayhead}
                  onChange={(event) => handleScrub(Number(event.currentTarget.value))}
                />
              </div>
            </div>

            <div className="ek-timeline__rows">
              {actions.map((action) => {
                const info = describeAction(action);
                const selected = selectedActionId === action.id;
                const { style: barStyle, continuous } = actionBarStyle(action);
                const isCamera = action.kind === "camera-transition";
                return (
                  <div
                    key={action.id}
                    className="ek-timeline__row"
                    data-selected={selected || undefined}
                    data-missing={info.missing || undefined}
                  >
                    <div className="ek-timeline__row-info">
                      <span className={`ek-timeline__row-badge ${isCamera ? "ek-timeline__row-badge--camera" : "ek-timeline__row-badge--motion"}`} aria-hidden="true">
                        {isCamera ? <Camera size={13} weight="fill" /> : <Sparkle size={13} weight="fill" />}
                      </span>
                      <div className="ek-timeline__row-text">
                        <span className="ek-timeline__row-title">{info.targetLabel}</span>
                        <span className="ek-timeline__row-sub">{info.kindLabel} · {formatActionSpan(action)}</span>
                      </div>
                      <div className="ek-timeline__row-actions">
                        <button
                          type="button"
                          className="ek-timeline__icon-btn ek-timeline__icon-btn--danger"
                          aria-label={`${t("reactWorkbench.timeline.action.remove")} ${info.targetLabel} ${info.kindLabel}`}
                          title={t("reactWorkbench.timeline.action.remove")}
                          onClick={() => handleRemoveAction(action.id)}
                        >
                          <X size={13} aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <div className="ek-timeline__lane">
                      {rulerTicks.map((tick) => (
                        <span
                          key={tick}
                          className="ek-timeline__gridline"
                          style={{ left: `${effectiveDuration > 0 ? (tick / effectiveDuration) * 100 : 0}%` }}
                          aria-hidden="true"
                        />
                      ))}
                      <span className="ek-timeline__playhead-line" style={{ left: `${playheadPercent}%` }} aria-hidden="true" />
                      <button
                        type="button"
                        className={`ek-timeline__action-bar${isCamera ? " ek-timeline__action-bar--camera" : ""}${continuous ? " ek-timeline__action-bar--continuous" : ""}${selected ? " ek-timeline__action-bar--selected" : ""}`}
                        style={barStyle}
                        aria-label={t("reactWorkbench.timeline.action.bar", {
                          label: `${info.targetLabel} ${info.kindLabel}`,
                          time: action.startTimeSeconds
                        })}
                        aria-pressed={selected}
                        onPointerDown={(event) => startActionMoveDrag(action, event)}
                        onClick={() => {
                          if (suppressClickRef.current) return;
                          handleSelectAction(action);
                        }}
                      >
                        <span className="ek-timeline__action-bar-label">{info.kindLabel}</span>
                        <span
                          className="ek-timeline__action-resize"
                          role="presentation"
                          title={t("reactWorkbench.timeline.action.resizeHandle", { label: info.kindLabel })}
                          onPointerDown={(event) => startActionResizeDrag(action, event)}
                        />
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
                const isTrackSelected = selectedKeyframe?.trackId === track.id;
                const spanStyle = getTrackSpanStyle(track);
                return (
                  <div
                    key={track.id}
                    className="ek-timeline__row"
                    data-selected={isTrackSelected || undefined}
                    data-missing={isMissingNode || undefined}
                  >
                    <div className="ek-timeline__row-info">
                      <span className="ek-timeline__row-badge ek-timeline__row-badge--property" aria-hidden="true">
                        <PropertyIcon property={track.property} size={13} />
                      </span>
                      <div className="ek-timeline__row-text">
                        <span className="ek-timeline__row-title">
                          {nodeLabel}
                          <span className="ek-timeline__row-prop-chip">{propLabel}</span>
                        </span>
                        <span className="ek-timeline__row-sub">
                          {track.property === "color" && evaluated?.property === "color" ? (
                            <span className="ek-timeline__color-dot" style={{ backgroundColor: evaluated.value }} aria-hidden="true" />
                          ) : null}
                          {formatTimelineEvaluatedValue(evaluated)}
                        </span>
                      </div>
                      <div className="ek-timeline__row-actions">
                        <button
                          type="button"
                          className="ek-timeline__icon-btn"
                          aria-label={`${t("reactWorkbench.timeline.keyframe.add")} ${nodeLabel} ${propLabel}`}
                          title={t("reactWorkbench.timeline.track.addPointAt", { time: Number(clampedPlayhead.toFixed(1)) })}
                          onClick={() => handleAddKeyframe(track.id)}
                        >
                          <Plus size={13} weight="bold" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="ek-timeline__icon-btn ek-timeline__icon-btn--danger"
                          aria-label={`${t("reactWorkbench.timeline.track.remove")} ${nodeLabel} ${propLabel}`}
                          title={t("reactWorkbench.timeline.track.remove")}
                          onClick={() => handleRemoveTrack(track.id)}
                        >
                          <X size={13} aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <div
                      className="ek-timeline__lane ek-timeline__lane--property"
                      onDoubleClick={(event) => handleLaneDoubleClick(track, event)}
                    >
                      {rulerTicks.map((tick) => (
                        <span
                          key={tick}
                          className="ek-timeline__gridline"
                          style={{ left: `${effectiveDuration > 0 ? (tick / effectiveDuration) * 100 : 0}%` }}
                          aria-hidden="true"
                        />
                      ))}
                      <span className="ek-timeline__playhead-line" style={{ left: `${playheadPercent}%` }} aria-hidden="true" />
                      {spanStyle ? (
                        <span
                          className={`ek-timeline__track-span${track.property === "color" ? " ek-timeline__track-span--color" : ""}`}
                          style={spanStyle}
                          aria-hidden="true"
                        />
                      ) : null}
                      {track.keyframes.map((kf) => {
                        const selected = selectedKeyframe?.trackId === track.id && selectedKeyframe.keyframeId === kf.id;
                        const displayedTime = getDisplayedKeyframeTime(track.id, kf.id, kf.timeSeconds);
                        const leftPercent = effectiveDuration > 0 ? Math.min(Math.max((displayedTime / effectiveDuration) * 100, 0), 100) : 0;
                        const diamondStyle: CSSProperties | undefined = track.property === "color" && typeof kf.value === "string"
                          ? { backgroundColor: kf.value }
                          : undefined;
                        return (
                          <button
                            key={kf.id}
                            type="button"
                            className={`ek-timeline__marker${selected ? " ek-timeline__marker--selected" : ""}`}
                            style={{ left: `${leftPercent}%` }}
                            title={`${nodeLabel} ${propLabel} · ${formatShortSeconds(displayedTime)}`}
                            aria-label={t("reactWorkbench.timeline.keyframe.marker", {
                              node: nodeLabel,
                              property: propLabel,
                              time: kf.timeSeconds
                            })}
                            aria-pressed={selected}
                            onPointerDown={(event) => startKeyframeDrag(track.id, kf.id, kf.timeSeconds, event)}
                            onClick={() => {
                              if (suppressClickRef.current) return;
                              handleSelectMarker(track.id, kf.id, kf.timeSeconds);
                            }}
                          >
                            <span className="ek-timeline__marker-diamond" style={diamondStyle} aria-hidden="true" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeAction ? (
          <div className="ek-timeline__inspector">
            <span className="ek-timeline__inspector-badge">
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
                  placeholder={t("reactWorkbench.timeline.action.durationAuto")}
                  value={activeAction.durationSeconds ?? ""}
                  min={0.1}
                  step={0.1}
                  onCommit={handleCommitActionDuration}
                />
              </label>
            )}
            <button
              type="button"
              className="ek-timeline__delete-btn"
              onClick={() => handleRemoveAction(activeAction.id)}
            >
              <Trash size={13} aria-hidden="true" />
              <span>{t("reactWorkbench.timeline.action.delete")}</span>
            </button>
          </div>
        ) : activeTrack && activeKeyframe ? (
          <div className="ek-timeline__inspector-wrap">
            {seededTrackId === activeTrack.id ? (
              <p className="ek-timeline__seeded-tip">{t("reactWorkbench.timeline.hint.seeded")}</p>
            ) : null}
            <div className="ek-timeline__inspector">
              <span className="ek-timeline__inspector-badge">
                <PropertyIcon property={activeTrack.property} size={13} />
                <span>{`${nodeDisplayName(activeTrack.nodeId)} · ${propertyLabel(activeTrack.property)}`}</span>
              </span>

              <div className="ek-timeline__point-pills" role="group" aria-label={t("reactWorkbench.timeline.keyframe.points")}>
                {activeTrack.keyframes.map((kf) => {
                  const selected = kf.id === activeKeyframe.id;
                  return (
                    <button
                      key={kf.id}
                      type="button"
                      className={`ek-timeline__point-pill${selected ? " ek-timeline__point-pill--active" : ""}`}
                      aria-pressed={selected}
                      onClick={() => handleSelectMarker(activeTrack.id, kf.id, kf.timeSeconds)}
                    >
                      {formatShortSeconds(kf.timeSeconds)}
                    </button>
                  );
                })}
                <button
                  type="button"
                  className="ek-timeline__point-pill ek-timeline__point-pill--add"
                  title={t("reactWorkbench.timeline.track.addPointAt", { time: Number(clampedPlayhead.toFixed(1)) })}
                  onClick={() => handleAddKeyframe(activeTrack.id)}
                >
                  <Plus size={11} weight="bold" aria-hidden="true" />
                  <span>{t("reactWorkbench.timeline.keyframe.addShort")}</span>
                </button>
              </div>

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

              {activeTrack.property === "color" ? (
                <label className="ek-timeline__inline-field">
                  <span>{t("reactWorkbench.timeline.keyframe.color")}</span>
                  <span className="ek-timeline__color-picker">
                    <input
                      type="color"
                      aria-label={t("reactWorkbench.timeline.keyframe.color")}
                      value={typeof activeKeyframe.value === "string" ? activeKeyframe.value : "#ffffff"}
                      onChange={(event) => handleCommitKeyframeColor(event.currentTarget.value)}
                    />
                    <span className="ek-timeline__color-hex">
                      {typeof activeKeyframe.value === "string" ? activeKeyframe.value : "#ffffff"}
                    </span>
                  </span>
                </label>
              ) : activeTrack.property === "opacity" ? (
                <label className="ek-timeline__inline-field">
                  <span>{t("reactWorkbench.timeline.keyframe.opacity")}</span>
                  <input
                    type="range"
                    className="ek-timeline__opacity-slider"
                    aria-label={t("reactWorkbench.timeline.keyframe.opacitySlider")}
                    min={0}
                    max={1}
                    step={0.05}
                    value={typeof activeKeyframe.value === "number" ? activeKeyframe.value : 1}
                    onChange={(event) => handleCommitKeyframeOpacity(event.currentTarget.value)}
                  />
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
                    <span>{["X", "Y", "Z"][axisIndex]}{activeTrack.property === "rotation" ? "°" : ""}</span>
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

              <button
                type="button"
                className="ek-timeline__delete-btn"
                onClick={handleDeleteKeyframe}
              >
                <Trash size={13} aria-hidden="true" />
                <span>{t("reactWorkbench.timeline.keyframe.delete")}</span>
              </button>
            </div>
          </div>
        ) : totalItemsCount > 0 ? (
          <p className="ek-timeline__idle-hint">{t("reactWorkbench.timeline.hint.idle")}</p>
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
