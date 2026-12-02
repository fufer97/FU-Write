---
document: feature-plan
feature: F001
status: ready
updated: "2026-12-02"
---

# F001 · 本地底座、BYOK 配置与双模视觉框架 实施计划

## 现有上下文与复用

- **当前实现与入口**：`FuWrite/frontend/` 与 `FuWrite/backend/` 目前为空骨架目录，上游高保真 Web 原型位于 `../Raw/5-前端原型/`（React 19 + TS 5.8 + Vite 6 + Tailwind CSS 4 + Lucide React）。本机环境为 macOS Apple Silicon (`arm64`)，已具备 `Node v24.12.0` 与 Apple `CommandLineTools`，实施 `T001` 前需自动安装 Rust 工具链（`rustup` / `cargo`）。
- **直接复用点**：
  - `../Raw/5-前端原型/src/index.css`：直接移植双模 CSS Token（浅色纯白/冷灰 `#F8F9FB` 与深邃石墨暗色 `#0F1116`）、同心圆角聚焦与轻物理动效类；
  - `../Raw/5-前端原型/src/components/CopilotSprite.tsx`：直接复用 5 态轻卡通微角色（`idle`/`thinking`/`curious`/`celebrate`/`offline`）；
  - `../Raw/5-前端原型/src/utils/sound.ts`：直接复用零外链 Web Audio 物理微音效合成器；
  - `../Raw/5-前端原型/src/types/domain.ts`：承接并扩展多 Key 卡片模型（`LLMProfile`）与 V1.1 完整领域类型；
  - `../Raw/5-前端原型/src/components/SettingsModal.tsx`：复用 3 标签设置框骨架、关系词拖拽与「通用」页结构，将「模型」升级为手风琴式多 Key 卡片、将 `InPlaceByokOverlay` 升级带顶部快捷药丸并接入真实 Rust IPC；
  - `../Raw/7-参考资料/3-AI润色与Humanizer方案/upstream-humanizer-zh/LICENSE`：提取 MIT 许可证声明落盘 `THIRD_PARTY_LICENSES.md` 并在「通用」底部展示极简致谢。
- **必须保持的现有行为**：严禁将原型里的模拟顶部黑条（`MacMenuBar` 仿真外壳）、`DemoPreset` 演示切换器与 `sk-demo` 假快路径带入正式产品；保持 `01`/`07` 的零解释噪音与双模极简视觉调性。
- **必须保持的 Product Spec 合同**：PSC-001, PSC-002, PSC-008, PSC-009, PSC-010, PSC-011。

## 影响范围

| 路径/模块 | 当前职责 | 计划变化 | 对应 AC |
|---|---|---|---|
| `frontend/`（工程配置、`src/index.css`、`src/types/domain.ts`、`src/utils/sound.ts`、`src/components/CopilotSprite.tsx`、`src/lib/ipc.ts`） | 空目录 | 初始化 Vite + React + TS + Tailwind 前端工程，移植双模视觉、微角色 5 态、轻音效与类型化 Tauri IPC 客户端 | AC-F001-001, AC-F001-006 |
| `backend/`（Tauri v2 Rust 工程、`src/storage/`） | 空目录 | 建立 `data.sqlite`（WAL）Schema 与迁移、不可变编码发号器、乐观锁、冷启动 0 联网初始化、30 天废纸篓静默清理及脱敏 `LocalAuditLog` | AC-F001-001, AC-F001-002, AC-F001-005 |
| `backend/src/security/` | 空目录 | 实现 macOS Security Framework Keychain 多卡片隔离存储（`iw.byok.<profile_id>` + 激活卡同步 `iw.byok.default`）、拒授保护（`ERR-ST-007` 严禁降级写明文）与 URL 协议校验 | AC-F001-002, AC-F001-003 |
| `backend/src/ai/` | 空目录 | 实现无状态 OpenAI 兼容 HTTP 调度器（30s 硬超时、`max_tokens=1` 测连通、5 态状态机映射 `ERR-ST-001`~`006`）与单槽 `PendingAITask` 挂起续跑控制器 | AC-F001-002, AC-F001-003, AC-F001-004 |
| `frontend/src/components/SettingsModal.tsx` & `InPlaceByokOverlay.tsx` & `AppShell.tsx` | 空目录 | 实现正式干净外壳（侧栏底部「浅/暗切换 + 设置」）、手风琴式多 Key 卡片管理（DeepSeek/MiMo/GLM + 自定义 + 恢复默认预设）、带顶部快捷药丸的 3 行浮层（含开发态隐蔽预览快捷键）、关系词 1~30 条拖拽管理与「通用」页（真 Finder 打开目录 + MIT 致谢） | AC-F001-002, AC-F001-004, AC-F001-005, AC-F001-006 |
| `THIRD_PARTY_LICENSES.md`、`README.md`、`AGENTS.md` | 模板/缺失 | 补齐 `Humanizer-zh` MIT 版权声明；在真实 manifest 建立后回填真实安装、启动、测试与构建命令 | AC-F001-006 |

## 实现方案

### 1. 本地存储底座与编码发号（`backend/src/storage/`）
- SQLite 位于 `~/Library/Application Support/FuWrite/data.sqlite`（测试环境支持通过环境变量覆盖为临时目录，确保自动化测试 100% 隔离不污染真实用户数据），开启 `PRAGMA journal_mode = WAL` 与外键约束。
- 建表覆盖 `id_sequences`、`topics`（含 `sort_order` 与 `version`）、`llm_profiles`（多 Key 卡片元数据，含 `profile_id`、`preset_key`、`provider_name`、`base_url`、`model_name`、`keychain_ref`、`api_key_masked`、`conn_status`、`is_active`、`last_tested_at`、`last_latency_ms`、`version`）、`rel_words`、`app_prefs`（含 `theme_mode`、`sound_enabled`、`trash_retention_days`、`api_timeout_sec`）、`trash_items`、`local_audit_logs`。
- 内部编码发号器基于 `id_sequences(prefix, yyyymmdd, last_seq)` 单调递增，生成 `{PREFIX}-{YYYYMMDD}-{NNNN}`，实体物理清除后序列只增不减，永不复用。
- 冷启动事务：幂等插入 `TP-INBOX`（`SYSTEM_PINNED`）、`RW-SYS-01`~`06`、3 张默认模型卡元数据（`deepseek` / `mimo` / `glm`，初始 `UNCONFIGURED`）；执行到期清理（`DELETE` 到期 `trash_items` 并标记宿主 `PURGED`），若清理数 `> 0` 写入 1 条 `TRASH_AUTO_PURGED` 汇总日志；同时滚动清理超过 90 天的旧日志。

### 2. macOS Keychain 物理隔离与脱敏守卫（`backend/src/security/`）
- 定义 `SecretStore` Trait（生产实现调用 macOS Keychain `Service = com.inspirationwriter.app`，各卡使用 `Account = iw.byok.<profile_id>`，激活卡同步镜像写入 `iw.byok.default` 以兼容历史标识；单元测试实现内存替身并可精准注入「钥匙串拒授」故障）。
- 保存/更新 Key 时仅在内存构造掩码（前 3 位 + `••••` + 末 4 位）写入 SQLite，任何错误分支（含 `ERR-ST-007`）立即中止并清空内存缓冲，**零路径可将明文写入 SQLite、JSON 或日志**。
- `LocalAuditLog` 写入统一经过脱敏过滤器，主动剥离/拦截任何 `sk-*` 或 `Bearer ` 字样，确保日志零明文。

### 3. 无状态 OpenAI 兼容调度与单槽挂起续跑（`backend/src/ai/`）
- 使用 Rust `reqwest` 客户端直连 `{base_url}/chat/completions`（去尾斜杠归一化），前置强校验仅允许 `https://` 或 `http://localhost` / `http://127.0.0.1`（`ERR-ST-001`），硬超时读取 `AppPref.api_timeout_sec`（默认 `30s`）。
- 测连通发起最小探针（`messages: [{"role":"user","content":"ping"}]`, `max_tokens: 1`），依据 HTTP 状态码与网络错误精准落位 `CONNECTED` / `AUTH_FAILED`（`401`/`403` → `ERR-ST-003`） / `UNREACHABLE`（`400`/`404` → `ERR-ST-004`、超时 → `ERR-ST-005`、断网/`5xx` → `ERR-ST-006`）。
- 前端与调度接口维护唯一单槽 `PendingAITask`：遇到 `UNCONFIGURED` 时挂起回调并打开带快捷药丸的 3 行浮层；保存测通后写入对应预设卡（或新建自定义卡）并置为激活，自动执行挂起任务并清空槽位；关闭浮层或按 `Esc` 立即销毁槽位。

### 4. 界面层与多 Key 卡片交互（`frontend/src/`）
- 主窗口外壳（`AppShell`）：左侧固定 `220px`（可折叠至 `44px`）导航骨架（置顶「自由暂存区」+ 底部「浅/暗一键切换」太阳/月亮图标与「设置」按钮），主区域呈现干净极简空态居中微角色（待 `F002`/`F003` 接入真实画布）；主界面零测试按钮。
- 设置弹窗（`SettingsModal`，`520px` 宽，3 分段 Tab）：
  - **模型**：手风琴式多 Key 卡片列表（收起态单行显名称、模型、状态圆点/延迟与「当前使用」单选；展开态编辑名称/地址/模型/密码槽并支持「测连通」「保存」「清空密钥」「删除卡片」），底部提供「+ 新增卡片」与「恢复默认预设」（仅补回缺失的 DeepSeek / MiMo / GLM，不覆盖已有配置）；
  - **关系词**：回车新增（1~12 字、不重名、上限 30 条）、HTML5/指针拖拽重排、删除（末条隐藏禁用）与轻确认「恢复默认 6 词」；
  - **通用**：外观（浅/暗同步）、轻音效开关、废纸篓保留天数（1~365，默认 30）、请求超时（5~120，默认 30）、本地数据路径 + 真·Finder「打开目录」（通过 Rust 调 `open` 命令定位目录）、底部极简「开源致谢（MIT）」展开条。
- 开发态便捷验收：仅在 `import.meta.env.DEV` 下绑定隐蔽快捷键（如 `⌘⇧⌥K`）供产品经理随时预览 3 行配置浮层视觉与手感，正式发布构建自动剔除。

### 5. 内部可调与上下游协调边界
- **可单独优化**：预置默认模型名、手风琴动效曲线、微音效音色与设置表单微交互。
- **需协调上下游**：SQLite 核心表 Schema、Tauri Command 命名与错误码枚举（`ERR-ST-001`~`012`）变更须同步下游 `F002`~`F007`。

## 实施顺序

1. **工程脚手架与编译环境**（`T001`）：安装本机 Rust 工具链，初始化 `frontend/` 与 `backend/` Tauri v2 工程并验通本机窗口启动。
2. **本地数据底座与冷启动清理**（`T002`）：实现 SQLite Schema、不可变发号器、冷启动 0 联网初始化与 30 天废纸篓自动清理。
3. **安全钥匙串与脱敏留痕**（`T003`）：实现 macOS Keychain 多卡片隔离存储、拒授保护（`ERR-ST-007`）与脱敏 `LocalAuditLog`。
4. **无状态调度与连通状态机**（`T004`）：实现 OpenAI 兼容 HTTP 调度、30s 硬超时与 5 态连通探测。
5. **就地 3 行浮层与单槽续跑**（`T005`）：实现带顶部快捷药丸的 3 行浮层、单槽 `PendingAITask` 挂起续跑与关闭清空。
6. **设置弹窗「模型」手风琴多 Key 卡片**（`T006`）：实现预设/自定义卡片增删改、一键切换激活、测连通与「恢复默认预设」。
7. **预设关系词库管理**（`T007`）：实现 1~30 条边界校验、拖拽排序与恢复默认 6 词。
8. **双模视觉底座、轻音效与「通用」页**（`T008`）：落地侧栏底部浅/暗切换、微角色 5 态、轻音效开关、真 Finder 打开目录与 MIT 开源声明。
9. **端到端验收、文档回填与真机双模走查**（`T009`）：运行全部自动化测试与零明文扫描，回填 `README.md`/`AGENTS.md` 真实命令，完成真机双模验收并留档 `docs/verification/`。

## 依赖与风险

| 依赖/风险 | 影响 | 应对 | 验证时机 |
|---|---|---|---|
| 本机尚未安装 Rust / Cargo 工具链 | 阻塞 `backend/` Tauri v2 编译 | `T001` 优先自动安装 `rustup` 稳定版（必要时配置镜像源提速），验证 `cargo --version` 与 Tauri 编译通过 | `T001` 启动前 |
| 未签名开发态 `.app` 首次访问 macOS Keychain 触发系统密码弹窗（`OQ-001`） | 首次保存 Key 需点击「允许/始终允许」；拒绝会命中 `ERR-ST-007` | 生产代码严格遵守拒授不落明文并清晰提示授权；自动化单元测试通过 `SecretStore` 替身覆盖拒授分支，`T009` 补齐真实 macOS Keychain 手动实测 | `T003` 单元 + `T009` 真机 |
| 第三方模型预设（尤其 MiMo，`OQ-002`）官方地址或默认模型名变更 | 预填值可能与用户所用渠道略有出入 | 所有预设卡片的地址与模型名均完全开放可编辑，并支持自定义卡片随时新建 | `T006` / `T009` 真机实测 |
| Tauri v2 WebView 下 Web Audio 在首次用户点击前被策略静音 | 首击前可能无声 | 仅在用户显式点击/交互回调中延迟初始化/恢复 `AudioContext`，关闭开关立即静默 | `T008` / `T009` |

## 回退策略

- 所有数据库迁移采用向前兼容的版本化 SQL 脚本，启动迁移失败时保留原 `data.sqlite` 不覆盖并记录错误提示（`ERR-ST-012`）；
- 若 Tauri 某插件或系统 API 集成出现编译/权限故障，保留失败日志与最小复现用例于 `docs/verification/`，通过模块级隔离回退对应 commit/文件修改，绝不对工作区执行破坏性重置；
- Keychain 读写封装在独立 `SecretStore` Trait 之后，故障排查时可保留真实数据库现场单独复现定位。

## 验收映射

| AC | Eval | 实现结果 | 最窄验证方法 | 预期证据 |
|---|---|---|---|---|
| AC-F001-001 | EV-F001-001 | SQLite 冷启动 0 联网初始化（`TP-INBOX`/`RW-SYS-01..06`/3 张预设卡元数据）、不可变发号与 30 天到期废纸篓静默清理 | 运行 `cargo test storage::tests`（使用临时 DB 预埋过期 `TrashItem`）+ 启动应用抓包/网络断言 | 测试全绿日志、清理后编码不复用断言、`LocalAuditLog` 含 1 条脱敏 `TRASH_AUTO_PURGED` |
| AC-F001-002 | EV-F001-002 | 手风琴式多 Key 卡片增删改/一键激活/恢复默认预设，各卡 Key 独立存 Keychain（激活卡映射 `iw.byok.default`），SQLite 与日志零明文 | 运行 `cargo test security::tests` + 前端设置卡片组件测试 + 扫描临时 `data.sqlite` 与审计日志敏感词 | 卡片增删/恢复默认断言通过、敏感词扫描 0 命中明文 Key 与 `Authorization` 头 |
| AC-F001-003 | EV-F001-003 | OpenAI 兼容调度与 5 态连通状态机准确处理 URL 校验、`401`/`404`/30s 硬超时/断网及 Keychain 拒授 | 运行 `cargo test ai::tests`（本地 Mock HTTP Server 注入 `200`/`401`/`404`/慢响应超时与 `SecretStore` 拒授替身） | 精准命中 `ERR-ST-001`/`003`/`004`/`005`/`006`/`007`、30s 准确中止、拒授时 DB 零明文 |
| AC-F001-004 | EV-F001-004 | 就地 3 行浮层（含 `DeepSeek \| MiMo \| GLM \| 自定义` 快捷药丸）与单槽 `PendingAITask` 挂起续跑及关闭清空 | 运行前端 Vitest 测试覆盖「关闭清空槽位」与「点药丸→填 Key→测通回写对应卡→自动续跑」两条分支 | 测试通过日志：关闭后回调调用次数为 `0`，测通后自动续跑回调调用 `1` 次且槽位清空 |
| AC-F001-005 | EV-F001-005 | 预设关系词库支持 1~12 字、去重、上限 30 条、末条禁删、拖拽重排与恢复默认 6 词 | 运行 `cargo test storage::relword_tests` + 前端关系词拖拽与边界单测 | `ERR-ST-008`~`011` 全覆盖通过、恢复默认精确还原 `RW-SYS-01`~`06` |
| AC-F001-006 | EV-F001-006 | 侧栏底部与「通用」页同步一键切换浅/暗双模、微角色 5 态、轻音效开关、真 Finder 打开目录、零测试/Demo 标签与 MIT 开源致谢 | 运行前端双模/文案断言测试 + 真机启动 Tauri 桌面窗口走查（截浅/暗双模图，点击打开目录验证 Finder 唤起） | 自动化测试通过 + 双模视觉走查截图（无发黄纸感、无 Demo 标签）+ `THIRD_PARTY_LICENSES.md` 存在 |

用例定义将在后续通过 `$project-evals` 沉淀至 `evals/F001.json`；本轮规划阶段记录待绑定检查，实现后补齐真实命令与运行证据写入 `docs/verification/`。
