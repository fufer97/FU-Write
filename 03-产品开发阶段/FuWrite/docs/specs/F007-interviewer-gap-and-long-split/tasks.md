---
document: feature-tasks
feature: F007
status: in-progress
updated: "2026-12-02"
---

# F007 · 采访者主动查漏追问与长胶囊非破坏性拆解 任务

## 任务规则

- 一个 Task 交付一个可独立验证的结果，可以跨界面、内核、数据与测试。
- 不使用技术车道标签，不按固定分钟数拆分。
- 只有完成证据和最窄验证结果真实存在后才勾选。

## 任务清单

- [x] T001 扩展 SQLite 缺口/采访轮次/母胶囊折叠态表结构与原子落位/拆解撤销事务
  - 来源：PSC-001, PSC-002, PSC-003, PSC-004, PSC-010, AC-F007-001, AC-F007-002
  - 依赖：无
  - 修改：`backend/src/storage/schema.sql`、`backend/src/storage/interview.rs`、`backend/src/storage/split.rs`、`backend/src/storage/graph.rs`、`backend/src/storage/undo.rs`
  - 完成证据：版本化追加 `capsules.is_folded_origin` 与 `interview_turns` 表并在 `graph.rs` 排除折叠母胶囊不重复参与成文与序号；实现采访回答原子落位事务（防重叠坐标落位新 `CP(INTERVIEW)` + 两卡断层完整桥接 `A → M → B` 或单卡接 `原卡 → M` 的 `CONFIRMED` 实线 `INTERVIEW_FILL` + `GapMark → RESOLVED` + `IV_ANSWER_CAPTURED` 日志与 `⌘Z` 撤销）；实现长胶囊拆解确认原子事务（拦 `≤ 80` 字与 `< 2` 非空草案 `ERR-CV-009`、避让落位 2~5 条无连线子卡挂 `origin_capsule_id`、母胶囊 `raw_content` 字节不变并收折 `is_folded_origin = 1`、写 `CP_SPLIT_CONFIRMED` 与 `⌘Z` 整批撤销）
  - 验证：EV-F007-001, EV-F007-002；运行 `cargo test storage::interview` 与 `cargo test storage::split` 验证断层桥接 2 条实线、折叠母卡不参与成文及 `⌘Z` 撤销还原全绿

- [x] T002 实现独立查漏、只问不代答多轮采访与长胶囊拆解的 BYOK 编排与安全门禁
  - 来源：PSC-002, PSC-003, PSC-008, PSC-009, PSC-010, AC-F007-001, AC-F007-002, AC-F007-003
  - 依赖：T001
  - 修改：`backend/src/ai/gap_prompt.rs`、`backend/src/ai/interview_prompt.rs`、`backend/src/ai/split_prompt.rs`、`backend/src/commands/interviewer.rs`
  - 完成证据：复用 `F004` 单主题最小上下文构造器（0 字节含其他主题/`TP-INBOX`）与主题级 RAII `ai_task_lock`（`ERR-CV-007`）；实现独立「帮我查漏」（与「AI 关联」彻底分离，先清旧 `OPEN` 缺口再写入新缺口，无缺口不硬造）、多轮采访（每轮只提 1 问不代答、换一题去重、给出桥接关系词建议、自动判断补顺收束或达 5 轮自动收束 `ERR-CV-010`）与长胶囊 2~5 条拆解预览（严禁改母胶囊）；落实全部门禁（`ERR-CV-001`/`002`/`003`/`004`/`007`/`009`/`010`/`012`）与 30s 超时释锁保卡
  - 验证：EV-F007-001, EV-F007-002, EV-F007-003；运行 `cargo test ai::interviewer_guards` 与 `cargo test commands::interviewer`（Mock 抓包 0 泄漏、连点并发、30s 超时与 5 轮上限）全部通过

- [x] T003 实现画布顶栏/空白右键独立「帮我查漏」挂载与不折行 `GapMark` 轻浮标
  - 来源：PSC-002, PSC-007, PSC-011, AC-F007-001, AC-F007-003
  - 依赖：T002
  - 修改：`frontend/src/components/LogicCanvas.tsx`、`frontend/src/components/GapMarkLayer.tsx`、`frontend/src/store/useWorkspaceStore.ts`
  - 完成证据：顶栏与空白右键严格按活跃普通主题 `≥ 2` 张卡浮现独立「帮我查漏」（确认「AI 关联」不顺带插缺口）；精准渲染两卡中点（`BETWEEN_CAPSULES`）与单卡居中正上方（`ON_CAPSULE`）`GapMark` 轻浮标，强制 `w-max whitespace-nowrap shrink-0` 带 `CopilotSprite(curious)` 呼吸微动效与悬停 `×` 忽略（`DISMISSED`），无缺口零弹窗；宿主卡拖回暂存区或软删时联动关闭关联缺口与活跃采访
  - 验证：EV-F007-001；运行 `GapMarkLayer` 与显隐矩阵 Vitest 测试，验证 `0~1` 卡隐藏、`≥ 2` 卡显示、单卡正上方不折行与忽略状态切换全通过

- [x] T004 实现局部多轮采访气泡、空回答轻抖拦截、换一题与桥接实线落位交互
  - 来源：PSC-001, PSC-002, PSC-007, PSC-009, PSC-010, PSC-011, AC-F007-001, AC-F007-003
  - 依赖：T003
  - 修改：`frontend/src/components/InterviewBubble.tsx`、`frontend/src/components/LogicCanvas.tsx`
  - 完成证据：活跃单卡右键菜单补齐「发起追问」（1 张卡起可用），与点击 `GapMark` 共用局部采访气泡（不遮挡全屏）：展示 `第 N / 5 轮`、AI 单问、`换一题`、空回答轻抖（`ERR-CV-010`）、超 5000 字拦截（`ERR-WK-005`）、`贴入画布 ⌘↩` 与 `×` 关闭；提交后新卡避让贴入画布、自动补接 `A→M→B` 或 `原卡→M` 实线，平滑承接下一轮提问或补顺/5 轮自动收束，中途关闭或 30s 超时 100% 保留已贴入胶囊
  - 验证：EV-F007-001, EV-F007-003；运行 `InterviewBubble` Vitest 单测覆盖空回答抖动、换一题、5 轮自动收束及中途关闭保卡断言

- [x] T005 实现长胶囊条件式「拆解」入口、`SplitPreview` 浮层与可展开轻量折叠母胶囊
  - 来源：PSC-001, PSC-003, PSC-004, PSC-007, PSC-010, PSC-011, AC-F007-002
  - 依赖：T002
  - 修改：`frontend/src/components/SplitPreviewModal.tsx`、`frontend/src/components/FoldedOriginCard.tsx`、`frontend/src/components/LogicCanvas.tsx`
  - 完成证据：仅活跃普通主题且单卡 `> 80 字` 时于卡片右下角与右键浮现「拆解」（`≤ 80` 字隐藏）；`SplitPreview` 支持编辑 2~5 条草案正文与标签、剩余 2 条隐藏 `×` 防低于底线、取消零写入；确认后于母卡旁整齐展开默认无连线的子胶囊，母胶囊渲染为可随时展开对照原话的一行轻量 `FoldedOriginCard`（不显阅读序号、不重复参与成文），`⌘Z` 一键撤回拆解并还原母胶囊展开态
  - 验证：EV-F007-002；运行 `SplitPreviewModal` 与 `FoldedOriginCard` Vitest 测试，验证 96 字显示/44 字隐藏、取消零写入、不足 2 条拦截、母卡原话不变与 `⌘Z` 撤销全绿

- [ ] T006 完成 F007 独立自动化验证、最小上下文抓包与多模型/双模真机走查
  - 来源：PSC-001, PSC-002, PSC-003, PSC-004, PSC-007, PSC-008, PSC-009, PSC-010, PSC-011, AC-F007-001, AC-F007-002, AC-F007-003
  - 依赖：T004, T005
  - 修改：`docs/verification/F007-verification.md`
  - 完成证据：跑通 `AC-F007-001`~`003` 全量 Rust 与前端自动化测试；真机接入多模型校准只问不代答、自动补顺收束与长胶囊忠实拆解（关闭 `OQ-001`），并在浅/暗双模下走查密集画布避让落位、单卡正上方不折行 `GapMark` 与轻量折叠母卡视觉（关闭 `OQ-002`），结果落盘 `docs/verification/F007-verification.md`
  - 验证：EV-F007-001 ~ EV-F007-003；执行完整 F007 测试套件、抓包隔离断言与真机浅/暗双模走查，确保 0 失败项

- [x] T007 执行一期全量（`F001`~`F007`）统一基准样本端到端回归与本机 `FuWrite.app`（`arm64`）打包验收
  - 来源：PSC-001, PSC-002, PSC-003, PSC-004, PSC-007, PSC-008, PSC-009, PSC-010, PSC-011, AC-F007-001, AC-F007-002, AC-F007-003
  - 依赖：T006
  - 修改：`docs/verification/F007-verification.md`、`docs/verification/M3-release-verification.md`
  - 完成证据：基于统一基准样本（`TP-20261202-0001` 4 张核心 176 字胶囊 + 96 字长胶囊 `CP-0004` + 归档主题 `TP-0002`）跑通产品级门槛 `G1`~`G4` 全链路回归（菜单栏速记 → 暂存区双向拖放 → 手连与 AI 关联 → 独立查漏采访与长胶囊拆解 → 3 档缓存防漂移成文 → 聚光灯微调/双视图/快照 → 纯净 `.md` 导出），完成本机 Apple Silicon（`arm64`）正式 `FuWrite.app` 编译、安装启动、无 Demo/Mock 标签与零明文 Key 终审扫描，并归档全部命令与验收证据
  - 验证：EV-F007-001 ~ EV-F007-003 及 `G1`~`G4`；执行全量前后端测试、敏感词扫描、`tauri build` 产出 `FuWrite.app` 并真机实测启动运行通过

## Task 数量复核

- 任务总数：7
- 原因：不适用；任务总数位于 6~18 的合理区间，每条任务均对应单一可独立验证的结果。

## 执行记录

| 日期 | 状态变化 | 完成证据 | 偏差/剩余项 |
|---|---|---|---|
| 2026-12-02 | planned | `spec.md`、`plan.md`、`tasks.md` 三件套已按确认方案落盘并通过一期全量（`F001`~`F007`）就绪校验 | 本轮仅完成规划文档，未编写业务代码；待验证项 `OQ-001`（多模型只问不代答/自动收束/拆解忠实度校准）与 `OQ-002`（密集画布避让落位与双模浮标/折叠卡视觉走查）保留至实现阶段关闭 |
| 2026-12-02 | in-progress | 代码实现、Rust/Vitest 自动化测试、Evals 绑定与 `FuWrite.app` 打包通过（见 `docs/verification/F001-F007-verification.md`） | `T006` 含真机 Keychain/通知/触控板走查或真实 BYOK API 实测，待用户授权与真机确认 |
