<template>
  <section class="ek-inspector-section ek-motion-section">
    <div v-if="motions.length > 0" class="ek-motion-list">
      <article
        v-for="(item, index) in items"
        :key="item.key"
        class="ek-motion-item"
        :data-motion-index="index"
        :data-playing="item.itemPlaying ? 'true' : undefined"
      >
        <header class="ek-motion-item__header">
          <div class="ek-motion-item__identity">
            <NodeMotionPreviewSvg :kind="item.motion.kind" size="badge" />
            <div class="ek-motion-item__heading">
              <div class="ek-motion-item__title-row">
                <h2>{{ i18n.t(getNodeMotionTitleKey(item.motion.kind)) }}</h2>
                <span v-if="item.itemPlaying" class="ek-motion-item__playing-pill">
                  {{ i18n.t("inspector.motion.playingBadge") }}
                </span>
              </div>
              <span class="ek-motion-item__category">
                {{ i18n.t(getNodeMotionCategoryLabelKey(item.motionMeta.category)) }}
              </span>
            </div>
          </div>
          <button
            v-if="motions.length >= 2"
            type="button"
            class="ek-motion-item__collapse"
            :aria-expanded="!item.collapsed"
            :aria-label="i18n.t(item.collapsed ? 'inspector.motion.expand' : 'inspector.motion.collapse')"
            @click="toggleCollapsed(item.key)"
          >
            <PhCaretDown v-if="item.collapsed" :size="14" aria-hidden="true" />
            <PhCaretUp v-else :size="14" aria-hidden="true" />
          </button>
        </header>
        <template v-if="!item.collapsed">
        <div class="ek-inspector-grid ek-scene-fields">
          <label v-for="field in item.fields" :key="field.id" class="ek-inspector-field">
            <span>{{ renderFieldLabel(i18n, field) }}</span>
            <NodeMotionKindSelect
              v-if="field.id === 'motion.kind'"
              :value="item.motion.kind"
              :allowed-kinds="item.allowedKinds"
              :disabled="field.disabled"
              :aria-label="renderFieldLabel(i18n, field)"
              :aria-invalid="item.invalidField === field.id || undefined"
              :aria-describedby="item.invalidField === field.id ? `${problemId}-${index}` : undefined"
              :i18n="i18n"
              :on-commit="(value) => commit(index, field.id, value)"
            />
            <InspectorFieldControl v-else :field="field" :i18n="i18n" :invalid="item.invalidField === field.id"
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
        <div v-if="item.motion.kind === 'data-mapping' && item.motion.property === 'flow-color'" class="ek-motion-color-rules">
          <div class="ek-motion-waypoints__header">
            <span>{{ i18n.t("inspector.motion.flowColorRules") }}</span>
            <button type="button" :disabled="playing" @click="addFlowColorRule(index)">
              {{ i18n.t("inspector.motion.addFlowColorRule") }}
            </button>
          </div>
          <small v-if="item.flowColorRules.length === 0" class="ek-motion-hint">
            {{ i18n.t("inspector.motion.flowColorDirectHint") }}
          </small>
          <div v-for="(ruleItem, ruleIndex) in item.flowColorRules" :key="ruleIndex" class="ek-motion-color-rule">
            <div class="ek-motion-color-rule__row">
              <span class="ek-motion-waypoint-index">#{{ ruleIndex + 1 }}</span>
              <InspectorSelect
                :aria-label="i18n.t('inspector.motion.flowColorRuleOperator', { index: ruleIndex + 1 })"
                :disabled="playing"
                :value="ruleItem.rule.operator"
                :i18n="i18n"
                :options="ruleItem.operatorOptions"
                :on-commit="(value) => commitFlowColorRule(index, ruleIndex, 'operator', value)"
              />
              <button
                type="button"
                :aria-label="i18n.t('inspector.motion.removeFlowColorRule', { index: ruleIndex + 1 })"
                :disabled="playing"
                @click="removeFlowColorRule(index, ruleIndex)"
              >
                ×
              </button>
            </div>
            <div class="ek-motion-color-rule__params">
              <InspectorSelect
                v-if="ruleItem.valueOptions"
                :aria-label="i18n.t('inspector.motion.flowColorRuleValue', { index: ruleIndex + 1 })"
                :disabled="playing"
                :value="String(ruleItem.rule.value)"
                :i18n="i18n"
                :options="ruleItem.valueOptions"
                :on-commit="(value) => commitFlowColorRule(index, ruleIndex, 'value', value)"
              />
              <InspectorSelect
                v-else-if="ruleItem.valueKind === 'boolean'"
                :aria-label="i18n.t('inspector.motion.flowColorRuleValue', { index: ruleIndex + 1 })"
                :disabled="playing"
                :value="String(Boolean(ruleItem.rule.value))"
                :i18n="i18n"
                :options="booleanOptions"
                :on-commit="(value) => commitFlowColorRule(index, ruleIndex, 'value', value)"
              />
              <InspectorNumberInput
                v-else-if="ruleItem.valueKind === 'number'"
                :aria-label="i18n.t('inspector.motion.flowColorRuleValue', { index: ruleIndex + 1 })"
                :aria-invalid="(item.invalidFlowColorRule?.ruleIndex === ruleIndex && item.invalidFlowColorRule.field === 'value') || undefined"
                :aria-describedby="item.invalidFlowColorRule?.ruleIndex === ruleIndex && item.invalidFlowColorRule.field === 'value' ? `${problemId}-fcr-${index}` : undefined"
                :disabled="playing"
                :value="typeof ruleItem.rule.value === 'number' ? ruleItem.rule.value : 0"
                :step="1"
                :on-commit="(value) => commitFlowColorRule(index, ruleIndex, 'value', value)"
                @cancel="clearInvalidFlowColorRule(index)"
              />
              <InspectorTextInput
                v-else
                :aria-label="i18n.t('inspector.motion.flowColorRuleValue', { index: ruleIndex + 1 })"
                :aria-invalid="(item.invalidFlowColorRule?.ruleIndex === ruleIndex && item.invalidFlowColorRule.field === 'value') || undefined"
                :aria-describedby="item.invalidFlowColorRule?.ruleIndex === ruleIndex && item.invalidFlowColorRule.field === 'value' ? `${problemId}-fcr-${index}` : undefined"
                :disabled="playing"
                :value="String(ruleItem.rule.value)"
                :on-commit="(value) => commitFlowColorRule(index, ruleIndex, 'value', value)"
                @cancel="clearInvalidFlowColorRule(index)"
              />
              <InspectorNumberInput
                v-if="ruleItem.rule.operator === 'between'"
                :aria-label="i18n.t('inspector.motion.flowColorRuleMax', { index: ruleIndex + 1 })"
                :aria-invalid="(item.invalidFlowColorRule?.ruleIndex === ruleIndex && item.invalidFlowColorRule.field === 'max') || undefined"
                :aria-describedby="item.invalidFlowColorRule?.ruleIndex === ruleIndex && item.invalidFlowColorRule.field === 'max' ? `${problemId}-fcr-${index}` : undefined"
                :disabled="playing"
                :value="ruleItem.rule.max ?? (typeof ruleItem.rule.value === 'number' ? ruleItem.rule.value : 0)"
                :step="1"
                :on-commit="(value) => commitFlowColorRule(index, ruleIndex, 'max', value)"
                @cancel="clearInvalidFlowColorRule(index)"
              />
              <InspectorColorInput
                :aria-label="i18n.t('inspector.motion.flowColorRuleColor', { index: ruleIndex + 1 })"
                :aria-invalid="(item.invalidFlowColorRule?.ruleIndex === ruleIndex && item.invalidFlowColorRule.field === 'color') || undefined"
                :aria-describedby="item.invalidFlowColorRule?.ruleIndex === ruleIndex && item.invalidFlowColorRule.field === 'color' ? `${problemId}-fcr-${index}` : undefined"
                :disabled="playing"
                :value="ruleItem.rule.color"
                :i18n="i18n"
                :on-commit="(value) => commitFlowColorRule(index, ruleIndex, 'color', value)"
                @cancel="clearInvalidFlowColorRule(index)"
              />
            </div>
          </div>
          <small v-if="item.invalidFlowColorRule" :id="`${problemId}-fcr-${index}`" class="ek-inspector-field-problem" role="alert">
            {{ i18n.t(item.invalidFlowColorRule.field === "color" ? "inspector.motion.invalidColor" : item.invalidFlowColorRule.field === "max" ? "inspector.motion.invalidDataMax" : "inspector.motion.invalidDataValue") }}
          </small>
        </div>
        </template>
        <div class="ek-inspector-button-row ek-motion-item__actions">
          <button
            type="button"
            :class="item.itemPlaying ? 'ek-motion-action-btn ek-motion-action-btn--stop' : 'ek-motion-action-btn ek-motion-action-btn--preview'"
            data-ek-discard-draft
            :disabled="!item.itemPlaying && (playing || item.itemState !== 'ready')"
            @click="item.itemPlaying ? runtime?.stopNodeMotionPreview?.() : runtime?.startNodeMotionPreview?.(nodeId, index)"
          >
            <PhStop v-if="item.itemPlaying" :size="13" weight="fill" aria-hidden="true" />
            <PhPlay v-else :size="13" weight="fill" aria-hidden="true" />
            <span>{{ i18n.t(item.itemPlaying ? "inspector.motion.stop" : "inspector.motion.preview") }}</span>
          </button>
          <button
            type="button"
            class="ek-motion-action-btn ek-motion-action-btn--remove"
            data-ek-discard-draft
            :disabled="playing"
            @click="remove(index)"
          >
            <PhTrash :size="13" aria-hidden="true" />
            <span>{{ i18n.t("inspector.motion.remove") }}</span>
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
        <p v-if="item.flowMissing" class="ek-inspector-warning" role="status">
          {{ i18n.t("inspector.motion.flow-missing") }}
        </p>
        <p v-if="item.flowColorTextureOnly" class="ek-inspector-warning" role="status">
          {{ i18n.t("inspector.motion.flow-color-texture-unsupported") }}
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
        <p v-if="item.cameraMissing" class="ek-inspector-warning" role="status">
          {{ i18n.t("inspector.motion.camera-missing") }}
        </p>
        <p v-if="item.uvMaterialSlotMissing" class="ek-inspector-warning" role="status">
          {{ i18n.t("inspector.motion.material-slot-unresolved") }}
        </p>
        <div
          v-if="item.dataInspectorState && (item.dataInspectorState.enumHints.length > 0 || item.dataInspectorState.hintKey || item.showDataRefresh)"
          class="ek-motion-data-status"
        >
          <small v-if="item.dataInspectorState.enumHints.length > 0" class="ek-motion-hint">
            {{ formatEnumHints(item.dataInspectorState.enumHints) }}
          </small>
          <small v-if="item.dataInspectorState.hintKey" class="ek-motion-hint" role="status">
            {{ i18n.t(item.dataInspectorState.hintKey) }}
          </small>
          <div v-if="item.showDataRefresh && item.dataInspectorState.connectionId" class="ek-inspector-button-row">
            <button
              type="button"
              :disabled="playing || item.dataInspectorState.refreshing"
              @click="refreshDataFields(item.dataInspectorState.connectionId)"
            >
              {{ i18n.t("inspector.motion.data-fields-refresh") }}
            </button>
          </div>
        </div>
        <p v-if="item.dataProblemKey" class="ek-inspector-warning" role="status">
          {{ i18n.t(item.dataProblemKey) }}
        </p>
      </article>
      <div class="ek-motion-footer">
        <NodeMotionAddPicker :actions="kindActions" variant="popover" :disabled="playing" :i18n="i18n" @add="add" />
        <button
          v-if="motions.length >= 2"
          type="button"
          :class="allPlaying ? 'ek-motion-action-btn ek-motion-action-btn--stop' : 'ek-motion-action-btn ek-motion-action-btn--preview'"
          data-ek-discard-draft
          :disabled="!allPlaying && (playing || state !== 'ready')"
          @click="allPlaying ? runtime?.stopNodeMotionPreview?.() : runtime?.startNodeMotionPreview?.(nodeId)"
        >
          <PhStop v-if="allPlaying" :size="13" weight="fill" aria-hidden="true" />
          <PhPlay v-else :size="13" weight="fill" aria-hidden="true" />
          <span>{{ i18n.t(allPlaying ? "inspector.motion.stop" : "inspector.motion.previewAll") }}</span>
        </button>
      </div>
      <p v-if="playing" class="ek-inspector-warning" role="status">{{ i18n.t("inspector.motion.playing") }}</p>
    </div>
    <NodeMotionAddPicker v-else :actions="kindActions" variant="inline" :disabled="playing" :i18n="i18n" @add="add" />
    <p v-if="editFailed" class="ek-inspector-field-problem" role="alert">{{ i18n.t("inspector.motion.editFailed") }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch } from "vue";
import { PhCaretDown, PhCaretUp, PhPlay, PhStop, PhTrash } from "@phosphor-icons/vue";
import {
  addExplodeMotionPart, addFlowColorMappingRule, addPathMotionWaypoint, buildExplodePartOptions, buildNodeMotionFields, collectNodeMotionDataConnectionIds, createNodeMotionForNode, getAvailableGlbAnimationClips, getAvailableNodeMotionKindActions, getExplodePartCandidates, getExplodePartStatusForInspector, getFlowColorRuleOperators, getFlowColorRuleValueKind, getFlowColorRuleValueOptions, getNodeMotionCategoryLabelKey, getNodeMotionDataProblemKey, getNodeMotionFieldProblemKey, getNodeMotionKindAction, getNodeMotionPreviewStatusKey, getNodeMotions, getNodeMotionTitleKey, isExplodePartStatusBroken, isNodeMotionCameraViewMissing, isNodeMotionClipMissing, isNodeMotionExplodePartsMissing, isNodeMotionFlowColorTargetTextureOnly, isNodeMotionFlowMissing, isNodeMotionPathMissing, isNodeMotionTargetMissing, isNodeMotionTriggerTargetMissing, isNodeMotionUvMaterialSlotMissing, removeExplodeMotionPart, removeFlowColorMappingRule, removePathMotionWaypoint, resolveNodeMotionDataInspectorState, resolveNodeMotionPreviewStates, updateExplodeMotionPartDirection, updateExplodeMotionPartDistance, updateExplodeMotionPartNode, updateFlowColorMappingRuleField, updateNodeMotionField, updatePathMotionWaypoint,
  type Editor, type EditorDataService, type EditorRuntime, type FlowColorDataMappingMotion, type NodeMotion, type NodeMotionBoundPropertyEnumEntry, type NodeMotionFieldId, type NodeMotionKind, type NodeMotionPreviewState, type SceneSnapshot
} from "@ek-aiot/3d-editor-core";
import { useDeviceRealtimeSubscriptions } from "../composables/use-device-realtime-subscriptions";
import InspectorColorInput from "./InspectorColorInput.vue";
import InspectorFieldControl from "./InspectorFieldControl.vue";
import InspectorNumberInput from "./InspectorNumberInput.vue";
import InspectorSelect from "./InspectorSelect.vue";
import InspectorTextInput from "./InspectorTextInput.vue";
import NodeMotionAddPicker from "./NodeMotionAddPicker.vue";
import NodeMotionKindSelect from "./NodeMotionKindSelect.vue";
import NodeMotionPreviewSvg from "./NodeMotionPreviewSvg.vue";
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
const invalidFlowColorRule = ref<{ index: number; ruleIndex: number; field: "value" | "max" | "color" } | null>(null);
const editFailed = ref(false);
const collapsedKeys = ref<ReadonlySet<string>>(new Set());
const booleanOptions = computed(() => [
  { value: "true", label: props.i18n.t("inspector.option.motion.boolean.true.label") },
  { value: "false", label: props.i18n.t("inspector.option.motion.boolean.false.label") }
]);
const projectionVersion = ref(0);
const dataService = computed<EditorDataService | null>(() => props.editor.getDataService?.() ?? null);
const { version: realtimeVersion } = useDeviceRealtimeSubscriptions(
  dataService,
  () => collectNodeMotionDataConnectionIds(props.snapshot, props.nodeId)
);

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
  void realtimeVersion.value;
  const service = dataService.value;
  const { playing: currentPlaying, items: previewItems } = previewState.value;
  const availableClips = glbClips.value;
  return props.motions.map((motion, index) => {
    const { itemState, itemPlaying } = previewItems[index]!;
    const pathMissing = isNodeMotionPathMissing(props.snapshot, props.nodeId, motion);
    const flowMissing = isNodeMotionFlowMissing(props.snapshot, props.nodeId, motion);
    const flowColorTextureOnly = isNodeMotionFlowColorTargetTextureOnly(props.snapshot, props.nodeId, motion);
    const targetMissing = isNodeMotionTargetMissing(props.snapshot, props.nodeId, motion);
    const clipMissing = isNodeMotionClipMissing(props.snapshot, props.nodeId, motion, props.runtime);
    const partsMissing = isNodeMotionExplodePartsMissing(props.snapshot, motion, props.runtime);
    const cameraMissing = isNodeMotionCameraViewMissing(props.snapshot, motion);
    const uvMaterialSlotMissing = isNodeMotionUvMaterialSlotMissing(props.snapshot, props.nodeId, motion);
    const dataInspectorState = resolveNodeMotionDataInspectorState(props.snapshot, props.nodeId, motion, { dataService: service });
    const showDataRefresh = Boolean(
      dataInspectorState
      && dataInspectorState.configStatus === "ok"
      && dataInspectorState.canRefresh
      && dataInspectorState.connectionId
      && service
    );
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
    const flowColorRules = motion.kind === "data-mapping" && motion.property === "flow-color"
      ? (motion.colorRules ?? []).map((rule) => {
        const allowed = getFlowColorRuleOperators(props.snapshot, props.nodeId, motion, { dataService: service });
        const operators = allowed.includes(rule.operator) ? allowed : [...allowed, rule.operator];
        return {
          rule,
          valueOptions: getFlowColorRuleValueOptions(rule, props.snapshot, props.nodeId, motion, { dataService: service }),
          valueKind: getFlowColorRuleValueKind(rule, props.snapshot, props.nodeId, motion, { dataService: service }),
          operatorOptions: operators.map((op) => ({
            value: op,
            label: props.i18n.t(`inspector.option.motion.dataOperator.${op}.label`)
          }))
        };
      })
      : [];
    const canAddExplodePart = motion.kind === "explode"
      ? getExplodePartCandidates(props.snapshot, props.nodeId, props.runtime).some(
        (candidate) => !motion.parts.some((part) => part.nodeId === candidate.value)
      )
      : false;
    const itemKey = motion.id ?? `${index}:${motion.kind}`;
    const fields = buildNodeMotionFields(motion, currentPlaying ? "playing" : itemState, {
      snapshot: props.snapshot,
      nodeId: props.nodeId,
      runtime: props.runtime,
      glbClips: availableClips,
      dataService: service
    });
    const kindField = fields.find((field) => field.id === "motion.kind");
    const allowedKinds = (kindField?.options ?? []).map((option) => option.value as NodeMotionKind);
    return {
      key: itemKey,
      motion,
      motionMeta: getNodeMotionKindAction(motion.kind),
      allowedKinds,
      collapsed: props.motions.length >= 2 && collapsedKeys.value.has(itemKey),
      itemState,
      itemPlaying,
      invalidField: invalidTarget.value?.index === index ? invalidTarget.value.field : null,
      invalidWaypoint: invalidWaypoint.value?.index === index ? invalidWaypoint.value : null,
      invalidExplodePart: invalidExplodePart.value?.index === index ? invalidExplodePart.value : null,
      invalidFlowColorRule: invalidFlowColorRule.value?.index === index ? invalidFlowColorRule.value : null,
      triggerTargetMissing: isNodeMotionTriggerTargetMissing(props.snapshot, motion),
      pathMissing,
      flowMissing,
      flowColorTextureOnly,
      targetMissing,
      clipMissing,
      partsMissing,
      cameraMissing,
      uvMaterialSlotMissing,
      explodeParts,
      flowColorRules,
      canAddExplodePart,
      dataInspectorState,
      showDataRefresh,
      previewStatusKey: getNodeMotionPreviewStatusKey(currentPlaying, itemState, { pathMissing, flowMissing, flowColorTextureOnly, targetMissing, clipMissing, partsMissing, cameraMissing, uvMaterialSlotMissing }),
      dataProblemKey: getNodeMotionDataProblemKey(props.snapshot, props.nodeId, motion),
      fields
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

function toggleCollapsed(itemKey: string) {
  const next = new Set(collapsedKeys.value);
  if (next.has(itemKey)) next.delete(itemKey);
  else next.add(itemKey);
  collapsedKeys.value = next;
}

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

function clearInvalidFlowColorRule(index: number) {
  if (invalidFlowColorRule.value?.index === index) {
    invalidFlowColorRule.value = null;
  }
}

function save(next: readonly NodeMotion[]) {
  const result = props.editor.dispatch({ type: "set-node-motions", nodeId: props.nodeId, motions: next });
  if (result.ok) {
    invalidTarget.value = null;
    invalidWaypoint.value = null;
    invalidExplodePart.value = null;
    invalidFlowColorRule.value = null;
  }
  editFailed.value = !result.ok;
  return result.ok;
}

function add(kind: NodeMotionKind) {
  const latest = props.editor.getSnapshot();
  const current = getNodeMotions(latest.nodes[props.nodeId]);
  return save([...current, createNodeMotionForNode(kind, latest, props.nodeId, { runtime: props.runtime, dataService: dataService.value })]);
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
  const next = updateNodeMotionField(current, field, input, { nodeId: props.nodeId, snapshot: latest, runtime: props.runtime, dataService: dataService.value });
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

function updateFlowColorMotion(
  index: number,
  updater: (motion: FlowColorDataMappingMotion, latest: SceneSnapshot) => NodeMotion | null
) {
  const latest = props.editor.getSnapshot();
  const currentList = getNodeMotions(latest.nodes[props.nodeId]);
  const current = currentList[index];
  if (!current || current.kind !== "data-mapping" || current.property !== "flow-color") return false;
  const next = updater(current, latest);
  if (next === null) return false;
  return save(currentList.map((entry, entryIndex) => entryIndex === index ? next : entry));
}

function addFlowColorRule(index: number) {
  return updateFlowColorMotion(index, (current, latest) => addFlowColorMappingRule(current, latest, props.nodeId, { dataService: dataService.value }));
}

function commitFlowColorRule(
  index: number,
  ruleIndex: number,
  field: "operator" | "value" | "max" | "color",
  input: string
) {
  return updateFlowColorMotion(index, (current, latest) => {
    const next = updateFlowColorMappingRuleField(current, ruleIndex, field, input, { snapshot: latest, nodeId: props.nodeId, dataService: dataService.value });
    if (field !== "operator") {
      invalidFlowColorRule.value = next ? null : { index, ruleIndex, field };
    }
    return next;
  });
}

function removeFlowColorRule(index: number, ruleIndex: number) {
  return updateFlowColorMotion(index, (current) => removeFlowColorMappingRule(current, ruleIndex));
}

function refreshDataFields(connectionId: string): void {
  void dataService.value?.refreshDeviceRealtime(connectionId);
}

function formatEnumHints(entries: readonly NodeMotionBoundPropertyEnumEntry[]): string {
  return entries.map((entry) => `${String(entry.value)}: ${entry.desc}`).join(" · ");
}
</script>
