---
document: feature-plan
feature: F004
status: ready
updated: "2026-12-02"
---

# F004 · AI 关联、实虚双态确认与最小上下文调度 实施计划

## 现有上下文与复用

- **当前实现与前置依赖**：本 Feature 是 **M2（AI 副驾驶主线）** 的首块拼图，承接 `F001` 的无状态 OpenAI 兼容调度器（30s 硬超时、macOS Keychain 内存读密钥、单槽 `PendingAITask` 3 行浮层续跑、微角色 5 态与轻音效）及 `F003` 的逻辑画布底座（真实高度测量、双向双车道弧线、连线右键菜单、拓扑阅读序与确定性图谱指纹）。
- **直接复用点**：
  - `../Raw/5-前端原型/src/components/LogicCanvas.tsx`：复用虚线辅色样式（`--ai-color`、`--ai-pill-bg`、虚线流动 `anim-dash-flow`、生长 `anim-link-grow`、充能转实线 `anim-link-solidify`）、虚线药丸旁行内 `✓`/`✕` 按钮及底部居中磨砂确认浮条视觉骨架；
  - `../Raw/5-前端原型/src/index.css`：直接复用浅/暗双模 AI 天青蓝 Token（`#2563EB` / `#60A5FA`）与微动效 keyframes。
- **必须替换的原型局限**：
  1. **原型 `runAiLink` 为纯假模拟**：未发任何真实大模型请求；正式版通过 Rust 内核向用户 BYOK 接口发送单主题最小上下文结构化请求；
  2. **原型强行重排所有卡片坐标**：正式版按用户确认口径**100% 保持用户手摆坐标不动**，仅原地生长虚线建议；
  3. **原型未实现 `ERR-CV-011` 回包守卫与重跑清旧虚线**：正式版在 Rust 解析层落地严格铁闸守卫，并在重跑前清理旧未确认虚线；
  4. **原型「撤销本次关联」误删中途转正的实线且底部浮条常驻滞留**：正式版只撤回未确认虚线、严格保护已转正实线，且所有虚线处理完后底部浮条自动收起；
  5. **顶栏与空白右键按钮显隐统一**：正式版严格执行 `0~1` 张卡隐藏「AI 关联」、`≥ 2` 张卡平滑浮现（服务层同步兜底 `ERR-CV-003`）。
- **必须保持的 Product Spec 合同**：PSC-002, PSC-003, PSC-004, PSC-007, PSC-008, PSC-009, PSC-011。

## 影响范围

| 路径/模块 | 当前职责 | 计划变化 | 对应 AC |
|---|---|---|---|
| `backend/src/ai/`（`context.rs`、`lock.rs`、`link_prompt.rs`、`link_guard.rs`）与 `backend/src/commands/ai_link.rs` | F001 已有通用 OpenAI HTTP 客户端与测连通 | 新增单主题最小上下文构造器、主题级 RAII 并发锁（`ERR-CV-007`）、门禁校验（`ERR-CV-001`/`003`/`004`/`012`）、结构化 Prompt 编排、容错 JSON 提取与本地铁闸守卫（`ERR-CV-011`） | AC-F004-001, AC-F004-002, AC-F004-004 |
| `backend/src/storage/`（`schema.sql`、`ai_layout.rs`、`link.rs`、`undo.rs`） | F003 已有实线 `links` 读写与撤销 | 新增 `layout_undo_snaps` 表（兼容预留 `before_positions` 与 `added_gap_ids` 供 `F007` 复用）；实现重跑清旧虚线 + 原地写入新 `AI_SUGGESTED` 事务、虚线确认/全部确认/改词与调换方向转正，以及「保护已转正实线」的撤销本次关联事务与 `CV` 审计日志 | AC-F004-002, AC-F004-003 |
| `frontend/src/components/LogicCanvas.tsx`、`LinkLayer.tsx`、`frontend/src/store/useWorkspaceStore.ts` | F003 干净留白顶栏与纯实线画布 | 按 `≥ 2` 张卡规则于顶栏右侧与空白右键挂载「AI 关联」（微角色 `idle ↔ thinking`）；渲染原地虚线生长动效、行内 `✓`/`✕`、虚线右键 4 项（含确认与调换方向转正）、充能转实线微动效及按需浮现/自动收起的底部「全部确认 / 撤销本次关联」浮条 | AC-F004-002, AC-F004-003, AC-F004-004 |

## 实现方案

### 1. 单主题最小上下文构造与主题级防重入锁（`backend/src/ai/context.rs` & `lock.rs`）
- **最小上下文硬隔离**：`build_link_context(db, topic_id)` 仅以 `WHERE topic_id = ? AND status = 'ACTIVE'` 查询胶囊及 `WHERE topic_id = ? AND confirm_status = 'CONFIRMED'` 查询实线，附带只读预设关系词清单 `rel_words.label[]`；发出请求前执行防御性断言验证全部 `capsule.topic_id == topic_id`，从代码路径杜绝任何其他主题或 `TP-INBOX` 混入。
- **RAII 并发锁**：按 `topic_id` 维护内存互斥锁集合 `HashSet<String>`，进入 `run_ai_link` 尝试抢锁（已存在直接返回 `ERR-CV-007`），并通过 Rust `Drop` 守卫包装句柄——无论是正常返回、JSON 解析失败、30s 超时还是异步取消，离开作用域瞬间 100% 自动释锁，绝不出现永久卡死。
- **与 F001 挂起续跑联动**：检查当前激活 `LLMConfig` 状态：若为 `UNCONFIGURED`，直接返回 `ERR-CV-001` 触发前端 `F001` 单槽 `PendingAITask` 挂起当前 `runAiLink(topicId)` 回调并弹 3 行浮层，填完测通后自动续跑；若为 `AUTH_FAILED`，透传 `ERR-ST-003` 并引导一键打开 3 行浮层修复。

### 2. 「AI 关联」Prompt 设计与本地铁闸守卫（`link_prompt.rs` & `link_guard.rs`）
- **精简结构化 Prompt**：
  - System 规则明确 4 条约束：① 仅分析提供胶囊之间的逻辑因果/递进/转折/举例关系，严禁改写任何原话；② 已列出的 `locked_links` 为创作者锁定的实线，严禁删除、反转或重复生成同向边；③ 关系词优先从 `preferred_relation_words`（用户设置页词库）中挑选，若表达不准确可补充 2~6 字（严禁超 12 字）自然中文短词；④ 仅返回纯 JSON 对象 `{"suggested_links":[{"source_capsule_id":"...","target_capsule_id":"...","relation_label":"..."}]}`（不输出坐标字段）。
- **容错解析与本地铁闸（`ERR-CV-011`）**：
  - 容错剥离常见 ```json ... ``` 围栏与前后闲话，提取顶层 JSON；若无法解析则直接释放锁并返回 `NO_SUGGESTIONS` 轻提示「暂未发现新的关联建议」。
  - 逐条校验并记录 `tamper_detected`（触发 `ERR-CV-011` 脱敏审计留痕）：
    1. 若载荷含任何企图修改 `capsules` / `raw_content` / `positions` 或 `delete_links` / `update_links` 的非法指令，直接忽略丢弃；
    2. `source_capsule_id` 与 `target_capsule_id` 必须同属当前主题活跃胶囊集合且 `source != target`；
    3. 过滤与已有 `CONFIRMED` 实线同向重复的边，以及本批次内部重复边；
    4. `TRIM(relation_label)` 长度须在 `1~12` 字符内（非法项剔除）。
  - 过滤后若合法新建议数 `== 0`，保持原画布与旧虚线不变并提示「暂未发现新的关联建议」。

### 3. 原地事务落盘、重跑清旧与保护式「撤销本次关联」（`backend/src/storage/ai_layout.rs`）
- 新增版本化表 `layout_undo_snaps(snap_id, topic_id, before_positions_json, added_link_ids_json, replaced_link_ids_json, added_gap_ids_json, is_reverted, created_at)`（保持 `before_positions_json` 与 `added_gap_ids_json` 完整契约，便于 `F007` 顺接）。
- **应用事务**：绝不更新 `capsules.pos_x` / `pos_y` 与 `raw_content`；先收集并断开当前主题既有未确认 `AI_SUGGESTED` 虚线（记录为 `replaced_link_ids`），再插入本轮新 `AI_SUGGESTED` 虚线（`origin_type = AI_LINK`、`ai_batch_id = snap_id`），写 `layout_undo_snaps` 与 `AI_LAYOUT_APPLIED` 日志。
- **保护式「撤销本次关联」事务**：读取当前主题最新未撤销的 `snap`：① 仅对 `added_link_ids` 中**当前仍处于 `AI_SUGGESTED` 状态**的虚线置 `DISCONNECTED`（凡用户在关联后亲手点 `✓`、改词或调换方向转正为 `CONFIRMED` 的实线一律豁免保护不删）；② 恢复 `replaced_link_ids` 中在重跑前被清理的旧虚线（前提是不与现存实线同向冲突）；③ 同步关闭 `added_gap_ids` 预留缺口并置 `is_reverted = true`；④ 全部操作同步接入 `⌘Z` 撤销栈。

### 4. 画布顶栏显隐、原地虚线生长与自动收起浮条（`frontend/`）
- **按钮按需显隐**：在 `LogicCanvas` 顶栏右侧，按全产品统一显隐规则：`TP-INBOX` / `ARCHIVED` 与活跃主题 `0~1` 张卡隐藏「AI 关联」，`≥ 2` 张卡平滑浮现「AI 关联」（含 `CopilotSprite` `idle ↔ thinking` 态）；空白处右键同步按 `≥ 2` 张卡追加「AI 关联」。
- **原地生长与充能转正**：收到新 `added_link_ids` 后在 `LinkLayer` 触发 `anim-link-grow`（600ms）与轻音效 `grow`，卡片原地零位移；每条虚线药丸旁常显 `✓`/`✕`，右键菜单展示 4 项：`确认关系`、`修改关系词`、`调换方向`、`断开`。任意确认动作（`✓`/改词/调换方向）播放 `anim-link-solidify` 充能动效与 `confirm` 微音效，锁定为实线主色并即时重算 `reading_order` 与 `graph_fingerprint`。
- **按需底部浮条**：仅当 `unconfirmedCount > 0` 时在画布底部居中浮现磨砂药丸条：`全部确认` + `撤销本次关联`（按钮强制 `whitespace-nowrap shrink-0`）；点击「全部确认」、点击「撤销本次关联」或逐条处理完最后一条虚线后，`unconfirmedCount` 归零，底部浮条自动平滑收起（右侧成文区保持留白不自动触发成文）。

## 实施顺序

1. **最小上下文、并发防重入锁与服务层门禁**（`T001`）：建立单主题零泄漏构造器、RAII `ai_task_lock` 与前置错误码门禁。
2. **BYOK Prompt 编排、容错解析与铁闸守卫**（`T002`）：接入 `F001` 调度器与 30s 硬超时，落地 `ERR-CV-011` 篡改拦截守卫。
3. **`LayoutUndoSnap` 事务、重跑清旧与保护式撤销**（`T003`）：实现原地落盘、清旧虚线及保护中途已转正实线的撤销本次关联事务。
4. **顶栏/空白右键条件显隐与原地虚线生长渲染**（`T004`）：按 `≥ 2` 卡规则挂入「AI 关联」，实现原地虚线生长动效与行内 `✓`/`✕`。
5. **实虚双态转正、虚线右键 4 项与充能动效**（`T005`）：打通点 `✓`、改关系词、调换方向转正为锁定实线与 `✕` 断开。
6. **底部按需确认/撤销浮条与自动收起**（`T006`）：完成「全部确认」「撤销本次关联」与归零自动收起闭环。
7. **隔离抓包、篡改守卫、故障注入与真机验收**（`T007`）：执行全量自动化测试与真实 BYOK 模型实测，关闭 `OQ-001`/`OQ-002` 并记录 `docs/verification/F004-verification.md`。

## 依赖与风险

| 依赖/风险 | 影响 | 应对 | 验证时机 |
|---|---|---|---|
| 弱模型或不同服务商返回非标准 JSON（带 Markdown 围栏、中文解释或编造不存在的 `capsule_id`）（`OQ-001`） | 解析失败或产生非法边 | 容错提取首个 JSON 块 + `ERR-CV-011` 严格白名单 ID 校验，异常时安全释锁并提示「暂未发现新的关联建议」，零数据损坏 | `T002` 单测 + `T007` 实测 |
| 卡片较多且原地不动时，多条长跨度虚线交叉可能略显杂乱（`OQ-002`） | 浅/暗双模下局部可读性下降 | 复用 `F003` 真实贴边与双向错开弧线，虚线采用克制透明度与柔和天青蓝，Prompt 限制避免无意义冗余全连接 | `T004` / `T007` 双模走查 |
| AI 并发请求遇 30s 超时或用户切换主题导致锁泄漏或旧回包写错主题 | 按钮永久卡死或串入新主题画布 | Rust 侧用 RAII `Drop` 必释锁；落盘事务校验目标 `topic_id` 与当前快照一致性，前端仅刷新对应 `topic_id` 状态 | `T001` / `T002` 并发单测 |
| `F007` 将在「AI 关联」回包中顺带扩展 `added_gap_ids` | 若接口写死会导致后期返工 | `layout_undo_snaps` 与回包结构预先留好可选 `added_gap_ids` 字段，`F004` 阶段默认空数组、`F007` 零改动扩展 | `T003` / `F007` |

## 回退策略

- `layout_undo_snaps` 为独立新增表，不修改既有 `capsules`/`links` 核心字段；如出现问题可单独回退 `ai_link` 模块提交而不影响 M1（`F001`~`F003`）离线画布功能；
- 任何 AI 调用失败、超时或解析异常均走只读提前返回分支，不触发数据库写入，保障既有实线与原话 100% 安全。

## 验收映射

| AC | Eval | 实现结果 | 最窄验证方法 | 预期证据 |
|---|---|---|---|---|
| AC-F004-001 | EV-F004-001 | 未配 Key 点「AI 关联」弹 3 行浮层测通后自动续跑；外发 Payload 仅含当前 `TP-0001` 活跃胶囊、已锁定实线与只读预设词清单，0 字节含其他主题或 `TP-INBOX` | 运行 `cargo test ai::context`（Mock HTTP Server 抓包校验外发请求体）+ 前端单槽续跑 Vitest 集成测试 | 抓包断言 0 命中 `TP-0003` 与 `TP-INBOX` 任何字符、测通后自动执行 1 次关联回调 |
| AC-F004-002 | EV-F004-002 | 注入篡改回包（企图改 `CP-0001.raw_content`、改坐标、删 `LK-0001` 并加合法建议边）时，`ERR-CV-011` 丢弃全部非法项，原话/全卡坐标/实线 100% 不变，旧未确认虚线被清理，仅合法边原地呈虚线 | 运行 `cargo test ai::link_guard` 与 `storage::ai_layout`（注入恶意 JSON 载荷与预埋 `LK-OLD`） | 数据库逐字节比对 `raw_content`/坐标/`LK-0001` 完全一致、`ERR-CV-011` 审计留痕存在、`LK-OLD` 已断开且仅合法边入库 |
| AC-F004-003 | EV-F004-003 | 虚线点 `✓`/改关系词/右键调换方向充能转 `CONFIRMED` 实线、点 `✕` 断开、「全部确认」后底部浮条自动收起；中途转正 1 条后再点「撤销本次关联」仅撤其余未确认虚线并保住已转正实线，按钮不折行 | 运行 `cargo test storage::ai_layout::revert` + 前端 `LinkLayer`/`LogicCanvas` Vitest 交互测试 | 数据库与界面断言已转正实线保留、未确认虚线移除、底部浮条归零自动卸载、`whitespace-nowrap` 断言通过 |
| AC-F004-004 | EV-F004-004 | 活跃主题 0~1 张卡隐藏「AI 关联」（服务层兜底拦 `ERR-CV-003` 不联网），`≥ 2` 张卡浮现；运行中连点 3 次仅发 1 次请求（`ERR-CV-007`）；30s 超时/断网必释锁并保留原画布与实线（`ERR-CV-002`） | 运行前端显隐单测 + `cargo test ai::lock`（并发 3 次触发 + 本地 Mock Server 慢响应 30s 超时/断网注入） | HTTP Server 收到请求计数 `== 1`、超时后二次触发可正常重新拿锁、原画布实线零变动 |

用例定义将在后续通过 `$project-evals` 沉淀至 `evals/F004.json`；本轮规划阶段记录待绑定检查，实现后补齐真实命令与运行证据写入 `docs/verification/`。
