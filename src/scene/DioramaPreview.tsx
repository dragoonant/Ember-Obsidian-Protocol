import { useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { CombatantMech, PartSlot } from '../engine/types';
import { MechMiniature } from './MechMiniature';

interface DioramaPreviewProps {
  attacker: CombatantMech;
  defender: CombatantMech;
  targetedSlot?: PartSlot | null;
  showLaser?: boolean;
  laserPenetrated?: boolean;
}

/** Procedural cratered lunar basalt skirmish strip with etched Ember grid lines + obsidian shards. */
function LunarDioramaStrip() {
  const groundGeo = useMemo(() => {
    const geo = new THREE.PlaneGeometry(10, 6.2, 48, 32);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      // Keep the two mech standing pads flat, roughen surrounding lunar basalt
      const dLeft = Math.hypot(x + 2.1, y);
      const dRight = Math.hypot(x - 2.1, y);
      const padMask = Math.min(1, Math.max(0, (Math.min(dLeft, dRight) - 1.05) / 0.8));
      // Subtle crater depression at center + rugged basalt ripples
      const centerCrater = Math.exp(-((x * x + (y - 0.25) ** 2) / 0.9)) * -0.16;
      const noise = (Math.sin(x * 2.1) * Math.cos(y * 2.7) + Math.sin(x * 5.3 + y * 3.9) * 0.35) * 0.05;
      pos.setZ(i, (centerCrater + noise) * padMask);
    }
    geo.computeVertexNormals();
    return geo;
  }, []);

  const gridLines = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    // Major 3" sector lines & subtle 1" sub-grid etchings
    for (let x = -4.5; x <= 4.51; x += 0.75) {
      pts.push(new THREE.Vector3(x, 0.015, -3), new THREE.Vector3(x, 0.015, 3));
    }
    for (let z = -3; z <= 3.01; z += 0.75) {
      pts.push(new THREE.Vector3(-4.5, 0.015, z), new THREE.Vector3(4.5, 0.015, z));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    return geo;
  }, []);

  const obsidianShards: Array<{ pos: [number, number, number]; rot: [number, number, number]; scale: [number, number, number] }> = [
    { pos: [-0.35, 0.32, -2.1], rot: [0.18, 0.5, -0.22], scale: [0.32, 0.95, 0.24] },
    { pos: [0.1, 0.45, -2.25], rot: [-0.12, 1.1, 0.16], scale: [0.42, 1.35, 0.3] },
    { pos: [0.5, 0.25, -1.95], rot: [0.25, -0.4, 0.28], scale: [0.26, 0.7, 0.22] },
    { pos: [-3.6, 0.24, 1.8], rot: [-0.2, 0.7, 0.18], scale: [0.3, 0.78, 0.26] },
    { pos: [3.5, 0.28, -1.6], rot: [0.15, -0.8, -0.2], scale: [0.35, 0.85, 0.24] },
  ];

  return (
    <group>
      {/* Plinth Base Rim */}
      <mesh receiveShadow position={[0, -0.18, 0]}>
        <boxGeometry args={[10.1, 0.34, 6.3]} />
        <meshStandardMaterial color="#141417" roughness={0.85} metalness={0.35} />
      </mesh>

      {/* Cratered Lunar Basalt Surface */}
      <mesh geometry={groundGeo} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <meshStandardMaterial color="#3b3a38" roughness={0.94} metalness={0.08} />
      </mesh>

      {/* Subtle Etched Tabletop Grid Lines */}
      <lineSegments geometry={gridLines}>
        <lineBasicMaterial color="#71717a" transparent opacity={0.28} />
      </lineSegments>

      {/* Jagged Obsidian Monolith Shards */}
      {obsidianShards.map((s, idx) => (
        <mesh key={idx} castShadow receiveShadow position={s.pos} rotation={s.rot} scale={s.scale}>
          <octahedronGeometry args={[0.7, 0]} />
          <meshStandardMaterial color="#0f1117" roughness={0.18} metalness={0.82} />
        </mesh>
      ))}

      {/* Low Weathered Industrial Barricades */}
      <mesh castShadow receiveShadow position={[-0.25, 0.22, 1.75]} rotation={[0, 0.18, 0]}>
        <boxGeometry args={[1.45, 0.44, 0.24]} />
        <meshStandardMaterial color="#453f3b" roughness={0.85} metalness={0.35} />
      </mesh>
      <mesh castShadow receiveShadow position={[1.15, 0.19, 1.85]} rotation={[0, -0.22, 0]}>
        <boxGeometry args={[0.85, 0.38, 0.36]} />
        <meshStandardMaterial color="#3f3f46" roughness={0.82} metalness={0.4} />
      </mesh>
    </group>
  );
}

/** Faint targeting laser / tracer beam between Attacker and Defender. */
function TargetingBeam({ penetrated }: { penetrated: boolean }) {
  const geo = useMemo(() => {
    const pts = [new THREE.Vector3(-1.35, 1.32, 0), new THREE.Vector3(1.55, 1.38, 0)];
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, []);

  return (
    <group>
      <lineSegments geometry={geo}>
        <lineBasicMaterial color={penetrated ? '#ef4444' : '#f59e0b'} transparent opacity={0.85} />
      </lineSegments>
      <mesh position={[0.1, 1.35, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[penetrated ? 0.025 : 0.014, penetrated ? 0.025 : 0.014, 2.9, 8]} />
        <meshBasicMaterial color={penetrated ? '#f97316' : '#fbbf24'} transparent opacity={penetrated ? 0.72 : 0.42} />
      </mesh>
    </group>
  );
}

export function DioramaPreview({
  attacker,
  defender,
  targetedSlot = null,
  showLaser = false,
  laserPenetrated = false,
}: DioramaPreviewProps) {
  return (
    <div className="relative h-72 w-full overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 shadow-2xl">
      {/* Subtle HUD Corner Labels */}
      <div className="pointer-events-none absolute left-3 top-2.5 z-10 flex items-center gap-2">
        <span className="rounded bg-zinc-900/85 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-amber-400 border border-amber-500/30">
          3D Gritty Diorama Preview
        </span>
        <span className="text-[11px] text-zinc-400">Drag to orbit • Scroll to zoom</span>
      </div>

      <div className="pointer-events-none absolute bottom-2.5 left-3 z-10 rounded bg-zinc-900/80 px-2 py-0.5 text-[11px] text-zinc-300 border border-zinc-700/60">
        ATK: <strong className="text-amber-300">{attacker.callsign}</strong> ({attacker.stance.toUpperCase()})
      </div>
      <div className="pointer-events-none absolute bottom-2.5 right-3 z-10 rounded bg-zinc-900/80 px-2 py-0.5 text-[11px] text-zinc-300 border border-zinc-700/60">
        DEF: <strong className="text-sky-300">{defender.callsign}</strong> ({defender.stance.toUpperCase()})
      </div>

      <Canvas shadows camera={{ position: [0, 3.85, 5.4], fov: 38 }} dpr={[1, 2]}>
        <color attach="background" args={['#0b0c10']} />
        <fog attach="fog" args={['#0b0c10', 8.5, 18]} />

        {/* Procedural Offline PMREM Environment so metallic PBR armor reflects cleanly */}
        <Environment resolution={128} frames={1} environmentIntensity={0.45}>
          <Lightformer intensity={2.2} color="#fff4dc" position={[-6, 6, 4]} scale={[8, 4, 1]} />
          <Lightformer intensity={1.4} color="#60a5fa" position={[6, 4, -6]} scale={[8, 4, 1]} />
          <Lightformer intensity={0.6} color="#52525b" position={[0, -4, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[12, 12, 1]} />
        </Environment>

        {/* Harsh Low-Angle Lunar Rim Lighting */}
        <ambientLight intensity={0.28} color="#94a3b8" />
        <directionalLight
          position={[-6, 7.5, 4]}
          intensity={2.4}
          color="#fff4e0"
          castShadow
          shadow-mapSize={[1024, 1024]}
          shadow-camera-near={1}
          shadow-camera-far={20}
          shadow-camera-left={-6}
          shadow-camera-right={6}
          shadow-camera-top={5}
          shadow-camera-bottom={-5}
          shadow-bias={-0.0005}
        />
        {/* Cold Lunar Back-Rim Light */}
        <directionalLight position={[5, 4, -6]} intensity={0.95} color="#60a5fa" />
        {/* Warm Tactical Uplight on Center Crater */}
        <pointLight position={[0, 0.8, 0.5]} intensity={0.6} distance={6} color="#f59e0b" />

        <LunarDioramaStrip />

        {/* Attacker Mech (Left, facing +X toward Defender) */}
        <MechMiniature mech={attacker} position={[-2.1, 0, 0]} rotationY={Math.PI / 2} />

        {/* Defender Mech (Right, facing -X toward Attacker) */}
        <MechMiniature
          mech={defender}
          position={[2.1, 0, 0]}
          rotationY={-Math.PI / 2}
          highlightedSlot={targetedSlot}
          impactFlash={showLaser && laserPenetrated}
        />

        {showLaser && <TargetingBeam penetrated={laserPenetrated} />}

        <ContactShadows position={[0, 0.02, 0]} opacity={0.55} scale={12} blur={1.8} far={3} />
        <OrbitControls
          enablePan={false}
          minDistance={3.2}
          maxDistance={9.5}
          minPolarAngle={0.35}
          maxPolarAngle={Math.PI / 2.25}
          target={[0, 0.9, 0]}
        />
      </Canvas>
    </div>
  );
}
