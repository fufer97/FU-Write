---
document: feature-tasks
feature: F006
status: in-progress
updated: "2026-12-02"
---

# F006 · 聚光灯自然语言微调、双视图、快照与纯净导出 任务

## 任务规则

- 一个 Task 交付一个可独立验证的结果，可以跨界面、内核、数据与测试。
- 不使用技术车道标签，不按固定分钟数拆分。
- 只有完成证据和最窄验证结果真实存在后才勾选。

## 任务清单

- [x] T001 实现三明治协议局部自然语言微调、0 延迟「用回原词」与「删除过渡句」后端服务
  - 来源：PSC-002, PSC-006, PSC-007, PSC-009, AC-F006-001, AC-F006-002
  - 依赖：无
  - 修改：`backend/src/storage/schema.sql`、`backend/src/ai/refine.rs`、`backend/src/commands/refine.rs`
  - 完成证据：版本化新增 `refine_ops` 表；实现三明治边界协议（前后各 ≤200 字只读 `<PREV>`/`<NEXT>` + `<TARGET>` + 自然语言 `<INSTRUCTION>` + ~1,800~2,200 Token `Humanizer-zh` 高质量标准规则核，复用 Prompt Cache）及输出去引号/边界复述清理守卫，仅替换目标 `TextSpan` 并标为 `AI_BRIDGE`（保留 `source_capsule_id`）、同步刷新 `StyleCacheEntry` 置 `is_user_refined = true`；实现 0 延迟纯本地「用回原词」（回填 `CP.raw_content` 置 `USER_RAW`，纯过渡句拦 `ERR-AR-006`）与「删除过渡句」；拦截空指令 `ERR-AR-007`、归档只读 `ERR-AR-002`、并发锁 `ERR-AR-005`、30s 超时真报 `ERR-AR-004` 保原句，写 `SPAN_REFINED` 审计日志
  - 验证：EV-F006-001, EV-F006-002；运行 `cargo test ai::refine` 与 `cargo test commands::refine` 验证三明治上下文构造、0 延迟回填、超时保原句及 `ERR-AR-006`/`007` 全部通过

- [x] T002 实现预览双击手改与源码字符级 Diff 落盘、乐观锁保护及 `⌘Z` 撤销集成
  - 来源：PSC-002, PSC-004, PSC-006, PSC-009, PSC-010, AC-F006-003
  - 依赖：T001
  - 修改：`backend/src/storage/article.rs`、`backend/src/storage/undo.rs`、`backend/src/commands/article.rs`
  - 完成证据：实现 `update_span_inline`（预览双击单句手改直接标 `USER_EDITED` 保留溯源）与 `update_article_from_source`（复用 F005 字符级 LCS/Myers Diff 仅将用户手改/新增区间标为 `USER_EDITED` 并尽量保留未改原句的 `source_capsule_id`）；写入强制校验 `ArticleDoc.version` 乐观锁（冲突返 `ERR-AR-010`），同步回写 `StyleCacheEntry`、写 `DOC_MANUAL_EDITED` 日志并将微调与双视图手改统一接入 `⌘Z` 撤销栈
  - 验证：EV-F006-003；运行 `cargo test storage::article::source_diff` 与 `cargo test storage::undo` 验证手改归 `USER_EDITED`、原句溯源保留、乐观锁拦截与撤销还原全绿

- [x] T003 实现单主题 20 版 FIFO 轻量快照 `AV` 管理与 `PRE_RESTORE_GUARD` 恢复守卫事务
  - 来源：PSC-002, PSC-004, PSC-005, PSC-007, PSC-010, AC-F006-004
  - 依赖：T002
  - 修改：`backend/src/storage/version.rs`、`backend/src/commands/version.rs`
  - 完成证据：完善 `article_versions` 查询与 3 类触发时机（`GRAPH_REGEN` / `OVERWRITE_REFINED` / `PRE_RESTORE_GUARD`）自动写入，严格按**单主题独立上限 `20 版` FIFO** 物理淘汰最旧条目（不跨主题误删、编号永不复用）；实现 `restore_article_version`：拦归档 `ERR-AR-002` 与失效快照 `ERR-AR-009`，单事务先存当前稿为 `PRE_RESTORE_GUARD` 再恢复目标版本并同步 `StyleCacheEntry`，记 `AV_RESTORED` 入 `⌘Z` 撤销栈
  - 验证：EV-F006-004；运行 `cargo test storage::version`（2 主题 21 版淘汰 + 恢复守卫 + 编号不复用 + `ERR-AR-009`）断言全绿

- [x] T004 实现双色高亮开关、毛玻璃聚光灯、极致极简底部微调胶囊与预览双击单句手改
  - 来源：PSC-002, PSC-006, PSC-007, PSC-009, PSC-011, AC-F006-001, AC-F006-002, AC-F006-003
  - 依赖：T001, T002
  - 修改：`frontend/src/components/ArticleWorkbench.tsx`、`frontend/src/components/RefineCapsule.tsx`、`frontend/src/index.css`
  - 完成证据：补齐第 2 行「双色」开关（仅预览模式显）与跨行闭合高亮（`box-decoration-break: clone`）；单击句段触发非选中句 `blur(2.6px)` + `opacity: 0.30` 聚光灯、选中句居中，滚动区外渲染极致极简底部胶囊（无冗余预设形容词药丸，仅自由输入框 + 按需 `用回原词` / `删除过渡句` + 源胶囊对照）；AI 改完标 AI 色并**保持聚光灯聚焦**（点空白或 `Esc` 退出）；双击句段就地切换无框内联单句手改（`Enter`/失焦保存归原话色，`Shift+Enter` 换行，`Esc` 取消）；归档只读态禁用微调与编辑
  - 验证：EV-F006-001, EV-F006-002, EV-F006-003；运行 `RefineCapsule` 与 `ArticleWorkbench` Vitest 测试，验证无冗余药丸、改后保持聚焦、0 延迟回填闪光与双击单句手改全通过

- [x] T005 实现源码/预览同源双视图（500ms 防抖 + 切页 flush）与锚定式「历史」快照弹层
  - 来源：PSC-002, PSC-004, PSC-005, PSC-006, PSC-007, PSC-010, PSC-011, AC-F006-003, AC-F006-004
  - 依赖：T003, T004
  - 修改：`frontend/src/components/ArticleWorkbench.tsx`、`frontend/src/components/VersionPopover.tsx`、`frontend/src/store/useArticleStore.ts`
  - 完成证据：补齐第 2 行「源码 / 预览」切换与「历史」按钮（归档只读态隐藏「历史」且源码只读）；源码视图采用等宽字体直编，`500ms` 防抖落盘且切换视图/主题前主动 flush 防丢字，命中 `ERR-AR-010` 提示并自动重载；「历史」弹层渲染于正文滚动容器之外、带指向小三角严格锚定于图标正下方不裁切，支持一键「恢复版本」并弹 Toast「撤销」
  - 验证：EV-F006-003, EV-F006-004；运行前端双视图 500ms 防抖/flush 与 `VersionPopover` 锚定渲染 Vitest 单测全绿

- [x] T006 实现所见即所得纯净 Markdown 净化断言、一键复制与 macOS 原生保存导出 `.md` 内核
  - 来源：PSC-002, PSC-007, PSC-009, PSC-010, AC-F006-005
  - 依赖：T002
  - 修改：`backend/src/export/mod.rs`、`backend/src/export/purify.rs`、`backend/src/commands/export.rs`
  - 完成证据：实现严格所见即所得的 `purify_markdown` 净化管线与强断言（不擅自补一级标题，确保零 `<TARGET>`、`</TARGET>`、`<PREV>`、`<NEXT>`、`<span>`、`span_id`、`capsule_id` 与 JSON 包装，折叠连续 `≥ 3` 空行）；打通剪贴板复制与 `tauri-plugin-dialog` macOS 原生保存导出（默认文件名取清洗非法字符后的 `主题名.md`，取消静默返回，只读目录/磁盘满返 `ERR-AR-008` 保全文，归档只读主题可正常复制导出），记 `DOC_EXPORTED` 日志；核对 `THIRD_PARTY_LICENSES.md` 与「关于」页 `Humanizer-zh` MIT 声明合规
  - 验证：EV-F006-005；运行 `cargo test export::purify`（污染样本拦截）与只读目录写盘失败单测全绿

- [x] T007 填齐成文工作台展开态与 `240px` 紧凑态「复制 / 导出」入口及异常保稿交互
  - 来源：PSC-002, PSC-007, PSC-009, PSC-010, PSC-011, AC-F006-005
  - 依赖：T005, T006
  - 修改：`frontend/src/components/ArticleWorkbench.tsx`、`frontend/src/lib/ipc.ts`
  - 完成证据：接入第 1 行右侧与 `240px` 紧凑态顶栏「复制」「导出」真实 IPC（导出前自动 flush 源码待存缓冲，复制成功短切 `✓` + 轻 Toast，原生弹窗取消静默无报错，`ERR-AR-008` 弹轻 Toast 且编辑态与全文 100% 保留），验证展开态与紧凑态全部按钮 `whitespace-nowrap shrink-0` 零折行
  - 验证：EV-F006-005；运行前端复制/导出取消/写盘失败保稿 Vitest 测试全通过

- [ ] T008 完成 F006 与 M2 主线端到端验收、真机触控板/双模走查并记录验证证据
  - 来源：PSC-002, PSC-004, PSC-005, PSC-006, PSC-007, PSC-009, PSC-010, PSC-011, AC-F006-001, AC-F006-002, AC-F006-003, AC-F006-004, AC-F006-005
  - 依赖：T007
  - 修改：`docs/verification/F006-verification.md`
  - 完成证据：完成 `AC-F006-001`~`005` 及 M2 里程碑（`F004`+`F005`+`F006`，对应 Product Spec 门槛 `G2`/`G3`/`G4`）端到端验收：真机接入多模型校验三明治输出清理守卫（关闭 `OQ-001`）、真机触控板验证单击聚光灯与双击单句手改无闪烁冲突及浅/暗双模跨行闭合高亮（关闭 `OQ-002`）、断网 0 延迟用回原词、双视图 500ms 重启持久化、第 21 版单主题 FIFO 淘汰、导出 `.md` 正则净化断言与 MIT 合规核验，真实命令与结果落盘至 `docs/verification/F006-verification.md`
  - 验证：EV-F006-001 ~ EV-F006-005；执行全量 Rust 与前端测试套件、导出文件净化断言与真机浅/暗双模走查，确保 0 失败项

## Task 数量复核

- 任务总数：8
- 原因：不适用；任务总数位于 6~18 的合理区间，每条任务均对应单一可独立验证的结果。

## 执行记录

| 日期 | 状态变化 | 完成证据 | 偏差/剩余项 |
|---|---|---|---|
| 2026-12-02 | planned | `spec.md`、`plan.md`、`tasks.md` 三件套已按确认方案落盘并通过就绪校验 | 本轮仅完成规划文档，未编写业务代码；待验证项 `OQ-001`（多模型三明治输出去引号/防复述校准）与 `OQ-002`（真机触控板单击聚光灯与双击单句手改区分手感校准）保留至实现阶段关闭 |
| 2026-12-02 | in-progress | 代码实现、Rust/Vitest 自动化测试、Evals 绑定与 `FuWrite.app` 打包通过（见 `docs/verification/F001-F007-verification.md`） | `T008` 含真机 Keychain/通知/触控板走查或真实 BYOK API 实测，待用户授权与真机确认 |
