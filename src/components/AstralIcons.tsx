import { useId } from 'react';
import type { MeritSkillId, MeritTier } from '../game/types';

interface AstralSkillLogoProps {
  id: MeritSkillId;
  size?: number;
  accentHex?: string;
}

export function AstralSkillLogo({
  id,
  size = 34,
  accentHex = '#18181B',
}: AstralSkillLogoProps) {
  const uid = useId();
  const safeId = uid.replace(/:/g, '');
  const prismGradId = `astral-prism-${id}-${safeId}`;
  const glowId = `astral-glow-${id}-${safeId}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 44 44"
      fill="none"
      aria-hidden="true"
      className="overflow-visible"
    >
      <defs>
        <linearGradient id={prismGradId} x1="0" y1="0" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={accentHex} />
          <stop offset="55%" stopColor="#0E0E10" />
          <stop offset="100%" stopColor={accentHex} />
        </linearGradient>
        <filter id={glowId} x="-35%" y="-35%" width="170%" height="170%">
          <feDropShadow dx="0" dy="1.5" stdDeviation="1.4" floodColor={accentHex} floodOpacity="0.45" />
        </filter>
      </defs>

      <g filter={`url(#${glowId})`}>
        {id === 'vitality' && (
          <>
            <polygon
              points="22,4 37,13 37,31 22,40 7,31 7,13"
              fill={accentHex}
              fillOpacity="0.16"
              stroke="#0E0E10"
              strokeWidth="2.3"
              strokeLinejoin="round"
            />
            <polygon
              points="22,9 32,15 32,29 22,35 12,29 12,15"
              stroke={accentHex}
              strokeWidth="1.6"
              fill="#FFFFFF"
              fillOpacity="0.85"
            />
            <path
              d="M22 14v16M14 22h16"
              stroke="#0E0E10"
              strokeWidth="3.1"
              strokeLinecap="round"
            />
            <circle cx="22" cy="22" r="2.8" fill={accentHex} stroke="#0E0E10" strokeWidth="1.4" />
          </>
        )}

        {id === 'might' && (
          <>
            <polygon
              points="22,3 27,16 40,22 27,28 22,41 17,28 4,22 17,16"
              fill={accentHex}
              fillOpacity="0.2"
              stroke="#0E0E10"
              strokeWidth="2.3"
              strokeLinejoin="round"
            />
            <polygon
              points="22,10 25,19 34,22 25,25 22,34 19,25 10,22 19,19"
              fill="#FFFFFF"
              stroke={accentHex}
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <circle cx="22" cy="22" r="3" fill="#0E0E10" />
          </>
        )}

        {id === 'haste' && (
          <>
            <circle
              cx="22"
              cy="22"
              r="16.5"
              fill={accentHex}
              fillOpacity="0.14"
              stroke="#0E0E10"
              strokeWidth="2.2"
              strokeDasharray="6 3.2"
            />
            <circle cx="22" cy="22" r="12" stroke={accentHex} strokeWidth="1.5" fill="#FFFFFF" fillOpacity="0.7" />
            <path
              d="M25 8L13 23h8l-3 13 13-16h-8.5L25 8z"
              fill={accentHex}
              stroke="#0E0E10"
              strokeWidth="2.1"
              strokeLinejoin="round"
            />
          </>
        )}

        {id === 'velocity' && (
          <>
            <polygon
              points="18,8 39,22 18,36 24,22"
              fill={accentHex}
              fillOpacity="0.22"
              stroke="#0E0E10"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <path
              d="M5 14h15M4 22h24M8 30h14"
              stroke="#0E0E10"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            <polygon
              points="26,15 38,22 26,29 29.5,22"
              fill="#FFFFFF"
              stroke="#0E0E10"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </>
        )}

        {id === 'amplitude' && (
          <>
            <circle
              cx="22"
              cy="22"
              r="17"
              stroke={accentHex}
              strokeWidth="2.1"
              fill={accentHex}
              fillOpacity="0.12"
            />
            <circle
              cx="22"
              cy="22"
              r="11"
              fill="#FFFFFF"
              stroke="#0E0E10"
              strokeWidth="2.2"
            />
            <path
              d="M22 4v6M22 34v6M4 22h6M34 22h6"
              stroke="#0E0E10"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <circle cx="22" cy="22" r="4.2" fill={accentHex} stroke="#0E0E10" strokeWidth="1.6" />
          </>
        )}

        {id === 'compression' && (
          <>
            <rect
              x="6"
              y="6"
              width="32"
              height="32"
              stroke="#0E0E10"
              strokeWidth="2"
              strokeDasharray="4 3"
              fill={accentHex}
              fillOpacity="0.1"
            />
            <rect
              x="14"
              y="14"
              width="16"
              height="16"
              fill="#FFFFFF"
              stroke="#0E0E10"
              strokeWidth="2.5"
            />
            <path
              d="M7 7l6 6M37 7l-6 6M7 37l6-6M37 37l-6-6"
              stroke="#0E0E10"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <rect x="19" y="19" width="6" height="6" fill="#0E0E10" />
          </>
        )}

        {id === 'siphon' && (
          <>
            <circle
              cx="22"
              cy="22"
              r="16.5"
              fill={accentHex}
              fillOpacity="0.14"
              stroke={accentHex}
              strokeWidth="1.8"
            />
            <path
              d="M22 7C13 7 7 13.5 7 22c0 8.5 6.5 15 15 15s15-6.5 15-15"
              stroke="#0E0E10"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <path
              d="M22 12c-5.5 0-10 4.5-10 10s4.5 10 10 10 10-4.5 10-10"
              stroke={accentHex}
              strokeWidth="2.3"
              strokeLinecap="round"
            />
            <circle cx="22" cy="22" r="4.5" fill="#0E0E10" />
            <circle cx="34.5" cy="11" r="3" fill={accentHex} stroke="#0E0E10" strokeWidth="1.6" />
          </>
        )}

        {id === 'pact_swarm' && (
          <>
            <polygon
              points="22,6 29,18 15,18"
              fill={accentHex}
              stroke="#0E0E10"
              strokeWidth="2.1"
              strokeLinejoin="round"
            />
            <polygon
              points="12,21 19,33 5,33"
              fill="#FFFFFF"
              stroke="#0E0E10"
              strokeWidth="2.1"
              strokeLinejoin="round"
            />
            <polygon
              points="32,21 39,33 25,33"
              fill="#FFFFFF"
              stroke="#0E0E10"
              strokeWidth="2.1"
              strokeLinejoin="round"
            />
            <circle cx="22" cy="24" r="3.4" fill="#0E0E10" />
          </>
        )}

        {id === 'pact_ascension' && (
          <>
            <polygon
              points="22,4 38,22 22,40 6,22"
              fill={accentHex}
              fillOpacity="0.18"
              stroke="#0E0E10"
              strokeWidth="2.3"
              strokeLinejoin="round"
            />
            <polygon
              points="22,10 31,22 22,34 13,22"
              fill="#FFFFFF"
              stroke={accentHex}
              strokeWidth="1.6"
            />
            <path
              d="M22 30V14M16 19l6-6 6 6"
              stroke="#0E0E10"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        )}

        {id === 'pact_void' && (
          <>
            <polygon
              points="22,5 37,33 7,33"
              fill={accentHex}
              fillOpacity="0.18"
              stroke="#0E0E10"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <polygon
              points="22,39 37,11 7,11"
              fill="#FFFFFF"
              fillOpacity="0.72"
              stroke="#0E0E10"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <circle cx="22" cy="22" r="4.2" fill={accentHex} stroke="#0E0E10" strokeWidth="1.8" />
          </>
        )}
      </g>
    </svg>
  );
}

interface MeritOrbVisualProps {
  tier: MeritTier;
  size?: number;
}

export function MeritOrbVisual({ tier, size = 24 }: MeritOrbVisualProps) {
  const palette =
    tier === 'ultimate'
      ? {
          core: 'rgba(217,70,239,0.92)',
          mid: 'rgba(168,85,247,0.72)',
          aura: 'rgba(168,85,247,0.34)',
          ink: '#4A044E',
        }
      : tier === 'powerful'
        ? {
            core: 'rgba(56,189,248,0.94)',
            mid: 'rgba(14,165,233,0.72)',
            aura: 'rgba(139,92,246,0.28)',
            ink: '#0C4A6E',
          }
        : {
            core: 'rgba(45,212,191,0.92)',
            mid: 'rgba(16,185,129,0.72)',
            aura: 'rgba(139,92,246,0.26)',
            ink: '#064E3B',
          };

  const glyphSize = Math.max(10, Math.round(size * 0.56));

  return (
    <span
      className="relative inline-flex items-center justify-center rounded-full shrink-0"
      style={{
        width: size,
        height: size,
        background: `radial-gradient(circle, ${palette.core} 0%, ${palette.mid} 42%, ${palette.aura} 72%, rgba(167,139,250,0) 100%)`,
        boxShadow: `0 0 ${Math.round(size * 0.5)}px ${palette.mid}`,
      }}
    >
      {/* Crisp double-struck / outlined "M" emblem */}
      <svg
        width={glyphSize}
        height={glyphSize}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="relative z-10"
      >
        <path
          d="M4.5 19V5h2.3L12 14.5 17.2 5h2.3v14"
          stroke={palette.ink}
          strokeWidth="1.4"
          strokeLinecap="square"
          strokeLinejoin="miter"
        />
        <path
          d="M6.6 19V7.8M17.4 19V7.8M3.2 5h4.2M16.6 5h4.2M3.2 19h4.4M16.4 19h4.4"
          stroke={palette.ink}
          strokeWidth="1.15"
          strokeLinecap="square"
        />
      </svg>
    </span>
  );
}
