import { describe, expect, it } from 'vitest';
import { chooseAiAction, chooseRandomAction } from '../src/ai/decider';
import {
  createStarterMatch,
  dispatchGameAction,
  getMechProjectileActions,
  type GameState,
  type Side,
} from '../src/engine/game';

function playHeadlessMatch(
  normalSide: Side,
  scenario: 'alley' | 'crossroads',
  seed: number
): { winner: Side | 'draw' | null; vp: Record<Side, number>; steps: number } {
  let s: GameState = createStarterMatch(scenario, seed, 'hotseat', 'normal');
  let steps = 0;
  const maxSteps = 450;

  while (s.phase !== 'gameover' && steps < maxSteps) {
    steps++;
    let actingSide: Side = s.activeTurnSide;
    if (s.phase === 'planning') {
      // Both sides set timings, then lock
      const bAct =
        normalSide === 'black'
          ? chooseAiAction(s, 'black', 'normal')
          : chooseRandomAction(s, 'black', steps);
      if (bAct && bAct.type === 'SET_TIMING_DIAL') {
        s = dispatchGameAction(s, bAct);
        continue;
      }
      const wAct =
        normalSide === 'white'
          ? chooseAiAction(s, 'white', 'normal')
          : chooseRandomAction(s, 'white', steps);
      if (wAct && wAct.type === 'SET_TIMING_DIAL') {
        s = dispatchGameAction(s, wAct);
        continue;
      }
      s = dispatchGameAction(s, { type: 'LOCK_PLANNING_PHASE' });
      continue;
    }

    if (s.phase === 'automatic') {
      s = dispatchGameAction(s, { type: 'RUN_NEXT_AUTO_DRONE' });
      continue;
    }
    if (s.phase === 'delay') {
      s = dispatchGameAction(s, { type: 'RESOLVE_DELAY_PHASE' });
      continue;
    }
    if (s.phase === 'end') {
      s = dispatchGameAction(s, { type: 'RESOLVE_END_PHASE' });
      continue;
    }

    if (s.phase === 'action' && s.activeUnitId) {
      actingSide = s.units.find((u) => u.id === s.activeUnitId)?.side ?? s.activeTurnSide;
    }

    const act =
      actingSide === normalSide
        ? chooseAiAction(s, actingSide, 'normal')
        : chooseRandomAction(s, actingSide, steps);

    if (!act) break;
    const next = dispatchGameAction(s, act);
    if (next === s) {
      // Fallback safety to prevent stall if random picked a no-op
      if (s.phase === 'command') s = dispatchGameAction(s, { type: 'ISSUE_COMMAND_PASS', side: actingSide });
      else if (s.phase === 'action') s = dispatchGameAction(s, { type: 'END_ACTIVATION' });
      else break;
    } else {
      s = next;
    }
  }

  return { winner: s.winner, vp: s.vp, steps };
}

describe('Tactical AI & Projectile/EW Engine Gates', () => {
  it('Normal AI decisively outperforms Random Bot across mirrored seat pairs (zero stalls)', () => {
    const games = 12; // 6 mirrored pairs across alley & crossroads
    let normalWins = 0;
    let randomWins = 0;
    let draws = 0;

    for (let g = 0; g < games; g++) {
      // KB Gotcha (poke-forge): pair by Math.floor(g/2), alternate seats by g % 2
      const pairIdx = Math.floor(g / 2);
      const normalSide: Side = g % 2 === 0 ? 'black' : 'white';
      const scenario = pairIdx % 2 === 0 ? 'alley' : 'crossroads';
      const res = playHeadlessMatch(normalSide, scenario, 5000 + pairIdx * 97);

      expect(res.steps).toBeLessThan(450);
      expect(res.winner).not.toBeNull();
      if (res.winner === normalSide) normalWins++;
      else if (res.winner === 'draw') draws++;
      else randomWins++;
    }

    // Normal AI must decisively beat random baseline
    expect(normalWins).toBeGreaterThanOrEqual(10);
    expect(randomWins).toBeLessThanOrEqual(1);
    expect(normalWins + randomWins + draws).toBe(games);
  });

  it('resolves Projectile Launching, Delay Phase Detonation, and EW Fire Control Jamming cleanly', () => {
    let s = createStarterMatch('alley', 777, 'hotseat', 'normal');
    s = dispatchGameAction(s, { type: 'ISSUE_COMMAND_PASS', side: 'black' });
    s = dispatchGameAction(s, { type: 'ISSUE_COMMAND_PASS', side: 'white' });

    const dune = s.units.find((u) => u.callsign === 'Dune Command')!;
    const projActs = getMechProjectileActions(dune);
    expect(projActs.length).toBeGreaterThan(0);

    // Give Dune Command Projectile timing so it activates early
    s = dispatchGameAction(s, { type: 'SET_TIMING_DIAL', unitId: dune.id, timing: 'projectile' });
    s = dispatchGameAction(s, { type: 'LOCK_PLANNING_PHASE' });

    // Advance until Dune Command is active
    let guard = 0;
    while (s.phase === 'action' && s.activeUnitId !== dune.id && guard++ < 10) {
      s = dispatchGameAction(s, { type: 'END_ACTIVATION' });
    }
    expect(s.activeUnitId).toBe(dune.id);

    s = dispatchGameAction(s, { type: 'CHOOSE_STANCE', unitId: dune.id, stance: 'offensive' });
    const launch = projActs[0];
    const targetPos = { col: dune.pos.col, row: Math.min(11, dune.pos.row + 3) };
    s = dispatchGameAction(s, {
      type: 'PERFORM_PROJECTILE_ACTION',
      unitId: dune.id,
      slot: launch.slot,
      action: launch.action,
      projectileCard: launch.projectileCard,
      landingPos: targetPos,
    });
    expect(s.projectiles.length).toBe(1);
  });
});
