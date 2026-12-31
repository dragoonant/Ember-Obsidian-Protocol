import { useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, Crosshair, Dices, Radio, ShieldAlert, Swords } from 'lucide-react';
import { audio } from '../audio/audio';
import {
  ALL_PART_SLOTS,
  buildMechFromBlueprint,
  getMechAttackActions,
  getMechParryParts,
  parseActionKeywords,
  STARTER_SQUADS,
} from '../engine/catalog';
import { resolveAttack, resolveEWCounterRoll, simulateCombatOdds } from '../engine/combat';
import type {
  AttackKind,
  AttackResolution,
  CombatantMech,
  CombatOddsSummary,
  EWCounterRollResult,
  PartSlot,
  Stance,
} from '../engine/types';
import { DioramaPreview } from '../scene/DioramaPreview';
import type { UnitAnimTrigger } from '../scene/MechMiniature';
import { DiceTray } from './DiceTray';
import { MechSheetCard } from './MechSheetCard';
import { TacticalTooltip } from './TacticalTooltip';

export function CombatSandbox() {
  const [attacker, setAttacker] = useState<CombatantMech>(() =>
    buildMechFromBlueprint(STARTER_SQUADS[0].mechs[1], 'RDL') // Mire Vanguard
  );
  const [defender, setDefender] = useState<CombatantMech>(() =>
    buildMechFromBlueprint(STARTER_SQUADS[1].mechs[1], 'UN') // Gray Wolf Breacher
  );

  const [activeTab, setActiveTab] = useState<'combat' | 'ew'>('combat');

  // Attack Action selection
  const availableActions = useMemo(() => getMechAttackActions(attacker), [attacker]);
  const [selectedActionIdx, setSelectedActionIdx] = useState<number>(0);
  const safeIdx = selectedActionIdx < availableActions.length ? selectedActionIdx : 0;
  const chosenAction = availableActions[safeIdx];

  // Situational flags
  const [terrainProtection, setTerrainProtection] = useState(false);
  const [unitProtection, setUnitProtection] = useState(false);
  const [backAttack, setBackAttack] = useState(false);
  const [parrySlot, setParrySlot] = useState<PartSlot | ''>('');
  const [snipeSlot, setSnipeSlot] = useState<PartSlot | ''>('');
  const [attackerAutoFocus, setAttackerAutoFocus] = useState(false);
  const [defenderAutoFocus, setDefenderAutoFocus] = useState(false);
  const [autoCommitDamage, setAutoCommitDamage] = useState(false);

  // EW state
  const [ewStrengthBonus, setEwStrengthBonus] = useState(0);
  const [ewResult, setEwResult] = useState<EWCounterRollResult | null>(null);

  // Combat results & post-dice animation staging (dice roll FIRST, then firing + damage animations!)
  const [lastResult, setLastResult] = useState<AttackResolution | null>(null);
  const [isRollingDice, setIsRollingDice] = useState(false);
  const [attackerAnim, setAttackerAnim] = useState<UnitAnimTrigger | null>(null);
  const [showLaserBurst, setShowLaserBurst] = useState(false);
  const [defenderImpactFlash, setDefenderImpactFlash] = useState(false);
  const animSeqRef = useRef(0);
  const timersRef = useRef<number[]>([]);

  const clearLabTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => {
    return () => clearLabTimers();
  }, []);

  const attackKind: AttackKind = useMemo(() => {
    if (!chosenAction) return 'firing';
    return chosenAction.action.type.toLowerCase() === 'melee' ? 'melee' : 'firing';
  }, [chosenAction]);

  const parsedKeywords = useMemo(
    () => (chosenAction ? parseActionKeywords(chosenAction.action) : null),
    [chosenAction]
  );

  const parryParts = useMemo(() => getMechParryParts(defender), [defender]);

  // Live Stance Comparison Odds Matrix (OFF vs DEF vs MOB)
  const stanceOdds: CombatOddsSummary[] = useMemo(() => {
    if (!chosenAction) return [];
    const stances: Stance[] = ['offensive', 'defensive', 'mobility'];
    return stances.map((st) =>
      simulateCombatOdds(
        {
          kind: attackKind,
          attacker,
          defender: { ...defender, stance: st },
          sourceSlot: chosenAction.slot,
          action: chosenAction.action,
          terrainProtection: attackKind === 'firing' && terrainProtection,
          unitProtection: attackKind === 'firing' && unitProtection,
          backAttack,
          defenderParrySlot: attackKind === 'melee' && parrySlot ? parrySlot : null,
          attackerDesignatedSlot: snipeSlot ? snipeSlot : null,
          attackerFocusIndices: attackerAutoFocus ? 'auto' : undefined,
          defenderFocusIndices: defenderAutoFocus ? 'auto' : undefined,
        },
        1500,
        2026
      )
    );
  }, [
    chosenAction,
    attackKind,
    attacker,
    defender,
    terrainProtection,
    unitProtection,
    backAttack,
    parrySlot,
    snipeSlot,
    attackerAutoFocus,
    defenderAutoFocus,
  ]);

  const handleRollAttack = () => {
    if (!chosenAction || isRollingDice) return;
    clearLabTimers();
    setIsRollingDice(true);
    setShowLaserBurst(false);
    setDefenderImpactFlash(false);
    void audio.playSfx('ui-click');

    const res = resolveAttack({
      kind: attackKind,
      attacker,
      defender,
      sourceSlot: chosenAction.slot,
      action: chosenAction.action,
      terrainProtection: attackKind === 'firing' && terrainProtection,
      unitProtection: attackKind === 'firing' && unitProtection,
      backAttack,
      defenderParrySlot: attackKind === 'melee' && parrySlot ? parrySlot : null,
      attackerDesignatedSlot: snipeSlot ? snipeSlot : null,
      attackerFocusIndices: attackerAutoFocus ? 'auto' : undefined,
      defenderFocusIndices: defenderAutoFocus ? 'auto' : undefined,
    });
    const actName = chosenAction.action.name.toLowerCase();
    const sfxKind =
      attackKind === 'melee'
        ? 'melee'
        : actName.includes('railgun') || actName.includes('sniper')
          ? 'railgun'
          : 'rifle';
    const shouldAutoCommit = autoCommitDamage;
    const clip: 'Shoot' | 'Melee' = attackKind === 'melee' ? 'Melee' : 'Shoot';

    // Beat 1 (480ms): Dice settle and reveal outcome
    const tDice = window.setTimeout(() => {
      setIsRollingDice(false);
      setLastResult(res);
    }, 480);

    // Beat 2 (540ms): After dice reveal, attacker plays 3D Shoot/Melee animation + tracer beam + weapon SFX
    const tFire = window.setTimeout(() => {
      animSeqRef.current += 1;
      setAttackerAnim({ clip, seq: animSeqRef.current });
      setShowLaserBurst(true);
      void audio.playSfx(sfxKind);
    }, 540);

    // Beat 3 (860ms): Impact SFX + defender flash + blown-off magnetic part / damage reveal
    const tImpact = window.setTimeout(() => {
      void audio.playSfx(res.offsets.penetration ? 'penetration' : 'armor-block');
      setDefenderImpactFlash(res.offsets.penetration);
      if (shouldAutoCommit) {
        setAttacker(res.updatedAttacker);
        setDefender(res.updatedDefender);
      }
    }, 860);

    const tCleanup = window.setTimeout(() => {
      setShowLaserBurst(false);
      setDefenderImpactFlash(false);
    }, 1450);

    timersRef.current = [tDice, tFire, tImpact, tCleanup];
  };

  const handleCommitResult = () => {
    if (!lastResult) return;
    void audio.playSfx('ui-click');
    setAttacker(lastResult.updatedAttacker);
    setDefender(lastResult.updatedDefender);
  };

  const handleRollEW = () => {
    void audio.playSfx('ew-jam');
    const res = resolveEWCounterRoll({
      initiator: attacker,
      responder: defender,
      strengthBonus: ewStrengthBonus,
    });
    setEwResult(res);
  };

  return (
    <div className="mx-auto flex max-w-[1440px] flex-col gap-4 p-4 lg:p-6">
      {/* Top 3D Gritty Tabletop Diorama Preview */}
      <DioramaPreview
        attacker={attacker}
        defender={defender}
        targetedSlot={lastResult?.targetSlot ?? (snipeSlot || null)}
        attackerAnim={attackerAnim}
        showLaser={showLaserBurst && activeTab === 'combat'}
        laserPenetrated={Boolean(lastResult?.offsets.penetration)}
        impactFlash={defenderImpactFlash}
      />

      {/* Main 3-Column Tactical Layout */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left: Attacker Control Panel */}
        <div className="xl:col-span-4">
          <MechSheetCard role="ATTACKER" mech={attacker} onChange={setAttacker} />
        </div>

        {/* Center: Combat & EW Sandbox Controls + Results + Odds */}
        <div className="flex flex-col gap-4 xl:col-span-4">
          {/* Mode Tabs */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/70 p-1">
            <button
              onClick={() => setActiveTab('combat')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold uppercase tracking-wider transition ${
                activeTab === 'combat'
                  ? 'bg-amber-500/20 text-amber-200 border border-amber-500/50'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Swords className="h-3.5 w-3.5" /> Combat & Dice Lab
            </button>
            <button
              onClick={() => setActiveTab('ew')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold uppercase tracking-wider transition ${
                activeTab === 'ew'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/50'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Radio className="h-3.5 w-3.5" /> Electronic Warfare
            </button>
          </div>

          {activeTab === 'combat' ? (
            <>
              {/* Weapon Action Picker + Situational Modifiers */}
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-4 space-y-3">
                <div>
                  <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    Attacker Weapon Action
                  </label>
                  <select
                    value={safeIdx}
                    onChange={(e) => setSelectedActionIdx(Number(e.target.value))}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs font-medium text-zinc-100 focus:border-amber-500 focus:outline-none"
                  >
                    {availableActions.map((item, idx) => (
                      <option key={`${item.slot}-${item.action.id}-${idx}`} value={idx}>
                        [{item.action.type}] {item.action.name} — {item.action.yellowDice}Y / {item.action.redDice}R (R:{item.action.range === 0 ? '--' : item.action.range}) • {item.partName}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Action Card Text & Parsed Keywords */}
                {chosenAction && (
                  <div className="rounded-lg border border-zinc-800 bg-zinc-950/75 p-2.5 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                        {chosenAction.action.yellowDice} Yellow
                      </span>
                      <span className="rounded bg-red-500/20 px-1.5 py-0.5 font-mono text-[11px] font-bold text-red-300">
                        {chosenAction.action.redDice} Red
                      </span>
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] text-zinc-300">
                        Range {chosenAction.action.range === 0 ? '-- (Adj)' : chosenAction.action.range}
                      </span>
                      {parsedKeywords?.rawTags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded border border-violet-500/40 bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-violet-200"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                    <p className="whitespace-pre-line text-[11px] leading-relaxed text-zinc-400">
                      {chosenAction.action.description || 'Standard attack with no extra keyword rules.'}
                    </p>
                  </div>
                )}

                {/* Situational Modifiers */}
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {attackKind === 'firing' && (
                    <>
                      <TacticalTooltip
                        block
                        title="Terrain Cover (+2W)"
                        badge="Defense Bonus"
                        body={<p>Intervening terrain obstacle grants the defender <strong>+2 White Defense dice</strong> against Firing attacks.</p>}
                      >
                        <label className="flex w-full cursor-pointer items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/70 px-2.5 py-1.5 hover:border-zinc-700">
                          <input
                            type="checkbox"
                            checked={terrainProtection}
                            onChange={(e) => setTerrainProtection(e.target.checked)}
                            className="accent-amber-500"
                          />
                          <span className="text-[11px] text-zinc-300">Terrain Cover (+2W)</span>
                        </label>
                      </TacticalTooltip>
                      <TacticalTooltip
                        block
                        title="Unit Cover (+2W)"
                        badge="Defense Bonus"
                        body={<p>An allied unit in the line of fire provides partial cover, adding <strong>+2 White Defense dice</strong>.</p>}
                      >
                        <label className="flex w-full cursor-pointer items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/70 px-2.5 py-1.5 hover:border-zinc-700">
                          <input
                            type="checkbox"
                            checked={unitProtection}
                            onChange={(e) => setUnitProtection(e.target.checked)}
                            className="accent-amber-500"
                          />
                          <span className="text-[11px] text-zinc-300">Unit Cover (+2W)</span>
                        </label>
                      </TacticalTooltip>
                    </>
                  )}
                  <TacticalTooltip
                    block
                    title="Back Attack"
                    badge="Flank Bonus"
                    body={<p>Attacking from behind disables the defender&apos;s Defensive Stance hollow shields and lets the attacker freely designate which body part is hit.</p>}
                  >
                    <label className="flex w-full cursor-pointer items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/70 px-2.5 py-1.5 hover:border-zinc-700">
                      <input
                        type="checkbox"
                        checked={backAttack}
                        onChange={(e) => setBackAttack(e.target.checked)}
                        className="accent-red-500"
                      />
                      <span className="text-[11px] text-zinc-300">Back Attack</span>
                    </label>
                  </TacticalTooltip>
                  <TacticalTooltip
                    block
                    title="Auto-Apply Damage"
                    body={<p>Automatically commits penetration damage, blown-off parts, and Link costs onto the Mech sheets immediately after each roll.</p>}
                  >
                    <label className="flex w-full cursor-pointer items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/70 px-2.5 py-1.5 hover:border-zinc-700">
                      <input
                        type="checkbox"
                        checked={autoCommitDamage}
                        onChange={(e) => setAutoCommitDamage(e.target.checked)}
                        className="accent-amber-500"
                      />
                      <span className="text-[11px] text-zinc-300">Auto-Apply Damage</span>
                    </label>
                  </TacticalTooltip>
                  <TacticalTooltip
                    block
                    title="Attacker Auto-Focus"
                    badge="Costs 1 Link"
                    body={<p>If Attacker Link ≥ 2, automatically spends 1 Link to reroll weak or blank Yellow/Red attack dice.</p>}
                  >
                    <label className="flex w-full cursor-pointer items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/70 px-2.5 py-1.5 hover:border-zinc-700">
                      <input
                        type="checkbox"
                        checked={attackerAutoFocus}
                        onChange={(e) => setAttackerAutoFocus(e.target.checked)}
                        className="accent-violet-500"
                      />
                      <span className="text-[11px] text-zinc-300">ATK Auto-Focus</span>
                    </label>
                  </TacticalTooltip>
                  <TacticalTooltip
                    block
                    title="Defender Auto-Focus"
                    badge="Costs 1 Link"
                    body={<p>If Defender Link ≥ 2, automatically spends 1 Link to reroll weak or blank White/Blue defense dice.</p>}
                  >
                    <label className="flex w-full cursor-pointer items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/70 px-2.5 py-1.5 hover:border-zinc-700">
                      <input
                        type="checkbox"
                        checked={defenderAutoFocus}
                        onChange={(e) => setDefenderAutoFocus(e.target.checked)}
                        className="accent-violet-500"
                      />
                      <span className="text-[11px] text-zinc-300">DEF Auto-Focus</span>
                    </label>
                  </TacticalTooltip>
                </div>

                {/* Part Designation / Parry Selectors */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                      ATK Target Part {backAttack || parsedKeywords?.snipe || defender.stance === 'shutdown' ? '(Active)' : '(Optional)'}
                    </label>
                    <select
                      value={snipeSlot}
                      onChange={(e) => setSnipeSlot(e.target.value as PartSlot | '')}
                      className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-200"
                    >
                      <option value="">Black Die (Random)</option>
                      {ALL_PART_SLOTS.filter((s) => defender.parts[s] && !defender.parts[s]!.destroyed).map((s) => (
                        <option key={s} value={s}>
                          {s.toUpperCase()} — {defender.parts[s]!.card.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {attackKind === 'melee' && (
                    <div>
                      <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                        DEF Parry Part
                      </label>
                      <select
                        value={parrySlot}
                        onChange={(e) => setParrySlot(e.target.value as PartSlot | '')}
                        disabled={backAttack || defender.stance === 'shutdown' || parryParts.length === 0}
                        className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-200 disabled:opacity-40"
                      >
                        <option value="">No Parry</option>
                        {parryParts.map((p) => (
                          <option key={p.slot} value={p.slot}>
                            {p.card.name} (+{p.card.parry}W)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {/* Primary Roll Action CTA */}
                <div className="flex gap-2">
                  <button
                    onClick={handleRollAttack}
                    disabled={isRollingDice}
                    className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-amber-600 to-red-600 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white shadow-lg shadow-red-950/50 hover:from-amber-500 hover:to-red-500 active:scale-[0.99] disabled:opacity-70 transition"
                  >
                    <Dices className={`h-4 w-4 ${isRollingDice ? 'animate-spin' : ''}`} />
                    {isRollingDice ? 'Rolling d8 Dice...' : 'Resolve Attack Roll'}
                  </button>
                  {lastResult && !autoCommitDamage && (
                    <button
                      onClick={handleCommitResult}
                      className="rounded-lg border border-amber-500/60 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/25 transition"
                    >
                      Apply Damage
                    </button>
                  )}
                </div>
              </div>

              {/* Roll Results & Step-by-Step Rulebook Breakdown */}
              {lastResult && (
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <ShieldAlert
                        className={`h-4 w-4 ${
                          lastResult.offsets.penetration ? 'text-red-400' : lastResult.offsets.hit ? 'text-amber-400' : 'text-emerald-400'
                        }`}
                      />
                      <span className="text-xs font-bold uppercase tracking-wider">
                        {lastResult.offsets.penetration
                          ? `PENETRATION on ${lastResult.damageResult.targetPartName}`
                          : lastResult.offsets.hit
                            ? `HIT — Armor Held (${lastResult.damageResult.targetPartName})`
                            : `EVADED (${lastResult.damageResult.targetPartName})`}
                      </span>
                    </div>
                    {lastResult.blackDieRoll && (
                      <TacticalTooltip
                        title="Black Hit Location Die (d6)"
                        badge={lastResult.blackDieRoll.toUpperCase()}
                        body={
                          <p>
                            Determines which modular body part is struck: Torso, Backpack, Left Arm, Right Arm, Chassis, or <strong>Pilot Choice (◎)</strong>.
                          </p>
                        }
                      >
                        <span className="cursor-help rounded bg-zinc-950 border border-zinc-700 px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                          Black d6: {lastResult.blackDieRoll.toUpperCase()}
                        </span>
                      </TacticalTooltip>
                    )}
                  </div>

                  <DiceTray
                    title="Attack Pool"
                    dice={lastResult.attackDice}
                    stance={attacker.stance}
                    subtitle={`${lastResult.attackTotals.heavyHit}✸  ${lastResult.attackTotals.lightHit}♦  ${lastResult.attackTotals.lightning}⚡`}
                  />
                  <DiceTray
                    title="Defense Pool"
                    dice={lastResult.defenseDice}
                    stance={lastResult.defenderStanceEffective}
                    subtitle={`${lastResult.defenseTotals.defense}🛡  ${lastResult.defenseTotals.dodge}↪`}
                  />

                  {lastResult.surplus && (
                    <DiceTray
                      title={`Surplus (${lastResult.surplus.keyword}) → ${lastResult.surplus.targetSlot.toUpperCase()}`}
                      dice={lastResult.surplus.defenseDice}
                      stance={lastResult.defenderStanceEffective}
                      subtitle={`Carried ${lastResult.surplus.carriedHeavyHits}✸ ${lastResult.surplus.carriedLightHits}♦ → ${lastResult.surplus.offsets.penetration ? 'PENETRATED!' : 'Blocked'}`}
                    />
                  )}

                  {/* Step-by-step Rulebook Log */}
                  <div className="space-y-1.5 border-t border-zinc-800 pt-2.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                      Rulebook Resolution Log
                    </span>
                    {lastResult.steps.map((s, idx) => (
                      <div key={idx} className="rounded-md bg-zinc-950/75 px-2.5 py-1.5 text-[11px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] font-bold text-amber-400">{s.step}</span>
                          <span className="font-semibold text-zinc-200">{s.title}</span>
                        </div>
                        <p className="mt-0.5 text-zinc-400">{s.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Live Monte Carlo Stance Comparison Matrix */}
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-4">
                <div className="mb-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <BarChart3 className="h-4 w-4 text-amber-400" />
                    <span className="text-xs font-bold uppercase tracking-wider text-zinc-200">
                      Defender Stance Odds (1,500 Trials)
                    </span>
                  </div>
                  <span className="text-[10px] text-zinc-500">Compare OFF vs DEF vs MOB</span>
                </div>

                <div className="space-y-2">
                  {stanceOdds.map((row) => {
                    const penPct = Math.round(row.penetrationRate * 100);
                    const killPct = Math.round(row.partDestroyedRate * 100);
                    const isCurrent = row.stance === defender.stance;
                    return (
                      <div
                        key={row.stance}
                        className={`rounded-lg border p-2 text-xs ${
                          isCurrent
                            ? 'border-amber-500/60 bg-amber-500/10'
                            : 'border-zinc-800 bg-zinc-950/60'
                        }`}
                      >
                        <div className="mb-1 flex items-center justify-between">
                          <span className="font-bold uppercase tracking-wider text-zinc-200">
                            {row.stance} {isCurrent ? '• ACTIVE' : ''}
                          </span>
                          <span className="font-mono text-[11px] text-zinc-300">
                            Pen: <strong className={penPct >= 50 ? 'text-red-400' : 'text-emerald-400'}>{penPct}%</strong>
                            {' • '}Break: <strong>{killPct}%</strong>
                            {' • '}Hit: {Math.round(row.hitRate * 100)}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                          <div
                            className={`h-full rounded-full ${
                              row.stance === 'offensive'
                                ? 'bg-red-500'
                                : row.stance === 'defensive'
                                  ? 'bg-amber-400'
                                  : 'bg-sky-400'
                            }`}
                            style={{ width: `${penPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            /* Tab 2: Electronic Warfare Lab (Section 4.11) */
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                  Electronic Counter-Roll (Rule 4.11)
                </span>
                <span className="text-[10px] text-zinc-400">More ⚡ → More ♦ → Ties to Initiator</span>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-xs">
                <span className="text-zinc-300">Initiator Strength +X Bonus:</span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setEwStrengthBonus((v) => Math.max(0, v - 1))}
                    className="rounded border border-zinc-700 px-2 py-0.5 font-bold hover:bg-zinc-800"
                  >
                    -
                  </button>
                  <span className="font-mono font-bold text-cyan-300">+{ewStrengthBonus}Y</span>
                  <button
                    onClick={() => setEwStrengthBonus((v) => Math.min(5, v + 1))}
                    className="rounded border border-zinc-700 px-2 py-0.5 font-bold hover:bg-zinc-800"
                  >
                    +
                  </button>
                </div>
              </div>

              <button
                onClick={handleRollEW}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-cyan-600 to-blue-600 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:from-cyan-500 hover:to-blue-500 transition"
              >
                <Crosshair className="h-4 w-4" /> Execute Electronic Counter-Roll
              </button>

              {ewResult && (
                <div className="space-y-2.5 pt-2">
                  <div
                    className={`rounded-lg border px-3 py-2 text-xs font-bold ${
                      ewResult.initiatorSucceeded
                        ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-200'
                        : 'border-zinc-700 bg-zinc-950 text-zinc-300'
                    }`}
                  >
                    {ewResult.initiatorSucceeded ? 'INITIATOR SUCCEEDS' : 'RESPONDER RESISTS'} — {ewResult.reason}
                  </div>
                  <DiceTray
                    title={`Initiator (${ewResult.initiatorEV}Y)`}
                    dice={ewResult.initiatorDice}
                    stance={attacker.stance}
                    subtitle={`${ewResult.initiatorLightning}⚡  ${ewResult.initiatorLightHits}♦`}
                  />
                  <DiceTray
                    title={`Responder (${ewResult.responderEV}Y)`}
                    dice={ewResult.responderDice}
                    stance={defender.stance}
                    subtitle={`${ewResult.responderLightning}⚡  ${ewResult.responderLightHits}♦`}
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Defender Control Panel */}
        <div className="xl:col-span-4">
          <MechSheetCard
            role="DEFENDER"
            mech={defender}
            onChange={setDefender}
            highlightedSlot={lastResult?.targetSlot ?? (snipeSlot || null)}
          />
        </div>
      </div>
    </div>
  );
}
