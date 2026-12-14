<script lang="ts">
import { computed, defineComponent, h, useId, type PropType, type VNode } from "vue";
import {
  getNodeMotionPreviewSvg,
  type MotionPreviewSvgAttrs,
  type MotionPreviewSvgNode,
  type NodeMotionKind
} from "@ek-aiot/3d-editor-core";

const VUE_SVG_ATTR_NAMES: Readonly<Record<string, string>> = {
  className: "class",
  strokeWidth: "stroke-width",
  strokeDasharray: "stroke-dasharray",
  strokeDashoffset: "stroke-dashoffset",
  strokeLinecap: "stroke-linecap",
  strokeLinejoin: "stroke-linejoin",
  strokeOpacity: "stroke-opacity",
  fillOpacity: "fill-opacity",
  stopColor: "stop-color",
  stopOpacity: "stop-opacity",
  clipPath: "clip-path"
};

function toVueSvgAttrs(attrs: MotionPreviewSvgAttrs | undefined): Record<string, string | number> | null {
  if (!attrs) return null;
  const mapped: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(attrs)) {
    mapped[VUE_SVG_ATTR_NAMES[key] ?? key] = value;
  }
  return mapped;
}

function renderSvgNode(node: MotionPreviewSvgNode): VNode {
  const children = node.children?.map(renderSvgNode);
  return h(node.tag, toVueSvgAttrs(node.attrs), children);
}

export default defineComponent({
  name: "NodeMotionPreviewSvg",
  props: {
    kind: {
      type: String as PropType<NodeMotionKind>,
      required: true
    },
    size: {
      type: String as PropType<"card" | "compact" | "badge">,
      default: "card"
    }
  },
  setup(props) {
    const idPrefix = useId();
    const spec = computed(() => getNodeMotionPreviewSvg(props.kind, idPrefix));
    return () =>
      h(
        "span",
        {
          class: `ek-motion-preview ek-motion-preview--${props.size}`,
          "data-motion-preview": props.kind,
          "aria-hidden": "true"
        },
        [
          h(
            "svg",
            {
              class: "ek-motion-preview__svg",
              viewBox: spec.value.viewBox,
              fill: "none",
              xmlns: "http://www.w3.org/2000/svg"
            },
            spec.value.children.map(renderSvgNode)
          )
        ]
      );
  }
});
</script>
