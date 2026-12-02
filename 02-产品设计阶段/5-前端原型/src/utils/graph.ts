import type { Capsule, Link, Tag, TextSpan } from '../types/domain';

/**
 * Compute topological reading_order (1, 2, 3...) for active capsules in a topic.
 * Solid confirmed links take priority over dashed AI suggestions; ties broken by (pos_y, pos_x).
 */
export function computeReadingOrder(capsules: Capsule[], links: Link[]): Record<string, number> {
  const activeCaps = capsules.filter((c) => c.status === 'ACTIVE');
  const activeIds = new Set(activeCaps.map((c) => c.capsule_id));
  const capMap = new Map(activeCaps.map((c) => [c.capsule_id, c]));

  const validLinks = links.filter(
    (l) =>
      l.confirm_status !== 'DISCONNECTED' &&
      activeIds.has(l.source_capsule_id) &&
      activeIds.has(l.target_capsule_id)
  );

  // Confirmed edges first, then suggested
  const sortedLinks = [...validLinks].sort((a, b) => {
    if (a.confirm_status === b.confirm_status) return 0;
    return a.confirm_status === 'CONFIRMED' ? -1 : 1;
  });

  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  activeCaps.forEach((c) => {
    inDegree.set(c.capsule_id, 0);
    adj.set(c.capsule_id, []);
  });

  for (const l of sortedLinks) {
    adj.get(l.source_capsule_id)!.push(l.target_capsule_id);
    inDegree.set(l.target_capsule_id, (inDegree.get(l.target_capsule_id) ?? 0) + 1);
  }

  const bySpatial = (a: string, b: string) => {
    const ca = capMap.get(a)!;
    const cb = capMap.get(b)!;
    if (Math.abs(ca.pos_y - cb.pos_y) > 48) return ca.pos_y - cb.pos_y;
    return ca.pos_x - cb.pos_x;
  };

  const result: string[] = [];
  const remaining = new Set(activeCaps.map((c) => c.capsule_id));

  while (remaining.size > 0) {
    const zeros = [...remaining].filter((id) => (inDegree.get(id) ?? 0) === 0).sort(bySpatial);
    let pick: string;
    if (zeros.length > 0) {
      pick = zeros[0];
    } else {
      // Break cycle by minimum in-degree, then top-left spatial order
      pick = [...remaining].sort((a, b) => {
        const diff = (inDegree.get(a) ?? 0) - (inDegree.get(b) ?? 0);
        return diff !== 0 ? diff : bySpatial(a, b);
      })[0];
    }

    result.push(pick);
    remaining.delete(pick);
    for (const next of adj.get(pick) ?? []) {
      if (remaining.has(next)) {
        inDegree.set(next, Math.max(0, (inDegree.get(next) ?? 0) - 1));
      }
    }
  }

  const orderMap: Record<string, number> = {};
  result.forEach((id, i) => {
    orderMap[id] = i + 1;
  });
  return orderMap;
}

/**
 * Deterministic graph fingerprint covering active capsules + confirmed links + reading order.
 * Used for 3-tier StyleCache hit detection (NUM-01) and stale graph badge.
 */
export function computeGraphFingerprint(capsules: Capsule[], links: Link[]): string {
  const readingOrder = computeReadingOrder(capsules, links);
  const activeCaps = capsules
    .filter((c) => c.status === 'ACTIVE')
    .sort((a, b) => (readingOrder[a.capsule_id] ?? 999) - (readingOrder[b.capsule_id] ?? 999))
    .map((c) => `${c.capsule_id}:${c.raw_content.trim()}:${readingOrder[c.capsule_id]}`);

  const confirmedLinks = links
    .filter((l) => l.confirm_status === 'CONFIRMED')
    .sort((a, b) => a.link_id.localeCompare(b.link_id))
    .map((l) => `${l.source_capsule_id}->${l.target_capsule_id}:${l.relation_label}`);

  const payload = `${activeCaps.join('|')}##${confirmedLinks.join('|')}`;
  // Fast deterministic FNV-1a hex hash
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < payload.length; i++) {
    const ch = payload.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  const hex =
    ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')).repeat(2);
  return hex;
}

/**
 * Pure local zero-cost relevance matcher between inbox capsules and current topic (NUM-03).
 */
export function isLocallyRelevant(
  inboxCap: Capsule,
  topicTitle: string,
  topicCapsules: Capsule[],
  tags: Tag[]
): boolean {
  const tagMap = new Map(tags.map((t) => [t.tag_id, t.name.toLowerCase()]));
  const topicTagIds = new Set(topicCapsules.flatMap((c) => c.tag_ids));

  // Shared tag match
  if (inboxCap.tag_ids.some((id) => topicTagIds.has(id))) return true;

  // Keyword overlap against topic title and existing capsules (2+ char tokens)
  const corpus = [topicTitle, ...topicCapsules.map((c) => c.raw_content)].join(' ').toLowerCase();
  const inboxText = [
    inboxCap.raw_content,
    ...inboxCap.tag_ids.map((id) => tagMap.get(id) ?? ''),
  ]
    .join(' ')
    .toLowerCase();

  const keywords = ['ai', '表达', '写作', '思考', '逻辑', '文章', '润色', '肌肉', '工具', '想法'];
  return keywords.some((kw) => corpus.includes(kw) && inboxText.includes(kw));
}

export function computeArticleStats(spans: TextSpan[]): {
  totalChars: number;
  userChars: number;
  ratio: number;
} {
  let total = 0;
  let user = 0;
  for (const s of spans) {
    const cleanLen = s.content.replace(/\s+/g, '').length;
    total += cleanLen;
    if (s.origin_type === 'USER_RAW' || s.origin_type === 'USER_EDITED') {
      user += cleanLen;
    }
  }
  const ratio = total > 0 ? Number(((user / total) * 100).toFixed(1)) : 0;
  return { totalChars: total, userChars: user, ratio };
}

export function spansToPlainMarkdown(spans: TextSpan[]): string {
  return spans.map((s) => s.content).join('');
}

export function nowString(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
