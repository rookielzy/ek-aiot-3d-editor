import { createElement, memo, useId, useMemo, type ReactNode } from "react";
import {
  getNodeMotionPreviewSvg,
  type MotionPreviewSvgNode,
  type NodeMotionKind
} from "@ek-aiot/3d-editor-core";

export interface NodeMotionPreviewSvgProps {
  kind: NodeMotionKind;
  size?: "card" | "compact" | "badge";
  className?: string;
}

function renderSvgNode(node: MotionPreviewSvgNode, key: string): ReactNode {
  const children = node.children?.map((child, index) => renderSvgNode(child, `${key}-${index}`));
  return createElement(node.tag, { ...(node.attrs ?? {}), key }, children);
}

export const NodeMotionPreviewSvg = memo(function NodeMotionPreviewSvg({ kind, size = "card", className }: NodeMotionPreviewSvgProps) {
  const idPrefix = useId();
  const spec = useMemo(() => getNodeMotionPreviewSvg(kind, idPrefix), [kind, idPrefix]);
  return (
    <span
      className={className ? `ek-motion-preview ek-motion-preview--${size} ${className}` : `ek-motion-preview ek-motion-preview--${size}`}
      data-motion-preview={kind}
      aria-hidden="true"
    >
      <svg
        className="ek-motion-preview__svg"
        viewBox={spec.viewBox}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {spec.children.map((node, index) => renderSvgNode(node, `${kind}-${index}`))}
      </svg>
    </span>
  );
});
