import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export interface TacticalTooltipProps {
  title: string;
  badge?: string;
  body: ReactNode;
  footer?: string;
  children: ReactNode;
  className?: string;
  /** Render wrapper as inline-flex or block; defaults to inline-flex. */
  block?: boolean;
}

interface AnchorPos {
  x: number;
  y: number;
  placeBelow: boolean;
}

/**
 * KB Rule 8 & Rule 24 compliant custom tactical popover tooltip:
 * - Desktop: opens smoothly on mouse hover (110ms), dismisses immediately on leave or click.
 * - Touch: opens on long-tap (380ms hold) and suppresses the synthetic tap click so players
 *   can inspect any button or die without accidentally triggering it!
 * - Portal-rendered at fixed viewport coords with automatic edge clamping & flip.
 */
export function TacticalTooltip({
  title,
  badge,
  body,
  footer,
  children,
  className = '',
  block = false,
}: TacticalTooltipProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressNextClickRef = useRef(false);
  const [anchor, setAnchor] = useState<AnchorPos | null>(null);

  const clearTimers = () => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const computeAnchor = (): AnchorPos | null => {
    const el = wrapRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const halfW = 148;
    const cx = rect.left + rect.width * 0.5;
    const clampedX = Math.max(halfW + 10, Math.min(window.innerWidth - halfW - 10, cx));
    const placeBelow = rect.top < 165;
    const y = placeBelow ? rect.bottom + 10 : rect.top - 10;
    return { x: clampedX, y, placeBelow };
  };

  useEffect(() => {
    return () => clearTimers();
  }, []);

  // Dismiss any open touch tooltip when tapping anywhere else or pressing Escape
  useEffect(() => {
    if (!anchor) return;
    const onGlobalDown = (e: PointerEvent) => {
      if (wrapRef.current && wrapRef.current.contains(e.target as Node)) return;
      setAnchor(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAnchor(null);
    };
    window.addEventListener('pointerdown', onGlobalDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onGlobalDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [anchor]);

  const handleMouseEnter = () => {
    clearTimers();
    hoverTimerRef.current = window.setTimeout(() => {
      setAnchor(computeAnchor());
    }, 110);
  };

  const handleMouseLeave = () => {
    clearTimers();
    setAnchor(null);
  };

  const handleMouseDown = () => {
    clearTimers();
    setAnchor(null);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    clearTimers();
    suppressNextClickRef.current = false;
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    longPressTimerRef.current = window.setTimeout(() => {
      suppressNextClickRef.current = true;
      setAnchor(computeAnchor());
    }, 380);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStartRef.current || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - touchStartRef.current.x;
    const dy = e.touches[0].clientY - touchStartRef.current.y;
    if (Math.hypot(dx, dy) > 10) {
      clearTimers();
    }
  };

  const handleTouchEnd = () => {
    clearTimers();
    touchStartRef.current = null;
  };

  const handleClickCapture = (e: React.MouseEvent) => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      e.preventDefault();
      e.stopPropagation();
    }
  };

  return (
    <div
      ref={wrapRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onMouseDown={handleMouseDown}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      onClickCapture={handleClickCapture}
      onContextMenu={(e) => {
        // Prevent browser long-press context menu on touch devices (KB Rule 24)
        e.preventDefault();
      }}
      className={`${block ? 'block w-full' : 'inline-flex'} select-none ${className}`}
    >
      {children}

      {anchor &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="tooltip"
            style={{
              position: 'fixed',
              left: `${anchor.x}px`,
              top: `${anchor.y}px`,
              transform: anchor.placeBelow ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
            }}
            className="pointer-events-none z-[120] w-[296px] max-w-[calc(100vw-20px)] rounded-xl border border-amber-500/50 bg-zinc-950/96 p-3 text-left text-xs text-zinc-200 shadow-[0_14px_44px_rgba(0,0,0,0.88)] backdrop-blur-md"
          >
            <div className="flex items-center justify-between gap-2 border-b border-zinc-800 pb-1.5">
              <span className="font-black uppercase tracking-wider text-amber-300 text-[11px]">{title}</span>
              {badge && (
                <span className="shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-zinc-200">
                  {badge}
                </span>
              )}
            </div>
            <div className="mt-1.5 space-y-1 text-[11px] leading-relaxed text-zinc-300">{body}</div>
            {footer && <div className="mt-2 border-t border-zinc-800/80 pt-1 text-[10px] text-zinc-400">{footer}</div>}
          </div>,
          document.body
        )}
    </div>
  );
}
