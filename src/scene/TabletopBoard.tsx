import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer, OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import type { BoardProjectile, BoardUnit, ControlZoneState, GameLogEntry, GameState } from '../engine/game';
import {
  BOARD_SIZE,
  facingToRadians,
  gridKey,
  isInForwardArc,
  type GridPos,
  type TerrainPiece,
} from '../engine/grid';
import { DroneMiniature } from './DroneMiniature';
import { MechMiniature } from './MechMiniature';

const TILE_SIZE = 2.0; // 1 Large Grid (75mm) = 2.0 world units -> 24x24 board
const SUB_SIZE = TILE_SIZE / 3; // 1 Small Grid (25mm) = 0.667 world units
const MIDDLE_BTN_KEY = 'eop-has-middle-btn';

export function gridToWorld(pos: GridPos): [number, number, number] {
  return [(pos.col - 5.5) * TILE_SIZE, 0, (pos.row - 5.5) * TILE_SIZE];
}

interface TabletopBoardProps {
  state: GameState;
  selectedUnitId: string | null;
  reachableTiles: Map<string, { pos: GridPos; cost: number; triggersCrushTerrainId?: string }>;
  attackTargetIds: Set<string>;
  projectileRangeTiles?: Set<string>;
  gmMoveMode: boolean;
  showOverlays: boolean;
  onTileClick: (pos: GridPos) => void;
  onTileHover?: (pos: GridPos | null) => void;
}

/** Safe async texture loader that returns null on 404 without throwing (KB resilience gotcha). */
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

/** Cratered lunar basalt 12×12 tabletop plinth with etched 36×36 sub-grid & obsidian perimeter shards. */
function LunarBattlefieldBase() {
  const basaltTex = useOptionalTexture('./art/lunar-basalt-board.webp', 3, 3);
  const { majorLines, minorLines } = useMemo(() => {
    const majorPts: THREE.Vector3[] = [];
    const minorPts: THREE.Vector3[] = [];
    const half = (BOARD_SIZE * TILE_SIZE) / 2;

    for (let i = 0; i <= BOARD_SIZE * 3; i++) {
      const offset = -half + i * SUB_SIZE;
      const target = i % 3 === 0 ? majorPts : minorPts;
      target.push(new THREE.Vector3(offset, 0.014, -half), new THREE.Vector3(offset, 0.014, half));
      target.push(new THREE.Vector3(-half, 0.014, offset), new THREE.Vector3(half, 0.014, offset));
    }

    return {
      majorLines: new THREE.BufferGeometry().setFromPoints(majorPts),
      minorLines: new THREE.BufferGeometry().setFromPoints(minorPts),
    };
  }, []);

  // Subtle decorative crater rings embedded in the basalt surface
  const craters: Array<{ x: number; z: number; r: number }> = [
    { x: -7.2, z: -5.4, r: 1.5 },
    { x: 6.4, z: -6.8, r: 1.8 },
    { x: -1.1, z: 0.9, r: 1.25 },
    { x: 7.8, z: 5.5, r: 1.65 },
    { x: -8.1, z: 6.2, r: 1.4 },
  ];

  // Decorative perimeter obsidian monolith shards (strictly outside the playable 24x24 grid)
  const rimShards: Array<{ pos: [number, number, number]; rot: [number, number, number]; scale: [number, number, number] }> = [
    { pos: [-12.7, 0.55, -8.5], rot: [0.2, 0.5, -0.2], scale: [0.55, 1.5, 0.45] },
    { pos: [-12.5, 0.4, -7.4], rot: [-0.15, 1.2, 0.25], scale: [0.4, 1.0, 0.35] },
    { pos: [12.7, 0.65, 7.6], rot: [-0.2, -0.6, 0.18], scale: [0.6, 1.7, 0.48] },
    { pos: [12.6, 0.42, -5.2], rot: [0.15, 0.9, -0.22], scale: [0.45, 1.2, 0.4] },
    { pos: [-6.5, 0.45, -12.65], rot: [0.18, 0.4, 0.2], scale: [0.5, 1.25, 0.4] },
    { pos: [5.2, 0.5, 12.65], rot: [-0.22, -0.5, -0.15], scale: [0.52, 1.35, 0.42] },
  ];

  return (
    <group>
      {/* Heavy Dark Industrial Tabletop Bezel */}
      <mesh receiveShadow position={[0, -0.42, 0]}>
        <boxGeometry args={[25.8, 0.78, 25.8]} />
        <meshStandardMaterial color="#121317" roughness={0.86} metalness={0.35} />
      </mesh>

      {/* Playable 24x24 Lunar Basalt Surface (Textured with FLUX.2 klein lunar regolith) */}
      <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <planeGeometry args={[24.2, 24.2]} />
        <meshStandardMaterial
          key={basaltTex ? 'basalt-tex' : 'basalt-flat'}
          map={basaltTex}
          color={basaltTex ? '#a8a6a2' : '#343331'}
          roughness={0.95}
          metalness={0.08}
        />
      </mesh>

      {/* Subtle Lunar Crater Depressions */}
      {craters.map((c, idx) => (
        <mesh key={idx} position={[c.x, 0.008, c.z]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[c.r * 0.62, c.r, 28]} />
          <meshStandardMaterial color="#272624" roughness={0.98} transparent opacity={0.55} />
        </mesh>
      ))}

      {/* Etched 12×12 Major Grid & 36×36 Sub-Grid Lines */}
      <lineSegments geometry={majorLines}>
        <lineBasicMaterial color="#9ca3af" transparent opacity={0.32} />
      </lineSegments>
      <lineSegments geometry={minorLines}>
        <lineBasicMaterial color="#71717a" transparent opacity={0.11} />
      </lineSegments>

      {/* North (Black / RDL) & South (White / UN) Deployment Edge Trim Strips */}
      <mesh position={[0, 0.02, -12.15]}>
        <boxGeometry args={[24.0, 0.05, 0.14]} />
        <meshStandardMaterial color="#d97706" emissive="#d97706" emissiveIntensity={0.45} />
      </mesh>
      <mesh position={[0, 0.02, 12.15]}>
        <boxGeometry args={[24.0, 0.05, 0.14]} />
        <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={0.45} />
      </mesh>

      {/* Perimeter Obsidian Monolith Shards */}
      {rimShards.map((s, idx) => (
        <mesh key={idx} castShadow receiveShadow position={s.pos} rotation={s.rot} scale={s.scale}>
          <octahedronGeometry args={[0.7, 0]} />
          <meshStandardMaterial color="#0d1017" roughness={0.16} metalness={0.85} />
        </mesh>
      ))}
    </group>
  );
}

/** Renders exact 36×36 sub-cell terrain geometry from official alley/crossroads layouts. Zero pointer handlers (Rule 25). */
function TerrainLayer({ terrain }: { terrain: TerrainPiece[] }) {
  const concreteTex = useOptionalTexture('./art/concrete-bunker-tex.webp', 1, 1);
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
        const height = t.height >= 3 ? 1.85 : t.height === 2 ? 1.15 : 0.62;
        return { t, width, depth, height, cx, cz };
      });
  }, [terrain]);

  return (
    <group>
      {pieces.map(({ t, width, depth, height, cx, cz }) => {
        const isContainer = t.isFragile || t.height === 1;
        const isBuilding = t.type === 'building' || (t.height >= 3 && width > 1.2 && depth > 1.2);
        const color = isContainer
          ? '#6b4f35'
          : isBuilding
            ? '#3e4044'
            : t.height >= 3
              ? '#49423e'
              : '#56555a';

        return (
          <group key={t.id} position={[cx, height / 2, cz]}>
            <mesh castShadow receiveShadow>
              <boxGeometry args={[width * 0.94, height, depth * 0.94]} />
              <meshStandardMaterial
                key={!isContainer && concreteTex ? 'bunker-tex' : 'bunker-flat'}
                map={!isContainer ? concreteTex : null}
                color={!isContainer && concreteTex ? '#989692' : color}
                roughness={0.84}
                metalness={isContainer ? 0.45 : 0.28}
              />
            </mesh>
            {/* Roof / Top Ridge Accent */}
            <mesh castShadow position={[0, height / 2 + 0.03, 0]}>
              <boxGeometry args={[width * 0.84, 0.06, depth * 0.84]} />
              <meshStandardMaterial
                color={isContainer ? '#92400e' : t.height >= 3 ? '#27272a' : '#3f3f46'}
                roughness={0.75}
                metalness={0.4}
              />
            </mesh>
            {/* Subtle Destructible Marker Strip on 1" Containers */}
            {isContainer && (
              <mesh position={[0, height / 2 + 0.065, 0]}>
                <boxGeometry args={[width * 0.55, 0.02, 0.08]} />
                <meshStandardMaterial color="#f59e0b" emissive="#f59e0b" emissiveIntensity={0.45} />
              </mesh>
            )}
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
          z.controller === 'black' ? '#f59e0b' : z.controller === 'white' ? '#38bdf8' : '#a1a1aa';

        return (
          <group key={z.id} position={[x, 0.022, zCoord]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[1.65, 1.85, 4]} />
              <meshBasicMaterial color={color} transparent opacity={z.controller ? 0.55 : 0.28} />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.002, 0]}>
              <planeGeometry args={[3.9, 3.9]} />
              <meshBasicMaterial color={color} transparent opacity={z.controller ? 0.1 : 0.04} />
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
              <group position={[0, 0.12, 0]}>
                <mesh castShadow>
                  <cylinderGeometry args={[0.26, 0.34, 0.14, 8]} />
                  <meshStandardMaterial color="#27272a" roughness={0.6} metalness={0.6} />
                </mesh>
                <mesh position={[0, 0.09, 0]}>
                  <sphereGeometry args={[0.08, 10, 10]} />
                  <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={2.0} />
                </mesh>
              </group>
            ) : (
              <group position={[0, 1.35, 0]}>
                <mesh castShadow rotation={[0.45, 0, 0]}>
                  <coneGeometry args={[0.14, 0.56, 8]} />
                  <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.7} metalness={0.5} />
                </mesh>
                <mesh position={[0, -0.35, -0.15]}>
                  <sphereGeometry args={[0.11, 8, 8]} />
                  <meshBasicMaterial color="#fb923c" transparent opacity={0.85} />
                </mesh>
              </group>
            )}
          </group>
        );
      })}
    </group>
  );
}

/** KB Rule 34: Log-driven animated 3D Combat VFX (beams, explosions, impact flashes). */
function BattleVfxLayer({ log }: { log: GameLogEntry[] }) {
  const [burst, setBurst] = useState<{
    seq: number;
    from: [number, number, number];
    to: [number, number, number];
    weaponKind: string;
    penetrated: boolean;
    startedAt: number;
  } | null>(null);
  const lastSeqRef = useRef(log.length > 0 ? log[log.length - 1].seq : 0);
  const ringRef = useRef<THREE.Mesh>(null);
  const beamRef = useRef<THREE.Mesh>(null);

  useEffect(() => {
    const latest = log[log.length - 1];
    if (!latest || latest.seq <= lastSeqRef.current) {
      if (latest && latest.seq < lastSeqRef.current) lastSeqRef.current = latest.seq;
      return;
    }
    lastSeqRef.current = latest.seq;
    if ((latest.kind === 'attack' || latest.kind === 'projectile' || latest.kind === 'drone' || latest.kind === 'ew') && latest.fromPos && latest.toPos) {
      const f = gridToWorld(latest.fromPos);
      const t = gridToWorld(latest.toPos);
      setBurst({
        seq: latest.seq,
        from: [f[0], 1.25, f[2]],
        to: [t[0], 1.25, t[2]],
        weaponKind: latest.weaponKind ?? 'rifle',
        penetrated: Boolean(latest.penetrated),
        startedAt: performance.now(),
      });
    }
  }, [log]);

  useFrame(() => {
    if (!burst) return;
    const elapsed = (performance.now() - burst.startedAt) / 1000;
    if (elapsed > 0.85) {
      setBurst(null);
      return;
    }
    const p = elapsed / 0.85;
    if (ringRef.current) {
      const s = 0.4 + p * (burst.penetrated ? 2.8 : 1.6);
      ringRef.current.scale.set(s, s, s);
      const mat = ringRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, 1 - p);
    }
    if (beamRef.current) {
      const mat = beamRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, 1 - p * 1.35);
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
          : '#fbbf24';

  return (
    <group>
      {/* Kinetic Beam / Tracer */}
      <mesh ref={beamRef} position={midV} quaternion={quat}>
        <cylinderGeometry args={[burst.weaponKind === 'railgun' ? 0.09 : 0.045, burst.weaponKind === 'railgun' ? 0.09 : 0.045, len, 8]} />
        <meshBasicMaterial color={beamColor} transparent opacity={0.95} fog={false} />
      </mesh>
      {/* Impact / Explosion Shockwave Ring */}
      <mesh ref={ringRef} position={[burst.to[0], 0.9, burst.to[2]]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.45, 0.72, 24]} />
        <meshBasicMaterial
          color={burst.penetrated ? '#ef4444' : burst.weaponKind === 'ew' ? '#22d3ee' : '#f59e0b'}
          transparent
          opacity={0.9}
          side={THREE.DoubleSide}
          fog={false}
        />
      </mesh>
    </group>
  );
}

/** Laser sightline connecting active attacker to hovered/selected target. */
function TacticalLaser({ from, to }: { from: GridPos; to: GridPos }) {
  const geo = useMemo(() => {
    const [x1, , z1] = gridToWorld(from);
    const [x2, , z2] = gridToWorld(to);
    return new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(x1, 1.25, z1),
      new THREE.Vector3(x2, 1.25, z2),
    ]);
  }, [from, to]);

  return (
    <lineSegments geometry={geo}>
      <lineBasicMaterial color="#ef4444" transparent opacity={0.9} />
    </lineSegments>
  );
}

export function TabletopBoard({
  state,
  selectedUnitId,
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

  return (
    <div className="relative h-full w-full overflow-hidden bg-zinc-950">
      {/* Compact Camera / Controls Hint Pill */}
      <div className="pointer-events-none absolute bottom-2.5 left-3 z-10 hidden sm:flex items-center gap-2 rounded-lg border border-zinc-800/80 bg-zinc-950/80 px-2.5 py-1 text-[10px] text-zinc-400 backdrop-blur">
        <span>Click tile to pick</span>
        <span>•</span>
        <span>Right-drag: Rotate</span>
        <span>•</span>
        <span>{hasMiddleBtn ? 'Middle-drag: Pan' : 'Middle/Left-drag: Pan'}</span>
        <span>•</span>
        <span>Wheel: Zoom</span>
      </div>

      <Canvas shadows camera={{ position: [0, 17.5, 18.5], fov: 40 }} dpr={[1, 2]}>
        <color attach="background" args={['#090a0e']} />
        <fog attach="fog" args={['#090a0e', 28, 56]} />

        {/* Offline Procedural PMREM Environment for Metallic PBR Armor (KB Gotcha) */}
        <Environment resolution={128} frames={1} environmentIntensity={0.42}>
          <Lightformer intensity={2.2} color="#fff4dc" position={[-12, 14, 10]} scale={[14, 8, 1]} />
          <Lightformer intensity={1.3} color="#60a5fa" position={[12, 10, -14]} scale={[14, 8, 1]} />
          <Lightformer intensity={0.5} color="#3f3f46" position={[0, -8, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[24, 24, 1]} />
        </Environment>

        {/* Harsh Low-Angle Lunar Rim Lighting */}
        <ambientLight intensity={0.26} color="#94a3b8" />
        <directionalLight
          position={[-14, 18, 11]}
          intensity={2.45}
          color="#fff3db"
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-near={2}
          shadow-camera-far={55}
          shadow-camera-left={-15}
          shadow-camera-right={15}
          shadow-camera-top={15}
          shadow-camera-bottom={-15}
          shadow-bias={-0.0004}
        />
        <directionalLight position={[14, 10, -16]} intensity={0.85} color="#60a5fa" />

        <LunarBattlefieldBase />
        <ControlZonesLayer zones={state.controlZones} />
        <TerrainLayer terrain={state.terrain} />

        {/* KB Rule 25: Tile-Only Picking & Tactical Overlays (12×12 Large Grid) */}
        <group>
          {tiles.map((pos) => {
            const k = gridKey(pos);
            const [x, , z] = gridToWorld(pos);
            const reach = reachableTiles.get(k);
            const isProjTile = Boolean(projectileRangeTiles?.has(k));
            const occ = unitByGridKey.get(k);
            const isTarget = Boolean(occ && attackTargetIds.has(occ.id));
            const isSelectedTile = Boolean(selectedUnit && selectedUnit.pos.col === pos.col && selectedUnit.pos.row === pos.row);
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
              opacity = isHovered ? 0.55 : 0.36;
            } else if (isProjTile) {
              fillColor = '#f97316';
              opacity = isHovered ? 0.52 : 0.22;
            } else if (reach) {
              fillColor = reach.triggersCrushTerrainId ? '#f97316' : '#38bdf8';
              opacity = isHovered ? 0.5 : 0.28;
            } else if (gmMoveMode && isHovered) {
              fillColor = '#a855f7';
              opacity = 0.45;
            } else if (isSelectedTile) {
              fillColor = '#fbbf24';
              opacity = 0.26;
            } else if (isHovered) {
              fillColor = '#e4e4e7';
              opacity = 0.16;
            } else if (inArc) {
              fillColor = selectedUnit.side === 'black' ? '#f59e0b' : '#38bdf8';
              opacity = 0.06;
            }

            return (
              <mesh
                key={k}
                position={[x, 0.032, z]}
                rotation={[-Math.PI / 2, 0, 0]}
                onClick={(e) => {
                  e.stopPropagation();
                  onTileClick(pos);
                }}
                onPointerOver={(e) => {
                  e.stopPropagation();
                  setHoveredTile(pos);
                  onTileHover?.(pos);
                }}
                onPointerOut={(e) => {
                  e.stopPropagation();
                  setHoveredTile((cur) => (cur && cur.col === pos.col && cur.row === pos.row ? null : cur));
                  onTileHover?.(null);
                }}
              >
                <planeGeometry args={[TILE_SIZE * 0.96, TILE_SIZE * 0.96]} />
                <meshBasicMaterial
                  color={fillColor ?? '#000000'}
                  transparent
                  opacity={opacity}
                  depthWrite={false}
                />
              </mesh>
            );
          })}
        </group>

        {/* Units Layer — ZERO pointer handlers (KB Rule 25)! */}
        <group>
          {state.units
            .filter((u) => !u.destroyed)
            .map((u) => {
              const worldPos = gridToWorld(u.pos);
              if (u.kind === 'mech' && u.mech) {
                return (
                  <MechMiniature
                    key={u.id}
                    mech={u.mech}
                    position={worldPos}
                    rotationY={facingToRadians(u.facing)}
                    highlightedSlot={
                      state.lastCombat && state.lastCombat.updatedDefender.id === u.id
                        ? state.lastCombat.targetSlot
                        : null
                    }
                  />
                );
              }
              return (
                <DroneMiniature
                  key={u.id}
                  unit={u}
                  position={worldPos}
                  isSelected={u.id === selectedUnitId}
                />
              );
            })}
        </group>

        <ProjectilesLayer projectiles={state.projectiles ?? []} />
        <BattleVfxLayer log={state.log} />

        {/* Live Targeting Sightline */}
        {selectedUnit && hoveredEnemyUnit && (
          <TacticalLaser from={selectedUnit.pos} to={hoveredEnemyUnit.pos} />
        )}

        <ContactShadows position={[0, 0.01, 0]} opacity={0.45} scale={28} blur={1.8} far={4} />

        {/* KB Rules 27 & 36: Right rotates, Middle pans, Left picks (2-button fallback), Touch 1-finger pan / 2-finger zoom+rotate */}
        <OrbitControls
          ref={controlsRef}
          makeDefault
          enableDamping
          dampingFactor={0.08}
          minDistance={8}
          maxDistance={36}
          minPolarAngle={0.25}
          maxPolarAngle={Math.PI / 2.2}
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
      </Canvas>
    </div>
  );
}
