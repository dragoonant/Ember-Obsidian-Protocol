import {
  ALL_PART_SLOTS,
  buildMechFromBlueprint,
  cloneMech,
  getDroneById,
  getMechAttackActions,
  getMechRemainingPartCount,
  getProjectileById,
  STARTER_SQUADS,
} from './catalog';
import { resolveAttack, resolveEWCounterRoll } from './combat';
import {
  checkLineOfSight,
  cloneTerrainLayout,
  computeReachableMoves,
  facingBetween,
  getMeleeLockCount,
  gridKey,
  isAdjacent,
  isInForwardArc,
  isInRearArc,
  manhattanRange,
  type Facing,
  type GridPos,
  type GridUnitRef,
  type TerrainPiece,
} from './grid';
import type {
  ActionCard,
  AttackResolution,
  CombatantMech,
  DroneCard,
  Faction,
  PartSlot,
  ProjectileCard,
  Stance,
  StarterSquad,
  TimingType,
} from './types';

export type Side = 'black' | 'white';

export type GameMode = 'vs-ai-rdl' | 'vs-ai-un' | 'hotseat';
export type AiDifficulty = 'easy' | 'normal' | 'hard';

export type GamePhase =
  | 'command'
  | 'planning'
  | 'action'
  | 'automatic'
  | 'delay'
  | 'end'
  | 'gameover';

export const TIMING_ORDER: TimingType[] = [
  'swift',
  'melee',
  'projectile',
  'firing',
  'movement',
  'tactical',
];

export interface BoardUnit {
  id: string;
  callsign: string;
  kind: 'mech' | 'drone';
  side: Side;
  faction: Faction;
  pos: GridPos;
  facing: Facing;
  size: 'small' | 'medium' | 'large';
  isFlying: boolean;
  isAerial: boolean;
  destroyed: boolean;
  mech?: CombatantMech;
  drone?: DroneCard;
  droneDamaged?: boolean;
  commandTokens: number;
  receivedCommandThisPhase: boolean;
  selectedTiming: TimingType | null;
  hasActivatedThisRound: boolean;
  choseStanceThisActivation: boolean;
  maneuverTicks: number;
  actionTicks: number;
  startedAction: boolean;
  usedActionIds: string[];
  ammoRemaining: Record<string, number>;
  interceptTokens: number;
  targetTracerColor?: 'yellow' | 'red' | null;
  highlightColor?: 'yellow' | 'red' | null;
}

export interface BoardProjectile {
  id: string;
  cardId: string;
  name: string;
  side: Side;
  faction: Faction;
  pos: GridPos;
  isAerial: boolean;
  isMine: boolean;
  range: number;
  yellowDice: number;
  redDice: number;
  description: string;
  card: ProjectileCard;
}

export interface ControlZoneState {
  id: string;
  name: string;
  cells: GridPos[];
  controller: Side | null;
}

export interface GameLogEntry {
  seq: number;
  round: number;
  phase: GamePhase;
  kind: 'phase' | 'move' | 'stance' | 'attack' | 'damage' | 'drone' | 'projectile' | 'ew' | 'score' | 'gm' | 'info';
  headline: string;
  detail: string;
  actorId?: string;
  targetId?: string;
  fromPos?: GridPos;
  toPos?: GridPos;
  weaponKind?: 'railgun' | 'rifle' | 'melee' | 'missile' | 'explosion' | 'ew';
  penetrated?: boolean;
}

export interface GameState {
  version: number;
  scenarioId: 'alley' | 'crossroads';
  mode: GameMode;
  aiDifficulty: AiDifficulty;
  round: number;
  maxRounds: number;
  phase: GamePhase;
  firstPlayer: Side;
  activeTurnSide: Side;
  activeUnitId: string | null;
  activationQueue: string[];
  commandPassed: Record<Side, boolean>;
  vp: Record<Side, number>;
  winner: Side | 'draw' | null;
  units: BoardUnit[];
  projectiles: BoardProjectile[];
  terrain: TerrainPiece[];
  controlZones: ControlZoneState[];
  log: GameLogEntry[];
  nextLogSeq: number;
  nextEntitySeq: number;
  rngCounter: number;
  seed: number;
  lastCombat: AttackResolution | null;
  lastCombatSeq: number;
}

export const SAVE_STORAGE_KEY = 'eop-save';
export const SAVE_SCHEMA_VERSION = 2;

export interface SavedMatchEnvelope {
  version: number;
  savedAt: string;
  state: GameState;
  history: GameState[];
}

export function getAiSide(mode: GameMode): Side | null {
  if (mode === 'vs-ai-rdl') return 'white'; // Human plays RDL Black, AI plays UN White
  if (mode === 'vs-ai-un') return 'black'; // Human plays UN White, AI plays RDL Black
  return null;
}

export function toUnitRefs(units: BoardUnit[]): GridUnitRef[] {
  return units.map((u) => ({
    id: u.id,
    side: u.side,
    pos: u.pos,
    size: u.size,
    isFlying: u.isFlying,
    isAerial: u.isAerial,
    canMeleeLock: u.kind === 'mech' && !u.destroyed && u.mech?.stance !== 'shutdown',
    destroyed: u.destroyed,
  }));
}

export function createFrontalAssaultZones(): ControlZoneState[] {
  return [
    {
      id: 'bravo',
      name: 'Zone Bravo',
      cells: [
        { col: 2, row: 5 },
        { col: 3, row: 5 },
        { col: 2, row: 6 },
        { col: 3, row: 6 },
      ],
      controller: null,
    },
    {
      id: 'echo',
      name: 'Zone Echo',
      cells: [
        { col: 5, row: 5 },
        { col: 6, row: 5 },
        { col: 5, row: 6 },
        { col: 6, row: 6 },
      ],
      controller: null,
    },
    {
      id: 'hotel',
      name: 'Zone Hotel',
      cells: [
        { col: 8, row: 5 },
        { col: 9, row: 5 },
        { col: 8, row: 6 },
        { col: 9, row: 6 },
      ],
      controller: null,
    },
  ];
}

function findSafeDeploySpot(
  preferred: GridPos,
  terrain: TerrainPiece[],
  used: Set<string>
): GridPos {
  const blocked = new Set<string>();
  for (const t of terrain) {
    for (const sc of t.subCells) {
      blocked.add(`${Math.floor(sc.col / 3)},${Math.floor(sc.row / 3)}`);
    }
  }
  const candidates: GridPos[] = [preferred];
  for (let d = 1; d <= 5; d++) {
    for (let dc = -d; dc <= d; dc++) {
      for (let dr = -d; dr <= d; dr++) {
        const c = preferred.col + dc;
        const r = preferred.row + dr;
        if (c >= 0 && c < 12 && r >= 0 && r < 12) candidates.push({ col: c, row: r });
      }
    }
  }
  for (const p of candidates) {
    const k = gridKey(p);
    if (!blocked.has(k) && !used.has(k)) {
      used.add(k);
      return p;
    }
  }
  used.add(gridKey(preferred));
  return preferred;
}

function initMechResources(mech: CombatantMech): { ammo: Record<string, number>; intercept: number } {
  const ammo: Record<string, number> = {};
  let intercept = 0;
  for (const slot of ALL_PART_SLOTS) {
    const st = mech.parts[slot];
    if (!st) continue;
    for (const a of st.card.actions) {
      if (a.ammo && a.ammo > 0) ammo[a.id] = a.ammo;
      const m = (a.description || '').match(/\bIntercept\s*(\d+)/i);
      if (m) intercept += parseInt(m[1], 10);
    }
  }
  return { ammo, intercept };
}

export function createMatchFromSquads(
  blackSquad: StarterSquad,
  whiteSquad: StarterSquad,
  scenarioId: 'alley' | 'crossroads' = 'alley',
  seed = 2026,
  mode: GameMode = 'vs-ai-rdl',
  aiDifficulty: AiDifficulty = 'normal'
): GameState {
  const terrain = cloneTerrainLayout(scenarioId);
  const usedSpots = new Set<string>();

  const blackPreferred: GridPos[] = [
    { col: 3, row: 1 },
    { col: 5, row: 1 },
    { col: 8, row: 1 },
    { col: 6, row: 0 },
    { col: 4, row: 2 },
    { col: 7, row: 2 },
    { col: 2, row: 2 },
  ];
  const whitePreferred: GridPos[] = [
    { col: 3, row: 10 },
    { col: 6, row: 10 },
    { col: 8, row: 10 },
    { col: 5, row: 11 },
    { col: 4, row: 9 },
    { col: 7, row: 9 },
    { col: 9, row: 9 },
  ];

  const units: BoardUnit[] = [];

  const deploySide = (squad: StarterSquad, side: Side, prefs: GridPos[], facing: Facing) => {
    squad.mechs.forEach((bp, i) => {
      const mech = buildMechFromBlueprint(bp, squad.faction);
      const { ammo, intercept } = initMechResources(mech);
      units.push({
        id: `${side}_${bp.id}_${i}`,
        callsign: bp.callsign,
        kind: 'mech',
        side,
        faction: squad.faction,
        pos: findSafeDeploySpot(prefs[i % prefs.length], terrain, usedSpots),
        facing,
        size: 'large',
        isFlying: false,
        isAerial: false,
        destroyed: false,
        mech,
        commandTokens: 1,
        receivedCommandThisPhase: false,
        selectedTiming: null,
        hasActivatedThisRound: false,
        choseStanceThisActivation: false,
        maneuverTicks: 0,
        actionTicks: 0,
        startedAction: false,
        usedActionIds: [],
        ammoRemaining: ammo,
        interceptTokens: intercept,
      });
    });

    squad.drones.forEach((d, i) => {
      const card = getDroneById(d.cardId);
      if (!card) return;
      const isRaven = card.name.toLowerCase().includes('raven');
      const ammo: Record<string, number> = {};
      for (const a of card.actions) {
        if (a.ammo && a.ammo > 0) ammo[a.id] = a.ammo;
      }
      units.push({
        id: `${side}_${d.id}_${i}`,
        callsign: d.callsign,
        kind: 'drone',
        side,
        faction: squad.faction,
        pos: findSafeDeploySpot(prefs[(4 + i) % prefs.length], terrain, usedSpots),
        facing,
        size: (card.size as 'small' | 'medium' | 'large') || 'medium',
        isFlying: isRaven,
        isAerial: false,
        destroyed: false,
        drone: card,
        droneDamaged: false,
        commandTokens: 0,
        receivedCommandThisPhase: false,
        selectedTiming: null,
        hasActivatedThisRound: false,
        choseStanceThisActivation: false,
        maneuverTicks: 0,
        actionTicks: 0,
        startedAction: false,
        usedActionIds: [],
        ammoRemaining: ammo,
        interceptTokens: 0,
      });
    });
  };

  deploySide(blackSquad, 'black', blackPreferred, 'S');
  deploySide(whiteSquad, 'white', whitePreferred, 'N');

  return {
    version: SAVE_SCHEMA_VERSION,
    scenarioId,
    mode,
    aiDifficulty,
    round: 1,
    maxRounds: 5,
    phase: 'command',
    firstPlayer: 'black',
    activeTurnSide: 'black',
    activeUnitId: units.find((u) => u.side === 'black' && u.kind === 'drone')?.id ?? null,
    activationQueue: [],
    commandPassed: { black: false, white: false },
    vp: { black: 0, white: 0 },
    winner: null,
    units,
    projectiles: [],
    terrain,
    controlZones: createFrontalAssaultZones(),
    log: [
      {
        seq: 1,
        round: 1,
        phase: 'command',
        kind: 'phase',
        headline: 'Round 1 — Command Phase',
        detail: `Mission: CONTROL (Frontal Assault) on ${scenarioId.toUpperCase()}. ${blackSquad.name} (Black) vs ${whiteSquad.name} (White).`,
      },
    ],
    nextLogSeq: 2,
    nextEntitySeq: 1,
    rngCounter: 1,
    seed,
    lastCombat: null,
    lastCombatSeq: 0,
  };
}

export function createStarterMatch(
  scenarioId: 'alley' | 'crossroads' = 'alley',
  seed = 2026,
  mode: GameMode = 'vs-ai-rdl',
  aiDifficulty: AiDifficulty = 'normal'
): GameState {
  const rdlSquad = STARTER_SQUADS.find((s) => s.faction === 'RDL')!;
  const unSquad = STARTER_SQUADS.find((s) => s.faction === 'UN')!;
  return createMatchFromSquads(rdlSquad, unSquad, scenarioId, seed, mode, aiDifficulty);
}

function cloneState(s: GameState): GameState {
  return JSON.parse(JSON.stringify(s)) as GameState;
}

function pushLog(
  s: GameState,
  entry: Omit<GameLogEntry, 'seq' | 'round' | 'phase'>
): void {
  s.log.push({
    seq: s.nextLogSeq++,
    round: s.round,
    phase: s.phase,
    ...entry,
  });
}

export function buildActionPhaseQueue(units: BoardUnit[], firstPlayer: Side): string[] {
  const activeMechs = units.filter((u) => u.kind === 'mech' && !u.destroyed);
  const buckets = new Map<string, { timingIdx: number; init: number; black: BoardUnit[]; white: BoardUnit[] }>();

  for (const u of activeMechs) {
    const timing: TimingType = u.selectedTiming ?? 'tactical';
    const timingIdx = TIMING_ORDER.indexOf(timing);
    const init = u.mech?.pilot.initiative[timing] ?? 9;
    const key = `${timingIdx}:${init}`;
    if (!buckets.has(key)) {
      buckets.set(key, { timingIdx, init, black: [], white: [] });
    }
    buckets.get(key)![u.side].push(u);
  }

  const sortedBuckets = Array.from(buckets.values()).sort((a, b) =>
    a.timingIdx !== b.timingIdx ? a.timingIdx - b.timingIdx : a.init - b.init
  );

  const queue: string[] = [];
  const secondPlayer: Side = firstPlayer === 'black' ? 'white' : 'black';

  for (const b of sortedBuckets) {
    const aList = b[firstPlayer];
    const bList = b[secondPlayer];
    const maxLen = Math.max(aList.length, bList.length);
    for (let i = 0; i < maxLen; i++) {
      if (i < aList.length) queue.push(aList[i].id);
      if (i < bList.length) queue.push(bList[i].id);
    }
  }
  return queue;
}

export function getMechManeuverRange(unit: BoardUnit): number {
  if (unit.kind !== 'mech' || !unit.mech) return 0;
  if (unit.mech.immobilized || unit.mech.stance === 'shutdown') return 0;
  const chassis = unit.mech.parts.chassis;
  if (!chassis || chassis.destroyed) return 0;
  const base = chassis.card.maneuver;
  return unit.mech.stance === 'mobility' ? base * 2 : base;
}

export function getActionTickCost(speed: string | null | undefined): { maneuver: number; action: number } {
  const sp = (speed || 'm').toLowerCase();
  if (sp === 's' || sp === 'short') return { maneuver: 0, action: 1 };
  if (sp === 'l' || sp === 'long') return { maneuver: 1, action: 2 };
  return { maneuver: 0, action: 2 };
}

export function actionTypeToTiming(type: string): TimingType {
  const t = (type || '').toLowerCase();
  if (t.includes('swift')) return 'swift';
  if (t.includes('melee')) return 'melee';
  if (t.includes('proj')) return 'projectile';
  if (t.includes('fir')) return 'firing';
  if (t.includes('mov')) return 'movement';
  return 'tactical';
}

export const COMMON_BASIC_MOVE: ActionCard = {
  id: 'common_basic_move',
  name: 'Basic Move (Common)',
  type: 'Moving',
  speed: 'm',
  range: 1,
  yellowDice: 0,
  redDice: 0,
  ammo: 0,
  description: '· Common Action (2 Action Ticks): Move 1 Grid. Cannot be used to Break Away.',
};

/** Returns all Movement Actions on a Mech's intact parts + Common Basic Move. */
export function getMechMoveActions(unit: BoardUnit): Array<{ slot: PartSlot; partName: string; action: ActionCard; isFlying: boolean }> {
  if (unit.kind !== 'mech' || !unit.mech) return [];
  const out: Array<{ slot: PartSlot; partName: string; action: ActionCard; isFlying: boolean }> = [];
  for (const slot of ALL_PART_SLOTS) {
    const st = unit.mech.parts[slot];
    if (!st || st.destroyed) continue;
    for (const a of st.card.actions) {
      const t = (a.type || '').toLowerCase();
      if ((t === 'moving' || t === 'movement') && (a.range ?? 0) > 0) {
        const isFlying = /Airborne|Jump|Fly/i.test(a.description || a.name);
        out.push({ slot, partName: st.card.name, action: a, isFlying });
      }
    }
  }
  if (unit.mech.parts.chassis && !unit.mech.parts.chassis.destroyed) {
    out.push({ slot: 'chassis', partName: unit.mech.parts.chassis.card.name, action: COMMON_BASIC_MOVE, isFlying: false });
  }
  return out;
}

/** Returns all Projectile Actions on a Mech's intact parts (e.g., ML-34 Missiles, Grenade Pod, Pholcus Mines). */
export function getMechProjectileActions(
  unit: BoardUnit
): Array<{ slot: PartSlot; partName: string; action: ActionCard; projectileCard: ProjectileCard }> {
  if (unit.kind !== 'mech' || !unit.mech) return [];
  const out: Array<{ slot: PartSlot; partName: string; action: ActionCard; projectileCard: ProjectileCard }> = [];
  for (const slot of ALL_PART_SLOTS) {
    const st = unit.mech.parts[slot];
    if (!st || st.destroyed) continue;
    for (const a of st.card.actions) {
      if ((a.type || '').toLowerCase().includes('proj') && st.card.projectiles.length > 0) {
        const pCard = getProjectileById(st.card.projectiles[0]);
        if (pCard) out.push({ slot, partName: st.card.name, action: a, projectileCard: pCard });
      }
    }
  }
  return out;
}

export function canMechPerformActionNow(
  unit: BoardUnit,
  action: ActionCard,
  state: GameState
): { legal: boolean; reason?: string } {
  if (unit.kind !== 'mech' || !unit.mech || unit.destroyed) return { legal: false, reason: 'Unit inactive' };
  if (unit.mech.stance === 'shutdown') return { legal: false, reason: 'Shutdown — must Reboot first' };
  if (!unit.choseStanceThisActivation) return { legal: false, reason: 'Choose Stance first' };
  if (unit.usedActionIds.includes(action.id)) return { legal: false, reason: 'Already used this activation (Rule 3.4.3)' };

  if (action.ammo && action.ammo > 0 && (unit.ammoRemaining[action.id] ?? 0) <= 0) {
    return { legal: false, reason: 'Out of Ammo (Rule 4.13)' };
  }

  const cost = getActionTickCost(action.speed);
  if (unit.maneuverTicks < cost.maneuver || unit.actionTicks < cost.action) {
    return { legal: false, reason: 'Not enough Ticks remaining' };
  }

  const timing = actionTypeToTiming(action.type);
  const hasFlexible = /Flexible\s*Timing/i.test(action.description || '');
  if (!unit.startedAction && unit.selectedTiming && timing !== unit.selectedTiming) {
    const idxA = TIMING_ORDER.indexOf(timing);
    const idxB = TIMING_ORDER.indexOf(unit.selectedTiming);
    if (!(hasFlexible && Math.abs(idxA - idxB) === 1)) {
      return {
        legal: false,
        reason: `Starting Action must match chosen Timing (${unit.selectedTiming.toUpperCase()})`,
      };
    }
  }

  if (timing === 'firing') {
    if (unit.mech.fireControlJammed) return { legal: false, reason: 'Fire Control Interference active' };
    const refs = toUnitRefs(state.units);
    const locks = getMeleeLockCount(refs.find((r) => r.id === unit.id)!, unit.pos, refs, state.terrain);
    if (locks > 0 && !/Melee\s*Firing/i.test(action.description || '')) {
      return { legal: false, reason: 'Melee Locked — cannot fire (Rule 4.3.5)' };
    }
  }

  if (timing === 'movement' && unit.mech.immobilized && !/Unstoppable/i.test(action.description || '')) {
    return { legal: false, reason: 'Immobilized' };
  }

  return { legal: true };
}

export function getLegalAttackTargets(
  attackerUnit: BoardUnit,
  action: ActionCard,
  state: GameState
): Array<{ targetId: string; range: number; backAttack: boolean; terrainProtection: boolean; unitProtection: boolean }> {
  const isMelee = action.type.toLowerCase() === 'melee';
  const omniDir = /Omni[- ]?direction/i.test(action.description || '');
  const refs = toUnitRefs(state.units);
  const out: Array<{
    targetId: string;
    range: number;
    backAttack: boolean;
    terrainProtection: boolean;
    unitProtection: boolean;
  }> = [];

  for (const cand of state.units) {
    if (cand.destroyed || cand.side === attackerUnit.side) continue;
    if (isMelee && cand.isAerial) continue;

    const dist = manhattanRange(attackerUnit.pos, cand.pos);
    const inRange =
      action.range === 0 || action.range === null
        ? isAdjacent(attackerUnit.pos, cand.pos)
        : dist <= action.range;
    if (!inRange) continue;

    if (!omniDir && !isInForwardArc(attackerUnit.pos, attackerUnit.facing, cand.pos)) continue;

    const los = checkLineOfSight(
      attackerUnit.pos,
      cand.pos,
      state.terrain,
      refs,
      attackerUnit.id,
      cand.id,
      attackerUnit.isAerial,
      cand.isAerial
    );
    if (!los.hasLos) continue;

    out.push({
      targetId: cand.id,
      range: dist,
      backAttack: isInRearArc(cand.pos, cand.facing, attackerUnit.pos),
      terrainProtection: !isMelee && los.terrainProtection,
      unitProtection: !isMelee && los.unitProtection,
    });
  }

  const highlighted = out.filter((t) => {
    const u = state.units.find((x) => x.id === t.targetId);
    return Boolean(u?.highlightColor);
  });
  return highlighted.length > 0 ? highlighted : out;
}

function classifyWeaponKind(action: ActionCard): 'railgun' | 'rifle' | 'melee' | 'missile' | 'explosion' | 'ew' {
  const t = (action.type || '').toLowerCase();
  const n = (action.name || '').toLowerCase();
  if (t.includes('melee')) return 'melee';
  if (t.includes('proj')) return 'missile';
  if (n.includes('rail') || n.includes('sniper') || action.redDice >= 2) return 'railgun';
  return 'rifle';
}

function enterPlanningPhase(s: GameState): void {
  for (const u of s.units) {
    if (u.kind === 'drone') {
      u.commandTokens = 0;
      u.receivedCommandThisPhase = false;
    }
    if (u.kind === 'mech' && !u.destroyed && u.mech) {
      const acts = getMechAttackActions(u.mech);
      const hasFiring = acts.some((a) => a.action.type.toLowerCase() === 'firing');
      u.selectedTiming = hasFiring ? 'firing' : 'melee';
    }
  }
  s.phase = 'planning';
  s.activeUnitId = null;
  pushLog(s, {
    kind: 'phase',
    headline: `Round ${s.round} — Planning Phase`,
    detail: 'Set each Mech’s Timing Dial (Swift → Melee → Projectile → Firing → Movement → Tactical), then Lock & Reveal.',
  });
}

function advanceToDelayOrEnd(s: GameState): void {
  if (s.projectiles.length > 0) {
    s.phase = 'delay';
    s.activeUnitId = null;
    pushLog(s, {
      kind: 'phase',
      headline: `Round ${s.round} — Delay Phase`,
      detail: `${s.projectiles.length} Projectile/Mine unit(s) ready to detonate or activate.`,
    });
  } else {
    s.phase = 'end';
    s.activeUnitId = null;
    pushLog(s, {
      kind: 'phase',
      headline: `Round ${s.round} — End Phase`,
      detail: 'Resolve Integrity Loss, Token Decay, Control Zone VP scoring, and flip First Player.',
    });
  }
}

function beginNextMechActivation(s: GameState): void {
  while (s.activationQueue.length > 0) {
    const nextId = s.activationQueue.shift()!;
    const u = s.units.find((x) => x.id === nextId);
    if (!u || u.destroyed) continue;
    s.activeUnitId = u.id;
    s.activeTurnSide = u.side;
    u.choseStanceThisActivation = false;
    u.startedAction = false;
    u.usedActionIds = [];
    if (u.mech?.stance === 'shutdown') {
      u.maneuverTicks = 0;
      u.actionTicks = 0;
    } else {
      u.maneuverTicks = 1;
      u.actionTicks = 2;
    }
    pushLog(s, {
      kind: 'info',
      actorId: u.id,
      headline: `${u.callsign} Activates (${u.selectedTiming?.toUpperCase()})`,
      detail:
        u.mech?.stance === 'shutdown'
          ? 'Shutdown Stance — Reboot to restore +1 Link and 1 Action Tick.'
          : `Timing: ${u.selectedTiming?.toUpperCase()} (Init ${u.mech?.pilot.initiative[u.selectedTiming ?? 'firing']}). Choose Stance, then Maneuver & Actions.`,
    });
    return;
  }

  // Action Phase finished -> Automatic Phase
  s.activeUnitId = null;
  const drones = s.units.filter((u) => u.kind === 'drone' && !u.destroyed);
  if (drones.length === 0) {
    advanceToDelayOrEnd(s);
    return;
  }
  s.phase = 'automatic';
  const firstD = drones.filter((d) => d.side === s.firstPlayer);
  const secondD = drones.filter((d) => d.side !== s.firstPlayer);
  const q: string[] = [];
  for (let i = 0; i < Math.max(firstD.length, secondD.length); i++) {
    if (i < firstD.length) q.push(firstD[i].id);
    if (i < secondD.length) q.push(secondD[i].id);
  }
  s.activationQueue = q;
  s.activeUnitId = q[0] ?? null;

  pushLog(s, {
    kind: 'phase',
    headline: `Round ${s.round} — Automatic Phase`,
    detail: `${q.length} active Drone(s) ready for mandatory Automatic Target Logic (!).`,
  });
}

function resolveExplosionOnTarget(
  s: GameState,
  proj: BoardProjectile,
  targetUnit: BoardUnit
): void {
  const rollSeed = s.seed + s.rngCounter++ * 104729;
  const explosionAction: ActionCard = {
    id: `${proj.id}_detonate`,
    name: `${proj.name} Detonation`,
    type: 'Projectile',
    range: proj.range,
    yellowDice: proj.yellowDice,
    redDice: proj.redDice,
    description: proj.description,
  };

  if (targetUnit.kind === 'mech' && targetUnit.mech) {
    const dummyAttacker: CombatantMech = {
      id: proj.id,
      callsign: proj.name,
      faction: proj.faction,
      pilot: targetUnit.mech.pilot,
      stance: proj.card.stance,
      linkValue: 0,
      linkMax: 0,
      parts: {},
      fragileTokens: 0,
      immobilized: false,
      fireControlJammed: false,
      lowProfile: false,
      kcArmorCharged: false,
    };
    const res = resolveAttack({
      kind: 'explosion',
      attacker: dummyAttacker,
      defender: targetUnit.mech,
      sourceSlot: 'torso',
      action: explosionAction,
      seed: rollSeed,
    });
    targetUnit.mech = res.updatedDefender;
    s.lastCombat = res;
    s.lastCombatSeq = (s.lastCombatSeq ?? 0) + 1;
    if (res.damageResult.mechDestroyed || res.surplus?.damageResult.mechDestroyed) {
      targetUnit.destroyed = true;
      if (targetUnit.side !== proj.side) s.vp[proj.side] += 2;
    }
    pushLog(s, {
      kind: 'projectile',
      actorId: proj.id,
      targetId: targetUnit.id,
      fromPos: { ...proj.pos },
      toPos: { ...targetUnit.pos },
      weaponKind: 'explosion',
      penetrated: res.offsets.penetration,
      headline: `${proj.name} DETONATES on ${targetUnit.callsign}`,
      detail: res.offsets.penetration
        ? `EXPLOSION PENETRATION on ${res.damageResult.targetPartName}! ${res.damageResult.mechDestroyed ? 'MECH DESTROYED!' : res.damageResult.becameDestroyed ? 'Part DESTROYED (-1 Link).' : 'Part DAMAGED.'}`
        : `${targetUnit.callsign} withstood the blast.`,
    });
  } else if (targetUnit.kind === 'drone' && targetUnit.drone) {
    targetUnit.destroyed = true;
    if (targetUnit.side !== proj.side) s.vp[proj.side] += 1;
    pushLog(s, {
      kind: 'projectile',
      actorId: proj.id,
      targetId: targetUnit.id,
      fromPos: { ...proj.pos },
      toPos: { ...targetUnit.pos },
      weaponKind: 'explosion',
      penetrated: true,
      headline: `${proj.name} DETONATES on ${targetUnit.callsign}`,
      detail: `${targetUnit.callsign} destroyed by explosion (+1 VP)!`,
    });
  }
}

export type GameAction =
  | { type: 'ISSUE_COMMAND_MOVE'; mechId: string; droneId: string; dest: GridPos }
  | { type: 'ISSUE_COMMAND_PASS'; side: Side }
  | { type: 'SET_TIMING_DIAL'; unitId: string; timing: TimingType }
  | { type: 'LOCK_PLANNING_PHASE' }
  | { type: 'CHOOSE_STANCE'; unitId: string; stance: Stance }
  | { type: 'REBOOT_MECH'; unitId: string; newStance: Exclude<Stance, 'shutdown'> }
  | { type: 'MANEUVER_MOVE'; unitId: string; dest: GridPos; facing?: Facing }
  | { type: 'CHANGE_FACING'; unitId: string; facing: Facing }
  | { type: 'PERFORM_MOVE_ACTION'; unitId: string; slot: PartSlot; action: ActionCard; dest: GridPos; isFlying?: boolean }
  | { type: 'PERFORM_ATTACK_ACTION'; unitId: string; slot: PartSlot; action: ActionCard; targetId: string; parrySlot?: PartSlot | null; attackerFocus?: boolean; defenderFocus?: boolean }
  | { type: 'PERFORM_PROJECTILE_ACTION'; unitId: string; slot: PartSlot; action: ActionCard; projectileCard: ProjectileCard; landingPos: GridPos }
  | { type: 'PERFORM_EW_JAM'; unitId: string; targetId: string }
  | { type: 'PERFORM_STABILIZE'; unitId: string }
  | { type: 'END_ACTIVATION' }
  | { type: 'RUN_NEXT_AUTO_DRONE' }
  | { type: 'RESOLVE_DELAY_PHASE' }
  | { type: 'RESOLVE_END_PHASE' }
  | { type: 'GM_MOVE_UNIT'; unitId: string; dest: GridPos }
  | { type: 'GM_SET_STANCE'; unitId: string; stance: Stance }
  | { type: 'GM_SET_LINK'; unitId: string; linkValue: number }
  | { type: 'GM_CYCLE_PART'; unitId: string; slot: PartSlot }
  | { type: 'GM_ADD_VP'; side: Side; delta: number };

export function dispatchGameAction(prev: GameState, action: GameAction): GameState {
  const s = cloneState(prev);

  switch (action.type) {
    case 'ISSUE_COMMAND_MOVE': {
      if (s.phase !== 'command') return prev;
      const mech = s.units.find((u) => u.id === action.mechId && u.kind === 'mech' && !u.destroyed);
      const drone = s.units.find((u) => u.id === action.droneId && u.kind === 'drone' && !u.destroyed);
      if (!mech || !drone || mech.side !== s.activeTurnSide || drone.side !== s.activeTurnSide) return prev;
      if (mech.commandTokens <= 0 || drone.receivedCommandThisPhase) return prev;

      const refs = toUnitRefs(s.units);
      const moves = computeReachableMoves(
        refs.find((r) => r.id === drone.id)!,
        drone.drone?.move ?? 4,
        drone.isFlying,
        refs,
        s.terrain
      );
      if (!moves.has(gridKey(action.dest))) return prev;

      const fromPos = { ...drone.pos };
      mech.commandTokens -= 1;
      drone.receivedCommandThisPhase = true;
      drone.facing = facingBetween(drone.pos, action.dest);
      drone.pos = { ...action.dest };

      pushLog(s, {
        kind: 'drone',
        actorId: drone.id,
        fromPos,
        toPos: { ...action.dest },
        headline: `${mech.callsign} Commands ${drone.callsign}`,
        detail: `${drone.callsign} moves to (${action.dest.col + 1}, ${action.dest.row + 1}).`,
      });

      const other: Side = s.activeTurnSide === 'black' ? 'white' : 'black';
      if (!s.commandPassed[other]) {
        s.activeTurnSide = other;
      }
      s.activeUnitId =
        s.units.find((u) => u.side === s.activeTurnSide && u.kind === 'drone' && !u.destroyed && !u.receivedCommandThisPhase)?.id ??
        null;
      return s;
    }

    case 'ISSUE_COMMAND_PASS': {
      if (s.phase !== 'command') return prev;
      s.commandPassed[action.side] = true;
      const other: Side = action.side === 'black' ? 'white' : 'black';
      if (s.commandPassed.black && s.commandPassed.white) {
        enterPlanningPhase(s);
      } else {
        s.activeTurnSide = other;
        s.activeUnitId =
          s.units.find((u) => u.side === other && u.kind === 'drone' && !u.destroyed && !u.receivedCommandThisPhase)?.id ??
          null;
      }
      return s;
    }

    case 'SET_TIMING_DIAL': {
      if (s.phase !== 'planning') return prev;
      const u = s.units.find((x) => x.id === action.unitId && x.kind === 'mech' && !x.destroyed);
      if (!u) return prev;
      u.selectedTiming = action.timing;
      return s;
    }

    case 'LOCK_PLANNING_PHASE': {
      if (s.phase !== 'planning') return prev;
      s.phase = 'action';
      s.activationQueue = buildActionPhaseQueue(s.units, s.firstPlayer);
      pushLog(s, {
        kind: 'phase',
        headline: `Round ${s.round} — Action Phase Revealed`,
        detail: `Timing Dials flipped! Order: ${s.activationQueue
          .map((id) => {
            const u = s.units.find((x) => x.id === id)!;
            return `${u.callsign} (${u.selectedTiming?.slice(0, 3).toUpperCase()})`;
          })
          .join(' → ')}`,
      });
      beginNextMechActivation(s);
      return s;
    }

    case 'CHOOSE_STANCE': {
      if (s.phase !== 'action' || s.activeUnitId !== action.unitId) return prev;
      const u = s.units.find((x) => x.id === action.unitId);
      if (!u?.mech || u.mech.stance === 'shutdown' || action.stance === 'shutdown') return prev;
      u.mech.stance = action.stance;
      u.choseStanceThisActivation = true;
      pushLog(s, {
        kind: 'stance',
        actorId: u.id,
        headline: `${u.callsign} → ${action.stance.toUpperCase()} Stance`,
        detail:
          action.stance === 'offensive'
            ? 'Hollow Yellow/Red attack icons are now active.'
            : action.stance === 'defensive'
              ? 'Hollow White double-defense icons are now active.'
              : `Mobility active: Maneuver ×2 (${getMechManeuverRange(u)} Grids) & Blue Dodge dice enabled.`,
      });
      return s;
    }

    case 'REBOOT_MECH': {
      if (s.phase !== 'action' || s.activeUnitId !== action.unitId) return prev;
      const u = s.units.find((x) => x.id === action.unitId);
      if (!u?.mech || u.mech.stance !== 'shutdown') return prev;
      u.mech.stance = action.newStance;
      u.mech.linkValue = Math.min(u.mech.linkMax, u.mech.linkValue + 1);
      u.choseStanceThisActivation = true;
      u.maneuverTicks = 0;
      u.actionTicks = 1;
      pushLog(s, {
        kind: 'stance',
        actorId: u.id,
        headline: `${u.callsign} REBOOTS → ${action.newStance.toUpperCase()}`,
        detail: `Restored +1 Link (→ ${u.mech.linkValue}) and retains 1 Action Tick for a ${u.selectedTiming?.toUpperCase()} Short Action (Rule 4.1.1).`,
      });
      return s;
    }

    case 'MANEUVER_MOVE': {
      if (s.phase !== 'action' || s.activeUnitId !== action.unitId) return prev;
      const u = s.units.find((x) => x.id === action.unitId);
      if (!u?.mech || !u.choseStanceThisActivation || u.maneuverTicks < 1) return prev;
      const range = getMechManeuverRange(u);
      const refs = toUnitRefs(s.units);
      const moves = computeReachableMoves(refs.find((r) => r.id === u.id)!, range, false, refs, s.terrain);
      const moveInfo = moves.get(gridKey(action.dest));
      if (!moveInfo) return prev;

      const fromPos = { ...u.pos };
      u.facing = action.facing ?? facingBetween(u.pos, action.dest);
      u.pos = { ...action.dest };
      u.maneuverTicks = 0;

      let crushNote = '';
      if (moveInfo.triggersCrushTerrainId) {
        const t = s.terrain.find((x) => x.id === moveInfo.triggersCrushTerrainId);
        if (t) {
          t.destroyed = true;
          crushNote = ` Crushed ${t.displayName}!`;
        }
      }
      if (moveInfo.triggersCrushUnitId) {
        const crushed = s.units.find((x) => x.id === moveInfo.triggersCrushUnitId);
        if (crushed) {
          crushed.pos = { ...fromPos };
          crushNote += ` Crushed & displaced ${crushed.callsign}!`;
        }
      }

      pushLog(s, {
        kind: 'move',
        actorId: u.id,
        fromPos,
        toPos: { ...action.dest },
        headline: `${u.callsign} Maneuvers`,
        detail: `Moved to (${action.dest.col + 1}, ${action.dest.row + 1}) facing ${u.facing}.${crushNote}`,
      });
      return s;
    }

    case 'CHANGE_FACING': {
      if (s.phase !== 'action' || s.activeUnitId !== action.unitId) return prev;
      const u = s.units.find((x) => x.id === action.unitId);
      if (!u?.mech || !u.choseStanceThisActivation || u.maneuverTicks < 1 || u.mech.immobilized) return prev;
      u.facing = action.facing;
      u.maneuverTicks = 0;
      pushLog(s, {
        kind: 'move',
        actorId: u.id,
        headline: `${u.callsign} Pivots → ${action.facing}`,
        detail: 'Used Maneuver Tick to adjust facing in place (Rule 4.3.1).',
      });
      return s;
    }

    case 'PERFORM_MOVE_ACTION': {
      if (s.phase !== 'action' || s.activeUnitId !== action.unitId) return prev;
      const u = s.units.find((x) => x.id === action.unitId);
      if (!u?.mech) return prev;
      const check = canMechPerformActionNow(u, action.action, s);
      if (!check.legal) return prev;
      const allowBreakAway = action.action.id !== 'common_basic_move';
      const refs = toUnitRefs(s.units);
      const moves = computeReachableMoves(
        refs.find((r) => r.id === u.id)!,
        action.action.range ?? 1,
        Boolean(action.isFlying),
        refs,
        s.terrain,
        allowBreakAway
      );
      const moveInfo = moves.get(gridKey(action.dest));
      if (!moveInfo) return prev;

      const cost = getActionTickCost(action.action.speed);
      const fromPos = { ...u.pos };
      u.maneuverTicks = 0;
      u.actionTicks -= cost.action;
      u.startedAction = true;
      u.usedActionIds.push(action.action.id);
      u.facing = facingBetween(u.pos, action.dest);
      u.pos = { ...action.dest };

      if (moveInfo.triggersCrushTerrainId) {
        const t = s.terrain.find((x) => x.id === moveInfo.triggersCrushTerrainId);
        if (t) t.destroyed = true;
      }

      pushLog(s, {
        kind: 'move',
        actorId: u.id,
        fromPos,
        toPos: { ...action.dest },
        headline: `${u.callsign} — ${action.action.name}`,
        detail: `Moved to (${action.dest.col + 1}, ${action.dest.row + 1}) facing ${u.facing}.`,
      });
      return s;
    }

    case 'PERFORM_PROJECTILE_ACTION': {
      if (s.phase !== 'action' || s.activeUnitId !== action.unitId) return prev;
      const u = s.units.find((x) => x.id === action.unitId);
      if (!u?.mech) return prev;
      const check = canMechPerformActionNow(u, action.action, s);
      if (!check.legal) return prev;
      const dist = manhattanRange(u.pos, action.landingPos);
      if (dist > (action.action.range ?? 6)) return prev;

      const cost = getActionTickCost(action.action.speed);
      u.maneuverTicks = 0;
      u.actionTicks -= cost.action;
      u.startedAction = true;
      u.usedActionIds.push(action.action.id);
      if (action.action.ammo && action.action.ammo > 0) {
        u.ammoRemaining[action.action.id] = Math.max(0, (u.ammoRemaining[action.action.id] ?? 1) - 1);
      }

      const isDeploy = /\bDeploy\b/i.test(action.action.description || '');
      const isMine = /Mine/i.test(action.projectileCard.name);
      const isImmediate = /Grenade/i.test(action.projectileCard.name);

      // Rulebook 4.9 Interception: Enemy AMS within Range 3 of Launch OR Landing Grid intercepts Launched projectiles!
      if (!isDeploy) {
        const interceptors = s.units.filter(
          (e) =>
            !e.destroyed &&
            e.side !== u.side &&
            e.interceptTokens > 0 &&
            (manhattanRange(e.pos, u.pos) <= 3 || manhattanRange(e.pos, action.landingPos) <= 3)
        );
        for (const ic of interceptors) {
          ic.interceptTokens -= 1;
          // AMS-190 rolls 3 Yellow vs Projectile Dodge -> ~65% shootdown on Missile
          const interceptRoll = (s.seed + s.rngCounter++ * 7919) % 10;
          if (interceptRoll < 6) {
            pushLog(s, {
              kind: 'projectile',
              actorId: ic.id,
              fromPos: { ...ic.pos },
              toPos: { ...action.landingPos },
              weaponKind: 'rifle',
              headline: `${ic.callsign} INTERCEPTS ${action.projectileCard.name}!`,
              detail: `Active Defense System spent 1 Interception Token (${ic.interceptTokens} left) and shot down the incoming projectile (Rule 4.9).`,
            });
            return s;
          }
          pushLog(s, {
            kind: 'projectile',
            actorId: ic.id,
            headline: `${ic.callsign} Interception Missed`,
            detail: `Spent 1 Interception Token (${ic.interceptTokens} left); ${action.projectileCard.name} evaded!`,
          });
        }
      }

      const pAct = action.projectileCard.actions[0];
      const proj: BoardProjectile = {
        id: `proj_${s.nextEntitySeq++}`,
        cardId: action.projectileCard.id,
        name: action.projectileCard.name,
        side: u.side,
        faction: u.faction,
        pos: { ...action.landingPos },
        isAerial: !isMine,
        isMine,
        range: pAct?.range ?? 2,
        yellowDice: pAct?.yellowDice || 2,
        redDice: pAct?.redDice || 2,
        description: pAct?.description || '',
        card: action.projectileCard,
      };

      pushLog(s, {
        kind: 'projectile',
        actorId: u.id,
        fromPos: { ...u.pos },
        toPos: { ...action.landingPos },
        weaponKind: 'missile',
        headline: `${u.callsign} ${isDeploy ? 'Deploys' : 'Launches'} ${proj.name}`,
        detail: `Landing point (${action.landingPos.col + 1}, ${action.landingPos.row + 1})${isImmediate ? ' — Immediate Detonation!' : ' — arms for Delay Phase.'}`,
      });

      if (isImmediate) {
        const hitUnits = s.units.filter(
          (t) => !t.destroyed && manhattanRange(t.pos, action.landingPos) <= 1
        );
        for (const t of hitUnits) {
          resolveExplosionOnTarget(s, proj, t);
        }
      } else {
        s.projectiles.push(proj);
      }

      return s;
    }

    case 'PERFORM_EW_JAM': {
      if (s.phase !== 'action' || s.activeUnitId !== action.unitId) return prev;
      const u = s.units.find((x) => x.id === action.unitId);
      const target = s.units.find((x) => x.id === action.targetId && !x.destroyed && x.side !== u?.side);
      if (!u?.mech || !target?.mech || !u.choseStanceThisActivation || u.actionTicks < 1) return prev;
      if (!u.startedAction && u.selectedTiming !== 'tactical') return prev;
      if (u.usedActionIds.includes('ew_jam')) return prev;

      u.maneuverTicks = 0;
      u.actionTicks -= 1;
      u.startedAction = true;
      u.usedActionIds.push('ew_jam');

      const ew = resolveEWCounterRoll({
        initiator: u.mech,
        responder: target.mech,
        seed: s.seed + s.rngCounter++ * 104729,
      });

      if (ew.initiatorSucceeded) {
        target.mech.fireControlJammed = true;
      }

      pushLog(s, {
        kind: 'ew',
        actorId: u.id,
        targetId: target.id,
        fromPos: { ...u.pos },
        toPos: { ...target.pos },
        weaponKind: 'ew',
        penetrated: ew.initiatorSucceeded,
        headline: `${u.callsign} Electronic Jam → ${target.callsign}`,
        detail: ew.initiatorSucceeded
          ? `EW SUCCESS! ${ew.reason} ${target.callsign} receives Fire Control Interference.`
          : `EW RESISTED! ${ew.reason}`,
      });
      return s;
    }

    case 'PERFORM_ATTACK_ACTION': {
      if (s.phase !== 'action' || s.activeUnitId !== action.unitId) return prev;
      const atkUnit = s.units.find((x) => x.id === action.unitId);
      const defUnit = s.units.find((x) => x.id === action.targetId && !x.destroyed);
      if (!atkUnit?.mech || !defUnit) return prev;

      const check = canMechPerformActionNow(atkUnit, action.action, s);
      if (!check.legal) return prev;

      const legalTargets = getLegalAttackTargets(atkUnit, action.action, s);
      const targetInfo = legalTargets.find((t) => t.targetId === defUnit.id);
      if (!targetInfo) return prev;

      const cost = getActionTickCost(action.action.speed);
      atkUnit.maneuverTicks = 0;
      atkUnit.actionTicks -= cost.action;
      atkUnit.startedAction = true;
      atkUnit.usedActionIds.push(action.action.id);
      if (action.action.ammo && action.action.ammo > 0) {
        atkUnit.ammoRemaining[action.action.id] = Math.max(0, (atkUnit.ammoRemaining[action.action.id] ?? 1) - 1);
      }

      const isMelee = action.action.type.toLowerCase() === 'melee';
      const wKind = classifyWeaponKind(action.action);
      const rollSeed = s.seed + s.rngCounter++ * 104729;

      if (defUnit.kind === 'mech' && defUnit.mech) {
        const res = resolveAttack({
          kind: isMelee ? 'melee' : 'firing',
          attacker: atkUnit.mech,
          defender: defUnit.mech,
          sourceSlot: action.slot,
          action: action.action,
          terrainProtection: targetInfo.terrainProtection,
          unitProtection: targetInfo.unitProtection,
          backAttack: targetInfo.backAttack,
          defenderParrySlot: action.parrySlot ?? null,
          attackerFocusIndices: action.attackerFocus ? 'auto' : undefined,
          defenderFocusIndices: action.defenderFocus ? 'auto' : undefined,
          seed: rollSeed,
        });

        atkUnit.mech = res.updatedAttacker;
        defUnit.mech = res.updatedDefender;
        s.lastCombat = res;
        s.lastCombatSeq = (s.lastCombatSeq ?? 0) + 1;

        if (res.damageResult.mechDestroyed || res.surplus?.damageResult.mechDestroyed) {
          defUnit.destroyed = true;
          s.vp[atkUnit.side] += 2;
        }

        pushLog(s, {
          kind: 'attack',
          actorId: atkUnit.id,
          targetId: defUnit.id,
          fromPos: { ...atkUnit.pos },
          toPos: { ...defUnit.pos },
          weaponKind: wKind,
          penetrated: res.offsets.penetration,
          headline: `${atkUnit.callsign} → ${action.action.name} vs ${defUnit.callsign}`,
          detail: res.offsets.penetration
            ? `PENETRATION on ${res.damageResult.targetPartName}! ${res.damageResult.mechDestroyed ? 'MECH DESTROYED (+2 VP)!' : res.damageResult.becameDestroyed ? 'Part DESTROYED (-1 Link).' : 'Part DAMAGED.'}`
            : res.offsets.hit
              ? `HIT on ${res.damageResult.targetPartName}, Armor held (No Penetration).`
              : `EVADED by ${defUnit.callsign}.`,
        });
      } else if (defUnit.kind === 'drone' && defUnit.drone) {
        const droneAsMech: CombatantMech = {
          id: defUnit.id,
          callsign: defUnit.callsign,
          faction: defUnit.faction,
          pilot: atkUnit.mech.pilot,
          stance: defUnit.drone.stance,
          linkValue: 0,
          linkMax: 0,
          parts: {
            torso: {
              slot: 'torso',
              card: {
                id: defUnit.drone.id,
                name: defUnit.drone.name,
                category: 'mech_part',
                faction: defUnit.faction,
                boxes: {},
                score: defUnit.drone.score,
                slot: 'torso',
                armor: defUnit.drone.armor,
                structure: defUnit.drone.structure,
                parry: defUnit.drone.parry,
                dodge: defUnit.drone.dodge,
                electronic: defUnit.drone.electronic,
                maneuver: defUnit.drone.move,
                tags: [],
                isDiscard: false,
                discardCardId: null,
                projectiles: [],
                keywords: [],
                actions: [],
              },
              damaged: Boolean(defUnit.droneDamaged),
              destroyed: false,
              repaired: false,
              discarded: false,
            },
          },
          fragileTokens: 0,
          immobilized: false,
          fireControlJammed: false,
          lowProfile: false,
          kcArmorCharged: false,
        };

        const res = resolveAttack({
          kind: isMelee ? 'melee' : 'firing',
          attacker: atkUnit.mech,
          defender: droneAsMech,
          sourceSlot: action.slot,
          action: action.action,
          terrainProtection: targetInfo.terrainProtection,
          unitProtection: targetInfo.unitProtection,
          backAttack: targetInfo.backAttack,
          attackerDesignatedSlot: 'torso',
          attackerFocusIndices: action.attackerFocus ? 'auto' : undefined,
          seed: rollSeed,
        });

        atkUnit.mech = res.updatedAttacker;
        s.lastCombat = res;
        s.lastCombatSeq = (s.lastCombatSeq ?? 0) + 1;
        if (res.damageResult.becameDestroyed) {
          defUnit.destroyed = true;
          s.vp[atkUnit.side] += 1;
        } else if (res.damageResult.becameDamaged) {
          defUnit.droneDamaged = true;
        }

        pushLog(s, {
          kind: 'attack',
          actorId: atkUnit.id,
          targetId: defUnit.id,
          fromPos: { ...atkUnit.pos },
          toPos: { ...defUnit.pos },
          weaponKind: wKind,
          penetrated: res.offsets.penetration,
          headline: `${atkUnit.callsign} fires ${action.action.name} at ${defUnit.callsign}`,
          detail: res.damageResult.becameDestroyed
            ? `${defUnit.callsign} DESTROYED (+1 VP)!`
            : res.damageResult.becameDamaged
              ? `${defUnit.callsign} DAMAGED (uses Structure ${defUnit.drone.structure}W).`
              : `${defUnit.callsign} survived the attack.`,
        });
      }

      return s;
    }

    case 'PERFORM_STABILIZE': {
      if (s.phase !== 'action' || s.activeUnitId !== action.unitId) return prev;
      const u = s.units.find((x) => x.id === action.unitId);
      if (!u?.mech || !u.choseStanceThisActivation || u.actionTicks < 1) return prev;
      if (!u.startedAction && u.selectedTiming !== 'tactical') return prev;
      u.maneuverTicks = 0;
      u.actionTicks -= 1;
      u.startedAction = true;
      u.usedActionIds.push('common_stabilize_system');

      let removed = 'no status token';
      if (u.mech.fireControlJammed) {
        u.mech.fireControlJammed = false;
        removed = 'Fire Control Interference';
      } else if (u.mech.immobilized) {
        u.mech.immobilized = false;
        removed = 'Immobilized';
      } else if (u.mech.fragileTokens > 0) {
        u.mech.fragileTokens -= 1;
        removed = '1 Fragile Token';
      }
      u.mech.linkValue = Math.min(u.mech.linkMax, u.mech.linkValue + 1);
      pushLog(s, {
        kind: 'info',
        actorId: u.id,
        headline: `${u.callsign} Stabilizes System`,
        detail: `Cleared ${removed} and restored +1 Link (→ ${u.mech.linkValue}).`,
      });
      return s;
    }

    case 'END_ACTIVATION': {
      if (s.phase !== 'action') return prev;
      const cur = s.units.find((u) => u.id === s.activeUnitId);
      if (cur) cur.hasActivatedThisRound = true;
      beginNextMechActivation(s);
      return s;
    }

    case 'RUN_NEXT_AUTO_DRONE': {
      if (s.phase !== 'automatic') return prev;
      if (s.activationQueue.length === 0) {
        advanceToDelayOrEnd(s);
        return s;
      }

      const droneId = s.activationQueue.shift()!;
      const droneUnit = s.units.find((u) => u.id === droneId);
      s.activeUnitId = s.activationQueue[0] ?? null;

      if (!droneUnit || droneUnit.destroyed || !droneUnit.drone) {
        if (s.activationQueue.length === 0) advanceToDelayOrEnd(s);
        return s;
      }

      const autoAct = droneUnit.drone.actions.find(
        (a) => (a.yellowDice > 0 || a.redDice > 0) && (a.type.toLowerCase() === 'firing' || a.type.toLowerCase() === 'melee')
      );
      if (!autoAct) {
        pushLog(s, {
          kind: 'drone',
          actorId: droneUnit.id,
          headline: `${droneUnit.callsign} Automatic Recon`,
          detail: 'Support/Scout drone holds station (no offensive Automatic weapon).',
        });
        if (s.activationQueue.length === 0) advanceToDelayOrEnd(s);
        return s;
      }

      const refs = toUnitRefs(s.units);
      const enemies = s.units
        .filter((e) => !e.destroyed && e.side !== droneUnit.side)
        .map((e) => ({
          unit: e,
          dist: manhattanRange(droneUnit.pos, e.pos),
          traced: Boolean(e.targetTracerColor),
          los: checkLineOfSight(droneUnit.pos, e.pos, s.terrain, refs, droneUnit.id, e.id, droneUnit.isAerial, e.isAerial),
        }))
        .filter((x) => {
          const inR = autoAct.range === 0 || autoAct.range === null ? isAdjacent(droneUnit.pos, x.unit.pos) : x.dist <= autoAct.range;
          return inR && x.los.hasLos;
        })
        .sort((a, b) => (a.traced !== b.traced ? (a.traced ? -1 : 1) : a.dist - b.dist));

      if (enemies.length === 0) {
        pushLog(s, {
          kind: 'drone',
          actorId: droneUnit.id,
          headline: `${droneUnit.callsign} — No Valid Target`,
          detail: `No enemy unit in Range (${autoAct.range}) & Line of Sight for ${autoAct.name}.`,
        });
        if (s.activationQueue.length === 0) advanceToDelayOrEnd(s);
        return s;
      }

      const target = enemies[0];
      droneUnit.facing = facingBetween(droneUnit.pos, target.unit.pos);

      if (target.unit.kind === 'mech' && target.unit.mech) {
        const droneAttacker: CombatantMech = {
          id: droneUnit.id,
          callsign: droneUnit.callsign,
          faction: droneUnit.faction,
          pilot: target.unit.mech.pilot,
          stance: target.traced ? 'offensive' : droneUnit.drone.stance,
          linkValue: 0,
          linkMax: 0,
          parts: {},
          fragileTokens: 0,
          immobilized: false,
          fireControlJammed: false,
          lowProfile: false,
          kcArmorCharged: false,
        };
        const res = resolveAttack({
          kind: autoAct.type.toLowerCase() === 'melee' ? 'melee' : 'firing',
          attacker: droneAttacker,
          defender: target.unit.mech,
          sourceSlot: 'torso',
          action: autoAct,
          terrainProtection: target.los.terrainProtection,
          unitProtection: target.los.unitProtection,
          backAttack: isInRearArc(target.unit.pos, target.unit.facing, droneUnit.pos),
          seed: s.seed + s.rngCounter++ * 104729,
        });
        target.unit.mech = res.updatedDefender;
        s.lastCombat = res;
        s.lastCombatSeq = (s.lastCombatSeq ?? 0) + 1;
        if (res.damageResult.mechDestroyed) {
          target.unit.destroyed = true;
          s.vp[droneUnit.side] += 2;
        }
        pushLog(s, {
          kind: 'drone',
          actorId: droneUnit.id,
          targetId: target.unit.id,
          fromPos: { ...droneUnit.pos },
          toPos: { ...target.unit.pos },
          weaponKind: 'rifle',
          penetrated: res.offsets.penetration,
          headline: `[AUTO] ${droneUnit.callsign} fires ${autoAct.name} → ${target.unit.callsign}`,
          detail: `Target Logic picked nearest valid target (Dist ${target.dist}). ${
            res.offsets.penetration
              ? `PENETRATION on ${res.damageResult.targetPartName}!`
              : 'Armor held / evaded.'
          }`,
        });
      }

      if (s.activationQueue.length === 0) {
        advanceToDelayOrEnd(s);
      }
      return s;
    }

    case 'RESOLVE_DELAY_PHASE': {
      if (s.phase !== 'delay') return prev;
      const remaining: BoardProjectile[] = [];
      for (const proj of s.projectiles) {
        const enemiesInRange = s.units
          .filter((u) => !u.destroyed && u.side !== proj.side && manhattanRange(u.pos, proj.pos) <= Math.max(2, proj.range))
          .sort((a, b) => manhattanRange(a.pos, proj.pos) - manhattanRange(b.pos, proj.pos));

        if (enemiesInRange.length > 0) {
          resolveExplosionOnTarget(s, proj, enemiesInRange[0]);
        } else if (proj.isMine) {
          remaining.push(proj); // Mines persist until triggered
        } else {
          pushLog(s, {
            kind: 'projectile',
            actorId: proj.id,
            headline: `${proj.name} Self-Destructs`,
            detail: 'No valid enemy target within detonation range in Delay Phase (Rule 4.7.5).',
          });
        }
      }
      s.projectiles = remaining;
      s.phase = 'end';
      s.activeUnitId = null;
      pushLog(s, {
        kind: 'phase',
        headline: `Round ${s.round} — End Phase`,
        detail: 'Resolve Integrity Loss, Token Decay, Control Zone VP scoring, and flip First Player.',
      });
      return s;
    }

    case 'RESOLVE_END_PHASE': {
      if (s.phase !== 'end' && s.phase !== 'automatic' && s.phase !== 'delay') return prev;
      for (const u of s.units) {
        if (u.kind === 'mech' && !u.destroyed && u.mech) {
          if (getMechRemainingPartCount(u.mech) <= 2) {
            u.destroyed = true;
            const opp: Side = u.side === 'black' ? 'white' : 'black';
            s.vp[opp] += 2;
            pushLog(s, {
              kind: 'damage',
              actorId: u.id,
              headline: `${u.callsign} Removed — Integrity Loss`,
              detail: 'Had ≤ 2 remaining Parts at End Phase (Rule 3.7.1).',
            });
          }
        }
      }

      for (const u of s.units) {
        u.commandTokens = 0;
        u.receivedCommandThisPhase = false;
        u.hasActivatedThisRound = false;
        u.selectedTiming = null;
        if (u.targetTracerColor === 'red') u.targetTracerColor = null;
        else if (u.targetTracerColor === 'yellow') u.targetTracerColor = 'red';
        if (u.highlightColor === 'red') u.highlightColor = null;
        else if (u.highlightColor === 'yellow') u.highlightColor = 'red';
      }

      const scoredNotes: string[] = [];
      for (const z of s.controlZones) {
        const inside = s.units.filter(
          (u) =>
            !u.destroyed &&
            (u.kind === 'drone' || u.mech?.stance !== 'shutdown') &&
            z.cells.some((c) => c.col === u.pos.col && c.row === u.pos.row)
        );
        const hasBlack = inside.some((u) => u.side === 'black');
        const hasWhite = inside.some((u) => u.side === 'white');
        if (hasBlack && !hasWhite) z.controller = 'black';
        else if (hasWhite && !hasBlack) z.controller = 'white';

        if (s.round >= 2 && z.controller) {
          s.vp[z.controller] += 2;
          scoredNotes.push(`${z.name}: +2 VP (${z.controller.toUpperCase()})`);
        }
      }

      if (scoredNotes.length > 0) {
        pushLog(s, {
          kind: 'score',
          headline: `Round ${s.round} Objective Scoring`,
          detail: scoredNotes.join(' • '),
        });
      }

      const blackAlive = s.units.some((u) => u.side === 'black' && !u.destroyed);
      const whiteAlive = s.units.some((u) => u.side === 'white' && !u.destroyed);

      if (s.round >= s.maxRounds || !blackAlive || !whiteAlive) {
        s.phase = 'gameover';
        if (s.vp.black > s.vp.white) s.winner = 'black';
        else if (s.vp.white > s.vp.black) s.winner = 'white';
        else {
          const countRem = (side: Side) =>
            s.units
              .filter((u) => u.side === side && !u.destroyed)
              .reduce((acc, u) => acc + (u.kind === 'mech' && u.mech ? getMechRemainingPartCount(u.mech) : 1), 0);
          const bRem = countRem('black');
          const wRem = countRem('white');
          s.winner = bRem > wRem ? 'black' : wRem > bRem ? 'white' : 'draw';
        }
        pushLog(s, {
          kind: 'phase',
          headline: `MATCH COMPLETE — ${s.winner === 'draw' ? 'DRAW' : `${s.winner.toUpperCase()} WINS!`}`,
          detail: `Final Score — Black (RDL): ${s.vp.black} VP | White (UN): ${s.vp.white} VP.`,
        });
        return s;
      }

      s.round += 1;
      s.firstPlayer = s.firstPlayer === 'black' ? 'white' : 'black';
      s.activeTurnSide = s.firstPlayer;
      s.phase = 'command';
      s.commandPassed = { black: false, white: false };
      for (const u of s.units) {
        if (u.kind === 'mech' && !u.destroyed) u.commandTokens = 1;
      }
      s.activeUnitId =
        s.units.find((u) => u.side === s.firstPlayer && u.kind === 'drone' && !u.destroyed)?.id ?? null;

      pushLog(s, {
        kind: 'phase',
        headline: `Round ${s.round} — Command Phase`,
        detail: `First Player Token flipped → ${s.firstPlayer.toUpperCase()} acts first.`,
      });
      return s;
    }

    case 'GM_MOVE_UNIT': {
      const u = s.units.find((x) => x.id === action.unitId);
      if (!u) return prev;
      u.pos = { ...action.dest };
      pushLog(s, {
        kind: 'gm',
        actorId: u.id,
        headline: `[GM] Moved ${u.callsign}`,
        detail: `Relocated to (${action.dest.col + 1}, ${action.dest.row + 1}).`,
      });
      return s;
    }
    case 'GM_SET_STANCE': {
      const u = s.units.find((x) => x.id === action.unitId);
      if (!u?.mech) return prev;
      u.mech.stance = action.stance;
      pushLog(s, {
        kind: 'gm',
        actorId: u.id,
        headline: `[GM] ${u.callsign} Stance → ${action.stance.toUpperCase()}`,
        detail: 'Manual stance override applied.',
      });
      return s;
    }
    case 'GM_SET_LINK': {
      const u = s.units.find((x) => x.id === action.unitId);
      if (!u?.mech) return prev;
      u.mech.linkValue = Math.max(0, Math.min(u.mech.linkMax, action.linkValue));
      if (u.mech.linkValue === 0) u.mech.stance = 'shutdown';
      pushLog(s, {
        kind: 'gm',
        actorId: u.id,
        headline: `[GM] ${u.callsign} Link → ${u.mech.linkValue}`,
        detail: 'Manual Link Value adjustment.',
      });
      return s;
    }
    case 'GM_CYCLE_PART': {
      const u = s.units.find((x) => x.id === action.unitId);
      const st = u?.mech?.parts[action.slot];
      if (!u?.mech || !st) return prev;
      if (!st.damaged && !st.destroyed) {
        if (st.card.structure > 0) st.damaged = true;
        else st.destroyed = true;
      } else if (st.damaged && !st.destroyed) {
        st.damaged = false;
        st.destroyed = true;
      } else {
        st.damaged = false;
        st.destroyed = false;
      }
      u.destroyed = Boolean(u.mech.parts.torso?.destroyed);
      pushLog(s, {
        kind: 'gm',
        actorId: u.id,
        headline: `[GM] ${u.callsign} ${action.slot.toUpperCase()}`,
        detail: `Status set to ${st.destroyed ? 'DESTROYED' : st.damaged ? 'DAMAGED' : 'INTACT'}.`,
      });
      return s;
    }
    case 'GM_ADD_VP': {
      s.vp[action.side] = Math.max(0, s.vp[action.side] + action.delta);
      pushLog(s, {
        kind: 'gm',
        headline: `[GM] ${action.side.toUpperCase()} VP ${action.delta >= 0 ? '+' : ''}${action.delta}`,
        detail: `Score is now Black ${s.vp.black} – White ${s.vp.white}.`,
      });
      return s;
    }
  }
}

export function saveMatchEnvelope(
  state: GameState,
  history: GameState[]
): { ok: boolean; error?: string } {
  try {
    if (state.phase === 'gameover') {
      localStorage.removeItem(SAVE_STORAGE_KEY);
      return { ok: true };
    }
    const envelope: SavedMatchEnvelope = {
      version: SAVE_SCHEMA_VERSION,
      savedAt: new Date().toISOString(),
      state,
      history: history.slice(-25),
    };
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(envelope));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Browser refused storage' };
  }
}

export function loadMatchEnvelope(): {
  envelope: SavedMatchEnvelope | null;
  error?: string;
} {
  try {
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return { envelope: null };
    const parsed = JSON.parse(raw) as SavedMatchEnvelope;
    if (!parsed || parsed.version !== SAVE_SCHEMA_VERSION || !parsed.state || !Array.isArray(parsed.state.units)) {
      return { envelope: null, error: 'Saved match is from an older schema version. Discard to start a fresh match.' };
    }
    return { envelope: parsed };
  } catch {
    return { envelope: null, error: 'Saved match data is corrupted and could not be parsed.' };
  }
}

export function clearSavedMatch(): void {
  try {
    localStorage.removeItem(SAVE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function cloneUnitMech(u: BoardUnit): CombatantMech | null {
  return u.mech ? cloneMech(u.mech) : null;
}
