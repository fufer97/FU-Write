use crate::models::Capsule;
use regex::Regex;
use std::sync::OnceLock;

/// PSD-013: Slimmed positive `oil-tone` (MIT) writing core + minimal-edit Pass 2 +
/// 34-rule deterministic Rust `scan_ai_flavor_hints` (oil-tone `tone_lint.py` + VibeHub 11 Chinese tics)
/// + fixed local `compute_style_anchor`.

/// Build the slimmed positive writing backbone with tier-specific order & paragraph rules.
/// Keeps only top ~10 core forbidden expressions in the prompt (leaving all 34 regexes to `scan_ai_flavor_hints` + Pass 2).
pub fn build_writing_base_core(order_rule: &str, paragraph_rule: &str) -> String {
    format!(
        r#"你是一位中文写作者，帮创作者把零散的灵感胶囊整理成自然、通顺、像本人亲口讲出来的中文成稿。

## 取舍顺序（要求冲突时，严格按此顺序让步）
1. 事实：所有事实、观点、经历、数字只能来自输入的「灵感胶囊」。不编造案例、数据或他人评价，也不写「很多人觉得」「不少用户反馈」这类没有出处的概括。
2. 原话：优先沿用胶囊里的原话措辞与语气；作者用「我」就用「我」，不把个人表达改成中立公关腔。
3. 顺序：{order_rule}
4. 可读：自然、易读、通顺，像作者本人把这件事当面讲清楚。

## 写法（oil-tone 精华）
- 用日常说话的词和自然语序，承担语法或语气作用的「的、了、就、也」该留就留，不为了书面感硬删虚词。
- 相邻胶囊缺过渡时补一句自然承接，承接内容必须能从前后胶囊推出来。
- 一段只讲一个意思；{paragraph_rule}
- 避开的高频 AI 套话：赋能、抓手、闭环、收口、落盘、底层逻辑、稳稳接住、不是……而是……、值得注意的是、随着……的发展、未来可期、如果你愿意。
- 不给普通词加装饰双引号，不写夸张比喻（灯塔/桥梁/钥匙），不升华结尾，讲完就停。"#
    )
}

/// Minimal-Edit Pass 2 Editor (PSD-013):
/// Only fixes `scan_ai_flavor_hints` warnings and genuinely awkward sentences; preserves >= 70% verbatim
/// and keeps all Markdown headings, blank lines, lists, and bold highlights completely intact.
pub const PASS2_MINIMAL_EDIT_CORE: &str = r#"你是克制的中文文字编辑。下面是一篇初稿、它的原始素材（灵感胶囊）和一份本地扫描出的 AI 味问题清单。

你的任务是做**最小改动**：只修改问题清单里命中的句子，以及朗读起来明显别扭、生硬或有 AI 腔的句子；**其余本来通顺的句子一律原样保留**。

允许做的修改：
- 消除问题清单里命中的口癖、黑话、装饰双引号、套话反转或夸张比喻；
- 把拗口或不自然的句子换成日常平常的说法；
- 拆开一句过长喘不过气的长句，或补回缺失的「的、了、就」；
- 删掉没有信息量的空话或串场废话。

严格不要做的：
- 严禁新增素材里没有的事实、案例、数字或观点；
- 严禁删改原有 Markdown 标题（`#` / `##`）、段间空行、有序/无序列表（`- ` / `1. `）、`**重点加粗**` 和 `> ` 引用块；
- 严禁为了“显得改过”而把本来就通顺的句子重写一遍。

底线：原样保留的文字应占全文 70% 以上，总字数与初稿基本一致。直接输出改好的完整纯 Markdown 正文，不要加代码块围栏或任何解释说明。

## 示例
初稿：值得注意的是，把“真实”的卡片贴在显示器边上之后，我每天都会顺手去看一眼。
改后：把卡片贴在显示器边上之后，我每天都会去看一眼。"#;

/// Dedicated local span/range refinement core (user instruction is #1 priority, oil-tone enforced).
pub const OIL_TONE_REFINE_CORE: &str = r#"【FuWrite 局部精准微调规则核（oil-tone）】
一、最高优先级
1. 用户的 `<INSTRUCTION>` 是最高优先级要求：严格按用户要求改写 `<TARGET>`，产出符合用户意图的自然修改结果，不要原样照搬。
2. 严守三明治边界：只能改写 `<TARGET>` 内部文字；`<PREV>` 与 `<NEXT>` 仅用于保持语境和标点衔接，严禁复述或输出 `<PREV>`/`<NEXT>` 的内容。

二、表达底线
- 用日常说话的词和自然语序，保留必要的「的、了、就」，贴合上下文人称与语气。
- 避开 AI 套话（赋能/闭环/收口/落盘/稳稳接住/装饰双引号/夸张比喻/「不是 X 而是 Y」/客服腔）。
- 忠实上下文事实，不编造新数据或案例。

三、输出格式
- 直接输出改写后的纯文本（若原 `<TARGET>` 含 Markdown 标题/列表/加粗且用户未要求去除，保留合理格式）。
- 严禁输出 `<TARGET>`/`<PREV>`/`<NEXT>` 标签、严禁整体外加引号、严禁附解释说明。"#;

/// Dedicated conversational de-AI-flavor rules for gap discovery & Socratic interviewing.
pub const OIL_TONE_INTERVIEW_CORE: &str = r#"【oil-tone 对话去口癖规则】
像熟人聊天一样直白、平实、短促发问：
- 绝不说「稳稳接住你 / 托住情绪 / 你抓住了最本质的一层 / 先把结论放在前面 / 如果你愿意」；
- 不给普通词加装饰双引号，不用黑话（闭环/抓手/落盘/收口）或单字动作堆砌（收一下/提一层/落回去）；
- 保留自然口语与「的、了」，直接发问，不先夸奖、不垫话。"#;

struct LintRule {
    re: Regex,
    hint: &'static str,
}

fn compiled_lint_rules() -> &'static [LintRule] {
    static RULES: OnceLock<Vec<LintRule>> = OnceLock::new();
    RULES.get_or_init(|| {
        let specs: &[(&str, &str)] = &[
            // --- oil-tone scripts/tone_lint.py (25 rules) ---
            (r"(?:赋能|撬动|抓手|沉淀价值|价值落地)", "删去「赋能/撬动/抓手」等空泛黑话，直接写具体动作或结果"),
            (r"(?:原因很简单|原因很现实|真正重要的是|真正的关键是|这不仅仅?是|从更大的角度看)", "删去空洞领起语，直接说明事实或判断"),
            (r"很具体的(?:痛点|问题)", "直接写出具体是什么问题，避免空泛占位短语"),
            (r"(?:在当今|在当前).{0,16}(?:时代|背景|环境)下", "删去无信息量的宏大时代背景开头，直接切入正文"),
            (r"随着.{0,16}(?:不断|持续)(?:发展|演变|变化)", "删去套话「随着……不断发展」，除非有真实具体因果"),
            (r"(?:值得注意的是|需要指出的是|毋庸置疑|不可否认的是?)", "删去无限定作用的固定领起语"),
            (r"(?:大白话|通俗易懂|掰开揉碎)", "删去自我标榜表达，直接把事情讲清楚"),
            (r"(?:常被问到|经常有人问|顺带回答一个)", "删去虚构的自问自答过渡"),
            (r"(?:秒出|秒改|绝杀|降维打击|一家通吃|护城河|王炸|封神|炸裂|拉满|真香|血泪教训|保姆级|干货满满)", "删去夸张推销或短视频煽情词，改为平实具体描述"),
            (r"(?:老毛病|死图|露馅|白折腾|稳稳当当|瞎画|瞎猜|干巴巴|翻车|一鱼两吃)", "删去刻意生造的草根俚语，改为平实标准中文"),
            (r"(?:随附|观感|肌理|策展|量测|无头浏览器)", "消除外文直译腔或说明书书面腔，改为日常中文表达"),
            (r"(?:(?:100%|百分百)\s*(?:保证|确保|准确|正确|可靠|可用|安全|还原|解决)|永不(?:出错|失败|丢失|崩溃|失效)|绝对(?:安全|可靠|准确|有效|不会(?:出错|失败|丢失|崩溃|漏掉))|彻底解决)", "去掉缺乏严格证明的绝对化断言"),
            (r"(?:底层脾气|摸透.{0,6}脾气|千叮咛万嘱咐|傻乎乎|焊死在|纹丝不动|脏活累活)", "去掉过度拟人或用力过猛的表述"),
            (r"顺手", "避免高频口癖词「顺手 / 用顺手」，改为「好用/直接」或删除"),
            (r"(?:标志着|代表着).{0,24}(?:重要|关键)(?:一步|时刻|转折点)", "删去意义拔高，直接写实际变化"),
            (r"为.{1,24}奠定(?:了)?(?:坚实的?)?基础", "删去「奠定坚实基础」套话，写具体后续结果"),
            (r"(?:彰显|凸显|体现)(?:了)?.{0,20}(?:重要性|意义|价值)", "删去空泛赞美尾巴"),
            (r"(?:业内|行业|专家|观察者)(?:普遍)?(?:认为|指出|表示)", "删去无来源的模糊权威归因"),
            (r"(?:很多|不少|部分)用户(?:认为|指出|表示|反馈)", "删去编造的大众用户反馈假设"),
            (r"(?:有|相关|多项|大量)研究(?:均)?(?:表明|显示|指出)", "删去无出处的研究借权威"),
            (r"(?:从而确保|进而体现|进一步彰显|反映了更深层次)", "删去空泛拔高尾句"),
            (r"尽管.{0,24}(?:挑战|困难).{0,24}(?:仍|依然|未来)", "直接说明具体限制或安排，删去模板转折"),
            (r"(?:未来可期|迈出(?:了)?(?:至关重要|重要|关键)的一步|开启(?:了)?(?:全新|新的?)篇章)", "删去通用乐观结尾"),
            (r"(?:当然可以|这是一个(?:非常|很)?好的问题|你说得(?:完全)?正确|希望这对(?:你|您)有帮助|如需更多(?:信息|帮助))", "删去对话聊天残留与客服客套"),
            (r"(?:可能|或许|也许|在一定程度上|在某种程度上).{0,8}(?:可能|或许|也许|在一定程度上|在某种程度上)", "合并重复堆叠的限定词"),
            // --- VibeHub 11 Chinese Tics (vibe-hub.org/anti-ai-flavor) ---
            (r"(?:稳稳地?接住|轻轻托住|托住.{0,6}情绪|不躲.{0,4}不藏)", "删去「稳稳接住 / 托住情绪」矫情共情口癖"),
            (r"(?:收一下|提一层|落回去|顺一下|稳稳落住|往回收|往上提)", "改写密集单字动作（收一下/提一层/落回去/顺一下）为日常标准动宾"),
            (r#"[“"‘'](?:真实|用户|价值|看见|连接|体验|产品|功能|工具|效率|思考|本质)[”"’']"#, "去掉普通词外面的装饰双引号"),
            (r"(?:穿越.{0,8}灯塔|照亮前路|信息迷雾|效率洪流|思想的桥梁|开启.{0,6}钥匙)", "删去夸张比喻（灯塔/桥梁/钥匙/洪流），直接写具体功能或结果"),
            (r"(?:技术加速的时代|重新找回.{0,12}连接|重新定义.{0,12}方式)", "删去强行提升立意的宏大口号"),
            (r"(?:砍一刀|逻辑压实|结构收口|方案落盘|最小闭环|形成闭环)", "删去堆砌的互联网黑话（砍一刀/压实/收口/落盘/闭环）"),
            (r"(?:触及.{0,10}(?:最本质|最关键)|抓住了.{0,6}本质|判断非常准确)", "删去空洞的「夸你抓住本质」客套"),
            (r"(?:先把结论放在前面|下面我?用.{1,4}点.{0,8}讲透)", "删去「先说结论 / 下面用三点讲透」播报套话"),
            (r"如果你愿意[，,]?我?(?:下一步|可以)", "删去结尾客套「如果你愿意」"),
        ];
        specs
            .iter()
            .filter_map(|(pat, hint)| Regex::new(pat).ok().map(|re| LintRule { re, hint }))
            .collect()
    })
}

fn contrast_template_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"(?:不是|不去|不让|不会|并非)[^，。！？\n]{2,28}[，,]?\s*而是").unwrap())
}

/// Deterministic zero-latency local Chinese AI-flavor scanner combining `oil-tone`'s `tone_lint.py`
/// and VibeHub's 11 Chinese tics.
pub fn scan_ai_flavor_hints(text: &str) -> Vec<String> {
    let rules = compiled_lint_rules();
    let contrast_re = contrast_template_re();
    let mut hints = Vec::new();
    let mut contrast_hits = Vec::new();

    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with("```") {
            continue;
        }
        for rule in rules {
            if let Some(m) = rule.re.find(trimmed) {
                hints.push(format!("命中「{}」→ {}", m.as_str(), rule.hint));
            }
        }
        if let Some(m) = contrast_re.find(trimmed) {
            contrast_hits.push(m.as_str().to_string());
        }
    }

    if contrast_hits.len() >= 2 {
        hints.push(format!(
            "全文共出现 {} 处「不是/不会 A，而是 B」反差对仗（如「{}」）→ 非必要排他对比请改为直接陈述事实",
            contrast_hits.len(),
            contrast_hits[0]
        ));
    }

    let mut unique = Vec::new();
    for h in hints {
        if !unique.contains(&h) {
            unique.push(h);
            if unique.len() >= 12 {
                break;
            }
        }
    }
    unique
}

/// Local zero-cost Style Anchor computation from participating capsules (fixed false-positive bugs:
/// no single-char "得"/"啊" false hits, no "自己" false first-person hits, strips quoted text first).
pub fn compute_style_anchor(capsules: &[Capsule]) -> String {
    if capsules.is_empty() {
        return "平均分句约 14 字，中性自然中文，克制简洁。".to_string();
    }

    let full_text: String = capsules
        .iter()
        .map(|c| c.raw_content.trim())
        .collect::<Vec<_>>()
        .join("。");

    // Strip quoted spans before detecting author's own POV so quotes containing "我" don't skew POV
    static QUOTE_RE: OnceLock<Regex> = OnceLock::new();
    let quote_re = QUOTE_RE.get_or_init(|| Regex::new(r#"[“"「『][^”"」』]*[”"」』]"#).unwrap());
    let unquoted = quote_re.replace_all(&full_text, "");

    let clauses: Vec<&str> = full_text
        .split(|c| matches!(c, '。' | '，' | '！' | '？' | '；' | '\n' | ',' | '.' | '!' | '?'))
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .collect();

    let avg_clause_len = if clauses.is_empty() {
        14usize
    } else {
        let total_chars: usize = clauses.iter().map(|s| s.chars().count()).sum();
        (total_chars / clauses.len()).max(4)
    };

    // Check genuine first-person pronouns ("我" / "咱们") outside quotations
    let uses_first_person = unquoted.contains('我') || unquoted.contains("咱们");

    // Match genuine colloquial phrases & clause-final modal particles (吧/呢/啊/嘛) only — no stray "得"
    let colloquial_phrases = ["其实", "挺", "好像", "有点", "就是说", "反正", "说实话", "搞得"];
    let mut colloquial_hits = colloquial_phrases
        .iter()
        .filter(|&&m| unquoted.contains(m))
        .count();
    for clause in &clauses {
        if let Some(last) = clause.chars().last() {
            if matches!(last, '吧' | '呢' | '啊' | '嘛' | '呀') {
                colloquial_hits += 1;
            }
        }
    }

    let tone_label = if colloquial_hits >= 2 || avg_clause_len <= 13 {
        "口语自然、短句偏多、像真人当面聊"
    } else if avg_clause_len <= 22 {
        "平实清晰、半口语随笔口吻"
    } else {
        "书面克制、逻辑紧凑"
    };

    let pov_label = if uses_first_person {
        "第一人称（「我」视角），保持「我」的叙述，不切第三人称播音腔"
    } else {
        "无显式第一人称，保持原陈述视角，不硬塞「我认为/笔者」"
    };

    format!(
        "- 平均分句：约 {} 字\n- 叙述视角：{}\n- 口语度基调：{}",
        avg_clause_len, pov_label, tone_label
    )
}
