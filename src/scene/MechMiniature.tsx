import { Component, Suspense, useEffect, useMemo, useRef, type ReactNode } from 'react';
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
  actionTrigger?: UnitAnimTrigger | null;
}

const STANCE_COLORS: Record<Stance, string> = {
  offensive: '#ef4444',
  defensive: '#f59e0b',
  mobility: '#38bdf8',
  shutdown: '#52525b',
};

const MECH_TARGET_HEIGHT = 2.42;

class GlbErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function SculptedMechMesh({
  slug,
  isDamaged,
  isShutdown,
  impactFlash,
  isHighlighted,
  isWalkingRef,
  actionTrigger,
}: {
  slug: ModelSlug;
  isDamaged: boolean;
  isShutdown: boolean;
  impactFlash: boolean;
  isHighlighted: boolean;
  isWalkingRef: React.MutableRefObject<boolean>;
  actionTrigger?: UnitAnimTrigger | null;
}) {
  const gltf = useGLTF(modelUrl(slug));
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const actionsRef = useRef<Record<string, THREE.AnimationAction>>({});
  const currentClipRef = useRef<string>('Idle');
  const oneShotUntilRef = useRef<number>(0);
  const lastTriggerSeqRef = useRef<number>(0);

  // Clone properly with SkeletonUtils so SkinnedMesh bones bind to THIS instance!
  const normalized = useMemo(() => {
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
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (std && 'roughness' in std) {
          std.roughness = Math.max(0.46, Math.min(0.82, std.roughness || 0.65));
          std.metalness = Math.max(0.22, Math.min(0.48, std.metalness || 0.28));
          std.envMapIntensity = 0.9;
        }
      }
    });
    return root;
  }, [gltf.scene]);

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

  // Trigger Shoot / Melee one-shot clip whenever a combat event fires for this mech
  useEffect(() => {
    if (!actionTrigger || actionTrigger.seq <= lastTriggerSeqRef.current) return;
    lastTriggerSeqRef.current = actionTrigger.seq;
    const targetClip = actionsRef.current[actionTrigger.clip] ? actionTrigger.clip : 'Shoot';
    const clipObj = gltf.animations.find((c) => c.name === targetClip);
    oneShotUntilRef.current = performance.now() + ((clipObj?.duration ?? 1.1) * 1000);
    fadeTo(targetClip, 0.1, true);
  }, [actionTrigger, gltf.animations]);

  // Apply live combat / damage / shutdown visual feedback to cloned materials
  useEffect(() => {
    normalized.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (!std || !('emissive' in std)) continue;
        if (impactFlash) {
          std.emissive.set('#f97316');
          std.emissiveIntensity = 0.45;
        } else if (isDamaged) {
          std.emissive.set('#b91c1c');
          std.emissiveIntensity = 0.18;
        } else if (isHighlighted) {
          std.emissive.set('#f59e0b');
          std.emissiveIntensity = 0.2;
        } else {
          std.emissive.set('#000000');
          std.emissiveIntensity = 0;
        }
        std.color.set(isShutdown ? '#71717a' : '#ffffff');
      }
    });
  }, [normalized, impactFlash, isDamaged, isHighlighted, isShutdown]);

  useFrame((_, delta) => {
    if (mixerRef.current) {
      mixerRef.current.update(Math.min(delta, 0.05));
    }
    if (isShutdown) {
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
 * Gritty Tabletop Diorama Animated Mech Miniature:
 * - Hyper3D Rodin Gen-2.5 + Blender rigid-rigged animated GLB on a 75mm scenic base.
 * - Smoothly walks tile-to-tile with `Walk`, fires with `Shoot`/`Melee`, slumps on `Death`/`Shutdown`.
 * - KB Rule 25: ZERO pointer handlers so clicks pass straight through to ground tiles.
 * - KB Rule 26: Preloaded at startup with `<Suspense fallback={null}>`.
 */
export function MechMiniature({
  mech,
  position = [0, 0, 0],
  rotationY = 0,
  highlightedSlot = null,
  impactFlash = false,
  actionTrigger = null,
}: MechMiniatureProps) {
  const outerRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const isWalkingRef = useRef(false);
  const initializedPosRef = useRef(false);

  const isShutdown = mech.stance === 'shutdown';
  const stanceColor = STANCE_COLORS[mech.stance];
  const slug = useMemo(() => resolveMechModelSlug(mech), [mech]);

  const damagedCount = useMemo(
    () => Object.values(mech.parts).filter((p) => p && (p.damaged || p.destroyed)).length,
    [mech.parts]
  );

  // Smooth positional stride + facing interpolation (drives Walk clip automatically!)
  useFrame((state, delta) => {
    if (outerRef.current) {
      if (!initializedPosRef.current) {
        outerRef.current.position.set(position[0], position[1], position[2]);
        outerRef.current.rotation.y = rotationY;
        initializedPosRef.current = true;
      } else {
        const dt = Math.min(delta, 0.05);
        const target = new THREE.Vector3(position[0], position[1], position[2]);
        const dist = outerRef.current.position.distanceTo(target);
        if (dist > 0.04) {
          isWalkingRef.current = true;
          const step = Math.min(dist, dt * 6.2);
          outerRef.current.position.lerp(target, step / dist);
        } else {
          outerRef.current.position.copy(target);
          isWalkingRef.current = false;
        }
        // Shortest-arc yaw lerp
        let diff = rotationY - outerRef.current.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        outerRef.current.rotation.y += diff * Math.min(1, dt * 10);
      }
    }

    if (ringRef.current) {
      const t = state.clock.elapsedTime;
      const mat = ringRef.current.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = isShutdown ? 0.12 : 1.35 + Math.sin(t * 3.0) * 0.35;
    }
  });

  return (
    <group ref={outerRef} position={position} rotation={[0, rotationY, 0]}>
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
        <pointLight position={[0, 1.3, 0.35]} intensity={0.45 * Math.min(3, damagedCount)} distance={3.2} color="#ea580c" />
      )}

      <GlbErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <SculptedMechMesh
            slug={slug}
            isDamaged={damagedCount > 0}
            isShutdown={isShutdown}
            impactFlash={impactFlash}
            isHighlighted={Boolean(highlightedSlot)}
            isWalkingRef={isWalkingRef}
            actionTrigger={actionTrigger}
          />
        </Suspense>
      </GlbErrorBoundary>
    </group>
  );
}
