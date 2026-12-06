import type {
  BootstrapPayload,
  Capsule,
  Link,
  RelWord,
  SplitDraftItem,
  StyleTier,
  TextSpan,
} from '@fuwrite/types/domain';
import { computeGraphFingerprint } from '@fuwrite/utils/graph';

export const DEMO_MAIN_TOPIC_ID = 'TP-001';
export const DEMO_SECOND_TOPIC_ID = 'TP-002';

export const DEMO_CARD_1_ID = 'CP-101';
export const DEMO_CARD_2_TEXT =
  '落实到生产代码，Agent = Model + Harness。Harness 负责上下文、工具、约束、验证与纠正，才是模型之外真正的竞争力。';

export const DEMO_AUTO_CARDS: Array<{
  raw_content: string;
  tag_names: string[];
  pos_x: number;
  pos_y: number;
}> = [
  {
    raw_content:
      '两套客服应用用了同一个模型，都答复“已经退款”。第一套只保存了这句话，第二套却能调出支付回执——模型生成一句话和系统改变状态，必须分别核实。',
    tag_names: ['Harness工程', '案例'],
    pos_x: 84,
    pos_y: 332,
  },
  {
    raw_content:
      'LangChain 在 Terminal Bench 2.0 固定使用同一模型，仅靠打磨 Harness 自检与纠错机制，得分就从 52.8% 提到 66.5%，排名冲进前五。',
    tag_names: ['数据', '案例'],
    pos_x: 424,
    pos_y: 332,
  },
];

export const DEMO_AI_FLAVOR_BRIDGE_SPAN_ID = 'SP-AI-FLAVOR-TARGET';

const NOW = '2026-12-02T10:30:00.000Z';

const BUILTIN_REL_WORDS: RelWord[] = [
  { word_id: 'RW-01', label: '进一步', sort_order: 1, is_builtin: true },
  { word_id: 'RW-02', label: '举个例子', sort_order: 2, is_builtin: true },
  { word_id: 'RW-03', label: '数据佐证', sort_order: 3, is_builtin: true },
  { word_id: 'RW-04', label: '但是', sort_order: 4, is_builtin: true },
  { word_id: 'RW-05', label: '导致了', sort_order: 5, is_builtin: true },
  { word_id: 'RW-06', label: '因此', sort_order: 6, is_builtin: true },
  { word_id: 'RW-07', label: '对比来看', sort_order: 7, is_builtin: true },
  { word_id: 'RW-08', label: '补充说明', sort_order: 8, is_builtin: true },
];

export const LONG_CAPSULE_SPLIT_DRAFTS: SplitDraftItem[] = [
  {
    id: 'DRAFT-1',
    suggested_text: '现代 Agent = LLM + 上下文 + 工具：LLM 是大脑，负责理解任务、规划步骤和选择行动。',
    suggested_tags: [],
  },
  {
    id: 'DRAFT-2',
    suggested_text: '上下文是 Agent 的当前决策视野，容纳指令、环境观测、用户记忆与任务进展。',
    suggested_tags: [],
  },
  {
    id: 'DRAFT-3',
    suggested_text: '工具是 Agent 的感官和手脚，负责读信息或执行动作，把模型和真实环境连成观测—行动闭环。',
    suggested_tags: [],
  },
];

export function createInitialBookBootstrap(): BootstrapPayload {
  const cp201: Capsule = {
    capsule_id: 'CP-201',
    topic_id: DEMO_SECOND_TOPIC_ID,
    raw_content: '上下文不是越长越好，真正影响决策质量的是这一轮放进窗口里的有效信噪比。',
    char_count: 37,
    tag_ids: ['TG-02'],
    source_type: 'CANVAS',
    origin_capsule_id: null,
    pos_x: 100,
    pos_y: 120,
    is_folded_origin: false,
    status: 'ACTIVE',
    created_at: NOW,
    updated_at: NOW,
    version: 1,
  };
  const cp202: Capsule = {
    capsule_id: 'CP-202',
    topic_id: DEMO_SECOND_TOPIC_ID,
    raw_content: '把稳定的系统提示词和工具定义固定在前缀，动态观测追加在尾部，能大幅提高 KV Cache 命中率。',
    char_count: 46,
    tag_ids: ['TG-02', 'TG-05'],
    source_type: 'CANVAS',
    origin_capsule_id: null,
    pos_x: 440,
    pos_y: 120,
    is_folded_origin: false,
    status: 'ACTIVE',
    created_at: NOW,
    updated_at: NOW,
    version: 1,
  };
  const lk201: Link = {
    link_id: 'LK-201',
    topic_id: DEMO_SECOND_TOPIC_ID,
    source_capsule_id: 'CP-201',
    target_capsule_id: 'CP-202',
    relation_label: '进一步',
    is_custom_word: false,
    origin_type: 'MANUAL',
    confirm_status: 'CONFIRMED',
    ai_batch_id: null,
    created_at: NOW,
    updated_at: NOW,
  };

  const secSpans: TextSpan[] = [
    {
      span_id: 'SP-201',
      seq_no: 1,
      content: '上下文不是越长越好，真正影响决策质量的是这一轮放进窗口里的有效信噪比。',
      origin_type: 'USER_RAW',
      source_capsule_id: 'CP-201',
    },
    {
      span_id: 'SP-202',
      seq_no: 2,
      content: '落到具体工程实现上，',
      origin_type: 'AI_BRIDGE',
      source_capsule_id: null,
    },
    {
      span_id: 'SP-203',
      seq_no: 3,
      content: '把稳定的系统提示词和工具定义固定在前缀，动态观测追加在尾部，能大幅提高 KV Cache 命中率。',
      origin_type: 'USER_RAW',
      source_capsule_id: 'CP-202',
    },
  ];
  const secMd = secSpans.map((s) => s.content).join('');
  const secFp = computeGraphFingerprint([cp201, cp202], [lk201]);

  return {
    topics: [
      {
        topic_id: 'TP-INBOX',
        title: '自由暂存区',
        is_inbox: true,
        status: 'SYSTEM_PINNED',
        sort_order: 0,
        archived_at: null,
        created_at: NOW,
        updated_at: NOW,
        version: 1,
      },
      {
        topic_id: DEMO_MAIN_TOPIC_ID,
        title: '现代 Agent 与 Harness 工程',
        is_inbox: false,
        status: 'ACTIVE',
        sort_order: 1,
        archived_at: null,
        created_at: NOW,
        updated_at: NOW,
        version: 1,
      },
      {
        topic_id: DEMO_SECOND_TOPIC_ID,
        title: '上下文工程速记',
        is_inbox: false,
        status: 'ACTIVE',
        sort_order: 2,
        archived_at: null,
        created_at: NOW,
        updated_at: NOW,
        version: 1,
      },
    ],
    tags: [
      { tag_id: 'TG-01', name: 'Agent基础', created_at: NOW },
      { tag_id: 'TG-02', name: '上下文工程', created_at: NOW },
      { tag_id: 'TG-03', name: 'Harness工程', created_at: NOW },
      { tag_id: 'TG-04', name: '案例', created_at: NOW },
      { tag_id: 'TG-05', name: '工具', created_at: NOW },
      { tag_id: 'TG-06', name: '数据', created_at: NOW },
      { tag_id: 'TG-07', name: '用户记忆', created_at: NOW },
    ],
    capsules: [
      // Inbox capsules for free exploration later
      {
        capsule_id: 'CP-INBOX-01',
        topic_id: 'TP-INBOX',
        raw_content:
          '工具接口设计可以借鉴 SIM 卡的缺角防呆（Poka-yoke）：用枚举限制操作类型、参数配例子、敏感动作默认关闭并走明确审批。',
        char_count: 61,
        tag_ids: ['TG-03', 'TG-05'],
        source_type: 'MENUBAR',
        origin_capsule_id: null,
        pos_x: 72,
        pos_y: 84,
        is_folded_origin: false,
        status: 'ACTIVE',
        created_at: NOW,
        updated_at: NOW,
        version: 1,
      },
      {
        capsule_id: 'CP-INBOX-02',
        topic_id: 'TP-INBOX',
        raw_content:
          '用户说“下周我在国外，银行文件请发邮件”，这是有期限的行程条件；若只存成“用户不喜欢纸信”，行程结束后就会用错范围。',
        char_count: 58,
        tag_ids: ['TG-07', 'TG-02'],
        source_type: 'MENUBAR',
        origin_capsule_id: null,
        pos_x: 400,
        pos_y: 84,
        is_folded_origin: false,
        status: 'ACTIVE',
        created_at: NOW,
        updated_at: NOW,
        version: 1,
      },

      // Main topic TP-001 starts with EXACTLY 1 pre-seeded card for Step 1 -> Step 2!
      {
        capsule_id: DEMO_CARD_1_ID,
        topic_id: DEMO_MAIN_TOPIC_ID,
        raw_content:
          '现代 Agent 可以用一个公式概括：Agent = LLM + 上下文 + 工具。LLM 负责理解与决策，上下文是当前视野，工具则是连接真实世界的感官和手脚。',
        char_count: 72,
        tag_ids: ['TG-01', 'TG-02'],
        source_type: 'CANVAS',
        origin_capsule_id: null,
        pos_x: 84,
        pos_y: 112,
        is_folded_origin: false,
        status: 'ACTIVE',
        created_at: NOW,
        updated_at: NOW,
        version: 1,
      },

      // Second topic TP-002 capsules
      cp201,
      cp202,
    ],
    links: [lk201],
    gap_marks: [],
    interviews: [],
    article_docs: [
      {
        doc_id: 'DOC-TP-002',
        topic_id: DEMO_SECOND_TOPIC_ID,
        doc_status: 'READY',
        active_style: 'LIGHT_SMOOTH',
        view_mode: 'PREVIEW',
        highlight_enabled: true,
        graph_fingerprint: secFp,
        is_user_refined: false,
        spans: secSpans,
        plain_markdown: secMd,
        user_origin_ratio: 0.89,
        version: 1,
        updated_at: NOW,
      },
    ],
    style_caches: [
      {
        cache_id: 'CACHE-TP-002-LIGHT',
        topic_id: DEMO_SECOND_TOPIC_ID,
        graph_fingerprint: secFp,
        style_tier: 'LIGHT_SMOOTH',
        spans: secSpans,
        plain_markdown: secMd,
        user_origin_ratio: 0.89,
        is_user_refined: false,
        hit_count: 1,
        cached_at: NOW,
      },
    ],
    article_versions: [],
    trash_items: [],
    llm_profiles: [
      {
        profile_id: 'LP-DEMO-01',
        preset_key: 'deepseek',
        provider_name: '网页预览模拟引擎（离线无 Key）',
        base_url: 'https://demo.fuwrite.local/v1',
        model_name: 'fuwrite-offline-preview',
        keychain_ref: 'demo.offline',
        api_key_masked: 'OFFLINE••••DEMO',
        conn_status: 'CONNECTED',
        is_active: true,
        sort_order: 1,
        last_tested_at: NOW,
        last_latency_ms: 18,
        version: 1,
      },
    ],
    rel_words: BUILTIN_REL_WORDS,
    app_pref: {
      pref_id: 'default',
      theme_mode: 'light',
      sound_enabled: true,
      trash_retention_days: 30,
      api_timeout_sec: 30,
      data_dir_path: '浏览器内存沙盒',
      auto_fit_canvas: true,
      auto_expand_article: false,
      onboarding_completed: false,
    },
    layout_snaps: [],
    auto_purged_count: 0,
  };
}

/**
 * Synthesize high-quality dual-color attributed spans from the active capsules in topological order.
 */
export function synthesizeBookArticleSpans(
  topicTitle: string,
  orderedCapsules: Capsule[],
  tier: StyleTier,
  links: Link[]
): { spans: TextSpan[]; plainMarkdown: string; ratio: number } {
  const spans: TextSpan[] = [];
  let seq = 1;
  const pushSpan = (
    content: string,
    origin_type: TextSpan['origin_type'],
    source_capsule_id: string | null = null,
    explicitId?: string
  ) => {
    if (!content) return;
    spans.push({
      span_id: explicitId ?? `SP-${tier}-${seq}`,
      seq_no: seq++,
      content,
      origin_type,
      source_capsule_id,
    });
  };

  const relBetween = (fromId: string, toId: string): string => {
    const found = links.find(
      (l) =>
        l.confirm_status !== 'DISCONNECTED' &&
        l.source_capsule_id === fromId &&
        l.target_capsule_id === toId
    );
    return found?.relation_label?.trim() ?? '';
  };

  if (tier === 'CONCAT_ONLY') {
    orderedCapsules.forEach((cap, idx) => {
      if (idx > 0) {
        const prev = orderedCapsules[idx - 1];
        const rel = relBetween(prev.capsule_id, cap.capsule_id);
        const bridge =
          rel === '但是'
            ? '\n\n不过换个角度看，'
            : rel === '举个例子'
              ? '\n\n看个具体例子：'
              : rel === '数据佐证'
                ? '\n\n实测数据也很能说明问题：'
                : rel === '进一步'
                  ? '\n\n再往前推一步，'
                  : '\n\n';
        pushSpan(bridge, 'AI_BRIDGE');
      }
      pushSpan(cap.raw_content, 'USER_RAW', cap.capsule_id);
    });
  } else if (tier === 'LIGHT_SMOOTH') {
    pushSpan(`## ${topicTitle}\n\n`, 'AI_BRIDGE');
    orderedCapsules.forEach((cap, idx) => {
      if (idx === 0) {
        pushSpan('聊 AI Agent 时，最容易只盯着模型参数看，其实拆开结构会清楚得多。', 'AI_BRIDGE');
        pushSpan(cap.raw_content, 'USER_RAW', cap.capsule_id);
        return;
      }
      const prev = orderedCapsules[idx - 1];
      const rel = relBetween(prev.capsule_id, cap.capsule_id);
      if (cap.raw_content.includes('Harness')) {
        pushSpan('\n\n把视角从概念切到真实线上系统，分工立刻就明确了：', 'AI_BRIDGE');
      } else if (cap.raw_content.includes('退款')) {
        pushSpan('\n\n为什么这件事不能只靠模型自觉？看一个很实在的场景：', 'AI_BRIDGE');
      } else if (cap.raw_content.includes('Terminal Bench')) {
        pushSpan('\n\n当候选模型都已经够强时，工程手艺往往直接决定上限。', 'AI_BRIDGE');
      } else if (rel) {
        pushSpan(`\n\n${rel}，`, 'AI_BRIDGE');
      } else {
        pushSpan('\n\n', 'AI_BRIDGE');
      }
      pushSpan(cap.raw_content, 'USER_RAW', cap.capsule_id);
    });

    pushSpan('\n\n', 'AI_BRIDGE');
    pushSpan(
      '说到底，跑通一次演示靠提示词就够了，真正让 Agent 稳定交付的，是模型之外那一层扎实的工程护栏。',
      'AI_BRIDGE',
      null,
      DEMO_AI_FLAVOR_BRIDGE_SPAN_ID
    );
    pushSpan('\n\n> 素材参考：《深入理解 AI Agent》（bojieli/ai-agent-book）第 1 章。', 'AI_BRIDGE');
  } else {
    pushSpan(`# ${topicTitle}\n\n`, 'AI_BRIDGE');
    pushSpan('### 一、拆开现代 Agent 的底层结构\n\n', 'AI_BRIDGE');
    orderedCapsules.forEach((cap, idx) => {
      if (idx === 1) {
        pushSpan('\n\n### 二、从演示到生产：Harness 工程才是分水岭\n\n', 'AI_BRIDGE');
      } else if (idx === 2) {
        pushSpan('\n\n### 三、真实场景与基准数据的验证\n\n', 'AI_BRIDGE');
      } else if (idx > 0) {
        pushSpan('\n\n', 'AI_BRIDGE');
      }
      pushSpan(cap.raw_content, 'USER_RAW', cap.capsule_id);
    });
    pushSpan('\n\n', 'AI_BRIDGE');
    pushSpan(
      '当模型本身越来越接近，围绕上下文、工具、约束与验证打磨出来的 Harness，才决定了一款 Agent 产品能否在真实世界里长期站住脚。',
      'AI_BRIDGE',
      null,
      DEMO_AI_FLAVOR_BRIDGE_SPAN_ID
    );
    pushSpan('\n\n> 素材参考：《深入理解 AI Agent》（bojieli/ai-agent-book）第 1 章。', 'AI_BRIDGE');
  }

  const plainMarkdown = spans.map((s) => s.content).join('');
  const totalLen = Math.max(1, plainMarkdown.replace(/\s+/g, '').length);
  const userLen = spans
    .filter((s) => s.origin_type === 'USER_RAW' || s.origin_type === 'USER_EDITED')
    .reduce((acc, s) => acc + s.content.replace(/\s+/g, '').length, 0);
  const ratio = Number(Math.min(1, Math.max(0, userLen / totalLen)).toFixed(2));

  return { spans, plainMarkdown, ratio };
}

export function computeRefinedText(original: string, instruction: string): string {
  const inst = instruction.trim();
  if (inst.includes('人话') || inst.includes('书面') || inst.includes('口语')) {
    return '说白了，模型底座差距越来越小，真正决定工具好不好用的，是把容错、校验和约束做扎实的工程手艺。';
  }
  if (inst.includes('精简') || inst.includes('短')) {
    return original.length > 36 ? `${original.slice(0, 32).replace(/[，、；：]$/, '')}。` : original;
  }
  return `${original.replace(/[。！]$/, '')}——核心还是把复杂留给系统、把确定感留给写作者。`;
}
