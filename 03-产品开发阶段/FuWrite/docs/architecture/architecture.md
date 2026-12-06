---
document: architecture
status: confirmed
updated: "2026-12-06"
---

# FuWrite 技术架构

> **通俗概览（写给产品与研发的共同语言）**：FuWrite 采用「**极轻桌面壳（Tauri v2）+ 复用 V1.1 高保真前端界面（React/Tailwind）+ 本地硬盘数据库（SQLite）+ 苹果系统钥匙串（Keychain）**」的纯本地单机架构。安装包仅约 15~20 MB、常驻 Mac 右上角几乎不吃内存，无自建后端服务器，断网时全部本地功能 100% 可用，仅在用户主动点击 AI 按钮时由本地内核直连所配大模型接口（避开浏览器跨域限制）。

## 技术选择

| 层级 | 方案与版本 | 用途 | 选择理由 |
|---|---|---|---|
| 桌面端外壳与原生内核（`backend/`） | **Tauri v2**（Rust 稳定版 + `tauri-plugin-dialog` + `tauri-plugin-notification` + macOS 原生 Tray 菜单栏） | 承载 macOS 原生窗口（红叉隐藏常驻）、右上角极简小毛笔菜单栏与居中偏上速记独立弹窗（保存发系统通知横幅）、本地 SQLite 读写、macOS Keychain 凭据管理、无状态 HTTP 大模型调度、本地 Diff 校验与原生 `.md` 导出 | 贴合 FuWrite「体积小（~15–20MB）、启动快、常驻省内存」的轻量工具定位；支持直接复用已验收的 Web 原型界面，同时彻底摆脱浏览器跨域（CORS）与临时存储限制；支持本机 Apple Silicon (`arm64`) 直接编译 `FuWrite.app` |
| 前端界面层（`frontend/`） | **React 19 + TypeScript 5.8 + Vite 6 + Tailwind CSS 4 + Lucide React** | 渲染左侧工作区、无限逻辑画布（实虚双态/磁吸锚点/缺口与采访气泡）、成文工作台（固定 `240px↔540px` 双态/毛玻璃聚光灯/零遮挡微调胶囊/双视图）、设置面板与就地 3 行配置浮层 | 与 `../Raw/5-前端原型/` 技术栈 100% 同源，可直接移植已评审通过的双模 CSS Token（`src/index.css`）、领域类型（`domain.ts`）、拓扑阅读序与图谱指纹（`graph.ts`）及 Web Audio 微音效（`sound.ts`），零视觉降级 |
| 数据持久化与安全存储 | **本地 SQLite（`rusqlite`，WAL 模式，Schema v3）** + **本地 `AES-256-GCM` 加密保险箱（`ring`，`.vault.enc`，权限 `0600`）** | 业务数据（含主题拖拽排序 `Topic.sort_order`、标签管理 `delete_tag`、`AppPref` 偏好 `auto_fit_canvas`/`auto_expand_article` 及多服务商配置元数据）永久落盘于 `~/Library/Application Support/FuWrite/data.sqlite`；采用「一个 Key 一张卡片」形态，各服务商 API Key 明文通过应用私有目录内 `AES-256-GCM` 加密保险箱隔离存储（消除未签名版 macOS 钥匙串弹窗） | 单文件零运维、支持可嵌套 Savepoint 事务与乐观锁 `version` 并发保护、重启/断网零丢数；`0600` 加密保险箱确保存盘零明文密钥且支持本机持续迭代覆盖安装平滑保留用户 Key |
| AI 调度与质量防漂移层 | **Rust `reqwest`（标准 OpenAI Chat Completions 兼容协议，30s 硬超时）** + **本地字符级 LCS/Myers Diff 校准引擎** | 无状态按需调用用户自带 BYOK 模型（默认内置 DeepSeek / MiMo / GLM 快捷预设 + 支持新增自定义服务商）；注入 `Humanizer-zh` 精简规则核与口吻锚点；本地执行原话防漂移 Diff 与 `CONCAT_ONLY` `<85%` 原话保留率熔断降级 | 由 Rust 本地内核直连第三方 HTTPS 接口（兼容 `http://localhost` / `127.0.0.1`），无 CORS 拦阻、严格受控 30s 超时与单主题最小上下文隔离；不盲信弱模型回包，本地程序化守住 `DOC-01`/`DOC-02` |
| 自动化验证工具链 | **Vitest + Testing Library**（前端交互与纯函数）+ **Cargo Test**（Rust 数据层/状态机/Diff/净化断言）+ **Playwright**（真实 UI 与双模视觉走查） | 为 `F001`~`F007` 的每条 `AC-FNNN-NNN` 与 `evals/FNNN.json` 提供真实可重复执行的检查证据 | 覆盖前后端状态机、原话防漂移、3 档缓存命中、安全脱敏扫描与固定布局防挤压验证 |

## 服务与目录边界

本工程严格遵守 `FuWrite/AGENTS.md` 目录规范，无独立云端后端进程，Rust 桌面原生内核归口于 `backend/`，界面源码归口于 `frontend/`：

- **`frontend/`**：React + TypeScript + Vite 前端源码、双模设计系统样式（`index.css`）、画布/工作台/设置组件、Web Audio 轻量微音效、前端状态管理与 Tauri IPC 类型化调用层、前端单元测试。构建产物输出至 `frontend/dist`，供 `backend/` 打包嵌入桌面端。
- **`backend/`**：Tauri v2 Rust 工程（`Cargo.toml`、`tauri.conf.json`、`src/`），包含：
  - `storage/`：SQLite 初始化、Schema 迁移、内部编码发号器（`TP`/`CP`/`LK`/`IV`/`AV`/`RW`）、乐观锁写入、30 天废纸篓冷启动静默清理、脱敏 `LocalAuditLog`；
  - `security/`：macOS Keychain 封装（严禁降级写明文）、Base URL 协议校验；
  - `ai/`：无状态 OpenAI 兼容调度器（内置 DeepSeek / MiMo / GLM 预设元数据 + 自定义服务商配置）、单主题最小上下文构造器、并发防重入锁、单槽 `PendingAITask` 挂起续跑、Prompt 装配（含 `Humanizer-zh` 精简规则核与口吻锚点）、本地守卫 `ERR-CV-011`、字符级 LCS/Myers Diff 原话校准与 85% 熔断器；
  - `macos/`：顶部菜单栏极简小毛笔图标 Tray（严格按 V1.1 下拉菜单：`输入灵感 / 打开主窗口 / 退出`，一期不注册全局快捷键）、主窗口红叉隐藏常驻、屏幕正中偏上独立「输入灵感」轻量弹窗与 `tauri-plugin-notification` 系统通知横幅，以及原生 `.md` 文件保存对话框；
  - `export/`：纯净 Markdown 净化断言管线（零高亮/锚点残留）。
- **根目录跨服务文件**：仅保留项目级文档（`README.md`、`AGENTS.md`、`THIRD_PARTY_LICENSES.md`、`docs/`、`evals/`），不堆放零散构建脚本；开发联调与打包命令统一沉淀在 `frontend/package.json` 与 `backend/Cargo.toml`。仓库顶层另设 `website/` 静态宣传与离线交互预览工程（通过 `@fuwrite` 别名直接复用 `frontend/src` 组件，内置纯浏览器内存模拟 IPC、演示场景初始化、7 步动态定位新手引导与 `.demo-motion-stage` 专属步间动效，产出单文件 HTML 静态包，与 Mac 客户端零耦合且完全无真实 Key）。

## 请求、数据与运行链

```mermaid
flowchart TB
    subgraph MAC["macOS 系统层"]
        TRAY["顶部菜单栏极简小毛笔<br/>(下拉: 输入灵感 / 打开主窗口 / 退出)"]
        KC["macOS Keychain<br/>(com.inspirationwriter.app / iw.byok.default)"]
        FS["本地磁盘<br/>~/Library/Application Support/FuWrite/data.sqlite<br/>& 原生导出 .md"]
    end

    subgraph FE["frontend/ (Tauri WebView · React + TS + Tailwind)"]
        UI["工作区 / 逻辑画布 / 成文工作台 / 设置与 3 行浮层"]
        AUDIO["Web Audio 轻音效 & 双模 CSS Token"]
    end

    subgraph BE["backend/ (Tauri v2 Rust 本地内核)"]
        IPC["类型化 Tauri Command IPC"]
        CORE["领域服务 & 状态机 & 编码发号 & 撤销快照"]
        AI["无状态 BYOK 调度器 (30s 超时 / 最小上下文)<br/>+ Humanizer 核 + 本地 Diff 校准 + 85% 熔断"]
        PURIFY["纯净 Markdown 净化断言"]
    end

    LLM["第三方 OpenAI 兼容大模型 API<br/>(默认预设: DeepSeek / MiMo / GLM + 自定义)"]

    TRAY -->|"唤起速记弹窗 / 主窗口"| UI
    UI <-->|"Tauri invoke / event"| IPC
    UI --> AUDIO
    IPC --> CORE
    CORE <-->|"WAL 事务 + 乐观锁"| FS
    IPC --> AI
    AI -.->|"仅内存态只读密钥"| KC
    AI -->|"仅用户显式点击触发<br/>0 后台偷调"| LLM
    LLM -->|"结构化 JSON / 局部单句"| AI
    AI -->|"经本地守卫与 Diff 校准"| CORE
    IPC --> PURIFY
    PURIFY -->|"原生保存弹窗 / 剪贴板"| FS
```

### 关键运行链说明

1. **冷启动链路（秒开、0 网络请求）**：启动 Rust 内核 → 初始化/校验 `data.sqlite`（含内置 `TP-INBOX` 与 6 个默认关系词 `RW-SYS-01..06`，不注入演示/示例主题）→ 后台静默清理到期（`>= 30 天`）的 `TrashItem` 并记 `TRASH_AUTO_PURGED` → 注册右上角极简小毛笔 Tray → 加载双模浅/暗主题（侧栏底部设置图标旁可一键切换）与轻音效偏好 → 首次及后续每次启动默认定位进入「自由暂存区（`TP-INBOX`）」（全程 0 外部联网）。
2. **纯本地离线主链路**：速记入库、主题归档/废纸篓、悬浮小窗本地匹配与双向拖放、双击贴胶囊、手连实线、拓扑阅读序与指纹计算、预览/源码 500ms 防抖编辑、恢复历史快照 `AV` 与导出纯净 `.md`，全部仅走 `frontend ↔ backend ↔ SQLite`，断网或未配 Key 100% 畅通。
3. **BYOK AI 按需调度链路**：用户点击任一 AI 按钮 → 检查 `LLMConfig` 状态，若为 `UNCONFIGURED` 则写入单槽 `PendingAITask` 并弹出 3 行配置浮层（关闭浮层即清空槽位；填完测通自动续跑）→ 加主题级并发锁 → 按当前 `topic_id` 构造最小上下文 Payload 并从 Keychain 读取密钥注入内存请求头 → 30s 硬超时请求第三方 API → 回包依次通过 `ERR-CV-011` 守卫（画布）或字符级 Diff 原话校准 + 85% 熔断（成文）→ 写入 SQLite 与脱敏 `LocalAuditLog` → 释放锁并刷新界面。

## 外部服务与安全边界

- **外部依赖清单（仅 2 类外部交互，无自建云端服务器）**：
  1. **macOS 系统原生能力**：菜单栏 Tray、Keychain 钥匙串、系统剪贴板与原生文件保存弹窗；
  2. **用户自带第三方大模型 API（BYOK）**：统一走标准 OpenAI Chat Completions 兼容接口，默认内置 **DeepSeek / MiMo / GLM** 预设地址与推荐模型并支持新增自定义服务商；仅允许 `https://` 或本机 `http://localhost` / `http://127.0.0.1`（`ERR-ST-001`）。
- **安全与隐私硬边界**：
  - **密钥物理隔离**：明文 API Key 仅存于 macOS Keychain；SQLite 仅保存脱敏掩码；`LocalAuditLog` 与错误日志严禁记录明文 Key、`Authorization` 请求头及胶囊/正文全文；Keychain 拒授时直接报错（`ERR-ST-007`），严禁降级写明文到磁盘。
  - **最小上下文与零后台偷调**：每次 AI 请求仅携带当前主题所需胶囊/选区，严禁混入其他主题或 `TP-INBOX`；冷启动、切页与小窗本地匹配 0 网络请求。
  - **交付与开发前提**：本机当前已具备 Apple Silicon (`arm64`) + `Node v24` + Apple `CommandLineTools`；进入 `F001` 编码前需在开发机安装 Rust (`rustup` / `cargo`) 工具链（约 2 分钟）。一期本机直接构建可运行的 `FuWrite.app` 自用迭代，暂不接入苹果付费开发者签名与公证流程；仓库同步保留 `op7418/Humanizer-zh` MIT 开源许可证声明（`THIRD_PARTY_LICENSES.md`）。
