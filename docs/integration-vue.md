# 集成指南：Vue

`@ek-aiot/3d-editor-vue` 是 `@ek-aiot/3d-editor-core` 的 Vue 适配层。默认路径是安装包、导入 CSS、渲染 `EditorWorkbench`，它会直接给出完整专业 editor shell：窄导航与左侧 Scene/Assets/Project 工作区、中心 3D viewport 和浮动工具组、右侧 Object/Environment/Scene inspector，以及底部状态摘要和可展开问题抽屉。

## 安装

```bash
pnpm add @ek-aiot/3d-editor-core @ek-aiot/3d-editor-vue three vue
```

Vue 是 peer dependency。

## 样式

包产物包含 `dist/index.css`，package manifest 的 `style` 字段会指向该文件。推荐从公开 CSS 子路径显式导入样式：

```ts
import "@ek-aiot/3d-editor-vue/styles.css";
```

默认 workbench 和 inspector 使用 package-owned `ek-` class 与语义化 `--ek-workbench-*` CSS variables。宿主可以覆盖 surfaces、text、border、accent、focus、spacing、radius、control height 和 status tone 变量来做品牌适配，但不需要接入外部 Vue design system。默认 command bar 图标来自 Vue 包内部 `WorkbenchIcon` layer，并由包内依赖 `@phosphor-icons/vue` 渲染；宿主不需要安装、导入或传入 icon 组件，public props、slots context 和类型定义也不会暴露第三方 icon 类型。

## Workbench 用法

```vue
<template>
  <EditorWorkbench :editor="editor" :resolver="resolver" :loader="loader" />
</template>

<script setup lang="ts">
import { AssetResolverBridge, ThreeGltfLoaderAdapter } from "@ek-aiot/3d-editor-core";
import { EditorWorkbench, useEditor } from "@ek-aiot/3d-editor-vue";
import "@ek-aiot/3d-editor-vue/styles.css";

const { editor } = useEditor();
const resolver = new AssetResolverBridge((asset) =>
  asset.kind === "glb" ? { uri: `/assets/${asset.id}.glb` } : null
);
const loader = new ThreeGltfLoaderAdapter({
  decoders: {
    // Host 提供 ready decoder 实例或 factory；core 不硬编码 decoder URL。
    // draco: () => dracoLoader,
    // ktx2: () => ktx2Loader,
    // meshopt: () => MeshoptDecoder
  }
});

if (!editor.getSnapshot().objects.box) {
  editor.dispatch({
    type: "import-glb",
    objectId: "box",
    asset: { id: "simple-box", kind: "glb", label: "Simple box" }
  });
  editor.dispatch({ type: "select-object", objectId: "box" });
}
</script>
```

不传 `toolbar`、`leftPanel`、`rightPanel` 或 `status` slot 时，Workbench 会使用 package-owned 默认 UI。Open、完整/部分导出和语言切换位于 Project menu；undo/redo、transform、snap 和 marquee 直接位于视口上方，helpers、camera 与 node operations 使用相邻工具组。默认 viewport 开启 pointer picking，并保留左键拖拽给相机旋转。右侧 inspector 通过 Object、Environment、Scene 分组承载 selection、材质、环境、灯光和 camera views。左侧导航切换 Scene、Assets、Project，再次激活当前项会收放左栏；左右栏均可鼠标或键盘调宽。底部只显示摘要，Problem details 打开含 severity/source/恢复动作的抽屉，关闭抽屉不清除问题。

## 数据服务与执行器

core 的数据服务与 viewport 无关。宿主把 `DataRequestExecutor` 传给 `useEditor({ executor })` 或 `EditorWorkbench` 的 `executor` prop 后，可通过 `editor.getDataService()` 测试标准设备接口草稿、取消请求、按数据源统一订阅 `deviceRealtime` 实时读数并读取绑定节点状态：

```ts
import type { DataRequestExecutor } from "@ek-aiot/3d-editor-core";

const executor: DataRequestExecutor = async (request) => {
  const response = await fetch(request.url, {
    method: request.method,
    headers: request.headers,
    body: request.body === null ? undefined : JSON.stringify(request.body),
    signal: request.signal
  });
  return {
    status: response.status,
    contentType: response.headers.get("content-type"),
    body: await response.text()
  };
};

const { editor } = useEditor({ executor, maxResponseBytes: 512 * 1024 });
```

请求描述是冻结的，只携带方法、只读确认、非秘密连接头、typed JSON body、认证类型与 `credentialRef`；认证秘密由宿主执行器在发送时解析，Bearer/API key 均由宿主注入对应头。`deviceList` 与 `deviceRealtime` 均支持 `GET` 或已确认只读的 `POST`；`maxResponseBytes` 设置响应硬上限（默认 1 MiB），超过时整次执行失败；`useEditor` 与 `useWorkbench` 都把它传给 core。原始响应正文、设备显示名与属性元数据、耗时、generation、取消和诊断只留在当前会话，不写入 Snapshot、history 或项目包。

Vue Workbench 提供与 React 等价的数据工作区：左侧 `数据` 视图中的 **数据源** 列表、连接表单和标准 `deviceList` / `deviceRealtime` 接口配置测试弹窗（`DataSourcesPanel.vue`、`DataQueryTester.vue`），以及 Object inspector 中的轻量 **设备绑定** 面板（`DataBindingInspector.vue`，同时支持 GLB 顶层对象与内部子节点，提供可搜索的虚拟化设备列表、即刻生效且可撤销的绑定/解除以及离线容错提示）。两者都只调用 core 公开的 `editor.getDataService()`，不复制请求构造、标准响应校验或实时轮询逻辑；宿主是否可用由 `executor` 与 `credentials` 决定，配置在宿主通过 `setHostCapabilities()` 补齐能力后原地生效，无需重开项目。

**设备绑定** 完全属于 v11 core contract：`snapshot.dataSources` 仅包含 `{ connections, bindings }`，每条绑定仅保存 `{ nodeId, connectionId, deviceId }`；同一数据源下的 **数据展示卡片**、**展示模式** 中的 **节点动效** 以及宿主订阅方共同消费 `editor.getDataService()` 的统一 `deviceRealtime` 通道并共享单次实时请求。Vue 侧不包含旧查询编辑器、悬浮详情卡、顶部数据预览条或内置状态着色；宿主应用可通过 `getNodeDeviceBinding()`、`listNodeDeviceBindings()`、`findBoundNodeIdsByDevice()` 与 `getNodeDeviceRealtime()` / `subscribeNodeDeviceRealtime()` / `subscribeDeviceRealtime()` 自由扩展业务详情与告警展示。

宿主扩展区域为 `toolbar`、`leftPanel`、兼容 `sidePanel`、`viewportOverlay`、`rightPanel` 和 `status`。`leftPanel` 优先于 `sidePanel`；`show-default-toolbar="false"` 同时隐藏默认顶部及视口工具，但不隐藏宿主 `toolbar` slot。切换 locale、导航或抽屉只改变 session UI，不替换 editor/runtime、selection、history 或 canvas。

## 双语 Workbench UI

默认 Workbench UI 内置 `en` 和 `zh-CN` 字典，默认语言是 English，不需要 Vue I18n、FormatJS 或其他第三方 i18n runtime。宿主继续从 package root 和公开 CSS 子路径导入：

```ts
import {
  EditorWorkbench,
  type WorkbenchLocale,
  type WorkbenchTranslate
} from "@ek-aiot/3d-editor-vue";
import "@ek-aiot/3d-editor-vue/styles.css";
```

宿主拥有语言设置时，把 locale 放在 Vue ref、Pinia 或其他宿主 store 中：

```vue
<template>
  <EditorWorkbench
    v-model:locale="locale"
    :show-locale-switcher="false"
    :locale-switcher-disabled="isSaving"
    :translate="translate"
    @update:locale="onLocaleChange"
  >
    <template #status="context">
      <span>{{ context.i18n.t(statusMessage) }}</span>
    </template>
  </EditorWorkbench>
</template>

<script setup lang="ts">
import { ref } from "vue";
import type { WorkbenchLocale, WorkbenchTranslate } from "@ek-aiot/3d-editor-vue";

const locale = ref<WorkbenchLocale>("zh-CN");
const isSaving = false;
const statusMessage = { key: "host.status.saved", fallback: "Saved" } as const;
const translate: WorkbenchTranslate = (descriptor, activeLocale) =>
  descriptor.key === "host.status.saved" && activeLocale === "zh-CN"
    ? "已保存"
    : undefined;

function onLocaleChange(nextLocale: WorkbenchLocale) {
  locale.value = nextLocale;
}
</script>
```

不需要宿主控制时，可以用 `default-locale="zh-CN"` 让 Workbench 自己维护初始语言。`:show-locale-switcher="false"` 会隐藏内置切换器，`:locale-switcher-disabled="isSaving"` 会保留切换器但禁止交互。

`locale`、switch visibility、disabled 状态、dictionary、translated copy 和 translate callback 都是 Vue/host session UI state。不要写入 `SceneSnapshot`、`.ek3d`、command history、asset records 或 runtime metadata。文件名、asset label、object name、project metadata 是 authored values；它们作为插值显示，不默认翻译。

## Primitive 组件

如果不使用 `EditorWorkbench`，可以直接组合：

```vue
<template>
  <EditorViewport :editor="editor" />
  <InspectorPanel :editor="editor" :snapshot="snapshot" />
</template>

<script setup lang="ts">
import { EditorViewport, InspectorPanel, useEditor } from "@ek-aiot/3d-editor-vue";

const { editor, snapshot } = useEditor();
</script>
```

## Workbench slots

Vue workbench 支持 scoped slots：

- `toolbar`
- `leftPanel`
- `sidePanel`（兼容旧名称，推荐新代码使用 `leftPanel`）
- `viewportOverlay`
- `rightPanel`
- `status`

每个 slot 接收同一个上下文：

```ts
interface WorkbenchContext {
  editor: EditorWithGlbImport;
  snapshot: SceneSnapshot;
  inspector: InspectorModel;
  runtimeProblems: Problem[];
  runtime: EditorRuntime | null;
  runtimeReady: boolean;
  activeLightId: string | null;
  activeLightNodeId: string | null;
  activeCameraViewId: string | null;
  selectedCameraViewId: string | null;
  selection: { cameraViewId: string | null };
  operations: AdvancedEditorOperations;
  historyState: HistoryState;
  selectionCount: number;
  selectedNodeId: string | null;
  selectedNodeIds: string[];
  selectedNodeKind: InspectorModel["selection"]["nodeKind"];
  selectedObjectId: string | null;
  selectedObjectIds: string[];
  selectedLightId: string | null;
  snap: SnapSettings;
  viewportHelperState: ViewportHelperStateSnapshot;
  transformMode: TransformMode;
  setActiveLightId(value: string | null): void;
  setActiveCameraViewId(value: string | null): void;
  setTransformMode(mode: TransformMode): void;
  toggleSnap(channel: SnapChannel, increment?: number): SnapSettings;
  toggleViewportHelper(key: ViewportHelperKey): ViewportHelperStateSnapshot;
  runAction(action: EditorAction): EditorActionResult;
  resetCamera(): void;
  frameSelected(options?: RuntimeCameraFrameOptions): boolean;
  frameAll(options?: RuntimeCameraFrameOptions): boolean;
  captureCameraView(input?: Pick<AuthoredCameraViewInput, "id" | "name" | "metadata">): AuthoredCameraViewInput | null;
  applyCameraView(view: AuthoredCameraView): boolean;
  refreshProblems(): void;
  dispatch(command: Command): CommandResult;
  importProject(packageBytes: Uint8Array, options?: ProjectImportOptions): ProjectImportResult;
  exportProject(options?: ProjectExportOptions): ProjectExportResult;
  importAssetFiles(options: WorkbenchAssetImportOptions): Promise<WorkbenchAssetImportResult[]>;
  replaceAsset(input: ReplaceAssetInput): Promise<ReplaceAssetResult>;
  assets: {
    importFiles(options: WorkbenchAssetImportOptions): Promise<WorkbenchAssetImportResult[]>;
    replaceAsset(input: ReplaceAssetInput): Promise<ReplaceAssetResult>;
    reimportGlbAsset(input: ReimportGlbAssetOptions): Promise<ReimportGlbAssetResult>;
  };
  viewportHelpers: {
    state: ViewportHelperStateSnapshot;
    toggle(key: ViewportHelperKey): ViewportHelperStateSnapshot;
  };
}
```

`activeCameraViewId` 是 inspector 当前编辑的 authored camera view；`selectedCameraViewId` / `selection.cameraViewId` 只在 hierarchy selection 指向 camera node 时有值。

`viewportHelperState` 和 marquee overlay state 都是 session-only projection。Grid/floor/axes visibility、hover target、bounds toggle、snap guide feedback、drag rectangle 和 candidate IDs 不会写入 `SceneSnapshot` 或 `.ek3d`，也不会产生 undo history。Workbench 完成 marquee 时只把最终 ordered node IDs 通过 core `select-nodes` 命令写入 durable selection。

Authored camera views 位于 `snapshot.cameras`，默认展示入口是 `snapshot.presentation.defaultCameraId`。默认 Workbench 的 Capture view 会把当前 runtime camera 转换成 plain JSON data 后 dispatch `create-camera-view`；Apply view 只调用 runtime apply helper，不会改变 Snapshot。自定义 Vue toolbar/inspector 应复用 context 中的 `activeCameraViewId`、`setActiveCameraViewId()`、`captureCameraView()`、`applyCameraView()` 或 core 的 `resolveDefaultPresentationView()`，不要保存 Three.js `Camera`、`OrbitControls` 或 controls target object。

资产面板应优先读取 `workbench.model.assets.workspace`。该 workspace 已经合并 Snapshot asset registry、对象/材质/环境引用位置、项目包 payload 摘要、GLB import manifest diagnostics、GLB reimport remap problem 和资产问题，并提供 core 统一的搜索/过滤/排序 helper。`replaceAsset()` 这类 payload-only 更新不会改变 Snapshot，但 Vue composable 会订阅 core asset workspace 版本并重新计算 model；宿主不需要也不应该读取 transient project store、`Blob` 或 object URL。

默认 Vue material inspector 已支持 object-level broad override 和 imported material-slot target。`MaterialInspectorSection.targets` 由 core 统一派生，Vue 只渲染 target radio group、显示 unresolved/disabled 状态，并把 active target 传回 core `buildSetMaterialCommand()`。Active target、字段草稿和 controlled warning 都是组件本地 UI state，不进入 `SceneSnapshot` 或 `.ek3d`。自定义 Vue inspector 也应优先使用同一 core inspector model，而不是自行扫描 `materialSlots` 后拼 command target。

默认左栏的资产区支持多文件选择、拖放和 registered GLB reimport。`.glb` 导入会通过 `context.assets.importFiles()` 调用 core 的 decoder-aware GLB import bridge，并使用传给 `EditorWorkbench` 的同一个 `loader` prop；已注册的 GLB row 会通过 `context.assets.reimportGlbAsset()` 调用 core reimport lifecycle。`.hdr` 会注册为 HDR asset；PNG/JPG/WebP/SVG 等 raster 文件需要用户在 UI 中显式选择 `texture` 或 `image` intent。导入队列、drag hover、file input value 和失败提示是 Vue transient state，不进入 `SceneSnapshot` 或 `.ek3d` JSON。

自定义 `leftPanel` slot 也可以调用同一个 core-owned 入口：

```ts
await context.assets.importFiles({
  rasterKind: "texture",
  files: [
    { name: file.name, mimeType: file.type, source: file }
  ]
});
```

该调用返回每个文件的 label、kind、status、asset ID/object ID、manifest 和可显示 diagnostics；返回值本身不包含 `File`、`Blob`、object URL、Three.js scene 或 decoder 对象。

## Decoder-aware GLB

真实用户 GLB 可能依赖 Draco、KTX2/Basis 或 Meshopt。Vue 适配层只把 `loader` prop 作为 raw core runtime option 传入，不解释 decoder 语义，也不会把 adapter 放进深层 reactive state。宿主应在应用层创建 `ThreeGltfLoaderAdapter`，并提供已经配置好的 decoder 实例、异步 factory 或完整 `loaderFactory`。

`editor.importGlbAsset()` 可以在提交 `import-glb` 命令前执行异步分析。成功结果会把 JSON-compatible `glbImportManifest` 写入 asset metadata；失败结果返回结构化 diagnostics，不会默认注册 asset/object。`editor.reimportGlbAsset()` 对现有 GLB asset 执行同样的异步分析，并返回 remap summary；`commit: false` 可用于预览，提交成功后 core 会在同一 lifecycle 内替换 payload、提交 `reimport-glb`、刷新 runtime/workspace。Manifest 可以被资产 workspace 读取，用来显示 `importStatus` 和 import diagnostics。不要持久化 `GLTFLoader`、parser、`Object3D`、`Texture`、`File`、`Blob`、object URL、resolver 输出或 decoder 对象。

## 本地 proof-loop demo

本仓库的 Vue demo 可通过以下命令启动：

```bash
pnpm --filter @ek-aiot/vue-proof-loop dev
pnpm --filter @ek-aiot/vue-proof-loop build
```

示例首屏就是可操作 workbench，不是 landing page。demo 宿主与 React 使用同一个共享 bootstrap，以本地 CC0 Toy Car、可编辑且可导出的 studio HDR、两盏场景灯和 authored default camera 初始化展示场景；完整 `.ek3d` 会携带 GLB/HDR payload，并可由 Vue 或 React 新宿主恢复相同照明与构图。初始化只存在于 demo，共享 bootstrap 位于 `examples/showcase`；包级 `useEditor()` 和未传 editor 的 `EditorWorkbench` 仍为空。来源、修改和许可证见 `examples/vue-proof-loop/public/SHOWCASE-LICENSES.md`，操作与启动说明见 `examples/vue-proof-loop/README.md`。

默认 UI 可以完成 starter flow：从空场景导入 GLB、选择 hierarchy row、viewport picking 或打开 `Marquee` 后使用 marquee selection，capture/edit/default/apply authored camera view，编辑 Transform/Material inspector、在 expanded GLB 上选择 broad object 或 material slot target、切换 helper/snap/transform、undo/redo、duplicate、搜索/过滤资产、export partial package、通过 Open 重新载入 `.ek3d`、从左栏恢复缺失资产，以及对 registered GLB 执行 reimport。缺失资产恢复使用同一个稳定 asset ID 调用 `replaceAsset()`，替换 payload 后 runtime 重新投影并清除派生 runtime problem；GLB reimport 使用 `context.assets.reimportGlbAsset()`，提交 replacement manifest 和 target remap，并在按钮反馈中显示 exact/remapped/new/unresolved summary。

数据侧同样有跨框架证据：`packages/vue/test/workbench-cross-framework.test.ts` 与 React 的同名用例互为镜像，验证 Vue 宿主能打开别处导出的 v11 项目、报告需要重新连接、保持顶层对象与内部子节点绑定及跨编辑器剪贴板复制粘贴无损往返、宽容处理缺失或未配齐接口的数据源告警，并在宿主补齐 `executor`/`credentials` 后原地修复；`packages/react/test/cross-framework-data.browser.test.tsx` 用真实同源 HTTP fixture 和真实 WebGL 渲染，跑通 React 配置 → 导出 → Vue 恢复并原地连接 → vanilla 读取执行的完整链路，并在 1440×900、1920×1080、1100×800 三种布局与中英双语下检查数据面板没有横向遮挡。

浏览器证据通过仓库根目录命令运行：

```bash
pnpm test:browser
```

该命令使用 headless Chromium 验证 Vue starter 的默认 workbench 区域、selection、transform/history、material inspector smoke、project export/open、problem status 和 canvas 非空渲染状态，并和 React starter 保持同等行为。它不是端到端托管发布测试，也不承诺完整资产库、外部 paste 或事件编排能力。

## 响应式边界

Vue 适配层会把 editor/runtime 保持在浅层响应式或 raw 对象中。宿主应用也应遵循：

- 不要把 core editor 深拷贝或放进深层 reactive object。
- 不要直接改 `snapshot.value` 内部字段。
- 持久化变更通过 `editor.dispatch()`。
- runtime-only 对象不进入 Vue store。

Pinia 或其他宿主 store 可以镜像可序列化的项目 metadata、当前 route、最近保存的 `SceneSnapshot` 或 `.ek3d` bytes。`Editor`、`EditorRuntime`、Three.js 对象、`File`、`Blob`、object URL、resolver 输出和 runtime problem 对象应保持 raw/shallow、client-owned，不作为 durable store state。需要给宿主 UI 同步状态时，优先从 `useWorkbench()` 或 scoped slot context 派生 serializable projection。

## 宿主拥有 editor 生命周期

如果通过 prop 传入 editor，workbench 卸载时不会 dispose 该 editor。宿主负责：

```ts
editor.dispose();
```

如果不传 editor，workbench 会创建并在卸载时 dispose。

## 资产替换

Problems panel 对可恢复资产问题暴露文件替换入口。Vue 层会调用：

```ts
await workbench.replaceAsset({
  assetId,
  source: file,
  label: file.name,
  mimeType: file.type
});
```

文件不会进入 Snapshot，只会作为 transient payload 被 core 使用。
