import { getMechAttackActions, getMechTotalDodge } from '../engine/catalog';
import { createSeededRng } from '../engine/dice';
import {
  canMechPerformActionNow,
  getLegalAttackTargets,
  getMechManeuverRange,
  getMechMoveActions,
  getMechProjectileActions,
  toUnitRefs,
  type AiDifficulty,
  type BoardUnit,
  type GameAction,
  type GameState,
  type Side,
} from '../engine/game';
import {
  computeReachableMoves,
  facingBetween,
  isInForwardArc,
  isInRearArc,
  manhattanRange,
  type GridPos,
} from '../engine/grid';
import type { Stance, TimingType } from '../engine/types';

function nearestZoneDist(pos: GridPos, state: GameState, side: Side): number {
  let best = 99;
  for (const z of state.controlZones) {
    if (z.controller === side) continue;
    for (const c of z.cells) {
      const d = manhattanRange(pos, c);
      if (d < best) best = d;
    }
  }
  if (best === 99) {
    for (const z of state.controlZones) {
      for (const c of z.cells) {
        const d = manhattanRange(pos, c);
        if (d < best) best = d;
      }
    }
  }
  return best;
}

function isInsideUncontrolledZone(pos: GridPos, state: GameState, side: Side): boolean {
  return state.controlZones.some(
    (z) => z.controller !== side && z.cells.some((c) => c.col === pos.col && c.row === pos.row)
  );
}

function nearestEnemy(unit: BoardUnit, state: GameState): { enemy: BoardUnit; dist: number } | null {
  let best: { enemy: BoardUnit; dist: number } | null = null;
  for (const e of state.units) {
    if (e.destroyed || e.side === unit.side) continue;
    const d = manhattanRange(unit.pos, e.pos);
    if (!best || d < best.dist) best = { enemy: e, dist: d };
  }
  return best;
}

/** Picks smart Planning Phase Timing Dials for all active Mechs of `side`. */
export function choosePlanningTimings(
  state: GameState,
  side: Side,
  difficulty: AiDifficulty
): Array<{ unitId: string; timing: TimingType }> {
  const rng = createSeededRng(state.seed + state.round * 313 + (side === 'black' ? 1 : 2));
  const myMechs = state.units.filter((u) => u.kind === 'mech' && !u.destroyed && u.side === side);
  const picks: Array<{ unitId: string; timing: TimingType }> = [];

  for (const m of myMechs) {
    if (!m.mech) continue;
    if (difficulty === 'easy') {
      const opts: TimingType[] = ['firing', 'melee', 'movement'];
      picks.push({ unitId: m.id, timing: opts[Math.floor(rng() * opts.length)] });
      continue;
    }

    const nearest = nearestEnemy(m, state);
    const attacks = getMechAttackActions(m.mech);
    const projs = getMechProjectileActions(m);
    const moveActs = getMechMoveActions(m);

    const maxFireRange = Math.max(
      0,
      ...attacks.filter((a) => a.action.type.toLowerCase() === 'firing').map((a) => a.action.range ?? 0)
    );
    const hasHeavyMelee = attacks.some(
      (a) => a.action.type.toLowerCase() === 'melee' && (a.action.yellowDice + a.action.redDice >= 3)
    );
    const hasUsableProj = projs.some(
      (p) => !p.action.ammo || (m.ammoRemaining[p.action.id] ?? 0) > 0
    );

    const dist = nearest?.dist ?? 99;
    let timing: TimingType = 'firing';

    if (m.mech.fireControlJammed || m.mech.linkValue <= 1) {
      timing = 'tactical';
    } else if (dist <= 2 && hasHeavyMelee) {
      timing = 'melee';
    } else if (dist <= maxFireRange + 2 && maxFireRange > 0) {
      timing = 'firing';
    } else if (hasUsableProj && dist <= 7) {
      timing = 'projectile';
    } else if (moveActs.length > 0 && dist > maxFireRange + 2) {
      timing = 'movement';
    } else {
      timing = maxFireRange > 0 ? 'firing' : 'melee';
    }

    picks.push({ unitId: m.id, timing });
  }

  return picks;
}

/** Evaluates a tactical Combat/Maneuver AI action for the currently active turn. */
export function chooseAiAction(
  state: GameState,
  side: Side,
  difficulty: AiDifficulty = 'normal'
): GameAction | null {
  if (state.phase === 'gameover') return null;

  const rng = createSeededRng(state.seed + state.rngCounter * 997 + state.round * 53);

  // 1. Command Phase
  if (state.phase === 'command') {
    if (state.activeTurnSide !== side) return null;
    const mech = state.units.find(
      (u) => u.kind === 'mech' && !u.destroyed && u.side === side && u.commandTokens > 0
    );
    const drone = state.units.find(
      (u) => u.kind === 'drone' && !u.destroyed && u.side === side && !u.receivedCommandThisPhase
    );
    if (!mech || !drone) {
      return { type: 'ISSUE_COMMAND_PASS', side };
    }

    const refs = toUnitRefs(state.units);
    const moves = computeReachableMoves(
      refs.find((r) => r.id === drone.id)!,
      drone.drone?.move ?? 4,
      drone.isFlying,
      refs,
      state.terrain
    );
    if (moves.size === 0) {
      return { type: 'ISSUE_COMMAND_PASS', side };
    }

    // Score candidate destination tiles: rush uncontrolled Control Zones or flank toward enemies
    let bestDest: GridPos | null = null;
    let bestScore = -9999;
    const curZoneDist = nearestZoneDist(drone.pos, state, side);

    for (const tile of moves.values()) {
      let score = 0;
      const zd = nearestZoneDist(tile.pos, state, side);
      if (isInsideUncontrolledZone(tile.pos, state, side)) score += 65;
      score += (curZoneDist - zd) * 14;

      const ne = nearestEnemy(drone, state);
      if (ne) {
        const d = manhattanRange(tile.pos, ne.enemy.pos);
        // Stay at optimal drone range (~3-4)
        score += Math.max(0, 20 - Math.abs(d - 3) * 4);
      }
      if (difficulty === 'easy') score += (rng() - 0.5) * 40;
      if (score > bestScore) {
        bestScore = score;
        bestDest = tile.pos;
      }
    }

    if (bestDest && bestScore > 2) {
      return { type: 'ISSUE_COMMAND_MOVE', mechId: mech.id, droneId: drone.id, dest: bestDest };
    }
    return { type: 'ISSUE_COMMAND_PASS', side };
  }

  // 2. Planning Phase — returns one SET_TIMING_DIAL or LOCK_PLANNING_PHASE
  if (state.phase === 'planning') {
    const picks = choosePlanningTimings(state, side, difficulty);
    for (const p of picks) {
      const u = state.units.find((x) => x.id === p.unitId);
      if (u && u.selectedTiming !== p.timing) {
        return { type: 'SET_TIMING_DIAL', unitId: p.unitId, timing: p.timing };
      }
    }
    return { type: 'LOCK_PLANNING_PHASE' };
  }

  // 3. Action Phase
  if (state.phase === 'action') {
    const u = state.units.find((x) => x.id === state.activeUnitId && !x.destroyed);
    if (!u || u.side !== side || !u.mech) return null;

    // Step A: Reboot if Shutdown, or Choose Stance
    if (!u.choseStanceThisActivation) {
      const dodge = getMechTotalDodge(u.mech);
      const ne = nearestEnemy(u, state);
      const dist = ne?.dist ?? 99;
      let chosen: Exclude<Stance, 'shutdown'> = 'offensive';

      if (u.mech.stance === 'shutdown') {
        chosen = dodge >= 4 ? 'mobility' : 'defensive';
        return { type: 'REBOOT_MECH', unitId: u.id, newStance: chosen };
      }

      if (difficulty === 'easy') {
        const opts: Array<Exclude<Stance, 'shutdown'>> = ['offensive', 'defensive', 'mobility'];
        chosen = opts[Math.floor(rng() * opts.length)];
      } else {
        // Tactical stance choice:
        // - Need Mobility ×2 to reach Control Zone or close range?
        const inZone = isInsideUncontrolledZone(u.pos, state, side);
        if (!inZone && dist > 4) {
          chosen = 'mobility';
        } else if (u.selectedTiming === 'firing' || u.selectedTiming === 'melee') {
          // Check if we already have a target in range -> OFF for lethal output, else MOB/DEF
          chosen = dist <= 6 ? 'offensive' : dodge >= 4 ? 'mobility' : 'defensive';
        } else {
          chosen = dodge >= 4 ? 'mobility' : 'defensive';
        }
      }
      return { type: 'CHOOSE_STANCE', unitId: u.id, stance: chosen };
    }

    // Step B: Maneuver Tick (must be used BEFORE Action Ticks!)
    if (u.maneuverTicks > 0) {
      const range = getMechManeuverRange(u);
      const refs = toUnitRefs(state.units);
      const moves = computeReachableMoves(refs.find((r) => r.id === u.id)!, range, false, refs, state.terrain);
      const attacks = getMechAttackActions(u.mech);
      const preferredAttacks = attacks.filter(
        (a) =>
          (u.selectedTiming === 'melee' && a.action.type.toLowerCase() === 'melee') ||
          (u.selectedTiming === 'firing' && a.action.type.toLowerCase() === 'firing')
      );
      const evalAttacks = preferredAttacks.length > 0 ? preferredAttacks : attacks;

      // Score current position vs every reachable tile
      const scoreTile = (pos: GridPos, facing: BoardUnit['facing']): number => {
        let sc = 0;
        const zd = nearestZoneDist(pos, state, side);
        if (isInsideUncontrolledZone(pos, state, side)) sc += 55;
        sc -= zd * 9;

        const ne = nearestEnemy(u, state);
        if (ne) {
          const d = manhattanRange(pos, ne.enemy.pos);
          if (u.selectedTiming === 'melee') sc -= d * 14;
          else sc -= Math.abs(d - 4) * 5;
        }

        // Check if we get legal attack shots from this tile!
        const simUnit: BoardUnit = { ...u, pos, facing };
        let bestShot = 0;
        for (const a of evalAttacks) {
          const tgts = getLegalAttackTargets(simUnit, a.action, state);
          if (tgts.length > 0) {
            const power = a.action.yellowDice * 1.1 + a.action.redDice * 1.8;
            const bonus = tgts.some((t) => t.backAttack) ? 28 : 0;
            bestShot = Math.max(bestShot, 45 + power * 6 + bonus);
          }
        }
        sc += bestShot;
        if (difficulty === 'easy') sc += (rng() - 0.5) * 35;
        return sc;
      };

      let bestTile: GridPos | null = null;
      let bestFacing = u.facing;
      let bestScore = scoreTile(u.pos, u.facing);

      // Also evaluate simply pivoting in place to face nearest enemy
      const ne = nearestEnemy(u, state);
      if (ne) {
        const pivotFace = facingBetween(u.pos, ne.enemy.pos);
        if (pivotFace !== u.facing) {
          const pScore = scoreTile(u.pos, pivotFace);
          if (pScore > bestScore + 5) {
            bestScore = pScore;
            bestFacing = pivotFace;
          }
        }
      }

      for (const tile of moves.values()) {
        const f = ne ? facingBetween(tile.pos, ne.enemy.pos) : facingBetween(u.pos, tile.pos);
        const sc = scoreTile(tile.pos, f) + (tile.triggersCrushTerrainId ? 8 : 0);
        if (sc > bestScore + 1) {
          bestScore = sc;
          bestTile = tile.pos;
          bestFacing = f;
        }
      }

      if (bestTile) {
        return { type: 'MANEUVER_MOVE', unitId: u.id, dest: bestTile, facing: bestFacing };
      }
      if (bestFacing !== u.facing) {
        return { type: 'CHANGE_FACING', unitId: u.id, facing: bestFacing };
      }
    }

    // Step C: Attack Actions (highest expected lethality & kill priority!)
    if (u.actionTicks > 0) {
      const attacks = getMechAttackActions(u.mech);
      let bestAttackAction: GameAction | null = null;
      let bestAttackScore = -999;

      for (const item of attacks) {
        const check = canMechPerformActionNow(u, item.action, state);
        if (!check.legal) continue;
        const targets = getLegalAttackTargets(u, item.action, state);
        for (const t of targets) {
          const defU = state.units.find((x) => x.id === t.targetId)!;
          let score = item.action.yellowDice * 10 + item.action.redDice * 16;
          if (t.backAttack) score += 26;
          if (t.terrainProtection) score -= 12;
          if (t.unitProtection) score -= 12;
          if (defU.kind === 'mech' && defU.mech) {
            score += 18; // Prioritize Mechs (2 VP)
            if (defU.mech.stance === 'shutdown') score += 30;
            if (defU.mech.parts.torso?.damaged) score += 28; // Finish damaged Torso!
          }
          if (difficulty === 'easy') score += (rng() - 0.5) * 40;

          if (score > bestAttackScore) {
            bestAttackScore = score;
            const useFocus = difficulty !== 'easy' && u.mech.linkValue >= 3 && score >= 45;
            bestAttackAction = {
              type: 'PERFORM_ATTACK_ACTION',
              unitId: u.id,
              slot: item.slot,
              action: item.action,
              targetId: t.targetId,
              attackerFocus: useFocus,
              defenderFocus: false,
            };
          }
        }
      }
      if (bestAttackAction) return bestAttackAction;

      // Step D: Projectile Actions (launch missile / grenade if enemy in range!)
      const projs = getMechProjectileActions(u);
      for (const p of projs) {
        const check = canMechPerformActionNow(u, p.action, state);
        if (!check.legal) continue;
        const ne = nearestEnemy(u, state);
        if (ne && ne.dist <= (p.action.range ?? 6)) {
          return {
            type: 'PERFORM_PROJECTILE_ACTION',
            unitId: u.id,
            slot: p.slot,
            action: p.action,
            projectileCard: p.projectileCard,
            landingPos: ne.enemy.pos,
          };
        }
      }

      // Step E: Movement Actions (if Movement timing or advancing to objectives)
      const moveActs = getMechMoveActions(u);
      for (const ma of moveActs) {
        const check = canMechPerformActionNow(u, ma.action, state);
        if (!check.legal) continue;
        const refs = toUnitRefs(state.units);
        const moves = computeReachableMoves(
          refs.find((r) => r.id === u.id)!,
          ma.action.range ?? 1,
          ma.isFlying,
          refs,
          state.terrain,
          ma.action.id !== 'common_basic_move'
        );
        const curZ = nearestZoneDist(u.pos, state, side);
        let bestDest: GridPos | null = null;
        let bestGain = 0;
        for (const tile of moves.values()) {
          const gain = (curZ - nearestZoneDist(tile.pos, state, side)) * 12 + (isInsideUncontrolledZone(tile.pos, state, side) ? 40 : 0);
          if (gain > bestGain) {
            bestGain = gain;
            bestDest = tile.pos;
          }
        }
        if (bestDest) {
          return {
            type: 'PERFORM_MOVE_ACTION',
            unitId: u.id,
            slot: ma.slot,
            action: ma.action,
            dest: bestDest,
            isFlying: ma.isFlying,
          };
        }
      }

      // Step F: Electronic Warfare Jam or Stabilize System (Tactical)
      if (
        (u.startedAction || u.selectedTiming === 'tactical') &&
        !u.usedActionIds.includes('common_stabilize_system') &&
        (u.mech.fireControlJammed || u.mech.immobilized || u.mech.fragileTokens > 0 || u.mech.linkValue < u.mech.linkMax)
      ) {
        return { type: 'PERFORM_STABILIZE', unitId: u.id };
      }

      if ((u.startedAction || u.selectedTiming === 'tactical') && !u.usedActionIds.includes('ew_jam')) {
        const jamTarget = state.units.find(
          (e) => e.kind === 'mech' && !e.destroyed && e.side !== side && e.mech && !e.mech.fireControlJammed && manhattanRange(u.pos, e.pos) <= 8
        );
        if (jamTarget) {
          return { type: 'PERFORM_EW_JAM', unitId: u.id, targetId: jamTarget.id };
        }
      }
    }

    return { type: 'END_ACTIVATION' };
  }

  // 4. Automatic Phase
  if (state.phase === 'automatic') {
    return { type: 'RUN_NEXT_AUTO_DRONE' };
  }

  // 5. Delay Phase
  if (state.phase === 'delay') {
    return { type: 'RESOLVE_DELAY_PHASE' };
  }

  // 6. End Phase
  if (state.phase === 'end') {
    return { type: 'RESOLVE_END_PHASE' };
  }

  return null;
}

/** Pure Random Baseline Bot for the KB `ai-bench` gate (normal AI must crush random!). */
export function chooseRandomAction(state: GameState, side: Side, seedOffset = 0): GameAction | null {
  const rng = createSeededRng(state.seed + state.rngCounter * 499 + seedOffset * 17);
  if (state.phase === 'gameover') return null;

  if (state.phase === 'command') {
    if (state.activeTurnSide !== side) return null;
    if (rng() < 0.45) return { type: 'ISSUE_COMMAND_PASS', side };
    const mech = state.units.find((u) => u.kind === 'mech' && !u.destroyed && u.side === side && u.commandTokens > 0);
    const drone = state.units.find((u) => u.kind === 'drone' && !u.destroyed && u.side === side && !u.receivedCommandThisPhase);
    if (!mech || !drone) return { type: 'ISSUE_COMMAND_PASS', side };
    const refs = toUnitRefs(state.units);
    const moves = Array.from(
      computeReachableMoves(refs.find((r) => r.id === drone.id)!, drone.drone?.move ?? 4, drone.isFlying, refs, state.terrain).values()
    );
    if (moves.length === 0) return { type: 'ISSUE_COMMAND_PASS', side };
    const pick = moves[Math.floor(rng() * moves.length)];
    return { type: 'ISSUE_COMMAND_MOVE', mechId: mech.id, droneId: drone.id, dest: pick.pos };
  }

  if (state.phase === 'planning') {
    const timings: TimingType[] = ['swift', 'melee', 'projectile', 'firing', 'movement', 'tactical'];
    const u = state.units.find((x) => x.kind === 'mech' && !x.destroyed && x.side === side && !x.selectedTiming);
    if (u) {
      return { type: 'SET_TIMING_DIAL', unitId: u.id, timing: timings[Math.floor(rng() * timings.length)] };
    }
    return { type: 'LOCK_PLANNING_PHASE' };
  }

  if (state.phase === 'action') {
    const u = state.units.find((x) => x.id === state.activeUnitId && !x.destroyed);
    if (!u || u.side !== side || !u.mech) return null;
    if (!u.choseStanceThisActivation) {
      const stances: Array<Exclude<Stance, 'shutdown'>> = ['offensive', 'defensive', 'mobility'];
      const st = stances[Math.floor(rng() * stances.length)];
      return u.mech.stance === 'shutdown'
        ? { type: 'REBOOT_MECH', unitId: u.id, newStance: st }
        : { type: 'CHOOSE_STANCE', unitId: u.id, stance: st };
    }
    if (u.maneuverTicks > 0 && rng() < 0.7) {
      const refs = toUnitRefs(state.units);
      const moves = Array.from(
        computeReachableMoves(refs.find((r) => r.id === u.id)!, getMechManeuverRange(u), false, refs, state.terrain).values()
      );
      if (moves.length > 0) {
        const pick = moves[Math.floor(rng() * moves.length)];
        return { type: 'MANEUVER_MOVE', unitId: u.id, dest: pick.pos };
      }
    }
    if (u.actionTicks > 0) {
      const attacks = getMechAttackActions(u.mech);
      const legalShots: GameAction[] = [];
      for (const a of attacks) {
        if (!canMechPerformActionNow(u, a.action, state).legal) continue;
        for (const t of getLegalAttackTargets(u, a.action, state)) {
          legalShots.push({
            type: 'PERFORM_ATTACK_ACTION',
            unitId: u.id,
            slot: a.slot,
            action: a.action,
            targetId: t.targetId,
          });
        }
      }
      if (legalShots.length > 0) {
        return legalShots[Math.floor(rng() * legalShots.length)];
      }
    }
    return { type: 'END_ACTIVATION' };
  }

  if (state.phase === 'automatic') return { type: 'RUN_NEXT_AUTO_DRONE' };
  if (state.phase === 'delay') return { type: 'RESOLVE_DELAY_PHASE' };
  if (state.phase === 'end') return { type: 'RESOLVE_END_PHASE' };
  return null;
}

export { isInForwardArc, isInRearArc };
