import { useEffect, useRef, useState } from 'react';
import { FastForward, Sparkles } from 'lucide-react';
import type { GameLogEntry } from '../engine/game';

interface QueuedBanner {
  entry: GameLogEntry;
  durationMs: number;
  expiresAt: number;
}

interface ActionAnnouncementOverlayProps {
  log: GameLogEntry[];
}

/**
 * KB Rule 40: Sequential FIFO Effect Announcement Banner.
 * - Never collapses simultaneous events; plays every log beat in order.
 * - Click/tap anywhere on the banner (or Space/Escape) skips immediately (stops pointerDown propagation!).
 * - Independent interval sweeper checks `expiresAt` so new log entries never freeze banners on screen.
 */
export function ActionAnnouncementOverlay({ log }: ActionAnnouncementOverlayProps) {
  const seenSeqRef = useRef<number>(log.length > 0 ? log[log.length - 1].seq : 0);
  const [queue, setQueue] = useState<QueuedBanner[]>([]);
  const [paused, setPaused] = useState(false);

  // Enqueue new log entries in FIFO order (clamp high-water mark on Undo!)
  useEffect(() => {
    const latestSeq = log.length > 0 ? log[log.length - 1].seq : 0;
    if (latestSeq < seenSeqRef.current) {
      seenSeqRef.current = latestSeq;
      setQueue([]);
      return;
    }
    const fresh = log.filter((e) => e.seq > seenSeqRef.current);
    if (fresh.length === 0) return;
    seenSeqRef.current = fresh[fresh.length - 1].seq;

    const now = Date.now();
    setQueue((prev) => {
      let cursor = prev.length > 0 ? prev[prev.length - 1].expiresAt : now;
      const additions: QueuedBanner[] = fresh.map((entry) => {
        const words = `${entry.headline} ${entry.detail}`.split(/\s+/).length;
        const durationMs = Math.min(4800, Math.max(2800, 2200 + words * 110));
        const expiresAt = Math.max(now, cursor) + durationMs;
        cursor = expiresAt;
        return { entry, durationMs, expiresAt };
      });
      return [...prev, ...additions];
    });
  }, [log]);

  // Independent sweeper timer (KB gotcha: NEVER clear inside `[log]` effect!)
  useEffect(() => {
    const id = window.setInterval(() => {
      if (paused) return;
      const now = Date.now();
      setQueue((prev) => {
        if (prev.length === 0) return prev;
        if (now >= prev[0].expiresAt) {
          const rest = prev.slice(1);
          if (rest.length > 0) {
            rest[0] = { ...rest[0], expiresAt: now + rest[0].durationMs };
          }
          return rest;
        }
        return prev;
      });
    }, 120);
    return () => window.clearInterval(id);
  }, [paused]);

  // Keyboard skip (Space / Enter / Escape)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (queue.length === 0) return;
      if (e.key === ' ' || e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
        skipCurrent();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [queue.length]);

  const skipCurrent = () => {
    const now = Date.now();
    setQueue((prev) => {
      const rest = prev.slice(1);
      if (rest.length > 0) {
        rest[0] = { ...rest[0], expiresAt: now + rest[0].durationMs };
      }
      return rest;
    });
  };

  const skipAll = () => setQueue([]);

  if (queue.length === 0) return null;
  const active = queue[0];

  const accentCls =
    active.entry.kind === 'attack' || active.entry.kind === 'damage'
      ? 'border-red-500/70 bg-zinc-950/92 shadow-red-950/60'
      : active.entry.kind === 'phase' || active.entry.kind === 'score'
        ? 'border-amber-500/70 bg-zinc-950/92 shadow-amber-950/60'
        : active.entry.kind === 'drone'
          ? 'border-cyan-500/70 bg-zinc-950/92 shadow-cyan-950/60'
          : 'border-zinc-600/80 bg-zinc-950/92 shadow-black/60';

  return (
    <div
      onPointerDown={(e) => {
        // KB gotcha (gundam-arsenal-base): stop pointerdown so click-to-skip never clicks board behind!
        e.stopPropagation();
      }}
      onClick={(e) => {
        e.stopPropagation();
        skipCurrent();
      }}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') setPaused(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') setPaused(false);
      }}
      className="pointer-events-auto absolute left-1/2 top-3 z-30 w-[min(92vw,520px)] -translate-x-1/2 cursor-pointer"
    >
      <div className={`rounded-xl border px-4 py-2.5 shadow-2xl backdrop-blur-md transition ${accentCls}`}>
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0 text-amber-400" />
            <span className="text-xs font-black uppercase tracking-wider text-zinc-100">
              {active.entry.headline}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {queue.length > 1 && (
              <button
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  skipAll();
                }}
                className="flex items-center gap-1 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-bold text-zinc-300 hover:bg-zinc-700"
              >
                <FastForward className="h-2.5 w-2.5" /> Skip All ({queue.length})
              </button>
            )}
          </div>
        </div>
        <p className="mt-1 text-xs leading-snug text-zinc-300">{active.entry.detail}</p>
        <div className="mt-1.5 flex items-center justify-between text-[10px] text-zinc-500">
          <span>{paused ? 'Paused while reading' : 'Click or tap banner to skip'}</span>
          <span className="font-mono">R{active.entry.round} • {active.entry.phase.toUpperCase()}</span>
        </div>
      </div>
    </div>
  );
}
