import { useEffect } from 'react';
import { AlertTriangle, Crosshair, Shield, Swords, X, Zap } from 'lucide-react';
import {
  ALL_PART_SLOTS,
  getMechAttackActions,
  getMechRemainingPartCount,
  getMechTotalDodge,
  getMechTotalElectronic,
} from '../engine/catalog';
import type { BoardUnit } from '../engine/game';
import type { PartSlot } from '../engine/types';

interface UnitDossierModalProps {
  unit: BoardUnit;
  portraitUrl?: string | null;
  onClose: () => void;
}

const SLOT_LABELS: Record<PartSlot, string> = {
  torso: 'Torso',
  chassis: 'Chassis',
  leftArm: 'Left Arm',
  rightArm: 'Right Arm',
  backpack: 'Backpack',
};

export function UnitDossierModal({ unit, portraitUrl, onClose }: UnitDossierModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const mech = unit.mech;
  const drone = unit.drone;
  const remainingParts = mech ? getMechRemainingPartCount(mech) : 0;
  const attackActions = mech ? getMechAttackActions(mech) : [];

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-zinc-700/90 bg-zinc-950/96 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-zinc-800 bg-zinc-900/90 px-5 py-3.5">
          <div className="flex items-center gap-3">
            {portraitUrl && (
              <img
                src={portraitUrl}
                alt={mech?.pilot.name ?? unit.callsign}
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
                className="h-12 w-12 rounded-xl border border-zinc-700 object-cover"
              />
            )}
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-black text-zinc-100">{unit.callsign}</h3>
                <span
                  className={`rounded px-2 py-0.5 text-[10px] font-black uppercase ${
                    unit.faction === 'RDL'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      : 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                  }`}
                >
                  {unit.faction} {unit.kind}
                </span>
                {unit.destroyed && (
                  <span className="rounded bg-red-600/30 px-2 py-0.5 text-[10px] font-black uppercase text-red-200">
                    DESTROYED
                  </span>
                )}
              </div>
              <div className="mt-0.5 text-xs text-zinc-400">
                Grid ({unit.pos.col + 1}, {unit.pos.row + 1}) • Facing {unit.facing}
                {mech && ` • Pilot: ${mech.pilot.name}`}
                {unit.selectedTiming && ` • Timing: ${unit.selectedTiming.toUpperCase()}`}
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label="Close Unit Dossier"
            className="rounded-lg border border-zinc-700 bg-zinc-800 p-1.5 text-zinc-300 hover:border-zinc-500 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {mech && (
            <>
              {/* Quick Stats Strip */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/75 px-3 py-2 text-center">
                  <div className="text-[10px] font-bold uppercase text-zinc-400">Stance</div>
                  <div className="mt-0.5 text-xs font-black uppercase text-amber-300">{mech.stance}</div>
                </div>
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/75 px-3 py-2 text-center">
                  <div className="text-[10px] font-bold uppercase text-zinc-400">Link Dial</div>
                  <div className="mt-0.5 font-mono text-xs font-black text-emerald-300">
                    {mech.linkValue}/{mech.linkMax}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/75 px-3 py-2 text-center">
                  <div className="text-[10px] font-bold uppercase text-zinc-400">Dodge</div>
                  <div className="mt-0.5 flex items-center justify-center gap-1 font-mono text-xs font-black text-sky-300">
                    <Shield className="h-3.5 w-3.5" /> {getMechTotalDodge(mech)}B
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/75 px-3 py-2 text-center">
                  <div className="text-[10px] font-bold uppercase text-zinc-400">Electronic</div>
                  <div className="mt-0.5 flex items-center justify-center gap-1 font-mono text-xs font-black text-amber-300">
                    <Zap className="h-3.5 w-3.5" /> {getMechTotalElectronic(mech)}Y
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/75 px-3 py-2 text-center">
                  <div className="text-[10px] font-bold uppercase text-zinc-400">Integrity</div>
                  <div
                    className={`mt-0.5 flex items-center justify-center gap-1 font-mono text-xs font-black ${
                      remainingParts <= 2 ? 'text-red-400' : 'text-zinc-100'
                    }`}
                  >
                    {remainingParts <= 2 ? <AlertTriangle className="h-3.5 w-3.5" /> : <Crosshair className="h-3.5 w-3.5" />}
                    {remainingParts} Parts
                  </div>
                </div>
              </div>

              {/* 2-Column Parts & Weapons */}
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Modular Parts (Armor / Structure / Parry)
                  </div>
                  {ALL_PART_SLOTS.map((slot) => {
                    const part = mech.parts[slot];
                    if (!part) return null;
                    return (
                      <div
                        key={slot}
                        className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                          part.destroyed
                            ? 'border-red-900/70 bg-red-950/35 text-zinc-400 line-through'
                            : part.damaged
                              ? 'border-orange-500/60 bg-orange-950/30 text-orange-100'
                              : 'border-zinc-800 bg-zinc-900/70 text-zinc-100'
                        }`}
                      >
                        <div className="min-w-0 pr-2">
                          <span className="text-[10px] font-bold uppercase text-zinc-400">{SLOT_LABELS[slot]}: </span>
                          <span className="font-semibold">{part.card.name}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2 font-mono text-[11px]">
                          <span className="text-zinc-400">
                            A{part.card.armor}/S{part.card.structure}
                            {part.card.parry > 0 ? `/P${part.card.parry}` : ''}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9px] font-black uppercase ${
                              part.destroyed
                                ? 'bg-red-600/40 text-red-200'
                                : part.damaged
                                  ? 'bg-orange-500/40 text-orange-200'
                                  : 'bg-emerald-500/20 text-emerald-300'
                            }`}
                          >
                            {part.destroyed ? 'DEAD' : part.damaged ? 'DMG' : 'OK'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Equipped Weapons & Attack Dice
                  </div>
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {attackActions.length === 0 ? (
                      <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3 text-xs italic text-zinc-500">
                        No functional weapons remaining.
                      </div>
                    ) : (
                      attackActions.map((item, idx) => (
                        <div
                          key={`${item.slot}-${item.action.id}-${idx}`}
                          className="rounded-lg border border-zinc-800 bg-zinc-900/70 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 font-bold text-zinc-100">
                              <Swords className="h-3.5 w-3.5 text-amber-400" /> {item.action.name}
                            </span>
                            <span className="font-mono text-[11px] font-bold text-amber-300">
                              {item.action.yellowDice}Y/{item.action.redDice}R • R{item.action.range === 0 ? 'Melee' : item.action.range}
                            </span>
                          </div>
                          {item.action.description && (
                            <p className="mt-0.5 text-[11px] text-zinc-400">{item.action.description}</p>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Status Tokens */}
              <div className="flex flex-wrap items-center gap-2 border-t border-zinc-800 pt-3 text-[11px]">
                <span className="text-zinc-500 uppercase font-bold text-[10px]">Status:</span>
                <span className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-zinc-300">
                  CMD Tokens ×{unit.commandTokens}
                </span>
                {unit.interceptTokens > 0 && (
                  <span className="rounded border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-cyan-200">
                    AMS Intercept ×{unit.interceptTokens}
                  </span>
                )}
                {mech.fragileTokens > 0 && (
                  <span className="rounded border border-rose-500/50 bg-rose-500/20 px-2 py-0.5 text-rose-200">
                    Fragile ×{mech.fragileTokens}
                  </span>
                )}
                {mech.immobilized && (
                  <span className="rounded border border-amber-500/50 bg-amber-500/20 px-2 py-0.5 text-amber-200">
                    Immobilized
                  </span>
                )}
                {mech.fireControlJammed && (
                  <span className="rounded border border-purple-500/50 bg-purple-500/20 px-2 py-0.5 text-purple-200">
                    Fire Control Jammed
                  </span>
                )}
              </div>
            </>
          )}

          {drone && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-3 text-center">
                <div className="text-[10px] font-bold uppercase text-zinc-400">Armor / Struct</div>
                <div className="mt-1 font-mono text-sm font-black text-amber-300">
                  A{drone.armor} / S{drone.structure}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-3 text-center">
                <div className="text-[10px] font-bold uppercase text-zinc-400">Dodge</div>
                <div className="mt-1 font-mono text-sm font-black text-sky-300">{drone.dodge}B</div>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-3 text-center">
                <div className="text-[10px] font-bold uppercase text-zinc-400">Move</div>
                <div className="mt-1 font-mono text-sm font-black text-emerald-300">
                  {drone.move} {unit.isFlying ? '(FLY)' : '(GND)'}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-3 text-center">
                <div className="text-[10px] font-bold uppercase text-zinc-400">State</div>
                <div className="mt-1 text-xs font-black uppercase text-zinc-100">
                  {unit.droneDamaged ? 'DAMAGED' : 'INTACT'}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
