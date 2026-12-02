---
document: feature-plan
feature: F006
status: ready
updated: "2026-12-02"
---

# F006 · 聚光灯自然语言微调、双视图、快照与纯净导出 实施计划

## 现有上下文与复用

- **当前实现与前置依赖**：本 Feature 是 **M2（AI 副驾驶主线）** 的收官拼图，承接 `F001`（BYOK 无状态调度通道、30s 硬超时、3 行浮层单槽续跑、`tauri-plugin-dialog` 与 `THIRD_PARTY_LICENSES.md`）及 `F005`（固定 `240px↔540px` 成文工作台骨架、`ArticleDoc`/`TextSpan[]`、`StyleCacheEntry`、字符级 LCS/Myers Diff 引擎、`Humanizer-zh` 质量优先分档规则核与保护性 `article_versions` 表）。
- **直接复用点**：
  - `../Raw/5-前端原型/src/components/ArticleWorkbench.tsx`：复用跨行闭合高亮类（`.span-multiline-hl`）、毛玻璃聚光灯模糊类（`.span-spotlight-dim` / `.span-spotlight-active`）、滚动区外独立渲染的零遮挡底部微调胶囊外壳、内联源胶囊对照卡、带顶部小三角的锚定「历史」弹层骨架及等宽源码 `<textarea>` 排版；
  - `../Raw/5-前端原型/src/index.css`：直接复用 `.span-multiline-hl`（`box-decoration-break: clone`）、`.span-spotlight-dim`（`blur(2.6px) + opacity: 0.30`）与 `.anim-raw-flash` 回填闪光微动效；
  - `F005` `backend/src/ai/diff_guard.rs` & `humanizer_core.rs`：直接复用字符级 Diff 引擎（用于源码直编 `USER_EDITED` 精准识别与保溯源）和 ~1,800~2,200 Token 高质量去 AI 味标准规则核（用于三明治局部微调，固定前缀自动复用 Prompt Cache）。
- **必须修复与升级的原型局限**：
  1. **精简底部微调胶囊（按确认方案）**：移除原型「太书面了 / 别升华 / 精简一点 / 换说法 / 更口语」等预设快捷药丸，统一自然语言自由输入；按句段状态只露出真正有用的 `用回原词`（仅被改过的原话关联句）或 `删除过渡句`（仅纯 AI 过渡句）；AI 改写结果标为 `AI_BRIDGE`（AI 色）并保留 `source_capsule_id` 溯源，且改完**保持聚光灯聚焦**；
  2. **补齐预览双击单句手改 + 升级源码 Diff 与 `⌘Z`**：增加预览区双击单句无框手改（不与单击聚光灯冲突）；替换原型粗暴 `indexOf` 匹配，使用字符级 Diff 尽量保留未改原句的源胶囊溯源并将双视图手改接入 `⌘Z` 撤销栈与乐观锁 `ERR-AR-010`；
  3. **真实三明治协议与真实报错**：替换原型裸发单句与 `catch {}` 假正则改写，在 Rust 落地 `<PREV>(≤200字) + <TARGET> + <NEXT>(≤200字) + <INSTRUCTION>` + `Humanizer-zh` 规则核，30s 超时真实报 `ERR-AR-004` 保原句；
  4. **修复原型全局 20 版快照截断 Bug**：SQLite 严格按**单主题独立上限 20 版 FIFO** 淘汰最旧条目；
  5. **替换浏览器假下载**：通过 Rust `purify_markdown` 净化断言 + `tauri-plugin-dialog` 落地严格所见即所得的 macOS 原生保存导出 `.md` 与 `ERR-AR-008` 保稿处理。
- **必须保持的 Product Spec 合同**：PSC-002, PSC-004, PSC-005, PSC-006, PSC-007, PSC-009, PSC-010, PSC-011。

## 影响范围

| 路径/模块 | 当前职责 | 计划变化 | 对应 AC |
|---|---|---|---|
| `backend/src/ai/refine.rs`、`backend/src/commands/refine.rs`、`backend/src/storage/schema.sql` | 无局部微调服务 | 新增 `refine_ops` 表；实现三明治协议局部微调（含 `Humanizer-zh` 精简核、输出去前后文/引号清理守卫、30s 超时真报 `ERR-AR-004`、AI 改写标 `AI_BRIDGE` 保 `source_capsule_id`）、0 延迟纯本地「用回原词」（拦 `ERR-AR-006`）与「删除过渡句」 | AC-F006-001, AC-F006-002 |
| `backend/src/storage/article.rs`、`version.rs`、`undo.rs`、`backend/src/commands/article.rs`、`version.rs` | F005 已有基础成文读写与保护性 `AV` 表 | 补齐预览双击单句手改与源码字符级 Diff 落盘（标 `USER_EDITED`、保溯源、乐观锁 `ERR-AR-010`、同步 `StyleCacheEntry`、合批入 `⌘Z`）；落地单主题 20 版 FIFO `article_versions` 查询/淘汰与 `PRE_RESTORE_GUARD` 恢复事务（拦 `ERR-AR-009`） | AC-F006-003, AC-F006-004 |
| `backend/src/export/`（`mod.rs`、`purify.rs`）与 `backend/src/commands/export.rs` | 无 | 实现所见即所得纯净 Markdown 净化断言管线（零内部标签/锚点/连续 >2 空行）、剪贴板复制、macOS 原生保存对话框导出 `.md`（清洗默认文件名、取消静默、写盘失败抛 `ERR-AR-008` 保全文）及 `DOC_EXPORTED` 留痕 | AC-F006-005 |
| `frontend/src/components/ArticleWorkbench.tsx`、`RefineCapsule.tsx`、`VersionPopover.tsx`、`frontend/src/store/useArticleStore.ts`、`frontend/src/lib/ipc.ts`、`frontend/src/index.css` | F005 预留了工具栏槽位与双色正文渲染 | 填齐第 1 行与紧凑态 `复制`/`导出`、第 2 行 `双色`/`源码↔预览`/`历史`；实现单击毛玻璃聚光灯 + 极致极简底部微调胶囊（改完保持聚焦）+ 双击单句内联手改；实现 500ms 防抖源码直编与锚定带小三角「历史」弹层；落实 `READ_ONLY` 归档边界 | AC-F006-001, AC-F006-002, AC-F006-003, AC-F006-004, AC-F006-005 |

## 实现方案

### 1. 三明治局部微调、纯本地「用回原词」与输出守卫（`backend/src/ai/refine.rs`）
- **前置门禁**：校验主题非 `ARCHIVED`（`ERR-AR-002`）、目标 `TextSpan` 存在且指令/选区非空（`ERR-AR-007`）、无并发生成/微调锁（`ERR-AR-005`）；未配 Key 返回 `ERR-AR-003` 对接 `F001` 3 行浮层续跑。
- **三明治协议与后置清洗**：
  - 取当前 `TextSpan` 之前拼接的最多 200 字作为 `<PREV>`，之后最多 200 字作为 `<NEXT>`，当前句作为 `<TARGET>`，用户自然语言作为 `<INSTRUCTION>`，System 挂载 ~1,800~2,200 Token `Humanizer-zh` 高质量标准规则核，声明严禁复述前后文、直接输出单句纯文本；
  - 对模型返回执行轻量清理守卫：剥离偶发首尾多余引号或标签残留（如 `<TARGET>`），保留原段首换行符结构；
  - 仅替换该 `TextSpan.content`，将 `origin_type` 设为 `AI_BRIDGE`（保留原 `source_capsule_id` 以便随时「用回原词」），置 `is_user_refined = true`，同步更新当前 `StyleCacheEntry`，写入 `refine_ops`、`SPAN_REFINED` 审计日志与 `⌘Z` 撤销快照。
- **0 延迟「用回原词」与「删除过渡句」**：
  - `restore_raw(topic_id, span_id)`：若 `source_capsule_id == null` 直接抛 `ERR-AR-006`；否则 0 联网读取本地 `CP.raw_content` 原样回填该句并置 `origin_type = USER_RAW`，写 `RefineOp(RESTORE_RAW, used_api = false)` 与撤销快照；
  - `delete_bridge(topic_id, span_id)`：移除该纯 AI 衔接句并合并必要换行，写 `RefineOp(DELETE_BRIDGE, used_api = false)` 与撤销快照。

### 2. 预览双击手改、源码字符级 Diff 落盘与单主题 20 版 FIFO 快照（`backend/src/storage/`）
- **双视图同源同步**：
  - **预览双击单句手改（`update_span_inline`）**：修改单条 `TextSpan.content` 并标 `origin_type = USER_EDITED`（保留原 `source_capsule_id` 方便若改偏也能点「用回原词」），携带 `expected_version` 乐观锁（`ERR-AR-010`），立即可 `⌘Z` 撤销；
  - **源码整篇直编（`update_article_from_source`）**：复用 `F005` 字符级 LCS/Myers Diff 对比旧 `spans[]` 与新 `next_markdown`，未改动片段原样保留其 `origin_type` 与 `source_capsule_id`，仅用户新增或改写的精确字符区间标为 `USER_EDITED`（原话色），500ms 防抖合批写入 SQLite（带乐观锁 `ERR-AR-010`）并同步刷新 `StyleCacheEntry` 与 `⌘Z` 栈；切视图/切主题前若存在未落盘防抖计时器，立即同步 flush 防止最后半秒打字丢失。
- **单主题 20 版 FIFO 轻量快照（`version.rs`）**：
  - 每次因 `GRAPH_REGEN`、`OVERWRITE_REFINED`、`PRE_RESTORE_GUARD` 写入新 `AV-*` 后，立即在同事务执行 `DELETE FROM article_versions WHERE topic_id = ? AND version_id NOT IN (SELECT version_id FROM article_versions WHERE topic_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 20)`，严格保证各主题独立 20 版上限且发号器永不复用已淘汰编号；
  - `restore_article_version` 先校验目标 `AV` 属于本主题且存在（否则抛 `ERR-AR-009`），单事务先存当前稿为 `PRE_RESTORE_GUARD` 再切换 `ArticleDoc` 与当前档 `StyleCacheEntry`，写 `AV_RESTORED` 日志与 `⌘Z` 撤销快照。

### 3. 聚光灯交互、极简微调胶囊与锚定「历史」弹层（`frontend/`）
- **单击聚光灯 vs 双击手改解耦**：在预览句段采用短窗口（如 `~220ms`）或立即聚焦 + 双击顺滑切入单句无框编辑器的清晰状态流（双击直接退出聚光灯并将目标句就地切为自动增高无框输入框，`Enter`/失焦提交、`Shift+Enter` 换行、`Esc` 取消），归档只读态两者均禁用。
- **极致极简底部微调胶囊（`RefineCapsule.tsx`）**：固定渲染于正文滚动区外部下方（0% 遮挡原文），彻底移除所有预设快捷形容词药丸，仅保留：
  - 主交互行：微角色（`curious` / `thinking`）+ 自然语言自由输入框 + 发送箭头 + `×` 关闭；
  - 按需极简操作键：仅在 `source_capsule_id != null && content !== sourceCapsule.raw_content` 时显示 `用回原词`（点击播放 `.anim-raw-flash` 回填闪光）；仅在 `source_capsule_id == null && origin_type === 'AI_BRIDGE'` 时显示 `删除过渡句`；
  - 源胶囊对照卡：只要 `source_capsule_id != null` 即在胶囊下方折叠展示源胶囊标签与原话；
  - 提交微调完成后**不自动关闭聚光灯**，让用户立刻对照改写后的句子，点空白或按 `Esc` 退出。
- **锚定「历史」弹层（`VersionPopover.tsx`）**：挂载于工具栏第 2 行（位于 `overflow-y-auto` 正文容器之外），以相对定位严格锚定在「历史」按钮正下方并附顶部指向小三角，绝不被滚动区裁切；点击外部或按 `Esc` 关闭。

### 4. 所见即所得纯净导出管线（`backend/src/export/purify.rs`）
- 净化断言（`purify_markdown(raw)`）：按所见即所得输出当前 `plain_markdown`（绝不擅自添加一级标题），先移除可能混入的零宽/控制噪音并折叠连续 `≥ 3` 空行为 `\n\n`，再执行强正则断言确保不含 `<TARGET>`、`</TARGET>`、`<PREV>`、`<NEXT>`、`<span>`、`</span>`、`span_id`、`capsule_id` 与 JSON 包装，断言失败直接拦截并记录错误不产出污染文件。
- 导出流程：清洗 `topic.title` 中 macOS 非法路径字符（`/`、`:`、控制符）拼出 `{clean_title}.md` 作为 `tauri-plugin-dialog` 保存弹窗默认名；用户点取消静默返回 `{ cancelled: true }`；写入磁盘遇权限不足或磁盘满返 `ERR-AR-008` 并保留前端全部编辑态；成功写入记 `DOC_EXPORTED`。

## 实施顺序

1. **三明治局部微调与 0 延迟用回原词内核**（`T001`）：建 `refine_ops` 表，落地三明治 Prompt、输出清理、0 延迟还原与删除过渡句命令。
2. **双视图字符级 Diff 落盘与撤销集成**（`T002`）：打通预览双击单句手改与源码 Diff 归属 `USER_EDITED`、乐观锁与 `⌘Z` 撤销。
3. **单主题 20 版 FIFO 快照与恢复守卫事务**（`T003`）：修复原型全局截断，落地独立 20 版 FIFO 淘汰与 `PRE_RESTORE_GUARD` 恢复事务。
4. **双色开关、毛玻璃聚光灯、极简微调胶囊与双击手改**（`T004`）：落地前端预览精修完整体验与改后保持聚焦。
5. **源码双视图（500ms 防抖）与锚定「历史」弹层**（`T005`）：补齐源码直编、切页 flush 保护、带小三角锚定历史弹层与归档只读边界。
6. **纯净 Markdown 净化断言、复制与 macOS 原生导出内核**（`T006`）：落地净化断言、文件名清洗、原生保存写盘与 MIT 声明核验。
7. **工作台工具栏完整复制/导出接入**（`T007`）：填齐展开态与 `240px` 紧凑态复制/导出真实调用与 `ERR-AR-008` 保稿反馈。
8. **F006 与 M2 端到端验收与双模真机走查**（`T008`）：完成全部自动化测试、真实多模型三明治实测与触控板走查，关闭 `OQ-001`/`OQ-002` 并记录 `docs/verification/F006-verification.md`。

## 依赖与风险

| 依赖/风险 | 影响 | 应对 | 验证时机 |
|---|---|---|---|
| 不同 BYOK 模型在三明治微调中顺带输出引号或重复 `<PREV>`/`<NEXT>` 末尾词句（`OQ-001`） | 替换后局部多出引号或重复半句 | Prompt 严禁输出引号/前后文，并在 `refine.rs` 后置守卫检测首尾多余引号及与前后文边界重叠的子串自动剥离 | `T001` 单测 + `T008` 多模型实测 |
| 预览区单击聚光灯与双击单句手改在 MacBook 触控板轻点下易互相干扰（`OQ-002`） | 双击时先闪一下聚光灯再切编辑框，显得抖动 | 封装统一点击区分器并在双击触发时立即取消待决聚光灯状态，真机触控板实测打磨体感 | `T004` 单测 + `T008` 真机 |
| 源码视图连续打字后用户立刻点「切换预览」或切换主题，500ms 防抖尚未落盘 | 最后几百毫秒输入丢失 | 在切视图、切主题、点复制/导出及窗口卸载钩子中主动 flush 待提交防抖缓冲 | `T005` 集成单测 |
| 源码大幅删改后乐观锁冲突或 Diff 错位 | 覆盖他人/异步更新或双色标记异常 | 强制校验 `ArticleDoc.version`（`ERR-AR-010`），任何 Diff 异常退化为安全整段 `USER_EDITED`（保证不丢一字） | `T002` 单测 |

## 回退策略

- `refine_ops` 为独立新增表，局部微调与导出模块独立封装在 `backend/src/ai/refine.rs` 与 `backend/src/export/`，单点问题可局部回退不影响 `F005` 成文与 3 档缓存；
- 任何恢复旧版本操作均先自动存 `PRE_RESTORE_GUARD` 快照，且微调/双视图手改全入 `⌘Z` 栈，用户端与数据层双保险防误操作丢稿。

## 验收映射

| AC | Eval | 实现结果 | 最窄验证方法 | 预期证据 |
|---|---|---|---|---|
| AC-F006-001 | EV-F006-001 | 预览态「双色」开关与跨行闭合高亮；单击跨行句触发 `blur(2.6px)+opacity:0.30` 聚光灯与 0% 遮挡极简自然语言胶囊（无冗余快捷药丸）；三明治协议仅替换当前句、AI 改写标 `AI_BRIDGE` 保溯源且完成后保持聚焦、可 `⌘Z` 撤销 | 运行 `cargo test ai::refine` + 前端 `RefineCapsule` / `ArticleWorkbench` Vitest 测试与双模走查 | 前后文逐字未变断言、改后 `focusedSpan` 保持且 `用回原词` 浮现、跨行闭合截图无断口 |
| AC-F006-002 | EV-F006-002 | 断网下对改写过的原话关联句点「用回原词」0 延迟纯本地回填 `CP.raw_content` 恢复 `USER_RAW`；纯 AI 过渡句仅显「删除过渡句」且可删/撤销，服务层拦 `ERR-AR-006` | 运行 `cargo test commands::refine::restore_raw` + 前端断网 0 网络断言测试 | 网络调用次数 `== 0`、回填与 `CP.raw_content` 逐字节相等、纯过渡句命中 `ERR-AR-006` |
| AC-F006-003 | EV-F006-003 | 预览双击单句无框手改与源码 `500ms` 防抖直编均带乐观锁（`ERR-AR-010`）与 `⌘Z` 撤销；重启后预览双色中手改 15 字经字符级 Diff 标为 `USER_EDITED`（原话色），未改原句保溯源 | 运行 `cargo test storage::article::source_diff` + 前端双视图防抖/flush 与重启持久化测试 | 手改区间 `origin_type == USER_EDITED`、未改句 `source_capsule_id` 保留、乐观锁冲突测试全绿 |
| AC-F006-004 | EV-F006-004 | 「历史」弹层带小三角锚定图标正下方不裁切；单主题严格 20 版 FIFO 淘汰（不串扰其他主题、编号不复用）；恢复前自动存 `PRE_RESTORE_GUARD` 且弹 Toast「撤销」，缺失快照拦 `ERR-AR-009` | 运行 `cargo test storage::version::fifo_and_guard`（2 主题 21 版写入与恢复）+ 前端 `VersionPopover` 定位测试 | 第 1 版物理淘汰且 `TP-0003` 不受影响、恢复后新增 `PRE_RESTORE_GUARD` 记录、`ERR-AR-009` 命中 |
| AC-F006-005 | EV-F006-005 | 展开态与 `240px` 紧凑态一键复制与 macOS 原生保存导出 `.md` 严格所见即所得并过净化断言；取消弹窗静默返回，只读目录抛 `ERR-AR-008` 保全文；归档只读可复制导出；MIT 声明齐全 | 运行 `cargo test export::purify`（注入含 `<TARGET>`/`<span>`/`span_id`/多空行样本）与只读目录写盘失败测试 + 检查 `THIRD_PARTY_LICENSES.md` | 导出文件正则断言 0 残留、取消无报错、`ERR-AR-008` 保编辑态、MIT 文件与关于页文案核验通过 |

用例定义将在后续通过 `$project-evals` 沉淀至 `evals/F006.json`；本轮规划阶段记录待绑定检查，实现后补齐真实命令与运行证据写入 `docs/verification/`。
