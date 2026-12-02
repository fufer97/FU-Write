---
document: feature-plan
feature: F007
status: ready
updated: "2026-12-02"
---

# F007 · 采访者主动查漏追问与长胶囊非破坏性拆解 实施计划

## 现有上下文与复用

- **当前实现与前置依赖**：本 Feature 是 **M3（一期全量收官与本机打包）** 的最终拼图，承接 `F001`（BYOK 调度器、30s 硬超时、3 行浮层单槽续跑、微角色 `curious` 与轻音效）、`F002`（胶囊拖回暂存区/软删联动关闭 `GapMark`/`IV` 的预留表）、`F003`（逻辑画布真实高度测量、实线渲染与阅读序/指纹）及 `F004`（单主题最小上下文构造器与主题级 RAII `ai_task_lock`）。
- **直接复用点**：
  - `../Raw/5-前端原型/src/components/LogicCanvas.tsx`：复用 `GapMark` 胶囊浮标样式（`w-max whitespace-nowrap` + `CopilotSprite(curious)` + 悬停 `×`）、局部采访气泡（`308px`、`第 N / 5 轮`、`换一题`、`贴入画布 ⌘↩`）、长胶囊条件式右下角「拆解」按钮及 `SplitPreview` 浮层骨架；
  - `F004` `backend/src/ai/context.rs` & `lock.rs`：直接复用单主题最小上下文隔离校验与 RAII 并发锁（与「AI 关联」共享同一主题锁，互斥防重入）。
- **必须替换与补齐的原型局限**：
  1. **原型查漏、采访与拆解全为本地写死模拟**：正式版在 Rust 接入真实 BYOK OpenAI 兼容调度与结构化 JSON 解析，30s 超时/断网真实报 `ERR-CV-002` 释放锁并保留已有胶囊；
  2. **彻底职责分离与显隐对齐**：移除原型「AI 关联顺带塞缺口」逻辑，仅用户主动点「帮我查漏」才产出 `GapMark`；顶栏与空白右键「帮我查漏」严格按活跃主题 `≥ 2` 张卡浮现（1 张卡右键仍可「发起追问」）；
  3. **两卡断层完整桥接 + 流畅多轮收束**：替换原型写死单条 `'举个例子'` 连线，按缺口类型自动桥接 `A → M → B`（断层）或 `原卡 → M`（单卡）并挂 AI 建议贴切关系词；AI 根据新回答流畅判断是否逻辑已补顺并温柔自动收束；
  4. **补齐母胶囊轻量折叠态 & `≥ 2` 条拆解底线**：修复原型允许删到 1 条草案的缺陷，并在确认拆解后将母胶囊收折为一行轻量「已拆解原件」（`is_folded_origin = true`、不重复参与成文、`raw_content` 字节级不变），子胶囊默认无连线整齐展开，且整次拆解支持 `⌘Z` 撤销。
- **必须保持的 Product Spec 合同**：PSC-001, PSC-002, PSC-003, PSC-004, PSC-007, PSC-008, PSC-009, PSC-010, PSC-011。

## 影响范围

| 路径/模块 | 当前职责 | 计划变化 | 对应 AC |
|---|---|---|---|
| `backend/src/storage/`（`schema.sql`、`interview.rs`、`split.rs`、`graph.rs`、`undo.rs`） | F002 预建了 `gap_marks`/`interview_sessions` 基础表 | 追加 `capsules.is_folded_origin` 与 `interview_turns` 表；在 `graph.rs` 排除折叠母胶囊不重复参与成文；实现采访落位新卡 + 桥接 1~2 条 `CONFIRMED` 实线 + `GapMark` 解决事务，以及拆解确认生成 2~5 条无连线子卡 + 收折母胶囊 + `⌘Z` 整批撤销事务 | AC-F007-001, AC-F007-002 |
| `backend/src/ai/`（`gap_prompt.rs`、`interview_prompt.rs`、`split_prompt.rs`）与 `backend/src/commands/interviewer.rs` | F004 已有最小上下文与并发锁 | 实现独立「帮我查漏」、多轮「只问不代答」采访（含换一题、补顺收束判断与桥接关系词建议）与长胶囊 2~5 条拆解草案 Prompt 和容错 JSON 解析；统一接门禁（`ERR-CV-001`~`004`/`007`/`009`/`010`/`012`）与 30s 超时释锁 | AC-F007-001, AC-F007-002, AC-F007-003 |
| `frontend/src/components/GapMarkLayer.tsx`、`InterviewBubble.tsx`、`SplitPreviewModal.tsx`、`FoldedOriginCard.tsx`、`LogicCanvas.tsx`、`frontend/src/store/useWorkspaceStore.ts` | F004/F005 已有完整画布底座 | 顶栏与空白右键按 `≥ 2` 卡挂载「帮我查漏」，单卡右键补齐「发起追问」与 `>80字`「拆解」；渲染不折行 `GapMark` 浮标、局部多轮采访气泡、强制 `≥2` 条底线的 `SplitPreview` 浮层及一行轻量折叠母胶囊原件 | AC-F007-001, AC-F007-002, AC-F007-003 |
| `docs/verification/F007-verification.md`、`M3-release-verification.md` | 无 | 记录 F007 验收证据与一期全量（`F001`~`F007`）基准样本端到端回归及本机 `FuWrite.app`（`arm64`）打包验收结果 | AC-F007-001, AC-F007-002, AC-F007-003 |

## 实现方案

### 1. 存储扩展、避让落位与原子事务（`backend/src/storage/`）
- **表结构增量迁移**：`ALTER TABLE capsules ADD COLUMN is_folded_origin INTEGER NOT NULL DEFAULT 0`；新增 `interview_turns(turn_id, interview_id, round_no, question_text, answer_text, generated_capsule_id, turn_status, created_at)`。在 `graph.rs` 的 `get_participating_capsules` 中过滤 `is_folded_origin == 0`，确保收折的母胶囊永不与子胶囊在成文中重复出现。
- **采访回答落位与完整桥接（`interview.rs`）**：
  - 接收用户非空回答后，依据锚点卡片坐标计算防重叠新坐标（两卡断层取 `A`/`B` 中点并做碰撞偏移；单卡追问取原卡右下方避让位置）；
  - 单事务写入：新建 `CP(INTERVIEW)`；若是 `BETWEEN_CAPSULES(A, B)` 缺口则新建 `A → M` 与 `M → B` 两条 `CONFIRMED` 实线（`origin_type = INTERVIEW_FILL`，使用 AI 建议且经 ≤12 字校验的关系词，缺省兜底词库首词，若某向已存在活跃边则跳过防重边），若是 `ON_CAPSULE` 或单卡主动追问则新建 `原卡 → M` 一条 `CONFIRMED` 实线；若关联 `gap_id` 存在置 `RESOLVED`；记录 `IV_ANSWER_CAPTURED` 审计日志并压入 `⌘Z` 撤销栈。
- **非破坏性长胶囊拆解事务（`split.rs`）**：
  - 强校验母胶囊 `char_count > 80` 且非空草案数 `∈ [2, 5]`（否则抛 `ERR-CV-009`）；
  - 单事务执行：① 严禁更新 `parent.raw_content`，仅置 `parent.is_folded_origin = 1` 并将其拆前已挂活跃连线置 `DISCONNECTED`（记录被解绑 IDs 入撤销快照）；② 在母胶囊右侧按垂直避让间距生成 2~5 条**默认无连线**的新 `CP(SPLIT)`（均记录 `origin_capsule_id = parent.capsule_id`）；③ 记 `CP_SPLIT_CONFIRMED` 并压入 `⌘Z` 撤销栈，按 `⌘Z` 原子删除子胶囊、置 `parent.is_folded_origin = 0` 并还原原连线。

### 2. 三套克制启发式 Prompt 与最小上下文调度（`backend/src/ai/`）
- 全部复用 `F004` 的单主题最小上下文构造器与 RAII `ai_task_lock`，严格禁止混入其他主题或 `TP-INBOX`，硬超时 `30s`（`ERR-CV-002`）：
  1. **独立查漏（`gap_prompt.rs`）**：传入当前主题活跃胶囊与已有实线，要求仅在存在真正逻辑断层/缺少关键前提或具体事例时返回 1~3 条结构化缺口（`anchor_type`、`anchor_capsule_ids`、`gap_summary ≤ 14 字`）；若逻辑已完整返回空数组 `[]`（保持画布清爽）。重跑先清理旧 `OPEN` 缺口再落盘新缺口。
  2. **多轮只问不代答采访（`interview_prompt.rs`）**：传入当前主题胶囊与本次会话历史轮次，System 铁律要求：① 每次只提 1 个具体、温和、贴近创作者口吻的问题，严禁替用户编造事实或直接写出成文段落；② 用户提交回答后返回 `{ "is_resolved": bool, "suggested_relation_in": "...", "suggested_relation_out": "...", "next_question": "..." }`——既给出贴切桥接关系词，又判断是否已补顺（`is_resolved == true` 或达第 5 轮即自动收束）；「换一题」携带被跳过问题避免重复。
  3. **长胶囊拆分（`split_prompt.rs`）**：传入主题标题与母胶囊原话，要求按独立意思单元拆出 2~5 条忠实于原话语气的子草案及 1~2 个简短建议标签（绝不扩写编造），返回 `{ "drafts": [{ "suggested_text": "...", "suggested_tags": [...] }] }`。

### 3. 画布交互、防折行浮标与折叠母胶囊（`frontend/`）
- **顶栏与右键挂载**：顶栏与空白右键按 `≥ 2` 张卡浮现「帮我查漏」；单卡右键补齐「发起追问」（活跃主题 1 张卡即显）与 `> 80 字`「拆解」（卡片右下角同步浮现，归档与暂存区全隐）。
- **克制 `GapMark` 与局部采访气泡**：`GapMarkLayer` 基于 `F003` 真实卡片高度精准居中停靠单卡正上方（`y = cap.pos_y - 22`）或两卡连线中点，强制 `w-max whitespace-nowrap shrink-0` 杜绝任何折行；`InterviewBubble` 锚定在目标卡片旁（自动视口内防溢出），显示 `第 N / 5 轮`、`换一题`、空回答轻抖反馈（`ERR-CV-010`）与 `贴入画布 ⌘↩`，达 5 轮或 AI 判断补顺时温柔收束提示。
- **拆解预览与轻量折叠原件**：`SplitPreviewModal` 支持每条草案编辑文本、增删标签及删除按钮（剩余 2 条自动隐藏 `×` 守住 ≥ 2 条底线）；确认后母胶囊渲染为 `FoldedOriginCard`（紧凑单行胶囊条：`已拆解原件 · 展开原话`），点击就地展开只读原话全文核对，再次点击收起，不干扰画布构图也不占阅读序号。

## 实施顺序

1. **缺口/采访/拆解表结构与原子事务**（`T001`）：扩展 `is_folded_origin` 与 `interview_turns`，完成采访桥接落位、拆解收折母胶囊与 `⌘Z` 撤销事务。
2. **三套 BYOK 启发式 Prompt 与服务命令**（`T002`）：落地独立查漏、只问不代答多轮采访与长胶囊拆解调度、最小上下文隔离与全部门禁拦截。
3. **顶栏「帮我查漏」与不折行 `GapMark` 浮标**（`T003`）：按 `≥ 2` 卡规则挂载独立查漏并落地居中防折行缺口浮标与忽略/级联关闭联动。
4. **局部多轮采访气泡与桥接交互**（`T004`）：落地单卡右键发起追问、采访气泡、空回答轻抖、换一题、回答避让落位桥接实线与 5 轮/补顺自动收束。
5. **长胶囊条件式「拆解」、预览浮层与折叠母胶囊**（`T005`）：落地 `> 80 字` 入口、`≥ 2` 条预览编辑确认与可展开对照的轻量折叠母胶囊。
6. **F007 独立自动化与真机多模型/双模验收**（`T006`）：覆盖 `AC-F007-001`~`003`，关闭 `OQ-001`/`OQ-002` 并落盘 `F007-verification.md`。
7. **一期全量（`F001`~`F007`）基准样本回归与本机 `FuWrite.app` 打包**（`T007`）：完成全链路回归与 `arm64` 原生 `.app` 编译启动验收。

## 依赖与风险

| 依赖/风险 | 影响 | 应对 | 验证时机 |
|---|---|---|---|
| 弱模型在采访气泡中违反「只问不代答」直接输出大段代写正文，或死循环重复同一问题（`OQ-001`） | 破坏启发式副驾驶体验 | Prompt 强约束单问字数与禁代答，本地后置守卫截断多余段落并透传历史提问列表去重，多模型真机实测校准 | `T002` 单测 + `T006` 实测 |
| 密集画布上采访新卡（`A→M→B`）或拆解 2~5 张子卡落位与其他卡片重叠（`OQ-002`） | 视觉遮挡需手动挪卡 | 实现基于现有卡片包围盒的轻量碰撞避让落位算法（结合 `F003` 真实卡片高度），并支持用户随时自由拖位 | `T001` 单测 + `T006` 走查 |
| 采访提问后用户还没提交就把宿主卡片拖回暂存区或软删除 | 产生悬空 `IV` 或报错 | 与 `F002` 跨区/删除事务联动自动将关联 `GapMark` 置 `DISMISSED`、活跃 `IV` 收束为 `COMPLETED`，前端监听并静默关闭气泡 | `T003` / `T004` 集成单测 |
| 母胶囊拆解后收折但仍被误算进成文或阅读序号 | 文章里同一段话出现两遍 | 在 `graph.rs` 与 `graph.ts` 统一过滤 `is_folded_origin == false` 才可参与序号/指纹/成文，并通过自动化单测锁死 | `T001` / `T005` 双端单测 |

## 回退策略

- `is_folded_origin` 为带默认值 `0` 的向前兼容列，`interview_turns` 为独立新增表，不破坏既有 `F001`~`F006` 数据；
- 「帮我查漏」、采访气泡与拆解浮层均为独立挂载的画布增强组件，任一能力故障均可独立隔离回退而不影响 M1/M2 核心成文主线。

## 验收映射

| AC | Eval | 实现结果 | 最窄验证方法 | 预期证据 |
|---|---|---|---|---|
| AC-F007-001 | EV-F007-001 | 顶栏/空白右键仅 `≥ 2` 卡浮现独立「帮我查漏」（与「AI 关联」彻底分离）；单卡缺口正上方 `w-max whitespace-nowrap` 不折行；多轮采访每轮 1 问不代答、支持换一题、两卡断层回答即时贴卡并完整桥接 `A→M→B`（单卡 `原卡→M`）且 `GapMark` 转 `RESOLVED`；空回答与 5 轮上限命中 `ERR-CV-010` 自动收束，中途关闭/超时 100% 保留已生成胶囊 | 运行 `cargo test commands::interviewer` + 前端 `GapMarkLayer`/`InterviewBubble` Vitest 测试与真机走查 | 断层生成 2 条桥接实线断言通过、第 5 轮自动收束与空回答轻抖通过、超时/关闭后数据库已生成 `CP` 完整留存 |
| AC-F007-002 | EV-F007-002 | 96 字长胶囊 `CP-0004` 浮现「拆解」而 44 字短胶囊 `CP-0005` 隐藏并拦 `ERR-CV-009`；拆解预览取消零写入、不足 2 条非空拦 `ERR-CV-009`；确认生成 2~5 条无连线子卡挂 `origin_capsule_id`，母胶囊 `raw_content` 字节级不变并收折为轻量折叠原件（可展开对照、不重复参与成文），`⌘Z` 整批撤销还原 | 运行 `cargo test storage::split` + 前端 `SplitPreviewModal`/`FoldedOriginCard` Vitest 测试 | `CP-0004.raw_content` 逐字节相等、折叠母卡被参与成文集合排除断言通过、`⌘Z` 后子卡移除且母卡展开还原 |
| AC-F007-003 | EV-F007-003 | 未配 Key 点「帮我查漏」/「拆解」唤起 `F001` 3 行浮层测通自动续跑；并发连点拦 `ERR-CV-007`；30s 超时释锁保数据（`ERR-CV-002`）；全部外发 Payload 0 字节泄漏其他主题或 `TP-INBOX` | 运行 `cargo test ai::interviewer_guards`（Mock 抓包 0 泄漏 + 并发 3 连点 + 30s 超时注入）+ 前端单槽续跑测试 | 抓包 0 命中其他主题/`TP-INBOX`、并发仅发 1 请求、超时后可立即重入且数据零损 |

用例定义将在后续通过 `$project-evals` 沉淀至 `evals/F007.json`；本轮规划阶段记录待绑定检查，实现后补齐真实命令与运行证据写入 `docs/verification/`。
