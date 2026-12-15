import React, { useCallback, useEffect, useRef, useState } from 'react';

interface ScrollAreaProps {
  children: React.ReactNode;
  className?: string;
  contentClassName?: string;
  fadeColor?: string;
  ariaLabel?: string;
  scrollRef?: React.RefObject<HTMLDivElement | null>;
}

export function ScrollArea({
  children,
  className = '',
  contentClassName = '',
  fadeColor = '#F7F7F5',
  ariaLabel,
  scrollRef,
}: ScrollAreaProps) {
  const internalRef = useRef<HTMLDivElement | null>(null);
  const elRef = scrollRef ?? internalRef;
  const [canUp, setCanUp] = useState(false);
  const [canDown, setCanDown] = useState(false);

  const measure = useCallback(() => {
    const el = elRef.current;
    if (!el) return;
    const { scrollTop, scrollHeight, clientHeight } = el;
    setCanUp(scrollTop > 6);
    setCanDown(scrollTop + clientHeight < scrollHeight - 6);
  }, [elRef]);

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    if (el.firstElementChild) {
      ro.observe(el.firstElementChild);
    }
    el.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
    };
  }, [elRef, measure, children]);

  const scrollStep = (dir: -1 | 1) => {
    const el = elRef.current;
    if (!el) return;
    const step = Math.max(140, Math.round(el.clientHeight * 0.65));
    el.scrollBy({ top: dir * step, behavior: 'smooth' });
  };

  return (
    <div className={`relative flex flex-col min-h-0 ${className}`}>
      <div
        ref={elRef}
        aria-label={ariaLabel}
        className={`flex-1 min-h-0 overflow-y-auto scroll-touch-y brutal-scroll ${contentClassName}`}
      >
        {children}
      </div>

      {/* Top fade gradient + subtle up arrow */}
      {canUp && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-8 z-10"
            style={{
              background: `linear-gradient(to bottom, ${fadeColor} 0%, ${fadeColor}CC 45%, transparent 100%)`,
            }}
          />
          <button
            type="button"
            onClick={() => scrollStep(-1)}
            aria-label="Scroll up"
            className="absolute top-1.5 right-3 z-20 w-7 h-7 bg-[#FFFFFF]/95 hover:bg-[#0E0E10] hover:text-[#FFFFFF] text-[#0E0E10] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] flex items-center justify-center transition-colors"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path
                d="M2.5 7.5L6 4L9.5 7.5"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="square"
              />
            </svg>
          </button>
        </>
      )}

      {/* Bottom fade gradient + subtle down arrow */}
      {canDown && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-9 z-10"
            style={{
              background: `linear-gradient(to top, ${fadeColor} 0%, ${fadeColor}CC 45%, transparent 100%)`,
            }}
          />
          <button
            type="button"
            onClick={() => scrollStep(1)}
            aria-label="Scroll down"
            className="absolute bottom-2 right-3 z-20 w-7 h-7 bg-[#FFFFFF]/95 hover:bg-[#0E0E10] hover:text-[#FFFFFF] text-[#0E0E10] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] flex items-center justify-center transition-colors"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path
                d="M2.5 4.5L6 8L9.5 4.5"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="square"
              />
            </svg>
          </button>
        </>
      )}
    </div>
  );
}

interface HorizontalScrollAreaProps {
  children: React.ReactNode;
  className?: string;
  contentClassName?: string;
  fadeColor?: string;
  role?: string;
  ariaLabel?: string;
}

export function HorizontalScrollArea({
  children,
  className = '',
  contentClassName = '',
  fadeColor = '#E6E6E3',
  role,
  ariaLabel,
}: HorizontalScrollAreaProps) {
  const elRef = useRef<HTMLDivElement | null>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const measure = useCallback(() => {
    const el = elRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setCanLeft(scrollLeft > 4);
    setCanRight(scrollLeft + clientWidth < scrollWidth - 4);
  }, []);

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    el.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
    };
  }, [measure, children]);

  const scrollStep = (dir: -1 | 1) => {
    const el = elRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 160, behavior: 'smooth' });
  };

  return (
    <div className={`relative ${className}`}>
      <div
        ref={elRef}
        role={role}
        aria-label={ariaLabel}
        className={`overflow-x-auto scroll-touch-x brutal-scroll-x ${contentClassName}`}
      >
        {children}
      </div>

      {canLeft && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-9 z-10"
            style={{
              background: `linear-gradient(to right, ${fadeColor} 0%, ${fadeColor}D8 45%, transparent 100%)`,
            }}
          />
          <button
            type="button"
            onClick={() => scrollStep(-1)}
            aria-label="Scroll left"
            className="absolute left-1.5 top-1/2 -translate-y-1/2 z-20 w-7 h-7 bg-[#FFFFFF]/95 hover:bg-[#0E0E10] hover:text-[#FFFFFF] text-[#0E0E10] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] flex items-center justify-center transition-colors"
          >
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path
                d="M7.5 2.5L4 6L7.5 9.5"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="square"
              />
            </svg>
          </button>
        </>
      )}

      {canRight && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-9 z-10"
            style={{
              background: `linear-gradient(to left, ${fadeColor} 0%, ${fadeColor}D8 45%, transparent 100%)`,
            }}
          />
          <button
            type="button"
            onClick={() => scrollStep(1)}
            aria-label="Scroll right"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 z-20 w-7 h-7 bg-[#FFFFFF]/95 hover:bg-[#0E0E10] hover:text-[#FFFFFF] text-[#0E0E10] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] flex items-center justify-center transition-colors"
          >
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path
                d="M4.5 2.5L8 6L4.5 9.5"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="square"
              />
            </svg>
          </button>
        </>
      )}
    </div>
  );
}

interface NotifyBadgeProps {
  count?: number;
  label?: string;
  tone?: 'crimson' | 'amber' | 'cyan';
  className?: string;
}

export function NotifyBadge({
  count,
  label,
  tone = 'crimson',
  className = '',
}: NotifyBadgeProps) {
  if (count !== undefined && count <= 0) return null;
  const text = label ?? (count !== undefined ? (count > 99 ? '99+' : String(count)) : 'NEW');
  const palette =
    tone === 'amber'
      ? 'bg-[#FACC15] text-[#0E0E10] border-[#0E0E10]'
      : tone === 'cyan'
        ? 'bg-[#0284C7] text-[#FFFFFF] border-[#0E0E10]'
        : 'bg-[#BE123C] text-[#FFFFFF] border-[#0E0E10]';

  return (
    <span
      className={`inline-flex items-center justify-center px-1.5 min-w-[18px] h-[18px] text-[9px] font-mono font-extrabold leading-none border-[1.5px] shadow-[0_1.5px_0_#0E0E10] tabular-nums shrink-0 ${palette} ${className}`}
    >
      {text}
    </span>
  );
}
