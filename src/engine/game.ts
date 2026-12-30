import {
  ALL_PART_SLOTS,
  buildMechFromBlueprint,
  cloneMech,
  getDroneById,
  getMechAttackActions,
  getMechRemainingPartCount,
  STARTER_SQUADS,
} from './catalog';
import { resolveAttack } from './combat';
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
  Stance,
  TimingType,
} from './types';

export type Side = 'black' | 'white';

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
  // Mech runtime
  mech?: CombatantMech;
  // Drone runtime
  drone?: DroneCard;
  droneDamaged?: boolean;
  // Round state
  commandTokens: number;
  receivedCommandThisPhase: boolean;
  selectedTiming: TimingType | null;
  hasActivatedThisRound: boolean;
  choseStanceThisActivation: boolean;
  maneuverTicks: number;
  actionTicks: number;
  startedAction: boolean;
  usedActionIds: string[];
  // Status tokens (Yellow = 2 rounds, Red = 1 round, Green = indefinite)
  targetTracerColor?: 'yellow' | 'red' | null;
  highlightColor?: 'yellow' | 'red' | null;
}

export interface ControlZoneState {
  id: string;
  name: string;
  /** 2×2 Large Grid footprint for the zone */
  cells: GridPos[];
  controller: Side | null;
}

export interface GameLogEntry {
  seq: number;
  round: number;
  phase: GamePhase;
  kind: 'phase' | 'move' | 'stance' | 'attack' | 'damage' | 'drone' | 'score' | 'gm' | 'info';
  headline: string;
  detail: string;
  actorId?: string;
  targetId?: string;
  fromPos?: GridPos;
  toPos?: GridPos;
}

export interface GameState {
  version: number;
  scenarioId: 'alley' | 'crossroads';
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
  terrain: TerrainPiece[];
  controlZones: ControlZoneState[];
  log: GameLogEntry[];
  nextLogSeq: number;
  rngCounter: number;
  seed: number;
  lastCombat: AttackResolution | null;
}

export const SAVE_STORAGE_KEY = 'eop-save';
export const SAVE_SCHEMA_VERSION = 1;

export interface SavedMatchEnvelope {
  version: number;
  savedAt: string;
  state: GameState;
  history: GameState[];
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

/** Standard CONTROL - Frontal Assault zones: Bravo (top-mid), Echo (center), Hotel (bottom-mid) — 2 VP/round from Round 2 (Rulebook p087). */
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
  for (let d = 1; d <= 4; d++) {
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

/** Creates a fresh playable RDL Core (Black, North edge) vs UN Core (White, South edge) skirmish match. */
export function createStarterMatch(
  scenarioId: 'alley' | 'crossroads' = 'alley',
  seed = 2026
): GameState {
  const terrain = cloneTerrainLayout(scenarioId);
  const usedSpots = new Set<string>();
  const rdlSquad = STARTER_SQUADS.find((s) => s.faction === 'RDL')!;
  const unSquad = STARTER_SQUADS.find((s) => s.faction === 'UN')!;

  const rdlPreferred: GridPos[] = [
    { col: 3, row: 1 },
    { col: 5, row: 1 },
    { col: 8, row: 1 },
    { col: 4, row: 2 },
    { col: 7, row: 2 },
  ];
  const unPreferred: GridPos[] = [
    { col: 3, row: 10 },
    { col: 6, row: 10 },
    { col: 8, row: 10 },
    { col: 4, row: 9 },
    { col: 7, row: 9 },
  ];

  const units: BoardUnit[] = [];

  // RDL Mechs (Black side, North edge facing South)
  rdlSquad.mechs.forEach((bp, i) => {
    const mech = buildMechFromBlueprint(bp, 'RDL');
    units.push({
      id: bp.id,
      callsign: bp.callsign,
      kind: 'mech',
      side: 'black',
      faction: 'RDL',
      pos: findSafeDeploySpot(rdlPreferred[i], terrain, usedSpots),
      facing: 'S',
      size: 'large',
      isFlying: false,
      isAerial: false,
      destroyed: false,
      mech,
      commandTokens: 1, // Generated at start of Round 1 Command Phase (Rule 3.2.1)
      receivedCommandThisPhase: false,
      selectedTiming: null,
      hasActivatedThisRound: false,
      choseStanceThisActivation: false,
      maneuverTicks: 0,
      actionTicks: 0,
      startedAction: false,
      usedActionIds: [],
    });
  });

  // RDL Drones
  rdlSquad.drones.forEach((d, i) => {
    const card = getDroneById(d.cardId)!;
    units.push({
      id: d.id,
      callsign: d.callsign,
      kind: 'drone',
      side: 'black',
      faction: 'RDL',
      pos: findSafeDeploySpot(rdlPreferred[3 + i], terrain, usedSpots),
      facing: 'S',
      size: (card.size as 'small' | 'medium' | 'large') || 'medium',
      isFlying: false,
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
    });
  });

  // UN Mechs (White side, South edge facing North)
  unSquad.mechs.forEach((bp, i) => {
    const mech = buildMechFromBlueprint(bp, 'UN');
    units.push({
      id: bp.id,
      callsign: bp.callsign,
      kind: 'mech',
      side: 'white',
      faction: 'UN',
      pos: findSafeDeploySpot(unPreferred[i], terrain, usedSpots),
      facing: 'N',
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
    });
  });

  // UN Drones (Raven is Flying!)
  unSquad.drones.forEach((d, i) => {
    const card = getDroneById(d.cardId)!;
    const isRaven = card.name.toLowerCase().includes('raven');
    units.push({
      id: d.id,
      callsign: d.callsign,
      kind: 'drone',
      side: 'white',
      faction: 'UN',
      pos: findSafeDeploySpot(unPreferred[3 + i], terrain, usedSpots),
      facing: 'N',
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
    });
  });

  return {
    version: SAVE_SCHEMA_VERSION,
    scenarioId,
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
    terrain,
    controlZones: createFrontalAssaultZones(),
    log: [
      {
        seq: 1,
        round: 1,
        phase: 'command',
        kind: 'phase',
        headline: 'Round 1 — Command Phase',
        detail: `Mission: CONTROL (Frontal Assault) on ${scenarioId.toUpperCase()}. Black (RDL) is First Player. Issue Commands to Drones or Pass to enter Planning.`,
      },
    ],
    nextLogSeq: 2,
    rngCounter: 1,
    seed,
    lastCombat: null,
  };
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

/**
 * Rulebook 3.4.1 Action Phase Activation Sort:
 * 1) Fixed Timing Order: Swift (0) → Melee (1) → Projectile (2) → Firing (3) → Movement (4) → Tactical (5)
 * 2) Ascending Pilot Initiative Value for that Timing (lowest acts first!)
 * 3) Same Timing & Same Initiative: First Player alternating!
 */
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

/** Returns Maneuver Range for a Mech per Rulebook 3.4.3 (doubled in Mobility Stance, 0 if Chassis destroyed). */
export function getMechManeuverRange(unit: BoardUnit): number {
  if (unit.kind !== 'mech' || !unit.mech) return 0;
  if (unit.mech.immobilized || unit.mech.stance === 'shutdown') return 0;
  const chassis = unit.mech.parts.chassis;
  if (!chassis || chassis.destroyed) return 0;
  const base = chassis.card.maneuver;
  return unit.mech.stance === 'mobility' ? base * 2 : base;
}

/** Returns all legal Timing-checked Actions for the Active Mech given remaining Ticks (Rulebook 3.4.3 & 3.4.5). */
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

export function canMechPerformActionNow(
  unit: BoardUnit,
  action: ActionCard,
  state: GameState
): { legal: boolean; reason?: string } {
  if (unit.kind !== 'mech' || !unit.mech || unit.destroyed) return { legal: false, reason: 'Unit inactive' };
  if (unit.mech.stance === 'shutdown') return { legal: false, reason: 'Shutdown — must Reboot first' };
  if (!unit.choseStanceThisActivation) return { legal: false, reason: 'Choose Stance first' };
  if (unit.usedActionIds.includes(action.id)) return { legal: false, reason: 'Already used this activation (Rule 3.4.3)' };

  const cost = getActionTickCost(action.speed);
  if (unit.maneuverTicks < cost.maneuver || unit.actionTicks < cost.action) {
    return { legal: false, reason: 'Not enough Ticks remaining' };
  }

  const timing = actionTypeToTiming(action.type);
  if (!unit.startedAction && unit.selectedTiming && timing !== unit.selectedTiming) {
    return {
      legal: false,
      reason: `Starting Action must match chosen Timing (${unit.selectedTiming.toUpperCase()})`,
    };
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

/** Finds all legal target unit IDs for an attack action from `attackerUnit`. */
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

  // Rulebook 6.2.1 Highlight: if any valid target has Highlight, MUST target Highlighted unit(s)!
  const highlighted = out.filter((t) => {
    const u = state.units.find((x) => x.id === t.targetId);
    return Boolean(u?.highlightColor);
  });
  return highlighted.length > 0 ? highlighted : out;
}

function enterPlanningPhase(s: GameState): void {
  // Rule 3.2.3: Remove Command Tokens from all Drones at end of Command Phase
  for (const u of s.units) {
    if (u.kind === 'drone') {
      u.commandTokens = 0;
      u.receivedCommandThisPhase = false;
    }
    if (u.kind === 'mech' && !u.destroyed) {
      // Pre-select sensible default timing (Firing or Melee) so player can tweak quickly
      const acts = getMechAttackActions(u.mech!);
      const hasFiring = acts.some((a) => a.action.type.toLowerCase() === 'firing');
      u.selectedTiming = hasFiring ? 'firing' : 'melee';
    }
  }
  s.phase = 'planning';
  s.activeUnitId = null;
  pushLog(s, {
    kind: 'phase',
    headline: `Round ${s.round} — Planning Phase`,
    detail: 'Select each Mech’s Timing Dial (Swift → Melee → Projectile → Firing → Movement → Tactical), then Lock & Reveal.',
  });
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
          ? 'Unit is in Shutdown Stance — perform Reboot to recover +1 Link and 1 Action Tick.'
          : `Timing: ${u.selectedTiming?.toUpperCase()} (Init ${u.mech?.pilot.initiative[u.selectedTiming ?? 'firing']}). Choose Stance, then Maneuver & Actions.`,
    });
    return;
  }

  // Action Phase finished -> Enter Automatic Phase (Rule 3.5)
  s.activeUnitId = null;
  s.phase = 'automatic';
  const drones = s.units.filter((u) => u.kind === 'drone' && !u.destroyed);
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
    detail:
      q.length > 0
        ? `${q.length} active Drone(s) ready for mandatory Automatic Target Logic (!).`
        : 'No active Drones on board — proceed to Delay / End Phase.',
  });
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
  | { type: 'PERFORM_ATTACK_ACTION'; unitId: string; slot: PartSlot; action: ActionCard; targetId: string; parrySlot?: PartSlot | null; attackerFocus?: boolean; defenderFocus?: boolean }
  | { type: 'PERFORM_STABILIZE'; unitId: string }
  | { type: 'END_ACTIVATION' }
  | { type: 'RUN_NEXT_AUTO_DRONE' }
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

      // Alternate turn to other side if they haven't passed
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
      // Rulebook 4.1.1: Reboot changes Stance, restores +1 Link, grants 1 Action Tick (no Maneuver)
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
      u.maneuverTicks = 0; // Rule 3.4.5: Consumes Maneuver Tick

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
          // Rule 4.3.6 swap fallback when pushed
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
      // Rule 3.4.5: Using an Action Tick forfeits any unspent Maneuver Tick!
      atkUnit.maneuverTicks = 0;
      atkUnit.actionTicks -= cost.action;
      atkUnit.startedAction = true;
      atkUnit.usedActionIds.push(action.action.id);

      const isMelee = action.action.type.toLowerCase() === 'melee';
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

        if (res.damageResult.mechDestroyed || res.surplus?.damageResult.mechDestroyed) {
          defUnit.destroyed = true;
          s.vp[atkUnit.side] += 2; // Secondary Annihilation bonus feedback
        }

        pushLog(s, {
          kind: 'attack',
          actorId: atkUnit.id,
          targetId: defUnit.id,
          fromPos: { ...atkUnit.pos },
          toPos: { ...defUnit.pos },
          headline: `${atkUnit.callsign} → ${action.action.name} vs ${defUnit.callsign}`,
          detail: res.offsets.penetration
            ? `PENETRATION on ${res.damageResult.targetPartName}! ${res.damageResult.mechDestroyed ? 'MECH DESTROYED (+2 VP)!' : res.damageResult.becameDestroyed ? 'Part DESTROYED (-1 Link).' : 'Part DAMAGED.'}`
            : res.offsets.hit
              ? `HIT on ${res.damageResult.targetPartName}, Armor held (No Penetration).`
              : `EVADED by ${defUnit.callsign}.`,
        });
      } else if (defUnit.kind === 'drone' && defUnit.drone) {
        // Wrap Drone as single-part defender for exact unified d8 dice math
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
        s.phase = 'end';
        s.activeUnitId = null;
        pushLog(s, {
          kind: 'phase',
          headline: `Round ${s.round} — End Phase`,
          detail: 'Resolve Integrity Loss, Token Decay, Control Zone VP scoring, and flip First Player.',
        });
        return s;
      }

      const droneId = s.activationQueue.shift()!;
      const droneUnit = s.units.find((u) => u.id === droneId);
      s.activeUnitId = s.activationQueue[0] ?? null;

      if (!droneUnit || droneUnit.destroyed || !droneUnit.drone) return s;

      // Find Automatic Attack action on the drone
      const autoAct = droneUnit.drone.actions.find(
        (a) => (a.yellowDice > 0 || a.redDice > 0) && (a.type.toLowerCase() === 'firing' || a.type.toLowerCase() === 'melee')
      );
      if (!autoAct) {
        pushLog(s, {
          kind: 'drone',
          actorId: droneUnit.id,
          headline: `${droneUnit.callsign} Automatic Scan`,
          detail: 'Support/Scout drone holds station (no offensive Automatic weapon).',
        });
        return s;
      }

      // Rulebook 3.5.2 Target Logic: Target Tracer priority > Nearest valid Enemy in Range & LoS!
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
        return s;
      }

      const target = enemies[0];
      droneUnit.facing = facingBetween(droneUnit.pos, target.unit.pos);

      if (target.unit.kind === 'mech' && target.unit.mech) {
        // Synthetic attacker for Drone using its fixed Stance (or Offensive if target bears Target Tracer, Rule 6.3.3!)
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
          headline: `[AUTO] ${droneUnit.callsign} fires ${autoAct.name} → ${target.unit.callsign}`,
          detail: `Target Logic picked nearest valid target (Dist ${target.dist}). ${
            res.offsets.penetration
              ? `PENETRATION on ${res.damageResult.targetPartName}!`
              : 'Armor held / evaded.'
          }`,
        });
      }

      if (s.activationQueue.length === 0) {
        s.phase = 'end';
        s.activeUnitId = null;
      }
      return s;
    }

    case 'RESOLVE_END_PHASE': {
      if (s.phase !== 'end' && s.phase !== 'automatic' && s.phase !== 'delay') return prev;
      // 3.7.1 Remove Mechs suffering Integrity Loss (<= 2 remaining parts)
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

      // 3.7.2 Token Management: Red removed, Yellow -> Red, Command tokens removed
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

      // 3.7.3 Control Zone Capture & VP Scoring (Rule 5.3.2 & Frontal Assault: 2 VP/zone starting Round 2)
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

      // Check Game End (Round 5 complete OR one side completely eliminated)
      const blackAlive = s.units.some((u) => u.side === 'black' && !u.destroyed);
      const whiteAlive = s.units.some((u) => u.side === 'white' && !u.destroyed);

      if (s.round >= s.maxRounds || !blackAlive || !whiteAlive) {
        s.phase = 'gameover';
        if (s.vp.black > s.vp.white) s.winner = 'black';
        else if (s.vp.white > s.vp.black) s.winner = 'white';
        else {
          // Rule 5.2.4 Tie-breaker: more remaining Mech Parts + Drones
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

      // 3.7.4 Advance to Next Round & Flip First Player Token!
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
        detail: `First Player Token flipped → ${s.firstPlayer.toUpperCase()} (${s.firstPlayer === 'black' ? 'RDL' : 'UN'}) acts first.`,
      });
      return s;
    }

    // === GM MANUAL OVERRIDES ===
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

/** KB Rule 22: Safe localStorage autosave with honest error reporting (never silent!). */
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
      history: history.slice(-25), // Keep last 25 undo snapshots compact in localStorage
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
      return { envelope: null, error: 'Saved match uses an unreadable or incompatible schema version.' };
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

export function getUnitPartsSummary(u: BoardUnit): string {
  if (u.kind !== 'mech' || !u.mech) return u.drone ? `A${u.drone.armor}/S${u.drone.structure} • M${u.drone.move}` : '';
  const intact = ALL_PART_SLOTS.filter((s) => u.mech?.parts[s] && !u.mech.parts[s]!.destroyed).length;
  return `${intact} Parts • Link ${u.mech.linkValue}/${u.mech.linkMax}`;
}

export function cloneUnitMech(u: BoardUnit): CombatantMech | null {
  return u.mech ? cloneMech(u.mech) : null;
}
