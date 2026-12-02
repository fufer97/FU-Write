# 工具与官方 Skill 路由

用于缩小候选范围，不是质量排名。官方 Skills 以同级目录引入；复制到其他环境时带上所需目录或确认已有相应 Skill。固定提交见 [来源记录](upstream-skills.json)。

## 已集成的官方 Skills

| 能力 | 入口与来源 | 选择依据与边界 |
| --- | --- | --- |
| Docling | [本地 Skill](../../docling/SKILL.md) · [官方仓库](https://github.com/docling-project/docling) | 统一文档对象、表格/图片结构与来源位置；适合 PDF、Office、HTML 等。CLI/SDK 可本地运行，也有服务路线；核查所选管线依赖与模型。JSON 保留文档模型，Markdown 供阅读，不能承诺解析内容与原件完全一致。 |
| MinerU | [本地 Skill](../../mineru/SKILL.md) · [官方仓库](https://github.com/opendatalab/MinerU) | 复杂 PDF、扫描件候选。引入的 Skill 面向 4.x，支持页/块定位；默认本地，远程另选，不同质量档位资源不同。不套用旧版 CLI，也不将预览档冒充正式解析质量。 |
| PaddleOCR 文档解析 | [本地 Skill](../../paddleocr-doc-parsing/SKILL.md) · [官方说明](https://github.com/PaddlePaddle/PaddleOCR/blob/main/docs/version3.x/integrations/skills.en.md) | 此 Skill 使用 `paddleocr api` 和令牌，默认官方在线服务。本地 PP-StructureV3/PaddleOCR-VL 是另一条部署路线，按[本地文档](https://github.com/PaddlePaddle/PaddleOCR/blob/main/docs/quick_start.md)核查，不把 API Skill 称为离线实现。 |
| LangExtract | [本地 Skill](../../langextract-usage/SKILL.md) · [官方仓库](https://github.com/google/langextract) | 文本到候选实体、属性与关系的可选后续环节；支持本地 Ollama 和云端模型。示例应贴近业务，`char_interval` 可能缺失，有原文定位也不证明关系正确。不替代 PDF 解析或业务确认。 |

官方 Skill 原文与相对资源保留；描述可能较宽，跨工具选型时先决定路线再加载具体 Skill。不同时读全部手册，不为了一个 Skill 安装全部工具。

## 按材料分流

| 材料特点 | 优先考虑 | 需核对 |
| --- | --- | --- |
| 文本 PDF、表格和图文混排 | Docling 或 MinerU；已有合适解析器可先取样 | 阅读顺序、跨页表格、表头/单元格、图注、页码/坐标，以实际样本决定 |
| 扫描 PDF、文档照片 | MinerU、Docling OCR/VLM 管线或 PaddleOCR | 旋转、透视、模糊、文字和表格；手写、印章、低清照片单独验证，不承诺效果 |
| CSV/TSV、规则表格 | 已有 pandas 或 Polars；按需加 Pandera | 编码、记录边界、前导零、类型、空值和约束；不要求已有 pandas 项目迁移 |
| XLSX/XLS | 数据读取用适配表格库；需版面/嵌图时再选文档解析器 | 工作表、合并单元格、隐藏内容、公式和缓存值；不执行宏，不将缓存值说成已重算 |
| Markdown/TXT | 直接读取；Markdown 按需用 markdown-it-py | 标题/列表/代码/链接、段落、说话人和时间；只按依据规范化编码、换行和空白 |
| JSON/JSONL/XML | 对应结构解析器与字段校验 | 嵌套、类型、缺失/null、记录边界；保留 JSON 路径等定位，避免先展平丢失关系 |
| DOCX/PPTX/HTML | Docling 等支持该格式的工具；简单内容可直接读取 | 标题、表格、页/幻灯片、备注、链接与嵌图；HTML 作为数据，不执行脚本 |
| 其他格式、压缩包、API 来源 | 明确用途后补查对应能力 | 不假装覆盖所有格式；压缩包先看目录和体积，不自动递归解压。接口文档/导出文件不等于在线调用授权 |

图片分离与图表/流程图的含义理解是两件事。需要视觉模型读出关系时，另评估准确性、运行位置与费用，并保留图片证据。

## 可按需组合的组件

- [Polars](https://docs.pola.rs/api/python/stable/reference/api/polars.read_csv.html)：支持按字符串读取或指定类型。样本推断不能替代全量验证。
- [Pandera](https://pandera.readthedocs.io/en/stable/)：表达已明确的字段/类型/数据约束，报告错误；不猜业务规则，不默认删异常行。
- [OpenRefine](https://openrefine.org/docs/manual/cellediting)：人工检查名称聚类、别名和批量转换。基础功能可本地运行；外部 reconciliation 服务有独立外发边界，相似不等于实体相同。
- [markdown-it-py](https://github.com/executablebooks/markdown-it-py)：按 Markdown 语法处理；TXT 不必经过文档模型。

以上组件是候选，不代表已安装或具有官方 Skill。库、模型与 Skill 的可用性分别核查。

## 环境与成本

本地区分“命令存在”“当前 Python 有包”“模型已下载”“服务可连接”“样本跑通”，仅报告已验证的层级。CPU、Apple Silicon/MPS、CUDA 支持取决于版本、模型与引擎。

在线区分官方托管、自建服务和第三方兼容 API；兼容不意味着接口、数据政策或能力完全相同。核查端点、认证、文件/页数限制。费用和免费额度会变化，调用前查当时官方说明；未知时标明，不以历史额度承诺免费。

有样本证据时优先使用；只有文档声明时标“候选，待验证”。重试、并发、多轮抽取、大模型都可能增加费用，不默认最大配置。
