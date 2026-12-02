---
document: feature-plan
feature: F005
status: ready
updated: "2026-12-02"
---

# F005 · 成文工作台、3 档本地缓存与防漂移底座 实施计划

## 现有上下文与复用

- **当前实现与前置依赖**：本 Feature 承接 `F001`（BYOK 无状态调度通道、30s 硬超时、macOS Keychain 读密钥、3 行浮层单槽续跑、微角色与轻音效）、`F003`（参与成文胶囊排序、已确认实线与 `graph_fingerprint`）及 `F004`（未确认虚线态与「全部确认」能力）；完成后为 `F006`（聚光灯微调、双视图编辑、快照恢复与纯净 `.md` 导出）提供稳定成文底座。
- **直接复用点**：
  - `../Raw/5-前端原型/src/components/ArticleWorkbench.tsx`：复用固定 `240px`（留白/紧凑预览）↔ `540px`（完整展开）双态弹簧布局骨架、清爽双行工具栏排布、3 档分段滑动控件、骨架屏加载态、跨行闭合双色底纹（`.span-multiline-hl`）及底栏字数/原话占比统计；
  - `../Raw/5-前端原型/src/index.css`：复用双模双色高亮 Token（`--human-hl-bg`/`--ai-hl-bg`）及卡片脉冲 `anim-synth-pulse` 灵感，独立手写扩展「翡翠青光脉沿实线蔓延」的 SVG 光流动画；
  - `../Raw/7-参考资料/3-AI润色与Humanizer方案/upstream-humanizer-zh/SKILL.md` & `FuWrite-AI润色Prompt规范与质量保障开发方案.md`：按 `PSD-009` 质量优先策略，剔除无关代码/文件工具规范后提炼为分档高质量规则核（标准核 ~1,800~2,200 Token / 正式成文满血散文精华版 ~3,000~3,500 Token），完整保留 31 条中文模式、非黑名单保留边界、正反 Few-shot 示例与交付自检。
- **必须替换的原型局限**：
  1. **原型 `byok.ts` 成文无防漂移与假兜底**：原型仅发 2 行短 Prompt、盲信模型 `"type": "raw"`、无字符级 Diff 与 `< 85%` 熔断，且网络报错静默 `catch {}` 塞假文案；正式版在 Rust 内核落地完整 3 档 Prompt + 口吻锚点 + 字符级 LCS/Myers Diff + `CONCAT_ONLY` `<85%` 重试/熔断，网络/超时/401 一律真实报错保原稿；
  2. **原型 0 张卡或 0 实线也显示「生成文章」**：正式版严格执行 `PSD-008`（`0` 张卡隐藏、`1` 张卡显示、`≥ 2` 张卡必须 `≥ 1` 条已确认实线才同步浮现，且仅连实线胶囊参与序号/指纹/成文）；
  3. **原型缓存仅存内存**：正式版将 `article_docs`、`style_cache_entries` 及保护性 `article_versions` 持久化于 SQLite，重启不丢缓存与成文。
- **必须保持的 Product Spec 合同**：PSC-001, PSC-002, PSC-003, PSC-005, PSC-006, PSC-007, PSC-008, PSC-009, PSC-010, PSC-011。

## 影响范围

| 路径/模块 | 当前职责 | 计划变化 | 对应 AC |
|---|---|---|---|
| `backend/src/storage/`（`schema.sql`、`graph.rs`、`article.rs`）与 `frontend/src/utils/graph.ts` | F003 已有胶囊/连线与基础指纹函数 | 版本化建齐 `article_docs`、`style_cache_entries` 与预留 `article_versions`（20 版 FIFO 保护钩子）；同步前后端 `get_participating_capsules` 口径（`1` 卡=该卡，`≥ 2` 卡=仅连实线卡），更新阅读序与 `graph_fingerprint` 计算；实现成文门禁与并发锁 | AC-F005-002, AC-F005-004 |
| `backend/src/ai/`（`style_anchor.rs`、`humanizer_core.rs`、`article_prompt.rs`、`diff_guard.rs`、`concat_fallback.rs`、`article_pipeline.rs`） | F001/F004 已有 HTTP 客户端与关联守卫 | 实现单主题参与胶囊最小上下文序列化、本地免费口吻锚点统计、分档高质量 `Humanizer-zh` 规则核（标准核 ~1,800~2,200 Token / 满血散文精华版 ~3,000~3,500 Token）、分档 Prompt 装配、容错 JSON 提取、字符级 LCS/Myers Diff 原话防漂移校准与 `CONCAT_ONLY` `<85%` 低温重试+本地确定性串联熔断 | AC-F005-003, AC-F005-004 |
| `backend/src/commands/article.rs` | 无 | 提供 `generate_article`（含虚线双分支与强制重抽前自动存 `AV`）与 `switch_article_style`（同指纹 0 API 缓存命中、归档只读守卫 `ERR-AR-002`、30s 超时真实报错保原稿 `ERR-AR-004`、写 `DOC_GENERATED`/`STYLE_SWITCHED` 审计日志） | AC-F005-002, AC-F005-004 |
| `frontend/src/store/useArticleStore.ts`、`frontend/src/components/ArticleWorkbench.tsx`、`LogicCanvas.tsx`、`LinkLayer.tsx`、`frontend/src/index.css` | F004 已有画布与空白右侧区域 | 落地 `PSD-008` 统一显隐门禁与虚线双分支轻气泡、成文瞬间「翡翠青光脉沿实线蔓延 + 孤立备选卡退淡」动效、固定 `240px↔540px` 双态弹簧展宽/缩小（无自由拖动条）、骨架屏等待与校准后一次性柔和浮现双色正文、3 档分段秒切、`is_graph_stale` 轻药丸及顶栏保留「生成文章」强制重抽 | AC-F005-001, AC-F005-002 |

## 实现方案

### 1. 「参与成文集合」统一口径与 SQLite 持久化（`backend/src/storage/`）
- **参与成文集合（`PSD-008`）**：前后端共享统一规则 `get_participating_capsules(active_caps, confirmed_links)`：
  - `active_caps.len() == 0` → 空集合（不可成文）；
  - `active_caps.len() == 1` → `[active_caps[0]]`（序号 `1`，可直接成文）；
  - `active_caps.len() >= 2` → 仅保留 `capsule_id` 出现在至少 1 条 `CONFIRMED` 实线 `source_capsule_id` 或 `target_capsule_id` 中的胶囊；若为 0 条实线则参与集合为空（不可成文，UI 隐藏「生成文章」，服务层拦 `ERR-AR-001`）。
  - 仅参与集合显示画布阅读序号、参与 `graph_fingerprint` 计算并作为 `CONCAT_ONLY` 85% 保留率分母，修改孤立备选卡绝不触发 `is_graph_stale`。
- **数据表设计**：
  - `article_docs(doc_id, topic_id UNIQUE, doc_status, active_style, view_mode, highlight_enabled, graph_fingerprint, spans_json, plain_markdown, user_origin_ratio, is_user_refined, version, updated_at)`；
  - `style_cache_entries(cache_id, topic_id, graph_fingerprint, style_tier, spans_json, plain_markdown, user_origin_ratio, hit_count, created_at, UNIQUE(topic_id, graph_fingerprint, style_tier))`；
  - 预留 `article_versions(version_id, topic_id, trigger_type, style_tier, graph_fingerprint, spans_json, plain_markdown, summary_excerpt, user_origin_ratio, created_at)`：在画布改动重生成或顶栏强制重抽覆写旧稿前自动写入保护性 `AV` 并按单主题上限 `20 版` 执行 FIFO 物理淘汰（`AV` 弹窗浏览与一键恢复在 `F006` 暴露）。

### 2. 分档 Prompt 装配、口吻锚点与 `Humanizer-zh` 质量优先分档规则核（`backend/src/ai/`）
- **本地免费口吻锚点（`style_anchor.rs`）**：对参与成文的胶囊本地统计：① 平均句长（按中文句末/逗号分句均值）；② 是否使用第一人称（`我/咱们/自己`）；③ 口语化程度标签（短句/口语词特征），拼入 3 行精简锚点说明，0 额外 API 费用。
- **`Humanizer-zh` 质量优先分档规则核（`humanizer_core.rs`，`PSD-009`）**：剔除上游 `SKILL.md` 中无关的代码/文件工具规范，固化两档静态 System 前缀（字节固定，自动复用 DeepSeek / GLM 等服务端 Prompt Cache），均严禁触碰 `USER_RAW`：
  - **标准高质量核（~1,800~2,200 Token，供 `LIGHT_SMOOTH` 与 `F006` 局部微调复用）**：完整 4 条约束优先级 + A~F 组 31 条中文模式精华（覆盖假想敌辩论、伪深度、层叠“的”、限定词堆叠、戏剧化碎片等）+「非词语黑名单」保留边界 + 6~8 组高质量中文「❌ AI 腔 vs ✅ 真人口吻 / 保留边界」对照例 + 交付前自检；
  - **满血散文精华版（~3,000~3,500 Token，供 `FORMAL_ARTICLE` 专用）**：在标准核基础上补齐完整文体与声音校准、10+ 组覆盖开头/段间过渡/收尾的完整正反对照与保留边界示例及 6 项交付前核对清单。
- **分档策略（`article_prompt.rs`）**：
  - `CONCAT_ONLY`（`temp 0.15`）：不挂冗长规则核，极短原话锁定指令 + 仅按 `LK.relation_label` 补 ≤10 字连接词与换行；
  - `LIGHT_SMOOTH`（默认，`temp 0.35`）：规则核 + 口吻锚点 + 完整保留原话，仅补 ≤25 字自然短过渡与克制收束；
  - `FORMAL_ARTICLE`（`temp 0.45`）：规则核 + 口吻锚点 + 简短标题与顺畅段首段尾，完整保留原话核心为 `USER_RAW`。
  - 严格限定仅传入当前 `topic_id` 的参与成文胶囊与实线关系词，要求输出 `{ "spans": [{ "type": "raw"|"bridge", "capsule_id": ..., "text": ... }] }`。

### 3. 本地字符级 Diff 防漂移校准与 85% 熔断（`diff_guard.rs` & `concat_fallback.rs`）
- **防线 1 · 字符级 LCS/Myers Diff 校准**：
  1. 容错解析模型 JSON 中的 `spans[]`；
  2. 对每条 `type == "raw"` 且 `capsule_id` 合法的片段，读取本地只读 `CP.raw_content`，按字符级执行 LCS/Myers 对齐（忽略首尾纯标点微调差异）；
  3. 连续匹配原话的区间保留 `USER_RAW` + `source_capsule_id`；模型擅自替换、扩写或插入的字符区间被精确切分出并**强制降级标为 `AI_BRIDGE`（`source_capsule_id = null`）**；
  4. 凡引用无效/跨主题 `capsule_id` 的片段统一降级为 `AI_BRIDGE`；全程绝不写入 `capsules.raw_content`。
- **防线 2 · `CONCAT_ONLY` 85% 原话保留率底线熔断**：
  1. 计算校准后全部 `USER_RAW` 有效非空白字数之和 ÷ 参与成文胶囊总非空白字数；
  2. 若 `< 85%` 或模型返回彻底损坏无法解析的 JSON，自动以 `temperature = 0.1` 强化锁定重试 1 次；
  3. 若重试后仍 `< 85%` 或损坏，熔断降级为**本地确定性模板串联**（按 `reading_order` 原样输出 100% 参与胶囊 `raw_content` 标 `USER_RAW`，胶囊间按已确认实线 `relation_label` 补 `\n\n{relation_label}，` 或 `\n\n` 标 `AI_BRIDGE`），确保绝不丢字。
- **真实网络故障隔离**：遇到断网、HTTP `401`/`403`（`ERR-ST-003`）、`404`/`5xx` 或 `>30s` 硬超时（`ERR-AR-004`）一律立即中止并释放主题级并发锁，**不触发本地串联伪装成功**，100% 保留原有成文（首次生成安全回退 `EMPTY`）。

### 4. 成文仪式动效、固定双宽工作台与 3 档缓存交互（`frontend/`）
- **统一显隐与双分支气泡**：`LogicCanvas` 顶栏与 `ArticleWorkbench` 留白态共用 `canGenerateArticle` 派生状态（`ACTIVE && (capCount === 1 || (capCount >= 2 && confirmedLinkCount >= 1))`）；点击「生成文章」若同时存在 `AI_SUGGESTED > 0`，弹 2 项轻气泡：「全部确认并生成」/「仅按已确认关系生成」（后者保持画布未确认虚线不动）；成文后顶栏继续保留「生成文章」支持随时按当前画布与当前档位强制重抽。
- **翡翠青光脉沿实线蔓延动效**：触发生成或未缓存切档瞬间，前端写入 `synthesizingOrderMap`：
  - 参与成文的卡片按 `reading_order` 错开 `110ms` 触发翡翠青边光涟漪；
  - `LinkLayer` 在已确认实线上叠加一层独立手写的 SVG 翡翠青光丝路径（`stroke-dashoffset` 顺箭头逐段流动蔓延）；
  - 未连线的孤立备选卡在生成期间轻柔退淡至 `opacity: 0.55`，成文完成或报错即刻复原。
- **固定 `240px↔540px` 双态与清爽工具栏**：右侧工作台严格锁死 `240px`（`EMPTY` 留白或成文后「缩小」紧凑预览态）与 `540px`（成文后完整展开态），无自由拖动分隔条；生成中呈骨架屏 + 微角色 `thinking`，完整校准返回后一次性柔和浮现跨行闭合双色正文与底栏统计；第 1 行提供 `缩小` + 3 档分段秒切，第 2 行仅在 `is_graph_stale` 时轻显 `画布已更新 · 重新生成`（`F006` 专属按钮暂不渲染假占位）。

## 实施顺序

1. **存储建表与参与成文统一口径**（`T001`）：建齐 `article_docs`/`style_cache_entries`/`article_versions` 表，前后端同步 `PSD-008` 参与成文集合、序号、指纹与门禁。
2. **分档 Prompt、`Humanizer-zh` 规则核与口吻锚点**（`T002`）：实现单主题最小上下文序列化、本地免费口吻锚点与 3 档 Prompt 装配。
3. **本地字符级 Diff 校准与 `CONCAT_ONLY` 85% 熔断**（`T003`）：落地 LCS/Myers 原话防漂移校准与低温重试/确定性串联熔断管线。
4. **成文合成、3 档缓存命中与超时保原稿命令**（`T004`）：串联完整成文/切档/强制重抽存 `AV` 事务、单槽续跑与真实错误码恢复。
5. **统一显隐门禁与虚线双分支气泡**（`T005`）：落地 `0/1/≥2+实线` 显隐联动、留白态保护、虚线双分支与顶栏重抽入口。
6. **翡翠青光脉蔓延动效与骨架屏呈现**（`T006`）：独立手写实线光脉蔓延、卡片涟漪、孤立卡退淡与骨架屏校准后一次性浮现。
7. **固定 `240px↔540px` 双态工作台与 3 档秒切**（`T007`）：完成缩小/展开、3 档分段缓存秒切、`is_graph_stale` 轻药丸、双色渲染与归档只读保护。
8. **防漂移、缓存、故障注入与真机双模验收**（`T008`）：完成全部自动化测试与真实 BYOK 模型双模走查，关闭 `OQ-001`/`OQ-002` 并落盘 `docs/verification/F005-verification.md`。

## 依赖与风险

| 依赖/风险 | 影响 | 应对 | 验证时机 |
|---|---|---|---|
| 弱模型或不同服务商在 3 档 JSON 输出中改写首尾标点、漏字段或吞字（`OQ-001`） | 误将原话拆碎或引发多余重刷 | 字符级 LCS/Myers Diff 纳入首尾常见中文标点容差，恶意改写片段精准切分降级为 `AI_BRIDGE`；`CONCAT_ONLY` `<85%` 自动重试+本地 100% 原话保底 | `T003` 单测 + `T008` 真机 |
| 「翡翠青光脉沿实线蔓延」在多卡或暗色模式下过亮/过暗或节奏偏慢（`OQ-002`） | 破坏极简克制质感或显得浮夸 | 光流使用主题语义色 `var(--accent)` 柔和透明度与独立 CSS/SVG 曲线，总传播时序封顶控制在 ~1.2s 内循环呼吸，实机双模校准 | `T006` / `T008` 真机走查 |
| 并发切换 3 档或点击顶栏重抽时旧请求晚于新请求返回导致串档 | 画面闪回旧档位内容 | 使用主题级并发锁（`ERR-AR-005`）禁止同一主题并行生成，加载期间锁定 3 档分段与重生成按钮 | `T001` / `T004` 并发单测 |
| `PSD-008` 调整了 `≥2` 卡时参与成文的集合，需确保 `F003` 与 `F005` 前后端算法 100% 同步 | 否则出现画布有红点或缓存无法命中 | 将 `get_participating_capsules` 与指纹算法统一沉淀在 `backend/src/storage/graph.rs` 与 `frontend/src/utils/graph.ts`，共用黄金向量强校验 | `T001` 双端黄金向量单测 |

## 回退策略

- `article_docs`、`style_cache_entries` 与 `article_versions` 为独立新增表，不改动既有 `topics`/`capsules`/`links` 数据结构，回退零副作用；
- 任何 API 超时、网络错误或解析故障均不覆写当前已有 `ArticleDoc` 与缓存记录，保障零丢稿；
- 画布光脉动效独立隔离于 `LinkLayer` 叠加层与 CSS keyframes，随时可单点调整或静默回退而不影响核心成文数据链路。

## 验收映射

| AC | Eval | 实现结果 | 最窄验证方法 | 预期证据 |
|---|---|---|---|---|
| AC-F005-001 | EV-F005-001 | 按 `0/1/≥2+实线` 统一显隐「生成文章」；存在未确认虚线弹双分支且选「仅按已确认关系生成」保留画布虚线不动；播翡翠青光脉蔓延 + 孤立卡退淡；右侧固定 `240px` 留白 ↔ 骨架屏展宽 `540px` 校准后一次性浮现双色正文 ↔ 一键缩回 `240px`，顶栏保留重抽且无自由拖动条与按钮折行 | 运行前端 `ArticleWorkbench` / `LogicCanvas` 显隐、双分支、双态宽度与动效状态 Vitest 测试 + 真机双模走查 | 单测全绿、宽度断言仅 `240px`/`540px`、按钮 `whitespace-nowrap` 断言通过、双模走查截图 |
| AC-F005-002 | EV-F005-002 | 仅连实线胶囊参与成文与指纹（改孤立备选卡不触发 `is_graph_stale`）；同指纹 3 档来回切换命中本地缓存 0 API 请求、0 新增 `AV`；顶栏强制重抽覆写旧稿前自动落盘 1 条 `AV`；改已连线卡仅轻显「画布已更新 · 重新生成」不自动重烧 API | 运行 `cargo test commands::article::cache`（Mock HTTP 计数断言）+ 前端切档与脏标记测试 | 缓存命中时 Mock Server 请求计数增量 `== 0`、数据库 `article_versions` 在切档期增量 `== 0` 而重抽期 `+1` |
| AC-F005-003 | EV-F005-003 | 发包携带 `Humanizer-zh` 分档高质量规则核与本地口吻锚点；注入弱模型偷改半句回包经本地 LCS/Myers Diff 精确降级改写部分为 `AI_BRIDGE` 且原话零改动；`CONCAT_ONLY` 60% 吞字自动 `temp=0.1` 重试并熔断为本地 100% 确定性原话串联 | 运行 `cargo test ai::diff_guard` 与 `cargo test ai::concat_fallback`（注入偷改与 60% 吞字模拟载荷） | `USER_RAW` 与本地 `CP.raw_content` 100% 匹配、擅改区间准确标 `AI_BRIDGE`、熔断后 100% 保留参与胶囊原话 |
| AC-F005-004 | EV-F005-004 | 服务层拦截空画布/`≥2` 卡 `0` 实线（`ERR-AR-001`）、连点并发（`ERR-AR-005`）、归档只读写操作（`ERR-AR-002`，允许切看已缓存档）；30s 超时/断网真实报 `ERR-AR-004`、必释锁且完整保留原稿；外发请求 0 字节含其他主题或孤立备选卡 | 运行 `cargo test commands::article::guards`（并发 3 次 + 30s 超时/断网 Mock + 抓包隔离断言 + 归档只读断言） | 全部错误码精准命中、超时后原 `ArticleDoc` 字节级不变且可二次重发、抓包隔离 0 泄漏 |

用例定义将在后续通过 `$project-evals` 沉淀至 `evals/F005.json`；本轮规划阶段记录待绑定检查，实现后补齐真实命令与运行证据写入 `docs/verification/`。
