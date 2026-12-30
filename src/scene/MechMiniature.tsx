import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { CombatantMech, PartSlot, Stance } from '../engine/types';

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

/** Classifies a part name into a recognizable visual silhouette archetype for procedural kitbashing. */
function classifyArmVisual(name: string): 'shield_melee' | 'bulwark' | 'railgun' | 'sniper' | 'hmg' | 'launcher' | 'pistol_blade' | 'rifle' {
  const n = name.toLowerCase();
  if (n.includes('bulwark')) return 'bulwark';
  if (n.includes('railgun')) return 'railgun';
  if (n.includes('sniper')) return 'sniper';
  if (n.includes('hmg') || n.includes('smg')) return 'hmg';
  if (n.includes('launcher') || n.includes('grenade')) return 'launcher';
  if (n.includes('shield') || n.includes('pile bunker') || n.includes('cleaver')) return 'shield_melee';
  if (n.includes('pistol') || n.includes('vibroblade')) return 'pistol_blade';
  return 'rifle';
}

function classifyBackpackVisual(name: string): 'missiles' | 'cooler' | 'ams' | 'repair' | 'mines' {
  const n = name.toLowerCase();
  if (n.includes('missile')) return 'missiles';
  if (n.includes('cooler') || n.includes('charger')) return 'cooler';
  if (n.includes('ams') || n.includes('active defense')) return 'ams';
  if (n.includes('mine')) return 'mines';
  return 'repair';
}

export function MechMiniature({
  mech,
  position = [0, 0, 0],
  rotationY = 0,
  highlightedSlot = null,
  impactFlash = false,
}: MechMiniatureProps) {
  const groupRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const isRdl = mech.faction === 'RDL';
  const isShutdown = mech.stance === 'shutdown';

  const palette = useMemo(() => {
    if (isRdl) {
      return {
        primary: '#b88b2d', // Weathered industrial ochre
        secondary: '#4a4e47', // Olive gunmetal
        dark: '#262825', // Charred chassis frame
        accent: '#d97706', // Hazard amber
        visor: '#fbbf24', // Warm industrial optic
      };
    }
    return {
      primary: '#cbd5e1', // Matte tactical white-grey
      secondary: '#1e3a5f', // Tactical UN navy
      dark: '#1f2937', // Slate endo-frame
      accent: '#38bdf8', // High-tech cyan accent
      visor: '#22d3ee', // Glowing cyan visor
    };
  }, [isRdl]);

  const stanceColor = STANCE_COLORS[mech.stance];

  useFrame((state) => {
    if (ringRef.current) {
      const t = state.clock.elapsedTime;
      const mat = ringRef.current.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = isShutdown ? 0.15 : 1.1 + Math.sin(t * 3.2) * 0.3;
    }
  });

  const getPartMaterialProps = (slot: PartSlot, baseColor: string, metalness = 0.45, roughness = 0.62) => {
    const st = mech.parts[slot];
    const isHighlighted = highlightedSlot === slot;
    if (impactFlash && isHighlighted) {
      return { color: '#fef08a', emissive: '#f97316', emissiveIntensity: 1.8, metalness: 0.3, roughness: 0.4 };
    }
    if (st?.damaged) {
      return { color: '#7c2d12', emissive: '#ea580c', emissiveIntensity: 0.45, metalness: 0.5, roughness: 0.78 };
    }
    if (isHighlighted) {
      return { color: baseColor, emissive: '#f59e0b', emissiveIntensity: 0.35, metalness, roughness };
    }
    return { color: baseColor, emissive: '#000000', emissiveIntensity: 0, metalness, roughness };
  };

  const torso = mech.parts.torso;
  const chassis = mech.parts.chassis;
  const leftArm = mech.parts.leftArm;
  const rightArm = mech.parts.rightArm;
  const backpack = mech.parts.backpack;

  const isHeavyChassis = chassis?.card.name.toLowerCase().includes('armored');
  const leftKind = leftArm ? classifyArmVisual(leftArm.card.name) : 'rifle';
  const rightKind = rightArm ? classifyArmVisual(rightArm.card.name) : 'rifle';
  const backKind = backpack ? classifyBackpackVisual(backpack.card.name) : 'repair';

  const renderArmAssembly = (side: 'left' | 'right', slot: PartSlot, kind: ReturnType<typeof classifyArmVisual>) => {
    const st = mech.parts[slot];
    const sign = side === 'left' ? 1 : -1;
    const xOffset = sign * (isRdl ? 0.58 : 0.5);

    if (!st || st.destroyed) {
      // Charred destroyed shoulder socket!
      return (
        <group position={[xOffset * 0.85, 1.38, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.11, 0.13, 0.16, 8]} />
            <meshStandardMaterial color="#18181b" roughness={0.9} metalness={0.6} />
          </mesh>
        </group>
      );
    }

    const armorMat = getPartMaterialProps(slot, palette.primary, 0.48, 0.58);
    const frameMat = getPartMaterialProps(slot, palette.dark, 0.65, 0.45);
    const secMat = getPartMaterialProps(slot, palette.secondary, 0.5, 0.55);

    return (
      <group position={[xOffset, 1.38, 0]}>
        {/* Shoulder Pauldron */}
        <mesh castShadow receiveShadow position={[sign * 0.04, 0.1, 0]} rotation={[0, 0, sign * (isRdl ? 0.05 : -0.18)]}>
          <boxGeometry args={isRdl ? [0.34, 0.28, 0.38] : [0.28, 0.24, 0.36]} />
          <meshStandardMaterial {...armorMat} />
        </mesh>

        {/* Upper + Lower Arm */}
        <mesh castShadow position={[sign * 0.04, -0.16, 0.04]}>
          <boxGeometry args={[0.18, 0.34, 0.2]} />
          <meshStandardMaterial {...frameMat} />
        </mesh>
        <mesh castShadow position={[sign * 0.05, -0.34, 0.22]} rotation={[Math.PI / 2.2, 0, 0]}>
          <boxGeometry args={[0.18, 0.38, 0.18]} />
          <meshStandardMaterial {...secMat} />
        </mesh>

        {/* Weapon / Shield Attachment */}
        {kind === 'bulwark' && (
          <group position={[sign * 0.24, -0.15, 0.26]}>
            <mesh castShadow receiveShadow>
              <boxGeometry args={[0.12, 1.05, 0.66]} />
              <meshStandardMaterial {...armorMat} />
            </mesh>
            <mesh position={[sign * 0.07, 0.15, 0]}>
              <boxGeometry args={[0.03, 0.14, 0.58]} />
              <meshStandardMaterial color={palette.dark} roughness={0.7} />
            </mesh>
          </group>
        )}

        {kind === 'shield_melee' && (
          <group position={[sign * 0.2, -0.18, 0.25]}>
            <mesh castShadow receiveShadow>
              <boxGeometry args={[0.09, 0.78, 0.46]} />
              <meshStandardMaterial {...armorMat} />
            </mesh>
            {/* Cleaver / Pile Bunker blade */}
            <mesh castShadow position={[0, -0.22, 0.42]} rotation={[Math.PI / 2, 0, 0]}>
              <boxGeometry args={[0.05, 0.58, 0.16]} />
              <meshStandardMaterial color="#e4e4e7" metalness={0.85} roughness={0.25} />
            </mesh>
          </group>
        )}

        {kind === 'railgun' && (
          <group position={[sign * 0.06, 0.18, 0.48]}>
            <mesh castShadow>
              <boxGeometry args={[0.16, 0.18, 1.25]} />
              <meshStandardMaterial {...secMat} />
            </mesh>
            <mesh position={[0, 0, 0.66]}>
              <boxGeometry args={[0.06, 0.08, 0.35]} />
              <meshStandardMaterial color="#f59e0b" emissive="#f59e0b" emissiveIntensity={0.6} />
            </mesh>
          </group>
        )}

        {kind === 'sniper' && (
          <group position={[sign * 0.04, -0.28, 0.62]}>
            <mesh castShadow>
              <boxGeometry args={[0.1, 0.14, 1.15]} />
              <meshStandardMaterial {...frameMat} />
            </mesh>
            <mesh position={[0, 0.1, -0.1]}>
              <cylinderGeometry args={[0.04, 0.04, 0.32, 8]} />
              <meshStandardMaterial color={palette.accent} emissive={palette.accent} emissiveIntensity={0.8} />
            </mesh>
          </group>
        )}

        {kind === 'hmg' && (
          <group position={[sign * 0.05, -0.32, 0.55]}>
            <mesh castShadow>
              <boxGeometry args={[0.2, 0.22, 0.56]} />
              <meshStandardMaterial {...frameMat} />
            </mesh>
            {/* Rotary barrels */}
            {[-0.04, 0.04].map((ox, i) => (
              <mesh key={i} castShadow position={[ox, 0, 0.44]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.032, 0.032, 0.52, 8]} />
                <meshStandardMaterial color="#52525b" metalness={0.8} roughness={0.35} />
              </mesh>
            ))}
          </group>
        )}

        {kind === 'launcher' && (
          <group position={[sign * 0.12, -0.05, 0.26]}>
            <mesh castShadow>
              <boxGeometry args={[0.28, 0.32, 0.44]} />
              <meshStandardMaterial {...secMat} />
            </mesh>
            <mesh position={[0, 0, 0.23]}>
              <boxGeometry args={[0.2, 0.22, 0.04]} />
              <meshStandardMaterial color="#991b1b" emissive="#dc2626" emissiveIntensity={0.35} />
            </mesh>
          </group>
        )}

        {kind === 'pistol_blade' && (
          <group position={[sign * 0.05, -0.32, 0.44]}>
            <mesh castShadow>
              <boxGeometry args={[0.1, 0.16, 0.42]} />
              <meshStandardMaterial {...frameMat} />
            </mesh>
            <mesh castShadow position={[sign * 0.09, -0.05, 0.15]} rotation={[Math.PI / 2.4, 0, 0]}>
              <boxGeometry args={[0.035, 0.46, 0.09]} />
              <meshStandardMaterial color="#bae6fd" emissive="#38bdf8" emissiveIntensity={0.5} metalness={0.8} roughness={0.2} />
            </mesh>
          </group>
        )}

        {kind === 'rifle' && (
          <group position={[sign * 0.04, -0.32, 0.52]}>
            <mesh castShadow>
              <boxGeometry args={[0.12, 0.16, 0.78]} />
              <meshStandardMaterial {...frameMat} />
            </mesh>
            <mesh position={[0, -0.1, -0.05]}>
              <boxGeometry args={[0.07, 0.16, 0.12]} />
              <meshStandardMaterial {...secMat} />
            </mesh>
          </group>
        )}
      </group>
    );
  };

  return (
    <group ref={groupRef} position={position} rotation={[0, rotationY, 0]}>
      {/* Scenic Miniature Base (75mm scale disk) */}
      <mesh receiveShadow castShadow position={[0, 0.06, 0]}>
        <cylinderGeometry args={[0.92, 0.98, 0.12, 32]} />
        <meshStandardMaterial color="#1f2023" roughness={0.85} metalness={0.25} />
      </mesh>
      <mesh receiveShadow position={[0, 0.125, 0]}>
        <cylinderGeometry args={[0.84, 0.86, 0.02, 24]} />
        <meshStandardMaterial color="#32312f" roughness={0.95} metalness={0.05} />
      </mesh>

      {/* Grounded Stance LED Base Arc (Front 200° arc) */}
      <mesh ref={ringRef} position={[0, 0.065, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.96, 0.028, 10, 40, Math.PI * 1.45]} />
        <meshStandardMaterial
          color={stanceColor}
          emissive={stanceColor}
          emissiveIntensity={1.2}
          roughness={0.2}
        />
      </mesh>

      {/* Forward Facing Chevron Indicator on Base */}
      <mesh position={[0, 0.135, 0.82]} rotation={[-Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.11, 0.16, 3]} />
        <meshStandardMaterial
          color={stanceColor}
          emissive={stanceColor}
          emissiveIntensity={isShutdown ? 0.1 : 1.0}
        />
      </mesh>

      {/* === CHASSIS / LEGS === */}
      {chassis && !chassis.destroyed ? (
        <group position={[0, 0.14, 0]}>
          {/* Pelvis */}
          <mesh castShadow receiveShadow position={[0, 0.82, 0]}>
            <boxGeometry args={isHeavyChassis ? [0.62, 0.24, 0.44] : [0.52, 0.2, 0.36]} />
            <meshStandardMaterial {...getPartMaterialProps('chassis', palette.secondary)} />
          </mesh>
          {/* Left & Right Legs */}
          {[-0.24, 0.24].map((lx, idx) => (
            <group key={idx} position={[lx, 0, 0]}>
              {/* Thigh */}
              <mesh castShadow receiveShadow position={[0, 0.6, 0.03]} rotation={[-0.12, 0, 0]}>
                <boxGeometry args={isHeavyChassis ? [0.24, 0.4, 0.26] : [0.19, 0.4, 0.21]} />
                <meshStandardMaterial {...getPartMaterialProps('chassis', palette.primary)} />
              </mesh>
              {/* Knee guard */}
              <mesh castShadow position={[0, 0.42, 0.14]}>
                <boxGeometry args={[0.17, 0.16, 0.12]} />
                <meshStandardMaterial {...getPartMaterialProps('chassis', palette.secondary)} />
              </mesh>
              {/* Shin */}
              <mesh castShadow receiveShadow position={[0, 0.24, -0.02]} rotation={[0.08, 0, 0]}>
                <boxGeometry args={isHeavyChassis ? [0.26, 0.42, 0.28] : [0.2, 0.42, 0.22]} />
                <meshStandardMaterial {...getPartMaterialProps('chassis', palette.primary)} />
              </mesh>
              {/* Foot */}
              <mesh castShadow receiveShadow position={[0, 0.06, 0.08]}>
                <boxGeometry args={isHeavyChassis ? [0.28, 0.12, 0.42] : [0.22, 0.1, 0.38]} />
                <meshStandardMaterial {...getPartMaterialProps('chassis', palette.dark, 0.65, 0.5)} />
              </mesh>
            </group>
          ))}
        </group>
      ) : (
        /* Destroyed Chassis Stump */
        <mesh castShadow position={[0, 0.5, 0]}>
          <cylinderGeometry args={[0.22, 0.35, 0.72, 8]} />
          <meshStandardMaterial color="#1c1917" roughness={0.95} />
        </mesh>
      )}

      {/* === TORSO / CORE === */}
      {torso && !torso.destroyed && (
        <group position={[0, 1.32, 0]}>
          {/* Main Armored Chest */}
          <mesh castShadow receiveShadow>
            <boxGeometry args={isRdl ? [0.76, 0.64, 0.56] : [0.64, 0.58, 0.48]} />
            <meshStandardMaterial {...getPartMaterialProps('torso', palette.primary)} />
          </mesh>
          {/* Chest Sloped Armor Plate */}
          <mesh castShadow position={[0, 0.04, 0.27]} rotation={[-0.2, 0, 0]}>
            <boxGeometry args={isRdl ? [0.56, 0.42, 0.12] : [0.48, 0.38, 0.14]} />
            <meshStandardMaterial {...getPartMaterialProps('torso', palette.secondary)} />
          </mesh>
          {/* Sensor Head / Visor */}
          <group position={[0, 0.44, 0.06]}>
            <mesh castShadow>
              <boxGeometry args={isRdl ? [0.32, 0.22, 0.3] : [0.26, 0.22, 0.32]} />
              <meshStandardMaterial {...getPartMaterialProps('torso', palette.primary)} />
            </mesh>
            <mesh position={[0, 0.01, 0.155]}>
              <boxGeometry args={[0.2, 0.07, 0.03]} />
              <meshStandardMaterial
                color={isShutdown ? '#27272a' : palette.visor}
                emissive={isShutdown ? '#000000' : palette.visor}
                emissiveIntensity={isShutdown ? 0 : 1.6}
              />
            </mesh>
            {/* UN V-Fin / Antenna */}
            {!isRdl && (
              <mesh position={[0.14, 0.16, -0.05]} rotation={[0, 0, -0.25]}>
                <boxGeometry args={[0.025, 0.26, 0.025]} />
                <meshStandardMaterial color={palette.secondary} />
              </mesh>
            )}
          </group>
        </group>
      )}

      {/* === BACKPACK === */}
      {backpack && !backpack.destroyed && (
        <group position={[0, 1.4, -0.4]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.52, 0.5, 0.28]} />
            <meshStandardMaterial {...getPartMaterialProps('backpack', palette.secondary)} />
          </mesh>
          {backKind === 'missiles' && (
            <group position={[0, 0.38, 0.04]}>
              <mesh castShadow>
                <boxGeometry args={[0.56, 0.28, 0.3]} />
                <meshStandardMaterial {...getPartMaterialProps('backpack', palette.primary)} />
              </mesh>
              {[-0.16, 0, 0.16].map((mx, i) => (
                <mesh key={i} position={[mx, 0, 0.16]}>
                  <boxGeometry args={[0.09, 0.16, 0.03]} />
                  <meshStandardMaterial color="#b91c1c" emissive="#dc2626" emissiveIntensity={0.4} />
                </mesh>
              ))}
            </group>
          )}
          {backKind === 'cooler' && (
            <group>
              {[-0.18, 0.18].map((cx, i) => (
                <mesh key={i} castShadow position={[cx, 0.1, -0.18]}>
                  <cylinderGeometry args={[0.09, 0.11, 0.52, 10]} />
                  <meshStandardMaterial color={palette.accent} emissive={palette.accent} emissiveIntensity={0.3} metalness={0.7} roughness={0.3} />
                </mesh>
              ))}
            </group>
          )}
          {backKind === 'ams' && (
            <group position={[0.18, 0.38, 0]}>
              <mesh castShadow>
                <cylinderGeometry args={[0.1, 0.12, 0.22, 10]} />
                <meshStandardMaterial {...getPartMaterialProps('backpack', palette.dark)} />
              </mesh>
              <mesh position={[0, 0.1, 0.18]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.035, 0.035, 0.32, 8]} />
                <meshStandardMaterial color="#9ca3af" metalness={0.85} roughness={0.25} />
              </mesh>
            </group>
          )}
          {backKind === 'mines' && (
            <mesh castShadow position={[0, -0.18, -0.14]}>
              <boxGeometry args={[0.42, 0.22, 0.22]} />
              <meshStandardMaterial {...getPartMaterialProps('backpack', palette.dark)} />
            </mesh>
          )}
        </group>
      )}

      {/* === ARMS === */}
      {renderArmAssembly('left', 'leftArm', leftKind)}
      {renderArmAssembly('right', 'rightArm', rightKind)}
    </group>
  );
}
