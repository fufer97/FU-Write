import type {
  AppPref,
  ArticleDoc,
  ArticleVersion,
  BootstrapPayload,
  Capsule,
  GapMark,
  InterviewSession,
  LayoutUndoSnap,
  Link,
  LLMProfile,
  RelWord,
  SplitDraftItem,
  SplitPreview,
  StyleCacheEntry,
  StyleTier,
  Tag,
  TextSpan,
  Topic,
  TrashItem,
  UndoAction,
} from '@fuwrite/types/domain';
import {
  computeGraphFingerprint,
  computeReadingOrder,
  getParticipatingCapsules,
} from '@fuwrite/utils/graph';
import {
  computeRefinedText,
  createInitialBookBootstrap,
  DEMO_BENCH_CAPSULE_ID,
  DEMO_HARNESS_CAPSULE_ID,
  DEMO_INBOX_HERO_CAPSULE_ID,
  DEMO_LONG_CAPSULE_ID,
  DEMO_MAIN_TOPIC_ID,
  DEMO_SHOPPING_CAPSULE_ID,
  LONG_CAPSULE_SPLIT_DRAFTS,
  synthesizeBookArticleSpans,
} from './bookSeed';

function deepClone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function nowIso(): string {
  return new Date().toISOString();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function recalcDocMetrics(spans: TextSpan[]): { plain: string; ratio: number } {
  const plain = spans.map((s) => s.content).join('');
  const total = Math.max(1, plain.replace(/\s+/g, '').length);
  const user = spans
    .filter((s) => s.origin_type === 'USER_RAW' || s.origin_type === 'USER_EDITED')
    .reduce((acc, s) => acc + s.content.replace(/\s+/g, '').length, 0);
  return {
    plain,
    ratio: Number(Math.min(1, Math.max(0, user / total)).toFixed(2)),
  };
}

export class BrowserMockIpcEngine {
  private db: BootstrapPayload;
  private seq = 500;
  private activeSplitPreviews = new Map<string, SplitPreview>();

  constructor() {
    this.db = createInitialBookBootstrap();
  }

  reset(): void {
    this.db = createInitialBookBootstrap();
    this.seq = 500;
    this.activeSplitPreviews.clear();
  }

  private nextId(prefix: string): string {
    this.seq += 1;
    return `${prefix}-${this.seq}`;
  }

  private ensureTags(names: string[]): string[] {
    const ids: string[] = [];
    for (const raw of names) {
      const clean = raw.trim().replace(/^#/, '');
      if (!clean) continue;
      let found = this.db.tags.find((t) => t.name === clean);
      if (!found) {
        found = { tag_id: this.nextId('TG'), name: clean, created_at: nowIso() };
        this.db.tags.push(found);
      }
      if (!ids.includes(found.tag_id)) ids.push(found.tag_id);
    }
    return ids;
  }

  private topicCapsules(topicId: string): Capsule[] {
    return this.db.capsules.filter(
      (c) => c.topic_id === topicId && c.status === 'ACTIVE' && !c.is_folded_origin
    );
  }

  private topicLinks(topicId: string): Link[] {
    return this.db.links.filter((l) => l.topic_id === topicId && l.confirm_status !== 'DISCONNECTED');
  }

  private createVersionSnapshot(
    doc: ArticleDoc,
    reason: ArticleVersion['trigger_reason']
  ): ArticleVersion {
    const ver: ArticleVersion = {
      version_id: this.nextId('VER'),
      topic_id: doc.topic_id,
      trigger_reason: reason,
      style_tier: doc.active_style,
      graph_fingerprint: doc.graph_fingerprint,
      spans: deepClone(doc.spans),
      plain_markdown: doc.plain_markdown,
      summary_excerpt: doc.plain_markdown.replace(/[#>*\n]+/g, ' ').trim().slice(0, 64),
      user_origin_ratio: doc.user_origin_ratio,
      created_at: nowIso(),
    };
    this.db.article_versions.unshift(ver);
    const perTopic = this.db.article_versions.filter((v) => v.topic_id === doc.topic_id);
    if (perTopic.length > 20) {
      const toDrop = new Set(perTopic.slice(20).map((v) => v.version_id));
      this.db.article_versions = this.db.article_versions.filter((v) => !toDrop.has(v.version_id));
    }
    return ver;
  }

  invoke = async <T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> => {
    switch (cmd) {
      case 'bootstrap_app':
        return deepClone(this.db) as unknown as T;

      case 'update_app_pref': {
        const input = (args.input ?? {}) as Partial<AppPref>;
        this.db.app_pref = { ...this.db.app_pref, ...input };
        return deepClone(this.db.app_pref) as unknown as T;
      }

      case 'open_data_dir':
        return undefined as unknown as T;

      case 'save_llm_profile': {
        const input = args.input as {
          profile_id?: string | null;
          preset_key?: string | null;
          provider_name: string;
          base_url: string;
          model_name: string;
          api_key?: string | null;
          activate: boolean;
        };
        if (input.activate) {
          this.db.llm_profiles.forEach((p) => {
            p.is_active = false;
          });
        }
        let prof = input.profile_id
          ? this.db.llm_profiles.find((p) => p.profile_id === input.profile_id)
          : undefined;
        if (prof) {
          prof.provider_name = input.provider_name;
          prof.base_url = input.base_url;
          prof.model_name = input.model_name;
          if (input.api_key) prof.api_key_masked = 'DEMO••••KEY';
          if (input.activate) prof.is_active = true;
          prof.conn_status = 'CONNECTED';
          prof.version += 1;
        } else {
          prof = {
            profile_id: this.nextId('LP'),
            preset_key: input.preset_key ?? null,
            provider_name: input.provider_name,
            base_url: input.base_url,
            model_name: input.model_name,
            keychain_ref: 'demo.custom',
            api_key_masked: input.api_key ? 'DEMO••••KEY' : '',
            conn_status: 'CONNECTED',
            is_active: input.activate,
            sort_order: this.db.llm_profiles.length + 1,
            last_tested_at: nowIso(),
            last_latency_ms: 24,
            version: 1,
          };
          this.db.llm_profiles.push(prof);
        }
        return deepClone(prof) as unknown as T;
      }

      case 'activate_llm_profile': {
        const profileId = String(args.profileId);
        this.db.llm_profiles.forEach((p) => {
          p.is_active = p.profile_id === profileId;
        });
        return deepClone(this.db.llm_profiles) as unknown as T;
      }

      case 'clear_llm_profile_key': {
        const profileId = String(args.profileId);
        const prof = this.db.llm_profiles.find((p) => p.profile_id === profileId)!;
        prof.api_key_masked = '';
        prof.conn_status = 'UNCONFIGURED';
        return deepClone(prof) as unknown as T;
      }

      case 'delete_llm_profile': {
        const profileId = String(args.profileId);
        this.db.llm_profiles = this.db.llm_profiles.filter((p) => p.profile_id !== profileId);
        return deepClone(this.db.llm_profiles) as unknown as T;
      }

      case 'restore_default_llm_presets': {
        this.db.llm_profiles = createInitialBookBootstrap().llm_profiles;
        return deepClone(this.db.llm_profiles) as unknown as T;
      }

      case 'test_llm_profile': {
        await sleep(220);
        const input = args.input as { profile_id: string };
        const prof = this.db.llm_profiles.find((p) => p.profile_id === input.profile_id) ?? this.db.llm_profiles[0];
        prof.conn_status = 'CONNECTED';
        prof.last_tested_at = nowIso();
        prof.last_latency_ms = 22;
        return {
          profile: deepClone(prof),
          result: {
            conn_status: 'CONNECTED',
            status_code: 200,
            latency_ms: 22,
            error_code: null,
            message: '网页演示沙盒就绪（无需真实 Key）',
          },
        } as unknown as T;
      }

      case 'add_rel_word': {
        const label = String(args.label ?? '').trim();
        if (label && !this.db.rel_words.some((w) => w.label === label)) {
          this.db.rel_words.push({
            word_id: this.nextId('RW'),
            label,
            sort_order: this.db.rel_words.length + 1,
            is_builtin: false,
          });
        }
        return deepClone(this.db.rel_words) as unknown as T;
      }

      case 'delete_rel_word': {
        const wordId = String(args.wordId);
        this.db.rel_words = this.db.rel_words.filter((w) => w.word_id !== wordId);
        return deepClone(this.db.rel_words) as unknown as T;
      }

      case 'reorder_rel_words': {
        const orderedIds = (args.orderedIds ?? []) as string[];
        const map = new Map(this.db.rel_words.map((w) => [w.word_id, w]));
        const next: RelWord[] = [];
        orderedIds.forEach((id, i) => {
          const item = map.get(id);
          if (item) next.push({ ...item, sort_order: i + 1 });
        });
        this.db.rel_words = next;
        return deepClone(this.db.rel_words) as unknown as T;
      }

      case 'reset_default_rel_words': {
        this.db.rel_words = createInitialBookBootstrap().rel_words;
        return deepClone(this.db.rel_words) as unknown as T;
      }

      case 'create_topic': {
        const title = String(args.title ?? '').trim() || '未命名主题';
        const topic: Topic = {
          topic_id: this.nextId('TP'),
          title,
          is_inbox: false,
          status: 'ACTIVE',
          sort_order: this.db.topics.length + 1,
          archived_at: null,
          created_at: nowIso(),
          updated_at: nowIso(),
          version: 1,
        };
        this.db.topics.push(topic);
        return deepClone(topic) as unknown as T;
      }

      case 'rename_topic': {
        const topic = this.db.topics.find((t) => t.topic_id === String(args.topicId))!;
        topic.title = String(args.title ?? topic.title).trim();
        topic.updated_at = nowIso();
        topic.version += 1;
        return deepClone(topic) as unknown as T;
      }

      case 'reorder_topics': {
        const ids = (args.orderedTopicIds ?? []) as string[];
        ids.forEach((id, idx) => {
          const t = this.db.topics.find((x) => x.topic_id === id);
          if (t && !t.is_inbox) t.sort_order = idx + 1;
        });
        return deepClone(this.db.topics) as unknown as T;
      }

      case 'archive_topic': {
        const t = this.db.topics.find((x) => x.topic_id === String(args.topicId))!;
        t.status = 'ARCHIVED';
        t.archived_at = nowIso();
        t.updated_at = nowIso();
        return deepClone(t) as unknown as T;
      }

      case 'restore_archived_topic': {
        const t = this.db.topics.find((x) => x.topic_id === String(args.topicId))!;
        t.status = 'ACTIVE';
        t.archived_at = null;
        t.updated_at = nowIso();
        return deepClone(t) as unknown as T;
      }

      case 'soft_delete_topic': {
        const t = this.db.topics.find((x) => x.topic_id === String(args.topicId))!;
        t.status = 'TRASHED';
        const item: TrashItem = {
          trash_id: this.nextId('TR'),
          entity_type: 'TOPIC',
          entity_id: t.topic_id,
          summary: t.title,
          origin_topic_id: null,
          deleted_at: nowIso(),
          expire_at: nowIso(),
          days_remaining: 30,
        };
        this.db.trash_items.unshift(item);
        return deepClone(item) as unknown as T;
      }

      case 'create_capsule': {
        const input = args.input as {
          topic_id: string;
          raw_content: string;
          tag_names: string[];
          source_type: Capsule['source_type'];
          pos_x?: number | null;
          pos_y?: number | null;
        };
        const tagIds = this.ensureTags(input.tag_names ?? []);
        const existing = this.topicCapsules(input.topic_id);
        const cap: Capsule = {
          capsule_id: this.nextId('CP'),
          topic_id: input.topic_id,
          raw_content: input.raw_content.trim(),
          char_count: input.raw_content.trim().length,
          tag_ids: tagIds,
          source_type: input.source_type ?? 'CANVAS',
          origin_capsule_id: null,
          pos_x: input.pos_x ?? 120 + (existing.length % 3) * 320,
          pos_y: input.pos_y ?? 120 + Math.floor(existing.length / 3) * 200,
          is_folded_origin: false,
          status: 'ACTIVE',
          created_at: nowIso(),
          updated_at: nowIso(),
          version: 1,
        };
        this.db.capsules.push(cap);
        return { capsule: deepClone(cap), tags: deepClone(this.db.tags) } as unknown as T;
      }

      case 'update_capsule': {
        const input = args.input as {
          capsule_id: string;
          raw_content?: string | null;
          tag_names?: string[] | null;
          pos_x?: number | null;
          pos_y?: number | null;
        };
        const cap = this.db.capsules.find((c) => c.capsule_id === input.capsule_id)!;
        if (typeof input.raw_content === 'string') {
          cap.raw_content = input.raw_content.trim();
          cap.char_count = cap.raw_content.length;
        }
        if (Array.isArray(input.tag_names)) {
          cap.tag_ids = this.ensureTags(input.tag_names);
        }
        if (typeof input.pos_x === 'number') cap.pos_x = input.pos_x;
        if (typeof input.pos_y === 'number') cap.pos_y = input.pos_y;
        cap.updated_at = nowIso();
        cap.version += 1;
        return { capsule: deepClone(cap), tags: deepClone(this.db.tags) } as unknown as T;
      }

      case 'move_capsule': {
        const input = args.input as {
          capsule_id: string;
          to_topic_id: string;
          target_x?: number | null;
          target_y?: number | null;
        };
        const cap = this.db.capsules.find((c) => c.capsule_id === input.capsule_id)!;
        const origTopicId = cap.topic_id;
        const origX = cap.pos_x;
        const origY = cap.pos_y;
        const disconnected: Array<{ link_id: string; prev_status: string }> = [];
        if (origTopicId !== input.to_topic_id) {
          this.db.links.forEach((l) => {
            if (
              l.confirm_status !== 'DISCONNECTED' &&
              (l.source_capsule_id === cap.capsule_id || l.target_capsule_id === cap.capsule_id)
            ) {
              disconnected.push({ link_id: l.link_id, prev_status: l.confirm_status });
              l.confirm_status = 'DISCONNECTED';
            }
          });
        }
        cap.topic_id = input.to_topic_id;
        if (cap.capsule_id === DEMO_INBOX_HERO_CAPSULE_ID && input.to_topic_id === DEMO_MAIN_TOPIC_ID) {
          cap.pos_x = input.target_x ?? 430;
          cap.pos_y = input.target_y ?? 350;
        } else {
          cap.pos_x = input.target_x ?? 260;
          cap.pos_y = input.target_y ?? 340;
        }
        cap.updated_at = nowIso();
        cap.version += 1;
        return {
          capsule: deepClone(cap),
          disconnected_link_ids: disconnected.map((d) => d.link_id),
          disconnected_links: disconnected,
          dismissed_gap_ids: [],
          completed_interview_ids: [],
          orig_topic_id: origTopicId,
          orig_x: origX,
          orig_y: origY,
        } as unknown as T;
      }

      case 'copy_capsule': {
        const src = this.db.capsules.find((c) => c.capsule_id === String(args.capsuleId))!;
        const copy: Capsule = {
          ...deepClone(src),
          capsule_id: this.nextId('CP'),
          topic_id: String(args.targetTopicId),
          source_type: 'COPY',
          origin_capsule_id: src.capsule_id,
          pos_x: typeof args.targetX === 'number' ? args.targetX : 280,
          pos_y: typeof args.targetY === 'number' ? args.targetY : 320,
          created_at: nowIso(),
          updated_at: nowIso(),
          version: 1,
        };
        this.db.capsules.push(copy);
        return deepClone(copy) as unknown as T;
      }

      case 'create_topic_from_capsules': {
        const title = String(args.title ?? '新建主题').trim();
        const capsuleIds = (args.capsuleIds ?? []) as string[];
        const topic: Topic = {
          topic_id: this.nextId('TP'),
          title,
          is_inbox: false,
          status: 'ACTIVE',
          sort_order: this.db.topics.length + 1,
          archived_at: null,
          created_at: nowIso(),
          updated_at: nowIso(),
          version: 1,
        };
        this.db.topics.push(topic);
        const moved: Capsule[] = [];
        capsuleIds.forEach((cid, i) => {
          const cap = this.db.capsules.find((c) => c.capsule_id === cid);
          if (cap) {
            cap.topic_id = topic.topic_id;
            cap.pos_x = 100 + (i % 3) * 330;
            cap.pos_y = 120 + Math.floor(i / 3) * 200;
            moved.push(deepClone(cap));
          }
        });
        return { topic: deepClone(topic), moved } as unknown as T;
      }

      case 'soft_delete_capsule': {
        const cid = String(args.capsuleId);
        const cap = this.db.capsules.find((c) => c.capsule_id === cid)!;
        cap.status = 'TRASHED';
        const disconnected: Array<{ link_id: string; prev_status: string }> = [];
        this.db.links.forEach((l) => {
          if (
            l.confirm_status !== 'DISCONNECTED' &&
            (l.source_capsule_id === cid || l.target_capsule_id === cid)
          ) {
            disconnected.push({ link_id: l.link_id, prev_status: l.confirm_status });
            l.confirm_status = 'DISCONNECTED';
          }
        });
        const trash: TrashItem = {
          trash_id: this.nextId('TR'),
          entity_type: 'CAPSULE',
          entity_id: cid,
          summary: cap.raw_content.slice(0, 36),
          origin_topic_id: cap.topic_id,
          deleted_at: nowIso(),
          expire_at: nowIso(),
          days_remaining: 30,
        };
        this.db.trash_items.unshift(trash);
        return {
          trash_item: deepClone(trash),
          disconnected_link_ids: disconnected.map((d) => d.link_id),
          disconnected_links: disconnected,
        } as unknown as T;
      }

      case 'restore_trash_item': {
        const tid = String(args.trashId);
        const item = this.db.trash_items.find((x) => x.trash_id === tid);
        if (!item) {
          return { entity_type: 'CAPSULE', entity_id: '', fell_back_to_inbox: false } as unknown as T;
        }
        this.db.trash_items = this.db.trash_items.filter((x) => x.trash_id !== tid);
        if (item.entity_type === 'TOPIC') {
          const t = this.db.topics.find((x) => x.topic_id === item.entity_id);
          if (t) t.status = 'ACTIVE';
        } else {
          const c = this.db.capsules.find((x) => x.capsule_id === item.entity_id);
          if (c) c.status = 'ACTIVE';
        }
        return {
          entity_type: item.entity_type,
          entity_id: item.entity_id,
          fell_back_to_inbox: false,
        } as unknown as T;
      }

      case 'purge_trash_item': {
        const tid = String(args.trashId);
        this.db.trash_items = this.db.trash_items.filter((x) => x.trash_id !== tid);
        return undefined as unknown as T;
      }

      case 'empty_trash': {
        const count = this.db.trash_items.length;
        this.db.trash_items = [];
        return count as unknown as T;
      }

      case 'run_undo_action': {
        const action = args.action as UndoAction;
        if (action.kind === 'UndoMoveCapsule') {
          const cap = this.db.capsules.find((c) => c.capsule_id === action.capsule_id);
          if (cap) {
            cap.topic_id = action.orig_topic_id;
            cap.pos_x = action.orig_x;
            cap.pos_y = action.orig_y;
          }
          (action.disconnected_links ?? []).forEach((d) => {
            const l = this.db.links.find((x) => x.link_id === d.link_id);
            if (l) l.confirm_status = d.prev_status as Link['confirm_status'];
          });
          return '已撤销移动' as unknown as T;
        }
        if (action.kind === 'UndoUpdateCapsulePos') {
          const cap = this.db.capsules.find((c) => c.capsule_id === action.capsule_id);
          if (cap) {
            cap.pos_x = action.orig_x;
            cap.pos_y = action.orig_y;
          }
          return '已恢复位置' as unknown as T;
        }
        if (action.kind === 'UndoCreateCapsule') {
          this.db.capsules = this.db.capsules.filter((c) => c.capsule_id !== action.capsule_id);
          return '已撤销新建胶囊' as unknown as T;
        }
        if (action.kind === 'UndoCreateLink') {
          const l = this.db.links.find((x) => x.link_id === action.link_id);
          if (l) l.confirm_status = 'DISCONNECTED';
          return '已撤销连线' as unknown as T;
        }
        if (action.kind === 'UndoDisconnectLink') {
          const l = this.db.links.find((x) => x.link_id === action.link_id);
          if (l) l.confirm_status = action.prev_status as Link['confirm_status'];
          return '已恢复连线' as unknown as T;
        }
        if (action.kind === 'UndoClearAllLinks') {
          action.items.forEach((it) => {
            const l = this.db.links.find((x) => x.link_id === it.link_id);
            if (l) l.confirm_status = it.prev_status as Link['confirm_status'];
          });
          return '已恢复全部连线' as unknown as T;
        }
        if (action.kind === 'UndoSplitCapsule') {
          const parent = this.db.capsules.find((c) => c.capsule_id === action.parent_capsule_id);
          if (parent) parent.is_folded_origin = false;
          const dropSet = new Set(action.child_capsule_ids);
          this.db.capsules = this.db.capsules.filter((c) => !dropSet.has(c.capsule_id));
          return '已撤销拆解' as unknown as T;
        }
        if (action.kind === 'UndoArticleSpans') {
          const doc = this.db.article_docs.find((d) => d.topic_id === action.topic_id);
          if (doc) {
            doc.spans = deepClone(action.prev_spans);
            const m = recalcDocMetrics(doc.spans);
            doc.plain_markdown = m.plain;
            doc.user_origin_ratio = m.ratio;
            doc.is_user_refined = action.prev_is_user_refined;
            doc.version += 1;
          }
          return '已撤销文章改动' as unknown as T;
        }
        return '已撤销' as unknown as T;
      }

      case 'hide_quick_capture_window':
        return undefined as unknown as T;

      case 'create_manual_link': {
        const topicId = String(args.topicId);
        const sourceId = String(args.sourceCapsuleId);
        const targetId = String(args.targetCapsuleId);
        const relationLabel = typeof args.relationLabel === 'string' ? args.relationLabel : '';
        const existing = this.db.links.find(
          (l) =>
            l.topic_id === topicId &&
            l.source_capsule_id === sourceId &&
            l.target_capsule_id === targetId &&
            l.confirm_status !== 'DISCONNECTED'
        );
        if (existing) {
          throw { code: 'ERR-CV-006', message: '这两张胶囊之间已有同向连线' };
        }
        const link: Link = {
          link_id: this.nextId('LK'),
          topic_id: topicId,
          source_capsule_id: sourceId,
          target_capsule_id: targetId,
          relation_label: relationLabel,
          is_custom_word: false,
          origin_type: 'MANUAL',
          confirm_status: 'CONFIRMED',
          ai_batch_id: null,
          created_at: nowIso(),
          updated_at: nowIso(),
        };
        this.db.links.push(link);
        return deepClone(link) as unknown as T;
      }

      case 'update_link_label': {
        const link = this.db.links.find((l) => l.link_id === String(args.linkId))!;
        link.relation_label = String(args.relationLabel ?? '');
        link.is_custom_word = Boolean(args.isCustomWord);
        link.confirm_status = 'CONFIRMED';
        link.updated_at = nowIso();
        return deepClone(link) as unknown as T;
      }

      case 'reverse_link_direction': {
        const link = this.db.links.find((l) => l.link_id === String(args.linkId))!;
        const tmp = link.source_capsule_id;
        link.source_capsule_id = link.target_capsule_id;
        link.target_capsule_id = tmp;
        link.confirm_status = 'CONFIRMED';
        link.updated_at = nowIso();
        return deepClone(link) as unknown as T;
      }

      case 'disconnect_link': {
        const link = this.db.links.find((l) => l.link_id === String(args.linkId))!;
        link.confirm_status = 'DISCONNECTED';
        link.updated_at = nowIso();
        return deepClone(link) as unknown as T;
      }

      case 'clear_all_topic_links': {
        const topicId = String(args.topicId);
        const cleared: Array<{ link_id: string; prev_status: string }> = [];
        this.db.links.forEach((l) => {
          if (l.topic_id === topicId && l.confirm_status !== 'DISCONNECTED') {
            cleared.push({ link_id: l.link_id, prev_status: l.confirm_status });
            l.confirm_status = 'DISCONNECTED';
          }
        });
        return cleared as unknown as T;
      }

      case 'confirm_link': {
        const link = this.db.links.find((l) => l.link_id === String(args.linkId))!;
        link.confirm_status = 'CONFIRMED';
        link.updated_at = nowIso();
        return deepClone(link) as unknown as T;
      }

      case 'confirm_all_topic_links': {
        const topicId = String(args.topicId);
        const confirmedIds: string[] = [];
        this.db.links.forEach((l) => {
          if (l.topic_id === topicId && l.confirm_status === 'AI_SUGGESTED') {
            l.confirm_status = 'CONFIRMED';
            l.updated_at = nowIso();
            confirmedIds.push(l.link_id);
          }
        });
        return confirmedIds as unknown as T;
      }

      case 'revert_ai_layout': {
        const topicId = String(args.topicId);
        const snap = this.db.layout_snaps.find((s) => s.topic_id === topicId && !s.is_reverted);
        if (!snap) return null as unknown as T;
        snap.is_reverted = true;
        Object.entries(snap.before_positions).forEach(([cid, pos]) => {
          const cap = this.db.capsules.find((c) => c.capsule_id === cid);
          if (cap) {
            cap.pos_x = pos.x;
            cap.pos_y = pos.y;
          }
        });
        const dropSet = new Set(snap.added_link_ids);
        this.db.links.forEach((l) => {
          if (dropSet.has(l.link_id) && l.confirm_status === 'AI_SUGGESTED') {
            l.confirm_status = 'DISCONNECTED';
          }
        });
        return deepClone(snap) as unknown as T;
      }

      case 'run_ai_link': {
        await sleep(580);
        const topicId = String(args.topicId);
        const caps = this.topicCapsules(topicId);
        if (caps.length < 2) {
          return {
            added_links: [],
            snap: null,
            tamper_detected: false,
            no_suggestions: true,
          } as unknown as T;
        }
        const beforePositions: Record<string, { x: number; y: number }> = {};
        caps.forEach((c) => {
          beforePositions[c.capsule_id] = { x: c.pos_x, y: c.pos_y };
        });

        const existingPairs = new Set(
          this.topicLinks(topicId).map((l) => `${l.source_capsule_id}->${l.target_capsule_id}`)
        );
        const added: Link[] = [];
        const batchId = this.nextId('BATCH');

        const addPair = (srcId: string, dstId: string, label: string) => {
          const hasSrc = caps.some((c) => c.capsule_id === srcId);
          const hasDst = caps.some((c) => c.capsule_id === dstId);
          if (!hasSrc || !hasDst || srcId === dstId) return;
          if (existingPairs.has(`${srcId}->${dstId}`)) return;
          const link: Link = {
            link_id: this.nextId('LK'),
            topic_id: topicId,
            source_capsule_id: srcId,
            target_capsule_id: dstId,
            relation_label: label,
            is_custom_word: false,
            origin_type: 'AI_LINK',
            confirm_status: 'AI_SUGGESTED',
            ai_batch_id: batchId,
            created_at: nowIso(),
            updated_at: nowIso(),
          };
          this.db.links.push(link);
          added.push(link);
          existingPairs.add(`${srcId}->${dstId}`);
        };

        if (topicId === DEMO_MAIN_TOPIC_ID) {
          // Determine split children vs original long capsule
          const splitChildren = caps
            .filter((c) => c.origin_capsule_id === DEMO_LONG_CAPSULE_ID)
            .sort((a, b) => a.capsule_id.localeCompare(b.capsule_id));
          const hasInboxHero = caps.some((c) => c.capsule_id === DEMO_INBOX_HERO_CAPSULE_ID);

          // Cinema 3-row widescreen layout (x=44 / 332 / 620):
          // Row 3 places CP-103 at left (44, 428) and CP-104 at right (620, 428),
          // leaving a dedicated center stage (318..626) for GapMark, InterviewBubble (100% onscreen!),
          // and the bridged Interview capsule (332, 428)!
          if (splitChildren.length >= 2) {
            splitChildren.forEach((child, idx) => {
              child.pos_x = 44 + idx * 288;
              child.pos_y = 84;
            });
            for (let i = 0; i < splitChildren.length - 1; i++) {
              addPair(splitChildren[i].capsule_id, splitChildren[i + 1].capsule_id, '');
            }
            addPair(splitChildren[splitChildren.length - 1].capsule_id, DEMO_HARNESS_CAPSULE_ID, '进一步');
          } else {
            const orig = caps.find((c) => c.capsule_id === DEMO_LONG_CAPSULE_ID);
            if (orig) {
              orig.pos_x = 44;
              orig.pos_y = 84;
            }
            addPair(DEMO_LONG_CAPSULE_ID, DEMO_HARNESS_CAPSULE_ID, '进一步');
          }

          const harness = caps.find((c) => c.capsule_id === DEMO_HARNESS_CAPSULE_ID);
          if (harness) {
            harness.pos_x = 44;
            harness.pos_y = 250;
          }
          if (hasInboxHero) {
            const hero = caps.find((c) => c.capsule_id === DEMO_INBOX_HERO_CAPSULE_ID);
            if (hero) {
              hero.pos_x = 332;
              hero.pos_y = 250;
            }
            addPair(DEMO_HARNESS_CAPSULE_ID, DEMO_INBOX_HERO_CAPSULE_ID, '举个例子');
            addPair(DEMO_INBOX_HERO_CAPSULE_ID, DEMO_BENCH_CAPSULE_ID, '数据佐证');
          } else {
            addPair(DEMO_HARNESS_CAPSULE_ID, DEMO_BENCH_CAPSULE_ID, '数据佐证');
          }

          const bench = caps.find((c) => c.capsule_id === DEMO_BENCH_CAPSULE_ID);
          if (bench) {
            bench.pos_x = 44;
            bench.pos_y = 430;
          }
          const shop = caps.find((c) => c.capsule_id === DEMO_SHOPPING_CAPSULE_ID);
          if (shop) {
            shop.pos_x = 620;
            shop.pos_y = 430;
          }
          addPair(DEMO_BENCH_CAPSULE_ID, DEMO_SHOPPING_CAPSULE_ID, '但是');
        } else {
          // Generic chain for any user-created topic in free exploration
          const sorted = [...caps].sort((a, b) => a.pos_x - b.pos_x || a.pos_y - b.pos_y);
          for (let i = 0; i < sorted.length - 1; i++) {
            addPair(sorted[i].capsule_id, sorted[i + 1].capsule_id, i % 2 === 0 ? '进一步' : '因此');
          }
        }

        const snap: LayoutUndoSnap = {
          snap_id: this.nextId('SNAP'),
          topic_id: topicId,
          before_positions: beforePositions,
          added_link_ids: added.map((l) => l.link_id),
          replaced_link_ids: [],
          added_gap_ids: [],
          is_reverted: false,
        };
        this.db.layout_snaps.unshift(snap);

        return {
          added_links: deepClone(added),
          snap: deepClone(snap),
          tamper_detected: false,
          no_suggestions: added.length === 0,
        } as unknown as T;
      }

      case 'generate_article':
      case 'switch_article_style': {
        const topicId = String(args.topicId);
        const styleTier = (args.styleTier ?? 'LIGHT_SMOOTH') as StyleTier;
        const confirmSuggestedFirst = Boolean(args.confirmSuggestedFirst);
        const forceRegenerate = Boolean(args.forceRegenerate);

        if (confirmSuggestedFirst) {
          this.db.links.forEach((l) => {
            if (l.topic_id === topicId && l.confirm_status === 'AI_SUGGESTED') {
              l.confirm_status = 'CONFIRMED';
            }
          });
        }

        const topic = this.db.topics.find((t) => t.topic_id === topicId);
        const caps = this.topicCapsules(topicId);
        const links = this.topicLinks(topicId);
        const fp = computeGraphFingerprint(caps, links);

        // Check local cache first for 0-latency style switch
        const cached = !forceRegenerate
          ? this.db.style_caches.find(
              (c) =>
                c.topic_id === topicId &&
                c.graph_fingerprint === fp &&
                c.style_tier === styleTier
            )
          : undefined;

        if (!cached) {
          await sleep(cmd === 'switch_article_style' ? 240 : 620);
        }

        const orderMap = computeReadingOrder(caps, links);
        const participating = getParticipatingCapsules(caps, links);
        const ordered = (participating.length > 0 ? participating : caps)
          .slice()
          .sort((a, b) => (orderMap[a.capsule_id] ?? 999) - (orderMap[b.capsule_id] ?? 999));
        const existingDoc = this.db.article_docs.find((d) => d.topic_id === topicId);
        let createdVersion: ArticleVersion | null = null;
        if (existingDoc && existingDoc.spans.length > 0 && forceRegenerate) {
          createdVersion = this.createVersionSnapshot(existingDoc, 'GRAPH_REGEN');
        }

        let spans: TextSpan[];
        let plainMarkdown: string;
        let ratio: number;

        if (cached) {
          cached.hit_count += 1;
          spans = deepClone(cached.spans);
          plainMarkdown = cached.plain_markdown;
          ratio = cached.user_origin_ratio;
        } else {
          const built = synthesizeBookArticleSpans(
            topic?.title ?? '现代 Agent 与 Harness 工程',
            ordered,
            styleTier,
            links
          );
          spans = built.spans;
          plainMarkdown = built.plainMarkdown;
          ratio = built.ratio;

          // Pre-warm all 3 tiers into cache on first generate so tier switching is truly 0-latency!
          const tiersToCache: StyleTier[] = ['CONCAT_ONLY', 'LIGHT_SMOOTH', 'FORMAL_ARTICLE'];
          for (const t of tiersToCache) {
            const exists = this.db.style_caches.some(
              (c) => c.topic_id === topicId && c.graph_fingerprint === fp && c.style_tier === t
            );
            if (!exists) {
              const b =
                t === styleTier
                  ? { spans, plainMarkdown, ratio }
                  : synthesizeBookArticleSpans(
                      topic?.title ?? '现代 Agent 与 Harness 工程',
                      ordered,
                      t,
                      links
                    );
              const entry: StyleCacheEntry = {
                cache_id: this.nextId('CACHE'),
                topic_id: topicId,
                graph_fingerprint: fp,
                style_tier: t,
                spans: deepClone(b.spans),
                plain_markdown: b.plainMarkdown,
                user_origin_ratio: b.ratio,
                is_user_refined: false,
                hit_count: t === styleTier ? 1 : 0,
                cached_at: nowIso(),
              };
              this.db.style_caches.push(entry);
            }
          }
        }

        let doc: ArticleDoc;
        if (existingDoc) {
          existingDoc.doc_status = 'READY';
          existingDoc.active_style = styleTier;
          existingDoc.graph_fingerprint = fp;
          existingDoc.spans = deepClone(spans);
          existingDoc.plain_markdown = plainMarkdown;
          existingDoc.user_origin_ratio = ratio;
          existingDoc.is_user_refined = cached?.is_user_refined ?? false;
          existingDoc.version += 1;
          existingDoc.updated_at = nowIso();
          doc = existingDoc;
        } else {
          doc = {
            doc_id: `DOC-${topicId}`,
            topic_id: topicId,
            doc_status: 'READY',
            active_style: styleTier,
            view_mode: 'PREVIEW',
            highlight_enabled: true,
            graph_fingerprint: fp,
            is_user_refined: false,
            spans: deepClone(spans),
            plain_markdown: plainMarkdown,
            user_origin_ratio: ratio,
            version: 1,
            updated_at: nowIso(),
          };
          this.db.article_docs.push(doc);
        }

        return {
          doc: deepClone(doc),
          from_cache: Boolean(cached),
          used_concat_fallback: false,
          pass2_fallback: false,
          created_version: createdVersion ? deepClone(createdVersion) : null,
        } as unknown as T;
      }

      case 'refine_article_span': {
        await sleep(360);
        const topicId = String(args.topicId);
        const spanId = String(args.spanId);
        const instruction = String(args.instruction ?? '');
        const doc = this.db.article_docs.find((d) => d.topic_id === topicId)!;
        const target = doc.spans.find((s) => s.span_id === spanId);
        if (target) {
          target.content = computeRefinedText(target.content, instruction);
          target.origin_type = 'USER_EDITED';
        }
        const m = recalcDocMetrics(doc.spans);
        doc.plain_markdown = m.plain;
        doc.user_origin_ratio = m.ratio;
        doc.is_user_refined = true;
        doc.version += 1;
        doc.updated_at = nowIso();
        this.syncDocToCache(doc);
        return deepClone(doc) as unknown as T;
      }

      case 'refine_article_range': {
        await sleep(360);
        const topicId = String(args.topicId);
        const startChar = Number(args.startChar ?? 0);
        const endChar = Number(args.endChar ?? 0);
        const instruction = String(args.instruction ?? '');
        const doc = this.db.article_docs.find((d) => d.topic_id === topicId)!;
        const full = doc.plain_markdown;
        const selected = full.slice(startChar, endChar);
        const replacement = computeRefinedText(selected, instruction);
        const before = full.slice(0, startChar);
        const after = full.slice(endChar);
        const newSpanId = this.nextId('SP-REF');
        const nextSpans: TextSpan[] = [];
        let seq = 1;
        if (before) {
          nextSpans.push({
            span_id: this.nextId('SP-PRE'),
            seq_no: seq++,
            content: before,
            origin_type: 'USER_RAW',
            source_capsule_id: null,
          });
        }
        nextSpans.push({
          span_id: newSpanId,
          seq_no: seq++,
          content: replacement,
          origin_type: 'USER_EDITED',
          source_capsule_id: null,
        });
        if (after) {
          nextSpans.push({
            span_id: this.nextId('SP-POST'),
            seq_no: seq++,
            content: after,
            origin_type: 'USER_RAW',
            source_capsule_id: null,
          });
        }
        doc.spans = nextSpans;
        const m = recalcDocMetrics(doc.spans);
        doc.plain_markdown = m.plain;
        doc.user_origin_ratio = m.ratio;
        doc.is_user_refined = true;
        doc.version += 1;
        doc.updated_at = nowIso();
        this.syncDocToCache(doc);
        return {
          doc: deepClone(doc),
          new_span_id: newSpanId,
          new_start_char: startChar,
          new_end_char: startChar + replacement.length,
        } as unknown as T;
      }

      case 'restore_raw_span': {
        const topicId = String(args.topicId);
        const spanId = String(args.spanId);
        const doc = this.db.article_docs.find((d) => d.topic_id === topicId)!;
        const target = doc.spans.find((s) => s.span_id === spanId);
        if (target?.source_capsule_id) {
          const cap = this.db.capsules.find((c) => c.capsule_id === target.source_capsule_id);
          if (cap) {
            target.content = cap.raw_content;
            target.origin_type = 'USER_RAW';
          }
        }
        const m = recalcDocMetrics(doc.spans);
        doc.plain_markdown = m.plain;
        doc.user_origin_ratio = m.ratio;
        doc.version += 1;
        this.syncDocToCache(doc);
        return deepClone(doc) as unknown as T;
      }

      case 'delete_bridge_span': {
        const topicId = String(args.topicId);
        const spanId = String(args.spanId);
        const doc = this.db.article_docs.find((d) => d.topic_id === topicId)!;
        doc.spans = doc.spans.filter((s) => s.span_id !== spanId);
        const m = recalcDocMetrics(doc.spans);
        doc.plain_markdown = m.plain;
        doc.user_origin_ratio = m.ratio;
        doc.is_user_refined = true;
        doc.version += 1;
        this.syncDocToCache(doc);
        return deepClone(doc) as unknown as T;
      }

      case 'update_span_inline': {
        const topicId = String(args.topicId);
        const spanId = String(args.spanId);
        const newContent = String(args.newContent ?? '');
        const doc = this.db.article_docs.find((d) => d.topic_id === topicId)!;
        const target = doc.spans.find((s) => s.span_id === spanId);
        if (target) {
          target.content = newContent;
          target.origin_type = 'USER_EDITED';
        }
        const m = recalcDocMetrics(doc.spans);
        doc.plain_markdown = m.plain;
        doc.user_origin_ratio = m.ratio;
        doc.is_user_refined = true;
        doc.version += 1;
        this.syncDocToCache(doc);
        return deepClone(doc) as unknown as T;
      }

      case 'update_article_from_source': {
        const topicId = String(args.topicId);
        const newMarkdown = String(args.newMarkdown ?? '');
        const doc = this.db.article_docs.find((d) => d.topic_id === topicId)!;
        doc.spans = [
          {
            span_id: this.nextId('SP-SRC'),
            seq_no: 1,
            content: newMarkdown,
            origin_type: 'USER_EDITED',
            source_capsule_id: null,
          },
        ];
        doc.plain_markdown = newMarkdown;
        doc.user_origin_ratio = 1;
        doc.is_user_refined = true;
        doc.version += 1;
        this.syncDocToCache(doc);
        return deepClone(doc) as unknown as T;
      }

      case 'update_article_ui_prefs': {
        const topicId = String(args.topicId);
        const doc = this.db.article_docs.find((d) => d.topic_id === topicId);
        if (!doc) return null as unknown as T;
        if (args.viewMode === 'PREVIEW' || args.viewMode === 'SOURCE') {
          doc.view_mode = args.viewMode;
        }
        if (typeof args.highlightEnabled === 'boolean') {
          doc.highlight_enabled = args.highlightEnabled;
        }
        return deepClone(doc) as unknown as T;
      }

      case 'restore_article_version': {
        const topicId = String(args.topicId);
        const versionId = String(args.versionId);
        const doc = this.db.article_docs.find((d) => d.topic_id === topicId)!;
        const ver = this.db.article_versions.find((v) => v.version_id === versionId)!;
        const guard = this.createVersionSnapshot(doc, 'PRE_RESTORE_GUARD');
        doc.spans = deepClone(ver.spans);
        doc.plain_markdown = ver.plain_markdown;
        doc.active_style = ver.style_tier;
        doc.user_origin_ratio = ver.user_origin_ratio;
        doc.version += 1;
        return { doc: deepClone(doc), guard_version: deepClone(guard) } as unknown as T;
      }

      case 'clear_article_versions': {
        const topicId = String(args.topicId);
        const before = this.db.article_versions.length;
        this.db.article_versions = this.db.article_versions.filter((v) => v.topic_id !== topicId);
        return (before - this.db.article_versions.length) as unknown as T;
      }

      case 'prepare_clean_markdown': {
        return String(args.rawMarkdown ?? '') as unknown as T;
      }

      case 'export_article_markdown': {
        const topicId = String(args.topicId);
        const rawMarkdown = String(args.rawMarkdown ?? '');
        const topic = this.db.topics.find((t) => t.topic_id === topicId);
        const filename = `${(topic?.title ?? 'FuWrite-文章').replace(/[\\/:*?"<>|]/g, '-')}.md`;
        try {
          const blob = new Blob([rawMarkdown], { type: 'text/markdown;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
        } catch {
          // ignore in headless tests
        }
        return { cancelled: false, saved_path: filename } as unknown as T;
      }

      case 'find_canvas_gaps': {
        await sleep(460);
        const topicId = String(args.topicId);
        const caps = this.topicCapsules(topicId);
        if (caps.length < 2) return [] as unknown as T;
        // Avoid duplicate open gaps
        const existingOpen = this.db.gap_marks.filter(
          (g) => g.topic_id === topicId && g.status === 'OPEN'
        );
        if (existingOpen.length > 0) {
          return deepClone(existingOpen) as unknown as T;
        }

        const hasBench = caps.some((c) => c.capsule_id === DEMO_BENCH_CAPSULE_ID);
        const hasShop = caps.some((c) => c.capsule_id === DEMO_SHOPPING_CAPSULE_ID);
        const anchorIds =
          hasBench && hasShop
            ? [DEMO_BENCH_CAPSULE_ID, DEMO_SHOPPING_CAPSULE_ID]
            : [caps[0].capsule_id, caps[caps.length - 1].capsule_id];

        const gap: GapMark = {
          gap_id: this.nextId('GAP'),
          topic_id: topicId,
          anchor_type: 'BETWEEN_CAPSULES',
          anchor_capsule_ids: anchorIds,
          gap_summary: '缺少「何时交给 AI / 何时留给人」的分界判断',
          status: 'OPEN',
          ai_batch_id: this.nextId('GB'),
        };
        this.db.gap_marks.push(gap);
        return [deepClone(gap)] as unknown as T;
      }

      case 'dismiss_gap_mark': {
        const gap = this.db.gap_marks.find((g) => g.gap_id === String(args.gapId));
        if (gap) gap.status = 'DISMISSED';
        return undefined as unknown as T;
      }

      case 'start_interview': {
        await sleep(280);
        const topicId = String(args.topicId);
        const targetCapsuleId = String(args.targetCapsuleId);
        const gapId = typeof args.gapId === 'string' ? args.gapId : null;
        // Close any previous active session on this topic
        this.db.interviews.forEach((s) => {
          if (s.topic_id === topicId && s.status === 'ACTIVE') s.status = 'COMPLETED';
        });
        const session: InterviewSession = {
          interview_id: this.nextId('IV'),
          topic_id: topicId,
          gap_id: gapId,
          target_capsule_id: targetCapsuleId,
          status: 'ACTIVE',
          round_count: 1,
          turns: [
            {
              turn_id: this.nextId('TRN'),
              round_no: 1,
              question_text:
                '从“工程把模型成功率拉高”直接切到“购物实验”，读者可能会觉得步子迈得有点大——在你看来，区分“该交给 Agent 自动跑”和“该留给人自己逛”的真正分界线是什么？',
              answer_text: null,
              generated_capsule_id: null,
              turn_status: 'ASKING',
            },
          ],
        };
        this.db.interviews.push(session);
        return deepClone(session) as unknown as T;
      }

      case 'answer_interview': {
        await sleep(340);
        const interviewId = String(args.interviewId);
        const answerText = String(args.answerText ?? '').trim();
        const session = this.db.interviews.find((s) => s.interview_id === interviewId)!;
        const activeTurn = session.turns.find((t) => t.turn_status === 'ASKING')!;

        const gap = session.gap_id
          ? this.db.gap_marks.find((g) => g.gap_id === session.gap_id)
          : undefined;
        const anchorA = gap?.anchor_capsule_ids[0] ?? session.target_capsule_id;
        const anchorB = gap?.anchor_capsule_ids[1] ?? null;

        const capA = this.db.capsules.find((c) => c.capsule_id === anchorA);
        const capB = anchorB ? this.db.capsules.find((c) => c.capsule_id === anchorB) : undefined;
        // Slot the bridged interview capsule cleanly into the center gap between A and B!
        const isHorizontalGap = Boolean(capA && capB && Math.abs(capA.pos_y - capB.pos_y) < 80);
        const newX =
          isHorizontalGap && capA && capB
            ? Math.round((capA.pos_x + capB.pos_x) / 2)
            : (capA?.pos_x ?? 332);
        const newY =
          isHorizontalGap && capA
            ? capA.pos_y
            : (capA?.pos_y ?? 260) + 178;

        if (!isHorizontalGap && capB && capA && Math.abs(capB.pos_y - capA.pos_y) < 340) {
          capB.pos_y = capA.pos_y + 372;
        }

        const newCap: Capsule = {
          capsule_id: this.nextId('CP'),
          topic_id: session.topic_id,
          raw_content: answerText,
          char_count: answerText.length,
          tag_ids: ['TG-06'],
          source_type: 'INTERVIEW',
          origin_capsule_id: null,
          pos_x: newX,
          pos_y: newY,
          is_folded_origin: false,
          status: 'ACTIVE',
          created_at: nowIso(),
          updated_at: nowIso(),
          version: 1,
        };
        this.db.capsules.push(newCap);

        const addedLinks: Link[] = [];
        if (capA && capB) {
          // Replace direct A -> B link with A -> M -> B bridge!
          this.db.links.forEach((l) => {
            if (
              l.topic_id === session.topic_id &&
              l.source_capsule_id === capA.capsule_id &&
              l.target_capsule_id === capB.capsule_id &&
              l.confirm_status !== 'DISCONNECTED'
            ) {
              l.confirm_status = 'DISCONNECTED';
            }
          });
          const l1: Link = {
            link_id: this.nextId('LK'),
            topic_id: session.topic_id,
            source_capsule_id: capA.capsule_id,
            target_capsule_id: newCap.capsule_id,
            relation_label: '但是',
            is_custom_word: false,
            origin_type: 'INTERVIEW_FILL',
            confirm_status: 'CONFIRMED',
            ai_batch_id: null,
            created_at: nowIso(),
            updated_at: nowIso(),
          };
          const l2: Link = {
            link_id: this.nextId('LK'),
            topic_id: session.topic_id,
            source_capsule_id: newCap.capsule_id,
            target_capsule_id: capB.capsule_id,
            relation_label: '举个例子',
            is_custom_word: false,
            origin_type: 'INTERVIEW_FILL',
            confirm_status: 'CONFIRMED',
            ai_batch_id: null,
            created_at: nowIso(),
            updated_at: nowIso(),
          };
          this.db.links.push(l1, l2);
          addedLinks.push(l1, l2);
        } else if (capA) {
          const l1: Link = {
            link_id: this.nextId('LK'),
            topic_id: session.topic_id,
            source_capsule_id: capA.capsule_id,
            target_capsule_id: newCap.capsule_id,
            relation_label: '补充说明',
            is_custom_word: false,
            origin_type: 'INTERVIEW_FILL',
            confirm_status: 'CONFIRMED',
            ai_batch_id: null,
            created_at: nowIso(),
            updated_at: nowIso(),
          };
          this.db.links.push(l1);
          addedLinks.push(l1);
        }

        activeTurn.answer_text = answerText;
        activeTurn.generated_capsule_id = newCap.capsule_id;
        activeTurn.turn_status = 'ANSWERED';
        session.status = 'COMPLETED';
        if (gap) gap.status = 'RESOLVED';

        return {
          session: deepClone(session),
          new_capsule: deepClone(newCap),
          added_links: deepClone(addedLinks),
          resolved_gap_id: gap?.gap_id ?? null,
          auto_completed: true,
        } as unknown as T;
      }

      case 'skip_interview_question': {
        await sleep(220);
        const session = this.db.interviews.find((s) => s.interview_id === String(args.interviewId))!;
        const activeTurn = session.turns.find((t) => t.turn_status === 'ASKING');
        if (activeTurn) activeTurn.turn_status = 'SKIPPED';
        session.round_count += 1;
        session.turns.push({
          turn_id: this.nextId('TRN'),
          round_no: session.round_count,
          question_text:
            '换个角度问：如果让你用一句话概括“什么时候把任务全交给 Agent，什么时候必须让人掌舵”，你会怎么写？',
          answer_text: null,
          generated_capsule_id: null,
          turn_status: 'ASKING',
        });
        return deepClone(session) as unknown as T;
      }

      case 'close_interview': {
        const session = this.db.interviews.find((s) => s.interview_id === String(args.interviewId));
        if (session) session.status = 'COMPLETED';
        return deepClone(session) as unknown as T;
      }

      case 'preview_capsule_split': {
        await sleep(360);
        const cid = String(args.capsuleId);
        const cap = this.db.capsules.find((c) => c.capsule_id === cid)!;
        let drafts: SplitDraftItem[];
        if (cid === DEMO_LONG_CAPSULE_ID) {
          drafts = deepClone(LONG_CAPSULE_SPLIT_DRAFTS);
        } else {
          const parts = cap.raw_content
            .split(/[。；！？]/)
            .map((s) => s.trim())
            .filter(Boolean);
          drafts =
            parts.length >= 2
              ? parts.slice(0, 4).map((p, idx) => ({
                  id: `DRAFT-${idx + 1}`,
                  suggested_text: `${p}。`,
                  suggested_tags: [],
                }))
              : [
                  {
                    id: 'DRAFT-1',
                    suggested_text: cap.raw_content.slice(0, Math.ceil(cap.raw_content.length / 2)),
                    suggested_tags: [],
                  },
                  {
                    id: 'DRAFT-2',
                    suggested_text: cap.raw_content.slice(Math.ceil(cap.raw_content.length / 2)),
                    suggested_tags: [],
                  },
                ];
        }
        const preview: SplitPreview = {
          preview_id: this.nextId('SPV'),
          parent_capsule_id: cid,
          draft_items: drafts,
          status: 'PREVIEWING',
        };
        this.activeSplitPreviews.set(cid, preview);
        return deepClone(preview) as unknown as T;
      }

      case 'confirm_capsule_split': {
        const parentId = String(args.parentCapsuleId);
        const drafts = (args.drafts ?? []) as SplitDraftItem[];
        const parent = this.db.capsules.find((c) => c.capsule_id === parentId)!;
        parent.is_folded_origin = true;
        parent.updated_at = nowIso();

        const disconnectedIds: string[] = [];
        this.db.links.forEach((l) => {
          if (
            l.confirm_status !== 'DISCONNECTED' &&
            (l.source_capsule_id === parentId || l.target_capsule_id === parentId)
          ) {
            l.confirm_status = 'DISCONNECTED';
            disconnectedIds.push(l.link_id);
          }
        });

        const children: Capsule[] = drafts.map((d, idx) => {
          const tagIds = d.suggested_tags.length > 0 ? this.ensureTags(d.suggested_tags) : [...parent.tag_ids];
          return {
            capsule_id: this.nextId('CP-SP'),
            topic_id: parent.topic_id,
            raw_content: d.suggested_text.trim(),
            char_count: d.suggested_text.trim().length,
            tag_ids: tagIds,
            source_type: 'SPLIT',
            origin_capsule_id: parent.capsule_id,
            pos_x: parent.pos_x,
            // Offset children below folded parent pill so "已拆解原件" is never occluded!
            pos_y: parent.pos_y + 52 + idx * 156,
            is_folded_origin: false,
            status: 'ACTIVE',
            created_at: nowIso(),
            updated_at: nowIso(),
            version: 1,
          };
        });
        this.db.capsules.push(...children);
        this.activeSplitPreviews.delete(parentId);
        return {
          parent: deepClone(parent),
          children: deepClone(children),
          disconnected_parent_link_ids: disconnectedIds,
        } as unknown as T;
      }

      default:
        throw { code: 'ERR-DEMO-UNSUPPORTED', message: `演示沙盒暂未实现命令：${cmd}` };
    }
  };

  private syncDocToCache(doc: ArticleDoc): void {
    const entry = this.db.style_caches.find(
      (c) =>
        c.topic_id === doc.topic_id &&
        c.graph_fingerprint === doc.graph_fingerprint &&
        c.style_tier === doc.active_style
    );
    if (entry) {
      entry.spans = deepClone(doc.spans);
      entry.plain_markdown = doc.plain_markdown;
      entry.user_origin_ratio = doc.user_origin_ratio;
      entry.is_user_refined = doc.is_user_refined;
    }
  }
}

export const demoMockIpc = new BrowserMockIpcEngine();
