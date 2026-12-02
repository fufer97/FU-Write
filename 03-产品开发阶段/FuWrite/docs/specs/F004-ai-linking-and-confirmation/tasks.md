---
document: feature-tasks
feature: F004
status: in-progress
updated: "2026-12-02"
---

# F004 · AI 关联、实虚双态确认与最小上下文调度 任务

## 任务规则

- 一个 Task 交付一个可独立验证的结果，可以跨界面、内核、数据与测试。
- 不使用技术车道标签，不按固定分钟数拆分。
- 只有完成证据和最窄验证结果真实存在后才勾选。

## 任务清单

- [x] T001 实现单主题最小上下文序列化器、主题级 RAII 并发锁与「AI 关联」门禁服务
  - 来源：PSC-002, PSC-008, PSC-009, AC-F004-001, AC-F004-004
  - 依赖：无
  - 修改：`backend/src/ai/context.rs`、`backend/src/ai/lock.rs`、`backend/src/commands/ai_link.rs`
  - 完成证据：仅读取当前 `topic_id` 下 `ACTIVE` 胶囊、`CONFIRMED` 实线与只读预设关系词清单，强校验 0 字节泄漏其他主题或 `TP-INBOX`；实现按 `topic_id` 隔离的 RAII `ai_task_lock`（连点拦 `ERR-CV-007`，异常/超时析构必释锁）；落盘服务层门禁校验：`TP-INBOX`（`ERR-CV-012`）、`ARCHIVED`（`ERR-CV-004`）、0~1 张卡（`ERR-CV-003` 不联网）、`UNCONFIGURED`（返回 `ERR-CV-001` 对接 `F001` 3 行浮层续跑）与 `AUTH_FAILED`（透传 `ERR-ST-003`）
  - 验证：EV-F004-001, EV-F004-004；运行 `cargo test ai::context` 与 `cargo test ai::lock` 验证跨主题 0 泄漏、连点并发拦截与异常必释锁断言全绿

- [x] T002 实现「AI 关联」BYOK Prompt 编排、容错 JSON 提取与本地铁闸守卫（`ERR-CV-011`）
  - 来源：PSC-002, PSC-003, PSC-008, PSC-009, AC-F004-001, AC-F004-002, AC-F004-004
  - 依赖：T001
  - 修改：`backend/src/ai/link_prompt.rs`、`backend/src/ai/link_guard.rs`、`backend/src/commands/ai_link.rs`
  - 完成证据：构造「AI 关联」Prompt（声明原话与已锁定实线不可改动、优先选用设置页预设关系词并允许补充 ≤12 字自然短词、不请求坐标重排），经 `F001` 调度器 30s 硬超时调用第三方模型（断网/超时映射 `ERR-CV-002` 并释锁）；实现容错 JSON 解析与本地铁闸守卫 `ERR-CV-011`：丢弃任何修改 `raw_content`/坐标或删改既有实线的非法项，过滤自环/未知或跨主题 ID/同向重边及超 12 字空词；非法 JSON 或 0 条合法新建议安全释锁并返回轻提示「暂未发现新的关联建议」
  - 验证：EV-F004-001, EV-F004-002, EV-F004-004；运行 `cargo test ai::link_guard`（注入篡改原话/删实线/围栏 JSON/超长词/30s 超时 Mock Server）全部通过

- [x] T003 实现 `LayoutUndoSnap` 持久化、原地重跑清旧虚线与「保护已转正实线」撤销服务
  - 来源：PSC-002, PSC-003, PSC-004, PSC-007, AC-F004-002, AC-F004-003
  - 依赖：T002
  - 修改：`backend/src/storage/schema.sql`、`backend/src/storage/ai_layout.rs`、`backend/src/storage/undo.rs`、`backend/src/commands/ai_link.rs`
  - 完成证据：版本化新增 `layout_undo_snaps` 表（含兼容字段 `before_positions`、本轮新增虚线 ID、重跑清理的旧虚线 ID 及预留 `added_gap_ids`）；单事务实现：100% 保持全部卡片原坐标不动，先断开旧未确认 `AI_SUGGESTED` 虚线再写入新 `AI_SUGGESTED` 虚线与 `AI_LAYOUT_APPLIED` 日志；实现「撤销本次关联」仅撤回本次仍未确认的虚线并恢复重跑前旧虚线，严格保护既有实线与中途已转正实线，并同步纳入 `⌘Z` 撤销栈
  - 验证：EV-F004-002, EV-F004-003；运行 `cargo test storage::ai_layout` 验证重跑清旧、坐标零变动、保护中途已转正实线及 `⌘Z` 回退断言全绿

- [x] T004 实现画布顶栏/空白右键条件显隐挂载、原地虚线生长动效与行内 `✓`/`✕` 渲染
  - 来源：PSC-002, PSC-007, PSC-011, AC-F004-002, AC-F004-003, AC-F004-004
  - 依赖：T003
  - 修改：`frontend/src/components/LogicCanvas.tsx`、`frontend/src/components/LinkLayer.tsx`、`frontend/src/store/useWorkspaceStore.ts`
  - 完成证据：在 `LogicCanvas` 顶栏右侧按确认显隐规则挂载「AI 关联」（`TP-INBOX`/`ARCHIVED` 与活跃主题 `0~1` 张卡隐藏，`≥ 2` 张卡平滑浮现，空白右键同步按 `≥ 2` 张卡显隐「AI 关联」；含微角色 `idle ↔ thinking` 态与 `F001` 3 行浮层单槽续跑）；在卡片原坐标零位移的前提下，以天青蓝辅色（浅 `#2563EB` / 暗 `#60A5FA`）渲染虚线生长动效与药丸旁行内 `✓`/`✕`，强制 `whitespace-nowrap shrink-0`
  - 验证：EV-F004-002, EV-F004-004；运行前端 `LogicCanvas` 显隐与续跑 Vitest 测试，验证 `0/1/≥2` 卡显示状态、未配 Key 续跑与原地生长渲染全通过

- [x] T005 实现实虚双态转正（点 `✓`/改词/调换方向）、虚线右键 4 项与充能转实线微动效
  - 来源：PSC-002, PSC-003, PSC-004, PSC-007, PSC-011, AC-F004-003
  - 依赖：T004
  - 修改：`backend/src/storage/link.rs`、`frontend/src/components/LinkLayer.tsx`、`frontend/src/components/LogicCanvas.tsx`
  - 完成证据：虚线支持点 `✓`、点击药丸改关系词（1~12 字，非法拦 `ERR-CV-008`，不污染设置页词库）以及右键 4 项菜单（`确认关系 / 修改关系词 / 调换方向 / 断开`，其中改词与调换方向均自动转为 `CONFIRMED` 实线主色并永久锁定，调换撞反向边拦 `ERR-CV-006`）；转正播放充能转实线微动效与微音效，写 `LK_CONFIRMED` 日志、纳入 `⌘Z` 栈并即时刷新 `reading_order` 与 `graph_fingerprint`；点 `✕` 或右键「断开」轻柔消散并写 `LK_DISCONNECTED`
  - 验证：EV-F004-003；运行 `cargo test storage::link::confirm` 与前端虚线转正/右键菜单 Vitest 单测全绿

- [x] T006 实现底部按需确认/撤销浮条（「全部确认」与「撤销本次关联」）及自动收起闭环
  - 来源：PSC-002, PSC-004, PSC-007, PSC-011, AC-F004-003
  - 依赖：T005
  - 修改：`backend/src/commands/ai_link.rs`、`frontend/src/components/LogicCanvas.tsx`
  - 完成证据：仅当前活跃主题 `AI_SUGGESTED > 0` 时在画布底部居中浮现磨砂药丸条（`全部确认` + `撤销本次关联`，`whitespace-nowrap shrink-0`）；点击「全部确认」一次性锁定全部虚线为实线主色并写 `LK_ALL_CONFIRMED` 入 `⌘Z` 栈；点击「撤销本次关联」仅撤回未确认虚线并完整保留已转正实线；无论点「全部确认」、点「撤销本次关联」还是逐条处理完最后一条虚线，底部浮条均自动清爽收起，且全程保持右侧成文区留白不自动触发成文
  - 验证：EV-F004-003；运行前端底部浮条状态机与自动收起 Vitest 单测，验证中途转正保护与归零收起断言全通过

- [ ] T007 完成 F004 隔离抓包、篡改守卫、故障注入与真机双模端到端验收并留档验证证据
  - 来源：PSC-002, PSC-003, PSC-004, PSC-007, PSC-008, PSC-009, PSC-011, AC-F004-001, AC-F004-002, AC-F004-003, AC-F004-004
  - 依赖：T006
  - 修改：`docs/verification/F004-verification.md`
  - 完成证据：完成 `AC-F004-001`~`004` 全部自动化测试（抓包 0 泄漏断言、篡改回包 `ERR-CV-011`、保护式撤销、并发锁 `ERR-CV-007` 与 30s 超时 `ERR-CV-002` 故障注入）；真机接入真实 BYOK 模型验证 JSON 结构化输出与预设关系词命中稳定性（关闭 `OQ-001`），并在浅/暗双模下用多卡画布走查原地虚线视觉可读性（关闭 `OQ-002`），真实命令与结果落盘至 `docs/verification/F004-verification.md`
  - 验证：EV-F004-001 ~ EV-F004-004；执行全量 Rust 与前端测试套件、抓包/篡改守卫测试及真机浅/暗双模走查，确保 0 失败项

## Task 数量复核

- 任务总数：7
- 原因：不适用；任务总数位于 6~18 的合理区间，每条任务均对应单一可独立验证的结果。

## 执行记录

| 日期 | 状态变化 | 完成证据 | 偏差/剩余项 |
|---|---|---|---|
| 2026-12-02 | planned | `spec.md`、`plan.md`、`tasks.md` 三件套已按确认方案落盘并通过就绪校验 | 本轮仅完成规划文档，未编写业务代码；待验证项 `OQ-001`（多模型真实 JSON 稳定率与预设词命中校准）与 `OQ-002`（多卡原地虚线浅/暗双模视觉密度走查）保留至实现阶段关闭 |
| 2026-12-02 | in-progress | 代码实现、Rust/Vitest 自动化测试、Evals 绑定与 `FuWrite.app` 打包通过（见 `docs/verification/F001-F007-verification.md`） | `T007` 含真机 Keychain/通知/触控板走查或真实 BYOK API 实测，待用户授权与真机确认 |
