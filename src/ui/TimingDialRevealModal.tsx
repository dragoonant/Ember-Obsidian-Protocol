import { useEffect, useState } from 'react';
import { Play } from 'lucide-react';
import { audio } from '../audio/audio';
import { TIMING_ORDER, type BoardUnit, type GameState } from '../engine/game';
import type { TimingType } from '../engine/types';
import { TacticalTooltip } from './TacticalTooltip';

export interface TimingMeta {
  id: TimingType;
  order: number;
  short: string;
  label: string;
  icon: string;
  color: string;
  summary: string;
}

export const TIMING_META: Record<TimingType, TimingMeta> = {
  swift: {
    id: 'swift',
    order: 1,
    short: 'SWIFT',
    label: 'Swift Timing',
    icon: '⚡',
    color: '#facc15',
    summary: 'Acts 1st! Ideal for seizing initiative, quick attacks, or seizing position before heavier weapons fire.',
  },
  melee: {
    id: 'melee',
    order: 2,
    short: 'MELEE',
    label: 'Melee Timing',
    icon: '⚔',
    color: '#f43f5e',
    summary: 'Acts 2nd. Required to open with a Melee strike (blades, pilebunkers, cleavers) against adjacent targets.',
  },
  projectile: {
    id: 'projectile',
    order: 3,
    short: 'PROJ',
    label: 'Projectile Timing',
    icon: '🚀',
    color: '#fb923c',
    summary: 'Acts 3rd. Opens with Missiles, Rockets, or Mines that deploy onto the board and detonate in Delay Phase.',
  },
  firing: {
    id: 'firing',
    order: 4,
    short: 'FIRING',
    label: 'Firing Timing',
    icon: '🎯',
    color: '#ef4444',
    summary: 'Acts 4th. Standard Timing for opening with Rifles, Autocannons, Snipers, and Railguns.',
  },
  movement: {
    id: 'movement',
    order: 5,
    short: 'MOVE',
    label: 'Movement Timing',
    icon: '➤',
    color: '#38bdf8',
    summary: 'Acts 5th. Opens with special Move Actions (Sprint, Dash, Jump) to flank or claim Control Zones.',
  },
  tactical: {
    id: 'tactical',
    order: 6,
    short: 'TACT',
    label: 'Tactical Timing',
    icon: '📡',
    color: '#2dd4bf',
    summary: 'Acts 6th (last). Opens with Stabilize (+1 Link) or Electronic Warfare Jamming.',
  },
};

export interface OrderedDialEntry {
  unit: BoardUnit;
  timing: TimingType;
  initiative: number;
  status: 'done' | 'active' | 'upcoming';
  rank: number;
}

/**
 * Builds the full sorted round activation order (Done -> Active -> Upcoming)
 * matching Rulebook 3.4.1 (Timing Order -> Lowest Pilot Initiative -> First Player).
 */
export function buildOrderedDialEntries(state: GameState): OrderedDialEntry[] {
  const livingMechs = state.units.filter((u) => u.kind === 'mech' && !u.destroyed && u.mech);
  const queueIndex = new Map<string, number>();
  state.activationQueue.forEach((id, idx) => queueIndex.set(id, idx));

  const sortByRules = (a: BoardUnit, b: BoardUnit) => {
    const ta = TIMING_ORDER.indexOf((a.selectedTiming ?? 'firing') as TimingType);
    const tb = TIMING_ORDER.indexOf((b.selectedTiming ?? 'firing') as TimingType);
    if (ta !== tb) return ta - tb;
    const ia = a.mech?.pilot.initiative[(a.selectedTiming ?? 'firing') as TimingType] ?? 9;
    const ib = b.mech?.pilot.initiative[(b.selectedTiming ?? 'firing') as TimingType] ?? 9;
    if (ia !== ib) return ia - ib;
    if (a.side !== b.side) return a.side === state.firstPlayer ? -1 : 1;
    return a.id.localeCompare(b.id);
  };

  const active = livingMechs.find((u) => u.id === state.activeUnitId) ?? null;
  const upcoming = state.activationQueue
    .map((id) => livingMechs.find((u) => u.id === id))
    .filter((u): u is BoardUnit => Boolean(u));
  const upcomingSet = new Set(upcoming.map((u) => u.id));
  const done = livingMechs
    .filter((u) => u.id !== active?.id && !upcomingSet.has(u.id))
    .sort(sortByRules);

  const ordered: Array<{ unit: BoardUnit; status: 'done' | 'active' | 'upcoming' }> = [
    ...done.map((unit) => ({ unit, status: 'done' as const })),
    ...(active ? [{ unit: active, status: 'active' as const }] : []),
    ...upcoming.map((unit) => ({ unit, status: 'upcoming' as const })),
  ];

  // If called right after lock before active/queue split or during reveal, keep pure rule order
  return ordered.map(({ unit, status }, idx) => {
    const timing: TimingType = (unit.selectedTiming ?? 'firing') as TimingType;
    const initiative = unit.mech?.pilot.initiative[timing] ?? 9;
    return { unit, timing, initiative, status, rank: idx + 1 };
  });
}

function CircularTimingDialSvg({
  timing,
  initiative,
  faction,
  size = 92,
}: {
  timing: TimingType;
  initiative: number;
  faction: 'RDL' | 'UN';
  size?: number;
}) {
  const chosen = TIMING_META[timing];
  const ringCol = faction === 'RDL' ? '#f59e0b' : '#38bdf8';

  return (
    <svg viewBox="0 0 108 108" width={size} height={size} className="mx-auto shrink-0">
      <circle cx="54" cy="54" r="50" fill="#09090b" stroke={ringCol} strokeWidth="2.5" />
      {TIMING_ORDER.map((slotId, idx) => {
        const meta = TIMING_META[slotId];
        const rel = (idx - (chosen.order - 1) + 6) % 6;
        const a0 = ((-120 + rel * 60) * Math.PI) / 180;
        const a1 = ((-60 + rel * 60) * Math.PI) / 180;
        const r = 46;
        const x0 = 54 + r * Math.cos(a0);
        const y0 = 54 + r * Math.sin(a0);
        const x1 = 54 + r * Math.cos(a1);
        const y1 = 54 + r * Math.sin(a1);
        const isPicked = slotId === timing;
        return (
          <path
            key={slotId}
            d={`M54,54 L${x0.toFixed(1)},${y0.toFixed(1)} A${r},${r} 0 0,1 ${x1.toFixed(1)},${y1.toFixed(1)} Z`}
            fill={isPicked ? meta.color : '#27272a'}
            fillOpacity={isPicked ? 0.34 : 0.72}
            stroke={isPicked ? meta.color : '#3f3f46'}
            strokeWidth={isPicked ? 2 : 1}
          />
        );
      })}
      {/* Top 12 o'clock lock pointer */}
      <polygon points="54,2 48,12 60,12" fill={chosen.color} />
      {/* Inner dial window with Timing Icon + Pilot Initiative */}
      <circle cx="54" cy="54" r="24" fill="#09090b" stroke={chosen.color} strokeWidth="2.2" />
      <text x="54" y="49" textAnchor="middle" fill={chosen.color} fontSize="14" fontWeight="900">
        {chosen.icon}
      </text>
      <text x="54" y="66" textAnchor="middle" fill="#fafafa" fontSize="13" fontWeight="900" fontFamily="monospace">
        {initiative}
      </text>
    </svg>
  );
}

interface TimingDialRevealModalProps {
  round: number;
  entries: OrderedDialEntry[];
  portraitFor: (pilotName?: string) => string | null;
  onContinue: () => void;
}

/**
 * Dramatic Simultaneous Physical Timing Dial Flip-Reveal right after Planning Phase locks!
 * Shows all RDL & UN Mechs flipping from face-down Pilot side -> revealed circular Speed Dial
 * sorted in exact Rule 3.4.1 Activation Order.
 */
export function TimingDialRevealModal({
  round,
  entries,
  portraitFor,
  onContinue,
}: TimingDialRevealModalProps) {
  const [flipped, setFlipped] = useState(false);

  useEffect(() => {
    setFlipped(false);
    const t = window.setTimeout(() => {
      setFlipped(true);
      void audio.playSfx('stance');
    }, 260);
    return () => window.clearTimeout(t);
  }, [round]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
        onContinue();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onContinue]);

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-4xl overflow-hidden rounded-2xl border border-amber-500/55 bg-zinc-950/96 shadow-[0_24px_80px_rgba(0,0,0,0.88)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/90 px-5 py-3.5">
          <div>
            <div className="text-[10px] font-black uppercase tracking-widest text-amber-300">
              Round {round} • Simultaneous Timing Dial Reveal
            </div>
            <h3 className="text-sm font-black text-zinc-100">
              {flipped
                ? 'All Speed Dials Revealed — Sorted in Activation Order'
                : 'Flipping All RDL & UN Timing Dials...'}
            </h3>
          </div>
          <span className="font-mono text-[10px] text-zinc-400">
            1 Swift → 2 Melee → 3 Proj → 4 Firing → 5 Move → 6 Tact (Lowest Init Wins Ties)
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-3 lg:grid-cols-6">
          {entries.map((entry, idx) => {
            const meta = TIMING_META[entry.timing];
            const isRdl = entry.unit.faction !== 'UN';
            const facBorder = isRdl ? 'border-amber-500/50' : 'border-sky-500/50';
            const facText = isRdl ? 'text-amber-300' : 'text-sky-300';
            const portrait = portraitFor(entry.unit.mech?.pilot.name);

            return (
              <TacticalTooltip
                key={entry.unit.id}
                block
                title={`#${entry.rank} ${entry.unit.callsign}`}
                badge={`${meta.short} · Init ${entry.initiative}`}
                body={
                  <div className="space-y-1">
                    <p>
                      <strong>{meta.label}:</strong> {meta.summary}
                    </p>
                    <p className="text-zinc-400">
                      Pilot: <strong>{entry.unit.mech?.pilot.name}</strong> (Initiative {entry.initiative}).
                      Starting Action must match <strong>{meta.short}</strong>.
                    </p>
                  </div>
                }
              >
                <div className="h-[208px] w-full" style={{ perspective: '900px' }}>
                  <div
                    className="relative h-full w-full transition-transform duration-700"
                    style={{
                      transformStyle: 'preserve-3d',
                      transitionDelay: `${idx * 65}ms`,
                      transform: flipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
                    }}
                  >
                    {/* Face-Down: Pilot Portrait Side */}
                    <div
                      className={`absolute inset-0 flex flex-col items-center justify-between rounded-2xl border ${facBorder} bg-zinc-900/95 p-3 text-center`}
                      style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }}
                    >
                      <div className="flex w-full items-center justify-between text-[10px] font-black">
                        <span className={facText}>{isRdl ? 'RDL' : 'UN'}</span>
                        <span className="rounded-full bg-zinc-800 px-2 py-0.5 font-mono text-[9px] text-zinc-400">
                          LOCKED
                        </span>
                      </div>
                      {portrait ? (
                        <img
                          src={portrait}
                          alt={entry.unit.mech?.pilot.name ?? 'Pilot'}
                          className="h-20 w-20 rounded-full border-2 border-zinc-700 object-cover"
                        />
                      ) : (
                        <div className="flex h-20 w-20 flex-col items-center justify-center rounded-full border-2 border-dashed border-zinc-700 bg-zinc-950">
                          <span className="text-lg font-black text-zinc-400">?</span>
                          <span className="text-[10px] font-semibold text-zinc-400">
                            {entry.unit.mech?.pilot.name}
                          </span>
                        </div>
                      )}
                      <div className="w-full truncate text-xs font-bold text-zinc-100">{entry.unit.callsign}</div>
                    </div>

                    {/* Face-Up: Revealed Circular Speed Dial */}
                    <div
                      className={`absolute inset-0 flex flex-col items-center justify-between rounded-2xl border-2 ${facBorder} bg-zinc-900/95 p-2.5 text-center shadow-lg ${
                        idx === 0 ? 'ring-2 ring-amber-400/75' : ''
                      }`}
                      style={{
                        backfaceVisibility: 'hidden',
                        WebkitBackfaceVisibility: 'hidden',
                        transform: 'rotateY(180deg)',
                      }}
                    >
                      <div className="flex w-full items-center justify-between text-[10px] font-black">
                        <span className={facText}>{isRdl ? 'RDL' : 'UN'}</span>
                        <span className="rounded-full bg-amber-500 px-2 py-0.5 font-mono text-[10px] font-black text-zinc-950">
                          #{entry.rank}
                        </span>
                      </div>
                      <CircularTimingDialSvg
                        timing={entry.timing}
                        initiative={entry.initiative}
                        faction={isRdl ? 'RDL' : 'UN'}
                        size={92}
                      />
                      <div className="w-full">
                        <div
                          className="text-[11px] font-black uppercase tracking-wider"
                          style={{ color: meta.color }}
                        >
                          {meta.short} · INIT {entry.initiative}
                        </div>
                        <div className="truncate text-[11px] font-semibold text-zinc-300">{entry.unit.callsign}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </TacticalTooltip>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 bg-zinc-900/80 px-5 py-3">
          <span className="text-[11px] text-zinc-400">
            Hover or long-tap any dial to inspect its Timing rule. Mini-dials stay docked at the top during Action Phase.
          </span>
          <button
            onClick={onContinue}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-5 py-2 text-xs font-black uppercase tracking-wider text-zinc-950 shadow-lg hover:brightness-110 transition"
          >
            <Play className="h-3.5 w-3.5" /> Begin Action Phase (Space)
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Persistent compact Action-Phase Turn-Order Ribbon docked right below the top Phase Bar.
 * Shows every Mech's revealed Speed Dial in exact activation order so players never lose track!
 */
export function TimingDialRibbon({
  entries,
  onSelectUnit,
}: {
  entries: OrderedDialEntry[];
  onSelectUnit: (unit: BoardUnit) => void;
}) {
  if (entries.length === 0) return null;

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="flex max-w-[min(94vw,760px)] items-center gap-1.5 overflow-x-auto rounded-2xl border border-zinc-800/90 bg-zinc-950/88 px-2.5 py-1.5 shadow-xl backdrop-blur-md"
    >
      {entries.map((entry) => {
        const meta = TIMING_META[entry.timing];
        const isRdl = entry.unit.faction !== 'UN';
        const isDone = entry.status === 'done';
        const isActive = entry.status === 'active';
        const shortName = entry.unit.callsign.split(' ').slice(1).join(' ') || entry.unit.callsign;

        return (
          <TacticalTooltip
            key={entry.unit.id}
            title={`#${entry.rank} ${entry.unit.callsign} (${isRdl ? 'RDL' : 'UN'})`}
            badge={`${meta.short} · Init ${entry.initiative}`}
            body={
              <div className="space-y-1">
                <p>
                  <strong>Status:</strong>{' '}
                  {isActive ? 'Activating right now!' : isDone ? 'Already activated this round.' : 'Waiting to activate.'}
                </p>
                <p>{meta.summary}</p>
              </div>
            }
            footer="Click to select & center camera on this Mech"
          >
            <button
              onClick={() => onSelectUnit(entry.unit)}
              className={`flex shrink-0 items-center gap-1.5 rounded-xl border px-2 py-1 text-left transition ${
                isActive
                  ? 'border-amber-400 bg-amber-500/20 shadow-[0_0_14px_rgba(251,191,36,0.35)] ring-1 ring-amber-400/60'
                  : isDone
                    ? 'border-zinc-800/70 bg-zinc-900/40 opacity-45 hover:opacity-75'
                    : 'border-zinc-800 bg-zinc-900/80 hover:border-zinc-600'
              }`}
            >
              <span
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 font-mono text-[10px] font-black"
                style={{
                  borderColor: isDone ? '#52525b' : meta.color,
                  color: isDone ? '#71717a' : meta.color,
                }}
              >
                {isDone ? '✓' : entry.initiative}
              </span>
              <div className="leading-tight">
                <div className="flex items-center gap-1 text-[10px] font-black text-zinc-100">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${isRdl ? 'bg-amber-400' : 'bg-sky-400'}`}
                  />
                  <span className="max-w-[78px] truncate">{shortName}</span>
                </div>
                <div className="font-mono text-[9px] font-bold" style={{ color: isDone ? '#71717a' : meta.color }}>
                  {meta.icon} {meta.short}
                </div>
              </div>
            </button>
          </TacticalTooltip>
        );
      })}
    </div>
  );
}
