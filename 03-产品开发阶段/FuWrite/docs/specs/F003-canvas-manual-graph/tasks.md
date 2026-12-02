---
document: feature-tasks
feature: F003
status: in-progress
updated: "2026-12-02"
---

# F003 · 极简逻辑画布与手动实线构图 任务

## 任务规则

- 一个 Task 交付一个可独立验证的结果，可以跨界面、内核、数据与测试。
- 不使用技术车道标签，不按固定分钟数拆分。
- 只有完成证据和最窄验证结果真实存在后才勾选。

## 任务清单

- [x] T001 实现画布连线持久层（手连/改词/调换方向/断开）、业务拦截规则与双端一致的阅读序/指纹算法
  - 来源：PSC-001, PSC-002, PSC-003, PSC-005, PSC-009, AC-F003-002, AC-F003-003, AC-F003-004
  - 依赖：无
  - 修改：`backend/src/storage/link.rs`、`backend/src/storage/graph.rs`、`backend/src/commands/canvas.rs`、`frontend/src/utils/graph.ts`
  - 完成证据：完成 `links` 创建（默认读词库首词生成 `MANUAL`/`CONFIRMED` 实线，拦截 `TP-INBOX` `ERR-CV-012`、归档只读 `ERR-CV-004`、自环 `ERR-CV-005`、同向重边 `ERR-CV-006` 并回传既有 `link_id`）、改关系词（1~12 字拦截 `ERR-CV-008`，自定义词不写入 `rel_words`）、调换方向（遇已有反向边拦 `ERR-CV-006`）、断开与卡片坐标松手落盘；Rust 与 TypeScript 共享同口径 `computeReadingOrder`（实线优先、纵差 `> 48px` 空间序及最小入度破环）与 `computeGraphFingerprint` 并记 `CV` 脱敏 `LocalAuditLog`
  - 验证：EV-F003-002, EV-F003-003, EV-F003-004；运行 `cargo test storage::link`、`cargo test storage::graph` 与前端 `graph.test.ts`，验证全部错误码及 4 卡+双向环路黄金向量前后端输出 100% 一致

- [x] T002 实现画布双击同心圆角贴胶囊/编辑卡、高频标签联想与卡片真实高度测量
  - 来源：PSC-001, PSC-007, PSC-009, PSC-011, AC-F003-001
  - 依赖：T001
  - 修改：`frontend/src/components/CapsuleEditorCard.tsx`、`frontend/src/components/LogicCanvas.tsx`、`frontend/src/hooks/useCardMetrics.ts`
  - 完成证据：在 `F002` 底座上升格出完整 `LogicCanvas`，支持活跃主题与 `TP-INBOX` 双击空白处弹出外 `20px`/内 `12px` 同心圆角录入卡（零内部直角焦点框、高频标签联想、拦截空正文 `ERR-WK-001` 与超 5000 字/10 标签 `ERR-WK-005`/`006`，空内容点外部安静取消），保存播放「贴」画布微动效与微音效并落盘坐标；双击已有卡片进入编辑；通过 `ResizeObserver` 实时采集每张卡片真实渲染高度替代写死 `128px`
  - 验证：EV-F003-001；运行 `CapsuleEditorCard` 与 `useCardMetrics` Vitest 单测，验证同心圆角/无直角焦点框样式、边界拦截、坐标持久化及长短卡高度实时采集

- [x] T003 实现双磁吸锚点手连实线、精准预览线、双向错开弧线与自动展开关系词下拉
  - 来源：PSC-002, PSC-003, PSC-007, PSC-011, AC-F003-002
  - 依赖：T002
  - 修改：`frontend/src/components/LogicCanvas.tsx`、`frontend/src/components/LinkLayer.tsx`、`frontend/src/components/RelationWordPopover.tsx`
  - 完成证据：活跃普通主题卡片悬停展示右中 + 底中双磁吸锚点，拖拽预览线从所拖锚点精准出发且连线端点紧贴卡片真实四边；松手吸附生成 `CONFIRMED` 实线主色连线并自动在连线中段弹出关系词下拉（读 `F001` 词库、末项 1~12 字自定义输入框，非法轻抖提示 `ERR-CV-008` 且自定义词不写入预设词库）；自环静默弹回（`ERR-CV-005`），同向重边阻断并闪烁高亮既有线（`ERR-CV-006`）；双向边（`A→B` 与 `B→A`）自动法线错开双车道渲染，药丸 `whitespace-nowrap shrink-0` 不折行
  - 验证：EV-F003-002；运行 `LinkLayer` 与 `RelationWordPopover` Vitest 测试，验证双锚点起点、松手自动弹下拉、双向错开坐标、重边高亮与自定义词不污染预设词库断言

- [x] T004 实现连线悬停一键断开、右键 3 项菜单（含调换方向）与画布级 `⌘Z` 撤销闭环
  - 来源：PSC-002, PSC-004, PSC-007, PSC-009, AC-F003-002, AC-F003-004
  - 依赖：T003
  - 修改：`backend/src/storage/undo.rs`、`frontend/src/components/LinkLayer.tsx`、`frontend/src/components/LogicCanvas.tsx`、`frontend/src/store/useUndoStore.ts`
  - 完成证据：悬停已确认实线药丸右侧平滑淡出小 `×` 一键断开；右键连线提供精简 3 项：`修改关系词`、`调换方向`（一键 `A→B` 变 `B→A`，撞已有反向边按 `ERR-CV-006` 拦截高亮既有线）、`断开`（轻柔消散）；拖卡改坐标（松手单次压栈）、新建/编辑卡、手连、改词、调换方向与断开全部纳入 `⌘Z` 撤销栈，断开后 `⌘Z` 完整还原为原 `CONFIRMED` 实线与原关系词
  - 验证：EV-F003-002, EV-F003-004；运行 `cargo test storage::undo` 与前端连线交互/撤销 Vitest 单测全绿

- [x] T005 实现无限画布 Mac 原生双指平移/缩放、全图居中适配与 F003 干净留白/只读边界
  - 来源：PSC-002, PSC-007, PSC-009, PSC-011, AC-F003-001, AC-F003-004
  - 依赖：T002
  - 修改：`frontend/src/components/LogicCanvas.tsx`、`frontend/src/hooks/useCanvasViewport.ts`
  - 完成证据：取消原型 `2400×2400` SVG 尺寸死框；落地 MacBook 触控板双指滑动平移、双指捏合/`⌘` 滚轮以鼠标指针为中心缩放（`65%~150%`）、左键拖空白平移、方向键/`+`/`-` 及按卡片真实边界计算的全图居中「适配画布视图」；F003 阶段顶栏右侧保持干净留白（零假占位按钮），空白右键仅保留 `输入灵感` 与 `适配画布视图`；已归档主题只读保护（拦 `ERR-CV-004`），`TP-INBOX` 隔离连线锚点（拦 `ERR-CV-012`）
  - 验证：EV-F003-001, EV-F003-004；运行 `useCanvasViewport` 与归档/暂存区边界 Vitest 单测，验证鼠标中心缩放公式、全图居中包围盒计算及双边界拦截全通过

- [x] T006 实现卡片实时推荐阅读序号角标渲染与确定性图谱指纹状态广播
  - 来源：PSC-005, PSC-007, AC-F003-003
  - 依赖：T004, T005
  - 修改：`frontend/src/components/LogicCanvas.tsx`、`frontend/src/store/useWorkspaceStore.ts`
  - 完成证据：活跃普通主题每张卡片右上角实时展示淡色推荐阅读序号 `1, 2, 3…`（`TP-INBOX` 隐藏序号），任意增删卡片、拖动改坐标、建/改/翻转/断连线均瞬时随动更新且双向环路平稳破环不死循环；状态层实时计算并广播确定性 `graph_fingerprint`，供下游 `F004`/`F005` 消费
  - 验证：EV-F003-003；运行前端 4 卡 + 2 节点环路动态联动测试，验证拖卡/连线/翻转/断开后序号与指纹实时准确刷新

- [ ] T007 完成 F003 与 M1 纯离线端到端验收、真机触控板/双模走查并记录验证证据
  - 来源：PSC-001, PSC-002, PSC-003, PSC-004, PSC-005, PSC-007, PSC-009, PSC-011, AC-F003-001, AC-F003-002, AC-F003-003, AC-F003-004
  - 依赖：T006
  - 修改：`docs/verification/F003-verification.md`
  - 完成证据：在断网未配 Key 环境下完成 `AC-F003-001`~`AC-F003-004` 与全局产品门槛 `G1`（`F001`+`F002`+`F003` 全离线主链路）端到端验收：真机核验 MacBook 触控板双指平移/捏合缩放手感（关闭 `OQ-001`）、长短卡片贴边与双向环路双车道错开视觉（关闭 `OQ-002`）、同心圆角与浅/暗双模防退化红线、调换方向/悬停快断/`⌘Z` 还原及重启持久化，并将真实命令与结果记录于 `docs/verification/F003-verification.md`
  - 验证：EV-F003-001 ~ EV-F003-004；执行全量 Rust 与前端测试套件、0 网络请求断言及真机浅/暗双模界面走查，确保 0 失败项

## Task 数量复核

- 任务总数：7
- 原因：不适用；任务总数位于 6~18 的合理区间，每条任务均对应单一可独立验证的结果。

## 执行记录

| 日期 | 状态变化 | 完成证据 | 偏差/剩余项 |
|---|---|---|---|
| 2026-12-02 | planned | `spec.md`、`plan.md`、`tasks.md` 三件套已按确认方案落盘并通过就绪校验 | 本轮仅完成规划文档，未编写业务代码；待验证项 `OQ-001`（真机触控板双指平移/捏合手感校准）与 `OQ-002`（长短卡贴边与双向错开弧度双模视觉校准）保留至实现阶段关闭 |
| 2026-12-02 | in-progress | 代码实现、Rust/Vitest 自动化测试、Evals 绑定与 `FuWrite.app` 打包通过（见 `docs/verification/F001-F007-verification.md`） | `T007` 含真机 Keychain/通知/触控板走查或真实 BYOK API 实测，待用户授权与真机确认 |
