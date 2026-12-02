import { PerspectiveCamera, Quaternion, Scene, Vector3, WebGLRenderer, type AnimationClip, type Object3D, type WebGLRenderer as ThreeWebGLRenderer } from "three";
import { AssetResolverBridge } from "../assets/resolver";
import type { GlbImportManifest } from "../assets/import-pipeline";
import type { Problem } from "../assets/problems";
import type { CommandDispatcher } from "../commands/dispatcher";
import type { CommandResult } from "../commands/types";
import type { SelectionMode } from "../selection/selection";
import type { EditorStore } from "../editor/store";
import type { SceneNode, SceneSnapshot } from "../snapshot/types";
import { findObjectNodeId, isDataDisplayAnchor } from "../snapshot/nodes";
import {
  cloneNodeMotion,
  doNodeMotionPropertyChannelsOverlap,
  evaluateBoundedMotionFrame,
  evaluatePathMotionSample,
  formatGlbClipRef,
  getGlbAnimationClipsFromSnapshot,
  getNodeMotionPropertyChannel,
  getNodeMotionPropertyChannels,
  getNodeMotions,
  isExplodeMotion,
  isFlowDataMappingProperty,
  isGlbClipMotion,
  isNodeMotionCameraViewResolved,
  isNodeMotionExplodePartResolved,
  isNodeMotionFlowTarget,
  isNodeMotionFollowTargetResolved,
  isTargetConstraintMotion,
  isUvMotion,
  isUvMotionPropertyChannel,
  resolveGlbAnimationClip,
  resolveNodeMotionCameraView,
  resolveNodeMotionExplodeAction,
  resolveNodeMotionFlowTarget,
  resolveNodeMotionParticleAction,
  resolveNodeMotionPathTarget,
  resolveNodeMotionPlayback,
  resolveNodeMotionTrigger,
  resolveNodeMotionUvAction,
  resolveNodeMotionUvTextureSlot,
  resolvePathMotionDurationSeconds,
  supportsNodeMotion,
  supportsNodeMotionExplodePart,
  supportsNodeMotionFlowColorTarget,
  supportsNodeMotionKind,
  supportsNodeMotionPlayback,
  type CameraTransitionMotion,
  type ExplodeMotion,
  type ExplodePhase,
  type FlowIndicatorMotion,
  type GlbAnimationClipInfo,
  type GlbClipMotion,
  type NodeMotion,
  type NodeMotionAxis,
  type NodeMotionFlowTargetMotion,
  type NodeMotionPropertyChannel,
  type ParticleMotion,
  type PathMotion,
  type UvMotion
} from "../snapshot/node-motion";
import {
  getSceneTimelines,
  getTimelineById,
  getTimelineEffectiveDurationSeconds,
  getTimelinePropertyChannel,
  type SceneTimeline
} from "../snapshot/timeline";
import type { NodeMotionDataMappingAssignment } from "./node-motion-data";
import {
  applyTimelineSnapshotAtTime,
  createActiveTimelineSession,
  disposeTimelineSessionActions,
  resolveTimelinePlayback,
  stepActiveTimelineSession,
  timelineChannelKey,
  yieldTimelineSessionCamera,
  yieldTimelineSessionChannels,
  type ActiveTimelineSession,
  type RuntimeTimelinePreviewState,
  type TimelineActionActivationClaim,
  type TimelineRuntimeNodeBase,
  type TimelineUvActionTrackEntry
} from "./timeline-runtime";
import {
  applyCameraTransitionFrame,
  captureRuntimeCameraBrowseState,
  createActiveCameraTransitionTrack,
  restoreRuntimeCameraBrowseState,
  type ActiveCameraTransitionTrack,
  type RuntimeCameraBrowseState
} from "./node-motion-camera";
import {
  applyExplodeTrackFrame,
  createActiveExplodeTrack,
  yieldExplodeTrackParts,
  type ActiveExplodeTrack
} from "./node-motion-explode";
import {
  NodeMotionFlowIndicatorController,
  type ActiveFlowIndicatorTrack,
  type FlowIndicatorLiveOverrides
} from "./node-motion-flow";
import { computeDampingAlpha, computeFollowLocalPosition, computeLookAtLocalQuaternion } from "./node-motion-follow";
import {
  glbClipBindingKey,
  isGlbClipTransformChannel,
  NodeMotionGlbClipController,
  type ActiveGlbClipTrack
} from "./node-motion-glb-clip";
import { NodeMotionMaterialController, type ActiveMaterialMotionTrack } from "./node-motion-material";
import { NodeMotionParticleController, type ActiveParticleTrack } from "./node-motion-particle";
import { computePathOrientationQuaternion } from "./node-motion-path";
import { computeLocalScalePivot, computeScaleLocalOffset, rotateScaleLocalOffset } from "./node-motion-scale";
import { NodeMotionScanLightController, type ActiveScanLightTrack } from "./node-motion-scan-light";
import {
  NodeMotionUvController,
  normalizeUvMotionLiveOverrides,
  type ActiveUvMotionTrack,
  type UvMotionTargetStatus
} from "./node-motion-uv";
import { createMotionExplodePartUnresolvedProblem, createMotionGlbClipMissingProblem, createMotionUvUnsupportedProblem } from "./problems";
import type { AuthoredCameraView, AuthoredCameraViewInput } from "../cameras/types";
import type { GltfLoaderAdapter } from "./gltf-loader-adapter";
import type { RuntimePmremAdapter } from "./pmrem-adapter";
import { ThreePmremAdapter } from "./pmrem-adapter";
import { SceneProjector } from "./scene-projector";
import { ObjectPicker } from "./picking";
import type { RuntimeTextureLoaderAdapter } from "./texture-loader-adapter";
import type { Unsubscribe } from "../editor/subscription";
import { normalizeMarqueeSelectionRect, type EditorMarqueeSelectionState, type MarqueeSelectionPoint, type MarqueeSelectionRect } from "../editor/marquee-selection-state";
import type { EditorSnapState } from "../editor/snap-state";
import { IDLE_VIEWPORT_SNAP_FEEDBACK, type EditorViewportHelperState, type ViewportHelperStateSnapshot } from "../editor/viewport-helper-state";
import {
  DataColorProjector,
  type DataColorAssignment,
  type DataColorObjectCapability
} from "./data-color-projector";
import { RuntimeSelectionVisuals } from "./selection-visuals";
import { RuntimeMarqueeSelection } from "./marquee-selection";
import type { RuntimeNodeTarget } from "./three-object-map";
import { RuntimeViewportHelpers } from "./viewport-helpers";
import { RuntimeLightHelpers } from "./light-helpers";
import { TransformControlsAdapter, createThreeTransformControls, type RuntimeTransformControlsFactory } from "./transform/transform-controls-adapter";
import { TransformController } from "./transform/transform-controller";
import type { EditorTransformModeState } from "./transform/transform-mode";
import { applyAuthoredCameraViewToRuntime, captureAuthoredCameraView, type RuntimeCameraViewCaptureResult } from "./authored-camera-view";
import {
  createOrbitViewportCameraControls,
  frameCameraToObjects,
  normalizeRuntimeInteractionOptions,
  resetCameraView,
  resolvePointerSelectionMode,
  type RuntimeCameraFrameOptions,
  type RuntimeInteractionOptions,
  type RuntimePointerSelectionInput,
  type ViewportCameraControls,
  type ViewportCameraControlsFactory
} from "./viewport-controls";

export interface RendererLike {
  domElement: HTMLElement;
  shadowMap?: {
    enabled: boolean;
    autoUpdate?: boolean;
    needsUpdate?: boolean;
    type?: number;
  };
  setSize(width: number, height: number): void;
  render(scene: Scene, camera: PerspectiveCamera): void;
  dispose(): void;
}

export type RendererFactory = (container: HTMLElement) => RendererLike;
export type PmremFactory = (renderer: RendererLike) => RuntimePmremAdapter;
export type RuntimeAnimationFrameScheduler = (callback: FrameRequestCallback) => number;
export type RuntimeAnimationFrameCancel = (handle: number) => void;

export interface EditorRuntimeOptions {
  container: HTMLElement;
  store: EditorStore;
  dispatcher: CommandDispatcher;
  resolver?: AssetResolverBridge;
  loader?: GltfLoaderAdapter;
  rendererFactory?: RendererFactory;
  interactions?: boolean | RuntimeInteractionOptions;
  scheduleFrame?: RuntimeAnimationFrameScheduler;
  cancelFrame?: RuntimeAnimationFrameCancel;
}

interface ThreeEditorRuntimeOptions extends EditorRuntimeOptions {
  textureLoader?: RuntimeTextureLoaderAdapter;
  hdrLoader?: RuntimeTextureLoaderAdapter;
  pmremFactory?: PmremFactory;
  cameraControlsFactory?: ViewportCameraControlsFactory;
  transformControlsFactory?: RuntimeTransformControlsFactory;
  snap?: EditorSnapState;
  marqueeSelection?: EditorMarqueeSelectionState;
  viewportHelpers?: EditorViewportHelperState;
  transformMode?: EditorTransformModeState;
  resizeObserverFactory?: ResizeObserverFactory;
}

export interface EditorRuntime {
  project(snapshot?: SceneSnapshot): Promise<void>;
  pickNode(nodeId: string | null, mode?: SelectionMode): CommandResult;
  pickObject(objectId: string | null, mode?: SelectionMode): CommandResult;
  selectFromPointer(input: RuntimePointerSelectionInput): CommandResult;
  getNodeTarget(nodeId: string): Object3D | undefined;
  getObject(objectId: string): Object3D | undefined;
  getLoadedGlbManifest?(objectId: string): GlbImportManifest | null;
  getProblems(): Problem[];
  subscribeProblems(subscriber: RuntimeProblemSubscriber): Unsubscribe;
  invalidateRender(): void;
  resize(): void;
  resetCamera(): void;
  frameSelected(options?: RuntimeCameraFrameOptions): boolean;
  frameAll(options?: RuntimeCameraFrameOptions): boolean;
  captureCameraView(input?: Pick<AuthoredCameraViewInput, "id" | "name" | "metadata">): RuntimeCameraViewCaptureResult;
  applyCameraView(view: AuthoredCameraView): void;
  setDataColors?(assignments: readonly DataColorAssignment[]): readonly DataColorObjectCapability[];
  setDataMotionMappings?(assignments: readonly NodeMotionDataMappingAssignment[]): void;
  setDataDisplayValues?(values: ReadonlyMap<string, string>, problems?: readonly Problem[]): void;
  startDataDisplayAnchorPick?(onComplete: (nodeId: string | null) => void): (() => void) | null;
  subscribeProjection?(subscriber: RuntimeProjectionSubscriber): Unsubscribe;
  getNodeMotionPreviewState?(nodeId: string, motionIndex?: number): NodeMotionPreviewState;
  getExplodePartStatus?(partNodeId: string): NodeMotionExplodePartStatus;
  getGlbAnimationClips?(nodeId: string): readonly GlbAnimationClipInfo[];
  getActiveNodeMotionPreview?(): ActiveNodeMotionPreviewRef | null;
  subscribeNodeMotionPreview?(subscriber: RuntimeProjectionSubscriber): Unsubscribe;
  startNodeMotionPreview?(nodeId: string, motionIndex?: number): boolean;
  stopNodeMotionPreview?(): void;
  getTimelinePreviewState?(): RuntimeTimelinePreviewState | null;
  subscribeTimelinePreview?(subscriber: RuntimeProjectionSubscriber): Unsubscribe;
  seekTimelinePreview?(timelineId: string, timeSeconds: number): boolean;
  startTimelinePreview?(timelineId: string, startTimeSeconds?: number): boolean;
  pauseTimelinePreview?(): void;
  stopTimelinePreview?(): void;
  triggerPresentationTimeline?(timelineId: string): boolean;
  readNodeMaterialSnapshot?(nodeId: string): { color?: string; opacity?: number } | null;
  isPresentationMode?(): boolean;
  setPresentationMode?(enabled: boolean): void;
  subscribePresentationMode?(subscriber: RuntimeProjectionSubscriber): Unsubscribe;
  triggerPresentationNode?(nodeId: string, motionIndexOrId?: number | string): boolean;
  triggerPresentationClickFromPointer?(input: Pick<RuntimePointerSelectionInput, "clientX" | "clientY">): string | null;
  setTransformEnabled?(enabled: boolean, allowDataDisplays?: boolean): void;
  dispose(): void;
  readonly disposed: boolean;
}

export type RuntimeProjectionSubscriber = () => void;
export type NodeMotionExplodePartStatus = "loading" | "missing" | "unresolved" | "not-transformable" | "ready";
export type NodeMotionPreviewState = "unavailable" | "loading" | "asset-unavailable" |
  "target-unresolved" | "target-not-transformable" | "material-unsupported" | "mesh-unsupported" | "uv-missing" | "texture-missing" | "material-slot-unresolved" | "path-missing" | "flow-missing" | "flow-color-texture-unsupported" | "target-missing" | "clip-missing" | "part-missing" | "camera-missing" | "ready" | "playing";

export interface ActiveNodeMotionPreviewRef {
  nodeId: string;
  motionIndex: number | null;
}

const MOTION_AXES = { x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0), z: new Vector3(0, 0, 1) };
const DEG_TO_RAD = Math.PI / 180;
const PRESENTATION_CAMERA_TRACK_KEY = "__scene__\0camera";

interface RuntimeNodeMotionBase {
  nodeId: string;
  object: Object3D;
  basePosition: Vector3;
  baseQuaternion: Quaternion;
  baseScale: Vector3;
  currentAnimatedPosition: Vector3;
  currentScaleFactor: number;
  currentScaleLocalPivot: Vector3;
  currentScaleLocalOffset: Vector3;
  currentAxisRotation: { axis: NodeMotionAxis; degrees: number } | null;
}

interface RuntimeMotionTrack {
  nodeId: string;
  motionIndex: number;
  channels: NodeMotionPropertyChannel[];
  base: RuntimeNodeMotionBase;
  motion: NodeMotion;
  startPosition: Vector3;
  targetPosition: Vector3;
  startQuaternion: Quaternion;
  targetQuaternion: Quaternion;
  sameAxisStartDegrees: number | null;
  startScaleFactor: number;
  scaleLocalPivot: Vector3;
  startScaleLocalOffset: Vector3 | null;
  targetScaleLocalOffset: Vector3;
  pathDurationSeconds: number;
  pathMotion: PathMotion | null;
  pathHandoffOffset: Vector3 | null;
  pathHandoffRotation: boolean;
  rotationYielded: boolean;
  materialTrack: ActiveMaterialMotionTrack | null;
  glbClipTrack: ActiveGlbClipTrack | null;
  explodeTrack: ActiveExplodeTrack<RuntimeNodeMotionBase> | null;
  scanLightTrack: ActiveScanLightTrack | null;
  flowTrack: ActiveFlowIndicatorTrack | null;
  flowTargetMotion: NodeMotionFlowTargetMotion | null;
  flowTargetMotionIndex: number | null;
  ownsFlowTrack: boolean;
  uvTrack: ActiveUvMotionTrack | null;
  ownsUvTrack: boolean;
  particleTrack: ActiveParticleTrack | null;
  cameraTrack: ActiveCameraTransitionTrack | null;
  firstFrame: number | null;
  lastFrame: number | null;
  active: boolean;
}

interface ActiveNodeMotionPreviewSession {
  nodeId: string;
  motionIndex: number | null;
  base: RuntimeNodeMotionBase;
  extraBases: RuntimeNodeMotionBase[];
  tracks: RuntimeMotionTrack[];
}

const PRESENTATION_HIDDEN_HELPERS: ViewportHelperStateSnapshot = {
  visibility: {
    grid: false,
    floor: false,
    axes: false,
    selectionBounds: false,
    hover: false,
    snapFeedback: false,
    lightGizmos: false,
    lightTargets: false,
    shadowCameras: false
  },
  hoverNodeId: null,
  snapFeedback: IDLE_VIEWPORT_SNAP_FEEDBACK
};

export interface RuntimeProblemSnapshot {
  version: number;
  problems: Problem[];
}

export type RuntimeProblemSubscriber = (snapshot: RuntimeProblemSnapshot) => void;
export type ResizeObserverFactory = (callback: ResizeObserverCallback) => Pick<ResizeObserver, "observe" | "disconnect">;

interface RuntimeViewportMetrics {
  left: number;
  top: number;
  width: number;
  height: number;
}

export class ThreeEditorRuntime implements EditorRuntime {
  #dataDisplayProblems: readonly Problem[] = [];
  #motionClipProblems: readonly Problem[] = [];
  #motionExplodeProblems: readonly Problem[] = [];
  #motionUvProblems: readonly Problem[] = [];
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(50, 1, 0.1, 1000);
  readonly projector: SceneProjector;
  readonly picker: ObjectPicker;
  #dataColors: DataColorProjector;
  #activeDataColorObjectIds = new Set<string>();
  #projectionSubscribers = new Set<RuntimeProjectionSubscriber>();
  #container: HTMLElement;
  #store: EditorStore;
  #renderer: RendererLike;
  #interactions = normalizeRuntimeInteractionOptions(false);
  #controls: ViewportCameraControls | null = null;
  #transformControls: TransformControlsAdapter | null = null;
  #transformEnabled = true;
  #allowDataDisplays = false;
  #anchorPick: ((nodeId: string | null) => void) | null = null;
  #cancelAnchorPickOnEscape = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    this.#finishAnchorPick(null);
  };
  #transformController: TransformController;
  #selectionVisuals: RuntimeSelectionVisuals | null = null;
  #marqueeSelectionState: EditorMarqueeSelectionState | null = null;
  #viewportHelpers: RuntimeViewportHelpers | null = null;
  #lightHelpers: RuntimeLightHelpers | null = null;
  #viewportHelperState: EditorViewportHelperState | null = null;
  #currentHelperSnapshot: ViewportHelperStateSnapshot | null = null;
  #resizeObserver: Pick<ResizeObserver, "observe" | "disconnect"> | null = null;
  #scheduleFrame: RuntimeAnimationFrameScheduler;
  #cancelFrame: RuntimeAnimationFrameCancel;
  #pendingFrame: number | null = null;
  #motionPreview: ActiveNodeMotionPreviewSession | null = null;
  #timelinePreview: ActiveTimelineSession | null = null;
  #timelinePreviewSnapshot: RuntimeTimelinePreviewState | null = null;
  #timelinePreviewMaterials: NodeMotionMaterialController;
  #timelinePreviewUvMotions: NodeMotionUvController;
  #timelinePreviewSubscribers = new Set<RuntimeProjectionSubscriber>();
  #presentationTimelines = new Map<string, ActiveTimelineSession>();
  #previewCameraBase: RuntimeCameraBrowseState | null = null;
  #previewMaterials: NodeMotionMaterialController;
  #previewGlbClips: NodeMotionGlbClipController;
  #previewScanLights: NodeMotionScanLightController;
  #previewFlowIndicators: NodeMotionFlowIndicatorController;
  #previewUvMotions: NodeMotionUvController;
  #previewParticles: NodeMotionParticleController;
  #motionPreviewSubscribers = new Set<RuntimeProjectionSubscriber>();
  #presentationMode = false;
  #presentationPointerListenersMounted = false;
  #presentationNodeBases = new Map<string, RuntimeNodeMotionBase>();
  #presentationCameraBase: RuntimeCameraBrowseState | null = null;
  #presentationCameraTransitioned = false;
  #applyingCameraTransition = false;
  #presentationTracks = new Map<string, RuntimeMotionTrack>();
  #presentationMaterials: NodeMotionMaterialController;
  #presentationGlbClips: NodeMotionGlbClipController;
  #presentationScanLights: NodeMotionScanLightController;
  #presentationFlowIndicators: NodeMotionFlowIndicatorController;
  #presentationUvMotions: NodeMotionUvController;
  #presentationParticles: NodeMotionParticleController;
  #presentationModeSubscribers = new Set<RuntimeProjectionSubscriber>();
  #dataMappings = new Map<string, NodeMotionDataMappingAssignment>();
  #flowDataOverrides = new Map<string, FlowIndicatorLiveOverrides>();
  #lastDataMotionAssignments: readonly NodeMotionDataMappingAssignment[] = [];
  #editDataMappingBases = new Map<string, RuntimeNodeMotionBase>();
  #editFlowDataTracks = new Map<string, RuntimeMotionTrack>();
  #projectedSnapshot: SceneSnapshot | null = null;
  #unsubscribe: (() => void) | null = null;
  #unsubscribeSnap: (() => void) | null = null;
  #unsubscribeViewportHelpers: (() => void) | null = null;
  #unsubscribeTransformMode: (() => void) | null = null;
  #problemSubscribers = new Set<RuntimeProblemSubscriber>();
  #problemVersion = 0;
  #disposed = false;
  #projectGeneration = 0;
  #pointerStart: { clientX: number; clientY: number; button: number; moved: boolean } | null = null;
  #marqueeStart: {
    clientX: number;
    clientY: number;
    point: MarqueeSelectionPoint;
    viewport: RuntimeViewportMetrics;
    button: number;
    pointerId: number;
    mode: SelectionMode;
    cameraControlsEnabled: boolean | null;
  } | null = null;
  #marqueeDragging = false;
  #handleControlsChange = () => {
    if (this.#transformControls?.dragging && this.#motionPreview) {
      this.stopNodeMotionPreview();
    }
    this.invalidateRender();
  };
  #handleCameraControlsChange = () => {
    if (!this.#applyingCameraTransition) {
      this.#cancelActiveCameraTransitions();
    }
    this.invalidateRender();
  };
  #handlePointerDown = (event: PointerEvent) => {
    if (!this.#presentationMode && !this.#anchorPick && this.#interactions.marqueeSelection && event.button === this.#interactions.marqueeSelection.button && !this.#transformControls?.dragging) {
      const viewport = this.#viewportMetrics();
      const point = this.#clientPointToContainerPoint(event.clientX, event.clientY, viewport);
      this.#marqueeStart = {
        clientX: event.clientX,
        clientY: event.clientY,
        point,
        viewport,
        button: event.button,
        pointerId: event.pointerId,
        mode: resolvePointerSelectionMode(event, this.#interactions.marqueeSelection.defaultMode),
        cameraControlsEnabled: this.#controls?.enabled ?? null
      };
      if (this.#controls) {
        this.#controls.enabled = false;
      }
      this.#capturePointer(event.pointerId);
      this.#marqueeSelectionState?.start(point, this.#marqueeStart.mode);
    }

    const pointerOptions = this.#effectivePointerClickOptions();
    if (!pointerOptions || event.button !== pointerOptions.button) {
      return;
    }
    this.#pointerStart = {
      clientX: event.clientX,
      clientY: event.clientY,
      button: event.button,
      moved: false
    };
  };
  #handlePointerUp = (event: PointerEvent) => {
    if (!this.#presentationMode && this.#marqueeStart && event.button === this.#marqueeStart.button) {
      const handled = this.#completeMarquee(event);
      if (handled) {
        return;
      }
    }

    const options = this.#effectivePointerClickOptions();
    const pointerStart = this.#pointerStart;
    this.#pointerStart = null;
    if (!options || !pointerStart || event.button !== pointerStart.button) {
      return;
    }
    const distance = Math.hypot(event.clientX - pointerStart.clientX, event.clientY - pointerStart.clientY);
    if (pointerStart.moved || distance > options.clickTolerance) {
      return;
    }
    if (this.#presentationMode) {
      this.triggerPresentationClickFromPointer({
        clientX: event.clientX,
        clientY: event.clientY
      });
      return;
    }
    this.selectFromPointer({
      clientX: event.clientX,
      clientY: event.clientY,
      modifiers: event,
      mode: resolvePointerSelectionMode(event, options.defaultMode)
    });
  };
  #handleDoubleClick = (event: MouseEvent) => {
    if (this.#presentationMode) {
      return;
    }
    const options = this.#interactions.pointerSelection;
    if (!options || event.button !== options.button) {
      return;
    }
    this.selectFromPointer({
      clientX: event.clientX,
      clientY: event.clientY,
      modifiers: event,
      mode: resolvePointerSelectionMode(event, options.defaultMode),
      drillIn: true
    });
  };
  #handlePointerMove = (event: PointerEvent) => {
    const pointerOptions = this.#effectivePointerClickOptions();
    if (pointerOptions && this.#pointerStart && !this.#pointerStart.moved) {
      const distance = Math.hypot(event.clientX - this.#pointerStart.clientX, event.clientY - this.#pointerStart.clientY);
      if (distance > pointerOptions.clickTolerance) {
        this.#pointerStart.moved = true;
      }
    }

    if (this.#presentationMode) {
      return;
    }

    if (this.#marqueeStart) {
      this.#updateMarquee(event);
      if (this.#marqueeDragging) {
        return;
      }
    }

    if (!this.#viewportHelperState || !this.#currentHelperSnapshot?.visibility.hover) {
      return;
    }
    const rawNodeId = this.#hitNodeFromPointer(event.clientX, event.clientY);
    const nodeId = this.#resolveViewportPickNodeId(rawNodeId, { drillIn: false });
    this.#viewportHelperState.setHover(nodeId);
  };
  #handlePointerCancel = () => {
    this.#cancelMarquee();
    this.#pointerStart = null;
  };
  #handlePointerLeave = () => {
    if (this.#marqueeDragging) {
      return;
    }
    this.#viewportHelperState?.setHover(null);
  };
  #handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      this.#cancelMarquee();
      this.#pointerStart = null;
    }
  };

  constructor(options: ThreeEditorRuntimeOptions) {
    this.#container = options.container;
    this.#store = options.store;
    this.#renderer = (options.rendererFactory ?? createDefaultRenderer)(options.container);
    this.#scheduleFrame = options.scheduleFrame ?? defaultScheduleFrame;
    this.#cancelFrame = options.cancelFrame ?? defaultCancelFrame;
    this.#interactions = normalizeRuntimeInteractionOptions(options.interactions);
    this.projector = new SceneProjector({
      scene: this.scene,
      resolver: options.resolver,
      loader: options.loader,
      textureLoader: options.textureLoader,
      hdrLoader: options.hdrLoader,
      pmrem: options.pmremFactory?.(this.#renderer) ?? createPmremAdapter(this.#renderer)
    });
    this.picker = new ObjectPicker(this.camera, this.projector.objects, options.dispatcher);
    this.#dataColors = new DataColorProjector({ objects: this.projector.objects });
    this.#previewMaterials = new NodeMotionMaterialController(this.projector.objects);
    this.#timelinePreviewMaterials = new NodeMotionMaterialController(this.projector.objects);
    this.#timelinePreviewUvMotions = new NodeMotionUvController(this.scene, this.projector.objects, this.#timelinePreviewMaterials);
    this.#previewGlbClips = new NodeMotionGlbClipController(this.projector.objects);
    this.#previewScanLights = new NodeMotionScanLightController(this.scene, this.projector.objects);
    this.#previewFlowIndicators = new NodeMotionFlowIndicatorController(this.scene, this.projector.objects);
    this.#previewUvMotions = new NodeMotionUvController(this.scene, this.projector.objects, this.#previewMaterials);
    this.#previewParticles = new NodeMotionParticleController(this.scene, this.projector.objects);
    this.#presentationMaterials = new NodeMotionMaterialController(this.projector.objects);
    this.#presentationGlbClips = new NodeMotionGlbClipController(this.projector.objects);
    this.#presentationScanLights = new NodeMotionScanLightController(this.scene, this.projector.objects);
    this.#presentationFlowIndicators = new NodeMotionFlowIndicatorController(this.scene, this.projector.objects);
    this.#presentationUvMotions = new NodeMotionUvController(this.scene, this.projector.objects, this.#presentationMaterials);
    this.#presentationParticles = new NodeMotionParticleController(this.scene, this.projector.objects);
    this.#transformController = new TransformController(this.projector.objects, options.dispatcher);
    this.camera.position.set(0, 2, 5);
    this.camera.lookAt(0, 0, 0);

    this.#container.appendChild(this.#renderer.domElement);
    this.#resizeToContainer(false);
    this.#mountInteractions(options);
    this.#unsubscribe = this.#store.subscribe((snapshot) => {
      void this.project(snapshot);
    });
    void this.project(this.#store.getSnapshot());
  }

  async project(snapshot: SceneSnapshot = this.#store.getSnapshot()): Promise<void> {
    this.#assertActive();
    const generation = this.#beginProject();
    this.#projectedSnapshot = null;
    if (this.#motionPreview) this.stopNodeMotionPreview();
    else this.#notifyMotionPreview();
    if (this.#timelinePreview) this.stopTimelinePreview();
    else this.#notifyTimelinePreview();
    this.#restorePresentationMotions();
    this.#restoreEditDataMappings();
    this.#cancelMarquee();
    this.#pointerStart = null;
    // Authored materials must be clean before the material projector reads them;
    // current status colors are re-applied once the new projection settles.
    this.#dataColors.restoreAll();
    this.projector.setRendererShadowMapAvailable(Boolean(this.#renderer.shadowMap));
    await this.projector.project(snapshot);
    if (this.#disposed || generation !== this.#projectGeneration) {
      return;
    }
    this.#dataColors.reapply();
    this.#syncRendererShadowMap();
    this.#clearStaleViewportHelperTargets();
    this.#syncSelectionVisuals();
    if (this.#presentationMode) {
      this.#viewportHelpers?.setState(PRESENTATION_HIDDEN_HELPERS);
      this.#lightHelpers?.setState(PRESENTATION_HIDDEN_HELPERS);
    } else {
      this.#viewportHelpers?.sync();
      this.#lightHelpers?.sync();
    }
    this.#transformControls?.sync(snapshot);
    this.invalidateRender();
    this.#motionClipProblems = this.#deriveMotionClipProblems(snapshot);
    this.#motionExplodeProblems = this.#deriveMotionExplodeProblems(snapshot);
    this.#motionUvProblems = this.#deriveMotionUvProblems(snapshot);
    this.#publishProblems();
    this.#projectedSnapshot = snapshot;
    if (this.#presentationMode) {
      this.#triggerPresentationSceneLoadMotions();
    }
    this.#notifyMotionPreview();
    this.#notifyTimelinePreview();
    this.#notifyProjection();
  }

  setDataColors(assignments: readonly DataColorAssignment[]): readonly DataColorObjectCapability[] {
    this.#assertActive();
    const unchangedCapabilities = this.#dataColors.getUnchangedCapabilities(assignments);
    if (unchangedCapabilities) {
      return unchangedCapabilities;
    }
    // Restore transient motion materials before DataColorProjector inspects or
    // replaces authored materials, then re-attach non-conflicting motion tracks.
    this.#previewUvMotions.suspendTextureTracks();
    this.#timelinePreviewUvMotions.suspendTextureTracks();
    this.#presentationUvMotions.suspendTextureTracks();
    this.#previewMaterials.restoreAll();
    this.#timelinePreviewMaterials.restoreAll();
    this.#presentationMaterials.restoreAll();
    this.#activeDataColorObjectIds = new Set(
      assignments.filter((assignment) => assignment.color !== null).map((assignment) => assignment.objectNodeId)
    );
    const capabilities = this.#dataColors.set(assignments);
    this.#resyncMotionMaterialTracks();
    this.#previewUvMotions.rebindTextureTracks(this.#projectedSnapshot);
    this.#timelinePreviewUvMotions.rebindTextureTracks(this.#projectedSnapshot);
    this.#presentationUvMotions.rebindTextureTracks(this.#projectedSnapshot);
    this.invalidateRender();
    return capabilities;
  }

  setDataMotionMappings(assignments: readonly NodeMotionDataMappingAssignment[]): void {
    this.#assertActive();
    this.#lastDataMotionAssignments = assignments;
    const previous = this.#dataMappings;
    const next = new Map<string, NodeMotionDataMappingAssignment>();
    const nextFlowOverrides = new Map<string, FlowIndicatorLiveOverrides>();
    const editFlowTargetKeys = new Map<string, { nodeId: string; motionIndex: number }>();
    const snapshotForFlowLookup = this.#projectedSnapshot ?? this.#store.getSnapshot();
    for (const assignment of assignments) {
      if (isFlowDataMappingProperty(assignment.property)) {
        if (assignment.flowMotionIndex !== undefined && assignment.flowMotionIndex !== null) {
          const flowKey = `${assignment.nodeId}\0${assignment.flowMotionIndex}`;
          const existing = nextFlowOverrides.get(flowKey) ?? {};
          if (assignment.property === "flow-speed") {
            if (assignment.value !== null) {
              existing.speed = assignment.value;
            }
          } else if (assignment.property === "flow-color") {
            const targetMotion = getNodeMotions(snapshotForFlowLookup.nodes[assignment.nodeId])[assignment.flowMotionIndex];
            if (isNodeMotionFlowTarget(targetMotion) && supportsNodeMotionFlowColorTarget(targetMotion) && assignment.colorValue) {
              existing.color = assignment.colorValue;
            }
          }
          if (existing.speed !== undefined || existing.color !== undefined) {
            nextFlowOverrides.set(flowKey, existing);
            editFlowTargetKeys.set(flowKey, { nodeId: assignment.nodeId, motionIndex: assignment.flowMotionIndex });
          }
        }
        continue;
      }
      for (const channel of dataMappingAssignmentChannels(assignment)) {
        next.set(`${assignment.nodeId}\0${channel}`, assignment);
      }
    }
    this.#dataMappings = next;
    this.#flowDataOverrides = nextFlowOverrides;
    if (!this.#projectedSnapshot) {
      return;
    }
    if (this.#motionPreview) {
      const borrowedFlowTracks = new Set<ActiveFlowIndicatorTrack>();
      const borrowedUvTracks = new Set<ActiveUvMotionTrack>();
      for (const track of this.#motionPreview.tracks) {
        if (track.motion.kind === "data-mapping" && isFlowDataMappingProperty(track.motion.property)) {
          if (track.flowTrack) borrowedFlowTracks.add(track.flowTrack);
          if (track.uvTrack) borrowedUvTracks.add(track.uvTrack);
        }
      }
      let previewFlowUpdated = false;
      for (const track of this.#motionPreview.tracks) {
        if (!isNodeMotionFlowTarget(track.motion)) continue;
        if (track.flowTrack && borrowedFlowTracks.has(track.flowTrack)) continue;
        if (track.uvTrack && borrowedUvTracks.has(track.uvTrack)) continue;
        const override = this.#flowDataOverrides.get(`${track.nodeId}\0${track.motionIndex}`);
        if (applyFlowLiveOverridesToTrack(track, override, this.#previewFlowIndicators, this.#previewUvMotions)) {
          previewFlowUpdated = true;
        }
      }
      if (previewFlowUpdated) {
        this.invalidateRender();
      }
      return;
    }
    let flowUpdated = false;
    if (this.#presentationMode) {
      for (const track of this.#presentationTracks.values()) {
        if (!isNodeMotionFlowTarget(track.motion)) continue;
        const override = this.#flowDataOverrides.get(`${track.nodeId}\0${track.motionIndex}`);
        if (applyFlowLiveOverridesToTrack(track, override, this.#presentationFlowIndicators, this.#presentationUvMotions)) {
          flowUpdated = true;
        }
      }
      for (const session of this.#presentationTimelines.values()) {
        if (this.#syncTimelineSessionFlowOverrides(session, this.#presentationFlowIndicators, this.#presentationUvMotions)) {
          flowUpdated = true;
        }
      }
    } else if (this.#timelinePreview) {
      if (this.#timelinePreview.playing) {
        flowUpdated = this.#syncTimelineSessionFlowOverrides(
          this.#timelinePreview,
          this.#previewFlowIndicators,
          this.#timelinePreviewUvMotions
        );
      } else {
        applyTimelineSnapshotAtTime(
          this.#timelinePreview.timeline,
          this.#timelinePreview.timeSeconds,
          this.#timelinePreviewApplyOptions(this.#timelinePreview)
        );
        flowUpdated = true;
      }
    } else {
      flowUpdated = this.#syncEditFlowDataTracks(editFlowTargetKeys);
    }
    if (!this.#presentationMode && next.size === 0) {
      if (this.#editDataMappingBases.size > 0) {
        this.#restoreEditTransformDataMappings();
        this.#syncSelectionVisuals();
        this.#syncRendererShadowMap();
        this.invalidateRender();
      } else if (flowUpdated) {
        this.invalidateRender();
      }
      return;
    }
    const bases = this.#presentationMode ? this.#presentationNodeBases : this.#editDataMappingBases;
    const updatedObjects = new Set<Object3D>();
    for (const [key, prev] of previous) {
      if (!next.has(key)) {
        const channel = parseChannelKey(key);
        const base = bases.get(prev.nodeId);
        if (base && channel) {
          restoreDataMappingChannel(base, channel);
          updatedObjects.add(base.object);
        }
      }
    }
    const processed = new Set<NodeMotionDataMappingAssignment>();
    for (const assignment of next.values()) {
      if (processed.has(assignment)) continue;
      processed.add(assignment);
      const ownedChannels = dataMappingAssignmentChannels(assignment).filter(
        (channel) => next.get(`${assignment.nodeId}\0${channel}`) === assignment
      );
      if (ownedChannels.length === 0) continue;
      if (this.#presentationMode) {
        this.#yieldOrEvictPresentationTracks(assignment.nodeId, ownedChannels);
        this.#yieldPresentationTimelines(assignment.nodeId, ownedChannels);
      }
      const object = this.getNodeTarget(assignment.nodeId);
      if (!object) continue;
      if (assignment.value === null) {
        const base = bases.get(assignment.nodeId);
        if (base) {
          for (const channel of ownedChannels) {
            restoreDataMappingChannel(base, channel);
          }
          updatedObjects.add(base.object);
        }
        continue;
      }
      let base = bases.get(assignment.nodeId);
      if (!base) {
        const timelinePreviewBase = !this.#presentationMode ? this.#timelinePreview?.nodeBases.get(assignment.nodeId) : undefined;
        const saved = this.#presentationMode
          ? this.#presentationGlbClips.getOriginalState(object)
          : timelinePreviewBase
            ? {
              position: timelinePreviewBase.basePosition,
              quaternion: timelinePreviewBase.baseQuaternion,
              scale: timelinePreviewBase.baseScale
            }
            : undefined;
        base = createRuntimeNodeMotionBase(assignment.nodeId, object, saved);
        bases.set(assignment.nodeId, base);
      }
      applyDataMappingChannelValue(base, assignment, ownedChannels);
      updatedObjects.add(base.object);
    }
    if (updatedObjects.size > 0) {
      for (const object of updatedObjects) {
        object.updateMatrix();
        object.updateWorldMatrix(true, true);
      }
      if (!this.#presentationMode) {
        this.#syncSelectionVisuals();
      }
      this.#syncRendererShadowMap();
      this.invalidateRender();
    } else if (flowUpdated) {
      this.invalidateRender();
    }
  }

  #syncTimelineSessionFlowOverrides(
    session: ActiveTimelineSession,
    flowIndicators: NodeMotionFlowIndicatorController,
    uvMotions: NodeMotionUvController
  ): boolean {
    let updated = false;
    for (const track of session.actionFlowTracks.values()) {
      const override = this.#flowDataOverrides.get(`${track.nodeId}\0${track.motionIndex}`);
      flowIndicators.updateOverrides(track, {
        speed: override?.speed ?? null,
        color: override?.color ?? null
      });
      updated = true;
    }
    for (const entry of session.actionUvTracks.values()) {
      const override = this.#flowDataOverrides.get(`${entry.nodeId}\0${entry.motionIndex}`);
      uvMotions.updateOverrides(entry.track, normalizeUvMotionLiveOverrides(override));
      updated = true;
    }
    return updated;
  }

  #yieldOrEvictPresentationTracks(
    nodeId: string,
    claimedChannels: readonly NodeMotionPropertyChannel[]
  ): RuntimeMotionTrack[] {
    const affected: RuntimeMotionTrack[] = [];
    const targetObject = this.getNodeTarget(nodeId);
    for (const [key, track] of [...this.#presentationTracks]) {
      if (track.motion.kind === "glb-clip" && track.glbClipTrack) {
        const { yieldedAny, remaining } = this.#presentationGlbClips.yieldChannels(
          track.glbClipTrack,
          (binding) =>
            isGlbClipTransformChannel(binding.channel) &&
            claimedChannels.includes(binding.channel) &&
            (binding.linkedNodeIds.includes(nodeId) || (targetObject !== undefined && binding.targetObject === targetObject))
        );
        if (yieldedAny) {
          affected.push(track);
          if (!remaining) {
            this.#presentationGlbClips.disposeTrack(track.glbClipTrack);
            this.#presentationTracks.delete(key);
          }
        }
        continue;
      }
      if (track.motion.kind === "explode" && track.explodeTrack) {
        if (!claimedChannels.includes("position")) continue;
        const { yieldedAny, remaining } = yieldExplodeTrackParts(
          track.explodeTrack,
          (binding) => binding.nodeId === nodeId || (targetObject !== undefined && binding.object === targetObject)
        );
        if (yieldedAny) {
          affected.push(track);
          if (!remaining) {
            this.#presentationTracks.delete(key);
          }
        }
        continue;
      }
      if (track.nodeId !== nodeId) continue;
      if (!doChannelListsOverlap(track.channels, claimedChannels)) continue;
      affected.push(track);
      const canYieldRotationOnly =
        track.motion.kind === "path" &&
        track.channels.includes("position") &&
        !claimedChannels.includes("position") &&
        claimedChannels.includes("rotation");
      if (canYieldRotationOnly) {
        track.rotationYielded = true;
        track.channels = track.channels.filter((channel) => channel !== "rotation");
      } else {
        if (track.scanLightTrack) {
          this.#presentationScanLights.disposeTrack(track.scanLightTrack);
        }
        if (track.flowTrack && track.ownsFlowTrack) {
          this.#presentationFlowIndicators.disposeTrack(track.flowTrack);
        }
        if (track.uvTrack) {
          this.#presentationUvMotions.disposeTrack(track.uvTrack);
        }
        if (track.particleTrack) {
          this.#presentationParticles.disposeTrack(track.particleTrack);
        }
        this.#presentationTracks.delete(key);
      }
    }
    return affected;
  }

  #deriveMotionClipProblems(snapshot: SceneSnapshot): Problem[] {
    const problems: Problem[] = [];
    for (const node of Object.values(snapshot.nodes)) {
      if (node.kind !== "object") continue;
      const target = this.projector.objects.getTarget(node.id);
      if (!target || target.object.userData.problem || target.object.userData.runtimePlaceholder) continue;
      const motions = getNodeMotions(node);
      if (motions.length === 0) continue;
      const loadedClips = this.projector.getLoadedAnimations(node.objectId);
      const object = snapshot.objects[node.objectId];
      for (let motionIndex = 0; motionIndex < motions.length; motionIndex += 1) {
        const motion = motions[motionIndex]!;
        if (!isGlbClipMotion(motion)) continue;
        const resolved = resolveLoadedAnimationClip(loadedClips, motion);
        if (resolved) continue;
        problems.push(createMotionGlbClipMissingProblem(
          node.id,
          node.objectId,
          motionIndex,
          formatGlbClipRef(motion),
          object?.asset.id
        ));
      }
    }
    return problems;
  }

  getExplodePartStatus(partNodeId: string): NodeMotionExplodePartStatus {
    if (this.#disposed || !this.#projectedSnapshot) return "loading";
    return this.#resolveExplodePartStatus(this.#projectedSnapshot, partNodeId);
  }

  #isPartOwnerAssetUnavailable(snapshot: SceneSnapshot, partNodeId: string): boolean {
    const partNode = snapshot.nodes[partNodeId];
    if (partNode?.kind !== "object" && partNode?.kind !== "imported") return false;
    const owner = partNode.kind === "object"
      ? this.projector.objects.getTarget(partNode.id)?.object
      : this.projector.objects.getObject(partNode.ownerObjectId);
    return !owner || Boolean(owner.userData.problem) || Boolean(owner.userData.runtimePlaceholder);
  }

  #resolveExplodePartStatus(snapshot: SceneSnapshot, partNodeId: string): NodeMotionExplodePartStatus {
    const partNode = snapshot.nodes[partNodeId];
    if (!supportsNodeMotionExplodePart(partNode)) return "missing";
    if (partNode.kind === "imported" && partNode.remap?.status === "unresolved") return "unresolved";
    if (this.#isPartOwnerAssetUnavailable(snapshot, partNodeId)) return "unresolved";
    const target = this.projector.objects.getTarget(partNodeId);
    if (!target) return "unresolved";
    return target.transformable ? "ready" : "not-transformable";
  }

  #deriveMotionExplodeProblems(snapshot: SceneSnapshot): Problem[] {
    const problems: Problem[] = [];
    for (const node of Object.values(snapshot.nodes)) {
      if (!supportsNodeMotion(node)) continue;
      const motions = getNodeMotions(node);
      if (motions.length === 0) continue;
      const ownerObjectId = node.kind === "object" ? node.objectId : node.ownerObjectId;
      const object = snapshot.objects[ownerObjectId];
      const problemTarget: Problem["target"] = node.kind === "imported"
        ? { kind: "imported-target", objectId: node.ownerObjectId, nodeId: node.id, importKey: node.importKey }
        : { kind: "object", objectId: node.objectId };
      for (let motionIndex = 0; motionIndex < motions.length; motionIndex += 1) {
        const motion = motions[motionIndex]!;
        if (!isExplodeMotion(motion)) continue;
        for (let partIndex = 0; partIndex < motion.parts.length; partIndex += 1) {
          const part = motion.parts[partIndex]!;
          if (!isNodeMotionExplodePartResolved(snapshot, part.nodeId)) continue;
          if (this.#isPartOwnerAssetUnavailable(snapshot, part.nodeId)) continue;
          const status = this.#resolveExplodePartStatus(snapshot, part.nodeId);
          if (status === "not-transformable" || status === "unresolved") {
            problems.push(createMotionExplodePartUnresolvedProblem(
              node.id,
              ownerObjectId,
              motionIndex,
              partIndex,
              part.nodeId,
              status,
              object?.asset.id,
              problemTarget
            ));
          }
        }
      }
    }
    return problems;
  }

  #deriveMotionUvProblems(snapshot: SceneSnapshot): Problem[] {
    const problems: Problem[] = [];
    for (const node of Object.values(snapshot.nodes)) {
      if (!supportsNodeMotion(node)) continue;
      const motions = getNodeMotions(node);
      if (motions.length === 0) continue;
      const target = this.projector.objects.getTarget(node.id);
      const ownerObjectId = node.kind === "object" ? node.objectId : node.ownerObjectId;
      const owner = node.kind === "object" ? target?.object : this.projector.objects.getObject(ownerObjectId);
      if (!owner || owner.userData.problem || owner.userData.runtimePlaceholder) continue;
      if (!target || (node.kind === "imported" && node.remap?.status === "unresolved")) continue;
      const object = snapshot.objects[ownerObjectId];
      const problemTarget: Problem["target"] = node.kind === "imported"
        ? { kind: "imported-target", objectId: node.ownerObjectId, nodeId: node.id, importKey: node.importKey }
        : { kind: "object", objectId: node.objectId };
      for (let motionIndex = 0; motionIndex < motions.length; motionIndex += 1) {
        const motion = motions[motionIndex]!;
        if (!isUvMotion(motion)) continue;
        const inspection = this.#previewUvMotions.inspectTarget(node.id, target.object, motion, snapshot);
        if (
          inspection.status === "no-mesh" ||
          inspection.status === "missing-uv" ||
          inspection.status === "missing-texture" ||
          inspection.status === "material-slot-unresolved"
        ) {
          problems.push(createMotionUvUnsupportedProblem(
            node.id,
            ownerObjectId,
            motionIndex,
            inspection.status,
            {
              assetId: object?.asset.id,
              target: problemTarget,
              ...(inspection.status === "missing-texture" ? { textureSlot: resolveNodeMotionUvTextureSlot(motion) } : {}),
              ...(inspection.status === "material-slot-unresolved" ? { materialSlotKey: motion.materialSlotKey } : {})
            }
          ));
        }
      }
    }
    return problems;
  }

  getGlbAnimationClips(nodeId: string): readonly GlbAnimationClipInfo[] {
    const snapshot = this.#projectedSnapshot ?? this.#store.getSnapshot();
    const node = snapshot.nodes[nodeId];
    if (!node || node.kind !== "object") return [];
    const target = this.projector.objects.getTarget(nodeId);
    if (target && !target.object.userData.problem && !target.object.userData.runtimePlaceholder && this.#projectedSnapshot) {
      const loaded = this.projector.getLoadedAnimations(node.objectId);
      return loaded.map((clip, index) => ({
        id: `animations/${index}`,
        index,
        ...(clip.name ? { name: clip.name } : {}),
        ...(Number.isFinite(clip.duration) && clip.duration >= 0 ? { durationSeconds: clip.duration } : {})
      }));
    }
    return getGlbAnimationClipsFromSnapshot(snapshot, nodeId);
  }

  #resolveRuntimeGlbClip(nodeId: string, motion: GlbClipMotion): AnimationClip | null {
    if (!this.#projectedSnapshot) return null;
    const node = this.#projectedSnapshot.nodes[nodeId];
    if (!node || node.kind !== "object") return null;
    const loadedClips = this.projector.getLoadedAnimations(node.objectId);
    return resolveLoadedAnimationClip(loadedClips, motion);
  }

  #hasDataMappingForChannel(nodeId: string, channel: NodeMotionPropertyChannel): boolean {
    if (channel !== "rotation" && channel !== "position") return false;
    if (this.#dataMappings.has(`${nodeId}\0${channel}`)) return true;
    const node = this.#projectedSnapshot?.nodes[nodeId];
    return getNodeMotions(node).some(
      (motion) => motion.kind === "data-mapping" && getNodeMotionPropertyChannels(motion, node).includes(channel)
    );
  }

  #restoreEditTransformDataMappings(): void {
    for (const base of this.#editDataMappingBases.values()) {
      base.object.position.copy(base.basePosition);
      base.object.quaternion.copy(base.baseQuaternion);
      base.object.scale.copy(base.baseScale);
      base.object.updateMatrix();
      base.object.updateWorldMatrix(true, true);
    }
    this.#editDataMappingBases.clear();
  }

  #disposeEditFlowDataTrack(flowKey: string, track: RuntimeMotionTrack): void {
    if (track.flowTrack) {
      this.#previewFlowIndicators.disposeTrack(track.flowTrack);
    }
    if (track.uvTrack) {
      this.#previewUvMotions.disposeTrack(track.uvTrack);
    }
    this.#editFlowDataTracks.delete(flowKey);
  }

  #restoreEditFlowDataTracks(): void {
    for (const [flowKey, track] of [...this.#editFlowDataTracks]) {
      this.#disposeEditFlowDataTrack(flowKey, track);
    }
  }

  #restoreEditDataMappings(): void {
    this.#restoreEditTransformDataMappings();
    this.#restoreEditFlowDataTracks();
  }

  #syncEditFlowDataTracks(targets: ReadonlyMap<string, { nodeId: string; motionIndex: number }>): boolean {
    if (!this.#projectedSnapshot) return false;
    // Resolve final winning target per overlapping channel (last-wins) so repeated polls
    // never evict and recreate tracks from phase 0.
    const resolvedTargets = new Map<string, {
      nodeId: string;
      motionIndex: number;
      node: SceneNode;
      motion: NodeMotionFlowTargetMotion;
      object: Object3D;
      channel: NodeMotionPropertyChannel;
    }>();
    for (const [flowKey, { nodeId, motionIndex }] of targets) {
      const node = this.#projectedSnapshot.nodes[nodeId];
      if (!node) continue;
      const motion = getNodeMotions(node)[motionIndex];
      if (!isNodeMotionFlowTarget(motion)) continue;
      if (motion.kind === "uv-motion" && resolveNodeMotionUvAction(motion) === "stop") continue;
      if (this.#getNodeMotionTargetState(nodeId, motion) !== "ready") continue;
      const object = this.getNodeTarget(nodeId);
      if (!object) continue;
      const channel = getNodeMotionPropertyChannel(motion);
      for (const [existingKey, existingEntry] of [...resolvedTargets]) {
        if (existingEntry.nodeId === nodeId && doNodeMotionPropertyChannelsOverlap(existingEntry.channel, channel)) {
          resolvedTargets.delete(existingKey);
        }
      }
      resolvedTargets.set(flowKey, { nodeId, motionIndex, node, motion, object, channel });
    }
    let updated = false;
    for (const [flowKey, track] of [...this.#editFlowDataTracks]) {
      if (!resolvedTargets.has(flowKey)) {
        this.#disposeEditFlowDataTrack(flowKey, track);
        updated = true;
      }
    }
    for (const [flowKey, entry] of resolvedTargets) {
      const override = this.#flowDataOverrides.get(flowKey);
      const existing = this.#editFlowDataTracks.get(flowKey);
      if (existing) {
        if (applyFlowLiveOverridesToTrack(existing, override, this.#previewFlowIndicators, this.#previewUvMotions)) {
          updated = true;
        }
        continue;
      }
      const base = createRuntimeNodeMotionBase(entry.nodeId, entry.object);
      const track = createRuntimeMotionTrack(
        entry.nodeId,
        entry.motionIndex,
        base,
        entry.motion,
        {
          materials: this.#previewMaterials,
          flowIndicators: this.#previewFlowIndicators,
          uvMotions: this.#previewUvMotions,
          uvSnapshot: this.#projectedSnapshot,
          objects: this.projector.objects,
          isChannelHandoff: false,
          node: entry.node,
          flowOverrides: override
        }
      );
      if (track) {
        this.#editFlowDataTracks.set(flowKey, track);
        updated = true;
      }
    }
    return updated;
  }

  #hasActiveDataColor(nodeId: string): boolean {
    if (this.#activeDataColorObjectIds.size === 0) return false;
    if (this.#activeDataColorObjectIds.has(nodeId)) return true;
    const node = this.#projectedSnapshot?.nodes[nodeId] ?? this.#store.getSnapshot().nodes[nodeId];
    if (node?.kind !== "imported") return false;
    for (const activeObjectNodeId of this.#activeDataColorObjectIds) {
      const activeNode = this.#projectedSnapshot?.nodes[activeObjectNodeId] ?? this.#store.getSnapshot().nodes[activeObjectNodeId];
      if (activeNode?.kind === "object" && activeNode.objectId === node.ownerObjectId) {
        return true;
      }
    }
    return false;
  }

  #resyncMotionMaterialTracks(): void {
    const syncTrackList = (tracks: RuntimeMotionTrack[], materials: NodeMotionMaterialController, dropBlocked: boolean) => {
      for (const track of tracks) {
        if (track.motion.kind !== "material-transition") continue;
        if (track.motion.property === "color" && this.#hasActiveDataColor(track.nodeId)) {
          track.materialTrack = null;
          if (dropBlocked) track.active = false;
          continue;
        }
        const rebuilt = materials.beginTrack(track.nodeId, track.base.object, track.motion);
        track.materialTrack = rebuilt;
        if (rebuilt && !track.active) {
          const playback = resolveNodeMotionPlayback(track.motion);
          const resetToBase = playback.mode === "once" && playback.endBehavior === "reset";
          materials.applyTrack(rebuilt, resetToBase ? 0 : 1, { resetToBase, useBaseAsStart: true });
        }
      }
    };
    if (this.#motionPreview) {
      syncTrackList(this.#motionPreview.tracks, this.#previewMaterials, false);
    }
    if (this.#presentationTracks.size > 0) {
      for (const [key, track] of [...this.#presentationTracks]) {
        if (track.motion.kind === "material-transition" && track.motion.property === "color" && this.#hasActiveDataColor(track.nodeId)) {
          this.#presentationTracks.delete(key);
        }
      }
      syncTrackList([...this.#presentationTracks.values()], this.#presentationMaterials, true);
    }
    if (this.#timelinePreview) {
      applyTimelineSnapshotAtTime(
        this.#timelinePreview.timeline,
        this.#timelinePreview.timeSeconds,
        this.#timelinePreviewApplyOptions(this.#timelinePreview)
      );
    }
    if (this.#presentationTimelines.size > 0) {
      for (const session of this.#presentationTimelines.values()) {
        applyTimelineSnapshotAtTime(
          session.timeline,
          session.timeSeconds,
          {
            ...this.#presentationTimelineApplyOptions(session),
            continuousTimeSeconds: session.timeSeconds + session.postEndElapsedSeconds,
            isPlaybackStep: true
          }
        );
      }
    }
  }

  subscribeProjection(subscriber: RuntimeProjectionSubscriber): Unsubscribe {
    this.#assertActive();
    this.#projectionSubscribers.add(subscriber);
    return () => {
      this.#projectionSubscribers.delete(subscriber);
    };
  }

  getNodeMotionPreviewState(nodeId: string, motionIndex?: number): NodeMotionPreviewState {
    if (this.#disposed || this.#presentationMode) return "unavailable";
    if (this.#motionPreview?.nodeId === nodeId) {
      if (motionIndex === undefined || this.#motionPreview.motionIndex === null || this.#motionPreview.motionIndex === motionIndex) {
        return "playing";
      }
    }
    const motion = motionIndex !== undefined && this.#projectedSnapshot
      ? getNodeMotions(this.#projectedSnapshot.nodes[nodeId])[motionIndex]
      : undefined;
    if (motion) {
      return this.#getNodeMotionTargetState(nodeId, motion);
    }
    if (this.#projectedSnapshot) {
      const motions = getNodeMotions(this.#projectedSnapshot.nodes[nodeId]);
      if (motions.length === 1) {
        return this.#getNodeMotionTargetState(nodeId, motions[0]!);
      }
      if (motions.length > 1) {
        const states = motions.map((entry) => this.#getNodeMotionTargetState(nodeId, entry));
        if (states.includes("ready")) return "ready";
        return states[0] ?? "unavailable";
      }
    }
    return this.#getNodeMotionTargetState(nodeId);
  }

  getActiveNodeMotionPreview(): ActiveNodeMotionPreviewRef | null {
    if (!this.#motionPreview) return null;
    return { nodeId: this.#motionPreview.nodeId, motionIndex: this.#motionPreview.motionIndex };
  }

  #getNodeMotionTargetState(
    nodeId: string,
    motion?: NodeMotion
  ): Exclude<NodeMotionPreviewState, "playing"> {
    if (this.#disposed) return "unavailable";
    if (!this.#projectedSnapshot) return "loading";
    const node = this.#projectedSnapshot.nodes[nodeId];
    if (!supportsNodeMotion(node)) return "unavailable";
    const target = this.projector.objects.getTarget(nodeId);
    const owner = node.kind === "object" ? target?.object : this.projector.objects.getObject(node.ownerObjectId);
    if (!owner || owner.userData.problem || owner.userData.runtimePlaceholder) return "asset-unavailable";
    if (!target || (node.kind === "imported" && node.remap?.status === "unresolved")) return "target-unresolved";
    if (motion && !supportsNodeMotionKind(node, motion.kind)) {
      return "unavailable";
    }
    if (motion?.kind === "material-transition") {
      return this.#previewMaterials.supportsProperty(nodeId, target.object, motion.property)
        ? "ready"
        : "material-unsupported";
    }
    if (motion?.kind === "scan-light") {
      return this.#previewScanLights.supportsTarget(nodeId, target.object)
        ? "ready"
        : "mesh-unsupported";
    }
    if (motion?.kind === "flow-indicator") {
      return this.#previewFlowIndicators.supportsTarget(nodeId, target.object)
        ? "ready"
        : "mesh-unsupported";
    }
    if (motion?.kind === "uv-motion") {
      const inspection = this.#previewUvMotions.inspectTarget(nodeId, target.object, motion, this.#projectedSnapshot);
      return uvInspectionStatusToPreviewState(inspection.status);
    }
    if (motion?.kind === "particle") {
      return "ready";
    }
    if (motion?.kind === "camera-transition") {
      return isNodeMotionCameraViewResolved(this.#projectedSnapshot, motion.cameraViewId)
        ? "ready"
        : "camera-missing";
    }
    if (motion?.kind === "data-mapping" && isFlowDataMappingProperty(motion.property)) {
      const resolvedFlow = resolveNodeMotionFlowTarget(node, motion.flowMotionId, motion.property);
      if (!resolvedFlow) {
        return "flow-missing";
      }
      if (motion.property === "flow-color" && !supportsNodeMotionFlowColorTarget(resolvedFlow.motion)) {
        return "flow-color-texture-unsupported";
      }
      if (resolvedFlow.motion.kind === "uv-motion") {
        const inspection = this.#previewUvMotions.inspectTarget(
          nodeId,
          target.object,
          resolvedFlow.motion,
          this.#projectedSnapshot
        );
        return uvInspectionStatusToPreviewState(inspection.status);
      }
      return this.#previewFlowIndicators.supportsTarget(nodeId, target.object)
        ? "ready"
        : "mesh-unsupported";
    }
    if (motion?.kind === "data-mapping" && motion.property === "path-progress") {
      if (!resolveNodeMotionPathTarget(node, motion.pathMotionId)) {
        return "path-missing";
      }
    }
    if (motion && isTargetConstraintMotion(motion)) {
      if (!this.#isMotionFollowTargetAvailable(nodeId, motion.targetNodeId)) {
        return "target-missing";
      }
    }
    if (motion?.kind === "glb-clip") {
      return this.#resolveRuntimeGlbClip(nodeId, motion) ? "ready" : "clip-missing";
    }
    if (motion?.kind === "explode") {
      if (motion.parts.length === 0) return "part-missing";
      for (const part of motion.parts) {
        const partStatus = this.#resolveExplodePartStatus(this.#projectedSnapshot, part.nodeId);
        if (partStatus !== "ready") return "part-missing";
      }
      return "ready";
    }
    return target.transformable ? "ready" : "target-not-transformable";
  }

  #isMotionFollowTargetAvailable(nodeId: string, targetNodeId: string | undefined): boolean {
    if (!this.#projectedSnapshot || !isNodeMotionFollowTargetResolved(this.#projectedSnapshot, nodeId, targetNodeId)) {
      return false;
    }
    const targetNode = this.#projectedSnapshot.nodes[targetNodeId!];
    const target = this.projector.objects.getTarget(targetNodeId!);
    if (!targetNode || !target) return false;
    if (targetNode.kind === "object") {
      if (target.object.userData.problem || target.object.userData.runtimePlaceholder) return false;
    } else if (targetNode.kind === "imported") {
      const owner = this.projector.objects.getObject(targetNode.ownerObjectId);
      if (!owner || owner.userData.problem || owner.userData.runtimePlaceholder) return false;
    }
    return true;
  }

  subscribeNodeMotionPreview(subscriber: RuntimeProjectionSubscriber): Unsubscribe {
    this.#motionPreviewSubscribers.add(subscriber);
    return () => { this.#motionPreviewSubscribers.delete(subscriber); };
  }

  startNodeMotionPreview(nodeId: string, motionIndex?: number): boolean {
    const snapshot = this.#store.getSnapshot();
    if (this.#presentationMode || snapshot.selection.nodeId !== nodeId || snapshot.selection.nodeIds.length !== 1 ||
      this.#transformControls?.dragging || this.#motionPreview) return false;
    if (this.#timelinePreview) this.stopTimelinePreview();
    const node = snapshot.nodes[nodeId];
    const object = this.getNodeTarget(nodeId);
    if (!supportsNodeMotion(node) || !object) return false;
    const motions = getNodeMotions(node);
    if (motions.length === 0) return false;

    const selectedEntries: { index: number; motion: NodeMotion }[] = motionIndex !== undefined
      ? (motions[motionIndex] ? [{ index: motionIndex, motion: motions[motionIndex]! }] : [])
      : [
        ...motions.map((motion, index) => ({ index, motion }))
          .filter((entry) => !(entry.motion.kind === "data-mapping" && isFlowDataMappingProperty(entry.motion.property))),
        ...motions.map((motion, index) => ({ index, motion }))
          .filter((entry) => entry.motion.kind === "data-mapping" && isFlowDataMappingProperty(entry.motion.property))
      ];
    if (selectedEntries.length === 0) return false;

    this.#restoreEditDataMappings();
    const base = createRuntimeNodeMotionBase(nodeId, object);
    const previewBasesByNodeId = new Map<string, RuntimeNodeMotionBase>([[nodeId, base]]);
    const getOrCreatePreviewBase = (partNodeId: string): RuntimeNodeMotionBase | null => {
      const existing = previewBasesByNodeId.get(partNodeId);
      if (existing) return existing;
      const partObject = this.getNodeTarget(partNodeId);
      if (!partObject) return null;
      const created = createRuntimeNodeMotionBase(partNodeId, partObject);
      previewBasesByNodeId.set(partNodeId, created);
      return created;
    };
    const channelTracks = new Map<string, RuntimeMotionTrack>();
    let previewCameraBase: RuntimeCameraBrowseState | null = null;
    const restorePreviewControllers = () => {
      this.#previewUvMotions.restoreAll();
      this.#previewMaterials.restoreAll();
      this.#previewGlbClips.restoreAll();
      this.#previewScanLights.restoreAll();
      this.#previewFlowIndicators.restoreAll();
      this.#previewParticles.restoreAll();
      if (!this.#disposed && !this.#presentationMode && this.#lastDataMotionAssignments.length > 0) {
        this.setDataMotionMappings(this.#lastDataMotionAssignments);
      }
    };
    const findExistingPreviewFlowTrack = (targetFlowIndex: number): ActiveFlowIndicatorTrack | null => {
      for (const existing of channelTracks.values()) {
        if (existing.flowTrack && existing.flowTargetMotionIndex === targetFlowIndex) {
          return existing.flowTrack;
        }
      }
      return null;
    };
    const findExistingPreviewUvTrack = (targetFlowIndex: number): ActiveUvMotionTrack | null => {
      for (const existing of channelTracks.values()) {
        if (existing.uvTrack && existing.flowTargetMotionIndex === targetFlowIndex) {
          return existing.uvTrack;
        }
      }
      return null;
    };
    const syntheticFlowPreviewIndices = new Set<number>();
    for (const entry of selectedEntries) {
      if (entry.motion.kind === "data-mapping" && isFlowDataMappingProperty(entry.motion.property)) {
        const resolved = resolveNodeMotionFlowTarget(node, entry.motion.flowMotionId, entry.motion.property);
        if (resolved) {
          syntheticFlowPreviewIndices.add(resolved.motionIndex);
        }
      }
    }
    for (const entry of selectedEntries) {
      if (this.#getNodeMotionTargetState(nodeId, entry.motion) !== "ready") {
        if (motionIndex !== undefined) {
          restorePreviewControllers();
          return false;
        }
        continue;
      }
      if (entry.motion.kind === "explode") {
        const phase: ExplodePhase = resolveNodeMotionExplodeAction(entry.motion) === "reassemble"
          ? "reassemble"
          : "explode";
        const explodeTrack = createActiveExplodeTrack({
          nodeId,
          motionIndex: entry.index,
          ownerObject: object,
          motion: cloneNodeMotion(entry.motion) as ExplodeMotion,
          phase,
          startFromExploded: phase === "reassemble",
          resolvePartBase: getOrCreatePreviewBase
        });
        if (!explodeTrack) {
          if (motionIndex !== undefined) {
            restorePreviewControllers();
            return false;
          }
          continue;
        }
        const claimedObjects = new Set(explodeTrack.parts.map((part) => part.object));
        for (const [existingKey, existingTrack] of [...channelTracks]) {
          if (existingTrack.motion.kind === "explode" && existingTrack.explodeTrack) {
            const { remaining } = yieldExplodeTrackParts(
              existingTrack.explodeTrack,
              (binding) => claimedObjects.has(binding.object)
            );
            if (!remaining) {
              channelTracks.delete(existingKey);
            }
          } else if (existingTrack.motion.kind === "glb-clip" && existingTrack.glbClipTrack) {
            const { remaining } = this.#previewGlbClips.yieldChannels(
              existingTrack.glbClipTrack,
              (binding) => binding.channel === "position" && claimedObjects.has(binding.targetObject)
            );
            if (!remaining) {
              this.#previewGlbClips.disposeTrack(existingTrack.glbClipTrack);
              channelTracks.delete(existingKey);
            }
          } else if (existingTrack.channels.includes("position") && claimedObjects.has(existingTrack.base.object)) {
            channelTracks.delete(existingKey);
          }
        }
        const track = createRuntimeMotionTrack(
          nodeId,
          entry.index,
          base,
          entry.motion,
          {
            materials: this.#previewMaterials,
            objects: this.projector.objects,
            isChannelHandoff: false,
            node,
            explodeTrack
          }
        );
        if (track) {
          channelTracks.set(`explode\0${entry.index}`, track);
        }
        continue;
      }
      if (entry.motion.kind === "glb-clip") {
        const clip = this.#resolveRuntimeGlbClip(nodeId, entry.motion);
        if (!clip) {
          if (motionIndex !== undefined) {
            restorePreviewControllers();
            return false;
          }
          continue;
        }
        const glbClipTrack = this.#previewGlbClips.beginTrack({
          nodeId,
          motionIndex: entry.index,
          ownerRoot: object,
          clip,
          motion: cloneNodeMotion(entry.motion) as GlbClipMotion,
          isBlockedChannel: () => false,
          isHandoffChannel: () => false,
          getExistingBase: (linkedNodeIds) => linkedNodeIds.includes(nodeId) ? base : undefined
        });
        if (!glbClipTrack) {
          if (motionIndex !== undefined) {
            restorePreviewControllers();
            return false;
          }
          continue;
        }
        const claimedKeys = new Set(
          glbClipTrack.bindings
            .filter((binding) => !glbClipTrack.yieldedKeys.has(glbClipBindingKey(binding.targetObject, binding.channel)))
            .map((binding) => glbClipBindingKey(binding.targetObject, binding.channel))
        );
        for (const [existingKey, existingTrack] of [...channelTracks]) {
          if (existingTrack.motion.kind === "explode" && existingTrack.explodeTrack) {
            const { remaining } = yieldExplodeTrackParts(
              existingTrack.explodeTrack,
              (binding) => claimedKeys.has(glbClipBindingKey(binding.object, "position"))
            );
            if (!remaining) {
              channelTracks.delete(existingKey);
            }
          } else if (existingTrack.motion.kind === "glb-clip" && existingTrack.glbClipTrack) {
            const { remaining } = this.#previewGlbClips.yieldChannels(
              existingTrack.glbClipTrack,
              (binding) => claimedKeys.has(glbClipBindingKey(binding.targetObject, binding.channel))
            );
            if (!remaining) {
              this.#previewGlbClips.disposeTrack(existingTrack.glbClipTrack);
              channelTracks.delete(existingKey);
            }
          } else {
            const matchingChannels = existingTrack.channels.filter(
              (channel) =>
                (channel === "position" || channel === "rotation" || channel === "scale") &&
                claimedKeys.has(glbClipBindingKey(existingTrack.base.object, channel))
            );
            if (matchingChannels.length > 0) {
              const canYieldRotationOnly =
                existingTrack.motion.kind === "path" &&
                existingTrack.channels.includes("position") &&
                !matchingChannels.includes("position") &&
                matchingChannels.includes("rotation");
              if (canYieldRotationOnly) {
                existingTrack.rotationYielded = true;
                existingTrack.channels = existingTrack.channels.filter((channel) => channel !== "rotation");
              } else {
                channelTracks.delete(existingKey);
              }
            }
          }
        }
        const track = createRuntimeMotionTrack(
          nodeId,
          entry.index,
          base,
          entry.motion,
          {
            materials: this.#previewMaterials,
            objects: this.projector.objects,
            isChannelHandoff: false,
            node,
            glbClipTrack
          }
        );
        if (track) {
          channelTracks.set(`glb-clip\0${entry.index}`, track);
        }
        continue;
      }
      if (
        motionIndex === undefined &&
        entry.motion.kind === "particle" &&
        resolveNodeMotionParticleAction(entry.motion) === "stop" &&
        channelTracks.has("particle")
      ) {
        continue;
      }
      if (
        motionIndex === undefined &&
        entry.motion.kind === "uv-motion" &&
        resolveNodeMotionUvAction(entry.motion) === "stop"
      ) {
        const stopChannel = getNodeMotionPropertyChannel(entry.motion);
        const hasOverlappingUv = [...channelTracks.values()].some((existingTrack) =>
          doChannelListsOverlap(existingTrack.channels, [stopChannel])
        );
        if (hasOverlappingUv) {
          continue;
        }
      }
      let cameraTrack: ActiveCameraTransitionTrack | null = null;
      if (entry.motion.kind === "camera-transition") {
        const targetView = resolveNodeMotionCameraView(snapshot, entry.motion.cameraViewId);
        if (!targetView) {
          if (motionIndex !== undefined) {
            restorePreviewControllers();
            return false;
          }
          continue;
        }
        const fromCamera: RuntimeCameraBrowseState = previewCameraBase ?? captureRuntimeCameraBrowseState(this.camera, this.#controls, targetView.target);
        previewCameraBase ??= fromCamera;
        cameraTrack = createActiveCameraTransitionTrack(
          cloneNodeMotion(entry.motion) as CameraTransitionMotion,
          fromCamera,
          targetView
        );
      }
      const track = createRuntimeMotionTrack(
        nodeId,
        entry.index,
        base,
        entry.motion,
        {
          materials: this.#previewMaterials,
          scanLights: this.#previewScanLights,
          flowIndicators: this.#previewFlowIndicators,
          uvMotions: this.#previewUvMotions,
          uvSnapshot: snapshot,
          particles: this.#previewParticles,
          particleStartPrewarmed: entry.motion.kind === "particle" && resolveNodeMotionParticleAction(entry.motion) === "stop",
          cameraTrack,
          objects: this.projector.objects,
          isChannelHandoff: false,
          node,
          flowOverrides: isNodeMotionFlowTarget(entry.motion) &&
            !syntheticFlowPreviewIndices.has(entry.index)
            ? this.#flowDataOverrides.get(`${nodeId}\0${entry.index}`)
            : undefined,
          findExistingFlowTrack: findExistingPreviewFlowTrack,
          findExistingUvTrack: findExistingPreviewUvTrack
        }
      );
      if (!track) {
        if (motionIndex !== undefined) {
          restorePreviewControllers();
          return false;
        }
        continue;
      }
      for (const [existingKey, existingTrack] of [...channelTracks]) {
        if (existingTrack.motion.kind === "explode" && existingTrack.explodeTrack) {
          if (track.channels.includes("position")) {
            const { remaining } = yieldExplodeTrackParts(
              existingTrack.explodeTrack,
              (binding) => binding.object === object
            );
            if (!remaining) {
              channelTracks.delete(existingKey);
            }
          }
          continue;
        }
        if (existingTrack.motion.kind === "glb-clip" && existingTrack.glbClipTrack) {
          const { remaining } = this.#previewGlbClips.yieldChannels(
            existingTrack.glbClipTrack,
            (binding) =>
              isGlbClipTransformChannel(binding.channel) &&
              track.channels.includes(binding.channel) &&
              binding.targetObject === object
          );
          if (!remaining) {
            this.#previewGlbClips.disposeTrack(existingTrack.glbClipTrack);
            channelTracks.delete(existingKey);
          }
          continue;
        }
        if (doChannelListsOverlap(existingTrack.channels, track.channels)) {
          if (existingTrack.scanLightTrack) {
            this.#previewScanLights.disposeTrack(existingTrack.scanLightTrack);
          }
          if (existingTrack.flowTrack && existingTrack.ownsFlowTrack) {
            const disposedFlow = existingTrack.flowTrack;
            this.#previewFlowIndicators.disposeTrack(disposedFlow);
            for (const [borrowerKey, borrower] of [...channelTracks]) {
              if (borrower !== existingTrack && borrower.flowTrack === disposedFlow) {
                channelTracks.delete(borrowerKey);
              }
            }
          }
          if (existingTrack.uvTrack && existingTrack.ownsUvTrack) {
            const disposedUv = existingTrack.uvTrack;
            this.#previewUvMotions.disposeTrack(disposedUv);
            for (const [borrowerKey, borrower] of [...channelTracks]) {
              if (borrower !== existingTrack && borrower.uvTrack === disposedUv) {
                channelTracks.delete(borrowerKey);
              }
            }
          }
          if (existingTrack.particleTrack) {
            this.#previewParticles.disposeTrack(existingTrack.particleTrack);
          }
          channelTracks.delete(existingKey);
        }
      }
      channelTracks.set(getNodeMotionPropertyChannel(entry.motion), track);
    }
    if (channelTracks.size === 0) {
      restorePreviewControllers();
      return false;
    }

    this.#previewCameraBase = previewCameraBase;
    this.#motionPreview = {
      nodeId,
      motionIndex: motionIndex ?? null,
      base,
      extraBases: [...previewBasesByNodeId.values()].filter((entry) => entry !== base),
      tracks: [...channelTracks.values()]
    };
    this.setTransformEnabled(this.#transformEnabled, this.#allowDataDisplays);
    this.invalidateRender();
    this.#notifyMotionPreview();
    return true;
  }

  stopNodeMotionPreview(): void {
    const preview = this.#motionPreview;
    if (!preview) return;
    this.#motionPreview = null;
    for (const targetBase of [preview.base, ...preview.extraBases]) {
      targetBase.object.position.copy(targetBase.basePosition);
      targetBase.object.quaternion.copy(targetBase.baseQuaternion);
      targetBase.object.scale.copy(targetBase.baseScale);
      targetBase.object.updateMatrix();
      targetBase.object.updateWorldMatrix(true, true);
    }
    this.#previewUvMotions.restoreAll();
    this.#previewMaterials.restoreAll();
    this.#previewGlbClips.restoreAll();
    this.#previewScanLights.restoreAll();
    this.#previewFlowIndicators.restoreAll();
    this.#previewParticles.restoreAll();
    if (this.#previewCameraBase) {
      const cameraBase = this.#previewCameraBase;
      this.#previewCameraBase = null;
      this.#restoreCameraBase(cameraBase);
    }
    this.#syncSelectionVisuals();
    this.#syncRendererShadowMap();
    this.setTransformEnabled(this.#transformEnabled, this.#allowDataDisplays);
    if (!this.#disposed && this.#lastDataMotionAssignments.length > 0 && !this.#presentationMode) {
      this.setDataMotionMappings(this.#lastDataMotionAssignments);
    }
    this.invalidateRender();
    this.#notifyMotionPreview();
  }

  getTimelinePreviewState(): RuntimeTimelinePreviewState | null {
    return this.#timelinePreviewSnapshot;
  }

  subscribeTimelinePreview(subscriber: RuntimeProjectionSubscriber): Unsubscribe {
    this.#timelinePreviewSubscribers.add(subscriber);
    return () => {
      this.#timelinePreviewSubscribers.delete(subscriber);
    };
  }

  readNodeMaterialSnapshot(nodeId: string): { color?: string; opacity?: number } | null {
    if (this.#disposed) return null;
    const object = this.getNodeTarget(nodeId);
    if (!object) return null;
    return this.#timelinePreviewMaterials.readAuthoredMaterialDefaults(nodeId, object);
  }

  seekTimelinePreview(timelineId: string, timeSeconds: number): boolean {
    return this.#enterTimelinePreview(timelineId, timeSeconds, false);
  }

  startTimelinePreview(timelineId: string, startTimeSeconds?: number): boolean {
    return this.#enterTimelinePreview(timelineId, startTimeSeconds, true);
  }

  #enterTimelinePreview(timelineId: string, requestedTimeSeconds: number | undefined, playing: boolean): boolean {
    if (this.#disposed || this.#presentationMode || !this.#projectedSnapshot || this.#transformControls?.dragging) {
      return false;
    }
    const timeline = getTimelineById(this.#projectedSnapshot, timelineId);
    if (!timeline) return false;
    if (this.#motionPreview) this.stopNodeMotionPreview();
    this.#restoreEditFlowDataTracks();

    const durationSeconds = getTimelineEffectiveDurationSeconds(timeline, this.#projectedSnapshot);
    let session = this.#timelinePreview;
    if (session && session.timeline.id !== timelineId) {
      this.#restoreTimelinePreviewState(session);
      session = null;
    }
    const targetTime = requestedTimeSeconds !== undefined
      ? (Number.isFinite(requestedTimeSeconds) ? Math.min(Math.max(requestedTimeSeconds, 0), durationSeconds) : 0)
      : session && session.timeSeconds < durationSeconds
        ? session.timeSeconds
        : 0;

    if (!session) {
      session = createActiveTimelineSession(timeline, targetTime, playing, this.#projectedSnapshot);
      session.cameraBase = captureRuntimeCameraBrowseState(this.camera, this.#controls);
      this.#timelinePreview = session;
      this.setTransformEnabled(this.#transformEnabled, this.#allowDataDisplays);
    } else {
      session.timeline = timeline;
      session.durationSeconds = durationSeconds;
      session.timeSeconds = targetTime;
      session.elapsedSeconds = targetTime;
      session.postEndElapsedSeconds = 0;
      session.playing = playing;
      session.lastFrameMs = null;
    }

    applyTimelineSnapshotAtTime(
      session.timeline,
      session.timeSeconds,
      this.#timelinePreviewApplyOptions(session)
    );
    this.#syncSelectionVisuals();
    this.#syncRendererShadowMap();
    this.invalidateRender();
    this.#notifyTimelinePreview();
    return true;
  }

  pauseTimelinePreview(): void {
    if (!this.#timelinePreview || !this.#timelinePreview.playing) return;
    this.#timelinePreview.playing = false;
    this.#timelinePreview.lastFrameMs = null;
    this.#notifyTimelinePreview();
  }

  stopTimelinePreview(): void {
    const session = this.#timelinePreview;
    if (!session) return;
    this.#timelinePreview = null;
    this.#restoreTimelinePreviewState(session);
    this.#syncSelectionVisuals();
    this.#syncRendererShadowMap();
    this.setTransformEnabled(this.#transformEnabled, this.#allowDataDisplays);
    if (!this.#disposed && this.#lastDataMotionAssignments.length > 0 && !this.#presentationMode) {
      this.setDataMotionMappings(this.#lastDataMotionAssignments);
    }
    this.invalidateRender();
    this.#notifyTimelinePreview();
  }

  #restoreTimelinePreviewState(session: ActiveTimelineSession): void {
    disposeTimelineSessionActions(session, this.#timelinePreviewApplyOptions(session), true);
    this.#previewGlbClips.restoreAll();
    this.#previewScanLights.restoreAll();
    this.#previewFlowIndicators.restoreAll();
    this.#timelinePreviewUvMotions.restoreAll();
    this.#previewUvMotions.restoreAll();
    this.#previewParticles.restoreAll();
    for (const base of session.nodeBases.values()) {
      base.object.position.copy(base.basePosition);
      base.object.quaternion.copy(base.baseQuaternion);
      base.object.scale.copy(base.baseScale);
      base.object.updateMatrix();
      base.object.updateWorldMatrix(true, true);
    }
    session.nodeBases.clear();
    this.#timelinePreviewMaterials.restoreAll();
  }

  #resolveTimelinePreviewBase(session: ActiveTimelineSession, nodeId: string): TimelineRuntimeNodeBase | null {
    const existing = session.nodeBases.get(nodeId);
    if (existing) return existing;
    const object = this.getNodeTarget(nodeId);
    if (!object) return null;
    const editMappingBase = this.#editDataMappingBases.get(nodeId);
    const glbOriginal = this.#previewGlbClips.getOriginalState(object);
    const basePosition = (editMappingBase?.basePosition ?? glbOriginal?.position ?? object.position).clone();
    const baseQuaternion = (editMappingBase?.baseQuaternion ?? glbOriginal?.quaternion ?? object.quaternion).clone();
    const baseScale = (editMappingBase?.baseScale ?? glbOriginal?.scale ?? object.scale).clone();
    const base: TimelineRuntimeNodeBase = {
      nodeId,
      object,
      basePosition,
      baseQuaternion,
      baseScale,
      currentAnimatedPosition: basePosition.clone(),
      currentAxisRotation: null,
      currentScaleFactor: 1,
      currentScaleLocalPivot: new Vector3(0, 0, 0),
      currentScaleLocalOffset: new Vector3(0, 0, 0)
    };
    session.nodeBases.set(nodeId, base);
    return base;
  }

  #resolvePresentationTimelineBase(nodeId: string): TimelineRuntimeNodeBase | null {
    const object = this.getNodeTarget(nodeId);
    if (!object) return null;
    let base = this.#presentationNodeBases.get(nodeId);
    if (!base) {
      base = createRuntimeNodeMotionBase(nodeId, object, this.#presentationGlbClips.getOriginalState(object));
      this.#presentationNodeBases.set(nodeId, base);
    }
    return base;
  }

  #isTimelineChannelBlocked(nodeId: string, channel: NodeMotionPropertyChannel): boolean {
    if (this.#hasDataMappingForChannel(nodeId, channel)) return true;
    if (channel === "material.color" && this.#hasActiveDataColor(nodeId)) return true;
    return false;
  }

  #isTimelineGlbBindingBlocked(
    _targetObject: Object3D,
    linkedNodeIds: readonly string[],
    channel: "position" | "rotation" | "scale"
  ): boolean {
    return linkedNodeIds.some((linkedId) => this.#hasDataMappingForChannel(linkedId, channel));
  }

  #handlePresentationTimelineActionActivated(timelineId: string, claim: TimelineActionActivationClaim): void {
    if (claim.claimsCamera) {
      this.#presentationCameraBase ??= captureRuntimeCameraBrowseState(this.camera, this.#controls);
      this.#presentationCameraTransitioned = true;
      this.#presentationTracks.delete(PRESENTATION_CAMERA_TRACK_KEY);
      for (const [otherId, otherSession] of this.#presentationTimelines) {
        if (otherId !== timelineId) {
          yieldTimelineSessionCamera(otherSession);
        }
      }
    }
    const activatingSession = this.#presentationTimelines.get(timelineId);
    for (const [nodeId, channels] of claim.channelsByNode) {
      if (activatingSession) {
        for (const channel of channels) {
          if (!isUvMotionPropertyChannel(channel)) continue;
          const entryKey = timelineChannelKey(nodeId, channel);
          if (activatingSession.uvEntryPhases.has(entryKey)) continue;
          const liveUv = this.#findLivePresentationTextureUvForChannel(nodeId, channel, timelineId);
          if (liveUv) {
            activatingSession.uvEntryPhases.set(entryKey, liveUv);
          }
        }
      }
      this.#yieldOrEvictPresentationTracks(nodeId, channels);
      this.#yieldPresentationTimelines(nodeId, channels, timelineId);
    }
    if (claim.glbClipTargets.length > 0) {
      const targetKeys = new Set(
        claim.glbClipTargets.map((target) => glbClipBindingKey(target.targetObject, target.channel))
      );
      for (const [otherKey, otherTrack] of [...this.#presentationTracks]) {
        if (otherTrack.motion.kind === "glb-clip" && otherTrack.glbClipTrack) {
          const { remaining } = this.#presentationGlbClips.yieldChannels(
            otherTrack.glbClipTrack,
            (binding) => targetKeys.has(glbClipBindingKey(binding.targetObject, binding.channel))
          );
          if (!remaining) {
            this.#presentationGlbClips.disposeTrack(otherTrack.glbClipTrack);
            this.#presentationTracks.delete(otherKey);
          }
        }
      }
    }
  }

  #buildTimelineApplyOptions(session: ActiveTimelineSession, mode: "preview" | "presentation") {
    const isPreview = mode === "preview";
    return {
      snapshot: this.#projectedSnapshot,
      objects: this.projector.objects,
      materials: isPreview ? this.#timelinePreviewMaterials : this.#presentationMaterials,
      glbClips: isPreview ? this.#previewGlbClips : this.#presentationGlbClips,
      scanLights: isPreview ? this.#previewScanLights : this.#presentationScanLights,
      flowIndicators: isPreview ? this.#previewFlowIndicators : this.#presentationFlowIndicators,
      uvMotions: isPreview ? this.#timelinePreviewUvMotions : this.#presentationUvMotions,
      particles: isPreview ? this.#previewParticles : this.#presentationParticles,
      camera: this.camera,
      controls: this.#controls,
      applyCameraWithGuard: <T>(fn: () => T) => this.#applyCameraWithGuard(fn),
      resolveNodeBase: isPreview
        ? (nodeId: string) => this.#resolveTimelinePreviewBase(session, nodeId)
        : (nodeId: string) => this.#resolvePresentationTimelineBase(nodeId),
      isChannelBlocked: (nodeId: string, channel: NodeMotionPropertyChannel) => this.#isTimelineChannelBlocked(nodeId, channel),
      isGlbBindingBlocked: (targetObject: Object3D, linkedNodeIds: readonly string[], channel: "position" | "rotation" | "scale") =>
        this.#isTimelineGlbBindingBlocked(targetObject, linkedNodeIds, channel),
      resolveGlbClip: (nodeId: string, motion: GlbClipMotion) => this.#resolveRuntimeGlbClip(nodeId, motion),
      getFlowOverrides: (nodeId: string, motionIndex: number) => this.#flowDataOverrides.get(`${nodeId}\0${motionIndex}`),
      ...(isPreview
        ? {}
        : {
          onActionActivated: (claim: TimelineActionActivationClaim) =>
            this.#handlePresentationTimelineActionActivated(session.timeline.id, claim)
        }),
      session,
      yieldedChannels: session.yieldedChannels,
      resetUncontrolledTrackedChannels: isPreview
    };
  }

  #timelinePreviewApplyOptions(session: ActiveTimelineSession) {
    return this.#buildTimelineApplyOptions(session, "preview");
  }

  #presentationTimelineApplyOptions(session: ActiveTimelineSession) {
    return this.#buildTimelineApplyOptions(session, "presentation");
  }

  #findLivePresentationTextureUvForChannel(
    nodeId: string,
    channel: NodeMotionPropertyChannel,
    excludeTimelineId?: string
  ): { phase: number; motion: UvMotion } | null {
    const exactStandalone = this.#presentationTracks.get(`${nodeId}\0${channel}`);
    if (exactStandalone?.uvTrack?.source === "texture") {
      return { phase: exactStandalone.uvTrack.phase, motion: exactStandalone.uvTrack.motion };
    }
    const overlappingStandalone: ActiveUvMotionTrack[] = [];
    for (const track of this.#presentationTracks.values()) {
      if (track.nodeId === nodeId && track.uvTrack?.source === "texture" && doChannelListsOverlap(track.channels, [channel])) {
        overlappingStandalone.push(track.uvTrack);
      }
    }
    if (overlappingStandalone.length === 1) {
      return { phase: overlappingStandalone[0]!.phase, motion: overlappingStandalone[0]!.motion };
    }
    const overlappingTimeline: ActiveUvMotionTrack[] = [];
    for (const [otherId, session] of this.#presentationTimelines) {
      if (otherId === excludeTimelineId) continue;
      for (const entry of session.actionUvTracks.values()) {
        if (entry.nodeId !== nodeId || entry.track.source !== "texture") continue;
        if (entry.channel === channel) {
          return { phase: entry.track.phase, motion: entry.track.motion };
        }
        if (doNodeMotionPropertyChannelsOverlap(entry.channel, channel)) {
          overlappingTimeline.push(entry.track);
        }
      }
    }
    if (overlappingTimeline.length === 1) {
      return { phase: overlappingTimeline[0]!.phase, motion: overlappingTimeline[0]!.motion };
    }
    return null;
  }

  #yieldPresentationTimelines(
    nodeId: string,
    claimedChannels: readonly NodeMotionPropertyChannel[],
    excludeTimelineId?: string
  ): boolean {
    let yieldedAny = false;
    const context = {
      snapshot: this.#projectedSnapshot,
      glbClips: this.#presentationGlbClips,
      scanLights: this.#presentationScanLights,
      flowIndicators: this.#presentationFlowIndicators,
      uvMotions: this.#presentationUvMotions,
      particles: this.#presentationParticles,
      resolveNodeObject: (id: string) => this.getNodeTarget(id),
      resolveGlbClip: (id: string, motion: GlbClipMotion) => this.#resolveRuntimeGlbClip(id, motion)
    };
    for (const [timelineId, session] of [...this.#presentationTimelines]) {
      if (timelineId === excludeTimelineId) continue;
      const result = yieldTimelineSessionChannels(session, nodeId, claimedChannels, context);
      if (result.yieldedAny) {
        yieldedAny = true;
        if (!result.remaining) {
          this.#presentationTimelines.delete(timelineId);
        }
      }
    }
    return yieldedAny;
  }

  triggerPresentationTimeline(timelineId: string): boolean {
    if (this.#disposed || !this.#presentationMode || !this.#projectedSnapshot) return false;
    const timeline = getTimelineById(this.#projectedSnapshot, timelineId);
    if (!timeline) return false;

    const existing = this.#presentationTimelines.get(timeline.id);
    if (existing) {
      disposeTimelineSessionActions(existing, this.#presentationTimelineApplyOptions(existing), false);
      this.#presentationTimelines.delete(timeline.id);
    }

    const claimedByNode = new Map<string, NodeMotionPropertyChannel[]>();
    for (const track of timeline.tracks) {
      if (track.keyframes.length === 0) continue;
      const channel = getTimelinePropertyChannel(track.property);
      if (this.#isTimelineChannelBlocked(track.nodeId, channel)) continue;
      const list = claimedByNode.get(track.nodeId) ?? [];
      if (!list.includes(channel)) list.push(channel);
      claimedByNode.set(track.nodeId, list);
    }

    for (const [nodeId, channels] of claimedByNode) {
      this.#yieldOrEvictPresentationTracks(nodeId, channels);
      this.#yieldPresentationTimelines(nodeId, channels, timeline.id);
    }

    const session = createActiveTimelineSession(timeline, 0, true, this.#projectedSnapshot);
    this.#presentationTimelines.set(timeline.id, session);
    if ((timeline.playback?.delaySeconds ?? 0) <= 0) {
      applyTimelineSnapshotAtTime(
        session.timeline,
        0,
        this.#presentationTimelineApplyOptions(session)
      );
      this.#syncRendererShadowMap();
    }
    this.invalidateRender();
    return true;
  }

  #notifyTimelinePreview(): void {
    const next: RuntimeTimelinePreviewState | null = this.#timelinePreview
      ? Object.freeze({
        timelineId: this.#timelinePreview.timeline.id,
        timeSeconds: this.#timelinePreview.timeSeconds,
        durationSeconds: this.#timelinePreview.durationSeconds,
        playing: this.#timelinePreview.playing
      })
      : null;
    const prev = this.#timelinePreviewSnapshot;
    const unchanged = prev === next || (
      prev !== null &&
      next !== null &&
      prev.timelineId === next.timelineId &&
      prev.timeSeconds === next.timeSeconds &&
      prev.durationSeconds === next.durationSeconds &&
      prev.playing === next.playing
    );
    if (!unchanged) {
      this.#timelinePreviewSnapshot = next;
    }
    for (const subscriber of this.#timelinePreviewSubscribers) subscriber();
  }

  isPresentationMode(): boolean {
    return this.#presentationMode;
  }

  setPresentationMode(enabled: boolean): void {
    if (this.#disposed || this.#presentationMode === enabled) return;
    if (enabled) {
      this.stopNodeMotionPreview();
      this.stopTimelinePreview();
      this.#restoreEditDataMappings();
    }
    this.#presentationMode = enabled;
    if (enabled) {
      this.#finishAnchorPick(null);
      this.#cancelMarquee();
      this.#pointerStart = null;
      this.#presentationCameraBase = captureRuntimeCameraBrowseState(this.camera, this.#controls);
      this.#presentationCameraTransitioned = false;
      this.#syncPresentationPointerListeners(true);
      this.#viewportHelpers?.setState(PRESENTATION_HIDDEN_HELPERS);
      this.#lightHelpers?.setState(PRESENTATION_HIDDEN_HELPERS);
      this.#triggerPresentationSceneLoadMotions();
    } else {
      this.#restorePresentationMotions();
      this.#syncPresentationPointerListeners(false);
      if (this.#currentHelperSnapshot) {
        this.#viewportHelpers?.setState(this.#currentHelperSnapshot);
        this.#lightHelpers?.setState(this.#currentHelperSnapshot);
      }
      this.#syncRendererShadowMap();
    }
    this.#syncSelectionVisuals();
    this.setTransformEnabled(this.#transformEnabled, this.#allowDataDisplays);
    this.invalidateRender();
    this.#notifyMotionPreview();
    this.#notifyPresentationMode();
  }

  #effectivePointerClickOptions() {
    if (this.#interactions.pointerSelection) {
      return this.#interactions.pointerSelection;
    }
    if (this.#presentationMode) {
      return { button: 0, clickTolerance: 4, defaultMode: "replace" as const };
    }
    return null;
  }

  #syncPresentationPointerListeners(enabled: boolean): void {
    const hasEditPointerDown = Boolean(this.#interactions.pointerSelection || this.#interactions.marqueeSelection);
    const hasEditPointerMove = Boolean(this.#interactions.viewportHelpers || this.#interactions.marqueeSelection || this.#interactions.pointerSelection);
    if (enabled && !this.#presentationPointerListenersMounted) {
      if (!hasEditPointerDown) {
        this.#renderer.domElement.addEventListener("pointerdown", this.#handlePointerDown, true);
        this.#renderer.domElement.addEventListener("pointerup", this.#handlePointerUp);
        this.#renderer.domElement.addEventListener("pointercancel", this.#handlePointerCancel);
      }
      if (!hasEditPointerMove) {
        this.#renderer.domElement.addEventListener("pointermove", this.#handlePointerMove);
      }
      this.#presentationPointerListenersMounted = true;
    } else if (!enabled && this.#presentationPointerListenersMounted) {
      if (!hasEditPointerDown) {
        this.#renderer.domElement.removeEventListener("pointerdown", this.#handlePointerDown, true);
        this.#renderer.domElement.removeEventListener("pointerup", this.#handlePointerUp);
        this.#renderer.domElement.removeEventListener("pointercancel", this.#handlePointerCancel);
      }
      if (!hasEditPointerMove) {
        this.#renderer.domElement.removeEventListener("pointermove", this.#handlePointerMove);
      }
      this.#presentationPointerListenersMounted = false;
    }
  }

  subscribePresentationMode(subscriber: RuntimeProjectionSubscriber): Unsubscribe {
    this.#presentationModeSubscribers.add(subscriber);
    return () => { this.#presentationModeSubscribers.delete(subscriber); };
  }

  triggerPresentationNode(nodeId: string, motionIndexOrId?: number | string): boolean {
    if (this.#disposed || !this.#presentationMode || !this.#projectedSnapshot) return false;
    const node = this.#projectedSnapshot.nodes[nodeId];
    if (!supportsNodeMotion(node)) return false;
    const motions = getNodeMotions(node);
    if (motions.length === 0) return false;

    if (motionIndexOrId !== undefined) {
      const index = typeof motionIndexOrId === "number"
        ? motionIndexOrId
        : motions.findIndex((entry) => entry.id === motionIndexOrId);
      if (index < 0 || index >= motions.length) return false;
      return this.#triggerPresentationMotion(nodeId, index, motions[index]!);
    }

    let triggeredAny = false;
    for (let index = 0; index < motions.length; index += 1) {
      if (this.#triggerPresentationMotion(nodeId, index, motions[index]!)) {
        triggeredAny = true;
      }
    }
    return triggeredAny;
  }

  #triggerPresentationMotion(nodeId: string, motionIndex: number, motion: NodeMotion): boolean {
    if (motion.kind === "data-mapping") return false;
    if (this.#getNodeMotionTargetState(nodeId, motion) !== "ready") return false;
    const object = this.getNodeTarget(nodeId);
    if (!object) return false;
    const node = this.#projectedSnapshot?.nodes[nodeId];

    if (motion.kind === "glb-clip") {
      return this.#triggerPresentationGlbClipMotion(nodeId, motionIndex, motion, object, node);
    }
    if (motion.kind === "explode") {
      return this.#triggerPresentationExplodeMotion(nodeId, motionIndex, motion, object, node);
    }
    if (motion.kind === "uv-motion") {
      return this.#triggerPresentationUvMotion(nodeId, motionIndex, motion, object, node);
    }
    if (motion.kind === "particle") {
      return this.#triggerPresentationParticleMotion(nodeId, motionIndex, motion, object, node);
    }
    if (motion.kind === "camera-transition") {
      return this.#triggerPresentationCameraTransitionMotion(nodeId, motionIndex, motion, object, node);
    }

    const primaryChannel = getNodeMotionPropertyChannel(motion);
    const trackKey = `${nodeId}\0${primaryChannel}`;
    const rotationYielded = motion.kind === "path" && motion.orientToPath && this.#hasDataMappingForChannel(nodeId, "rotation");
    const channels = resolveTrackChannels(motion, node, rotationYielded);

    // Per ADR 0002, real-time data mapping and data color hold control of their channels.
    if (channels.some((channel) => this.#hasDataMappingForChannel(nodeId, channel))) {
      this.#yieldOrEvictPresentationTracks(nodeId, channels);
      return false;
    }
    if (motion.kind === "material-transition" && motion.property === "color" && this.#hasActiveDataColor(nodeId)) {
      this.#presentationTracks.delete(trackKey);
      return false;
    }

    let base = this.#presentationNodeBases.get(nodeId);
    if (!base) {
      base = createRuntimeNodeMotionBase(nodeId, object, this.#presentationGlbClips.getOriginalState(object));
      this.#presentationNodeBases.set(nodeId, base);
    }
    const flowOverrides = motion.kind === "flow-indicator"
      ? this.#flowDataOverrides.get(`${nodeId}\0${motionIndex}`)
      : undefined;
    const existing = this.#presentationTracks.get(trackKey);
    if (existing && existing.motionIndex === motionIndex) {
      if (existing.active) {
        return true;
      }
      if (isMotionFinishedReset(existing.motion)) {
        const restarted = createRuntimeMotionTrack(
          nodeId,
          motionIndex,
          base,
          motion,
          {
            materials: this.#presentationMaterials,
            scanLights: this.#presentationScanLights,
            flowIndicators: this.#presentationFlowIndicators,
            objects: this.projector.objects,
            isChannelHandoff: false,
            node,
            rotationYielded,
            flowOverrides
          }
        );
        if (!restarted) return false;
        this.#presentationTracks.set(trackKey, restarted);
        this.invalidateRender();
      }
      return true;
    }

    const conflicting = this.#yieldOrEvictPresentationTracks(nodeId, channels);
    const yieldedTimeline = this.#yieldPresentationTimelines(nodeId, channels);
    const isChannelHandoff = yieldedTimeline || conflicting.some((track) => isTrackHoldingOrActive(track));
    const nextTrack = createRuntimeMotionTrack(
      nodeId,
      motionIndex,
      base,
      motion,
      {
        materials: this.#presentationMaterials,
        scanLights: this.#presentationScanLights,
        flowIndicators: this.#presentationFlowIndicators,
        objects: this.projector.objects,
        isChannelHandoff,
        node,
        rotationYielded,
        flowOverrides
      }
    );
    if (!nextTrack) return false;
    this.#presentationTracks.set(trackKey, nextTrack);
    this.invalidateRender();
    return true;
  }

  #triggerPresentationUvMotion(
    nodeId: string,
    motionIndex: number,
    motion: UvMotion,
    object: Object3D,
    node: SceneNode | undefined
  ): boolean {
    const action = resolveNodeMotionUvAction(motion);
    const channel = getNodeMotionPropertyChannel(motion);
    const trackKey = `${nodeId}\0${channel}`;
    const existing = this.#presentationTracks.get(trackKey);
    const overlappingEntries = [...this.#presentationTracks.entries()].filter(
      ([, track]) =>
        track.nodeId === nodeId &&
        track.uvTrack !== null &&
        doChannelListsOverlap(track.channels, [channel])
    );
    const setPaused = (track: RuntimeMotionTrack, paused: boolean): boolean => {
      if (!track.uvTrack || !this.#presentationUvMotions.setTrackPaused(track.uvTrack, paused)) {
        return false;
      }
      track.active = !paused;
      track.lastFrame = null;
      this.invalidateRender();
      return true;
    };
    const disposeTrackEntry = (key: string, track: RuntimeMotionTrack): void => {
      if (!track.uvTrack) return;
      this.#presentationUvMotions.disposeTrack(track.uvTrack);
      this.#presentationTracks.delete(key);
    };
    const overlappingTimelineEntries: TimelineUvActionTrackEntry[] = [];
    for (const session of this.#presentationTimelines.values()) {
      for (const entry of session.actionUvTracks.values()) {
        if (entry.nodeId === nodeId && doNodeMotionPropertyChannelsOverlap(entry.channel, channel)) {
          overlappingTimelineEntries.push(entry);
        }
      }
    }
    const exactTimelineEntry = overlappingTimelineEntries.find((entry) => entry.channel === channel) ?? null;
    const parkPausedTimelineTextureTrack = (entry: TimelineUvActionTrackEntry): void => {
      if (entry.track.source !== "texture") return;
      const parkedKey = `${nodeId}\0${entry.channel}`;
      if (this.#presentationTracks.has(parkedKey)) return;
      const base = this.#getOrCreatePresentationNodeBase(nodeId, object);
      const parked = createRuntimeMotionTrack(
        nodeId,
        entry.motionIndex,
        base,
        entry.track.motion,
        {
          materials: this.#presentationMaterials,
          uvMotions: this.#presentationUvMotions,
          uvInitialPhase: entry.track.phase,
          uvSnapshot: this.#projectedSnapshot,
          objects: this.projector.objects,
          isChannelHandoff: false,
          node,
          flowOverrides: this.#flowDataOverrides.get(`${nodeId}\0${entry.motionIndex}`)
        }
      );
      if (parked?.uvTrack) {
        this.#presentationUvMotions.setTrackPaused(parked.uvTrack, true);
        parked.active = false;
        this.#presentationTracks.set(parkedKey, parked);
      }
    };

    if (action === "stop") {
      const timelineTextureSnapshots = overlappingTimelineEntries
        .filter((entry) => entry.track.source === "texture")
        .map((entry) => ({ ...entry, track: { ...entry.track } }));
      let changed = this.#yieldPresentationTimelines(nodeId, [channel]);
      for (const [overlapKey, overlapTrack] of overlappingEntries) {
        if (!setPaused(overlapTrack, true)) {
          disposeTrackEntry(overlapKey, overlapTrack);
          changed = true;
        }
      }
      for (const snapshotEntry of timelineTextureSnapshots) {
        parkPausedTimelineTextureTrack(snapshotEntry);
      }
      if (changed) {
        this.invalidateRender();
      }
      return true;
    }

    if (action === "toggle" && existing?.uvTrack) {
      if (!this.#presentationUvMotions.isTrackPaused(existing.uvTrack)) {
        if (!setPaused(existing, true)) {
          disposeTrackEntry(trackKey, existing);
          this.invalidateRender();
        }
        return true;
      }
      if (existing.motionIndex === motionIndex && setPaused(existing, false)) {
        return true;
      }
    }

    if (action === "toggle" && !existing?.uvTrack && exactTimelineEntry && !exactTimelineEntry.paused) {
      const snapshotEntry: TimelineUvActionTrackEntry = {
        ...exactTimelineEntry,
        track: { ...exactTimelineEntry.track }
      };
      this.#yieldPresentationTimelines(nodeId, [channel]);
      parkPausedTimelineTextureTrack(snapshotEntry);
      this.invalidateRender();
      return true;
    }

    if (action === "start" && existing?.uvTrack && existing.motionIndex === motionIndex) {
      if (this.#yieldPresentationTimelines(nodeId, [channel])) {
        this.invalidateRender();
      }
      if (this.#presentationUvMotions.isTrackPaused(existing.uvTrack)) {
        setPaused(existing, false);
      }
      return true;
    }

    let initialPhase = 0;
    const handoffSource = existing?.uvTrack
      ?? (overlappingEntries.length === 1 ? overlappingEntries[0]![1].uvTrack : null)
      ?? exactTimelineEntry?.track
      ?? (overlappingTimelineEntries.length === 1 ? overlappingTimelineEntries[0]!.track : null);
    if (handoffSource) {
      initialPhase = this.#presentationUvMotions.getHandoffPhase(handoffSource, motion);
    }
    for (const [overlapKey, overlapTrack] of overlappingEntries) {
      disposeTrackEntry(overlapKey, overlapTrack);
    }
    this.#yieldPresentationTimelines(nodeId, [channel]);

    const base = this.#getOrCreatePresentationNodeBase(nodeId, object);
    const nextTrack = createRuntimeMotionTrack(
      nodeId,
      motionIndex,
      base,
      motion,
      {
        materials: this.#presentationMaterials,
        uvMotions: this.#presentationUvMotions,
        uvInitialPhase: initialPhase,
        uvSnapshot: this.#projectedSnapshot,
        objects: this.projector.objects,
        isChannelHandoff: false,
        node,
        flowOverrides: this.#flowDataOverrides.get(`${nodeId}\0${motionIndex}`)
      }
    );
    if (!nextTrack) return false;
    this.#presentationTracks.set(trackKey, nextTrack);
    this.invalidateRender();
    return true;
  }

  #triggerPresentationParticleMotion(
    nodeId: string,
    motionIndex: number,
    motion: ParticleMotion,
    object: Object3D,
    node: SceneNode | undefined
  ): boolean {
    const action = resolveNodeMotionParticleAction(motion);
    const trackKey = `${nodeId}\0particle`;
    const existing = this.#presentationTracks.get(trackKey);

    if (action === "stop") {
      if (existing?.particleTrack) {
        this.#presentationParticles.setEmitting(existing.particleTrack, false);
        this.invalidateRender();
      }
      return true;
    }

    if (action === "toggle" && existing?.particleTrack) {
      if (existing.particleTrack.emitting) {
        this.#presentationParticles.setEmitting(existing.particleTrack, false);
        this.invalidateRender();
        return true;
      }
      if (existing.motionIndex === motionIndex) {
        this.#presentationParticles.setEmitting(existing.particleTrack, true);
        existing.active = true;
        this.invalidateRender();
        return true;
      }
    }

    if (action === "start" && existing?.particleTrack && existing.motionIndex === motionIndex) {
      if (!existing.particleTrack.emitting) {
        this.#presentationParticles.setEmitting(existing.particleTrack, true);
        existing.active = true;
        this.invalidateRender();
      }
      return true;
    }

    if (existing?.particleTrack) {
      this.#presentationParticles.disposeTrack(existing.particleTrack);
      this.#presentationTracks.delete(trackKey);
    }

    const base = this.#getOrCreatePresentationNodeBase(nodeId, object);
    const nextTrack = createRuntimeMotionTrack(
      nodeId,
      motionIndex,
      base,
      motion,
      {
        materials: this.#presentationMaterials,
        particles: this.#presentationParticles,
        objects: this.projector.objects,
        isChannelHandoff: false,
        node
      }
    );
    if (!nextTrack) return false;
    this.#presentationTracks.set(trackKey, nextTrack);
    this.invalidateRender();
    return true;
  }

  #applyCameraWithGuard<T>(fn: () => T): T {
    const previous = this.#applyingCameraTransition;
    this.#applyingCameraTransition = true;
    try {
      return fn();
    } finally {
      this.#applyingCameraTransition = previous;
    }
  }

  #restoreCameraBase(state: RuntimeCameraBrowseState): void {
    this.#applyCameraWithGuard(() => {
      restoreRuntimeCameraBrowseState(this.camera, state, this.#controls);
    });
  }

  #cancelActiveCameraTransitions(): void {
    this.#presentationTracks.delete(PRESENTATION_CAMERA_TRACK_KEY);
    for (const session of this.#presentationTimelines.values()) {
      yieldTimelineSessionCamera(session);
    }
    if (this.#motionPreview) {
      for (const track of this.#motionPreview.tracks) {
        if (track.motion.kind === "camera-transition") {
          track.active = false;
        }
      }
    }
  }

  #triggerPresentationCameraTransitionMotion(
    nodeId: string,
    motionIndex: number,
    motion: CameraTransitionMotion,
    object: Object3D,
    node: SceneNode | undefined
  ): boolean {
    const targetView = resolveNodeMotionCameraView(this.#projectedSnapshot ?? undefined, motion.cameraViewId);
    if (!targetView) return false;
    const existing = this.#presentationTracks.get(PRESENTATION_CAMERA_TRACK_KEY);
    if (existing && existing.active && existing.nodeId === nodeId && existing.motionIndex === motionIndex) {
      return true;
    }
    const fromCamera = captureRuntimeCameraBrowseState(this.camera, this.#controls, targetView.target);
    this.#presentationCameraBase ??= fromCamera;
    this.#presentationCameraTransitioned = true;
    for (const session of this.#presentationTimelines.values()) {
      yieldTimelineSessionCamera(session);
    }
    const cameraTrack = createActiveCameraTransitionTrack(
      cloneNodeMotion(motion) as CameraTransitionMotion,
      fromCamera,
      targetView
    );
    const base = this.#getOrCreatePresentationNodeBase(nodeId, object);
    const nextTrack = createRuntimeMotionTrack(
      nodeId,
      motionIndex,
      base,
      motion,
      {
        materials: this.#presentationMaterials,
        cameraTrack,
        objects: this.projector.objects,
        isChannelHandoff: Boolean(existing?.active),
        node
      }
    );
    if (!nextTrack) return false;
    this.#presentationTracks.set(PRESENTATION_CAMERA_TRACK_KEY, nextTrack);
    this.invalidateRender();
    return true;
  }

  #hasPositionDataMappingForPart(partNodeId: string): boolean {
    if (this.#hasDataMappingForChannel(partNodeId, "position")) return true;
    const partObj = this.getNodeTarget(partNodeId);
    if (!partObj) return false;
    return this.projector.objects.getLinkedNodeIds(partObj).some(
      (linkedId) => linkedId !== partNodeId && this.#hasDataMappingForChannel(linkedId, "position")
    );
  }

  #hasExplodeTrackReclaimableParts(track: ActiveExplodeTrack<RuntimeNodeMotionBase>): boolean {
    return track.parts.some((part) => part.yielded && !this.#hasPositionDataMappingForPart(part.nodeId));
  }

  #getOrCreatePresentationNodeBase(targetNodeId: string, targetObject: Object3D): RuntimeNodeMotionBase {
    let targetBase = this.#presentationNodeBases.get(targetNodeId);
    if (!targetBase) {
      targetBase = createRuntimeNodeMotionBase(
        targetNodeId,
        targetObject,
        this.#presentationGlbClips.getOriginalState(targetObject)
      );
      this.#presentationNodeBases.set(targetNodeId, targetBase);
    }
    return targetBase;
  }

  #triggerPresentationExplodeMotion(
    nodeId: string,
    motionIndex: number,
    motion: ExplodeMotion,
    object: Object3D,
    node: SceneNode | undefined
  ): boolean {
    if (motion.parts.length === 0) return false;
    const action = resolveNodeMotionExplodeAction(motion);
    const trackKey = `${nodeId}\0explode\0${motionIndex}`;
    const existing = this.#presentationTracks.get(trackKey);

    let nextPhase: ExplodePhase;
    if (action === "toggle") {
      const holdingOrExploding = Boolean(
        existing?.explodeTrack?.phase === "explode" &&
        (existing.active || !isMotionFinishedReset(existing.motion))
      );
      nextPhase = holdingOrExploding ? "reassemble" : "explode";
    } else if (action === "reassemble") {
      nextPhase = "reassemble";
      if (existing?.explodeTrack?.phase === "reassemble") {
        if (!this.#hasExplodeTrackReclaimableParts(existing.explodeTrack) && existing.active) {
          return true;
        }
      }
    } else {
      nextPhase = "explode";
      if (existing?.explodeTrack?.phase === "explode") {
        if (!this.#hasExplodeTrackReclaimableParts(existing.explodeTrack) && (existing.active || !isMotionFinishedReset(existing.motion))) {
          return true;
        }
      }
    }

    const unblockedPartIds = motion.parts
      .map((part) => part.nodeId)
      .filter((partNodeId) => !this.#hasPositionDataMappingForPart(partNodeId));
    if (unblockedPartIds.length === 0) {
      return false;
    }

    if (existing) {
      this.#presentationTracks.delete(trackKey);
    }

    const conflicting: RuntimeMotionTrack[] = [];
    let yieldedTimeline = false;
    for (const partNodeId of unblockedPartIds) {
      conflicting.push(...this.#yieldOrEvictPresentationTracks(partNodeId, ["position"]));
      if (this.#yieldPresentationTimelines(partNodeId, ["position"])) {
        yieldedTimeline = true;
      }
    }

    const explodeTrack = createActiveExplodeTrack({
      nodeId,
      motionIndex,
      ownerObject: object,
      motion: cloneNodeMotion(motion) as ExplodeMotion,
      phase: nextPhase,
      resolvePartBase: (partNodeId) => {
        const partObj = this.getNodeTarget(partNodeId);
        return partObj ? this.#getOrCreatePresentationNodeBase(partNodeId, partObj) : null;
      },
      isPartBlocked: (partNodeId) => this.#hasPositionDataMappingForPart(partNodeId)
    });
    if (!explodeTrack) return false;

    const base = this.#getOrCreatePresentationNodeBase(nodeId, object);
    const nextTrack = createRuntimeMotionTrack(
      nodeId,
      motionIndex,
      base,
      motion,
      {
        materials: this.#presentationMaterials,
        objects: this.projector.objects,
        isChannelHandoff: Boolean(existing) || yieldedTimeline || conflicting.some((track) => isTrackHoldingOrActive(track)),
        node,
        explodeTrack
      }
    );
    if (!nextTrack) return false;
    this.#presentationTracks.set(trackKey, nextTrack);
    this.invalidateRender();
    return true;
  }

  #triggerPresentationGlbClipMotion(
    nodeId: string,
    motionIndex: number,
    motion: GlbClipMotion,
    object: Object3D,
    node: SceneNode | undefined
  ): boolean {
    const clip = this.#resolveRuntimeGlbClip(nodeId, motion);
    if (!clip) return false;

    const trackKey = `${nodeId}\0glb-clip\0${motionIndex}`;
    const existing = this.#presentationTracks.get(trackKey);
    if (existing && existing.motionIndex === motionIndex) {
      const hasReclaimableYielded = existing.glbClipTrack !== null &&
        existing.glbClipTrack.bindings.some((binding) => {
          const key = glbClipBindingKey(binding.targetObject, binding.channel);
          if (!existing.glbClipTrack!.yieldedKeys.has(key)) return false;
          return !(
            isGlbClipTransformChannel(binding.channel) &&
            binding.linkedNodeIds.some((linkedId) =>
              this.#hasDataMappingForChannel(linkedId, binding.channel as NodeMotionPropertyChannel)
            )
          );
        });
      if (!hasReclaimableYielded) {
        if (existing.active) return true;
        if (!isMotionFinishedReset(existing.motion)) return true;
      }
      if (existing.glbClipTrack) {
        this.#presentationGlbClips.disposeTrack(existing.glbClipTrack);
      }
      this.#presentationTracks.delete(trackKey);
    }

    const bindings = this.#presentationGlbClips.inspectBindings(object, clip);
    const blockedKeys = new Set<string>();
    for (const binding of bindings) {
      if (
        isGlbClipTransformChannel(binding.channel) &&
        binding.linkedNodeIds.some((linkedId) => this.#hasDataMappingForChannel(linkedId, binding.channel as NodeMotionPropertyChannel))
      ) {
        blockedKeys.add(glbClipBindingKey(binding.targetObject, binding.channel));
      }
    }
    const unblockedBindings = bindings.filter(
      (binding) => !blockedKeys.has(glbClipBindingKey(binding.targetObject, binding.channel))
    );
    if (bindings.length > 0 && unblockedBindings.length === 0) {
      return false;
    }

    const unblockedKeys = new Set(
      unblockedBindings.map((binding) => glbClipBindingKey(binding.targetObject, binding.channel))
    );
    const handoffKeys = new Set<string>();

    for (const [otherKey, otherTrack] of [...this.#presentationTracks]) {
      if (otherTrack.motion.kind === "explode" && otherTrack.explodeTrack) {
        const overlappingParts = otherTrack.explodeTrack.parts.filter(
          (part) => !part.yielded && unblockedKeys.has(glbClipBindingKey(part.object, "position"))
        );
        if (overlappingParts.length === 0) continue;
        const { remaining } = yieldExplodeTrackParts(
          otherTrack.explodeTrack,
          (part) => unblockedKeys.has(glbClipBindingKey(part.object, "position"))
        );
        if (isTrackHoldingOrActive(otherTrack)) {
          for (const part of overlappingParts) {
            handoffKeys.add(glbClipBindingKey(part.object, "position"));
          }
        }
        if (!remaining) {
          this.#presentationTracks.delete(otherKey);
        }
        continue;
      }
      if (otherTrack.motion.kind === "glb-clip" && otherTrack.glbClipTrack) {
        const overlappingBindings = otherTrack.glbClipTrack.bindings.filter(
          (binding) =>
            !otherTrack.glbClipTrack!.yieldedKeys.has(glbClipBindingKey(binding.targetObject, binding.channel)) &&
            unblockedKeys.has(glbClipBindingKey(binding.targetObject, binding.channel))
        );
        if (overlappingBindings.length === 0) continue;
        const { remaining } = this.#presentationGlbClips.yieldChannels(
          otherTrack.glbClipTrack,
          (binding) => unblockedKeys.has(glbClipBindingKey(binding.targetObject, binding.channel))
        );
        if (isTrackHoldingOrActive(otherTrack)) {
          for (const binding of overlappingBindings) {
            handoffKeys.add(glbClipBindingKey(binding.targetObject, binding.channel));
          }
        }
        if (!remaining) {
          this.#presentationGlbClips.disposeTrack(otherTrack.glbClipTrack);
          this.#presentationTracks.delete(otherKey);
        }
        continue;
      }

      const matchingChannels = otherTrack.channels.filter(
        (channel) =>
          (channel === "position" || channel === "rotation" || channel === "scale") &&
          unblockedKeys.has(glbClipBindingKey(otherTrack.base.object, channel))
      );
      if (matchingChannels.length === 0) continue;

      if (isTrackHoldingOrActive(otherTrack)) {
        for (const channel of matchingChannels) {
          if (channel === "position" || channel === "rotation" || channel === "scale") {
            handoffKeys.add(glbClipBindingKey(otherTrack.base.object, channel));
          }
        }
      }
      const canYieldRotationOnly =
        otherTrack.motion.kind === "path" &&
        otherTrack.channels.includes("position") &&
        !matchingChannels.includes("position") &&
        matchingChannels.includes("rotation");
      if (canYieldRotationOnly) {
        otherTrack.rotationYielded = true;
        otherTrack.channels = otherTrack.channels.filter((channel) => channel !== "rotation");
      } else {
        this.#presentationTracks.delete(otherKey);
      }
    }

    for (const binding of unblockedBindings) {
      if (!isGlbClipTransformChannel(binding.channel)) continue;
      for (const linkedNodeId of binding.linkedNodeIds) {
        if (this.#yieldPresentationTimelines(linkedNodeId, [binding.channel])) {
          handoffKeys.add(glbClipBindingKey(binding.targetObject, binding.channel));
        }
      }
    }

    const glbClipTrack = this.#presentationGlbClips.beginTrack({
      nodeId,
      motionIndex,
      ownerRoot: object,
      clip,
      motion: cloneNodeMotion(motion) as GlbClipMotion,
      isBlockedChannel: (targetObject, _linkedNodeIds, channel) =>
        blockedKeys.has(glbClipBindingKey(targetObject, channel)),
      isHandoffChannel: (targetObject, _linkedNodeIds, channel) =>
        handoffKeys.has(glbClipBindingKey(targetObject, channel)),
      getExistingBase: (linkedNodeIds) => {
        for (const linkedId of linkedNodeIds) {
          const existingBase = this.#presentationNodeBases.get(linkedId);
          if (existingBase) return existingBase;
        }
        return undefined;
      }
    });
    if (!glbClipTrack) return false;

    let base = this.#presentationNodeBases.get(nodeId);
    if (!base) {
      base = createRuntimeNodeMotionBase(nodeId, object, this.#presentationGlbClips.getOriginalState(object));
      this.#presentationNodeBases.set(nodeId, base);
    }
    const nextTrack = createRuntimeMotionTrack(
      nodeId,
      motionIndex,
      base,
      motion,
      {
        materials: this.#presentationMaterials,
        objects: this.projector.objects,
        isChannelHandoff: handoffKeys.size > 0,
        node,
        glbClipTrack
      }
    );
    if (!nextTrack) {
      this.#presentationGlbClips.disposeTrack(glbClipTrack);
      return false;
    }
    this.#presentationTracks.set(trackKey, nextTrack);
    this.invalidateRender();
    return true;
  }

  triggerPresentationClickFromPointer(input: Pick<RuntimePointerSelectionInput, "clientX" | "clientY">): string | null {
    if (this.#disposed || !this.#presentationMode || !this.#projectedSnapshot) return null;
    const hitNodeId = this.#hitNodeFromPointer(input.clientX, input.clientY);
    if (!hitNodeId) return null;
    const visited = new Set<string>();
    const checkCandidateIds = (ids: readonly string[]): string | null => {
      const candidateSet = new Set<string>();
      for (const id of ids) {
        if (!visited.has(id)) {
          visited.add(id);
          candidateSet.add(id);
        }
      }
      if (candidateSet.size === 0) return null;
      const matches: { nodeId: string; motionIndex: number; motion: NodeMotion }[] = [];
      for (const candidate of Object.values(this.#projectedSnapshot!.nodes)) {
        if (!supportsNodeMotion(candidate)) continue;
        const motions = getNodeMotions(candidate);
        for (let motionIndex = 0; motionIndex < motions.length; motionIndex += 1) {
          const motion = motions[motionIndex]!;
          if (motion.kind === "data-mapping") continue;
          const trigger = resolveNodeMotionTrigger(motion);
          if (trigger.kind !== "click") continue;
          if (candidateSet.has(trigger.targetNodeId ?? candidate.id)) {
            matches.push({ nodeId: candidate.id, motionIndex, motion });
          }
        }
      }
      const timelineMatches = getSceneTimelines(this.#projectedSnapshot!).filter(
        (timeline) => timeline.trigger?.kind === "click" && timeline.trigger.targetNodeId && candidateSet.has(timeline.trigger.targetNodeId)
      );
      if (matches.length === 0 && timelineMatches.length === 0) return null;
      let firstTriggered: string | null = null;
      for (const match of matches) {
        if (this.#triggerPresentationMotion(match.nodeId, match.motionIndex, match.motion) && firstTriggered === null) {
          firstTriggered = match.nodeId;
        }
      }
      for (const timeline of timelineMatches) {
        if (this.triggerPresentationTimeline(timeline.id) && firstTriggered === null) {
          firstTriggered = hitNodeId;
        }
      }
      return firstTriggered;
    };

    // Walk the Three.js Object3D hierarchy first so real GLB primitive/mesh hits
    // resolve through their enclosing GLB node groups (e.g. DoorLeaf / StartButton).
    let currentObject: Object3D | null = this.projector.objects.get(hitNodeId) ?? null;
    while (currentObject) {
      const linked = this.projector.objects.getLinkedNodeIds(currentObject);
      const triggered = checkCandidateIds(linked);
      if (triggered) return triggered;
      currentObject = currentObject.parent;
    }

    // Fall back to snapshot parent chain for logical scene hierarchy ancestors.
    let candidateId: string | null = hitNodeId;
    while (candidateId) {
      const triggered = checkCandidateIds([candidateId]);
      if (triggered) return triggered;
      candidateId = this.#projectedSnapshot.nodes[candidateId]?.parentId ?? null;
    }
    return null;
  }

  #triggerPresentationSceneLoadMotions(): void {
    if (this.#disposed || !this.#presentationMode || !this.#projectedSnapshot) return;
    for (const node of Object.values(this.#projectedSnapshot.nodes)) {
      if (!supportsNodeMotion(node)) continue;
      const motions = getNodeMotions(node);
      for (let motionIndex = 0; motionIndex < motions.length; motionIndex += 1) {
        const motion = motions[motionIndex]!;
        if (motion.kind === "data-mapping") continue;
        if (resolveNodeMotionTrigger(motion).kind === "scene-load") {
          this.#triggerPresentationMotion(node.id, motionIndex, motion);
        }
      }
    }
    for (const timeline of getSceneTimelines(this.#projectedSnapshot)) {
      if (timeline.trigger?.kind === "scene-load") {
        this.triggerPresentationTimeline(timeline.id);
      }
    }
  }

  #restorePresentationMotions(): void {
    this.#presentationTimelines.clear();
    this.#presentationGlbClips.restoreAll();
    for (const base of this.#presentationNodeBases.values()) {
      base.object.position.copy(base.basePosition);
      base.object.quaternion.copy(base.baseQuaternion);
      base.object.scale.copy(base.baseScale);
      base.object.updateMatrix();
      base.object.updateWorldMatrix(true, true);
    }
    this.#presentationUvMotions.restoreAll();
    this.#presentationMaterials.restoreAll();
    this.#presentationScanLights.restoreAll();
    this.#presentationFlowIndicators.restoreAll();
    this.#presentationParticles.restoreAll();
    const cameraBase = this.#presentationCameraBase;
    const shouldRestoreCamera = this.#presentationCameraTransitioned && cameraBase !== null;
    this.#presentationCameraBase = null;
    this.#presentationCameraTransitioned = false;
    if (shouldRestoreCamera) {
      this.#restoreCameraBase(cameraBase);
    }
    this.#presentationNodeBases.clear();
    this.#presentationTracks.clear();
  }

  #notifyMotionPreview(): void {
    for (const subscriber of this.#motionPreviewSubscribers) subscriber();
  }

  #notifyPresentationMode(): void {
    for (const subscriber of this.#presentationModeSubscribers) subscriber();
  }

  setTransformEnabled(enabled: boolean, allowDataDisplays = false): void {
    if (this.#disposed) {
      return;
    }
    this.#transformEnabled = enabled;
    this.#allowDataDisplays = allowDataDisplays;
    this.#transformControls?.setEnabled(
      !this.#presentationMode && !this.#anchorPick && !this.#motionPreview && !this.#timelinePreview && enabled,
      !this.#presentationMode && !this.#anchorPick && allowDataDisplays
    );
    this.#transformControls?.sync(this.#store.getSnapshot());
  }

  startDataDisplayAnchorPick(onComplete: (nodeId: string | null) => void): (() => void) | null {
    if (this.#disposed || !this.#interactions.pointerSelection) return null;
    this.#finishAnchorPick(null);
    this.#cancelMarquee();
    this.#anchorPick = onComplete;
    this.#container.ownerDocument.addEventListener("keydown", this.#cancelAnchorPickOnEscape, true);
    this.setTransformEnabled(this.#transformEnabled, this.#allowDataDisplays);
    return () => {
      if (this.#anchorPick === onComplete) this.#finishAnchorPick(null, false);
    };
  }

  #finishAnchorPick(nodeId: string | null, notify = true): void {
    const onComplete = this.#anchorPick;
    if (!onComplete) return;
    this.#anchorPick = null;
    this.#container.ownerDocument.removeEventListener("keydown", this.#cancelAnchorPickOnEscape, true);
    this.setTransformEnabled(this.#transformEnabled, this.#allowDataDisplays);
    if (notify) onComplete(nodeId);
  }

  pickNode(nodeId: string | null, mode: SelectionMode = "replace"): CommandResult {
    this.#assertActive();
    return this.picker.selectNode(nodeId, mode);
  }

  pickObject(objectId: string | null, mode: SelectionMode = "replace"): CommandResult {
    this.#assertActive();
    return this.picker.selectObject(objectId, mode);
  }

  selectFromPointer(input: RuntimePointerSelectionInput): CommandResult {
    this.#assertActive();
    if (this.#anchorPick) {
      const rawNodeId = this.#hitNodeFromPointer(input.clientX, input.clientY);
      const nodeId = this.#resolveViewportPickNodeId(rawNodeId, { anchorPick: true });
      if (nodeId) this.#finishAnchorPick(nodeId);
      return { ok: true, snapshot: this.#store.getSnapshot() };
    }
    const pointerSelection = this.#interactions.pointerSelection;
    const defaultMode = pointerSelection ? pointerSelection.defaultMode : undefined;
    const mode = input.mode ?? resolvePointerSelectionMode(input.modifiers, defaultMode);
    const candidates = [...this.projector.objects.targetEntries()]
      .filter(([, target]) => target.pickable && !target.object.userData.problem)
      .map(([, target]) => target.object);
    const rawNodeId = this.picker.hitNodeFromClientPoint(this.#container, input.clientX, input.clientY, candidates);
    const nodeId = this.#resolveViewportPickNodeId(rawNodeId, { drillIn: input.drillIn });
    return this.picker.selectNode(nodeId, mode);
  }

  getNodeTarget(nodeId: string): Object3D | undefined {
    return this.projector.objects.get(nodeId);
  }

  getObject(objectId: string): Object3D | undefined {
    return this.projector.objects.getObject(objectId);
  }

  getLoadedGlbManifest(objectId: string): GlbImportManifest | null {
    return this.projector.getLoadedManifest(objectId);
  }

  getProblems(): Problem[] {
    return [
      ...this.projector.problems,
      ...this.#dataDisplayProblems,
      ...this.#motionClipProblems,
      ...this.#motionExplodeProblems,
      ...this.#motionUvProblems
    ];
  }

  subscribeProblems(subscriber: RuntimeProblemSubscriber): Unsubscribe {
    this.#assertActive();
    this.#problemSubscribers.add(subscriber);
    subscriber({ version: this.#problemVersion, problems: this.getProblems() });

    return () => {
      this.#problemSubscribers.delete(subscriber);
    };
  }

  resize(): void {
    this.#assertActive();
    this.#resizeToContainer(true);
  }

  setDataDisplayValues(values: ReadonlyMap<string, string>, problems: readonly Problem[] = []): void {
    if (this.#disposed) return;
    this.projector.setDataDisplayValues(values);
    if (JSON.stringify(problems) !== JSON.stringify(this.#dataDisplayProblems)) {
      this.#dataDisplayProblems = problems;
      this.#publishProblems();
    }
    this.invalidateRender();
  }

  #resizeToContainer(invalidate: boolean): void {
    const width = this.#container.clientWidth || 1;
    const height = this.#container.clientHeight || 1;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.#renderer.setSize(width, height);
    if (invalidate) {
      this.invalidateRender();
    }
  }

  invalidateRender(): void {
    if (this.#disposed || this.#pendingFrame !== null) {
      return;
    }

    this.#pendingFrame = this.#scheduleFrame((time) => {
      this.#pendingFrame = null;
      if (this.#disposed) {
        return;
      }
      this.#applyCameraWithGuard(() => {
        this.#controls?.update();
      });
      const preview = this.#motionPreview;
      const timelinePreview = this.#timelinePreview;
      let continueMotion = false;
      if (preview) {
        const stepped = this.#applyCameraWithGuard(() =>
          stepMotionTracks(
            preview.tracks,
            time,
            this.#previewMaterials,
            this.#previewGlbClips,
            this.#previewScanLights,
            this.#previewFlowIndicators,
            this.#previewUvMotions,
            this.#previewParticles,
            this.projector.objects,
            { camera: this.camera, controls: this.#controls }
          )
        );
        continueMotion = stepped.continueMotion;
        if (stepped.updatedObjects.size > 0) {
          this.#syncSelectionVisuals();
          this.#syncRendererShadowMap();
        }
      } else if (timelinePreview && timelinePreview.playing) {
        const stepped = stepActiveTimelineSession(
          timelinePreview,
          time,
          this.#timelinePreviewApplyOptions(timelinePreview),
          true
        );
        continueMotion = stepped.continueMotion;
        if (stepped.updatedObjects.size > 0) {
          this.#syncSelectionVisuals();
          this.#syncRendererShadowMap();
        }
        if (stepped.timeChanged || !timelinePreview.playing) {
          this.#notifyTimelinePreview();
        }
      } else if (this.#presentationTracks.size > 0 || this.#presentationTimelines.size > 0) {
        let updatedAny = false;
        if (this.#presentationTracks.size > 0) {
          const stepped = this.#applyCameraWithGuard(() =>
            stepMotionTracks(
              this.#presentationTracks.values(),
              time,
              this.#presentationMaterials,
              this.#presentationGlbClips,
              this.#presentationScanLights,
              this.#presentationFlowIndicators,
              this.#presentationUvMotions,
              this.#presentationParticles,
              this.projector.objects,
              { bases: this.#presentationNodeBases, camera: this.camera, controls: this.#controls }
            )
          );
          for (const [key, track] of [...this.#presentationTracks]) {
            if (track.motion.kind === "particle" && !track.active && track.particleTrack) {
              this.#presentationParticles.disposeTrack(track.particleTrack);
              this.#presentationTracks.delete(key);
            } else if (track.motion.kind === "camera-transition" && !track.active) {
              this.#presentationTracks.delete(key);
            }
          }
          continueMotion = stepped.continueMotion;
          if (stepped.updatedObjects.size > 0) {
            updatedAny = true;
          }
        }
        for (const [timelineId, session] of [...this.#presentationTimelines]) {
          if (!session.playing) continue;
          const stepped = stepActiveTimelineSession(
            session,
            time,
            this.#presentationTimelineApplyOptions(session),
            false
          );
          if (stepped.continueMotion) {
            continueMotion = true;
          } else {
            const playback = resolveTimelinePlayback(session.timeline);
            if (playback.mode === "once" && playback.endBehavior === "reset") {
              this.#presentationTimelines.delete(timelineId);
            }
          }
          if (stepped.updatedObjects.size > 0) {
            updatedAny = true;
          }
        }
        if (updatedAny) {
          this.#syncRendererShadowMap();
        }
      } else if (this.#editFlowDataTracks.size > 0) {
        const stepped = this.#applyCameraWithGuard(() =>
          stepMotionTracks(
            this.#editFlowDataTracks.values(),
            time,
            this.#previewMaterials,
            this.#previewGlbClips,
            this.#previewScanLights,
            this.#previewFlowIndicators,
            this.#previewUvMotions,
            this.#previewParticles,
            this.projector.objects,
            { camera: this.camera, controls: this.#controls }
          )
        );
        continueMotion = stepped.continueMotion;
      }
      // A non-attenuated perspective sprite is sized in view-space at unit depth.
      this.projector.resizeDataDisplays(2 / ((this.#container.clientHeight || 1) * this.camera.projectionMatrix.elements[5]));
      this.#renderer.render(this.scene, this.camera);
      if (continueMotion) this.invalidateRender();
    });
  }

  resetCamera(): void {
    this.#assertActive();
    this.#cancelActiveCameraTransitions();
    this.#applyCameraWithGuard(() => {
      resetCameraView(this.camera, this.#controls ?? undefined);
    });
    this.invalidateRender();
  }

  frameSelected(options?: RuntimeCameraFrameOptions): boolean {
    this.#assertActive();
    const snapshot = this.#store.getSnapshot();
    const selected = snapshot.selection.nodeIds.length > 0
      ? snapshot.selection.nodeIds
      : snapshot.selection.nodeId ? [snapshot.selection.nodeId] : [];
    const targets = uniqueObjects(selected
      .map((nodeId) => this.projector.objects.getTarget(nodeId))
      .filter(isFrameableTarget)
      .map((target) => target.object));
    const framed = this.#applyCameraWithGuard(() =>
      frameCameraToObjects(this.camera, targets, this.#controls ?? undefined, options)
    );
    if (framed) {
      this.#cancelActiveCameraTransitions();
      this.invalidateRender();
    }
    return framed;
  }

  frameAll(options?: RuntimeCameraFrameOptions): boolean {
    this.#assertActive();
    const framed = this.#applyCameraWithGuard(() =>
      frameCameraToObjects(
        this.camera,
        uniqueObjects([...this.projector.objects.targetEntries()]
          .filter(([, target]) => target.pickable)
          .map(([, target]) => target.object)),
        this.#controls ?? undefined,
        options
      )
    );
    if (framed) {
      this.#cancelActiveCameraTransitions();
      this.invalidateRender();
    }
    return framed;
  }

  captureCameraView(input: Pick<AuthoredCameraViewInput, "id" | "name" | "metadata"> = {}): RuntimeCameraViewCaptureResult {
    this.#assertActive();
    return captureAuthoredCameraView(this.camera, this.#controls, input);
  }

  applyCameraView(view: AuthoredCameraView): void {
    this.#assertActive();
    this.#cancelActiveCameraTransitions();
    this.#applyCameraWithGuard(() => {
      applyAuthoredCameraViewToRuntime(this.camera, view, this.#controls);
    });
    this.invalidateRender();
  }

  dispose(): void {
    if (this.#disposed) {
      return;
    }

    this.#disposed = true;
    this.stopNodeMotionPreview();
    this.stopTimelinePreview();
    this.#restorePresentationMotions();
    this.#previewScanLights.dispose();
    this.#previewFlowIndicators.dispose();
    this.#timelinePreviewUvMotions.dispose();
    this.#previewUvMotions.dispose();
    this.#previewParticles.dispose();
    this.#presentationScanLights.dispose();
    this.#presentationFlowIndicators.dispose();
    this.#presentationUvMotions.dispose();
    this.#presentationParticles.dispose();
    this.#restoreEditDataMappings();
    this.#dataMappings.clear();
    this.#flowDataOverrides.clear();
    this.#lastDataMotionAssignments = [];
    this.#syncPresentationPointerListeners(false);
    this.#presentationMode = false;
    this.#motionPreviewSubscribers.clear();
    this.#timelinePreviewSubscribers.clear();
    this.#presentationModeSubscribers.clear();
    this.#projectedSnapshot = null;
    this.#finishAnchorPick(null);
    this.#projectGeneration += 1;
    if (this.#pendingFrame !== null) {
      this.#cancelFrame(this.#pendingFrame);
      this.#pendingFrame = null;
    }
    this.#unmountInteractions();
    this.#unsubscribe?.();
    this.#unsubscribe = null;
    this.#dataColors.dispose();
    this.#projectionSubscribers.clear();
    this.projector.dispose();
    this.#renderer.dispose();
    this.#renderer.domElement.remove();
    this.#problemSubscribers.clear();
  }

  get disposed(): boolean {
    return this.#disposed;
  }

  #assertActive(): void {
    if (this.#disposed) {
      throw new Error("Editor runtime has been disposed.");
    }
  }

  #beginProject(): number {
    this.#projectGeneration += 1;
    return this.#projectGeneration;
  }

  #publishProblems(): void {
    this.#problemVersion += 1;
    const snapshot = { version: this.#problemVersion, problems: this.getProblems() };
    for (const subscriber of [...this.#problemSubscribers]) {
      subscriber(snapshot);
    }
  }

  #notifyProjection(): void {
    for (const subscriber of [...this.#projectionSubscribers]) {
      try {
        subscriber();
      } catch {
        // Projection observers must not change the completed projection.
      }
    }
  }

  #mountInteractions(options: ThreeEditorRuntimeOptions): void {
    if (this.#interactions.camera) {
      const controlsFactory = options.cameraControlsFactory ?? createOrbitViewportCameraControls;
      this.#controls = controlsFactory({
        camera: this.camera,
        domElement: this.#renderer.domElement,
        options: this.#interactions.camera
      });
      this.#controls.addEventListener("change", this.#handleCameraControlsChange);
    }

    if (this.#interactions.selectionVisuals) {
      this.#selectionVisuals = new RuntimeSelectionVisuals(this.scene, this.projector.objects, this.#interactions.selectionVisuals);
    }

    if (this.#interactions.marqueeSelection) {
      this.#marqueeSelectionState = options.marqueeSelection ?? null;
      this.#marqueeSelectionState?.reset();
    }

    if (this.#interactions.viewportHelpers) {
      this.#viewportHelpers = new RuntimeViewportHelpers(this.scene, this.projector.objects, this.#interactions.viewportHelpers);
      this.#lightHelpers = new RuntimeLightHelpers(this.scene, this.projector.objects);
      this.#viewportHelperState = options.viewportHelpers ?? null;
      if (this.#viewportHelperState) {
        this.#viewportHelperState.seedVisibility(this.#interactions.viewportHelpers.visibility);
        this.#currentHelperSnapshot = this.#viewportHelperState.get();
      } else {
        this.#currentHelperSnapshot = {
          visibility: this.#interactions.viewportHelpers.visibility,
          hoverNodeId: null,
          snapFeedback: IDLE_VIEWPORT_SNAP_FEEDBACK
        };
        this.#viewportHelpers.setState(this.#currentHelperSnapshot);
      }
      this.#unsubscribeViewportHelpers = this.#viewportHelperState?.subscribe((snapshot) => {
        this.#currentHelperSnapshot = snapshot;
        if (!this.#presentationMode) {
          this.#viewportHelpers?.setState(snapshot);
          this.#lightHelpers?.setState(snapshot);
          this.#syncSelectionVisuals();
          this.invalidateRender();
        }
      }) ?? null;
      if (!this.#viewportHelperState && this.#currentHelperSnapshot) {
        this.#lightHelpers.setState(this.#currentHelperSnapshot);
      }
    }

    if (this.#interactions.transform) {
      const controlsFactory = options.transformControlsFactory ?? createThreeTransformControls;
      this.#transformControls = new TransformControlsAdapter({
        scene: this.scene,
        controls: controlsFactory({
          camera: this.camera,
          domElement: this.#renderer.domElement,
          options: this.#interactions.transform
        }),
        objects: this.projector.objects,
        controller: this.#transformController,
        cameraControls: this.#controls,
        mode: options.transformMode?.get(),
        space: this.#interactions.transform.space,
        snap: options.snap?.get(),
        onChange: this.#handleControlsChange,
        onSnapFeedback: (feedback) => {
          this.#viewportHelperState?.setSnapFeedback(feedback);
        }
      });
      this.#unsubscribeSnap = options.snap?.subscribe((settings) => {
        this.#transformControls?.setSnap(settings);
      }) ?? null;
      this.#unsubscribeTransformMode = options.transformMode?.subscribe((mode) => {
        this.#transformControls?.setMode(mode);
      }) ?? null;
    }

    if (this.#interactions.pointerSelection || this.#interactions.marqueeSelection) {
      this.#renderer.domElement.addEventListener("pointerdown", this.#handlePointerDown, true);
      this.#renderer.domElement.addEventListener("pointerup", this.#handlePointerUp);
      this.#renderer.domElement.addEventListener("pointercancel", this.#handlePointerCancel);
      this.#renderer.domElement.ownerDocument?.addEventListener("keydown", this.#handleKeyDown);
    }
    if (this.#interactions.pointerSelection) {
      this.#renderer.domElement.addEventListener("dblclick", this.#handleDoubleClick);
    }

    if (this.#interactions.viewportHelpers || this.#interactions.marqueeSelection || this.#interactions.pointerSelection) {
      this.#renderer.domElement.addEventListener("pointermove", this.#handlePointerMove);
      this.#renderer.domElement.addEventListener("pointerleave", this.#handlePointerLeave);
    }

    if (this.#interactions.resize) {
      const observer = createResizeObserver(options.resizeObserverFactory, () => {
        if (this.#disposed) {
          return;
        }
        this.resize();
      });
      if (observer) {
        observer.observe(this.#container);
        this.#resizeObserver = observer;
      }
    }
  }

  #unmountInteractions(): void {
    this.#renderer.domElement.removeEventListener("pointerdown", this.#handlePointerDown, true);
    this.#renderer.domElement.removeEventListener("pointerup", this.#handlePointerUp);
    this.#renderer.domElement.removeEventListener("pointercancel", this.#handlePointerCancel);
    this.#renderer.domElement.removeEventListener("dblclick", this.#handleDoubleClick);
    this.#renderer.domElement.removeEventListener("pointermove", this.#handlePointerMove);
    this.#renderer.domElement.removeEventListener("pointerleave", this.#handlePointerLeave);
    this.#renderer.domElement.ownerDocument?.removeEventListener("keydown", this.#handleKeyDown);
    this.#resizeObserver?.disconnect();
    this.#resizeObserver = null;
    this.#controls?.removeEventListener("change", this.#handleCameraControlsChange);
    this.#controls?.dispose();
    this.#controls = null;
    this.#unsubscribeSnap?.();
    this.#unsubscribeSnap = null;
    this.#unsubscribeViewportHelpers?.();
    this.#unsubscribeViewportHelpers = null;
    this.#unsubscribeTransformMode?.();
    this.#unsubscribeTransformMode = null;
    this.#transformControls?.dispose();
    this.#transformControls = null;
    this.#cancelMarquee();
    this.#marqueeSelectionState = null;
    this.#clearViewportHelperSessionTargets();
    this.#selectionVisuals?.dispose();
    this.#selectionVisuals = null;
    this.#viewportHelpers?.dispose();
    this.#viewportHelpers = null;
    this.#lightHelpers?.dispose();
    this.#lightHelpers = null;
    this.#viewportHelperState = null;
    this.#currentHelperSnapshot = null;
  }

  #hitNodeFromPointer(clientX: number, clientY: number): string | null {
    const candidates = [...this.projector.objects.targetEntries()]
      .filter(([, target]) => target.pickable && !target.object.userData.problem)
      .map(([, target]) => target.object);
    return this.picker.hitNodeFromClientPoint(this.#container, clientX, clientY, candidates,
      this.#anchorPick ? (target) => isDataDisplayAnchor(this.#store.getSnapshot().nodes[target.nodeId]) : undefined);
  }

  #resolveViewportPickNodeId(
    rawNodeId: string | null,
    options: { drillIn?: boolean; anchorPick?: boolean } = {}
  ): string | null {
    if (!rawNodeId) {
      return null;
    }
    const snapshot = this.#store.getSnapshot();
    const rawNode = snapshot.nodes[rawNodeId];
    if (!rawNode || rawNode.kind !== "imported") {
      return rawNodeId;
    }

    const ownerObjectId = rawNode.ownerObjectId;
    const ownerObjectNodeId = findObjectNodeId(snapshot, ownerObjectId) ?? ownerObjectId;
    const visibleImportedNodeId = resolveVisibleImportedNodeId(snapshot, rawNode.id, ownerObjectId);
    if (options.anchorPick) {
      return visibleImportedNodeId ?? ownerObjectNodeId;
    }

    const isInsideOwner = snapshot.selection.nodeIds.some((selectedId) => {
      const selected = snapshot.nodes[selectedId];
      return selected?.kind === "imported" && selected.ownerObjectId === ownerObjectId;
    });
    if (options.drillIn || isInsideOwner) {
      return visibleImportedNodeId ?? ownerObjectNodeId;
    }
    return ownerObjectNodeId;
  }

  #updateMarquee(event: PointerEvent): void {
    const options = this.#interactions.marqueeSelection;
    const start = this.#marqueeStart;
    if (!options || !start || event.button !== start.button && event.buttons === 0) {
      return;
    }

    const distance = Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY);
    if (!this.#marqueeDragging && distance <= options.dragThreshold) {
      return;
    }

    if (!this.#marqueeDragging) {
      this.#marqueeDragging = true;
      this.#viewportHelperState?.setHover(null);
    }

    const current = this.#clientPointToContainerPoint(event.clientX, event.clientY, start.viewport);
    const rect = normalizeMarqueeSelectionRect(start.point, current);
    const result = options.previewCandidates
      ? this.#selectMarqueeRect(rect, start.viewport)
      : { nodeIds: [] };
    this.#marqueeSelectionState?.drag(current, result.nodeIds);
    event.preventDefault();
  }

  #completeMarquee(event: PointerEvent): boolean {
    const options = this.#interactions.marqueeSelection;
    const start = this.#marqueeStart;
    if (!options || !start) {
      return false;
    }

    const wasDragging = this.#marqueeDragging;
    if (!wasDragging) {
      this.#cancelMarquee();
      return false;
    }

    const rect = normalizeMarqueeSelectionRect(
      start.point,
      this.#clientPointToContainerPoint(event.clientX, event.clientY, start.viewport)
    );
    const largeEnough = rect.width >= options.minSize && rect.height >= options.minSize;
    const result = largeEnough ? this.#selectMarqueeRect(rect, start.viewport) : null;
    const mode = resolvePointerSelectionMode(event, options.defaultMode);
    const commandResult = result
      ? this.#dispatchMarqueeSelection(result.nodeIds, mode, result.primaryNodeId)
      : { ok: true as const, snapshot: this.#store.getSnapshot() };
    this.#releasePointer(start.pointerId);
    this.#restoreMarqueeCameraControls();
    this.#pointerStart = null;
    this.#marqueeStart = null;
    this.#marqueeDragging = false;
    this.#marqueeSelectionState?.reset();
    event.preventDefault();
    return commandResult.ok || wasDragging;
  }

  #dispatchMarqueeSelection(nodeIds: string[], mode: SelectionMode, primaryNodeId: string | null = nodeIds[0] ?? null): CommandResult {
    if (mode === "replace" && nodeIds.length === 0) {
      return this.picker.selectNode(null, "replace");
    }
    return this.picker.selectNodes(nodeIds, mode, primaryNodeId);
  }

  #cancelMarquee(): void {
    if (!this.#marqueeStart && !this.#marqueeDragging) {
      return;
    }
    const pointerId = this.#marqueeStart?.pointerId;
    this.#restoreMarqueeCameraControls();
    if (pointerId !== undefined) {
      this.#releasePointer(pointerId);
    }
    this.#marqueeStart = null;
    this.#marqueeDragging = false;
    this.#marqueeSelectionState?.reset();
  }

  #restoreMarqueeCameraControls(): void {
    const enabled = this.#marqueeStart?.cameraControlsEnabled;
    if (this.#controls && enabled !== null && enabled !== undefined) {
      this.#controls.enabled = enabled;
    }
  }

  #selectMarqueeRect(rect: MarqueeSelectionRect, viewport: RuntimeViewportMetrics = this.#viewportMetrics()): { nodeIds: string[]; primaryNodeId: string | null } {
    const raw = new RuntimeMarqueeSelection({
      camera: this.camera,
      objects: this.projector.objects,
      viewport
    }).select(rect);
    const seen = new Set<string>();
    const nodeIds: string[] = [];
    for (const rawNodeId of raw.nodeIds) {
      const resolved = this.#resolveViewportPickNodeId(rawNodeId, { drillIn: false });
      if (resolved && !seen.has(resolved)) {
        seen.add(resolved);
        nodeIds.push(resolved);
      }
    }
    const resolvedPrimary = this.#resolveViewportPickNodeId(raw.primaryNodeId, { drillIn: false });
    const primaryNodeId = resolvedPrimary && seen.has(resolvedPrimary)
      ? resolvedPrimary
      : nodeIds[0] ?? null;
    return { nodeIds, primaryNodeId };
  }

  #clientPointToContainerPoint(clientX: number, clientY: number, viewport: RuntimeViewportMetrics = this.#viewportMetrics()): MarqueeSelectionPoint {
    return {
      x: clamp(clientX - viewport.left, 0, viewport.width),
      y: clamp(clientY - viewport.top, 0, viewport.height)
    };
  }

  #viewportMetrics(): RuntimeViewportMetrics {
    const rect = this.#container.getBoundingClientRect();
    return {
      left: rect.left,
      top: rect.top,
      width: rect.width || this.#container.clientWidth || 1,
      height: rect.height || this.#container.clientHeight || 1
    };
  }

  #capturePointer(pointerId: number): void {
    try {
      this.#renderer.domElement.setPointerCapture?.(pointerId);
    } catch {
      // jsdom and detached canvases may reject pointer capture.
    }
  }

  #releasePointer(pointerId: number): void {
    try {
      this.#renderer.domElement.releasePointerCapture?.(pointerId);
    } catch {
      // Pointer capture may not have been acquired.
    }
  }

  #clearStaleViewportHelperTargets(): void {
    const snapshot = this.#currentHelperSnapshot;
    if (!this.#viewportHelperState || !snapshot) {
      return;
    }
    if (snapshot.hoverNodeId && !this.projector.objects.getTarget(snapshot.hoverNodeId)) {
      this.#viewportHelperState.setHover(null);
    }
    if (snapshot.snapFeedback.nodeId && !this.projector.objects.getTarget(snapshot.snapFeedback.nodeId)) {
      this.#viewportHelperState.setSnapFeedback(IDLE_VIEWPORT_SNAP_FEEDBACK);
    }
  }

  #clearViewportHelperSessionTargets(): void {
    const snapshot = this.#viewportHelperState?.get();
    if (!snapshot) {
      return;
    }
    if (snapshot.hoverNodeId) {
      this.#viewportHelperState?.setHover(null);
    }
    if (snapshot.snapFeedback.status !== "idle" || snapshot.snapFeedback.nodeId) {
      this.#viewportHelperState?.setSnapFeedback(IDLE_VIEWPORT_SNAP_FEEDBACK);
    }
  }

  #syncSelectionVisuals(): void {
    if (!this.#interactions.selectionVisuals) {
      return;
    }
    if (this.#presentationMode || this.#currentHelperSnapshot?.visibility.selectionBounds === false) {
      this.#selectionVisuals?.dispose();
      this.#selectionVisuals = null;
      return;
    }
    this.#selectionVisuals ??= new RuntimeSelectionVisuals(this.scene, this.projector.objects, this.#interactions.selectionVisuals);
    this.#selectionVisuals.sync();
  }

  #syncRendererShadowMap(): void {
    const shadowMap = this.#renderer.shadowMap;
    if (!shadowMap) {
      return;
    }
    const enabled = this.projector.shadowSummary.enabled;
    shadowMap.enabled = enabled;
    if (enabled) {
      shadowMap.needsUpdate = true;
    } else if (shadowMap.needsUpdate !== undefined) {
      shadowMap.needsUpdate = false;
    }
  }
}

export function createDefaultRenderer(container: HTMLElement): RendererLike {
  try {
    const renderer = new WebGLRenderer({ antialias: true });
    return renderer as unknown as RendererLike;
  } catch {
    const canvas = container.ownerDocument.createElement("canvas");
    return {
      domElement: canvas,
      setSize(width, height) {
        canvas.width = width;
        canvas.height = height;
      },
      render() {},
      dispose() {}
    };
  }
}

function createPmremAdapter(renderer: RendererLike): RuntimePmremAdapter | undefined {
  return isThreeWebGLRenderer(renderer) ? new ThreePmremAdapter(renderer) : undefined;
}

function isThreeWebGLRenderer(renderer: RendererLike): renderer is ThreeWebGLRenderer & RendererLike {
  return "getRenderTarget" in renderer && "xr" in renderer;
}

function defaultScheduleFrame(callback: FrameRequestCallback): number {
  if (typeof requestAnimationFrame === "function") {
    return requestAnimationFrame(callback);
  }
  return setTimeout(() => callback(performance.now()), 0) as unknown as number;
}

function defaultCancelFrame(handle: number): void {
  if (typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(handle);
    return;
  }
  clearTimeout(handle);
}

function createResizeObserver(
  factory: ResizeObserverFactory | undefined,
  callback: ResizeObserverCallback
): Pick<ResizeObserver, "observe" | "disconnect"> | null {
  if (factory) {
    return factory(callback);
  }
  if (typeof ResizeObserver === "undefined") {
    return null;
  }
  return new ResizeObserver(callback);
}

function isObject3D(object: Object3D | undefined): object is Object3D {
  return Boolean(object);
}

function isFrameableTarget(target: RuntimeNodeTarget | undefined): target is RuntimeNodeTarget {
  return Boolean(target?.pickable && (target.kind !== "light" || target.transformable));
}

function uniqueObjects(objects: Object3D[]): Object3D[] {
  return [...new Set(objects)];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

const LEGACY_PING_PONG_PLAYBACK = { mode: "ping-pong", delaySeconds: 0, endBehavior: "hold" } as const;

function normalizeAngleDegrees(degrees: number): number {
  const wrapped = ((degrees + 180) % 360 + 360) % 360 - 180;
  return wrapped === -180 ? 180 : wrapped;
}

function resolveSameAxisStartDegrees(
  base: RuntimeNodeMotionBase,
  startQuaternion: Quaternion,
  axis: NodeMotionAxis
): number | null {
  if (startQuaternion.equals(base.baseQuaternion)) {
    return 0;
  }
  return base.currentAxisRotation?.axis === axis ? base.currentAxisRotation.degrees : null;
}

function orderConstraintTracks(
  tracks: RuntimeMotionTrack[],
  objects: ThreeEditorRuntime["projector"]["objects"]
): RuntimeMotionTrack[] {
  if (tracks.length <= 1) return tracks;
  const followFirst = [
    ...tracks.filter((track) => track.motion.kind === "follow"),
    ...tracks.filter((track) => track.motion.kind === "look-at")
  ];
  const byNodeId = new Map<string, RuntimeMotionTrack[]>();
  for (const track of followFirst) {
    const existing = byNodeId.get(track.nodeId);
    if (existing) existing.push(track);
    else byNodeId.set(track.nodeId, [track]);
  }
  const ordered: RuntimeMotionTrack[] = [];
  const visiting = new Set<RuntimeMotionTrack>();
  const visited = new Set<RuntimeMotionTrack>();
  const visitNodeAndAncestors = (startObject: Object3D | undefined, excludeTrack?: RuntimeMotionTrack) => {
    let cursor: Object3D | null = startObject ?? null;
    while (cursor) {
      for (const linkedId of objects.getLinkedNodeIds(cursor)) {
        const deps = byNodeId.get(linkedId);
        if (!deps) continue;
        for (const dep of deps) {
          if (dep !== excludeTrack) visit(dep);
        }
      }
      cursor = cursor.parent;
    }
  };
  const visit = (track: RuntimeMotionTrack) => {
    if (visited.has(track) || visiting.has(track)) return;
    visiting.add(track);
    if (isTargetConstraintMotion(track.motion) && track.motion.targetNodeId) {
      const targetTracks = byNodeId.get(track.motion.targetNodeId);
      if (targetTracks) {
        for (const dep of targetTracks) {
          visit(dep);
        }
      }
      visitNodeAndAncestors(objects.get(track.motion.targetNodeId), track);
    }
    // If this constrained node is nested under another moving constrained ancestor, step ancestor first.
    visitNodeAndAncestors(track.base.object.parent ?? undefined, track);
    if (track.motion.kind === "look-at") {
      const sameNodeTracks = byNodeId.get(track.nodeId);
      if (sameNodeTracks) {
        for (const dep of sameNodeTracks) {
          if (dep !== track && dep.motion.kind === "follow") {
            visit(dep);
          }
        }
      }
    }
    visiting.delete(track);
    visited.add(track);
    ordered.push(track);
  };
  for (const track of followFirst) {
    visit(track);
  }
  return ordered;
}

function resolveLoadedAnimationClip(
  clips: readonly AnimationClip[],
  ref: Pick<GlbClipMotion, "clipName" | "clipIndex">
): AnimationClip | null {
  if (clips.length === 0) return null;
  const descriptors = clips.map((clip, index) => ({
    index,
    ...(clip.name ? { name: clip.name } : {}),
    clip
  }));
  return resolveGlbAnimationClip(descriptors, ref)?.clip ?? null;
}

function isMotionFinishedReset(motion: NodeMotion): boolean {
  if (supportsNodeMotionPlayback(motion)) {
    const playback = resolveNodeMotionPlayback(motion);
    return playback.mode === "once" && playback.endBehavior === "reset";
  }
  if (motion.kind === "glb-clip") {
    const playback = resolveNodeMotionPlayback(motion);
    const finite = playback.mode === "once" || motion.repetitions !== undefined;
    return finite && playback.endBehavior === "reset";
  }
  if (motion.kind === "explode") {
    const playback = resolveNodeMotionPlayback(motion);
    return playback.mode === "once" && playback.endBehavior === "reset";
  }
  return false;
}

function isTrackHoldingOrActive(track: RuntimeMotionTrack): boolean {
  return track.active || !isMotionFinishedReset(track.motion);
}

function syncGlbClipBoundBases(
  ownedBindings: readonly { targetObject: Object3D; channel: string; linkedNodeIds: readonly string[] }[],
  bases: ReadonlyMap<string, RuntimeNodeMotionBase> | undefined
): void {
  if (!bases || bases.size === 0) return;
  for (const binding of ownedBindings) {
    for (const linkedId of binding.linkedNodeIds) {
      const base = bases.get(linkedId);
      if (!base || base.object !== binding.targetObject) continue;
      if (binding.channel === "position") {
        base.currentAnimatedPosition.copy(binding.targetObject.position);
      } else if (binding.channel === "rotation") {
        base.currentAxisRotation = null;
      } else if (binding.channel === "scale") {
        const bx = Math.abs(base.baseScale.x) > 1e-9 ? binding.targetObject.scale.x / base.baseScale.x : 1;
        base.currentScaleFactor = Math.max(0, bx);
      }
    }
  }
}

interface StepMotionTracksContext {
  bases?: ReadonlyMap<string, RuntimeNodeMotionBase>;
  camera?: PerspectiveCamera;
  controls?: ViewportCameraControls | null;
}

function stepMotionTracks(
  tracks: Iterable<RuntimeMotionTrack>,
  time: number,
  materials: NodeMotionMaterialController,
  glbClips: NodeMotionGlbClipController,
  scanLights: NodeMotionScanLightController,
  flowIndicators: NodeMotionFlowIndicatorController,
  uvMotions: NodeMotionUvController,
  particles: NodeMotionParticleController,
  objects: ThreeEditorRuntime["projector"]["objects"],
  context: StepMotionTracksContext = {}
): { continueMotion: boolean; updatedObjects: Set<Object3D> } {
  const { bases, camera, controls } = context;
  let continueMotion = false;
  const updatedObjects = new Set<Object3D>();
  const primaryUpdated = new Set<Object3D>();
  const constraintTracks: RuntimeMotionTrack[] = [];
  const overlayTracks: RuntimeMotionTrack[] = [];

  for (const track of tracks) {
    if (!track.active) continue;
    if (isTargetConstraintMotion(track.motion)) {
      constraintTracks.push(track);
      continue;
    }
    if (
      track.motion.kind === "scan-light" ||
      track.motion.kind === "flow-indicator" ||
      track.motion.kind === "uv-motion" ||
      track.motion.kind === "particle" ||
      (track.motion.kind === "data-mapping" && isFlowDataMappingProperty(track.motion.property))
    ) {
      overlayTracks.push(track);
      continue;
    }
    track.firstFrame ??= time;
    if (track.motion.kind === "camera-transition" && track.cameraTrack) {
      const elapsedMs = Math.max(0, time - track.firstFrame);
      track.active = camera
        ? applyCameraTransitionFrame(camera, controls, track.cameraTrack, elapsedMs)
        : false;
      track.lastFrame = time;
      if (track.active) continueMotion = true;
      continue;
    }
    if (track.motion.kind === "explode" && track.explodeTrack) {
      const elapsedMs = Math.max(0, time - track.firstFrame);
      const stepped = applyExplodeTrackFrame(track.explodeTrack, elapsedMs, syncNodeMotionObjectPosition);
      track.active = stepped.active;
      track.lastFrame = time;
      for (const updated of stepped.updatedObjects) {
        primaryUpdated.add(updated);
        updatedObjects.add(updated);
      }
      if (track.active) continueMotion = true;
      continue;
    }
    if (track.motion.kind === "glb-clip" && track.glbClipTrack) {
      const elapsedMs = Math.max(0, time - track.firstFrame);
      const stepped = glbClips.applyFrame(track.glbClipTrack, elapsedMs);
      track.active = stepped.active;
      track.lastFrame = time;
      for (const updated of stepped.updatedObjects) {
        primaryUpdated.add(updated);
        updatedObjects.add(updated);
      }
      syncGlbClipBoundBases(stepped.ownedBindings, bases);
      if (track.active) continueMotion = true;
      continue;
    }
    track.active = applyNodeMotionFrame(track, time, materials, scanLights, flowIndicators, uvMotions, particles, objects);
    track.lastFrame = time;
    if (track.motion.kind !== "material-transition") {
      primaryUpdated.add(track.base.object);
      updatedObjects.add(track.base.object);
    }
    if (track.active) continueMotion = true;
  }

  for (const object of primaryUpdated) {
    object.updateMatrix();
    object.updateWorldMatrix(true, true);
  }

  for (const track of orderConstraintTracks(constraintTracks, objects)) {
    track.firstFrame ??= time;
    track.active = applyNodeMotionFrame(track, time, materials, scanLights, flowIndicators, uvMotions, particles, objects);
    track.lastFrame = time;
    track.base.object.updateMatrix();
    track.base.object.updateWorldMatrix(true, true);
    updatedObjects.add(track.base.object);
    if (track.active) continueMotion = true;
  }

  // Step visual overlay tracks last so their world matrices lock to the current frame's transforms.
  for (const track of overlayTracks) {
    track.firstFrame ??= time;
    track.active = applyNodeMotionFrame(track, time, materials, scanLights, flowIndicators, uvMotions, particles, objects);
    track.lastFrame = time;
    if (track.active) continueMotion = true;
  }

  return { continueMotion, updatedObjects };
}

function createRuntimeNodeMotionBase(
  nodeId: string,
  object: Object3D,
  savedOriginal?: { position: Vector3; quaternion: Quaternion; scale: Vector3 }
): RuntimeNodeMotionBase {
  const basePosition = (savedOriginal?.position ?? object.position).clone();
  const baseQuaternion = (savedOriginal?.quaternion ?? object.quaternion).clone();
  const baseScale = (savedOriginal?.scale ?? object.scale).clone();
  const currentScaleFactor = savedOriginal && Math.abs(baseScale.x) > 1e-9
    ? Math.max(0, object.scale.x / baseScale.x)
    : 1;
  return {
    nodeId,
    object,
    basePosition,
    baseQuaternion,
    baseScale,
    currentAnimatedPosition: object.position.clone(),
    currentScaleFactor,
    currentScaleLocalPivot: new Vector3(0, 0, 0),
    currentScaleLocalOffset: new Vector3(0, 0, 0),
    currentAxisRotation: null
  };
}

function syncNodeMotionObjectPosition(base: RuntimeNodeMotionBase): void {
  const pivotOffset = rotateScaleLocalOffset(base.currentScaleLocalOffset, base.object.quaternion);
  base.object.position.copy(base.currentAnimatedPosition).add(pivotOffset);
}

function resyncScalePivotPosition(base: RuntimeNodeMotionBase): void {
  if (base.currentScaleLocalOffset.lengthSq() > 0) {
    syncNodeMotionObjectPosition(base);
  }
}

interface CreateRuntimeMotionTrackOptions {
  materials: NodeMotionMaterialController;
  scanLights?: NodeMotionScanLightController;
  flowIndicators?: NodeMotionFlowIndicatorController;
  uvMotions?: NodeMotionUvController;
  uvInitialPhase?: number;
  uvSnapshot?: SceneSnapshot | null;
  particles?: NodeMotionParticleController;
  particleStartPrewarmed?: boolean;
  cameraTrack?: ActiveCameraTransitionTrack | null;
  objects: ThreeEditorRuntime["projector"]["objects"];
  isChannelHandoff: boolean;
  node?: SceneNode;
  rotationYielded?: boolean;
  glbClipTrack?: ActiveGlbClipTrack | null;
  explodeTrack?: ActiveExplodeTrack<RuntimeNodeMotionBase> | null;
  flowOverrides?: FlowIndicatorLiveOverrides;
  findExistingFlowTrack?: (flowMotionIndex: number) => ActiveFlowIndicatorTrack | null;
  findExistingUvTrack?: (flowMotionIndex: number) => ActiveUvMotionTrack | null;
}

const TEMP_PATH_QUATERNION = new Quaternion();
const TEMP_FOLLOW_POSITION = new Vector3();
const TEMP_LOOK_AT_QUATERNION = new Quaternion();

function resolveTrackChannels(
  motion: NodeMotion,
  node: SceneNode | undefined,
  rotationYielded: boolean
): NodeMotionPropertyChannel[] {
  const raw = getNodeMotionPropertyChannels(motion, node);
  return rotationYielded ? raw.filter((channel) => channel !== "rotation") : [...raw];
}

function parseChannelKey(key: string): "position" | "rotation" | null {
  const channel = key.slice(key.indexOf("\0") + 1);
  return channel === "position" || channel === "rotation" ? channel : null;
}

function dataMappingAssignmentChannels(assignment: NodeMotionDataMappingAssignment): readonly ("position" | "rotation")[] {
  if (isFlowDataMappingProperty(assignment.property)) {
    return [];
  }
  if (assignment.property === "path-progress") {
    return assignment.pathMotion?.orientToPath ? ["position", "rotation"] : ["position"];
  }
  return [assignment.property];
}

function applyPathPose(
  base: RuntimeNodeMotionBase,
  pathMotion: PathMotion,
  progress: number,
  options: {
    reverseDirection?: boolean;
    applyRotation: boolean;
    handoffPositionOffset?: Vector3 | null;
    handoffRotationFrom?: Quaternion | null;
    handoffBlend?: number;
  }
): void {
  const sample = evaluatePathMotionSample(pathMotion.waypoints, progress, {
    reverseDirection: options.reverseDirection
  });
  base.currentAnimatedPosition.set(sample.position[0], sample.position[1], sample.position[2]);
  if (options.handoffPositionOffset) {
    const remaining = 1 - (options.handoffBlend ?? 1);
    if (remaining > 0) {
      base.currentAnimatedPosition.addScaledVector(options.handoffPositionOffset, remaining);
    }
  }
  if (options.applyRotation && pathMotion.orientToPath && sample.tangent) {
    if (options.handoffRotationFrom) {
      computePathOrientationQuaternion(sample.tangent, pathMotion.forwardAxis, TEMP_PATH_QUATERNION);
      base.object.quaternion.copy(options.handoffRotationFrom).slerp(TEMP_PATH_QUATERNION, options.handoffBlend ?? 1);
    } else {
      computePathOrientationQuaternion(sample.tangent, pathMotion.forwardAxis, base.object.quaternion);
    }
    base.currentAxisRotation = null;
  }
  syncNodeMotionObjectPosition(base);
}

function applyDataMappingChannelValue(
  base: RuntimeNodeMotionBase,
  assignment: NodeMotionDataMappingAssignment,
  ownedChannels: readonly ("position" | "rotation")[]
): void {
  if (assignment.value === null) return;
  if (assignment.property === "path-progress") {
    if (!assignment.pathMotion || !ownedChannels.includes("position")) return;
    const progress = clamp(assignment.value / 100, 0, 1);
    applyPathPose(base, assignment.pathMotion, progress, {
      applyRotation: ownedChannels.includes("rotation")
    });
    return;
  }
  const axis = assignment.axis;
  if (!axis) return;
  if (assignment.property === "rotation") {
    if (!ownedChannels.includes("rotation")) return;
    base.object.quaternion.copy(base.baseQuaternion);
    base.object.rotateOnAxis(MOTION_AXES[axis], assignment.value * DEG_TO_RAD);
    base.currentAxisRotation = { axis, degrees: assignment.value };
    resyncScalePivotPosition(base);
    return;
  }
  if (!ownedChannels.includes("position")) return;
  base.currentAnimatedPosition.copy(base.basePosition).addScaledVector(MOTION_AXES[axis], assignment.value);
  syncNodeMotionObjectPosition(base);
}

function restoreDataMappingChannel(
  base: RuntimeNodeMotionBase,
  channel: "position" | "rotation"
): void {
  if (channel === "rotation") {
    base.object.quaternion.copy(base.baseQuaternion);
    base.currentAxisRotation = null;
    resyncScalePivotPosition(base);
    return;
  }
  base.currentAnimatedPosition.copy(base.basePosition);
  syncNodeMotionObjectPosition(base);
}

function createRuntimeMotionTrack(
  nodeId: string,
  motionIndex: number,
  base: RuntimeNodeMotionBase,
  motion: NodeMotion,
  options: CreateRuntimeMotionTrackOptions
): RuntimeMotionTrack | null {
  const cloned = cloneNodeMotion(motion);
  const rotationYielded = Boolean(options.rotationYielded);
  const channels = resolveTrackChannels(cloned, options.node, rotationYielded);
  const startPosition = base.currentAnimatedPosition.clone();
  const targetPosition = base.basePosition.clone();
  const startQuaternion = base.object.quaternion.clone();
  const targetQuaternion = base.baseQuaternion.clone();
  let sameAxisStartDegrees: number | null = null;
  let startScaleFactor = base.currentScaleFactor;
  let scaleLocalPivot = new Vector3(0, 0, 0);
  let startScaleLocalOffset: Vector3 | null = null;
  let targetScaleLocalOffset = new Vector3(0, 0, 0);
  let pathDurationSeconds = 1;
  let pathMotion: PathMotion | null = null;
  let pathHandoffOffset: Vector3 | null = null;
  let pathHandoffRotation = false;
  let materialTrack: ActiveMaterialMotionTrack | null = null;
  let scanLightTrack: ActiveScanLightTrack | null = null;
  let flowTrack: ActiveFlowIndicatorTrack | null = null;
  let flowTargetMotion: NodeMotionFlowTargetMotion | null = null;
  let flowTargetMotionIndex: number | null = null;
  let ownsFlowTrack = false;
  let uvTrack: ActiveUvMotionTrack | null = null;
  let ownsUvTrack = false;
  let particleTrack: ActiveParticleTrack | null = null;
  const cameraTrack = options.cameraTrack ?? null;
  const glbClipTrack = options.glbClipTrack ?? null;
  const explodeTrack = options.explodeTrack ?? null;

  if (cloned.kind === "glb-clip") {
    if (!glbClipTrack) return null;
  } else if (cloned.kind === "explode") {
    if (!explodeTrack) return null;
  } else if (cloned.kind === "camera-transition") {
    if (!cameraTrack) return null;
  } else if (cloned.kind === "scan-light") {
    scanLightTrack = options.scanLights?.beginTrack(nodeId, motionIndex, base.object, cloned) ?? null;
    if (!scanLightTrack) return null;
  } else if (cloned.kind === "flow-indicator") {
    flowTrack = options.flowIndicators?.beginTrack(nodeId, motionIndex, base.object, cloned, options.flowOverrides) ?? null;
    if (!flowTrack) return null;
    flowTargetMotion = cloned;
    flowTargetMotionIndex = motionIndex;
    ownsFlowTrack = true;
  } else if (cloned.kind === "uv-motion") {
    uvTrack = options.uvMotions?.beginTrack(
      nodeId,
      motionIndex,
      base.object,
      cloned,
      {
        ...(options.uvInitialPhase !== undefined ? { initialPhase: options.uvInitialPhase } : {}),
        ...(options.uvSnapshot !== undefined ? { snapshot: options.uvSnapshot } : {}),
        ...(options.flowOverrides !== undefined ? { overrides: options.flowOverrides } : {})
      }
    ) ?? null;
    if (!uvTrack) return null;
    flowTargetMotion = cloned;
    flowTargetMotionIndex = motionIndex;
    ownsUvTrack = true;
  } else if (cloned.kind === "particle") {
    particleTrack = options.particles?.beginTrack(
      nodeId,
      motionIndex,
      base.object,
      cloned,
      { startPrewarmed: options.particleStartPrewarmed }
    ) ?? null;
    if (!particleTrack) return null;
  } else if (cloned.kind === "data-mapping") {
    if (isFlowDataMappingProperty(cloned.property)) {
      const resolved = resolveNodeMotionFlowTarget(options.node, cloned.flowMotionId, cloned.property);
      if (!resolved) return null;
      if (cloned.property === "flow-color" && !supportsNodeMotionFlowColorTarget(resolved.motion)) {
        return null;
      }
      flowTargetMotionIndex = resolved.motionIndex;
      if (resolved.motion.kind === "uv-motion") {
        const clonedUv = cloneNodeMotion(resolved.motion) as UvMotion;
        flowTargetMotion = clonedUv;
        const existingUv = options.findExistingUvTrack?.(resolved.motionIndex) ?? null;
        if (existingUv) {
          uvTrack = existingUv;
          ownsUvTrack = false;
        } else {
          uvTrack = options.uvMotions?.beginTrack(
            nodeId,
            resolved.motionIndex,
            base.object,
            clonedUv,
            { ...(options.uvSnapshot !== undefined ? { snapshot: options.uvSnapshot } : {}) }
          ) ?? null;
          if (!uvTrack) return null;
          ownsUvTrack = true;
        }
      } else {
        const clonedFlow = cloneNodeMotion(resolved.motion) as FlowIndicatorMotion;
        flowTargetMotion = clonedFlow;
        const existingFlow = options.findExistingFlowTrack?.(resolved.motionIndex) ?? null;
        if (existingFlow) {
          flowTrack = existingFlow;
          ownsFlowTrack = false;
        } else {
          flowTrack = options.flowIndicators?.beginTrack(nodeId, resolved.motionIndex, base.object, clonedFlow) ?? null;
          if (!flowTrack) return null;
          ownsFlowTrack = true;
        }
      }
    } else if (cloned.property === "path-progress") {
      const resolved = resolveNodeMotionPathTarget(options.node, cloned.pathMotionId);
      if (!resolved) return null;
      pathMotion = cloneNodeMotion(resolved) as PathMotion;
    }
  } else if (cloned.kind === "path") {
    pathDurationSeconds = resolvePathMotionDurationSeconds(cloned);
    if (options.isChannelHandoff) {
      const startSample = evaluatePathMotionSample(cloned.waypoints, cloned.startProgress);
      const offset = startPosition.clone().sub(new Vector3(startSample.position[0], startSample.position[1], startSample.position[2]));
      if (offset.lengthSq() > 1e-10) {
        pathHandoffOffset = offset;
      }
      pathHandoffRotation = cloned.orientToPath && !rotationYielded;
    }
  } else if (cloned.kind === "material-transition") {
    materialTrack = options.materials.beginTrack(nodeId, base.object, cloned);
    if (!materialTrack) return null;
  } else if (cloned.kind === "scale") {
    startScaleFactor = options.isChannelHandoff ? base.currentScaleFactor : cloned.fromScale;
    scaleLocalPivot = computeLocalScalePivot(nodeId, base.object, cloned.origin, options.objects);
    targetScaleLocalOffset = computeScaleLocalOffset(base.baseScale, scaleLocalPivot, cloned.toScale);
    if (options.isChannelHandoff && !base.currentScaleLocalPivot.equals(scaleLocalPivot)) {
      startScaleLocalOffset = base.currentScaleLocalOffset.clone();
    }
  } else if (cloned.kind === "fixed-rotation") {
    const axis = MOTION_AXES[cloned.axis];
    targetQuaternion.multiply(new Quaternion().setFromAxisAngle(axis, cloned.degrees * DEG_TO_RAD));
    sameAxisStartDegrees = resolveSameAxisStartDegrees(base, startQuaternion, cloned.axis);
  } else if (cloned.kind === "continuous-spin") {
    sameAxisStartDegrees = resolveSameAxisStartDegrees(base, startQuaternion, cloned.axis);
  } else if (isTargetConstraintMotion(cloned)) {
    // Follow and look-at resolve their live targets dynamically on each frame.
  } else {
    targetPosition.addScaledVector(MOTION_AXES[cloned.axis], cloned.distance);
  }

  return {
    nodeId,
    motionIndex,
    channels,
    base,
    motion: cloned,
    startPosition,
    targetPosition,
    startQuaternion,
    targetQuaternion,
    sameAxisStartDegrees,
    startScaleFactor,
    scaleLocalPivot,
    startScaleLocalOffset,
    targetScaleLocalOffset,
    pathDurationSeconds,
    pathMotion,
    pathHandoffOffset,
    pathHandoffRotation,
    rotationYielded,
    materialTrack,
    glbClipTrack,
    explodeTrack,
    scanLightTrack,
    flowTrack,
    flowTargetMotion,
    flowTargetMotionIndex,
    ownsFlowTrack,
    uvTrack,
    ownsUvTrack,
    particleTrack,
    cameraTrack,
    firstFrame: null,
    lastFrame: null,
    active: true
  };
}

/** Applies a single motion frame and returns whether further frames must be scheduled. */
function applyNodeMotionFrame(
  track: RuntimeMotionTrack,
  time: number,
  materials: NodeMotionMaterialController,
  scanLights: NodeMotionScanLightController,
  flowIndicators: NodeMotionFlowIndicatorController,
  uvMotions: NodeMotionUvController,
  particles: NodeMotionParticleController,
  objects: ThreeEditorRuntime["projector"]["objects"]
): boolean {
  const start = track.firstFrame ?? time;
  const elapsedMs = Math.max(0, time - start);
  if (track.motion.kind === "glb-clip" || track.motion.kind === "explode" || track.motion.kind === "camera-transition") {
    return false;
  }
  if (track.motion.kind === "scan-light") {
    if (track.scanLightTrack) {
      scanLights.applyTrack(track.scanLightTrack, elapsedMs);
    }
    return true;
  }
  if (track.motion.kind === "flow-indicator") {
    if (track.flowTrack) {
      const dtSeconds = track.lastFrame === null ? 0 : Math.max(0, (time - track.lastFrame) / 1000);
      flowIndicators.applyTrack(track.flowTrack, dtSeconds);
    }
    return true;
  }
  if (track.motion.kind === "uv-motion") {
    if (!track.uvTrack) return false;
    const dtSeconds = track.lastFrame === null ? 0 : Math.max(0, (time - track.lastFrame) / 1000);
    return uvMotions.applyTrack(track.uvTrack, dtSeconds);
  }
  if (track.motion.kind === "particle") {
    if (!track.particleTrack) return false;
    const dtSeconds = track.lastFrame === null ? 0 : Math.max(0, (time - track.lastFrame) / 1000);
    return particles.applyTrack(track.particleTrack, dtSeconds);
  }
  if (isTargetConstraintMotion(track.motion)) {
    const targetObject = track.motion.targetNodeId ? objects.get(track.motion.targetNodeId) : undefined;
    if (!targetObject) {
      return true;
    }
    const dtSeconds = track.lastFrame === null ? 0 : Math.max(0, (time - track.lastFrame) / 1000);
    const alpha = computeDampingAlpha(dtSeconds, track.motion.damping);
    if (track.motion.kind === "follow") {
      computeFollowLocalPosition(
        targetObject,
        track.base.basePosition,
        track.base.object.parent,
        track.motion.axes,
        track.motion.offset,
        TEMP_FOLLOW_POSITION
      );
      if (alpha >= 1) {
        track.base.currentAnimatedPosition.copy(TEMP_FOLLOW_POSITION);
      } else if (alpha > 0) {
        track.base.currentAnimatedPosition.lerp(TEMP_FOLLOW_POSITION, alpha);
      }
      syncNodeMotionObjectPosition(track.base);
      return true;
    }
    const desired = computeLookAtLocalQuaternion(
      track.base.object,
      targetObject,
      track.base.baseQuaternion,
      track.base.object.parent,
      track.motion.axis,
      track.motion.forwardAxis,
      TEMP_LOOK_AT_QUATERNION
    );
    if (desired) {
      if (alpha >= 1) {
        track.base.object.quaternion.copy(desired);
      } else if (alpha > 0) {
        track.base.object.quaternion.slerp(desired, alpha);
      }
      track.base.currentAxisRotation = null;
      resyncScalePivotPosition(track.base);
    }
    return true;
  }
  if (track.motion.kind === "data-mapping") {
    if (track.motion.property === "flow-speed") {
      if (track.flowTrack || track.uvTrack) {
        const { progress } = evaluateBoundedMotionFrame(elapsedMs, 2, "ease-in-out", LEGACY_PING_PONG_PLAYBACK);
        const mapped = track.motion.outputMin + (track.motion.outputMax - track.motion.outputMin) * progress;
        const dtSeconds = track.lastFrame === null ? 0 : Math.max(0, (time - track.lastFrame) / 1000);
        applyFlowPreviewFrame(track, { speed: mapped }, dtSeconds, flowIndicators, uvMotions);
      }
      return true;
    }
    if (track.motion.property === "flow-color") {
      if (track.flowTargetMotion && supportsNodeMotionFlowColorTarget(track.flowTargetMotion) && (track.flowTrack || track.uvTrack)) {
        const palette = [
          track.flowTargetMotion.color,
          ...(track.motion.colorRules?.map((rule) => rule.color) ?? [])
        ];
        const colorIndex = Math.floor(elapsedMs / 1000) % palette.length;
        const color = palette[colorIndex] ?? track.flowTargetMotion.color;
        const dtSeconds = track.lastFrame === null ? 0 : Math.max(0, (time - track.lastFrame) / 1000);
        applyFlowPreviewFrame(track, { color }, dtSeconds, flowIndicators, uvMotions);
      }
      return true;
    }
    const { progress } = evaluateBoundedMotionFrame(elapsedMs, 2, "ease-in-out", LEGACY_PING_PONG_PLAYBACK);
    const mapped = track.motion.outputMin + (track.motion.outputMax - track.motion.outputMin) * progress;
    const previewAssignment: NodeMotionDataMappingAssignment = {
      nodeId: track.nodeId,
      motionIndex: track.motionIndex,
      property: track.motion.property,
      axis: track.motion.axis,
      pathMotion: track.pathMotion,
      value: mapped
    };
    applyDataMappingChannelValue(track.base, previewAssignment, dataMappingAssignmentChannels(previewAssignment));
    return true;
  }
  if (track.motion.kind === "continuous-spin") {
    const period = 360_000 / Math.abs(track.motion.degreesPerSecond);
    const elapsed = elapsedMs % period;
    const deltaDegrees = elapsed * (track.motion.degreesPerSecond / 1000);
    track.base.object.quaternion.copy(track.startQuaternion);
    track.base.object.rotateOnAxis(MOTION_AXES[track.motion.axis], deltaDegrees * DEG_TO_RAD);
    track.base.currentAxisRotation = track.sameAxisStartDegrees !== null
      ? { axis: track.motion.axis, degrees: normalizeAngleDegrees(track.sameAxisStartDegrees + deltaDegrees) }
      : null;
    resyncScalePivotPosition(track.base);
    return true;
  }
  const playback = supportsNodeMotionPlayback(track.motion)
    ? resolveNodeMotionPlayback(track.motion)
    : LEGACY_PING_PONG_PLAYBACK;
  const easing = supportsNodeMotionPlayback(track.motion) ? track.motion.easing : "ease-in-out";
  const durationSeconds = track.motion.kind === "path" ? track.pathDurationSeconds : track.motion.durationSeconds;
  const { progress, active, inFirstLeg, reversing } = evaluateBoundedMotionFrame(elapsedMs, durationSeconds, easing, playback);
  const resetToBase = !active && playback.mode === "once" && playback.endBehavior === "reset";
  const useBaseAsStart = !inFirstLeg;

  if (track.motion.kind === "path") {
    if (resetToBase) {
      track.base.currentAnimatedPosition.copy(track.base.basePosition);
      if (track.motion.orientToPath && !track.rotationYielded) {
        track.base.object.quaternion.copy(track.base.baseQuaternion);
        track.base.currentAxisRotation = null;
      }
      syncNodeMotionObjectPosition(track.base);
      return active;
    }
    const pathProgress = track.motion.startProgress + (track.motion.endProgress - track.motion.startProgress) * progress;
    const reverseDirection = (track.motion.endProgress < track.motion.startProgress) !== reversing;
    applyPathPose(track.base, track.motion, pathProgress, {
      reverseDirection,
      applyRotation: !track.rotationYielded,
      handoffPositionOffset: inFirstLeg ? track.pathHandoffOffset : null,
      handoffRotationFrom: inFirstLeg && track.pathHandoffRotation ? track.startQuaternion : null,
      handoffBlend: progress
    });
    return active;
  }

  if (track.motion.kind === "material-transition") {
    if (track.materialTrack) {
      materials.applyTrack(track.materialTrack, progress, { resetToBase, useBaseAsStart });
    }
    return active;
  }
  if (track.motion.kind === "scale") {
    if (resetToBase) {
      track.base.currentScaleFactor = 1;
      track.base.currentScaleLocalPivot.set(0, 0, 0);
      track.base.currentScaleLocalOffset.set(0, 0, 0);
      track.base.object.scale.copy(track.base.baseScale);
      syncNodeMotionObjectPosition(track.base);
      return active;
    }
    const fromFactor = useBaseAsStart ? track.motion.fromScale : track.startScaleFactor;
    const nextFactor = Math.max(0, fromFactor + (track.motion.toScale - fromFactor) * progress);
    track.base.currentScaleFactor = nextFactor;
    track.base.currentScaleLocalPivot.copy(track.scaleLocalPivot);
    if (!useBaseAsStart && track.startScaleLocalOffset !== null) {
      track.base.currentScaleLocalOffset.copy(track.startScaleLocalOffset).lerp(track.targetScaleLocalOffset, progress);
    } else {
      computeScaleLocalOffset(track.base.baseScale, track.scaleLocalPivot, nextFactor, track.base.currentScaleLocalOffset);
    }
    track.base.object.scale.copy(track.base.baseScale).multiplyScalar(nextFactor);
    syncNodeMotionObjectPosition(track.base);
    return active;
  }
  if (track.motion.kind === "fixed-rotation") {
    if (resetToBase) {
      track.base.object.quaternion.copy(track.base.baseQuaternion);
      track.base.currentAxisRotation = { axis: track.motion.axis, degrees: 0 };
      resyncScalePivotPosition(track.base);
      return active;
    }
    if (useBaseAsStart) {
      const degrees = track.motion.degrees * progress;
      track.base.object.quaternion.copy(track.base.baseQuaternion);
      track.base.object.rotateOnAxis(MOTION_AXES[track.motion.axis], degrees * DEG_TO_RAD);
      track.base.currentAxisRotation = { axis: track.motion.axis, degrees };
    } else if (track.sameAxisStartDegrees !== null) {
      const degrees = track.sameAxisStartDegrees + (track.motion.degrees - track.sameAxisStartDegrees) * progress;
      track.base.object.quaternion.copy(track.base.baseQuaternion);
      track.base.object.rotateOnAxis(MOTION_AXES[track.motion.axis], degrees * DEG_TO_RAD);
      track.base.currentAxisRotation = { axis: track.motion.axis, degrees };
    } else {
      track.base.object.quaternion.copy(track.startQuaternion).slerp(track.targetQuaternion, progress);
      track.base.currentAxisRotation = progress >= 1
        ? { axis: track.motion.axis, degrees: track.motion.degrees }
        : null;
    }
    resyncScalePivotPosition(track.base);
    return active;
  }
  if (resetToBase) {
    track.base.currentAnimatedPosition.copy(track.base.basePosition);
    syncNodeMotionObjectPosition(track.base);
    return active;
  }
  const fromPosition = useBaseAsStart ? track.base.basePosition : track.startPosition;
  track.base.currentAnimatedPosition.copy(fromPosition).lerp(track.targetPosition, progress);
  syncNodeMotionObjectPosition(track.base);
  return active;
}

function doChannelListsOverlap(
  left: readonly NodeMotionPropertyChannel[],
  right: readonly NodeMotionPropertyChannel[]
): boolean {
  return left.some((leftChannel) =>
    right.some((rightChannel) => doNodeMotionPropertyChannelsOverlap(leftChannel, rightChannel))
  );
}

function uvInspectionStatusToPreviewState(
  status: UvMotionTargetStatus
): Exclude<NodeMotionPreviewState, "playing"> {
  if (status === "material-slot-unresolved") return "material-slot-unresolved";
  if (status === "no-mesh") return "mesh-unsupported";
  if (status === "missing-uv") return "uv-missing";
  if (status === "missing-texture") return "texture-missing";
  return "ready";
}

function applyFlowLiveOverridesToTrack(
  track: Pick<RuntimeMotionTrack, "flowTrack" | "uvTrack">,
  override: FlowIndicatorLiveOverrides | undefined,
  flowIndicators: NodeMotionFlowIndicatorController,
  uvMotions: NodeMotionUvController
): boolean {
  const normalized: FlowIndicatorLiveOverrides = {
    speed: override?.speed ?? null,
    color: override?.color ?? null
  };
  if (track.flowTrack) {
    flowIndicators.updateOverrides(track.flowTrack, normalized);
    return true;
  }
  if (track.uvTrack) {
    uvMotions.updateOverrides(track.uvTrack, normalized);
    return true;
  }
  return false;
}

function applyFlowPreviewFrame(
  track: Pick<RuntimeMotionTrack, "flowTrack" | "ownsFlowTrack" | "uvTrack" | "ownsUvTrack">,
  overrides: FlowIndicatorLiveOverrides,
  dtSeconds: number,
  flowIndicators: NodeMotionFlowIndicatorController,
  uvMotions: NodeMotionUvController
): void {
  if (track.flowTrack) {
    flowIndicators.updateOverrides(track.flowTrack, overrides);
    if (track.ownsFlowTrack) {
      flowIndicators.applyTrack(track.flowTrack, dtSeconds);
    }
  } else if (track.uvTrack) {
    uvMotions.updateOverrides(track.uvTrack, overrides);
    if (track.ownsUvTrack) {
      uvMotions.applyTrack(track.uvTrack, dtSeconds);
    }
  }
}

function resolveVisibleImportedNodeId(
  snapshot: SceneSnapshot,
  startNodeId: string,
  ownerObjectId: string
): string | null {
  const hasNodeTargets = Object.values(snapshot.nodes).some(
    (node) => node.kind === "imported" && node.ownerObjectId === ownerObjectId && node.source.kind === "node"
  );
  const visited = new Set<string>();
  let currentId: string | null = startNodeId;
  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const current: SceneNode | undefined = snapshot.nodes[currentId];
    if (!current || current.kind !== "imported" || current.ownerObjectId !== ownerObjectId) {
      return null;
    }
    if (hasNodeTargets ? current.source.kind === "node" : current.source.kind !== "scene") {
      return current.id;
    }
    currentId = current.parentId;
  }
  return null;
}
