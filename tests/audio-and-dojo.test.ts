import { describe, expect, it } from 'vitest';
import { MUSIC_MANIFEST, SFX_MANIFEST } from '../src/audio/audio';
import { DOJO_LESSONS } from '../src/engine/dojo';
import { dispatchGameAction } from '../src/engine/game';

describe('Tutorial Dojo Scenarios & Audio Manifest Integrity', () => {
  it('builds all 5 deterministic Tutorial Dojo scenarios cleanly on the real engine', () => {
    const scenarios = DOJO_LESSONS.filter((l) => l.kind === 'scenario');
    expect(scenarios).toHaveLength(5);

    for (const lesson of scenarios) {
      expect(lesson.buildState).toBeDefined();
      expect(lesson.checkComplete).toBeDefined();
      const s = lesson.buildState!();
      expect(s.units.length).toBeGreaterThanOrEqual(2);
      expect(lesson.checkComplete!(s)).toBe(false);
    }

    // Verify Lesson 2 completes when Mire Vanguard picks Melee & Locks Planning
    const l2 = DOJO_LESSONS.find((l) => l.id === 'lesson_2_timing')!;
    let s2 = l2.buildState!();
    const vanguard = s2.units.find((u) => u.callsign === 'Mire Vanguard')!;
    s2 = dispatchGameAction(s2, { type: 'SET_TIMING_DIAL', unitId: vanguard.id, timing: 'melee' });
    s2 = dispatchGameAction(s2, { type: 'LOCK_PLANNING_PHASE' });
    expect(l2.checkComplete!(s2)).toBe(true);
  });

  it('verifies KB Rule 35 multi-take SFX manifest structure (>= 2 takes per SFX family)', () => {
    expect(MUSIC_MANIFEST.length).toBe(3);
    expect(SFX_MANIFEST.length).toBe(11);
    for (const sfx of SFX_MANIFEST) {
      expect(sfx.takes.length).toBeGreaterThanOrEqual(2);
      for (const t of sfx.takes) {
        expect(t.startsWith('./audio/sfx/')).toBe(true);
      }
    }
  });
});
