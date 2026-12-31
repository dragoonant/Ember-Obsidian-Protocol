import { isHollowActive } from '../engine/dice';
import type { DieColor, IconType, RolledDie, Stance } from '../engine/types';

export const DIE_COLOR_INFO: Record<DieColor, { name: string; role: string }> = {
  yellow: {
    name: 'Yellow d8 (Precision)',
    role: 'Rolls Light Hits (♦), Lightning (⚡), and Eye (◎). Hollow icons activate in Offensive Stance.',
  },
  red: {
    name: 'Red d8 (Heavy Attack)',
    role: 'Rolls armor-piercing Heavy Hits (✸) and Light Hits (♦). Hollow icons activate in Offensive Stance.',
  },
  white: {
    name: 'White d8 (Armor Defense)',
    role: 'Rolls Defense Shields (🛡) that block Light Hits (♦) only. Hollow double-shields activate in Defensive Stance.',
  },
  blue: {
    name: 'Blue d8 (Evasive Dodge)',
    role: 'Rolls Dodge (↪) which evades ANY icon—including Heavy Hits (✸)! Hollow icons activate in Mobility Stance.',
  },
};

export const ICON_EXPLANATIONS: Record<IconType, { glyph: string; label: string; desc: string }> = {
  heavy_hit: {
    glyph: '✸',
    label: 'Heavy Hit',
    desc: 'Bypasses White Armor (🛡) completely—can ONLY be offset by Blue Dodge (↪)!',
  },
  light_hit: {
    glyph: '♦',
    label: 'Light Hit',
    desc: 'Deals Penetration unless offset by 1 White Defense (🛡) or 1 Blue Dodge (↪).',
  },
  defense: {
    glyph: '🛡',
    label: 'Defense Shield',
    desc: 'Offsets 1 Light Hit (♦). Cannot block Heavy Hits (✸).',
  },
  dodge: {
    glyph: '↪',
    label: 'Dodge',
    desc: 'Offsets 1 of ANY incoming icon—used on Heavy Hits (✸) first, then Light Hits (♦) & Lightning (⚡).',
  },
  lightning: {
    glyph: '⚡',
    label: 'Lightning',
    desc: 'Triggers special weapon effects (Concussion drains Link, Wrecking deals damage, or EW contests).',
  },
  eye: {
    glyph: '◎',
    label: 'Sensor Eye',
    desc: 'Triggers precision/targeting keywords (Snipe, Highlight, Target Lock).',
  },
};

export function describeRolledDie(die: RolledDie, stance: Stance): {
  title: string;
  badge: string;
  lines: string[];
  footer: string;
} {
  const colorMeta = DIE_COLOR_INFO[die.color];
  const hollowActive = isHollowActive(die.color, stance);
  const lines: string[] = [];

  if (die.exchangedTo) {
    const ex = ICON_EXPLANATIONS[die.exchangedTo];
    lines.push(`Exchanged to ${ex.glyph} ${ex.label}: ${ex.desc}`);
  } else if (die.face.icons.length === 0) {
    lines.push('— Blank Face: Contributes no icons (prime candidate to reroll with Focus!).');
  } else {
    // Group identical icons on the same face cleanly
    const seen = new Map<string, { icon: IconType; hollow: boolean; count: number }>();
    for (const ic of die.face.icons) {
      const k = `${ic.type}:${ic.hollow ? 'H' : 'S'}`;
      const existing = seen.get(k);
      if (existing) existing.count += 1;
      else seen.set(k, { icon: ic.type, hollow: ic.hollow, count: 1 });
    }
    for (const item of seen.values()) {
      const info = ICON_EXPLANATIONS[item.icon];
      const prefix = item.count > 1 ? `${item.count}× ` : '';
      if (item.hollow) {
        lines.push(
          `${prefix}${info.glyph} Hollow ${info.label} (${hollowActive ? 'ACTIVE' : 'INACTIVE'}): ${
            hollowActive
              ? `Counted because unit is in ${stance.toUpperCase()} Stance! ${info.desc}`
              : `Not counted in ${stance.toUpperCase()} Stance. ${colorMeta.role.split('. ').slice(1).join('. ')}`
          }`
        );
      } else {
        lines.push(`${prefix}${info.glyph} ${info.label}: ${info.desc}`);
      }
    }
  }

  if (die.rerolled) {
    lines.push('FOCUS Reroll: Pilot spent 1 Link Value to reroll this die.');
  }

  return {
    title: colorMeta.name,
    badge: die.rerolled ? 'FOCUS' : stance.slice(0, 3).toUpperCase(),
    lines,
    footer: colorMeta.role,
  };
}
