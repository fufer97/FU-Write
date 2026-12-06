# FuWrite F001–F007 实现与验证记录

- **最近更新日期**：2026-12-06（`v1.1.0`）
- **覆盖范围**：`F001` ~ `F007` 全量代码实现、绑定 Evals、自动化测试与本机 `arm64` `FuWrite.app` 打包
- **环境**：macOS Apple Silicon (`arm64`) · Node `v24.12.0` · npm `11.6.2` · Rust `1.100.1` (`stable-aarch64-apple-darwin`)

---

## 1. 真实执行命令与验证结果

| 校验项 | 实际执行命令 | 退出码 | 可观察结果 |
|---|---|---:|---|
| Rust 工具链安装与校验 | `rustc -V && cargo -V` | `0` | `rustc 1.100.1`, `cargo 1.100.1` (`stable-aarch64-apple-darwin`) |
| Rust 后端全量测试（`F001`~`F007`） | `cd FuWrite/backend && cargo test -- --nocapture` | `0` | **10 passed, 0 failed**（含临时 SQLite WAL 初始化与过期清理、多 Key 卡片与 `ERR-ST-007` 拒授/磁盘零明文扫描、Mock HTTP 200/401/404/超时 5 态探测、关系词 1~30 边界、跨区拖放解绑与 `⌘Z` 原位复原、手动实线/双向环路/确定性指纹、最小上下文隔离与 `ERR-CV-011` 篡改守卫、保护式撤销本次关联、`Humanizer-zh` 分档规则核 + 字符级 LCS Diff + `CONCAT_ONLY` <85% 重试与 100% 原话熔断、源码 Diff + 乐观锁 `ERR-AR-010` + 单主题 20 版 FIFO + `PRE_RESTORE_GUARD` + 纯净导出净化断言、采访断层 `A→M→B` 桥接 + 5 轮自动收束 + 长胶囊非破坏性拆解与折叠母卡排除） |
| 前端 Vitest 组件与纯函数测试 | `cd FuWrite/frontend && npm test` | `0` | **6 passed, 0 failed**（冷启动定位 `TP-INBOX`、零 Demo/Mock 标签、侧栏底部浅/暗切换、3 行浮层关闭清空槽位与 MiMo 药丸测通续跑、通用纯本地 0 API 相关匹配、`PSD-008` 按钮显隐门槛、固定 `240px↔540px` 双宽切换、极简聚光灯微调无冗余快捷药丸、`SplitPreviewModal` ≥2 条底线与 `FoldedOriginCard` 折叠展开） |
| 前端 TypeScript 与生产构建 | `cd FuWrite/frontend && npm run build` | `0` | `tsc --noEmit` 0 错误；Vite 构建产出 `frontend/dist`（JS `405.15 kB` / gzip `110.84 kB`，CSS `29.80 kB`） |
| 原生 macOS `.app` 打包 | `cd FuWrite/backend && ../frontend/node_modules/.bin/tauri build --bundles app` | `0` | 编译通过（0 warning），生成 `FuWrite/backend/target/release/bundle/macos/FuWrite.app`（`19.88 MiB`） |
| 打包产物冷启动冒烟测试 | `FUWRITE_DATA_DIR=<tmp> .../FuWrite.app/Contents/MacOS/fuwrite` | `0` | `APP_ALIVE=1`，自动在隔离目录初始化 `data.sqlite`（WAL 模式 `data.sqlite-wal` / `data.sqlite-shm`），无崩溃退出 |
| 全量 Evals 绑定校验 | `python3 .agents/skills/project-evals/scripts/validate_evals.py FuWrite --require-bound --suite evals/F001.json ... evals/product.json` | `0` | `ok: true`，`errors: []`，全部 8 套 eval（`F001`~`F007` + `product.json`）覆盖全部 `AC-FNNN-NNN` 与 `PSC-001`~`PSC-011` |
| 二期 `PSD-010` 后端校验（清空连线 / 空顺序关系 / 新三档成文） | `cd FuWrite/backend && cargo test` | `0` | **10 passed, 0 failed**（含空标签手动/AI 连线、`clear_all_topic_links` + `UndoClearAllLinks` 原子撤销、`轻度顺句(75%底线)/输出段落/输出文章` 新三档 Prompt 与空关系分段降级） |
| 二期 `PSD-010` 前端校验与构建 | `cd FuWrite/frontend && npm test && npm run build` | `0` | **9 passed, 0 failed**（新增「清空连线」显隐与直清撤销、关系词面板极简「空」选项、前端全量去 `#` 图标标签 + 源码/复制/导出文末 `#标签`、新三档标签与 Markdown 块级渲染 + `2em` 首行缩进）；Vite 构建产出 `dist/assets/index-*.js`（`411.99 kB` / gzip `112.77 kB`） |
| 二期规范校验 + `.app` 重打包冒烟 | `validate_product_spec.py` + `validate_feature_specs.py` + `validate_evals.py` + `tauri build --bundles app` | `0` | 3 项规范校验均 `ok: true, errors: []`；重建 `FuWrite.app`（`19.84 MiB`，0 warning），隔离冷启动冒烟 `APP_ALIVE=1` 并成功初始化 WAL SQLite |
| 局部微调 Bug 修复 + 拖选聚焦微调校验与重打包 | `cargo test` + `npm test && npm run build` + 3 项规范校验 + `tauri build --bundles app` | `0` | Rust **10/10 通过**（含独立 `HUMANIZER_REFINE_CORE`、Mock HTTP 无变化自动升温重试、`splice_spans_by_char_range` 跨段替换）；前端 **10/10 通过**（含 `FORMAL_ARTICLE` 禁单击 + 鼠标拖选毛玻璃聚光灯调 `refine_article_range` 并保持新区间聚焦）；3 项规范校验 `ok: true`；重建 `FuWrite.app`（`19.97 MiB`，0 warning） |
| `PSD-011` 本地 `AES-256-GCM` 加密保险箱替换钥匙串 | `cargo test` + `npm test` + 3 项规范校验 + `tauri build --bundles app` | `0` | 移除 `security-framework` 彻底消除未签名版 macOS 钥匙串弹窗；Rust **10/10**（含 `.vault.enc` 加密落盘与零明文校验）、前端 **10/10**、3 项规范校验 `ok: true` |
| `PSD-012` `oil-tone` + VibeHub 11 条中文口癖 + 强制两轮去 AI 味流水线 | `cargo test` + `npm test && npm run build` + 3 项规范校验 + `tauri build --bundles app` | `0` | Rust **10/10**（含 `scan_ai_flavor_hints` 34 条规则 0 误报检验、Mock HTTP 强制两轮洗稿全链路校验）、前端 **10/10**、3 项规范校验 `ok: true`；`THIRD_PARTY_LICENSES.md` 与「关于」页已补齐 `oil-oil/oil-tone` MIT 致谢 |
| AI 关联空关系优先 + 清空历史 + MD 排版/空行修复 | `cargo test` + `npm test && npm run build` + `tauri build --bundles app` | `0` | Rust **10/10**（含 `clear_article_versions` 与 `normalize_span_markdown_spacing` 标题空行兜底）、前端 **11/11**（含历史弹层「清空历史 → 确认清空」）、3 项规范校验 `ok: true` |
| `PSD-013` 纯 Markdown 成文重构 + 大纲逐节 + 最小改动 Pass 2 + 走查全量修复 | `cargo test` + `npm test && npm run build` + 3 项规范校验 + `tauri build --bundles app` | `0` | Rust **10/10**（含 `postprocess_markdown`、`attribute_markdown_to_spans`、`compute_style_anchor` 去误判、`parse_and_repair_outline` 100% 覆盖补漏与 3 步纯 MD 管线测试）、前端 **11/11**、3 项规范校验 `ok: true` |
| `v1.1.0`（`PSD-014`）全量升级 + 网页 Demo 7 步动态引导与步间动效 + Mac 端免引导发布 | `cargo test` + `npm test && npm run build` + `website build:single` + 多视口浏览器实测 + `tauri build --bundles app` + 密钥全扫 | `0` | Rust **11/11**（含 Schema v3 迁移 `auto_fit_canvas`/`auto_expand_article`、`delete_tag` 不删卡片、拆解严格继承母卡标签）；前端 **14/14**（含成文区默认折叠、设置标签管理、拆解原件自由拖动、关联弹窗单击选中+隐藏预设+全局「确定」）；网页单文件多视口（`1440×900` + `1024×720`）端到端浏览器实测全项 PASS（0 控制台报错）；代码/网页单文件/二进制密钥全扫 0 真实 Key 残留 |

---

## 2. 已验证的启动方式

1. **直接运行打包好的本机桌面应用（推荐）**：
   ```sh
   open FuWrite/backend/target/release/bundle/macos/FuWrite.app
   ```
2. **开发联调热重载模式**：
   ```sh
   export PATH="$HOME/.cargo/bin:$PATH"
   cd FuWrite/backend
   ../frontend/node_modules/.bin/tauri dev
   ```

---

## 3. 仍未验证项（需本机真机交互与用户自有 BYOK 凭据）

以下项目涉及真实 macOS 系统权限弹窗、触控板实机手感或需要用户自有 API Key 进行真实外部计费调用（按授权边界未擅自调用外部计费接口），待用户在真机启动 `FuWrite.app` 后完成最后走查：

1. **真实 macOS Keychain 授权弹窗（`F001 OQ-001`）**：在未签名自用 `.app` 中首次保存真实 API Key 时点击系统钥匙串「允许/始终允许」，验证重启免重填（拒授分支已由 `MemorySecretStore` 自动化测试覆盖 `ERR-ST-007`）。
2. **真实 BYOK 外部模型实测（`F001 OQ-002`、`F004~F007 OQ-001`）**：填入用户真实 DeepSeek / MiMo / GLM Key，实测「测连通」、AI 关联、3 档成文（含 `Humanizer-zh` 标准核/满血散文精华版）、三明治单句微调、独立帮我查漏、多轮采访与长胶囊拆解在真实模型上的输出自然度与 JSON 稳定性。
3. **macOS 原生桌面交互走查（`F002 OQ-001`、`F003 OQ-001`、`F005 OQ-002`、`F006 OQ-002`）**：
   - 右上角菜单栏纯小毛笔图标在 macOS 浅/暗系统栏的显示效果及「输入灵感」弹窗保存后的系统通知横幅（取决于本机通知授权/专注模式）；
   - MacBook 触控板双指平移/双指捏合缩放与预览区单击聚光灯/双击单句手改的实机手感；
   - 浅/暗双模下「翡翠青光脉沿实线蔓延」的视觉亮度与节奏，以及设置页「打开目录」唤起 Finder 与原生 `.md` 保存弹窗。
