<template>
  <section class="ek-inspector-section">
    <header class="ek-inspector-section__header">
      <h2>{{ t("dataBinding.section.label") }}</h2>
    </header>
    <p v-if="content === 'empty'" class="ek-inspector-empty">{{ t("dataBinding.empty.selection") }}</p>
    <p v-else-if="content === 'multi'" class="ek-inspector-empty">{{ t("dataBinding.empty.multi") }}</p>
    <DataBindingForm
      v-else-if="content === 'form' && context && bindableNodeId"
      :key="bindableNodeId"
      :context="context"
      :node-id="bindableNodeId"
      :active="active"
      @open-data-sources="emit('openDataSources')"
    />
    <p v-else-if="unsupportedKey" class="ek-inspector-empty">{{ t(unsupportedKey) }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { isBindableDeviceNode, type SceneSnapshot } from "@ek-aiot/3d-editor-core";
import type { ResolvedWorkbenchContext } from "../composables/use-workbench";
import type { InspectorI18n } from "./inspector-i18n";
import DataBindingForm from "./DataBindingForm.vue";

const props = withDefaults(defineProps<{
  context?: ResolvedWorkbenchContext;
  snapshot: SceneSnapshot;
  selection: { count: number; nodeId: string | null };
  active?: boolean;
  i18n: InspectorI18n;
}>(), { active: true });

const emit = defineEmits<{
  openDataSources: [];
}>();

const t = (message: Parameters<InspectorI18n["t"]>[0], values?: Parameters<InspectorI18n["t"]>[1]) =>
  props.i18n.t(message, values);

const node = computed(() =>
  props.selection.nodeId ? props.snapshot.nodes[props.selection.nodeId] ?? null : null
);
const bindableNodeId = computed(() =>
  node.value && isBindableDeviceNode(node.value) ? node.value.id : null
);
const content = computed(() => {
  if (props.selection.count === 0 || !node.value) {
    return "empty";
  }
  if (props.selection.count > 1) {
    return "multi";
  }
  if (isBindableDeviceNode(node.value)) {
    return props.context ? "form" : "empty";
  }
  return "unsupported";
});
const unsupportedKey = computed(() => {
  if (content.value !== "unsupported" || !node.value) return null;
  if (node.value.kind === "group") return "dataBinding.unsupported.group";
  if (node.value.kind === "light") return "dataBinding.unsupported.light";
  if (node.value.kind === "data-display") return "dataBinding.unsupported.dataDisplay";
  return "dataBinding.unsupported.camera";
});
</script>
