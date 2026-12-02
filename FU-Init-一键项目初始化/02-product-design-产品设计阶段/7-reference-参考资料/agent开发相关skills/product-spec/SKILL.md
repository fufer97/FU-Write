---
name: product-spec
description: 把已确认的项目级 docs/PRD.md 转成唯一的 docs/specs/product-spec.md，定义跨 Feature 的产品对象、全局状态机、不变量、共享交互与事件、安全恢复、兼容能力和总体验收，并建立 REQ/NFR/AC → PSC 追踪。用于编写或更新项目总 Spec、冻结跨功能行为合同、在拆 Feature 前收敛共享语义；不用于写 PRD、展开单个 Feature、选择技术架构、拆 Plan/Tasks 或根据源码逆向建档。
---

# 产品总规格

把已确认 PRD 转成所有 Feature 必须共同遵守的产品行为合同。只依赖 Markdown 模板和 Python 标准库
校验器，不依赖 Spec Kit、Superpowers 或外部规格框架。

## 输入与职责边界

1. 锁定项目根，读取适用的 `AGENTS.md`、`docs/PRD.md`、已有总规格、共享规格和架构文档。
2. 运行同级 `$product-prd` 校验器，确认 PRD 为 `status: confirmed`；PRD 未确认时停止。
3. 一个项目只维护一份 `docs/specs/product-spec.md`。已有文件时保留稳定 PSC ID、有效合同和确认历史，
   增量合并，不整文件覆盖。
4. 按以下边界写文档：

| 文档 | 唯一职责 |
|---|---|
| `docs/PRD.md` | 为什么做、给谁、范围、REQ/NFR 和产品验收 |
| `docs/specs/product-spec.md` | 跨 Feature 的统一产品行为与不变量 |
| `docs/specs/feature-map.md` | Feature 边界、需求/PSC 归属、依赖和状态 |
| `docs/specs/FNNN-*/spec.md` | 单个 Feature 的流程、状态、边界和局部验收 |
| `docs/architecture/` | 框架、依赖、数据、服务、协议实现和部署选择 |

总 Spec 不重复 PRD 背景，不汇编全部 Feature 细节，也不选择框架、数据库、类、文件或部署拓扑。

## 落盘总 Spec

从 `assets/product-spec.template.md` 创建或更新 `docs/specs/product-spec.md`，状态先设为 `draft`。

### 1. 建立全局模型

根据 PRD 写清：

- 所有 Feature 共用的产品对象、对象身份、关系和职责；
- 跨页面或跨能力的状态机、生命周期、允许转换和确定终态；
- 不得被单个 Feature 改写的业务不变量、顺序、幂等与一致性语义；
- 共享交互、事件、能力探测、可观察证据和失败恢复合同；
- 产品级安全、权限、凭证、隐私、兼容、降级和产品语言边界；
- 只有组合多个 Feature 才能证明的总体验收门槛。

大型横切主题可以拆到 `docs/specs/shared/<topic>-spec.md`，但总 Spec 必须保留该主题的权威摘要、
PSC ID 和链接；不得让共享文件形成第二个冲突总规格。

按实际产品填写这些章节，不适用时说明原因；不为了模板补造对象、事件或恢复机制。延续 PRD 的来源、
假设和适用条件，引用既有需求即可，不复制背景材料。

### 2. 建立稳定 PSC 追踪

- 全局合同使用 `PSC-001` 起的三位稳定编号。
- 每条 PSC 在“全局合同索引”只定义一次，引用至少一个 REQ/NFR 和一个 PRD `AC-NNN`。
- 每个 REQ/NFR 与 PRD AC 至少由一条 PSC 承接。
- 在对象、状态、不变量、安全等详细章节再次引用对应 PSC ID，不能只有索引没有合同正文。
- 删除或替换合同时保留变更记录；不要回收旧编号给不同语义。

PSC 描述产品必须如何表现，不描述具体代码怎么实现。若发现新的产品范围、行为或验收，先回
`$product-prd` 更新并重新确认 PRD，不能在总 Spec 中静默新增需求。

### 3. 确认总合同

确认前核对：PSC 的适用范围是否确实跨 Feature；状态转换是否有明确触发、前置条件、结果和失败出口；
不同章节是否给同一对象或动作定义了冲突含义；产品级门槛能否观察到真实结果。以具体条目指出缺口，
不按 PSC 数量推定文档过重。索引中的每条 PSC 必须在对应行为章节有正文承接。

集中向用户呈报会影响多个 Feature 的对象语义、状态机、不变量、共享交互、安全恢复、兼容与总体门槛。
当前指令已经明确批准的语义无需要求特定口令。只有合同获确认、没有阻塞问题且无模板槽位时，才将
frontmatter 改为 `status: confirmed`。

开放问题沿用 PRD 的“待确认/处理中/已解决/已关闭”（也接受 open/closed）。关闭项写结论与依据，
非阻塞假设保留验证方式与时机；没有新产品决定时沿用已有授权，不重复确认。

### 4. 校验

从实际加载的 `SKILL.md` 定位 `<SKILL_DIR>`，运行：

```bash
python3 "<SKILL_DIR>/scripts/validate_product_spec.py" \
  "<项目根>" --require-confirmed
```

校验器检查 PRD 前置状态、章节、PSC 唯一性、REQ/NFR/PRD AC 覆盖、行为章节引用、索引必填内容、
开放问题与模板残留；它不把
结构通过冒充用户确认，也不判断产品方案是否优秀。

## 变更与下游规则

- 产品目标、范围、需求或验收变化：先更新并确认 PRD，再更新总 Spec、Feature Map 和受影响 Feature。
- 只改变跨 Feature 行为合同：更新并重新确认总 Spec，再更新 Map 与受影响 Feature Spec。
- 只改变单个 Feature 行为：更新该 Feature Spec；若触及共享不变量，必须上提总 Spec。
- 只改变实现方法：更新 Architecture/Plan/Tasks，不改 PRD 或总 Spec。
- 总 Spec confirmed 且校验通过后，使用 `$feature-spec-planning` 拆 Feature Map 和三件套。

## 完成标准

- `docs/specs/product-spec.md` 是唯一项目级总行为合同；
- PRD 的 REQ/NFR/AC 全部进入 PSC 追踪；
- 全局对象、状态、不变量、共享交互、安全恢复、兼容和总体验收完整；
- 总 Spec 不重复 Feature 细节、不承载技术选型或开发任务；
- 状态为 `confirmed`，且校验器通过。
