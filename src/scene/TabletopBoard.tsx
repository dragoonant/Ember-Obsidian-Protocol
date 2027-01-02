import { Component, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { ContactShadows, Environment, Html, Lightformer, OrbitControls, useGLTF } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import type { BoardProjectile, BoardUnit, ControlZoneState, GameLogEntry, GameState } from '../engine/game';
import {
  BOARD_SIZE,
  checkLineOfSight,
  facingToRadians,
  facingVector,
  getTerrainLargeGrids,
  gridKey,
  isAdjacent,
  isInForwardArc,
  isInRearArc,
  manhattanRange,
  type GridPos,
  type TerrainPiece,
} from '../engine/grid';
import { getMechProjectileActions, toUnitRefs } from '../engine/game';
import { getMechAttackActions } from '../engine/catalog';
import type { ActionCard, PartSlot } from '../engine/types';
import {
  describeControlZone,
  describeTerrainPiece,
  type BoardFeatureTooltip,
} from '../ui/terrainTooltips';
import { DroneMiniature } from './DroneMiniature';
import { MechMiniature } from './MechMiniature';
import { modelUrl, type ModelSlug } from './models';
import { smoothNormals } from './smoothNormals';

export interface StagedAnimTrigger {
  unitId: string;
  clip: 'Shoot' | 'Melee';
  seq: number;
}

export interface StagedVfxBurst {
  seq: number;
  fromPos: GridPos;
  toPos: GridPos;
  weaponKind: string;
  penetrated: boolean;
}

const TILE_SIZE = 2.0; // 1 Large Grid (75mm) = 2.0 world units -> 24x24 board
const SUB_SIZE = TILE_SIZE / 3; // 1 Small Grid (25mm) = 0.667 world units
const MIDDLE_BTN_KEY = 'eop-has-middle-btn';

export function gridToWorld(pos: GridPos): [number, number, number] {
  return [(pos.col - 5.5) * TILE_SIZE, 0, (pos.row - 5.5) * TILE_SIZE];
}

export interface FocusedWeaponRange {
  id: string;
  name: string;
  range: number | null;
  type: string;
  description: string;
  isProjectile?: boolean;
}

interface TabletopBoardProps {
  state: GameState;
  selectedUnitId: string | null;
  commandFocusUnitId?: string | null;
  focusRequest?: { pos: GridPos; seq: number } | null;
  cameraResetKey?: string | number;
  stagedAnimTrigger?: StagedAnimTrigger | null;
  stagedVfx?: StagedVfxBurst | null;
  impactUnitId?: string | null;
  impactSlot?: PartSlot | null;
  movePreviewUnit?: BoardUnit | null;
  movePreviewMaxRange?: number;
  focusedWeapon?: FocusedWeaponRange | null;
  reachableTiles: Map<string, { pos: GridPos; cost: number; triggersCrushTerrainId?: string }>;
  attackTargetIds: Set<string>;
  projectileRangeTiles?: Set<string>;
  gmMoveMode: boolean;
  showOverlays: boolean;
  onTileClick: (pos: GridPos) => void;
  onTileHover?: (pos: GridPos | null) => void;
}

/** Computes a vantage point behind and centered over the player's own team looking toward the enemy. */
function computeTeamCameraPose(state: GameState): {
  position: [number, number, number];
  target: [number, number, number];
} {
  const playerSide = state.mode === 'vs-ai-un' ? 'white' : 'black';
  const friendly = state.units.filter((u) => !u.destroyed && u.side === playerSide);
  const pool = friendly.length > 0 ? friendly : state.units.filter((u) => !u.destroyed);

  let cx = 0;
  let cz = playerSide === 'black' ? -8.2 : 8.2;
  if (pool.length > 0) {
    let sx = 0;
    let sz = 0;
    for (const u of pool) {
      const [wx, , wz] = gridToWorld(u.pos);
      sx += wx;
      sz += wz;
    }
    cx = sx / pool.length;
    cz = sz / pool.length;
  }

  // Stand behind the player's deployment side looking forward across the battlefield
  const behindSign = playerSide === 'black' ? -1 : 1;
  const clampedX = THREE.MathUtils.clamp(cx, -8, 8);
  const targetZ = THREE.MathUtils.clamp(cz - behindSign * 1.4, -10.5, 10.5);
  const camZ = cz + behindSign * 15.2;

  return {
    position: [clampedX, 16.0, camZ],
    target: [clampedX, 0, targetZ],
  };
}

/** Deterministic PRNG for diorama rock/crater scatter. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Safe async texture loader that returns null on 404 without throwing. */
function useOptionalTexture(url: string, repeatX = 1, repeatY = 1): THREE.Texture | null {
  const [tex, setTex] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    let active = true;
    const loader = new THREE.TextureLoader();
    loader.load(
      url,
      (loaded) => {
        if (!active) {
          loaded.dispose();
          return;
        }
        loaded.wrapS = THREE.RepeatWrapping;
        loaded.wrapT = THREE.RepeatWrapping;
        loaded.repeat.set(repeatX, repeatY);
        loaded.colorSpace = THREE.SRGBColorSpace;
        loaded.anisotropy = 8;
        loaded.needsUpdate = true;
        setTex(loaded);
      },
      undefined,
      () => {
        if (active) setTex(null);
      }
    );
    return () => {
      active = false;
    };
  }, [url, repeatX, repeatY]);
  return tex;
}

class PropErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** Renders a sculpted Hunyuan3D terrain prop scaled accurately to its 36×36 rules bounding box. */
function SculptedTerrainProp({
  slug,
  targetSize,
  position,
  rotationY = 0,
}: {
  slug: ModelSlug;
  targetSize: [number, number, number];
  position: [number, number, number];
  rotationY?: number;
}) {
  const gltf = useGLTF(modelUrl(slug));

  const instance = useMemo(() => {
    smoothNormals(gltf.scene, 45);
    const root = gltf.scene.clone(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());

    const sx = size.x > 0.001 ? targetSize[0] / size.x : 1;
    const sy = size.y > 0.001 ? targetSize[1] / size.y : 1;
    const sz = size.z > 0.001 ? targetSize[2] / size.z : 1;
    root.scale.set(sx, sy, sz);

    const scaled = new THREE.Box3().setFromObject(root);
    const center = scaled.getCenter(new THREE.Vector3());
    root.position.set(-center.x, -scaled.min.y, -center.z);

    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (std && 'roughness' in std) {
          if (slug === 'terrain-obsidian') {
            std.roughness = 0.22;
            std.metalness = 0.72;
          } else {
            std.roughness = Math.max(0.72, std.roughness || 0.85);
            std.metalness = Math.min(0.35, std.metalness || 0.2);
          }
          std.envMapIntensity = 0.8;
        }
      }
    });
    return root;
  }, [gltf.scene, slug, targetSize[0], targetSize[1], targetSize[2]]);

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <primitive object={instance} />
    </group>
  );
}

/**
 * Gritty 3D Vertex-Displaced Lunar Regolith Diorama Table:
 * - Sculpted 3D impact craters with raised dust rims and dished basins (matching proof_gritty_diorama!).
 * - Scattered 3D lunar rubble pebbles (InstancedMesh, 1 draw call).
 * - Sculpted black volcanic obsidian monolith crystal clusters framing the battlefield.
 * - Subtle chalk-white etched 12×12 tactical grid & 36×36 sub-grid.
 */
function LunarBattlefieldBase() {
  const basaltTex = useOptionalTexture('./art/lunar-basalt-board.webp', 4, 4);

  // Sculpted 3D craters placed in scenic spots & rim corners
  const craters = useMemo(
    () => [
      { x: -10.8, z: -10.4, r: 2.3, depth: 0.34 },
      { x: 10.6, z: -10.2, r: 2.1, depth: 0.3 },
      { x: -10.5, z: 10.4, r: 2.2, depth: 0.32 },
      { x: 10.8, z: 10.1, r: 2.4, depth: 0.35 },
      { x: 0.2, z: 0.1, r: 1.55, depth: 0.2 },
      { x: -6.8, z: -3.4, r: 1.35, depth: 0.16 },
      { x: 6.9, z: 3.6, r: 1.45, depth: 0.18 },
      { x: -4.2, z: 7.4, r: 1.25, depth: 0.15 },
      { x: 4.4, z: -7.5, r: 1.3, depth: 0.16 },
    ],
    []
  );

  // Vertex-displaced lunar regolith surface mesh with authentic 3D craters & subtle terrain relief
  const groundGeo = useMemo(() => {
    const geo = new THREE.PlaneGeometry(27.6, 27.6, 160, 160);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i); // maps to -z after -PI/2 X rotation
      const wz = -y;

      let h = 0;
      // Subtle lunar regolith undulations
      h += Math.sin(x * 0.45) * Math.cos(wz * 0.48) * 0.025;
      h += Math.sin(x * 1.35 + wz * 1.15) * 0.012;
      h += Math.cos(x * 2.9 - wz * 2.6) * 0.006;

      // Sculpted 3D craters: dished center + subtle raised ejecta rim
      for (const c of craters) {
        const d = Math.hypot(x - c.x, wz - c.z);
        const nr = d / c.r;
        if (nr < 1.65) {
          if (nr < 0.82) {
            const t = nr / 0.82;
            h -= c.depth * (1 - t * t);
          } else {
            const rimT = (nr - 0.82) / 0.83;
            const bell = Math.sin(rimT * Math.PI);
            h += c.depth * 0.18 * bell * (1 - rimT * 0.45);
          }
        }
      }

      // Keep tile centers inside the playable 24x24 zone gently leveled so miniature bases sit flush
      if (Math.abs(x) < 11.8 && Math.abs(wz) < 11.8) {
        const tx = ((x + 12) % TILE_SIZE) - TILE_SIZE * 0.5;
        const tz = ((wz + 12) % TILE_SIZE) - TILE_SIZE * 0.5;
        const dTile = Math.hypot(tx, tz);
        const centerFlatten = THREE.MathUtils.smoothstep(dTile, 0.35, 0.92);
        h *= 0.25 + 0.75 * centerFlatten;
      }

      pos.setZ(i, h);
    }
    geo.computeVertexNormals();
    return geo;
  }, [craters]);

  // Scattered 3D basalt rocks & gravel pebbles across diorama margins and crater rims (1 draw call)
  const pebblesRef = useRef<THREE.InstancedMesh>(null);
  const pebbleData = useMemo(() => {
    const rng = mulberry32(42077);
    const items: Array<{ pos: [number, number, number]; rot: [number, number, number]; scale: [number, number, number] }> = [];
    for (let i = 0; i < 160; i++) {
      const x = (rng() - 0.5) * 26.2;
      const z = (rng() - 0.5) * 26.2;
      // Avoid placing rocks right on center of playable tiles so units sit cleanly
      const tx = Math.abs(((x + 12) % TILE_SIZE) - TILE_SIZE * 0.5);
      const tz = Math.abs(((z + 12) % TILE_SIZE) - TILE_SIZE * 0.5);
      if (Math.abs(x) < 11.5 && Math.abs(z) < 11.5 && tx < 0.65 && tz < 0.65) continue;
      const s = 0.05 + rng() * 0.14;
      items.push({
        pos: [x, s * 0.35, z],
        rot: [rng() * Math.PI, rng() * Math.PI, rng() * Math.PI],
        scale: [s * (0.9 + rng() * 0.6), s * (0.55 + rng() * 0.5), s * (0.9 + rng() * 0.6)],
      });
    }
    return items;
  }, []);

  useEffect(() => {
    if (!pebblesRef.current) return;
    const dummy = new THREE.Object3D();
    pebbleData.forEach((p, idx) => {
      dummy.position.set(...p.pos);
      dummy.rotation.set(...p.rot);
      dummy.scale.set(...p.scale);
      dummy.updateMatrix();
      pebblesRef.current!.setMatrixAt(idx, dummy.matrix);
    });
    pebblesRef.current.instanceMatrix.needsUpdate = true;
  }, [pebbleData]);

  // Subtle etched 12×12 major grid & 36×36 minor sub-grid lines
  const { majorLines, minorLines } = useMemo(() => {
    const majorPts: THREE.Vector3[] = [];
    const minorPts: THREE.Vector3[] = [];
    const half = (BOARD_SIZE * TILE_SIZE) / 2;

    for (let i = 0; i <= BOARD_SIZE * 3; i++) {
      const offset = -half + i * SUB_SIZE;
      const target = i % 3 === 0 ? majorPts : minorPts;
      target.push(new THREE.Vector3(offset, 0.072, -half), new THREE.Vector3(offset, 0.072, half));
      target.push(new THREE.Vector3(-half, 0.072, offset), new THREE.Vector3(half, 0.072, offset));
    }

    return {
      majorLines: new THREE.BufferGeometry().setFromPoints(majorPts),
      minorLines: new THREE.BufferGeometry().setFromPoints(minorPts),
    };
  }, []);

  // Scenic perimeter sculpted Obsidian Crystal Monolith Clusters (outside playable 24×24 zone)
  const obsidianClusters: Array<{ pos: [number, number, number]; rot: number; size: [number, number, number] }> = [
    { pos: [-12.9, -0.04, -7.8], rot: 0.4, size: [1.9, 2.3, 1.7] },
    { pos: [-13.0, -0.04, 6.4], rot: 1.8, size: [1.6, 1.85, 1.5] },
    { pos: [12.9, -0.04, 7.2], rot: -0.7, size: [2.0, 2.45, 1.8] },
    { pos: [12.85, -0.04, -6.5], rot: 2.3, size: [1.7, 1.95, 1.6] },
    { pos: [-5.8, -0.04, -12.9], rot: 0.9, size: [2.1, 2.4, 1.8] },
    { pos: [5.4, -0.04, 12.9], rot: -1.4, size: [2.0, 2.25, 1.7] },
  ];

  return (
    <group>
      {/* Heavy Dark Industrial Tabletop Plinth (sits below deepest -0.35 crater bowls) */}
      <mesh receiveShadow position={[0, -0.92, 0]}>
        <boxGeometry args={[28.4, 0.95, 28.4]} />
        <meshStandardMaterial color="#17181d" roughness={0.85} metalness={0.3} />
      </mesh>

      {/* Sculpted 3D Cratered Lunar Regolith Battlefield Surface */}
      <mesh geometry={groundGeo} receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <meshStandardMaterial
          key={basaltTex ? 'basalt-tex' : 'basalt-flat'}
          map={basaltTex}
          bumpMap={basaltTex}
          bumpScale={0.14}
          color={basaltTex ? '#d4cfc6' : '#6c6862'}
          roughness={0.93}
          metalness={0.04}
        />
      </mesh>

      {/* Scattered 3D Basalt Pebbles & Crater Rubble (Single InstancedMesh) */}
      <instancedMesh ref={pebblesRef} args={[undefined, undefined, pebbleData.length]} castShadow receiveShadow>
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color="#58544f" roughness={0.95} metalness={0.06} />
      </instancedMesh>

      {/* Etched 12×12 Major Grid & 36×36 Sub-Grid Lines (subtle chalk-white like proof!) */}
      <lineSegments geometry={majorLines}>
        <lineBasicMaterial color="#e4e4e7" transparent opacity={0.28} />
      </lineSegments>
      <lineSegments geometry={minorLines}>
        <lineBasicMaterial color="#d4d4d8" transparent opacity={0.09} />
      </lineSegments>

      {/* North (Black / RDL) & South (White / UN) Deployment Edge Trim Strips */}
      <mesh position={[0, 0.04, -12.15]}>
        <boxGeometry args={[24.0, 0.05, 0.14]} />
        <meshStandardMaterial color="#d97706" emissive="#d97706" emissiveIntensity={0.6} />
      </mesh>
      <mesh position={[0, 0.04, 12.15]}>
        <boxGeometry args={[24.0, 0.05, 0.14]} />
        <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={0.6} />
      </mesh>

      {/* Sculpted Glossy Black Obsidian Crystal Clusters on Diorama Rim */}
      {obsidianClusters.map((c, idx) => (
        <PropErrorBoundary key={idx} fallback={null}>
          <Suspense fallback={null}>
            <SculptedTerrainProp slug="terrain-obsidian" targetSize={c.size} position={c.pos} rotationY={c.rot} />
          </Suspense>
        </PropErrorBoundary>
      ))}
    </group>
  );
}

/**
 * Renders exact 36×36 sub-cell terrain geometry using sculpted Hunyuan3D ruined concrete bunkers,
 * battle-damaged rusted steel barricades, and weathered military cargo crates.
 * - KB Rule 25 preserved: ZERO `onClick` handlers so tile picking always passes straight through!
 * - Invisible hover/long-tap inspector box lets players mouseover or long-tap tall bunkers,
 *   barriers, and containers directly to read their rulebook effects.
 */
function TerrainLayer({
  terrain,
  onTerrainHover,
  onTerrainLongTapStart,
  onTerrainLongTapEnd,
}: {
  terrain: TerrainPiece[];
  onTerrainHover: (piece: TerrainPiece | null, clientX?: number, clientY?: number) => void;
  onTerrainLongTapStart: (piece: TerrainPiece, clientX: number, clientY: number) => void;
  onTerrainLongTapEnd: () => void;
}) {
  const pieces = useMemo(() => {
    return terrain
      .filter((t) => !t.destroyed && t.subCells.length > 0)
      .map((t) => {
        let minC = Infinity,
          maxC = -Infinity,
          minR = Infinity,
          maxR = -Infinity;
        for (const sc of t.subCells) {
          if (sc.col < minC) minC = sc.col;
          if (sc.col > maxC) maxC = sc.col;
          if (sc.row < minR) minR = sc.row;
          if (sc.row > maxR) maxR = sc.row;
        }
        const width = (maxC - minC + 1) * SUB_SIZE;
        const depth = (maxR - minR + 1) * SUB_SIZE;
        const cx = ((minC + maxC) / 2 - 17.5) * SUB_SIZE;
        const cz = ((minR + maxR) / 2 - 17.5) * SUB_SIZE;
        const height = t.height >= 3 ? 2.15 : t.height === 2 ? 1.38 : 0.78;
        return { t, width, depth, height, cx, cz };
      });
  }, [terrain]);

  return (
    <group>
      {pieces.map(({ t, width, depth, height, cx, cz }) => {
        const isContainer = t.isFragile || t.height === 1;
        const isWallLike = !isContainer && (Math.max(width, depth) / Math.max(0.2, Math.min(width, depth)) >= 1.75 || t.height === 2);

        let slug: ModelSlug = 'terrain-bunker';
        let rotY = 0;
        let targetW = width * 0.96;
        let targetD = depth * 0.96;

        if (isContainer) {
          slug = 'terrain-crate';
          if (depth > width * 1.15) {
            rotY = Math.PI / 2;
            targetW = depth * 0.95;
            targetD = width * 0.95;
          }
        } else if (isWallLike) {
          slug = 'terrain-barricade';
          // Barricade GLB is wide along X, thin along Z; rotate 90° for N-S walls
          if (depth > width) {
            rotY = Math.PI / 2;
            targetW = depth * 0.96;
            targetD = Math.max(0.48, width * 0.95);
          } else {
            targetW = width * 0.96;
            targetD = Math.max(0.48, depth * 0.95);
          }
        } else {
          slug = 'terrain-bunker';
          // Slight deterministic 90° facing variety for square bunkers
          const hash = t.id.split('').reduce((a, ch) => a + ch.charCodeAt(0), 0);
          rotY = (hash % 4) * (Math.PI / 2);
        }

        const hitW = Math.max(0.65, width);
        const hitD = Math.max(0.65, depth);

        return (
          <group key={t.id}>
            <PropErrorBoundary fallback={null}>
              <Suspense fallback={null}>
                <SculptedTerrainProp
                  slug={slug}
                  targetSize={[targetW, height, targetD]}
                  position={[cx, -0.02, cz]}
                  rotationY={rotY}
                />
              </Suspense>
            </PropErrorBoundary>

            {/* Hover & Touch Long-Tap Inspector Box (NO onClick — clicks pass right through!) */}
            <mesh
              position={[cx, height * 0.5, cz]}
              onPointerOver={(e: ThreeEvent<PointerEvent>) => {
                if (e.pointerType !== 'mouse' || e.buttons !== 0) return;
                e.stopPropagation();
                onTerrainHover(t, e.clientX, e.clientY);
              }}
              onPointerMove={(e: ThreeEvent<PointerEvent>) => {
                if (e.pointerType !== 'mouse' || e.buttons !== 0) return;
                e.stopPropagation();
                onTerrainHover(t, e.clientX, e.clientY);
              }}
              onPointerOut={(e: ThreeEvent<PointerEvent>) => {
                if (e.pointerType !== 'mouse') return;
                e.stopPropagation();
                onTerrainHover(null);
              }}
              onPointerDown={(e: ThreeEvent<PointerEvent>) => {
                if (e.pointerType === 'touch') {
                  onTerrainLongTapStart(t, e.clientX, e.clientY);
                } else {
                  onTerrainHover(null);
                }
              }}
              onPointerUp={() => onTerrainLongTapEnd()}
            >
              <boxGeometry args={[hitW, height, hitD]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/** Glowing Control Zone pads (Bravo / Echo / Hotel) for Frontal Assault mission. */
function ControlZonesLayer({ zones }: { zones: ControlZoneState[] }) {
  return (
    <group>
      {zones.map((z) => {
        const avgCol = z.cells.reduce((a, c) => a + c.col, 0) / z.cells.length;
        const avgRow = z.cells.reduce((a, c) => a + c.row, 0) / z.cells.length;
        const [x, , zCoord] = gridToWorld({ col: avgCol, row: avgRow });
        const color =
          z.controller === 'black' ? '#f59e0b' : z.controller === 'white' ? '#38bdf8' : '#e4e4e7';

        return (
          <group key={z.id} position={[x, 0.045, zCoord]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[1.65, 1.88, 32]} />
              <meshBasicMaterial color={color} transparent opacity={z.controller ? 0.65 : 0.34} />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.002, 0]}>
              <circleGeometry args={[1.65, 32]} />
              <meshBasicMaterial color={color} transparent opacity={z.controller ? 0.14 : 0.05} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/** 3D Projectile & Mine markers on the board (Zero pointer handlers — Rule 25). */
function ProjectilesLayer({ projectiles }: { projectiles: BoardProjectile[] }) {
  return (
    <group>
      {projectiles.map((p) => {
        const [x, , z] = gridToWorld(p.pos);
        const color = p.side === 'black' ? '#f59e0b' : '#38bdf8';
        return (
          <group key={p.id} position={[x, 0, z]}>
            {p.isMine ? (
              <group position={[0, 0.14, 0]}>
                <mesh castShadow>
                  <cylinderGeometry args={[0.26, 0.34, 0.14, 12]} />
                  <meshStandardMaterial color="#27272a" roughness={0.6} metalness={0.6} />
                </mesh>
                <mesh position={[0, 0.09, 0]}>
                  <sphereGeometry args={[0.08, 10, 10]} />
                  <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={2.2} />
                </mesh>
              </group>
            ) : (
              <group position={[0, 1.45, 0]}>
                <mesh castShadow rotation={[0.45, 0, 0]}>
                  <coneGeometry args={[0.14, 0.56, 10]} />
                  <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.85} metalness={0.5} />
                </mesh>
                <mesh position={[0, -0.35, -0.15]}>
                  <sphereGeometry args={[0.12, 8, 8]} />
                  <meshBasicMaterial color="#fb923c" transparent opacity={0.9} />
                </mesh>
              </group>
            )}
          </group>
        );
      })}
    </group>
  );
}

/**
 * KB Rule 34: Animated 3D Combat VFX (muzzle flash, kinetic tracers, impact shockwaves).
 * - Combat / Drone / Explosion VFX fire ONLY via `stagedVfx` AFTER the dice roll modal completes
 *   so beams & shockwaves never spoil the dice outcome behind the modal!
 * - Instant non-dice actions (EW Jam, Missile Launch) still fire immediately from `log`.
 */
function BattleVfxLayer({ log, stagedVfx }: { log: GameLogEntry[]; stagedVfx?: StagedVfxBurst | null }) {
  const [burst, setBurst] = useState<{
    seq: number;
    from: [number, number, number];
    to: [number, number, number];
    weaponKind: string;
    penetrated: boolean;
    startedAt: number;
  } | null>(null);
  const lastLogSeqRef = useRef(log.length > 0 ? log[log.length - 1].seq : 0);
  const lastStagedSeqRef = useRef(0);
  const ringRef = useRef<THREE.Mesh>(null);
  const beamRef = useRef<THREE.Mesh>(null);
  const muzzleRef = useRef<THREE.Mesh>(null);

  // Staged post-dice combat VFX burst (fires right after CombatDiceModal closes!)
  useEffect(() => {
    if (!stagedVfx || stagedVfx.seq <= lastStagedSeqRef.current) return;
    lastStagedSeqRef.current = stagedVfx.seq;
    const f = gridToWorld(stagedVfx.fromPos);
    const t = gridToWorld(stagedVfx.toPos);
    setBurst({
      seq: stagedVfx.seq,
      from: [f[0], 1.4, f[2]],
      to: [t[0], 1.32, t[2]],
      weaponKind: stagedVfx.weaponKind,
      penetrated: stagedVfx.penetrated,
      startedAt: performance.now(),
    });
  }, [stagedVfx]);

  // Instant non-dice VFX (EW Jam & Missile Launch)
  useEffect(() => {
    const latest = log[log.length - 1];
    if (!latest || latest.seq <= lastLogSeqRef.current) {
      if (latest && latest.seq < lastLogSeqRef.current) lastLogSeqRef.current = latest.seq;
      return;
    }
    lastLogSeqRef.current = latest.seq;
    const isInstantNonDiceVfx =
      latest.kind === 'ew' || (latest.kind === 'projectile' && latest.weaponKind !== 'explosion');
    if (isInstantNonDiceVfx && latest.fromPos && latest.toPos) {
      const f = gridToWorld(latest.fromPos);
      const t = gridToWorld(latest.toPos);
      setBurst({
        seq: latest.seq,
        from: [f[0], 1.4, f[2]],
        to: [t[0], 1.32, t[2]],
        weaponKind: latest.weaponKind ?? 'ew',
        penetrated: Boolean(latest.penetrated),
        startedAt: performance.now(),
      });
    }
  }, [log]);

  useFrame(() => {
    if (!burst) return;
    const elapsed = (performance.now() - burst.startedAt) / 1000;
    if (elapsed > 0.9) {
      setBurst(null);
      return;
    }
    const p = elapsed / 0.9;
    if (ringRef.current) {
      const s = 0.45 + p * (burst.penetrated ? 3.2 : 1.85);
      ringRef.current.scale.set(s, s, s);
      const mat = ringRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, 1 - p);
    }
    if (beamRef.current) {
      const mat = beamRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, 1 - p * 1.25);
    }
    if (muzzleRef.current) {
      const ms = Math.max(0.01, (1 - p * 2.2) * 1.35);
      muzzleRef.current.scale.setScalar(ms);
      const mat = muzzleRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, 1 - p * 2.1);
    }
  });

  if (!burst) return null;

  const startV = new THREE.Vector3(...burst.from);
  const endV = new THREE.Vector3(...burst.to);
  const midV = startV.clone().add(endV).multiplyScalar(0.5);
  const len = Math.max(0.1, startV.distanceTo(endV));
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    endV.clone().sub(startV).normalize()
  );

  const beamColor =
    burst.weaponKind === 'ew'
      ? '#22d3ee'
      : burst.weaponKind === 'railgun'
        ? '#f97316'
        : burst.weaponKind === 'melee'
          ? '#fde047'
          : '#fed7aa';

  return (
    <group>
      {/* Muzzle Flash Core */}
      <mesh ref={muzzleRef} position={startV}>
        <sphereGeometry args={[0.32, 12, 12]} />
        <meshBasicMaterial color="#fef08a" transparent opacity={0.95} fog={false} />
      </mesh>
      <pointLight position={startV} intensity={3.2} distance={6} color="#fb923c" />

      {/* Kinetic Beam / Tracer */}
      <mesh ref={beamRef} position={midV} quaternion={quat}>
        <cylinderGeometry
          args={[
            burst.weaponKind === 'railgun' ? 0.1 : 0.055,
            burst.weaponKind === 'railgun' ? 0.1 : 0.055,
            len,
            8,
          ]}
        />
        <meshBasicMaterial color={beamColor} transparent opacity={0.95} fog={false} />
      </mesh>

      {/* Impact / Explosion Shockwave Ring */}
      <mesh ref={ringRef} position={[burst.to[0], 0.95, burst.to[2]]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.45, 0.78, 28]} />
        <meshBasicMaterial
          color={burst.penetrated ? '#ef4444' : burst.weaponKind === 'ew' ? '#22d3ee' : '#f59e0b'}
          transparent
          opacity={0.95}
          side={THREE.DoubleSide}
          fog={false}
        />
      </mesh>
    </group>
  );
}

interface WeaponRangeBand {
  key: string;
  range: number; // 0 = Adj Melee, >0 = Manhattan range
  isMeleeAdj: boolean;
  isProjectile: boolean;
  omniDir: boolean;
  label: string;
  color: string;
  badgeCls: string;
  tiles: GridPos[];
  tileKeys: Set<string>;
  weaponIds: Set<string>;
}

/** Merges stepped Manhattan outer boundary strips into one crisp flat 3D ribbon BufferGeometry. */
function buildSteppedBorderGeometry(
  tiles: GridPos[],
  tileKeys: Set<string>,
  thickness: number,
  y: number
): THREE.BufferGeometry {
  const verts: number[] = [];
  const halfTile = TILE_SIZE * 0.5 - 0.05;
  const ht = thickness * 0.5;

  const pushQuad = (x0: number, z0: number, x1: number, z1: number) => {
    verts.push(x0, y, z0, x0, y, z1, x1, y, z1);
    verts.push(x0, y, z0, x1, y, z1, x1, y, z0);
  };

  for (const pos of tiles) {
    const [wx, , wz] = gridToWorld(pos);
    // North edge (row - 1)
    if (!tileKeys.has(`${pos.col},${pos.row - 1}`)) {
      pushQuad(wx - halfTile - ht, wz - halfTile - ht, wx + halfTile + ht, wz - halfTile + ht);
    }
    // South edge (row + 1)
    if (!tileKeys.has(`${pos.col},${pos.row + 1}`)) {
      pushQuad(wx - halfTile - ht, wz + halfTile - ht, wx + halfTile + ht, wz + halfTile + ht);
    }
    // West edge (col - 1)
    if (!tileKeys.has(`${pos.col - 1},${pos.row}`)) {
      pushQuad(wx - halfTile - ht, wz - halfTile - ht, wx - halfTile + ht, wz + halfTile + ht);
    }
    // East edge (col + 1)
    if (!tileKeys.has(`${pos.col + 1},${pos.row}`)) {
      pushQuad(wx + halfTile - ht, wz - halfTile - ht, wx + halfTile + ht, wz + halfTile + ht);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  return geo;
}

/**
 * Solution A: Stepped Manhattan Weapon Range Perimeter Outlines + Hover/Arm Isolation.
 * - Shows crisp stepped perimeter outlines for each unique weapon range on the selected unit
 *   inside its 90° Forward Arc (with compact boundary labels like "R6 · Single Shot" / "Adj · Melee").
 * - When hovering or arming a specific weapon button, isolates & softly fills that exact weapon's
 *   Manhattan tiles while dimming other range bands!
 */
function WeaponRangeOverlayLayer({
  unit,
  focusedWeapon,
  dimmedForMove,
}: {
  unit: BoardUnit;
  focusedWeapon: FocusedWeaponRange | null;
  dimmedForMove: boolean;
}) {
  const bands = useMemo<WeaponRangeBand[]>(() => {
    const rawItems: Array<{
      id: string;
      name: string;
      range: number;
      isMeleeAdj: boolean;
      isProjectile: boolean;
      omniDir: boolean;
    }> = [];

    if (unit.mech) {
      for (const item of getMechAttackActions(unit.mech)) {
        const a: ActionCard = item.action;
        const isMeleeAdj = a.range === null || a.range === 0;
        const omniDir = /Omni[- ]?direction/i.test(a.description || '');
        rawItems.push({
          id: a.id,
          name: a.name.replace(/\s*\(Common\)/i, ''),
          range: isMeleeAdj ? 0 : a.range!,
          isMeleeAdj,
          isProjectile: false,
          omniDir,
        });
      }
      for (const item of getMechProjectileActions(unit)) {
        const r = item.action.range ?? 6;
        rawItems.push({
          id: item.action.id,
          name: item.projectileCard.name,
          range: r,
          isMeleeAdj: false,
          isProjectile: true,
          omniDir: true, // Projectiles deploy in any direction within range
        });
      }
    } else if (unit.drone) {
      for (const a of unit.drone.actions ?? []) {
        const isMeleeAdj = a.range === null || a.range === 0;
        rawItems.push({
          id: a.id,
          name: a.name,
          range: isMeleeAdj ? 0 : a.range!,
          isMeleeAdj,
          isProjectile: false,
          omniDir: true, // Auto drones fire 360° within range
        });
      }
    }

    // Group weapons sharing exact (range, isMeleeAdj, isProjectile, omniDir)
    const grouped = new Map<
      string,
      {
        range: number;
        isMeleeAdj: boolean;
        isProjectile: boolean;
        omniDir: boolean;
        names: string[];
        weaponIds: Set<string>;
      }
    >();

    for (const item of rawItems) {
      const gk = `${item.isMeleeAdj ? 'adj' : item.range}:${item.isProjectile ? 'p' : 'w'}:${item.omniDir ? 'o' : 'f'}`;
      const existing = grouped.get(gk);
      if (existing) {
        if (!existing.names.includes(item.name)) existing.names.push(item.name);
        existing.weaponIds.add(item.id);
      } else {
        grouped.set(gk, {
          range: item.range,
          isMeleeAdj: item.isMeleeAdj,
          isProjectile: item.isProjectile,
          omniDir: item.omniDir,
          names: [item.name],
          weaponIds: new Set([item.id]),
        });
      }
    }

    // Sort longest range first so color assignment gives outer = gold, mid = amber/orange, melee = rose
    const sorted = Array.from(grouped.entries()).sort((a, b) => b[1].range - a[1].range);
    const nonMeleeFiring = sorted.filter(([, g]) => !g.isMeleeAdj && !g.isProjectile);

    return sorted.map(([gk, g]) => {
      const tiles: GridPos[] = [];
      const tileKeys = new Set<string>();
      for (let row = 0; row < BOARD_SIZE; row++) {
        for (let col = 0; col < BOARD_SIZE; col++) {
          const p = { col, row };
          const isSelf = col === unit.pos.col && row === unit.pos.row;
          const inDist = g.isMeleeAdj ? isAdjacent(unit.pos, p) : manhattanRange(unit.pos, p) <= g.range;
          if (!inDist) continue;
          if (!isSelf && !g.omniDir && !isInForwardArc(unit.pos, unit.facing, p)) continue;
          tiles.push(p);
          tileKeys.add(gridKey(p));
        }
      }

      let color = '#facc15';
      let badgeCls = 'border-amber-400/90 bg-zinc-950/92 text-amber-200';
      if (g.isMeleeAdj) {
        color = '#f43f5e';
        badgeCls = 'border-rose-400/90 bg-rose-950/92 text-rose-200';
      } else if (g.isProjectile) {
        color = '#fb923c';
        badgeCls = 'border-orange-400/90 bg-orange-950/92 text-orange-200';
      } else {
        const fireRank = nonMeleeFiring.findIndex(([k]) => k === gk);
        if (fireRank === 0) {
          color = '#facc15';
          badgeCls = 'border-yellow-400/90 bg-zinc-950/92 text-yellow-200';
        } else {
          color = '#f59e0b';
          badgeCls = 'border-amber-500/90 bg-amber-950/92 text-amber-200';
        }
      }

      const shortName =
        g.names.length > 1
          ? `${g.names[0].slice(0, 14)} +${g.names.length - 1}`
          : g.names[0].slice(0, 18);
      const prefix = g.isMeleeAdj ? 'Adj' : `R${g.range}`;
      const label = `${prefix} · ${shortName}`;

      return {
        key: gk,
        range: g.range,
        isMeleeAdj: g.isMeleeAdj,
        isProjectile: g.isProjectile,
        omniDir: g.omniDir,
        label,
        color,
        badgeCls,
        tiles,
        tileKeys,
        weaponIds: g.weaponIds,
      };
    });
  }, [unit]);

  // Precompute merged border geometries + boundary label world coords
  const renderedBands = useMemo(() => {
    const fVec = facingVector(unit.facing);
    const perp = { dc: -fVec.dr, dr: fVec.dc };
    const usedLabelAnchors = new Map<string, number>();

    return bands.map((band, idx) => {
      const isFocused = Boolean(focusedWeapon && band.weaponIds.has(focusedWeapon.id));
      const thickness = isFocused ? 0.13 : 0.085;
      const y = 0.106 + idx * 0.004 + (isFocused ? 0.015 : 0);
      const geo = buildSteppedBorderGeometry(band.tiles, band.tileKeys, thickness, y);

      // Anchor boundary label on the frontmost tile along unit's forward facing
      let bestTile = unit.pos;
      let bestScore = -Infinity;
      for (const p of band.tiles) {
        const dc = p.col - unit.pos.col;
        const dr = p.row - unit.pos.row;
        const fwd = dc * fVec.dc + dr * fVec.dr;
        const lat = Math.abs(dc * perp.dc + dr * perp.dr);
        const score = fwd * 10 - lat * 2;
        if (score > bestScore) {
          bestScore = score;
          bestTile = p;
        }
      }

      const [bx, , bz] = gridToWorld(bestTile);
      const anchorKey = gridKey(bestTile);
      const stackIdx = usedLabelAnchors.get(anchorKey) ?? 0;
      usedLabelAnchors.set(anchorKey, stackIdx + 1);

      const lx = bx + fVec.dc * 0.85 + perp.dc * (stackIdx * 1.45);
      const lz = bz + fVec.dr * 0.85 + perp.dr * (stackIdx * 1.45);

      return { band, geo, isFocused, labelPos: [lx, 0.24, lz] as [number, number, number] };
    });
  }, [bands, focusedWeapon, unit.facing, unit.pos]);

  // Clean up merged geometries on unmount/update
  useEffect(() => {
    return () => {
      renderedBands.forEach((rb) => rb.geo.dispose());
    };
  }, [renderedBands]);

  const hasFocus = Boolean(focusedWeapon && renderedBands.some((rb) => rb.isFocused));

  return (
    <group>
      {renderedBands.map(({ band, geo, isFocused, labelPos }) => {
        const borderOpacity = dimmedForMove
          ? 0.24
          : hasFocus
            ? isFocused
              ? 0.96
              : 0.16
            : 0.72;
        const showLabel = !dimmedForMove && (!hasFocus || isFocused);
        const showFill = isFocused && !dimmedForMove;

        return (
          <group key={band.key}>
            <mesh geometry={geo}>
              <meshBasicMaterial
                color={band.color}
                transparent
                opacity={borderOpacity}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>

            {/* Hover/Arm Isolation: softly tint all exact Manhattan tiles reachable by the focused weapon */}
            {showFill &&
              band.tiles
                .filter((p) => !(p.col === unit.pos.col && p.row === unit.pos.row))
                .map((p) => {
                  const [tx, , tz] = gridToWorld(p);
                  return (
                    <mesh
                      key={`fill-${band.key}-${p.col}-${p.row}`}
                      position={[tx, 0.088, tz]}
                      rotation={[-Math.PI / 2, 0, 0]}
                    >
                      <planeGeometry args={[TILE_SIZE * 0.94, TILE_SIZE * 0.94]} />
                      <meshBasicMaterial
                        color={band.color}
                        transparent
                        opacity={0.14}
                        depthWrite={false}
                      />
                    </mesh>
                  );
                })}

            {/* Crisp Floating Boundary Pill Label */}
            {showLabel && (
              <Html
                position={labelPos}
                center
                zIndexRange={[18, 0]}
                style={{ pointerEvents: 'none', userSelect: 'none' }}
              >
                <div
                  className={`whitespace-nowrap rounded-md border px-1.5 py-0.5 font-mono text-[9px] font-black tracking-tight shadow-md ${band.badgeCls}`}
                >
                  {band.label}
                </div>
              </Html>
            )}
          </group>
        );
      })}
    </group>
  );
}

/** Laser sightline connecting active attacker to hovered/selected target. */
function TacticalLaser({ from, to }: { from: GridPos; to: GridPos }) {
  const geo = useMemo(() => {
    const [x1, , z1] = gridToWorld(from);
    const [x2, , z2] = gridToWorld(to);
    return new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(x1, 1.4, z1),
      new THREE.Vector3(x2, 1.4, z2),
    ]);
  }, [from, to]);

  return (
    <lineSegments geometry={geo}>
      <lineBasicMaterial color="#ef4444" transparent opacity={0.92} />
    </lineSegments>
  );
}

interface PreviewSightline {
  enemyId: string;
  enemyPos: GridPos;
  range: number;
  isBackAttack: boolean;
  coverDice: number;
}

/**
 * Option A Move-Preview 3D Sightlines & Ghost Landing Ring:
 * When hovering a reachable destination tile during Move, renders:
 * - Translucent golden ghost ring on the candidate tile + stride path line
 * - Color-coded elevated 3D sightlines to every enemy with LoS & Range from that spot:
 *   Rose = Back Attack!, Emerald = Clear Shot (0 cover), Amber = Obstructed (+2W/+4W cover)
 * - Crisp non-interactive midpoint tags (pointerEvents: none — KB Rule 25 safe!).
 */
function MoveLosPreviewLayer({
  originPos,
  previewPos,
  sightlines,
}: {
  originPos: GridPos;
  previewPos: GridPos;
  sightlines: PreviewSightline[];
}) {
  const [ox, , oz] = gridToWorld(originPos);
  const [px, , pz] = gridToWorld(previewPos);
  const ghostRingRef = useRef<THREE.Mesh>(null);

  const pathGeo = useMemo(
    () =>
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(ox, 0.18, oz),
        new THREE.Vector3(px, 0.18, pz),
      ]),
    [ox, oz, px, pz]
  );

  useFrame((state) => {
    if (ghostRingRef.current) {
      const s = 1 + Math.sin(state.clock.elapsedTime * 5.0) * 0.05;
      ghostRingRef.current.scale.set(s, s, 1);
    }
  });

  return (
    <group>
      {/* Stride preview line from current position to candidate destination */}
      <lineSegments geometry={pathGeo}>
        <lineBasicMaterial color="#38bdf8" transparent opacity={0.78} />
      </lineSegments>

      {/* Pulsing golden ghost landing ring on hovered destination tile */}
      <mesh ref={ghostRingRef} position={[px, 0.13, pz]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.68, 0.88, 36]} />
        <meshBasicMaterial color="#fbbf24" transparent opacity={0.92} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <mesh position={[px, 0.11, pz]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.68, 32]} />
        <meshBasicMaterial color="#fbbf24" transparent opacity={0.18} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>

      {/* Elevated 3D LoS sightlines to every visible enemy in Range */}
      {sightlines.map((sl) => {
        const [ex, , ez] = gridToWorld(sl.enemyPos);
        const start = new THREE.Vector3(px, 1.42, pz);
        const end = new THREE.Vector3(ex, 1.42, ez);
        const mid = start.clone().add(end).multiplyScalar(0.5);
        const len = Math.max(0.1, start.distanceTo(end));
        const quat = new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          end.clone().sub(start).normalize()
        );
        const color = sl.isBackAttack ? '#f43f5e' : sl.coverDice > 0 ? '#f59e0b' : '#10b981';
        const tag = sl.isBackAttack
          ? `R${sl.range} BACK!`
          : sl.coverDice > 0
            ? `R${sl.range} +${sl.coverDice}W`
            : `R${sl.range} CLEAR`;
        const badgeCls = sl.isBackAttack
          ? 'border-rose-400/90 bg-rose-950/92 text-rose-100'
          : sl.coverDice > 0
            ? 'border-amber-400/90 bg-amber-950/92 text-amber-100'
            : 'border-emerald-400/90 bg-emerald-950/92 text-emerald-100';

        return (
          <group key={sl.enemyId}>
            <mesh position={mid} quaternion={quat}>
              <cylinderGeometry args={[sl.isBackAttack ? 0.042 : 0.028, sl.isBackAttack ? 0.042 : 0.028, len, 6]} />
              <meshBasicMaterial color={color} transparent opacity={sl.coverDice > 0 && !sl.isBackAttack ? 0.72 : 0.92} fog={false} />
            </mesh>
            <Html
              position={[mid.x, 1.68, mid.z]}
              center
              zIndexRange={[20, 0]}
              style={{ pointerEvents: 'none', userSelect: 'none' }}
            >
              <div
                className={`whitespace-nowrap rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-black shadow-lg ${badgeCls}`}
              >
                {tag}
              </div>
            </Html>
          </group>
        );
      })}
    </group>
  );
}

/**
 * High-visibility 3D tactical beacon for Active, Selected, or Target-Locked units:
 * - Pulsing outer ground halo + 4 rotating corner reticle brackets strictly OUTSIDE the miniature plinth base.
 * - Subtle vertical light column on the active/commanded unit so you spot it instantly from any zoom/angle.
 * - Bobbing inverted 3D chevron + crisp floating callsign badge (pointerEvents: none — KB Rule 25 safe!).
 */
function UnitSelectionBeacon({
  unit,
  role,
}: {
  unit: BoardUnit;
  role: 'active' | 'selected' | 'target';
}) {
  const [wx, , wz] = gridToWorld(unit.pos);
  const beaconGroupRef = useRef<THREE.Group>(null);
  const initializedRef = useRef(false);
  const targetXzRef = useRef<[number, number]>([wx, wz]);
  targetXzRef.current = [wx, wz];
  const bracketsRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const chevronRef = useRef<THREE.Mesh>(null);
  const beamRef = useRef<THREE.Mesh>(null);

  const isMech = unit.kind === 'mech';
  const rInner = isMech ? 1.07 : 0.76;
  const rOuter = isMech ? 1.18 : 0.86;
  const rBracket = isMech ? 1.29 : 0.96;
  const topY = isMech ? 3.12 : unit.isFlying ? 2.28 : 1.92;
  const walkSpeed = isMech ? 4.2 : 5.4;

  const color = role === 'active' ? '#fbbf24' : role === 'selected' ? '#38bdf8' : '#ef4444';
  const badgeText =
    role === 'active'
      ? `${unit.callsign} · ACTIVE`
      : role === 'target'
        ? `⊕ TARGET · ${unit.callsign}`
        : `${unit.callsign} · SELECTED`;
  const badgeCls =
    role === 'active'
      ? 'border-amber-400/90 bg-zinc-950/92 text-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.45)]'
      : role === 'target'
        ? 'border-red-500/90 bg-red-950/92 text-red-100 shadow-[0_0_16px_rgba(239,68,68,0.5)]'
        : 'border-sky-400/90 bg-zinc-950/92 text-sky-200 shadow-[0_0_14px_rgba(56,189,248,0.4)]';

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    const dt = Math.min(delta, 0.05);
    if (beaconGroupRef.current) {
      const [tx, tz] = targetXzRef.current;
      if (!initializedRef.current) {
        beaconGroupRef.current.position.set(tx, 0, tz);
        initializedRef.current = true;
      } else {
        const cur = beaconGroupRef.current.position;
        const dx = tx - cur.x;
        const dz = tz - cur.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.04) {
          const step = Math.min(dist, dt * walkSpeed);
          cur.x += (dx / dist) * step;
          cur.z += (dz / dist) * step;
        } else {
          cur.set(tx, 0, tz);
        }
      }
    }
    if (bracketsRef.current) {
      bracketsRef.current.rotation.y += (role === 'target' ? -1.4 : 0.75) * dt;
    }
    if (ringRef.current) {
      const pulse = 1 + Math.sin(t * 4.2) * 0.035;
      ringRef.current.scale.set(pulse, pulse, 1);
    }
    if (chevronRef.current) {
      chevronRef.current.position.y = topY + Math.sin(t * 4.5) * 0.11;
      chevronRef.current.rotation.y = t * 2.1;
    }
    if (beamRef.current) {
      const mat = beamRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.12 + Math.sin(t * 3.4) * 0.04;
    }
  });

  const corners = [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2];

  return (
    <group ref={beaconGroupRef}>
      {/* Bright Pulsing Outer Ground Halo (sits cleanly outside the 0.99 plinth rim!) */}
      <mesh ref={ringRef} position={[0, 0.095, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[rInner, rOuter, 48]} />
        <meshBasicMaterial color={color} transparent opacity={0.92} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>

      {/* 4 Rotating Corner Reticle Arcs */}
      <group ref={bracketsRef} position={[0, 0.105, 0]}>
        {corners.map((ang, idx) => (
          <mesh key={idx} rotation={[-Math.PI / 2, 0, ang]}>
            <ringGeometry args={[rBracket - 0.055, rBracket + 0.04, 12, 1, -0.34, 0.68]} />
            <meshBasicMaterial color={color} transparent opacity={0.95} side={THREE.DoubleSide} depthWrite={false} />
          </mesh>
        ))}
      </group>

      {/* Subtle Vertical Tactical Light Column (Active / Target units) */}
      {(role === 'active' || role === 'target') && (
        <mesh ref={beamRef} position={[0, topY * 0.45, 0]}>
          <cylinderGeometry args={[rInner * 0.82, rInner * 1.02, topY * 0.88, 24, 1, true]} />
          <meshBasicMaterial color={color} transparent opacity={0.13} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      )}

      {/* Bobbing 3D Inverted Overhead Chevron Marker */}
      <mesh ref={chevronRef} position={[0, topY, 0]} rotation={[Math.PI, 0, 0]}>
        <coneGeometry args={[0.2, 0.34, 4]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={1.6}
          roughness={0.2}
          metalness={0.3}
        />
      </mesh>

      {/* Floating Crisp Callsign Badge (strictly non-interactive so ground tiles always receive clicks!) */}
      <Html
        position={[0, topY + 0.46, 0]}
        center
        zIndexRange={[10, 0]}
        style={{ pointerEvents: 'none', userSelect: 'none' }}
      >
        <div
          className={`whitespace-nowrap rounded-full border px-2.5 py-0.5 font-sans text-[10px] font-black uppercase tracking-wider backdrop-blur-sm ${badgeCls}`}
        >
          {badgeText}
        </div>
      </Html>
    </group>
  );
}

/**
 * Smooth 60fps keyboard camera controls over the 3D lunar battlefield:
 * - WASD / Arrow keys: camera-relative horizontal pan (speed scales with zoom, clamped to board bounds).
 * - Q / E: smooth camera yaw rotation around current orbit target.
 * - C: smoothly center camera on the currently selected/active unit.
 * - Ignores keystrokes when focused on form fields or when modifier keys (Ctrl/Meta/Alt) are held.
 */
function KeyboardCameraRig({
  controlsRef,
  focusPos,
  focusRequest,
  teamPose,
  cameraResetKey,
}: {
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
  focusPos: GridPos | null;
  focusRequest?: { pos: GridPos; seq: number } | null;
  teamPose: { position: [number, number, number]; target: [number, number, number] };
  cameraResetKey?: string | number;
}) {
  const { camera } = useThree();
  const keysRef = useRef<Set<string>>(new Set());
  const forwardRef = useRef(new THREE.Vector3());
  const rightRef = useRef(new THREE.Vector3());
  const moveRef = useRef(new THREE.Vector3());
  const offsetRef = useRef(new THREE.Vector3());
  const upRef = useRef(new THREE.Vector3(0, 1, 0));
  const glideGoalRef = useRef<THREE.Vector3 | null>(null);
  const focusPosRef = useRef<GridPos | null>(focusPos);
  focusPosRef.current = focusPos;
  const teamPoseRef = useRef(teamPose);
  teamPoseRef.current = teamPose;
  const appliedResetKeyRef = useRef<string | number | null>(null);

  // Snap camera behind & centered over the player's own team on initial launch or new match
  const resetKey = cameraResetKey ?? '__init__';
  useEffect(() => {
    if (appliedResetKeyRef.current === resetKey) return;
    const controls = controlsRef.current;
    if (!controls) return;
    appliedResetKeyRef.current = resetKey;
    glideGoalRef.current = null;
    const pose = teamPoseRef.current;
    camera.position.set(...pose.position);
    controls.target.set(...pose.target);
    controls.update();
  }, [resetKey, camera, controlsRef]);

  useEffect(() => {
    if (!focusRequest) return;
    const [wx, , wz] = gridToWorld(focusRequest.pos);
    glideGoalRef.current = new THREE.Vector3(wx, 0, wz);
  }, [focusRequest?.seq]);

  useEffect(() => {
    const isEditable = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isEditable(e.target)) return;
      const code = e.code;
      if (code === 'KeyC' && focusPosRef.current) {
        const [wx, , wz] = gridToWorld(focusPosRef.current);
        glideGoalRef.current = new THREE.Vector3(wx, 0, wz);
        return;
      }
      if (
        code === 'KeyW' ||
        code === 'KeyA' ||
        code === 'KeyS' ||
        code === 'KeyD' ||
        code === 'KeyQ' ||
        code === 'KeyE' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight'
      ) {
        if (code.startsWith('Arrow')) e.preventDefault();
        glideGoalRef.current = null; // Manual pan cancels auto-glide immediately
        keysRef.current.add(code);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
    };

    const onBlur = () => {
      keysRef.current.clear();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  useFrame((_, delta) => {
    const keys = keysRef.current;
    const controls = controlsRef.current;
    if (!controls) return;
    if (appliedResetKeyRef.current !== resetKey) {
      appliedResetKeyRef.current = resetKey;
      glideGoalRef.current = null;
      const pose = teamPoseRef.current;
      camera.position.set(...pose.position);
      controls.target.set(...pose.target);
      controls.update();
      return;
    }
    const dt = Math.min(delta, 0.05);
    let changed = false;

    // 0. Smooth camera center glide (triggered by C key or clicking active unit portrait)
    if (glideGoalRef.current) {
      const goal = glideGoalRef.current;
      const dx = goal.x - controls.target.x;
      const dz = goal.z - controls.target.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.06) {
        controls.target.x = goal.x;
        controls.target.z = goal.z;
        camera.position.x += dx;
        camera.position.z += dz;
        glideGoalRef.current = null;
        changed = true;
      } else {
        const alpha = Math.min(1, dt * 8.5);
        controls.target.x += dx * alpha;
        controls.target.z += dz * alpha;
        camera.position.x += dx * alpha;
        camera.position.z += dz * alpha;
        changed = true;
      }
    }

    if (keys.size > 0) {
      // 1. Camera-relative horizontal pan (WASD + Arrow keys)
      const fwdInput = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
      const rightInput = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);

      if (fwdInput !== 0 || rightInput !== 0) {
        camera.getWorldDirection(forwardRef.current);
        forwardRef.current.y = 0;
        if (forwardRef.current.lengthSq() > 1e-6) {
          forwardRef.current.normalize();
        } else {
          forwardRef.current.set(0, 0, -1);
        }
        rightRef.current.crossVectors(forwardRef.current, upRef.current).normalize();

        moveRef.current
          .set(0, 0, 0)
          .addScaledVector(forwardRef.current, fwdInput)
          .addScaledVector(rightRef.current, rightInput);
        if (moveRef.current.lengthSq() > 1) moveRef.current.normalize();

        const dist = camera.position.distanceTo(controls.target);
        const speed = Math.max(9, dist * 0.68);
        moveRef.current.multiplyScalar(speed * dt);

        const nextX = THREE.MathUtils.clamp(controls.target.x + moveRef.current.x, -14, 14);
        const nextZ = THREE.MathUtils.clamp(controls.target.z + moveRef.current.z, -14, 14);
        const dx = nextX - controls.target.x;
        const dz = nextZ - controls.target.z;

        if (Math.abs(dx) > 1e-6 || Math.abs(dz) > 1e-6) {
          controls.target.x = nextX;
          controls.target.z = nextZ;
          camera.position.x += dx;
          camera.position.z += dz;
          changed = true;
        }
      }

      // 2. Smooth Q/E yaw rotation around current orbit target
      const rotInput = (keys.has('KeyQ') ? 1 : 0) - (keys.has('KeyE') ? 1 : 0);
      if (rotInput !== 0) {
        offsetRef.current.copy(camera.position).sub(controls.target);
        offsetRef.current.applyAxisAngle(upRef.current, rotInput * 1.45 * dt);
        camera.position.copy(controls.target).add(offsetRef.current);
        changed = true;
      }
    }

    if (changed) {
      controls.update();
    }
  });

  return null;
}

export function TabletopBoard({
  state,
  selectedUnitId,
  commandFocusUnitId = null,
  focusRequest = null,
  cameraResetKey,
  stagedAnimTrigger = null,
  stagedVfx = null,
  impactUnitId = null,
  impactSlot = null,
  movePreviewUnit = null,
  movePreviewMaxRange = 0,
  focusedWeapon = null,
  reachableTiles,
  attackTargetIds,
  projectileRangeTiles,
  gmMoveMode,
  showOverlays,
  onTileClick,
  onTileHover,
}: TabletopBoardProps) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const [hoveredTile, setHoveredTile] = useState<GridPos | null>(null);
  const [dyingUnits, setDyingUnits] = useState<BoardUnit[]>([]);
  const prevLivingMapRef = useRef<Map<string, BoardUnit>>(new Map());

  // Terrain & Control Zone Hover / Touch Long-Tap Popover state (KB Rule 8 & Rule 24)
  const [featureTip, setFeatureTip] = useState<{
    info: BoardFeatureTooltip;
    x: number;
    y: number;
    fromTouch: boolean;
  } | null>(null);
  const tipHoverTimerRef = useRef<number | null>(null);
  const tipLongPressTimerRef = useRef<number | null>(null);
  const tipTouchOriginRef = useRef<{ x: number; y: number } | null>(null);
  const suppressTileClickUntilRef = useRef<number>(0);

  const clearFeatureTipTimers = useCallback(() => {
    if (tipHoverTimerRef.current !== null) {
      window.clearTimeout(tipHoverTimerRef.current);
      tipHoverTimerRef.current = null;
    }
    if (tipLongPressTimerRef.current !== null) {
      window.clearTimeout(tipLongPressTimerRef.current);
      tipLongPressTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearFeatureTipTimers();
  }, [clearFeatureTipTimers]);

  // Dismiss touch terrain tooltip on outside tap, pan drag, or Escape
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch' && tipTouchOriginRef.current) {
        if (Math.hypot(e.clientX - tipTouchOriginRef.current.x, e.clientY - tipTouchOriginRef.current.y) > 10) {
          clearFeatureTipTimers();
          tipTouchOriginRef.current = null;
        }
      }
      if (e.pointerType === 'mouse' && e.buttons !== 0) {
        clearFeatureTipTimers();
        setFeatureTip(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        clearFeatureTipTimers();
        setFeatureTip(null);
      }
    };
    const onDown = (e: PointerEvent) => {
      if (featureTip?.fromTouch && e.pointerType === 'touch') {
        setFeatureTip(null);
      }
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [clearFeatureTipTimers, featureTip?.fromTouch]);

  const featureTipRef = useRef(featureTip);
  featureTipRef.current = featureTip;

  const scheduleFeatureHover = useCallback(
    (info: BoardFeatureTooltip | null, clientX?: number, clientY?: number) => {
      clearFeatureTipTimers();
      if (!info || clientX === undefined || clientY === undefined) {
        setFeatureTip((cur) => (cur?.fromTouch ? cur : null));
        return;
      }
      if (featureTipRef.current && !featureTipRef.current.fromTouch && featureTipRef.current.info.title === info.title) {
        setFeatureTip({ info, x: clientX, y: clientY, fromTouch: false });
        return;
      }
      tipHoverTimerRef.current = window.setTimeout(() => {
        setFeatureTip({ info, x: clientX, y: clientY, fromTouch: false });
      }, 120);
    },
    [clearFeatureTipTimers]
  );

  const startFeatureLongTap = useCallback(
    (info: BoardFeatureTooltip, clientX: number, clientY: number) => {
      clearFeatureTipTimers();
      tipTouchOriginRef.current = { x: clientX, y: clientY };
      tipLongPressTimerRef.current = window.setTimeout(() => {
        suppressTileClickUntilRef.current = performance.now() + 450;
        setFeatureTip({ info, x: clientX, y: clientY, fromTouch: true });
      }, 380);
    },
    [clearFeatureTipTimers]
  );

  const endFeatureLongTap = useCallback(() => {
    if (tipLongPressTimerRef.current !== null) {
      window.clearTimeout(tipLongPressTimerRef.current);
      tipLongPressTimerRef.current = null;
    }
    tipTouchOriginRef.current = null;
  }, []);

  const handleTerrainPropHover = useCallback(
    (piece: TerrainPiece | null, clientX?: number, clientY?: number) => {
      scheduleFeatureHover(piece ? describeTerrainPiece(piece) : null, clientX, clientY);
    },
    [scheduleFeatureHover]
  );

  const handleTerrainPropLongTapStart = useCallback(
    (piece: TerrainPiece, clientX: number, clientY: number) => {
      startFeatureLongTap(describeTerrainPiece(piece), clientX, clientY);
    },
    [startFeatureLongTap]
  );

  const terrainByGridKey = useMemo(() => {
    const m = new Map<string, TerrainPiece>();
    for (const t of state.terrain) {
      if (t.destroyed) continue;
      for (const pos of getTerrainLargeGrids(t)) {
        const k = gridKey(pos);
        const existing = m.get(k);
        if (!existing || t.height > existing.height) {
          m.set(k, t);
        }
      }
    }
    return m;
  }, [state.terrain]);

  const controlZoneByGridKey = useMemo(() => {
    const m = new Map<string, ControlZoneState>();
    for (const z of state.controlZones) {
      for (const c of z.cells) {
        m.set(gridKey(c), z);
      }
    }
    return m;
  }, [state.controlZones]);
  const initialTeamPose = useMemo(
    () => computeTeamCameraPose(state),
    // Recompute team camera pose only when starting a new match / switching sides
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cameraResetKey, state.mode, state.scenarioId]
  );

  // Keep newly destroyed mechs on the board for 2.2s so their Death collapse animation plays out visibly!
  useEffect(() => {
    const prevLiving = prevLivingMapRef.current;
    const newlyDead: BoardUnit[] = [];
    const currentLiving = new Map<string, BoardUnit>();
    for (const u of state.units) {
      if (!u.destroyed) {
        currentLiving.set(u.id, u);
      } else if (prevLiving.has(u.id)) {
        newlyDead.push(u);
      }
    }
    prevLivingMapRef.current = currentLiving;

    if (newlyDead.length === 0) return;
    setDyingUnits((prev) => {
      const ids = new Set(newlyDead.map((d) => d.id));
      return [...prev.filter((x) => !ids.has(x.id)), ...newlyDead];
    });
    const timer = window.setTimeout(() => {
      const ids = new Set(newlyDead.map((d) => d.id));
      setDyingUnits((prev) => prev.filter((x) => !ids.has(x.id)));
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [state.units]);

  // Clear dying ghosts immediately on new match reset
  useEffect(() => {
    setDyingUnits([]);
    prevLivingMapRef.current = new Map(state.units.filter((u) => !u.destroyed).map((u) => [u.id, u]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraResetKey]);
  const [hasMiddleBtn, setHasMiddleBtn] = useState<boolean>(() => {
    try {
      return localStorage.getItem(MIDDLE_BTN_KEY) === '1';
    } catch {
      return false;
    }
  });

  // KB Rule 27: Prevent Windows middle-button autoscroll & remember 3-button mouse once middle is used
  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (e.button === 1) {
        e.preventDefault();
        if (!hasMiddleBtn) {
          setHasMiddleBtn(true);
          try {
            localStorage.setItem(MIDDLE_BTN_KEY, '1');
          } catch {
            // ignore
          }
        }
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    return () => window.removeEventListener('pointerdown', handlePointerDown);
  }, [hasMiddleBtn]);

  const selectedUnit = useMemo(
    () => state.units.find((u) => u.id === selectedUnitId && !u.destroyed) ?? null,
    [state.units, selectedUnitId]
  );

  const unitByGridKey = useMemo(() => {
    const m = new Map<string, BoardUnit>();
    for (const u of state.units) {
      if (!u.destroyed) m.set(gridKey(u.pos), u);
    }
    return m;
  }, [state.units]);

  // Trigger live 3D Shoot / Melee animations ONLY from post-dice stagedAnimTrigger (never behind the dice modal!)
  const latestAnimByUnitId = useMemo(() => {
    const m = new Map<string, { clip: 'Shoot' | 'Melee'; seq: number }>();
    if (stagedAnimTrigger) {
      m.set(stagedAnimTrigger.unitId, {
        clip: stagedAnimTrigger.clip,
        seq: stagedAnimTrigger.seq,
      });
    }
    return m;
  }, [stagedAnimTrigger]);

  // All 144 Large Grid tiles (ONLY elements on the entire 3D board that carry pointer handlers — KB Rule 25!)
  const tiles = useMemo(() => {
    const arr: GridPos[] = [];
    for (let row = 0; row < BOARD_SIZE; row++) {
      for (let col = 0; col < BOARD_SIZE; col++) {
        arr.push({ col, row });
      }
    }
    return arr;
  }, []);

  const hoveredEnemyUnit = useMemo(() => {
    if (!hoveredTile) return null;
    const u = unitByGridKey.get(gridKey(hoveredTile));
    return u && attackTargetIds.has(u.id) ? u : null;
  }, [hoveredTile, unitByGridKey, attackTargetIds]);

  // Option A + B: Precompute LoS/Cover/Back-Attack sightlines for every reachable move tile!
  const moveLosByTileKey = useMemo(() => {
    const out = new Map<
      string,
      { sightlines: PreviewSightline[]; clearCount: number; coverCount: number; backCount: number }
    >();
    if (!movePreviewUnit || reachableTiles.size === 0 || movePreviewMaxRange <= 0) return out;
    const enemies = state.units.filter((u) => !u.destroyed && u.side !== movePreviewUnit.side);
    if (enemies.length === 0) return out;
    const refs = toUnitRefs(state.units);

    for (const [k, tile] of reachableTiles.entries()) {
      const sightlines: PreviewSightline[] = [];
      let clearCount = 0;
      let coverCount = 0;
      let backCount = 0;

      for (const enemy of enemies) {
        const dist = manhattanRange(tile.pos, enemy.pos);
        const inRange =
          movePreviewMaxRange <= 1 ? isAdjacent(tile.pos, enemy.pos) : dist <= movePreviewMaxRange;
        if (!inRange) continue;
        const los = checkLineOfSight(
          tile.pos,
          enemy.pos,
          state.terrain,
          refs,
          movePreviewUnit.id,
          enemy.id,
          movePreviewUnit.isAerial,
          enemy.isAerial
        );
        if (!los.hasLos) continue;
        const isBackAttack = isInRearArc(enemy.pos, enemy.facing, tile.pos);
        const coverDice = (los.terrainProtection ? 2 : 0) + (los.unitProtection ? 2 : 0);
        sightlines.push({
          enemyId: enemy.id,
          enemyPos: enemy.pos,
          range: dist,
          isBackAttack,
          coverDice,
        });
        if (isBackAttack) backCount++;
        else if (coverDice > 0) coverCount++;
        else clearCount++;
      }

      if (sightlines.length > 0) {
        out.set(k, { sightlines, clearCount, coverCount, backCount });
      }
    }
    return out;
  }, [movePreviewUnit, movePreviewMaxRange, reachableTiles, state.units, state.terrain]);

  const hoveredMovePreview = useMemo(() => {
    if (!movePreviewUnit || !hoveredTile) return null;
    const k = gridKey(hoveredTile);
    if (!reachableTiles.has(k)) return null;
    return {
      pos: hoveredTile,
      sightlines: moveLosByTileKey.get(k)?.sightlines ?? [],
    };
  }, [movePreviewUnit, hoveredTile, reachableTiles, moveLosByTileKey]);

  return (
    <div
      className="relative h-full w-full overflow-hidden bg-[#13151a] select-none"
      onContextMenu={(e) => {
        // Prevent browser long-press context menu when inspecting terrain on touchscreens (KB Rule 24)
        e.preventDefault();
      }}
      onPointerLeave={() => {
        clearFeatureTipTimers();
        setFeatureTip((cur) => (cur?.fromTouch ? cur : null));
      }}
    >
      {/* Compact Camera / Controls Hint Pill (positioned cleanly under top-left pill so it never overlaps bottom Action Bar) */}
      <div className="pointer-events-none absolute left-3 top-[68px] z-10 hidden xl:flex items-center gap-2 rounded-lg border border-zinc-800/70 bg-zinc-950/75 px-2.5 py-1 text-[10px] text-zinc-400 backdrop-blur">
        <span>Click tile to pick</span>
        <span>•</span>
        <span>WASD/Arrows: Pan</span>
        <span>•</span>
        <span>Q/E or Right-drag: Rotate</span>
        <span>•</span>
        <span>C: Center Unit</span>
        <span>•</span>
        <span>Wheel: Zoom</span>
      </div>

      <Canvas
        shadows
        camera={{ position: initialTeamPose.position, fov: 38 }}
        dpr={[1, 2]}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.16 }}
      >
        <color attach="background" args={['#14161c']} />
        <fog attach="fog" args={['#181a21', 34, 72]} />

        {/* Offline Procedural PMREM Environment for Painted Metallic & Ceramic Armor */}
        <Environment resolution={128} frames={1} environmentIntensity={0.62}>
          <Lightformer intensity={2.8} color="#fff7e6" position={[-14, 14, 10]} scale={[16, 10, 1]} />
          <Lightformer intensity={1.5} color="#93c5fd" position={[14, 10, -14]} scale={[14, 10, 1]} />
          <Lightformer intensity={0.75} color="#a8a29e" position={[0, -8, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[26, 26, 1]} />
        </Environment>

        {/* Sunlit High-Contrast Lunar Diorama Lighting (matches proof_gritty_diorama!) */}
        <hemisphereLight args={['#dce4f0', '#3f3a34', 0.72]} />
        <directionalLight
          position={[-16, 14.5, 11]}
          intensity={3.15}
          color="#fff3da"
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-near={2}
          shadow-camera-far={58}
          shadow-camera-left={-16}
          shadow-camera-right={16}
          shadow-camera-top={16}
          shadow-camera-bottom={-16}
          shadow-bias={-0.0004}
        />
        {/* Crisp Lunar Back-Rim Key Separation */}
        <directionalLight position={[15, 9, -15]} intensity={1.15} color="#93c5fd" />

        <LunarBattlefieldBase />
        <ControlZonesLayer zones={state.controlZones} />
        <TerrainLayer
          terrain={state.terrain}
          onTerrainHover={handleTerrainPropHover}
          onTerrainLongTapStart={handleTerrainPropLongTapStart}
          onTerrainLongTapEnd={endFeatureLongTap}
        />

        {/* KB Rule 25: Tile-Only Picking & Tactical Overlays (12×12 Large Grid) */}
        <group>
          {tiles.map((pos) => {
            const k = gridKey(pos);
            const [x, , z] = gridToWorld(pos);
            const reach = reachableTiles.get(k);
            const isProjTile = Boolean(projectileRangeTiles?.has(k));
            const occ = unitByGridKey.get(k);
            const isTarget = Boolean(occ && attackTargetIds.has(occ.id));
            const isSelectedTile = Boolean(
              selectedUnit && selectedUnit.pos.col === pos.col && selectedUnit.pos.row === pos.row
            );
            const isHovered = Boolean(hoveredTile && hoveredTile.col === pos.col && hoveredTile.row === pos.row);
            const inArc =
              showOverlays &&
              selectedUnit &&
              !isSelectedTile &&
              isInForwardArc(selectedUnit.pos, selectedUnit.facing, pos);

            let fillColor: string | null = null;
            let opacity = 0;

            if (isTarget) {
              fillColor = '#ef4444';
              opacity = isHovered ? 0.52 : 0.34;
            } else if (isProjTile) {
              fillColor = '#f97316';
              opacity = isHovered ? 0.5 : 0.22;
            } else if (reach) {
              fillColor = reach.triggersCrushTerrainId ? '#f97316' : '#38bdf8';
              opacity = isHovered ? 0.48 : 0.26;
            } else if (gmMoveMode && isHovered) {
              fillColor = '#a855f7';
              opacity = 0.44;
            } else if (isSelectedTile) {
              fillColor = '#fbbf24';
              opacity = 0.24;
            } else if (isHovered) {
              fillColor = '#e4e4e7';
              opacity = 0.16;
            } else if (inArc) {
              fillColor = selectedUnit.side === 'black' ? '#f59e0b' : '#38bdf8';
              opacity = 0.055;
            }

            const losStats = reach ? moveLosByTileKey.get(k) : undefined;
            const pipColor = losStats
              ? losStats.backCount > 0
                ? '#f43f5e'
                : losStats.clearCount > 0
                  ? '#10b981'
                  : '#f59e0b'
              : null;

            return (
              <group key={k}>
                <mesh
                  position={[x, 0.082, z]}
                  rotation={[-Math.PI / 2, 0, 0]}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (performance.now() < suppressTileClickUntilRef.current) return;
                    clearFeatureTipTimers();
                    setFeatureTip(null);
                    onTileClick(pos);
                  }}
                  onPointerOver={(e: ThreeEvent<PointerEvent>) => {
                    e.stopPropagation();
                    setHoveredTile(pos);
                    onTileHover?.(pos);
                    if (e.pointerType === 'mouse' && e.buttons === 0) {
                      const terr = terrainByGridKey.get(k);
                      const zone = !terr && !occ ? controlZoneByGridKey.get(k) : undefined;
                      if (terr) {
                        scheduleFeatureHover(describeTerrainPiece(terr), e.clientX, e.clientY);
                      } else if (zone) {
                        scheduleFeatureHover(describeControlZone(zone), e.clientX, e.clientY);
                      } else {
                        scheduleFeatureHover(null);
                      }
                    }
                  }}
                  onPointerMove={(e: ThreeEvent<PointerEvent>) => {
                    if (e.pointerType !== 'mouse' || e.buttons !== 0) return;
                    const terr = terrainByGridKey.get(k);
                    const zone = !terr && !occ ? controlZoneByGridKey.get(k) : undefined;
                    if (terr) {
                      scheduleFeatureHover(describeTerrainPiece(terr), e.clientX, e.clientY);
                    } else if (zone) {
                      scheduleFeatureHover(describeControlZone(zone), e.clientX, e.clientY);
                    }
                  }}
                  onPointerOut={(e: ThreeEvent<PointerEvent>) => {
                    e.stopPropagation();
                    setHoveredTile((cur) => (cur && cur.col === pos.col && cur.row === pos.row ? null : cur));
                    onTileHover?.(null);
                    if (e.pointerType === 'mouse') {
                      scheduleFeatureHover(null);
                    }
                  }}
                  onPointerDown={(e: ThreeEvent<PointerEvent>) => {
                    if (e.pointerType === 'touch') {
                      const terr = terrainByGridKey.get(k);
                      const zone = !terr && !occ ? controlZoneByGridKey.get(k) : undefined;
                      if (terr) startFeatureLongTap(describeTerrainPiece(terr), e.clientX, e.clientY);
                      else if (zone) startFeatureLongTap(describeControlZone(zone), e.clientX, e.clientY);
                    }
                  }}
                  onPointerUp={() => endFeatureLongTap()}
                >
                  <planeGeometry args={[TILE_SIZE * 0.96, TILE_SIZE * 0.96]} />
                  <meshBasicMaterial
                    color={fillColor ?? '#000000'}
                    transparent
                    opacity={opacity}
                    depthWrite={false}
                  />
                </mesh>

                {/* Option B: Reachable-Tile Firing Lane Pip (Rose = Back Attack, Emerald = Clear Shot, Amber = +2W Cover) */}
                {pipColor && (
                  <mesh position={[x + 0.64, 0.098, z - 0.64]} rotation={[-Math.PI / 2, 0, Math.PI / 4]}>
                    <circleGeometry args={[0.19, 4]} />
                    <meshBasicMaterial color={pipColor} transparent opacity={0.94} depthWrite={false} />
                  </mesh>
                )}
              </group>
            );
          })}
        </group>

        {/* Units Layer — ZERO pointer handlers (KB Rule 25)! Keeps dying units mounted with same key for seamless Death collapse */}
        <group>
          {(() => {
            const dyingIds = new Set(dyingUnits.map((d) => d.id));
            const renderedUnits = [
              ...state.units.filter((u) => !u.destroyed && !dyingIds.has(u.id)),
              ...dyingUnits,
            ];
            return renderedUnits.map((u) => {
              const worldPos = gridToWorld(u.pos);
              const isDying = u.destroyed || dyingIds.has(u.id);
              if (u.kind === 'mech' && u.mech) {
                return (
                  <MechMiniature
                    key={u.id}
                    mech={u.mech}
                    position={worldPos}
                    rotationY={facingToRadians(u.facing)}
                    actionTrigger={isDying ? null : latestAnimByUnitId.get(u.id) ?? null}
                    forceDeath={isDying}
                    impactFlash={isDying || impactUnitId === u.id}
                    highlightedSlot={isDying || impactUnitId === u.id ? impactSlot : null}
                  />
                );
              }
              return (
                <DroneMiniature
                  key={u.id}
                  unit={u}
                  position={worldPos}
                  isSelected={!isDying && u.id === selectedUnitId}
                  forceDeath={isDying}
                  actionTrigger={isDying ? null : latestAnimByUnitId.get(u.id) ?? null}
                />
              );
            });
          })()}
        </group>

        {/* High-Visibility Selection, Active-Turn & Target-Lock 3D Beacons (outside plinth rim + overhead tag) */}
        <group>
          {state.units
            .filter((u) => !u.destroyed)
            .map((u) => {
              const isTarget = attackTargetIds.has(u.id);
              const isActive =
                u.id === state.activeUnitId || (state.phase === 'command' && u.id === commandFocusUnitId);
              const isSel = u.id === selectedUnitId;
              if (isTarget) {
                return <UnitSelectionBeacon key={`beacon-${u.id}`} unit={u} role="target" />;
              }
              if (isActive) {
                return <UnitSelectionBeacon key={`beacon-${u.id}`} unit={u} role="active" />;
              }
              if (isSel) {
                return <UnitSelectionBeacon key={`beacon-${u.id}`} unit={u} role="selected" />;
              }
              return null;
            })}
        </group>

        <ProjectilesLayer projectiles={state.projectiles ?? []} />
        <BattleVfxLayer log={state.log} stagedVfx={stagedVfx} />

        {/* Solution A: Stepped Manhattan Weapon Range Perimeters + Hover/Arm Isolation */}
        {showOverlays && selectedUnit && (
          <WeaponRangeOverlayLayer
            unit={selectedUnit}
            focusedWeapon={focusedWeapon}
            dimmedForMove={Boolean(movePreviewUnit && reachableTiles.size > 0)}
          />
        )}

        {/* Live Targeting Sightline */}
        {selectedUnit && hoveredEnemyUnit && (
          <TacticalLaser from={selectedUnit.pos} to={hoveredEnemyUnit.pos} />
        )}

        {/* Option A: Move-Preview 3D Sightlines & Ghost Landing Ring */}
        {movePreviewUnit && hoveredMovePreview && (
          <MoveLosPreviewLayer
            originPos={movePreviewUnit.pos}
            previewPos={hoveredMovePreview.pos}
            sightlines={hoveredMovePreview.sightlines}
          />
        )}

        <ContactShadows position={[0, 0.02, 0]} opacity={0.48} scale={28} blur={1.6} far={4} />

        {/* KB Rules 27 & 36: Right rotates, Middle pans, Left picks (2-button fallback), Touch 1-finger pan / 2-finger zoom+rotate */}
        <OrbitControls
          ref={controlsRef}
          makeDefault
          enableDamping
          dampingFactor={0.08}
          minDistance={6.5}
          maxDistance={38}
          minPolarAngle={0.28}
          maxPolarAngle={Math.PI / 2.25}
          mouseButtons={{
            LEFT: hasMiddleBtn ? undefined : THREE.MOUSE.PAN,
            MIDDLE: THREE.MOUSE.PAN,
            RIGHT: THREE.MOUSE.ROTATE,
          }}
          touches={{
            ONE: THREE.TOUCH.PAN,
            TWO: THREE.TOUCH.DOLLY_ROTATE,
          }}
        />
        <KeyboardCameraRig
          controlsRef={controlsRef}
          focusPos={
            (state.units.find((u) => !u.destroyed && u.id === (selectedUnitId ?? state.activeUnitId))?.pos) ??
            null
          }
          focusRequest={focusRequest}
          teamPose={initialTeamPose}
          cameraResetKey={`${cameraResetKey ?? ''}:${state.mode}:${state.scenarioId}`}
        />
      </Canvas>

      {/* Terrain & Control Zone Hover / Touch Long-Tap Popover (KB Rules 8 & 24) */}
      {featureTip &&
        typeof document !== 'undefined' &&
        createPortal(
          (() => {
            const halfW = 158;
            const clampedX = Math.max(halfW + 10, Math.min(window.innerWidth - halfW - 10, featureTip.x));
            const placeBelow = featureTip.y < 190;
            const topY = placeBelow ? featureTip.y + 18 : featureTip.y - 14;
            const borderCls =
              featureTip.info.accent === 'orange'
                ? 'border-orange-500/60'
                : featureTip.info.accent === 'sky'
                  ? 'border-sky-500/60'
                  : featureTip.info.accent === 'amber'
                    ? 'border-amber-500/60'
                    : 'border-zinc-500/60';
            const titleCls =
              featureTip.info.accent === 'orange'
                ? 'text-orange-300'
                : featureTip.info.accent === 'sky'
                  ? 'text-sky-300'
                  : featureTip.info.accent === 'amber'
                    ? 'text-amber-300'
                    : 'text-zinc-100';
            return (
              <div
                role="tooltip"
                style={{
                  position: 'fixed',
                  left: `${clampedX}px`,
                  top: `${topY}px`,
                  transform: placeBelow ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
                }}
                className={`pointer-events-none z-[115] w-[316px] max-w-[calc(100vw-20px)] rounded-xl border ${borderCls} bg-zinc-950/96 p-3 text-left text-xs text-zinc-200 shadow-[0_14px_44px_rgba(0,0,0,0.88)] backdrop-blur-md`}
              >
                <div className="flex items-center justify-between gap-2 border-b border-zinc-800 pb-1.5">
                  <span className={`text-[11px] font-black uppercase tracking-wider ${titleCls}`}>
                    {featureTip.info.title}
                  </span>
                  <span className="shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-zinc-200">
                    {featureTip.info.badge}
                  </span>
                </div>
                <ul className="mt-1.5 space-y-1 text-[11px] leading-relaxed text-zinc-300">
                  {featureTip.info.bullets.map((b, i) => (
                    <li key={i} className="flex gap-1.5">
                      <span className="text-amber-400">•</span>
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-2 border-t border-zinc-800/80 pt-1 text-[10px] text-zinc-400">
                  {featureTip.info.footer}
                </div>
              </div>
            );
          })(),
          document.body
        )}
    </div>
  );
}
