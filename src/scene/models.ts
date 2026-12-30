import { useGLTF, useProgress } from '@react-three/drei';
import type { CombatantMech } from '../engine/types';

export type ModelSlug =
  | 'rdl-command'
  | 'rdl-vanguard'
  | 'rdl-railstriker'
  | 'un-assault'
  | 'un-overwatch'
  | 'un-scout'
  | 'drone-kyuno'
  | 'drone-tarantula'
  | 'terrain-bunker'
  | 'terrain-barricade'
  | 'terrain-crate'
  | 'terrain-obsidian';

/**
 * Explicit manifest of sculpted Hunyuan3D GLB assets in `public/models/<slug>.glb`.
 * Add slugs here only once the corresponding GLB exists on disk (KB Rule 26).
 */
export const ENABLED_MODEL_SLUGS: readonly ModelSlug[] = [
  'rdl-command',
  'rdl-vanguard',
  'rdl-railstriker',
  'un-assault',
  'un-overwatch',
  'un-scout',
  'drone-kyuno',
  'drone-tarantula',
  'terrain-bunker',
  'terrain-barricade',
  'terrain-crate',
  'terrain-obsidian',
];

/** Per-model yaw correction (radians) so every sculpted miniature faces +Z (board South/North standard). */
export const MODEL_YAW_OFFSET: Record<ModelSlug, number> = {
  'rdl-command': 0,
  'rdl-vanguard': 0,
  'rdl-railstriker': 0,
  'un-assault': 0,
  'un-overwatch': 0,
  'un-scout': 0,
  'drone-kyuno': 0,
  'drone-tarantula': 0,
  'terrain-bunker': 0,
  'terrain-barricade': 0,
  'terrain-crate': 0,
  'terrain-obsidian': 0,
};

export function modelUrl(slug: ModelSlug): string {
  return `./models/${slug}.glb`;
}

let preloaded = false;
export function preloadAllModels(): void {
  if (preloaded || typeof window === 'undefined') return;
  preloaded = true;
  for (const slug of ENABLED_MODEL_SLUGS) {
    useGLTF.preload(modelUrl(slug));
  }
}

export function useModelsReady(): { ready: boolean; loaded: number; total: number } {
  const { active, loaded, total } = useProgress();
  return { ready: !active && loaded >= total, loaded, total };
}

/** Maps any starter or custom-built Mech to the closest sculpted GLB chassis/loadout silhouette. */
export function resolveMechModelSlug(mech: CombatantMech): ModelSlug {
  const cs = mech.callsign.toLowerCase();
  const lName = mech.parts.leftArm?.card.name.toLowerCase() ?? '';
  const rName = mech.parts.rightArm?.card.name.toLowerCase() ?? '';
  const bName = mech.parts.backpack?.card.name.toLowerCase() ?? '';
  const all = `${cs} ${lName} ${rName} ${bName}`;

  if (mech.faction === 'RDL') {
    if (all.includes('railgun') || all.includes('rail-striker') || all.includes('striker')) {
      return 'rdl-railstriker';
    }
    if (all.includes('bulwark') || all.includes('vanguard') || all.includes('pile bunker') || all.includes('cleaver')) {
      return 'rdl-vanguard';
    }
    return 'rdl-command';
  }

  // UN faction
  if (all.includes('sniper') || all.includes('overwatch') || all.includes('marksman')) {
    return 'un-overwatch';
  }
  if (all.includes('scout') || all.includes('smg') || all.includes('vibroblade') || all.includes('pistol') || all.includes('recon')) {
    return 'un-scout';
  }
  return 'un-assault';
}

export function resolveDroneModelSlug(name: string, faction: string): ModelSlug {
  const n = name.toLowerCase();
  if (n.includes('kyuno') || faction === 'RDL') return 'drone-kyuno';
  return 'drone-tarantula';
}
