import React, { useMemo, useState } from 'react';
import { Check, X } from 'lucide-react';
import type { Capsule, Link } from '../types/domain';

export const CANVAS_CARD_W = 264;
const DEFAULT_CARD_H = 116;

export interface LinkDraftPreview {
  sourceId: string;
  port: 'right' | 'bottom';
  toX: number;
  toY: number;
}

interface LinkLayerProps {
  capsules: Capsule[];
  links: Link[];
  heightMap: Record<string, number>;
  dragOverrides: Record<string, { x: number; y: number }>;
  preview: LinkDraftPreview | null;
  readOnly: boolean;
  recentlyAddedIds: string[];
  recentlySolidifiedId: string | null;
  flashingDupId: string | null;
  synthesizing: boolean;
  onEditLink: (link: Link, midX: number, midY: number) => void;
  onConfirmLink: (link: Link) => void;
  onDisconnectLink: (link: Link) => void;
  onLinkContextMenu: (e: React.MouseEvent, link: Link, midX: number, midY: number) => void;
}

function getCardRect(
  cap: Capsule,
  heightMap: Record<string, number>,
  dragOverrides: Record<string, { x: number; y: number }>
) {
  const pos = dragOverrides[cap.capsule_id];
  const x = pos ? pos.x : cap.pos_x;
  const y = pos ? pos.y : cap.pos_y;
  const h = heightMap[cap.capsule_id] ?? DEFAULT_CARD_H;
  return { x, y, w: CANVAS_CARD_W, h, cx: x + CANVAS_CARD_W / 2, cy: y + h / 2 };
}

/**
 * Compute edge intersection point on card border along vector from center toward target point.
 */
function edgePoint(
  rect: { x: number; y: number; w: number; h: number; cx: number; cy: number },
  targetX: number,
  targetY: number
): { x: number; y: number } {
  const dx = targetX - rect.cx;
  const dy = targetY - rect.cy;
  if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return { x: rect.cx, y: rect.cy };
  const hw = rect.w / 2 + 2;
  const hh = rect.h / 2 + 2;
  const tx = Math.abs(dx) > 0.001 ? hw / Math.abs(dx) : Infinity;
  const ty = Math.abs(dy) > 0.001 ? hh / Math.abs(dy) : Infinity;
  const t = Math.min(tx, ty);
  return { x: rect.cx + dx * t, y: rect.cy + dy * t };
}

/**
 * Unbounded SVG Link Layer:
 * - Uses ResizeObserver real heights so arrows hug card borders cleanly
 * - Bidirectional pairs (A->B and B->A) offset along normal by ±26px so dual lanes NEVER overlap
 * - Exact anchor port origin (`right` or `bottom`) for live manual drag preview
 * - Hover solid link pill reveals quick `×` disconnect; dashed AI links show inline `✓`/`✕`
 * - Emerald teal light vein pulse along confirmed solid links during article synthesis
 */
export const LinkLayer: React.FC<LinkLayerProps> = ({
  capsules,
  links,
  heightMap,
  dragOverrides,
  preview,
  readOnly,
  recentlyAddedIds,
  recentlySolidifiedId,
  flashingDupId,
  synthesizing,
  onEditLink,
  onConfirmLink,
  onDisconnectLink,
  onLinkContextMenu,
}) => {
  const [hoveredLinkId, setHoveredLinkId] = useState<string | null>(null);

  const capMap = useMemo(
    () => new Map(capsules.map((c) => [c.capsule_id, c])),
    [capsules]
  );

  // Detect bidirectional edge pairs (A->B & B->A)
  const pairSet = useMemo(() => {
    const s = new Set<string>();
    for (const l of links) {
      if (l.confirm_status !== 'DISCONNECTED') {
        s.add(`${l.source_capsule_id}::${l.target_capsule_id}`);
      }
    }
    return s;
  }, [links]);

  const computedLinks = useMemo(() => {
    return links
      .filter((l) => l.confirm_status !== 'DISCONNECTED')
      .map((l, idx) => {
        const src = capMap.get(l.source_capsule_id);
        const tgt = capMap.get(l.target_capsule_id);
        if (!src || !tgt) return null;

        const r1 = getCardRect(src, heightMap, dragOverrides);
        const r2 = getCardRect(tgt, heightMap, dragOverrides);
        const p1 = edgePoint(r1, r2.cx, r2.cy);
        const p2 = edgePoint(r2, r1.cx, r1.cy);

        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const dist = Math.hypot(dx, dy) || 1;
        // Unit normal perpendicular to direction
        const nx = -dy / dist;
        const ny = dx / dist;

        const isBidirectional = pairSet.has(`${l.target_capsule_id}::${l.source_capsule_id}`);
        const curveOffset = isBidirectional ? 28 : Math.min(20, dist * 0.08);

        const ctrlX = (p1.x + p2.x) / 2 + nx * curveOffset;
        const ctrlY = (p1.y + p2.y) / 2 + ny * curveOffset;

        // Quadratic Bezier midpoint at t = 0.5
        const midX = 0.25 * p1.x + 0.5 * ctrlX + 0.25 * p2.x;
        const midY = 0.25 * p1.y + 0.5 * ctrlY + 0.25 * p2.y;

        const d = `M ${p1.x} ${p1.y} Q ${ctrlX} ${ctrlY} ${p2.x} ${p2.y}`;
        return { link: l, d, midX, midY, idx };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [capMap, dragOverrides, heightMap, links, pairSet]);

  const previewPath = useMemo(() => {
    if (!preview) return null;
    const src = capMap.get(preview.sourceId);
    if (!src) return null;
    const r = getCardRect(src, heightMap, dragOverrides);
    const sx = preview.port === 'right' ? r.x + r.w : r.cx;
    const sy = preview.port === 'right' ? r.cy : r.y + r.h;
    const mx = (sx + preview.toX) / 2;
    const my = (sy + preview.toY) / 2;
    const cx = preview.port === 'right' ? mx : sx;
    const cy = preview.port === 'right' ? sy : my;
    return `M ${sx} ${sy} Q ${cx} ${cy} ${preview.toX} ${preview.toY}`;
  }, [capMap, dragOverrides, heightMap, preview]);

  return (
    <>
      {/* Unbounded SVG layer (overflow: visible so links work at any negative/large coordinates) */}
      <svg
        className="pointer-events-none absolute top-0 left-0 h-[1px] w-[1px] overflow-visible"
        style={{ zIndex: 5 }}
      >
        <defs>
          <marker
            id="arrow-human"
            viewBox="0 0 10 10"
            refX="8.5"
            refY="5"
            markerWidth="6.5"
            markerHeight="6.5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--human-solid)" />
          </marker>
          <marker
            id="arrow-ai"
            viewBox="0 0 10 10"
            refX="8.5"
            refY="5"
            markerWidth="6.5"
            markerHeight="6.5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--ai-color)" />
          </marker>
          <marker
            id="arrow-accent"
            viewBox="0 0 10 10"
            refX="8.5"
            refY="5"
            markerWidth="6.5"
            markerHeight="6.5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--accent)" />
          </marker>
        </defs>

        {computedLinks.map(({ link, d, idx }) => {
          const isSuggested = link.confirm_status === 'AI_SUGGESTED';
          const isGrowing = recentlyAddedIds.includes(link.link_id);
          const isSolidifying = recentlySolidifiedId === link.link_id;
          const isFlashing = flashingDupId === link.link_id;

          return (
            <g key={link.link_id}>
              <path
                d={d}
                fill="none"
                data-has-label={link.relation_label.trim() ? 'true' : 'false'}
                data-link-idx={idx}
                stroke={isSuggested ? 'var(--ai-color)' : 'var(--human-solid)'}
                strokeWidth={isSuggested ? 1.85 : 2}
                strokeDasharray={isSuggested ? '6 5' : undefined}
                markerEnd={isSuggested ? 'url(#arrow-ai)' : 'url(#arrow-human)'}
                className={
                  isFlashing
                    ? 'anim-link-dup-flash'
                    : isGrowing
                      ? 'anim-link-grow'
                      : isSolidifying
                        ? 'anim-link-solidify'
                        : isSuggested
                          ? 'anim-dash-flow'
                          : ''
                }
                opacity={isSuggested ? 0.85 : 0.88}
              />

              {/* Emerald teal synthesis vein light pulse along confirmed solid links (PSD-008 / F005) */}
              {synthesizing && !isSuggested && (
                <path
                  d={d}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth={3}
                  strokeLinecap="round"
                  className="anim-synth-vein"
                  style={{ animationDelay: `${idx * 110}ms` }}
                />
              )}
            </g>
          );
        })}

        {/* Live manual link drag preview */}
        {previewPath && (
          <path
            d={previewPath}
            fill="none"
            stroke="var(--accent)"
            strokeWidth={2}
            strokeDasharray="5 4"
            markerEnd="url(#arrow-accent)"
          />
        )}
      </svg>

      {/* Relation word pills layer (HTML for crisp typography, zero wrapping, interactive controls) */}
      <div className="pointer-events-none absolute top-0 left-0" style={{ zIndex: 15 }}>
        {computedLinks.map(({ link, midX, midY }) => {
          const isSuggested = link.confirm_status === 'AI_SUGGESTED';
          const isHovered = hoveredLinkId === link.link_id;
          const isEmptyLabel = link.relation_label.trim() === '';

          return (
            <div
              key={link.link_id}
              style={{ left: midX, top: midY }}
              onMouseEnter={() => setHoveredLinkId(link.link_id)}
              onMouseLeave={() => setHoveredLinkId(null)}
              onMouseDown={(e) => e.stopPropagation()}
              onContextMenu={(e) => {
                if (readOnly) return;
                e.preventDefault();
                e.stopPropagation();
                onLinkContextMenu(e, link, midX, midY);
              }}
              className={`pointer-events-auto absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center gap-1 ${
                isEmptyLabel ? 'min-h-[26px] min-w-[26px] p-1' : 'p-1'
              }`}
            >
              {isEmptyLabel ? (
                /* Empty order-only link: clean arrow by default; hover fades in subtle dot to edit/disconnect */
                !readOnly && (isHovered || isSuggested) ? (
                  <button
                    type="button"
                    aria-label="设置关系词"
                    onClick={() => onEditLink(link, midX, midY)}
                    className="anim-pop-in flex h-4 w-4 cursor-pointer items-center justify-center rounded-full border transition-transform hover:scale-115"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: isSuggested ? 'var(--ai-color)' : 'var(--human-solid)',
                      boxShadow: 'var(--shadow-card)',
                    }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        backgroundColor: isSuggested ? 'var(--ai-color)' : 'var(--human-solid)',
                      }}
                    />
                  </button>
                ) : null
              ) : (
                <button
                  type="button"
                  disabled={readOnly}
                  data-link-pill="true"
                  data-link-suggested={isSuggested ? 'true' : 'false'}
                  onClick={() => onEditLink(link, midX, midY)}
                  className="cursor-pointer whitespace-nowrap shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-transform hover:scale-105 disabled:cursor-default"
                  style={
                    isSuggested
                      ? {
                          backgroundColor: 'var(--ai-pill-bg)',
                          borderColor: 'var(--ai-pill-border)',
                          color: 'var(--ai-color)',
                        }
                      : {
                          backgroundColor: 'var(--human-pill-bg)',
                          borderColor: 'transparent',
                          color: 'var(--human-pill-text)',
                        }
                  }
                >
                  {link.relation_label}
                </button>
              )}

              {/* Inline ✓ / ✕ for AI dashed suggestions */}
              {!readOnly && isSuggested && (
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    title="确认关系"
                    aria-label="确认关系"
                    onClick={() => onConfirmLink(link)}
                    className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border transition-transform hover:scale-110"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--accent)',
                      color: 'var(--accent)',
                    }}
                  >
                    <Check size={11} />
                  </button>
                  <button
                    type="button"
                    title="断开"
                    aria-label="断开"
                    onClick={() => onDisconnectLink(link)}
                    className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border transition-transform hover:scale-110"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    <X size={11} />
                  </button>
                </div>
              )}

              {/* Hover fade-in × quick disconnect for confirmed solid links (F003) */}
              {!readOnly && !isSuggested && isHovered && (
                <button
                  type="button"
                  title="断开"
                  aria-label="断开"
                  onClick={() => onDisconnectLink(link)}
                  className="anim-pop-in flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border transition-colors hover:bg-[var(--danger-soft)]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--danger)',
                  }}
                >
                  <X size={11} />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
};
