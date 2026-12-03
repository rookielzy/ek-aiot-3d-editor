import type { SceneImportedGlbNode, SceneNode, SceneObjectNode, SceneSnapshot } from "../snapshot/types";
import { isPlainRecord } from "../snapshot/json";
import type {
  DeleteNodeDeviceBindingCommand,
  SetNodeDeviceBindingCommand
} from "../commands/types";
import { hasStandardDeviceEndpoints } from "./device-realtime";
import type {
  DataBindingProblem,
  NodeDeviceBinding,
  NodeDeviceBindingInput,
  NodeDeviceBindingValidationResult
} from "./types";

export type NodeDeviceBindingCommand = SetNodeDeviceBindingCommand | DeleteNodeDeviceBindingCommand;

export type NodeDeviceBindingCommandBuildResult =
  | { ok: true; command: NodeDeviceBindingCommand }
  | { ok: false; problems: DataBindingProblem[] };

export function isBindableDeviceNode(
  node: SceneNode | null | undefined
): node is SceneObjectNode | SceneImportedGlbNode {
  return Boolean(node && (node.kind === "object" || node.kind === "imported"));
}

export function buildSaveNodeDeviceBindingCommand(
  snapshot: Pick<SceneSnapshot, "dataSources" | "nodes">,
  input: NodeDeviceBindingInput | NodeDeviceBinding
): NodeDeviceBindingCommandBuildResult {
  const validation = validateNodeDeviceBindingInput(snapshot, input);
  if (!validation.ok || !validation.value) {
    return { ok: false, problems: validation.problems };
  }
  return {
    ok: true,
    command: {
      type: "set-node-device-binding",
      binding: validation.value
    }
  };
}

export function buildDeleteNodeDeviceBindingCommand(
  snapshot: Pick<SceneSnapshot, "dataSources">,
  nodeId: string
): NodeDeviceBindingCommandBuildResult {
  const id = typeof nodeId === "string" ? nodeId.trim() : "";
  if (!id || !snapshot.dataSources.bindings[id]) {
    return {
      ok: false,
      problems: [{
        field: "binding",
        code: "binding-not-found",
        message: `Node ${id} does not have a device binding.`
      }]
    };
  }
  return {
    ok: true,
    command: {
      type: "delete-node-device-binding",
      nodeId: id
    }
  };
}

export function validateNodeDeviceBindingInput(
  snapshot: Pick<SceneSnapshot, "dataSources" | "nodes">,
  input: unknown
): NodeDeviceBindingValidationResult {
  if (!isPlainRecord(input)) {
    return {
      ok: false,
      problems: [{
        field: "binding",
        code: "binding-invalid",
        message: "A device binding must be a plain object."
      }]
    };
  }

  const problems: DataBindingProblem[] = [];

  const nodeId = typeof input.nodeId === "string" ? input.nodeId.trim() : "";
  if (!nodeId) {
    problems.push({
      field: "node",
      code: "target-not-found",
      message: "A device binding must target a model node."
    });
  } else {
    const node = snapshot.nodes[nodeId];
    if (!node) {
      problems.push({
        field: "node",
        code: "target-not-found",
        message: `Node ${nodeId} does not exist.`
      });
    } else if (!isBindableDeviceNode(node)) {
      problems.push({
        field: "node",
        code: "target-unsupported",
        targetKind: node.kind,
        message: `Node ${nodeId} is a ${node.kind} and cannot carry a device binding.`
      });
    }
  }

  const connectionId = typeof input.connectionId === "string" ? input.connectionId.trim() : "";
  const connection = connectionId ? snapshot.dataSources.connections[connectionId] ?? null : null;
  if (!connection) {
    problems.push({
      field: "connection",
      code: "connection-not-found",
      message: connectionId
        ? `Connection ${connectionId} does not exist.`
        : "Select a configured data source for this device binding."
    });
  } else if (!hasStandardDeviceEndpoints(connection)) {
    problems.push({
      field: "connection",
      code: "connection-endpoints-incomplete",
      message: `Connection ${connectionId} must configure both deviceList and deviceRealtime endpoints.`
    });
  }

  const rawDeviceId = typeof input.deviceId === "string" ? input.deviceId : "";
  const deviceId = rawDeviceId.trim();
  if (!deviceId || /[\u0000-\u001f\u007f]/.test(rawDeviceId)) {
    problems.push({
      field: "device",
      code: "device-required",
      message: "Select a device for this binding."
    });
  }

  if (problems.length > 0) {
    return { ok: false, problems };
  }

  return {
    ok: true,
    problems: [],
    value: {
      nodeId,
      connectionId,
      deviceId
    }
  };
}
