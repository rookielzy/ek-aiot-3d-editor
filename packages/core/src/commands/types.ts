import type { AuthoredCameraViewInput, AuthoredCameraViewPatch } from "../cameras/types";
import type { AssetInput } from "../assets/types";
import type { GlbImportManifest } from "../assets/import-pipeline";
import type { GlbImportRemapPlan } from "../assets/import-remap";
import type {
  EnvironmentBackgroundSource,
  EnvironmentLightingSource,
  EnvironmentMode,
  EnvironmentRotation,
  LegacySceneEnvironment,
  SceneEnvironment
} from "../environment/types";
import type { LightDefinition, LightKind } from "../lights/types";
import type { MaterialAssignmentTarget, MaterialPatch } from "../materials/types";
import type { EditorClipboardPayload } from "../clipboard/types";
import type { NodeMotion } from "../snapshot/node-motion";
import type { SceneTimeline } from "../snapshot/timeline";
import type { DataDisplaySource, DataDisplayStyle, JsonValue, NodeId, SceneSnapshot, Transform } from "../snapshot/types";
import type { DataConnectionDraft, DataConnectionId, DataConnectionInput, DataObjectBinding, DataQueryDefinition, DataQueryId, DataQueryInput } from "../data-sources/types";

export type Command =
  | BatchCommand
  | SingleCommand;

export type SingleCommand =
  | ImportGlbCommand
  | ReimportGlbCommand
  | RegisterAssetCommand
  | CreateImportedGlbTargetsCommand
  | SelectNodeCommand
  | SelectNodesCommand
  | CreateGroupCommand
  | CreateDataDisplayCommand
  | SetDataDisplayAnchorCommand
  | UpdateDataDisplayStyleCommand
  | DeleteNodesCommand
  | GroupNodesCommand
  | UngroupNodesCommand
  | ReparentNodeCommand
  | SetNodeTransformCommand
  | SetNodeMotionCommand
  | SetNodeMotionsCommand
  | SetTimelinesCommand
  | SelectObjectCommand
  | SelectObjectsCommand
  | DeleteObjectsCommand
  | PasteObjectsCommand
  | DuplicateObjectsCommand
  | GroupObjectsCommand
  | UngroupObjectsCommand
  | ReparentObjectCommand
  | SetTransformCommand
  | SetMaterialCommand
  | SetEnvironmentCommand
  | CreateCameraViewCommand
  | UpdateCameraViewCommand
  | DeleteCameraViewCommand
  | SetDefaultCameraViewCommand
  | AddLightCommand
  | UpdateLightCommand
  | RemoveLightCommand
  | CreateDataConnectionCommand
  | UpdateDataConnectionCommand
  | DuplicateDataConnectionCommand
  | DeleteDataConnectionCommand
  | CreateDataQueryCommand
  | UpdateDataQueryCommand
  | DuplicateDataQueryCommand
  | DeleteDataQueryCommand
  | SetDataObjectBindingCommand
  | DeleteDataObjectBindingCommand;

export interface ImportGlbCommand {
  type: "import-glb";
  asset: AssetInput;
  objectId?: string;
  name?: string;
  parentId?: string | null;
  transform?: Partial<Transform>;
  expandImportedTargets?: boolean;
}

export interface ReimportGlbCommand {
  type: "reimport-glb";
  ownerObjectId: string;
  assetId: string;
  manifest: GlbImportManifest;
  remap: GlbImportRemapPlan;
}

export interface CreateImportedGlbTargetsCommand {
  type: "create-imported-glb-targets";
  ownerObjectId: string;
  replaceExisting?: boolean;
  manifest?: GlbImportManifest;
}

export interface SelectObjectCommand {
  type: "select-object";
  objectId: string | null;
}

export interface SetNodeMotionCommand {
  type: "set-node-motion";
  nodeId: NodeId;
  motion: NodeMotion | null;
}

export interface SetNodeMotionsCommand {
  type: "set-node-motions";
  nodeId: NodeId;
  motions: readonly NodeMotion[];
}

export interface SetTimelinesCommand {
  type: "set-timelines";
  timelines: readonly SceneTimeline[];
}

export interface SelectNodeCommand {
  type: "select-node";
  nodeId: NodeId | null;
}

export interface SelectNodesCommand {
  type: "select-nodes";
  mode: "replace" | "add" | "remove" | "toggle" | "clear" | "all";
  nodeId?: NodeId | null;
  nodeIds?: NodeId[];
  primaryNodeId?: NodeId | null;
}

export interface CreateDataDisplayCommand {
  type: "create-data-display";
  nodeId?: NodeId;
  name: string;
  source: DataDisplaySource;
  position?: Transform["position"];
}

export interface UpdateDataDisplayStyleCommand {
  type: "update-data-display-style";
  nodeId: NodeId;
  style: Partial<DataDisplayStyle>;
}

export interface SetDataDisplayAnchorCommand {
  type: "set-data-display-anchor";
  nodeId: NodeId;
  anchorNodeId: NodeId | null;
  /** World position when detaching from a projected model. */
  worldPosition?: Transform["position"];
}

export interface CreateGroupCommand {
  type: "create-group";
  nodeId?: NodeId;
  name?: string;
  parentId?: NodeId | null;
  transform?: Partial<Transform>;
  metadata?: Record<string, JsonValue>;
  select?: boolean;
}

export interface DeleteNodesCommand {
  type: "delete-nodes";
  nodeIds?: NodeId[];
}

export interface GroupNodesCommand {
  type: "group-nodes";
  nodeIds?: NodeId[];
  primaryNodeId?: NodeId;
  nodeId?: NodeId;
  name?: string;
  parentId?: NodeId | null;
  transform?: Partial<Transform>;
  metadata?: Record<string, JsonValue>;
  preserveWorldTransform?: boolean;
}

export interface UngroupNodesCommand {
  type: "ungroup-nodes";
  nodeId?: NodeId;
  preserveWorldTransform?: boolean;
}

export interface ReparentNodeCommand {
  type: "reparent-node";
  nodeId: NodeId;
  parentId: NodeId | null;
  transform?: Transform;
  preserveWorldTransform?: boolean;
}

export interface SetNodeTransformCommand {
  type: "set-node-transform";
  nodeId: NodeId;
  transform: Partial<Transform>;
}

export interface SelectObjectsCommand {
  type: "select-objects";
  mode: "replace" | "add" | "remove" | "toggle" | "clear" | "all";
  objectId?: string | null;
  objectIds?: string[];
  primaryObjectId?: string | null;
}

export interface SetTransformCommand {
  type: "set-transform";
  objectId: string;
  transform: Partial<Transform>;
}

export interface DeleteObjectsCommand {
  type: "delete-objects";
  objectIds?: string[];
}

export interface PasteObjectsCommand {
  type: "paste-objects";
  payload: EditorClipboardPayload;
  objectIdMap?: Record<string, string>;
}

export interface DuplicateObjectsCommand {
  type: "duplicate-objects";
  objectIds?: string[];
  objectIdMap?: Record<string, string>;
}

export interface GroupObjectsCommand {
  type: "group-objects";
  objectIds?: string[];
  primaryObjectId?: string;
}

export interface UngroupObjectsCommand {
  type: "ungroup-objects";
  objectId?: string;
}

export interface ReparentObjectCommand {
  type: "reparent-object";
  objectId: string;
  parentId: string | null;
  transform?: Transform;
}

export interface RegisterAssetCommand {
  type: "register-asset";
  asset: AssetInput;
}

export interface SetMaterialCommand {
  type: "set-material";
  target: MaterialAssignmentTarget;
  material: MaterialPatch;
  materialId?: string;
  materialName?: string;
  assignmentId?: string;
}

export interface SetEnvironmentCommand {
  type: "set-environment";
  environment: SceneEnvironmentPatch | LegacySceneEnvironmentPatch;
}

export interface CreateCameraViewCommand {
  type: "create-camera-view";
  view?: AuthoredCameraViewInput;
}

export interface UpdateCameraViewCommand {
  type: "update-camera-view";
  viewId: string;
  patch: AuthoredCameraViewPatch;
}

export interface DeleteCameraViewCommand {
  type: "delete-camera-view";
  viewId: string;
}

export interface SetDefaultCameraViewCommand {
  type: "set-default-camera-view";
  viewId: string | null;
}

export interface SceneEnvironmentPatch {
  lighting?: {
    source?: EnvironmentLightingSource;
    intensity?: number;
    rotation?: Partial<EnvironmentRotation>;
  };
  background?: {
    source?: EnvironmentBackgroundSource;
    intensity?: number;
    blur?: number;
    rotation?: Partial<NonNullable<SceneEnvironment["background"]["rotation"]>>;
  };
  metadata?: SceneEnvironment["metadata"];
}

export interface LegacySceneEnvironmentPatch extends Partial<Omit<LegacySceneEnvironment, "background" | "environment">> {
  mode?: EnvironmentMode;
  background?: Partial<Omit<LegacySceneEnvironment["background"], "rotation">> & {
    rotation?: Partial<NonNullable<LegacySceneEnvironment["background"]["rotation"]>>;
  };
  environment?: Partial<Omit<LegacySceneEnvironment["environment"], "rotation">> & {
      rotation?: Partial<LegacySceneEnvironment["environment"]["rotation"]>;
  };
}

export interface AddLightCommand {
  type: "add-light";
  light: { kind: LightKind; id?: string; name?: string } & Partial<LightDefinition>;
}

export interface UpdateLightCommand {
  type: "update-light";
  lightId: string;
  patch: Partial<LightDefinition>;
}

export interface RemoveLightCommand {
  type: "remove-light";
  lightId: string;
}

export interface CreateDataConnectionCommand {
  type: "create-data-connection";
  connection: DataConnectionInput;
}

export interface UpdateDataConnectionCommand {
  type: "update-data-connection";
  connectionId: DataConnectionId;
  connection: DataConnectionDraft;
}

export interface DuplicateDataConnectionCommand {
  type: "duplicate-data-connection";
  connectionId: DataConnectionId;
  id?: DataConnectionId;
  name?: string;
}

export interface DeleteDataConnectionCommand {
  type: "delete-data-connection";
  connectionId: DataConnectionId;
}

export interface CreateDataQueryCommand {
  type: "create-data-query";
  query: DataQueryInput;
}

export interface UpdateDataQueryCommand {
  type: "update-data-query";
  queryId: DataQueryId;
  query: DataQueryDefinition;
}

export interface DuplicateDataQueryCommand {
  type: "duplicate-data-query";
  queryId: DataQueryId;
  id?: DataQueryId;
  name?: string;
}

export interface DeleteDataQueryCommand {
  type: "delete-data-query";
  queryId: DataQueryId;
}

export interface SetDataObjectBindingCommand {
  type: "set-data-object-binding";
  binding: DataObjectBinding;
}

export interface DeleteDataObjectBindingCommand {
  type: "delete-data-object-binding";
  objectNodeId: NodeId;
}

export interface BatchCommand {
  type: "batch";
  label?: string;
  commands: Command[];
}

export type UndoableCommand = Command;

export interface CommandResult {
  ok: boolean;
  snapshot: SceneSnapshot;
  error?: string;
}

export interface AppliedCommand {
  command: Command;
  before: SceneSnapshot;
  after: SceneSnapshot;
}
