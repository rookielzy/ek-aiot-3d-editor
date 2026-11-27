import { createDisplayMessageDescriptor } from "../i18n/display-messages";
import type { NodeMotionPreviewState } from "../runtime/editor-runtime";
import {
  createDefaultNodeMotion,
  isNodeMotionAxis,
  isNodeMotionDegrees,
  isNodeMotionDistance,
  isNodeMotionDuration,
  isNodeMotionEasing,
  isNodeMotionKind,
  isNodeMotionSpeed,
  NODE_MOTION_AXES,
  NODE_MOTION_EASINGS,
  NODE_MOTION_KINDS,
  supportsNodeMotion,
  type NodeMotion,
  type NodeMotionEasing,
  type NodeMotionKind
} from "../snapshot/node-motion";
import type { SceneSnapshot } from "../snapshot/types";
import { numberField, selectField } from "./fields";

export type NodeMotionFieldId =
  | "motion.kind"
  | "motion.axis"
  | "motion.parentAxis"
  | "motion.speed"
  | "motion.degrees"
  | "motion.distance"
  | "motion.duration"
  | "motion.easing";

export const NODE_MOTION_KIND_ACTIONS = [
  { kind: "continuous-spin", titleKey: "inspector.motion.spin", addKey: "inspector.motion.add" },
  { kind: "ping-pong-translation", titleKey: "inspector.motion.pingPong", addKey: "inspector.motion.addPingPong" },
  { kind: "fixed-rotation", titleKey: "inspector.motion.fixedRotation", addKey: "inspector.motion.addFixedRotation" }
] as const;

export function getNodeMotionTitleKey(kind: NodeMotionKind) {
  return (NODE_MOTION_KIND_ACTIONS.find((action) => action.kind === kind) ?? NODE_MOTION_KIND_ACTIONS[0]).titleKey;
}

export function getSelectedNodeForMotion(snapshot: SceneSnapshot) {
  if (snapshot.selection.nodeIds.length !== 1 || !snapshot.selection.nodeId) return null;
  const node = snapshot.nodes[snapshot.selection.nodeId];
  return supportsNodeMotion(node) ? node : null;
}

export function buildNodeMotionFields(motion: NodeMotion, state: NodeMotionPreviewState) {
  const locked = state === "playing";
  const axisOptions = NODE_MOTION_AXES.map((axis) => ({ value: axis, label: axis.toUpperCase() }));
  const kindField = {
    ...selectField("motion.kind", "Motion type", motion.kind, NODE_MOTION_KINDS.map(motionKindOption), locked),
    id: "motion.kind" as const
  };
  if (motion.kind === "ping-pong-translation") {
    return [
      kindField,
      { ...selectField("motion.parentAxis", "Parent axis", motion.axis, axisOptions, locked), id: "motion.parentAxis" as const },
      { ...numberField("motion.distance", "Distance (units)", motion.distance, { disabled: locked, step: 0.1 }), id: "motion.distance" as const },
      { ...numberField("motion.duration", "One-way duration (s)", motion.durationSeconds, { disabled: locked, min: 0.1, step: 0.1 }), id: "motion.duration" as const }
    ];
  }
  if (motion.kind === "fixed-rotation") {
    return [
      kindField,
      { ...selectField("motion.axis", "Local axis", motion.axis, axisOptions, locked), id: "motion.axis" as const },
      { ...numberField("motion.degrees", "Target angle (°)", motion.degrees, { disabled: locked, step: 1 }), id: "motion.degrees" as const },
      {
        ...numberField("motion.duration", "Duration (s)", motion.durationSeconds, { disabled: locked, min: 0.1, step: 0.1 }),
        labelDescriptor: createDisplayMessageDescriptor({
          namespace: "inspector",
          path: "field.motion.fixedDuration",
          field: "label",
          fallback: "Duration (s)",
          values: { fieldId: "motion.fixedDuration" }
        }),
        id: "motion.duration" as const
      },
      { ...selectField("motion.easing", "Easing", motion.easing, NODE_MOTION_EASINGS.map(motionEasingOption), locked), id: "motion.easing" as const }
    ];
  }
  return [
    kindField,
    { ...selectField("motion.axis", "Local axis", motion.axis, axisOptions, locked), id: "motion.axis" as const },
    { ...numberField("motion.speed", "Speed (°/s)", motion.degreesPerSecond, { disabled: locked, step: 1 }), id: "motion.speed" as const }
  ];
}

export function updateNodeMotionField(motion: NodeMotion, field: NodeMotionFieldId, input: string): NodeMotion | null {
  if (field === "motion.kind") {
    if (!isNodeMotionKind(input)) return null;
    return input === motion.kind ? motion : createDefaultNodeMotion(input);
  }
  if (field === "motion.axis" || field === "motion.parentAxis") {
    return isNodeMotionAxis(input) ? { ...motion, axis: input } : null;
  }
  if (motion.kind === "fixed-rotation" && field === "motion.easing") {
    return isNodeMotionEasing(input) ? { ...motion, easing: input } : null;
  }
  const value = Number(input);
  if (motion.kind === "continuous-spin") {
    return field === "motion.speed" && isNodeMotionSpeed(value) ? { ...motion, degreesPerSecond: value } : null;
  }
  if (motion.kind === "fixed-rotation") {
    if (field === "motion.degrees") return isNodeMotionDegrees(value) ? { ...motion, degrees: value } : null;
    if (field === "motion.duration") return isNodeMotionDuration(value) ? { ...motion, durationSeconds: value } : null;
    return null;
  }
  if (field === "motion.distance") {
    return isNodeMotionDistance(value) ? { ...motion, distance: value } : null;
  }
  if (field === "motion.duration") {
    return isNodeMotionDuration(value) ? { ...motion, durationSeconds: value } : null;
  }
  return null;
}

export function getNodeMotionFieldProblemKey(field: NodeMotionFieldId) {
  if (field === "motion.distance") return "inspector.motion.invalidDistance" as const;
  if (field === "motion.degrees") return "inspector.motion.invalidDegrees" as const;
  if (field === "motion.duration") return "inspector.motion.invalidDuration" as const;
  return "inspector.motion.invalidSpeed" as const;
}

function motionKindOption(kind: NodeMotionKind) {
  const label = kind === "ping-pong-translation"
    ? "Ping-pong translation"
    : kind === "fixed-rotation"
      ? "Fixed-angle rotation"
      : "Continuous spin";
  return {
    value: kind,
    label,
    labelDescriptor: createDisplayMessageDescriptor({
      namespace: "inspector",
      path: `option.motion.kind.${kind}`,
      field: "label",
      fallback: label,
      values: { kind }
    })
  };
}

function motionEasingOption(easing: NodeMotionEasing) {
  const labels: Record<NodeMotionEasing, string> = {
    linear: "Linear",
    "ease-in": "Ease in",
    "ease-out": "Ease out",
    "ease-in-out": "Ease in-out"
  };
  const label = labels[easing];
  return {
    value: easing,
    label,
    labelDescriptor: createDisplayMessageDescriptor({
      namespace: "inspector",
      path: `option.motion.easing.${easing}`,
      field: "label",
      fallback: label,
      values: { easing }
    })
  };
}

export const NODE_MOTION_INSPECTOR_MESSAGES = {
  en: {
    "inspector.motion.tab": "Motion",
    "inspector.motion.add": "Add continuous spin",
    "inspector.motion.addPingPong": "Add ping-pong translation",
    "inspector.motion.addFixedRotation": "Add fixed-angle rotation",
    "inspector.motion.spin": "Continuous spin",
    "inspector.motion.pingPong": "Ping-pong translation",
    "inspector.motion.fixedRotation": "Fixed-angle rotation",
    "inspector.motion.remove": "Remove",
    "inspector.motion.preview": "Preview",
    "inspector.motion.stop": "Stop",
    "inspector.motion.playing": "Preview playing. Motion and transform editing are locked.",
    "inspector.motion.unavailable": "Open a viewport to preview motion.",
    "inspector.motion.loading": "Waiting for the viewport to finish loading the scene.",
    "inspector.motion.asset-unavailable": "The model is unavailable for preview.",
    "inspector.motion.target-unresolved": "The GLB target could not be resolved for preview.",
    "inspector.motion.target-not-transformable": "The GLB target cannot be transformed independently.",
    "inspector.motion.invalidSpeed": "Enter a finite, nonzero speed. Use a negative value to reverse direction.",
    "inspector.motion.invalidDegrees": "Enter a finite, nonzero target angle. Use a negative value to rotate in the opposite direction.",
    "inspector.motion.invalidDistance": "Enter a finite, nonzero distance. Use a negative value to move in the opposite direction.",
    "inspector.motion.invalidDuration": "Enter a finite duration greater than zero.",
    "inspector.motion.editFailed": "Could not apply the motion edit.",
    "inspector.field.motion.kind.label": "Motion type",
    "inspector.field.motion.axis.label": "Local axis",
    "inspector.field.motion.parentAxis.label": "Parent axis",
    "inspector.field.motion.speed.label": "Speed (°/s)",
    "inspector.field.motion.degrees.label": "Target angle (°)",
    "inspector.field.motion.distance.label": "Distance (units)",
    "inspector.field.motion.duration.label": "One-way duration (s)",
    "inspector.field.motion.fixedDuration.label": "Duration (s)",
    "inspector.field.motion.easing.label": "Easing",
    "inspector.option.motion.kind.continuous-spin.label": "Continuous spin",
    "inspector.option.motion.kind.ping-pong-translation.label": "Ping-pong translation",
    "inspector.option.motion.kind.fixed-rotation.label": "Fixed-angle rotation",
    "inspector.option.motion.easing.linear.label": "Linear",
    "inspector.option.motion.easing.ease-in.label": "Ease in",
    "inspector.option.motion.easing.ease-out.label": "Ease out",
    "inspector.option.motion.easing.ease-in-out.label": "Ease in-out"
  },
  "zh-CN": {
    "inspector.motion.tab": "动效",
    "inspector.motion.add": "添加持续自转",
    "inspector.motion.addPingPong": "添加往返移动",
    "inspector.motion.addFixedRotation": "添加定角旋转",
    "inspector.motion.spin": "持续自转",
    "inspector.motion.pingPong": "往返移动",
    "inspector.motion.fixedRotation": "定角旋转",
    "inspector.motion.remove": "移除",
    "inspector.motion.preview": "预览",
    "inspector.motion.stop": "停止",
    "inspector.motion.playing": "正在预览。动效参数和变换编辑已锁定。",
    "inspector.motion.unavailable": "打开视口后即可预览动效。",
    "inspector.motion.loading": "正在等待视口加载场景。",
    "inspector.motion.asset-unavailable": "模型暂不可用，无法预览。",
    "inspector.motion.target-unresolved": "无法解析 GLB 子节点，暂时无法预览。",
    "inspector.motion.target-not-transformable": "此 GLB 子节点无法独立变换。",
    "inspector.motion.invalidSpeed": "请输入有限的非零转速。负值表示反向旋转。",
    "inspector.motion.invalidDegrees": "请输入有限的非零目标角度。负值表示反方向旋转。",
    "inspector.motion.invalidDistance": "请输入有限的非零位移。负值表示沿该轴反方向移动。",
    "inspector.motion.invalidDuration": "请输入有限且大于零的时长。",
    "inspector.motion.editFailed": "无法应用动效修改。",
    "inspector.field.motion.kind.label": "动效类型",
    "inspector.field.motion.axis.label": "局部轴",
    "inspector.field.motion.parentAxis.label": "父级轴",
    "inspector.field.motion.speed.label": "转速 (°/秒)",
    "inspector.field.motion.degrees.label": "目标角度 (°)",
    "inspector.field.motion.distance.label": "位移 (场景单位)",
    "inspector.field.motion.duration.label": "单程时长 (秒)",
    "inspector.field.motion.fixedDuration.label": "时长 (秒)",
    "inspector.field.motion.easing.label": "缓动",
    "inspector.option.motion.kind.continuous-spin.label": "持续自转",
    "inspector.option.motion.kind.ping-pong-translation.label": "往返移动",
    "inspector.option.motion.kind.fixed-rotation.label": "定角旋转",
    "inspector.option.motion.easing.linear.label": "线性",
    "inspector.option.motion.easing.ease-in.label": "缓入",
    "inspector.option.motion.easing.ease-out.label": "缓出",
    "inspector.option.motion.easing.ease-in-out.label": "缓入缓出"
  }
} as const;
