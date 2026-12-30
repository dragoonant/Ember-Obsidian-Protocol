import {
  cloneMech,
  getMechRemainingPartCount,
  getMechTotalDodge,
  getMechTotalElectronic,
  parseActionKeywords,
} from './catalog';
import {
  createSeededRng,
  evaluateDicePool,
  formatDieFace,
  makeDie,
  pickAutoAttackFocusIndices,
  pickAutoDefenseFocusIndices,
  rerollDiceIndices,
  rollBlackDie,
  rollDie,
  type ExchangeOptions,
  type RngFn,
} from './dice';
import type {
  AttackInput,
  AttackResolution,
  CombatantMech,
  CombatOddsSummary,
  CombatStepLog,
  EffectiveIconCount,
  EWCounterRollInput,
  EWCounterRollResult,
  OffsetBreakdown,
  ParsedKeywords,
  PartDamageResult,
  PartSlot,
  RolledDie,
  SurplusResolution,
} from './types';

/**
 * Optimal Defender Icon Offsetting per Rulebook Section 4.4.1 (p055):
 * - 1 [Defense] offsets 1 [Light Hit] ONLY.
 * - 1 [Dodge] offsets 1 of ANY icon (Heavy Hit, Light Hit, Lightning, Eye).
 * - Penetration occurs if ANY damaging icon (Heavy Hit, Light Hit, or Wrecking Lightning) is un-offset.
 * - On-Hit triggers if ANY damage was NOT offset by [Dodge] (Defense-blocked hits still trigger On-Hit!).
 */
export function computeOptimalOffsets(
  attackTotals: EffectiveIconCount,
  defenseTotals: EffectiveIconCount,
  keywords: Pick<ParsedKeywords, 'concussion' | 'wrecking'>
): OffsetBreakdown {
  const lightTotal = attackTotals.lightHit;
  const heavyTotal = attackTotals.heavyHit;
  const lightningTotal = attackTotals.lightning;
  const eyeTotal = attackTotals.eye;

  let defLeft = defenseTotals.defense;
  let dodgeLeft = defenseTotals.dodge;

  // 1. Spend Defense shields strictly on Light Hits
  const defenseUsedOnLight = Math.min(defLeft, lightTotal);
  defLeft -= defenseUsedOnLight;
  let remLight = lightTotal - defenseUsedOnLight;

  // 2. Spend Dodge on Heavy Hits first (Defense cannot block Heavy Hits!)
  const dodgeUsedOnHeavy = Math.min(dodgeLeft, heavyTotal);
  dodgeLeft -= dodgeUsedOnHeavy;
  const remHeavy = heavyTotal - dodgeUsedOnHeavy;

  // 3. Spend remaining Dodge on unblocked Light Hits (preventing Penetration)
  const dodgeUsedOnLight = Math.min(dodgeLeft, remLight);
  dodgeLeft -= dodgeUsedOnLight;
  remLight -= dodgeUsedOnLight;

  // 4. Spend remaining Dodge on threatening Lightning (Wrecking causes damage; Concussion drains Link)
  let remLightning = lightningTotal;
  let dodgeUsedOnLightning = 0;
  if (dodgeLeft > 0 && (keywords.wrecking || keywords.concussion || remLightning > 0)) {
    dodgeUsedOnLightning = Math.min(dodgeLeft, remLightning);
    dodgeLeft -= dodgeUsedOnLightning;
    remLightning -= dodgeUsedOnLightning;
  }

  // 5. Spend remaining Dodge on Eye icons
  const dodgeUsedOnEye = Math.min(dodgeLeft, eyeTotal);
  dodgeLeft -= dodgeUsedOnEye;
  const remEye = eyeTotal - dodgeUsedOnEye;

  const wreckingDamageRemaining = keywords.wrecking ? remLightning : 0;
  const totalUnoffsetDamage = remLight + remHeavy + wreckingDamageRemaining;

  // Per 4.4.1 p055: On-Hit triggers if ANY damage was not offset by Dodge
  // (damage offset by Defense STILL triggers On-Hit!).
  const totalAttackDamage = lightTotal + heavyTotal + (keywords.wrecking ? lightningTotal : 0);
  const damageOffsetByDodge =
    dodgeUsedOnHeavy + dodgeUsedOnLight + (keywords.wrecking ? dodgeUsedOnLightning : 0);
  const damageNotOffsetByDodge = Math.max(0, totalAttackDamage - damageOffsetByDodge);

  return {
    lightHitsTotal: lightTotal,
    heavyHitsTotal: heavyTotal,
    lightningTotal,
    eyeTotal,
    defenseAvailable: defenseTotals.defense,
    dodgeAvailable: defenseTotals.dodge,
    defenseUsedOnLight,
    dodgeUsedOnHeavy,
    dodgeUsedOnLight,
    dodgeUsedOnLightning,
    dodgeUsedOnEye,
    unoffsetLightHits: remLight,
    unoffsetHeavyHits: remHeavy,
    unoffsetLightning: remLightning,
    unoffsetEye: remEye,
    damageOffsetByDefense: defenseUsedOnLight,
    damageNotOffsetByDodge,
    penetration: totalUnoffsetDamage > 0,
    hit: damageNotOffsetByDodge > 0,
  };
}

/**
 * Resolves a rolled Black Die onto a Defender Mech per Rulebook 4.4.1:
 * - 'any' => Attacker chooses (defaults to 'torso' if no attacker preference given)
 * - Unequipped or already Destroyed part => automatically becomes 'torso'.
 */
export function resolveBlackDieTarget(
  defender: CombatantMech,
  blackDie: PartSlot | 'any',
  attackerAnyChoice: PartSlot = 'torso'
): PartSlot {
  const chosen: PartSlot = blackDie === 'any' ? attackerAnyChoice : blackDie;
  const part = defender.parts[chosen];
  if (!part || part.destroyed) {
    return 'torso';
  }
  return chosen;
}

/**
 * Applies Penetration to a Mech Part per Rulebook Sections 4.4.3, 4.4.4, and 6.3.1 (Repaired).
 */
export function applyPartPenetration(
  defender: CombatantMech,
  targetSlot: PartSlot,
  penetration: boolean,
  isRepairedInstantKill = false
): PartDamageResult {
  const part = defender.parts[targetSlot];
  if (!part) {
    return {
      targetSlot,
      targetPartName: targetSlot,
      wasRepairedInstantKill: false,
      penetration: false,
      becameDamaged: false,
      becameDestroyed: false,
      mechDestroyed: false,
      integrityLoss: false,
      linkLostFromDestruction: 0,
      triggeredShutdown: false,
    };
  }

  if (!penetration && !isRepairedInstantKill) {
    return {
      targetSlot,
      targetPartName: part.card.name,
      wasRepairedInstantKill: false,
      penetration: false,
      becameDamaged: false,
      becameDestroyed: false,
      mechDestroyed: false,
      integrityLoss: getMechRemainingPartCount(defender) <= 2,
      linkLostFromDestruction: 0,
      triggeredShutdown: false,
    };
  }

  let becameDamaged = false;
  let becameDestroyed = false;

  if (isRepairedInstantKill || part.repaired) {
    // Rulebook 6.3.1: Repaired part is Destroyed immediately without Defense Roll
    part.destroyed = true;
    part.repaired = false;
    becameDestroyed = true;
  } else if (part.card.structure <= 0 || part.damaged) {
    // Rulebook 4.4.3: No Structure Value OR already Damaged => Destroyed!
    part.destroyed = true;
    becameDestroyed = true;
  } else {
    // Rulebook 4.4.3: Has Structure Value and undamaged => gains Damaged Token
    part.damaged = true;
    becameDamaged = true;
  }

  let mechDestroyed = false;
  let linkLostFromDestruction = 0;
  let triggeredShutdown = false;

  if (becameDestroyed) {
    if (targetSlot === 'torso') {
      // Rulebook 4.4.4: Torso Destroyed => Mech immediately removed
      mechDestroyed = true;
    } else {
      // Rulebook 4.4.4: Non-Torso Destroyed => -1 Link; if Link hits 0 => Shutdown
      linkLostFromDestruction = 1;
      defender.linkValue = Math.max(0, defender.linkValue - 1);
      if (defender.linkValue === 0 && defender.stance !== 'shutdown') {
        defender.stance = 'shutdown';
        triggeredShutdown = true;
      }
    }
  }

  const integrityLoss = !mechDestroyed && getMechRemainingPartCount(defender) <= 2;

  return {
    targetSlot,
    targetPartName: part.card.name,
    wasRepairedInstantKill: isRepairedInstantKill,
    penetration: true,
    becameDamaged,
    becameDestroyed,
    mechDestroyed,
    integrityLoss,
    linkLostFromDestruction,
    triggeredShutdown,
  };
}

/**
 * Resolves a complete Attack (Firing, Melee, or Explosion) faithfully following
 * Rulebook Sections 4.1, 4.4, 4.5, 4.6, 4.7.6, 4.8, and 4.10.
 */
export function resolveAttack(input: AttackInput): AttackResolution {
  const rng: RngFn = input.seed !== undefined ? createSeededRng(input.seed) : Math.random;
  const attacker = cloneMech(input.attacker);
  const defender = cloneMech(input.defender);
  const steps: CombatStepLog[] = [];

  const keywords = parseActionKeywords(input.action, input.keywordOverrides);

  // Step 0: Suppression timing (Rulebook 4.1 p042: Stance-changing effects apply FIRST, before Attack Roll!)
  let suppressionApplied = false;
  if (keywords.suppression && defender.stance !== 'shutdown' && defender.stance !== 'defensive') {
    defender.stance = 'defensive';
    suppressionApplied = true;
    steps.push({
      step: '0. Stance Effect',
      title: 'Suppression Applied',
      detail: `${defender.callsign} is forced into Defensive Stance before rolls (Rule 4.1).`,
    });
  }

  // Step 2: Determine Target Part (Rulebook 4.4.1 / 4.5.1 / 4.6.1 / 4.6.3)
  let blackDieRoll: PartSlot | 'any' | undefined;
  let targetSlot: PartSlot;
  let parryGrantedDice = 0;
  let parryContestedFailed = false;

  const isShutdown = defender.stance === 'shutdown';
  const isBackAttack = Boolean(input.backAttack);
  const canAttackerDesignate =
    isShutdown || isBackAttack || keywords.snipe || Boolean(input.attackerDesignatedSlot);
  const attackerPreferredSlot: PartSlot = input.attackerDesignatedSlot ?? 'torso';

  // Parry only valid in Melee when NOT Shutdown and NOT Back Attack
  const validParrySlot =
    input.kind === 'melee' &&
    !isShutdown &&
    !isBackAttack &&
    input.defenderParrySlot &&
    defender.parts[input.defenderParrySlot] &&
    !defender.parts[input.defenderParrySlot]!.destroyed &&
    defender.parts[input.defenderParrySlot]!.card.parry > 0
      ? input.defenderParrySlot
      : null;

  const defenderRequestedSlot =
    !isShutdown && !isBackAttack
      ? (validParrySlot ?? input.defenderDesignatedSlot ?? null)
      : null;

  if (isShutdown || isBackAttack) {
    targetSlot = resolveBlackDieTarget(defender, attackerPreferredSlot);
    steps.push({
      step: '2. Target Part',
      title: isShutdown ? 'Shutdown — Attacker Designates' : 'Back Attack — Attacker Designates',
      detail: `Attacker directly designates ${defender.parts[targetSlot]?.card.name ?? targetSlot} (Parry disabled).`,
    });
  } else if (canAttackerDesignate && !defenderRequestedSlot) {
    targetSlot = resolveBlackDieTarget(defender, attackerPreferredSlot);
    steps.push({
      step: '2. Target Part',
      title: keywords.snipe ? 'Snipe — Attacker Designates' : 'Attacker Designates',
      detail: `Attacker designates ${defender.parts[targetSlot]?.card.name ?? targetSlot}.`,
    });
  } else if (!canAttackerDesignate && defenderRequestedSlot) {
    targetSlot = resolveBlackDieTarget(defender, defenderRequestedSlot);
    if (validParrySlot && targetSlot === validParrySlot) {
      parryGrantedDice = defender.parts[validParrySlot]!.card.parry;
    }
    steps.push({
      step: '2. Target Part',
      title: validParrySlot ? `Parry Declared (+${parryGrantedDice} White)` : 'Defender Designates',
      detail: `Defender redirects attack to ${defender.parts[targetSlot]?.card.name ?? targetSlot}.`,
    });
  } else {
    // Neither OR both can designate => Black Die (Rule 4.5.1 / 4.6.1 / 4.6.3)
    blackDieRoll = input.fixedBlackDie ?? rollBlackDie(rng);
    targetSlot = resolveBlackDieTarget(defender, blackDieRoll, attackerPreferredSlot);
    if (validParrySlot) {
      if (targetSlot === validParrySlot) {
        parryGrantedDice = defender.parts[validParrySlot]!.card.parry;
      } else {
        parryContestedFailed = true;
      }
    }
    const contestedNote =
      canAttackerDesignate && defenderRequestedSlot ? ' (Contested designation → Black Die)' : '';
    const parryNote = validParrySlot
      ? parryContestedFailed
        ? ` — Contested Parry missed (rolled ${blackDieRoll}, needed ${validParrySlot})`
        : ` — Contested Parry matched (+${parryGrantedDice} White)`
      : '';
    steps.push({
      step: '2. Target Part',
      title: `Black Die → ${blackDieRoll.toUpperCase()}${contestedNote}`,
      detail: `Resolved to ${defender.parts[targetSlot]?.card.name ?? targetSlot} (${targetSlot})${parryNote}.`,
    });
  }

  const targetPart = defender.parts[targetSlot];

  // Check Repaired Token instant-destruction rule (Section 6.3.1)
  if (targetPart?.repaired) {
    const damageResult = applyPartPenetration(defender, targetSlot, true, true);
    steps.push({
      step: '4. Repaired Part',
      title: 'Emergency Repair Shattered',
      detail: `${targetPart.card.name} bore a Repaired Token — no Defense Roll is made; immediately Destroyed (Rule 6.3.1).`,
    });
    const emptyTotals: EffectiveIconCount = {
      lightHit: 0,
      heavyHit: 0,
      defense: 0,
      dodge: 0,
      lightning: 0,
      eye: 0,
      inactiveHollow: 0,
    };
    const instantOffsets: OffsetBreakdown = {
      lightHitsTotal: 0,
      heavyHitsTotal: 0,
      lightningTotal: 0,
      eyeTotal: 0,
      defenseAvailable: 0,
      dodgeAvailable: 0,
      defenseUsedOnLight: 0,
      dodgeUsedOnHeavy: 0,
      dodgeUsedOnLight: 0,
      dodgeUsedOnLightning: 0,
      dodgeUsedOnEye: 0,
      unoffsetLightHits: 0,
      unoffsetHeavyHits: 0,
      unoffsetLightning: 0,
      unoffsetEye: 0,
      damageOffsetByDefense: 0,
      damageNotOffsetByDodge: 0,
      penetration: true,
      hit: true,
    };
    return {
      kind: input.kind,
      keywords,
      suppressionApplied,
      defenderStanceEffective: defender.stance,
      blackDieRoll,
      targetSlot,
      parryGrantedDice: 0,
      parryContestedFailed,
      attackDice: [],
      defenseDice: [],
      attackerUsedFocus: false,
      defenderUsedFocus: false,
      attackTotals: emptyTotals,
      defenseTotals: emptyTotals,
      offsets: instantOffsets,
      damageResult,
      linkLostFromLightning: 0,
      totalLinkLost: damageResult.linkLostFromDestruction,
      updatedAttacker: attacker,
      updatedDefender: defender,
      steps,
    };
  }

  // Step 3: Attack Roll
  let attackDice: RolledDie[] = [];
  if (input.fixedAttackRolls) {
    attackDice = input.fixedAttackRolls.map((r, i) => makeDie(`atk-${i}`, r.color, r.faceIndex));
  } else {
    const yellowCount = Math.max(0, input.action.yellowDice + (input.bonusYellowDice ?? 0));
    const redCount = Math.max(0, input.action.redDice + (input.bonusRedDice ?? 0));
    for (let i = 0; i < yellowCount; i++) attackDice.push(rollDie(`atk-y-${i}`, 'yellow', rng));
    for (let i = 0; i < redCount; i++) attackDice.push(rollDie(`atk-r-${i}`, 'red', rng));
  }

  steps.push({
    step: '3. Attack Roll',
    title: `${attackDice.filter((d) => d.color === 'yellow').length}Y + ${attackDice.filter((d) => d.color === 'red').length}R (${attacker.stance.toUpperCase()})`,
    detail: attackDice.map((d) => `${d.color[0].toUpperCase()}[${formatDieFace(d.face, attacker.stance, d.color)}]`).join(' '),
  });

  // Step 4: Defense Roll
  let defenseDice: RolledDie[] = [];
  if (input.fixedDefenseRolls) {
    defenseDice = input.fixedDefenseRolls.map((r, i) => makeDie(`def-${i}`, r.color, r.faceIndex));
  } else {
    const baseWhite = targetPart
      ? targetPart.damaged
        ? targetPart.card.structure
        : targetPart.card.armor
      : 1;
    const terrainWhite = input.kind === 'firing' && input.terrainProtection ? 2 : 0;
    const unitWhite = input.kind === 'firing' && input.unitProtection ? 2 : 0;
    const parryWhite = parryGrantedDice;
    const rawWhite =
      baseWhite +
      terrainWhite +
      unitWhite +
      parryWhite +
      (input.bonusWhiteDice ?? 0) -
      keywords.armorPiercing -
      defender.fragileTokens;

    // Rulebook 4.4.1 (p054): White Dice cannot be reduced below 1!
    const whiteCount = Math.max(1, rawWhite);

    // Rulebook 4.1 & 6.3.2: Mobility adds Blue = Dodge Value, UNLESS Immobilized!
    const blueCount =
      defender.stance === 'mobility' && !defender.immobilized
        ? Math.max(0, getMechTotalDodge(defender) + (input.bonusBlueDice ?? 0))
        : 0;

    for (let i = 0; i < whiteCount; i++) defenseDice.push(rollDie(`def-w-${i}`, 'white', rng));
    for (let i = 0; i < blueCount; i++) defenseDice.push(rollDie(`def-b-${i}`, 'blue', rng));
  }

  steps.push({
    step: '4. Defense Roll',
    title: `${defenseDice.filter((d) => d.color === 'white').length}W + ${defenseDice.filter((d) => d.color === 'blue').length}B (${defender.stance.toUpperCase()})`,
    detail: defenseDice.map((d) => `${d.color[0].toUpperCase()}[${formatDieFace(d.face, defender.stance, d.color)}]`).join(' '),
  });

  // Step 5: Focus (Rulebook 4.10: Must have Link >= 2 to voluntarily spend 1 Link!)
  let attackerUsedFocus = false;
  let defenderUsedFocus = false;

  const wantAttackLightning =
    keywords.concussion ||
    keywords.wrecking ||
    keywords.pulseWeapon ||
    (keywords.ionWeapon && defender.fragileTokens > 0);

  if (input.attackerFocusIndices && attacker.linkValue >= 2 && input.kind !== 'explosion') {
    const indices =
      input.attackerFocusIndices === 'auto'
        ? pickAutoAttackFocusIndices(attackDice, attacker.stance, wantAttackLightning)
        : input.attackerFocusIndices;
    if (indices.length > 0) {
      const res = rerollDiceIndices(attackDice, indices, rng);
      if (res.rerolledCount > 0) {
        attackDice = res.dice;
        attacker.linkValue -= 1;
        attackerUsedFocus = true;
        steps.push({
          step: '5. Focus (Attacker)',
          title: `Spent 1 Link (→ ${attacker.linkValue}), rerolled ${res.rerolledCount} dice`,
          detail: attackDice.map((d) => `${d.color[0].toUpperCase()}[${formatDieFace(d.face, attacker.stance, d.color)}]`).join(' '),
        });
      }
    }
  }

  const lowProfileFiring = input.kind === 'firing' && defender.lowProfile;
  if (input.defenderFocusIndices && defender.linkValue >= 2) {
    const indices =
      input.defenderFocusIndices === 'auto'
        ? pickAutoDefenseFocusIndices(defenseDice, defender.stance, lowProfileFiring, defender.kcArmorCharged)
        : input.defenderFocusIndices;
    if (indices.length > 0) {
      const res = rerollDiceIndices(defenseDice, indices, rng);
      if (res.rerolledCount > 0) {
        defenseDice = res.dice;
        defender.linkValue -= 1;
        defenderUsedFocus = true;
        steps.push({
          step: '5. Focus (Defender)',
          title: `Spent 1 Link (→ ${defender.linkValue}), rerolled ${res.rerolledCount} dice`,
          detail: defenseDice.map((d) => `${d.color[0].toUpperCase()}[${formatDieFace(d.face, defender.stance, d.color)}]`).join(' '),
        });
      }
    }
  }

  // Step 6.1: Evaluate Stances & Exchanges (Attacker first, then Defender)
  const atkExchanges: ExchangeOptions = {
    attackLightningToHeavy: keywords.pulseWeapon || (keywords.ionWeapon && defender.fragileTokens > 0),
  };
  const defExchanges: ExchangeOptions = {
    defenseEyeToDodge: lowProfileFiring,
    defenseLightningToDefense: defender.kcArmorCharged,
  };

  const evalAtk = evaluateDicePool(attackDice, attacker.stance, atkExchanges);
  attackDice = evalAtk.dice;
  const evalDef = evaluateDicePool(defenseDice, defender.stance, defExchanges);
  defenseDice = evalDef.dice;

  // Step 6.2: Optimal Offsets
  const offsets = computeOptimalOffsets(evalAtk.totals, evalDef.totals, keywords);

  steps.push({
    step: '6. Resolution',
    title: offsets.penetration
      ? `PENETRATION! (${offsets.unoffsetHeavyHits}✸ + ${offsets.unoffsetLightHits}♦ un-offset)`
      : offsets.hit
        ? 'HIT — Blocked by Armor (No Penetration)'
        : 'EVADED / NO DAMAGE',
    detail: `Attack: ${evalAtk.totals.heavyHit}✸ ${evalAtk.totals.lightHit}♦ ${evalAtk.totals.lightning}⚡ | Defense: ${evalDef.totals.defense}🛡 ${evalDef.totals.dodge}↪ → Remaining: ${offsets.unoffsetHeavyHits}✸ ${offsets.unoffsetLightHits}♦ ${offsets.unoffsetLightning}⚡`,
  });

  // Step 6.3: Apply Penetration & Part Destruction
  const damageResult = applyPartPenetration(defender, targetSlot, offsets.penetration);

  if (damageResult.becameDestroyed) {
    steps.push({
      step: '6.3 Damage',
      title: `${damageResult.targetPartName} DESTROYED!`,
      detail: damageResult.mechDestroyed
        ? `Torso destroyed — ${defender.callsign} is eliminated from the board!`
        : `Part flipped face-down, -1 Link (→ ${defender.linkValue})${damageResult.triggeredShutdown ? ' → SHUTDOWN!' : ''}${damageResult.integrityLoss ? ' [INTEGRITY LOSS ≤2 Parts]' : ''}.`,
    });
  } else if (damageResult.becameDamaged) {
    steps.push({
      step: '6.3 Damage',
      title: `${damageResult.targetPartName} DAMAGED`,
      detail: `Gains Damaged Token — future Defense Rolls use Structure (${targetPart?.card.structure ?? 0}W) instead of Armor (${targetPart?.card.armor ?? 0}W).`,
    });
  }

  // Step 6.4–6.5: On-Hit & Lightning Effects (Concussion, Wrecking, Fragile, etc.)
  let linkLostFromLightning = 0;
  if ((keywords.concussion || keywords.wrecking) && offsets.unoffsetLightning > 0 && !damageResult.mechDestroyed) {
    linkLostFromLightning = offsets.unoffsetLightning;
    defender.linkValue = Math.max(0, defender.linkValue - linkLostFromLightning);
    let shutNote = '';
    if (defender.linkValue === 0 && defender.stance !== 'shutdown') {
      defender.stance = 'shutdown';
      shutNote = ' → SHUTDOWN!';
    }
    steps.push({
      step: '6.5 Lightning',
      title: `${keywords.wrecking ? 'Wrecking' : 'Concussion'} Triggered`,
      detail: `${offsets.unoffsetLightning} un-offset ⚡ reduced ${defender.callsign}'s Link by ${linkLostFromLightning} (→ ${defender.linkValue})${shutNote}.`,
    });
  }

  if (offsets.hit && !damageResult.mechDestroyed) {
    if (keywords.fragileOnHit > 0) {
      defender.fragileTokens += keywords.fragileOnHit;
      steps.push({
        step: '6.4 On-Hit',
        title: `Inflicted +${keywords.fragileOnHit} Fragile Token`,
        detail: `${defender.callsign} now has ${defender.fragileTokens} Fragile Token(s) (-${defender.fragileTokens}W Defense).`,
      });
    }
    if (keywords.immobilizeOnHit) {
      defender.immobilized = true;
      steps.push({
        step: '6.4 On-Hit',
        title: 'Inflicted Immobilized Token',
        detail: `${defender.callsign} cannot Move/Maneuver or roll Blue Dodge dice.`,
      });
    }
    if (keywords.fireControlJamOnHit) {
      defender.fireControlJammed = true;
      steps.push({
        step: '6.4 On-Hit',
        title: 'Inflicted Fire Control Interference',
        detail: `${defender.callsign} cannot perform Firing Actions or Interception.`,
      });
    }
  }

  // Step 7: Surplus Damage (Rulebook Section 4.8 — ALL un-offset damaging icons carry over!)
  let surplus: SurplusResolution | undefined;
  const carriedLight = offsets.unoffsetLightHits;
  const carriedHeavy = offsets.unoffsetHeavyHits;
  const surplusKeyword: 'scatter-shot' | 'mutilation' | 'cleaving' | null = keywords.scatterShot
    ? 'scatter-shot'
    : keywords.mutilation
      ? 'mutilation'
      : keywords.cleaving
        ? 'cleaving'
        : null;

  if (
    surplusKeyword &&
    offsets.penetration &&
    !damageResult.mechDestroyed &&
    carriedLight + carriedHeavy > 0
  ) {
    let surplusBlackDie: PartSlot | 'any' | undefined;
    let surplusSlot: PartSlot;

    if (surplusKeyword === 'mutilation') {
      // Mutilation resolves against the Structure of the target Part (if still intact & damaged)
      surplusSlot = targetSlot;
    } else {
      // Scatter-shot / Cleaving: random Part via Black Die (Shutdown => Attacker chooses)
      if (defender.stance === 'shutdown') {
        surplusSlot = resolveBlackDieTarget(defender, attackerPreferredSlot);
      } else {
        surplusBlackDie = input.fixedSurplusBlackDie ?? rollBlackDie(rng);
        surplusSlot = resolveBlackDieTarget(defender, surplusBlackDie, attackerPreferredSlot);
      }
    }

    const sPart = defender.parts[surplusSlot];
    if (sPart && !sPart.destroyed) {
      let sDefDice: RolledDie[] = [];
      if (input.fixedSurplusDefenseRolls) {
        sDefDice = input.fixedSurplusDefenseRolls.map((r, i) => makeDie(`sdef-${i}`, r.color, r.faceIndex));
      } else {
        // Rulebook 4.8.1: NO Terrain Protection, NO Unit Protection, NO Parry!
        const sBaseWhite = sPart.damaged ? sPart.card.structure : sPart.card.armor;
        const sWhite = Math.max(1, sBaseWhite - defender.fragileTokens);
        const sBlue =
          defender.stance === 'mobility' && !defender.immobilized ? getMechTotalDodge(defender) : 0;
        for (let i = 0; i < sWhite; i++) sDefDice.push(rollDie(`sdef-w-${i}`, 'white', rng));
        for (let i = 0; i < sBlue; i++) sDefDice.push(rollDie(`sdef-b-${i}`, 'blue', rng));
      }

      const sEvalDef = evaluateDicePool(sDefDice, defender.stance, {
        defenseLightningToDefense: defender.kcArmorCharged,
      });
      const sAttackTotals: EffectiveIconCount = {
        lightHit: carriedLight,
        heavyHit: carriedHeavy,
        defense: 0,
        dodge: 0,
        lightning: 0,
        eye: 0,
        inactiveHollow: 0,
      };
      // No action effects trigger on Surplus Damage (4.8.1)
      const sOffsets = computeOptimalOffsets(sAttackTotals, sEvalDef.totals, {
        concussion: false,
        wrecking: false,
      });
      const sDamageResult = applyPartPenetration(defender, surplusSlot, sOffsets.penetration);

      surplus = {
        keyword: surplusKeyword,
        carriedLightHits: carriedLight,
        carriedHeavyHits: carriedHeavy,
        blackDieRoll: surplusBlackDie,
        targetSlot: surplusSlot,
        defenseDice: sEvalDef.dice,
        defenseTotals: sEvalDef.totals,
        offsets: sOffsets,
        damageResult: sDamageResult,
      };

      steps.push({
        step: '7. Surplus Damage',
        title: `${surplusKeyword.toUpperCase()} → ${sPart.card.name} (${carriedHeavy}✸ ${carriedLight}♦ carried)`,
        detail: sOffsets.penetration
          ? `Surplus PENETRATION! ${sPart.card.name} ${sDamageResult.becameDestroyed ? 'DESTROYED!' : 'DAMAGED!'} (No cover/parry applied.)`
          : `Surplus blocked by ${sEvalDef.totals.defense}🛡 ${sEvalDef.totals.dodge}↪.`,
      });
    }
  }

  const totalLinkLost =
    damageResult.linkLostFromDestruction +
    linkLostFromLightning +
    (surplus?.damageResult.linkLostFromDestruction ?? 0);

  return {
    kind: input.kind,
    keywords,
    suppressionApplied,
    defenderStanceEffective: defender.stance,
    blackDieRoll,
    targetSlot,
    parryGrantedDice,
    parryContestedFailed,
    attackDice,
    defenseDice,
    attackerUsedFocus,
    defenderUsedFocus,
    attackTotals: evalAtk.totals,
    defenseTotals: evalDef.totals,
    offsets,
    damageResult,
    linkLostFromLightning,
    totalLinkLost,
    surplus,
    updatedAttacker: attacker,
    updatedDefender: defender,
    steps,
  };
}

/**
 * Electronic Warfare Counter-roll per Rulebook Section 4.11 (p073-p074):
 * - Both roll Yellow Dice = Electronic Value (+ Strength bonus for Initiator).
 * - Stances apply (Offensive activates hollow Light Hits on Yellow Dice).
 * - Tie-break: (1) More ⚡ wins; (2) Tied ⚡ => more ♦ wins; (3) Tied both => Initiator wins.
 */
export function resolveEWCounterRoll(input: EWCounterRollInput): EWCounterRollResult {
  const rng: RngFn = input.seed !== undefined ? createSeededRng(input.seed) : Math.random;
  const steps: CombatStepLog[] = [];

  const initEV = getMechTotalElectronic(input.initiator) + (input.strengthBonus ?? 0);
  const respEV = getMechTotalElectronic(input.responder);

  let initDice: RolledDie[] = input.fixedInitiatorRolls
    ? input.fixedInitiatorRolls.map((f, i) => makeDie(`ew-i-${i}`, 'yellow', f))
    : Array.from({ length: Math.max(0, initEV) }, (_, i) => rollDie(`ew-i-${i}`, 'yellow', rng));

  let respDice: RolledDie[] = input.fixedResponderRolls
    ? input.fixedResponderRolls.map((f, i) => makeDie(`ew-r-${i}`, 'yellow', f))
    : Array.from({ length: Math.max(0, respEV) }, (_, i) => rollDie(`ew-r-${i}`, 'yellow', rng));

  const evalI = evaluateDicePool(initDice, input.initiator.stance);
  const evalR = evaluateDicePool(respDice, input.responder.stance);
  initDice = evalI.dice;
  respDice = evalR.dice;

  steps.push({
    step: '1. Initiator Roll',
    title: `${input.initiator.callsign} (${initEV}Y, ${input.initiator.stance.toUpperCase()})`,
    detail: `${evalI.totals.lightning}⚡, ${evalI.totals.lightHit}♦ — ${initDice.map((d) => `[${formatDieFace(d.face, input.initiator.stance, 'yellow')}]`).join(' ')}`,
  });
  steps.push({
    step: '2. Responder Roll',
    title: `${input.responder.callsign} (${respEV}Y, ${input.responder.stance.toUpperCase()})`,
    detail: `${evalR.totals.lightning}⚡, ${evalR.totals.lightHit}♦ — ${respDice.map((d) => `[${formatDieFace(d.face, input.responder.stance, 'yellow')}]`).join(' ')}`,
  });

  let initiatorSucceeded = false;
  let reason = '';

  if (evalI.totals.lightning > evalR.totals.lightning) {
    initiatorSucceeded = true;
    reason = `Initiator rolled more ⚡ (${evalI.totals.lightning} vs ${evalR.totals.lightning}).`;
  } else if (evalI.totals.lightning < evalR.totals.lightning) {
    initiatorSucceeded = false;
    reason = `Responder rolled more ⚡ (${evalR.totals.lightning} vs ${evalI.totals.lightning}).`;
  } else if (evalI.totals.lightHit > evalR.totals.lightHit) {
    initiatorSucceeded = true;
    reason = `Tied ⚡ (${evalI.totals.lightning}), Initiator rolled more ♦ (${evalI.totals.lightHit} vs ${evalR.totals.lightHit}).`;
  } else if (evalI.totals.lightHit < evalR.totals.lightHit) {
    initiatorSucceeded = false;
    reason = `Tied ⚡ (${evalI.totals.lightning}), Responder rolled more ♦ (${evalR.totals.lightHit} vs ${evalI.totals.lightHit}).`;
  } else {
    initiatorSucceeded = true;
    reason = `Exact tie (${evalI.totals.lightning}⚡, ${evalI.totals.lightHit}♦) — ties go to Initiator (Rule 4.11.2).`;
  }

  steps.push({
    step: '3. Outcome',
    title: initiatorSucceeded ? 'INITIATOR SUCCEEDS' : 'RESPONDER RESISTS',
    detail: reason,
  });

  return {
    initiatorEV: initEV,
    responderEV: respEV,
    initiatorDice: initDice,
    responderDice: respDice,
    initiatorLightning: evalI.totals.lightning,
    initiatorLightHits: evalI.totals.lightHit,
    responderLightning: evalR.totals.lightning,
    responderLightHits: evalR.totals.lightHit,
    initiatorSucceeded,
    reason,
    steps,
  };
}

/**
 * Fast Monte Carlo simulator for evaluating combat probabilities across stances.
 */
export function simulateCombatOdds(
  baseInput: Omit<AttackInput, 'seed' | 'fixedBlackDie' | 'fixedAttackRolls' | 'fixedDefenseRolls'>,
  trials = 2000,
  seed = 1337
): CombatOddsSummary {
  let penetrations = 0;
  let hits = 0;
  let partDestroyed = 0;
  let partDamaged = 0;
  let mechDestroyed = 0;
  let surplusPenetrations = 0;
  let unoffsetDamageSum = 0;
  let linkLostSum = 0;

  for (let i = 0; i < trials; i++) {
    const res = resolveAttack({
      ...baseInput,
      seed: seed + i * 7919,
    });
    if (res.offsets.penetration) penetrations++;
    if (res.offsets.hit) hits++;
    if (res.damageResult.becameDestroyed) partDestroyed++;
    if (res.damageResult.becameDamaged) partDamaged++;
    if (res.damageResult.mechDestroyed || res.surplus?.damageResult.mechDestroyed) mechDestroyed++;
    if (res.surplus?.offsets.penetration) surplusPenetrations++;
    unoffsetDamageSum += res.offsets.unoffsetLightHits + res.offsets.unoffsetHeavyHits;
    linkLostSum += res.totalLinkLost;
  }

  return {
    trials,
    stance: baseInput.defender.stance,
    penetrationRate: penetrations / trials,
    hitRate: hits / trials,
    partDestroyedRate: partDestroyed / trials,
    partDamagedRate: partDamaged / trials,
    mechDestroyedRate: mechDestroyed / trials,
    surplusPenetrationRate: surplusPenetrations / trials,
    avgUnoffsetDamage: unoffsetDamageSum / trials,
    avgLinkLost: linkLostSum / trials,
  };
}
