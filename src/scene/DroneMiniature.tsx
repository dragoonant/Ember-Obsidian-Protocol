import type { BoardUnit } from '../engine/game';
import { facingToRadians } from '../engine/grid';

interface DroneMiniatureProps {
  unit: BoardUnit;
  position: [number, number, number];
  isSelected?: boolean;
}

/**
 * Procedural gritty tabletop miniature for RDL (Hyena tracked/armored) & UN (Raven flying / Tarantula) drones.
 * KB Rule 25: Carries ZERO pointer handlers so clicks always pass through to ground tiles.
 */
export function DroneMiniature({ unit, position, isSelected = false }: DroneMiniatureProps) {
  const isRdl = unit.faction === 'RDL';
  const isFlying = unit.isFlying;
  const rotY = facingToRadians(unit.facing);
  const stanceColor =
    unit.drone?.stance === 'offensive'
      ? '#ef4444'
      : unit.drone?.stance === 'defensive'
        ? '#f59e0b'
        : '#38bdf8';

  return (
    <group position={position} rotation={[0, rotY, 0]}>
      {/* Base */}
      <mesh receiveShadow castShadow position={[0, 0.04, 0]}>
        <cylinderGeometry args={[0.56, 0.62, 0.08, 24]} />
        <meshStandardMaterial
          color={isFlying ? '#94a3b8' : '#1f2023'}
          transparent={isFlying}
          opacity={isFlying ? 0.35 : 1}
          roughness={isFlying ? 0.15 : 0.88}
        />
      </mesh>

      {/* Stance LED Ring */}
      <mesh position={[0, 0.05, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.6, 0.025, 8, 32]} />
        <meshStandardMaterial
          color={isSelected ? '#fef08a' : stanceColor}
          emissive={isSelected ? '#f59e0b' : stanceColor}
          emissiveIntensity={isSelected ? 1.8 : 1.0}
        />
      </mesh>

      {isFlying ? (
        /* UN Raven Flying Drone on Clear Acrylic Flight Stand */
        <group>
          <mesh position={[0, 0.52, 0]}>
            <cylinderGeometry args={[0.035, 0.045, 0.96, 8]} />
            <meshStandardMaterial color="#e2e8f0" transparent opacity={0.38} roughness={0.1} metalness={0.1} />
          </mesh>
          <group position={[0, 1.05, 0]}>
            {/* Sleek oval hull */}
            <mesh castShadow>
              <cylinderGeometry args={[0.36, 0.28, 0.2, 12]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.5} metalness={0.45} />
            </mesh>
            {/* Navy sensor dome */}
            <mesh castShadow position={[0, 0.12, 0.04]}>
              <boxGeometry args={[0.26, 0.14, 0.34]} />
              <meshStandardMaterial color="#1e3a5f" roughness={0.45} metalness={0.55} />
            </mesh>
            {/* Cyan optic eye */}
            <mesh position={[0, 0.04, 0.24]}>
              <boxGeometry args={[0.14, 0.05, 0.04]} />
              <meshStandardMaterial color="#22d3ee" emissive="#22d3ee" emissiveIntensity={1.6} />
            </mesh>
            {/* Twin stabilizer fins */}
            {[-0.24, 0.24].map((x, idx) => (
              <mesh key={idx} castShadow position={[x, 0.14, -0.16]} rotation={[0.25, 0, idx === 0 ? 0.2 : -0.2]}>
                <boxGeometry args={[0.03, 0.26, 0.14]} />
                <meshStandardMaterial color="#1e3a5f" roughness={0.5} />
              </mesh>
            ))}
          </group>
        </group>
      ) : isRdl ? (
        /* RDL Hyena Armored Ground UGV */
        <group position={[0, 0.22, 0]}>
          {/* Tracks */}
          {[-0.28, 0.28].map((x, idx) => (
            <mesh key={idx} castShadow receiveShadow position={[x, -0.06, 0]}>
              <boxGeometry args={[0.16, 0.22, 0.72]} />
              <meshStandardMaterial color="#27272a" roughness={0.85} metalness={0.4} />
            </mesh>
          ))}
          {/* Ochre Armored Hull */}
          <mesh castShadow receiveShadow position={[0, 0.06, 0]}>
            <boxGeometry args={[0.46, 0.26, 0.62]} />
            <meshStandardMaterial
              color={unit.droneDamaged ? '#7c2d12' : '#b88b2d'}
              roughness={0.62}
              metalness={0.45}
            />
          </mesh>
          {/* Turret / MG or Radar */}
          <mesh castShadow position={[0, 0.26, -0.04]}>
            <boxGeometry args={[0.28, 0.16, 0.32]} />
            <meshStandardMaterial color="#4a4e47" roughness={0.55} metalness={0.5} />
          </mesh>
          <mesh castShadow position={[0, 0.26, 0.32]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.04, 0.04, 0.42, 8]} />
            <meshStandardMaterial color="#52525b" metalness={0.8} roughness={0.3} />
          </mesh>
        </group>
      ) : (
        /* UN Tarantula Ground Hex-Walker Drone */
        <group position={[0, 0.26, 0]}>
          <mesh castShadow receiveShadow>
            <cylinderGeometry args={[0.3, 0.36, 0.22, 6]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.52} metalness={0.42} />
          </mesh>
          <mesh castShadow position={[0, 0.16, 0]}>
            <boxGeometry args={[0.26, 0.14, 0.34]} />
            <meshStandardMaterial color="#1e3a5f" roughness={0.45} metalness={0.55} />
          </mesh>
          <mesh position={[0, 0.16, 0.24]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.035, 0.035, 0.32, 8]} />
            <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={0.7} />
          </mesh>
        </group>
      )}
    </group>
  );
}
