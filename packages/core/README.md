# @ek-aiot/3d-editor-core

Core owns the editor contract: scene snapshots, commands, history, asset references, runtime projection, serialization, restore, and disposal.

This package is experimental `0.x`. It is suitable for validating the current snapshot-first contract, but it does not promise 1.0 API stability, Le5le-style low-code features, cloud asset libraries, marketplace behavior, continuous data scheduling or data-driven appearance, or hosted runtime publishing. Release process details live in the repository release guide.

Use `createEditor()` to create a framework-neutral editor, dispatch commands, subscribe to snapshots, mount a runtime into a DOM container, and serialize or restore state.

## Snapshot Contract

Snapshots are portable JSON-compatible records. The current v11 schema stores a canonical `SceneNode` / `NodeId` graph (including GLB objects, imported GLB targets, groups, lights, cameras, and `data-display` billboard cards), authored node motions and timelines, authored camera views, source-based environment lighting/background state, and a `dataSources` domain containing `{ connections, bindings }`. Each connection stores HTTP/HTTPS service settings and standard `deviceEndpoints` (`deviceList` and `deviceRealtime`); each device binding stores only the pure association `{ nodeId, connectionId, deviceId }` for a top-level GLB object or GLB internal child node, never device names, field metadata, live responses, or credentials. Snapshots from versions 1 through 10 restore through the migration path (v1–v8 initialize empty `dataSources`; v9–v10 preserve configured `connections` including `deviceEndpoints` while dropping retired legacy queries and legacy bindings).

Runtime values are never saved. Hosts may register GLB, texture, HDR, or image assets with runtime `source` values, but snapshots only keep stable asset references.

When mounted, the core runtime projects the node graph, GLB payloads, scene lighting/background/skybox source intent, and durable light definitions into Three.js. Texture, image, HDR, and cubemap face assets are resolved through the same `AssetResolverBridge` boundary as GLB assets. With the default Three.js `WebGLRenderer`, HDR/equirectangular/cubemap environment lighting is converted to runtime-only PMREM output; custom `RendererLike` test renderers use the raw resolved texture unless they are backed by a real Three.js WebGL renderer. Stale textures, cubemaps, render targets, projected groups, light objects, and light target objects are disposed through the runtime lifecycle.

## Project Packages

Use `editor.serialize()` when you only need the JSON scene snapshot. Use `editor.exportProject()` when the user needs a portable local project file that includes the snapshot plus available binary asset payloads.

The experimental `.ek3d` project package is a ZIP container with:

- `project.json`: versioned package manifest, completeness flag, and asset records
- `scene.json`: the normal serialized `SceneSnapshot`
- `assets/*`: GLB, texture, HDR, or image payload bytes referenced by asset ID

Import validates archive shape, entry paths, manifest records, scene snapshot, payload references, and size limits before replacing editor state. Old scene snapshots are migrated to the current v11 schema during import; version 1 through 8 scenes keep their content and restore with an empty `dataSources` domain, and version 9 through 10 scenes preserve configured `connections` (including `deviceEndpoints`) while dropping retired legacy queries and bindings. Export fails by default when a referenced payload is unavailable; callers can opt into `partial: true`, which marks the manifest as partial and reports structured package problems. The package manifest remains version 1 because the package layout is unchanged.

`importProject()` returns `outcome` so a host can tell why a restore needs attention:

- `package-error` — the bytes, manifest, or scene are unusable.
- `config-error` — the scene parsed but durable data references do not resolve (missing connection or invalid binding target), reported as `project-data-config-invalid` and repairable in the editor rather than treated as a corrupt archive. Connections with incomplete `deviceList`/`deviceRealtime` endpoints likewise open non-fatally with config diagnostics.
- `reconnect` — the configuration is valid but `missingCredentialCount` connections lack a host credential. The project still opens and stays editable while host capabilities are restored.
- `none` — the configuration is valid and every credential is available.

Restoring resets active device-realtime channels and cancels in-flight requests first, so a late response from an abandoned run cannot write into the new scene. Without an active consumer (such as a `data-display` card, presentation-mode data-driven node motion, or explicit host subscription) and valid host capabilities, restore does not send network requests. Export never includes live responses, device display names, field metadata, test parameters, secrets, or runtime resources, and it does not fail because a service is temporarily unreachable.

`editor.replaceAsset({ assetId, source })` replaces the transient payload for an existing asset ID. Scene objects, materials, environment sources, cubemap faces, and authored problem state keep their durable references. Mounted runtimes retry projection through the project-aware resolver; successful recovery removes derived runtime problems without writing resolver output, `File`, `Blob`, object URLs, loaded textures, cubemaps, or PMREM output into the snapshot.

## Commands

All durable edits enter through commands so undo/redo remains framework-neutral:

- `import-glb`, `select-node`, `select-nodes`, `create-group`, `delete-nodes`, `group-nodes`, `ungroup-nodes`, `reparent-node`, and `set-node-transform` own node-native hierarchy and target semantics.
- `select-object`, `select-objects`, `set-transform`, `delete-objects`, `duplicate-objects`, `group-objects`, `ungroup-objects`, and `reparent-object` preserve object-only compatibility by resolving object payload IDs to object nodes.
- `batch` records composite operations as one undoable history entry.
- `register-asset` records stable GLB, texture, HDR, or image asset references.
- `paste-objects` accepts legacy v1 object and v2 node clipboard payloads, plus current v2 object and v3 node payloads that may carry durable data-source configuration.
- `set-material` stores a small `MeshStandardMaterial` override subset with texture-slot references.
- `set-environment` stores source-based lighting/background/skybox intent without PMREM or loaded textures. Legacy v6-style `mode` patches are normalized for compatibility.
- `add-light`, `update-light`, and `remove-light` store durable light authoring data and keep light nodes synchronized with light payloads.
- `create-data-connection`, `update-data-connection`, `duplicate-data-connection`, and `delete-data-connection` store HTTP/HTTPS connection configuration and standard `deviceEndpoints` (`deviceList` and `deviceRealtime`, built via `buildSaveDataDeviceEndpointCommand()`) under the v11 `dataSources` domain. None, bearer, and API-key authentication store only a host credential reference (plus the non-secret API-key header name); credentials stay in runtime. Auth-reserved header names cannot be used by public headers. Deleting a connection referenced by any device binding or `data-display` card is rejected.
- `set-node-device-binding` and `delete-node-device-binding` (built via `buildSaveNodeDeviceBindingCommand()` / `buildDeleteNodeDeviceBindingCommand()`) store one pure `{ nodeId, connectionId, deviceId }` binding per bindable model node — both top-level GLB `object` nodes and GLB internal `imported` child nodes — while rejecting groups, lights, cameras, and `data-display` nodes. Multiple nodes may share the same device; deleting a node cascades and removes bindings on the node and its deleted imported descendants, restoring them on undo.

`editor.getDataService()` runs standard `deviceList` / `deviceRealtime` endpoint tests and owns unified per-connection `deviceRealtime` scheduling without a viewport. Pass `createEditor({ executor, credentials, maxResponseBytes })` or call `editor.getDataService().setHostCapabilities(...)` to supply host-owned network execution and credentials; core freezes every `DataRequestDescriptor`, never calls global `fetch`, never writes responses or credentials into snapshots/history, aborts on cancel or config change, and validates standard device JSON contracts.

For live telemetry, `editor.getDataService()` deduplicates and shares a single `deviceRealtime` channel per data source across all active consumers — `data-display` billboard cards, presentation-mode data-driven node motions, and host subscribers. `GET` endpoints poll every 5 seconds after completion; confirmed read-only `POST` endpoints run on demand and on explicit `refreshDeviceRealtime()`. Core manages the 4-channel concurrency queue, request timeouts, 401/403 authentication pauses, exponential backoff retries, and generation invalidation. Core exports pure binding lookup helpers (`getNodeDeviceBinding()`, `listNodeDeviceBindings()`, `findBoundNodeIdsByDevice()`, `hasStandardDeviceEndpoints()`) alongside unified realtime APIs (`getDeviceRealtimeState()`, `subscribeDeviceRealtime()`, `refreshDeviceRealtime()`, `getDeviceRealtime()`, `subscribeDeviceRealtimeDevice()`, `getNodeDeviceRealtime()`, `subscribeNodeDeviceRealtime()`) so hosts can build custom detail views, alerts, or business integrations outside the editor.

`editor.operations` exposes core-backed helpers for copy, paste, duplicate, delete, group, ungroup, select all, and clear selection. Default calls operate on node selection; calls with explicit object IDs keep object-only compatibility. Clipboard payloads are transient JSON editor data carrying durable `dataSources` fragments (`{ connections, bindings }`, including bindings on top-level objects and GLB internal child nodes plus their referenced connections with `credentialRef` only, never secrets). Cross-editor paste reuses structurally identical connections (including `deviceEndpoints`), clones conflicting IDs with unique names, and remaps all top-level and internal child binding keys onto the pasted node IDs. Clipboard data does not contain browser clipboard state, files, blobs, object URLs, loaded Three.js objects, resolver output, project payload bytes, request drafts, responses, test values, executors, or secrets.

## Inspector Helpers

Core exports a framework-neutral inspector contract through `buildInspectorModel()` and command builders for transform, material, environment, and light fields. The model is pure JSON-compatible data derived from a snapshot plus optional runtime problems. Framework packages render it and dispatch the returned commands; they do not mutate snapshots, Three.js objects, or runtime resources directly.

The inspector helpers cover selected node transforms when available, selected object node `MeshStandardMaterial` overrides, ordered node selection metadata, texture-slot asset references, scene lighting/background/skybox source fields, selected light node editing, light list/add/update/remove behavior, and runtime/authored problem display metadata.

Framework workbench shells are composition adapters over this core contract. They may arrange the viewport, inspector, runtime problem display, and framework-native extension regions, but durable behavior remains in core commands, snapshots, serialization, restore, and runtime projection.

## Problems

Resolver, runtime, and project package diagnostics use a structured problem contract with severity, source, target, asset references, recoverability, and display metadata. Runtime problems are observable through `EditorRuntime.subscribeProblems()` and can be shown by inspector panels. Snapshot validation and command failures currently return controlled string errors. Derived resolver/runtime problems are not written into snapshots unless a future explicit recovery command does so.

## Deferred Runtime and UX Work

GLB internal hierarchy editing, per-submesh material slot discovery, shadow controls, advanced light helper gizmos, cloud asset libraries, marketplace metadata, durable upload queues, continuous data preview scheduling and data-driven object appearance, Agent command proposal runtime, hosted publishing, and advanced decoder configuration remain follow-up work.
