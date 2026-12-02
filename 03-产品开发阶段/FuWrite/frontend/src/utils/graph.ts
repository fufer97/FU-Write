import type { Capsule, Link, TextSpan } from '../types/domain';

/**
 * PSD-008 & F007 participating capsules rule (100% identical to Rust `storage/graph.rs`):
 * - Excludes `is_folded_origin === true`
 * - 0 active non-folded -> []
 * - 1 active non-folded -> [that capsule]
 * - >= 2 active non-folded -> ONLY capsules connected by >= 1 CONFIRMED solid link
 */
export function getParticipatingCapsules(capsules: Capsule[], links: Link[]): Capsule[] {
  const active = capsules.filter((c) => c.status === 'ACTIVE' && !c.is_folded_origin);
  if (active.length <= 1) return active;

  const activeIds = new Set(active.map((c) => c.capsule_id));
  const connected = new Set<string>();
  for (const l of links) {
    if (
      l.confirm_status === 'CONFIRMED' &&
      activeIds.has(l.source_capsule_id) &&
      activeIds.has(l.target_capsule_id)
    ) {
      connected.add(l.source_capsule_id);
      connected.add(l.target_capsule_id);
    }
  }
  return active.filter((c) => connected.has(c.capsule_id));
}

/**
 * Deterministic topological reading_order (1..N) for participating capsules.
 * 100% identical to Rust `compute_reading_order`.
 */
export function computeReadingOrder(capsules: Capsule[], links: Link[]): Record<string, number> {
  const participating = getParticipatingCapsules(capsules, links);
  if (participating.length === 0) return {};

  const capMap = new Map(participating.map((c) => [c.capsule_id, c]));
  const activeIds = new Set(participating.map((c) => c.capsule_id));

  const confirmedLinks = links
    .filter(
      (l) =>
        l.confirm_status === 'CONFIRMED' &&
        activeIds.has(l.source_capsule_id) &&
        activeIds.has(l.target_capsule_id)
    )
    .sort((a, b) => (a.link_id < b.link_id ? -1 : a.link_id > b.link_id ? 1 : 0));

  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const c of participating) {
    inDegree.set(c.capsule_id, 0);
    adj.set(c.capsule_id, []);
  }

  for (const l of confirmedLinks) {
    adj.get(l.source_capsule_id)!.push(l.target_capsule_id);
    inDegree.set(l.target_capsule_id, (inDegree.get(l.target_capsule_id) ?? 0) + 1);
  }

  const bySpatial = (a: string, b: string) => {
    const ca = capMap.get(a)!;
    const cb = capMap.get(b)!;
    if (Math.abs(ca.pos_y - cb.pos_y) > 48) return ca.pos_y - cb.pos_y;
    if (ca.pos_x !== cb.pos_x) return ca.pos_x - cb.pos_x;
    return ca.capsule_id < cb.capsule_id ? -1 : ca.capsule_id > cb.capsule_id ? 1 : 0;
  };

  const ordered: string[] = [];
  const remaining = new Set(activeIds);

  while (remaining.size > 0) {
    const zeros = [...remaining].filter((id) => (inDegree.get(id) ?? 0) === 0).sort(bySpatial);
    let pick: string;
    if (zeros.length > 0) {
      pick = zeros[0];
    } else {
      pick = [...remaining].sort((a, b) => {
        const diff = (inDegree.get(a) ?? 0) - (inDegree.get(b) ?? 0);
        return diff !== 0 ? diff : bySpatial(a, b);
      })[0];
    }
    ordered.push(pick);
    remaining.delete(pick);
    for (const next of adj.get(pick) ?? []) {
      if (remaining.has(next)) {
        inDegree.set(next, Math.max(0, (inDegree.get(next) ?? 0) - 1));
      }
    }
  }

  const map: Record<string, number> = {};
  ordered.forEach((id, idx) => {
    map[id] = idx + 1;
  });
  return map;
}

/**
 * Deterministic graph fingerprint matching Rust `compute_graph_fingerprint` character-for-character.
 */
export function computeGraphFingerprint(capsules: Capsule[], links: Link[]): string {
  const readingOrder = computeReadingOrder(capsules, links);
  const participating = getParticipatingCapsules(capsules, links).sort(
    (a, b) => (readingOrder[a.capsule_id] ?? 999999) - (readingOrder[b.capsule_id] ?? 999999)
  );
  const partIds = new Set(participating.map((c) => c.capsule_id));

  const capParts = participating.map((c) => {
    const sortedTags = [...c.tag_ids].sort().join(',');
    return `${c.capsule_id}:${c.raw_content.trim()}:${readingOrder[c.capsule_id] ?? 0}:${sortedTags}`;
  });

  const linkParts = links
    .filter(
      (l) =>
        l.confirm_status === 'CONFIRMED' &&
        partIds.has(l.source_capsule_id) &&
        partIds.has(l.target_capsule_id)
    )
    .sort((a, b) => (a.link_id < b.link_id ? -1 : a.link_id > b.link_id ? 1 : 0))
    .map((l) => `${l.source_capsule_id}->${l.target_capsule_id}:${l.relation_label}`);

  const payload = `${capParts.join('|')}##${linkParts.join('|')}`;
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < payload.length; i++) {
    const ch = payload.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  const half = (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
  return half + half;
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
