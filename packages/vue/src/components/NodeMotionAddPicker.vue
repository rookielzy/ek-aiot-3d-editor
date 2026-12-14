<script setup lang="ts">
import { ref, type CSSProperties } from "vue";
import { PopoverRoot, PopoverTrigger } from "reka-ui";
import { PhPlus, PhSparkle, PhX } from "@phosphor-icons/vue";
import type { NodeMotionKind, NodeMotionKindAction } from "@ek-aiot/3d-editor-core";
import PopoverContent from "./ui/PopoverContent.vue";
import { getPortalTheme } from "./ui/utils";
import NodeMotionCatalog from "./NodeMotionCatalog.vue";
import type { InspectorI18n } from "./inspector-i18n";

const props = defineProps<{
  actions: readonly NodeMotionKindAction[];
  variant: "inline" | "popover";
  disabled?: boolean;
  i18n: InspectorI18n;
}>();

const emit = defineEmits<{
  add: [kind: NodeMotionKind];
}>();

const triggerRef = ref<HTMLButtonElement | null>(null);
const open = ref(false);
const theme = ref<CSSProperties>({});
const side = ref<"left" | "top" | "bottom">("left");
const sideOffset = ref(12);

function handleOpenChange(next: boolean) {
  if (next) {
    theme.value = getPortalTheme(triggerRef.value);
    const rect = triggerRef.value?.getBoundingClientRect();
    const inspectorRect = triggerRef.value?.closest(".ek-inspector")?.getBoundingClientRect();
    const leftClearance = inspectorRect ? inspectorRect.left : (rect?.left ?? 0);
    if (leftClearance >= 340) {
      side.value = "left";
      sideOffset.value = inspectorRect && rect ? Math.max(10, Math.round(rect.left - inspectorRect.left) + 12) : 12;
    } else {
      side.value = "top";
      sideOffset.value = 8;
    }
  }
  open.value = next;
}

function handlePick(kind: NodeMotionKind) {
  emit("add", kind);
  open.value = false;
}
</script>

<template>
  <div v-if="variant === 'inline'" class="ek-motion-inline-picker">
    <header class="ek-motion-inline-picker__header">
      <div class="ek-motion-inline-picker__title-row">
        <PhSparkle :size="14" weight="fill" class="ek-motion-inline-picker__sparkle" aria-hidden="true" />
        <h2>{{ i18n.t("inspector.motion.pickerEmptyTitle") }}</h2>
      </div>
      <p class="ek-motion-inline-picker__subtitle">{{ i18n.t("inspector.motion.pickerSubtitle") }}</p>
    </header>
    <NodeMotionCatalog
      :actions="actions"
      mode="add"
      :disabled="disabled"
      compact-columns
      :i18n="i18n"
      @select="emit('add', $event)"
    />
  </div>

  <PopoverRoot v-else :open="open" @update:open="handleOpenChange">
    <PopoverTrigger as-child>
      <button
        ref="triggerRef"
        type="button"
        :disabled="disabled"
        class="ek-motion-add-trigger"
        :aria-expanded="open"
      >
        <PhPlus :size="14" weight="bold" aria-hidden="true" />
        <span>{{ i18n.t("inspector.motion.addMotion") }}</span>
      </button>
    </PopoverTrigger>
    <PopoverContent
      :theme="theme"
      :side="side"
      :align="side === 'left' ? 'end' : 'center'"
      :side-offset="sideOffset"
      :collision-padding="12"
      content-class="ek-motion-picker-popover"
    >
      <header class="ek-motion-picker-popover__header">
        <div>
          <h3>{{ i18n.t("inspector.motion.pickerTitle") }}</h3>
          <p>{{ i18n.t("inspector.motion.pickerSubtitle") }}</p>
        </div>
        <button
          type="button"
          class="ek-motion-picker-popover__close"
          :aria-label="i18n.t('inspector.motion.pickerClose')"
          @click="open = false"
        >
          <PhX :size="14" aria-hidden="true" />
        </button>
      </header>
      <NodeMotionCatalog
        :actions="actions"
        mode="add"
        :disabled="disabled"
        auto-focus-search
        :i18n="i18n"
        @select="handlePick"
      />
    </PopoverContent>
  </PopoverRoot>
</template>
