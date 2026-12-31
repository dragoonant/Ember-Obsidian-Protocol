import { describe, expect, it } from 'vitest';
import {
  buildActionPhaseQueue,
  createStarterMatch,
  dispatchGameAction,
  getMechManeuverRange,
  toUnitRefs,
} from '../src/engine/game';
import {
  checkLineOfSight,
  computeReachableMoves,
  getMeleeLockCount,
  gridKey,
  isAdjacent,
  isInForwardArc,
  isInRearArc,
  manhattanRange,
  type GridUnitRef,
  type TerrainPiece,
} from '../src/engine/grid';

describe('12x12 / 36x36 Grid Geometry & LoS (Rulebook 4.2 - 4.5)', () => {
  it('computes Manhattan Range, Chebyshev Adjacency, and ±45° Forward/Rear Arcs', () => {
    expect(manhattanRange({ col: 2, row: 2 }, { col: 5, row: 4 })).toBe(5);
    expect(isAdjacent({ col: 5, row: 5 }, { col: 6, row: 6 })).toBe(true); // diagonal adjacent
    expect(isAdjacent({ col: 5, row: 5 }, { col: 7, row: 5 })).toBe(false);

    // Facing North (-row): (5,4) straight ahead and (4,4)/(6,4) diagonals are inside ±45° arc; (4,5) flank is NOT
    expect(isInForwardArc({ col: 5, row: 5 }, 'N', { col: 5, row: 2 })).toBe(true);
    expect(isInForwardArc({ col: 5, row: 5 }, 'N', { col: 3, row: 3 })).toBe(true);
    expect(isInForwardArc({ col: 5, row: 5 }, 'N', { col: 3, row: 4 })).toBe(false);
    expect(isInForwardArc({ col: 5, row: 5 }, 'N', { col: 5, row: 7 })).toBe(false);

    // Rear Arc triggers Back Attack
    expect(isInRearArc({ col: 5, row: 5 }, 'N', { col: 5, row: 8 })).toBe(true);
    expect(isInRearArc({ col: 5, row: 5 }, 'N', { col: 7, row: 7 })).toBe(true);
    expect(isInRearArc({ col: 5, row: 5 }, 'N', { col: 5, row: 3 })).toBe(false);
  });

  it('evaluates 3-inch LoS blocking, 2-inch Terrain Protection, Attacker-in-Contact negation, and Unit Protection', () => {
    // 3-inch Building occupying Large Grid (5,5) -> sub-cells col 15..17, row 15..17
    const building: TerrainPiece = {
      id: 'b1',
      type: 'building',
      height: 3,
      blocksLos: true,
      providesProtection: true,
      isFragile: false,
      displayName: 'Building',
      subCells: [15, 16, 17].flatMap((c) => [15, 16, 17].map((r) => ({ col: c, row: r }))),
    };

    const blocked = checkLineOfSight({ col: 5, row: 3 }, { col: 5, row: 7 }, [building], []);
    expect(blocked.hasLos).toBe(false);

    // 2-inch Low Wall at Large Grid (5,5) provides Terrain Protection (+2W) without blocking LoS
    const lowWall: TerrainPiece = {
      id: 'w2',
      type: 'low_wall',
      height: 2,
      blocksLos: false,
      providesProtection: true,
      isFragile: false,
      displayName: 'Low Wall',
      subCells: [
        { col: 15, row: 16 },
        { col: 16, row: 16 },
        { col: 17, row: 16 },
      ],
    };
    const cover = checkLineOfSight({ col: 5, row: 3 }, { col: 5, row: 7 }, [lowWall], []);
    expect(cover.hasLos).toBe(true);
    expect(cover.terrainProtection).toBe(true);

    // Attacker in Small-Grid Contact with wall (wall on row 15, attacker at row 4 -> subrows 12..14) negates Terrain Protection!
    const contactWall: TerrainPiece = {
      ...lowWall,
      subCells: [
        { col: 15, row: 15 },
        { col: 16, row: 15 },
        { col: 17, row: 15 },
      ],
    };
    const negated = checkLineOfSight({ col: 5, row: 4 }, { col: 5, row: 7 }, [contactWall], []);
    expect(negated.hasLos).toBe(true);
    expect(negated.terrainProtection).toBe(false);

    // Intervening Large Unit grants Unit Protection (+2W)
    const blocker: GridUnitRef = {
      id: 'u_mid',
      side: 'black',
      pos: { col: 5, row: 5 },
      size: 'large',
      isFlying: false,
      isAerial: false,
      canMeleeLock: true,
      destroyed: false,
    };
    const unitCov = checkLineOfSight({ col: 5, row: 3 }, { col: 5, row: 7 }, [], [blocker]);
    expect(unitCov.hasLos).toBe(true);
    expect(unitCov.unitProtection).toBe(true);
  });

  it('enforces Melee Lock Break Away (+N exit cost) and Flying bypass + Large Unit Crush', () => {
    const mover: GridUnitRef = {
      id: 'm1',
      side: 'black',
      pos: { col: 5, row: 5 },
      size: 'large',
      isFlying: false,
      isAerial: false,
      canMeleeLock: true,
      destroyed: false,
    };
    const enemyLocker: GridUnitRef = {
      id: 'e1',
      side: 'white',
      pos: { col: 5, row: 6 },
      size: 'large',
      isFlying: false,
      isAerial: false,
      canMeleeLock: true,
      destroyed: false,
    };
    expect(getMeleeLockCount(mover, mover.pos, [mover, enemyLocker], [])).toBe(1);

    // With Move Range 1, exiting a Melee-Locked grid costs 1 + 1 = 2 -> cannot move!
    const lockedOut = computeReachableMoves(mover, 1, false, [mover, enemyLocker], []);
    expect(lockedOut.size).toBe(0);

    // With Move Range 2, CAN step 1 tile away (costs 2)
    const brokeAway = computeReachableMoves(mover, 2, false, [mover, enemyLocker], []);
    expect(brokeAway.has(gridKey({ col: 5, row: 4 }))).toBe(true);
    expect(brokeAway.get(gridKey({ col: 5, row: 4 }))?.cost).toBe(2);

    // Flying ignores Melee Lock
    const flying = computeReachableMoves(mover, 1, true, [mover, enemyLocker], []);
    expect(flying.has(gridKey({ col: 5, row: 4 }))).toBe(true);

    // Large unit entering Destructible Container triggers Crush and stops movement there
    const container: TerrainPiece = {
      id: 'c1',
      type: 'container',
      height: 1,
      blocksLos: false,
      providesProtection: false,
      isFragile: true,
      displayName: 'Container',
      subCells: [{ col: 15, row: 12 }], // Large Grid (5,4)
    };
    const crushMoves = computeReachableMoves(mover, 3, false, [mover], [container]);
    expect(crushMoves.get(gridKey({ col: 5, row: 4 }))?.triggersCrushTerrainId).toBe('c1');
    // Cannot pass straight through (5,4) to (5,3) in 2 steps because Crush stops movement (going around takes 4 > range 3!)
    expect(crushMoves.has(gridKey({ col: 5, row: 3 }))).toBe(false);
  });
});

describe('6-Phase Round State Machine (Rulebook Ch 3)', () => {
  it('runs a full Round: Command -> Planning -> Action (Timing/Init/Ticks/Stance) -> Automatic -> End Phase', () => {
    let s = createStarterMatch('alley', 4242);
    expect(s.phase).toBe('command');
    expect(s.units.length).toBe(10); // 3 Mechs + 2 Drones per side

    // Both sides pass Command Phase -> Planning Phase
    s = dispatchGameAction(s, { type: 'ISSUE_COMMAND_PASS', side: 'black' });
    s = dispatchGameAction(s, { type: 'ISSUE_COMMAND_PASS', side: 'white' });
    expect(s.phase).toBe('planning');

    // Set specific timings to verify Rule 3.4.1 sort order (Swift before Melee before Firing; ascending Init)
    const rdlMechs = s.units.filter((u) => u.side === 'black' && u.kind === 'mech');
    const unMechs = s.units.filter((u) => u.side === 'white' && u.kind === 'mech');

    s = dispatchGameAction(s, { type: 'SET_TIMING_DIAL', unitId: unMechs[0].id, timing: 'swift' });
    s = dispatchGameAction(s, { type: 'SET_TIMING_DIAL', unitId: rdlMechs[0].id, timing: 'melee' });
    s = dispatchGameAction(s, { type: 'SET_TIMING_DIAL', unitId: rdlMechs[1].id, timing: 'firing' });

    const queue = buildActionPhaseQueue(s.units, s.firstPlayer);
    expect(queue[0]).toBe(unMechs[0].id); // Swift always first!

    s = dispatchGameAction(s, { type: 'LOCK_PLANNING_PHASE' });
    expect(s.phase).toBe('action');
    expect(s.activeUnitId).toBe(unMechs[0].id);

    // Choose Mobility Stance -> Maneuver Range doubles (Rule 3.4.3)!
    const activeBefore = s.units.find((u) => u.id === s.activeUnitId)!;
    const baseMove = activeBefore.mech!.parts.chassis!.card.maneuver;
    s = dispatchGameAction(s, { type: 'CHOOSE_STANCE', unitId: activeBefore.id, stance: 'mobility' });
    const activeAfter = s.units.find((u) => u.id === s.activeUnitId)!;
    expect(getMechManeuverRange(activeAfter)).toBe(baseMove * 2);

    // End all Mech activations -> Automatic Phase
    for (let i = 0; i < 6; i++) {
      if (s.phase === 'action') {
        s = dispatchGameAction(s, { type: 'END_ACTIVATION' });
      }
    }
    expect(s.phase).toBe('automatic');

    // Run all Automatic Drones -> End Phase
    for (let i = 0; i < 6; i++) {
      if (s.phase === 'automatic') {
        s = dispatchGameAction(s, { type: 'RUN_NEXT_AUTO_DRONE' });
      }
    }
    expect(s.phase).toBe('end');

    // Resolve End Phase -> Round 2 & First Player Token Flips (Black -> White, Rule 3.7.4)
    s = dispatchGameAction(s, { type: 'RESOLVE_END_PHASE' });
    expect(s.round).toBe(2);
    expect(s.firstPlayer).toBe('white');
    expect(s.phase).toBe('command');

    // Plain JSON round-trip check (KB Rule 22)
    const roundTripped = JSON.parse(JSON.stringify(s));
    expect(roundTripped.round).toBe(2);
    expect(toUnitRefs(roundTripped.units)).toHaveLength(10);
  });

  it('removes a Mech with <= 2 remaining parts in End Phase due to Integrity Loss (Rule 3.7.1)', () => {
    let s = createStarterMatch('crossroads', 101);
    const victim = s.units.find((u) => u.side === 'white' && u.kind === 'mech')!;
    // Destroy 3 non-torso parts via GM override (leaving Torso + 1 part = 2 remaining)
    s = dispatchGameAction(s, { type: 'GM_CYCLE_PART', unitId: victim.id, slot: 'chassis' });
    s = dispatchGameAction(s, { type: 'GM_CYCLE_PART', unitId: victim.id, slot: 'leftArm' });
    s = dispatchGameAction(s, { type: 'GM_CYCLE_PART', unitId: victim.id, slot: 'rightArm' });
    s.phase = 'end';
    s = dispatchGameAction(s, { type: 'RESOLVE_END_PHASE' });

    const after = s.units.find((u) => u.id === victim.id)!;
    expect(after.destroyed).toBe(true);
    expect(s.vp.black).toBeGreaterThanOrEqual(2);
  });

  it('increments lastCombatSeq ONLY on real attacks, never on moves/stances/turn-ends', () => {
    let s = createStarterMatch('alley', 98765);
    expect(s.lastCombatSeq).toBe(0);

    // Command -> Planning -> Action
    s = dispatchGameAction(s, { type: 'ISSUE_COMMAND_PASS', side: 'black' });
    s = dispatchGameAction(s, { type: 'ISSUE_COMMAND_PASS', side: 'white' });
    const rdl0 = s.units.find((u) => u.side === 'black' && u.kind === 'mech')!;
    const un0 = s.units.find((u) => u.side === 'white' && u.kind === 'mech')!;
    s = dispatchGameAction(s, { type: 'SET_TIMING_DIAL', unitId: rdl0.id, timing: 'firing' });
    s = dispatchGameAction(s, { type: 'LOCK_PLANNING_PHASE' });
    expect(s.lastCombatSeq).toBe(0);

    // Position rdl0 right next to un0 facing it and fire a real attack
    s = dispatchGameAction(s, { type: 'GM_MOVE_UNIT', unitId: rdl0.id, dest: { col: un0.pos.col, row: un0.pos.row - 2 } });
    const active = s.units.find((u) => u.id === s.activeUnitId)!;
    s = dispatchGameAction(s, { type: 'CHOOSE_STANCE', unitId: active.id, stance: 'offensive' });
    expect(s.lastCombatSeq).toBe(0);

    const enemy = s.units.find((u) => u.side !== active.side && u.kind === 'mech')!;
    s = dispatchGameAction(s, { type: 'GM_MOVE_UNIT', unitId: active.id, dest: { col: enemy.pos.col, row: Math.max(0, enemy.pos.row - 2) } });
    // Find any firing action on active mech
    let firingSlot: 'leftArm' | 'rightArm' | 'torso' | 'backpack' | null = null;
    let firingAction = null;
    for (const sl of ['rightArm', 'leftArm', 'torso', 'backpack'] as const) {
      const part = active.mech?.parts[sl];
      const act = part?.card.actions.find((a) => a.type.toLowerCase() === 'firing' && (a.range ?? 0) >= 2);
      if (act) {
        firingSlot = sl;
        firingAction = act;
        break;
      }
    }
    expect(firingSlot).not.toBeNull();
    s = dispatchGameAction(s, {
      type: 'PERFORM_ATTACK_ACTION',
      unitId: active.id,
      slot: firingSlot!,
      action: firingAction!,
      targetId: enemy.id,
    });
    expect(s.lastCombatSeq).toBe(1);
    expect(s.lastCombat).not.toBeNull();

    // Non-combat actions after the attack must NOT increment lastCombatSeq!
    s = dispatchGameAction(s, { type: 'END_ACTIVATION' });
    expect(s.lastCombatSeq).toBe(1);
    const nextActive = s.units.find((u) => u.id === s.activeUnitId)!;
    s = dispatchGameAction(s, { type: 'CHOOSE_STANCE', unitId: nextActive.id, stance: 'defensive' });
    expect(s.lastCombatSeq).toBe(1);
    s = dispatchGameAction(s, { type: 'CHANGE_FACING', unitId: nextActive.id, facing: 'E' });
    expect(s.lastCombatSeq).toBe(1);
  });
});
