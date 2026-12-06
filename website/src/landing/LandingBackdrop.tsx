import React from 'react';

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

// Coordinates live in a 1440 × 900 frame; `slice` keeps them proportional on any desktop size
const CARDS: FragmentCard[] = [
  { x: 56, y: 124, w: 168, h: 76, rot: -3, lines: [0.82, 0.58], from: [224, 162], c1: [276, 170], c2: [250, 360], to: [312, 392] },
  { x: 88, y: 430, w: 152, h: 66, rot: 2, lines: [0.78, 0.5], from: [240, 463], c1: [272, 463], c2: [282, 482], to: [312, 486] },
  { x: 44, y: 694, w: 178, h: 80, rot: -1.5, lines: [0.86, 0.66, 0.4], from: [222, 734], c1: [276, 730], c2: [270, 662], to: [312, 640] },
  { x: 1218, y: 150, w: 166, h: 72, rot: 2.5, lines: [0.8, 0.54], from: [1218, 186], c1: [1164, 196], c2: [1190, 372], to: [1128, 404] },
  { x: 1196, y: 474, w: 172, h: 80, rot: -2, lines: [0.84, 0.62, 0.36], from: [1196, 514], c1: [1166, 514], c2: [1158, 520], to: [1128, 522] },
  { x: 1234, y: 722, w: 150, h: 64, rot: 1.5, lines: [0.74, 0.48], from: [1234, 754], c1: [1180, 752], c2: [1172, 686], to: [1128, 668] },
];

/**
 * Landing backdrop: the app's own canvas dot grid, fading toward the edges, with a few faint
 * inspiration capsules drifting in the margins and thin links converging on the product preview.
 * Static, theme-aware (CSS variables only), and non-interactive.
 */
export const LandingBackdrop: React.FC = () => (
  <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
    <div className="landing-dot-field absolute inset-0" />

    <svg
      className="absolute inset-0 hidden h-full w-full lg:block"
      viewBox="0 0 1440 900"
      preserveAspectRatio="xMidYMid slice"
    >
      {CARDS.map((card, i) => (
        <path
          key={`link-${i}`}
          d={`M ${card.from[0]} ${card.from[1]} C ${card.c1[0]} ${card.c1[1]}, ${card.c2[0]} ${card.c2[1]}, ${card.to[0]} ${card.to[1]}`}
          fill="none"
          stroke="var(--accent)"
          strokeOpacity={0.26}
          strokeWidth={1.2}
          strokeDasharray="3 5"
          strokeLinecap="round"
        />
      ))}

      {CARDS.map((card, i) => (
        <g
          key={`card-${i}`}
          transform={`rotate(${card.rot} ${card.x + card.w / 2} ${card.y + card.h / 2})`}
        >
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
      ))}

      {CARDS.map((card, i) => (
        <circle
          key={`anchor-${i}`}
          cx={card.from[0]}
          cy={card.from[1]}
          r={3}
          fill="var(--bg-surface)"
          stroke="var(--accent)"
          strokeOpacity={0.5}
          strokeWidth={1.4}
        />
      ))}
    </svg>
  </div>
);
