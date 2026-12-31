import { StrictMode, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Canvas, useFrame } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer, OrbitControls, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import './index.css';

interface ClipInfo {
  name: string;
  label: string;
  duration: number;
}

const FRIENDLY_LABELS: Record<string, string> = {
  Idle: 'Idle',
  Walk: 'Walk (In-Place)',
  Shoot: 'Shoot (Rifle Aim & Recoil)',
  Melee: 'Melee (Cleaver Strike)',
  Death: 'Death (Shutdown Slump)',
  human_000040: 'Rodin: Idle',
  human_000089: 'Rodin: Walking',
  human_000093: 'Rodin: Offensive Idle',
  human_000108: 'Rodin: Shooting',
  human_000115: 'Rodin: Death',
};

const MODEL_PRESETS = [
  { id: 'rdl-command', label: '#1 RDL Command', url: './models/rdl-command.glb' },
  { id: 'rdl-vanguard', label: '#2 RDL Vanguard', url: './models/rdl-vanguard.glb' },
  { id: 'rdl-railstriker', label: '#3 RDL Railstriker', url: './models/rdl-railstriker.glb' },
  { id: 'drone-kyuno', label: '#4 RDL Hyena', url: './models/drone-kyuno.glb' },
  { id: 'un-scout', label: '#5 UN Gunner', url: './models/un-scout.glb' },
  { id: 'un-overwatch', label: '#6 UN Marksman', url: './models/un-overwatch.glb' },
  { id: 'un-assault', label: '#7 UN Breacher', url: './models/un-assault.glb' },
  { id: 'drone-raven', label: '#8 UN Raven', url: './models/drone-raven.glb' },
  { id: 'drone-tarantula', label: '#9 UN Tarantula', url: './models/drone-tarantula.glb' },
] as const;

function RiggedPreviewModel({
  url,
  activeClip,
  speed,
  paused,
  scrubFraction,
  onClipsLoaded,
}: {
  url: string;
  activeClip: string;
  speed: number;
  paused: boolean;
  scrubFraction: number | null;
  onClipsLoaded: (clips: ClipInfo[]) => void;
}) {
  const gltf = useGLTF(url);

  const { root, mixer, actions } = useMemo(() => {
    const cloned = cloneSkinned(gltf.scene);
    const box = new THREE.Box3().setFromObject(cloned);
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const scale = 2.4 / maxDim;
    cloned.scale.setScalar(scale);

    const scaled = new THREE.Box3().setFromObject(cloned);
    const center = scaled.getCenter(new THREE.Vector3());
    cloned.position.set(-center.x, -scaled.min.y, -center.z);

    cloned.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false;
    });

    const mx = new THREE.AnimationMixer(cloned);
    const map = new Map<string, THREE.AnimationAction>();
    for (const c of gltf.animations) {
      const act = mx.clipAction(c);
      act.setLoop(THREE.LoopRepeat, Infinity);
      map.set(c.name, act);
    }
    return { root: cloned, mixer: mx, actions: map };
  }, [gltf.scene, gltf.animations]);

  useEffect(() => {
    const list: ClipInfo[] = gltf.animations.map((c) => ({
      name: c.name,
      label: FRIENDLY_LABELS[c.name] ?? `${c.name} (${c.duration.toFixed(1)}s)`,
      duration: c.duration,
    }));
    onClipsLoaded(list);
  }, [gltf.animations, onClipsLoaded]);

  const currentActionRef = useRef<THREE.AnimationAction | null>(null);

  useEffect(() => {
    const next = actions.get(activeClip) ?? actions.values().next().value ?? null;
    if (!next) return;
    const prev = currentActionRef.current;
    if (prev && prev !== next) {
      next.reset().play();
      prev.crossFadeTo(next, 0.18, false);
    } else {
      next.reset().play();
    }
    currentActionRef.current = next;
  }, [activeClip, actions]);

  useFrame((_, dt) => {
    const cur = currentActionRef.current;
    if (!cur) return;
    if (scrubFraction !== null) {
      cur.time = scrubFraction * cur.getClip().duration;
      mixer.update(0);
      return;
    }
    if (!paused) {
      mixer.update(Math.min(dt, 0.1) * speed);
    }
  });

  return <primitive object={root} />;
}

function PreviewApp() {
  const [presetId, setPresetId] = useState<(typeof MODEL_PRESETS)[number]['id']>('rdl-command');
  const [clips, setClips] = useState<ClipInfo[]>([]);
  const [activeClip, setActiveClip] = useState<string>('Shoot');
  const [speed, setSpeed] = useState<number>(1.0);
  const [paused, setPaused] = useState<boolean>(false);
  const [scrub, setScrub] = useState<number | null>(null);

  const preset = MODEL_PRESETS.find((p) => p.id === presetId) ?? MODEL_PRESETS[0];

  const handleClipsLoaded = useMemo(
    () => (list: ClipInfo[]) => {
      setClips(list);
      if (list.length > 0) {
        setActiveClip((cur) => (list.some((c) => c.name === cur) ? cur : list[0].name));
      }
    },
    []
  );

  return (
    <div className="flex h-dvh w-full flex-col bg-zinc-950 text-zinc-100">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/90 px-4 py-2.5">
        <div>
          <h1 className="text-sm font-black uppercase tracking-wider text-amber-400">
            Ember: Obsidian Protocol — Full 9-Unit Animated Roster
          </h1>
          <p className="text-xs text-zinc-400">
            Left-drag: Orbit 360° • Right-drag: Pan • Scroll: Zoom • Compare rigid weapon & limb weights across every clip
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 p-1">
            {MODEL_PRESETS.map((p) => (
              <button
                key={p.id}
                onClick={() => {
                  setScrub(null);
                  setPaused(false);
                  setPresetId(p.id);
                }}
                className={`rounded-md px-2.5 py-1 text-xs font-bold transition ${
                  presetId === p.id
                    ? 'bg-amber-500/20 text-amber-200 border border-amber-500/50'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <a
            href="./"
            className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:border-amber-400"
          >
            ← Back to Game
          </a>
        </div>
      </header>

      <div className="relative flex-1 overflow-hidden">
        <Canvas
          shadows
          camera={{ position: [2.6, 2.0, 3.6], fov: 38 }}
          dpr={[1, 2]}
          gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.15 }}
        >
          <color attach="background" args={['#14161c']} />
          <Environment resolution={128} frames={1} environmentIntensity={0.68}>
            <Lightformer intensity={2.8} color="#fff7e6" position={[-6, 8, 5]} scale={[10, 6, 1]} />
            <Lightformer intensity={1.6} color="#93c5fd" position={[6, 5, -6]} scale={[10, 6, 1]} />
            <Lightformer intensity={0.7} color="#a8a29e" position={[0, -5, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[14, 14, 1]} />
          </Environment>

          <hemisphereLight args={['#dce4f0', '#3f3a34', 0.72]} />
          <directionalLight
            position={[-5, 8, 5]}
            intensity={3.1}
            color="#fff3da"
            castShadow
            shadow-mapSize={[1024, 1024]}
          />
          <directionalLight position={[5, 4, -5]} intensity={1.15} color="#93c5fd" />

          <mesh receiveShadow position={[0, -0.06, 0]}>
            <cylinderGeometry args={[1.55, 1.7, 0.12, 48]} />
            <meshStandardMaterial color="#27282e" roughness={0.85} metalness={0.3} />
          </mesh>
          <gridHelper args={[10, 10, '#3f3f46', '#27272a']} position={[0, -0.12, 0]} />

          <Suspense fallback={null}>
            <RiggedPreviewModel
              key={preset.url}
              url={preset.url}
              activeClip={activeClip}
              speed={speed}
              paused={paused}
              scrubFraction={scrub}
              onClipsLoaded={handleClipsLoaded}
            />
          </Suspense>

          <ContactShadows position={[0, 0.01, 0]} opacity={0.5} scale={6} blur={1.6} />
          <OrbitControls target={[0, 1.15, 0]} enableDamping />
        </Canvas>
      </div>

      <footer className="border-t border-zinc-800 bg-zinc-900/95 px-4 py-3">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {clips.map((c) => (
              <button
                key={c.name}
                onClick={() => {
                  setScrub(null);
                  setPaused(false);
                  setActiveClip(c.name);
                }}
                className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                  activeClip === c.name
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-zinc-700 bg-zinc-950 text-zinc-300 hover:border-zinc-500'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <button
              onClick={() => {
                setScrub(null);
                setPaused((p) => !p);
              }}
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 font-bold text-zinc-200 hover:border-amber-400"
            >
              {paused ? '▶ Play' : '⏸ Pause'}
            </button>

            <label className="flex items-center gap-1.5 text-zinc-400">
              <span>Speed {speed.toFixed(1)}×</span>
              <input
                type="range"
                min={0.2}
                max={2.0}
                step={0.1}
                value={speed}
                onChange={(e) => {
                  setScrub(null);
                  setSpeed(Number(e.target.value));
                }}
                className="w-24 accent-amber-500"
              />
            </label>

            <label className="flex items-center gap-1.5 text-zinc-400">
              <span>Scrub</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={scrub ?? 0}
                onChange={(e) => {
                  setPaused(true);
                  setScrub(Number(e.target.value));
                }}
                className="w-28 accent-sky-400"
              />
            </label>
          </div>
        </div>
      </footer>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PreviewApp />
  </StrictMode>
);
