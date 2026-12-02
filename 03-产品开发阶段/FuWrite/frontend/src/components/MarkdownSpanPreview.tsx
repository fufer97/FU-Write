import React, { useMemo, useRef } from 'react';
import type { TextSpan } from '../types/domain';

export interface TextCharRange {
  startChar: number;
  endChar: number;
}

interface SpanPiece {
  span: TextSpan;
  text: string;
  startChar: number;
  endChar: number;
}

interface ParsedLine {
  pieces: SpanPiece[];
  rawText: string;
}

type MdBlock =
  | { kind: 'h1' | 'h2' | 'h3'; pieces: SpanPiece[] }
  | { kind: 'blockquote'; pieces: SpanPiece[] }
  | { kind: 'ul'; items: SpanPiece[][] }
  | { kind: 'ol'; items: SpanPiece[][] }
  | { kind: 'p'; pieces: SpanPiece[] };

interface InlineSegment {
  text: string;
  bold: boolean;
  displayStartChar: number;
  displayEndChar: number;
  rawStartChar: number;
  rawEndChar: number;
}

interface LeafSlice {
  text: string;
  bold: boolean;
  startChar: number;
  endChar: number;
  rawStartChar: number;
  rawEndChar: number;
  inRange: boolean;
}

function charLen(s: string): number {
  return Array.from(s).length;
}

function sliceChars(s: string, start: number, end?: number): string {
  return Array.from(s).slice(start, end).join('');
}

/** Strip `count` leading Unicode chars across ordered SpanPieces while keeping exact plain_markdown char offsets. */
function stripPrefix(pieces: SpanPiece[], count: number): SpanPiece[] {
  let rem = count;
  const out: SpanPiece[] = [];
  for (const p of pieces) {
    if (rem <= 0) {
      out.push(p);
      continue;
    }
    const len = charLen(p.text);
    if (len <= rem) {
      rem -= len;
    } else {
      out.push({
        span: p.span,
        text: sliceChars(p.text, rem),
        startChar: p.startChar + rem,
        endChar: p.endChar,
      });
      rem = 0;
    }
  }
  return out;
}

function buildMarkdownBlocks(spans: TextSpan[]): MdBlock[] {
  // 1. Split spans into logical lines preserving span ownership & exact Unicode char offsets in plain_markdown
  const lines: ParsedLine[] = [{ pieces: [], rawText: '' }];
  let cursor = 0;

  for (const span of spans) {
    const parts = span.content.split('\n');
    parts.forEach((part, idx) => {
      if (idx > 0) {
        cursor += 1; // account for '\n'
        lines.push({ pieces: [], rawText: '' });
      }
      if (part.length > 0) {
        const len = charLen(part);
        const cur = lines[lines.length - 1];
        cur.pieces.push({
          span,
          text: part,
          startChar: cursor,
          endChar: cursor + len,
        });
        cur.rawText += part;
        cursor += len;
      }
    });
  }

  // 2. Group lines into semantic Markdown blocks
  const blocks: MdBlock[] = [];
  for (const line of lines) {
    const trimmed = line.rawText.trim();
    if (!trimmed) continue;

    const leadSpaces = charLen(line.rawText) - charLen(line.rawText.trimStart());
    const h3 = trimmed.match(/^###\s+/);
    if (h3) {
      blocks.push({ kind: 'h3', pieces: stripPrefix(line.pieces, leadSpaces + charLen(h3[0])) });
      continue;
    }
    const h2 = trimmed.match(/^##\s+/);
    if (h2) {
      blocks.push({ kind: 'h2', pieces: stripPrefix(line.pieces, leadSpaces + charLen(h2[0])) });
      continue;
    }
    const h1 = trimmed.match(/^#\s+/);
    if (h1) {
      blocks.push({ kind: 'h1', pieces: stripPrefix(line.pieces, leadSpaces + charLen(h1[0])) });
      continue;
    }
    const bq = trimmed.match(/^>\s?/);
    if (bq) {
      blocks.push({ kind: 'blockquote', pieces: stripPrefix(line.pieces, leadSpaces + charLen(bq[0])) });
      continue;
    }
    const ul = trimmed.match(/^[-*•]\s+/);
    if (ul) {
      const itemPieces = stripPrefix(line.pieces, leadSpaces + charLen(ul[0]));
      const last = blocks[blocks.length - 1];
      if (last && last.kind === 'ul') {
        last.items.push(itemPieces);
      } else {
        blocks.push({ kind: 'ul', items: [itemPieces] });
      }
      continue;
    }
    const ol = trimmed.match(/^\d+[.)、]\s+/);
    if (ol) {
      const itemPieces = stripPrefix(line.pieces, leadSpaces + charLen(ol[0]));
      const last = blocks[blocks.length - 1];
      if (last && last.kind === 'ol') {
        last.items.push(itemPieces);
      } else {
        blocks.push({ kind: 'ol', items: [itemPieces] });
      }
      continue;
    }

    blocks.push({ kind: 'p', pieces: line.pieces });
  }
  return blocks;
}

/** Split inline **bold** segments while tracking exact display & raw char offsets. */
function splitInlineSegments(piece: SpanPiece): InlineSegment[] {
  const parts = piece.text.split(/(\*\*[^*]+\*\*)/g);
  const segs: InlineSegment[] = [];
  let cursor = piece.startChar;

  for (const part of parts) {
    if (!part) continue;
    const rawLen = charLen(part);
    const rawStart = cursor;
    const rawEnd = cursor + rawLen;
    cursor = rawEnd;

    if (part.startsWith('**') && part.endsWith('**') && rawLen > 4) {
      segs.push({
        text: sliceChars(part, 2, rawLen - 2),
        bold: true,
        displayStartChar: rawStart + 2,
        displayEndChar: rawEnd - 2,
        rawStartChar: rawStart,
        rawEndChar: rawEnd,
      });
    } else {
      segs.push({
        text: part,
        bold: false,
        displayStartChar: rawStart,
        displayEndChar: rawEnd,
        rawStartChar: rawStart,
        rawEndChar: rawEnd,
      });
    }
  }
  return segs;
}

/** Split an InlineSegment against an optional arbitrary `focusedRange` so only selected chars stay sharp. */
function sliceSegmentByRange(seg: InlineSegment, range: TextCharRange | null): LeafSlice[] {
  if (!range) {
    return [
      {
        text: seg.text,
        bold: seg.bold,
        startChar: seg.displayStartChar,
        endChar: seg.displayEndChar,
        rawStartChar: seg.rawStartChar,
        rawEndChar: seg.rawEndChar,
        inRange: false,
      },
    ];
  }

  const s = seg.displayStartChar;
  const e = seg.displayEndChar;
  if (range.endChar <= s || range.startChar >= e) {
    return [
      {
        text: seg.text,
        bold: seg.bold,
        startChar: s,
        endChar: e,
        rawStartChar: seg.rawStartChar,
        rawEndChar: seg.rawEndChar,
        inRange: false,
      },
    ];
  }

  const ovStart = Math.max(s, range.startChar);
  const ovEnd = Math.min(e, range.endChar);
  const out: LeafSlice[] = [];

  if (ovStart > s) {
    out.push({
      text: sliceChars(seg.text, 0, ovStart - s),
      bold: seg.bold,
      startChar: s,
      endChar: ovStart,
      rawStartChar: seg.rawStartChar,
      rawEndChar: ovStart,
      inRange: false,
    });
  }
  if (ovEnd > ovStart) {
    out.push({
      text: sliceChars(seg.text, ovStart - s, ovEnd - s),
      bold: seg.bold,
      startChar: ovStart,
      endChar: ovEnd,
      rawStartChar: ovStart === s ? seg.rawStartChar : ovStart,
      rawEndChar: ovEnd === e ? seg.rawEndChar : ovEnd,
      inRange: true,
    });
  }
  if (ovEnd < e) {
    out.push({
      text: sliceChars(seg.text, ovEnd - s),
      bold: seg.bold,
      startChar: ovEnd,
      endChar: e,
      rawStartChar: ovEnd,
      rawEndChar: seg.rawEndChar,
      inRange: false,
    });
  }
  return out;
}

/** Map current DOM window Selection inside `articleEl` to exact Unicode char range in `plain_markdown`. */
export function resolveSelectionCharRange(articleEl: HTMLElement): TextCharRange | null {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
  if (sel.toString().trim().length === 0) return null;

  const range = sel.getRangeAt(0);
  if (!articleEl.contains(range.commonAncestorContainer)) return null;

  const walker = document.createTreeWalker(articleEl, NodeFilter.SHOW_TEXT);
  let startChar: number | null = null;
  let endChar: number | null = null;
  let firstEl: HTMLElement | null = null;
  let lastEl: HTMLElement | null = null;

  let node: Node | null;
  while ((node = walker.nextNode())) {
    if (!range.intersectsNode(node)) continue;
    const el = node.parentElement?.closest<HTMLElement>('[data-char-start]');
    if (!el) continue;
    const text = node.textContent ?? '';
    if (!text) continue;

    const base = Number(el.dataset.charStart);
    if (Number.isNaN(base)) continue;

    const nodeStartUtf16 = node === range.startContainer ? range.startOffset : 0;
    const nodeEndUtf16 = node === range.endContainer ? range.endOffset : text.length;
    if (nodeStartUtf16 >= nodeEndUtf16) continue;

    const s = base + charLen(text.slice(0, nodeStartUtf16));
    const e = base + charLen(text.slice(0, nodeEndUtf16));

    if (startChar === null || s < startChar) {
      startChar = s;
      firstEl = el;
    }
    if (endChar === null || e > endChar) {
      endChar = e;
      lastEl = el;
    }
  }

  if (startChar === null || endChar === null || startChar >= endChar) return null;

  // Snap bold boundaries (**text**) cleanly if the whole bold display text is included
  if (firstEl && firstEl.dataset.rawStart && firstEl.dataset.charStart && firstEl.dataset.charEnd) {
    const cs = Number(firstEl.dataset.charStart);
    const ce = Number(firstEl.dataset.charEnd);
    const rs = Number(firstEl.dataset.rawStart);
    if (startChar === cs && endChar >= ce && rs < cs) {
      startChar = rs;
    }
  }
  if (lastEl && lastEl.dataset.rawEnd && lastEl.dataset.charStart && lastEl.dataset.charEnd) {
    const cs = Number(lastEl.dataset.charStart);
    const ce = Number(lastEl.dataset.charEnd);
    const re = Number(lastEl.dataset.rawEnd);
    if (endChar === ce && startChar <= cs && re > ce) {
      endChar = re;
    }
  }

  return { startChar, endChar };
}

interface MarkdownSpanPreviewProps {
  spans: TextSpan[];
  highlightEnabled: boolean;
  isArchived: boolean;
  allowSingleClickSpan: boolean;
  focusedSpanId: string | null;
  focusedRange: TextCharRange | null;
  editingSpanId: string | null;
  flashedSpanId: string | null;
  flashedRange: boolean;
  inlineDraft: string;
  onChangeInlineDraft: (val: string) => void;
  onCommitInlineEdit: (span: TextSpan) => void;
  onCancelInlineEdit: () => void;
  onSpanClick: (span: TextSpan, el: HTMLElement) => void;
  onSpanDoubleClick: (span: TextSpan) => void;
  onRangeSelect: (range: TextCharRange) => void;
}

/**
 * Rich Markdown Preview renderer that preserves per-TextSpan dual-color highlight,
 * arbitrary drag-selection frosted glass spotlight, single-click span spotlight,
 * double-click inline editing, and 2em Chinese paragraph indent.
 */
export const MarkdownSpanPreview: React.FC<MarkdownSpanPreviewProps> = ({
  spans,
  highlightEnabled,
  isArchived,
  allowSingleClickSpan,
  focusedSpanId,
  focusedRange,
  editingSpanId,
  flashedSpanId,
  flashedRange,
  inlineDraft,
  onChangeInlineDraft,
  onCommitInlineEdit,
  onCancelInlineEdit,
  onSpanClick,
  onSpanDoubleClick,
  onRangeSelect,
}) => {
  const articleRef = useRef<HTMLElement>(null);
  const blocks = useMemo(() => buildMarkdownBlocks(spans), [spans]);
  const renderedEditingSpanIds = new Set<string>();
  const hasAnySpotlight = Boolean(focusedSpanId || focusedRange);

  const piecesOverlapSpotlight = (pieces: SpanPiece[]): boolean => {
    if (!hasAnySpotlight) return true;
    if (focusedRange) {
      return pieces.some((p) => p.endChar > focusedRange.startChar && p.startChar < focusedRange.endChar);
    }
    if (focusedSpanId) {
      return pieces.some((p) => p.span.span_id === focusedSpanId);
    }
    return true;
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLElement>) => {
    if (isArchived || editingSpanId) return;
    // Skip double-click (detail === 2) so double-click inline editing stays seamless
    if (e.detail === 2) return;
    if (!articleRef.current) return;
    const range = resolveSelectionCharRange(articleRef.current);
    if (!range) return;

    window.getSelection()?.removeAllRanges();
    onRangeSelect(range);
  };

  const renderPieces = (pieces: SpanPiece[]) =>
    pieces.map((piece, pIdx) => {
      const { span } = piece;
      const isHuman = span.origin_type === 'USER_RAW' || span.origin_type === 'USER_EDITED';
      const isEditing = editingSpanId === span.span_id;

      if (isEditing) {
        if (renderedEditingSpanIds.has(span.span_id)) return null;
        renderedEditingSpanIds.add(span.span_id);
        return (
          <textarea
            key={`${span.span_id}-edit`}
            rows={Math.max(2, Math.ceil(inlineDraft.length / 28))}
            value={inlineDraft}
            autoFocus
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => onChangeInlineDraft(e.target.value)}
            onBlur={() => onCommitInlineEdit(span)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                onCommitInlineEdit(span);
              } else if (e.key === 'Escape') {
                onCancelInlineEdit();
              }
            }}
            style={{
              textIndent: 0,
              backgroundColor: 'var(--bg-input)',
              color: 'var(--text-primary)',
            }}
            className="no-focus-ring selectable-text my-1 block w-full resize-none rounded-lg px-2 py-1 text-[14.5px] leading-[1.85] outline-none"
          />
        );
      }

      const inlineSegs = splitInlineSegments(piece);

      return (
        <React.Fragment key={`${span.span_id}-${pIdx}`}>
          {inlineSegs.map((seg, sIdx) => {
            const slices = sliceSegmentByRange(seg, focusedRange);
            return slices.map((leaf, lIdx) => {
              const isFocused = focusedRange ? leaf.inRange : focusedSpanId === span.span_id;
              const isDimmed = hasAnySpotlight && !isFocused;
              const isFlashed =
                (focusedRange && leaf.inRange && flashedRange) ||
                (!focusedRange && flashedSpanId === span.span_id);

              const hlBg = highlightEnabled
                ? isHuman
                  ? 'var(--human-hl-bg)'
                  : 'var(--ai-hl-bg)'
                : 'transparent';

              const focusedBg = focusedRange
                ? 'var(--accent-soft)'
                : isHuman
                  ? 'var(--human-hl-bg)'
                  : 'var(--ai-hl-bg)';

              const activeRing = isFocused
                ? focusedRange
                  ? '0 0 0 1.5px var(--accent)'
                  : isHuman
                    ? '0 0 0 1.5px var(--human-hl-border)'
                    : '0 0 0 1.5px var(--ai-hl-border)'
                : 'none';

              const contentNode = leaf.bold ? (
                <strong className="font-semibold">{leaf.text}</strong>
              ) : (
                leaf.text
              );

              return (
                <span
                  key={`${span.span_id}-${pIdx}-${sIdx}-${lIdx}`}
                  data-span-id={span.span_id}
                  data-origin={span.origin_type}
                  data-char-start={leaf.startChar}
                  data-char-end={leaf.endChar}
                  data-raw-start={leaf.rawStartChar}
                  data-raw-end={leaf.rawEndChar}
                  data-range-focused={focusedRange && leaf.inRange ? 'true' : undefined}
                  onClick={(e) => {
                    if (!allowSingleClickSpan) return;
                    e.stopPropagation();
                    onSpanClick(span, e.currentTarget);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onSpanDoubleClick(span);
                  }}
                  className={`span-multiline-hl ${
                    !isArchived && allowSingleClickSpan ? 'cursor-pointer' : isArchived ? '' : 'cursor-text'
                  } ${isDimmed ? 'span-spotlight-dim' : 'span-spotlight-active'} ${
                    isFlashed ? 'anim-raw-flash' : ''
                  }`}
                  style={{
                    backgroundColor: isFocused ? focusedBg : hlBg,
                    boxShadow: activeRing,
                    color: 'var(--text-primary)',
                  }}
                >
                  {contentNode}
                </span>
              );
            });
          })}
        </React.Fragment>
      );
    });

  return (
    <article
      ref={articleRef}
      onMouseUp={handleMouseUp}
      className="selectable-text space-y-3.5 text-[14.5px] leading-[1.95]"
    >
      {blocks.map((block, bIdx) => {
        switch (block.kind) {
          case 'h1': {
            const dimBlock = hasAnySpotlight && !piecesOverlapSpotlight(block.pieces);
            return (
              <h1
                key={bIdx}
                className={`pt-1 pb-0.5 text-[19px] leading-snug font-bold tracking-tight ${
                  dimBlock ? 'span-spotlight-dim' : ''
                }`}
                style={{ color: 'var(--text-primary)' }}
              >
                {renderPieces(block.pieces)}
              </h1>
            );
          }
          case 'h2': {
            const dimBlock = hasAnySpotlight && !piecesOverlapSpotlight(block.pieces);
            return (
              <h2
                key={bIdx}
                className={`pt-2 text-[16px] leading-snug font-semibold ${
                  dimBlock ? 'span-spotlight-dim' : ''
                }`}
                style={{ color: 'var(--text-primary)' }}
              >
                {renderPieces(block.pieces)}
              </h2>
            );
          }
          case 'h3': {
            const dimBlock = hasAnySpotlight && !piecesOverlapSpotlight(block.pieces);
            return (
              <h3
                key={bIdx}
                className={`pt-1.5 text-[14.5px] leading-snug font-semibold ${
                  dimBlock ? 'span-spotlight-dim' : ''
                }`}
                style={{ color: 'var(--text-primary)' }}
              >
                {renderPieces(block.pieces)}
              </h3>
            );
          }
          case 'blockquote': {
            const dimBlock = hasAnySpotlight && !piecesOverlapSpotlight(block.pieces);
            return (
              <blockquote
                key={bIdx}
                className={`border-l-2 pl-3.5 italic opacity-90 ${dimBlock ? 'span-spotlight-dim' : ''}`}
                style={{ borderColor: 'var(--accent)', color: 'var(--text-secondary)' }}
              >
                {renderPieces(block.pieces)}
              </blockquote>
            );
          }
          case 'ul':
            return (
              <ul key={bIdx} className="list-disc space-y-1.5 pl-5">
                {block.items.map((item, i) => {
                  const dimItem = hasAnySpotlight && !piecesOverlapSpotlight(item);
                  return (
                    <li key={i} className={dimItem ? 'span-spotlight-dim' : ''}>
                      {renderPieces(item)}
                    </li>
                  );
                })}
              </ul>
            );
          case 'ol':
            return (
              <ol key={bIdx} className="list-decimal space-y-1.5 pl-5">
                {block.items.map((item, i) => {
                  const dimItem = hasAnySpotlight && !piecesOverlapSpotlight(item);
                  return (
                    <li key={i} className={dimItem ? 'span-spotlight-dim' : ''}>
                      {renderPieces(item)}
                    </li>
                  );
                })}
              </ol>
            );
          case 'p':
          default: {
            const dimBlock = hasAnySpotlight && !piecesOverlapSpotlight(block.pieces);
            return (
              <p
                key={bIdx}
                className={dimBlock ? 'span-spotlight-dim' : ''}
                style={{ textIndent: '2em' }}
              >
                {renderPieces(block.pieces)}
              </p>
            );
          }
        }
      })}
    </article>
  );
};
