---
name: build-fde-project
description: 面向 FDE 项目交付，从零创建带内置 FF Logo 和统一品牌合同的产品项目：先准备外层工作目录的 Raw 原始资料区，再创建同级的大驼峰项目并初始化标准目录，依次落盘已确认的 PRD、Product Spec、Feature Map 和逐 Feature spec/plan/tasks，最后实现并验证用户授权的 Feature。用于空目录或尚无实质产品源码的新项目；不用于已有源码现代化、只逆向补文档或尚未准备落盘的想法讨论。
---

# FDE 项目构建与交付

把标准骨架、产品合同和 Feature 规格作为首次产品代码之前的必要准备，然后继续实现用户已经授权的
Feature。文档初始化不是完成信号。

## 路由边界

以下“目标”指实际开发的项目目录。外层工作目录已有客户原件、文档或 Skills，不影响在其中新建独立开发项目。

- 目标没有实质产品源码，用户准备从零落盘或开发：使用本 Skill。
- 目标已有可运行源码、manifest、页面、API 或历史数据：在同一项目按 `$maintain-project` 处理本次迭代；不重新初始化。
- 用户只要求从想法形成 PRD，尚未要求初始化或开发：使用 `$product-prd`。
- 用户已有 confirmed PRD，只要求冻结项目总行为合同：使用 `$product-spec`。
- 用户已有 confirmed PRD 与 Product Spec，只要求拆 Feature 文档：使用 `$feature-spec-planning`。
- 只根据已有源码补建文档：按项目已有的文档维护约定处理，不运行初始化流程。

## 先准备外层原始资料区

先确定外层工作目录：用户指定的位置优先，否则使用当前工作目录；用户已明确开发项目路径时，外层工作目录为该项目的父目录。原始资料区与开发项目同级：

```text
<工作目录>/
├── Raw/          # 客户原始资料
├── .agents/skills/
└── AgenticRAG/   # 大驼峰命名的开发项目
```

第一项写操作是在外层准备原始资料目录，已有内容保持原样：

```bash
mkdir -p "<工作目录>/Raw"
```

告知用户将客户原始资料放入该位置，再引导确定大驼峰项目名及下列最小输入；当前对话已明确的信息直接复用。
原件保留在 `Raw/`，不自动搬动其他位置的客户资料；项目代码和派生文档写入独立开发项目。

## 开发项目的最小输入

初始化开发项目之前至少确认：

- 符合 PascalCase 的项目根目录名；
- `FF - <正式产品名>` 格式的对外名称；
- 一句话产品定位；
- 唯一目标目录以及本次是规划、开发某些 Feature，还是完整开发。

目标用户、旅程、范围、技术路线等由后续 PRD/Architecture 流程收敛。只有缺失信息会实质改变写入目标、
产品行为或不可逆范围时才询问，不为填模板重复访谈。

## 在开发项目内初始化标准骨架

先从实际加载的 `SKILL.md` 定位本 Skill 目录，记为 `<SKILL_DIR>`。确认同级 `$product-prd`、
`$product-spec`、`$feature-spec-planning` 和 `$project-evals` 均存在，再运行：

```bash
python3 "<SKILL_DIR>/scripts/init_project.py" \
  "<工作目录>/AgenticRAG" \
  --public-name "FF - <正式产品名>" \
  --summary "<一句话产品定位>"
```

脚本的目标是 `Raw/` 同级的大驼峰开发项目，不是外层工作目录或 `Raw/`。脚本在写入开发项目前校验目录名、共享模板、目标路径类型与边界和内置 FF Logo 完整性；路径冲突先报错，只创建缺失内容，不覆盖已有文件。它创建：

```text
<project>/
├── frontend/
│   └── public/brand/ff-logo.png
├── backend/
├── docs/
│   ├── PRD.md
│   ├── specs/product-spec.md
│   ├── specs/feature-map.md
│   ├── architecture/architecture.md
│   └── verification/
├── README.md
├── AGENTS.md
└── CLAUDE.md
```

Feature 目录由 `$feature-spec-planning` 在 Map 明确后创建。不在开工时创建最终交付目录。

## 初始化后的产品合同

### 1. PRD

使用同级 `$product-prd` 把对话和已确认材料写入 `docs/PRD.md`：

- 当前输入足以确定用户、核心旅程、范围、需求、NFR 和验收时，可在同一任务确认并继续；
- 存在会改变产品行为的缺口时，保留 `draft`，只向用户呈报这些决定，未确认前不写产品代码；
- confirmed 后运行其 `validate_prd.py --require-confirmed`。

### 2. Product Spec

使用同级 `$product-spec`，把 confirmed PRD 转成 `docs/specs/product-spec.md`：

- 定义跨 Feature 的对象、状态机、不变量、共享交互/事件、安全恢复、兼容与总体验收；
- 使用稳定 `PSC-NNN`，覆盖全部 PRD REQ/NFR/AC；
- 不重复 Feature 细节，不选择技术栈；
- confirmed 后运行其 `validate_product_spec.py --require-confirmed`。

### 3. Feature Map 与 Feature Spec

使用同级 `$feature-spec-planning`：

1. 从 confirmed PRD 与 Product Spec 生成并确认 `docs/specs/feature-map.md`；
2. 每个 Feature 同时承接来源 REQ/NFR 与 PSC；
3. 为每个 Feature 创建目录并先写清 `spec.md` 的行为、边界、状态和 AC；
4. 此时不根据空目录猜实现文件、框架或数据流，Plan/Tasks 可保持 draft。

Feature AC 明确后使用 `$project-evals` 设计本次 `evals/FNNN.json`，先确定测试输入、动作与预期；
检查入口可暂未绑定。跨 Feature 门槛按总 Spec 设计 product 套件，注明依赖和验收时机。
`evals/` 在实际有用例时创建，不由初始化脚本预填假业务样例。

确认意味着用户批准了实际语义，不要求用户说特定口令。当前请求已经明确给出并授权的范围无需再次确认。

### 4. Architecture、Plan 与 Tasks

1. 根据 confirmed PRD、Product Spec、Feature Map、Feature Spec 和已确认技术选择填写 `docs/architecture/architecture.md` 与 `AGENTS.md`；没有阻塞决策后把 Architecture 标为 `status: confirmed`。
2. 回到 `$feature-spec-planning`，基于 Architecture 完成本次授权 Feature 的 `plan.md` 与 `tasks.md`。不按前端、后端或集成车道拆 Task，不使用 FE/BE/INT 标签；运行 `validate_feature_specs.py --feature FNNN --require-ready`，多个 Feature 重复传入 `--feature`。其余 Feature 可保留 draft 或延期状态。
3. 本次包含业务前端时，在写页面代码前完成下方“首次前端实现前”的设计；即使已有 API、选择了组件库或未单独制作原型，也不能跳过。
4. 在 `frontend/`、`backend/` 中创建项目真正需要的框架、manifest、入口、测试和配置。由 `$project-evals`
   复用或补齐本次行为检查，绑定用例；只在真实入口与输入存在后要求 `--require-bound` 通过。
5. 只实现用户点名或本次明确授权的 Feature；按 `tasks.md` 依赖执行，一个 Task 可跨页面、服务、数据和测试。
6. 通过 `$project-evals` 执行本次必要用例，记录真实结果、运行条件和未验证项；只有完成证据和最窄验证
   真实通过后才勾选 Task。Feature 完成后将 Map 行与 tasks 状态改为 `completed`，
   运行 `validate_feature_specs.py --feature FNNN --require-complete`。
7. 从真实 manifest 和脚本回填 README 与 AGENTS 中的命令，不凭经验编造。
8. 把验收结果写入 `docs/verification/`；完整交付还需执行本次范围内跨 Feature 的产品门槛。日志等运行
   产物先配置忽略规则，不把结构校验冒充验收。完成授权范围后停止，不自动实现下一个 Feature。

### 首次前端实现前

把界面设计作为首次实现的一部分，不等用户指出“看不懂、像说明页、点进去找不到”后才补。使用项目已有的前端设计文档或相关 Feature Plan，简记下列决定即可，不另设审批关卡：

- **业务语言**：从来源资料/主数据核对主要对象名称和状态含义。有名称时不能只用设备代号、字段键或运行 ID 作标题；用户日常使用的订单号等业务编号保留。名称不足标为待核实，模拟名称不冒充事实；按钮用语与实际动作、结果一致。
- **页面结构**：先确定用户任务、主工作区、对象上下文、辅助信息及适合记录规模的浏览方式。不要照搬接口/Feature 划菜单，也不要用大标题、说明文字和卡片纵向堆叠替代应用设计。
- **详情与导航**：按实际任务选择页签、分栏或展开；不强制每页分签。明确主要入口 → 对象/页面/页签 → 可见结果 → 返回位置；同一对象的名称和状态在直接相关入口一致，保存后可找到结果。
- **验看**：把本次关键路径交给 `$project-evals`，检查来源名称、按钮落点、返回上下文和目标视口中的实际操作；不能仅以编译成功或页面有这些文字判断完成。

同级 `build-frontend-prototype` 可用时，读取并应用其中的 [应用产品设计方法](../build-frontend-prototype/references/product-design.md)。这里复用设计方法，不启动额外原型工程，也不将原型的模拟实现用于替代正式功能。独立分发未包含该 Skill 时，直接执行以上要求；无需为此安装额外设计工具。

重大 UI 方向影响本次产品决定且尚未明确时，先讨论具体差异；用户需要可点击原型辅助对齐时，可使用
现有 `$build-frontend-prototype`，不把额外制作原型设为默认开发前提。

## 项目交付

完成当前授权范围后，交付项目源码、必要配置和文档。README 提供已验证的安装、启动、测试与构建命令，
`docs/verification/` 记录验收结果、未验证项、外部依赖和已知限制；未定义的命令如实标注，不编造。

项目交付不默认附加培训或推广材料、演示截图或视频，也不为这些额外材料创建目录。开发验收所需的界面截图仍可作为验证证据。

## 不可覆盖的项目合同

- 项目根使用 PascalCase，只允许英文字母和数字且以大写字母开头。
- 用户可见名称使用 `FF - <正式产品名>`；内部仓库名和临时代号不进入界面。
- 统一使用 Skill 内置 `assets/brand/ff-logo.png` 原始字节；初始化脚本固定安装到 `frontend/public/brand/ff-logo.png`。目标已有相同文件时保留，字节不同时在任何其他写入前停止，禁止覆盖、重绘、反色、改色、裁切或拉伸。
- 前端全局导航或页头必须把 FF Logo 放在完整产品名左侧；所有可滚动页面在内容末尾提供 `@FUF 独家研发`，固定高度工作台将同一脚注放入侧栏或应用壳底部。
- 不默认向最终用户显示“演示模式”“Mock”“测试版”等内部研发阶段标签；只有产品规格明确要求用户告知时才展示。
- 使用用户任务、业务对象、动作和可观察状态命名，避免包装性黑话。
- 不读取、回显或提交真实凭证；不调用计费服务、不写外部系统、不部署，除非用户明确授权。
- 初始化报告中的 `kept_files` 属于用户已有资产；读取并增量合并，不覆盖。
- PRD、Product Spec、Feature Map、Spec、Plan、Tasks、Architecture、实现和验证证据保持同一需求 ID、PSC 与验收语义。

## 完成标准

- 外层 `Raw/` 与大驼峰开发项目同级，客户原件与项目产物分开存放；
- 标准骨架在首次产品代码之前建立；
- `docs/PRD.md`、`product-spec.md` 与 `feature-map.md` confirmed，授权 Feature 三件套通过 ready 校验；
- 授权 Feature 的 Task 有真实完成证据并通过 complete 校验；
- README 与 AGENTS 命令对应真实脚本；
- 本次包含前端时，业务名称有来源，页面结构与详情落点有设计依据，必要界面路径有真实验看结果；
- 未把目录初始化、文档落盘或部分 Feature 完成误报为整个产品或项目交付完成。
