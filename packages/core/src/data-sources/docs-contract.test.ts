import { describe, expect, it } from "vitest";
import { findMissingContent, readRepoText, type RequiredContent } from "../../../test/docs-contract";

/**
 * The delivery claim of this refactor is only true if the docs match what the
 * v11 contract and tests prove: pure `{ nodeId, connectionId, deviceId }`
 * device bindings (for top-level GLB objects and internal child nodes),
 * standard dual-endpoint (`deviceList` / `deviceRealtime`) data sources,
 * core-owned unified `deviceRealtime` scheduling + host lookup APIs,
 * host-owned credentials/custom presentation, and zero legacy query/mapping/
 * detail-card/status-color remnants.
 */
describe("cross-framework data source documentation contract", () => {
  it("documents the v11 schema, migration rules, architecture boundary, and host delivery paths", () => {
    const docs: Array<{ path: string; required: RequiredContent[] }> = [
      {
        path: "docs/schema.md",
        required: [
          { label: "v11 snapshot version", pattern: /`SceneSnapshot\.version = 11`/ },
          { label: "pure NodeDeviceBinding", pattern: /interface NodeDeviceBinding[\s\S]*nodeId: string;[\s\S]*connectionId: string;[\s\S]*deviceId: string;/ },
          { label: "top-level and internal child nodes", pattern: /object.*imported|GLB 顶层对象.*内部子节点/ },
          { label: "v9-v10 migration rules", pattern: /v9[\s\S]*v10[\s\S]*deviceEndpoints/ },
          { label: "device binding commands", pattern: /`set-node-device-binding`[\s\S]*`delete-node-device-binding`/ }
        ]
      },
      {
        path: "docs/architecture.md",
        required: [
          { label: "ADR-0004 pure association boundary", pattern: /ADR-0004|纯关联/ },
          { label: "unified deviceRealtime scheduling", pattern: /deviceRealtime/ },
          { label: "shared consumers (cards, motion, host)", pattern: /数据展示卡片[\s\S]*节点动效[\s\S]*宿主/ },
          { label: "host lookup/subscription APIs", pattern: /subscribeNodeDeviceRealtime|subscribeDeviceRealtime/ }
        ]
      },
      {
        path: "docs/integration-react.md",
        required: [
          { label: "standard dual endpoints", pattern: /deviceList[\s\S]*deviceRealtime/ },
          { label: "internal child binding support", pattern: /内部子节点/ },
          { label: "core data service reuse", pattern: /editor\.getDataService\(\)/ },
          { label: "host capability repair", pattern: /setHostCapabilities\(\)/ },
          { label: "cross-framework evidence test", pattern: /workbench-cross-framework\.test\.tsx/ },
          { label: "browser delivery evidence", pattern: /cross-framework-data\.browser\.test\.tsx/ }
        ]
      },
      {
        path: "docs/integration-vue.md",
        required: [
          { label: "Vue data workspace exists", pattern: /Vue Workbench 提供与 React 等价的数据工作区/ },
          { label: "Vue reuses core service", pattern: /editor\.getDataService\(\)/ },
          { label: "unified deviceRealtime service", pattern: /deviceRealtime/ },
          { label: "cross-framework evidence test", pattern: /workbench-cross-framework\.test\.ts/ },
          { label: "browser delivery evidence", pattern: /cross-framework-data\.browser\.test\.tsx/ },
          { label: "reconnect outcome", pattern: /重新连接/ }
        ]
      },
      {
        path: "docs/integration-vanilla.md",
        required: [
          { label: "vanilla data section", pattern: /## 数据源（无框架宿主）/ },
          { label: "host executor", pattern: /DataRequestExecutor/ },
          { label: "frozen request descriptor", pattern: /请求描述是冻结的/ },
          { label: "v11 binding builder", pattern: /buildSaveNodeDeviceBindingCommand/ },
          { label: "host binding lookup helpers", pattern: /getNodeDeviceBinding[\s\S]*findBoundNodeIdsByDevice/ },
          { label: "core realtime subscription", pattern: /subscribeNodeDeviceRealtime|subscribeDeviceRealtime/ },
          { label: "capability repair", pattern: /setHostCapabilities/ },
          { label: "runtime stays out of durable state", pattern: /不进入 Snapshot、history 或 `\.ek3d`/ }
        ]
      },
      {
        path: "docs/project-package.md",
        required: [
          { label: "v11 scene schema", pattern: /v11/ },
          { label: "dataSources in scene", pattern: /`scene\.json\.dataSources`/ },
          { label: "v11 connections and bindings", pattern: /\{ connections, bindings \}/ },
          { label: "secrets excluded", pattern: /认证秘密本身的取值/ },
          { label: "cross-framework transfer", pattern: /可以在 React、Vue 或无框架宿主之间传递/ }
        ]
      },
      {
        path: "docs/faq.md",
        required: [
          { label: "binding is supported", pattern: /HTTP 数据源与设备绑定已经支持|HTTP 数据源与模型节点设备绑定已经支持/ },
          { label: "credentials are not packaged", pattern: /## 数据源的凭证会写进 `\.ek3d` 吗/ },
          { label: "core owns unified realtime scheduling", pattern: /请求构造、响应校验和统一的 `deviceRealtime` 实时调度都在 core/ }
        ]
      }
    ];

    for (const doc of docs) {
      expect(findMissingContent(readRepoText(doc.path), doc.required), doc.path).toEqual([]);
    }
  });

  it("keeps package READMEs aligned with v11 device binding and free of retired claims", () => {
    const coreReadme = readRepoText("packages/core/README.md");
    expect(findMissingContent(coreReadme, [
      { label: "v11 snapshot contract", pattern: /v11/ },
      { label: "pure node device bindings", pattern: /set-node-device-binding/ },
      { label: "host lookup helpers", pattern: /getNodeDeviceBinding/ },
      { label: "unified deviceRealtime scheduling", pattern: /subscribeDeviceRealtime/ }
    ])).toEqual([]);

    const reactReadme = readRepoText("packages/react/README.md");
    expect(findMissingContent(reactReadme, [
      { label: "standard endpoints", pattern: /deviceList[\s\S]*deviceRealtime|device list[\s\S]*realtime/i },
      { label: "device binding UI", pattern: /Device data/ },
      { label: "internal child nodes", pattern: /internal child/i }
    ])).toEqual([]);

    const vueReadme = readRepoText("packages/vue/README.md");
    expect(vueReadme).not.toMatch(/does not add binding or detail UI/i);
    expect(vueReadme).not.toMatch(/Vue owns no request UI/i);

    const required: RequiredContent[] = [
      { label: "data workspace parity", pattern: /same data workspace as the React package/ },
      { label: "core service reuse", pattern: /editor\.getDataService\(\)/ },
      { label: "capability repair", pattern: /setHostCapabilities\(\)/ },
      { label: "reconnect restore", pattern: /reconnect/ }
    ];
    expect(findMissingContent(vueReadme, required)).toEqual([]);
  });

  it("keeps active documentation free of retired legacy query, mapping, detail card, and status color APIs", () => {
    const activeDocs = [
      "README.md",
      "docs/README.md",
      "docs/schema.md",
      "docs/architecture.md",
      "docs/project-package.md",
      "docs/integration-react.md",
      "docs/integration-vue.md",
      "docs/integration-vanilla.md",
      "docs/faq.md",
      "docs/interactions.md",
      "docs/local-data-source-testing.md",
      "docs/local-data-source-demo-walkthrough.md",
      "packages/core/README.md",
      "packages/react/README.md",
      "packages/vue/README.md",
      "examples/react-proof-loop/README.md",
      "examples/vue-proof-loop/README.md"
    ];

    const retiredPatterns: Array<{ label: string; pattern: RegExp }> = [
      { label: "startPreview()", pattern: /\bstartPreview\(\)/ },
      { label: "stopPreview()", pattern: /\bstopPreview\(\)/ },
      { label: "refreshPreview()", pattern: /\brefreshPreview\(\)/ },
      { label: "getObjectDataState()", pattern: /\bgetObjectDataState\(\)/ },
      { label: "getDataColorService()", pattern: /\bgetDataColorService\(\)/ },
      { label: "buildSaveDataQueryCommand", pattern: /\bbuildSaveDataQueryCommand\b/ },
      { label: "buildSaveDataObjectBindingCommand", pattern: /\bbuildSaveDataObjectBindingCommand\b/ },
      { label: "mapDataQueryBody", pattern: /\bmapDataQueryBody\b/ },
      { label: "validateDataQueryMapping", pattern: /\bvalidateDataQueryMapping\b/ },
      { label: "buildDataObjectDetailModel", pattern: /\bbuildDataObjectDetailModel\b/ },
      { label: "data-preview-locked", pattern: /\bdata-preview-locked\b/ },
      { label: "DataDetailCard", pattern: /\bDataDetailCard\b/ },
      { label: "DataPreviewControls", pattern: /\bDataPreviewControls\b/ },
      { label: "DataQueryEditor", pattern: /\bDataQueryEditor\b/ },
      { label: "DataQueryBindingsDialog", pattern: /\bDataQueryBindingsDialog\b/ },
      { label: "dataColorState", pattern: /\bdataColorState\b/ },
      { label: "DataObjectDataState", pattern: /\bDataObjectDataState\b/ },
      { label: "DataColorState", pattern: /\bDataColorState\b/ },
      { label: "Test request button", pattern: /Test request/ }
    ];

    for (const path of activeDocs) {
      const text = readRepoText(path);
      const hits = retiredPatterns
        .filter((item) => item.pattern.test(text))
        .map((item) => item.label);
      expect(hits, `${path} still references retired APIs/UI`).toEqual([]);
    }
  });
});
