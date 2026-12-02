---
document: feature-tasks
feature: F005
status: in-progress
updated: "2026-12-02"
---

# F005 · 成文工作台、3 档本地缓存与防漂移底座 任务

## 任务规则

- 一个 Task 交付一个可独立验证的结果，可以跨界面、内核、数据与测试。
- 不使用技术车道标签，不按固定分钟数拆分。
- 只有完成证据和最窄验证结果真实存在后才勾选。

## 任务清单

- [x] T001 扩展 SQLite 成文、3 档缓存与保护性快照基表，并同步 `PSD-008` 参与成文集合与服务层门禁
  - 来源：PSC-001, PSC-002, PSC-005, PSC-008, AC-F005-002, AC-F005-004
  - 依赖：无
  - 修改：`backend/src/storage/schema.sql`、`backend/src/storage/graph.rs`、`backend/src/storage/article.rs`、`frontend/src/utils/graph.ts`
  - 完成证据：版本化建齐 `article_docs`、`style_cache_entries`（按 `topic_id + graph_fingerprint + style_tier` 唯一索引）与预留 `article_versions`（20 版 FIFO 保护钩子）；前后端统一 `get_participating_capsules` 口径（`1` 卡=该卡，`≥ 2` 卡=仅连 `CONFIRMED` 实线卡；孤立备选卡不显序号、不计入 `graph_fingerprint`）；落地服务层门禁：`TP-INBOX` 拦截、归档 `READ_ONLY` 拒写（`ERR-AR-002`，放行已缓存切档）、空画布或 `≥ 2` 卡 `0` 实线拦截（`ERR-AR-001` 不联网）及主题级成文并发锁（`ERR-AR-005`）
  - 验证：EV-F005-002, EV-F005-004；运行 `cargo test storage::graph`、`cargo test storage::article` 与前端 `graph.test.ts` 验证双端参与集合、指纹一致性与全部门禁断言全绿

- [x] T002 实现单主题参与胶囊最小上下文、本地免费口吻锚点与分档 `Humanizer-zh` Prompt 装配器
  - 来源：PSC-003, PSC-006, PSC-008, PSC-010, AC-F005-003, AC-F005-004
  - 依赖：T001
  - 修改：`backend/src/ai/style_anchor.rs`、`backend/src/ai/humanizer_core.rs`、`backend/src/ai/article_prompt.rs`
  - 完成证据：仅序列化当前主题按 `reading_order` 排好序的参与成文胶囊与已确认实线关系词（0 字节含其他主题、`TP-INBOX` 或未连线备选卡，只读访问 `CP.raw_content`）；实现本地免费口吻锚点统计（平均句长、第一人称视角、口语特征）；按 `PSD-009` 固化 `Humanizer-zh` 质量优先分档静态前缀（标准高质量核 ~1,800~2,200 Token 供 `LIGHT_SMOOTH` 与微调、满血散文精华版 ~3,000~3,500 Token 供 `FORMAL_ARTICLE`，含全部 31 条中文模式、保留边界、中文正反例与交付自检，复用 Prompt Cache 且仅约束 `AI_BRIDGE` 严禁触碰 `USER_RAW`）；按 3 档装配结构化 JSON Prompt 与温度参数（`CONCAT_ONLY` `0.1~0.2` / `LIGHT_SMOOTH` `0.3~0.4` / `FORMAL_ARTICLE` `0.4~0.5`）
  - 验证：EV-F005-003, EV-F005-004；运行 `cargo test ai::article_prompt` 与 `cargo test ai::style_anchor` 校验跨主题/孤立卡 0 泄漏、规则核按档挂载与口吻锚点计算准确

- [x] T003 实现本地字符级 LCS/Myers Diff 原话防漂移校准与 `CONCAT_ONLY` `<85%` 底线熔断管线
  - 来源：PSC-003, PSC-006, PSC-010, AC-F005-003
  - 依赖：T002
  - 修改：`backend/src/ai/diff_guard.rs`、`backend/src/ai/concat_fallback.rs`、`backend/src/ai/article_pipeline.rs`
  - 完成证据：实现容错 JSON `spans[]` 提取与字符级 LCS/Myers Diff 校准——逐字比对声明 `"type": "raw"` 片段与本地只读 `CP.raw_content`（允许首尾标点微调），仅真实匹配区间标 `USER_RAW` 挂 `source_capsule_id`，模型擅改/扩写/插句区间强制切分降级为 `AI_BRIDGE`（`source_capsule_id = null`）；实现 `CONCAT_ONLY` 原话保留率计算，`< 85%` 或 JSON 损坏自动 `temp=0.1` 重试 1 次，仍不达标平滑降级为本地确定性模板串联（100% 保留参与胶囊原话 + 实线关系词）
  - 验证：EV-F005-003；运行 `cargo test ai::diff_guard` 与 `cargo test ai::concat_fallback`（注入半句偷改与 60% 吞字回包）全部断言通过

- [x] T004 实现成文合成、3 档本地缓存命中、强制重抽存 `AV` 与 30s 超时真实报错命令
  - 来源：PSC-001, PSC-002, PSC-005, PSC-007, PSC-008, PSC-009, AC-F005-002, AC-F005-004
  - 依赖：T003
  - 修改：`backend/src/commands/article.rs`、`backend/src/storage/article.rs`
  - 完成证据：实现 `generate_article`（支持虚线「全部确认并生成 / 仅按已确认关系生成」与强制重抽）及 `switch_article_style`；未配 Key 返回 `ERR-AR-003` 对接 `F001` 单槽 3 行浮层自动续跑；同指纹切已缓存档 0 API 秒返回（`hit_count + 1`、0 新增 `AV`）；画布变动重生成或顶栏强制重抽覆写旧稿前自动落盘保护性 `AV`（20 版 FIFO 淘汰）；网络错误/30s 超时/`401` 真实报错（`ERR-AR-004`/`ERR-ST-003`）、必释并发锁且 100% 保留旧稿（首次生成回退 `EMPTY`，绝不伪造假成文）；写入 `DOC_GENERATED` / `STYLE_SWITCHED` 脱敏 `LocalAuditLog`
  - 验证：EV-F005-002, EV-F005-004；运行 `cargo test commands::article`（Mock HTTP 计数 0 API 缓存命中、并发 3 连点、30s 超时保原稿、重抽 `AV` 留存与归档只读拦截）全绿

- [x] T005 实现画布与右侧 `240px` 留白空态统一显隐门禁、虚线双分支轻气泡与顶栏随时重抽入口
  - 来源：PSC-002, PSC-007, PSC-011, AC-F005-001
  - 依赖：T004
  - 修改：`frontend/src/store/useArticleStore.ts`、`frontend/src/components/LogicCanvas.tsx`、`frontend/src/components/ArticleWorkbench.tsx`
  - 完成证据：严格执行 `PSD-008` 显隐联动（`TP-INBOX` 隐整栏；活跃主题 `0` 卡及「`≥ 2` 卡 `0` 实线」时顶栏与右侧 `240px` 留白区均隐藏「生成文章」；`1` 卡及「`≥ 2` 卡且 `≥ 1` 实线」时两边同步浮现，且仅连实线卡显示阅读序号）；成文前右侧严格保持 `EMPTY` 固定 `240px` 留白；画布同时存在未确认虚线时点「生成文章」弹双分支轻气泡「全部确认并生成 / 仅按已确认关系生成」（选后者画布未确认虚线保持不动）；成文后顶栏继续保留「生成文章」随时触发当前画布与当前档位强制重抽
  - 验证：EV-F005-001；运行前端显隐状态矩阵、虚线双分支与顶栏重抽 Vitest 单测全通过

- [x] T006 实现「翡翠青光脉沿实线蔓延」成文仪式动效、孤立卡退淡与骨架屏精准浮现
  - 来源：PSC-007, PSC-011, AC-F005-001
  - 依赖：T005
  - 修改：`frontend/src/index.css`、`frontend/src/components/LogicCanvas.tsx`、`frontend/src/components/LinkLayer.tsx`、`frontend/src/components/ArticleWorkbench.tsx`
  - 完成证据：触发成文或切未缓存档瞬间，画布对参与成文的胶囊按阅读序 `1→2→3…`（错开 `~110ms`）泛起翡翠青边光涟漪，沿已确认实线播放独立手写的 SVG 翡翠青光流逐段蔓延（零第三方动效拷贝），未连线孤立备选卡轻微退淡（`opacity: 0.55`，成文完成或报错复原）；右侧弹簧展宽至固定 `540px` 展示骨架屏 + 微角色 `thinking`，等待完整 JSON 过完本地 Diff 与 85% 熔断后一次性柔和浮现精准双色正文
  - 验证：EV-F005-001；运行前端动效状态绑定与骨架屏→成文切换 Vitest 单测，确认仅连线卡与实线激活光脉、孤立卡退淡且无闪错色跳变

- [x] T007 实现固定 `240px↔540px` 双态展开/缩小、清爽双行工具栏、3 档秒切与 `is_graph_stale` 轻药丸
  - 来源：PSC-002, PSC-005, PSC-006, PSC-007, PSC-011, AC-F005-001, AC-F005-002
  - 依赖：T006
  - 修改：`frontend/src/components/ArticleWorkbench.tsx`
  - 完成证据：锁死 `540px` 完整展开态 ↔ `240px` 紧凑预览态一键「缩小 / 展开」切换（无自由拖动分隔条，全按钮 `whitespace-nowrap shrink-0`）；第 1 行提供 `缩小` + 3 档弹簧分段切换（同指纹命中缓存 0 延迟秒切）；第 2 行不摆重复常驻刷新图标，仅当参与成文图谱指纹变化（`is_graph_stale`）时轻显 `画布已更新 · 重新生成`（改孤立备选卡不触发），并对 `F006` 专属按钮仅留干净槽位不摆假按钮；正文默认渲染跨行闭合双色高亮与底栏字数/原话占比；归档主题 `READ_ONLY` 可切看已缓存档并拦未缓存切档与重生成（`ERR-AR-002`）
  - 验证：EV-F005-001, EV-F005-002；运行前端双态宽度、3 档缓存切换、孤立卡不标脏与归档只读 Vitest 单测全绿

- [ ] T008 完成 F005 防漂移、缓存、故障注入与真机多模型双模验收并记录验证证据
  - 来源：PSC-001, PSC-002, PSC-003, PSC-005, PSC-006, PSC-007, PSC-008, PSC-009, PSC-010, PSC-011, AC-F005-001, AC-F005-002, AC-F005-003, AC-F005-004
  - 依赖：T007
  - 修改：`docs/verification/F005-verification.md`
  - 完成证据：跑通 `AC-F005-001`~`004` 全部自动化测试（偷改 Diff 降级、`CONCAT_ONLY` 60% 吞字熔断、3 档缓存 0 API、孤立卡隔离、强制重抽 `AV`、并发与 30s 超时真实报错保原稿、归档只读）；真机接入真实 BYOK 模型实测 3 档 JSON 与标点容差 Diff 校准（关闭 `OQ-001`），并在浅/暗双模下走查「翡翠青光脉蔓延」节奏与固定 `240px↔540px` 无折行视觉（关闭 `OQ-002`），真实命令与结果落盘至 `docs/verification/F005-verification.md`
  - 验证：EV-F005-001 ~ EV-F005-004；执行全量 Rust 与前端测试套件、Mock 抓包/防漂移测试及真机双模走查，确保 0 失败项

## Task 数量复核

- 任务总数：8
- 原因：不适用；任务总数位于 6~18 的合理区间，每条任务均对应单一可独立验证的结果。

## 执行记录

| 日期 | 状态变化 | 完成证据 | 偏差/剩余项 |
|---|---|---|---|
| 2026-12-02 | planned | `spec.md`、`plan.md`、`tasks.md` 三件套已按确认方案落盘，并同步 `product-spec.md`（`PSD-008`）与 `F003/spec.md` 参与成文口径，通过就绪校验 | 本轮仅完成规划文档，未编写业务代码；待验证项 `OQ-001`（真实多模型 JSON 与标点容差 Diff 校准）与 `OQ-002`（浅/暗双模翡翠青光脉蔓延节奏与亮度走查）保留至实现阶段关闭 |
| 2026-12-02 | in-progress | 代码实现、Rust/Vitest 自动化测试、Evals 绑定与 `FuWrite.app` 打包通过（见 `docs/verification/F001-F007-verification.md`） | `T008` 含真机 Keychain/通知/触控板走查或真实 BYOK API 实测，待用户授权与真机确认 |
