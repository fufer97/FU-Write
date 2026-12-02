# 技术依据与运行边界

## 已验证的接口合同

2026-09-28 在本机 `codex-cli 0.153.4` 核对官方文档及该二进制生成的 JSON Schema，并对当前项目真实历史做只读调用。读取接口不启动模型，也不向来源会话发送消息。

脚本连接 `codex app-server --stdio`，按 JSON-RPC 发送 `initialize`（`capabilities.experimentalApi: true`），再发送 `initialized` 通知。只允许以下请求：

| 方法 | 用途与关键字段 |
| --- | --- |
| `thread/list` | 按 `cwd`、`searchTerm`、`archived`、`cursor` 定位会话。`searchTerm` 是标题子串过滤；`useStateDbOnly: true` 避免扫描 JSONL 来修复索引 |
| `thread/read` | `includeTurns: false` 取得元信息；不恢复或订阅会话 |
| `thread/turns/list` | `itemsView: full`、`sortDirection: desc` 分页读持久化轮次；`nextCursor` 接续旧页 |
| `thread/items/list` | 通过 `threadId` 与 `turnId` 分页回查条目，返回 `turnId` 和 `item` |

分页接口属于实验能力。Schema 中 `ThreadReadParams.includeTurns` 已提示：分页会话不宜一次加载完整历史，应使用元信息读取和分页方法。官方网页不同段落的存储能力描述可能存在版本差异，以安装版本的 Schema 和实际调用为准；遇到不支持的方法就报告边界，不自动迁移历史或修改数据库。

可以重新核对 Schema，输出放临时目录，用后清理：

```bash
codex --version
codex app-server generate-json-schema --experimental --out /temporary/schema-directory
```

当前支持本机、当前环境 `CODEX_HOME` 对应的存储。未接入远程主机、其他账户或离线归档盘；不能把本机没找到等同于该会话从未存在。默认候选来源包含 CLI、IDE、App Server、exec 的主会话，不自动搜索子代理树。

## 输出语义

`read` 的用户/助手正文保留为可读原文，不通过另一份摘要代替。工作记录保留类型与成功/失败字段，较长细节明确截断，原文可通过 `show` 分段回查。附件只保留引用，不提取图像内容。内部推理、Hook 提示和未知内部项不导出。

引用键为 `thread_id / turn_id / item_id`。条目按服务器返回的顺序保留；旧记录缺失时间时不推造时间。来源当前状态、读取时点、覆盖范围与增量检查点分别标明，工作文件不构成新的历史事实来源。

`read --all` 遍历到无下一页，但“已经导出完整记录”不等于“模型已经阅读全部导出内容”；Skill 仍要按任务范围分段阅读。`search` 是字面检索，命中上限会明确标记不完整，不能据无命中断言某个语义从未出现。

增量用 `--after-turn` 从最新轮向后扫描，包含前次末轮再停止。这个重叠处理用于补齐当时仍在写入的轮次。锚点消失时失败退出；不会从最新一页重新开始却把结果声称为完整增量。

## 原生压缩为什么没有接入本版

官方已有两种相关能力，但它们不是会话历史的可读摘要导出接口：

1. **App Server `thread/compact/start`**：本机 Schema 的参数只有 `threadId`；请求立即返回 `{}`，通过 `contextCompaction` 的条目生命周期报告进度。它处理目标线程的上下文，不能当作只读查询。`contextCompaction` 公开条目只带 ID，不包含一份可以直接导出的交接正文。
2. **Responses API `/responses/compact`**：接收仍能放入模型上下文窗口的输入，返回规范的下一段上下文，其中包含不供人阅读的加密 compaction 项，也可能保留其他条目。官方要求将返回窗口完整用于后续 Responses 请求，不能抽出几句文字就称为同等压缩。它需要额外的 API 调用与相应认证。

按任务整理沟通时间线与决定证据，属于当前模型对历史资料的分析。本版不会把它冒充官方 compaction，也不保证任何压缩可无损保留全部原话。

后续若明确要求原生压缩，可以单独验证“临时 Fork → 在临时线程压缩 → 继续一轮生成交接结果 → 回查来源关键证据”的组合。官方有 `thread/fork(ephemeral: true)`；分页临时分支还涉及 `excludeTurns`。这只是接口组合方案，尚未进行端到端验证。接入前必须验证临时线程生命周期、模型支持、是否保留关键决定、引用回查及清理，并确认额外模型用量或 API 认证的授权。不得对来源 A 或当前窗口 B 自动调用压缩，不得手动修改 `state_*.sqlite` 或 rollout 文件来注入内容。

## 来源

- [官方 App Server：读取历史、分页、条目类型、Fork 与压缩](https://learn.chatgpt.com/docs/app-server)
- [官方 Compaction：返回窗口、加密项与输入限制](https://developers.openai.com/api/docs/guides/compaction)
- [官方 Skills：显式调用、描述匹配、脚本与发现机制](https://learn.chatgpt.com/docs/build-skills)
- 本机 `codex app-server generate-json-schema --experimental` 的 `ThreadReadParams`、`ThreadTurnsListParams`、`ThreadItemsListParams`、`ThreadCompactStartParams`、`ThreadForkParams`；不在技能中复制整份生成物。

## 验证入口

`python3 scripts/test_session_history.py` 使用合成记录验证决定撤回、执行失败、分页覆盖、原文定位、增量重叠和只读请求边界，不读取真实用户历史，也不调用模型。结构校验使用 skill-creator 的 `quick_validate.py`。真实会话联通性和技能发现结果在交付时单独核对。
