import { useRef, type ButtonHTMLAttributes, type CSSProperties, type PointerEvent, type ReactNode } from 'react';

export type ChromeCardTier = 'common' | 'rare' | 'epic' | 'variant' | 'ultimate';

export interface ChromeCardTint {
  baseBg: string;
  tintA: string;
  tintB: string;
  accent: string;
  tier?: ChromeCardTier;
}

export function getRarityChromeTint(tier: ChromeCardTier): ChromeCardTint {
  if (tier === 'ultimate') {
    return {
      baseBg: '#FFFBEB',
      tintA: 'rgba(245, 158, 11, 0.42)',
      tintB: 'rgba(250, 204, 21, 0.35)',
      accent: '#B45309',
      tier: 'ultimate',
    };
  }
  if (tier === 'variant') {
    return {
      baseBg: '#EEF2FF',
      tintA: 'rgba(99, 102, 241, 0.36)',
      tintB: 'rgba(56, 189, 248, 0.30)',
      accent: '#4338CA',
      tier: 'variant',
    };
  }
  if (tier === 'epic') {
    return {
      baseBg: '#F5F3FF',
      tintA: 'rgba(139, 92, 246, 0.38)',
      tintB: 'rgba(236, 72, 153, 0.28)',
      accent: '#7C3AED',
      tier: 'epic',
    };
  }
  if (tier === 'rare') {
    return {
      baseBg: '#EFF8FF',
      tintA: 'rgba(14, 165, 233, 0.35)',
      tintB: 'rgba(59, 130, 246, 0.30)',
      accent: '#0369A1',
      tier: 'rare',
    };
  }
  return {
    baseBg: '#F8F8F6',
    tintA: 'rgba(113, 113, 122, 0.22)',
    tintB: 'rgba(161, 161, 170, 0.28)',
    accent: '#3F3F46',
    tier: 'common',
  };
}

interface ChromeTiltCardProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'style'> {
  tint: ChromeCardTint;
  tier?: ChromeCardTier;
  stageClassName?: string;
  contentClassName?: string;
  children: ReactNode;
  style?: CSSProperties;
}

/**
 * Architectural metallic interactive card with rarity-scaled surface finishes
 * (Common brushed chrome -> Rare anodized -> Epic iridescent titanium -> Ultimate holographic gold)
 * and true GPU-only 3D perspective tilt + parallax depth on hover & press.
 * Entrance stagger animations live on the outer `.chrome-tilt-stage` wrapper so CSS
 * animation fill-mode never overrides the live 3D transform on the card itself.
 */
export function ChromeTiltCard({
  tint,
  tier,
  stageClassName = '',
  contentClassName = 'w-full h-full flex flex-row sm:flex-col items-stretch sm:items-center justify-between',
  children,
  className = '',
  style,
  onPointerMove,
  onPointerEnter,
  onPointerLeave,
  onPointerCancel,
  onPointerDown,
  onPointerUp,
  ...rest
}: ChromeTiltCardProps) {
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const resolvedTier: ChromeCardTier = tier ?? tint.tier ?? 'common';

  const updateTiltFromPointer = (e: PointerEvent<HTMLButtonElement>, pressBoost = false) => {
    const el = btnRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
    const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height) * 2 - 1));
    const tierMaxDeg =
      resolvedTier === 'ultimate'
        ? 17.5
        : resolvedTier === 'epic' || resolvedTier === 'variant'
          ? 15.5
          : resolvedTier === 'rare'
            ? 14
            : 12.5;
    const maxDeg = pressBoost ? tierMaxDeg + 3 : tierMaxDeg;
    const rx = (-ny * maxDeg).toFixed(2);
    const ry = (nx * maxDeg).toFixed(2);
    const gx = `${Math.round(((nx + 1) * 0.5) * 100)}%`;
    const gy = `${Math.round(((ny + 1) * 0.5) * 100)}%`;
    const shx = (-nx * (pressBoost ? 3 : 12)).toFixed(1);
    const shy = (pressBoost ? 2 : 10 - ny * 7).toFixed(1);

    el.dataset.tilting = 'true';
    el.style.setProperty('--rx', `${rx}deg`);
    el.style.setProperty('--ry', `${ry}deg`);
    el.style.setProperty('--gx', gx);
    el.style.setProperty('--gy', gy);
    el.style.setProperty('--shx', `${shx}px`);
    el.style.setProperty('--shy', `${shy}px`);
    el.style.setProperty('--glare-op', pressBoost ? '1' : resolvedTier === 'ultimate' ? '0.98' : '0.9');
    if (pressBoost) {
      el.style.setProperty('--tz', '-10px');
      el.style.setProperty('--scale', '0.97');
    } else {
      el.style.setProperty('--tz', resolvedTier === 'ultimate' ? '22px' : '15px');
      el.style.setProperty('--scale', resolvedTier === 'ultimate' ? '1.045' : '1.03');
    }
  };

  const resetTilt = () => {
    const el = btnRef.current;
    if (!el) return;
    el.dataset.tilting = 'false';
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
    el.style.setProperty('--gx', '24%');
    el.style.setProperty('--gy', '18%');
    el.style.setProperty('--shx', '0px');
    el.style.setProperty('--shy', '6px');
    el.style.setProperty('--glare-op', resolvedTier === 'ultimate' ? '0.58' : resolvedTier === 'epic' ? '0.45' : '0.32');
    el.style.setProperty('--tz', '0px');
    el.style.setProperty('--scale', '1');
  };

  const mergedStyle = {
    ...style,
    '--card-base': tint.baseBg,
    '--card-tint-a': tint.tintA,
    '--card-tint-b': tint.tintB,
    '--card-accent': tint.accent,
  } as CSSProperties;

  return (
    <div className={`chrome-tilt-stage ${stageClassName}`}>
      <button
        ref={btnRef}
        type="button"
        data-tier={resolvedTier}
        style={mergedStyle}
        onPointerEnter={(e) => {
          updateTiltFromPointer(e, e.buttons === 1);
          onPointerEnter?.(e);
        }}
        onPointerMove={(e) => {
          updateTiltFromPointer(e, e.buttons === 1);
          onPointerMove?.(e);
        }}
        onPointerDown={(e) => {
          updateTiltFromPointer(e, true);
          onPointerDown?.(e);
        }}
        onPointerUp={(e) => {
          updateTiltFromPointer(e, false);
          onPointerUp?.(e);
        }}
        onPointerLeave={(e) => {
          resetTilt();
          onPointerLeave?.(e);
        }}
        onPointerCancel={(e) => {
          resetTilt();
          onPointerCancel?.(e);
        }}
        className={`chrome-tilt-card cursor-pointer w-full h-full ${className}`}
        {...rest}
      >
        <span className="chrome-tilt-surface" aria-hidden="true">
          {(resolvedTier === 'epic' || resolvedTier === 'variant' || resolvedTier === 'ultimate') && (
            <span className="chrome-tilt-foil" />
          )}
          <span className="chrome-tilt-sheen" />
          <span className="chrome-tilt-grain" />
          {resolvedTier === 'ultimate' && <span className="chrome-tilt-corners" />}
        </span>
        <div className={`chrome-tilt-content ${contentClassName}`}>
          {children}
        </div>
      </button>
    </div>
  );
}

interface ChromeTiltButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  tiltDeg?: number;
  children: ReactNode;
}

/**
 * Lightweight tactile 3D tilt button for key CTAs, starter weapon buttons, and action triggers.
 */
export function ChromeTiltButton({
  tiltDeg = 8.5,
  children,
  className = '',
  disabled,
  onPointerEnter,
  onPointerMove,
  onPointerDown,
  onPointerUp,
  onPointerLeave,
  onPointerCancel,
  ...rest
}: ChromeTiltButtonProps) {
  const btnRef = useRef<HTMLButtonElement | null>(null);

  const updateTilt = (e: PointerEvent<HTMLButtonElement>, pressed: boolean) => {
    const el = btnRef.current;
    if (!el || disabled) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
    const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height) * 2 - 1));
    const maxD = pressed ? tiltDeg + 3 : tiltDeg;
    el.dataset.tilting = 'true';
    el.style.setProperty('--brx', `${(-ny * maxD).toFixed(2)}deg`);
    el.style.setProperty('--bry', `${(nx * maxD).toFixed(2)}deg`);
    el.style.setProperty('--btz', pressed ? '-4px' : '6px');
    el.style.setProperty('--bscale', pressed ? '0.975' : '1.018');
  };

  const resetTilt = () => {
    const el = btnRef.current;
    if (!el) return;
    el.dataset.tilting = 'false';
    el.style.setProperty('--brx', '0deg');
    el.style.setProperty('--bry', '0deg');
    el.style.setProperty('--btz', '0px');
    el.style.setProperty('--bscale', '1');
  };

  return (
    <button
      ref={btnRef}
      type="button"
      disabled={disabled}
      onPointerEnter={(e) => {
        updateTilt(e, e.buttons === 1);
        onPointerEnter?.(e);
      }}
      onPointerMove={(e) => {
        updateTilt(e, e.buttons === 1);
        onPointerMove?.(e);
      }}
      onPointerDown={(e) => {
        updateTilt(e, true);
        onPointerDown?.(e);
      }}
      onPointerUp={(e) => {
        updateTilt(e, false);
        onPointerUp?.(e);
      }}
      onPointerLeave={(e) => {
        resetTilt();
        onPointerLeave?.(e);
      }}
      onPointerCancel={(e) => {
        resetTilt();
        onPointerCancel?.(e);
      }}
      className={`chrome-tilt-btn ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
