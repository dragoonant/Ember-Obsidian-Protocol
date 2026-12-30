import starterScenariosRaw from '../../data/starter_scenarios.json';

export type Facing = 'N' | 'E' | 'S' | 'W';

export interface GridPos {
  col: number; // 0..11 (Large Grid X)
  row: number; // 0..11 (Large Grid Z)
}

export interface SubCell {
  col: number; // 0..35 (Small Grid X)
  row: number; // 0..35 (Small Grid Z)
}

export interface TerrainPiece {
  id: string;
  type: 'building' | 'high_wall' | 'low_wall' | 'container' | string;
  subCells: SubCell[];
  height: number; // 1, 2, or 3 inches
  blocksLos: boolean;
  providesProtection: boolean;
  isFragile: boolean; // Destructible terrain (1" containers)
  displayName: string;
  destroyed?: boolean;
}

export interface GridUnitRef {
  id: string;
  side: 'black' | 'white';
  pos: GridPos;
  size: 'small' | 'medium' | 'large';
  isFlying: boolean;
  isAerial: boolean;
  canMeleeLock: boolean;
  destroyed: boolean;
}

export const BOARD_SIZE = 12;
export const SUB_GRID_SIZE = 36;

export const SCENARIO_LAYOUTS = (
  starterScenariosRaw as unknown as { layouts: Record<string, TerrainPiece[]> }
).layouts;

export function cloneTerrainLayout(layoutId: 'alley' | 'crossroads'): TerrainPiece[] {
  const src = SCENARIO_LAYOUTS[layoutId] ?? SCENARIO_LAYOUTS.alley ?? [];
  return src.map((t) => ({
    ...t,
    subCells: t.subCells.map((sc) => ({ ...sc })),
    destroyed: false,
  }));
}

export function gridKey(pos: GridPos): string {
  return `${pos.col},${pos.row}`;
}

export function inBounds(pos: GridPos): boolean {
  return pos.col >= 0 && pos.col < BOARD_SIZE && pos.row >= 0 && pos.row < BOARD_SIZE;
}

/** Rulebook 4.2.1: Range is orthogonal Manhattan distance on Large Grids. */
export function manhattanRange(a: GridPos, b: GridPos): number {
  return Math.abs(a.col - b.col) + Math.abs(a.row - b.row);
}

/** Rulebook 4.2.2: Adjacent = 8 surrounding Large Grids + same Large Grid (Chebyshev <= 1). */
export function isAdjacent(a: GridPos, b: GridPos): boolean {
  return Math.max(Math.abs(a.col - b.col), Math.abs(a.row - b.row)) <= 1;
}

/** Facing direction vector in Large Grid coordinates (N = -row, S = +row, E = +col, W = -col). */
export function facingVector(facing: Facing): { dc: number; dr: number } {
  switch (facing) {
    case 'N':
      return { dc: 0, dr: -1 };
    case 'S':
      return { dc: 0, dr: 1 };
    case 'E':
      return { dc: 1, dr: 0 };
    case 'W':
      return { dc: -1, dr: 0 };
  }
}

export function facingToRadians(facing: Facing): number {
  switch (facing) {
    case 'S':
      return 0;
    case 'E':
      return Math.PI / 2;
    case 'N':
      return Math.PI;
    case 'W':
      return -Math.PI / 2;
  }
}

export function facingBetween(from: GridPos, to: GridPos): Facing {
  const dc = to.col - from.col;
  const dr = to.row - from.row;
  if (Math.abs(dc) >= Math.abs(dr)) {
    return dc >= 0 ? 'E' : 'W';
  }
  return dr >= 0 ? 'S' : 'N';
}

/**
 * Rulebook 4.2.5: Forward Arc is ±45° (90° cone) from Base center,
 * including diagonally intersected Large Grids: forward > 0 && |lateral| <= forward.
 * Same Large Grid is always treated as within arc for adjacent interactions.
 */
export function isInForwardArc(origin: GridPos, facing: Facing, target: GridPos): boolean {
  const dc = target.col - origin.col;
  const dr = target.row - origin.row;
  if (dc === 0 && dr === 0) return true;
  const v = facingVector(facing);
  const forward = dc * v.dc + dr * v.dr;
  const lateral = Math.abs(dc * -v.dr + dr * v.dc);
  return forward > 0 && lateral <= forward;
}

/**
 * Rulebook 4.2.6: Rear Arc is exact mirror directly behind the Unit.
 * Attacks originating from a target's Rear Arc trigger Back Attack!
 */
export function isInRearArc(target: GridPos, targetFacing: Facing, attackerPos: GridPos): boolean {
  const opposite: Record<Facing, Facing> = { N: 'S', S: 'N', E: 'W', W: 'E' };
  const dc = attackerPos.col - target.col;
  const dr = attackerPos.row - target.row;
  if (dc === 0 && dr === 0) return false;
  return isInForwardArc(target, opposite[targetFacing], attackerPos);
}

/** Returns all Large Grid coordinates touched by a TerrainPiece. */
export function getTerrainLargeGrids(piece: TerrainPiece): GridPos[] {
  const seen = new Set<string>();
  const out: GridPos[] = [];
  for (const sc of piece.subCells) {
    const pos = { col: Math.floor(sc.col / 3), row: Math.floor(sc.row / 3) };
    const k = gridKey(pos);
    if (!seen.has(k)) {
      seen.add(k);
      out.push(pos);
    }
  }
  return out;
}

/** Checks if an Attacker at `attackerPos` is in Small-Grid Contact with a TerrainPiece (Rule 4.2.3 & 4.5.2). */
export function isAttackerInContactWithTerrain(attackerPos: GridPos, piece: TerrainPiece): boolean {
  const minC = attackerPos.col * 3;
  const maxC = minC + 2;
  const minR = attackerPos.row * 3;
  const maxR = minR + 2;
  for (const sc of piece.subCells) {
    const horizTouch = sc.row >= minR && sc.row <= maxR && (sc.col === minC - 1 || sc.col === maxC + 1);
    const vertTouch = sc.col >= minC && sc.col <= maxC && (sc.row === minR - 1 || sc.row === maxR + 1);
    if (horizTouch || vertTouch) return true;
  }
  return false;
}

export interface LosResult {
  hasLos: boolean;
  terrainProtection: boolean;
  unitProtection: boolean;
  blockingTerrainIds: string[];
}

/**
 * Rulebook 4.2.4, 4.5.2, 4.5.3: Line of Sight & Cover evaluation over the 36×36 sub-grid.
 * - Samples rays across the two units' bases (5 points on each base = 25 rays).
 * - LoS is established if AT LEAST 1 ray avoids all 3"-high Terrain.
 * - Terrain Protection (+2W) if any ray passes through >=2" Terrain NOT in Contact with Attacker.
 * - Unit Protection (+2W) if any ray passes through an intervening Large Unit.
 * - Aerial Units always have unobstructed LoS and no Terrain/Unit Protection.
 */
export function checkLineOfSight(
  from: GridPos,
  to: GridPos,
  terrain: TerrainPiece[],
  units: GridUnitRef[],
  fromUnitId?: string,
  toUnitId?: string,
  fromAerial = false,
  toAerial = false
): LosResult {
  if (fromAerial || toAerial) {
    return { hasLos: true, terrainProtection: false, unitProtection: false, blockingTerrainIds: [] };
  }
  if (from.col === to.col && from.row === to.row) {
    return { hasLos: true, terrainProtection: false, unitProtection: false, blockingTerrainIds: [] };
  }

  // Build fast 36x36 sub-cell lookup for active terrain
  const activeTerrain = terrain.filter((t) => !t.destroyed);
  const subCellTerrain = new Map<string, TerrainPiece>();
  for (const t of activeTerrain) {
    for (const sc of t.subCells) {
      subCellTerrain.set(`${sc.col},${sc.row}`, t);
    }
  }

  // Intervening Large Units (exclude origin & target units)
  const largeUnitGrids = new Set<string>();
  for (const u of units) {
    if (u.destroyed || u.id === fromUnitId || u.id === toUnitId) continue;
    if (u.size === 'large' && !u.isAerial) {
      largeUnitGrids.add(gridKey(u.pos));
    }
  }

  // 5 sample anchor points inside each 3x3 sub-cell Large Grid (inset 0.25 from outer edge to avoid collinear grid-edge false hits)
  const basePoints = (g: GridPos): Array<[number, number]> => {
    const cx = g.col * 3 + 1.5;
    const cy = g.row * 3 + 1.5;
    return [
      [cx, cy],
      [cx - 1.1, cy - 1.1],
      [cx + 1.1, cy - 1.1],
      [cx - 1.1, cy + 1.1],
      [cx + 1.1, cy + 1.1],
    ];
  };

  const fromPts = basePoints(from);
  const toPts = basePoints(to);

  let anyClearRay = false;
  let anyTerrainObstruct = false;
  let anyUnitObstruct = false;
  const blockingIds = new Set<string>();

  for (const [x0, y0] of fromPts) {
    for (const [x1, y1] of toPts) {
      const dist = Math.hypot(x1 - x0, y1 - y0);
      const steps = Math.max(8, Math.ceil(dist * 4));
      let rayBlockedBy3Inch = false;

      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const px = x0 + (x1 - x0) * t;
        const py = y0 + (y1 - y0) * t;
        const scCol = Math.floor(px);
        const scRow = Math.floor(py);
        const lgCol = Math.floor(scCol / 3);
        const lgRow = Math.floor(scRow / 3);

        // Skip samples still inside origin or destination Large Grid
        if ((lgCol === from.col && lgRow === from.row) || (lgCol === to.col && lgRow === to.row)) {
          continue;
        }

        const hitT = subCellTerrain.get(`${scCol},${scRow}`);
        if (hitT) {
          if (hitT.blocksLos || hitT.height >= 3) {
            rayBlockedBy3Inch = true;
            blockingIds.add(hitT.id);
          }
          if (hitT.height >= 2 && !isAttackerInContactWithTerrain(from, hitT)) {
            anyTerrainObstruct = true;
          }
        }

        if (largeUnitGrids.has(`${lgCol},${lgRow}`)) {
          anyUnitObstruct = true;
        }
      }

      if (!rayBlockedBy3Inch) {
        anyClearRay = true;
      }
    }
  }

  return {
    hasLos: anyClearRay,
    terrainProtection: anyClearRay && anyTerrainObstruct,
    unitProtection: anyClearRay && anyUnitObstruct,
    blockingTerrainIds: Array.from(blockingIds),
  };
}

/**
 * Rulebook 4.3.5: Counts how many adjacent enemies currently Melee Lock a unit at `pos`.
 * Flying/Aerial units cannot be Melee Locked.
 */
export function getMeleeLockCount(
  unit: GridUnitRef,
  pos: GridPos,
  units: GridUnitRef[],
  terrain: TerrainPiece[]
): number {
  if (unit.isFlying || unit.isAerial) return 0;
  let locks = 0;
  for (const other of units) {
    if (other.destroyed || other.side === unit.side || !other.canMeleeLock) continue;
    if (!isAdjacent(pos, other.pos)) continue;
    const los = checkLineOfSight(other.pos, pos, terrain, units, other.id, unit.id, other.isAerial, unit.isAerial);
    if (los.hasLos) locks++;
  }
  return locks;
}

export interface ReachableTile {
  pos: GridPos;
  cost: number;
  path: GridPos[];
  triggersCrushTerrainId?: string;
  triggersCrushUnitId?: string;
}

/**
 * Computes all legal movement destinations for a Unit (Rulebook 4.3.1 Basic, 4.3.2 Flying, 4.3.5 Break Away, 4.3.6 Crush).
 */
export function computeReachableMoves(
  mover: GridUnitRef,
  moveRange: number,
  useFlying: boolean,
  units: GridUnitRef[],
  terrain: TerrainPiece[],
  allowBreakAway = true
): Map<string, ReachableTile> {
  const result = new Map<string, ReachableTile>();
  if (moveRange <= 0) return result;

  const activeTerrain = terrain.filter((t) => !t.destroyed);
  const solidGrids = new Set<string>();
  const destructibleByGrid = new Map<string, TerrainPiece>();

  for (const t of activeTerrain) {
    for (const lg of getTerrainLargeGrids(t)) {
      const k = gridKey(lg);
      if (t.isFragile) {
        destructibleByGrid.set(k, t);
      } else {
        solidGrids.add(k);
      }
    }
  }

  const unitByGrid = new Map<string, GridUnitRef>();
  for (const u of units) {
    if (u.destroyed || u.id === mover.id || u.isAerial) continue;
    unitByGrid.set(gridKey(u.pos), u);
  }

  // Flying Movement (Rule 4.3.2): ignores intervening terrain/units and Melee Lock!
  if (useFlying || mover.isFlying || mover.isAerial) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      for (let r = 0; r < BOARD_SIZE; r++) {
        const dest = { col: c, row: r };
        if (c === mover.pos.col && r === mover.pos.row) continue;
        const dist = manhattanRange(mover.pos, dest);
        if (dist > moveRange) continue;
        const k = gridKey(dest);
        if (!mover.isAerial) {
          if (solidGrids.has(k)) continue;
          const occ = unitByGrid.get(k);
          if (occ) continue;
          if (destructibleByGrid.has(k) && mover.size !== 'large') continue;
        }
        const crushT = mover.size === 'large' ? destructibleByGrid.get(k) : undefined;
        result.set(k, {
          pos: dest,
          cost: dist,
          path: [mover.pos, dest],
          triggersCrushTerrainId: crushT?.id,
        });
      }
    }
    return result;
  }

  // Basic Movement (Rule 4.3.1): Dijkstra with Melee Lock exit cost (+N) & Crush stop!
  const bestCost = new Map<string, number>();
  const queue: Array<{ pos: GridPos; cost: number; path: GridPos[]; stopped: boolean }> = [
    { pos: mover.pos, cost: 0, path: [mover.pos], stopped: false },
  ];
  bestCost.set(gridKey(mover.pos), 0);

  const dirs: GridPos[] = [
    { col: 0, row: -1 },
    { col: 0, row: 1 },
    { col: 1, row: 0 },
    { col: -1, row: 0 },
  ];

  while (queue.length > 0) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift()!;
    if (cur.stopped) continue;

    // Rule 4.3.5: Break Away cost is checked upon EXITING cur.pos
    const lockCount = getMeleeLockCount(mover, cur.pos, units, terrain);
    if (lockCount > 0 && !allowBreakAway) continue;
    const stepCost = 1 + lockCount;
    const nextCost = cur.cost + stepCost;
    if (nextCost > moveRange) continue;

    for (const d of dirs) {
      const nxt = { col: cur.pos.col + d.col, row: cur.pos.row + d.row };
      if (!inBounds(nxt)) continue;
      const nk = gridKey(nxt);
      if (solidGrids.has(nk)) continue;

      const occ = unitByGrid.get(nk);
      const crushT = destructibleByGrid.get(nk);

      // Cannot pass through units of equal/larger size; Large unit CAN Crush smaller unit (Rule 4.3.6)
      let crushUnitId: string | undefined;
      let stopped = false;
      if (occ) {
        if (mover.size === 'large' && occ.size !== 'large') {
          crushUnitId = occ.id;
          stopped = true;
        } else {
          continue;
        }
      }
      if (crushT) {
        if (mover.size === 'large') {
          stopped = true;
        } else {
          continue;
        }
      }

      const prev = bestCost.get(nk);
      if (prev !== undefined && prev <= nextCost) continue;
      bestCost.set(nk, nextCost);
      const nextPath = [...cur.path, nxt];
      result.set(nk, {
        pos: nxt,
        cost: nextCost,
        path: nextPath,
        triggersCrushTerrainId: crushT?.id,
        triggersCrushUnitId: crushUnitId,
      });
      if (!stopped) {
        queue.push({ pos: nxt, cost: nextCost, path: nextPath, stopped: false });
      }
    }
  }

  return result;
}
