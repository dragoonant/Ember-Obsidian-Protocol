import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CombatantMech, PartSlot, Stance } from '../engine/types';
import { MODEL_YAW_OFFSET, modelUrl, resolveMechModelSlug, type ModelSlug } from './models';

export interface UnitAnimTrigger {
  clip: 'Shoot' | 'Melee';
  seq: number;
}

interface MechMiniatureProps {
  mech: CombatantMech;
  position?: [number, number, number];
  rotationY?: number;
  highlightedSlot?: PartSlot | null;
  impactFlash?: boolean;
  forceDeath?: boolean;
  actionTrigger?: UnitAnimTrigger | null;
}

const STANCE_COLORS: Record<Stance, string> = {
  offensive: '#ef4444',
  defensive: '#f59e0b',
  mobility: '#38bdf8',
  shutdown: '#52525b',
};

const MECH_TARGET_HEIGHT = 2.42;

type DetachableSlot = 'leftArm' | 'rightArm' | 'backpack';
const DETACHABLE_SLOTS: readonly DetachableSlot[] = ['leftArm', 'rightArm', 'backpack'];

const PART_SLOTS_ALL: readonly PartSlot[] = ['torso', 'chassis', 'leftArm', 'rightArm', 'backpack'];

/** Local spark/smoke anchor positions in MechMiniature space (height ~2.42m, facing +Z, left +X). */
const SOCKET_ANCHOR: Record<DetachableSlot | 'chassis', [number, number, number]> = {
  leftArm: [0.46, 1.92, 0.04],
  rightArm: [-0.46, 1.92, 0.04],
  backpack: [0.0, 1.78, -0.34],
  chassis: [0.0, 0.72, 0.04],
};

interface DebrisPiece {
  id: string;
  slot: DetachableSlot;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  startPos: [number, number, number];
  vel: [number, number, number];
  angVel: [number, number, number];
  floorY: number;
}

class GlbErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/**
 * Bakes a SkinnedMesh's current live posed vertices into a standalone static BufferGeometry
 * centered at its own centroid, returning both the geometry and its spawn position in `rootSpace`!
 */
function bakeSkinnedPartToDebris(
  mesh: THREE.Mesh,
  rootGroup: THREE.Object3D,
  slot: DetachableSlot
): DebrisPiece | null {
  const srcGeo = mesh.geometry;
  const posAttr = srcGeo.attributes.position;
  if (!posAttr || posAttr.count === 0) return null;

  rootGroup.updateMatrixWorld(true);
  mesh.updateMatrixWorld(true);

  const skinned = mesh as THREE.SkinnedMesh;
  const isSkinned = Boolean(skinned.isSkinnedMesh && skinned.skeleton);
  if (isSkinned) {
    skinned.skeleton.update();
  }

  const invRoot = new THREE.Matrix4().copy(rootGroup.matrixWorld).invert();
  const toRoot = new THREE.Matrix4().multiplyMatrices(invRoot, mesh.matrixWorld);

  const count = posAttr.count;
  const bakedPositions = new Float32Array(count * 3);
  const v = new THREE.Vector3();
  const minV = new THREE.Vector3(Infinity, Infinity, Infinity);
  const maxV = new THREE.Vector3(-Infinity, -Infinity, -Infinity);

  for (let i = 0; i < count; i++) {
    v.fromBufferAttribute(posAttr, i);
    if (isSkinned && typeof skinned.applyBoneTransform === 'function') {
      skinned.applyBoneTransform(i, v);
    }
    v.applyMatrix4(toRoot);
    bakedPositions[i * 3] = v.x;
    bakedPositions[i * 3 + 1] = v.y;
    bakedPositions[i * 3 + 2] = v.z;
    minV.min(v);
    maxV.max(v);
  }

  const cx = (minV.x + maxV.x) * 0.5;
  const cy = (minV.y + maxV.y) * 0.5;
  const cz = (minV.z + maxV.z) * 0.5;
  for (let i = 0; i < count; i++) {
    bakedPositions[i * 3] -= cx;
    bakedPositions[i * 3 + 1] -= cy;
    bakedPositions[i * 3 + 2] -= cz;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(bakedPositions, 3));
  if (srcGeo.attributes.uv) {
    geo.setAttribute('uv', srcGeo.attributes.uv.clone());
  }
  if (srcGeo.index) {
    geo.setIndex(srcGeo.index.clone());
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const halfHeight = Math.max(0.08, (maxV.y - minV.y) * 0.24);

  const baseMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const debrisMat = (baseMat ? baseMat.clone() : new THREE.MeshStandardMaterial({ color: '#52525b' })) as THREE.MeshStandardMaterial;
  if ('color' in debrisMat) debrisMat.color.set('#a1a1aa');
  if ('emissive' in debrisMat) {
    debrisMat.emissive.set('#f97316');
    debrisMat.emissiveIntensity = 0.85;
  }

  // Launch outward from shoulder/back socket with explosive pop + spin!
  const jitter = (Math.random() - 0.5) * 0.6;
  const vel: [number, number, number] =
    slot === 'leftArm'
      ? [2.2 + Math.random() * 0.8, 2.9 + Math.random() * 0.8, 0.35 + jitter]
      : slot === 'rightArm'
        ? [-(2.2 + Math.random() * 0.8), 2.9 + Math.random() * 0.8, 0.35 + jitter]
        : [jitter, 3.4 + Math.random() * 0.8, -(2.3 + Math.random() * 0.8)];

  const angVel: [number, number, number] = [
    (Math.random() > 0.5 ? 1 : -1) * (4.5 + Math.random() * 3.5),
    (Math.random() - 0.5) * 5.0,
    (slot === 'leftArm' ? -1 : 1) * (5.0 + Math.random() * 3.0),
  ];

  return {
    id: `${slot}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    slot,
    geometry: geo,
    material: debrisMat,
    startPos: [cx, cy, cz],
    vel,
    angVel,
    floorY: halfHeight + 0.04,
  };
}

/** Rigid-body physics tumbler for a blown-off magnetic mech arm or backpack! */
function DetachedPartDebris({ piece }: { piece: DebrisPiece }) {
  const meshRef = useRef<THREE.Mesh>(null);
  const posRef = useRef(new THREE.Vector3(...piece.startPos));
  const velRef = useRef(new THREE.Vector3(...piece.vel));
  const angRef = useRef(new THREE.Vector3(...piece.angVel));
  const ageRef = useRef(0);
  const settledRef = useRef(false);

  useEffect(() => {
    return () => {
      piece.geometry.dispose();
      piece.material.dispose();
    };
  }, [piece]);

  useFrame((_, delta) => {
    if (!meshRef.current) return;
    const dt = Math.min(delta, 0.05);
    ageRef.current += dt;

    // Cool down hot explosive emissive glow over first 1.8s
    const std = piece.material as THREE.MeshStandardMaterial;
    if (std && 'emissiveIntensity' in std && std.emissiveIntensity > 0.02) {
      std.emissiveIntensity = Math.max(0, 0.85 * (1 - ageRef.current / 1.8));
    }

    if (settledRef.current) return;

    velRef.current.y -= 14.5 * dt;
    posRef.current.addScaledVector(velRef.current, dt);

    meshRef.current.rotation.x += angRef.current.x * dt;
    meshRef.current.rotation.y += angRef.current.y * dt;
    meshRef.current.rotation.z += angRef.current.z * dt;

    if (posRef.current.y <= piece.floorY) {
      posRef.current.y = piece.floorY;
      if (Math.abs(velRef.current.y) > 0.65) {
        velRef.current.y = -velRef.current.y * 0.34;
        velRef.current.x *= 0.56;
        velRef.current.z *= 0.56;
        angRef.current.multiplyScalar(0.5);
      } else {
        velRef.current.set(0, 0, 0);
        angRef.current.set(0, 0, 0);
        settledRef.current = true;
      }
    }

    meshRef.current.position.copy(posRef.current);
  });

  return (
    <mesh
      ref={meshRef}
      geometry={piece.geometry}
      material={piece.material}
      position={piece.startPos}
      castShadow
      receiveShadow
    />
  );
}

/** Lightweight live electrical sparks & smoke puffs pouring from a blown-off or damaged magnetic socket! */
function SocketSparkEmitter({
  anchor,
  intense,
}: {
  anchor: [number, number, number];
  intense: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const sparks = useMemo(
    () =>
      Array.from({ length: intense ? 8 : 4 }, (_, i) => {
        const angle = (i / (intense ? 8 : 4)) * Math.PI * 2 + i * 0.7;
        return {
          phase: (i * 0.19) % 1,
          vx: Math.cos(angle) * (0.35 + (i % 3) * 0.18),
          vy: 0.45 + (i % 3) * 0.25,
          vz: Math.sin(angle) * (0.35 + (i % 2) * 0.18),
          isCyan: i % 3 === 0,
        };
      }),
    [intense]
  );

  useFrame((state) => {
    if (!groupRef.current) return;
    const t = state.clock.elapsedTime;
    const children = groupRef.current.children;
    for (let i = 0; i < sparks.length; i++) {
      const m = children[i] as THREE.Mesh | undefined;
      if (!m) continue;
      const sp = sparks[i];
      const life = (t * (intense ? 1.85 : 1.25) + sp.phase) % 1;
      m.position.set(
        sp.vx * life,
        sp.vy * life - 1.35 * life * life,
        sp.vz * life
      );
      const s = Math.max(0.001, (1 - life) * (intense ? 1.15 : 0.75));
      m.scale.setScalar(s);
    }
    // Smoke puff child at end
    const smoke = children[sparks.length] as THREE.Mesh | undefined;
    if (smoke) {
      const sl = (t * 0.7) % 1;
      smoke.position.set(Math.sin(t * 2.2) * 0.06, 0.12 + sl * 0.65, 0);
      smoke.scale.setScalar(0.6 + sl * 1.1);
      const mat = smoke.material as THREE.MeshBasicMaterial;
      mat.opacity = (1 - sl) * (intense ? 0.42 : 0.22);
    }
  });

  return (
    <group ref={groupRef} position={anchor}>
      {sparks.map((sp, i) => (
        <mesh key={i}>
          <boxGeometry args={[0.045, 0.045, 0.045]} />
          <meshBasicMaterial color={sp.isCyan ? '#38bdf8' : '#fb923c'} />
        </mesh>
      ))}
      <mesh>
        <dodecahedronGeometry args={[0.11, 0]} />
        <meshBasicMaterial color="#27272a" transparent opacity={0.35} depthWrite={false} />
      </mesh>
    </group>
  );
}

function SculptedMechMesh({
  slug,
  mech,
  isShutdown,
  forceDeath,
  impactFlash,
  highlightedSlot,
  isWalkingRef,
  actionTrigger,
  outerGroupRef,
  onSpawnDebris,
  onClearDebrisSlot,
}: {
  slug: ModelSlug;
  mech: CombatantMech;
  isShutdown: boolean;
  forceDeath: boolean;
  impactFlash: boolean;
  highlightedSlot: PartSlot | null;
  isWalkingRef: React.MutableRefObject<boolean>;
  actionTrigger?: UnitAnimTrigger | null;
  outerGroupRef: React.RefObject<THREE.Group | null>;
  onSpawnDebris: (piece: DebrisPiece) => void;
  onClearDebrisSlot: (slot: DetachableSlot) => void;
}) {
  const gltf = useGLTF(modelUrl(slug));
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const actionsRef = useRef<Record<string, THREE.AnimationAction>>({});
  const currentClipRef = useRef<string>('Idle');
  const oneShotUntilRef = useRef<number>(0);
  const lastTriggerSeqRef = useRef<number>(0);
  const prevDestroyedRef = useRef<Record<DetachableSlot, boolean>>({
    leftArm: Boolean(mech.parts.leftArm?.destroyed || mech.parts.leftArm?.discarded),
    rightArm: Boolean(mech.parts.rightArm?.destroyed || mech.parts.rightArm?.discarded),
    backpack: Boolean(mech.parts.backpack?.destroyed || mech.parts.backpack?.discarded),
  });

  // Clone properly with SkeletonUtils & index all 5 modular part meshes + 3 socket cap meshes!
  const { normalized, partMeshes, socketMeshes } = useMemo(() => {
    const root = SkeletonUtils.clone(gltf.scene);
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const scale = size.y > 0.001 ? MECH_TARGET_HEIGHT / size.y : 1;
    root.scale.setScalar(scale);

    root.updateMatrixWorld(true);
    const scaled = new THREE.Box3().setFromObject(root);
    const center = scaled.getCenter(new THREE.Vector3());
    root.position.set(-center.x, -scaled.min.y, -center.z);

    const pMap: Partial<Record<PartSlot, THREE.Mesh[]>> = {};
    const sMap: Partial<Record<DetachableSlot, THREE.Mesh[]>> = {};

    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;

      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) => m.clone());
      } else if (mesh.material) {
        mesh.material = mesh.material.clone();
      }
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const tag = `${mesh.name} ${mesh.parent?.name ?? ''}`;
      const isSocket = tag.includes('socket_');

      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (std && 'roughness' in std) {
          if (isSocket) {
            std.roughness = 0.4;
            std.metalness = 0.85;
            std.color.set('#1c2026');
          } else {
            std.roughness = Math.max(0.46, Math.min(0.82, std.roughness || 0.65));
            std.metalness = Math.max(0.22, Math.min(0.48, std.metalness || 0.28));
            std.envMapIntensity = 0.9;
          }
        }
      }

      if (isSocket) {
        for (const ds of DETACHABLE_SLOTS) {
          if (tag.includes(`socket_${ds}`)) {
            (sMap[ds] ??= []).push(mesh);
            mesh.visible = false;
          }
        }
      } else {
        for (const slot of PART_SLOTS_ALL) {
          if (tag.includes(`part_${slot}`)) {
            (pMap[slot] ??= []).push(mesh);
          }
        }
      }
    });
    return { normalized: root, partMeshes: pMap, socketMeshes: sMap };
  }, [gltf.scene]);

  // Reset tracked detachment state whenever the underlying mech ID or GLB slug changes
  useEffect(() => {
    prevDestroyedRef.current = {
      leftArm: Boolean(mech.parts.leftArm?.destroyed || mech.parts.leftArm?.discarded),
      rightArm: Boolean(mech.parts.rightArm?.destroyed || mech.parts.rightArm?.discarded),
      backpack: Boolean(mech.parts.backpack?.destroyed || mech.parts.backpack?.discarded),
    };
  }, [mech.id, slug]);

  // Initialize AnimationMixer & all 5 Blender clips (Idle, Walk, Shoot, Melee, Death)
  useEffect(() => {
    const mixer = new THREE.AnimationMixer(normalized);
    mixerRef.current = mixer;
    const map: Record<string, THREE.AnimationAction> = {};
    for (const clip of gltf.animations) {
      map[clip.name] = mixer.clipAction(clip);
    }
    actionsRef.current = map;

    const initialName = isShutdown && map.Death ? 'Death' : 'Idle';
    const act = map[initialName] ?? Object.values(map)[0];
    if (act) {
      if (initialName === 'Death') {
        act.setLoop(THREE.LoopOnce, 1);
        act.clampWhenFinished = true;
      }
      act.reset().play();
      currentClipRef.current = initialName;
    }

    return () => {
      mixer.stopAllAction();
      mixerRef.current = null;
      actionsRef.current = {};
    };
  }, [normalized, gltf.animations]);

  const fadeTo = (name: string, duration = 0.16, once = false) => {
    const actions = actionsRef.current;
    const next = actions[name];
    if (!next) return;
    if (currentClipRef.current === name && !once) return;
    const prev = actions[currentClipRef.current];
    if (once) {
      next.setLoop(THREE.LoopOnce, 1);
      next.clampWhenFinished = name === 'Death';
    } else {
      next.setLoop(THREE.LoopRepeat, Infinity);
      next.clampWhenFinished = false;
    }
    next.reset().fadeIn(duration).play();
    if (prev && prev !== next) prev.fadeOut(duration);
    currentClipRef.current = name;
  };

  useEffect(() => {
    if (!actionTrigger || actionTrigger.seq <= lastTriggerSeqRef.current) return;
    lastTriggerSeqRef.current = actionTrigger.seq;
    const targetClip = actionsRef.current[actionTrigger.clip] ? actionTrigger.clip : 'Shoot';
    const clipObj = gltf.animations.find((c) => c.name === targetClip);
    oneShotUntilRef.current = performance.now() + ((clipObj?.duration ?? 1.1) * 1000);
    fadeTo(targetClip, 0.1, true);
  }, [actionTrigger, gltf.animations]);

  // Apply live per-part magnetic detachment, recessed socket reveal, scorched damage shading & physics pop-off!
  useEffect(() => {
    const hasModularParts = Object.keys(partMeshes).length > 0;

    if (hasModularParts) {
      // Check newly blown-off magnetic slots and spawn physical tumbling debris!
      for (const ds of DETACHABLE_SLOTS) {
        const part = mech.parts[ds];
        const isBlownOff = Boolean(part && (part.destroyed || part.discarded));
        const wasBlownOff = prevDestroyedRef.current[ds];

        if (isBlownOff && !wasBlownOff) {
          const meshes = partMeshes[ds];
          if (meshes && meshes[0] && outerGroupRef.current) {
            const debris = bakeSkinnedPartToDebris(meshes[0], outerGroupRef.current, ds);
            if (debris) onSpawnDebris(debris);
          }
        } else if (!isBlownOff && wasBlownOff) {
          onClearDebrisSlot(ds);
        }
        prevDestroyedRef.current[ds] = isBlownOff;
      }

      // Per-slot visibility + per-part scorched damage shading + recessed socket reveal
      for (const slot of PART_SLOTS_ALL) {
        const part = mech.parts[slot];
        const meshes = partMeshes[slot] ?? [];
        const isDetachable = slot === 'leftArm' || slot === 'rightArm' || slot === 'backpack';
        const isDestroyed = Boolean(part && (part.destroyed || part.discarded));
        const isDamaged = Boolean(part && part.damaged && !isDestroyed);

        for (const mesh of meshes) {
          mesh.visible = isDetachable ? !isDestroyed : true;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            const std = m as THREE.MeshStandardMaterial;
            if (!std || !('emissive' in std)) continue;
            if (impactFlash && (highlightedSlot === slot || !highlightedSlot)) {
              std.emissive.set('#f97316');
              std.emissiveIntensity = 0.55;
            } else if (isDestroyed && !isDetachable) {
              // Destroyed Chassis / Torso chars dark red-orange
              std.emissive.set('#dc2626');
              std.emissiveIntensity = 0.36;
            } else if (isDamaged) {
              std.emissive.set('#ea580c');
              std.emissiveIntensity = 0.32;
            } else if (highlightedSlot === slot) {
              std.emissive.set('#f59e0b');
              std.emissiveIntensity = 0.28;
            } else {
              std.emissive.set('#000000');
              std.emissiveIntensity = 0;
            }
            if (isShutdown) {
              std.color.set('#71717a');
            } else if (isDamaged || (isDestroyed && !isDetachable)) {
              std.color.set('#c4c4cc');
            } else {
              std.color.set('#ffffff');
            }
          }
        }

        if (isDetachable) {
          for (const sm of socketMeshes[slot] ?? []) {
            sm.visible = isDestroyed;
            const mats = Array.isArray(sm.material) ? sm.material : [sm.material];
            for (const m of mats) {
              const std = m as THREE.MeshStandardMaterial;
              if (std && 'emissive' in std) {
                std.emissive.set('#ea580c');
                std.emissiveIntensity = 0.45;
              }
            }
          }
        }
      }
    }
  }, [
    partMeshes,
    socketMeshes,
    mech.parts,
    impactFlash,
    highlightedSlot,
    isShutdown,
    outerGroupRef,
    onSpawnDebris,
    onClearDebrisSlot,
  ]);

  const isChassisDestroyed = Boolean(mech.parts.chassis?.destroyed);

  useFrame((_, delta) => {
    if (mixerRef.current) {
      mixerRef.current.update(Math.min(delta, 0.05));
    }
    if (forceDeath || isShutdown || isChassisDestroyed) {
      fadeTo('Death', 0.2, true);
      return;
    }
    if (performance.now() < oneShotUntilRef.current) return;
    if (isWalkingRef.current) {
      fadeTo('Walk', 0.14, false);
    } else {
      fadeTo('Idle', 0.22, false);
    }
  });

  return (
    <group position={[0, 0.13, 0]} rotation={[0, MODEL_YAW_OFFSET[slug] ?? 0, 0]}>
      <primitive object={normalized} />
    </group>
  );
}

/**
 * Gritty Tabletop Diorama Animated Magnetic Mech Miniature:
 * - Hyper3D Rodin Gen-2.5 + Blender 5-part modular rigged GLB on a 75mm scenic base.
 * - Destroyed Arms & Backpacks visibly pop off with physics tumble debris onto the lunar regolith,
 *   revealing recessed scorched gunmetal magnetic sockets with crackling live sparks & smoke!
 * - KB Rule 25: ZERO pointer handlers so clicks pass straight through to ground tiles.
 * - KB Rule 26: Preloaded at startup with `<Suspense fallback={null}>`.
 */
export function MechMiniature({
  mech,
  position = [0, 0, 0],
  rotationY = 0,
  highlightedSlot = null,
  impactFlash = false,
  forceDeath = false,
  actionTrigger = null,
}: MechMiniatureProps) {
  const outerRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const isWalkingRef = useRef(false);
  const initializedPosRef = useRef(false);
  const targetPosRef = useRef<[number, number, number]>(position);
  const targetRotYRef = useRef<number>(rotationY);
  targetPosRef.current = position;
  targetRotYRef.current = rotationY;
  const [debrisList, setDebrisList] = useState<DebrisPiece[]>([]);

  const isShutdown = mech.stance === 'shutdown';
  const stanceColor = STANCE_COLORS[mech.stance];
  const slug = useMemo(() => resolveMechModelSlug(mech), [mech]);

  // Clear debris if mech ID or model changes (e.g. preset swap in Combat Lab)
  useEffect(() => {
    setDebrisList([]);
  }, [mech.id, slug]);

  const handleSpawnDebris = useMemo(
    () => (piece: DebrisPiece) => {
      setDebrisList((prev) => [...prev.filter((d) => d.slot !== piece.slot), piece]);
    },
    []
  );

  const handleClearDebrisSlot = useMemo(
    () => (slot: DetachableSlot) => {
      setDebrisList((prev) => prev.filter((d) => d.slot !== slot));
    },
    []
  );

  const damagedCount = useMemo(
    () => Object.values(mech.parts).filter((p) => p && (p.damaged || p.destroyed)).length,
    [mech.parts]
  );

  const activeSparkSlots = useMemo(() => {
    const out: Array<{ key: string; anchor: [number, number, number]; intense: boolean }> = [];
    for (const ds of DETACHABLE_SLOTS) {
      const p = mech.parts[ds];
      if (!p) continue;
      if (p.destroyed || p.discarded) {
        out.push({ key: ds, anchor: SOCKET_ANCHOR[ds], intense: true });
      } else if (p.damaged) {
        out.push({ key: ds, anchor: SOCKET_ANCHOR[ds], intense: false });
      }
    }
    const ch = mech.parts.chassis;
    if (ch && (ch.destroyed || ch.damaged)) {
      out.push({ key: 'chassis', anchor: SOCKET_ANCHOR.chassis, intense: Boolean(ch.destroyed) });
    }
    return out;
  }, [mech.parts]);

  useFrame((state, delta) => {
    if (outerRef.current) {
      const [tx, ty, tz] = targetPosRef.current;
      const finalRotY = targetRotYRef.current;
      if (!initializedPosRef.current) {
        outerRef.current.position.set(tx, ty, tz);
        outerRef.current.rotation.y = finalRotY;
        initializedPosRef.current = true;
      } else {
        const dt = Math.min(delta, 0.05);
        const cur = outerRef.current.position;
        const dx = tx - cur.x;
        const dy = ty - cur.y;
        const dz = tz - cur.z;
        const dist = Math.hypot(dx, dy, dz);
        let desiredRotY = finalRotY;
        if (dist > 0.04) {
          isWalkingRef.current = true;
          const step = Math.min(dist, dt * 4.2);
          const ratio = step / dist;
          cur.x += dx * ratio;
          cur.y += dy * ratio;
          cur.z += dz * ratio;
          // Face direction of stride while walking across tiles
          if (Math.hypot(dx, dz) > 0.08) {
            desiredRotY = Math.atan2(dx, dz);
          }
        } else {
          cur.set(tx, ty, tz);
          isWalkingRef.current = false;
        }
        let diff = desiredRotY - outerRef.current.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        outerRef.current.rotation.y += diff * Math.min(1, dt * 10);
      }
    }

    if (ringRef.current) {
      const t = state.clock.elapsedTime;
      const mat = ringRef.current.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = isShutdown || forceDeath ? 0.12 : 1.35 + Math.sin(t * 3.0) * 0.35;
    }
  });

  // NOTE: Do NOT pass `position` or `rotation` props to <group ref={outerRef}> —
  // R3F would overwrite `outerRef.current.position` before useFrame can animate walking & turning!
  return (
    <group ref={outerRef}>
      {/* Sculpted 75mm Tabletop Miniature Plinth Base */}
      <mesh receiveShadow castShadow position={[0, 0.06, 0]}>
        <cylinderGeometry args={[0.92, 0.99, 0.12, 36]} />
        <meshStandardMaterial color="#18191c" roughness={0.82} metalness={0.32} />
      </mesh>
      <mesh receiveShadow position={[0, 0.124, 0]}>
        <cylinderGeometry args={[0.85, 0.87, 0.02, 28]} />
        <meshStandardMaterial color="#4a4743" roughness={0.95} metalness={0.05} />
      </mesh>

      {/* Grounded Stance LED Base Arc */}
      <mesh ref={ringRef} position={[0, 0.065, 0]} rotation={[Math.PI / 2, 0, -Math.PI * 0.22]}>
        <torusGeometry args={[0.98, 0.032, 10, 48, Math.PI * 1.44]} />
        <meshStandardMaterial
          color={stanceColor}
          emissive={stanceColor}
          emissiveIntensity={1.45}
          roughness={0.2}
        />
      </mesh>

      {/* Forward Facing Tactical Chevron on Base */}
      <mesh position={[0, 0.138, 0.84]} rotation={[-Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.11, 0.17, 3]} />
        <meshStandardMaterial
          color={stanceColor}
          emissive={stanceColor}
          emissiveIntensity={isShutdown ? 0.1 : 1.3}
        />
      </mesh>

      {damagedCount > 0 && !isShutdown && (
        <pointLight position={[0, 1.35, 0.35]} intensity={0.48 * Math.min(3, damagedCount)} distance={3.4} color="#ea580c" />
      )}

      {/* Live Electrical Sparks & Smoke at Every Destroyed/Damaged Magnetic Socket */}
      {activeSparkSlots.map((sp) => (
        <SocketSparkEmitter key={sp.key} anchor={sp.anchor} intense={sp.intense} />
      ))}

      {/* Blown-Off Physical Magnetic Parts Tumbling & Resting on the Lunar Regolith */}
      {debrisList.map((piece) => (
        <DetachedPartDebris key={piece.id} piece={piece} />
      ))}

      <GlbErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <SculptedMechMesh
            slug={slug}
            mech={mech}
            isShutdown={isShutdown}
            forceDeath={forceDeath}
            impactFlash={impactFlash}
            highlightedSlot={highlightedSlot}
            isWalkingRef={isWalkingRef}
            actionTrigger={actionTrigger}
            outerGroupRef={outerRef}
            onSpawnDebris={handleSpawnDebris}
            onClearDebrisSlot={handleClearDebrisSlot}
          />
        </Suspense>
      </GlbErrorBoundary>
    </group>
  );
}
