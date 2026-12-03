import { validateNodeDeviceBindingInput } from "../data-sources/bindings";
import type { SceneSnapshot } from "../snapshot/types";
import type {
  DeleteNodeDeviceBindingCommand,
  SetNodeDeviceBindingCommand
} from "./types";

export function applySetNodeDeviceBinding(
  snapshot: SceneSnapshot,
  command: SetNodeDeviceBindingCommand
): SceneSnapshot {
  const validation = validateNodeDeviceBindingInput(snapshot, command.binding);
  if (!validation.ok || !validation.value) {
    throw new Error(validation.problems.map((problem) => `${problem.code}: ${problem.message}`).join("\n"));
  }
  const binding = validation.value;
  return {
    ...snapshot,
    dataSources: {
      ...snapshot.dataSources,
      bindings: {
        ...snapshot.dataSources.bindings,
        [binding.nodeId]: binding
      }
    }
  };
}

export function applyDeleteNodeDeviceBinding(
  snapshot: SceneSnapshot,
  command: DeleteNodeDeviceBindingCommand
): SceneSnapshot {
  const nodeId = typeof command.nodeId === "string" ? command.nodeId.trim() : "";
  if (!nodeId || !snapshot.dataSources.bindings[nodeId]) {
    throw new Error(`binding-not-found: Node ${nodeId} does not have a device binding.`);
  }
  const bindings = { ...snapshot.dataSources.bindings };
  delete bindings[nodeId];
  return {
    ...snapshot,
    dataSources: {
      ...snapshot.dataSources,
      bindings
    }
  };
}
