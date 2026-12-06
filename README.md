# FU-Write（FuWrite）

> 面向 macOS 个人创作者的轻量级「副驾驶式」灵感梳理与辅助写作桌面应用——纯本地优先（Local-first）+ 自带模型 API Key（BYOK），免注册、无后端，帮助你跨越「大脑网状碎片 → 线性完整文章」的转化鸿沟。

作者：**fufu**

---

## 直接下载安装（macOS Apple Silicon）

前往 [**Releases 页面**](https://github.com/fufer97/FU-Write/releases/latest) 下载最新 `.dmg` 安装包（当前最新版 `v1.1.0`：`FuWrite-1.1.0-arm64.dmg`）：

1. 双击打开 `FuWrite-1.1.0-arm64.dmg`，将 `FuWrite.app` 拖入右侧 `Applications` 文件夹；
2. 首次启动若遇到 macOS 提示“无法验证开发者”或“文件已损坏”（因个人开源版本未做 Apple 公证），请在终端执行以下命令解除隔离属性后重新打开：
   ```sh
   xattr -cr /Applications/FuWrite.app
   ```
3. 打开应用后，在「设置」中填入你自己的 OpenAI 兼容模型 API Key（内置 DeepSeek / MiMo / GLM 预设及自定义接入），即可开始使用（Mac 客户端开箱即入工作区，无强制新手引导）。

> **隐私与安全说明**：本仓库、网页预览包与安装包**不包含任何硬编码或内置 API Key**。你填入的 Key 仅通过本地 `AES-256-GCM` 加密保险箱保存于本机 `~/Library/Application Support/FuWrite/`（权限 `0600`，SQLite 零明文），覆盖升级应用时自动保留已有数据与 Key，所有内容均只留在本机。

---

## 核心特性

- **零摩擦捕获**：顶部菜单栏羽毛笔独立速记窗（统一瓷白青绿羽毛笔应用图标与状态栏模板图标）+ 自由暂存区（`TP-INBOX`），随时丢入碎片灵感胶囊。
- **极简逻辑画布**：无限点阵画布、Mac 触控板双指平移/捏合缩放、自动调整画布比例（默认开，上限 `≤100%`）、胶囊编辑空白点击自动判定（空弃/非空保存）、双磁吸锚点手动连线与统一确认关系词弹窗（单击选中预设 / 输入自定义自动隐藏预设 / 全局「确定」）、以及「AI 关联」生长虚线确认机制，先乱扔再理顺。
- **双模式 AI 协作**：
  - **翻译官模式**：忠实原话口吻，三档成文（轻度顺句 / 输出段落 / 输出文章）+ 本地版本化缓存 0 费用秒切 + 标点宽容双色归因高亮与 4-gram 过改防线；成文区默认折叠（可在设置开启「成文区自动展开」）；
  - **采访者模式**：独立「帮我查漏」+ 多轮「只问不代答」局部追问气泡 + 长胶囊条件式非破坏性拆解（严格继承母卡标签，拆解原件可自由拖动）。
- **去 AI 味精修、标签管理与纯净导出**：内嵌去 AI 味规则核、毛玻璃聚光灯自然语言微调、源码/预览双视图、20 版历史回溯、设置页独立「标签管理」（删除标签不删卡片）以及纯净 Markdown 一键复制/导出 `.md`。

---

## 仓库目录结构

本仓库完整收录了 `FuWrite` 从产品设计到原生桌面端开发的全部工程资产，并随仓打包了配套使用的「一键项目初始化（FU-Init）」设计/开发工作区工具链：

```text
.
├── 02-产品设计阶段/                           # FuWrite 产品设计上下文、PRD 套件与前端原型源码
├── 03-产品开发阶段/
│   ├── .agents/                              # 开发规范与内置自动化开发 Skills
│   ├── AGENTS.md                             # 开发阶段工作区入口说明
│   └── FuWrite/                              # FuWrite 正式工程源码（Tauri v2 + React 19 + Rust）
│       ├── backend/                          # Rust 桌面内核（SQLite WAL、AES-256-GCM 保险箱、AI 管线）
│       ├── frontend/                         # React + TypeScript + Vite + Tailwind CSS 4 前端
│       ├── docs/                             # Product Spec、Feature Specs、架构与验证记录
│       ├── evals/                            # F001–F007 及产品级验收用例
│       └── THIRD_PARTY_LICENSES.md           # 第三方开源许可证声明
├── website/                                  # 宣传页（桌面端手撕纸晴空白云 + 移动端纯白极简）与 7 幕动效网页预览工程
│   ├── dist/                                 # 多文件静态站点构建产物（适合静态站点托管 / WorkBuddy 发布）
│   └── FuWrite-宣传与网页预览.html             # 单文件自包含 HTML 成品（双击即开 / 也可直接发 WorkBuddy）
└── FU-Init-一键项目初始化/                     # 随仓打包的项目初始化工具链（设计 + 开发阶段完整目录）
    ├── 02-product-design-产品设计阶段/
    └── 03-product-dev-产品开发阶段/
```

---

## 本地开发与构建

前置环境：macOS Apple Silicon (`arm64`)、Node.js `v20+`、Rust (`cargo` / `rustc` stable)。

```sh
# 1. 安装前端依赖
cd 03-产品开发阶段/FuWrite/frontend && npm install

# 2. 运行全量测试与类型检查
export PATH="$HOME/.cargo/bin:$PATH"
cd ../backend && cargo test
cd ../frontend && npm test && npm run build

# 3. 开发模式运行桌面端
cd ../backend && ../frontend/node_modules/.bin/tauri dev

# 4. 构建本地 macOS .app
cd ../backend && ../frontend/node_modules/.bin/tauri build --bundles app
```

---

## 开源致谢

本项目去 AI 味规则与提示词设计参考了 `oil-oil/oil-tone` 与 `op7418/Humanizer-zh`（MIT License），详见 [THIRD_PARTY_LICENSES.md](03-产品开发阶段/FuWrite/THIRD_PARTY_LICENSES.md)。
