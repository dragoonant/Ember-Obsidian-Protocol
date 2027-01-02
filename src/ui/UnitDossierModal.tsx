import { useEffect } from 'react';
import { AlertTriangle, Compass, Crosshair, Rocket, Shield, Swords, X, Zap } from 'lucide-react';
import {
  ALL_PART_SLOTS,
  getMechAttackActions,
  getMechRemainingPartCount,
  getMechTotalDodge,
  getMechTotalElectronic,
} from '../engine/catalog';
import { getMechManeuverRange, getMechMoveActions, getMechProjectileActions, type BoardUnit } from '../engine/game';
import type { ActionCard, PartSlot, Stance } from '../engine/types';
import { TacticalTooltip } from './TacticalTooltip';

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

const STANCE_DETAIL: Record<Stance, string> = {
  offensive: 'Activates hollow Yellow & Red attack icons (✸ / ♦) for maximum firepower.',
  defensive: 'Activates hollow White double-shield icons (🛡🛡) on Armor Defense rolls.',
  mobility: 'Doubles Maneuver range and adds Blue Dodge dice (↪) to evade Heavy & Light Hits.',
  shutdown: 'Mech is powered down: cannot act or dodge and attackers freely pick hit location until Reboot.',
};

function formatRangeBadge(action: ActionCard): string {
  if (action.range === null || action.range === undefined || action.range <= 0) {
    return action.type.toLowerCase() === 'melee' ? 'Range: Adj (Melee)' : 'Range: Self / Adj';
  }
  return `Range: ${action.range} tiles`;
}

function formatSpeedCost(speed?: string | null): { label: string; detail: string } {
  const s = (speed ?? '').toLowerCase();
  if (s.includes('long') || s.includes('3')) {
    return { label: 'Long (✖■■)', detail: 'Costs 1 Maneuver Tick + 2 Action Ticks (cannot Maneuver first).' };
  }
  if (s.includes('med') || s.includes('2')) {
    return { label: 'Medium (■■)', detail: 'Costs 2 Action Ticks (allows Maneuver beforehand).' };
  }
  return { label: 'Short (■)', detail: 'Costs 1 Action Tick (allows Maneuver + a 2nd Short Action of any Timing).' };
}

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
  const projActions = mech ? getMechProjectileActions(unit) : [];
  const moveActions = mech ? getMechMoveActions(unit) : [];
  const maneuverRange = mech ? getMechManeuverRange(unit) : 0;

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
    >
      <div className="flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-zinc-700/90 bg-zinc-950/96 shadow-2xl">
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
              <div className="flex flex-wrap items-center gap-2">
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

        {/* Scrollable Body */}
        <div className="overflow-y-auto p-5 space-y-4">
          <div className="text-[11px] text-zinc-400">
            Hover or <strong className="text-amber-300">long-tap</strong> any stat, part, weapon, or status token below for a rulebook explanation.
          </div>

          {mech && (
            <>
              {/* Quick Stats Strip (Every Stat Wrapped in Hover & Long-Tap Tooltip!) */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
                <TacticalTooltip
                  block
                  title={`${mech.stance.toUpperCase()} Stance`}
                  badge="Active Mode"
                  body={<p>{STANCE_DETAIL[mech.stance]}</p>}
                >
                  <div className="w-full cursor-help rounded-xl border border-zinc-800 bg-zinc-900/75 px-2.5 py-2 text-center hover:border-amber-500/50 transition">
                    <div className="text-[10px] font-bold uppercase text-zinc-400">Stance</div>
                    <div className="mt-0.5 text-xs font-black uppercase text-amber-300">{mech.stance.slice(0, 3)}</div>
                  </div>
                </TacticalTooltip>

                <TacticalTooltip
                  block
                  title="Link Value Dial"
                  badge={`${mech.linkValue}/${mech.linkMax}`}
                  body={
                    <p>
                      Neural sync &amp; power reserve. At <strong>Link ≥ 2</strong> you can spend 1 Link to <strong>Focus</strong> (reroll weak dice). Losing a part drops Link by 1; hitting <strong>0 Link</strong> forces immediate <strong>Shutdown</strong>!
                    </p>
                  }
                >
                  <div className="w-full cursor-help rounded-xl border border-zinc-800 bg-zinc-900/75 px-2.5 py-2 text-center hover:border-emerald-500/50 transition">
                    <div className="text-[10px] font-bold uppercase text-zinc-400">Link Dial</div>
                    <div className="mt-0.5 font-mono text-xs font-black text-emerald-300">
                      {mech.linkValue}/{mech.linkMax}
                    </div>
                  </div>
                </TacticalTooltip>

                <TacticalTooltip
                  block
                  title="Dodge Pool (Blue d8)"
                  badge={`${getMechTotalDodge(mech)} Blue`}
                  body={
                    <p>
                      Sum of Dodge across all intact parts. In <strong>Mobility Stance</strong>, rolls{' '}
                      <strong>{getMechTotalDodge(mech)} Blue Dodge dice</strong> against attacks — each <strong>↪ Dodge</strong> cancels a Heavy (✸) or Light (♦) Hit completely!
                    </p>
                  }
                >
                  <div className="w-full cursor-help rounded-xl border border-zinc-800 bg-zinc-900/75 px-2.5 py-2 text-center hover:border-sky-500/50 transition">
                    <div className="text-[10px] font-bold uppercase text-zinc-400">Dodge</div>
                    <div className="mt-0.5 flex items-center justify-center gap-1 font-mono text-xs font-black text-sky-300">
                      <Shield className="h-3.5 w-3.5" /> {getMechTotalDodge(mech)}B
                    </div>
                  </div>
                </TacticalTooltip>

                <TacticalTooltip
                  block
                  title="Electronic Value (EV)"
                  badge={`${getMechTotalElectronic(mech)} Yellow`}
                  body={
                    <p>
                      Sum of Electronic Value across intact parts. Rolls <strong>{getMechTotalElectronic(mech)} Yellow dice</strong> in Electronic Warfare Counter-Rolls (more <strong>⚡</strong> wins, then <strong>♦</strong>, ties to initiator).
                    </p>
                  }
                >
                  <div className="w-full cursor-help rounded-xl border border-zinc-800 bg-zinc-900/75 px-2.5 py-2 text-center hover:border-amber-500/50 transition">
                    <div className="text-[10px] font-bold uppercase text-zinc-400">Electronic</div>
                    <div className="mt-0.5 flex items-center justify-center gap-1 font-mono text-xs font-black text-amber-300">
                      <Zap className="h-3.5 w-3.5" /> {getMechTotalElectronic(mech)}Y
                    </div>
                  </div>
                </TacticalTooltip>

                <TacticalTooltip
                  block
                  title="Maneuver Move Range"
                  badge={`${maneuverRange} tiles`}
                  body={
                    <p>
                      Orthogonal Manhattan tiles this Mech can move by spending its <strong>✖ Maneuver Tick</strong>. Doubles automatically in <strong>Mobility Stance</strong>! If Chassis is destroyed, Maneuver can only change Facing.
                    </p>
                  }
                >
                  <div className="w-full cursor-help rounded-xl border border-zinc-800 bg-zinc-900/75 px-2.5 py-2 text-center hover:border-sky-500/50 transition">
                    <div className="text-[10px] font-bold uppercase text-zinc-400">Maneuver</div>
                    <div className="mt-0.5 flex items-center justify-center gap-1 font-mono text-xs font-black text-sky-200">
                      <Compass className="h-3.5 w-3.5" /> {maneuverRange}
                    </div>
                  </div>
                </TacticalTooltip>

                <TacticalTooltip
                  block
                  title="Structural Integrity"
                  badge={`${remainingParts} / 5 Parts`}
                  body={
                    <p>
                      Count of non-destroyed modular parts. If a Mech drops to <strong>≤ 2 remaining parts</strong>, it suffers <strong>Integrity Loss</strong> and is removed from the battlefield at End Phase! Destroying the Torso eliminates it immediately.
                    </p>
                  }
                >
                  <div className="w-full cursor-help rounded-xl border border-zinc-800 bg-zinc-900/75 px-2.5 py-2 text-center hover:border-red-500/50 transition">
                    <div className="text-[10px] font-bold uppercase text-zinc-400">Integrity</div>
                    <div
                      className={`mt-0.5 flex items-center justify-center gap-1 font-mono text-xs font-black ${
                        remainingParts <= 2 ? 'text-red-400' : 'text-zinc-100'
                      }`}
                    >
                      {remainingParts <= 2 ? <AlertTriangle className="h-3.5 w-3.5" /> : <Crosshair className="h-3.5 w-3.5" />}
                      {remainingParts} Pts
                    </div>
                  </div>
                </TacticalTooltip>
              </div>

              {/* Pilot Trait & Timing Initiatives */}
              <TacticalTooltip
                block
                title={`Pilot: ${mech.pilot.name}`}
                badge={`Max Link ${mech.pilot.linkMax}`}
                body={
                  <div className="space-y-1">
                    {mech.pilot.trait && (
                      <p>
                        <strong className="text-amber-300">{mech.pilot.trait}:</strong>{' '}
                        {mech.pilot.traitDescription || 'Special pilot capability.'}
                      </p>
                    )}
                    <p className="text-zinc-300">
                      <strong>Timing Initiatives (lower acts first on ties):</strong>{' '}
                      Swift {mech.pilot.initiative.swift}, Melee {mech.pilot.initiative.melee}, Proj {mech.pilot.initiative.projectile}, Firing {mech.pilot.initiative.firing}, Move {mech.pilot.initiative.movement}, Tact {mech.pilot.initiative.tactical}.
                    </p>
                  </div>
                }
              >
                <div className="flex w-full cursor-help flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-xs hover:border-amber-500/40 transition">
                  <div>
                    <span className="text-[10px] font-bold uppercase text-zinc-400">Pilot: </span>
                    <strong className="text-zinc-100">{mech.pilot.name}</strong>
                    {mech.pilot.trait && (
                      <span className="ml-2 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                        {mech.pilot.trait}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5 font-mono text-[10px] text-zinc-400">
                    <span>SWF:{mech.pilot.initiative.swift}</span>
                    <span>MEL:{mech.pilot.initiative.melee}</span>
                    <span>PRJ:{mech.pilot.initiative.projectile}</span>
                    <span>FIR:{mech.pilot.initiative.firing}</span>
                    <span>MOV:{mech.pilot.initiative.movement}</span>
                    <span>TAC:{mech.pilot.initiative.tactical}</span>
                  </div>
                </div>
              </TacticalTooltip>

              {/* 2-Column Parts & Weapons (Every Item Long-Tap / Hover Inspectable!) */}
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Modular Parts (Armor / Structure / Parry)
                  </div>
                  {ALL_PART_SLOTS.map((slot) => {
                    const part = mech.parts[slot];
                    if (!part) return null;
                    const isDetachable = slot === 'leftArm' || slot === 'rightArm' || slot === 'backpack';
                    const activeDefense = part.damaged ? part.card.structure : part.card.armor;
                    return (
                      <TacticalTooltip
                        key={slot}
                        block
                        title={`${SLOT_LABELS[slot]}: ${part.card.name}`}
                        badge={part.destroyed ? 'DESTROYED' : part.damaged ? 'DAMAGED' : 'INTACT'}
                        body={
                          <div className="space-y-1">
                            <p>
                              <strong>A{part.card.armor}</strong> = White Defense dice while Intact.{' '}
                              <strong>S{part.card.structure}</strong> = White Defense dice while Damaged (S0 means destroyed on 1st Penetration!).
                              {part.card.parry > 0 && (
                                <>
                                  {' '}
                                  <strong>P{part.card.parry}</strong> = Bonus White Parry dice in Melee.
                                </>
                              )}
                            </p>
                            <p className="text-zinc-300">
                              Currently rolls <strong>{part.destroyed ? 0 : activeDefense} White dice</strong> on defense.
                              {part.card.dodge > 0 ? ` • +${part.card.dodge}B Dodge` : ''}
                              {part.card.electronic > 0 ? ` • +${part.card.electronic}Y EV` : ''}
                              {part.card.maneuver > 0 ? ` • Maneuver ${part.card.maneuver}` : ''}
                            </p>
                            <p className="text-zinc-400">
                              {slot === 'torso'
                                ? 'Critical Core: If Torso is destroyed, the entire Mech is eliminated immediately!'
                                : slot === 'chassis'
                                  ? 'Legs: If Chassis is destroyed, the Mech kneels crippled and can only turn Facing on Maneuver.'
                                  : isDetachable
                                    ? 'Magnetic Limb: If destroyed, physically blows off the 3D Mech, loses all actions on this part, and costs -1 Link!'
                                    : ''}
                            </p>
                          </div>
                        }
                      >
                        <div
                          className={`flex w-full cursor-help items-center justify-between rounded-lg border px-3 py-2 text-xs transition hover:border-amber-400/60 ${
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
                      </TacticalTooltip>
                    );
                  })}
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Equipped Weapons, Ranges &amp; Actions
                  </div>
                  <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                    {attackActions.length === 0 && projActions.length === 0 && moveActions.length === 0 ? (
                      <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3 text-xs italic text-zinc-500">
                        No functional weapons or actions remaining.
                      </div>
                    ) : (
                      <>
                        {attackActions.map((item, idx) => {
                          const speed = formatSpeedCost(item.action.speed);
                          const rangeText = formatRangeBadge(item.action);
                          return (
                            <TacticalTooltip
                              key={`atk-${item.slot}-${item.action.id}-${idx}`}
                              block
                              title={item.action.name}
                              badge={`${item.action.type} • ${speed.label}`}
                              body={
                                <div className="space-y-1">
                                  <p>
                                    <strong>{rangeText}</strong> (measured orthogonally in Large Grids; requires Front 90° Arc &amp; Line of Sight).
                                  </p>
                                  <p>
                                    Attack Dice: <strong className="text-amber-300">{item.action.yellowDice} Yellow (Precision)</strong> &amp;{' '}
                                    <strong className="text-red-300">{item.action.redDice} Red (Heavy)</strong> d8.
                                  </p>
                                  <p className="text-zinc-400">{speed.detail}</p>
                                  {item.action.description && <p className="text-zinc-200">{item.action.description}</p>}
                                </div>
                              }
                              footer={`Mounted on ${SLOT_LABELS[item.slot]} (${item.partName})`}
                            >
                              <div className="w-full cursor-help rounded-lg border border-zinc-800 bg-zinc-900/70 px-3 py-2 text-xs hover:border-amber-400/60 transition">
                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                  <span className="flex items-center gap-1.5 font-bold text-zinc-100">
                                    <Swords className="h-3.5 w-3.5 text-amber-400" /> {item.action.name}
                                  </span>
                                  <div className="flex items-center gap-1.5 font-mono text-[10px]">
                                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-bold text-amber-300">
                                      {item.action.yellowDice}Y/{item.action.redDice}R
                                    </span>
                                    <span className="rounded bg-sky-500/15 px-1.5 py-0.5 font-bold text-sky-200">
                                      {rangeText}
                                    </span>
                                  </div>
                                </div>
                                <div className="mt-0.5 flex items-center justify-between text-[10px] text-zinc-400">
                                  <span>{item.action.type} • {speed.label}</span>
                                  <span>{SLOT_LABELS[item.slot]}</span>
                                </div>
                                {item.action.description && (
                                  <p className="mt-1 text-[11px] text-zinc-400 line-clamp-2">{item.action.description}</p>
                                )}
                              </div>
                            </TacticalTooltip>
                          );
                        })}

                        {projActions.map((item, idx) => {
                          const ammoLeft = item.action.ammo ? unit.ammoRemaining[item.action.id] ?? 0 : null;
                          const r = item.action.range ?? 6;
                          return (
                            <TacticalTooltip
                              key={`proj-${item.slot}-${idx}`}
                              block
                              title={item.projectileCard.name}
                              badge={`Projectile • Range ${r}`}
                              body={
                                <div className="space-y-1">
                                  <p>
                                    Deploys a guided projectile or mine up to <strong>Range {r} tiles</strong>. In the <strong>Delay Phase</strong> it seeks nearby enemies and detonates for Explosion Damage!
                                  </p>
                                  {item.action.description && <p className="text-zinc-200">{item.action.description}</p>}
                                </div>
                              }
                              footer={ammoLeft !== null ? `Ammo left: ${ammoLeft} • Mounted on ${SLOT_LABELS[item.slot]}` : `Mounted on ${SLOT_LABELS[item.slot]}`}
                            >
                              <div className="w-full cursor-help rounded-lg border border-orange-500/35 bg-orange-950/20 px-3 py-2 text-xs hover:border-orange-400 transition">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="flex items-center gap-1.5 font-bold text-orange-200">
                                    <Rocket className="h-3.5 w-3.5 text-orange-400" /> {item.projectileCard.name}
                                  </span>
                                  <span className="rounded bg-orange-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-orange-200">
                                    Range: {r} tiles{ammoLeft !== null ? ` • ×${ammoLeft}` : ''}
                                  </span>
                                </div>
                              </div>
                            </TacticalTooltip>
                          );
                        })}

                        {moveActions.map((item, idx) => {
                          const r = item.action.range ?? 1;
                          return (
                            <TacticalTooltip
                              key={`mv-${item.slot}-${idx}`}
                              block
                              title={item.action.name}
                              badge={`Move Action • Range ${r}`}
                              body={
                                <p>
                                  Special movement up to <strong>{r} tiles</strong> spent with an <strong>■ Action Tick</strong>
                                  {item.isFlying ? ' (Flying Movement — leaps over terrain & units!)' : '.'}{' '}
                                  {item.action.description}
                                </p>
                              }
                            >
                              <div className="w-full cursor-help rounded-lg border border-sky-500/30 bg-sky-950/20 px-3 py-2 text-xs hover:border-sky-400 transition">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="flex items-center gap-1.5 font-bold text-sky-200">
                                    <Compass className="h-3.5 w-3.5 text-sky-400" /> {item.action.name}
                                  </span>
                                  <span className="rounded bg-sky-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-200">
                                    Range: {r} tiles
                                  </span>
                                </div>
                              </div>
                            </TacticalTooltip>
                          );
                        })}
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Status Tokens (All Hover & Long-Tap Inspectable!) */}
              <div className="flex flex-wrap items-center gap-2 border-t border-zinc-800 pt-3 text-[11px]">
                <span className="text-zinc-500 uppercase font-bold text-[10px]">Status:</span>
                <TacticalTooltip
                  title="Command Tokens (CMD)"
                  badge={`×${unit.commandTokens}`}
                  body={<p>Spent during the <strong>Command Phase</strong> to order allied Drones to move before Timing Dials are set.</p>}
                >
                  <span className="cursor-help rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-zinc-300">
                    CMD Tokens ×{unit.commandTokens}
                  </span>
                </TacticalTooltip>
                {unit.interceptTokens > 0 && (
                  <TacticalTooltip
                    title="AMS Interception Tokens"
                    badge={`×${unit.interceptTokens}`}
                    body={<p>Automatically shoots down incoming enemy Missiles or Grenades targeting nearby allies during Delay Phase (Rule 4.9).</p>}
                  >
                    <span className="cursor-help rounded border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-cyan-200">
                      AMS Intercept ×{unit.interceptTokens}
                    </span>
                  </TacticalTooltip>
                )}
                {mech.fragileTokens > 0 && (
                  <TacticalTooltip
                    title="Fragile Tokens"
                    badge={`×${mech.fragileTokens}`}
                    body={<p>Each Fragile token removes <strong>-1 White Armor Defense die</strong> when defending (minimum 1 White die).</p>}
                  >
                    <span className="cursor-help rounded border border-rose-500/50 bg-rose-500/20 px-2 py-0.5 text-rose-200">
                      Fragile ×{mech.fragileTokens}
                    </span>
                  </TacticalTooltip>
                )}
                {mech.immobilized && (
                  <TacticalTooltip
                    title="Immobilized"
                    body={<p>Prevents Maneuver &amp; Movement actions and disables Mobility Dodge bonuses until cleared in End Phase.</p>}
                  >
                    <span className="cursor-help rounded border border-amber-500/50 bg-amber-500/20 px-2 py-0.5 text-amber-200">
                      Immobilized
                    </span>
                  </TacticalTooltip>
                )}
                {mech.fireControlJammed && (
                  <TacticalTooltip
                    title="Fire Control Jammed"
                    body={<p>Inflicted by Electronic Warfare! Disrupts attack accuracy until cleared at End Phase.</p>}
                  >
                    <span className="cursor-help rounded border border-purple-500/50 bg-purple-500/20 px-2 py-0.5 text-purple-200">
                      Fire Control Jammed
                    </span>
                  </TacticalTooltip>
                )}
              </div>
            </>
          )}

          {drone && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <TacticalTooltip
                  block
                  title="Drone Armor & Structure"
                  badge={`A${drone.armor} / S${drone.structure}`}
                  body={
                    <p>
                      Rolls <strong>{drone.armor} White Defense dice</strong> while Intact. If Penetrated, switches to Structure (<strong>S{drone.structure}</strong>); drones with S0 are destroyed on the 1st Penetration!
                    </p>
                  }
                >
                  <div className="w-full cursor-help rounded-xl border border-zinc-800 bg-zinc-900/75 p-3 text-center hover:border-amber-400/50">
                    <div className="text-[10px] font-bold uppercase text-zinc-400">Armor / Struct</div>
                    <div className="mt-1 font-mono text-sm font-black text-amber-300">
                      A{drone.armor} / S{drone.structure}
                    </div>
                  </div>
                </TacticalTooltip>

                <TacticalTooltip
                  block
                  title="Drone Dodge Pool"
                  badge={`${drone.dodge} Blue`}
                  body={<p>Rolls <strong>{drone.dodge} Blue Dodge dice</strong> against incoming attacks to cancel Heavy or Light Hits completely.</p>}
                >
                  <div className="w-full cursor-help rounded-xl border border-zinc-800 bg-zinc-900/75 p-3 text-center hover:border-sky-400/50">
                    <div className="text-[10px] font-bold uppercase text-zinc-400">Dodge</div>
                    <div className="mt-1 font-mono text-sm font-black text-sky-300">{drone.dodge}B</div>
                  </div>
                </TacticalTooltip>

                <TacticalTooltip
                  block
                  title="Drone Movement"
                  badge={`${drone.move} tiles`}
                  body={
                    <p>
                      Moves up to <strong>{drone.move} tiles</strong> when ordered by a Mech spending 1 Command Token.{' '}
                      {unit.isFlying
                        ? 'Flying Unit: flies straight over bunkers, barriers, and enemies!'
                        : 'Ground Unit: moves orthogonally around terrain and intact containers.'}
                    </p>
                  }
                >
                  <div className="w-full cursor-help rounded-xl border border-zinc-800 bg-zinc-900/75 p-3 text-center hover:border-emerald-400/50">
                    <div className="text-[10px] font-bold uppercase text-zinc-400">Move</div>
                    <div className="mt-1 font-mono text-sm font-black text-emerald-300">
                      {drone.move} {unit.isFlying ? '(FLY)' : '(GND)'}
                    </div>
                  </div>
                </TacticalTooltip>

                <TacticalTooltip
                  block
                  title="Drone Condition"
                  badge={unit.droneDamaged ? 'DAMAGED' : 'INTACT'}
                  body={
                    <p>
                      {unit.droneDamaged
                        ? 'Damaged! Defends with Structure dice and will be destroyed on the next Penetration.'
                        : 'Intact and operating at full Armor Value.'}
                    </p>
                  }
                >
                  <div className="w-full cursor-help rounded-xl border border-zinc-800 bg-zinc-900/75 p-3 text-center">
                    <div className="text-[10px] font-bold uppercase text-zinc-400">State</div>
                    <div className="mt-1 text-xs font-black uppercase text-zinc-100">
                      {unit.droneDamaged ? 'DAMAGED' : 'INTACT'}
                    </div>
                  </div>
                </TacticalTooltip>
              </div>

              {/* Drone Automatic & Command Actions with Ranges */}
              {drone.actions.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Drone Weapons &amp; Automatic Actions
                  </div>
                  {drone.actions.map((act, idx) => {
                    const rangeText = formatRangeBadge(act);
                    return (
                      <TacticalTooltip
                        key={`${act.id}-${idx}`}
                        block
                        title={act.name}
                        badge={`${act.mode || act.type} • ${rangeText}`}
                        body={
                          <div className="space-y-1">
                            <p>
                              <strong>{rangeText}</strong> • Dice:{' '}
                              <strong className="text-amber-300">{act.yellowDice}Y</strong> /{' '}
                              <strong className="text-red-300">{act.redDice}R</strong>.
                            </p>
                            <p className="text-zinc-300">
                              {act.description || 'Fires automatically during Automatic Phase at the nearest valid enemy in Range & LoS.'}
                            </p>
                          </div>
                        }
                      >
                        <div className="w-full cursor-help rounded-lg border border-zinc-800 bg-zinc-900/70 px-3 py-2 text-xs hover:border-cyan-400/60 transition">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-zinc-100">{act.name}</span>
                            <div className="flex items-center gap-1.5 font-mono text-[10px]">
                              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-bold text-amber-300">
                                {act.yellowDice}Y/{act.redDice}R
                              </span>
                              <span className="rounded bg-sky-500/15 px-1.5 py-0.5 font-bold text-sky-200">
                                {rangeText}
                              </span>
                            </div>
                          </div>
                          {act.description && <p className="mt-1 text-[11px] text-zinc-400">{act.description}</p>}
                        </div>
                      </TacticalTooltip>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
