import { Component, Suspense, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { BoardUnit } from '../engine/game';
import { facingToRadians } from '../engine/grid';
import type { UnitAnimTrigger } from './MechMiniature';
import { MODEL_YAW_OFFSET, modelUrl, resolveDroneModelSlug, type ModelSlug } from './models';

interface DroneMiniatureProps {
  unit: BoardUnit;
  position: [number, number, number];
  isSelected?: boolean;
  forceDeath?: boolean;
  actionTrigger?: UnitAnimTrigger | null;
}

class DroneErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function SculptedDroneMesh({
  slug,
  damaged,
  forceDeath,
  isFlying,
  hoverHeight,
  isWalkingRef,
  actionTrigger,
}: {
  slug: ModelSlug;
  damaged: boolean;
  forceDeath: boolean;
  isFlying: boolean;
  hoverHeight: number;
  isWalkingRef: React.MutableRefObject<boolean>;
  actionTrigger?: UnitAnimTrigger | null;
}) {
  const gltf = useGLTF(modelUrl(slug));
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const actionsRef = useRef<Record<string, THREE.AnimationAction>>({});
  const currentClipRef = useRef<string>('Idle');
  const oneShotUntilRef = useRef<number>(0);
  const lastTriggerSeqRef = useRef<number>(0);

  const normalized = useMemo(() => {
    const root = SkeletonUtils.clone(gltf.scene);
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const targetSpan = isFlying ? 1.18 : 1.24;
    root.scale.setScalar(targetSpan / maxDim);

    root.updateMatrixWorld(true);
    const scaled = new THREE.Box3().setFromObject(root);
    const center = scaled.getCenter(new THREE.Vector3());
    if (isFlying) {
      root.position.set(-center.x, -center.y, -center.z);
    } else {
      // Ground quadrupeds stand flush on their 50mm scenic base!
      root.position.set(-center.x, -scaled.min.y, -center.z);
    }

    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      if (mesh.material) {
        const mat = Array.isArray(mesh.material)
          ? mesh.material.map((m) => m.clone())
          : mesh.material.clone();
        mesh.material = mat;
        const mats = Array.isArray(mat) ? mat : [mat];
        for (const m of mats) {
          const std = m as THREE.MeshStandardMaterial;
          if (std && 'roughness' in std) {
            std.roughness = Math.max(0.46, Math.min(0.8, std.roughness || 0.62));
            std.metalness = Math.max(0.22, Math.min(0.48, std.metalness || 0.3));
            std.envMapIntensity = 0.9;
            if (damaged) {
              std.emissive.set('#b91c1c');
              std.emissiveIntensity = 0.22;
            }
          }
        }
      }
    });
    return root;
  }, [gltf.scene, damaged, isFlying]);

  useEffect(() => {
    const mixer = new THREE.AnimationMixer(normalized);
    mixerRef.current = mixer;
    const map: Record<string, THREE.AnimationAction> = {};
    for (const clip of gltf.animations) {
      map[clip.name] = mixer.clipAction(clip);
    }
    actionsRef.current = map;
    const act = map.Idle ?? Object.values(map)[0];
    if (act) {
      act.reset().play();
      currentClipRef.current = act.getClip().name;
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
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    next.clampWhenFinished = name === 'Death';
    next.reset().fadeIn(duration).play();
    if (prev && prev !== next) prev.fadeOut(duration);
    currentClipRef.current = name;
  };

  useEffect(() => {
    if (!actionTrigger || actionTrigger.seq <= lastTriggerSeqRef.current) return;
    lastTriggerSeqRef.current = actionTrigger.seq;
    const targetClip = actionsRef.current[actionTrigger.clip] ? actionTrigger.clip : 'Shoot';
    const clipObj = gltf.animations.find((c) => c.name === targetClip);
    oneShotUntilRef.current = performance.now() + ((clipObj?.duration ?? 1.0) * 1000);
    fadeTo(targetClip, 0.1, true);
  }, [actionTrigger, gltf.animations]);

  useFrame((_, delta) => {
    if (mixerRef.current) {
      mixerRef.current.update(Math.min(delta, 0.05));
    }
    if (forceDeath) {
      fadeTo('Death', 0.18, true);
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
    <group position={[0, isFlying ? hoverHeight : 0.1, 0]} rotation={[0, MODEL_YAW_OFFSET[slug] ?? 0, 0]}>
      <primitive object={normalized} />
    </group>
  );
}

/**
 * Gritty Tabletop Animated Drone Miniature:
 * - Flying drones (UN Raven) hover on clear acrylic flight stands.
 * - Ground quadrupeds (RDL Hyena, UN Tarantula) stand flush on beveled 50mm scenic tabletop bases.
 * - KB Rule 25: Carries ZERO pointer handlers so clicks always pass through to ground tiles.
 */
export function DroneMiniature({
  unit,
  position,
  isSelected = false,
  forceDeath = false,
  actionTrigger = null,
}: DroneMiniatureProps) {
  const outerRef = useRef<THREE.Group>(null);
  const isWalkingRef = useRef(false);
  const initializedPosRef = useRef(false);

  const rotY = facingToRadians(unit.facing);
  const targetPosRef = useRef<[number, number, number]>(position);
  const targetRotYRef = useRef<number>(rotY);
  targetPosRef.current = position;
  targetRotYRef.current = rotY;

  const slug = useMemo(
    () => resolveDroneModelSlug(unit.drone?.name ?? unit.callsign, unit.faction, unit.isFlying),
    [unit.drone?.name, unit.callsign, unit.faction, unit.isFlying]
  );
  const stanceColor =
    unit.drone?.stance === 'offensive'
      ? '#ef4444'
      : unit.drone?.stance === 'defensive'
        ? '#f59e0b'
        : '#38bdf8';

  const hoverHeight = 1.18;

  useFrame((_, delta) => {
    if (!outerRef.current) return;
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
        const step = Math.min(dist, dt * 5.4);
        const ratio = step / dist;
        cur.x += dx * ratio;
        cur.y += dy * ratio;
        cur.z += dz * ratio;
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
  });

  // NOTE: Do NOT pass `position` or `rotation` props to <group ref={outerRef}> —
  // R3F would teleport the drone before useFrame can play Walk / Flight movement!
  return (
    <group ref={outerRef}>
      {unit.isFlying ? (
        <>
          {/* Clear Acrylic Tabletop Flight Base + Stem for flying UN Raven */}
          <mesh receiveShadow castShadow position={[0, 0.04, 0]}>
            <cylinderGeometry args={[0.58, 0.64, 0.08, 28]} />
            <meshStandardMaterial color="#cbd5e1" transparent opacity={0.34} roughness={0.14} metalness={0.15} />
          </mesh>
          <mesh position={[0, hoverHeight * 0.5, 0]}>
            <cylinderGeometry args={[0.032, 0.04, hoverHeight, 10]} />
            <meshStandardMaterial color="#e2e8f0" transparent opacity={0.36} roughness={0.12} metalness={0.1} />
          </mesh>
        </>
      ) : (
        <>
          {/* Solid 50mm Scenic Miniature Base for ground quadrupeds (RDL Hyena & UN Tarantula) */}
          <mesh receiveShadow castShadow position={[0, 0.045, 0]}>
            <cylinderGeometry args={[0.64, 0.70, 0.09, 32]} />
            <meshStandardMaterial color="#18191c" roughness={0.82} metalness={0.32} />
          </mesh>
          <mesh receiveShadow position={[0, 0.092, 0]}>
            <cylinderGeometry args={[0.58, 0.60, 0.018, 24]} />
            <meshStandardMaterial color="#4a4743" roughness={0.95} metalness={0.05} />
          </mesh>
        </>
      )}

      {/* Stance LED Base Ring */}
      <mesh position={[0, 0.05, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[unit.isFlying ? 0.63 : 0.69, 0.026, 8, 36]} />
        <meshStandardMaterial
          color={isSelected ? '#fef08a' : stanceColor}
          emissive={isSelected ? '#f59e0b' : stanceColor}
          emissiveIntensity={isSelected ? 1.9 : 1.25}
        />
      </mesh>

      <DroneErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <SculptedDroneMesh
            slug={slug}
            damaged={Boolean(unit.droneDamaged || forceDeath)}
            forceDeath={forceDeath}
            isFlying={unit.isFlying}
            hoverHeight={hoverHeight}
            isWalkingRef={isWalkingRef}
            actionTrigger={actionTrigger}
          />
        </Suspense>
      </DroneErrorBoundary>
    </group>
  );
}
