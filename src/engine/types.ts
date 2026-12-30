export type Faction = 'RDL' | 'UN' | 'GOF' | 'PD' | 'SHARED';

export type Stance = 'offensive' | 'defensive' | 'mobility' | 'shutdown';

export type PartSlot = 'torso' | 'chassis' | 'leftArm' | 'rightArm' | 'backpack';

export type TimingType = 'swift' | 'melee' | 'projectile' | 'firing' | 'movement' | 'tactical';

export type ActionCategory = 'Firing' | 'Melee' | 'Projectile' | 'Moving' | 'Movement' | 'Tactic' | 'Tactical' | 'Swift' | 'Passive' | string;

export type DieColor = 'yellow' | 'red' | 'white' | 'blue';

export type IconType = 'light_hit' | 'heavy_hit' | 'defense' | 'dodge' | 'lightning' | 'eye';

export interface DieIcon {
  type: IconType;
  count: number;
  hollow: boolean;
}

export interface DieFace {
  id: string;
  icons: DieIcon[];
}

export interface ActionCard {
  id: string;
  name: string;
  type: ActionCategory;
  speed?: string | null;
  mode?: string | null;
  range: number | null;
  yellowDice: number;
  redDice: number;
  ammo?: number;
  description: string;
}

export interface MechPartCard {
  id: string;
  name: string;
  category: 'mech_part';
  faction: Faction;
  boxes: Record<string, number>;
  score: number;
  slot: PartSlot;
  armor: number;
  structure: number;
  parry: number;
  dodge: number;
  electronic: number;
  maneuver: number;
  tags: string[];
  isDiscard: boolean;
  discardCardId: string | null;
  projectiles: string[];
  keywords: string[];
  actions: ActionCard[];
}

export interface PilotCard {
  id: string;
  name: string;
  category: 'pilot';
  faction: Faction;
  boxes: Record<string, number>;
  score: number;
  linkMax: number;
  initiative: Record<TimingType, number>;
  trait: string;
  traitDescription: string;
}

export interface DroneCard {
  id: string;
  name: string;
  category: 'drone';
  faction: Faction;
  boxes: Record<string, number>;
  score: number;
  size: 'small' | 'medium' | 'large' | string;
  armor: number;
  structure: number;
  parry: number;
  dodge: number;
  electronic: number;
  move: number;
  stance: Stance;
  projectiles: string[];
  keywords: string[];
  actions: ActionCard[];
}

export interface ProjectileCard {
  id: string;
  name: string;
  category: 'projectile';
  faction: Faction;
  boxes: Record<string, number>;
  score: number;
  armor: number;
  structure: number;
  parry: number;
  dodge: number;
  electronic: number;
  stance: Stance;
  keywords: string[];
  actions: ActionCard[];
}

export interface FactionCatalog {
  parts: MechPartCard[];
  pilots: PilotCard[];
  drones: DroneCard[];
  projectiles: ProjectileCard[];
}

export interface StarterCatalog {
  RDL: FactionCatalog;
  UN: FactionCatalog;
  SHARED: FactionCatalog;
}

export interface MechBlueprint {
  id: string;
  callsign: string;
  points: number;
  pilotId: string;
  initialStance: Stance;
  parts: Record<PartSlot, string | null>;
}

export interface StarterSquad {
  id: string;
  name: string;
  faction: Faction;
  totalPoints: number;
  mechs: MechBlueprint[];
  drones: Array<{ id: string; cardId: string; callsign: string; points: number }>;
}

export interface PartRuntimeState {
  slot: PartSlot;
  card: MechPartCard;
  damaged: boolean;
  destroyed: boolean;
  repaired: boolean;
  discarded: boolean;
}

export interface CombatantMech {
  id: string;
  callsign: string;
  faction: Faction;
  pilot: PilotCard;
  stance: Stance;
  linkValue: number;
  linkMax: number;
  parts: Partial<Record<PartSlot, PartRuntimeState>>;
  fragileTokens: number;
  immobilized: boolean;
  fireControlJammed: boolean;
  lowProfile: boolean;
  kcArmorCharged: boolean;
}

export interface ParsedKeywords {
  armorPiercing: number;
  concussion: boolean;
  wrecking: boolean;
  pulseWeapon: boolean;
  ionWeapon: boolean;
  suppression: boolean;
  snipe: boolean;
  scatterShot: boolean;
  mutilation: boolean;
  cleaving: boolean;
  knockback: number;
  push: number;
  multiTarget: number;
  intercept: number;
  strengthBonus: number;
  fragileOnHit: number;
  immobilizeOnHit: boolean;
  fireControlJamOnHit: boolean;
  rawTags: string[];
}

export interface RolledDie {
  id: string;
  color: DieColor;
  faceIndex: number;
  face: DieFace;
  rerolled: boolean;
  exchangedTo?: IconType;
  designated?: boolean;
}

export interface EffectiveIconCount {
  lightHit: number;
  heavyHit: number;
  defense: number;
  dodge: number;
  lightning: number;
  eye: number;
  inactiveHollow: number;
}

export type AttackKind = 'firing' | 'melee' | 'explosion';

export interface AttackInput {
  kind: AttackKind;
  attacker: CombatantMech;
  defender: CombatantMech;
  sourceSlot: PartSlot;
  action: ActionCard;
  // Situational flags
  terrainProtection?: boolean;
  unitProtection?: boolean;
  backAttack?: boolean;
  defenderParrySlot?: PartSlot | null;
  attackerDesignatedSlot?: PartSlot | null;
  defenderDesignatedSlot?: PartSlot | null;
  bonusYellowDice?: number;
  bonusRedDice?: number;
  bonusWhiteDice?: number;
  bonusBlueDice?: number;
  // Keyword overrides (merged with parsed action text)
  keywordOverrides?: Partial<ParsedKeywords>;
  // Optional Focus reroll strategy or explicit indices
  attackerFocusIndices?: number[] | 'auto';
  defenderFocusIndices?: number[] | 'auto';
  // Deterministic test hooks (inject exact rolls for rulebook verification!)
  fixedBlackDie?: PartSlot | 'any';
  fixedAttackRolls?: Array<{ color: 'yellow' | 'red'; faceIndex: number }>;
  fixedDefenseRolls?: Array<{ color: 'white' | 'blue'; faceIndex: number }>;
  fixedSurplusBlackDie?: PartSlot | 'any';
  fixedSurplusDefenseRolls?: Array<{ color: 'white' | 'blue'; faceIndex: number }>;
  seed?: number;
}

export interface OffsetBreakdown {
  lightHitsTotal: number;
  heavyHitsTotal: number;
  lightningTotal: number;
  eyeTotal: number;
  defenseAvailable: number;
  dodgeAvailable: number;
  defenseUsedOnLight: number;
  dodgeUsedOnHeavy: number;
  dodgeUsedOnLight: number;
  dodgeUsedOnLightning: number;
  dodgeUsedOnEye: number;
  unoffsetLightHits: number;
  unoffsetHeavyHits: number;
  unoffsetLightning: number;
  unoffsetEye: number;
  damageOffsetByDefense: number;
  damageNotOffsetByDodge: number;
  penetration: boolean;
  hit: boolean;
}

export interface PartDamageResult {
  targetSlot: PartSlot;
  targetPartName: string;
  wasRepairedInstantKill: boolean;
  penetration: boolean;
  becameDamaged: boolean;
  becameDestroyed: boolean;
  mechDestroyed: boolean;
  integrityLoss: boolean;
  linkLostFromDestruction: number;
  triggeredShutdown: boolean;
}

export interface SurplusResolution {
  keyword: 'scatter-shot' | 'mutilation' | 'cleaving';
  carriedLightHits: number;
  carriedHeavyHits: number;
  blackDieRoll?: PartSlot | 'any';
  targetSlot: PartSlot;
  defenseDice: RolledDie[];
  defenseTotals: EffectiveIconCount;
  offsets: OffsetBreakdown;
  damageResult: PartDamageResult;
}

export interface CombatStepLog {
  step: string;
  title: string;
  detail: string;
}

export interface AttackResolution {
  kind: AttackKind;
  keywords: ParsedKeywords;
  suppressionApplied: boolean;
  defenderStanceEffective: Stance;
  blackDieRoll?: PartSlot | 'any';
  targetSlot: PartSlot;
  parryGrantedDice: number;
  parryContestedFailed: boolean;
  attackDice: RolledDie[];
  defenseDice: RolledDie[];
  attackerUsedFocus: boolean;
  defenderUsedFocus: boolean;
  attackTotals: EffectiveIconCount;
  defenseTotals: EffectiveIconCount;
  offsets: OffsetBreakdown;
  damageResult: PartDamageResult;
  linkLostFromLightning: number;
  totalLinkLost: number;
  surplus?: SurplusResolution;
  updatedAttacker: CombatantMech;
  updatedDefender: CombatantMech;
  steps: CombatStepLog[];
}

export interface EWCounterRollInput {
  initiator: CombatantMech;
  responder: CombatantMech;
  strengthBonus?: number;
  initiatorFocusIndices?: number[] | 'auto';
  responderFocusIndices?: number[] | 'auto';
  fixedInitiatorRolls?: number[];
  fixedResponderRolls?: number[];
  seed?: number;
}

export interface EWCounterRollResult {
  initiatorEV: number;
  responderEV: number;
  initiatorDice: RolledDie[];
  responderDice: RolledDie[];
  initiatorLightning: number;
  initiatorLightHits: number;
  responderLightning: number;
  responderLightHits: number;
  initiatorSucceeded: boolean;
  reason: string;
  steps: CombatStepLog[];
}

export interface CombatOddsSummary {
  trials: number;
  stance: Stance;
  penetrationRate: number;
  hitRate: number;
  partDestroyedRate: number;
  partDamagedRate: number;
  mechDestroyedRate: number;
  surplusPenetrationRate: number;
  avgUnoffsetDamage: number;
  avgLinkLost: number;
}
