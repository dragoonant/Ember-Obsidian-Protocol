import { Component, Suspense, useMemo, useRef, type ReactNode } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { CombatantMech, PartSlot, Stance } from '../engine/types';
import { MODEL_YAW_OFFSET, modelUrl, resolveMechModelSlug, type ModelSlug } from './models';
import { smoothNormals } from './smoothNormals';

interface MechMiniatureProps {
  mech: CombatantMech;
  position?: [number, number, number];
  rotationY?: number;
  highlightedSlot?: PartSlot | null;
  impactFlash?: boolean;
}

const STANCE_COLORS: Record<Stance, string> = {
  offensive: '#ef4444',
  defensive: '#f59e0b',
  mobility: '#38bdf8',
  shutdown: '#52525b',
};

const MECH_TARGET_HEIGHT = 2.38;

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
}: {
  slug: ModelSlug;
  isDamaged: boolean;
  isShutdown: boolean;
  impactFlash: boolean;
  isHighlighted: boolean;
}) {
  const gltf = useGLTF(modelUrl(slug));
  const bodyRef = useRef<THREE.Group>(null);

  const normalized = useMemo(() => {
    smoothNormals(gltf.scene, 48);
    const root = gltf.scene.clone(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const scale = size.y > 0.001 ? MECH_TARGET_HEIGHT / size.y : 1;
    root.scale.setScalar(scale);

    const scaled = new THREE.Box3().setFromObject(root);
    const center = scaled.getCenter(new THREE.Vector3());
    root.position.set(-center.x, -scaled.min.y, -center.z);

    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // Clone material per instance so damage / impact flash tints don't leak across units
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) => m.clone());
      } else if (mesh.material) {
        mesh.material = mesh.material.clone();
      }
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (std && 'roughness' in std) {
          // Painted tabletop miniature matte-metallic finish (never plastic sheen)
          std.roughness = Math.max(0.52, Math.min(0.84, std.roughness || 0.7));
          std.metalness = Math.max(0.18, Math.min(0.42, std.metalness || 0.25));
          std.envMapIntensity = 0.85;
        }
      }
    });
    return root;
  }, [gltf.scene]);

  // Apply live combat / damage / shutdown visual feedback to cloned materials
  useMemo(() => {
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
          std.emissiveIntensity = 0.22;
        } else if (isHighlighted) {
          std.emissive.set('#f59e0b');
          std.emissiveIntensity = 0.2;
        } else {
          std.emissive.set('#000000');
          std.emissiveIntensity = 0;
        }
        if (isShutdown) {
          std.color.set('#71717a');
        } else {
          std.color.set('#ffffff');
        }
      }
    });
  }, [normalized, impactFlash, isDamaged, isHighlighted, isShutdown]);

  useFrame((state) => {
    if (!bodyRef.current || isShutdown) return;
    const t = state.clock.elapsedTime;
    // Subtle alive hydraulic idle poise
    bodyRef.current.position.y = 0.13 + Math.sin(t * 2.1) * 0.012;
  });

  return (
    <group ref={bodyRef} position={[0, 0.13, 0]} rotation={[0, MODEL_YAW_OFFSET[slug] ?? 0, 0]}>
      <primitive object={normalized} />
    </group>
  );
}

/**
 * Gritty Tabletop Diorama Mech Miniature:
 * - Sculpted & painted Hunyuan3D GLB seated on a beveled 75mm scenic rubble base.
 * - Grounded LED stance arc (Red OFF / Amber DEF / Cyan MOB / Dim Shutdown).
 * - KB Rule 25: Carries ZERO pointer handlers so clicks pass straight through to ground tiles.
 * - KB Rule 26: Preloaded at startup with `<Suspense fallback={null}>` (no primitive flashes).
 */
export function MechMiniature({
  mech,
  position = [0, 0, 0],
  rotationY = 0,
  highlightedSlot = null,
  impactFlash = false,
}: MechMiniatureProps) {
  const ringRef = useRef<THREE.Mesh>(null);
  const isShutdown = mech.stance === 'shutdown';
  const stanceColor = STANCE_COLORS[mech.stance];
  const slug = useMemo(() => resolveMechModelSlug(mech), [mech]);

  const damagedCount = useMemo(
    () => Object.values(mech.parts).filter((p) => p && (p.damaged || p.destroyed)).length,
    [mech.parts]
  );

  useFrame((state) => {
    if (ringRef.current) {
      const t = state.clock.elapsedTime;
      const mat = ringRef.current.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = isShutdown ? 0.12 : 1.35 + Math.sin(t * 3.0) * 0.35;
    }
  });

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Sculpted 75mm Tabletop Miniature Plinth Base (beveled matte black rim + lunar dust top) */}
      <mesh receiveShadow castShadow position={[0, 0.06, 0]}>
        <cylinderGeometry args={[0.92, 0.99, 0.12, 36]} />
        <meshStandardMaterial color="#18191c" roughness={0.82} metalness={0.32} />
      </mesh>
      <mesh receiveShadow position={[0, 0.124, 0]}>
        <cylinderGeometry args={[0.85, 0.87, 0.02, 28]} />
        <meshStandardMaterial color="#4a4743" roughness={0.95} metalness={0.05} />
      </mesh>

      {/* Grounded Stance LED Base Arc (matches proof_gritty_diorama glowing base arcs!) */}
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

      {/* Damage Smoke / Ember Accent Glow when a part is damaged */}
      {damagedCount > 0 && !isShutdown && (
        <pointLight position={[0, 1.3, 0.35]} intensity={0.45 * Math.min(3, damagedCount)} distance={3.2} color="#ea580c" />
      )}

      {/* Sculpted Hunyuan3D Mech Model (Rule 26: null while preloading, never blocky stand-in) */}
      <GlbErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <SculptedMechMesh
            slug={slug}
            isDamaged={damagedCount > 0}
            isShutdown={isShutdown}
            impactFlash={impactFlash}
            isHighlighted={Boolean(highlightedSlot)}
          />
        </Suspense>
      </GlbErrorBoundary>
    </group>
  );
}
