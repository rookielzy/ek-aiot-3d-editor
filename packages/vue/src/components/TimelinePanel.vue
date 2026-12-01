<template>
  <section class="ek-workbench__timeline-dock" :aria-label="t('reactWorkbench.timeline.panel.label')">
    <div v-if="!activeTimeline" class="ek-timeline__empty">
      <p>{{ t("reactWorkbench.timeline.empty") }}</p>
      <button type="button" class="ek-workbench__command-button ek-workbench__command-button--primary" @click="handleCreateTimeline">
        {{ t("reactWorkbench.timeline.create") }}
      </button>
    </div>
    <div v-else class="ek-timeline">
      <div class="ek-timeline__header">
        <div class="ek-timeline__transport">
          <InspectorSelect
            v-if="timelines.length > 1"
            :aria-label="t('reactWorkbench.timeline.select')"
            :value="activeTimeline.id"
            :i18n="i18n"
            :options="timelines.map((entry) => ({ value: entry.id, label: entry.name }))"
            :on-commit="selectTimeline"
          />
          <strong v-else class="ek-timeline__title">{{ activeTimeline.name }}</strong>
          <button type="button" class="ek-workbench__command-button" :disabled="!runtime" @click="handlePlayPause">
            {{ t(isPlaying ? "reactWorkbench.timeline.pause" : "reactWorkbench.timeline.play") }}
          </button>
          <button type="button" class="ek-workbench__command-button" :disabled="!isPreviewActive" @click="handleStopPreview">
            {{ t("reactWorkbench.timeline.stopPreview") }}
          </button>
          <label class="ek-timeline__inline-field">
            <span>{{ t("reactWorkbench.timeline.duration") }}</span>
            <InspectorNumberInput
              :key="`${activeTimeline.id}:duration`"
              :aria-label="t('reactWorkbench.timeline.duration')"
              :value="activeTimeline.durationSeconds"
              min="0.1"
              step="0.5"
              :on-commit="handleDurationCommit"
            />
          </label>
        </div>

        <div class="ek-timeline__scrubber">
          <input
            type="range"
            class="ek-timeline__range"
            :aria-label="t('reactWorkbench.timeline.playhead.label')"
            :min="0"
            :max="effectiveDuration"
            step="0.05"
            :value="clampedPlayhead"
            @input="onScrubInput"
            @change="onScrubInput"
          />
          <span class="ek-timeline__time-readout">
            {{ `${clampedPlayhead.toFixed(2)}s / ${effectiveDuration.toFixed(2)}s` }}
          </span>
        </div>

        <div class="ek-timeline__actions">
          <button type="button" class="ek-workbench__command-button" @click="handleCreateTimeline">
            {{ t("reactWorkbench.timeline.new") }}
          </button>
          <button type="button" class="ek-workbench__command-button" @click="handleDeleteTimeline">
            {{ t("reactWorkbench.timeline.delete") }}
          </button>
        </div>
      </div>

      <div class="ek-timeline__track-adder">
        <InspectorSelect
          :aria-label="t('reactWorkbench.timeline.track.node')"
          :value="resolvedNodeId"
          :disabled="candidates.length === 0"
          :i18n="i18n"
          :options="candidates.map((candidate) => ({ value: candidate.id, label: candidate.name }))"
          :on-commit="selectDraftNode"
        />
        <InspectorSelect
          :aria-label="t('reactWorkbench.timeline.track.property')"
          :value="resolvedProperty"
          :disabled="availableProperties.length === 0"
          :i18n="i18n"
          :options="availableProperties.map((property) => ({ value: property, label: propertyLabel(property) }))"
          :on-commit="selectDraftProperty"
        />
        <button
          type="button"
          class="ek-workbench__command-button"
          :disabled="!resolvedNodeId || !resolvedProperty"
          @click="handleAddTrack"
        >
          {{ t("reactWorkbench.timeline.track.add") }}
        </button>
      </div>

      <div class="ek-timeline__tracks">
        <p v-if="activeTimeline.tracks.length === 0" class="ek-timeline__tracks-empty">
          {{ t("reactWorkbench.timeline.track.empty") }}
        </p>
        <div
          v-for="track in activeTimeline.tracks"
          :key="track.id"
          class="ek-timeline__track-row"
          :data-missing="!snapshot.nodes[track.nodeId] || undefined"
        >
          <div class="ek-timeline__track-meta">
            <span class="ek-timeline__track-name">{{ nodeDisplayName(track.nodeId) }}</span>
            <span class="ek-timeline__track-prop">{{ propertyLabel(track.property) }}</span>
            <span class="ek-timeline__track-val">{{ formatTimelineEvaluatedValue(evaluatedMap.get(track.id)) }}</span>
          </div>
          <div class="ek-timeline__track-controls">
            <button type="button" class="ek-workbench__command-button" @click="handleAddKeyframe(track.id)">
              {{ t("reactWorkbench.timeline.keyframe.add") }}
            </button>
            <button
              type="button"
              class="ek-workbench__command-button"
              :aria-label="`${t('reactWorkbench.timeline.track.remove')} ${nodeDisplayName(track.nodeId)} ${propertyLabel(track.property)}`"
              @click="handleRemoveTrack(track.id)"
            >
              {{ t("reactWorkbench.timeline.track.remove") }}
            </button>
          </div>
          <div class="ek-timeline__lane">
            <span
              class="ek-timeline__playhead-line"
              :style="{ left: `${effectiveDuration > 0 ? (clampedPlayhead / effectiveDuration) * 100 : 0}%` }"
            />
            <button
              v-for="kf in track.keyframes"
              :key="kf.id"
              type="button"
              :class="['ek-timeline__marker', { 'ek-timeline__marker--selected': isMarkerSelected(track.id, kf.id) }]"
              :style="{ left: `${markerLeftPercent(kf.timeSeconds)}%` }"
              :aria-label="t('reactWorkbench.timeline.keyframe.marker', { node: nodeDisplayName(track.nodeId), property: propertyLabel(track.property), time: kf.timeSeconds })"
              :aria-pressed="isMarkerSelected(track.id, kf.id)"
              @click="handleSelectMarker(track.id, kf.id, kf.timeSeconds)"
            />
          </div>
        </div>
      </div>

      <div v-if="activeTrack && activeKeyframe" class="ek-timeline__keyframe-editor">
        <span class="ek-timeline__keyframe-label">
          {{ `${nodeDisplayName(activeTrack.nodeId)} · ${propertyLabel(activeTrack.property)}` }}
        </span>
        <label class="ek-timeline__inline-field">
          <span>{{ t("reactWorkbench.timeline.keyframe.time") }}</span>
          <InspectorNumberInput
            :key="`${activeTrack.id}:${activeKeyframe.id}:time`"
            :aria-label="t('reactWorkbench.timeline.keyframe.time')"
            :value="activeKeyframe.timeSeconds"
            min="0"
            step="0.1"
            :on-commit="handleCommitKeyframeTime"
          />
        </label>
        <label class="ek-timeline__inline-field">
          <span>{{ t("reactWorkbench.timeline.keyframe.easing") }}</span>
          <InspectorSelect
            :aria-label="t('reactWorkbench.timeline.keyframe.easing')"
            :value="activeKeyframe.easing ?? 'linear'"
            :i18n="i18n"
            :options="NODE_MOTION_EASINGS.map((easing) => ({ value: easing, label: t(`inspector.option.motion.easing.${easing}.label`) }))"
            :on-commit="handleCommitKeyframeEasing"
          />
        </label>
        <label v-if="activeTrack.property === 'color'" class="ek-timeline__inline-field">
          <span>{{ t("reactWorkbench.timeline.keyframe.color") }}</span>
          <input
            type="color"
            :aria-label="t('reactWorkbench.timeline.keyframe.color')"
            :value="typeof activeKeyframe.value === 'string' ? activeKeyframe.value : '#ffffff'"
            @input="onColorInput"
            @change="onColorInput"
          />
        </label>
        <label v-else-if="activeTrack.property === 'opacity'" class="ek-timeline__inline-field">
          <span>{{ t("reactWorkbench.timeline.keyframe.opacity") }}</span>
          <InspectorNumberInput
            :key="`${activeTrack.id}:${activeKeyframe.id}:opacity`"
            :aria-label="t('reactWorkbench.timeline.keyframe.opacity')"
            :value="typeof activeKeyframe.value === 'number' ? activeKeyframe.value : 1"
            min="0"
            max="1"
            step="0.05"
            :on-commit="handleCommitKeyframeOpacity"
          />
        </label>
        <template v-else>
          <label v-for="axisIndex in ([0, 1, 2] as const)" :key="axisIndex" class="ek-timeline__inline-field">
            <span>{{ ['X', 'Y', 'Z'][axisIndex] }}</span>
            <InspectorNumberInput
              :key="`${activeTrack.id}:${activeKeyframe.id}:axis:${axisIndex}`"
              :aria-label="t(VECTOR_AXIS_KEYS[axisIndex])"
              :value="Array.isArray(activeKeyframe.value) ? activeKeyframe.value[axisIndex] : 0"
              :step="activeTrack.property === 'rotation' ? '1' : '0.1'"
              :on-commit="(raw) => handleCommitKeyframeAxis(axisIndex, raw)"
            />
          </label>
        </template>
        <button type="button" class="ek-workbench__command-button" @click="handleDeleteKeyframe">
          {{ t("reactWorkbench.timeline.keyframe.delete") }}
        </button>
      </div>

      <p v-if="invalidKey" :id="errorId" class="ek-timeline__error" role="alert">
        {{ t(invalidKey) }}
      </p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, toRaw, useId, watchEffect } from "vue";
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
import InspectorNumberInput from "./InspectorNumberInput.vue";
import InspectorSelect from "./InspectorSelect.vue";
import type { InspectorI18n } from "./inspector-i18n";

const VECTOR_AXIS_KEYS = [
  "reactWorkbench.timeline.keyframe.axisX",
  "reactWorkbench.timeline.keyframe.axisY",
  "reactWorkbench.timeline.keyframe.axisZ"
] as const;

const props = defineProps<{
  editor: Editor;
  snapshot: SceneSnapshot;
  runtime: EditorRuntime | null;
  i18n: InspectorI18n;
}>();

const rawEditor = toRaw(props.editor);
const errorId = useId();
type TimelineMessageKey = Parameters<InspectorI18n["t"]>[0];
const t = (key: TimelineMessageKey, values?: Record<string, string | number>) => props.i18n.t(key, values);

const timelines = computed(() => getSceneTimelines(props.snapshot));
const selectedTimelineId = ref<string | null>(timelines.value[0]?.id ?? null);
const activeTimeline = computed(() => timelines.value.find((entry) => entry.id === selectedTimelineId.value) ?? timelines.value[0] ?? null);

const previewState = ref<RuntimeTimelinePreviewState | null>(null);
const playheadSeconds = ref(0);
const selectedKeyframe = ref<{ trackId: string; keyframeId: string } | null>(null);
const draftNodeId = ref("");
const draftProperty = ref<TimelineKeyframeProperty>("position");
const invalidKey = ref<TimelineMessageKey | null>(null);

watchEffect((onCleanup) => {
  const runtime = props.runtime;
  function sync() {
    const state = runtime?.getTimelinePreviewState?.() ?? null;
    previewState.value = state;
    if (state && activeTimeline.value && state.timelineId === activeTimeline.value.id) {
      playheadSeconds.value = state.timeSeconds;
    }
  }
  sync();
  const unsubscribe = runtime?.subscribeTimelinePreview?.(sync);
  if (unsubscribe) onCleanup(unsubscribe);
});

onBeforeUnmount(() => {
  props.runtime?.stopTimelinePreview?.();
});

const candidates = computed(() => getTimelineTrackNodeCandidates(props.snapshot));
const resolvedNodeId = computed(() => {
  if (draftNodeId.value && candidates.value.some((candidate) => candidate.id === draftNodeId.value)) {
    return draftNodeId.value;
  }
  const selectedId = props.snapshot.selection.nodeId;
  if (selectedId && candidates.value.some((candidate) => candidate.id === selectedId)) {
    return selectedId;
  }
  return candidates.value[0]?.id ?? "";
});

const availableProperties = computed(() => {
  if (!activeTimeline.value || !resolvedNodeId.value) return [];
  return getAvailableTimelinePropertiesForNode(props.snapshot, activeTimeline.value, resolvedNodeId.value);
});

const resolvedProperty = computed<TimelineKeyframeProperty | "">(() => (
  availableProperties.value.includes(draftProperty.value)
    ? draftProperty.value
    : (availableProperties.value[0] ?? "")
));

const effectiveDuration = computed(() => activeTimeline.value ? getTimelineEffectiveDurationSeconds(activeTimeline.value) : 5);
const clampedPlayhead = computed(() => Math.min(Math.max(playheadSeconds.value, 0), effectiveDuration.value));
const evaluatedMap = computed(() => (
  activeTimeline.value ? evaluateTimelineAtTime(activeTimeline.value, clampedPlayhead.value) : new Map()
));

const activeTrack = computed(() => (
  activeTimeline.value && selectedKeyframe.value
    ? activeTimeline.value.tracks.find((track) => track.id === selectedKeyframe.value!.trackId) ?? null
    : null
));
const activeKeyframe = computed(() => (
  activeTrack.value && selectedKeyframe.value
    ? activeTrack.value.keyframes.find((kf) => kf.id === selectedKeyframe.value!.keyframeId) ?? null
    : null
));

const isPreviewActive = computed(() => Boolean(previewState.value && activeTimeline.value && previewState.value.timelineId === activeTimeline.value.id));
const isPlaying = computed(() => Boolean(isPreviewActive.value && previewState.value?.playing));

function saveTimelines(next: readonly SceneTimeline[]): boolean {
  const result = rawEditor.dispatch({ type: "set-timelines", timelines: next });
  if (result.ok) {
    invalidKey.value = null;
  }
  return result.ok;
}

function selectTimeline(value: string): boolean {
  props.runtime?.stopTimelinePreview?.();
  selectedTimelineId.value = value;
  selectedKeyframe.value = null;
  playheadSeconds.value = 0;
  return true;
}

function selectDraftNode(value: string): boolean {
  draftNodeId.value = value;
  return true;
}

function selectDraftProperty(value: string): boolean {
  draftProperty.value = value as TimelineKeyframeProperty;
  return true;
}

function handleCreateTimeline(): void {
  const latest = getSceneTimelines(rawEditor.getSnapshot());
  const created = createDefaultSceneTimeline(latest);
  if (saveTimelines([...latest, created])) {
    selectedTimelineId.value = created.id;
    selectedKeyframe.value = null;
    playheadSeconds.value = 0;
  }
}

function handleDeleteTimeline(): void {
  if (!activeTimeline.value) return;
  props.runtime?.stopTimelinePreview?.();
  const latest = getSceneTimelines(rawEditor.getSnapshot());
  const next = removeSceneTimeline(latest, activeTimeline.value.id);
  if (saveTimelines(next)) {
    selectedTimelineId.value = next[0]?.id ?? null;
    selectedKeyframe.value = null;
    playheadSeconds.value = 0;
  }
}

function handleDurationCommit(rawValue: string): boolean {
  if (!activeTimeline.value) return false;
  const latest = getSceneTimelines(rawEditor.getSnapshot());
  const next = updateTimelineDuration(latest, activeTimeline.value.id, rawValue);
  if (!next) {
    invalidKey.value = "reactWorkbench.timeline.invalid.duration";
    return false;
  }
  return saveTimelines(next);
}

function handleScrub(nextTime: number): void {
  if (!activeTimeline.value || !Number.isFinite(nextTime)) return;
  const clamped = Math.min(Math.max(nextTime, 0), effectiveDuration.value);
  playheadSeconds.value = clamped;
  props.runtime?.seekTimelinePreview?.(activeTimeline.value.id, clamped);
}

function onScrubInput(event: Event): void {
  handleScrub(Number((event.target as HTMLInputElement).value));
}

function handlePlayPause(): void {
  if (!activeTimeline.value || !props.runtime) return;
  if (isPlaying.value) {
    props.runtime.pauseTimelinePreview?.();
  } else {
    const startFrom = clampedPlayhead.value >= effectiveDuration.value ? 0 : clampedPlayhead.value;
    props.runtime.startTimelinePreview?.(activeTimeline.value.id, startFrom);
  }
}

function handleStopPreview(): void {
  props.runtime?.stopTimelinePreview?.();
  playheadSeconds.value = 0;
}

function handleAddTrack(): void {
  if (!activeTimeline.value || !resolvedNodeId.value || !resolvedProperty.value) return;
  const latestSnap = rawEditor.getSnapshot();
  const latest = getSceneTimelines(latestSnap);
  const added = addTimelinePropertyTrack(latest, activeTimeline.value.id, latestSnap, resolvedNodeId.value, resolvedProperty.value);
  if (!added) return;
  saveTimelines(added.timelines);
}

function handleRemoveTrack(trackId: string): void {
  if (!activeTimeline.value) return;
  const latest = getSceneTimelines(rawEditor.getSnapshot());
  const next = removeTimelineTrack(latest, activeTimeline.value.id, trackId);
  if (saveTimelines(next) && selectedKeyframe.value?.trackId === trackId) {
    selectedKeyframe.value = null;
  }
}

function handleAddKeyframe(trackId: string): void {
  if (!activeTimeline.value) return;
  const latestSnap = rawEditor.getSnapshot();
  const latest = getSceneTimelines(latestSnap);
  const added = addOrUpdateTimelineKeyframeAtTime(
    latest,
    activeTimeline.value.id,
    trackId,
    clampedPlayhead.value,
    latestSnap,
    props.runtime
  );
  if (!added) return;
  if (saveTimelines(added.timelines)) {
    selectedKeyframe.value = { trackId, keyframeId: added.keyframeId };
  }
}

function handleSelectMarker(trackId: string, keyframeId: string, timeSeconds: number): void {
  selectedKeyframe.value = { trackId, keyframeId };
  handleScrub(timeSeconds);
}

function handleCommitKeyframeTime(rawValue: string): boolean {
  if (!activeTimeline.value || !activeTrack.value || !activeKeyframe.value) return false;
  const latest = getSceneTimelines(rawEditor.getSnapshot());
  const next = updateTimelineKeyframeTime(latest, activeTimeline.value.id, activeTrack.value.id, activeKeyframe.value.id, rawValue);
  if (!next) {
    invalidKey.value = "reactWorkbench.timeline.invalid.time";
    return false;
  }
  const ok = saveTimelines(next);
  if (ok) {
    const parsed = Number(rawValue);
    if (Number.isFinite(parsed)) playheadSeconds.value = parsed;
  }
  return ok;
}

function handleCommitKeyframeEasing(easing: string): boolean {
  if (!activeTimeline.value || !activeTrack.value || !activeKeyframe.value) return false;
  const latest = getSceneTimelines(rawEditor.getSnapshot());
  const next = updateTimelineKeyframeEasing(latest, activeTimeline.value.id, activeTrack.value.id, activeKeyframe.value.id, easing);
  return next ? saveTimelines(next) : false;
}

function handleCommitKeyframeAxis(axisIndex: 0 | 1 | 2, rawValue: string): boolean {
  if (!activeTimeline.value || !activeTrack.value || !activeKeyframe.value) return false;
  const latest = getSceneTimelines(rawEditor.getSnapshot());
  const next = updateTimelineKeyframeVectorAxis(
    latest,
    activeTimeline.value.id,
    activeTrack.value.id,
    activeKeyframe.value.id,
    axisIndex,
    rawValue
  );
  if (!next) {
    invalidKey.value = "reactWorkbench.timeline.invalid.value";
    return false;
  }
  return saveTimelines(next);
}

function onColorInput(event: Event): void {
  if (!activeTimeline.value || !activeTrack.value || !activeKeyframe.value) return;
  const rawValue = (event.target as HTMLInputElement).value;
  const latest = getSceneTimelines(rawEditor.getSnapshot());
  const next = updateTimelineKeyframeColor(latest, activeTimeline.value.id, activeTrack.value.id, activeKeyframe.value.id, rawValue);
  if (!next) {
    invalidKey.value = "reactWorkbench.timeline.invalid.color";
    return;
  }
  saveTimelines(next);
}

function handleCommitKeyframeOpacity(rawValue: string): boolean {
  if (!activeTimeline.value || !activeTrack.value || !activeKeyframe.value) return false;
  const latest = getSceneTimelines(rawEditor.getSnapshot());
  const next = updateTimelineKeyframeOpacity(latest, activeTimeline.value.id, activeTrack.value.id, activeKeyframe.value.id, rawValue);
  if (!next) {
    invalidKey.value = "reactWorkbench.timeline.invalid.opacity";
    return false;
  }
  return saveTimelines(next);
}

function handleDeleteKeyframe(): void {
  if (!activeTimeline.value || !activeTrack.value || !activeKeyframe.value) return;
  const latest = getSceneTimelines(rawEditor.getSnapshot());
  const next = removeTimelineKeyframe(latest, activeTimeline.value.id, activeTrack.value.id, activeKeyframe.value.id);
  if (saveTimelines(next)) {
    selectedKeyframe.value = null;
  }
}

function propertyLabel(property: TimelineKeyframeProperty): string {
  return t(`reactWorkbench.timeline.property.${property}`);
}

function nodeDisplayName(nodeId: string): string {
  const node = props.snapshot.nodes[nodeId];
  return node ? (node.name || node.id) : t("reactWorkbench.timeline.track.missingNode", { nodeId });
}

function isMarkerSelected(trackId: string, keyframeId: string): boolean {
  return selectedKeyframe.value?.trackId === trackId && selectedKeyframe.value?.keyframeId === keyframeId;
}

function markerLeftPercent(timeSeconds: number): number {
  return effectiveDuration.value > 0
    ? Math.min(Math.max((timeSeconds / effectiveDuration.value) * 100, 0), 100)
    : 0;
}
</script>
