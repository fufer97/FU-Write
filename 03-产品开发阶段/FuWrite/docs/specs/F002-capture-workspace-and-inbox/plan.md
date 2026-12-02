---
document: feature-plan
feature: F002
status: ready
updated: "2026-12-02"
---

# F002 · 捕获入口、主题工作区与双向暂存流转 实施计划

## 现有上下文与复用

- **当前实现与前置依赖**：本 Feature 承接 `F001` 搭建的 Tauri v2 + React/Tailwind 桌面应用外壳、本地 SQLite（WAL）持久化、不可变编码发号器、`LocalAuditLog`、侧栏底部「浅/暗一键切换 + 设置」及轻音效底座；当前项目代码尚未进入实现阶段，上游高保真原型位于 `../Raw/5-前端原型/`。
- **直接复用点**：
  - `../Raw/5-前端原型/src/components/MacMenuBar.tsx`：仅提取其「输入灵感」速记表单布局、标签高频联想与空正文抖动反馈，移植到独立的 Tauri 无框居中偏上窗口；**彻底移除**模拟顶部 28px 假黑条与 `DemoPreset` 演示切换器；
  - `../Raw/5-前端原型/src/components/WorkspaceSidebar.tsx`：复用 `220px ↔ 44px` 折叠骨架、置顶 `自由暂存区`、底部折叠 `已归档` 与 `废纸篓` 列表弹窗、右键上下文菜单与二次确认流程，增量补齐活跃主题上下拖拽排序（`Topic.sort_order`）及左侧栏全向跨区拖放接收热区；
  - `../Raw/5-前端原型/src/components/InboxDrawer.tsx`：复用 `280×440` 纵向手牌抽屉、速度耦合微倾拖拽手感、磁吸接收反馈与极简 3 项右键菜单（`移动到当前主题 / 复制副本 / 删除`），将单选标签升级为**多标签交集筛选**，并接入新的通用纯本地相关匹配引擎；
  - `../Raw/5-前端原型/src/components/LogicCanvas.tsx`：提取「自由暂存区」无限画布与鼠标拉框多选底部工具条（`以此新建主题 / 移动到 → / 删除`）、极简单卡右键菜单（`编辑 / 复制副本 / 删除`）及活跃主题卡片容器与双向拖拽热区判定逻辑（为 `F003` 无缝升级完整手连画布铺路）。
- **必须替换的原型局限**：
  - `../Raw/5-前端原型/src/utils/graph.ts` 中的 `isLocallyRelevant` 写死了 10 个演示关键词，正式实现必须替换为独立纯函数 `localMatch.ts`（共同标签 Jaccard + 通用中英文词段/2-gram 重合度打分，0 联网）；
  - 原型内存态状态与 `MacMenuBar` 假顶栏全部替换为真实 SQLite 事务、乐观锁与 macOS 原生 Tray + `tauri-plugin-notification`。
- **必须保持的 Product Spec 合同**：PSC-001, PSC-002, PSC-003, PSC-004, PSC-007, PSC-008, PSC-010, PSC-011。

## 影响范围

| 路径/模块 | 当前职责 | 计划变化 | 对应 AC |
|---|---|---|---|
| `backend/src/storage/`（`schema.sql`、`workspace.rs`、`capsule.rs`、`trash.rs`、`undo.rs`）与 `backend/src/commands/workspace.rs`、`undo.rs` | F001 已建 `topics`/`trash_items`/`local_audit_logs` 基础表 | 扩展 `capsules`、`tags`、`capsule_tags` 及预留 `links`/`gap_marks`/`interview_sessions` 关联表；实现主题/胶囊全生命周期事务、排序 `sort_order`、乐观锁（`ERR-WK-007`）、`TP-INBOX` 与归档保护（`ERR-WK-002`/`003`）、跨区原子解绑、30 天废纸篓恢复/彻底删除、撤销快照与 `WK` 审计日志 | AC-F002-001, AC-F002-002, AC-F002-003, AC-F002-005 |
| `backend/Cargo.toml`、`backend/tauri.conf.json`、`backend/src/macos/`（`tray.rs`、`quick_capture.rs`）与 `frontend/src/QuickCaptureApp.tsx` | 仅含主窗口基础配置 | 注册 macOS 原生 Tray（仅小毛笔图标 + `输入灵感 / 打开主窗口 / 退出`，无全局快捷键）；拦截主窗口红叉关闭为隐藏常驻；接入 `tauri-plugin-notification`；实现屏幕正中偏上独立无框速记窗、失焦保留草稿、输入边界校验（`ERR-WK-001`/`005`/`006`）与保存发系统通知横幅 | AC-F002-001, AC-F002-002 |
| `frontend/src/store/useWorkspaceStore.ts`、`useUndoStore.ts`、`frontend/src/components/WorkspaceSidebar.tsx`、`TrashModal.tsx`、`ConfirmDialog.tsx`、`AppShell.tsx` | F001 极简空态外壳 | 落地冷启动默认进入 `TP-INBOX`（零示例数据）、隐藏再开保留会话主题；落地侧栏第 1 位锁定暂存区 + 第 2 位起活跃主题上下拖拽排序（新建/恢复默认插第 2 位）+ 折叠归档/废纸篓弹窗 + 左侧栏全向拖放接收热区 + 全局 `⌘Z` 与 Toast 撤销 | AC-F002-002, AC-F002-003, AC-F002-005 |
| `frontend/src/components/InboxCanvas.tsx`、`CapsuleEditorCard.tsx` | 无 | 实现「自由暂存区」自由摆放无限画布（新入卡自动防重叠网格坐标）、鼠标拉框多选底部条（`以此新建主题` 含 `ERR-WK-004` / `移动到 →` / `删除`）与极简单卡右键菜单（`编辑 / 复制副本 / 删除`） | AC-F002-004 |
| `frontend/src/utils/localMatch.ts`、`frontend/src/components/InboxDrawer.tsx`、`TopicWorkspaceView.tsx` | 无 | 实现通用纯本地 0 API 相关匹配引擎与活跃主题右下角 `280×440` 悬浮暂存小窗（多标签交集筛选 + 搜索 + 拖入移动 + 右键 `移动到当前主题 / 复制副本 / 删除`）；构建与 `F003` 同源的活跃主题轻量卡片工作区（含全向跨区拖放、已归档只读保护与右键极简 3 项） | AC-F002-003, AC-F002-004, AC-F002-005 |

## 实现方案

### 1. 本地存储扩展与原子事务契约（`backend/src/storage/`）
- **表结构增量迁移**：在 F001 `schema.sql` 基础上版本化追加 `capsules`（`capsule_id`、`topic_id`、`raw_content`、`char_count`、`pos_x`、`pos_y`、`source_type`、`origin_capsule_id`、`status`、`version`、`created_at`、`updated_at`）、`tags`（`tag_id`、`name` 唯一索引）、`capsule_tags`（联合主键），以及为跨区原子解绑与下游 `F003`/`F007` 预留结构的 `links`、`gap_marks`、`interview_sessions`。
- **防重叠落位策略**：通过菜单栏速记写入 `TP-INBOX` 或活跃主题、或右键原地「复制副本」时，服务层按目标容器当前活跃卡片分布自动分配非重叠初始坐标（暂存区采用 3 列等距网格顺序排布；原地副本采用 `(+28, +28)` 轻错位），确保卡片清晰可见且随时可自由拖动。
- **排序与置顶语义**：`Topic.sort_order` 采用整型序列（`TP-INBOX` 固定占位第 1 位不参与排序）；新建主题、拉框「以此新建主题」及从归档/废纸篓恢复的活跃主题统一赋予最小 `sort_order`（插在「自由暂存区」正下方第 2 位）；用户拖拽重排时以单事务批量更新受影响活跃主题的 `sort_order`。
- **全向跨区迁移原子解绑与乐观锁**：任意 `move_capsule(capsule_id, to_topic_id, expected_version, orig_pos, target_pos)` 在单事务内校验源/目标合法性（目标不可为 `ARCHIVED` → `ERR-WK-003`；版本不匹配 → `ERR-WK-007`），更新 `CP.topic_id` 与新坐标；若源主题为普通活跃主题，同步将该胶囊全部未断开 `links` 置 `DISCONNECTED`、关联 `OPEN` 态 `gap_marks` 置 `DISMISSED`、活跃 `interview_sessions` 置 `COMPLETED`，返回包含 `orig_pos` 与全部被解绑 IDs 的 `UndoPayload`，写入脱敏 `LocalAuditLog`（`module_code = WK`, `action = CP_MOVED`）。

### 2. macOS 原生小毛笔、窗口常驻与居中偏上速记窗（`backend/src/macos/` + `frontend/`）
- **原生菜单栏 Tray**：利用 Tauri v2 `TrayIconBuilder` 注册纯图标小毛笔（macOS template icon 适配浅/暗系统栏，不带文字），挂载 3 项原生菜单：`输入灵感`、`打开主窗口`、`退出`，严守一期不注册全局快捷键。
- **主窗口常驻与冷启动口径**：监听主窗口 `CloseRequested` 事件改为 `window.hide()` 保持小毛笔常驻后台；仅点击菜单「退出」或按 `⌘Q` 真正退出进程。应用冷启动初始化默认定位 `TP-INBOX`（零演示数据）；主窗口隐藏后点击「打开主窗口」仅 `show()` + `set_focus()`，保留用户当前会话的主题上下文。
- **居中偏上速记独立窗 + 系统通知**：独立 Tauri WebView 窗口（`360×268`、无装饰无标题栏、置顶浮层，按主屏幕工作区计算正中偏上坐标），挂载精简入口 `QuickCaptureApp.tsx`。监听失焦事件与 `Esc` 仅隐藏窗口并保留表单草稿；保存前执行空正文（`ERR-WK-001`）、5000 字（`ERR-WK-005`）、10 标签（`ERR-WK-006`）校验；落盘成功后清空草稿、立即隐藏速记窗、调用 `tauri-plugin-notification` 推送 macOS 右上角系统通知横幅（权限受拒或专注模式静默吞错并由主窗口轻 Toast 兜底），同时 emit 事件通知主窗口增量刷新。

### 3. 左侧工作区、暂存区无限画布与极简右键（`frontend/src/components/`）
- **左侧工作区（`WorkspaceSidebar.tsx`）**：固定 `220px`（可折 `44px`），第 1 位永久固定「自由暂存区」（不渲染删除/归档/重命名入口）；第 2 位起活跃主题支持指针/HTML5 上下拖拽排序并实时绘制插入线；每个活跃主题项与置顶「自由暂存区」均标记 `data-drop-topic-id` 接收画布拖来卡片（已归档项标记只读，松手弹回并提示 `ERR-WK-003`）。
- **自由暂存区无限画布（`InboxCanvas.tsx`）**：沿用原型自由无限画布与点阵背景、缩放/适配控件，不设顶部筛选栏、不渲染连线/AI/拆解入口；空白处左键拖拽拉框多选 1~N 张胶囊，底部居中浮出药丸条：`已选 N | 以此新建主题 | 移动到 → | 删除`（未选兜底 `ERR-WK-004`）；单卡右键严格收敛为 3 项：`编辑`、`复制副本`、`删除`。
- **废纸篓弹窗（`TrashModal.tsx`）**：展示软删除主题与胶囊摘要及剩余天数（30 天保留），支持一键「恢复」（单卡原主题已删/已归档自动回落 `TP-INBOX` 并轻提示），「彻底删除」与顶部「清空」均强制走 `ConfirmDialog` 二次确认。

### 4. 活跃主题卡片底座、通用纯本地匹配与悬浮暂存小窗
- **通用纯本地匹配引擎（`localMatch.ts`）**：以纯函数方式在本地对 `TP-INBOX` 每条活跃胶囊评分：① 与当前主题已有胶囊共享 `Tag` 按 Jaccard 系数加权；② 对当前主题标题与已有胶囊正文提取中英文词段/中文 2-gram（去除常见虚词停用词）并与暂存胶囊正文+标签计算重合度；超过阈值即标记 `isRelevant = true` 在小窗标星前置，全程 **0 网络请求**。
- **悬浮暂存小窗（`InboxDrawer.tsx`）**：仅活跃普通主题右下角渲染（已归档主题隐藏）。顶部保留关键词搜索框与横向标签药丸，升级为**多标签交集筛选**（维护 `selectedTagIds: string[]`，点选切换亮灭）；卡片拖出带速度耦合微倾手感，落入画布有效区执行移动，中途松手平滑弹回零写入；右键单卡精简 3 项：`移动到当前主题`、`复制副本`（直接复制独立新卡落入当前主题画布，原件留暂存区）、`删除`；小窗不放「以此新建主题」。
- **活跃主题轻量卡片底座（`TopicWorkspaceView.tsx`）**：与 `F003` 共用卡片坐标系、缩放和平移容器结构，F002 阶段支持小窗拖入落位、卡片自由拖动、右键极简 3 项（`编辑 / 复制副本 / 删除`，已归档主题只读不弹写操作菜单）以及**全向跨区拖放**（拖至右下角暂存区按钮/小窗、左侧栏暂存区或左侧栏任意活跃主题，悬停磁吸高亮，松手原子解绑迁移）。

### 5. 全局 `⌘Z` 撤销栈与与下游 `F003`/`F007` 协同边界
- 会话级撤销栈（`useUndoStore.ts` + `backend/src/storage/undo.rs`）统一收纳 `CP_CREATED`、`CP_MOVED`、`CP_COPIED`、`TP_CREATED_FROM_CPS`、`TP_ARCHIVED`/`RESTORED`、`ENTITY_TRASHED`（上限 50 步）；当焦点位于 `INPUT`/`TEXTAREA` 时 `⌘Z` 让位文本编辑，非输入态触发业务撤销；Toast 内「撤销」按钮直连同一撤销命令。
- **可单独优化**：`localMatch.ts` 打分权重与停用词表、自动网格落位间距、抽屉与磁吸微动效曲线。
- **需协调上下游**：`capsules`/`links`/`gap_marks`/`interview_sessions` 基础表字段、`TopicWorkspaceView` 的画布坐标/拖拽接口以及 `move_capsule` 级联解绑/撤销契约需向 `F003`、`F007` 保持向后兼容。

## 实施顺序

1. **数据库扩展与核心工作区事务**（`T001`）：扩展 SQLite 表结构并实现主题/胶囊全生命周期、排序、跨区原子解绑、废纸篓与乐观锁服务。
2. **原生小毛笔 Tray、居中速记窗与系统通知**（`T002`）：打通 macOS 原生菜单栏、红叉隐藏常驻、屏幕正中偏上无框速记窗、边界校验与通知横幅。
3. **冷启动落位、侧栏拖拽排序与废纸篓界面**（`T003`）：实现冷启动定位 `TP-INBOX`、侧栏第 2 位起拖拽排序持久化、归档/恢复与废纸篓二次确认弹窗。
4. **自由暂存区无限画布与批量新建主题**（`T004`）：实现暂存区防重叠无限画布、拉框多选「以此新建主题」与极简 3 项右键菜单。
5. **通用纯本地匹配引擎与悬浮暂存小窗**（`T005`）：替换原型硬编码匹配词表，落地多标签交集筛选、标星前置、拖入移动与小窗右键复制副本。
6. **活跃主题卡片底座与全向跨区拖放解绑**（`T006`）：构建 `F003` 同源卡片容器，打通拖回暂存区/拖至任意活跃主题的磁吸反馈、归档拦截与原子解绑。
7. **全局 `⌘Z` 撤销栈与原位完整复原**（`T007`）：串通全部可逆动作与 Toast/`⌘Z` 双向撤销，验证坐标与被断开连线 100% 还原。
8. **离线端到端验收与真机走查**（`T008`）：断网零 Key 环境跑通 `AC-F002-001`~`005`、关闭 `OQ-001`/`OQ-002` 并落盘 `docs/verification/F002-verification.md`。

## 依赖与风险

| 依赖/风险 | 影响 | 应对 | 验证时机 |
|---|---|---|---|
| 未签名开发态 `.app` 首次发 macOS 系统通知可能被系统弹窗拦截或处于专注模式（`OQ-001`） | 通知横幅可能未弹出 | 通知调用与 SQLite 落盘完全解耦，权限受拒静默吞错并在主窗口可见时同步补轻 Toast 兜底；自动化测试通过通知适配层替身断言调用 | `T002` 单测 + `T008` 真机 |
| 通用纯本地 0 API 相关匹配在不同题材下召回率过松或过严（`OQ-002`） | 小窗「本地相关」星标出现误报或漏报 | 独立封装 `localMatch.ts`，以多领域测试样本（科技、生活、复盘、读书）固化单元测试，后续可独立微调权重与停用词不影响业务代码 | `T005` 单测 + `T008` 实测 |
| Tauri 多窗口（独立速记窗 ↔ 主窗口）事件同步与 macOS 多显示器居中坐标偏差 | 速记保存后主窗口计数延迟，或外接屏弹窗跑偏 | 使用 Tauri 全局事件广播刷新主窗口，依据当前激活显示器（`current_monitor`）工作区动态计算正中偏上坐标 | `T002` / `T008` 真机 |
| `F002` 阶段 `F003` 尚未实现连线 UI，如何真实校验「反向拖回解绑连线并 `⌘Z` 还原」 | 容易流于表面验证 | 在 `T001` 真实落地 `links`/`gap_marks`/`interview_sessions` 表结构与级联解绑/还原事务，通过 Rust 与前端集成测试预埋 `LK-0001` 与缺口记录完成真实事务校验 | `T001` / `T006` / `T007` |

## 回退策略

- 新增表结构（`capsules`/`tags`/`capsule_tags`/`links`/`gap_marks`/`interview_sessions`）通过幂等版本化迁移脚本追加，迁移失败时保留 F001 既有 `data.sqlite` 不做破坏性改动并提示 `ERR-ST-012`；
- macOS 原生 Tray 与 `tauri-plugin-notification` 封装于独立模块 `backend/src/macos/`，若系统插件 API 出现版本兼容问题可单模块隔离修复或降级到窗口轻 Toast，不影响本地 SQLite 读写与主窗口工作区；
- 前端按组件职责（`InboxCanvas` / `InboxDrawer` / `TopicWorkspaceView` / `WorkspaceSidebar`）解耦，单模块交互异常可局部回退对应提交而不影响 F001 底座。

## 验收映射

| AC | Eval | 实现结果 | 最窄验证方法 | 预期证据 |
|---|---|---|---|---|
| AC-F002-001 | EV-F002-001 | macOS 右上角仅小毛笔 Tray（3 项下拉、无全局快捷键）、红叉隐藏常驻、居中偏上无框速记窗、失焦保草稿、输入校验（`ERR-WK-001`/`005`/`006`）、保存收起发系统通知横幅且 0 网络请求 | 运行前端速记单测 + `cargo test macos::` / `storage::capsule` + 真机断网实测小毛笔速记并验证网络请求数为 0 | 单测与日志全绿、数据库新增 `CP-*` 与 `CP_CREATED` 审计记录、真机截图确认状态栏无多余文字及通知/兜底生效 |
| AC-F002-002 | EV-F002-002 | 冷启动与重启默认定位「自由暂存区（`TP-INBOX`）」（零示例数据），隐藏再开保留会话主题；侧栏第 1 位锁定暂存区，第 2 位起活跃主题支持上下拖拽排序并持久化 `Topic.sort_order` | 运行前端侧栏排序测试 + `cargo test storage::workspace::reorder` + 真机拖拽排序后彻底退出再重启核查 | 重启后默认选中 `TP-INBOX`、活跃主题顺序与退出前完全一致、`topics.sort_order` 落盘校验通过 |
| AC-F002-003 | EV-F002-003 | `TP-INBOX` 无删/归档/重命名入口且服务层拦 `ERR-WK-002`；已归档主题只读拒写（`ERR-WK-003`）且右键无写操作菜单；软删除入 30 天废纸篓可 `⌘Z`/按钮恢复（单卡回落 `TP-INBOX`、恢复主题插第 2 位），彻底删除须二次确认且编码永不复用 | 运行 `cargo test storage::trash` + 前端归档只读/废纸篓弹窗单测 | 全部边界错误码精准命中、删除后 `⌘Z` 完整还原旗下数据、彻底删除后再新建编码递增不复用 |
| AC-F002-004 | EV-F002-004 | 自由暂存区无限画布拉框多选「以此新建主题」（0 条拦 `ERR-WK-004`，单卡右键极简 3 项）；活跃主题右下角悬浮小窗支持多标签交集筛选、通用纯本地 0 API 相关匹配标星前置、拖入单归属移动与右键「复制副本」独立编辑 | 运行 `localMatch` 多领域单测 + `InboxCanvas`/`InboxDrawer` Vitest 测试 + 网络调用 0 次断言 | 多标签交集收敛正确、跨领域语料匹配通过且 0 网络请求、移动后暂存区移除、复制副本独立修改不影响原件 |
| AC-F002-005 | EV-F002-005 | 画布胶囊拖至右下角暂存区、左侧栏暂存区或左侧栏任意活跃主题松手时原子解绑关联 `LK`/`GapMark`/`IV` 并写 `CP_MOVED`；点 Toast「撤销」或按 `⌘Z` 原位恢复坐标与连线；右键「复制副本 → 拖至其他主题」完整保原件 | 运行 `cargo test storage::undo`（预埋 `(360, 220)` 与 `LK-0001`、缺口记录）+ 前端跨区拖放与 `⌘Z` 集成测试 | 拖放后 `LK-0001` 为 `DISCONNECTED`、`GapMark` 为 `DISMISSED`；撤销后卡片精准回到 `(360, 220)` 且 `LK-0001` 恢复 `CONFIRMED` |

用例定义将在后续通过 `$project-evals` 沉淀至 `evals/F002.json`；本轮规划阶段记录待绑定检查，实现后补齐真实命令与运行证据写入 `docs/verification/`。
