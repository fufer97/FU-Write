# AGENTS.md — 03-产品开发阶段

> **当前开发模式**：精简开发模式（承接 02 设计稿，跳过重复需求与 docs/PRD.md）

## 1. 工作区目录

| 目录 | 用途 |
|---|---|
| `Raw/` | 放置 02 设计阶段交付物（PRD / 原型）或客户原始资料 |
| `.agents/` | 存放开发规则与内置自动化 Skills |

## 2. 启动与开发步骤

1. 确认 `02-产品设计阶段` 的产出物（PRD、原型等）已放入 `Raw/`；
2. **自动执行 `$build-fde-project`**：向用户确认大驼峰工程目录名与产品名称后，运行 `init_project.py --mode linked` 生成内部开发子工程（不生成重复的 `docs/PRD.md`）；
3. 依次调用 `$product-spec`（直读 `Raw/`）→ `$feature-spec-planning` → 编码实现与 `$project-evals` 验收 → `$deliver-project` 交付。

## 3. 已内置的开发技能（7 项）

| 技能名 | 作用说明 |
|---|---|
| `$build-fde-project` | 初始化核心：由 Agent 自动执行，建好内部前后端与规格目录骨架 |
| `$classify-project-data` | 把杂乱的项目文件与接口资料按形态盘点、按业务口径分类整理清单 |
| `$product-spec` | 把上游设计稿整理成全局一致的产品规格约定（跨功能共享规则） |
| `$feature-spec-planning` | 把总规格拆成一个个可独立开发的功能模块与任务清单 |
| `$project-evals` | 为每个功能编写验收用例，代码写完后自动核对是否达标 |
| `$maintain-project` | 后续提新需求或改 Bug 时，确保代码、文档和验收记录同步更新 |
| `$deliver-project` | 开发收尾时整理交付清单、运行说明与版本校验 |
