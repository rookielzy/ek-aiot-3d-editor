<!-- Adapted from shadcn-vue (MIT): https://www.shadcn-vue.com/r/styles/new-york/popover.json -->
<script setup lang="ts">
import { PopoverContent, PopoverPortal } from "reka-ui";
import type { CSSProperties } from "vue";
import { cn } from "./utils";
import "./ui.css";
defineOptions({ inheritAttrs: false });
withDefaults(defineProps<{
  theme?: CSSProperties;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  sideOffset?: number;
  collisionPadding?: number;
  contentClass?: string;
}>(), {
  align: "start",
  sideOffset: 4,
  collisionPadding: 8
});
</script>

<template>
  <PopoverPortal>
    <PopoverContent
      v-bind="$attrs"
      :style="theme"
      :side="side"
      :align="align"
      :side-offset="sideOffset"
      :collision-padding="collisionPadding"
      :class="cn('ek-ui-scope ek-ui-popup ek-ui-popover', contentClass)"
    >
      <slot />
    </PopoverContent>
  </PopoverPortal>
</template>
