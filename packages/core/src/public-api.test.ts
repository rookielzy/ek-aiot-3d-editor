import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { Group } from "three";
import { describe, expect, it } from "vitest";
import {
  createEditor,
  createAdvancedEditorOperations,
  createClipboardPayload,
  createNodeClipboardPayload,
  createAuthoredCameraView,
  createAuthoredCameraViewInput,
  createEmptySnapshot,
  resolveDefaultPresentationView,
  buildAssetWorkspaceModel,
  buildDataSourcesWorkspaceModel,
  buildDataQueryRequest,
  resolveDataParameterLocations,
  buildDeleteDataConnectionCommand,
  buildDuplicateDataConnectionCommand,
  buildInspectorModel,
  buildSaveDataConnectionCommand,
  buildWorkbenchModel,
  buildSolidBackgroundPreset,
  buildEnvironmentSharedAssetPreset,
  buildEnvironmentWithConservativeLightsPreset,
  buildLightingPresetCommands,
  buildCameraSection,
  buildCreateCameraViewCommand,
  buildCreateCameraViewInput,
  buildSetDefaultCameraViewCommand,
  buildMaterialFieldsForTarget,
  classifyWorkbenchAssetImportFile,
  createEmptyDataSources,
  filterDataConnectionItems,
  filterAssetWorkspaceItems,
  GLB_IMPORT_MANIFEST_METADATA_KEY,
  importWorkbenchAssets,
  planGlbImportRemap,
  sortAssetWorkspaceItems,
  buildSetTransformCommand,
  buildDataConfigProblems,
  buildDeleteNodeDeviceBindingCommand,
  buildSaveNodeDeviceBindingCommand,
  collectQueryOverrides,
  createQueryParameterForm,
  DATA_QUERY_PROBLEM_MESSAGE_KEYS,
  DATA_QUERY_RUN_STATUS_MESSAGE_KEYS,
  PARAMETER_TYPE_MESSAGE_KEYS,
  dataQueryProblemMessageValues,
  findBoundNodeIdsByDevice,
  getNodeDeviceBinding,
  isBindableDeviceNode,
  listNodeDeviceBindings,
  toQueryParameterDrafts,
  validateNodeDeviceBindingInput,
  classifyDataConfigProblems,
  DATA_CONFIG_PROBLEM_CODES,
  DATA_DEVICE_RUNNING_STATUS_KEY,
  isDataConfigProblemCode,
  createImportedGlbBindingDescriptor,
  createDisplayMessageDescriptor,
  createFallbackDisplayMessageDescriptor,
  createImportedGlbTargetDescriptors,
  createMessageDescriptor,
  descriptorValues,
  ThreeGltfLoaderAdapter,
  BUILTIN_LOCALES,
  DEFAULT_VIEWPORT_FLOOR_SETTINGS,
  DEFAULT_VIEWPORT_GRID_SETTINGS,
  DEFAULT_VIEWPORT_HELPER_SETTINGS,
  EditorViewportHelperState,
  VIEWPORT_HELPER_LIMITS,
  applyViewportHelperFieldEdit,
  buildViewportHelpersInspectorFields,
  normalizeViewportHelperColor,
  normalizeViewportHelperSettings,
  findImportedGlbMaterialSlot,
  isMessageDescriptorValues,
  isMessageKey,
  resolveEditorShortcut,
  snapNumber,
  validateDataConnectionDraft,
  validateSceneSnapshot,
  DEFAULT_DATA_MAPPING_MOTION,
  DEFAULT_FIXED_ROTATION_MOTION,
  DEFAULT_MATERIAL_TRANSITION_MOTION,
  DEFAULT_NODE_MOTION_DATA_TRIGGER,
  DEFAULT_NODE_MOTION_PLAYBACK,
  DEFAULT_ONE_WAY_TRANSLATION_MOTION,
  DEFAULT_SCALE_MOTION,
  DEFAULT_UV_MOTION,
  collectNodeMotionDataConnectionIds,
  createDefaultUvMotion,
  createNodeMotionForNode,
  doNodeMotionPropertyChannelsOverlap,
  evaluateNodeMotionDataCondition,
  evaluateNodeMotionDataMapping,
  evaluateUvMotionPhaseDelta,
  getFlowColorRuleValueOptions,
  getNodeAvailableMaterialSlots,
  getNodeMotionBoundProperties,
  getNodeMotionDataProblemKey,
  getNodeMotionDataSourceCandidates,
  getNodeMotionPropertyChannel,
  getNodeMotions,
  inspectNodeMotionDataConfig,
  isNodeMotionFlowColorTargetTextureOnly,
  isNodeMotionUvMaterialSlotMissing,
  isNodeMotionUvMaterialSlotResolvedInSnapshot,
  isUvMotion,
  isUvMotionPropertyChannel,
  NODE_MOTION_DATA_MAPPING_PROPERTIES,
  NODE_MOTION_DATA_OPERATORS,
  NODE_MOTION_EASINGS,
  NODE_MOTION_END_BEHAVIORS,
  NODE_MOTION_KINDS,
  NODE_MOTION_MATERIAL_PROPERTIES,
  NODE_MOTION_PLAYBACK_MODES,
  NODE_MOTION_SCALE_ORIGINS,
  NODE_MOTION_TRIGGER_KINDS,
  NODE_MOTION_UV_ACTIONS,
  NODE_MOTION_UV_AXES,
  NODE_MOTION_UV_DIRECTIONS,
  NODE_MOTION_UV_PRESETS,
  NODE_MOTION_UV_SOURCES,
  NODE_MOTION_UV_TEXTURE_SLOTS,
  resolveNodeMotionDataInspectorState,
  resolveNodeMotionUvAction,
  resolveNodeMotionUvTextureSlot,
  resolveNodeUvMaterialSlot,
  supportsNodeScaleMotion,
  supportsNodeMotionFlowColorTarget,
  supportsNodeUvMotion,
  wrapUvMotionPhase,
  type ActiveNodeMotionPreviewRef,
  type DataMappingMotion,
  type FixedRotationMotion,
  type MaterialTransitionMotion,
  type NodeMotionBoundProperty,
  type NodeMotionDataConditionTrigger,
  type NodeMotionDataConfigInspection,
  type NodeMotionDataInspectorState,
  type NodeMotionDataMappingAssignment,
  type NodeMotionDataSourceCandidate,
  type NodeMotionEasing,
  type NodeMotionPlayback,
  type NodeMotionScaleOrigin,
  type NodeMotionTrigger,
  type NodeMotionFlowTargetMotion,
  type NodeMotionUvAction,
  type NodeMotionUvAxis,
  type NodeMotionUvDirection,
  type NodeMotionUvPreset,
  type NodeMotionUvSource,
  type NodeMotionUvTextureSlot,
  type OneWayTranslationMotion,
  type ScaleMotion,
  type SetNodeMotionsCommand,
  type UvMotion,
  type EditorRuntime,
  type AdvancedEditorOperations,
  type AssetWorkspacePayloadSummary,
  type AssetWorkspaceReferenceKind,
  type AssetWorkspaceStatus,
  type BatchCommand,
  type CreateCameraViewCommand,
  type CreateDataConnectionCommand,
  type DataConnection,
  type DataConnectionDraft,
  type DataCredentialDescriptor,
  type DataDeviceRealtimeDeviceState,
  type DataDeviceRealtimeState,
  type DataDisplayReference,
  type DataNodeDeviceRealtimeState,
  hasStandardDeviceEndpoints,
  type DeleteNodeDeviceBindingCommand,
  type NodeDeviceBinding,
  type SetNodeDeviceBindingCommand,
  type V10SceneSnapshot,
  type DataRestoreOutcome,
  type ProjectRestoreOutcome,
  type DataQueryDraft,
  type DataRequestDescriptor,
  type DataRequestExecutor,
  type DataResponseDescriptor,
  type EditorDataService,
  type DisplayMessageDescriptorInput,
  type DisplayMessageField,
  type DisplayMessageNamespace,
  type CreateGroupCommand,
  type CreateImportedGlbTargetsCommand,
  type DeleteNodesCommand,
  type DeleteCameraViewCommand,
  type DeleteDataConnectionCommand,
  type DeleteObjectsCommand,
  type DuplicateDataConnectionCommand,
  type DuplicateObjectsCommand,
  type EditorAction,
  type EditorClipboardPayload,
  type Editor,
  type EditorWithGlbImport,
  type GlbImportDiagnostic,
  type GlbImportManifest,
  type GlbImportRemapPlan,
  type GltfDecoderConfiguration,
  type GltfLoaderAdapter,
  type GroupNodesCommand,
  type GroupObjectsCommand,
  type InspectorModel,
  type InspectorCommandResult,
  type ImportGlbAssetOptions,
  type ImportGlbAssetResult,
  type ExpandImportedGlbTargetsOptions,
  type ExpandImportedGlbTargetsResult,
  type ReimportGlbAssetOptions,
  type ReimportGlbAssetResult,
  type ReimportGlbCommand,
  type ImportedGlbMaterialSlotDescriptor,
  type ImportedGlbSourceDescriptor,
  type ImportedGlbTargetBindingDescriptor,
  type ImportedGlbTargetDescriptor,
  type LightDefinition,
  type LightingPresetId,
  type LightingPresetResult,
  type MessageDescriptor,
  type MessageDescriptorValues,
  type MessageKey,
  type MaterialInspectorTarget,
  type Problem,
  PROJECT_PACKAGE_VERSION,
  type ProjectAssetPayloadSummary,
  type CubemapFaceReference,
  type EnvironmentBackgroundSource,
  type EnvironmentLightingSource,
  type EnvironmentPresetResult,
  type InspectorActionDescriptor,
  type SceneEnvironment,
  type SetMaterialCommand,
  type AddLightCommand,
  type AuthoredProblemState,
  type AssetOption,
  type BuildInspectorModelOptions,
  type BuildWorkbenchModelOptions,
  type BuildWorkbenchNodeCapabilityOptions,
  type ClipboardSceneNode,
  type EditorNodeClipboardPayload,
  type EditorObjectClipboardPayload,
  type InspectorFieldKind,
  type InspectorFieldOption,
  type MaterialState,
  type MaterialTexturePatch,
  type NodeId,
  type ProblemTarget,
  type RegisterAssetCommand,
  type ReparentNodeCommand,
  type ReadonlyEditorMarqueeSelectionState,
  type RemoveLightCommand,
  type RuntimeInteractionOptions,
  type RuntimePointerSelectionInput,
  type RuntimeSelectionVisualOptions,
  type RuntimeTransformControlsOptions,
  type RuntimeViewportHelperOptions,
  type SceneCameraNode,
  type LegacySceneEnvironmentPatch,
  type SceneEnvironmentPatch,
  type SceneImportedGlbNode,
  type SceneNode,
  type SceneObjectNode,
  type SelectNodeCommand,
  type SelectNodesCommand,
  type SelectObjectsCommand,
  type SetEnvironmentCommand,
  type SetDefaultCameraViewCommand,
  type SetNodeTransformCommand,
  type SnapSettings,
  type TextureSlot,
  type TransformAxis,
  type TransformMode,
  type TransformVectorName,
  type UngroupNodesCommand,
  type UpdateCameraViewCommand,
  type UpdateDataConnectionCommand,
  type UpdateLightCommand,
  type V8SceneSnapshot,
  type AuthoredCameraView,
  type AuthoredCameraViewProjection,
  type CameraViewId,
  type DefaultPresentationViewResolution,
  type ScenePresentationState,
  type WorkbenchAssetImportOptions,
  type WorkbenchAssetImportResult,
  type WorkbenchImportedNodeRole,
  type WorkbenchModel,
  type WorkbenchRasterImportKind,
  type DirectionalLightShadowSettings,
  type LightShadowMapSize,
  type ShadowCapableLightKind
} from "./index";

describe("core public API", () => {
  it("exports the editor creation and snapshot contracts from the package root", () => {
    const editor = createEditor();

    expect(editor.getSnapshot()).toEqual(createEmptySnapshot(editor.getSnapshot().scene.id));
    expect(validateSceneSnapshot(editor.getSnapshot()).ok).toBe(true);

    editor.dispose();
  });

  it("keeps internal runtime modules out of package exports", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const packageJson = JSON.parse(readFileSync(resolve(here, "../package.json"), "utf8")) as {
      description?: string;
      exports: Record<string, unknown>;
      dependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
      files?: string[];
      license?: string;
      publishConfig?: { access?: string };
      repository?: { directory?: string; url?: string };
    };

    expect(Object.keys(packageJson.exports)).toEqual(["."]);
    expect(packageJson.description).toContain("Framework-neutral");
    expect(packageJson.files).toEqual(expect.arrayContaining(["dist", "README.md", "CHANGELOG.md"]));
    expect(packageJson.license).toBe("MIT");
    expect(packageJson.publishConfig?.access).toBe("public");
    expect(packageJson.repository?.directory).toBe("packages/core");
    expect(packageJson.dependencies).toHaveProperty("three");
    expect(packageJson.dependencies).toHaveProperty("fflate");
    expect(packageJson.peerDependencies ?? {}).not.toHaveProperty("vue");
    expect(packageJson.peerDependencies ?? {}).not.toHaveProperty("react");
    expect(packageJson.dependencies ?? {}).not.toHaveProperty("i18next");
    expect(packageJson.dependencies ?? {}).not.toHaveProperty("react-i18next");
    expect(packageJson.dependencies ?? {}).not.toHaveProperty("vue-i18n");
    expect(packageJson.dependencies ?? {}).not.toHaveProperty("formatjs");
  });

  it("does not re-export internal runtime projectors or resource seams", async () => {
    const publicApi = await import("./index");

    expect(publicApi).not.toHaveProperty("EnvironmentProjector");
    expect(publicApi).not.toHaveProperty("EnvironmentResourceManager");
    expect(publicApi).not.toHaveProperty("LightProjector");
    expect(publicApi).not.toHaveProperty("MaterialProjector");
    expect(publicApi).not.toHaveProperty("MaterialResourceManager");
    expect(publicApi).not.toHaveProperty("ThreeTextureLoaderAdapter");
    expect(publicApi).not.toHaveProperty("ThreeHdrTextureLoaderAdapter");
    expect(publicApi).not.toHaveProperty("ThreePmremAdapter");
    expect(publicApi).not.toHaveProperty("ObjectPicker");
    expect(publicApi).not.toHaveProperty("RuntimeSelectionVisuals");
    expect(publicApi).not.toHaveProperty("RuntimeMarqueeSelection");
    expect(publicApi).not.toHaveProperty("EditorMarqueeSelectionState");
    expect(publicApi).not.toHaveProperty("createOrbitViewportCameraControls");
    expect(publicApi).not.toHaveProperty("SceneProjector");
    expect(publicApi).toHaveProperty("ThreeGltfLoaderAdapter");
    expect(publicApi).not.toHaveProperty("GlbImportError");
    expect(publicApi).not.toHaveProperty("configureGltfLoader");
    expect(publicApi).not.toHaveProperty("normalizeGltfLoaderOutput");
    expect(publicApi).not.toHaveProperty("glbImportDiagnosticToProblem");
    expect(publicApi).not.toHaveProperty("createGlbImportDiagnosticsFromError");
    expect(publicApi).not.toHaveProperty("ThreeNodeMap");
    expect(publicApi).not.toHaveProperty("ThreeObjectMap");
    expect(publicApi).not.toHaveProperty("ProjectAssetStore");
    expect(publicApi).not.toHaveProperty("defaultArchiveAdapter");
    expect(publicApi).not.toHaveProperty("exportProjectPackage");
    // Retired legacy query/mapping/click-detail/status-color/preview exports stay removed in v11.
    expect(publicApi).not.toHaveProperty("buildSaveDataQueryCommand");
    expect(publicApi).not.toHaveProperty("buildDeleteDataQueryCommand");
    expect(publicApi).not.toHaveProperty("buildSaveDataObjectBindingCommand");
    expect(publicApi).not.toHaveProperty("buildDeleteDataObjectBindingCommand");
    expect(publicApi).not.toHaveProperty("buildDataQueryList");
    expect(publicApi).not.toHaveProperty("buildDataQueryReferenceModel");
    expect(publicApi).not.toHaveProperty("buildDataObjectDetailModel");
    expect(publicApi).not.toHaveProperty("evaluateDataQueryMapping");
    expect(publicApi).not.toHaveProperty("evaluateDataColorRules");
    expect(publicApi).not.toHaveProperty("DataColorProjector");
    expect(publicApi).not.toHaveProperty("createQueryFormState");
    expect(publicApi).not.toHaveProperty("createQueryHeaderForm");
    expect(publicApi).not.toHaveProperty("hasQueryOverrides");
    expect(publicApi).not.toHaveProperty("buildMappingFromForm");
    expect(publicApi).not.toHaveProperty("DATA_MAPPING_PROBLEM_MESSAGE_KEYS");
    expect(publicApi).not.toHaveProperty("DATA_QUERY_DEFINITION_PROBLEM_MESSAGE_KEYS");
  });

  it("exports framework-neutral i18n descriptor contracts from the package root", async () => {
    const publicApi = await import("./index");
    const key: MessageKey = "workbench.status.runtimeReady";
    const values: MessageDescriptorValues = {
      name: "Pump A"
    };
    const descriptor: MessageDescriptor = createMessageDescriptor({
      key,
      fallback: "Runtime ready for {name}",
      values
    });
    const displayInput: DisplayMessageDescriptorInput = {
      namespace: "workbench" satisfies DisplayMessageNamespace,
      path: "status.runtimeReady",
      field: "label" satisfies DisplayMessageField,
      fallback: "Runtime ready",
      values: descriptorValues({ name: "Pump A" })
    };
    const displayDescriptor = createDisplayMessageDescriptor(displayInput);
    const fallbackDescriptor = createFallbackDisplayMessageDescriptor("problem", "asset-unresolved", "actionLabel", "Replace asset", {
      assetId: "asset-a"
    });

    expect(BUILTIN_LOCALES).toEqual(["en", "zh-CN"]);
    expect(isMessageDescriptorValues(values)).toBe(true);
    expect(isMessageKey(key)).toBe(true);
    expect(descriptor.fallback).toBe("Runtime ready for {name}");
    expect(displayDescriptor.key).toBe("workbench.status.runtimeReady.label");
    expect(fallbackDescriptor.key).toBe("problem.fallback.asset.unresolved.actionLabel");
    expect(publicApi).toHaveProperty("BUILTIN_LOCALES");
    expect(publicApi).toHaveProperty("createMessageDescriptor");
    expect(publicApi).toHaveProperty("createDisplayMessageDescriptor");
    expect(publicApi).toHaveProperty("createFallbackDisplayMessageDescriptor");
    expect(publicApi).toHaveProperty("descriptorValues");
    expect(publicApi).toHaveProperty("isMessageDescriptorValues");
    expect(publicApi).toHaveProperty("isMessageKey");
    expect(publicApi).not.toHaveProperty("i18next");
    expect(publicApi).not.toHaveProperty("reactI18next");
    expect(publicApi).not.toHaveProperty("vueI18n");
  });

  it("exports expanded schema and command contracts from the package root", async () => {
    const command: SetMaterialCommand = {
      type: "set-material",
      target: { kind: "object", objectId: "object-a" },
      material: { color: "#ffffff" }
    };
    const environment: SceneEnvironment = createEmptySnapshot("scene-a").environment;
    const light: LightDefinition = {
      id: "light-a",
      kind: "ambient",
      name: "Fill",
      color: "#ffffff",
      intensity: 1
    };
    const shadowMapSize: LightShadowMapSize = { width: 1024, height: 1024 };
    const directionalShadow: DirectionalLightShadowSettings = {
      enabled: true,
      mapSize: shadowMapSize,
      bias: -0.0001,
      normalBias: 0.01,
      radius: 1,
      camera: { near: 0.5, far: 80, left: -8, right: 8, top: 8, bottom: -8 }
    };
    const shadowCapableKind: ShadowCapableLightKind = "directional";
    const lightingPresetId: LightingPresetId = "conservative-key-light";
    const lightingPreset: LightingPresetResult = buildLightingPresetCommands({}, lightingPresetId);
    const problem: Problem = {
      id: "asset-unresolved:asset-a:object-a",
      severity: "warning",
      code: "asset-unresolved",
      source: "asset-resolver",
      target: { kind: "object", objectId: "object-a" },
      assetId: "asset-a",
      message: "Missing",
      recoverability: "user-action"
    };
    const registerAsset: RegisterAssetCommand = { type: "register-asset", asset: { id: "texture-a", kind: "texture" } };
    const setEnvironment: SetEnvironmentCommand = { type: "set-environment", environment: { background: { source: { kind: "solid", color: "#ffffff" } } } };
    const environmentPatch: SceneEnvironmentPatch = { lighting: { rotation: { y: 0.5 } } };
    const legacyEnvironmentPatch: LegacySceneEnvironmentPatch = { mode: "hdr", environment: { assetId: "hdr-a" } };
    const lightingSource: EnvironmentLightingSource = { kind: "hdr", assetId: "hdr-a" };
    const backgroundSource: EnvironmentBackgroundSource = { kind: "solid", color: "#ffffff" };
    const cubemapFace: CubemapFaceReference = { role: "positive-x", assetId: "px" };
    const environmentPresetResult: EnvironmentPresetResult = buildSolidBackgroundPreset("#ffffff");
    const inspectorAction: InspectorActionDescriptor = {
      id: "environment-preset-clear",
      label: "Clear",
      command: { type: "set-environment", environment: { lighting: { source: { kind: "none" } } } }
    };
    const addLight: AddLightCommand = { type: "add-light", light: { kind: "ambient" } };
    const updateLight: UpdateLightCommand = { type: "update-light", lightId: "light-a", patch: { intensity: 2 } };
    const removeLight: RemoveLightCommand = { type: "remove-light", lightId: "light-a" };
    const cameraViewId: CameraViewId = "view-a";
    const cameraProjection: AuthoredCameraViewProjection = { kind: "perspective", fov: 50 };
    const authoredCameraView: AuthoredCameraView = createAuthoredCameraView({ id: cameraViewId, projection: cameraProjection });
    const cameraNode: SceneCameraNode = {
      id: "view-a",
      kind: "camera",
      name: "Hero",
      cameraId: cameraViewId,
      parentId: null,
      children: [],
      transform: {
        position: [0, 2, 5],
        rotation: [0, 0, 0],
        scale: [1, 1, 1]
      }
    };
    const authoredCameraViewInput = createAuthoredCameraViewInput({ "camera-view-1": createAuthoredCameraView({ id: "camera-view-1" }) });
    const presentationState: ScenePresentationState = { defaultCameraId: cameraViewId };
    const createCameraView: CreateCameraViewCommand = { type: "create-camera-view", view: authoredCameraView };
    const updateCameraView: UpdateCameraViewCommand = { type: "update-camera-view", viewId: cameraViewId, patch: { name: "Detail" } };
    const deleteCameraView: DeleteCameraViewCommand = { type: "delete-camera-view", viewId: cameraViewId };
    const setDefaultCameraView: SetDefaultCameraViewCommand = { type: "set-default-camera-view", viewId: cameraViewId };
    const defaultResolution: DefaultPresentationViewResolution = resolveDefaultPresentationView({
      ...createEmptySnapshot("scene-camera"),
      cameras: { [cameraViewId]: authoredCameraView },
      presentation: presentationState
    });
    const batch: BatchCommand = { type: "batch", commands: [removeLight] };
    const selectNode: SelectNodeCommand = { type: "select-node", nodeId: "node-a" };
    const selectNodes: SelectNodesCommand = { type: "select-nodes", mode: "replace", nodeIds: ["node-a"], primaryNodeId: "node-a" };
    const createGroup: CreateGroupCommand = { type: "create-group", nodeId: "group-a" };
    const createImportedTargets: CreateImportedGlbTargetsCommand = { type: "create-imported-glb-targets", ownerObjectId: "object-a" };
    const reimportRemap: GlbImportRemapPlan = planGlbImportRemap({
      ownerObjectId: "object-a",
      currentTargets: [],
      replacementManifest: createImportManifest([])
    });
    const reimportGlb: ReimportGlbCommand = {
      type: "reimport-glb",
      ownerObjectId: "object-a",
      assetId: "asset-a",
      manifest: createImportManifest([]),
      remap: reimportRemap
    };
    const deleteNodes: DeleteNodesCommand = { type: "delete-nodes", nodeIds: ["node-a"] };
    const groupNodes: GroupNodesCommand = { type: "group-nodes", nodeIds: ["node-a"], nodeId: "group-a" };
    const ungroupNodes: UngroupNodesCommand = { type: "ungroup-nodes", nodeId: "group-a" };
    const reparentNode: ReparentNodeCommand = { type: "reparent-node", nodeId: "node-a", parentId: null };
    const setNodeTransform: SetNodeTransformCommand = { type: "set-node-transform", nodeId: "node-a", transform: { position: [1, 2, 3] } };
    const selectObjects: SelectObjectsCommand = { type: "select-objects", mode: "clear" };
    const deleteObjects: DeleteObjectsCommand = { type: "delete-objects" };
    const duplicateObjects: DuplicateObjectsCommand = { type: "duplicate-objects" };
    const groupObjects: GroupObjectsCommand = { type: "group-objects" };
    const action: EditorAction = "copy";
    const snap: SnapSettings = { translate: 0.5 };
    const transformMode: TransformMode = "rotate";
    const transformControls: RuntimeTransformControlsOptions = { size: 0.75, space: "local" };
    const viewportHelpers: RuntimeViewportHelperOptions = { grid: true, floor: true, hover: true };
    const interactions: RuntimeInteractionOptions = { camera: true, pointerSelection: true, resize: true, selectionVisuals: true, transform: transformControls, viewportHelpers };
    const pointerInput: RuntimePointerSelectionInput = { clientX: 10, clientY: 20, modifiers: { ctrlKey: true } };
    const selectionVisuals: RuntimeSelectionVisualOptions = { selectedColor: "#4f8cff" };
    const textureSlot: TextureSlot = { assetId: "texture-a", colorSpace: "srgb" };
    const texturePatch: MaterialTexturePatch = { map: null };
    const packageVersion = PROJECT_PACKAGE_VERSION;
    const materialState: MaterialState = { definitions: {}, assignments: {} };
    const authoredProblems: AuthoredProblemState = { acknowledged: {} };
    const target: ProblemTarget = { kind: "environment", assetId: "hdr-a" };
    const inspectorOptions: BuildInspectorModelOptions = { activeLightId: "light-a" };
    const fieldKind: InspectorFieldKind = "number";
    const fieldOption: InspectorFieldOption = { value: "opaque", label: "Opaque" };
    const assetOption: AssetOption = { value: "asset-a", label: "Asset A", kind: "glb" };
    const transformVector: TransformVectorName = "position";
    const transformAxis: TransformAxis = "x";
    const nodeId: NodeId = "object-a";
    const objectNode: SceneObjectNode = {
      id: nodeId,
      kind: "object",
      name: "Object",
      objectId: "object-a",
      parentId: null,
      children: [],
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }
    };
    const importedSource: ImportedGlbSourceDescriptor = { kind: "node", path: "nodes/0", index: 0 };
    const importedSlot: ImportedGlbMaterialSlotDescriptor = {
      slotKey: "glb:object-a/slot:meshes/0/primitives/0:material-0",
      label: "Red",
      source: {
        kind: "material-slot",
        path: "meshes/0/primitives/0",
        meshIndex: 0,
        primitiveIndex: 0,
        materialIndex: 0
      }
    };
    const importedNode: SceneImportedGlbNode = {
      id: "imported-a",
      kind: "imported",
      name: "Imported",
      ownerObjectId: "object-a",
      importKey: "glb:object-a/node:nodes/0",
      source: importedSource,
      parentId: "object-a",
      children: [],
      materialSlots: [importedSlot]
    };
    const importedDescriptor: ImportedGlbTargetDescriptor = {
      id: "imported-a",
      importKey: importedNode.importKey,
      parentImportKey: null,
      displayName: "Imported",
      source: importedSource,
      materialSlots: [importedSlot]
    };
    const bindingDescriptor: ImportedGlbTargetBindingDescriptor = createImportedGlbBindingDescriptor(importedNode, importedSlot.slotKey);
    const materialInspectorTarget: MaterialInspectorTarget = {
      key: "material-slot:object-a:slot-a",
      kind: "material-slot",
      label: "Red",
      ownerObjectId: "object-a",
      importedNodeId: "imported-a",
      importedNodeName: "Imported",
      importKey: importedNode.importKey,
      slotId: "slot-a",
      assignmentId: "material-slot:object-a:slot-a",
      materialId: null,
      selected: true,
      preferred: true,
      hasOverride: false,
      unresolved: false,
      problemIds: [],
      canSelect: true,
      canEditExistingAssignment: false,
      canCreateAssignment: true,
      canClear: false,
      commandTarget: { kind: "material-slot", objectId: "object-a", slotId: "slot-a" }
    };
    const sceneNode: SceneNode = objectNode;
    const clipboardNode: ClipboardSceneNode = { ...objectNode, originalId: "object-a" };
    const workspacePayload: AssetWorkspacePayloadSummary = {
      assetId: "asset-a",
      kind: "glb",
      available: true,
      exportable: true,
      byteSize: 1
    };
    const projectPayload: ProjectAssetPayloadSummary = workspacePayload;
    const workspaceKind: AssetWorkspaceReferenceKind = "object-glb";
    const workspaceStatus: AssetWorkspaceStatus = "ready";
    const importDiagnostic: GlbImportDiagnostic = {
      id: "glb-decoder-missing:KHR_texture_basisu",
      severity: "error",
      code: "glb-decoder-missing",
      target: { kind: "extension", extension: "KHR_texture_basisu" },
      message: "Missing KTX2.",
      recoverability: "user-action",
      display: { title: "KTX2 decoder is not configured" }
    };
    const importManifest: GlbImportManifest = createImportManifest([importDiagnostic]);
    const decoderConfig: GltfDecoderConfiguration = {};
    const loaderAdapter: GltfLoaderAdapter = new ThreeGltfLoaderAdapter({ decoders: decoderConfig });
    const legacyLoaderAdapter: GltfLoaderAdapter = { load: async () => new Group() };
    const importOptions: ImportGlbAssetOptions = { asset: { id: "asset-a", source: new Uint8Array([1]) }, loader: loaderAdapter };
    const importResult: ImportGlbAssetResult = {
      ok: false,
      manifest: importManifest,
      diagnostics: importManifest.diagnostics,
      snapshot: createEmptySnapshot("scene-import"),
      committed: false
    };
    const reimportOptions: ReimportGlbAssetOptions = { assetId: "asset-a", source: new Uint8Array([1]) };
    const expandOptions: ExpandImportedGlbTargetsOptions = { ownerObjectId: "object-a" };
    const expandResult: ExpandImportedGlbTargetsResult = {
      ok: true,
      diagnostics: [],
      snapshot: createEmptySnapshot("scene-expand"),
      committed: true
    };
    const nodeCapOptions: BuildWorkbenchNodeCapabilityOptions = { hasAssetSource: () => true };
    const importedRole: WorkbenchImportedNodeRole = "mesh";
    const reimportResult: ReimportGlbAssetResult = {
      ok: true,
      manifest: importManifest,
      diagnostics: [],
      remap: reimportRemap,
      snapshot: createEmptySnapshot("scene-reimport"),
      committed: false
    };
    const rasterKind: WorkbenchRasterImportKind = "texture";
    const workspaceImportOptions: WorkbenchAssetImportOptions = {
      rasterKind,
      files: [{ name: "texture.png", source: new Uint8Array([1]), mimeType: "image/png" }]
    };
    const workspaceImportResult: WorkbenchAssetImportResult = {
      label: "texture.png",
      kind: "texture",
      status: "succeeded",
      assetId: "asset-a",
      committed: true,
      diagnostics: [],
      snapshot: createEmptySnapshot("scene-import-result")
    };
    const dataSources = createEmptyDataSources();
    const dataConnectionDraft: DataConnectionDraft = {
      name: "Plant API",
      baseUrl: "https://api.example.test/v1",
      auth: { kind: "none" },
      headers: {},
      timeoutMs: 10_000
    };
    const dataConnection: DataConnection = { id: "connection-a", ...dataConnectionDraft };
    const dataCredential: DataCredentialDescriptor = {
      ref: "credential-ops",
      label: "Operations token",
      available: true
    };
    const dataSnapshot = {
      ...createEmptySnapshot("scene-data"),
      dataSources: {
        ...dataSources,
        connections: { [dataConnection.id]: dataConnection }
      }
    };
    const dataWorkspace = buildDataSourcesWorkspaceModel(dataSnapshot, { credentials: [dataCredential] });
    const filteredConnections = filterDataConnectionItems(dataWorkspace.connections, { query: "plant" });
    const draftValidation = validateDataConnectionDraft(createEmptySnapshot("scene-data"), dataConnectionDraft);
    const createConnectionCommand: CreateDataConnectionCommand = {
      type: "create-data-connection",
      connection: dataConnection
    };
    const updateConnectionCommand: UpdateDataConnectionCommand = {
      type: "update-data-connection",
      connectionId: dataConnection.id,
      connection: dataConnectionDraft
    };
    const duplicateConnectionCommand: DuplicateDataConnectionCommand = {
      type: "duplicate-data-connection",
      connectionId: dataConnection.id,
      name: "Plant API copy"
    };
    const deleteConnectionCommand: DeleteDataConnectionCommand = {
      type: "delete-data-connection",
      connectionId: dataConnection.id
    };
    const saveConnectionCommand = buildSaveDataConnectionCommand(createEmptySnapshot("scene-data"), dataConnectionDraft);
    const duplicateConnectionResult = buildDuplicateDataConnectionCommand(dataSnapshot, dataConnection.id);
    const deleteConnectionResult = buildDeleteDataConnectionCommand(dataSnapshot, dataConnection.id);
    const queryDraft: DataQueryDraft = {
      connectionId: dataConnection.id,
      path: "/devices/{deviceId}",
      parameters: [{ name: "deviceId", type: "string", defaultValue: "pump-1" }]
    };
    const requestBuild = buildDataQueryRequest(dataSnapshot, queryDraft);
    const parameterLocations = resolveDataParameterLocations(
      queryDraft.parameters,
      "GET",
      queryDraft.path,
      dataConnection.id
    );
    const queryFormParameters = [createQueryParameterForm()];
    const queryFormOverrides = collectQueryOverrides(queryFormParameters);
    const queryFormParameterDrafts = toQueryParameterDrafts(queryFormParameters);
    const queryProblemKeys = [
      ...Object.values(DATA_QUERY_PROBLEM_MESSAGE_KEYS),
      ...Object.values(DATA_QUERY_RUN_STATUS_MESSAGE_KEYS),
      ...Object.values(PARAMETER_TYPE_MESSAGE_KEYS)
    ];
    const queryProblemValues = dataQueryProblemMessageValues({
      code: "request-timeout",
      field: "request",
      connectionId: dataConnection.id,
      message: "Request timed out."
    });
    const nodeBinding: NodeDeviceBinding = {
      nodeId: "object-a",
      connectionId: dataConnection.id,
      deviceId: "pump-01"
    };
    const setBindingCommand: SetNodeDeviceBindingCommand = {
      type: "set-node-device-binding",
      binding: nodeBinding
    };
    const deleteBindingCommand: DeleteNodeDeviceBindingCommand = {
      type: "delete-node-device-binding",
      nodeId: "object-a"
    };
    const bindingValidation = validateNodeDeviceBindingInput(dataSnapshot, nodeBinding);
    const saveBindingBuild = buildSaveNodeDeviceBindingCommand(dataSnapshot, nodeBinding);
    const deleteBindingBuild = buildDeleteNodeDeviceBindingCommand(dataSnapshot, "object-a");
    const requestExecutor: DataRequestExecutor = async (request: DataRequestDescriptor): Promise<DataResponseDescriptor> => ({
      status: 200,
      body: JSON.stringify({ url: request.url })
    });
    const { dataSources: _dataSources, ...emptyWithoutDataSources } = createEmptySnapshot("scene-v8");
    const v8Snapshot: V8SceneSnapshot = { ...emptyWithoutDataSources, version: 8 };
    const v10Snapshot: V10SceneSnapshot = {
      ...createEmptySnapshot("scene-v10"),
      version: 10,
      dataSources: { connections: {}, queries: {}, bindings: {} }
    };
    const editorWithImport: EditorWithGlbImport = createEditor();
    const baseEditor: Editor = editorWithImport;
    const editorDataService: EditorDataService | undefined = editorWithImport.getDataService?.();
    const realtimeState: DataDeviceRealtimeState | undefined = editorDataService?.getDeviceRealtimeState(dataConnection.id);
    const realtimeDeviceState: DataDeviceRealtimeDeviceState | undefined = editorDataService?.getDeviceRealtime(dataConnection.id, "pump-01");
    const realtimeNodeState: DataNodeDeviceRealtimeState | undefined = editorDataService?.getNodeDeviceRealtime("object-a");
    const displayRefs: readonly DataDisplayReference[] = [];
    expect(hasStandardDeviceEndpoints(dataConnection)).toBe(false);
    expect(realtimeState?.status).toBe("idle");
    expect(realtimeDeviceState?.status).toBe("idle");
    expect(realtimeNodeState?.status).toBe("unbound");
    expect(displayRefs).toEqual([]);
    expect(isBindableDeviceNode(objectNode)).toBe(true);
    expect(isBindableDeviceNode(importedNode)).toBe(true);
    expect(getNodeDeviceBinding(dataSnapshot, "object-a")).toBeNull();
    expect(listNodeDeviceBindings(dataSnapshot)).toEqual([]);
    expect(findBoundNodeIdsByDevice(dataSnapshot, dataConnection.id, "pump-01")).toEqual([]);
    expect(setBindingCommand.type).toBe("set-node-device-binding");
    expect(deleteBindingCommand.type).toBe("delete-node-device-binding");
    expect(bindingValidation.ok).toBe(false);
    expect(saveBindingBuild.ok).toBe(false);
    expect(deleteBindingBuild.ok).toBe(false);
    expect(v10Snapshot.version).toBe(10);
    const editorWithExecutor = createEditor({ executor: requestExecutor });
    const editorWithExecutorDataService: EditorDataService | undefined = editorWithExecutor.getDataService?.();
    const readonlyMarqueeSelection: ReadonlyEditorMarqueeSelectionState | undefined = baseEditor.marqueeSelection;
    const structuralEditorWithoutViewportHelpers: Editor = {
      getSnapshot: baseEditor.getSnapshot,
      subscribe: baseEditor.subscribe,
      dispatch: baseEditor.dispatch,
      operations: baseEditor.operations,
      clipboard: baseEditor.clipboard,
      snap: baseEditor.snap,
      transformMode: baseEditor.transformMode,
      subscribeSnap: baseEditor.subscribeSnap,
      subscribeTransformMode: baseEditor.subscribeTransformMode,
      undo: baseEditor.undo,
      redo: baseEditor.redo,
      getHistoryState: baseEditor.getHistoryState,
      serialize: baseEditor.serialize,
      restore: baseEditor.restore,
      registerAsset: baseEditor.registerAsset,
      importProject: baseEditor.importProject,
      exportProject: baseEditor.exportProject,
      replaceAsset: baseEditor.replaceAsset,
      subscribeRuntime: baseEditor.subscribeRuntime,
      mountRuntime: baseEditor.mountRuntime,
      getRuntime: baseEditor.getRuntime,
      dispose: baseEditor.dispose,
      disposed: false
    };

    expect(command.type).toBe("set-material");
    expect(registerAsset.asset.kind).toBe("texture");
    expect(setEnvironment.environment.background?.source?.kind).toBe("solid");
    expect(environmentPatch.lighting?.rotation?.y).toBe(0.5);
    expect(legacyEnvironmentPatch.mode).toBe("hdr");
    expect(lightingSource.kind).toBe("hdr");
    expect(backgroundSource.kind).toBe("solid");
    expect(cubemapFace.role).toBe("positive-x");
    expect(environmentPresetResult.ok).toBe(true);
    expect(lightingPreset.ok).toBe(true);
    expect(directionalShadow.mapSize.width).toBe(1024);
    expect(shadowCapableKind).toBe("directional");
    expect(inspectorAction.command?.type).toBe("set-environment");
    expect(addLight.light.kind).toBe("ambient");
    expect(updateLight.patch.intensity).toBe(2);
    expect(removeLight.lightId).toBe("light-a");
    expect(createCameraView.view?.id).toBe(cameraViewId);
    expect(cameraNode.cameraId).toBe(cameraViewId);
    expect(authoredCameraViewInput.id).toMatch(/^camera-view-/);
    expect(authoredCameraViewInput.id).not.toBe("camera-view-1");
    expect(updateCameraView.patch.name).toBe("Detail");
    expect(deleteCameraView.viewId).toBe(cameraViewId);
    expect(setDefaultCameraView.viewId).toBe(cameraViewId);
    expect(defaultResolution.status).toBe("resolved");
    expect(batch.commands).toHaveLength(1);
    expect(selectNode.nodeId).toBe("node-a");
    expect(selectNodes.primaryNodeId).toBe("node-a");
    expect(createGroup.type).toBe("create-group");
    expect(createImportedTargets.ownerObjectId).toBe("object-a");
    expect(reimportGlb.remap.summary.newTargetCount).toBe(0);
    expect(deleteNodes.nodeIds).toEqual(["node-a"]);
    expect(groupNodes.nodeId).toBe("group-a");
    expect(ungroupNodes.nodeId).toBe("group-a");
    expect(reparentNode.parentId).toBeNull();
    expect(setNodeTransform.transform.position).toEqual([1, 2, 3]);
    expect(selectObjects.mode).toBe("clear");
    expect(deleteObjects.type).toBe("delete-objects");
    expect(duplicateObjects.type).toBe("duplicate-objects");
    expect(groupObjects.type).toBe("group-objects");
    expect(action).toBe("copy");
    expect(snap.translate).toBe(0.5);
    expect(transformMode).toBe("rotate");
    expect(interactions.camera).toBe(true);
    expect(interactions.transform).toEqual(transformControls);
    expect(pointerInput.modifiers?.ctrlKey).toBe(true);
    expect(selectionVisuals.selectedColor).toBe("#4f8cff");
    expect(viewportHelpers.floor).toBe(true);
    expect(textureSlot.assetId).toBe("texture-a");
    expect(texturePatch.map).toBeNull();
    expect(packageVersion).toBe(1);
    expect(materialState.assignments).toEqual({});
    expect(authoredProblems.acknowledged).toEqual({});
    expect(target.kind).toBe("environment");
    expect(inspectorOptions.activeLightId).toBe("light-a");
    expect(fieldKind).toBe("number");
    expect(fieldOption.value).toBe("opaque");
    expect(assetOption.kind).toBe("glb");
    expect(`${transformVector}.${transformAxis}`).toBe("position.x");
    expect(sceneNode.kind).toBe("object");
    expect(importedNode.kind).toBe("imported");
    expect(importedDescriptor.materialSlots?.[0]?.slotKey).toBe(importedSlot.slotKey);
    expect(bindingDescriptor.slotKey).toBe(importedSlot.slotKey);
    expect(materialInspectorTarget.commandTarget.kind).toBe("material-slot");
    expect(clipboardNode.originalId).toBe("object-a");
    expect(environment.lighting.source.kind).toBe("none");
    expect(environment.background.source.kind).toBe("none");
    expect(light.kind).toBe("ambient");
    expect(problem.target).toEqual({ kind: "object", objectId: "object-a" });
    expect(workspacePayload.exportable).toBe(true);
    expect(projectPayload.available).toBe(true);
    expect(workspaceKind).toBe("object-glb");
    expect(workspaceStatus).toBe("ready");
    expect(importManifest.version).toBe(1);
    expect(GLB_IMPORT_MANIFEST_METADATA_KEY).toBe("glbImportManifest");
    expect(importOptions.loader).toBe(loaderAdapter);
    expect(importResult.committed).toBe(false);
    expect(expandOptions.ownerObjectId).toBe("object-a");
    expect(expandResult.committed).toBe(true);
    expect(nodeCapOptions.hasAssetSource?.("asset-a", "object-a")).toBe(true);
    expect(importedRole).toBe("mesh");
    expect(reimportOptions.assetId).toBe("asset-a");
    expect(reimportResult.remap?.summary.exactTargetCount).toBe(0);
    expect(legacyLoaderAdapter.analyze).toBeUndefined();
    expect(typeof editorWithImport.importGlbAsset).toBe("function");
    expect(typeof editorWithImport.reimportGlbAsset).toBe("function");
    expect(typeof editorWithImport.importWorkbenchAssets).toBe("function");
    expect(readonlyMarqueeSelection?.get().status).toBe("idle");
    expect(structuralEditorWithoutViewportHelpers.viewportHelpers).toBeUndefined();
    expect(structuralEditorWithoutViewportHelpers.marqueeSelection).toBeUndefined();
    const fixedRotation: FixedRotationMotion = DEFAULT_FIXED_ROTATION_MOTION;
    const oneWayTranslation: OneWayTranslationMotion = DEFAULT_ONE_WAY_TRANSLATION_MOTION;
    const materialTransition: MaterialTransitionMotion = DEFAULT_MATERIAL_TRANSITION_MOTION;
    const scaleMotion: ScaleMotion = DEFAULT_SCALE_MOTION;
    const scaleOrigin: NodeMotionScaleOrigin = "bottom";
    const motionPlayback: NodeMotionPlayback = DEFAULT_NODE_MOTION_PLAYBACK;
    const motionTrigger: NodeMotionTrigger = { kind: "scene-load" };
    const motionEasing: NodeMotionEasing = "ease-out-elastic";
    const motionsCommand: SetNodeMotionsCommand = { type: "set-node-motions", nodeId: "node-a", motions: [fixedRotation, materialTransition, scaleMotion] };
    const previewRef: ActiveNodeMotionPreviewRef = { nodeId: "node-a", motionIndex: 0 };
    const runtimeContract: Pick<EditorRuntime, "getActiveNodeMotionPreview" | "isPresentationMode" | "setPresentationMode" | "subscribePresentationMode" | "triggerPresentationNode" | "triggerPresentationClickFromPointer"> = {};
    expect(NODE_MOTION_KINDS).toContain("fixed-rotation");
    expect(NODE_MOTION_KINDS).toContain("one-way-translation");
    expect(NODE_MOTION_KINDS).toContain("material-transition");
    expect(NODE_MOTION_KINDS).toContain("scale");
    expect(NODE_MOTION_KINDS).toContain("glb-clip");
    expect(NODE_MOTION_KINDS).toContain("explode");
    expect(NODE_MOTION_KINDS).toContain("scan-light");
    expect(NODE_MOTION_KINDS).toContain("flow-indicator");
    expect(NODE_MOTION_KINDS).toContain("uv-motion");
    expect(NODE_MOTION_KINDS).toContain("particle");
    expect(NODE_MOTION_KINDS).toContain("camera-transition");
    expect(NODE_MOTION_MATERIAL_PROPERTIES).toEqual(["color", "highlight", "opacity"]);
    expect(NODE_MOTION_SCALE_ORIGINS).toContain(scaleOrigin);
    expect(NODE_MOTION_EASINGS).toContain(motionEasing);
    expect(NODE_MOTION_EASINGS).toContain("ease-out-back");
    expect(NODE_MOTION_PLAYBACK_MODES).toContain(motionPlayback.mode);
    expect(NODE_MOTION_END_BEHAVIORS).toContain(motionPlayback.endBehavior);
    expect(NODE_MOTION_TRIGGER_KINDS).toContain(motionTrigger.kind);
    expect(fixedRotation.degrees).toBe(90);
    expect(oneWayTranslation.distance).toBe(1);
    expect(materialTransition.property).toBe("color");
    expect(scaleMotion.kind).toBe("scale");
    const uvMotion: UvMotion = { ...DEFAULT_UV_MOTION };
    const scopedUvMotion: UvMotion = { ...DEFAULT_UV_MOTION, materialSlotKey: importedSlot.slotKey };
    const textureUvMotion: UvMotion = createDefaultUvMotion("texture");
    const uvSource: NodeMotionUvSource = uvMotion.source;
    const uvPreset: NodeMotionUvPreset = uvMotion.preset;
    const uvTextureSlot: NodeMotionUvTextureSlot = resolveNodeMotionUvTextureSlot(textureUvMotion);
    const uvAxis: NodeMotionUvAxis = uvMotion.axis;
    const uvDirection: NodeMotionUvDirection = uvMotion.direction;
    const uvAction: NodeMotionUvAction = resolveNodeMotionUvAction(uvMotion);
    expect(isUvMotionPropertyChannel(getNodeMotionPropertyChannel(scopedUvMotion))).toBe(true);
    expect(doNodeMotionPropertyChannelsOverlap("uv-motion", getNodeMotionPropertyChannel(scopedUvMotion))).toBe(true);
    expect(getNodeAvailableMaterialSlots(createEmptySnapshot("scene-a"), "missing")).toEqual([]);
    expect(resolveNodeUvMaterialSlot(createEmptySnapshot("scene-a"), "missing", importedSlot.slotKey)).toBeNull();
    expect(isNodeMotionUvMaterialSlotResolvedInSnapshot(createEmptySnapshot("scene-a"), "missing", scopedUvMotion)).toBe(false);
    expect(isNodeMotionUvMaterialSlotMissing(createEmptySnapshot("scene-a"), "missing", scopedUvMotion)).toBe(true);
    expect(NODE_MOTION_UV_SOURCES).toContain(uvSource);
    expect(NODE_MOTION_UV_SOURCES).toContain("texture");
    expect(NODE_MOTION_UV_PRESETS).toContain(uvPreset);
    expect(NODE_MOTION_UV_TEXTURE_SLOTS).toContain(uvTextureSlot);
    expect(NODE_MOTION_UV_AXES).toContain(uvAxis);
    expect(NODE_MOTION_UV_DIRECTIONS).toContain(uvDirection);
    expect(NODE_MOTION_UV_ACTIONS).toContain(uvAction);
    expect(isUvMotion(uvMotion)).toBe(true);
    const flowTarget: NodeMotionFlowTargetMotion = uvMotion;
    expect(supportsNodeMotionFlowColorTarget(flowTarget)).toBe(true);
    expect(supportsNodeMotionFlowColorTarget(textureUvMotion)).toBe(false);
    expect(isNodeMotionFlowColorTargetTextureOnly(createEmptySnapshot("scene-a"), "missing", undefined)).toBe(false);
    expect(supportsNodeUvMotion(objectNode)).toBe(true);
    expect(getNodeMotionPropertyChannel(uvMotion)).toBe("uv-motion");
    expect(wrapUvMotionPhase(evaluateUvMotionPhaseDelta(0.5, 2, "forward"))).toBe(0);
    expect(supportsNodeScaleMotion(objectNode)).toBe(true);
    expect(getNodeMotionPropertyChannel(materialTransition)).toBe("material.color");
    expect(getNodeMotionPropertyChannel(scaleMotion)).toBe("scale");
    expect(getNodeMotions(undefined)).toEqual([]);
    expect(motionsCommand.motions).toHaveLength(3);
    expect(previewRef.motionIndex).toBe(0);
    expect(runtimeContract).toEqual({});
    expect(buildEnvironmentSharedAssetPreset({ id: "hdr-a", kind: "hdr" }).ok).toBe(true);
    expect(buildEnvironmentWithConservativeLightsPreset(createEmptySnapshot(), { type: "set-environment", environment: { background: { source: { kind: "none" } } } }).ok).toBe(true);
    expect(new EditorViewportHelperState({ grid: true }).get().visibility.grid).toBe(true);
    const helperState = new EditorViewportHelperState({ grid: true, floor: true });
    expect(helperState.get().settings).toEqual(DEFAULT_VIEWPORT_HELPER_SETTINGS);
    expect(DEFAULT_VIEWPORT_GRID_SETTINGS.size).toBe(20);
    expect(DEFAULT_VIEWPORT_FLOOR_SETTINGS.opacity).toBe(0.22);
    expect(VIEWPORT_HELPER_LIMITS.gridDivisions.min).toBe(1);
    expect(normalizeViewportHelperColor("#abc")).toBe("#aabbcc");
    expect(normalizeViewportHelperSettings({ grid: { size: 30 } }).grid.size).toBe(30);
    expect(buildViewportHelpersInspectorFields(helperState.get()).all).toHaveLength(9);
    expect(applyViewportHelperFieldEdit(helperState, "floor.size", "35").ok).toBe(true);
    expect(workspaceImportOptions.rasterKind).toBe("texture");
    expect(workspaceImportResult.status).toBe("succeeded");
    expect(dataSources).toEqual({ connections: {}, bindings: {} });
    expect(dataConnectionDraft.name).toBe("Plant API");
    expect(dataWorkspace.connections[0]?.credentialAvailable).toBeNull();
    expect(filteredConnections).toHaveLength(1);
    expect(draftValidation.ok).toBe(true);
    expect(createConnectionCommand.connection.id).toBe("connection-a");
    expect(updateConnectionCommand.connectionId).toBe("connection-a");
    expect(duplicateConnectionCommand.name).toBe("Plant API copy");
    expect(deleteConnectionCommand.connectionId).toBe("connection-a");
    expect(saveConnectionCommand.ok).toBe(true);
    expect(duplicateConnectionResult.ok).toBe(true);
    expect(deleteConnectionResult.ok).toBe(true);
    expect(requestBuild.ok).toBe(true);
    expect(requestBuild.ok && requestBuild.summary.url).toBe("https://api.example.test/v1/devices/pump-1");
    expect(parameterLocations).toMatchObject({ ok: true, locations: { deviceId: "path" } });
    expect(queryFormParameterDrafts).toEqual([{ name: "", type: "string", location: "auto", defaultValue: "" }]);
    expect(queryFormOverrides).toEqual({});
    expect(queryProblemKeys).toContain("dataSources.request.status.running");
    expect(queryProblemKeys).toContain("dataSources.request.type.boolean");
    expect(queryProblemValues).toEqual({ parameterName: "", status: "", credentialRef: "", detail: "Request timed out." });
    expect(editorDataService?.getState()).toMatchObject({ executorAvailable: false, configRevision: 0, run: null });
    expect(editorWithExecutorDataService?.getState()).toMatchObject({ executorAvailable: true, configRevision: 0, run: null });
    expect(typeof baseEditor.getDataService).toBe("function");
    expect(v8Snapshot.version).toBe(8);
    expect(classifyWorkbenchAssetImportFile({ name: "texture.png", source: new Uint8Array([1]) }, rasterKind)).toMatchObject({
      kind: "texture"
    });
    await expect(importWorkbenchAssets(editorWithImport, { files: [] })).resolves.toEqual([]);
    expect(baseEditor.getSnapshot()).toMatchObject({ scene: { id: expect.any(String) } });
    expect(createImportedGlbTargetDescriptors({ ownerObjectId: "object-a", manifest: createImportManifest([]) })).toEqual([]);
    expect(findImportedGlbMaterialSlot({
      ...createEmptySnapshot("scene-a"),
      assets: { "asset-a": { id: "asset-a", kind: "glb" } },
      nodes: {
        "object-a": { ...objectNode, children: ["imported-a"] },
        "imported-a": importedNode
      },
      rootNodeIds: ["object-a"],
      objects: {
        "object-a": {
          id: "object-a",
          name: "Object",
          kind: "glb",
          parentId: null,
          children: [],
          asset: { id: "asset-a", kind: "glb" },
          transform: objectNode.transform
        }
      },
      rootObjectIds: ["object-a"]
    }, "object-a", importedSlot.slotKey)?.slot.slotKey).toBe(importedSlot.slotKey);
    editorWithImport.dispose();
    editorWithExecutor.dispose();
  });

  it("exports project restore outcome classification from the package root", () => {
    const snapshot = createEmptySnapshot("scene-a");
    const problems = buildDataConfigProblems(snapshot);
    const outcome: DataRestoreOutcome = classifyDataConfigProblems(snapshot, []);
    const restoreOutcome: ProjectRestoreOutcome = { kind: "none", missingCredentialCount: 0 };

    expect(problems).toEqual([]);
    expect(outcome).toMatchObject({ kind: "none", missingCredentialCount: 0 });
    expect(DATA_CONFIG_PROBLEM_CODES).toContain("config-connection-missing");
    expect(DATA_CONFIG_PROBLEM_CODES).toContain("config-connection-endpoints-incomplete");
    expect(DATA_CONFIG_PROBLEM_CODES).toContain("config-binding-target-unresolved");
    expect(DATA_CONFIG_PROBLEM_CODES).toContain("config-motion-binding-missing");
    expect(DATA_CONFIG_PROBLEM_CODES).toContain("config-motion-source-unresolved");
    expect(DATA_DEVICE_RUNNING_STATUS_KEY).toBe("runningStatus");
    expect(isDataConfigProblemCode("config-connection-missing")).toBe(true);
    expect(isDataConfigProblemCode("config-motion-binding-missing")).toBe(true);
    expect(isDataConfigProblemCode("config-motion-source-unresolved")).toBe(true);
    expect(isDataConfigProblemCode("query-missing")).toBe(false);
    expect(restoreOutcome.kind).toBe("none");

    const mapping: DataMappingMotion = { ...DEFAULT_DATA_MAPPING_MOTION, propertyKey: "opening" };
    const mappingAssignment: NodeMotionDataMappingAssignment = { nodeId: "missing-node", motionIndex: 0, property: "rotation", axis: "y", value: 37.8 };
    const trigger: NodeMotionDataConditionTrigger = { ...DEFAULT_NODE_MOTION_DATA_TRIGGER, propertyKey: "temperature", value: 80 };
    const inspection: NodeMotionDataConfigInspection | null = inspectNodeMotionDataConfig(snapshot, "missing-node", mapping);
    const candidates: NodeMotionDataSourceCandidate[] = getNodeMotionDataSourceCandidates(snapshot);
    const boundProps: readonly NodeMotionBoundProperty[] = getNodeMotionBoundProperties(snapshot, "missing-node");
    const inspectorState: NodeMotionDataInspectorState | null = resolveNodeMotionDataInspectorState(snapshot, "missing-node", mapping);
    expect(candidates).toEqual([]);
    expect(boundProps).toEqual([]);
    expect(collectNodeMotionDataConnectionIds(snapshot)).toEqual([]);
    expect(getFlowColorRuleValueOptions({ operator: "eq", value: 1, color: "#ef4444" }, snapshot, "missing-node")).toBeNull();
    expect(inspectorState?.configStatus).toBe("binding-missing");
    expect(mappingAssignment.value).toBe(37.8);
    expect(NODE_MOTION_DATA_OPERATORS).toContain("gt");
    expect(NODE_MOTION_DATA_MAPPING_PROPERTIES).toEqual(["rotation", "position", "path-progress", "flow-speed", "flow-color"]);
    expect(DATA_CONFIG_PROBLEM_CODES).toContain("config-motion-path-missing");
    expect(DATA_CONFIG_PROBLEM_CODES).toContain("config-motion-flow-missing");
    expect(DATA_CONFIG_PROBLEM_CODES).toContain("config-motion-target-missing");
    expect(evaluateNodeMotionDataMapping(mapping, 42)).toBeCloseTo(37.8, 5);
    expect(evaluateNodeMotionDataCondition(trigger, 85)).toBe(true);
    expect(inspection?.status).toBe("binding-missing");
    expect(getNodeMotionDataProblemKey(snapshot, "missing-node", mapping)).toBe("inspector.motion.data-binding-missing");
    expect(createNodeMotionForNode("data-mapping", snapshot, "missing-node").kind).toBe("data-mapping");
  });

  it("exports shared inspector contracts without exposing runtime internals", () => {    const snapshot = createEmptySnapshot("scene-a");
    const inspector: InspectorModel = buildInspectorModel(snapshot);
    const command: InspectorCommandResult = buildSetTransformCommand(snapshot, "position.x", 1);
    const cameraView = buildCreateCameraViewInput(snapshot, { id: "view-a", name: "Hero" });
    const createCameraCommand = buildCreateCameraViewCommand(cameraView);
    const cameraSnapshot = {
      ...snapshot,
      cameras: { "view-a": createAuthoredCameraView(cameraView) },
      presentation: { defaultCameraId: null }
    };
    const cameraSection = buildCameraSection(cameraSnapshot, { activeCameraViewId: "view-a", runtimeReady: true });
    const setDefaultCameraCommand = buildSetDefaultCameraViewCommand(cameraSnapshot, "view-a");
    const materialFields = buildMaterialFieldsForTarget(snapshot, inspector.material.targets[0] ?? null, inspector.material.empty);
    const workbenchOptions: BuildWorkbenchModelOptions = { inspector };
    const workspace = buildAssetWorkspaceModel(snapshot);
    const workbench: WorkbenchModel = buildWorkbenchModel(snapshot, workbenchOptions);

    expect(inspector.environment.enabled).toBe(true);
    expect(command.ok).toBe(false);
    expect(createCameraCommand.ok ? createCameraCommand.command.type : null).toBe("create-camera-view");
    expect(cameraSection.canApply).toBe(true);
    expect(setDefaultCameraCommand.ok ? setDefaultCameraCommand.command.type : null).toBe("set-default-camera-view");
    expect(materialFields[0]?.id).toBe("color");
    expect(filterAssetWorkspaceItems(workspace.items, { query: "missing" })).toEqual([]);
    expect(sortAssetWorkspaceItems(workspace.items)).toEqual([]);
    expect(workbench.project.sceneId).toBe("scene-a");
    expect(workbench.hierarchy.empty).toBe(true);
  });

  it("exports advanced operation, clipboard, shortcut, and snap helpers", () => {
    const editor = createEditor();
    editor.dispatch({ type: "import-glb", objectId: "object-a", asset: { id: "asset-a" } });
    editor.dispatch({ type: "select-object", objectId: "object-a" });
    const operations: AdvancedEditorOperations = createAdvancedEditorOperations(editor);
    const payload: EditorClipboardPayload | null = operations.copy();
    const objectPayload: EditorObjectClipboardPayload = createClipboardPayload(editor.getSnapshot());
    const nodePayload: EditorNodeClipboardPayload = createNodeClipboardPayload(editor.getSnapshot());

    expect(payload?.kind).toBe("ek-aiot-3d-editor-objects");
    expect(payload?.kind === "ek-aiot-3d-editor-objects" ? payload.rootObjectIds : []).toEqual(["object-a"]);
    expect(objectPayload.rootObjectIds).toEqual(["object-a"]);
    expect(nodePayload.rootNodeIds).toEqual(["object-a"]);
    expect(resolveEditorShortcut({ key: "c", ctrlKey: true }).action).toBe("copy");
    expect(snapNumber(0.74, 0.5)).toBe(0.5);
  });
});

function createImportManifest(diagnostics: GlbImportDiagnostic[]): GlbImportManifest {
  return {
    version: 1,
    asset: {},
    source: {},
    counts: {
      scenes: 0,
      nodes: 0,
      meshes: 0,
      primitives: 0,
      materials: 0,
      textures: 0,
      images: 0,
      cameras: 0,
      animations: 0,
      skins: 0
    },
    extensions: {
      used: [],
      required: [],
      unsupportedRequired: []
    },
    scenes: [],
    nodes: [],
    meshes: [],
    materials: [],
    textures: [],
    images: [],
    cameras: [],
    animations: [],
    diagnostics
  };
}
