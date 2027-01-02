import { Shield, Zap, Crosshair, RotateCcw, Wrench, AlertTriangle, Swords } from 'lucide-react';
import {
  ALL_PART_SLOTS,
  buildMechFromBlueprint,
  getMechAttackActions,
  getMechPoints,
  getMechRemainingPartCount,
  getMechTotalDodge,
  getMechTotalElectronic,
  getPartsForFactionSlot,
  getPilotsForFaction,
  STARTER_SQUADS,
} from '../engine/catalog';
import type { CombatantMech, PartSlot, Stance } from '../engine/types';
import { TacticalTooltip } from './TacticalTooltip';

interface MechSheetCardProps {
  role: 'ATTACKER' | 'DEFENDER';
  mech: CombatantMech;
  onChange: (next: CombatantMech) => void;
  highlightedSlot?: PartSlot | null;
}

const SLOT_LABELS: Record<PartSlot, string> = {
  torso: 'Torso (T)',
  chassis: 'Chassis (C)',
  leftArm: 'Left Arm (L)',
  rightArm: 'Right Arm (R)',
  backpack: 'Backpack (B)',
};

const STANCE_BTNS: Array<{ id: Stance; label: string; activeCls: string; desc: string }> = [
  { id: 'offensive', label: 'OFF', activeCls: 'bg-red-500/25 border-red-500 text-red-200', desc: 'Activates hollow Yellow & Red attack icons (✸/♦) for maximum lethality.' },
  { id: 'defensive', label: 'DEF', activeCls: 'bg-amber-500/25 border-amber-400 text-amber-200', desc: 'Activates hollow White double-shield icons (🛡🛡) to tank incoming Light Hits.' },
  { id: 'mobility', label: 'MOB', activeCls: 'bg-sky-500/25 border-sky-400 text-sky-200', desc: 'Doubles Maneuver range and activates hollow Blue Dodge icons (↪) to evade Heavy Hits.' },
  { id: 'shutdown', label: 'SHUT', activeCls: 'bg-zinc-600/40 border-zinc-400 text-zinc-200', desc: 'Forced at 0 Link: Mech cannot act or dodge until Rebooted on its next activation.' },
];

export function MechSheetCard({ role, mech, onChange, highlightedSlot }: MechSheetCardProps) {
  const factionKey: 'RDL' | 'UN' = mech.faction === 'UN' ? 'UN' : 'RDL';
  const totalDodge = getMechTotalDodge(mech);
  const totalEV = getMechTotalElectronic(mech);
  const totalPts = getMechPoints(mech);
  const remainingParts = getMechRemainingPartCount(mech);
  const integrityLoss = remainingParts <= 2;
  const equippedWeapons = getMechAttackActions(mech);

  const allPresets = STARTER_SQUADS.flatMap((sq) =>
    sq.mechs.map((bp) => ({ squad: sq, blueprint: bp }))
  );

  const handlePresetChange = (presetKey: string) => {
    const found = allPresets.find((p) => `${p.squad.id}:${p.blueprint.id}` === presetKey);
    if (!found) return;
    onChange(buildMechFromBlueprint(found.blueprint, found.squad.faction));
  };

  const handlePartSwap = (slot: PartSlot, partId: string) => {
    if (!partId) {
      const nextParts = { ...mech.parts };
      delete nextParts[slot];
      onChange({ ...mech, parts: nextParts });
      return;
    }
    const card = getPartsForFactionSlot(factionKey, slot).find((p) => p.id === partId);
    if (!card) return;
    onChange({
      ...mech,
      parts: {
        ...mech.parts,
        [slot]: {
          slot,
          card,
          damaged: false,
          destroyed: false,
          repaired: false,
          discarded: false,
        },
      },
    });
  };

  const handlePilotSwap = (pilotId: string) => {
    const pilot = getPilotsForFaction(factionKey).find((p) => p.id === pilotId);
    if (!pilot) return;
    onChange({ ...mech, pilot, linkMax: pilot.linkMax, linkValue: Math.min(mech.linkValue, pilot.linkMax) });
  };

  const cyclePartCondition = (slot: PartSlot) => {
    const st = mech.parts[slot];
    if (!st) return;
    // Cycle: Intact -> (Damaged if structure > 0) -> Destroyed -> Repaired -> Intact
    let next = { ...st };
    if (!st.damaged && !st.destroyed && !st.repaired) {
      if (st.card.structure > 0) next = { ...st, damaged: true };
      else next = { ...st, destroyed: true };
    } else if (st.damaged && !st.destroyed) {
      next = { ...st, damaged: false, destroyed: true };
    } else if (st.destroyed) {
      next = { ...st, damaged: false, destroyed: false, repaired: true };
    } else {
      next = { ...st, damaged: false, destroyed: false, repaired: false };
    }
    onChange({ ...mech, parts: { ...mech.parts, [slot]: next } });
  };

  const resetHealth = () => {
    const nextParts = { ...mech.parts };
    for (const slot of ALL_PART_SLOTS) {
      if (nextParts[slot]) {
        nextParts[slot] = { ...nextParts[slot]!, damaged: false, destroyed: false, repaired: false };
      }
    }
    onChange({
      ...mech,
      parts: nextParts,
      linkValue: mech.linkMax,
      stance: mech.stance === 'shutdown' ? 'defensive' : mech.stance,
      fragileTokens: 0,
      immobilized: false,
      fireControlJammed: false,
    });
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-zinc-800 bg-zinc-900/75 p-4 shadow-lg">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
              role === 'ATTACKER'
                ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                : 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
            }`}
          >
            {role}
          </span>
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
              factionKey === 'RDL'
                ? 'bg-amber-500/20 text-amber-300'
                : 'bg-blue-500/20 text-blue-300'
            }`}
          >
            {factionKey}
          </span>
          <span className="text-xs font-mono text-zinc-400">{totalPts} pts</span>
        </div>

        <button
          onClick={resetHealth}
          aria-label="Restore all parts, Link, and tokens"
          className="flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800/80 px-2 py-1 text-[11px] text-zinc-300 hover:border-zinc-500 hover:text-white transition"
        >
          <RotateCcw className="h-3 w-3" /> Reset
        </button>
      </div>

      {/* Starter Preset Picker */}
      <div>
        <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
          Starter Mech Preset
        </label>
        <select
          value={
            allPresets.find((p) => p.blueprint.id === mech.id)
              ? `${allPresets.find((p) => p.blueprint.id === mech.id)!.squad.id}:${mech.id}`
              : ''
          }
          onChange={(e) => handlePresetChange(e.target.value)}
          className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs font-medium text-zinc-100 focus:border-amber-500 focus:outline-none"
        >
          {STARTER_SQUADS.map((sq) => (
            <optgroup key={sq.id} label={`${sq.name} (${sq.totalPoints} pts)`}>
              {sq.mechs.map((bp) => (
                <option key={bp.id} value={`${sq.id}:${bp.id}`}>
                  [{sq.faction}] {bp.callsign} ({bp.points} pts)
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      {/* Stance + Link Dial Row */}
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            Active Stance
          </span>
          <div className="grid grid-cols-4 gap-1">
            {STANCE_BTNS.map((s) => (
              <TacticalTooltip key={s.id} block title={`${s.id.toUpperCase()} Stance`} badge={s.label} body={<p>{s.desc}</p>}>
                <button
                  onClick={() => onChange({ ...mech, stance: s.id })}
                  className={`w-full rounded border py-1 text-[10px] font-bold transition ${
                    mech.stance === s.id
                      ? s.activeCls
                      : 'border-zinc-800 bg-zinc-950 text-zinc-500 hover:border-zinc-700 hover:text-zinc-300'
                  }`}
                >
                  {s.label}
                </button>
              </TacticalTooltip>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            <span>Link Dial</span>
            <span className={mech.linkValue <= 1 ? 'text-amber-400' : 'text-emerald-400'}>
              {mech.linkValue}/{mech.linkMax} {mech.linkValue <= 1 ? '(No Focus)' : '(Focus OK)'}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => {
                const next = Math.max(0, mech.linkValue - 1);
                onChange({ ...mech, linkValue: next, stance: next === 0 ? 'shutdown' : mech.stance });
              }}
              className="rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-xs font-bold text-zinc-300 hover:bg-zinc-800"
            >
              -
            </button>
            <div className="flex flex-1 gap-1">
              {Array.from({ length: mech.linkMax }).map((_, i) => (
                <div
                  key={i}
                  className={`h-5 flex-1 rounded-sm border ${
                    i < mech.linkValue
                      ? mech.linkValue === 1
                        ? 'border-amber-500 bg-amber-500/50'
                        : 'border-emerald-500/80 bg-emerald-500/45'
                      : 'border-zinc-800 bg-zinc-950'
                  }`}
                />
              ))}
            </div>
            <button
              onClick={() => onChange({ ...mech, linkValue: Math.min(mech.linkMax, mech.linkValue + 1) })}
              className="rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-xs font-bold text-zinc-300 hover:bg-zinc-800"
            >
              +
            </button>
          </div>
        </div>
      </div>

      {/* Derived Stat Summary */}
      <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-zinc-800/90 bg-zinc-950/70 px-2.5 py-1.5 text-center text-[11px]">
        <TacticalTooltip
          block
          title="Dodge Pool (Blue d8)"
          badge={`${totalDodge} Blue`}
          body={<p>In Mobility Stance, rolls <strong>{totalDodge} Blue Dodge dice</strong> against attacks. Each <strong>↪ Dodge</strong> cancels a Heavy (✸) or Light (♦) Hit.</p>}
        >
          <div className="flex w-full cursor-help items-center justify-center gap-1 text-sky-300">
            <Shield className="h-3.5 w-3.5" />
            <span>Dodge: <strong>{totalDodge}B</strong></span>
          </div>
        </TacticalTooltip>
        <TacticalTooltip
          block
          title="Electronic Value (EV)"
          badge={`${totalEV} Yellow`}
          body={<p>Rolls <strong>{totalEV} Yellow dice</strong> in Electronic Warfare Counter-Rolls (more ⚡ wins, then ♦, ties to initiator).</p>}
        >
          <div className="flex w-full cursor-help items-center justify-center gap-1 text-amber-300">
            <Zap className="h-3.5 w-3.5" />
            <span>EV: <strong>{totalEV}Y</strong></span>
          </div>
        </TacticalTooltip>
        <TacticalTooltip
          block
          title="Remaining Parts (Integrity)"
          badge={`${remainingParts} / 5`}
          body={<p>Dropping to <strong>≤ 2 remaining parts</strong> triggers Integrity Loss (removed at End Phase). Losing Torso eliminates the Mech immediately.</p>}
        >
          <div className={`flex w-full cursor-help items-center justify-center gap-1 ${integrityLoss ? 'text-red-400 font-bold' : 'text-zinc-300'}`}>
            {integrityLoss ? <AlertTriangle className="h-3.5 w-3.5" /> : <Crosshair className="h-3.5 w-3.5" />}
            <span>Parts: <strong>{remainingParts}</strong></span>
          </div>
        </TacticalTooltip>
      </div>

      {/* Pilot Selector */}
      <div className="flex items-center gap-2">
        <TacticalTooltip
          title={`Pilot: ${mech.pilot.name}`}
          badge={`LV ${mech.pilot.linkMax}`}
          body={
            <p>
              {mech.pilot.trait ? <><strong>{mech.pilot.trait}:</strong> {mech.pilot.traitDescription} </> : null}
              Initiatives — SWF:{mech.pilot.initiative.swift} MEL:{mech.pilot.initiative.melee} PRJ:{mech.pilot.initiative.projectile} FIR:{mech.pilot.initiative.firing} MOV:{mech.pilot.initiative.movement} TAC:{mech.pilot.initiative.tactical} (lowest acts first).
            </p>
          }
        >
          <span className="w-16 shrink-0 cursor-help text-[10px] font-semibold uppercase tracking-wider text-zinc-400 underline decoration-dotted underline-offset-2">
            Pilot
          </span>
        </TacticalTooltip>
        <select
          value={mech.pilot.id}
          onChange={(e) => handlePilotSwap(e.target.value)}
          className="flex-1 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200 focus:border-amber-500 focus:outline-none"
        >
          {getPilotsForFaction(factionKey).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.score} pts • LV {p.linkMax})
            </option>
          ))}
        </select>
      </div>

      {/* Modular 5-Part Grid (Live Part Swapping + GM Condition Override!) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
          <span>Modular Parts (Swap or Click Status)</span>
          <span className="text-zinc-500">Armor / Struct / Parry</span>
        </div>
        {ALL_PART_SLOTS.map((slot) => {
          const st = mech.parts[slot];
          const options = getPartsForFactionSlot(factionKey, slot);
          const isTargeted = highlightedSlot === slot;

          return (
            <div
              key={slot}
              className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs transition ${
                isTargeted
                  ? 'border-amber-400/90 bg-amber-500/10'
                  : st?.destroyed
                    ? 'border-red-900/60 bg-red-950/25 opacity-70'
                    : st?.damaged
                      ? 'border-orange-500/60 bg-orange-950/25'
                      : 'border-zinc-800 bg-zinc-950/60'
              }`}
            >
              <span className="w-14 shrink-0 text-[10px] font-bold uppercase text-zinc-400">
                {SLOT_LABELS[slot].split(' ')[0]}
              </span>
              <select
                value={st?.card.id ?? ''}
                onChange={(e) => handlePartSwap(slot, e.target.value)}
                className="min-w-0 flex-1 truncate rounded bg-transparent text-xs font-medium text-zinc-100 focus:bg-zinc-900 focus:outline-none"
              >
                {slot === 'backpack' && <option value="">— None —</option>}
                {options.map((o) => (
                  <option key={o.id} value={o.id} className="bg-zinc-900 text-zinc-100">
                    {o.name} ({o.score}pt)
                  </option>
                ))}
              </select>

              {st && (
                <>
                  <TacticalTooltip
                    title={`${st.card.name} Stats`}
                    badge={`A${st.card.armor}/S${st.card.structure}`}
                    body={
                      <p>
                        <strong>A{st.card.armor}</strong> Armor White dice (Intact) •{' '}
                        <strong>S{st.card.structure}</strong> Structure White dice (Damaged)
                        {st.card.parry > 0 ? ` • P${st.card.parry} Melee Parry dice` : ''}
                        {st.card.dodge > 0 ? ` • +${st.card.dodge}B Dodge` : ''}
                        {st.card.electronic > 0 ? ` • +${st.card.electronic}Y EV` : ''}
                        {st.card.maneuver > 0 ? ` • Maneuver ${st.card.maneuver}` : ''}.
                      </p>
                    }
                  >
                    <span className="shrink-0 cursor-help font-mono text-[10px] text-zinc-400 underline decoration-dotted underline-offset-2">
                      A{st.card.armor}/S{st.card.structure}
                      {st.card.parry > 0 ? `/P${st.card.parry}` : ''}
                    </span>
                  </TacticalTooltip>
                  <TacticalTooltip
                    title={`${SLOT_LABELS[slot]} Condition`}
                    badge={st.destroyed ? 'DEAD' : st.repaired ? 'REP' : st.damaged ? 'DMG' : 'OK'}
                    body={
                      <p>
                        <strong>A{st.card.armor}</strong> = White Defense dice while Intact.{' '}
                        <strong>S{st.card.structure}</strong> = White Defense dice while Damaged (0 means destroyed on first Penetration!).{' '}
                        {st.card.parry > 0 && <><strong>P{st.card.parry}</strong> = Melee Parry dice. </>}
                        Click to cycle condition & test magnetic detachment live on the 3D miniature!
                      </p>
                    }
                  >
                    <button
                      onClick={() => cyclePartCondition(slot)}
                      aria-label={`Cycle ${slot} condition`}
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                        st.destroyed
                          ? 'bg-red-600/40 text-red-200 border border-red-500/50'
                          : st.repaired
                            ? 'bg-yellow-500/30 text-yellow-200 border border-yellow-500/50'
                            : st.damaged
                              ? 'bg-orange-500/35 text-orange-200 border border-orange-500/50'
                              : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {st.destroyed ? 'DEAD' : st.repaired ? 'REP' : st.damaged ? 'DMG' : 'OK'}
                    </button>
                  </TacticalTooltip>
                </>
              )}
            </div>
          );
        })}
      </div>

      {/* Equipped Weapons & Ranges Summary (Hover / Long-Tap Inspectable!) */}
      {equippedWeapons.length > 0 && (
        <div className="space-y-1 border-t border-zinc-800/80 pt-2">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            Equipped Weapons &amp; Ranges
          </div>
          <div className="flex flex-wrap gap-1.5">
            {equippedWeapons.map((item, idx) => {
              const rLabel = item.action.range && item.action.range > 0 ? `R${item.action.range}` : 'Melee';
              return (
                <TacticalTooltip
                  key={`${item.slot}-${item.action.id}-${idx}`}
                  title={item.action.name}
                  badge={`${item.action.yellowDice}Y/${item.action.redDice}R • ${rLabel}`}
                  body={
                    <div className="space-y-1">
                      <p>
                        <strong>Range:</strong>{' '}
                        {item.action.range && item.action.range > 0 ? `${item.action.range} tiles (Manhattan)` : 'Adjacent Melee'}.
                      </p>
                      <p>
                        <strong>Dice:</strong> {item.action.yellowDice} Yellow / {item.action.redDice} Red d8.
                      </p>
                      {item.action.description && <p className="text-zinc-300">{item.action.description}</p>}
                    </div>
                  }
                  footer={`Part: ${item.partName}`}
                >
                  <span className="inline-flex cursor-help items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950/80 px-2 py-0.5 text-[10px] text-zinc-200 hover:border-amber-400/60">
                    <Swords className="h-2.5 w-2.5 text-amber-400" />
                    <span className="max-w-[115px] truncate font-semibold">{item.action.name}</span>
                    <span className="font-mono font-bold text-sky-300">{rLabel}</span>
                  </span>
                </TacticalTooltip>
              );
            })}
          </div>
        </div>
      )}

      {/* Status Tokens */}
      <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-zinc-800/80">
        <TacticalTooltip
          title="Fragile Tokens"
          badge={`×${mech.fragileTokens}`}
          body={<p>Each Fragile token reduces the defender's White Armor Defense pool by -1 die (minimum 1 White die).</p>}
        >
          <button
            onClick={() => onChange({ ...mech, fragileTokens: (mech.fragileTokens + 1) % 4 })}
            className={`rounded border px-2 py-0.5 text-[10px] font-semibold transition ${
              mech.fragileTokens > 0
                ? 'border-rose-500/70 bg-rose-500/20 text-rose-200'
                : 'border-zinc-800 bg-zinc-950 text-zinc-500 hover:text-zinc-300'
            }`}
          >
            Fragile ×{mech.fragileTokens}
          </button>
        </TacticalTooltip>
        <TacticalTooltip
          title="Immobilized"
          body={<p>Prevents Maneuver & Movement actions (except Unstoppable) and disables Mobility Dodge bonuses.</p>}
        >
          <button
            onClick={() => onChange({ ...mech, immobilized: !mech.immobilized })}
            className={`rounded border px-2 py-0.5 text-[10px] font-semibold transition ${
              mech.immobilized
                ? 'border-amber-500/70 bg-amber-500/20 text-amber-200'
                : 'border-zinc-800 bg-zinc-950 text-zinc-500 hover:text-zinc-300'
            }`}
          >
            Immobilized
          </button>
        </TacticalTooltip>
        <TacticalTooltip
          title="Low Profile"
          body={<p>Grants +1 Blue Dodge die against incoming Firing attacks (stealth / crouch profile).</p>}
        >
          <button
            onClick={() => onChange({ ...mech, lowProfile: !mech.lowProfile })}
            className={`rounded border px-2 py-0.5 text-[10px] font-semibold transition ${
              mech.lowProfile
                ? 'border-emerald-500/70 bg-emerald-500/20 text-emerald-200'
                : 'border-zinc-800 bg-zinc-950 text-zinc-500 hover:text-zinc-300'
            }`}
          >
            Low Profile
          </button>
        </TacticalTooltip>
        <TacticalTooltip
          title="KC Reactive Armor"
          body={<p>Charged reactive plating grants extra armor protection against incoming Penetration hits.</p>}
        >
          <button
            onClick={() => onChange({ ...mech, kcArmorCharged: !mech.kcArmorCharged })}
            className={`flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-semibold transition ${
              mech.kcArmorCharged
                ? 'border-cyan-500/70 bg-cyan-500/20 text-cyan-200'
                : 'border-zinc-800 bg-zinc-950 text-zinc-500 hover:text-zinc-300'
            }`}
          >
            <Wrench className="h-2.5 w-2.5" /> KC Armor
          </button>
        </TacticalTooltip>
      </div>
    </div>
  );
}
