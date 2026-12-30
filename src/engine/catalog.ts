import starterCatalogRaw from '../../data/starter_catalog.json';
import starterSquadsRaw from '../../data/starter_squads.json';
import commonActionsRaw from '../../data/common_actions.json';
import type {
  ActionCard,
  CombatantMech,
  DroneCard,
  Faction,
  MechBlueprint,
  MechPartCard,
  ParsedKeywords,
  PartRuntimeState,
  PartSlot,
  PilotCard,
  ProjectileCard,
  StarterCatalog,
  StarterSquad,
} from './types';

export const STARTER_CATALOG = starterCatalogRaw as unknown as StarterCatalog;
export const STARTER_SQUADS = (starterSquadsRaw as unknown as { squads: StarterSquad[] }).squads;
export const COMMON_ACTIONS = (commonActionsRaw as unknown as { actions: Array<Record<string, unknown>> }).actions;

export const ALL_PART_SLOTS: PartSlot[] = ['torso', 'chassis', 'leftArm', 'rightArm', 'backpack'];

const partsById = new Map<string, MechPartCard>();
const pilotsById = new Map<string, PilotCard>();
const dronesById = new Map<string, DroneCard>();
const projectilesById = new Map<string, ProjectileCard>();

for (const fac of ['RDL', 'UN', 'SHARED'] as const) {
  const bucket = STARTER_CATALOG[fac];
  if (!bucket) continue;
  for (const p of bucket.parts) partsById.set(p.id, p);
  for (const p of bucket.pilots) pilotsById.set(p.id, p);
  for (const d of bucket.drones) dronesById.set(d.id, d);
  for (const pr of bucket.projectiles) projectilesById.set(pr.id, pr);
}

export function getPartById(id: string): MechPartCard | undefined {
  return partsById.get(id);
}

export function getPilotById(id: string): PilotCard | undefined {
  return pilotsById.get(id);
}

export function getDroneById(id: string): DroneCard | undefined {
  return dronesById.get(id);
}

export function getProjectileById(id: string): ProjectileCard | undefined {
  return projectilesById.get(id);
}

export function getPartsForFactionSlot(faction: 'RDL' | 'UN', slot: PartSlot): MechPartCard[] {
  return STARTER_CATALOG[faction].parts.filter((p) => p.slot === slot && !p.isDiscard);
}

export function getPilotsForFaction(faction: 'RDL' | 'UN'): PilotCard[] {
  return STARTER_CATALOG[faction].pilots;
}

export const COMMON_PUNCH_KICK: ActionCard = {
  id: 'common_punch_kick',
  name: 'Punch/Kick (Common)',
  type: 'Melee',
  speed: 'm',
  range: 0,
  yellowDice: 0,
  redDice: 2,
  ammo: 0,
  description: '· Common Action (Chassis / Left Arm / Right Arm). Standard adjacent Melee Attack.',
};

export function buildMechFromBlueprint(blueprint: MechBlueprint, faction: Faction): CombatantMech {
  const pilot = getPilotById(blueprint.pilotId);
  if (!pilot) {
    throw new Error(`Unknown pilotId: ${blueprint.pilotId}`);
  }

  const parts: Partial<Record<PartSlot, PartRuntimeState>> = {};
  for (const slot of ALL_PART_SLOTS) {
    const pid = blueprint.parts[slot];
    if (!pid) continue;
    const card = getPartById(pid);
    if (!card) throw new Error(`Unknown partId: ${pid} for slot ${slot}`);
    parts[slot] = {
      slot,
      card,
      damaged: false,
      destroyed: false,
      repaired: false,
      discarded: false,
    };
  }

  return {
    id: blueprint.id,
    callsign: blueprint.callsign,
    faction,
    pilot,
    stance: blueprint.initialStance,
    linkValue: pilot.linkMax,
    linkMax: pilot.linkMax,
    parts,
    fragileTokens: 0,
    immobilized: false,
    fireControlJammed: false,
    lowProfile: false,
    kcArmorCharged: false,
  };
}

/** Rulebook 4.4.4 & 4.1: Sum of Dodge Values of all equipped, non-destroyed Parts (floor 0). */
export function getMechTotalDodge(mech: CombatantMech): number {
  let sum = 0;
  for (const slot of ALL_PART_SLOTS) {
    const st = mech.parts[slot];
    if (st && !st.destroyed) {
      sum += st.card.dodge;
    }
  }
  return Math.max(0, sum);
}

/** Rulebook 4.11.2: Sum of Electronic Values of all equipped, non-destroyed Parts. */
export function getMechTotalElectronic(mech: CombatantMech): number {
  let sum = 0;
  for (const slot of ALL_PART_SLOTS) {
    const st = mech.parts[slot];
    if (st && !st.destroyed) {
      sum += st.card.electronic;
    }
  }
  return Math.max(0, sum);
}

/** Count remaining (non-destroyed) equipped Parts. Rulebook 4.4.4: <= 2 triggers Integrity Loss. */
export function getMechRemainingPartCount(mech: CombatantMech): number {
  let count = 0;
  for (const slot of ALL_PART_SLOTS) {
    const st = mech.parts[slot];
    if (st && !st.destroyed) count++;
  }
  return count;
}

/** Total squad points for a Mech configuration. */
export function getMechPoints(mech: CombatantMech): number {
  let pts = mech.pilot.score;
  for (const slot of ALL_PART_SLOTS) {
    const st = mech.parts[slot];
    if (st) pts += st.card.score;
  }
  return pts;
}

/** Returns all combat-capable actions (Firing/Melee with dice) on non-destroyed parts + Punch/Kick. */
export function getMechAttackActions(
  mech: CombatantMech
): Array<{ slot: PartSlot; partName: string; action: ActionCard }> {
  const out: Array<{ slot: PartSlot; partName: string; action: ActionCard }> = [];
  for (const slot of ALL_PART_SLOTS) {
    const st = mech.parts[slot];
    if (!st || st.destroyed) continue;
    for (const act of st.card.actions) {
      const t = (act.type || '').toLowerCase();
      if ((t === 'firing' || t === 'melee') && (act.yellowDice > 0 || act.redDice > 0)) {
        out.push({ slot, partName: st.card.name, action: act });
      }
    }
  }
  // Common Action Punch/Kick if Chassis or either Arm is intact
  const punchSlot: PartSlot | undefined = (['rightArm', 'leftArm', 'chassis'] as PartSlot[]).find(
    (s) => mech.parts[s] && !mech.parts[s]!.destroyed
  );
  if (punchSlot) {
    out.push({
      slot: punchSlot,
      partName: mech.parts[punchSlot]!.card.name,
      action: COMMON_PUNCH_KICK,
    });
  }
  return out;
}

/** Returns all intact Parts on a Mech that have a Parry Value > 0. */
export function getMechParryParts(mech: CombatantMech): PartRuntimeState[] {
  const out: PartRuntimeState[] = [];
  for (const slot of ALL_PART_SLOTS) {
    const st = mech.parts[slot];
    if (st && !st.destroyed && st.card.parry > 0) {
      out.push(st);
    }
  }
  return out;
}

/**
 * Parses official Ember keywords from an ActionCard's description text.
 * Supports all core Rulebook v1.0 combat keywords (Ch 6.2).
 */
export function parseActionKeywords(action: ActionCard, overrides?: Partial<ParsedKeywords>): ParsedKeywords {
  const text = action.description || '';
  const matchNum = (re: RegExp): number => {
    const m = text.match(re);
    return m ? parseInt(m[1], 10) : 0;
  };

  const rawTags: string[] = [];
  const ap = matchNum(/Armor\s*Piercing\s*(\d+)/i);
  if (ap > 0) rawTags.push(`Armor Piercing ${ap}`);

  const concussion = /\bConcussion\b/i.test(text);
  if (concussion) rawTags.push('Concussion');

  const wrecking = /\bWrecking\b/i.test(text);
  if (wrecking) rawTags.push('Wrecking');

  const pulseWeapon = /\bPulse\s*Weapon\b/i.test(text);
  if (pulseWeapon) rawTags.push('Pulse Weapon');

  const ionWeapon = /\bIon\s*Weapon\b/i.test(text);
  if (ionWeapon) rawTags.push('Ion Weapon');

  const suppression = /\bSuppression\b/i.test(text);
  if (suppression) rawTags.push('Suppression');

  const snipe = /\bSnipe\b/i.test(text);
  if (snipe) rawTags.push('Snipe');

  const scatterShot = /\bScatter[- ]?shot\b/i.test(text);
  if (scatterShot) rawTags.push('Scatter-shot');

  const mutilation = /\bMutilation\b/i.test(text);
  if (mutilation) rawTags.push('Mutilation');

  const cleaving = /\bCleaving\b/i.test(text);
  if (cleaving) rawTags.push('Cleaving');

  const knockback = matchNum(/Knock\s*back\s*(\d+)/i);
  if (knockback > 0) rawTags.push(`Knockback ${knockback}`);

  const push = matchNum(/\bPush\s*(\d+)/i);
  if (push > 0) rawTags.push(`Push ${push}`);

  const multiTarget = matchNum(/Multi[- ]?target\s*(\d+)/i);
  if (multiTarget > 0) rawTags.push(`Multi-target ${multiTarget}`);

  const intercept = matchNum(/\bIntercept\s*(\d+)/i);
  if (intercept > 0) rawTags.push(`Intercept ${intercept}`);

  const strengthBonus = matchNum(/Strength\s*\+?(\d+)/i);
  if (strengthBonus > 0) rawTags.push(`Strength +${strengthBonus}`);

  const fragileOnHit = /Fragile\s*Token/i.test(text) ? 1 : 0;
  if (fragileOnHit > 0) rawTags.push('Inflicts Fragile');

  const immobilizeOnHit = /Immobilized\s*Token/i.test(text);
  if (immobilizeOnHit) rawTags.push('Inflicts Immobilized');

  const fireControlJamOnHit = /Fire Control (?:Interference|Jamming)/i.test(text);
  if (fireControlJamOnHit) rawTags.push('Fire Control Interference');

  return {
    armorPiercing: ap,
    concussion,
    wrecking,
    pulseWeapon,
    ionWeapon,
    suppression,
    snipe,
    scatterShot,
    mutilation,
    cleaving,
    knockback,
    push,
    multiTarget,
    intercept,
    strengthBonus,
    fragileOnHit,
    immobilizeOnHit,
    fireControlJamOnHit,
    rawTags,
    ...overrides,
  };
}

export function cloneMech(mech: CombatantMech): CombatantMech {
  const parts: Partial<Record<PartSlot, PartRuntimeState>> = {};
  for (const slot of ALL_PART_SLOTS) {
    if (mech.parts[slot]) {
      parts[slot] = { ...mech.parts[slot]! };
    }
  }
  return { ...mech, parts };
}
