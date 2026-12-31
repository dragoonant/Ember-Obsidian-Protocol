import { useEffect } from 'react';
import { Flag, Layers, MapPin, Shield, X } from 'lucide-react';
import { getMechRemainingPartCount } from '../engine/catalog';
import type { BoardUnit, GameState } from '../engine/game';

interface BattlefieldIntelModalProps {
  state: GameState;
  onInspectUnit: (unit: BoardUnit) => void;
  onClose: () => void;
}

export function BattlefieldIntelModal({ state, onInspectUnit, onClose }: BattlefieldIntelModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const rdlUnits = state.units.filter((u) => u.side === 'black');
  const unUnits = state.units.filter((u) => u.side === 'white');

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-3xl overflow-hidden rounded-2xl border border-zinc-700/90 bg-zinc-950/96 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/90 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <MapPin className="h-4 w-4 text-amber-400" />
            <h3 className="text-sm font-black uppercase tracking-wider text-zinc-100">
              Battlefield Intel — {state.scenarioId.toUpperCase()} (Round {state.round}/{state.maxRounds})
            </h3>
          </div>
          <button
            onClick={onClose}
            aria-label="Close Battlefield Intel"
            className="rounded-lg border border-zinc-700 bg-zinc-800 p-1.5 text-zinc-300 hover:border-zinc-500 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Top Rules & Score Summary */}
          <div className="grid gap-2.5 sm:grid-cols-3 text-xs">
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-3">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-amber-300">
                <Flag className="h-3.5 w-3.5" /> Score & Initiative
              </div>
              <div className="mt-1.5 font-mono text-sm font-black">
                <span className="text-amber-300">RDL {state.vp.black}</span>
                <span className="mx-2 text-zinc-600">vs</span>
                <span className="text-sky-300">UN {state.vp.white}</span>
              </div>
              <div className="mt-1 text-[11px] text-zinc-400">
                First Player: <strong className="text-zinc-200">{state.firstPlayer.toUpperCase()}</strong> • Phase:{' '}
                <strong className="text-amber-300">{state.phase.toUpperCase()}</strong>
              </div>
            </div>

            <div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-3">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-emerald-300">
                <Layers className="h-3.5 w-3.5" /> Control Zones
              </div>
              <p className="mt-1 text-[11px] text-zinc-300 leading-snug">
                Hold glowing amber Control Zones at the End Phase (from Round 2) to score <strong>+2 VP</strong> per zone.
              </p>
            </div>

            <div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-3">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-sky-300">
                <Shield className="h-3.5 w-3.5" /> Terrain & Cover
              </div>
              <p className="mt-1 text-[11px] text-zinc-300 leading-snug">
                Low barricades/crates grant <strong>+2 White Defense</strong> Cover. Tall bunkers block Line of Sight.
              </p>
            </div>
          </div>

          {/* Live Activation Order (when in Action Phase) */}
          {state.activationQueue.length > 0 && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-950/20 px-3.5 py-2.5 text-xs">
              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300 mb-1.5">
                Upcoming Activation Queue
              </div>
              <div className="flex flex-wrap gap-1.5">
                {state.activeUnitId && (
                  <span className="rounded-md border border-amber-400 bg-amber-500/25 px-2 py-1 font-bold text-amber-100">
                    ▶ {state.units.find((u) => u.id === state.activeUnitId)?.callsign ?? state.activeUnitId}
                  </span>
                )}
                {state.activationQueue.map((id, i) => {
                  const u = state.units.find((x) => x.id === id);
                  if (!u) return null;
                  return (
                    <span key={`${id}-${i}`} className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-300">
                      {i + 1}. {u.callsign} {u.selectedTiming ? `(${u.selectedTiming.slice(0, 3).toUpperCase()})` : ''}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* Side-by-Side Squad Rosters (Click any unit to open its Dossier!) */}
          <div className="grid gap-3 md:grid-cols-2">
            {[
              { title: 'RDL Core (Black Side)', cls: 'text-amber-300', units: rdlUnits },
              { title: 'UN Core (White Side)', cls: 'text-sky-300', units: unUnits },
            ].map((group) => (
              <div key={group.title} className="space-y-1.5">
                <div className={`text-[10px] font-black uppercase tracking-wider ${group.cls}`}>
                  {group.title} — Click to Inspect
                </div>
                {group.units.map((u) => {
                  const parts = u.mech ? getMechRemainingPartCount(u.mech) : null;
                  return (
                    <button
                      key={u.id}
                      onClick={() => {
                        onClose();
                        onInspectUnit(u);
                      }}
                      className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition ${
                        u.destroyed
                          ? 'border-red-900/50 bg-red-950/20 text-zinc-500 line-through'
                          : u.id === state.activeUnitId
                            ? 'border-amber-400 bg-amber-500/15 text-zinc-100'
                            : 'border-zinc-800 bg-zinc-900/75 text-zinc-200 hover:border-zinc-600'
                      }`}
                    >
                      <div>
                        <div className="font-bold">{u.callsign}</div>
                        <div className="text-[10px] text-zinc-400">
                          ({u.pos.col + 1},{u.pos.row + 1}) • {u.facing}
                          {u.mech ? ` • ${u.mech.stance.toUpperCase()} • L${u.mech.linkValue}/${u.mech.linkMax}` : ' • Drone'}
                        </div>
                      </div>
                      <span className="font-mono text-[11px] text-zinc-300">
                        {u.destroyed ? 'DEAD' : parts !== null ? `${parts}P` : u.droneDamaged ? 'DMG' : 'OK'}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
