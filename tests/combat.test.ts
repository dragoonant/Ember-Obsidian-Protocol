import { describe, expect, it } from 'vitest';
import {
  buildMechFromBlueprint,
  getMechPoints,
  getMechTotalDodge,
  getMechTotalElectronic,
  STARTER_SQUADS,
} from '../src/engine/catalog';
import { resolveAttack, resolveEWCounterRoll, simulateCombatOdds } from '../src/engine/combat';
import { DICE_FACES, evaluateDicePool, makeDie } from '../src/engine/dice';
import type { ActionCard, CombatantMech } from '../src/engine/types';

function makeStarterMechs(): { rdlVanguard: CombatantMech; unBreacher: CombatantMech; rdlCommand: CombatantMech; unMarksman: CombatantMech } {
  const rdlSquad = STARTER_SQUADS.find((s) => s.id === 'rdl_core_skirmish')!;
  const unSquad = STARTER_SQUADS.find((s) => s.id === 'un_core_skirmish')!;
  return {
    rdlCommand: buildMechFromBlueprint(rdlSquad.mechs[0], 'RDL'),
    rdlVanguard: buildMechFromBlueprint(rdlSquad.mechs[1], 'RDL'),
    unMarksman: buildMechFromBlueprint(unSquad.mechs[0], 'UN'),
    unBreacher: buildMechFromBlueprint(unSquad.mechs[1], 'UN'),
  };
}

describe('Starter Catalog & Squad Integrity', () => {
  it('validates both 600-pt RDL Core and UN Core starter squads', () => {
    expect(STARTER_SQUADS.length).toBe(2);
    for (const squad of STARTER_SQUADS) {
      const pilotIds = new Set<string>();
      let computed = 0;
      for (const bp of squad.mechs) {
        expect(pilotIds.has(bp.pilotId)).toBe(false);
        pilotIds.add(bp.pilotId);
        const mech = buildMechFromBlueprint(bp, squad.faction);
        const pts = getMechPoints(mech);
        expect(pts).toBe(bp.points);
        computed += pts;
      }
      for (const d of squad.drones) computed += d.points;
      expect(computed).toBe(squad.totalPoints);
      expect(computed).toBeLessThanOrEqual(600);
    }
  });

  it('has exact official d8 dice faces including Red face 6 = Hollow Light Hit (p017/p042)', () => {
    expect(DICE_FACES.yellow).toHaveLength(8);
    expect(DICE_FACES.red).toHaveLength(8);
    expect(DICE_FACES.white).toHaveLength(8);
    expect(DICE_FACES.blue).toHaveLength(8);

    // Red face index 5 (6th face) is Hollow Light Hit -> activates in OFF stance as 1 lightHit
    const redFace6 = makeDie('r6', 'red', 5);
    expect(evaluateDicePool([redFace6], 'defensive').totals.lightHit).toBe(0);
    expect(evaluateDicePool([redFace6], 'offensive').totals.lightHit).toBe(1);

    // White face index 1 is 2 Hollow Defense -> activates in DEF stance as 2 defense
    const whiteHollow = makeDie('w1', 'white', 1);
    expect(evaluateDicePool([whiteHollow], 'mobility').totals.defense).toBe(0);
    expect(evaluateDicePool([whiteHollow], 'defensive').totals.defense).toBe(2);
  });
});

describe('Rulebook v1.0 Worked Examples', () => {
  it('Rulebook p056: Shield Bash Melee with Concussion — Defense-blocked hits still count as Hit & un-offset Lightning drains Link', () => {
    const { rdlVanguard, unBreacher } = makeStarterMechs();
    rdlVanguard.stance = 'offensive';
    unBreacher.stance = 'defensive';

    const shieldBash: ActionCard = {
      id: 'test_shield_bash',
      name: 'Shield Bash',
      type: 'Melee',
      range: 0,
      yellowDice: 5,
      redDice: 0,
      description: '· Concussion',
    };

    // Attacker (OFF): [2♦, ♦, ♦, ○♦, ⚡] => 5 Light Hits, 1 Lightning
    // Defender (DEF): 4 Defense + 1 Dodge ([🛡, 🛡, 2○🛡, ↪, —]) => blocks all 5 Light Hits, 1 ⚡ leaks!
    const res = resolveAttack({
      kind: 'melee',
      attacker: rdlVanguard,
      defender: unBreacher,
      sourceSlot: 'leftArm',
      action: shieldBash,
      fixedBlackDie: 'chassis',
      fixedAttackRolls: [
        { color: 'yellow', faceIndex: 0 }, // 2♦
        { color: 'yellow', faceIndex: 2 }, // ♦
        { color: 'yellow', faceIndex: 2 }, // ♦
        { color: 'yellow', faceIndex: 4 }, // ○♦ (active in OFF)
        { color: 'yellow', faceIndex: 5 }, // ⚡
      ],
      fixedDefenseRolls: [
        { color: 'white', faceIndex: 0 }, // 🛡
        { color: 'white', faceIndex: 0 }, // 🛡
        { color: 'white', faceIndex: 1 }, // 2○🛡 (active in DEF)
        { color: 'white', faceIndex: 3 }, // ↪
        { color: 'white', faceIndex: 7 }, // blank
      ],
    });

    expect(res.attackTotals.lightHit).toBe(5);
    expect(res.attackTotals.lightning).toBe(1);
    expect(res.defenseTotals.defense).toBe(4);
    expect(res.defenseTotals.dodge).toBe(1);
    expect(res.offsets.penetration).toBe(false);
    expect(res.offsets.hit).toBe(true); // Defense-blocked damage STILL triggers Hit!
    expect(res.offsets.unoffsetLightning).toBe(1);
    expect(res.linkLostFromLightning).toBe(1);
    expect(res.updatedDefender.linkValue).toBe(unBreacher.linkValue - 1);
  });

  it('Rulebook p057: Firing Attack vs Mobility Stance — Penetration destroys Right Arm & drains 1 Link', () => {
    const { rdlVanguard, unBreacher } = makeStarterMechs();
    rdlVanguard.stance = 'defensive';
    unBreacher.stance = 'mobility';

    const singleShot: ActionCard = {
      id: 'test_single_shot',
      name: 'Single Shot',
      type: 'Firing',
      range: 6,
      yellowDice: 1,
      redDice: 3,
      description: '',
    };

    const res = resolveAttack({
      kind: 'firing',
      attacker: rdlVanguard,
      defender: unBreacher,
      sourceSlot: 'rightArm',
      action: singleShot,
      fixedBlackDie: 'rightArm',
      fixedAttackRolls: [
        { color: 'yellow', faceIndex: 2 }, // ♦
        { color: 'red', faceIndex: 0 }, // ✸
        { color: 'red', faceIndex: 0 }, // ✸
        { color: 'red', faceIndex: 0 }, // ✸
      ],
      fixedDefenseRolls: [
        { color: 'white', faceIndex: 0 }, // 🛡
        { color: 'white', faceIndex: 1 }, // 2○🛡 (inactive in MOB!)
        { color: 'white', faceIndex: 0 }, // 🛡
        { color: 'white', faceIndex: 3 }, // ↪
        { color: 'blue', faceIndex: 0 }, // ↪
        { color: 'blue', faceIndex: 5 }, // blank
        { color: 'blue', faceIndex: 5 }, // blank
        { color: 'blue', faceIndex: 5 }, // blank
        { color: 'blue', faceIndex: 5 }, // blank
      ],
    });

    expect(res.attackTotals.lightHit).toBe(1);
    expect(res.attackTotals.heavyHit).toBe(3);
    expect(res.defenseTotals.defense).toBe(2);
    expect(res.defenseTotals.dodge).toBe(2);
    expect(res.offsets.unoffsetHeavyHits).toBe(1);
    expect(res.offsets.penetration).toBe(true);
    expect(res.damageResult.becameDestroyed).toBe(true);
    expect(res.updatedDefender.parts.rightArm?.destroyed).toBe(true);
    expect(res.updatedDefender.linkValue).toBe(unBreacher.linkValue - 1);
  });

  it('Rulebook p070: Scatter-shot Surplus Damage carries ALL un-offset damaging icons to random Part and ignores cover', () => {
    const { rdlCommand, unMarksman } = makeStarterMechs();
    rdlCommand.stance = 'offensive';
    unMarksman.stance = 'defensive';

    const scatterShot: ActionCard = {
      id: 'test_scatter',
      name: 'Single Shot (Scatter)',
      type: 'Firing',
      range: 3,
      yellowDice: 2,
      redDice: 2,
      description: '· Scatter-shot',
    };

    const res = resolveAttack({
      kind: 'firing',
      attacker: rdlCommand,
      defender: unMarksman,
      sourceSlot: 'rightArm',
      action: scatterShot,
      fixedBlackDie: 'rightArm',
      fixedAttackRolls: [
        { color: 'yellow', faceIndex: 0 }, // 2♦
        { color: 'yellow', faceIndex: 0 }, // 2♦
        { color: 'red', faceIndex: 0 }, // ✸
        { color: 'red', faceIndex: 0 }, // ✸
      ],
      fixedDefenseRolls: [
        { color: 'white', faceIndex: 0 }, // 🛡
        { color: 'white', faceIndex: 0 }, // 🛡
        { color: 'white', faceIndex: 0 }, // 🛡
        { color: 'white', faceIndex: 3 }, // ↪
      ],
      fixedSurplusBlackDie: 'backpack',
      fixedSurplusDefenseRolls: [
        { color: 'white', faceIndex: 7 }, // blank
        { color: 'white', faceIndex: 7 }, // blank
        { color: 'white', faceIndex: 0 }, // 🛡
      ],
    });

    // Primary hit: 4♦ + 2✸ vs 3🛡 + 1↪ => 1♦ + 1✸ un-offset => Right Arm destroyed!
    expect(res.damageResult.becameDestroyed).toBe(true);
    expect(res.offsets.unoffsetLightHits).toBe(1);
    expect(res.offsets.unoffsetHeavyHits).toBe(1);

    // Surplus carries ALL un-offset icons (1♦ + 1✸) to Backpack (1🛡 blocks 1♦, 1✸ penetrates!)
    expect(res.surplus).toBeDefined();
    expect(res.surplus?.carriedLightHits).toBe(1);
    expect(res.surplus?.carriedHeavyHits).toBe(1);
    expect(res.surplus?.targetSlot).toBe('backpack');
    expect(res.surplus?.damageResult.becameDestroyed).toBe(true);
    expect(res.updatedDefender.parts.rightArm?.destroyed).toBe(true);
    expect(res.updatedDefender.parts.backpack?.destroyed).toBe(true);
    expect(res.totalLinkLost).toBe(2);
    expect(res.updatedDefender.linkValue).toBe(unMarksman.linkValue - 2);
  });

  it('Rulebook p074: Electronic Warfare Counter-roll — OFF hollow ♦ counts, tied ⚡ broken by ♦, exact ties go to Initiator', () => {
    const { rdlCommand, unMarksman } = makeStarterMechs();
    rdlCommand.stance = 'offensive';
    unMarksman.stance = 'mobility';

    // Initiator: 5Y [2♦, ○♦(active!), ⚡, —, —] => 1⚡, 3♦
    // Responder: 3Y [♦, ♦, ⚡] => 1⚡, 2♦
    const res = resolveEWCounterRoll({
      initiator: rdlCommand,
      responder: unMarksman,
      fixedInitiatorRolls: [0, 4, 5, 7, 7],
      fixedResponderRolls: [2, 2, 5],
    });

    expect(res.initiatorLightning).toBe(1);
    expect(res.initiatorLightHits).toBe(3);
    expect(res.responderLightning).toBe(1);
    expect(res.responderLightHits).toBe(2);
    expect(res.initiatorSucceeded).toBe(true);

    // Exact tie => Initiator still succeeds (Rule 4.11.2)
    const tie = resolveEWCounterRoll({
      initiator: rdlCommand,
      responder: unMarksman,
      fixedInitiatorRolls: [2, 2, 5],
      fixedResponderRolls: [2, 2, 5],
    });
    expect(tie.initiatorSucceeded).toBe(true);
    expect(getMechTotalElectronic(unMarksman)).toBeGreaterThan(0);
  });
});

describe('Critical Combat Edge Cases', () => {
  it('enforces Focus Link >= 2 self-spend floor and triggers Shutdown when opponent drops Link to 0', () => {
    const { rdlVanguard, unBreacher } = makeStarterMechs();
    rdlVanguard.linkValue = 1; // Cannot voluntarily spend Focus!
    unBreacher.linkValue = 1; // Opponent destroying a part CAN drop Link to 0 => Shutdown!

    const shot: ActionCard = {
      id: 'shot',
      name: 'Railgun',
      type: 'Firing',
      range: 8,
      yellowDice: 0,
      redDice: 3,
      description: '',
    };

    const res = resolveAttack({
      kind: 'firing',
      attacker: rdlVanguard,
      defender: unBreacher,
      sourceSlot: 'rightArm',
      action: shot,
      attackerFocusIndices: 'auto',
      defenderFocusIndices: 'auto',
      fixedBlackDie: 'rightArm',
      fixedAttackRolls: [
        { color: 'red', faceIndex: 0 }, // ✸
        { color: 'red', faceIndex: 7 }, // 👁 (would be auto-rerolled if Focus were legal)
        { color: 'red', faceIndex: 7 },
      ],
      fixedDefenseRolls: [{ color: 'white', faceIndex: 7 }],
    });

    expect(res.attackerUsedFocus).toBe(false);
    expect(res.defenderUsedFocus).toBe(false);
    expect(res.updatedAttacker.linkValue).toBe(1);
    expect(res.updatedDefender.linkValue).toBe(0);
    expect(res.updatedDefender.stance).toBe('shutdown');
    expect(res.damageResult.triggeredShutdown).toBe(true);
  });

  it('enforces White Dice floor = 1 even under massive Armor Piercing + Fragile', () => {
    const { rdlVanguard, unMarksman } = makeStarterMechs();
    unMarksman.fragileTokens = 4;

    const rail: ActionCard = {
      id: 'ap_rail',
      name: 'Piercing Rail',
      type: 'Firing',
      range: 8,
      yellowDice: 0,
      redDice: 2,
      description: '· Armor Piercing 5',
    };

    const res = resolveAttack({
      kind: 'firing',
      attacker: rdlVanguard,
      defender: unMarksman,
      sourceSlot: 'rightArm',
      action: rail,
      fixedBlackDie: 'rightArm',
      seed: 42,
    });

    const whiteCount = res.defenseDice.filter((d) => d.color === 'white').length;
    expect(whiteCount).toBe(1);
  });

  it('applies Suppression BEFORE rolls (strips Mobility Blue Dice and activates Defensive White Hollows)', () => {
    const { rdlVanguard, unMarksman } = makeStarterMechs();
    unMarksman.stance = 'mobility';
    expect(getMechTotalDodge(unMarksman)).toBeGreaterThan(0);

    const suppressiveFire: ActionCard = {
      id: 'supp',
      name: 'Suppressive Burst',
      type: 'Firing',
      range: 5,
      yellowDice: 3,
      redDice: 0,
      description: '· Suppression',
    };

    const res = resolveAttack({
      kind: 'firing',
      attacker: rdlVanguard,
      defender: unMarksman,
      sourceSlot: 'rightArm',
      action: suppressiveFire,
      fixedBlackDie: 'torso',
      seed: 77,
    });

    expect(res.suppressionApplied).toBe(true);
    expect(res.defenderStanceEffective).toBe('defensive');
    expect(res.defenseDice.filter((d) => d.color === 'blue')).toHaveLength(0);
  });

  it('switches Torso Defense from Armor to Structure after Damaged Token, then destroys Mech on 2nd Penetration', () => {
    const { rdlVanguard, unMarksman } = makeStarterMechs();
    unMarksman.stance = 'defensive';
    const torsoCard = unMarksman.parts.torso!.card; // Caracal: Armor 4, Structure 4 (let's check RDL Mire: Armor 6, Structure 2)
    rdlVanguard.stance = 'defensive';
    const mireTorso = rdlVanguard.parts.torso!.card; // RT-06 Mire: Armor 6, Structure 2
    expect(mireTorso.armor).toBe(6);
    expect(mireTorso.structure).toBe(2);
    expect(torsoCard.armor).toBeGreaterThan(0);

    const hitAction: ActionCard = {
      id: 'sniper',
      name: 'Sniper Shot',
      type: 'Firing',
      range: 8,
      yellowDice: 0,
      redDice: 2,
      description: '· Snipe',
    };

    // 1st Penetration -> Damaged Token (Torso survives!)
    const hit1 = resolveAttack({
      kind: 'firing',
      attacker: unMarksman,
      defender: rdlVanguard,
      sourceSlot: 'rightArm',
      action: hitAction,
      attackerDesignatedSlot: 'torso',
      fixedAttackRolls: [{ color: 'red', faceIndex: 0 }],
      fixedDefenseRolls: [{ color: 'white', faceIndex: 7 }],
    });
    expect(hit1.damageResult.becameDamaged).toBe(true);
    expect(hit1.damageResult.mechDestroyed).toBe(false);
    expect(hit1.updatedDefender.parts.torso?.damaged).toBe(true);

    // 2nd Attack rolls Structure (2W) instead of Armor (6W)
    const hit2 = resolveAttack({
      kind: 'firing',
      attacker: unMarksman,
      defender: hit1.updatedDefender,
      sourceSlot: 'rightArm',
      action: hitAction,
      attackerDesignatedSlot: 'torso',
      seed: 101,
    });
    expect(hit2.defenseDice.filter((d) => d.color === 'white')).toHaveLength(mireTorso.structure);

    // Forced Penetration on already-Damaged Torso -> Mech Destroyed!
    const kill = resolveAttack({
      kind: 'firing',
      attacker: unMarksman,
      defender: hit1.updatedDefender,
      sourceSlot: 'rightArm',
      action: hitAction,
      attackerDesignatedSlot: 'torso',
      fixedAttackRolls: [{ color: 'red', faceIndex: 0 }],
      fixedDefenseRolls: [{ color: 'white', faceIndex: 7 }],
    });
    expect(kill.damageResult.becameDestroyed).toBe(true);
    expect(kill.damageResult.mechDestroyed).toBe(true);
  });

  it('handles contested Parry (Snipe vs Parry rolls Black Die; Parry dice only granted if matched)', () => {
    const { rdlVanguard, unBreacher } = makeStarterMechs();
    // unBreacher leftArm is S9 Meteor Shield + M5 Pile Bunker (Parry 2)
    expect(unBreacher.parts.leftArm!.card.parry).toBe(2);

    const snipeMelee: ActionCard = {
      id: 'snipe_melee',
      name: 'Precision Thrust',
      type: 'Melee',
      range: 0,
      yellowDice: 2,
      redDice: 1,
      description: '· Snipe',
    };

    // Contested roll misses leftArm (lands on torso) -> NO Parry bonus!
    const missed = resolveAttack({
      kind: 'melee',
      attacker: rdlVanguard,
      defender: unBreacher,
      sourceSlot: 'leftArm',
      action: snipeMelee,
      attackerDesignatedSlot: 'torso',
      defenderParrySlot: 'leftArm',
      fixedBlackDie: 'torso',
      seed: 12,
    });
    expect(missed.parryContestedFailed).toBe(true);
    expect(missed.parryGrantedDice).toBe(0);

    // Contested roll hits leftArm -> Parry +2 White granted!
    const matched = resolveAttack({
      kind: 'melee',
      attacker: rdlVanguard,
      defender: unBreacher,
      sourceSlot: 'leftArm',
      action: snipeMelee,
      attackerDesignatedSlot: 'torso',
      defenderParrySlot: 'leftArm',
      fixedBlackDie: 'leftArm',
      seed: 12,
    });
    expect(matched.parryContestedFailed).toBe(false);
    expect(matched.parryGrantedDice).toBe(2);
    expect(matched.defenseDice.filter((d) => d.color === 'white')).toHaveLength(
      unBreacher.parts.leftArm!.card.armor + 2
    );
  });

  it('computes fast Monte Carlo combat odds deterministically', () => {
    const { rdlCommand, unMarksman } = makeStarterMechs();
    const rifle = rdlCommand.parts.rightArm!.card.actions[0];
    const odds = simulateCombatOdds(
      {
        kind: 'firing',
        attacker: rdlCommand,
        defender: unMarksman,
        sourceSlot: 'rightArm',
        action: rifle,
      },
      500,
      999
    );
    expect(odds.trials).toBe(500);
    expect(odds.penetrationRate).toBeGreaterThanOrEqual(0);
    expect(odds.penetrationRate).toBeLessThanOrEqual(1);
    expect(odds.hitRate).toBeGreaterThanOrEqual(odds.penetrationRate);
  });
});
