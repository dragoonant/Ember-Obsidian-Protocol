import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer, OrbitControls, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import type { CombatantMech, PartSlot } from '../engine/types';
import { MechMiniature, type UnitAnimTrigger } from './MechMiniature';
import { modelUrl, type ModelSlug } from './models';
import { smoothNormals } from './smoothNormals';

interface DioramaPreviewProps {
  attacker: CombatantMech;
  defender: CombatantMech;
  targetedSlot?: PartSlot | null;
  attackerAnim?: UnitAnimTrigger | null;
  showLaser?: boolean;
  laserPenetrated?: boolean;
  impactFlash?: boolean;
}

class StripErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function StripProp({
  slug,
  size,
  position,
  rotY = 0,
}: {
  slug: ModelSlug;
  size: [number, number, number];
  position: [number, number, number];
  rotY?: number;
}) {
  const gltf = useGLTF(modelUrl(slug));
  const root = useMemo(() => {
    smoothNormals(gltf.scene, 45);
    const cloned = gltf.scene.clone(true);
    const box = new THREE.Box3().setFromObject(cloned);
    const sz = box.getSize(new THREE.Vector3());
    cloned.scale.set(
      sz.x > 0.001 ? size[0] / sz.x : 1,
      sz.y > 0.001 ? size[1] / sz.y : 1,
      sz.z > 0.001 ? size[2] / sz.z : 1
    );
    const scaled = new THREE.Box3().setFromObject(cloned);
    const c = scaled.getCenter(new THREE.Vector3());
    cloned.position.set(-c.x, -scaled.min.y, -c.z);
    cloned.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
    return cloned;
  }, [gltf.scene, size[0], size[1], size[2]]);

  return (
    <group position={position} rotation={[0, rotY, 0]}>
      <primitive object={root} />
    </group>
  );
}

/** Gritty cratered lunar basalt skirmish strip with sculpted obsidian & barricade props. */
function LunarDioramaStrip() {
  const [basaltTex, setBasaltTex] = useState<THREE.Texture | null>(null);

  useEffect(() => {
    let active = true;
    new THREE.TextureLoader().load(
      './art/lunar-basalt-board.webp',
      (tex) => {
        if (!active) {
          tex.dispose();
          return;
        }
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(2, 1.4);
        tex.colorSpace = THREE.SRGBColorSpace;
        setBasaltTex(tex);
      },
      undefined,
      () => {
        if (active) setBasaltTex(null);
      }
    );
    return () => {
      active = false;
    };
  }, []);

  const groundGeo = useMemo(() => {
    const geo = new THREE.PlaneGeometry(10.6, 6.6, 64, 42);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const dLeft = Math.hypot(x + 2.1, y);
      const dRight = Math.hypot(x - 2.1, y);
      const padMask = Math.min(1, Math.max(0, (Math.min(dLeft, dRight) - 1.05) / 0.85));
      const dCenter = Math.hypot(x, y - 0.15);
      const nr = dCenter / 1.15;
      let crater = 0;
      if (nr < 0.82) crater = -0.22 * (1 - (nr / 0.82) ** 2);
      else if (nr < 1.5) crater = 0.065 * Math.sin(((nr - 0.82) / 0.68) * Math.PI);
      const noise = (Math.sin(x * 2.1) * Math.cos(y * 2.7) + Math.sin(x * 5.3 + y * 3.9) * 0.35) * 0.04;
      pos.setZ(i, (crater + noise) * padMask);
    }
    geo.computeVertexNormals();
    return geo;
  }, []);

  const gridLines = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    for (let x = -4.5; x <= 4.51; x += 0.75) {
      pts.push(new THREE.Vector3(x, 0.025, -3), new THREE.Vector3(x, 0.025, 3));
    }
    for (let z = -3; z <= 3.01; z += 0.75) {
      pts.push(new THREE.Vector3(-4.5, 0.025, z), new THREE.Vector3(4.5, 0.025, z));
    }
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, []);

  return (
    <group>
      <mesh receiveShadow position={[0, -0.46, 0]}>
        <boxGeometry args={[10.8, 0.4, 6.8]} />
        <meshStandardMaterial color="#17181d" roughness={0.85} metalness={0.3} />
      </mesh>

      <mesh geometry={groundGeo} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <meshStandardMaterial
          key={basaltTex ? 'strip-tex' : 'strip-flat'}
          map={basaltTex}
          bumpMap={basaltTex}
          bumpScale={0.12}
          color={basaltTex ? '#d4cfc6' : '#6c6862'}
          roughness={0.93}
          metalness={0.04}
        />
      </mesh>

      <lineSegments geometry={gridLines}>
        <lineBasicMaterial color="#e4e4e7" transparent opacity={0.22} />
      </lineSegments>

      <StripErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <StripProp slug="terrain-obsidian" size={[1.45, 1.75, 1.25]} position={[0.1, -0.02, -2.35]} rotY={0.4} />
          <StripProp slug="terrain-barricade" size={[1.75, 0.85, 0.42]} position={[-0.2, -0.02, 2.0]} rotY={0.15} />
          <StripProp slug="terrain-bunker" size={[1.55, 1.35, 1.55]} position={[4.0, -0.02, -1.9]} rotY={-0.35} />
        </Suspense>
      </StripErrorBoundary>
    </group>
  );
}

/** Animated kinetic tracer burst between Attacker and Defender (fades cleanly after shot!). */
function TargetingBeam({ penetrated }: { penetrated: boolean }) {
  const beamRef = useRef<THREE.Mesh>(null);
  const muzzleRef = useRef<THREE.Mesh>(null);
  const startedAtRef = useRef<number>(performance.now());

  useFrame(() => {
    const p = Math.min(1, (performance.now() - startedAtRef.current) / 680);
    if (beamRef.current) {
      const mat = beamRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, (1 - p) * (penetrated ? 0.92 : 0.65));
    }
    if (muzzleRef.current) {
      const s = Math.max(0.01, (1 - p * 1.6) * 1.25);
      muzzleRef.current.scale.setScalar(s);
      const mat = muzzleRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, 1 - p * 1.6);
    }
  });

  return (
    <group>
      <mesh ref={muzzleRef} position={[-1.35, 1.4, 0]}>
        <sphereGeometry args={[0.24, 12, 12]} />
        <meshBasicMaterial color="#fef08a" transparent opacity={0.95} fog={false} />
      </mesh>
      <mesh ref={beamRef} position={[0.1, 1.41, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[penetrated ? 0.048 : 0.028, penetrated ? 0.048 : 0.028, 2.9, 8]} />
        <meshBasicMaterial color={penetrated ? '#f97316' : '#fbbf24'} transparent opacity={0.85} fog={false} />
      </mesh>
    </group>
  );
}

export function DioramaPreview({
  attacker,
  defender,
  targetedSlot = null,
  attackerAnim = null,
  showLaser = false,
  laserPenetrated = false,
  impactFlash = false,
}: DioramaPreviewProps) {
  return (
    <div className="relative h-72 w-full overflow-hidden rounded-xl border border-zinc-800 bg-[#14161c] shadow-2xl">
      <div className="pointer-events-none absolute left-3 top-2.5 z-10 flex items-center gap-2">
        <span className="rounded bg-zinc-900/85 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-amber-400 border border-amber-500/30">
          3D Gritty Diorama Preview
        </span>
        <span className="text-[11px] text-zinc-300">Drag to orbit • Scroll to zoom</span>
      </div>

      <div className="pointer-events-none absolute bottom-2.5 left-3 z-10 rounded bg-zinc-900/80 px-2 py-0.5 text-[11px] text-zinc-200 border border-zinc-700/60">
        ATK: <strong className="text-amber-300">{attacker.callsign}</strong> ({attacker.stance.toUpperCase()})
      </div>
      <div className="pointer-events-none absolute bottom-2.5 right-3 z-10 rounded bg-zinc-900/80 px-2 py-0.5 text-[11px] text-zinc-200 border border-zinc-700/60">
        DEF: <strong className="text-sky-300">{defender.callsign}</strong> ({defender.stance.toUpperCase()})
      </div>

      <Canvas
        shadows
        camera={{ position: [0, 3.6, 5.6], fov: 38 }}
        dpr={[1, 2]}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.15 }}
      >
        <color attach="background" args={['#14161c']} />
        <fog attach="fog" args={['#181a21', 9.5, 20]} />

        <Environment resolution={128} frames={1} environmentIntensity={0.62}>
          <Lightformer intensity={2.6} color="#fff7e6" position={[-6, 6, 4]} scale={[8, 4, 1]} />
          <Lightformer intensity={1.5} color="#93c5fd" position={[6, 4, -6]} scale={[8, 4, 1]} />
          <Lightformer intensity={0.7} color="#a8a29e" position={[0, -4, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[12, 12, 1]} />
        </Environment>

        <hemisphereLight args={['#dce4f0', '#3f3a34', 0.72]} />
        <directionalLight
          position={[-6, 7.5, 4.5]}
          intensity={3.1}
          color="#fff3da"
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
        <directionalLight position={[5, 4, -6]} intensity={1.1} color="#93c5fd" />

        <LunarDioramaStrip />

        <MechMiniature
          mech={attacker}
          position={[-2.1, 0, 0]}
          rotationY={Math.PI / 2}
          actionTrigger={attackerAnim}
        />

        <MechMiniature
          mech={defender}
          position={[2.1, 0, 0]}
          rotationY={-Math.PI / 2}
          highlightedSlot={targetedSlot}
          impactFlash={impactFlash}
        />

        {showLaser && <TargetingBeam key={attackerAnim?.seq ?? 0} penetrated={laserPenetrated} />}

        <ContactShadows position={[0, 0.02, 0]} opacity={0.5} scale={12} blur={1.6} far={3} />
        <OrbitControls
          enablePan={false}
          minDistance={3.2}
          maxDistance={9.5}
          minPolarAngle={0.32}
          maxPolarAngle={Math.PI / 2.25}
          target={[0, 1.0, 0]}
        />
      </Canvas>
    </div>
  );
}
