import type { ControlZoneState } from '../engine/game';
import type { TerrainPiece } from '../engine/grid';

export interface BoardFeatureTooltip {
  title: string;
  badge: string;
  accent: 'amber' | 'sky' | 'orange' | 'zinc';
  bullets: string[];
  footer: string;
}

/**
 * Rulebook-accurate tactical descriptions for every 3D terrain feature
 * (Buildings, High Walls, Low Barriers, Crushable Cargo Containers).
 */
export function describeTerrainPiece(piece: TerrainPiece): BoardFeatureTooltip {
  const isContainer = piece.isFragile || piece.type === 'container' || piece.height === 1;
  const isBuilding = piece.type === 'building';
  const isHighWall = piece.type === 'high_wall' || (!isContainer && !isBuilding && piece.height >= 3);

  if (isContainer) {
    return {
      title: 'Cargo Container',
      badge: 'Height 1" • Crushable',
      accent: 'orange',
      bullets: [
        'Crushable by Mechs: Large Mechs can walk onto this tile (highlighted orange during Move) to smash and clear the container.',
        'Does NOT Block LoS or Grant Cover: Too low to shield full-size Mechs from Firing attacks.',
        'Blocks Small Units: Ground Drones must detour around intact containers until crushed.',
      ],
      footer: 'Rulebook 4.2.7 — Fragile Height 1" Terrain',
    };
  }

  if (isBuilding) {
    return {
      title: 'Concrete Bunker',
      badge: 'Height 3" • Blocks LoS',
      accent: 'zinc',
      bullets: [
        'Blocks Line of Sight: Firing attacks cannot shoot straight through a Height 3" bunker.',
        'Terrain Cover (+2W): Grants +2 White Defense dice if a shot clips its edge (negated if the attacker is in contact).',
        'Impassable: Ground units cannot enter or cross; Flying units (Raven) can fly over.',
      ],
      footer: 'Rulebook 4.2.4 & 4.5.2 — Blocking Height 3" Terrain',
    };
  }

  if (isHighWall) {
    return {
      title: 'High Barrier Wall',
      badge: 'Height 3" • Blocks LoS',
      accent: 'amber',
      bullets: [
        'Blocks Line of Sight: Tall armored barrier blocks Firing sightlines completely.',
        'Terrain Cover (+2W): Grants +2 White Defense dice when shots clip its edge (negated if attacker is in contact).',
        'Impassable: Blocks ground movement; Flying units can pass over.',
      ],
      footer: 'Rulebook 4.2.4 & 4.5.2 — Blocking Height 3" Terrain',
    };
  }

  return {
    title: 'Low Defense Barrier',
    badge: 'Height 2" • +2W Cover',
    accent: 'sky',
    bullets: [
      'Terrain Cover (+2W): Grants defenders +2 White Defense dice against Firing attacks shot over it (negated if the attacker is right next to the barrier).',
      'See-Through LoS: Units can trace Line of Sight and fire over Height 2" barriers.',
      'Impassable: Ground units must move around it; Flying units can fly over.',
    ],
    footer: 'Rulebook 4.5.2 — Partial Cover Height 2" Terrain',
  };
}

export function describeControlZone(zone: ControlZoneState): BoardFeatureTooltip {
  const owner =
    zone.controller === 'black'
      ? 'RDL Controlled'
      : zone.controller === 'white'
        ? 'UN Controlled'
        : 'Uncontested';
  return {
    title: `Control Zone — ${zone.name}`,
    badge: owner,
    accent: zone.controller === 'black' ? 'amber' : zone.controller === 'white' ? 'sky' : 'zinc',
    bullets: [
      'Objective Scoring (+2 VP): At the end of each round starting in Round 2, the side with more units inside this 2×2 circle scores +2 Victory Points.',
      'Contested Ties: Equal unit counts leave control unchanged.',
    ],
    footer: 'Frontal Assault Mission Objective',
  };
}
