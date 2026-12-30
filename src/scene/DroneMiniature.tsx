import { Component, Suspense, useMemo, useRef, type ReactNode } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { BoardUnit } from '../engine/game';
import { facingToRadians } from '../engine/grid';
import { MODEL_YAW_OFFSET, modelUrl, resolveDroneModelSlug, type ModelSlug } from './models';
import { smoothNormals } from './smoothNormals';

interface DroneMiniatureProps {
  unit: BoardUnit;
  position: [number, number, number];
  isSelected?: boolean;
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
  hoverHeight,
}: {
  slug: ModelSlug;
  damaged: boolean;
  hoverHeight: number;
}) {
  const gltf = useGLTF(modelUrl(slug));
  const hoverRef = useRef<THREE.Group>(null);

  const normalized = useMemo(() => {
    smoothNormals(gltf.scene, 48);
    const root = gltf.scene.clone(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const targetSpan = 1.05;
    root.scale.setScalar(targetSpan / maxDim);

    const scaled = new THREE.Box3().setFromObject(root);
    const center = scaled.getCenter(new THREE.Vector3());
    root.position.set(-center.x, -center.y, -center.z);

    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (mesh.material) {
        const mat = Array.isArray(mesh.material)
          ? mesh.material.map((m) => m.clone())
          : mesh.material.clone();
        mesh.material = mat;
        const mats = Array.isArray(mat) ? mat : [mat];
        for (const m of mats) {
          const std = m as THREE.MeshStandardMaterial;
          if (std && 'roughness' in std) {
            std.roughness = 0.62;
            std.metalness = 0.3;
            std.envMapIntensity = 0.85;
            if (damaged) {
              std.emissive.set('#b91c1c');
              std.emissiveIntensity = 0.25;
            }
          }
        }
      }
    });
    return root;
  }, [gltf.scene, damaged]);

  useFrame((state) => {
    if (!hoverRef.current) return;
    const t = state.clock.elapsedTime;
    hoverRef.current.position.y = hoverHeight + Math.sin(t * 2.8) * 0.045;
  });

  return (
    <group ref={hoverRef} position={[0, hoverHeight, 0]} rotation={[0, MODEL_YAW_OFFSET[slug] ?? 0, 0]}>
      <primitive object={normalized} />
    </group>
  );
}

/**
 * Gritty Tabletop Sculpted Drone Miniature on clear acrylic flight stand (matches proof_gritty_diorama!).
 * KB Rule 25: Carries ZERO pointer handlers so clicks always pass through to ground tiles.
 */
export function DroneMiniature({ unit, position, isSelected = false }: DroneMiniatureProps) {
  const rotY = facingToRadians(unit.facing);
  const slug = useMemo(
    () => resolveDroneModelSlug(unit.drone?.name ?? unit.callsign, unit.faction),
    [unit.drone?.name, unit.callsign, unit.faction]
  );
  const stanceColor =
    unit.drone?.stance === 'offensive'
      ? '#ef4444'
      : unit.drone?.stance === 'defensive'
        ? '#f59e0b'
        : '#38bdf8';

  const hoverHeight = unit.isFlying ? 1.18 : 0.78;

  return (
    <group position={position} rotation={[0, rotY, 0]}>
      {/* Clear Acrylic Tabletop Flight Base (just like the proof diorama!) */}
      <mesh receiveShadow castShadow position={[0, 0.04, 0]}>
        <cylinderGeometry args={[0.56, 0.62, 0.08, 28]} />
        <meshStandardMaterial
          color="#cbd5e1"
          transparent
          opacity={0.34}
          roughness={0.14}
          metalness={0.15}
        />
      </mesh>

      {/* Clear Acrylic Flight Stem Rod */}
      <mesh position={[0, hoverHeight * 0.5, 0]}>
        <cylinderGeometry args={[0.032, 0.04, hoverHeight, 10]} />
        <meshStandardMaterial color="#e2e8f0" transparent opacity={0.36} roughness={0.12} metalness={0.1} />
      </mesh>

      {/* Stance LED Base Ring */}
      <mesh position={[0, 0.05, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.61, 0.026, 8, 36]} />
        <meshStandardMaterial
          color={isSelected ? '#fef08a' : stanceColor}
          emissive={isSelected ? '#f59e0b' : stanceColor}
          emissiveIntensity={isSelected ? 1.9 : 1.25}
        />
      </mesh>

      <DroneErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <SculptedDroneMesh slug={slug} damaged={Boolean(unit.droneDamaged)} hoverHeight={hoverHeight} />
        </Suspense>
      </DroneErrorBoundary>
    </group>
  );
}
