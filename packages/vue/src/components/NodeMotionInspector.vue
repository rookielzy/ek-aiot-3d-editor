<template>
  <section class="ek-inspector-section">
    <div v-if="motions.length > 0" class="ek-motion-list">
      <article v-for="(item, index) in items" :key="item.key" class="ek-motion-item" :data-motion-index="index">
        <header class="ek-inspector-section__header">
          <h2>{{ i18n.t(getNodeMotionTitleKey(item.motion.kind)) }}</h2>
        </header>
        <div class="ek-inspector-grid ek-scene-fields">
          <label v-for="field in item.fields" :key="field.id" class="ek-inspector-field">
            <span>{{ renderFieldLabel(i18n, field) }}</span>
            <InspectorFieldControl :field="field" :i18n="i18n" :invalid="item.invalidField === field.id"
              :description-id="item.invalidField === field.id ? `${problemId}-${index}` : undefined"
              :on-commit="(value) => commit(index, field.id, value)" @cancel="clearInvalid(index, field.id)" />
            <small v-if="item.invalidField === field.id" :id="`${problemId}-${index}`" class="ek-inspector-field-problem" role="alert">
              {{ i18n.t(getNodeMotionFieldProblemKey(field.id, item.motion)) }}
            </small>
          </label>
        </div>
        <div v-if="item.motion.kind === 'path'" class="ek-motion-waypoints">
          <div class="ek-motion-waypoints__header">
            <span>{{ i18n.t("inspector.motion.waypoints") }}</span>
            <button type="button" :disabled="playing" @click="addWaypoint(index)">
              {{ i18n.t("inspector.motion.addWaypoint") }}
            </button>
          </div>
          <div v-for="(point, wpIndex) in item.motion.waypoints" :key="wpIndex" class="ek-motion-waypoint-row">
            <span class="ek-motion-waypoint-index">#{{ wpIndex + 1 }}</span>
            <InspectorNumberInput
              v-for="(axis, axisIndex) in VECTOR_AXES"
              :key="axis"
              :aria-label="i18n.t('inspector.motion.waypointAxis', { index: wpIndex + 1, axis })"
              :aria-invalid="(item.invalidWaypoint?.waypointIndex === wpIndex && item.invalidWaypoint.axisIndex === axisIndex) || undefined"
              :aria-describedby="item.invalidWaypoint?.waypointIndex === wpIndex && item.invalidWaypoint.axisIndex === axisIndex ? `${problemId}-wp-${index}` : undefined"
              :disabled="playing"
              :value="point[axisIndex]!"
              :step="0.1"
              :on-commit="(value) => commitWaypoint(index, wpIndex, axisIndex as 0 | 1 | 2, value)"
              @cancel="clearInvalidWaypoint(index)"
            />
            <button
              type="button"
              :aria-label="i18n.t('inspector.motion.removeWaypoint', { index: wpIndex + 1 })"
              :disabled="playing || item.motion.waypoints.length <= 2"
              @click="removeWaypoint(index, wpIndex)"
            >
              ×
            </button>
          </div>
          <small v-if="item.invalidWaypoint" :id="`${problemId}-wp-${index}`" class="ek-inspector-field-problem" role="alert">
            {{ i18n.t("inspector.motion.invalidWaypoint") }}
          </small>
        </div>
        <div v-if="item.motion.kind === 'explode'" class="ek-motion-explode-parts">
          <div class="ek-motion-waypoints__header">
            <span>{{ i18n.t("inspector.motion.explodeParts") }}</span>
            <button type="button" :disabled="playing || !item.canAddExplodePart" @click="addExplodePart(index)">
              {{ i18n.t("inspector.motion.addExplodePart") }}
            </button>
          </div>
          <div v-for="(partItem, partIndex) in item.explodeParts" :key="`${partIndex}:${partItem.part.nodeId}`" class="ek-motion-explode-part">
            <div class="ek-motion-explode-part__header">
              <span class="ek-motion-waypoint-index">#{{ partIndex + 1 }}</span>
              <InspectorSelect
                :aria-label="i18n.t('inspector.motion.explodePartNode', { index: partIndex + 1 })"
                :disabled="playing"
                :value="partItem.part.nodeId"
                :i18n="i18n"
                :options="partItem.options"
                :on-commit="(value) => commitExplodePartNode(index, partIndex, value)"
              />
              <button
                type="button"
                :aria-label="i18n.t('inspector.motion.removeExplodePart', { index: partIndex + 1 })"
                :disabled="playing"
                @click="removeExplodePart(index, partIndex)"
              >
                ×
              </button>
            </div>
            <div class="ek-motion-explode-part__params">
              <InspectorNumberInput
                v-for="(axis, axisIndex) in VECTOR_AXES"
                :key="axis"
                :aria-label="i18n.t('inspector.motion.explodePartDirectionAxis', { index: partIndex + 1, axis })"
                :aria-invalid="(item.invalidExplodePart?.partIndex === partIndex && item.invalidExplodePart.field === 'direction' && item.invalidExplodePart.axisIndex === axisIndex) || undefined"
                :aria-describedby="item.invalidExplodePart?.partIndex === partIndex && item.invalidExplodePart.field === 'direction' && item.invalidExplodePart.axisIndex === axisIndex ? `${problemId}-ep-${index}` : undefined"
                :disabled="playing"
                :value="partItem.part.direction[axisIndex]!"
                :step="0.1"
                :on-commit="(value) => commitExplodePartDirection(index, partIndex, axisIndex as 0 | 1 | 2, value)"
                @cancel="clearInvalidExplodePart(index)"
              />
              <InspectorNumberInput
                :aria-label="i18n.t('inspector.motion.explodePartDistance', { index: partIndex + 1 })"
                :aria-invalid="(item.invalidExplodePart?.partIndex === partIndex && item.invalidExplodePart.field === 'distance') || undefined"
                :aria-describedby="item.invalidExplodePart?.partIndex === partIndex && item.invalidExplodePart.field === 'distance' ? `${problemId}-ep-${index}` : undefined"
                :disabled="playing"
                :value="partItem.part.distance"
                :min="0"
                :step="0.1"
                :on-commit="(value) => commitExplodePartDistance(index, partIndex, value)"
                @cancel="clearInvalidExplodePart(index)"
              />
            </div>
            <small v-if="partItem.broken" class="ek-inspector-warning" role="status">
              {{ i18n.t(partItem.status === "not-transformable" ? "inspector.motion.explodePartNotTransformable" : "inspector.motion.explodePartUnavailable") }}
            </small>
          </div>
          <small v-if="item.invalidExplodePart" :id="`${problemId}-ep-${index}`" class="ek-inspector-field-problem" role="alert">
            {{ i18n.t(item.invalidExplodePart.field === "direction" ? "inspector.motion.invalidPartDirection" : "inspector.motion.invalidPartDistance") }}
          </small>
        </div>
        <div class="ek-inspector-button-row">
          <button type="button" data-ek-discard-draft :disabled="!item.itemPlaying && (playing || item.itemState !== 'ready')"
            @click="item.itemPlaying ? runtime?.stopNodeMotionPreview?.() : runtime?.startNodeMotionPreview?.(nodeId, index)">
            {{ i18n.t(item.itemPlaying ? "inspector.motion.stop" : "inspector.motion.preview") }}
          </button>
          <button type="button" data-ek-discard-draft :disabled="playing" @click="remove(index)">
            {{ i18n.t("inspector.motion.remove") }}
          </button>
        </div>
        <p v-if="item.previewStatusKey" class="ek-inspector-warning" role="status">
          {{ i18n.t(item.previewStatusKey) }}
        </p>
        <p v-if="item.triggerTargetMissing" class="ek-inspector-warning" role="status">
          {{ i18n.t("inspector.motion.trigger-target-missing") }}
        </p>
        <p v-if="item.pathMissing" class="ek-inspector-warning" role="status">
          {{ i18n.t("inspector.motion.path-missing") }}
        </p>
        <p v-if="item.targetMissing" class="ek-inspector-warning" role="status">
          {{ i18n.t("inspector.motion.target-missing") }}
        </p>
        <p v-if="item.clipMissing" class="ek-inspector-warning" role="status">
          {{ i18n.t("inspector.motion.clip-missing") }}
        </p>
        <p v-if="item.partsMissing" class="ek-inspector-warning" role="status">
          {{ i18n.t("inspector.motion.part-missing") }}
        </p>
        <p v-if="item.dataProblemKey" class="ek-inspector-warning" role="status">
          {{ i18n.t(item.dataProblemKey) }}
        </p>
      </article>
      <div v-if="motions.length >= 2" class="ek-inspector-button-row">
        <button type="button" data-ek-discard-draft :disabled="!allPlaying && (playing || state !== 'ready')"
          @click="allPlaying ? runtime?.stopNodeMotionPreview?.() : runtime?.startNodeMotionPreview?.(nodeId)">
          {{ i18n.t(allPlaying ? "inspector.motion.stop" : "inspector.motion.previewAll") }}
        </button>
      </div>
      <p v-if="playing" class="ek-inspector-warning" role="status">{{ i18n.t("inspector.motion.playing") }}</p>
    </div>
    <div class="ek-inspector-button-row">
      <button v-for="action in kindActions" :key="action.kind" type="button" :disabled="playing"
        @click="add(action.kind)">{{ i18n.t(action.addKey) }}</button>
    </div>
    <p v-if="editFailed" class="ek-inspector-field-problem" role="alert">{{ i18n.t("inspector.motion.editFailed") }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch } from "vue";
import {
  addExplodeMotionPart, addPathMotionWaypoint, buildExplodePartOptions, buildNodeMotionFields, createNodeMotionForNode, getAvailableGlbAnimationClips, getAvailableNodeMotionKindActions, getExplodePartCandidates, getExplodePartStatusForInspector, getNodeMotionDataProblemKey, getNodeMotionFieldProblemKey, getNodeMotionPreviewStatusKey, getNodeMotions, getNodeMotionTitleKey, isExplodePartStatusBroken, isNodeMotionClipMissing, isNodeMotionExplodePartsMissing, isNodeMotionPathMissing, isNodeMotionTargetMissing, isNodeMotionTriggerTargetMissing, removeExplodeMotionPart, removePathMotionWaypoint, resolveNodeMotionPreviewStates, updateExplodeMotionPartDirection, updateExplodeMotionPartDistance, updateExplodeMotionPartNode, updateNodeMotionField, updatePathMotionWaypoint,
  type Editor, type EditorRuntime, type NodeMotion, type NodeMotionFieldId, type NodeMotionKind, type NodeMotionPreviewState, type SceneSnapshot
} from "@ek-aiot/3d-editor-core";
import InspectorFieldControl from "./InspectorFieldControl.vue";
import InspectorNumberInput from "./InspectorNumberInput.vue";
import InspectorSelect from "./InspectorSelect.vue";
import { renderFieldLabel, type InspectorI18n } from "./inspector-i18n";

const VECTOR_AXES = ["X", "Y", "Z"] as const;

const props = defineProps<{
  editor: Editor;
  snapshot: SceneSnapshot;
  runtime: EditorRuntime | null;
  nodeId: string;
  motions: readonly NodeMotion[];
  state: NodeMotionPreviewState;
  i18n: InspectorI18n;
}>();
const problemId = useId();
const invalidTarget = ref<{ index: number; field: NodeMotionFieldId } | null>(null);
const invalidWaypoint = ref<{ index: number; waypointIndex: number; axisIndex: number } | null>(null);
const invalidExplodePart = ref<{ index: number; partIndex: number; field: "direction" | "distance"; axisIndex?: number } | null>(null);
const editFailed = ref(false);
const projectionVersion = ref(0);
const previewState = computed(() => {
  void projectionVersion.value;
  return resolveNodeMotionPreviewStates(props.runtime, props.nodeId, props.motions, props.state);
});
const playing = computed(() => previewState.value.playing);
const allPlaying = computed(() => previewState.value.allPlaying);
const kindActions = computed(() => getAvailableNodeMotionKindActions(props.snapshot, props.nodeId));
const glbClips = computed(() => {
  void projectionVersion.value;
  return getAvailableGlbAnimationClips(props.snapshot, props.nodeId, props.runtime);
});
const items = computed(() => {
  const { playing: currentPlaying, items: previewItems } = previewState.value;
  const availableClips = glbClips.value;
  return props.motions.map((motion, index) => {
    const { itemState, itemPlaying } = previewItems[index]!;
    const pathMissing = isNodeMotionPathMissing(props.snapshot, props.nodeId, motion);
    const targetMissing = isNodeMotionTargetMissing(props.snapshot, props.nodeId, motion);
    const clipMissing = isNodeMotionClipMissing(props.snapshot, props.nodeId, motion, props.runtime);
    const partsMissing = isNodeMotionExplodePartsMissing(props.snapshot, motion, props.runtime);
    const explodeParts = motion.kind === "explode"
      ? motion.parts.map((part, partIndex) => {
        const status = getExplodePartStatusForInspector(props.snapshot, part.nodeId, props.runtime);
        return {
          part,
          status,
          broken: isExplodePartStatusBroken(status),
          options: buildExplodePartOptions(props.snapshot, props.nodeId, motion, partIndex, props.runtime)
        };
      })
      : [];
    const canAddExplodePart = motion.kind === "explode"
      ? getExplodePartCandidates(props.snapshot, props.nodeId, props.runtime).some(
        (candidate) => !motion.parts.some((part) => part.nodeId === candidate.value)
      )
      : false;
    return {
      key: motion.id ?? `${index}:${motion.kind}`,
      motion,
      itemState,
      itemPlaying,
      invalidField: invalidTarget.value?.index === index ? invalidTarget.value.field : null,
      invalidWaypoint: invalidWaypoint.value?.index === index ? invalidWaypoint.value : null,
      invalidExplodePart: invalidExplodePart.value?.index === index ? invalidExplodePart.value : null,
      triggerTargetMissing: isNodeMotionTriggerTargetMissing(props.snapshot, motion),
      pathMissing,
      targetMissing,
      clipMissing,
      partsMissing,
      explodeParts,
      canAddExplodePart,
      previewStatusKey: getNodeMotionPreviewStatusKey(currentPlaying, itemState, { pathMissing, targetMissing, clipMissing, partsMissing }),
      dataProblemKey: getNodeMotionDataProblemKey(props.snapshot, props.nodeId, motion),
      fields: buildNodeMotionFields(motion, currentPlaying ? "playing" : itemState, {
        snapshot: props.snapshot,
        nodeId: props.nodeId,
        runtime: props.runtime,
        glbClips: availableClips
      })
    };
  });
});
watch(() => props.runtime, (runtime, _previous, onCleanup) => {
  const unsubscribe = runtime?.subscribeProjection?.(() => {
    projectionVersion.value += 1;
  });
  onCleanup(() => {
    unsubscribe?.();
    runtime?.stopNodeMotionPreview?.();
  });
}, { immediate: true });

function clearInvalid(index: number, field: NodeMotionFieldId) {
  if (invalidTarget.value?.index === index && invalidTarget.value.field === field) {
    invalidTarget.value = null;
  }
}

function clearInvalidWaypoint(index: number) {
  if (invalidWaypoint.value?.index === index) {
    invalidWaypoint.value = null;
  }
}

function clearInvalidExplodePart(index: number) {
  if (invalidExplodePart.value?.index === index) {
    invalidExplodePart.value = null;
  }
}

function save(next: readonly NodeMotion[]) {
  const result = props.editor.dispatch({ type: "set-node-motions", nodeId: props.nodeId, motions: next });
  if (result.ok) {
    invalidTarget.value = null;
    invalidWaypoint.value = null;
    invalidExplodePart.value = null;
  }
  editFailed.value = !result.ok;
  return result.ok;
}

function add(kind: NodeMotionKind) {
  const latest = props.editor.getSnapshot();
  const current = getNodeMotions(latest.nodes[props.nodeId]);
  return save([...current, createNodeMotionForNode(kind, latest, props.nodeId, { runtime: props.runtime })]);
}

function remove(index: number) {
  const current = getNodeMotions(props.editor.getSnapshot().nodes[props.nodeId]);
  return save(current.filter((_, entryIndex) => entryIndex !== index));
}

function commit(index: number, field: NodeMotionFieldId, input: string) {
  const latest = props.editor.getSnapshot();
  const currentList = getNodeMotions(latest.nodes[props.nodeId]);
  const current = currentList[index];
  if (!current) return false;
  const next = updateNodeMotionField(current, field, input, { nodeId: props.nodeId, snapshot: latest, runtime: props.runtime });
  invalidTarget.value = next ? null : { index, field };
  if (next === null) return false;
  return save(currentList.map((entry, entryIndex) => entryIndex === index ? next : entry));
}

function updatePathMotion(index: number, updater: (motion: Extract<NodeMotion, { kind: "path" }>) => NodeMotion | null) {
  const latest = props.editor.getSnapshot();
  const currentList = getNodeMotions(latest.nodes[props.nodeId]);
  const current = currentList[index];
  if (!current || current.kind !== "path") return false;
  const next = updater(current);
  if (next === null) return false;
  return save(currentList.map((entry, entryIndex) => entryIndex === index ? next : entry));
}

function commitWaypoint(index: number, waypointIndex: number, axisIndex: 0 | 1 | 2, input: string) {
  return updatePathMotion(index, (current) => {
    const next = updatePathMotionWaypoint(current, waypointIndex, axisIndex, input);
    invalidWaypoint.value = next ? null : { index, waypointIndex, axisIndex };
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
  const latest = props.editor.getSnapshot();
  const currentList = getNodeMotions(latest.nodes[props.nodeId]);
  const current = currentList[index];
  if (!current || current.kind !== "explode") return false;
  const next = updater(current, latest);
  if (next === null) return false;
  return save(currentList.map((entry, entryIndex) => entryIndex === index ? next : entry));
}

function addExplodePart(index: number) {
  return updateExplodeMotion(index, (current, latest) => addExplodeMotionPart(current, latest, props.nodeId, props.runtime));
}

function commitExplodePartNode(index: number, partIndex: number, nextNodeId: string) {
  return updateExplodeMotion(index, (current) => updateExplodeMotionPartNode(current, partIndex, nextNodeId));
}

function commitExplodePartDirection(index: number, partIndex: number, axisIndex: 0 | 1 | 2, input: string) {
  return updateExplodeMotion(index, (current) => {
    const next = updateExplodeMotionPartDirection(current, partIndex, axisIndex, input);
    invalidExplodePart.value = next ? null : { index, partIndex, field: "direction", axisIndex };
    return next;
  });
}

function commitExplodePartDistance(index: number, partIndex: number, input: string) {
  return updateExplodeMotion(index, (current) => {
    const next = updateExplodeMotionPartDistance(current, partIndex, input);
    invalidExplodePart.value = next ? null : { index, partIndex, field: "distance" };
    return next;
  });
}

function removeExplodePart(index: number, partIndex: number) {
  return updateExplodeMotion(index, (current) => removeExplodeMotionPart(current, partIndex));
}
</script>
