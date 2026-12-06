import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { App } from '../App';
import { SplitPreviewModal, FoldedOriginCard } from '../components/InterviewAndSplit';
import { RelationWordPopover } from '../components/RelationWordPopover';
import { setIpcInvokerForTest } from '../lib/ipc';
import type { BootstrapPayload, Capsule, Link, Tag } from '../types/domain';
import { computeGraphFingerprint, computeReadingOrder, getParticipatingCapsules } from '../utils/graph';
import { isLocallyRelevant, scoreLocalRelevance } from '../utils/localMatch';

function makeBaseBootstrap(overrides?: Partial<BootstrapPayload>): BootstrapPayload {
  return {
    topics: [
      {
        topic_id: 'TP-INBOX',
        title: '自由暂存区',
        is_inbox: true,
        status: 'SYSTEM_PINNED',
        sort_order: -1000000,
        archived_at: null,
        created_at: '2026-12-02 06:00:00',
        updated_at: '2026-12-02 06:00:00',
        version: 1,
      },
    ],
    tags: [],
    capsules: [],
    links: [],
    gap_marks: [],
    interviews: [],
    article_docs: [],
    style_caches: [],
    article_versions: [],
    trash_items: [],
    llm_profiles: [
      {
        profile_id: 'preset-deepseek',
        preset_key: 'deepseek',
        provider_name: 'DeepSeek',
        base_url: 'https://api.deepseek.com/v1',
        model_name: 'deepseek-chat',
        keychain_ref: 'iw.byok.preset-deepseek',
        api_key_masked: '',
        conn_status: 'UNCONFIGURED',
        is_active: true,
        sort_order: 0,
        last_tested_at: null,
        last_latency_ms: null,
        version: 1,
      },
      {
        profile_id: 'preset-mimo',
        preset_key: 'mimo',
        provider_name: 'MiMo',
        base_url: 'https://api.xiaomimimo.com/v1',
        model_name: 'mimo-v2-flash',
        keychain_ref: 'iw.byok.preset-mimo',
        api_key_masked: '',
        conn_status: 'UNCONFIGURED',
        is_active: false,
        sort_order: 1,
        last_tested_at: null,
        last_latency_ms: null,
        version: 1,
      },
      {
        profile_id: 'preset-glm',
        preset_key: 'glm',
        provider_name: 'GLM',
        base_url: 'https://open.bigmodel.cn/api/paas/v4',
        model_name: 'glm-4-flash',
        keychain_ref: 'iw.byok.preset-glm',
        api_key_masked: '',
        conn_status: 'UNCONFIGURED',
        is_active: false,
        sort_order: 2,
        last_tested_at: null,
        last_latency_ms: null,
        version: 1,
      },
    ],
    rel_words: [
      { word_id: 'RW-SYS-01', label: '但是', sort_order: 0, is_builtin: true },
      { word_id: 'RW-SYS-02', label: '因此', sort_order: 1, is_builtin: true },
      { word_id: 'RW-SYS-03', label: '导致了', sort_order: 2, is_builtin: true },
      { word_id: 'RW-SYS-04', label: '举个例子', sort_order: 3, is_builtin: true },
      { word_id: 'RW-SYS-05', label: '进一步', sort_order: 4, is_builtin: true },
      { word_id: 'RW-SYS-06', label: '换个角度', sort_order: 5, is_builtin: true },
    ],
    app_pref: {
      pref_id: 'default',
      theme_mode: 'light',
      sound_enabled: true,
      trash_retention_days: 30,
      api_timeout_sec: 30,
      auto_fit_canvas: true,
      auto_expand_article: false,
      onboarding_completed: true,
      data_dir_path: '/Users/test/Library/Application Support/FuWrite',
    },
    layout_snaps: [],
    auto_purged_count: 0,
    ...overrides,
  };
}

function makeCapsule(id: string, topicId: string, content: string, x: number, y: number, extra?: Partial<Capsule>): Capsule {
  return {
    capsule_id: id,
    topic_id: topicId,
    raw_content: content,
    char_count: [...content].length,
    tag_ids: [],
    source_type: 'CANVAS',
    origin_capsule_id: null,
    pos_x: x,
    pos_y: y,
    is_folded_origin: false,
    status: 'ACTIVE',
    created_at: '2026-12-02 06:00:00',
    updated_at: '2026-12-02 06:00:00',
    version: 1,
    ...extra,
  };
}

function makeLink(id: string, topicId: string, src: string, tgt: string, label: string, status: Link['confirm_status'] = 'CONFIRMED'): Link {
  return {
    link_id: id,
    topic_id: topicId,
    source_capsule_id: src,
    target_capsule_id: tgt,
    relation_label: label,
    is_custom_word: false,
    origin_type: status === 'AI_SUGGESTED' ? 'AI_LINK' : 'MANUAL',
    confirm_status: status,
    ai_batch_id: null,
    created_at: '2026-12-02 06:00:00',
    updated_at: '2026-12-02 06:00:00',
  };
}

beforeEach(() => {
  setIpcInvokerForTest(null);
  document.documentElement.setAttribute('data-theme', 'light');
  // Mock scrollIntoView for jsdom
  Element.prototype.scrollIntoView = vi.fn();
});

describe('F001: Cold Start, Theme Toggle, Zero Demo Labels & Single-Slot BYOK Resume', () => {
  it('lands on TP-INBOX with zero Demo/Mock labels and toggles light/dark from sidebar', async () => {
    const payload = makeBaseBootstrap();
    const invokeMock = vi.fn(async (cmd: string, args?: Record<string, unknown>) => {
      if (cmd === 'bootstrap_app') return payload;
      if (cmd === 'update_app_pref') {
        const input = (args?.input ?? {}) as Record<string, unknown>;
        payload.app_pref = { ...payload.app_pref, ...(input as Partial<typeof payload.app_pref>) };
        return payload.app_pref;
      }
      return null;
    });
    setIpcInvokerForTest(invokeMock as never);

    render(<App />);
    await waitFor(() => expect(screen.getByRole('heading', { name: '自由暂存区' })).toBeInTheDocument());

    // Zero prototype/demo leakage
    const text = document.body.textContent ?? '';
    expect(text).not.toContain('演示模式');
    expect(text).not.toContain('Demo');
    expect(text).not.toContain('Mock');
    expect(text).not.toContain('TP-INBOX');

    // Bottom sidebar theme toggle switches to dark
    const toggleBtn = screen.getByRole('button', { name: '切换浅暗外观' });
    fireEvent.click(toggleBtn);
    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    });
  });

  it('opens 3-line overlay on ERR-CV-001, clears PendingAITask on close, and resumes once on MiMo pill test pass', async () => {
    const tp = {
      topic_id: 'TP-20261202-0001',
      title: '写作思考',
      is_inbox: false,
      status: 'ACTIVE' as const,
      sort_order: 0,
      archived_at: null,
      created_at: '2026-12-02 06:00:00',
      updated_at: '2026-12-02 06:00:00',
      version: 1,
    };
    const payload = makeBaseBootstrap({
      topics: [...makeBaseBootstrap().topics, tp],
      capsules: [
        makeCapsule('CP-1', tp.topic_id, '想法一', 100, 100),
        makeCapsule('CP-2', tp.topic_id, '想法二', 400, 100),
      ],
    });

    let aiLinkCalls = 0;
    let configured = false;
    const invokeMock = vi.fn(async (cmd: string) => {
      if (cmd === 'bootstrap_app') return payload;
      if (cmd === 'run_ai_link') {
        aiLinkCalls += 1;
        if (!configured) throw { code: 'ERR-CV-001', message: '请先配置模型 API Key' };
        return { added_links: [], snap: null, tamper_detected: false, no_suggestions: true };
      }
      if (cmd === 'save_llm_profile') {
        configured = true;
        return payload.llm_profiles[1];
      }
      if (cmd === 'test_llm_profile') {
        return {
          profile: { ...payload.llm_profiles[1], conn_status: 'CONNECTED', is_active: true },
          result: { conn_status: 'CONNECTED', status_code: 200, latency_ms: 88, error_code: null, message: '已连通' },
        };
      }
      return null;
    });
    setIpcInvokerForTest(invokeMock as never);

    render(<App />);
    await waitFor(() => expect(screen.getByText('写作思考')).toBeInTheDocument());
    fireEvent.click(screen.getByText('写作思考'));

    // Trigger AI Link -> hits ERR-CV-001 -> opens 3-line overlay
    fireEvent.click(screen.getByRole('button', { name: 'AI 关联' }));
    await waitFor(() => expect(screen.getByRole('dialog', { name: '配置模型接口' })).toBeInTheDocument());
    expect(aiLinkCalls).toBe(1);

    // Branch 1: Close overlay clears PendingAITask slot (0 extra calls)
    fireEvent.click(screen.getByRole('button', { name: '关闭浮层' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '配置模型接口' })).not.toBeInTheDocument());
    expect(aiLinkCalls).toBe(1);

    // Branch 2: Trigger again -> pick MiMo pill -> fill Key -> test pass -> auto-resumes AI Link exactly 1 time!
    fireEvent.click(screen.getByRole('button', { name: 'AI 关联' }));
    await waitFor(() => expect(screen.getByRole('dialog', { name: '配置模型接口' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'MiMo' }));
    expect((screen.getByLabelText('接口地址') as HTMLInputElement).value).toContain('xiaomimimo');
    fireEvent.change(screen.getByLabelText('API Key'), { target: { value: 'sk-mimo-valid-9999' } });
    fireEvent.click(screen.getByRole('button', { name: '测通并继续' }));

    await waitFor(() => expect(aiLinkCalls).toBe(3)); // 1st fail + 2nd fail + 1 auto-resume!
  });
});

describe('F002 & F003: Pure Local Matcher & Deterministic Graph Fingerprint', () => {
  it('matches cross-domain content locally with 0 network calls', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const tags: Tag[] = [
      { tag_id: 'T1', name: '手冲咖啡', created_at: '' },
      { tag_id: 'T2', name: '徒步', created_at: '' },
    ];
    const topicCaps = [makeCapsule('C1', 'TP-1', '手冲咖啡的水温和研磨度会直接影响风味平衡', 0, 0, { tag_ids: ['T1'] })];
    const relevantCap = makeCapsule('C2', 'TP-INBOX', '浅烘耶加雪菲手冲时研磨度偏细会过萃发苦', 0, 0, { tag_ids: ['T1'] });
    const unrelatedCap = makeCapsule('C3', 'TP-INBOX', '周末去川西徒步需要准备冲锋衣和登山杖', 0, 0, { tag_ids: ['T2'] });

    expect(isLocallyRelevant(relevantCap, '手冲咖啡笔记', topicCaps, tags)).toBe(true);
    expect(scoreLocalRelevance(relevantCap, '手冲咖啡笔记', topicCaps, tags)).toBeGreaterThan(
      scoreLocalRelevance(unrelatedCap, '手冲咖啡笔记', topicCaps, tags)
    );
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('excludes isolated draft cards and folded origin parents per PSD-008 & F007 and breaks cycles deterministically', () => {
    const c1 = makeCapsule('CP-1', 'TP-1', '第一张', 100, 100);
    const c2 = makeCapsule('CP-2', 'TP-1', '第二张', 400, 100);
    const cDraft = makeCapsule('CP-3', 'TP-1', '孤立草稿', 100, 350);
    const cFolded = makeCapsule('CP-4', 'TP-1', '母卡原件', 100, 500, { is_folded_origin: true });
    const l1 = makeLink('LK-1', 'TP-1', 'CP-1', 'CP-2', '因此');
    const l2 = makeLink('LK-2', 'TP-1', 'CP-2', 'CP-1', '换个角度');

    const part = getParticipatingCapsules([c1, c2, cDraft, cFolded], [l1, l2]);
    expect(part.map((c) => c.capsule_id)).toEqual(['CP-1', 'CP-2']);

    const order = computeReadingOrder([c1, c2, cDraft, cFolded], [l1, l2]);
    expect(order['CP-1']).toBe(1);
    expect(order['CP-2']).toBe(2);
    expect(order['CP-3']).toBeUndefined();
    expect(order['CP-4']).toBeUndefined();

    // Modifying isolated draft does NOT alter graph_fingerprint
    const fp1 = computeGraphFingerprint([c1, c2, cDraft], [l1]);
    const fp2 = computeGraphFingerprint([c1, c2, { ...cDraft, raw_content: '改孤立卡' }], [l1]);
    expect(fp1).toBe(fp2);
  });
});

describe('F004, F005, F006 & F007: PSD-008 Gates, Fixed 240/540 Width, Minimal Spotlight & Split Floor', () => {
  it('enforces PSD-008 button visibility gates & fixed 240px/540px ArticleWorkbench width with minimal RefineCapsule', async () => {
    const tp = {
      topic_id: 'TP-1',
      title: '成文测试',
      is_inbox: false,
      status: 'ACTIVE' as const,
      sort_order: 0,
      archived_at: null,
      created_at: '2026-12-02 06:00:00',
      updated_at: '2026-12-02 06:00:00',
      version: 1,
    };
    const longText = '这是一条超过八十个字的长灵感胶囊，用来验证前端条件式拆解按钮只会在正文大于八十个字时才浮现，而短胶囊完全隐藏拆解入口并且服务层也会严格拦截保护。我们把思考过程先放进卡片，再按需拆解。';
    const shortText = '短胶囊不到八十字。';

    const payload = makeBaseBootstrap({
      app_pref: { ...makeBaseBootstrap().app_pref, auto_expand_article: true },
      topics: [...makeBaseBootstrap().topics, tp],
      capsules: [
        makeCapsule('CP-1', tp.topic_id, longText, 100, 100),
        makeCapsule('CP-2', tp.topic_id, shortText, 400, 100),
      ],
      links: [
        makeLink('LK-1', tp.topic_id, 'CP-1', 'CP-2', '因此', 'CONFIRMED'),
        makeLink('LK-2', tp.topic_id, 'CP-2', 'CP-1', '但是', 'AI_SUGGESTED'),
      ],
      article_docs: [
        {
          doc_id: 'DOC-1',
          topic_id: tp.topic_id,
          doc_status: 'READY',
          active_style: 'LIGHT_SMOOTH',
          view_mode: 'PREVIEW',
          highlight_enabled: true,
          graph_fingerprint: 'fp1',
          is_user_refined: false,
          spans: [
            { span_id: 'SP-1', seq_no: 1, content: longText, origin_type: 'USER_RAW', source_capsule_id: 'CP-1' },
            { span_id: 'SP-2', seq_no: 2, content: '顺着往下看，', origin_type: 'AI_BRIDGE', source_capsule_id: null },
            { span_id: 'SP-3', seq_no: 3, content: shortText, origin_type: 'USER_RAW', source_capsule_id: 'CP-2' },
          ],
          plain_markdown: `${longText}顺着往下看，${shortText}`,
          user_origin_ratio: 95,
          version: 1,
          updated_at: '2026-12-02 06:00:00',
        },
      ],
    });

    setIpcInvokerForTest(vi.fn(async (cmd: string) => (cmd === 'bootstrap_app' ? payload : null)) as never);

    render(<App />);
    await waitFor(() => expect(screen.getByText('成文测试')).toBeInTheDocument());
    fireEvent.click(screen.getByText('成文测试'));

    // >=2 capsules + >=1 solid link -> AI 关联, 帮我查漏, 生成文章 all visible
    expect(screen.getByRole('button', { name: 'AI 关联' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '帮我查漏' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '生成文章' })).toBeInTheDocument();

    // Unconfirmed AI dashed link shows bottom floating bar
    expect(screen.getByRole('button', { name: '全部确认' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '撤销本次关联' })).toBeInTheDocument();

    // Long capsule (>80 chars) shows exactly 1 拆解 button (short capsule does not)
    expect(screen.getAllByRole('button', { name: '拆解' })).toHaveLength(1);

    // ArticleWorkbench starts at fixed 540px and collapses to fixed 240px
    const wb = screen.getByTestId('article-workbench');
    expect(wb.getAttribute('data-width')).toBe('540');

    // Click pure AI bridge span -> activates spotlight & minimal RefineCapsule (ZERO redundant preset pills!)
    const aiSpan = screen.getByText('顺着往下看，');
    fireEvent.click(aiSpan);
    await waitFor(() => expect(screen.getByLabelText('局部微调指令')).toBeInTheDocument());
    expect(screen.queryByText('太书面了')).not.toBeInTheDocument();
    expect(screen.queryByText('别升华')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '删除过渡句' })).toBeInTheDocument();

    // Collapse to 240px compact width
    fireEvent.click(within(wb).getByRole('button', { name: '缩小' }));
    expect(wb.getAttribute('data-width')).toBe('240');
  });

  it('enforces >= 2 draft floor in SplitPreviewModal and expands FoldedOriginCard read-only', () => {
    render(
      <>
        <SplitPreviewModal
          preview={{
            preview_id: 'SPV-1',
            parent_capsule_id: 'CP-1',
            status: 'PREVIEWING',
            draft_items: [
              { id: '1', suggested_text: '子想法一', suggested_tags: ['A'] },
              { id: '2', suggested_text: '子想法二', suggested_tags: ['B'] },
            ],
          }}
          onConfirm={vi.fn()}
          onCancel={vi.fn()}
        />
        <FoldedOriginCard capsule={makeCapsule('CP-9', 'TP-1', '保留的母胶囊原话全文', 0, 0, { is_folded_origin: true })} />
      </>
    );

    // At 2 drafts, remove button is hidden so user cannot go below 2
    expect(screen.queryByLabelText('移除该条草案')).not.toBeInTheDocument();

    // FoldedOriginCard starts collapsed and expands on click
    expect(screen.queryByText('保留的母胶囊原话全文')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('已拆解原件'));
    expect(screen.getByText('保留的母胶囊原话全文')).toBeInTheDocument();
  });
});

describe('Phase 2 Upgrades: Clear All Links, Empty Order Link, Icon Tags & 3-Tier MD Preview', () => {
  it('shows 清空连线 only when >= 1 link exists and clears all links directly with single-step undo', async () => {
    const tp = {
      topic_id: 'TP-CLR',
      title: '连线测试',
      is_inbox: false,
      status: 'ACTIVE' as const,
      sort_order: 0,
      archived_at: null,
      created_at: '2026-12-02 06:00:00',
      updated_at: '2026-12-02 06:00:00',
      version: 1,
    };
    const payload = makeBaseBootstrap({
      topics: [...makeBaseBootstrap().topics, tp],
      capsules: [
        makeCapsule('CP-1', tp.topic_id, '想法甲', 100, 100),
        makeCapsule('CP-2', tp.topic_id, '想法乙', 400, 100),
      ],
      links: [makeLink('LK-1', tp.topic_id, 'CP-1', 'CP-2', '', 'CONFIRMED')],
    });

    const invokeMock = vi.fn(async (cmd: string) => {
      if (cmd === 'bootstrap_app') return payload;
      if (cmd === 'clear_all_topic_links') {
        const cleared = payload.links.map((l) => ({
          link_id: l.link_id,
          prior_status: l.confirm_status,
        }));
        payload.links = [];
        return cleared;
      }
      return null;
    });
    setIpcInvokerForTest(invokeMock as never);

    render(<App />);
    await waitFor(() => expect(screen.getByText('连线测试')).toBeInTheDocument());
    fireEvent.click(screen.getByText('连线测试'));

    const clearBtn = screen.getByRole('button', { name: '清空连线' });
    expect(clearBtn).toBeInTheDocument();
    fireEvent.click(clearBtn);

    await waitFor(() => {
      expect(invokeMock).toHaveBeenCalledWith('clear_all_topic_links', { topicId: 'TP-CLR' });
    });
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: '清空连线' })).not.toBeInTheDocument();
    });
  });

  it('single-click selects preset and uses single global 确定 button; hides presets when custom input is entered', async () => {
    const onSelect = vi.fn(async () => {});
    const onClose = vi.fn();
    render(
      <RelationWordPopover
        link={makeLink('LK-E', 'TP-1', 'CP-1', 'CP-2', '', 'CONFIRMED')}
        x={200}
        y={200}
        relWords={makeBaseBootstrap().rel_words}
        soundEnabled={false}
        onSelect={onSelect}
        onClose={onClose}
      />
    );
    const emptyBtn = screen.getByRole('button', { name: '空' });
    const furtherBtn = screen.getByRole('button', { name: '进一步' });
    const confirmBtn = screen.getByRole('button', { name: '确定' });
    expect(emptyBtn).toHaveAttribute('aria-pressed', 'true');
    expect(document.body.textContent ?? '').not.toContain('仅表顺序');

    // Single-click selects preset immediately without closing
    fireEvent.click(furtherBtn);
    expect(furtherBtn).toHaveAttribute('aria-pressed', 'true');
    expect(onSelect).not.toHaveBeenCalled();

    // Clicking global 确定 commits selected preset
    fireEvent.click(confirmBtn);
    await waitFor(() => expect(onSelect).toHaveBeenCalledWith('进一步', false));
    expect(onClose).toHaveBeenCalledTimes(1);

    // Entering custom text automatically hides presets and global 确定 submits custom text
    onSelect.mockClear();
    onClose.mockClear();
    const customInput = screen.getByPlaceholderText('自定义（1~12 字）');
    fireEvent.change(customInput, { target: { value: '顺势推导' } });
    expect(screen.queryByRole('button', { name: '进一步' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '空' })).not.toBeInTheDocument();
    fireEvent.click(confirmBtn);
    await waitFor(() => expect(onSelect).toHaveBeenCalledWith('顺势推导', true));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('hides # on UI tag chips, appends #tags to Source/Copy/Export, shows new 3-tier labels & renders indented MD blocks', async () => {
    const tp = {
      topic_id: 'TP-MD',
      title: '成文升级',
      is_inbox: false,
      status: 'ACTIVE' as const,
      sort_order: 0,
      archived_at: null,
      created_at: '2026-12-02 06:00:00',
      updated_at: '2026-12-02 06:00:00',
      version: 1,
    };
    const mdBody = '# 主标题\n\n第一段正文内容。\n\n1. 要点一\n2. 要点二';
    const payload = makeBaseBootstrap({
      topics: [...makeBaseBootstrap().topics, tp],
      tags: [
        { tag_id: 'TG-1', name: '写作', created_at: '2026-12-02 06:00:00' },
        { tag_id: 'TG-2', name: '结构', created_at: '2026-12-02 06:00:00' },
      ],
      capsules: [
        makeCapsule('CP-1', tp.topic_id, '第一段正文内容。', 100, 100, { tag_ids: ['TG-1', 'TG-2'] }),
      ],
      article_docs: [
        {
          doc_id: 'DOC-MD',
          topic_id: tp.topic_id,
          doc_status: 'READY',
          active_style: 'FORMAL_ARTICLE',
          view_mode: 'PREVIEW',
          highlight_enabled: true,
          graph_fingerprint: 'fp-md',
          is_user_refined: false,
          spans: [
            { span_id: 'SP-1', seq_no: 1, content: '# 主标题\n\n', origin_type: 'AI_BRIDGE', source_capsule_id: null },
            { span_id: 'SP-2', seq_no: 2, content: '第一段正文内容。', origin_type: 'USER_RAW', source_capsule_id: 'CP-1' },
            { span_id: 'SP-3', seq_no: 3, content: '\n\n1. 要点一\n2. 要点二', origin_type: 'AI_BRIDGE', source_capsule_id: null },
          ],
          plain_markdown: mdBody,
          user_origin_ratio: 50,
          version: 1,
          updated_at: '2026-12-02 06:00:00',
        },
      ],
      app_pref: { ...makeBaseBootstrap().app_pref, auto_expand_article: true },
    });

    let copiedText = '';
    const invokeMock = vi.fn(async (cmd: string, args?: Record<string, unknown>) => {
      if (cmd === 'bootstrap_app') return payload;
      if (cmd === 'update_article_ui_prefs') {
        const viewMode = args?.viewMode as 'PREVIEW' | 'SOURCE' | null | undefined;
        if (viewMode) payload.article_docs[0] = { ...payload.article_docs[0], view_mode: viewMode };
        return payload.article_docs[0];
      }
      if (cmd === 'prepare_clean_markdown') {
        copiedText = String(args?.rawMarkdown ?? '');
        return copiedText;
      }
      return null;
    });
    setIpcInvokerForTest(invokeMock as never);

    render(<App />);
    await waitFor(() => expect(screen.getByText('成文升级')).toBeInTheDocument());
    fireEvent.click(screen.getByText('成文升级'));

    // UI tags show without '#' prefix
    expect(screen.getByText('写作')).toBeInTheDocument();
    expect(screen.getByText('结构')).toBeInTheDocument();
    expect(screen.queryByText('#写作')).not.toBeInTheDocument();

    // New 3-tier labels
    const wb = screen.getByTestId('article-workbench');
    expect(within(wb).getByRole('button', { name: '轻度顺句' })).toBeInTheDocument();
    expect(within(wb).getByRole('button', { name: '输出段落' })).toBeInTheDocument();
    expect(within(wb).getByRole('button', { name: '输出文章' })).toBeInTheDocument();
    expect(within(wb).queryByRole('button', { name: '仅做串联' })).not.toBeInTheDocument();
    expect(within(wb).queryByRole('button', { name: '正式成文' })).not.toBeInTheDocument();

    // Rich Markdown Preview: h1, ol, and indented paragraph (<p style="text-indent: 2em">)
    expect(within(wb).getByRole('heading', { level: 1, name: '主标题' })).toBeInTheDocument();
    expect(within(wb).getByText('要点一').closest('li')).not.toBeNull();
    const para = within(wb).getByText('第一段正文内容。').closest('p');
    expect(para).not.toBeNull();
    expect(para?.style.textIndent).toBe('2em');

    // Copy in Preview appends trailing #标签 line
    fireEvent.click(within(wb).getByRole('button', { name: '复制' }));
    await waitFor(() => expect(copiedText).toContain('#写作 #结构'));

    // Switch to Source View -> displays trailing #写作 #结构 line
    fireEvent.click(within(wb).getByRole('button', { name: '源码' }));
    await waitFor(() => {
      const ta = within(wb).getByLabelText('Markdown 源码') as HTMLTextAreaElement;
      expect(ta.value).toBe(`${mdBody}\n\n#写作 #结构`);
    });
  });

  it('in FORMAL_ARTICLE disables single-click span focus and uses drag-selection spotlight to call refine_article_range', async () => {
    const tp = {
      topic_id: 'TP-DRAG',
      title: '拖选聚焦',
      is_inbox: false,
      status: 'ACTIVE' as const,
      sort_order: 0,
      archived_at: null,
      created_at: '2026-12-02 06:00:00',
      updated_at: '2026-12-02 06:00:00',
      version: 1,
    };
    const payload = makeBaseBootstrap({
      app_pref: { ...makeBaseBootstrap().app_pref, auto_expand_article: true },
      topics: [...makeBaseBootstrap().topics, tp],
      capsules: [makeCapsule('CP-1', tp.topic_id, '测试原话', 100, 100)],
      article_docs: [
        {
          doc_id: 'DOC-DRAG',
          topic_id: tp.topic_id,
          doc_status: 'READY',
          active_style: 'FORMAL_ARTICLE',
          view_mode: 'PREVIEW',
          highlight_enabled: true,
          graph_fingerprint: 'fp-drag',
          is_user_refined: false,
          spans: [
            { span_id: 'SP-A', seq_no: 1, content: '第一段有点啰嗦的话。', origin_type: 'AI_BRIDGE', source_capsule_id: null },
            { span_id: 'SP-B', seq_no: 2, content: '\n\n第二段保留内容。', origin_type: 'USER_RAW', source_capsule_id: 'CP-1' },
          ],
          plain_markdown: '第一段有点啰嗦的话。\n\n第二段保留内容。',
          user_origin_ratio: 45,
          version: 1,
          updated_at: '2026-12-02 06:00:00',
        },
      ],
    });

    const invokeMock = vi.fn(async (cmd: string, args?: Record<string, unknown>) => {
      if (cmd === 'bootstrap_app') return payload;
      if (cmd === 'refine_article_range') {
        const nextDoc = {
          ...payload.article_docs[0],
          spans: [
            { span_id: 'SP-A', seq_no: 1, content: '第一段', origin_type: 'AI_BRIDGE' as const, source_capsule_id: null },
            { span_id: 'SP-NEW', seq_no: 2, content: '简洁版本', origin_type: 'AI_BRIDGE' as const, source_capsule_id: null },
            { span_id: 'SP-A2', seq_no: 3, content: '。', origin_type: 'AI_BRIDGE' as const, source_capsule_id: null },
            { span_id: 'SP-B', seq_no: 4, content: '\n\n第二段保留内容。', origin_type: 'USER_RAW' as const, source_capsule_id: 'CP-1' },
          ],
          plain_markdown: '第一段简洁版本。\n\n第二段保留内容。',
          is_user_refined: true,
          version: 2,
        };
        payload.article_docs = [nextDoc];
        return {
          doc: nextDoc,
          new_span_id: 'SP-NEW',
          new_start_char: Number(args?.startChar ?? 3),
          new_end_char: Number(args?.startChar ?? 3) + 4,
        };
      }
      return null;
    });
    setIpcInvokerForTest(invokeMock as never);

    render(<App />);
    await waitFor(() => expect(screen.getByText('拖选聚焦')).toBeInTheDocument());
    fireEvent.click(screen.getByText('拖选聚焦'));

    const wb = screen.getByTestId('article-workbench');
    const firstSpan = within(wb).getByText('第一段有点啰嗦的话。');

    // In FORMAL_ARTICLE (输出文章), plain single-click does NOT open refine capsule
    fireEvent.click(firstSpan);
    await new Promise((r) => setTimeout(r, 220));
    expect(screen.queryByLabelText('局部微调指令')).not.toBeInTheDocument();

    // Simulate dragging to select "有点啰嗦的话" (chars 3..9)
    const textNode = firstSpan.firstChild!;
    const domRange = document.createRange();
    domRange.setStart(textNode, 3);
    domRange.setEnd(textNode, 9);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(domRange);

    const articleEl = firstSpan.closest('article')!;
    fireEvent.mouseUp(articleEl, { detail: 1 });

    // Frosted-glass spotlight activates & refine input pops up
    const input = await screen.findByLabelText('局部微调指令');
    expect(input).toHaveAttribute('placeholder', '告诉我这段怎么改…');
    expect(within(wb).getByText('有点啰嗦的话').getAttribute('data-range-focused')).toBe('true');

    // Submit instruction -> invokes refine_article_range and keeps spotlight on new text!
    fireEvent.change(input, { target: { value: '简洁一点' } });
    fireEvent.submit(input.closest('form')!);

    await waitFor(() => {
      expect(invokeMock).toHaveBeenCalledWith('refine_article_range', {
        topicId: 'TP-DRAG',
        startChar: 3,
        endChar: 9,
        instruction: '简洁一点',
      });
    });

    await waitFor(() => {
      const updatedEl = within(wb).getByText('简洁版本');
      expect(updatedEl.getAttribute('data-range-focused')).toBe('true');
    });
  });

  it('clears topic history snapshots via 清空历史 -> 确认清空 in History popover', async () => {
    const tp = {
      topic_id: 'TP-HIST',
      title: '历史清空',
      is_inbox: false,
      status: 'ACTIVE' as const,
      sort_order: 0,
      archived_at: null,
      created_at: '2026-12-02 06:00:00',
      updated_at: '2026-12-02 06:00:00',
      version: 1,
    };
    const payload = makeBaseBootstrap({
      app_pref: { ...makeBaseBootstrap().app_pref, auto_expand_article: true },
      topics: [...makeBaseBootstrap().topics, tp],
      capsules: [makeCapsule('CP-1', tp.topic_id, '测试正文', 100, 100)],
      article_docs: [
        {
          doc_id: 'DOC-H',
          topic_id: tp.topic_id,
          doc_status: 'READY',
          active_style: 'LIGHT_SMOOTH',
          view_mode: 'PREVIEW',
          highlight_enabled: true,
          graph_fingerprint: 'fp-h',
          is_user_refined: false,
          spans: [
            { span_id: 'SP-1', seq_no: 1, content: '测试正文', origin_type: 'USER_RAW', source_capsule_id: 'CP-1' },
          ],
          plain_markdown: '测试正文',
          user_origin_ratio: 100,
          version: 1,
          updated_at: '2026-12-02 06:00:00',
        },
      ],
      article_versions: [
        {
          version_id: 'AV-1',
          topic_id: tp.topic_id,
          trigger_reason: 'GRAPH_REGEN',
          style_tier: 'LIGHT_SMOOTH',
          graph_fingerprint: 'fp-old',
          spans: [],
          plain_markdown: '旧版正文',
          summary_excerpt: '旧版正文',
          user_origin_ratio: 100,
          created_at: '2026-12-02 06:00:00',
        },
      ],
    });

    const invokeMock = vi.fn(async (cmd: string) => {
      if (cmd === 'bootstrap_app') return payload;
      if (cmd === 'clear_article_versions') {
        const count = payload.article_versions.length;
        payload.article_versions = [];
        return count;
      }
      return null;
    });
    setIpcInvokerForTest(invokeMock as never);

    render(<App />);
    await waitFor(() => expect(screen.getByText('历史清空')).toBeInTheDocument());
    fireEvent.click(screen.getByText('历史清空'));

    const wb = screen.getByTestId('article-workbench');
    fireEvent.click(within(wb).getByRole('button', { name: /历史/ }));
    const clearBtn = await within(wb).findByRole('button', { name: '清空历史' });
    fireEvent.click(clearBtn);
    const confirmBtn = await within(wb).findByRole('button', { name: '确认清空' });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(invokeMock).toHaveBeenCalledWith('clear_article_versions', { topicId: 'TP-HIST' });
    });
  });
});

describe('Phase 3 Upgrades: Auto-Expand Default Off, Tag Management, Draggable Folded Origin & Blank-Click Save', () => {
  it('keeps ArticleWorkbench collapsed (240px) by default when auto_expand_article is OFF', async () => {
    const tp = {
      topic_id: 'TP-FOLD',
      title: '默认折叠测试',
      is_inbox: false,
      status: 'ACTIVE' as const,
      sort_order: 0,
      archived_at: null,
      created_at: '2026-12-02 06:00:00',
      updated_at: '2026-12-02 06:00:00',
      version: 1,
    };
    const payload = makeBaseBootstrap({
      topics: [...makeBaseBootstrap().topics, tp],
      capsules: [makeCapsule('CP-1', tp.topic_id, '测试原话', 100, 100)],
      article_docs: [
        {
          doc_id: 'DOC-F',
          topic_id: tp.topic_id,
          doc_status: 'READY',
          active_style: 'LIGHT_SMOOTH',
          view_mode: 'PREVIEW',
          highlight_enabled: true,
          graph_fingerprint: 'fp-f',
          is_user_refined: false,
          spans: [{ span_id: 'SP-1', seq_no: 1, content: '测试原话', origin_type: 'USER_RAW', source_capsule_id: 'CP-1' }],
          plain_markdown: '测试原话',
          user_origin_ratio: 100,
          version: 1,
          updated_at: '2026-12-02 06:00:00',
        },
      ],
    });
    setIpcInvokerForTest(vi.fn(async (cmd: string) => (cmd === 'bootstrap_app' ? payload : null)) as never);

    render(<App />);
    await waitFor(() => expect(screen.getByText('默认折叠测试')).toBeInTheDocument());
    fireEvent.click(screen.getByText('默认折叠测试'));
    expect(screen.getByTestId('article-workbench').getAttribute('data-width')).toBe('240');
  });

  it('deletes a tag in Settings 标签管理 without deleting its capsules', async () => {
    const tp = {
      topic_id: 'TP-TAG',
      title: '标签管理测试',
      is_inbox: false,
      status: 'ACTIVE' as const,
      sort_order: 0,
      archived_at: null,
      created_at: '2026-12-02 06:00:00',
      updated_at: '2026-12-02 06:00:00',
      version: 1,
    };
    const tag: Tag = { tag_id: 'TG-1', name: '待删标签', created_at: '2026-12-02 06:00:00' };
    const payload = makeBaseBootstrap({
      topics: [...makeBaseBootstrap().topics, tp],
      tags: [tag],
      capsules: [makeCapsule('CP-1', tp.topic_id, '保留这张卡片', 100, 100, { tag_ids: ['TG-1'] })],
    });
    const invokeMock = vi.fn(async (cmd: string, args?: Record<string, unknown>) => {
      if (cmd === 'bootstrap_app') return payload;
      if (cmd === 'delete_tag') {
        payload.tags = payload.tags.filter((t) => t.tag_id !== args?.tagId);
        return payload.tags;
      }
      return null;
    });
    setIpcInvokerForTest(invokeMock as never);

    render(<App />);
    await waitFor(() => expect(screen.getByText('标签管理测试')).toBeInTheDocument());
    fireEvent.click(screen.getByText('标签管理测试'));
    expect(screen.getByText('保留这张卡片')).toBeInTheDocument();
    expect(screen.getByText('待删标签')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '设置' }));
    fireEvent.click(screen.getByRole('button', { name: '标签管理' }));
    fireEvent.click(screen.getByRole('button', { name: '删除标签 待删标签' }));
    fireEvent.click(await screen.findByRole('button', { name: '删除标签' }));

    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('delete_tag', { tagId: 'TG-1' }));
    // Close settings and verify card is intact while tag is removed
    fireEvent.click(screen.getByRole('button', { name: '关闭设置' }));
    expect(screen.getByText('保留这张卡片')).toBeInTheDocument();
    expect(screen.queryByText('待删标签')).not.toBeInTheDocument();
  });

  it('allows dragging FoldedOriginCard and persists new coordinates via onMoveEnd', () => {
    const onMoveEnd = vi.fn();
    render(
      <FoldedOriginCard
        capsule={makeCapsule('CP-9', 'TP-1', '保留原话', 100, 120, { is_folded_origin: true })}
        zoom={1}
        onMoveEnd={onMoveEnd}
      />
    );
    const labelBtn = screen.getByText('已拆解原件');
    fireEvent.mouseDown(labelBtn, { button: 0, clientX: 100, clientY: 120 });
    fireEvent.mouseMove(window, { clientX: 180, clientY: 200 });
    fireEvent.mouseUp(window);
    expect(onMoveEnd).toHaveBeenCalledWith(180, 200);
  });
});
