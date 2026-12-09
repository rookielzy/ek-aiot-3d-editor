<template>
  <section class="ek-inspector-section">
    <header class="ek-inspector-section__header">
      <h2>{{ resolvedI18n.t("reactWorkbench.inspector.viewportHelpers.title") }}</h2>
      <button type="button" class="ek-inspector-compact-action" @click="resetDefaults">
        {{ resolvedI18n.t("reactWorkbench.inspector.viewportHelpers.reset.label") }}
      </button>
    </header>
    <details class="ek-inspector-fold" open>
      <summary>{{ resolvedI18n.t("reactWorkbench.inspector.viewportHelpers.grid.title") }}</summary>
      <SceneInspectorFields
        :fields="fields.grid"
        target-key="viewport-helpers-grid"
        :problem="fieldProblem"
        :i18n="resolvedI18n"
        :on-commit="(fieldId, value) => commit(fieldId as ViewportHelperFieldId, value)"
        @reset-field="clearField"
      />
    </details>
    <details class="ek-inspector-fold" open>
      <summary>{{ resolvedI18n.t("reactWorkbench.inspector.viewportHelpers.floor.title") }}</summary>
      <SceneInspectorFields
        :fields="fields.floor"
        target-key="viewport-helpers-floor"
        :problem="fieldProblem"
        :i18n="resolvedI18n"
        :on-commit="(fieldId, value) => commit(fieldId as ViewportHelperFieldId, value)"
        @reset-field="clearField"
      />
    </details>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, toRaw, watchEffect } from "vue";
import {
  applyViewportHelperFieldEdit,
  buildViewportHelpersInspectorFields,
  type Editor,
  type InspectorCommandProblem,
  type ViewportHelperFieldId,
  type ViewportHelperStateSnapshot
} from "@ek-aiot/3d-editor-core";
import { getViewportHelperStore, subscribeViewportHelperStore } from "../composables/viewport-helper-store";
import { DEFAULT_INSPECTOR_I18N, type InspectorI18n } from "./inspector-i18n";
import SceneInspectorFields from "./SceneInspectorFields.vue";

const props = defineProps<{
  editor: Editor;
  i18n?: InspectorI18n;
}>();

const resolvedI18n = computed(() => props.i18n ?? DEFAULT_INSPECTOR_I18N);
const store = computed(() => getViewportHelperStore(toRaw(props.editor)));
const helperState = shallowRef<ViewportHelperStateSnapshot>(store.value.get());
const fieldProblem = ref<InspectorCommandProblem | null>(null);

watchEffect((onCleanup) => {
  const editor = toRaw(props.editor);
  const currentStore = store.value;
  helperState.value = currentStore.get();
  const unsubscribe = subscribeViewportHelperStore(editor, currentStore, (nextState) => {
    helperState.value = nextState;
  });
  onCleanup(unsubscribe);
});

const fields = computed(() => buildViewportHelpersInspectorFields(helperState.value));

function commit(fieldId: ViewportHelperFieldId, value: string): boolean {
  fieldProblem.value = null;
  const result = applyViewportHelperFieldEdit(store.value, fieldId, value);
  if (!result.ok) {
    fieldProblem.value = result.problem;
    return false;
  }
  return true;
}

function clearField(fieldId: string): void {
  if (fieldProblem.value?.fieldId === fieldId) {
    fieldProblem.value = null;
  }
}

function resetDefaults(): void {
  fieldProblem.value = null;
  store.value.resetSettings();
}
</script>
