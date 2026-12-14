<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from "vue";
import { PhCheck, PhMagnifyingGlass, PhX } from "@phosphor-icons/vue";
import {
  filterNodeMotionKindActions,
  getAvailableNodeMotionCategories,
  getNodeMotionCategoryLabelKey,
  groupNodeMotionKindActions,
  type NodeMotionCategory,
  type NodeMotionKind,
  type NodeMotionKindAction
} from "@ek-aiot/3d-editor-core";
import NodeMotionPreviewSvg from "./NodeMotionPreviewSvg.vue";
import type { InspectorI18n } from "./inspector-i18n";

const props = defineProps<{
  actions: readonly NodeMotionKindAction[];
  mode: "add" | "select";
  selectedKind?: NodeMotionKind;
  disabled?: boolean;
  listboxLabel?: string;
  compactColumns?: boolean;
  autoFocusSearch?: boolean;
  i18n: InspectorI18n;
}>();

const emit = defineEmits<{
  select: [kind: NodeMotionKind];
}>();

const category = ref<NodeMotionCategory | "all">("all");
const query = ref("");
const searchInputRef = ref<HTMLInputElement | null>(null);

onMounted(() => {
  if (props.autoFocusSearch) {
    void nextTick(() => searchInputRef.value?.focus());
  }
});

const categories = computed(() => getAvailableNodeMotionCategories(props.actions));
const effectiveCategory = computed<NodeMotionCategory | "all">(() =>
  category.value !== "all" && !categories.value.includes(category.value) ? "all" : category.value
);
const categoryCounts = computed(() => {
  const counts = new Map<NodeMotionCategory, number>();
  for (const action of props.actions) {
    counts.set(action.category, (counts.get(action.category) ?? 0) + 1);
  }
  return counts;
});
const filtered = computed(() =>
  filterNodeMotionKindActions(props.actions, {
    category: effectiveCategory.value,
    query: query.value,
    translate: (key) => props.i18n.t(key as Parameters<InspectorI18n["t"]>[0])
  })
);
const showGrouped = computed(() => effectiveCategory.value === "all" && query.value.trim().length === 0);
const groups = computed(() => (showGrouped.value ? groupNodeMotionKindActions(filtered.value) : []));

function resetFilters() {
  category.value = "all";
  query.value = "";
}

function handleOptionKeydown(kind: NodeMotionKind, event: KeyboardEvent) {
  if (props.mode !== "select") return;
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    emit("select", kind);
  }
}
</script>

<template>
  <div :class="compactColumns ? 'ek-motion-catalog ek-motion-catalog--inline' : 'ek-motion-catalog'">
    <div class="ek-motion-catalog__controls">
      <div class="ek-motion-search">
        <PhMagnifyingGlass class="ek-motion-search__icon" :size="14" aria-hidden="true" />
        <input
          ref="searchInputRef"
          v-model="query"
          type="search"
          :disabled="disabled"
          :aria-label="i18n.t('inspector.motion.pickerSearchLabel')"
          :placeholder="i18n.t('inspector.motion.pickerSearchPlaceholder')"
          class="ek-motion-search__input"
        />
        <button
          v-if="query.length > 0"
          type="button"
          class="ek-motion-search__clear"
          :aria-label="i18n.t('inspector.motion.pickerClearSearch')"
          @click="query = ''"
        >
          <PhX :size="12" aria-hidden="true" />
        </button>
      </div>
      <div v-if="categories.length > 1" class="ek-motion-categories" role="tablist" :aria-label="i18n.t('inspector.motion.pickerTitle')">
        <button
          type="button"
          role="tab"
          :aria-selected="effectiveCategory === 'all'"
          :disabled="disabled"
          class="ek-motion-category-pill"
          @click="category = 'all'"
        >
          <span>{{ i18n.t("inspector.motion.pickerCategoryAll") }}</span>
          <span class="ek-motion-category-pill__count" aria-hidden="true">{{ actions.length }}</span>
        </button>
        <button
          v-for="cat in categories"
          :key="cat"
          type="button"
          role="tab"
          :aria-selected="effectiveCategory === cat"
          :disabled="disabled"
          class="ek-motion-category-pill"
          @click="category = cat"
        >
          <span>{{ i18n.t(getNodeMotionCategoryLabelKey(cat)) }}</span>
          <span class="ek-motion-category-pill__count" aria-hidden="true">{{ categoryCounts.get(cat) ?? 0 }}</span>
        </button>
      </div>
    </div>

    <div
      class="ek-motion-catalog__body"
      :role="mode === 'select' ? 'listbox' : undefined"
      :aria-label="mode === 'select' ? listboxLabel : undefined"
    >
      <div v-if="filtered.length === 0" class="ek-motion-catalog__empty">
        <p>{{ i18n.t("inspector.motion.pickerNoResults") }}</p>
        <button type="button" class="ek-motion-catalog__reset" @click="resetFilters">
          {{ i18n.t("inspector.motion.pickerResetFilters") }}
        </button>
      </div>

      <div v-else-if="showGrouped" class="ek-motion-groups">
        <section v-for="group in groups" :key="group.category" class="ek-motion-group" :data-motion-category="group.category">
          <header class="ek-motion-group__header">
            <span>{{ i18n.t(group.labelKey) }}</span>
            <span class="ek-motion-group__count">{{ group.actions.length }}</span>
          </header>
          <div class="ek-motion-grid">
            <button
              v-for="action in group.actions"
              :key="action.kind"
              type="button"
              :role="mode === 'select' ? 'option' : undefined"
              :aria-selected="mode === 'select' ? action.kind === selectedKind : undefined"
              :aria-label="mode === 'add' ? i18n.t(action.addKey) : undefined"
              :data-ek-value="mode === 'select' ? action.kind : undefined"
              :data-motion-kind="action.kind"
              :data-selected="mode === 'select' && action.kind === selectedKind ? 'true' : undefined"
              :disabled="disabled"
              class="ek-motion-card"
              @click="emit('select', action.kind)"
              @keydown="handleOptionKeydown(action.kind, $event)"
            >
              <span class="ek-motion-card__stage">
                <NodeMotionPreviewSvg :kind="action.kind" size="card" />
                <span v-if="mode === 'select' && action.kind === selectedKind" class="ek-motion-card__check" aria-hidden="true">
                  <PhCheck :size="12" weight="bold" />
                </span>
              </span>
              <span class="ek-motion-card__body">
                <strong class="ek-motion-card__title">{{ i18n.t(action.titleKey) }}</strong>
                <span class="ek-motion-card__desc">{{ i18n.t(action.descriptionKey) }}</span>
              </span>
            </button>
          </div>
        </section>
      </div>

      <div v-else class="ek-motion-grid">
        <button
          v-for="action in filtered"
          :key="action.kind"
          type="button"
          :role="mode === 'select' ? 'option' : undefined"
          :aria-selected="mode === 'select' ? action.kind === selectedKind : undefined"
          :aria-label="mode === 'add' ? i18n.t(action.addKey) : undefined"
          :data-ek-value="mode === 'select' ? action.kind : undefined"
          :data-motion-kind="action.kind"
          :data-selected="mode === 'select' && action.kind === selectedKind ? 'true' : undefined"
          :disabled="disabled"
          class="ek-motion-card"
          @click="emit('select', action.kind)"
          @keydown="handleOptionKeydown(action.kind, $event)"
        >
          <span class="ek-motion-card__stage">
            <NodeMotionPreviewSvg :kind="action.kind" size="card" />
            <span v-if="mode === 'select' && action.kind === selectedKind" class="ek-motion-card__check" aria-hidden="true">
              <PhCheck :size="12" weight="bold" />
            </span>
          </span>
          <span class="ek-motion-card__body">
            <strong class="ek-motion-card__title">{{ i18n.t(action.titleKey) }}</strong>
            <span class="ek-motion-card__desc">{{ i18n.t(action.descriptionKey) }}</span>
          </span>
        </button>
      </div>
    </div>
  </div>
</template>
