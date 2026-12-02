import type {
  AppPref,
  ArticleDoc,
  ArticleVersion,
  Capsule,
  DemoPreset,
  GapMark,
  LLMConfig,
  Link,
  RelWord,
  StyleCacheEntry,
  Tag,
  TextSpan,
  Topic,
  TrashItem,
} from '../types/domain';
import { computeGraphFingerprint, spansToPlainMarkdown } from '../utils/graph';

export interface WorkspaceState {
  topics: Topic[];
  tags: Tag[];
  capsules: Capsule[];
  links: Link[];
  gaps: GapMark[];
  trash: TrashItem[];
  articles: Record<string, ArticleDoc>;
  styleCaches: StyleCacheEntry[];
  versions: ArticleVersion[];
  llmConfig: LLMConfig;
  relWords: RelWord[];
  pref: AppPref;
  activeTopicId: string;
}

export const BUILTIN_REL_WORDS: RelWord[] = [
  { word_id: 'RW-SYS-01', label: '但是', sort_order: 1, is_builtin: true },
  { word_id: 'RW-SYS-02', label: '因此', sort_order: 2, is_builtin: true },
  { word_id: 'RW-SYS-03', label: '导致了', sort_order: 3, is_builtin: true },
  { word_id: 'RW-SYS-04', label: '举个例子', sort_order: 4, is_builtin: true },
  { word_id: 'RW-SYS-05', label: '进一步', sort_order: 5, is_builtin: true },
  { word_id: 'RW-SYS-06', label: '换个角度', sort_order: 6, is_builtin: true },
];

const BASE_TIME = '2026-12-02 01:40:00';

const DEFAULT_TAGS: Tag[] = [
  { tag_id: 'tag-1', name: 'AI依赖', created_at: BASE_TIME },
  { tag_id: 'tag-2', name: '表达退化', created_at: BASE_TIME },
  { tag_id: 'tag-3', name: '真实事例', created_at: BASE_TIME },
  { tag_id: 'tag-4', name: '写作手感', created_at: BASE_TIME },
  { tag_id: 'tag-5', name: '产品观察', created_at: BASE_TIME },
];

const CP_0001_RAW = '现在发稍微正式一点的消息都要先扔给 AI 润色，久而久之不经它改过居然不敢点发送了。'; // 39 字
const CP_0002_RAW = '长期跳过自己组织语言的过程，大脑的表达肌肉就像久不运动一样慢慢用进废退了。'; // 37 字
const CP_0003_RAW = '真正该把控的是思考和衔接的顺序，而不是让工具替自己交出一篇千篇一律的公文。'; // 37~40 字
const CP_0004_RAW =
  '传统思维导图每次都要花大半精力去对齐节点、拉线、调配色，等把图画得漂漂亮亮时，脑子里最鲜活的那股表达冲动早就凉透了；反过来直接让大模型代写，出来的段落又总是强行升华，完全不像我平时说话的语气。'; // 96 字长思考
const CP_0005_RAW =
  '上周写季度复盘，我把零碎要点扔给工具生成了三段漂亮话，发到群里后同事问我真实想法是什么，我盯着屏幕竟然答不上来。'; // 56 字

function makeEmptyArticle(topicId: string, isReadOnly = false): ArticleDoc {
  return {
    doc_id: `doc-${topicId}`,
    topic_id: topicId,
    doc_status: isReadOnly ? 'READ_ONLY' : 'EMPTY',
    active_style: 'LIGHT_SMOOTH',
    view_mode: 'PREVIEW',
    highlight_enabled: true,
    graph_fingerprint: '',
    is_user_refined: false,
    spans: [],
    plain_markdown: '',
    updated_at: BASE_TIME,
  };
}

export function buildPresetState(preset: DemoPreset): WorkspaceState {
  const topics: Topic[] = [
    {
      topic_id: 'TP-INBOX',
      title: '自由暂存区',
      is_inbox: true,
      status: 'SYSTEM_PINNED',
      archived_at: null,
      created_at: '2026-12-01 10:00:00',
      updated_at: BASE_TIME,
      version: 1,
    },
    {
      topic_id: 'TP-20261202-0001',
      title: '为什么越用 AI 越不会写文章',
      is_inbox: false,
      status: 'ACTIVE',
      archived_at: null,
      created_at: '2026-12-02 00:30:00',
      updated_at: BASE_TIME,
      version: 1,
    },
    {
      topic_id: 'TP-20261202-0002',
      title: 'macOS 极简工具审美笔记',
      is_inbox: false,
      status: 'ARCHIVED',
      archived_at: '2026-12-01 22:15:00',
      created_at: '2026-11-28 19:00:00',
      updated_at: '2026-12-01 22:15:00',
      version: 2,
    },
  ];

  const trash: TrashItem[] = [
    {
      trash_id: 'trash-001',
      entity_type: 'CAPSULE',
      entity_id: 'CP-20261201-0099',
      summary: '其实很多时候不是没想法，只是面对一大片空白文档会下意识产生畏难情绪。',
      origin_topic_id: 'TP-20261202-0001',
      deleted_at: '2026-12-01 12:00:00',
      expire_at: '2026-12-31 12:00:00',
      days_remaining: 29,
    },
  ];

  const archivedCapsules: Capsule[] = [
    {
      capsule_id: 'CP-20261128-0001',
      topic_id: 'TP-20261202-0002',
      raw_content: '好的桌面工具应该像空气一样安静，只在你伸手触碰的那一刻给出细腻反馈。',
      char_count: 34,
      tag_ids: ['tag-5'],
      source_type: 'CANVAS',
      origin_capsule_id: null,
      pos_x: 90,
      pos_y: 120,
      status: 'ACTIVE',
      created_at: '2026-11-28 19:10:00',
      updated_at: '2026-11-28 19:10:00',
      version: 1,
    },
    {
      capsule_id: 'CP-20261128-0002',
      topic_id: 'TP-20261202-0002',
      raw_content: '删掉一切说明性副标题，界面自己能说清楚的事绝不用两句话解释。',
      char_count: 31,
      tag_ids: ['tag-5'],
      source_type: 'CANVAS',
      origin_capsule_id: null,
      pos_x: 390,
      pos_y: 120,
      status: 'ACTIVE',
      created_at: '2026-11-28 19:18:00',
      updated_at: '2026-11-28 19:18:00',
      version: 1,
    },
  ];

  const trashedCapsule: Capsule = {
    capsule_id: 'CP-20261201-0099',
    topic_id: 'TP-20261202-0001',
    raw_content: '其实很多时候不是没想法，只是面对一大片空白文档会下意识产生畏难情绪。',
    char_count: 34,
    tag_ids: ['tag-4'],
    source_type: 'MENUBAR',
    origin_capsule_id: null,
    pos_x: 120,
    pos_y: 340,
    status: 'TRASHED',
    created_at: '2026-12-01 11:00:00',
    updated_at: '2026-12-01 12:00:00',
    version: 1,
  };

  const inboxExtraCapsule: Capsule = {
    capsule_id: 'CP-20261202-0006',
    topic_id: 'TP-INBOX',
    raw_content: '把散落的想法当成桌面卡牌摆出来，先看清逻辑关系再动笔，写作压力一下子小了一半。',
    char_count: 39,
    tag_ids: ['tag-4', 'tag-5'],
    source_type: 'MENUBAR',
    origin_capsule_id: null,
    pos_x: 110,
    pos_y: 110,
    status: 'ACTIVE',
    created_at: '2026-12-02 01:12:00',
    updated_at: '2026-12-02 01:12:00',
    version: 1,
  };

  const inboxExtra2: Capsule = {
    capsule_id: 'CP-20261202-0007',
    topic_id: 'TP-INBOX',
    raw_content: 'AI 最适合当一个温和的采访者，在逻辑跳步的地方轻轻问一句，而不是替我把结论写完。',
    char_count: 41,
    tag_ids: ['tag-1', 'tag-4'],
    source_type: 'MENUBAR',
    origin_capsule_id: null,
    pos_x: 420,
    pos_y: 140,
    status: 'ACTIVE',
    created_at: '2026-12-02 01:25:00',
    updated_at: '2026-12-02 01:25:00',
    version: 1,
  };

  let capsules: Capsule[] = [];
  let links: Link[] = [
    {
      link_id: 'LK-20261128-0001',
      topic_id: 'TP-20261202-0002',
      source_capsule_id: 'CP-20261128-0001',
      target_capsule_id: 'CP-20261128-0002',
      relation_label: '进一步',
      is_custom_word: false,
      origin_type: 'MANUAL',
      confirm_status: 'CONFIRMED',
      ai_batch_id: null,
      created_at: '2026-11-28 19:20:00',
      updated_at: '2026-11-28 19:20:00',
    },
  ];
  const gaps: GapMark[] = [];
  const styleCaches: StyleCacheEntry[] = [];
  const versions: ArticleVersion[] = [];
  const articles: Record<string, ArticleDoc> = {
    'TP-20261202-0001': makeEmptyArticle('TP-20261202-0001'),
    'TP-20261202-0002': makeEmptyArticle('TP-20261202-0002', true),
  };

  if (preset === 'stage_capture') {
    capsules = [
      {
        capsule_id: 'CP-20261202-0001',
        topic_id: 'TP-INBOX',
        raw_content: CP_0001_RAW,
        char_count: CP_0001_RAW.length,
        tag_ids: ['tag-1'],
        source_type: 'MENUBAR',
        origin_capsule_id: null,
        pos_x: 80,
        pos_y: 90,
        status: 'ACTIVE',
        created_at: '2026-12-02 01:02:00',
        updated_at: '2026-12-02 01:02:00',
        version: 1,
      },
      {
        capsule_id: 'CP-20261202-0004',
        topic_id: 'TP-INBOX',
        raw_content: CP_0004_RAW,
        char_count: CP_0004_RAW.length,
        tag_ids: ['tag-4', 'tag-5'],
        source_type: 'MENUBAR',
        origin_capsule_id: null,
        pos_x: 390,
        pos_y: 90,
        status: 'ACTIVE',
        created_at: '2026-12-02 01:08:00',
        updated_at: '2026-12-02 01:08:00',
        version: 1,
      },
      {
        capsule_id: 'CP-20261202-0002',
        topic_id: 'TP-20261202-0001',
        raw_content: CP_0002_RAW,
        char_count: CP_0002_RAW.length,
        tag_ids: ['tag-2'],
        source_type: 'CANVAS',
        origin_capsule_id: null,
        pos_x: 110,
        pos_y: 130,
        status: 'ACTIVE',
        created_at: '2026-12-02 01:15:00',
        updated_at: '2026-12-02 01:15:00',
        version: 1,
      },
      {
        capsule_id: 'CP-20261202-0003',
        topic_id: 'TP-20261202-0001',
        raw_content: CP_0003_RAW,
        char_count: CP_0003_RAW.length,
        tag_ids: ['tag-4'],
        source_type: 'CANVAS',
        origin_capsule_id: null,
        pos_x: 420,
        pos_y: 230,
        status: 'ACTIVE',
        created_at: '2026-12-02 01:20:00',
        updated_at: '2026-12-02 01:20:00',
        version: 1,
      },
      ...archivedCapsules,
      trashedCapsule,
    ];
  } else if (preset === 'stage_article') {
    const topicCaps: Capsule[] = [
      {
        capsule_id: 'CP-20261202-0001',
        topic_id: 'TP-20261202-0001',
        raw_content: CP_0001_RAW,
        char_count: CP_0001_RAW.length,
        tag_ids: ['tag-1'],
        source_type: 'MENUBAR',
        origin_capsule_id: null,
        pos_x: 64,
        pos_y: 88,
        status: 'ACTIVE',
        created_at: '2026-12-02 01:02:00',
        updated_at: '2026-12-02 01:02:00',
        version: 1,
      },
      {
        capsule_id: 'CP-20261202-0005',
        topic_id: 'TP-20261202-0001',
        raw_content: CP_0005_RAW,
        char_count: CP_0005_RAW.length,
        tag_ids: ['tag-3'],
        source_type: 'INTERVIEW',
        origin_capsule_id: null,
        pos_x: 376,
        pos_y: 88,
        status: 'ACTIVE',
        created_at: '2026-12-02 01:28:00',
        updated_at: '2026-12-02 01:28:00',
        version: 1,
      },
      {
        capsule_id: 'CP-20261202-0002',
        topic_id: 'TP-20261202-0001',
        raw_content: CP_0002_RAW,
        char_count: CP_0002_RAW.length,
        tag_ids: ['tag-2'],
        source_type: 'CANVAS',
        origin_capsule_id: null,
        pos_x: 64,
        pos_y: 288,
        status: 'ACTIVE',
        created_at: '2026-12-02 01:15:00',
        updated_at: '2026-12-02 01:15:00',
        version: 1,
      },
      {
        capsule_id: 'CP-20261202-0003',
        topic_id: 'TP-20261202-0001',
        raw_content: CP_0003_RAW,
        char_count: CP_0003_RAW.length,
        tag_ids: ['tag-4'],
        source_type: 'CANVAS',
        origin_capsule_id: null,
        pos_x: 376,
        pos_y: 288,
        status: 'ACTIVE',
        created_at: '2026-12-02 01:20:00',
        updated_at: '2026-12-02 01:20:00',
        version: 1,
      },
    ];

    const topicLinks: Link[] = [
      {
        link_id: 'LK-20261202-0001',
        topic_id: 'TP-20261202-0001',
        source_capsule_id: 'CP-20261202-0001',
        target_capsule_id: 'CP-20261202-0005',
        relation_label: '举个例子',
        is_custom_word: false,
        origin_type: 'INTERVIEW_FILL',
        confirm_status: 'CONFIRMED',
        ai_batch_id: null,
        created_at: BASE_TIME,
        updated_at: BASE_TIME,
      },
      {
        link_id: 'LK-20261202-0002',
        topic_id: 'TP-20261202-0001',
        source_capsule_id: 'CP-20261202-0005',
        target_capsule_id: 'CP-20261202-0002',
        relation_label: '因此',
        is_custom_word: false,
        origin_type: 'MANUAL',
        confirm_status: 'CONFIRMED',
        ai_batch_id: null,
        created_at: BASE_TIME,
        updated_at: BASE_TIME,
      },
      {
        link_id: 'LK-20261202-0003',
        topic_id: 'TP-20261202-0001',
        source_capsule_id: 'CP-20261202-0002',
        target_capsule_id: 'CP-20261202-0003',
        relation_label: '进一步',
        is_custom_word: false,
        origin_type: 'AI_LINK',
        confirm_status: 'CONFIRMED',
        ai_batch_id: null,
        created_at: BASE_TIME,
        updated_at: BASE_TIME,
      },
    ];

    capsules = [...topicCaps, inboxExtraCapsule, inboxExtra2, ...archivedCapsules, trashedCapsule];
    links = [...links, ...topicLinks];

    const fp = computeGraphFingerprint(topicCaps, topicLinks);
    const lightSpans: TextSpan[] = [
      { span_id: 'sp-ls-1', seq_no: 1, content: CP_0001_RAW, origin_type: 'USER_RAW', source_capsule_id: 'CP-20261202-0001' },
      { span_id: 'sp-ls-2', seq_no: 2, content: '\n\n就拿一个具体的例子来说：', origin_type: 'AI_BRIDGE', source_capsule_id: null },
      { span_id: 'sp-ls-3', seq_no: 3, content: CP_0005_RAW, origin_type: 'USER_RAW', source_capsule_id: 'CP-20261202-0005' },
      { span_id: 'sp-ls-4', seq_no: 4, content: '\n\n也正因为如此，', origin_type: 'AI_BRIDGE', source_capsule_id: null },
      { span_id: 'sp-ls-5', seq_no: 5, content: CP_0002_RAW, origin_type: 'USER_RAW', source_capsule_id: 'CP-20261202-0002' },
      { span_id: 'sp-ls-6', seq_no: 6, content: '\n\n更进一步说，', origin_type: 'AI_BRIDGE', source_capsule_id: null },
      { span_id: 'sp-ls-7', seq_no: 7, content: CP_0003_RAW, origin_type: 'USER_RAW', source_capsule_id: 'CP-20261202-0003' },
      { span_id: 'sp-ls-8', seq_no: 8, content: '\n\n归根结底，把组织语言的环节还给自己，表达肌肉才会重新长回来。', origin_type: 'AI_BRIDGE', source_capsule_id: null },
    ];

    const concatSpans: TextSpan[] = [
      { span_id: 'sp-co-1', seq_no: 1, content: CP_0001_RAW, origin_type: 'USER_RAW', source_capsule_id: 'CP-20261202-0001' },
      { span_id: 'sp-co-2', seq_no: 2, content: '\n\n举个例子，', origin_type: 'AI_BRIDGE', source_capsule_id: null },
      { span_id: 'sp-co-3', seq_no: 3, content: CP_0005_RAW, origin_type: 'USER_RAW', source_capsule_id: 'CP-20261202-0005' },
      { span_id: 'sp-co-4', seq_no: 4, content: '\n\n因此，', origin_type: 'AI_BRIDGE', source_capsule_id: null },
      { span_id: 'sp-co-5', seq_no: 5, content: CP_0002_RAW, origin_type: 'USER_RAW', source_capsule_id: 'CP-20261202-0002' },
      { span_id: 'sp-co-6', seq_no: 6, content: '\n\n进一步，', origin_type: 'AI_BRIDGE', source_capsule_id: null },
      { span_id: 'sp-co-7', seq_no: 7, content: CP_0003_RAW, origin_type: 'USER_RAW', source_capsule_id: 'CP-20261202-0003' },
    ];

    articles['TP-20261202-0001'] = {
      doc_id: 'doc-TP-20261202-0001',
      topic_id: 'TP-20261202-0001',
      doc_status: 'READY',
      active_style: 'LIGHT_SMOOTH',
      view_mode: 'PREVIEW',
      highlight_enabled: true,
      graph_fingerprint: fp,
      is_user_refined: false,
      spans: lightSpans,
      plain_markdown: spansToPlainMarkdown(lightSpans),
      updated_at: BASE_TIME,
    };

    styleCaches.push(
      {
        cache_id: 'cache-light-1',
        topic_id: 'TP-20261202-0001',
        graph_fingerprint: fp,
        style_tier: 'LIGHT_SMOOTH',
        spans: lightSpans,
        plain_markdown: spansToPlainMarkdown(lightSpans),
        is_user_refined: false,
        hit_count: 1,
        cached_at: BASE_TIME,
      },
      {
        cache_id: 'cache-concat-1',
        topic_id: 'TP-20261202-0001',
        graph_fingerprint: fp,
        style_tier: 'CONCAT_ONLY',
        spans: concatSpans,
        plain_markdown: spansToPlainMarkdown(concatSpans),
        is_user_refined: false,
        hit_count: 0,
        cached_at: BASE_TIME,
      }
    );

    versions.push({
      version_id: 'AV-20261202-0001',
      topic_id: 'TP-20261202-0001',
      trigger_reason: 'GRAPH_REGEN',
      style_tier: 'CONCAT_ONLY',
      graph_fingerprint: fp,
      spans: concatSpans,
      plain_markdown: spansToPlainMarkdown(concatSpans),
      summary_excerpt: CP_0001_RAW.slice(0, 40),
      user_origin_ratio: 93.4,
      created_at: '2026-12-02 01:32:00',
    });
  } else {
    // Default stage_canvas & cold_unconfigured: full canvas workflow ready for AI 关联 / 拆解 / 追问 / 生成文章
    capsules = [
      {
        capsule_id: 'CP-20261202-0001',
        topic_id: 'TP-20261202-0001',
        raw_content: CP_0001_RAW,
        char_count: CP_0001_RAW.length,
        tag_ids: ['tag-1'],
        source_type: 'MENUBAR',
        origin_capsule_id: null,
        pos_x: 72,
        pos_y: 108,
        status: 'ACTIVE',
        created_at: '2026-12-02 01:02:00',
        updated_at: '2026-12-02 01:02:00',
        version: 1,
      },
      {
        capsule_id: 'CP-20261202-0002',
        topic_id: 'TP-20261202-0001',
        raw_content: CP_0002_RAW,
        char_count: CP_0002_RAW.length,
        tag_ids: ['tag-2'],
        source_type: 'CANVAS',
        origin_capsule_id: null,
        pos_x: 412,
        pos_y: 108,
        status: 'ACTIVE',
        created_at: '2026-12-02 01:15:00',
        updated_at: '2026-12-02 01:15:00',
        version: 1,
      },
      {
        capsule_id: 'CP-20261202-0003',
        topic_id: 'TP-20261202-0001',
        raw_content: CP_0003_RAW,
        char_count: CP_0003_RAW.length,
        tag_ids: ['tag-4'],
        source_type: 'CANVAS',
        origin_capsule_id: null,
        pos_x: 412,
        pos_y: 306,
        status: 'ACTIVE',
        created_at: '2026-12-02 01:20:00',
        updated_at: '2026-12-02 01:20:00',
        version: 1,
      },
      {
        capsule_id: 'CP-20261202-0004',
        topic_id: 'TP-20261202-0001',
        raw_content: CP_0004_RAW,
        char_count: CP_0004_RAW.length,
        tag_ids: ['tag-4', 'tag-5'],
        source_type: 'CANVAS',
        origin_capsule_id: null,
        pos_x: 72,
        pos_y: 306,
        status: 'ACTIVE',
        created_at: '2026-12-02 01:22:00',
        updated_at: '2026-12-02 01:22:00',
        version: 1,
      },
      inboxExtraCapsule,
      inboxExtra2,
      ...archivedCapsules,
      trashedCapsule,
    ];

    links.push({
      link_id: 'LK-20261202-0001',
      topic_id: 'TP-20261202-0001',
      source_capsule_id: 'CP-20261202-0001',
      target_capsule_id: 'CP-20261202-0002',
      relation_label: '因此',
      is_custom_word: false,
      origin_type: 'MANUAL',
      confirm_status: 'CONFIRMED',
      ai_batch_id: null,
      created_at: '2026-12-02 01:26:00',
      updated_at: '2026-12-02 01:26:00',
    });
  }

  const llmConfig: LLMConfig =
    preset === 'cold_unconfigured'
      ? {
          config_id: 'default',
          provider_name: '',
          base_url: '',
          model_name: '',
          keychain_ref: '',
          api_key_masked: '',
          conn_status: 'UNCONFIGURED',
          last_tested_at: null,
          last_latency_ms: null,
        }
      : {
          config_id: 'default',
          provider_name: 'DeepSeek（OpenAI 兼容）',
          base_url: 'https://api.deepseek.com/v1',
          model_name: 'deepseek-chat',
          keychain_ref: 'iw.byok.default',
          api_key_masked: 'sk-••••7a9f',
          runtime_api_key: 'sk-demo-local-7a9f',
          conn_status: 'CONNECTED',
          last_tested_at: BASE_TIME,
          last_latency_ms: 420,
        };

  return {
    topics,
    tags: DEFAULT_TAGS,
    capsules,
    links,
    gaps,
    trash,
    articles,
    styleCaches,
    versions,
    llmConfig,
    relWords: BUILTIN_REL_WORDS.map((w) => ({ ...w })),
    pref: {
      pref_id: 'default',
      sound_enabled: true,
      trash_retention_days: 30,
      api_timeout_sec: 30,
      data_dir_path: '~/Library/Application Support/FuWrite/data.sqlite',
    },
    activeTopicId: 'TP-20261202-0001',
  };
}
