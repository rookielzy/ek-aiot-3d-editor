import type { DataObjectRuntimeState } from "./object-data";
import type { DataObjectBinding, DataParameterValue } from "./types";

export type UsableDataFieldInactiveReason =
  | "disabled"
  | "loading"
  | "missing-device"
  | "empty"
  | "error"
  | "stale"
  | "quality"
  | "no-value";

export type UsableDataFieldResult =
  | { ok: true; value: DataParameterValue }
  | { ok: false; reason: UsableDataFieldInactiveReason };

/**
 * Resolves a mapped field from live object data only when the binding is
 * enabled and the reading is fresh, healthy, and has acceptable source quality.
 */
export function readUsableObjectDataField(
  binding: Pick<DataObjectBinding, "enabled"> | null | undefined,
  runtime: DataObjectRuntimeState | null | undefined,
  propertyKey: string
): UsableDataFieldResult {
  if (!binding || !binding.enabled) {
    return { ok: false, reason: "disabled" };
  }
  if (!runtime) {
    return { ok: false, reason: "loading" };
  }
  if (runtime.status === "missing-device") {
    return { ok: false, reason: "missing-device" };
  }
  if (runtime.status === "empty") {
    return { ok: false, reason: "empty" };
  }
  if (runtime.status === "error") {
    return { ok: false, reason: "error" };
  }
  if (runtime.status !== "ready" && runtime.status !== "partial") {
    return { ok: false, reason: "loading" };
  }
  // Fresh values can remain readable despite an invalid configured sample time.
  if (runtime.observedAtProblem) {
    return { ok: false, reason: "error" };
  }
  if (!runtime.freshness.fresh) {
    return { ok: false, reason: "stale" };
  }
  if (runtime.sourceQuality === "bad" || runtime.sourceQuality === "uncertain") {
    return { ok: false, reason: "quality" };
  }
  const field = runtime.fields.find((candidate) => candidate.key === propertyKey);
  if (!field || field.status !== "ok" || field.value === null) {
    return { ok: false, reason: "no-value" };
  }
  return { ok: true, value: field.value };
}
