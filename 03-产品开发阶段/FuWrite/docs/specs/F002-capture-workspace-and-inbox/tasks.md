---
document: feature-tasks
feature: F002
status: in-progress
updated: "2026-12-02"
---

# F002 · 捕获入口、主题工作区与双向暂存流转 任务

## 任务规则

- 一个 Task 交付一个可独立验证的结果，可以跨界面、内核、数据与测试。
- 不使用技术车道标签，不按固定分钟数拆分。
- 只有完成证据和最窄验证结果真实存在后才勾选。

## 任务清单

- [x] T001 扩展本地 SQLite 胶囊/标签/关联表与主题工作区原子事务服务
  - 来源：PSC-001, PSC-002, PSC-003, PSC-004, PSC-008, PSC-010, AC-F002-001, AC-F002-002, AC-F002-003, AC-F002-005
  - 依赖：无
  - 修改：`backend/src/storage/schema.sql`、`backend/src/storage/workspace.rs`、`backend/src/storage/capsule.rs`、`backend/src/storage/trash.rs`、`backend/src/commands/workspace.rs`
  - 完成证据：在 F001 数据底座上版本化建齐 `capsules`、`tags`、`capsule_tags` 及预留 `links`/`gap_marks`/`interview_sessions` 表；实现主题与胶囊 CRUD、排序 `sort_order` 持久化（新建与恢复默认插第 2 位）、乐观锁冲突拦截（`ERR-WK-007`）、`TP-INBOX` 不可毁损拦截（`ERR-WK-002`）、归档只读拒写（`ERR-WK-003`）、新入暂存区自动防重叠网格坐标、软删除入 30 天废纸篓及单卡回落 `TP-INBOX` 恢复、彻底删除物理 `PURGED` 不复用编码，以及 `module_code = WK` 脱敏 `LocalAuditLog`
  - 验证：EV-F002-002, EV-F002-003, EV-F002-005；运行 `cargo test storage::workspace`、`cargo test storage::capsule`、`cargo test storage::trash` 验证全部状态机、边界错误码与原子事务断言全绿

- [x] T002 实现 macOS 顶部极简小毛笔 Tray、主窗口隐藏常驻、居中偏上速记窗与系统通知横幅
  - 来源：PSC-001, PSC-007, PSC-008, PSC-010, PSC-011, AC-F002-001
  - 依赖：T001
  - 修改：`backend/Cargo.toml`、`backend/tauri.conf.json`、`backend/src/macos/tray.rs`、`backend/src/macos/quick_capture.rs`、`frontend/src/QuickCaptureApp.tsx`、`frontend/src/lib/ipc.ts`
  - 完成证据：注册仅含小毛笔图标的 macOS 原生 Tray（下拉 `输入灵感 / 打开主窗口 / 退出`，无多余文字且不注册全局快捷键）；拦截主窗口红叉关闭改为隐藏常驻，仅「退出」或 `⌘Q` 彻底退出；接入 `tauri-plugin-notification`；实现屏幕正中偏上无框独立速记窗（默认「暂无主题（自由暂存区）」，仅列活跃主题；最多 10 个标签含高频联想；正文 ≤5000 字；拦截 `ERR-WK-001`/`005`/`006`；失焦或 `Esc` 收起并保留草稿；保存后清空草稿立即收起、推送 macOS 右上角系统通知横幅并刷新主窗口，系统通知受限时主窗口轻 Toast 兜底）
  - 验证：EV-F002-001；运行前端速记边界校验 Vitest 测试与 `cargo test macos::` 断言 0 网络请求、边界拦截与通知兜底逻辑全绿

- [x] T003 实现冷启动默认落位「自由暂存区」、左侧工作区拖拽排序与废纸篓二次确认弹窗
  - 来源：PSC-001, PSC-002, PSC-003, PSC-004, PSC-007, PSC-010, PSC-011, AC-F002-002, AC-F002-003
  - 依赖：T001
  - 修改：`frontend/src/store/useWorkspaceStore.ts`、`frontend/src/components/WorkspaceSidebar.tsx`、`frontend/src/components/TrashModal.tsx`、`frontend/src/components/ConfirmDialog.tsx`、`frontend/src/components/AppShell.tsx`
  - 完成证据：冷启动及彻底退出重开均默认定位「自由暂存区（`TP-INBOX`）」（零演示/示例主题），隐藏后由小毛笔「打开主窗口」保留会话主题；侧栏固定 `220px`（可折 `44px`），第 1 位永久锁定 `自由暂存区`（无删/归档/重命名入口），第 2 位起活跃主题支持上下拖拽排序持久化 `Topic.sort_order`、双击/右键重命名（空兜底「未命名主题」、超 60 字拦 `ERR-WK-005`）、归档/恢复与软删除；底部折叠「已归档」与「废纸篓」弹窗（彻底删除与清空须经二次确认）衔接 F001 浅/暗切换与设置按钮；侧栏暂存区与活跃主题项注册为跨区拖放接收热区
  - 验证：EV-F002-002, EV-F002-003；运行前端侧栏排序、归档恢复与废纸篓二次确认 Vitest 单测，验证重启保留 `sort_order` 与冷启动默认落位 `TP-INBOX`

- [x] T004 实现「自由暂存区」无限画布视图、拉框多选「以此新建主题」与极简右键菜单
  - 来源：PSC-002, PSC-003, PSC-004, PSC-007, PSC-011, AC-F002-004
  - 依赖：T003
  - 修改：`frontend/src/components/InboxCanvas.tsx`、`frontend/src/components/CapsuleEditorCard.tsx`、`frontend/src/components/AppShell.tsx`
  - 完成证据：`TP-INBOX` 主视图沿用自由摆放无限画布（支持新入卡自动防重叠网格落位、卡片自由拖动/编辑、缩放与适配视图，无顶部筛选栏且严格隐藏连线/AI/拆解入口）；支持鼠标拉框多选 1~N 张胶囊浮出底部工具条「以此新建主题」（0 条拦截 `ERR-WK-004`，新建主题自动插至第 2 位并迁入所选胶囊）、「移动到 →」与「删除」；单卡右键严格保持极简 3 项：`编辑`、`复制副本`（原地错位生成独立副本，编辑互不联动）、`删除`
  - 验证：EV-F002-004；运行前端 `InboxCanvas` Vitest 单测，验证拉框多选建主题、0 条拦截、右键仅含 3 项及副本独立编辑互不联动断言通过

- [x] T005 实现通用纯本地 0 API 相关匹配引擎与活跃主题右下角悬浮暂存小窗
  - 来源：PSC-003, PSC-007, PSC-008, PSC-011, AC-F002-004
  - 依赖：T003
  - 修改：`frontend/src/utils/localMatch.ts`、`frontend/src/components/InboxDrawer.tsx`
  - 完成证据：替换原型硬编码词表，实现跨题材通用的纯本地相关匹配算法（共同标签 Jaccard + 主题标题/已有胶囊与暂存胶囊的中英文词段/2-gram 重合度打分，0 网络请求）；活跃主题右下角悬浮按钮展开 `280×440` 纵向手牌抽屉（已归档主题隐藏），支持**多标签交集筛选**、关键词搜索、本地相关星标前置、速度耦合微倾拖入画布默认「移动」（中途松手弹回零写入）与精简 3 项右键菜单（`移动到当前主题 / 复制副本 / 删除`），小窗不放「以此新建主题」
  - 验证：EV-F002-004；运行 `localMatch` 跨领域语料单测与 `InboxDrawer` Vitest 测试，验证多标签交集收敛、0 网络请求、单归属移动与右键复制副本独立性

- [x] T006 实现活跃主题轻量卡片底座、全向跨区拖放与单事务原子解绑
  - 来源：PSC-002, PSC-003, PSC-004, PSC-007, PSC-011, AC-F002-003, AC-F002-005
  - 依赖：T004, T005
  - 修改：`frontend/src/components/TopicWorkspaceView.tsx`、`frontend/src/components/WorkspaceSidebar.tsx`、`backend/src/storage/capsule.rs`
  - 完成证据：为活跃主题落地与 `F003` 同源的轻量卡片容器（承接小窗拖入坐标落位、卡片拖动、极简 3 项右键 `编辑 / 复制副本 / 删除`，已归档主题只读展示「已归档 + 恢复」且右键不弹出写操作菜单）；打通全向跨区拖放——卡片可拖至右下角「自由暂存区」按钮/小窗、左侧栏「自由暂存区」或左侧栏「任意活跃主题」（悬停磁吸点亮，拖至已归档主题弹回提示 `ERR-WK-003`），松手单事务原子解绑关联 `LK`/`GapMark`/`IV` 并迁移，弹 Toast + `[撤销]`；打通「右键复制副本 → 拖至其他主题」完整流转
  - 验证：EV-F002-003, EV-F002-005；运行前后端集成测试覆盖归档拖入拦截 `ERR-WK-003`、复制副本跨区移动以及带预埋连线与缺口卡片拖回暂存区原子解绑断言

- [x] T007 实现全局 `⌘Z` 撤销栈与反向拖回原位复原（坐标 + 关联连线完整还原）
  - 来源：PSC-004, PSC-007, AC-F002-003, AC-F002-005
  - 依赖：T006
  - 修改：`backend/src/storage/undo.rs`、`backend/src/commands/undo.rs`、`frontend/src/store/useUndoStore.ts`、`frontend/src/components/AppShell.tsx`
  - 完成证据：将 `CP_CREATED`、`CP_MOVED`（保存拖拽前原坐标 `(pos_x, pos_y)` 与被解绑 `LK`/`GapMark`/`IV` IDs）、`CP_COPIED`、`TP_CREATED_FROM_CPS`、`TP_ARCHIVED`/`RESTORED`、`ENTITY_TRASHED` 统一纳入会话级 `⌘Z` 撤销栈（彻底删除不入栈，输入框聚焦时让位文本编辑撤销）；实现 Toast「撤销」与 `⌘Z` 双向触发，确保跨区移出/拖回暂存区的胶囊撤销后原位回到拖拽前坐标并完整还原所有连线
  - 验证：EV-F002-003, EV-F002-005；运行 `cargo test storage::undo`（验证 `(360, 220)` 与 `LK-0001` 完整复原及删除主题撤销还原）与前端 `⌘Z`/Toast 单测全绿

- [ ] T008 完成 F002 全离线端到端验收、真机菜单栏/双模走查并记录验证证据
  - 来源：PSC-001, PSC-002, PSC-003, PSC-004, PSC-007, PSC-008, PSC-010, PSC-011, AC-F002-001, AC-F002-002, AC-F002-003, AC-F002-004, AC-F002-005
  - 依赖：T002, T007
  - 修改：`docs/verification/F002-verification.md`
  - 完成证据：在断网且未配 Key 环境下完成 `AC-F002-001`~`AC-F002-005` 全量自动化与真机端到端走查：核验右上角极简小毛笔与居中速记窗系统通知横幅（关闭 `OQ-001`）、红叉隐藏常驻与彻底退出重开默认定位 `TP-INBOX`、侧栏拖拽排序重启持久化、多标签交集筛选与多领域通用纯本地相关匹配效果（关闭 `OQ-002`）、极简右键菜单、跨区拖放原子解绑与 `⌘Z` 原位复原，以及 0 后台网络请求与脱敏 `LocalAuditLog` 留痕，并落盘真实命令与结果于 `docs/verification/F002-verification.md`
  - 验证：EV-F002-001 ~ EV-F002-005；执行完整 Rust 与前端测试套件、0 网络请求断言与真机浅/暗双模界面走查，确保 0 失败项

## Task 数量复核

- 任务总数：8
- 原因：不适用；任务总数位于 6~18 的合理区间，每条任务均对应单一可独立验证的业务或端到端结果。

## 执行记录

| 日期 | 状态变化 | 完成证据 | 偏差/剩余项 |
|---|---|---|---|
| 2026-12-02 | planned | `spec.md`、`plan.md`、`tasks.md` 三件套已按确认方案落盘并通过就绪校验 | 本轮仅完成规划文档与架构通知插件同步，未编写业务代码；待验证项 `OQ-001`（真机系统通知权限/免打扰兜底）与 `OQ-002`（跨领域纯本地相关匹配阈值校准）保留至实现阶段关闭 |
| 2026-12-02 | in-progress | 代码实现、Rust/Vitest 自动化测试、Evals 绑定与 `FuWrite.app` 打包通过（见 `docs/verification/F001-F007-verification.md`） | `T008` 含真机 Keychain/通知/触控板走查或真实 BYOK API 实测，待用户授权与真机确认 |
