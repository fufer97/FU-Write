---
document: feature-plan
feature: F003
status: ready
updated: "2026-12-02"
---

# F003 · 极简逻辑画布与手动实线构图 实施计划

## 现有上下文与复用

- **当前实现与前置依赖**：本 Feature 承接 `F001` 提供的 SQLite 底座、预设关系词库（`RelWord[]`）、双模视觉 Token 与微音效，以及 `F002` 预建的 `links` 表结构、主题/胶囊工作区、`TopicWorkspaceView` 卡片底座和全向跨区拖放/撤销框架；实施完成后与 `F001`、`F002` 共同组成 **M1 纯本地离线里程碑**（对应 Product Spec 门槛 `G1`）。
- **直接复用点**：
  - `../Raw/5-前端原型/src/components/LogicCanvas.tsx`：复用同心圆角内联输入卡样式（`rounded-[20px]` 外壳 + `rounded-xl` 内槽 + `.capsule-focus-shell` / `.no-focus-ring`）、右中+底中双磁吸锚点圆点、卡片速度耦合微倾斜拖拽、实线主色样式与关系词下拉浮层骨架；
  - `../Raw/5-前端原型/src/utils/graph.ts`：复用 `computeReadingOrder`（实线优先 + 入度 0 拓扑推进 + `>48px` 纵差空间序破环）与 `computeGraphFingerprint` 确定性核心算法，并在 Rust 后端实现同口径双端校验；
  - `../Raw/5-前端原型/src/index.css`：复用双模实线 Token（浅色 `#182230` / 暗色 `#E5E7EB`）、点阵画布背景（`.canvas-dot-grid`）及「贴」画布微动效。
- **必须修复的原型缺陷**：
  1. **底中锚点预览线起点穿帮**：原型拖线预览写死从右侧中点出发，正式版按 `anchorPort: 'right' | 'bottom'` 精确绑定起点；
  2. **卡片高度写死 `128px` 导致长短卡箭头飘空/穿卡**：正式版通过 `ResizeObserver` 动态缓存每张卡片的真实渲染高度；
  3. **拖线松手未自动弹出关系词下拉**：正式版创建实线后立即在中段展开关系词下拉面板；
  4. **双向边完全重叠**：正式版对 `A→B` 与 `B→A` 共存边自动向法线两侧错开弧度双车道渲染，药丸互不遮挡；
  5. **SVG `2400×2400` 死框与假「适配视图」**：取消 SVG 固定宽高限制，升级为按全部卡片真实边界计算的全图居中适配，并补齐 Mac 触控板双指滑动平移与双指捏合缩放；
  6. **双击编辑器与自定义词缺少校验反馈**：补齐高频标签联想、空正文轻抖（`ERR-WK-001`）、超 5000 字/10 标签拦截（`ERR-WK-005`/`006`）、自定义词 1~12 字轻抖拦截（`ERR-CV-008`）与同向重边闪烁高亮（`ERR-CV-006`）。
- **必须保持的 Product Spec 合同**：PSC-001, PSC-002, PSC-003, PSC-004, PSC-005, PSC-007, PSC-009, PSC-011。

## 影响范围

| 路径/模块 | 当前职责 | 计划变化 | 对应 AC |
|---|---|---|---|
| `backend/src/storage/link.rs`、`graph.rs`、`undo.rs` 与 `backend/src/commands/canvas.rs` | F002 仅建有 `links` 基础表与跨区解绑事务 | 补齐手连实线 `LK` 创建（拦 `ERR-CV-004`/`005`/`006`/`012`）、改关系词（拦 `ERR-CV-008`）、调换方向（撞反向边拦 `ERR-CV-006`）、断开与撤销恢复；实现 Rust 侧 `compute_reading_order` 与 `compute_graph_fingerprint` 与前端同口径校验；记录 `CV` 脱敏 `LocalAuditLog` | AC-F003-002, AC-F003-003, AC-F003-004 |
| `frontend/src/utils/graph.ts`、`frontend/src/store/useWorkspaceStore.ts`、`useUndoStore.ts` | F002 仅维护主题/胶囊状态 | 接入实线连线状态、实时阅读序 `reading_order` 与确定性 `graph_fingerprint` 广播，以及画布坐标落盘、连线增改翻转断开的 `⌘Z` 撤销闭环 | AC-F003-003, AC-F003-004 |
| `frontend/src/hooks/useCanvasViewport.ts`、`useCardMetrics.ts` | 无 | 实现 Mac 触控板双指平移 + 以鼠标为中心的双指捏合/`⌘` 滚轮缩放 + 全图居中适配计算，以及基于 `ResizeObserver` 的卡片真实尺寸缓存 | AC-F003-001, AC-F003-002 |
| `frontend/src/components/LogicCanvas.tsx`、`CapsuleEditorCard.tsx` | F002 `TopicWorkspaceView` 轻量卡片底座 | 平滑升级为完整逻辑画布：双击同心圆角输入/编辑卡（外 `20px`/内 `12px`、零直角焦点框、标签联想、边界校验）、阅读序号角标、双磁吸锚点、F003 阶段干净留白顶栏与空白右键菜单、归档只读保护与 `TP-INBOX` 隔离 | AC-F003-001, AC-F003-002, AC-F003-003, AC-F003-004 |
| `frontend/src/components/LinkLayer.tsx`、`RelationWordPopover.tsx` | 无 | 实现无界 SVG 贝塞尔曲线层（精准贴边、双向双车道错开弧度、正确锚点实时预览线、重边闪烁高亮）、不折行关系词药丸、悬停右侧淡出 `×` 一键断开、右键 3 项菜单（`修改关系词 / 调换方向 / 断开`）及松手自动弹出的预设词库 + 末项 1~12 字自定义输入框 | AC-F003-002, AC-F003-003, AC-F003-004 |

## 实现方案

### 1. 连线持久化、业务拦截与双端一致的图谱算法（`backend/src/storage/` + `frontend/src/utils/graph.ts`）
- **连线服务与错误码守卫（`link.rs`）**：
  - `create_manual_link(topic_id, source_id, target_id)`：校验主题非 `TP-INBOX`（`ERR-CV-012`）、非 `ARCHIVED`（`ERR-CV-004`）、`source != target`（`ERR-CV-005`）、同向 `(source, target)` 无未断开活跃边（`ERR-CV-006`，返回已有 `existing_link_id` 供前端闪烁高亮）；默认读取词库 `sort_order` 首位词，创建 `origin_type = MANUAL`、`confirm_status = CONFIRMED`、`is_custom_word = false` 的 `LK-*`；写 `LK_CREATED` 审计日志与撤销快照。
  - `update_link_label(link_id, label, is_custom_word)`：校验主题可写、`TRIM(label)` 长度 1~12 字（`ERR-CV-008`）；更新关系词，绝不向 `rel_words` 预设表写入自定义词；写 `LK_UPDATED` 与撤销快照。
  - `reverse_link_direction(link_id)`：检查反向 `(target, source)` 是否已存在未断开边，存在则抛 `ERR-CV-006` 并回传既有反向 `link_id`；否则在单事务内互换 `source_capsule_id` 与 `target_capsule_id`，写 `LK_UPDATED` 与撤销快照。
  - `disconnect_link(link_id)`：置 `confirm_status = DISCONNECTED`（保留记录供 `⌘Z` 无损还原），写 `LK_DISCONNECTED` 与撤销快照。
- **确定性阅读序与图谱指纹（`graph.rs` & `graph.ts`）**：
  - 严格对齐 `PSC-005` 口径：仅纳入 `ACTIVE` 胶囊与非 `DISCONNECTED` 连线（`CONFIRMED` 优先），拓扑入度 0 推进；同层或破环按 `Math.abs(a.pos_y - b.pos_y) > 48 ? a.pos_y - b.pos_y : a.pos_x - b.pos_x` 稳定排序。
  - `graph_fingerprint` 对按阅读序排好的活跃胶囊 `capsule_id:raw_content.trim():reading_order` 与按 `link_id` 排序的 `CONFIRMED` 实线 `source->target:relation_label` 执行确定性哈希（Rust 与 TypeScript 使用同一组 JSON 基准用例断言输出 100% 一致，防止后续 `F005` 缓存误判）。

### 2. 无限画布视口、Mac 双指手感与精准卡片尺寸（`useCanvasViewport.ts` & `useCardMetrics.ts`）
- **Mac 原生触控板体验**：在画布容器监听非被动 `wheel` 事件（抑制浏览器默认缩放与页面回弹）：当 `e.ctrlKey || e.metaKey` 时判定为双指捏合或 `⌘`+滚轮，以鼠标当前坐标为锚点平滑调整 `zoom ∈ [0.65, 1.50]` 并同步补偿 `pan` 保证光标下内容不漂移；普通双指滑动（无修饰键）直接平移 `pan.x -= e.deltaX, pan.y -= e.deltaY`；同时保留左键拖空白处平移、键盘方向键/`+`/`-` 及左下角缩放控件。
- **真正全图居中适配**：计算当前主题全部活跃卡片的 `[minX, maxX, minY, maxY]` 包围盒（结合真实测量高度），留白 `64px` 计算自适应缩放比（钳位在 `0.65~1.05`）并居中定位；空画布则复位 `(0, 0, 100%)`。
- **卡片真实高度测量**：使用 `ResizeObserver` 追踪每张卡片的实际 `offsetHeight` 存入 `heightMap`，彻底替代硬编码 `CARD_EST_H = 128`，使上下连线、磁吸检测与双向曲线始终紧贴卡片四边。

### 3. 双击同心圆角贴卡与双磁吸手连交互（`LogicCanvas.tsx` / `LinkLayer.tsx` / `RelationWordPopover.tsx`）
- **同心圆角内联录入/编辑卡**：外壳 `rounded-[20px]`、内部标签槽与正文槽 `rounded-[12px]`，输入框全量禁用默认直角 `outline`，由外层 `.capsule-focus-shell:focus-within` 统一呈现柔和翡翠青圆角聚焦环；内建高频标签联想；空正文点「保存」或按 `⌘↩` 触发轻抖动与 `ERR-WK-001`（空正文点画布外部则安静关闭取消）；超 5000 字或第 11 个标签拦 `ERR-WK-005`/`006`。
- **双磁吸锚点与精准预览线**：活跃普通主题卡片悬停展示右侧中点（`right`）与底部中点（`bottom`）锚点；拖拽状态显式记录 `{ sourceId, port, x, y }`，实时预览曲线从对应锚点真实坐标出发；接近任意他卡（含 16px 磁吸缓冲）点亮目标卡外圈光环；松手触发创建实线，并在返回 `link_id` 后**自动于该连线中段弹出 `RelationWordPopover`**。
- **双向双车道弧线、悬停快断与右键 3 项**：
  - `LinkLayer` 扫描双向边对 `(A→B, B→A)`，当对偶边存在时沿连线法线方向分别偏移 `±26px` 生成分离的贝塞尔控制点与中点坐标，确保两条曲线与两枚不折行关系词药丸完全不重叠；
  - 悬停已确认实线药丸（含药丸外侧小缓冲热区）时右侧平滑淡出 `×` 按钮一键断开；右键连线弹出极简 3 项菜单：`修改关系词`、`调换方向`、`断开`；命中 `ERR-CV-006` 时对目标 `existing_link_id` 触发 600ms 脉冲闪烁高亮动画。

### 4. M1 离线阶段留白与安全边界
- F003 阶段画布顶栏仅展示左上角主题标题（归档态附加「已归档」徽标与「恢复」按钮），右侧保持干净留白不渲染未实现的 AI/成文按钮，预留清晰插槽供 `F004`/`F005`/`F007` 接入；空白画布右键仅保留 `输入灵感` 与 `适配画布视图`。
- 拖卡移动期间在前端 60fps 流畅更新视图，松手瞬间调用一次持久化命令并记入 `⌘Z` 撤销栈，避免高频写盘；`ARCHIVED` 与 `TP-INBOX` 在前端 UI 与 Rust 服务层双重隔离。

## 实施顺序

1. **连线持久层与双端图谱算法**（`T001`）：完成 `links` 全套读写/翻转/拦截命令与前后端同口径阅读序/指纹算法。
2. **双击同心圆角贴卡与真实卡片高度测量**（`T002`）：升级 `F002` 底座为 `LogicCanvas`，补齐同心圆角编辑校验与 `ResizeObserver` 尺寸采集。
3. **双磁吸锚点、双向错开弧线与自动弹词库**（`T003`）：修复预览线起点，打通手连实线、自动弹出下拉、末项 1~12 字自定义词与重边闪烁高亮。
4. **悬停快断、右键调换方向与画布 `⌘Z` 撤销**（`T004`）：落地悬停 `×`、右键 3 项菜单及全套画布操作撤销闭环。
5. **Mac 触控板双指画布手感与留白/只读边界**（`T005`）：实现无界 SVG、双指平移/鼠标中心捏合缩放、全图居中适配与归档/暂存区隔离。
6. **实时推荐阅读序号角标与指纹广播**（`T006`）：渲染动态序号角标并向状态层暴露确定性 `graph_fingerprint`。
7. **F003 与 M1 离线闭环真机验收**（`T007`）：断网跑通 `AC-F003-001`~`004` 与全局门槛 `G1`，关闭 `OQ-001`/`OQ-002` 并落盘 `docs/verification/F003-verification.md`。

## 依赖与风险

| 依赖/风险 | 影响 | 应对 | 验证时机 |
|---|---|---|---|
| WKWebView 下触控板双指捏合与惯性滚动容易触发系统橡皮筋回弹或缩放过快（`OQ-001`） | 画布手感发飘或误触发整页缩放 | 在画布容器明确 `overscroll-behavior: none` 并于非被动 `wheel` 监听中 `preventDefault()`，把灵敏度常数收口在 `useCanvasViewport.ts` 真机微调 | `T005` 单测 + `T007` 真机 |
| 长短卡片混排与双向环路在密集排布时可能出现连线穿卡或药丸邻近（`OQ-002`） | 极端排版下可读性下降 | 使用 `ResizeObserver` 实时高度替代死值 `128px`，双向边沿法线 `±26px` 分离弧度并保留用户自由拖动卡片微调空间的流畅体验 | `T003` 单测 + `T007` 走查 |
| 前后端 `computeReadingOrder` / `computeGraphFingerprint` 若存在微小浮点或排序差异会导致下游 `F005` 缓存失效 | 后续切档误命中或误失效 | 使用规范化字符串输入 + 固定 FNV-1a/SHA-256 确定性哈希，并以共享黄金测试向量同时跑 Rust 与 Vitest 单元测试强校验输出逐字符相等 | `T001` / `T006` |
| 卡片拖动高频触发 SQLite 写入导致卡顿或撤销栈塞满中间帧 | 拖动手感掉帧、`⌘Z` 只能退回几像素 | 拖动中仅更新内存坐标，仅在 `mouseup` 且位移 `> 1px` 时提交一次 SQLite 更新并压入 1 条撤销记录 | `T002` / `T004` |

## 回退策略

- `LogicCanvas` 是在 `F002` `TopicWorkspaceView` 底座上按独立子模块（`LinkLayer`、`RelationWordPopover`、`useCanvasViewport`、`useCardMetrics`）增量叠加，任何单个交互子模块出现问题可独立回退对应文件而不破坏 `F002` 的卡片浏览与跨区拖放功能；
- 连线后端逻辑全部基于 `F002` 已落盘的 `links` 表，不涉及破坏性表结构迁移，可安全回退单次提交。

## 验收映射

| AC | Eval | 实现结果 | 最窄验证方法 | 预期证据 |
|---|---|---|---|---|
| AC-F003-001 | EV-F003-001 | 断网零 Key 下画布顶栏干净留白、空白右键仅 2 项；双击弹外 `20px`/内 `12px` 同心圆角输入卡（无直角焦点框、带标签联想与空/超限校验）；Mac 双指平移捏合缩放、全图居中适配与拖拽坐标重启持久化 | 运行 `CapsuleEditorCard` / `useCanvasViewport` Vitest 单测 + `cargo test storage::capsule` + 真机双模走查与重启核验 | 单测全绿、样式断言无直角 outline、重启后卡片内容/标签/坐标 100% 留存、双模截图无退化 |
| AC-F003-002 | EV-F003-002 | 右中/底中双磁吸锚点精准长出预览线且紧贴真实卡片边缘，松手建 `CONFIRMED` 实线并自动弹关系词下拉；拦自环（`ERR-CV-005`）、同向重边闪烁高亮（`ERR-CV-006`）、自定义词 1~12 字（`ERR-CV-008` 且不污染词库）；右键 `修改关系词 / 调换方向 / 断开` 正常生效且药丸 `whitespace-nowrap` | 运行 `cargo test storage::link` + 前端 `LinkLayer` / `RelationWordPopover` Vitest 测试 | 全部错误码精准命中、设置页词库条数不变、「调换方向」正确翻转并拦反向重复边、药丸防折行断言通过 |
| AC-F003-003 | EV-F003-003 | 4 卡核心图谱与 2 节点双向环路（`A→B` 与 `B→A`）下，双向边视觉错开不重叠，拓扑推荐阅读序号 `1..4` 实时稳定重算不死循环，前后端 `graph_fingerprint` 确定性逐字符一致 | 运行 `cargo test storage::graph` 与前端 `graph.test.ts`（共用黄金向量含 4 卡 + 双向环路）+ `LinkLayer` 双向错开断言 | Rust 与 Vitest 对相同输入输出完全一致的阅读序与指纹、变更任意有效内容/实线即产生不同指纹 |
| AC-F003-004 | EV-F003-004 | 悬停实线药丸点淡出 `×` 或右键「断开」记 `LK_DISCONNECTED` 并可经 `⌘Z` 完整复原实线与原关系词；已归档主题只读拦截 `ERR-CV-004`；`TP-INBOX` 不显示锚点与序号并拦截 `ERR-CV-012` | 运行 `cargo test storage::undo`（连线断开/翻转撤销）与 `ERR-CV-004`/`012` 守卫测试 + 前端交互测试 | 断开与撤销后数据库和界面均精确还原为原 `CONFIRMED` 实线与原词、`TP-0002` 与 `TP-INBOX` 拦截 100% 生效 |

用例定义将在后续通过 `$project-evals` 沉淀至 `evals/F003.json`；本轮规划阶段记录待绑定检查，实现后补齐真实命令与运行证据写入 `docs/verification/`。
