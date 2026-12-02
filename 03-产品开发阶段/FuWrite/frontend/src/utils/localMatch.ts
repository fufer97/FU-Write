import type { Capsule, Tag } from '../types/domain';

const ZH_STOPWORDS = new Set([
  '的是', '一个', '我们', '自己', '可以', '这个', '那个', '就是', '因为', '所以',
  '但是', '如果', '已经', '还是', '不是', '没有', '觉得', '其实', '时候', '很多',
  '一些', '非常', '比较', '需要', '进行', '通过', '关于', '以及', '或者', '他们',
  '这种', '那样', '起来', '出来', '下去', '东西', '事情', '问题',
]);

const EN_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'not', 'are', 'was',
  'but', 'you', 'your', 'can', 'will', 'all', 'just', 'into', 'more', 'some',
]);

/**
 * Extract domain-agnostic Chinese 2-grams and English/alphanumeric tokens (2+ chars).
 */
export function extractTokens(text: string): Set<string> {
  const out = new Set<string>();
  const lower = text.toLowerCase();

  // English / number words
  const enMatches = lower.match(/[a-z0-9]{2,}/g) ?? [];
  for (const w of enMatches) {
    if (!EN_STOPWORDS.has(w)) out.add(w);
  }

  // Contiguous CJK segments -> 2-grams
  const cjkRuns = lower.match(/[\u4e00-\u9fff]{2,}/g) ?? [];
  for (const run of cjkRuns) {
    for (let i = 0; i < run.length - 1; i++) {
      const bi = run.slice(i, i + 2);
      if (!ZH_STOPWORDS.has(bi)) {
        out.add(bi);
      }
    }
  }
  return out;
}

/**
 * Pure local zero-cost relevance scoring (0 API calls, replaces prototype hardcoded 10 keywords; AC-F002-004).
 * Combines shared Tag Jaccard overlap + domain-agnostic CJK 2-gram / EN token overlap.
 */
export function scoreLocalRelevance(
  inboxCap: Capsule,
  topicTitle: string,
  topicCapsules: Capsule[],
  tags: Tag[]
): number {
  const tagMap = new Map(tags.map((t) => [t.tag_id, t.name]));
  const topicTagIds = new Set(topicCapsules.flatMap((c) => c.tag_ids));

  let score = 0;

  // 1. Shared tag Jaccard boost
  if (inboxCap.tag_ids.length > 0 && topicTagIds.size > 0) {
    const intersection = inboxCap.tag_ids.filter((id) => topicTagIds.has(id)).length;
    if (intersection > 0) {
      const union = new Set([...inboxCap.tag_ids, ...topicTagIds]).size;
      score += 0.55 + 0.45 * (intersection / Math.max(1, union));
    }
  }

  // 2. Domain-agnostic text token overlap (topic title weighted slightly higher)
  const titleTokens = extractTokens(topicTitle);
  const bodyTokens = extractTokens(topicCapsules.map((c) => c.raw_content).join(' '));
  const inboxText = [
    inboxCap.raw_content,
    ...inboxCap.tag_ids.map((id) => tagMap.get(id) ?? ''),
  ].join(' ');
  const inboxTokens = extractTokens(inboxText);

  let titleHits = 0;
  let bodyHits = 0;
  for (const tok of inboxTokens) {
    if (titleTokens.has(tok)) titleHits += 1;
    if (bodyTokens.has(tok)) bodyHits += 1;
  }

  if (titleHits >= 1) {
    score += Math.min(0.6, titleHits * 0.3);
  }
  if (bodyHits >= 2) {
    const denom = Math.max(4, Math.min(inboxTokens.size, bodyTokens.size));
    score += Math.min(0.6, (bodyHits / denom) * 1.4);
  }

  return Number(score.toFixed(3));
}

export function isLocallyRelevant(
  inboxCap: Capsule,
  topicTitle: string,
  topicCapsules: Capsule[],
  tags: Tag[]
): boolean {
  return scoreLocalRelevance(inboxCap, topicTitle, topicCapsules, tags) >= 0.3;
}
