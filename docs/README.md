# ek-aiot-3d-editor 文档

> 3D 编辑器能力栈：`@ek-aiot/3d-editor-core`（框架无关核心）+ `@ek-aiot/3d-editor-react`（React 适配层）+ `@ek-aiot/3d-editor-vue`（Vue 适配层）。

## 导航

- 项目结构：`./project-structure.md`
- 技术架构：`./architecture.md`
- Scene Snapshot Schema：`./schema.md`
- `.ek3d` 项目包与资产协议：`./project-package.md`
- 集成指南（core-only / vanilla）：`./integration-vanilla.md`
- 集成指南（React）：`./integration-react.md`
- 集成指南（Vue）：`./integration-vue.md`
- 交互与编辑能力：`./interactions.md`
- 本地数据源测试验证：`./local-data-source-testing.md`
- Demo 端到端验证引导（手把手）：`./local-data-source-demo-walkthrough.md`
- FAQ：`./faq.md`
- 维护指南：`./contributing.md`
- 设计决策：`./decisions.md`
- npm 发布流程：`./release.md`

## 快速开始（本仓库）

```bash
corepack enable
pnpm install
pnpm build
pnpm typecheck
pnpm test
```

本地示例：

- React proof loop：`pnpm --filter @ek-aiot/react-proof-loop dev`
- Vue proof loop：`pnpm --filter @ek-aiot/vue-proof-loop dev`
- Vanilla proof loop：`pnpm --filter @ek-aiot/vanilla-proof-loop dev`

React/Vue 示例使用同一套本地 Toy Car、HDR、灯光和默认镜头展示场景；完整项目包可在两框架宿主间恢复。示例初始化不属于包默认值，裸 `useEditor()` / `EditorWorkbench` 仍为空。操作位置、宿主扩展区域、构建命令与资产来源见各自的 [`examples/react-proof-loop/README.md`](../examples/react-proof-loop/README.md) 和 [`examples/vue-proof-loop/README.md`](../examples/vue-proof-loop/README.md)。

浏览器相关 runtime/demo 测试：

```bash
pnpm test:browser
```

该命令使用 Vitest browser mode + headless Chromium，覆盖 runtime picking、TransformControls smoke、React/Vue proof-loop demo 的可见 checklist、层级、问题 badge 和 canvas 非空渲染 smoke，以及通过本机同源夹具执行的标准设备接口（`deviceList` / `deviceRealtime`）请求。跨框架数据闭环另有专门覆盖：真实同源 HTTP 夹具与真实 WebGL 渲染下的 React 配置 → 导出 → Vue 恢复并原地连接 → 无框架宿主读取执行，配合 1440×900 / 1920×1080 / 1100×800 布局与中英双语检查，以及 100 个绑定对象共享同一数据源、每轮刷新只发一次 `deviceRealtime` 请求不产生重复或堆积的场景。

新机器首次运行前需要执行 `pnpm exec playwright install chromium`。Linux CI/容器还需要 Playwright Chromium 的系统依赖；可用 `pnpm exec playwright install-deps --dry-run chromium` 查看缺失包。

发布前完整校验：

```bash
pnpm release:verify
```

## 能力概览（当前实现）

- Core：版本化 JSON Scene Snapshot、`SceneNode` / `NodeId` 层级与 target contract、命令分发、撤销/重做、订阅、序列化/恢复、runtime 挂载/销毁。
- 场景节点：GLB object node、empty group node、light node 共享层级、Transform target、选择状态和 JSON metadata；object/light payload 仍保留独立 map。
- Transform：支持 position / rotation / scale 的持久化变更；runtime 提供 node transform transaction 的 start / preview / commit / cancel 结构。
- 资产：支持 `glb`、`texture`、`hdr`、`image` 四类资产引用；真实 `File`、`Blob`、URL、纹理、cubemap、PMREM 输出只属于运行时。
- 材质：持久化一小部分 `MeshStandardMaterial` override 与纹理槽资产引用。
- 环境：持久化 lighting source、visible background source 和 skybox/cubemap authoring intent，支持 none / solid / flat image / equirectangular / HDR / cubemap source。
- 灯光：持久化 ambient、directional、hemisphere、point、spot 五类灯光定义。
- Camera views：持久化用户显式 capture 的 authored perspective camera view，并可设置默认 presentation view；普通 orbit/reset/frame camera 仍是 runtime-only。
- Runtime：core 内置 Three.js 投影层，将 Snapshot 投影为 scene、camera、renderer、对象、环境、灯光和问题列表。
- 问题：resolver、loader、PMREM、runtime、project package 等失败以结构化 problem 暴露，不写回为 runtime-only 状态。
- 项目包：实验性 `.ek3d` ZIP 容器，包含 `project.json`、`scene.json` 和 `assets/*` payload。
- 标准设备接口：在 React/Vue 数据工作区为同一连接配置并分别测试设备列表与设备实时数据。测试按标准 JSON 响应校验，显示记录数、格式错误或 HTTP 失败。后端定义状态码和设备离线时的返回值。[接口规范](../.scratch/iot-device-api/spec.md)
- 数据源与设备绑定：v11 顶层 `dataSources` 精简为 `{ connections, bindings }`（遵循 [ADR-0004](./adr/0004-device-binding-model-and-runtime-boundary.md)），保存 HTTP/HTTPS **数据源**（名称、服务地址、非秘密公共头、none/bearer/api-key 认证引用、超时以及标准的 `deviceList` / `deviceRealtime` 双只读接口）和纯关联 **设备绑定**（`{ nodeId, connectionId, deviceId }`，同时支持 GLB 顶层对象与内部子节点，绝不持久化设备名称、属性元数据、运行态响应或认证凭据）。`editor.getDataService()` 按数据源统一调度并共享标准 `deviceRealtime` 请求（`GET` 默认 5 秒轮询、`POST` 按需执行与手动刷新、最多 4 个并发通道、401/403 认证暂停与指数退避重试），同时服务 **数据展示卡片**、**展示模式** 下的 **节点动效** 与宿主应用订阅方；core 导出 `getNodeDeviceBinding()`、`listNodeDeviceBindings()`、`findBoundNodeIdsByDevice()` 与统一实时读取/订阅 API 供宿主自由扩展业务详情与状态着色。删除正在被 **设备绑定** 或 **数据展示卡片** 引用的数据源会被拒绝；复制、粘贴与克隆携带顶层对象与内部子节点的设备绑定及所引用的数据源并在粘贴时重映射到新节点 ID；旧版 v1–v10 快照可自动迁移至 v11（v9–v10 保留已配置连接与标准接口，清理已退役的旧查询与旧格式绑定）。
- React：`useEditor()`、`useEditorSnapshot()`、`useInspector()`、`useWorkbench()`、`EditorViewport`、`InspectorPanel`、`EditorWorkbench`；默认 Data 工作区支持数据源连接 CRUD、标准 `deviceList` / `deviceRealtime` 接口配置测试与删除引用保护；Object inspector 的“设备数据”面板支持对 GLB 顶层对象与内部子节点直接搜索选择设备并即刻生效、可撤销绑定/解除，以及离线容错提示与重试；节点动效检查器支持动态发现绑定设备的运行状态与属性字段及离线保留。
- Vue：`useEditor()`、`useInspector()`、`useWorkbench()`、`EditorViewport`、`InspectorPanel`、`EditorWorkbench`；可加载包含 v11 `dataSources` 的 Snapshot 并透传 host executor 到 core 数据服务；数据工作区（数据源管理与标准双接口测试器）、Object inspector 的设备绑定表单、数据展示卡片以及节点动效面板与 React 完全等价，均复用 core 服务。
- 双语 Workbench：React/Vue package docs 和集成指南覆盖默认 English、内置 `zh-CN`、locale prop / `v-model:locale`、switch 控制、host translate callback、render prop / scoped slot 的 `i18n`。locale/switch/dictionary/translated copy 属于宿主或 session UI state，不进入 Snapshot 或 `.ek3d`。
- 本地 React/Vue proof-loop demo：提供同一可恢复展示场景，以及 Project menu、视口工具组、Scene/Assets/Project 左栏、Object/Environment/Scene 右栏、状态摘要和问题抽屉，用于验证 camera view authoring、selection、transform、material inspector、history、hierarchy、project package 和缺失资产恢复流程。

## 当前工作流边界

当前 proof loop 关注的是：

1. 导入或注册 GLB 资产引用。
2. 选择 object、group 或 light node。
3. 提交一次 Transform 变更。
4. 撤销/重做。
5. 序列化 Scene Snapshot。
6. 从 Snapshot 恢复等价 core/runtime 场景。
7. 在需要携带二进制资产时导出/导入 `.ek3d` 项目包。
8. 在 React/Vue 本地 demo 中通过层级、资产/问题面板、material inspector 和 checklist 验证可见状态。

## 关键约束（必读）

- Durable editor state 只存在于版本化 Scene Snapshot 中。
- 禁止把 Three.js 对象、`File`、`Blob`、object URL、已加载 texture、PMREM render target、resolver 结果、framework component state 写入 Snapshot。
- Core 是编辑行为来源；Vue/React 只负责生命周期、渲染和宿主集成。
- 持久化编辑必须通过 command：`import-glb`、`register-asset`、`select-node`、`select-nodes`、`create-group`、`create-data-display`、`set-node-transform`、`set-node-motion`、`set-node-motions`、`set-timelines`、`delete-nodes`、`group-nodes`、`set-material`、`set-environment`、`add-light`、`update-light`、`remove-light`、`create-camera-view`、`update-camera-view`、`delete-camera-view`、`set-default-camera-view`、data connection commands、`set-node-device-binding`、`delete-node-device-binding`。旧 `select-object` / `set-transform` 等 object-only 命令是兼容路径。
- Snapshot 是 JSON-compatible 记录；二进制资产通过 `.ek3d` 项目包 payload 或宿主 resolver 管理。
- runtime problem 是派生状态；除非未来新增显式恢复命令，否则不要把 resolver/loader 失败结果写回 Snapshot。
- `@ek-aiot/3d-editor-core` 是 ESM only，并直接依赖 Three.js。
- React/Vue 包是薄适配层，框架库为 peer dependency；不要在 core 中引入 React/Vue。
- 公开 API 仍处于实验性 `0.x` 阶段，不承诺 1.0 稳定性。
- React/Vue Workbench 只内置 `en` 和 `zh-CN`；不承诺额外语言、外部 locale pack、通用设置系统或持久化语言偏好。

## 当前非目标

框选/lasso、系统剪贴板集成、外部 paste 格式、完整资产库、云端资产库、模型市场、本地导入队列、持久化布局、schema-driven inspector 插件、per-submesh 材质槽发现、完整 GLTF 材质图编辑、阴影、高级辅助器、持续数据预览调度与数据驱动外观、事件编排、运行态发布、Agent 集成和稳定非 `0.x` API 都是后续工作。

## 需求与规划来源

- 初始需求：`./brainstorms/2026-05-28-core-editor-contract-requirements.md`
- MVP 方向：`./ideation/2026-05-28-threejs-3d-editor-mvp-ideation.md`
- 计划文档：`./plans/`
