import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Crosshair, Dices, Shield, Sparkles, Swords, Zap } from 'lucide-react';
import { audio } from '../audio/audio';
import { formatDieFace, isHollowActive } from '../engine/dice';
import type { AttackResolution, DieColor, PartSlot, RolledDie, Stance } from '../engine/types';
import { describeRolledDie } from './diceTooltips';
import { TacticalTooltip } from './TacticalTooltip';

export interface CombatModalPayload {
  id: number;
  headline: string;
  detail: string;
  combat: AttackResolution;
  attackerName: string;
  defenderName: string;
  attackerFaction: 'RDL' | 'UN';
  defenderFaction: 'RDL' | 'UN';
  isReplay?: boolean;
}

interface CombatDiceModalProps {
  payload: CombatModalPayload;
  autoAdvance: boolean;
  onToggleAutoAdvance: (next: boolean) => void;
  onDismiss: () => void;
}

const SLOT_NAME: Record<PartSlot, string> = {
  torso: 'Torso',
  chassis: 'Chassis',
  leftArm: 'Left Arm',
  rightArm: 'Right Arm',
  backpack: 'Backpack',
};

const TUMBLE_GLYPHS: Record<DieColor, string[]> = {
  yellow: ['♦', '✸', '⚡', '◎', '—', '♦♦'],
  red: ['✸', '♦', '✸♦', '⚡', '—', '♦♦'],
  white: ['🛡', '🛡🛡', '—', '🛡', '—', '🛡🛡'],
  blue: ['↪', '🛡', '↪↪', '—', '↪', '🛡'],
};

const DIE_STYLE: Record<DieColor, string> = {
  yellow: 'border-amber-400 bg-amber-400/20 text-amber-100 shadow-amber-500/20',
  red: 'border-red-500 bg-red-500/20 text-red-100 shadow-red-500/25',
  white: 'border-zinc-200 bg-zinc-100/15 text-zinc-50 shadow-zinc-200/15',
  blue: 'border-sky-400 bg-sky-500/20 text-sky-100 shadow-sky-500/25',
};

function AnimatedDieChip({
  die,
  stance,
  index,
  revealed,
  tick,
}: {
  die: RolledDie;
  stance: Stance;
  index: number;
  revealed: boolean;
  tick: number;
}) {
  const hasHollow = die.face.icons.some((ic) => ic.hollow);
  const hollowActivated = hasHollow && isHollowActive(die.color, stance);
  const finalGlyph =
    die.exchangedTo === 'heavy_hit'
      ? '✸'
      : die.exchangedTo === 'dodge'
        ? '↪'
        : die.exchangedTo === 'defense'
          ? '🛡'
          : formatDieFace(die.face, stance, die.color);

  const tumbleList = TUMBLE_GLYPHS[die.color];
  const glyph = revealed ? finalGlyph : tumbleList[(tick + index * 3) % tumbleList.length];
  const tip = describeRolledDie(die, stance);

  return (
    <TacticalTooltip
      title={tip.title}
      badge={tip.badge}
      body={
        <div className="space-y-1">
          {tip.lines.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </div>
      }
      footer={tip.footer}
    >
      <div
        className={`relative flex h-14 min-w-14 cursor-help flex-col items-center justify-center rounded-xl border-2 px-2.5 font-mono text-base font-black shadow-lg transition-all duration-200 ${DIE_STYLE[die.color]} ${
          !revealed
            ? 'scale-95 rotate-6 opacity-85'
            : hollowActivated
              ? 'scale-105 ring-2 ring-amber-300 ring-offset-2 ring-offset-zinc-950'
              : 'scale-100 rotate-0'
        }`}
      >
        <span className="leading-none">{glyph}</span>
        {revealed && hollowActivated && (
          <span className="mt-1 rounded bg-amber-400/25 px-1 text-[8px] font-sans font-black uppercase tracking-wider text-amber-200">
            STANCE
          </span>
        )}
        {revealed && die.exchangedTo && (
          <span className="mt-1 rounded bg-emerald-400/25 px-1 text-[8px] font-sans font-black uppercase tracking-wider text-emerald-200">
            EXCH
          </span>
        )}
        {revealed && die.rerolled && (
          <span className="absolute -right-1.5 -top-1.5 rounded-full border border-violet-300 bg-violet-600 px-1.5 py-0.5 text-[8px] font-sans font-black text-white shadow">
            FOCUS
          </span>
        )}
      </div>
    </TacticalTooltip>
  );
}

export function CombatDiceModal({
  payload,
  autoAdvance,
  onToggleAutoAdvance,
  onDismiss,
}: CombatDiceModalProps) {
  const { combat } = payload;
  const totalDice = combat.attackDice.length + combat.defenseDice.length;
  const [phase, setPhase] = useState<'rolling' | 'verdict'>('rolling');
  const [revealedCount, setRevealedCount] = useState(0);
  const [tick, setTick] = useState(0);
  const [showSteps, setShowSteps] = useState(false);

  // Reset animation whenever a new combat payload arrives
  useEffect(() => {
    setPhase('rolling');
    setRevealedCount(0);
    setTick(0);
    setShowSteps(false);
    void audio.playSfx('ui-click');
  }, [payload.id]);

  // Tumble + sequential die reveal timer (~750ms total)
  useEffect(() => {
    if (phase !== 'rolling') return;
    const tumbleId = window.setInterval(() => setTick((t) => t + 1), 65);
    const stepMs = Math.max(45, Math.min(85, Math.floor(540 / Math.max(1, totalDice))));
    const revealTimers: number[] = [];

    for (let i = 1; i <= totalDice; i++) {
      revealTimers.push(
        window.setTimeout(() => {
          setRevealedCount(i);
        }, 220 + i * stepMs)
      );
    }

    const doneTimer = window.setTimeout(() => {
      setRevealedCount(totalDice);
      setPhase('verdict');
    }, 340 + totalDice * stepMs);

    return () => {
      window.clearInterval(tumbleId);
      revealTimers.forEach((id) => window.clearTimeout(id));
      window.clearTimeout(doneTimer);
    };
  }, [phase, totalDice, payload.id]);

  // Optional Auto-Advance after verdict lands
  useEffect(() => {
    if (!autoAdvance || phase !== 'verdict') return;
    const id = window.setTimeout(() => onDismiss(), 2500);
    return () => window.clearTimeout(id);
  }, [autoAdvance, phase, onDismiss]);

  // Keyboard Space / Enter / Escape: fast-forward roll or dismiss
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
        if (phase === 'rolling') {
          setRevealedCount(totalDice);
          setPhase('verdict');
        } else {
          onDismiss();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, totalDice, onDismiss]);

  const handlePrimaryClick = () => {
    if (phase === 'rolling') {
      setRevealedCount(totalDice);
      setPhase('verdict');
    } else {
      onDismiss();
    }
  };

  const verdictLabel = combat.damageResult.mechDestroyed
    ? 'MECH DESTROYED!'
    : combat.damageResult.becameDestroyed
      ? `PART DESTROYED — ${SLOT_NAME[combat.damageResult.targetSlot].toUpperCase()}`
      : combat.damageResult.becameDamaged
        ? `PENETRATION — ${SLOT_NAME[combat.damageResult.targetSlot].toUpperCase()} DAMAGED`
        : combat.offsets.penetration
          ? 'PENETRATION!'
          : combat.offsets.hit
            ? 'ARMOR BLOCKED'
            : 'EVADED';

  const verdictStyle = combat.offsets.penetration
    ? 'border-red-500/80 bg-red-950/75 text-red-100'
    : combat.offsets.hit
      ? 'border-amber-500/70 bg-amber-950/60 text-amber-100'
      : 'border-emerald-500/70 bg-emerald-950/60 text-emerald-100';

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-zinc-700/90 bg-zinc-950/95 shadow-[0_24px_80px_rgba(0,0,0,0.85)]">
        {/* Top Matchup Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/90 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-500/50 bg-amber-500/15 text-amber-300">
              {combat.kind === 'melee' ? <Swords className="h-5 w-5" /> : <Dices className="h-5 w-5" />}
            </div>
            <div>
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider">
                <span className={payload.attackerFaction === 'RDL' ? 'text-amber-300' : 'text-sky-300'}>
                  {payload.attackerName}
                </span>
                <span className="text-zinc-500">→</span>
                <span className={payload.defenderFaction === 'RDL' ? 'text-amber-300' : 'text-sky-300'}>
                  {payload.defenderName}
                </span>
              </div>
              <div className="text-[11px] text-zinc-400">{payload.headline}</div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <TacticalTooltip
              title="Black Hit Location Die"
              badge={SLOT_NAME[combat.targetSlot]}
              body={
                <p>
                  Determines which modular part defends and takes Penetration damage ({combat.damageResult.targetPartName}). Destroyed Arms or Backpacks physically blow off the mech!
                </p>
              }
              footer="Hover or long-tap any die below to inspect its rolled symbols."
            >
              <span className="inline-flex cursor-help items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 font-mono text-[11px] font-bold text-zinc-200">
                <Crosshair className="h-3.5 w-3.5 text-red-400" />
                HIT LOC: {SLOT_NAME[combat.targetSlot].toUpperCase()}
              </span>
            </TacticalTooltip>
          </div>
        </div>

        {/* Dice Trays */}
        <div className="space-y-4 p-5">
          <div className="grid gap-3 md:grid-cols-2">
            {/* Attack Pool */}
            <div className="rounded-xl border border-red-500/30 bg-zinc-900/75 p-3.5">
              <div className="mb-2.5 flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-black uppercase tracking-wider text-red-300">
                  <Sparkles className="h-3.5 w-3.5" /> Attack Pool ({combat.updatedAttacker.stance.slice(0, 3).toUpperCase()})
                </span>
                {phase === 'verdict' && (
                  <span className="font-mono text-xs font-bold text-amber-200">
                    {combat.attackTotals.heavyHit}✸ {combat.attackTotals.lightHit}♦
                    {combat.attackTotals.lightning > 0 ? ` ${combat.attackTotals.lightning}⚡` : ''}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {combat.attackDice.length === 0 ? (
                  <span className="text-xs italic text-zinc-500">No attack dice.</span>
                ) : (
                  combat.attackDice.map((die, idx) => (
                    <AnimatedDieChip
                      key={die.id}
                      die={die}
                      stance={combat.updatedAttacker.stance}
                      index={idx}
                      revealed={idx < revealedCount}
                      tick={tick}
                    />
                  ))
                )}
              </div>
            </div>

            {/* Defense Pool */}
            <div className="rounded-xl border border-sky-500/30 bg-zinc-900/75 p-3.5">
              <div className="mb-2.5 flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-black uppercase tracking-wider text-sky-300">
                  <Shield className="h-3.5 w-3.5" /> Defense Pool ({combat.defenderStanceEffective.slice(0, 3).toUpperCase()})
                </span>
                {phase === 'verdict' && (
                  <span className="font-mono text-xs font-bold text-sky-200">
                    {combat.defenseTotals.defense}🛡 {combat.defenseTotals.dodge}↪
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {combat.defenseDice.length === 0 ? (
                  <span className="text-xs italic text-zinc-500">No defense dice (Back Attack / Exposed).</span>
                ) : (
                  combat.defenseDice.map((die, idx) => (
                    <AnimatedDieChip
                      key={die.id}
                      die={die}
                      stance={combat.defenderStanceEffective}
                      index={idx + combat.attackDice.length}
                      revealed={idx + combat.attackDice.length < revealedCount}
                      tick={tick}
                    />
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Offset Math & Verdict Reveal */}
          {phase === 'rolling' ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 py-4 text-xs font-bold uppercase tracking-widest text-amber-300 animate-pulse">
              <Dices className="h-4 w-4 animate-spin" /> Rolling d8 Combat Dice...
            </div>
          ) : (
            <div className="space-y-3">
              {/* Offset Equation Bar */}
              <div className="grid grid-cols-3 gap-2 rounded-xl border border-zinc-800 bg-zinc-900/80 p-3 text-center text-xs">
                <TacticalTooltip
                  block
                  title="Incoming Attack Hits"
                  badge="✸ / ♦"
                  body={
                    <p>
                      <strong>✸ Heavy Hits</strong> bypass White Armor completely (only Blue Dodge stops them).{' '}
                      <strong>♦ Light Hits</strong> can be blocked by either White Armor (🛡) or Blue Dodge (↪).
                    </p>
                  }
                >
                  <div className="w-full cursor-help">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Incoming Hits</div>
                    <div className="mt-0.5 font-mono text-sm font-black text-amber-200">
                      {combat.offsets.heavyHitsTotal}✸ · {combat.offsets.lightHitsTotal}♦
                    </div>
                  </div>
                </TacticalTooltip>
                <TacticalTooltip
                  block
                  title="Defense & Dodge Offsets"
                  badge="🛡 / ↪"
                  body={
                    <p>
                      Each <strong>🛡 White Defense</strong> cancels 1 Light Hit (♦). Each <strong>↪ Blue Dodge</strong> cancels 1 of ANY icon—Heavy Hits first, then Light Hits.
                    </p>
                  }
                >
                  <div className="w-full cursor-help">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Offset By Defense</div>
                    <div className="mt-0.5 font-mono text-sm font-black text-sky-300">
                      -{combat.offsets.defenseUsedOnLight}🛡 · -{combat.offsets.dodgeUsedOnHeavy + combat.offsets.dodgeUsedOnLight}↪
                    </div>
                  </div>
                </TacticalTooltip>
                <TacticalTooltip
                  block
                  title="Binary Penetration Check"
                  badge={combat.offsets.penetration ? 'PEN' : 'SAFE'}
                  body={
                    <p>
                      Ember uses <strong>Binary Penetration</strong> (not HP): if even <strong>1</strong> Heavy or Light Hit goes un-offset, the hit Part becomes <strong>DAMAGED</strong> (or <strong>DESTROYED</strong> if already Damaged or Structure 0).
                    </p>
                  }
                >
                  <div className="w-full cursor-help">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Unoffset Damage</div>
                    <div
                      className={`mt-0.5 font-mono text-sm font-black ${
                        combat.offsets.penetration ? 'text-red-400' : 'text-emerald-400'
                      }`}
                    >
                      {combat.offsets.unoffsetHeavyHits}✸ · {combat.offsets.unoffsetLightHits}♦
                    </div>
                  </div>
                </TacticalTooltip>
              </div>

              {/* Outcome Verdict Banner */}
              <div className={`rounded-xl border-2 px-4 py-3 ${verdictStyle}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-black uppercase tracking-wider">{verdictLabel}</span>
                  <div className="flex items-center gap-2 text-[11px] font-mono">
                    <span>{combat.damageResult.targetPartName}</span>
                    {combat.totalLinkLost > 0 && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-black/35 px-1.5 py-0.5 text-amber-300">
                        <Zap className="h-3 w-3" /> -{combat.totalLinkLost} Link
                      </span>
                    )}
                    {combat.damageResult.triggeredShutdown && (
                      <span className="rounded bg-black/45 px-1.5 py-0.5 font-bold text-red-300">SHUTDOWN!</span>
                    )}
                  </div>
                </div>
                <p className="mt-1 text-xs opacity-90">{payload.detail}</p>
              </div>

              {/* Optional Collapsible Step-by-Step Rulebook Math */}
              {combat.steps.length > 0 && (
                <div>
                  <button
                    onClick={() => setShowSteps((v) => !v)}
                    className="flex items-center gap-1 text-[11px] font-semibold text-zinc-400 hover:text-zinc-200"
                  >
                    {showSteps ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    {showSteps ? 'Hide' : 'Show'} Rulebook Resolution Steps ({combat.steps.length})
                  </button>
                  {showSteps && (
                    <div className="mt-2 max-h-36 space-y-1 overflow-y-auto rounded-lg border border-zinc-800 bg-zinc-900/70 p-2.5 text-[11px]">
                      {combat.steps.map((s, idx) => (
                        <div key={idx} className="text-zinc-300">
                          <span className="font-mono font-bold text-amber-300">{s.step}</span>{' '}
                          <strong className="text-zinc-100">{s.title}:</strong> {s.detail}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800 bg-zinc-900/80 px-5 py-3">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
            <input
              type="checkbox"
              checked={autoAdvance}
              onChange={(e) => onToggleAutoAdvance(e.target.checked)}
              className="accent-amber-500"
            />
            Auto-Advance after roll (2.5s)
          </label>
          <button
            onClick={handlePrimaryClick}
            className="min-h-[40px] rounded-lg bg-gradient-to-r from-amber-500 to-orange-600 px-5 py-2 text-xs font-black uppercase tracking-wider text-zinc-950 shadow-lg hover:brightness-110 transition"
          >
            {phase === 'rolling'
              ? 'Skip Roll (Space)'
              : payload.isReplay
                ? 'Close Replay (Space)'
                : 'Fire & Apply Result (Space)'}
          </button>
        </div>
      </div>
    </div>
  );
}
