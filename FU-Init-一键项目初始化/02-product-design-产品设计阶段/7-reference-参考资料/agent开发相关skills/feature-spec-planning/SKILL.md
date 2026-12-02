---
name: feature-spec-planning
description: 根据 PRD、Product Spec 与架构，按业务功能、处理阶段或能力模块讨论可独立验证和迭代的 Feature 拆分，确认后落盘 Feature Map，并按授权范围展开 spec.md、plan.md 和 tasks.md，建立 PRD → PSC → Feature → AC → Task → 证据追踪。用于开发前讨论边界与依赖、拆 Feature、补局部规格、制定实施计划或任务清单；不用于写 PRD、写项目总 Spec、逆向建档或直接实现功能。
---

# Feature 规格与任务规划

把已确认的 PRD 和产品总规格转成职责清楚、可独立验证和迭代的 Feature 文档。交付结果可以供业务用户使用，
也可以由明确的下游模块消费；按当前目标和用户意图选择拆分主线，不固定采用业务旅程或技术模块。
依赖只有 Markdown 模板与 Python 标准库校验器；不依赖外部规格框架、命令插件或技术分层 Pack。

## 本次工作范围

- 仅讨论拆分：读取材料，呈报推荐边界、依据与取舍；不创建或修改 Map、Feature 三件套及验收文件。
- 创建或调整 Map：按本次授权落盘和确认 Map；不因 Map 完成而自动展开 Feature。
- 展开 Feature：沿用已确认的 Map，只为本次选择的 Feature 编写三件套及对应验收用例。
- 用户明确要求完整规划时，可在授权范围内衔接上述阶段；规划不包含代码实现。

## 前置条件

1. 锁定目标项目根并读取适用的 `AGENTS.md`、`docs/PRD.md`、`docs/specs/product-spec.md`、架构文档和已有规格。
2. 正式确认 Map 或展开 Feature 前，运行 `$product-prd` 的校验器，确认 `docs/PRD.md` 为 `status: confirmed`。
3. 同阶段运行 `$product-spec` 的校验器，确认项目总规格为 `status: confirmed`。仅讨论时可基于已有草稿提出
   候选，但须标明影响边界的假设与缺口，不编造来源 ID，也不把候选写成已确认决定。
4. PRD 缺范围或验收时回 `$product-prd`；跨 Feature 对象、状态、不变量或共享行为不清时回 `$product-spec`。
   不得在 Feature 文档里静默发明上游合同。
5. 已有 Feature Map 或 Feature 目录时保留稳定 ID、历史状态和用户内容，做增量合并，不整套重号。
6. `plan.md` 必须以真实代码上下文和已明确的架构决策为依据。全新项目的技术边界尚未收敛时，可以先确认
   Map 与 Feature Spec，但要在 Architecture 明确后再完成 Plan/Tasks；不得在 Feature Plan 中替用户猜技术路线。

## 标准落盘结构

```text
docs/
├── PRD.md
└── specs/
    ├── product-spec.md
    ├── feature-map.md
    ├── F001-<kebab-slug>/
    │   ├── spec.md
    │   ├── plan.md
    │   └── tasks.md
    └── F002-<kebab-slug>/
        ├── spec.md
        ├── plan.md
        └── tasks.md
```

`docs/PRD.md` 是产品需求事实源；`product-spec.md` 是跨 Feature 行为事实源；`feature-map.md` 是 Feature
边界和依赖事实源。Feature 目录不得反向修改上游合同或偷偷重组 Map。

## 1. 拆 Feature Map

新增或调整拆分时，先读 [通用拆分规则](references/feature-decomposition.md)，根据具体材料形成一套
推荐方案，说明拆分主线、交付结果、范围、需求覆盖与依赖。阶段或模块型 Feature 要说明输入、输出、消费方、
独立验证方式及可单独优化的边界。沿用已确认 Map 展开 Feature 时无需重新拆分。

获准落盘时，从 `assets/feature-map.template.md` 创建或更新 `docs/specs/feature-map.md`，使用 `F001` 起的
三位稳定编号和 `F001-kebab-slug` 目录。保留 Map 的八列表格，拆分理由、输入输出、具体范围和依赖依据写在正文，
不额外创建一份拆分报告。已有 Map 按需补充依据，不为套用新模板重排历史内容。

Map 在拆分方案获得确认前标为 `draft`。默认由 Agent 提出推荐，用户整体确认；若本次授权已明确批准同一
拆分，或明确委托 Agent 自行决定该 Map，则在授权范围内完成判断并记录依据，无需重复确认。上游文档已确认
不等于当前拆分已批准。满足上游条件、覆盖与边界检查且无影响拆分的阻塞后，才标记 `status: confirmed`。
修改已确认 Map 时，说明边界、覆盖和依赖的变化并按同一授权规则确认，不能在子目录里改边界。

## 2. 为每个 Feature 落三件套

从对应模板创建文件，并保持同一 Feature ID。

### `spec.md`：What 与边界

使用 `assets/spec.template.md`，写清：来源 REQ/NFR、来源 `PSC-NNN`、对应的 PRD `AC-NNN`、使用者或消费方、
交付结果、输入输出语义、主流程、对象状态、成功/空/失败/恢复、范围边界和 `AC-F001-001` 格式的 Given/When/Then。
不得写技术选型或把计划伪装成需求。Map 分配的需求与 PSC 在本 Feature 承担的部分必须由 Feature AC 承接；
一条 PRD AC 需跨 Feature 完成时，说明各自承接的条件或输出，组合验收保留在产品级，不要求中间阶段独自完成整条旅程。

按实际场景写明用户或消费方入口、前置条件、可观察结果、退出与必要的恢复路径；阶段或模块型结果可通过产物、
查询或调用验证，不要求单独的用户页面。无关状态说明不适用，不补造业务规则。复用全局合同的 PSC 引用，
局部 Spec 只展开本 Feature 的应用方式。开放问题用 OQ 表记录影响、
是否阻塞、验证方式与时机、状态和关闭依据，沿用 PRD 的中英文状态约定；有实施阻塞不能标 ready。

本次新建或修订的 Feature AC 明确后，使用同级 `$project-evals` 设计 `evals/FNNN.json`，把条件转为
具体输入、操作和预期。此时允许检查尚未绑定，不要求先有实现或 ready Plan。对总 Spec 中必须组合
Feature 才能证明的门槛，安排 product 套件及其执行时机；不因局部 Feature 完成而宣称全产品验收通过。

### `plan.md`：How 与实施顺序

使用 `assets/plan.template.md`，根据当前代码和架构写文件影响、复用点、状态/数据流、实施顺序、依赖、
风险、回退及每条 AC 的验证方法。明确与上下游的输入输出对接、本模块可单独调整的实现部分和直接受影响的消费方；
Feature 边界不强制对应独立服务、进程、仓库或部署单元。Plan 只能实现 Spec，不能新增产品行为。

验收映射关联对应 eval ID、拟复用或新增的检查及证据；同一检查可覆盖多个用例，不重复执行等价检查。
检查绑定在工程入口存在后由 `$project-evals` 完成；规划阶段只运行其结构校验，不把未绑定命令当作
已经可运行。已有 Plan 沿用原表结构增量加引用，不为适配模板重排历史内容。

“验收映射”表至少保留 AC、实现结果、最窄验证方法、预期证据四项；已采用 evals 时加 Eval 引用。
正文其他位置提到 AC 不等于完成映射。规划阶段写预期证据，完成 Task 后引用实际结果并说明适用版本。

### `tasks.md`：独立可验证结果

使用 `assets/tasks.template.md`。每个 Task 必须：

- 使用本 Feature 内唯一的 `T001` 起三位编号；
- 对应一个能独立完成、验证和留下证据的结果；
- 同时引用至少一个 REQ/NFR 和一个本 Feature AC；
- 写明依赖、预计修改位置、完成证据和唯一的最窄验证方法；
- 项目采用 evals 时，验证字段关联 eval ID 与实际检查，完成证据引用真实结果；
- 可以跨前端、后端、数据、模型和测试完成同一结果；
- 不使用 `[FE]`、`[BE]`、`[INT]`、Pack 或其他技术车道标签；
- 不以“2–5 分钟”等固定时长作为拆分标准。

通常每个 Feature 为 6–18 个 Task。18 是复核线而非硬上限：超过 18 个时，先判断是否包含多个独立
交付结果；确实不可再拆时，在“Task 数量复核”写明原因。少于 6 个可以成立，但应确认没有把多个结果
塞进一个 Task。

## 3. 校验并进入实现

从实际加载的 `SKILL.md` 定位 `<SKILL_DIR>`，运行：

```bash
python3 "<SKILL_DIR>/scripts/validate_feature_specs.py" \
  "<项目根>" --feature F001 --require-ready
```

用实际授权的 Feature ID 替换示例，多个 Feature 可重复传入 `--feature`；只有确认整批均准备好时才
省略该参数。不为了启动一个 Feature，把其他 Feature 的 draft 或延期项提前标成 ready。

进入实现前对照来源审阅 AC 是否表达同一业务含义、Plan 是否有真实复用与验证方法、Task 是否能独立
交付结果。校验通过只证明结构、ID、覆盖、依赖、开放问题和任务格式一致，不证明预期合理或证据真实。
若生成过程暴露新的产品决定，仍需回 PRD、
Product Spec 或 Map 确认。
本次已生成或更新的 eval 套件另运行 `$project-evals` 的结构校验；不以此替代上述文档校验或行为验收。
`spec.md` 与 `plan.md` 状态设为 `ready`，`tasks.md` 设为 `planned` 后，才允许实现该 Feature。

## 4. 执行期维护

- 开始 Feature 时把 Map 行和 `tasks.md` 状态改为 `in-progress`。
- 只有对应结果和验证证据真实存在时才勾选 Task；不要预先批量打勾。
- 对已采用 evals 的 Feature，使用 `$project-evals` 绑定并执行本次必要检查；失败、未运行、受阻或过期
  证据不能作为完成依据。旧 Feature 没有 evals 时保留已有有效验收，不默认批量补建。
- Feature 全部 Task 完成后把 `tasks.md` 和 Map 行改为 `completed`，并运行：

```bash
python3 "<SKILL_DIR>/scripts/validate_feature_specs.py" \
  "<项目根>" --feature F001 --require-complete
```

- 新需求或 PRD 验收变化：先更新并确认 PRD，再更新总 Spec、Map 和受影响三件套。
- 跨 Feature 合同变化：先更新并确认总 Spec，再更新 Map 和受影响 Feature Spec。
- 只有实现方法变化：更新 Plan/Tasks，不改 Feature Spec、Product Spec 或 PRD。
- 每次只实现用户授权或当前计划明确选择的 Feature，不自动扩展到下一个。

## 完成标准

- 仅讨论：已呈报拆分主线、推荐边界、来源、理由和依赖；阶段/模块的输入输出、消费方及独立验证方式明确；
  需要用户决定的关键取舍可直接审阅，未落盘后续文件。
- 仅 Map：已按授权落盘，需求与 PSC 覆盖完整、结果归属与迭代边界明确、依赖无环；待确认时如实保持 draft。
  正式确认时，PRD、Product Spec 与 Map 均为 confirmed，并有拆分确认依据。
- 展开 Feature：本次授权的 Feature 各有唯一目录和完整三件套；其他 Feature 可保留在 Map 中待展开。
  分配给本次 Feature 的 PRD 需求/AC 与 PSC 无遗漏，Feature AC 全部进入 Plan 并由 Task 承接；Task
  依赖有效且无环，必填字段完整；没有 FE/BE/INT 标签、固定时长标准或未说明的超量任务。
  下游能从 Task 回到 Feature AC、PSC、Feature 和 PRD 需求，并能定位预期或实际验证证据。
