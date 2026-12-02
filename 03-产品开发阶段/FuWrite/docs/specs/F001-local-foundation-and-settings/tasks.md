---
document: feature-tasks
feature: F001
status: in-progress
updated: "2026-12-02"
---

# F001 · 本地底座、BYOK 配置与双模视觉框架 任务

## 任务规则

- 一个 Task 交付一个可独立验证的结果，可以跨界面、内核、数据、安全与测试。
- 不使用技术车道标签，不按固定分钟数拆分。
- 只有完成证据和最窄验证结果真实存在后才勾选。

## 任务清单

- [x] T001 搭建 Tauri v2 与 React/Tailwind 极轻桌面应用骨架并验通本机窗口启动
  - 来源：PSC-001, PSC-011, AC-F001-001, AC-F001-006
  - 依赖：无
  - 修改：`frontend/package.json`、`frontend/vite.config.ts`、`frontend/src/main.tsx`、`backend/Cargo.toml`、`backend/tauri.conf.json`、`backend/src/main.rs`、`backend/src/lib.rs`
  - 完成证据：本机安装并验证 Rust 工具链，完成 `frontend/` 与 `backend/` 初始化配置，无原型模拟黑条与 `DemoPreset`，本机可成功构建并拉起干净的 `FuWrite` 原生 macOS 窗口
  - 验证：EV-F001-001；在 `frontend/` 运行类型检查与构建、在 `backend/` 运行 `cargo check` 并启动桌面开发窗口确认零报错

- [x] T002 实现本地 SQLite 持久化底座、不可变编码发号器与 30 天废纸篓冷启动静默清理
  - 来源：PSC-001, PSC-008, PSC-010, AC-F001-001
  - 依赖：T001
  - 修改：`backend/src/storage/mod.rs`、`backend/src/storage/schema.sql`、`backend/src/storage/id_gen.rs`、`backend/src/storage/startup.rs`
  - 完成证据：冷启动 0 联网完成 `data.sqlite`（WAL 模式）建表并幂等初始化 `TP-INBOX`、`RW-SYS-01..06` 与 DeepSeek/MiMo/GLM 预设卡元数据；到期（`>= 30 天`）废纸篓条目物理清理为 `PURGED`、发号器永不复用已删编号，并记录 1 条脱敏 `TRASH_AUTO_PURGED` 日志
  - 验证：EV-F001-001；运行 `cargo test storage::` 验证临时库初始化、编码单调不复用与过期废纸篓清理断言全绿

- [x] T003 实现 macOS Keychain 多卡片物理隔离存储、拒授保护与脱敏审计日志服务
  - 来源：PSC-001, PSC-008, PSC-009, AC-F001-002, AC-F001-003
  - 依赖：T002
  - 修改：`backend/src/security/mod.rs`、`backend/src/security/keychain.rs`、`backend/src/storage/audit.rs`
  - 完成证据：`SecretStore` 支持按卡片 `iw.byok.<profile_id>` 独立存取钥匙串并在激活卡同步镜像 `iw.byok.default`；SQLite 仅存脱敏掩码；模拟钥匙串拒授返回 `ERR-ST-007` 且磁盘零明文落盘；`LocalAuditLog` 脱敏过滤并通过 90 天滚动裁剪测试
  - 验证：EV-F001-002, EV-F001-003；运行 `cargo test security::` 与数据库/日志明文敏感词扫描断言全部通过

- [x] T004 实现无状态 OpenAI 兼容调度器、30s 硬超时与 5 态连通性状态机
  - 来源：PSC-002, PSC-008, PSC-009, PSC-010, AC-F001-002, AC-F001-003
  - 依赖：T003
  - 修改：`backend/src/ai/mod.rs`、`backend/src/ai/client.rs`、`backend/src/commands/llm.rs`
  - 完成证据：实现 Base URL 协议校验（`ERR-ST-001`）、必填校验（`ERR-ST-002`）、`max_tokens=1` 测连通与可配置超时（默认 30s 硬中止），精准迁移 `UNCONFIGURED`/`CONFIGURED_UNTESTED`/`CONNECTED`/`AUTH_FAILED`/`UNREACHABLE` 并映射 `ERR-ST-003`~`006`
  - 验证：EV-F001-003；运行 `cargo test ai::`（本地 Mock HTTP Server 覆盖 200/401/403/404/500/超时断网）全部通过

- [x] T005 实现就地 3 行配置浮层（含顶部快捷药丸）与单槽 `PendingAITask` 挂起续跑
  - 来源：PSC-002, PSC-009, PSC-011, AC-F001-004, AC-F001-006
  - 依赖：T004
  - 修改：`frontend/src/lib/ipc.ts`、`frontend/src/store/useSettingsStore.ts`、`frontend/src/components/InPlaceByokOverlay.tsx`
  - 完成证据：未配 Key 触发 AI 调度时挂起唯一 `PendingAITask` 并弹出顶部带 `DeepSeek | MiMo | GLM | 自定义` 快捷药丸的 3 行同心圆角浮层；点药丸自动填地址与模型，保存测通后写入对应卡片并激活、自动续跑挂起任务；关闭浮层立即清空槽位；开发态支持隐蔽快捷键预览浮层，正式构建自动剥离
  - 验证：EV-F001-004；运行前端 Vitest 用例验证关闭清空槽位（回调 0 次）与药丸快填测通续跑（自动回调 1 次并激活对应卡片）

- [x] T006 实现设置弹窗「模型」手风琴式多 Key 卡片管理与恢复默认预设
  - 来源：PSC-001, PSC-002, PSC-008, PSC-009, AC-F001-002, AC-F001-003
  - 依赖：T004
  - 修改：`frontend/src/types/domain.ts`、`frontend/src/components/SettingsModal.tsx`、`backend/src/commands/llm.rs`
  - 完成证据：「模型」Tab 以手风琴式卡片展示默认 DeepSeek/MiMo/GLM 与新增自定义卡片，收起态一行呈名称/模型/状态点/激活开关，展开态支持编辑/测连通/保存/清空密钥/删除卡片（同步删钥匙串）；点击「恢复默认预设」仅补回缺失默认卡而不覆盖已有卡片与 Key
  - 验证：EV-F001-002；运行前端组件测试与 Rust 集成测试，验证新增/删除/切换激活免重贴 Key 及恢复默认预设无损断言

- [x] T007 实现预设关系词库管理（1~30 条边界校验、拖拽重排与恢复默认 6 词）
  - 来源：PSC-001, PSC-010, AC-F001-005
  - 依赖：T002
  - 修改：`backend/src/commands/relwords.rs`、`frontend/src/components/SettingsModal.tsx`
  - 完成证据：支持新增（1~12 字、去重、上限 30 条）、删除（至少保留 1 条）、拖拽重排持久化 `sort_order` 与轻确认「恢复默认 6 词」（还原 `RW-SYS-01..06`），精确拦截 `ERR-ST-008`~`011` 并广播变更供下游画布读取
  - 验证：EV-F001-005；运行 `cargo test relwords` 与前端边界测试，验证 1~30 条边界、重名拦截、末条禁删与恢复默认全通过

- [x] T008 实现双模浅/暗视觉底座、侧栏底部一键切换、微角色 5 态、轻音效与「通用」设置页
  - 来源：PSC-010, PSC-011, AC-F001-006
  - 依赖：T001, T002
  - 修改：`frontend/src/index.css`、`frontend/src/utils/sound.ts`、`frontend/src/components/CopilotSprite.tsx`、`frontend/src/components/AppShell.tsx`、`frontend/src/components/SettingsModal.tsx`、`backend/src/commands/prefs.rs`、`THIRD_PARTY_LICENSES.md`
  - 完成证据：主窗口默认干净浅色极简（无发黄纸感），左侧栏底部「设置」旁与「通用」页双向同步切换深邃石墨暗色并持久化；微角色支持 5 态；轻音效默认开启且即时可关；「通用」页支持保留天数（默认 30）、超时秒数（默认 30）、真·macOS Finder「打开目录」及极简 MIT 开源致谢；落地 `THIRD_PARTY_LICENSES.md`
  - 验证：EV-F001-006；运行前端双模/偏好/文案零 Demo 标签单测，并验证 Rust 打开目录命令与许可证文件存在

- [ ] T009 完成 F001 端到端安全与真机双模验收并回填工程文档真实命令
  - 来源：PSC-001, PSC-002, PSC-008, PSC-009, PSC-010, PSC-011, AC-F001-001, AC-F001-002, AC-F001-003, AC-F001-004, AC-F001-005, AC-F001-006
  - 依赖：T005, T006, T007, T008
  - 修改：`README.md`、`AGENTS.md`、`docs/verification/F001-verification.md`
  - 完成证据：全部 Rust 与前端自动化测试通过、零明文扫描通过；真机完成苹果钥匙串授权实测（关闭 `OQ-001`）、真实 Key 测连通实测（关闭 `OQ-002`）、浅/暗双模与开发态 3 行浮层视觉走查、Finder 打开目录验证；将真实安装/启动/测试/构建命令回填至 `README.md` 与 `AGENTS.md` 并记录于 `docs/verification/F001-verification.md`
  - 验证：EV-F001-001 ~ EV-F001-006；执行完整前后端测试套件、敏感词扫描与真机界面走查，确保 0 失败项

## Task 数量复核

- 任务总数：9
- 原因：不适用；任务总数位于 6~18 的合理区间，每条任务均对应单一可独立验证的结果。

## 执行记录

| 日期 | 状态变化 | 完成证据 | 偏差/剩余项 |
|---|---|---|---|
| 2026-12-02 | planned | `spec.md`、`plan.md`、`tasks.md` 三件套已落盘并通过就绪校验 | 本轮仅完成规划文档，未编写业务代码；待验证项 `OQ-001`（真机 Keychain 授权）与 `OQ-002`（MiMo 预设地址实测）保留至实现阶段关闭 |
| 2026-12-02 | in-progress | 代码实现、Rust/Vitest 自动化测试、Evals 绑定与 `FuWrite.app` 打包通过（见 `docs/verification/F001-F007-verification.md`） | `T009` 含真机 Keychain/通知/触控板走查或真实 BYOK API 实测，待用户授权与真机确认 |
