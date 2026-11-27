import { createDisplayMessageDescriptor } from "../i18n/display-messages";
import type { EditorRuntime, NodeMotionPreviewState } from "../runtime/editor-runtime";
import {
  createDefaultMaterialTransitionMotion,
  createDefaultNodeMotion,
  isNodeMotionAxis,
  isNodeMotionDegrees,
  isNodeMotionDelay,
  isNodeMotionDistance,
  isNodeMotionDuration,
  isNodeMotionEasing,
  isNodeMotionEmissiveIntensity,
  isNodeMotionEndBehavior,
  isNodeMotionKind,
  isNodeMotionMaterialProperty,
  isNodeMotionOneWayDistance,
  isNodeMotionOpacity,
  isNodeMotionPlaybackMode,
  isNodeMotionScaleFactor,
  isNodeMotionScaleOrigin,
  isNodeMotionSpeed,
  isNodeMotionTriggerKind,
  NODE_MOTION_AXES,
  NODE_MOTION_EASINGS,
  NODE_MOTION_END_BEHAVIORS,
  NODE_MOTION_KINDS,
  NODE_MOTION_MATERIAL_PROPERTIES,
  NODE_MOTION_PLAYBACK_MODES,
  NODE_MOTION_SCALE_ORIGINS,
  NODE_MOTION_TRIGGER_KINDS,
  resolveNodeMotionPlayback,
  resolveNodeMotionTrigger,
  supportsNodeMotion,
  supportsNodeMotionKind,
  supportsNodeMotionPlayback,
  supportsNodeMotionTriggerTarget,
  type BoundedNodeMotion,
  type NodeMotion,
  type NodeMotionEasing,
  type NodeMotionEndBehavior,
  type NodeMotionKind,
  type NodeMotionMaterialProperty,
  type NodeMotionPlayback,
  type NodeMotionPlaybackMode,
  type NodeMotionScaleOrigin,
  type NodeMotionTriggerKind
} from "../snapshot/node-motion";
import { isColorString } from "../snapshot/primitives";
import type { SceneSnapshot } from "../snapshot/types";
import { colorField, numberField, selectField } from "./fields";

export type NodeMotionFieldId =
  | "motion.kind"
  | "motion.axis"
  | "motion.parentAxis"
  | "motion.speed"
  | "motion.degrees"
  | "motion.distance"
  | "motion.duration"
  | "motion.easing"
  | "motion.materialProperty"
  | "motion.color"
  | "motion.emissiveIntensity"
  | "motion.opacity"
  | "motion.fromScale"
  | "motion.toScale"
  | "motion.scaleOrigin"
  | "motion.playbackMode"
  | "motion.delay"
  | "motion.endBehavior"
  | "motion.trigger"
  | "motion.triggerTarget";

export interface BuildNodeMotionFieldsOptions {
  snapshot?: SceneSnapshot;
  nodeId?: string;
}

export const NODE_MOTION_KIND_ACTIONS = [
  { kind: "continuous-spin", titleKey: "inspector.motion.spin", addKey: "inspector.motion.add" },
  { kind: "ping-pong-translation", titleKey: "inspector.motion.pingPong", addKey: "inspector.motion.addPingPong" },
  { kind: "fixed-rotation", titleKey: "inspector.motion.fixedRotation", addKey: "inspector.motion.addFixedRotation" },
  { kind: "one-way-translation", titleKey: "inspector.motion.oneWayTranslation", addKey: "inspector.motion.addOneWayTranslation" },
  { kind: "material-transition", titleKey: "inspector.motion.materialTransition", addKey: "inspector.motion.addMaterialTransition" },
  { kind: "scale", titleKey: "inspector.motion.scale", addKey: "inspector.motion.addScale" }
] as const;

export function getNodeMotionTitleKey(kind: NodeMotionKind) {
  return (NODE_MOTION_KIND_ACTIONS.find((action) => action.kind === kind) ?? NODE_MOTION_KIND_ACTIONS[0]).titleKey;
}

export function getSelectedNodeForMotion(snapshot: SceneSnapshot) {
  if (snapshot.selection.nodeIds.length !== 1 || !snapshot.selection.nodeId) return null;
  const node = snapshot.nodes[snapshot.selection.nodeId];
  return supportsNodeMotion(node) ? node : null;
}

export function getAvailableNodeMotionKindActions(snapshot: SceneSnapshot, nodeId: string) {
  const node = snapshot.nodes[nodeId];
  return NODE_MOTION_KIND_ACTIONS.filter((action) => supportsNodeMotionKind(node, action.kind));
}

export interface ResolvedNodeMotionPreviewState {
  playing: boolean;
  allPlaying: boolean;
  items: { itemState: NodeMotionPreviewState; itemPlaying: boolean }[];
}

export function resolveNodeMotionPreviewStates(
  runtime: EditorRuntime | null,
  nodeId: string,
  motions: readonly NodeMotion[],
  hostState: NodeMotionPreviewState
): ResolvedNodeMotionPreviewState {
  const playing = hostState === "playing";
  const activePreview = playing ? runtime?.getActiveNodeMotionPreview?.() ?? null : null;
  const isNodePreview = playing && (activePreview === null || activePreview.nodeId === nodeId);
  const allPlaying = isNodePreview && (activePreview === null ? motions.length >= 2 : activePreview.motionIndex === null);
  const items = motions.map((_motion, index) => {
    const itemState = runtime?.getNodeMotionPreviewState?.(nodeId, index) ?? hostState;
    const itemPlaying = isNodePreview && (
      activePreview === null
        ? motions.length === 1
        : activePreview.motionIndex === index || (activePreview.motionIndex === null && motions.length === 1)
    );
    return { itemState, itemPlaying };
  });
  return { playing, allPlaying, items };
}

export function buildNodeMotionFields(
  motion: NodeMotion,
  state: NodeMotionPreviewState,
  options?: BuildNodeMotionFieldsOptions
) {
  const locked = state === "playing";
  const axisOptions = NODE_MOTION_AXES.map((axis) => ({ value: axis, label: axis.toUpperCase() }));
  const node = options?.snapshot && options.nodeId ? options.snapshot.nodes[options.nodeId] : undefined;
  const allowedKinds = node
    ? NODE_MOTION_KINDS.filter((kind) => kind === motion.kind || supportsNodeMotionKind(node, kind))
    : NODE_MOTION_KINDS;
  const kindField = {
    ...selectField("motion.kind", "Motion type", motion.kind, allowedKinds.map(motionKindOption), locked),
    id: "motion.kind" as const
  };
  const triggerFields = buildTriggerFields(motion, locked, options);
  if (motion.kind === "ping-pong-translation") {
    return [
      kindField,
      { ...selectField("motion.parentAxis", "Parent axis", motion.axis, axisOptions, locked), id: "motion.parentAxis" as const },
      { ...numberField("motion.distance", "Distance (units)", motion.distance, { disabled: locked, step: 0.1 }), id: "motion.distance" as const },
      { ...numberField("motion.duration", "One-way duration (s)", motion.durationSeconds, { disabled: locked, min: 0.1, step: 0.1 }), id: "motion.duration" as const },
      ...triggerFields
    ];
  }
  if (motion.kind === "fixed-rotation") {
    return [
      kindField,
      { ...selectField("motion.axis", "Local axis", motion.axis, axisOptions, locked), id: "motion.axis" as const },
      { ...numberField("motion.degrees", "Target angle (°)", motion.degrees, { disabled: locked, step: 1 }), id: "motion.degrees" as const },
      buildBoundedDurationField(motion.durationSeconds, locked),
      { ...selectField("motion.easing", "Easing", motion.easing, NODE_MOTION_EASINGS.map(motionEasingOption), locked), id: "motion.easing" as const },
      ...buildPlaybackFields(motion, locked),
      ...triggerFields
    ];
  }
  if (motion.kind === "one-way-translation") {
    return [
      kindField,
      { ...selectField("motion.parentAxis", "Parent axis", motion.axis, axisOptions, locked), id: "motion.parentAxis" as const },
      { ...numberField("motion.distance", "Distance (units)", motion.distance, { disabled: locked, step: 0.1 }), id: "motion.distance" as const },
      buildBoundedDurationField(motion.durationSeconds, locked),
      { ...selectField("motion.easing", "Easing", motion.easing, NODE_MOTION_EASINGS.map(motionEasingOption), locked), id: "motion.easing" as const },
      ...buildPlaybackFields(motion, locked),
      ...triggerFields
    ];
  }
  if (motion.kind === "material-transition") {
    const propertyField = {
      ...selectField(
        "motion.materialProperty",
        "Material property",
        motion.property,
        NODE_MOTION_MATERIAL_PROPERTIES.map(motionMaterialPropertyOption),
        locked
      ),
      id: "motion.materialProperty" as const
    };
    const propertyFields = motion.property === "color"
      ? [{ ...colorField("motion.color", "Target color", motion.color ?? "#ef4444", locked), id: "motion.color" as const }]
      : motion.property === "highlight"
        ? [
          { ...colorField("motion.color", "Highlight color", motion.color ?? "#f59e0b", locked), id: "motion.color" as const },
          {
            ...numberField("motion.emissiveIntensity", "Highlight intensity", motion.emissiveIntensity ?? 1, { disabled: locked, min: 0, step: 0.1 }),
            id: "motion.emissiveIntensity" as const
          }
        ]
        : [
          {
            ...numberField("motion.opacity", "Target opacity", motion.opacity ?? 0.35, { disabled: locked, min: 0, max: 1, step: 0.05 }),
            id: "motion.opacity" as const
          }
        ];
    return [
      kindField,
      propertyField,
      ...propertyFields,
      buildBoundedDurationField(motion.durationSeconds, locked),
      { ...selectField("motion.easing", "Easing", motion.easing, NODE_MOTION_EASINGS.map(motionEasingOption), locked), id: "motion.easing" as const },
      ...buildPlaybackFields(motion, locked),
      ...triggerFields
    ];
  }
  if (motion.kind === "scale") {
    return [
      kindField,
      { ...numberField("motion.fromScale", "Start scale", motion.fromScale, { disabled: locked, min: 0, step: 0.1 }), id: "motion.fromScale" as const },
      { ...numberField("motion.toScale", "Target scale", motion.toScale, { disabled: locked, min: 0, step: 0.1 }), id: "motion.toScale" as const },
      { ...selectField("motion.scaleOrigin", "Scale origin", motion.origin, NODE_MOTION_SCALE_ORIGINS.map(motionScaleOriginOption), locked), id: "motion.scaleOrigin" as const },
      buildBoundedDurationField(motion.durationSeconds, locked),
      { ...selectField("motion.easing", "Easing", motion.easing, NODE_MOTION_EASINGS.map(motionEasingOption), locked), id: "motion.easing" as const },
      ...buildPlaybackFields(motion, locked),
      ...triggerFields
    ];
  }
  return [
    kindField,
    { ...selectField("motion.axis", "Local axis", motion.axis, axisOptions, locked), id: "motion.axis" as const },
    { ...numberField("motion.speed", "Speed (°/s)", motion.degreesPerSecond, { disabled: locked, step: 1 }), id: "motion.speed" as const },
    ...triggerFields
  ];
}

export function updateNodeMotionField(
  motion: NodeMotion,
  field: NodeMotionFieldId,
  input: string,
  options?: { nodeId?: string }
): NodeMotion | null {
  if (field === "motion.kind") {
    if (!isNodeMotionKind(input)) return null;
    if (input === motion.kind) return motion;
    const next = createDefaultNodeMotion(input);
    return motion.id !== undefined ? { ...next, id: motion.id } : next;
  }
  if (field === "motion.trigger") {
    if (!isNodeMotionTriggerKind(input)) return null;
    const current = resolveNodeMotionTrigger(motion);
    if (input === "scene-load") {
      return current.kind === "scene-load" && motion.trigger?.kind === "scene-load"
        ? motion
        : { ...motion, trigger: { kind: "scene-load" } };
    }
    return current.kind === "click"
      ? motion
      : { ...motion, trigger: { kind: "click" } };
  }
  if (field === "motion.triggerTarget") {
    const current = resolveNodeMotionTrigger(motion);
    if (current.kind !== "click") return null;
    if (input === "" || (options?.nodeId && input === options.nodeId)) {
      if (current.targetNodeId === undefined) return motion;
      return { ...motion, trigger: { kind: "click" } };
    }
    if (input.trim().length === 0) return null;
    return current.targetNodeId === input
      ? motion
      : { ...motion, trigger: { kind: "click", targetNodeId: input } };
  }
  if (supportsNodeMotionPlayback(motion)) {
    if (field === "motion.easing") {
      return isNodeMotionEasing(input) ? { ...motion, easing: input } : null;
    }
    if (field === "motion.playbackMode") {
      return isNodeMotionPlaybackMode(input) ? patchNodeMotionPlayback(motion, { mode: input }) : null;
    }
    if (field === "motion.endBehavior") {
      return isNodeMotionEndBehavior(input) ? patchNodeMotionPlayback(motion, { endBehavior: input }) : null;
    }
    if (field === "motion.delay") {
      if (input.trim() === "") return null;
      const delaySeconds = Number(input);
      return isNodeMotionDelay(delaySeconds) ? patchNodeMotionPlayback(motion, { delaySeconds }) : null;
    }
  }
  if (motion.kind === "material-transition") {
    if (field === "motion.materialProperty") {
      if (!isNodeMotionMaterialProperty(input)) return null;
      if (input === motion.property) return motion;
      const defaults = createDefaultMaterialTransitionMotion(input);
      return {
        ...defaults,
        ...(motion.id !== undefined ? { id: motion.id } : {}),
        durationSeconds: motion.durationSeconds,
        easing: motion.easing,
        ...(motion.playback ? { playback: { ...motion.playback } } : {}),
        ...(motion.trigger ? { trigger: { ...motion.trigger } } : {})
      };
    }
    if (field === "motion.color") {
      if (motion.property !== "color" && motion.property !== "highlight") return null;
      const color = input.trim().toLowerCase();
      return isColorString(color) ? { ...motion, color } : null;
    }
    if (input.trim() === "") return null;
    const value = Number(input);
    if (field === "motion.emissiveIntensity") {
      return motion.property === "highlight" && isNodeMotionEmissiveIntensity(value)
        ? { ...motion, emissiveIntensity: value }
        : null;
    }
    if (field === "motion.opacity") {
      return motion.property === "opacity" && isNodeMotionOpacity(value)
        ? { ...motion, opacity: value }
        : null;
    }
    if (field === "motion.duration") {
      return isNodeMotionDuration(value) ? { ...motion, durationSeconds: value } : null;
    }
    return null;
  }
  if (motion.kind === "scale") {
    if (field === "motion.scaleOrigin") {
      return isNodeMotionScaleOrigin(input) ? { ...motion, origin: input } : null;
    }
    if (input.trim() === "") return null;
    const value = Number(input);
    if (field === "motion.fromScale") {
      return isNodeMotionScaleFactor(value) ? { ...motion, fromScale: value } : null;
    }
    if (field === "motion.toScale") {
      return isNodeMotionScaleFactor(value) ? { ...motion, toScale: value } : null;
    }
    if (field === "motion.duration") {
      return isNodeMotionDuration(value) ? { ...motion, durationSeconds: value } : null;
    }
    return null;
  }
  if (field === "motion.axis" || field === "motion.parentAxis") {
    return isNodeMotionAxis(input) ? { ...motion, axis: input } : null;
  }
  if (input.trim() === "") return null;
  const value = Number(input);
  if (motion.kind === "continuous-spin") {
    return field === "motion.speed" && isNodeMotionSpeed(value) ? { ...motion, degreesPerSecond: value } : null;
  }
  if (motion.kind === "fixed-rotation") {
    if (field === "motion.degrees") return isNodeMotionDegrees(value) ? { ...motion, degrees: value } : null;
    if (field === "motion.duration") return isNodeMotionDuration(value) ? { ...motion, durationSeconds: value } : null;
    return null;
  }
  if (motion.kind === "one-way-translation") {
    if (field === "motion.distance") return isNodeMotionOneWayDistance(value) ? { ...motion, distance: value } : null;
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

export function getNodeMotionFieldProblemKey(field: NodeMotionFieldId, motion?: NodeMotion) {
  if (field === "motion.distance") {
    return motion?.kind === "one-way-translation"
      ? ("inspector.motion.invalidOneWayDistance" as const)
      : ("inspector.motion.invalidDistance" as const);
  }
  if (field === "motion.degrees") return "inspector.motion.invalidDegrees" as const;
  if (field === "motion.duration") return "inspector.motion.invalidDuration" as const;
  if (field === "motion.delay") return "inspector.motion.invalidDelay" as const;
  if (field === "motion.color") return "inspector.motion.invalidColor" as const;
  if (field === "motion.emissiveIntensity") return "inspector.motion.invalidEmissiveIntensity" as const;
  if (field === "motion.opacity") return "inspector.motion.invalidOpacity" as const;
  if (field === "motion.fromScale" || field === "motion.toScale") return "inspector.motion.invalidScale" as const;
  return "inspector.motion.invalidSpeed" as const;
}

function patchNodeMotionPlayback(
  motion: BoundedNodeMotion,
  patch: Partial<NodeMotionPlayback>
): BoundedNodeMotion {
  const current = resolveNodeMotionPlayback(motion);
  const next: NodeMotionPlayback = { ...current, ...patch };
  if (
    motion.playback &&
    current.mode === next.mode &&
    current.delaySeconds === next.delaySeconds &&
    current.endBehavior === next.endBehavior
  ) {
    return motion;
  }
  return { ...motion, playback: next };
}

export function isNodeMotionTriggerTargetMissing(snapshot: SceneSnapshot, motion: NodeMotion | undefined): boolean {
  if (!motion?.trigger || motion.trigger.kind !== "click" || !motion.trigger.targetNodeId) return false;
  return !supportsNodeMotionTriggerTarget(snapshot.nodes[motion.trigger.targetNodeId]);
}

function buildBoundedDurationField(durationSeconds: number, locked: boolean) {
  return {
    ...numberField("motion.duration", "Duration (s)", durationSeconds, { disabled: locked, min: 0.1, step: 0.1 }),
    labelDescriptor: createDisplayMessageDescriptor({
      namespace: "inspector",
      path: "field.motion.fixedDuration",
      field: "label",
      fallback: "Duration (s)",
      values: { fieldId: "motion.fixedDuration" }
    }),
    id: "motion.duration" as const
  };
}

function buildPlaybackFields(motion: BoundedNodeMotion, locked: boolean) {
  const playback = resolveNodeMotionPlayback(motion);
  return [
    {
      ...selectField("motion.playbackMode", "Playback", playback.mode, NODE_MOTION_PLAYBACK_MODES.map(motionPlaybackModeOption), locked),
      id: "motion.playbackMode" as const
    },
    {
      ...numberField("motion.delay", "Start delay (s)", playback.delaySeconds, { disabled: locked, min: 0, step: 0.1 }),
      id: "motion.delay" as const
    },
    ...(playback.mode === "once"
      ? [{
        ...selectField("motion.endBehavior", "End behavior", playback.endBehavior, NODE_MOTION_END_BEHAVIORS.map(motionEndBehaviorOption), locked),
        id: "motion.endBehavior" as const
      }]
      : [])
  ];
}

function buildTriggerFields(motion: NodeMotion, locked: boolean, options?: BuildNodeMotionFieldsOptions) {
  const trigger = resolveNodeMotionTrigger(motion);
  const triggerField = {
    ...selectField("motion.trigger", "Trigger", trigger.kind, NODE_MOTION_TRIGGER_KINDS.map(motionTriggerOption), locked),
    id: "motion.trigger" as const
  };
  if (trigger.kind !== "click") {
    return [triggerField];
  }
  const currentTargetId = trigger.targetNodeId && trigger.targetNodeId !== options?.nodeId ? trigger.targetNodeId : "";
  const targetOptions = buildTriggerTargetOptions(options?.snapshot, options?.nodeId, currentTargetId);
  return [
    triggerField,
    {
      ...selectField("motion.triggerTarget", "Trigger object", currentTargetId, targetOptions, locked),
      id: "motion.triggerTarget" as const
    }
  ];
}

function buildTriggerTargetOptions(
  snapshot: SceneSnapshot | undefined,
  selfNodeId: string | undefined,
  currentTargetId: string
) {
  const options: {
    value: string;
    label: string;
    labelDescriptor?: ReturnType<typeof createDisplayMessageDescriptor>;
  }[] = [
    {
      value: "",
      label: "Current object",
      labelDescriptor: createDisplayMessageDescriptor({
        namespace: "inspector",
        path: "option.motion.triggerTarget.self",
        field: "label",
        fallback: "Current object"
      })
    }
  ];
  if (snapshot) {
    for (const node of Object.values(snapshot.nodes)) {
      if (node.id === selfNodeId || !supportsNodeMotionTriggerTarget(node)) continue;
      options.push({ value: node.id, label: formatNodePath(snapshot, node.id) });
    }
  }
  if (currentTargetId && !options.some((option) => option.value === currentTargetId)) {
    options.push({ value: currentTargetId, label: currentTargetId });
  }
  return options;
}

function formatNodePath(snapshot: SceneSnapshot, nodeId: string): string {
  const node = snapshot.nodes[nodeId];
  if (!node) return nodeId;
  const path = [node.name];
  let parentId = node.parentId;
  while (parentId && snapshot.nodes[parentId]) {
    const parent = snapshot.nodes[parentId]!;
    path.unshift(parent.name);
    parentId = parent.parentId;
  }
  return path.join(" / ");
}

function motionDescriptorOption<T extends string>(group: string, value: T, label: string, valueKey: string) {
  return {
    value,
    label,
    labelDescriptor: createDisplayMessageDescriptor({
      namespace: "inspector",
      path: `option.motion.${group}.${value}`,
      field: "label",
      fallback: label,
      values: { [valueKey]: value }
    })
  };
}

function motionKindOption(kind: NodeMotionKind) {
  const labels: Record<NodeMotionKind, string> = {
    "continuous-spin": "Continuous spin",
    "ping-pong-translation": "Ping-pong translation",
    "fixed-rotation": "Fixed-angle rotation",
    "one-way-translation": "One-way translation",
    "material-transition": "Material transition",
    scale: "Scale"
  };
  return motionDescriptorOption("kind", kind, labels[kind], "kind");
}

function motionMaterialPropertyOption(property: NodeMotionMaterialProperty) {
  const labels: Record<NodeMotionMaterialProperty, string> = {
    color: "Color",
    highlight: "Highlight",
    opacity: "Opacity"
  };
  return motionDescriptorOption("materialProperty", property, labels[property], "property");
}

function motionScaleOriginOption(origin: NodeMotionScaleOrigin) {
  const labels: Record<NodeMotionScaleOrigin, string> = {
    center: "Center",
    bottom: "Bottom",
    top: "Top",
    pivot: "Object pivot"
  };
  return motionDescriptorOption("scaleOrigin", origin, labels[origin], "origin");
}

function motionEasingOption(easing: NodeMotionEasing) {
  const labels: Record<NodeMotionEasing, string> = {
    linear: "Linear",
    "ease-in": "Ease in",
    "ease-out": "Ease out",
    "ease-in-out": "Ease in-out",
    "ease-out-back": "Ease out back",
    "ease-out-elastic": "Elastic"
  };
  return motionDescriptorOption("easing", easing, labels[easing], "easing");
}

function motionPlaybackModeOption(mode: NodeMotionPlaybackMode) {
  const labels: Record<NodeMotionPlaybackMode, string> = {
    once: "Once",
    loop: "Loop",
    "ping-pong": "Ping-pong"
  };
  return motionDescriptorOption("playbackMode", mode, labels[mode], "mode");
}

function motionEndBehaviorOption(behavior: NodeMotionEndBehavior) {
  const labels: Record<NodeMotionEndBehavior, string> = {
    hold: "Hold at end",
    reset: "Reset to start"
  };
  return motionDescriptorOption("endBehavior", behavior, labels[behavior], "behavior");
}

function motionTriggerOption(kind: NodeMotionTriggerKind) {
  const labels: Record<NodeMotionTriggerKind, string> = {
    click: "Click object",
    "scene-load": "On presentation enter"
  };
  return motionDescriptorOption("trigger", kind, labels[kind], "kind");
}

export const NODE_MOTION_INSPECTOR_MESSAGES = {
  en: {
    "inspector.motion.tab": "Motion",
    "inspector.motion.add": "Add continuous spin",
    "inspector.motion.addPingPong": "Add ping-pong translation",
    "inspector.motion.addFixedRotation": "Add fixed-angle rotation",
    "inspector.motion.addOneWayTranslation": "Add one-way translation",
    "inspector.motion.addMaterialTransition": "Add material transition",
    "inspector.motion.addScale": "Add scale",
    "inspector.motion.spin": "Continuous spin",
    "inspector.motion.pingPong": "Ping-pong translation",
    "inspector.motion.fixedRotation": "Fixed-angle rotation",
    "inspector.motion.oneWayTranslation": "One-way translation",
    "inspector.motion.materialTransition": "Material transition",
    "inspector.motion.scale": "Scale",
    "inspector.motion.remove": "Remove",
    "inspector.motion.preview": "Preview",
    "inspector.motion.previewAll": "Preview all",
    "inspector.motion.stop": "Stop",
    "inspector.motion.playing": "Preview playing. Motion, transform, and material editing are locked.",
    "inspector.motion.unavailable": "Open a viewport to preview motion.",
    "inspector.motion.loading": "Waiting for the viewport to finish loading the scene.",
    "inspector.motion.asset-unavailable": "The model is unavailable for preview.",
    "inspector.motion.target-unresolved": "The GLB target could not be resolved for preview.",
    "inspector.motion.target-not-transformable": "The GLB target cannot be transformed independently.",
    "inspector.motion.material-unsupported": "This object has no compatible mesh material for the selected material transition.",
    "inspector.motion.trigger-target-missing": "The configured trigger object is missing. Choose another object or restore it.",
    "inspector.motion.invalidSpeed": "Enter a finite, nonzero speed. Use a negative value to reverse direction.",
    "inspector.motion.invalidDegrees": "Enter a finite target angle. Use 0 to return to the edit pose or a negative value to rotate in the opposite direction.",
    "inspector.motion.invalidDistance": "Enter a finite, nonzero distance. Use a negative value to move in the opposite direction.",
    "inspector.motion.invalidOneWayDistance": "Enter a finite distance. Use 0 to return to the edit position or a negative value to move in the opposite direction.",
    "inspector.motion.invalidDuration": "Enter a finite duration greater than zero.",
    "inspector.motion.invalidDelay": "Enter a finite delay of zero or greater.",
    "inspector.motion.invalidColor": "Enter a valid #rrggbb color.",
    "inspector.motion.invalidEmissiveIntensity": "Enter a finite highlight intensity of zero or greater.",
    "inspector.motion.invalidOpacity": "Enter a finite opacity between 0 and 1.",
    "inspector.motion.invalidScale": "Enter a finite scale factor of zero or greater.",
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
    "inspector.field.motion.materialProperty.label": "Material property",
    "inspector.field.motion.color.label": "Target color",
    "inspector.field.motion.emissiveIntensity.label": "Highlight intensity",
    "inspector.field.motion.opacity.label": "Target opacity",
    "inspector.field.motion.fromScale.label": "Start scale",
    "inspector.field.motion.toScale.label": "Target scale",
    "inspector.field.motion.scaleOrigin.label": "Scale origin",
    "inspector.field.motion.playbackMode.label": "Playback",
    "inspector.field.motion.delay.label": "Start delay (s)",
    "inspector.field.motion.endBehavior.label": "End behavior",
    "inspector.field.motion.trigger.label": "Trigger",
    "inspector.field.motion.triggerTarget.label": "Trigger object",
    "inspector.option.motion.kind.continuous-spin.label": "Continuous spin",
    "inspector.option.motion.kind.ping-pong-translation.label": "Ping-pong translation",
    "inspector.option.motion.kind.fixed-rotation.label": "Fixed-angle rotation",
    "inspector.option.motion.kind.one-way-translation.label": "One-way translation",
    "inspector.option.motion.kind.material-transition.label": "Material transition",
    "inspector.option.motion.kind.scale.label": "Scale",
    "inspector.option.motion.materialProperty.color.label": "Color",
    "inspector.option.motion.materialProperty.highlight.label": "Highlight",
    "inspector.option.motion.materialProperty.opacity.label": "Opacity",
    "inspector.option.motion.scaleOrigin.center.label": "Center",
    "inspector.option.motion.scaleOrigin.bottom.label": "Bottom",
    "inspector.option.motion.scaleOrigin.top.label": "Top",
    "inspector.option.motion.scaleOrigin.pivot.label": "Object pivot",
    "inspector.option.motion.easing.linear.label": "Linear",
    "inspector.option.motion.easing.ease-in.label": "Ease in",
    "inspector.option.motion.easing.ease-out.label": "Ease out",
    "inspector.option.motion.easing.ease-in-out.label": "Ease in-out",
    "inspector.option.motion.easing.ease-out-back.label": "Ease out back",
    "inspector.option.motion.easing.ease-out-elastic.label": "Elastic",
    "inspector.option.motion.playbackMode.once.label": "Once",
    "inspector.option.motion.playbackMode.loop.label": "Loop",
    "inspector.option.motion.playbackMode.ping-pong.label": "Ping-pong",
    "inspector.option.motion.endBehavior.hold.label": "Hold at end",
    "inspector.option.motion.endBehavior.reset.label": "Reset to start",
    "inspector.option.motion.trigger.click.label": "Click object",
    "inspector.option.motion.trigger.scene-load.label": "On presentation enter",
    "inspector.option.motion.triggerTarget.self.label": "Current object"
  },
  "zh-CN": {
    "inspector.motion.tab": "动效",
    "inspector.motion.add": "添加持续自转",
    "inspector.motion.addPingPong": "添加往返移动",
    "inspector.motion.addFixedRotation": "添加定角旋转",
    "inspector.motion.addOneWayTranslation": "添加单程移动",
    "inspector.motion.addMaterialTransition": "添加材质过渡",
    "inspector.motion.addScale": "添加缩放",
    "inspector.motion.spin": "持续自转",
    "inspector.motion.pingPong": "往返移动",
    "inspector.motion.fixedRotation": "定角旋转",
    "inspector.motion.oneWayTranslation": "单程移动",
    "inspector.motion.materialTransition": "材质过渡",
    "inspector.motion.scale": "缩放",
    "inspector.motion.remove": "移除",
    "inspector.motion.preview": "预览",
    "inspector.motion.previewAll": "预览全部",
    "inspector.motion.stop": "停止",
    "inspector.motion.playing": "正在预览。动效参数、变换和材质编辑已锁定。",
    "inspector.motion.unavailable": "打开视口后即可预览动效。",
    "inspector.motion.loading": "正在等待视口加载场景。",
    "inspector.motion.asset-unavailable": "模型暂不可用，无法预览。",
    "inspector.motion.target-unresolved": "无法解析 GLB 子节点，暂时无法预览。",
    "inspector.motion.target-not-transformable": "此 GLB 子节点无法独立变换。",
    "inspector.motion.material-unsupported": "该对象没有支持当前材质过渡的网格材质。",
    "inspector.motion.trigger-target-missing": "已配置的触发对象暂时缺失，请恢复该对象或重新选择触发对象。",
    "inspector.motion.invalidSpeed": "请输入有限的非零转速。负值表示反向旋转。",
    "inspector.motion.invalidDegrees": "请输入有限的目标角度。0 表示回到编辑姿态，负值表示反方向旋转。",
    "inspector.motion.invalidDistance": "请输入有限的非零位移。负值表示沿该轴反方向移动。",
    "inspector.motion.invalidOneWayDistance": "请输入有限的位移。0 表示回到编辑位置，负值表示沿该轴反方向移动。",
    "inspector.motion.invalidDuration": "请输入有限且大于零的时长。",
    "inspector.motion.invalidDelay": "请输入有限且大于等于零的延迟时间。",
    "inspector.motion.invalidColor": "请输入有效的 #rrggbb 颜色值。",
    "inspector.motion.invalidEmissiveIntensity": "请输入有限且大于等于零的高亮强度。",
    "inspector.motion.invalidOpacity": "请输入 0 到 1 之间的有限不透明度。",
    "inspector.motion.invalidScale": "请输入有限且大于等于零的缩放倍率。",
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
    "inspector.field.motion.materialProperty.label": "材质属性",
    "inspector.field.motion.color.label": "目标颜色",
    "inspector.field.motion.emissiveIntensity.label": "高亮强度",
    "inspector.field.motion.opacity.label": "目标不透明度",
    "inspector.field.motion.fromScale.label": "起始缩放",
    "inspector.field.motion.toScale.label": "目标缩放",
    "inspector.field.motion.scaleOrigin.label": "缩放原点",
    "inspector.field.motion.playbackMode.label": "播放方式",
    "inspector.field.motion.delay.label": "启动延迟 (秒)",
    "inspector.field.motion.endBehavior.label": "末帧行为",
    "inspector.field.motion.trigger.label": "触发方式",
    "inspector.field.motion.triggerTarget.label": "触发对象",
    "inspector.option.motion.kind.continuous-spin.label": "持续自转",
    "inspector.option.motion.kind.ping-pong-translation.label": "往返移动",
    "inspector.option.motion.kind.fixed-rotation.label": "定角旋转",
    "inspector.option.motion.kind.one-way-translation.label": "单程移动",
    "inspector.option.motion.kind.material-transition.label": "材质过渡",
    "inspector.option.motion.kind.scale.label": "缩放",
    "inspector.option.motion.materialProperty.color.label": "颜色",
    "inspector.option.motion.materialProperty.highlight.label": "高亮",
    "inspector.option.motion.materialProperty.opacity.label": "不透明度",
    "inspector.option.motion.scaleOrigin.center.label": "中心",
    "inspector.option.motion.scaleOrigin.bottom.label": "底部",
    "inspector.option.motion.scaleOrigin.top.label": "顶部",
    "inspector.option.motion.scaleOrigin.pivot.label": "对象原点",
    "inspector.option.motion.easing.linear.label": "线性",
    "inspector.option.motion.easing.ease-in.label": "缓入",
    "inspector.option.motion.easing.ease-out.label": "缓出",
    "inspector.option.motion.easing.ease-in-out.label": "缓入缓出",
    "inspector.option.motion.easing.ease-out-back.label": "回弹",
    "inspector.option.motion.easing.ease-out-elastic.label": "弹性",
    "inspector.option.motion.playbackMode.once.label": "单次",
    "inspector.option.motion.playbackMode.loop.label": "循环",
    "inspector.option.motion.playbackMode.ping-pong.label": "往返",
    "inspector.option.motion.endBehavior.hold.label": "保持末帧",
    "inspector.option.motion.endBehavior.reset.label": "复位到起点",
    "inspector.option.motion.trigger.click.label": "点击对象",
    "inspector.option.motion.trigger.scene-load.label": "进入展示模式",
    "inspector.option.motion.triggerTarget.self.label": "当前对象"
  }
} as const;
