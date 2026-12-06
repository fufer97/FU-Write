# FuWrite

面向 C 端个人创作者的轻量级 macOS 本地副驾驶式写作应用（纯本地优先 Local-first + 自带 BYOK API Key，免注册、无后端），帮助创作者跨越「大脑网状碎片 → 线性完整文章」的转化鸿沟。

## 当前范围

- **目标用户**：macOS 个人创作者与轻量思考写作者。
- **P0 核心旅程**：顶部状态栏极简羽毛笔「输入灵感」/ 自由暂存区（`TP-INBOX`）→ 拖入主题画布双击贴胶囊与手动/AI 实虚线确认 → 主动点「生成文章」展宽工作台（3 档本地缓存 + 原话防漂移）→ 聚光灯自然语言微调 / 双视图编辑 / 导出纯净 `.md`。
- **本次实现（一期全量 `F001`~`F007`）**：
  - `F001`：SQLite WAL 持久化底座（含可嵌套 Savepoint 事务与 Schema v3 幂等迁移）、不可变编码发号器、30 天废纸篓冷启动物理清理、本地 AES-256-GCM 加密保险箱（`0600` 原子落盘，零钥匙串弹窗、SQLite 零明文）多 Key 卡片管理（DeepSeek / MiMo / GLM + 自定义）、5 态测连通、就地 3 行浮层单槽续跑、预设关系词库（1~30 条）、独立「标签管理」（删除标签不删胶囊）、侧栏底部浅/暗双模一键切换、轻音效、「自动调整画布比例」（默认开，≤100%）、「成文区自动展开」（默认关）、微角色 5 态与 `THIRD_PARTY_LICENSES.md`；
  - `F002`：macOS 顶部羽毛笔 Tray（配套统一瓷白青绿羽毛笔 macOS 应用图标）、红叉隐藏常驻、居中偏上独立速记窗与系统通知、冷启动默认进入自由暂存区（Mac 端开箱直用无需强制新手引导）、侧栏活跃主题拖拽排序持久化、归档只读、30 天废纸篓、暂存区拉框批量新建主题、悬浮暂存小窗（多标签交集 + 通用纯本地 0 API 相关匹配）及跨区拖放原子解绑与 `⌘Z` 原位复原（精准还原实/虚线原态）；
  - `F003`：无限点阵逻辑画布、Mac 触控板双指平移/捏合缩放与自动调整画布比例（上限 ≤100%）、`ResizeObserver` 卡片真实高度测量、双击同心圆角输入卡（空白点击空内容放弃、有内容/标签自动保存）、双磁吸锚点手连实线、双向双车道错开弧线、关联词弹窗（上方预设单击即选中、输入自定义自动隐藏预设、底部唯一全局「确定」按钮）、「清空连线」、拓扑阅读序与确定性图谱指纹；
  - `F004`：单主题最小上下文隔离、RAII 主题级并发锁、原地「AI 关联」生长虚线、`ERR-CV-011` 篡改守卫、逐条 `✓`/改词/调换方向充能转实线、「全部确认」与保护已转正实线的「撤销本次关联」；
  - `F005`：`PSD-008` 按门槛显隐、未确认虚线双分支、翡翠青光脉沿实线蔓延动效、固定 `240px↔540px` 双态工作台、`oil-tone` + VibeHub 去 AI 味体系（`PSD-012`/`PSD-013`）+ 本地口吻锚点 + 34 条正则 `scan_ai_flavor_hints`、纯 Markdown 成文（大纲逐节 + 单节兜底 + 最小改动 Pass 2 + 4-gram 过改防线）、标点宽容单遍双色归因、`CONCAT_ONLY` `<75%` 重试与本地 100% 确定性串联熔断、版本化 3 档本地持久化缓存 0 费用秒切；
  - `F006`：跨行闭合双色高亮开关、单句/任意划选毛玻璃聚光灯、零遮挡极简自然语言微调胶囊（三明治边界协议 + 并发版本锁 `ERR-AR-010` + 无变化自动重试 + 0 延迟「用回原词」+「删除过渡句」+ 改后保持聚焦）、预览双击内联手改、源码 500ms 防抖与字符级 Diff 归属 `USER_EDITED`、锚定「历史」弹层（单主题 20 版 FIFO + `PRE_RESTORE_GUARD` + 一键清空历史）、纯净 Markdown 净化断言一键复制与 macOS 原生保存导出 `.md`；
  - `F007`：独立「帮我查漏」与防折行 `GapMark` 浮标、多轮「只问不代答」采访气泡（换一题、两卡断层 `A→M→B` 桥接实线、5 轮/补顺自动收束）、长胶囊（`>80` 字）条件式非破坏性拆解预览（≥2 条底线，严格继承母卡标签不发明新标签）与可自由拖动定位的轻量折叠母胶囊原件。
- **明确不做**：账号登录与云同步、官方托管 AI 计费、外部笔记直连、语音转文字、骨架大纲填空、Word/PDF 重排版、多人协作、全局快捷键、`DemoPreset` 演示切换器。

## 项目结构

- `frontend/`：React 19 + TypeScript 5.8 + Vite 6 + Tailwind CSS 4 前端产品源码、样式、Vitest 测试与配置。
- `backend/`：Tauri v2 Rust 原生桌面内核（SQLite WAL、本地 AES-256-GCM 加密保险箱、Tray、AI 调度、标点宽容归因与 4-gram 防线、纯净导出）与 Cargo 测试。
- `docs/`：Product Spec、Feature Map、逐 Feature Spec/Plan/Tasks、架构与验证证据。
- `evals/`：`F001`~`F007` 及 `product.json` 验收用例与命令绑定。
- `THIRD_PARTY_LICENSES.md`：`oil-oil/oil-tone` 与 `op7418/Humanizer-zh` MIT 开源许可证声明。

## 快速开始（已验证命令）

前置环境：macOS Apple Silicon (`arm64`)、Node.js `v24+`、Rust (`cargo` / `rustc` stable)。

### 1. 安装前端依赖

```sh
cd FuWrite/frontend && npm install
```

### 2. 开发模式启动桌面应用

```sh
export PATH="$HOME/.cargo/bin:$PATH"
cd FuWrite/backend && ../frontend/node_modules/.bin/tauri dev
```

### 3. 运行全量自动化测试与类型构建检查

```sh
# Rust 后端与 AI/存储/安全/导出全量测试（11 个集成与单元测试）
export PATH="$HOME/.cargo/bin:$PATH"
cd FuWrite/backend && cargo test

# 前端 Vitest 组件/纯函数测试与 TypeScript + Vite 构建
cd FuWrite/frontend && npm test && npm run build
```

### 4. 编译并启动本机 macOS 原生应用（`FuWrite.app`）

```sh
export PATH="$HOME/.cargo/bin:$PATH"
cd FuWrite/backend && ../frontend/node_modules/.bin/tauri build --bundles app
open target/release/bundle/macos/FuWrite.app
```

> 本地数据默认落盘于 `~/Library/Application Support/FuWrite/data.sqlite`（测试或隔离运行可通过环境变量 `FUWRITE_DATA_DIR=/path/to/dir` 覆盖）。

## 使用 Agent 开发

项目协作规则见 [AGENTS.md](AGENTS.md)。
