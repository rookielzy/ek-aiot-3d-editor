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
              :on-commit="(value) => commit(index, field.id, value)" @cancel="clearInvalid(index)" />
            <small v-if="item.invalidField === field.id" :id="`${problemId}-${index}`" class="ek-inspector-field-problem" role="alert">
              {{ i18n.t(getNodeMotionFieldProblemKey(field.id, item.motion)) }}
            </small>
          </label>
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
        <p v-if="!playing && item.itemState !== 'ready'" class="ek-inspector-warning" role="status">
          {{ i18n.t(`inspector.motion.${item.itemState}`) }}
        </p>
        <p v-if="item.triggerTargetMissing" class="ek-inspector-warning" role="status">
          {{ i18n.t("inspector.motion.trigger-target-missing") }}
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
  buildNodeMotionFields, createNodeMotionForNode, getAvailableNodeMotionKindActions, getNodeMotionDataProblemKey, getNodeMotionFieldProblemKey, getNodeMotions, getNodeMotionTitleKey, isNodeMotionTriggerTargetMissing, resolveNodeMotionPreviewStates, updateNodeMotionField,
  type Editor, type EditorRuntime, type NodeMotion, type NodeMotionFieldId, type NodeMotionKind, type NodeMotionPreviewState, type SceneSnapshot
} from "@ek-aiot/3d-editor-core";
import InspectorFieldControl from "./InspectorFieldControl.vue";
import { renderFieldLabel, type InspectorI18n } from "./inspector-i18n";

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
const editFailed = ref(false);
const previewState = computed(() =>
  resolveNodeMotionPreviewStates(props.runtime, props.nodeId, props.motions, props.state)
);
const playing = computed(() => previewState.value.playing);
const allPlaying = computed(() => previewState.value.allPlaying);
const kindActions = computed(() => getAvailableNodeMotionKindActions(props.snapshot, props.nodeId));
const items = computed(() => {
  const { playing: currentPlaying, items: previewItems } = previewState.value;
  return props.motions.map((motion, index) => {
    const { itemState, itemPlaying } = previewItems[index]!;
    return {
      key: motion.id ?? `${index}:${motion.kind}`,
      motion,
      itemState,
      itemPlaying,
      invalidField: invalidTarget.value?.index === index ? invalidTarget.value.field : null,
      triggerTargetMissing: isNodeMotionTriggerTargetMissing(props.snapshot, motion),
      dataProblemKey: getNodeMotionDataProblemKey(props.snapshot, props.nodeId, motion),
      fields: buildNodeMotionFields(motion, currentPlaying ? "playing" : itemState, { snapshot: props.snapshot, nodeId: props.nodeId })
    };
  });
});
watch(() => props.runtime, (runtime, _previous, onCleanup) => {
  onCleanup(() => runtime?.stopNodeMotionPreview?.());
}, { immediate: true });

function clearInvalid(index: number) {
  if (invalidTarget.value?.index === index) {
    invalidTarget.value = null;
  }
}

function save(next: readonly NodeMotion[]) {
  const result = props.editor.dispatch({ type: "set-node-motions", nodeId: props.nodeId, motions: next });
  if (result.ok) invalidTarget.value = null;
  editFailed.value = !result.ok;
  return result.ok;
}

function add(kind: NodeMotionKind) {
  const latest = props.editor.getSnapshot();
  const current = getNodeMotions(latest.nodes[props.nodeId]);
  return save([...current, createNodeMotionForNode(kind, latest, props.nodeId)]);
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
  const next = updateNodeMotionField(current, field, input, { nodeId: props.nodeId, snapshot: latest });
  invalidTarget.value = next ? null : { index, field };
  if (next === null) return false;
  return save(currentList.map((entry, entryIndex) => entryIndex === index ? next : entry));
}
</script>
