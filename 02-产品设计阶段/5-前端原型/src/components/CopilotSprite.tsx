import React from 'react';

export type SpriteMood = 'idle' | 'thinking' | 'curious' | 'celebrate' | 'offline';

interface CopilotSpriteProps {
  mood?: SpriteMood;
  size?: number;
  className?: string;
}

/**
 * Muse / Grok Bot / Hermes inspired restrained living geometric micro-sprite.
 * Appears strictly at AI touchpoints, gap badges, connection status, and empty article synthesis.
 */
export const CopilotSprite: React.FC<CopilotSpriteProps> = ({
  mood = 'idle',
  size = 20,
  className = '',
}) => {
  const accentColor =
    mood === 'offline'
      ? 'var(--text-muted)'
      : mood === 'curious'
        ? 'var(--ai-color)'
        : 'var(--accent)';

  const bodyAnim =
    mood === 'celebrate'
      ? { animation: 'sprite-bounce 420ms var(--ease-spring-jelly) 1' }
      : mood === 'thinking'
        ? { animation: 'soft-breathe 1.1s ease-in-out infinite' }
        : undefined;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={`shrink-0 ${className}`}
      style={bodyAnim}
      aria-hidden="true"
    >
      {/* Tiny floating spark antenna */}
      <circle
        cx="12"
        cy="3.2"
        r={mood === 'thinking' || mood === 'curious' ? 1.7 : 1.3}
        fill={accentColor}
        opacity={mood === 'offline' ? 0.45 : 0.95}
      />
      {/* Rounded tactile capsule head */}
      <rect
        x="3.5"
        y="6.2"
        width="17"
        height="13.5"
        rx="6.75"
        fill="var(--bg-surface)"
        stroke={accentColor}
        strokeWidth="1.65"
      />
      {/* Expressive minimalist eyes */}
      {mood === 'celebrate' ? (
        <>
          <path d="M8.1 13.4c.7-1.1 1.7-1.1 2.4 0" stroke={accentColor} strokeWidth="1.6" strokeLinecap="round" />
          <path d="M13.5 13.4c.7-1.1 1.7-1.1 2.4 0" stroke={accentColor} strokeWidth="1.6" strokeLinecap="round" />
        </>
      ) : mood === 'curious' ? (
        <>
          <circle cx="9.2" cy="12.7" r="1.25" fill={accentColor} />
          <circle cx="15" cy="12.2" r="1.6" fill={accentColor} />
        </>
      ) : mood === 'offline' ? (
        <>
          <line x1="8" y1="13" x2="10.4" y2="13" stroke={accentColor} strokeWidth="1.5" strokeLinecap="round" />
          <line x1="13.6" y1="13" x2="16" y2="13" stroke={accentColor} strokeWidth="1.5" strokeLinecap="round" />
        </>
      ) : (
        <g style={{ transformOrigin: '12px 13px', animation: 'sprite-blink 4.8s ease-in-out infinite' }}>
          <rect
            x={mood === 'thinking' ? '8.8' : '8.2'}
            y="11.4"
            width="2.1"
            height="3.1"
            rx="1.05"
            fill={accentColor}
          />
          <rect
            x={mood === 'thinking' ? '14.2' : '13.7'}
            y="11.4"
            width="2.1"
            height="3.1"
            rx="1.05"
            fill={accentColor}
          />
        </g>
      )}
    </svg>
  );
};
