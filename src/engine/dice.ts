import diceData from '../../data/dice.json';
import type {
  DieColor,
  DieFace,
  EffectiveIconCount,
  IconType,
  PartSlot,
  RolledDie,
  Stance,
} from './types';

export type RngFn = () => number;

/** Fast, deterministic Mulberry32 PRNG for reproducible tests and replays. */
export function createSeededRng(seed: number): RngFn {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DICE_FACES: Record<DieColor, DieFace[]> = {
  yellow: diceData.yellow.faces as DieFace[],
  red: diceData.red.faces as DieFace[],
  white: diceData.white.faces as DieFace[],
  blue: diceData.blue.faces as DieFace[],
};

export const BLACK_DIE_FACES: Array<PartSlot | 'any'> = diceData.black.faces as Array<PartSlot | 'any'>;

export function makeDie(
  id: string,
  color: DieColor,
  faceIndex: number,
  rerolled = false,
  designated = false
): RolledDie {
  const faces = DICE_FACES[color];
  const clamped = ((faceIndex % faces.length) + faces.length) % faces.length;
  return {
    id,
    color,
    faceIndex: clamped,
    face: faces[clamped],
    rerolled,
    designated,
  };
}

export function rollDie(id: string, color: DieColor, rng: RngFn = Math.random): RolledDie {
  const faces = DICE_FACES[color];
  const idx = Math.floor(rng() * faces.length);
  return makeDie(id, color, idx, false, false);
}

export function rollBlackDie(rng: RngFn = Math.random): PartSlot | 'any' {
  const idx = Math.floor(rng() * BLACK_DIE_FACES.length);
  return BLACK_DIE_FACES[idx];
}

/**
 * Checks whether a hollow icon on a die is activated by the unit's current Stance
 * per Rulebook Section 4.1 (p041-p042):
 * - Offensive Stance: Yellow & Red hollow icons activate.
 * - Defensive Stance: White hollow icons activate.
 * - Mobility / Shutdown: No hollow icons activate.
 */
export function isHollowActive(color: DieColor, stance: Stance): boolean {
  if (stance === 'offensive' && (color === 'yellow' || color === 'red')) return true;
  if (stance === 'defensive' && color === 'white') return true;
  return false;
}

export interface ExchangeOptions {
  /** Pulse Weapon (always) or Ion Weapon (when defender has Fragile): Lightning -> Heavy Hit */
  attackLightningToHeavy?: boolean;
  /** Low Profile against Firing Attacks: Eye -> Dodge */
  defenseEyeToDodge?: boolean;
  /** KC Armor (consuming Charge): Lightning -> Defense */
  defenseLightningToDefense?: boolean;
}

/**
 * Evaluates a pool of rolled dice under a given Stance and Exchange rules.
 * Rulebook 4.4.1: Each die may only be Exchanged once.
 */
export function evaluateDicePool(
  dice: RolledDie[],
  stance: Stance,
  exchanges: ExchangeOptions = {}
): { dice: RolledDie[]; totals: EffectiveIconCount } {
  const totals: EffectiveIconCount = {
    lightHit: 0,
    heavyHit: 0,
    defense: 0,
    dodge: 0,
    lightning: 0,
    eye: 0,
    inactiveHollow: 0,
  };

  const outDice = dice.map((die) => {
    const nextDie: RolledDie = { ...die };
    const hollowActive = isHollowActive(die.color, stance);

    for (const icon of die.face.icons) {
      if (icon.hollow && !hollowActive) {
        totals.inactiveHollow += icon.count;
        continue;
      }

      let effectiveType: IconType = icon.type;

      // Apply single-use Exchanges (max 1 exchange per die)
      if (!nextDie.exchangedTo) {
        if (
          exchanges.attackLightningToHeavy &&
          (die.color === 'yellow' || die.color === 'red') &&
          icon.type === 'lightning'
        ) {
          effectiveType = 'heavy_hit';
          nextDie.exchangedTo = 'heavy_hit';
        } else if (
          exchanges.defenseEyeToDodge &&
          (die.color === 'white' || die.color === 'blue') &&
          icon.type === 'eye'
        ) {
          effectiveType = 'dodge';
          nextDie.exchangedTo = 'dodge';
        } else if (
          exchanges.defenseLightningToDefense &&
          (die.color === 'white' || die.color === 'blue') &&
          icon.type === 'lightning'
        ) {
          effectiveType = 'defense';
          nextDie.exchangedTo = 'defense';
        }
      }

      switch (effectiveType) {
        case 'light_hit':
          totals.lightHit += icon.count;
          break;
        case 'heavy_hit':
          totals.heavyHit += icon.count;
          break;
        case 'defense':
          totals.defense += icon.count;
          break;
        case 'dodge':
          totals.dodge += icon.count;
          break;
        case 'lightning':
          totals.lightning += icon.count;
          break;
        case 'eye':
          totals.eye += icon.count;
          break;
      }
    }

    return nextDie;
  });

  return { dice: outDice, totals };
}

/**
 * Rerolls specified die indices via Focus.
 * Rulebook 2.3.2: Each die may only be rerolled once per player.
 */
export function rerollDiceIndices(
  dice: RolledDie[],
  indices: number[],
  rng: RngFn = Math.random
): { dice: RolledDie[]; rerolledCount: number } {
  const indexSet = new Set(indices);
  let rerolledCount = 0;

  const updated = dice.map((die, idx) => {
    if (!indexSet.has(idx) || die.rerolled || die.designated) {
      return die;
    }
    rerolledCount++;
    const fresh = rollDie(die.id, die.color, rng);
    return { ...fresh, rerolled: true };
  });

  return { dice: updated, rerolledCount };
}

/** Heuristic helper for auto-Focus: picks non-productive attack dice to reroll. */
export function pickAutoAttackFocusIndices(
  dice: RolledDie[],
  stance: Stance,
  wantLightning: boolean
): number[] {
  const indices: number[] = [];
  dice.forEach((die, idx) => {
    if (die.rerolled || die.designated) return;
    const hollowActive = isHollowActive(die.color, stance);
    const hasUseful = die.face.icons.some((ic) => {
      if (ic.hollow && !hollowActive) return false;
      if (ic.type === 'light_hit' || ic.type === 'heavy_hit') return true;
      if (wantLightning && ic.type === 'lightning') return true;
      return false;
    });
    if (!hasUseful) indices.push(idx);
  });
  return indices;
}

/** Heuristic helper for auto-Focus: picks non-defensive dice to reroll. */
export function pickAutoDefenseFocusIndices(
  dice: RolledDie[],
  stance: Stance,
  lowProfileFiring: boolean,
  kcArmor: boolean
): number[] {
  const indices: number[] = [];
  dice.forEach((die, idx) => {
    if (die.rerolled || die.designated) return;
    const hollowActive = isHollowActive(die.color, stance);
    const hasUseful = die.face.icons.some((ic) => {
      if (ic.hollow && !hollowActive) return false;
      if (ic.type === 'defense' || ic.type === 'dodge') return true;
      if (lowProfileFiring && ic.type === 'eye') return true;
      if (kcArmor && ic.type === 'lightning') return true;
      return false;
    });
    if (!hasUseful) indices.push(idx);
  });
  return indices;
}

/** Human-readable glyph string for a die face (for logs & badges). */
export function formatDieFace(face: DieFace, stance?: Stance, color?: DieColor): string {
  if (face.icons.length === 0) return '—';
  const hollowActive = stance && color ? isHollowActive(color, stance) : false;
  return face.icons
    .map((ic) => {
      const active = !ic.hollow || hollowActive;
      switch (ic.type) {
        case 'light_hit':
          return (active ? '♦' : '◇').repeat(ic.count);
        case 'heavy_hit':
          return (active ? '✸' : '✧').repeat(ic.count);
        case 'defense':
          return (active ? '🛡' : '⛨').repeat(ic.count);
        case 'dodge':
          return '↪'.repeat(ic.count);
        case 'lightning':
          return '⚡'.repeat(ic.count);
        case 'eye':
          return '👁'.repeat(ic.count);
      }
    })
    .join('');
}
