import React, { useEffect, useState } from 'react';

interface FragmentCard {
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  lines: number[]; // width ratio of each text line
  /** Anchor on the card edge where the link leaves, and where it heads toward the preview */
  from: [number, number];
  to: [number, number];
  c1: [number, number];
  c2: [number, number];
}

// Coordinates live in a 1440 × 820 frame anchored BELOW the top header (`top-16`),
// using `meet` so top cards never clip upward into the `FuWrite` / `@fufu` header at any aspect ratio.
const CARDS: FragmentCard[] = [
  { x: 40, y: 108, w: 164, h: 74, rot: -2.8, lines: [0.82, 0.58], from: [204, 145], c1: [262, 156], c2: [244, 316], to: [308, 344] },
  { x: 64, y: 374, w: 150, h: 66, rot: 2, lines: [0.78, 0.5], from: [214, 407], c1: [256, 407], c2: [272, 424], to: [308, 430] },
  { x: 36, y: 618, w: 174, h: 78, rot: -1.5, lines: [0.86, 0.66, 0.4], from: [210, 657], c1: [266, 652], c2: [264, 594], to: [308, 574] },
  { x: 1236, y: 128, w: 164, h: 72, rot: 2.5, lines: [0.8, 0.54], from: [1236, 164], c1: [1178, 174], c2: [1196, 326], to: [1132, 356] },
  { x: 1218, y: 410, w: 168, h: 78, rot: -2, lines: [0.84, 0.62, 0.36], from: [1218, 449], c1: [1176, 449], c2: [1166, 456], to: [1132, 460] },
  { x: 1244, y: 642, w: 150, h: 64, rot: 1.5, lines: [0.74, 0.48], from: [1244, 674], c1: [1188, 672], c2: [1178, 616], to: [1132, 598] },
];

// Staggered start so the six streams never pulse in unison
const SPARK_DELAYS = [0, 2.6, 1.2, 3.4, 0.6, 2];

function pathOf(card: FragmentCard): string {
  return `M ${card.from[0]} ${card.from[1]} C ${card.c1[0]} ${card.c1[1]}, ${card.c2[0]} ${card.c2[1]}, ${card.to[0]} ${card.to[1]}`;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

/**
 * Landing backdrop: the app's own canvas dot grid, fading toward the edges, with a few faint
 * inspiration capsules drifting in the margins below the header. Dashed links flow from each
 * capsule into the product preview, and a small spark travels along them now and then.
 */
export const LandingBackdrop: React.FC = () => {
  const reducedMotion = usePrefersReducedMotion();

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="landing-dot-field absolute inset-0" />

      <svg
        className="absolute inset-x-0 bottom-0 top-16 hidden h-[calc(100%-4rem)] w-full lg:block"
        viewBox="0 0 1440 820"
        preserveAspectRatio="xMidYMid meet"
      >
        {CARDS.map((card, i) => (
          <path
            key={`link-${i}`}
            d={pathOf(card)}
            fill="none"
            stroke="var(--accent)"
            strokeOpacity={0.3}
            strokeWidth={1.2}
            strokeDasharray="3 5"
            strokeLinecap="round"
            className="landing-link-flow"
            style={{ animationDelay: `${-i * 0.35}s` }}
          />
        ))}

        {!reducedMotion &&
          CARDS.map((card, i) => (
            <circle key={`spark-${i}`} r={2.6} fill="var(--accent)" opacity={0}>
              <animateMotion
                dur="5.6s"
                begin={`${SPARK_DELAYS[i]}s`}
                repeatCount="indefinite"
                path={pathOf(card)}
                keyPoints="0;0;1;1"
                keyTimes="0;0.15;0.55;1"
                calcMode="spline"
                keySplines="0 0 1 1;0.4 0 0.2 1;0 0 1 1"
              />
              <animate
                attributeName="opacity"
                dur="5.6s"
                begin={`${SPARK_DELAYS[i]}s`}
                repeatCount="indefinite"
                values="0;0;0.75;0.75;0;0"
                keyTimes="0;0.15;0.22;0.48;0.55;1"
              />
            </circle>
          ))}

        {CARDS.map((card, i) => (
          <g
            key={`card-${i}`}
            className="landing-card-drift"
            style={{ animationDelay: `${-i * 1.7}s`, animationDuration: `${9 + (i % 3)}s` }}
          >
            <g transform={`rotate(${card.rot} ${card.x + card.w / 2} ${card.y + card.h / 2})`}>
              <rect
                x={card.x}
                y={card.y}
                width={card.w}
                height={card.h}
                rx={12}
                fill="var(--bg-surface)"
                fillOpacity={0.72}
                stroke="var(--border-strong)"
                strokeWidth={1}
              />
              {card.lines.map((ratio, j) => (
                <rect
                  key={j}
                  x={card.x + 14}
                  y={card.y + 16 + j * 12}
                  width={(card.w - 28) * ratio}
                  height={4}
                  rx={2}
                  fill="var(--text-muted)"
                  fillOpacity={0.28}
                />
              ))}
              <rect
                x={card.x + 14}
                y={card.y + card.h - 20}
                width={34}
                height={10}
                rx={5}
                fill="var(--accent)"
                fillOpacity={0.12}
              />
            </g>
            <circle
              cx={card.from[0]}
              cy={card.from[1]}
              r={3}
              fill="var(--bg-surface)"
              stroke="var(--accent)"
              strokeOpacity={0.5}
              strokeWidth={1.4}
            />
          </g>
        ))}
      </svg>
    </div>
  );
};
