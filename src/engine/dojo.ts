import { createStarterMatch, dispatchGameAction, type GameState } from './game';

export interface DojoLesson {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  kind: 'anatomy' | 'scenario';
  objective: string;
  coachTip: string;
  ruleRef: string;
  buildState?: () => GameState;
  checkComplete?: (state: GameState) => boolean;
}

export const DOJO_STORAGE_KEY = 'eop-dojo-progress';

export function loadDojoProgress(): string[] {
  try {
    const raw = localStorage.getItem(DOJO_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function markDojoLessonComplete(lessonId: string): string[] {
  const cur = new Set(loadDojoProgress());
  cur.add(lessonId);
  const arr = Array.from(cur);
  try {
    localStorage.setItem(DOJO_STORAGE_KEY, JSON.stringify(arr));
  } catch {
    // ignore
  }
  return arr;
}

export const DOJO_LESSONS: DojoLesson[] = [
  {
    id: 'lesson_1_anatomy',
    number: 1,
    title: 'Mech Anatomy & 12×12 Board Tour',
    subtitle: 'Visual guide to Parts, Dice, Stances, Ticks, Terrain & Control Zones',
    kind: 'anatomy',
    objective: 'Explore every Part stat, Dice color, Stance effect, and Board Zone below.',
    coachTip:
      'In Ember, Armor is NOT an HP bar—it is your White Defense Dice pool! One unblocked Hit triggers Penetration, which Damages or Destroys a Part immediately.',
    ruleRef: 'Rulebook Ch. 2 (p009–p025)',
  },
  {
    id: 'lesson_2_timing',
    number: 2,
    title: 'Timing Dials & Ascending Initiative',
    subtitle: 'Beat a faster shooter by selecting an earlier Timing window',
    kind: 'scenario',
    objective:
      'In Planning Phase, set Mire Vanguard to MELEE Timing (earlier than FIRING!), then Lock & Reveal Dials so your Vanguard activates FIRST.',
    coachTip:
      'Action Phase resolves in strict Timing order: Swift (1) → Melee (2) → Projectile (3) → Firing (4) → Movement (5) → Tactical (6). Within the same Timing, LOWER Initiative acts first!',
    ruleRef: 'Rulebook 3.3–3.4.1 (p032–p033)',
    buildState: () => {
      let s = createStarterMatch('alley', 2002, 'hotseat', 'normal');
      // Trim down to a clean 1v1 duel in the center!
      s.units = s.units.filter(
        (u) => u.callsign === 'Mire Vanguard' || u.callsign === 'Caracal Marksman'
      );
      s.units[0].pos = { col: 5, row: 5 };
      s.units[0].facing = 'S';
      s.units[1].pos = { col: 5, row: 6 };
      s.units[1].facing = 'N';
      s = dispatchGameAction(s, { type: 'ISSUE_COMMAND_PASS', side: 'black' });
      s = dispatchGameAction(s, { type: 'ISSUE_COMMAND_PASS', side: 'white' });
      s = dispatchGameAction(s, { type: 'SET_TIMING_DIAL', unitId: s.units[0].id, timing: 'firing' });
      s = dispatchGameAction(s, { type: 'SET_TIMING_DIAL', unitId: s.units[1].id, timing: 'firing' });
      return s;
    },
    checkComplete: (s) => {
      const vanguard = s.units.find((u) => u.callsign === 'Mire Vanguard');
      return s.phase === 'action' && s.activeUnitId === vanguard?.id && vanguard.selectedTiming === 'melee';
    },
  },
  {
    id: 'lesson_3_ticks_mobility',
    number: 3,
    title: 'Ticks & Mobility ×2 Maneuver',
    subtitle: 'Double your Maneuver range before spending Action Ticks',
    kind: 'scenario',
    objective:
      'Choose MOBILITY Stance (doubles Maneuver from 1 → 2 Grids!), then click Maneuver and advance Mire Vanguard into Zone Echo (row 6).',
    coachTip:
      'Ticks MUST be spent in order: Maneuver Tick (✖) FIRST, then Action Ticks (■■). Spending an Action Tick forfeits any unspent Maneuver Tick!',
    ruleRef: 'Rulebook 3.4.3–3.4.5 (p034–p036)',
    buildState: () => {
      let s = createStarterMatch('alley', 3003, 'hotseat', 'normal');
      s.units = s.units.filter(
        (u) => u.callsign === 'Mire Vanguard' || u.callsign === 'Gray Wolf Gunner'
      );
      s.units[0].pos = { col: 5, row: 3 };
      s.units[0].facing = 'S';
      s.units[1].pos = { col: 5, row: 8 };
      s.units[1].facing = 'N';
      s = dispatchGameAction(s, { type: 'ISSUE_COMMAND_PASS', side: 'black' });
      s = dispatchGameAction(s, { type: 'ISSUE_COMMAND_PASS', side: 'white' });
      s = dispatchGameAction(s, { type: 'SET_TIMING_DIAL', unitId: s.units[0].id, timing: 'melee' });
      s = dispatchGameAction(s, { type: 'SET_TIMING_DIAL', unitId: s.units[1].id, timing: 'tactical' });
      s = dispatchGameAction(s, { type: 'LOCK_PLANNING_PHASE' });
      return s;
    },
    checkComplete: (s) => {
      const vanguard = s.units.find((u) => u.callsign === 'Mire Vanguard');
      return Boolean(vanguard && vanguard.mech?.stance === 'mobility' && vanguard.pos.row >= 5);
    },
  },
  {
    id: 'lesson_4_penetration',
    number: 4,
    title: 'Stances & Binary Penetration',
    subtitle: 'Activate Offensive Stance hollow hits to punch through armor',
    kind: 'scenario',
    objective:
      'Switch Mire Rail-Striker into OFFENSIVE Stance (activating hollow Red/Yellow hits!), arm your R-20 Railgun, and fire at Gray Wolf Gunner.',
    coachTip:
      'Red Heavy Hits (✸) CANNOT be blocked by White Defense shields (🛡)—only by Dodge (↪)! That is why Red-dice railguns shred Defensive mechs, while Yellow-dice HMGs shred Mobility mechs.',
    ruleRef: 'Rulebook 4.1 & 4.4 (p041–p058)',
    buildState: () => {
      let s = createStarterMatch('crossroads', 4004, 'hotseat', 'normal');
      s.units = s.units.filter(
        (u) => u.callsign === 'Mire Rail-Striker' || u.callsign === 'Gray Wolf Gunner'
      );
      s.units[0].pos = { col: 5, row: 3 };
      s.units[0].facing = 'S';
      s.units[1].pos = { col: 5, row: 7 };
      s.units[1].facing = 'N';
      s.units[1].mech!.stance = 'defensive';
      s = dispatchGameAction(s, { type: 'ISSUE_COMMAND_PASS', side: 'black' });
      s = dispatchGameAction(s, { type: 'ISSUE_COMMAND_PASS', side: 'white' });
      s = dispatchGameAction(s, { type: 'SET_TIMING_DIAL', unitId: s.units[0].id, timing: 'firing' });
      s = dispatchGameAction(s, { type: 'SET_TIMING_DIAL', unitId: s.units[1].id, timing: 'tactical' });
      s = dispatchGameAction(s, { type: 'LOCK_PLANNING_PHASE' });
      return s;
    },
    checkComplete: (s) => {
      return s.log.some((e) => e.kind === 'attack');
    },
  },
  {
    id: 'lesson_5_back_attack',
    number: 5,
    title: 'Back Attacks & Forward Arcs',
    subtitle: 'Strike from behind a Mech to bypass Parry & snipe weak parts',
    kind: 'scenario',
    objective:
      'Your Gray Wolf Breacher is positioned directly in Mire Vanguard’s Rear Arc! Choose OFFENSIVE Stance and unleash a Melee Back Attack.',
    coachTip:
      'Attacks originating inside a target’s ±45° Rear Arc trigger Back Attack: the Attacker directly designates the target Part and the Defender CANNOT declare Parry!',
    ruleRef: 'Rulebook 4.2.5–4.2.6 & 4.6.3 (p045, p063)',
    buildState: () => {
      let s = createStarterMatch('alley', 5005, 'hotseat', 'normal');
      s.units = s.units.filter(
        (u) => u.callsign === 'Gray Wolf Breacher' || u.callsign === 'Mire Vanguard'
      );
      const breacher = s.units.find((u) => u.callsign === 'Gray Wolf Breacher')!;
      const vanguard = s.units.find((u) => u.callsign === 'Mire Vanguard')!;
      vanguard.pos = { col: 5, row: 6 };
      vanguard.facing = 'S'; // Facing South!
      breacher.pos = { col: 5, row: 5 }; // Directly North = Rear Arc!
      breacher.facing = 'S';
      s = dispatchGameAction(s, { type: 'ISSUE_COMMAND_PASS', side: 'black' });
      s = dispatchGameAction(s, { type: 'ISSUE_COMMAND_PASS', side: 'white' });
      s = dispatchGameAction(s, { type: 'SET_TIMING_DIAL', unitId: breacher.id, timing: 'melee' });
      s = dispatchGameAction(s, { type: 'SET_TIMING_DIAL', unitId: vanguard.id, timing: 'tactical' });
      s = dispatchGameAction(s, { type: 'LOCK_PLANNING_PHASE' });
      return s;
    },
    checkComplete: (s) => s.log.some((e) => e.kind === 'attack'),
  },
  {
    id: 'lesson_6_drones',
    number: 6,
    title: 'Command Phase & Automatic Drones',
    subtitle: 'Move a Drone via Command Token, then fire with Automatic Target Logic',
    kind: 'scenario',
    objective:
      'In Command Phase, click a highlighted cyan tile to move Hyena MG-1 forward into firing range of the enemy UN Mech.',
    coachTip:
      'Each Mech generates 1 Command Token per round to move/order Ally Drones in the Command Phase. Later, in the Automatic Phase (!), Drones fire automatically at the nearest valid enemy in Range & LoS!',
    ruleRef: 'Rulebook 3.2 & 3.5 (p031, p037)',
    buildState: () => {
      const s = createStarterMatch('alley', 6006, 'hotseat', 'normal');
      s.units = s.units.filter(
        (u) =>
          u.callsign === 'Dune Command' ||
          u.callsign === 'Hyena MG-1' ||
          u.callsign === 'Gray Wolf Gunner'
      );
      const dune = s.units.find((u) => u.callsign === 'Dune Command')!;
      const hyena = s.units.find((u) => u.callsign === 'Hyena MG-1')!;
      const enemy = s.units.find((u) => u.callsign === 'Gray Wolf Gunner')!;
      dune.pos = { col: 5, row: 2 };
      hyena.pos = { col: 5, row: 3 };
      enemy.pos = { col: 5, row: 7 };
      s.activeUnitId = hyena.id;
      return s;
    },
    checkComplete: (s) => s.log.some((e) => e.kind === 'drone'),
  },
];
