import { useMemo, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer, OrbitControls } from '@react-three/drei';
import { CheckCircle2, Play, Plus, Save, Trash2, AlertTriangle } from 'lucide-react';
import { audio } from '../audio/audio';
import {
  ALL_PART_SLOTS,
  buildMechFromBlueprint,
  getMechPoints,
  getMechTotalDodge,
  getMechTotalElectronic,
  getPartsForFactionSlot,
  getPilotsForFaction,
  STARTER_CATALOG,
  STARTER_SQUADS,
} from '../engine/catalog';
import type { MechBlueprint, PartSlot, StarterSquad } from '../engine/types';
import { MechMiniature } from '../scene/MechMiniature';

export const CUSTOM_SQUADS_KEY = 'eop-squads';

export function loadSavedSquads(): StarterSquad[] {
  try {
    const raw = localStorage.getItem(CUSTOM_SQUADS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveSquadList(squads: StarterSquad[]): void {
  try {
    localStorage.setItem(CUSTOM_SQUADS_KEY, JSON.stringify(squads));
  } catch {
    // ignore
  }
}

interface SquadBuilderProps {
  onDeploySquad: (squad: StarterSquad) => void;
}

export function SquadBuilder({ onDeploySquad }: SquadBuilderProps) {
  const [savedSquads, setSavedSquads] = useState<StarterSquad[]>(() => loadSavedSquads());
  const [pointLimit, setPointLimit] = useState<600 | 900>(600);
  const [squad, setSquad] = useState<StarterSquad>(() =>
    JSON.parse(JSON.stringify(STARTER_SQUADS[0])) as StarterSquad
  );
  const [selectedMechIdx, setSelectedMechIdx] = useState(0);
  const [saveToast, setSaveToast] = useState<string | null>(null);

  const factionKey: 'RDL' | 'UN' = squad.faction === 'UN' ? 'UN' : 'RDL';
  const safeMechIdx = Math.min(selectedMechIdx, Math.max(0, squad.mechs.length - 1));
  const activeBp = squad.mechs[safeMechIdx];

  // Live points & rules validation (Rulebook 5.1)
  const validation = useMemo(() => {
    const errors: string[] = [];
    const pilotIds = new Set<string>();
    let total = 0;

    squad.mechs.forEach((bp, idx) => {
      if (pilotIds.has(bp.pilotId)) {
        errors.push(`Duplicate Pilot ID (${bp.pilotId}) on ${bp.callsign} — Rule 5.1 requires unique Pilots.`);
      }
      pilotIds.add(bp.pilotId);
      if (!bp.parts.torso || !bp.parts.chassis || (!bp.parts.leftArm && !bp.parts.rightArm)) {
        errors.push(`Mech #${idx + 1} (${bp.callsign}) requires Torso, Chassis, and at least 1 Arm (Rule 2.2.2).`);
      }
      try {
        const built = buildMechFromBlueprint(bp, squad.faction);
        total += getMechPoints(built);
      } catch {
        errors.push(`Invalid part/pilot reference on ${bp.callsign}.`);
      }
    });

    for (const d of squad.drones) total += d.points;
    if (total > pointLimit) {
      errors.push(`Total ${total} pts exceeds ${pointLimit}-pt Battle Scale limit.`);
    }
    if (squad.mechs.length === 0) {
      errors.push('Squad needs at least 1 Mech.');
    }

    return { total, errors, valid: errors.length === 0 };
  }, [squad, pointLimit]);

  const previewMech = useMemo(() => {
    if (!activeBp) return null;
    try {
      return buildMechFromBlueprint(activeBp, squad.faction);
    } catch {
      return null;
    }
  }, [activeBp, squad.faction]);

  const switchFaction = (nextFaction: 'RDL' | 'UN') => {
    void audio.playSfx('ui-click');
    const template = STARTER_SQUADS.find((s) => s.faction === nextFaction)!;
    setSquad(JSON.parse(JSON.stringify(template)));
    setSelectedMechIdx(0);
  };

  const updateActiveMech = (patch: Partial<MechBlueprint>) => {
    void audio.playSfx('stance');
    const nextMechs = squad.mechs.map((m, idx) => {
      if (idx !== safeMechIdx) return m;
      const updated = { ...m, ...patch };
      try {
        updated.points = getMechPoints(buildMechFromBlueprint(updated, squad.faction));
      } catch {
        // keep
      }
      return updated;
    });
    const totalPoints =
      nextMechs.reduce((a, m) => a + m.points, 0) + squad.drones.reduce((a, d) => a + d.points, 0);
    setSquad({ ...squad, mechs: nextMechs, totalPoints });
  };

  const handleSwapPart = (slot: PartSlot, partId: string) => {
    if (!activeBp) return;
    updateActiveMech({
      parts: {
        ...activeBp.parts,
        [slot]: partId || null,
      },
    });
  };

  const handleAddMech = () => {
    const usedPilots = new Set(squad.mechs.map((m) => m.pilotId));
    const freePilot = getPilotsForFaction(factionKey).find((p) => !usedPilots.has(p.id));
    if (!freePilot) return;
    const base = STARTER_SQUADS.find((s) => s.faction === factionKey)!.mechs[0];
    const newBp: MechBlueprint = {
      ...JSON.parse(JSON.stringify(base)),
      id: `${factionKey.toLowerCase()}_custom_${Date.now()}`,
      callsign: `${factionKey} Unit-${squad.mechs.length + 1}`,
      pilotId: freePilot.id,
    };
    newBp.points = getMechPoints(buildMechFromBlueprint(newBp, factionKey));
    const nextMechs = [...squad.mechs, newBp];
    setSquad({
      ...squad,
      mechs: nextMechs,
      totalPoints: nextMechs.reduce((a, m) => a + m.points, 0) + squad.drones.reduce((a, d) => a + d.points, 0),
    });
    setSelectedMechIdx(nextMechs.length - 1);
  };

  const handleRemoveMech = (idx: number) => {
    if (squad.mechs.length <= 1) return;
    const nextMechs = squad.mechs.filter((_, i) => i !== idx);
    setSquad({
      ...squad,
      mechs: nextMechs,
      totalPoints: nextMechs.reduce((a, m) => a + m.points, 0) + squad.drones.reduce((a, d) => a + d.points, 0),
    });
    setSelectedMechIdx(Math.max(0, idx - 1));
  };

  const handleAddDrone = (cardId: string) => {
    const card = STARTER_CATALOG[factionKey].drones.find((d) => d.id === cardId);
    if (!card) return;
    const nextDrones = [
      ...squad.drones,
      {
        id: `${factionKey.toLowerCase()}_dr_${Date.now()}`,
        cardId: card.id,
        callsign: `${card.name.split(' ')[0]}-${squad.drones.length + 1}`,
        points: card.score,
      },
    ];
    setSquad({
      ...squad,
      drones: nextDrones,
      totalPoints: squad.mechs.reduce((a, m) => a + m.points, 0) + nextDrones.reduce((a, d) => a + d.points, 0),
    });
  };

  const handleRemoveDrone = (idx: number) => {
    const nextDrones = squad.drones.filter((_, i) => i !== idx);
    setSquad({
      ...squad,
      drones: nextDrones,
      totalPoints: squad.mechs.reduce((a, m) => a + m.points, 0) + nextDrones.reduce((a, d) => a + d.points, 0),
    });
  };

  const handleSaveSquad = () => {
    const toSave: StarterSquad = {
      ...squad,
      id: squad.id.startsWith('custom_') ? squad.id : `custom_${Date.now()}`,
      totalPoints: validation.total,
    };
    const next = [...savedSquads.filter((s) => s.id !== toSave.id), toSave];
    setSavedSquads(next);
    setSquad(toSave);
    saveSquadList(next);
    setSaveToast(`Saved "${toSave.name}" (${toSave.totalPoints} pts)`);
    window.setTimeout(() => setSaveToast(null), 2600);
  };

  return (
    <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-4 p-4 lg:grid-cols-12 lg:p-6">
      {/* Left Rail: Squad Roster, Points Budget & Saved Rosters */}
      <div className="space-y-4 lg:col-span-4">
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black uppercase tracking-wider text-amber-300">
              Modular MAP Squad Builder
            </span>
            <div className="flex gap-1">
              {([600, 900] as const).map((lim) => (
                <button
                  key={lim}
                  onClick={() => setPointLimit(lim)}
                  className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                    pointLimit === lim
                      ? 'bg-amber-500 text-zinc-950'
                      : 'bg-zinc-950 text-zinc-400 border border-zinc-800'
                  }`}
                >
                  {lim} pts
                </button>
              ))}
            </div>
          </div>

          {/* Faction Toggle */}
          <div className="grid grid-cols-2 gap-1.5">
            {(['RDL', 'UN'] as const).map((f) => (
              <button
                key={f}
                onClick={() => switchFaction(f)}
                className={`min-h-[40px] rounded-lg border text-xs font-bold uppercase ${
                  factionKey === f
                    ? f === 'RDL'
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-sky-400 bg-sky-500/20 text-sky-200'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-400'
                }`}
              >
                {f} Core Catalog
              </button>
            ))}
          </div>

          {/* Squad Name & Points Bar */}
          <div>
            <label htmlFor="squad-name-input" className="mb-1 block text-[10px] font-bold uppercase text-zinc-400">
              Squad Name
            </label>
            <input
              id="squad-name-input"
              value={squad.name}
              onChange={(e) => setSquad({ ...squad, name: e.target.value })}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs font-semibold text-zinc-100 focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2.5">
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="text-zinc-400">Points Budget</span>
              <span className={`font-mono font-bold ${validation.total > pointLimit ? 'text-red-400' : 'text-emerald-400'}`}>
                {validation.total} / {pointLimit} pts
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className={`h-full transition-all ${validation.total > pointLimit ? 'bg-red-500' : 'bg-amber-500'}`}
                style={{ width: `${Math.min(100, (validation.total / pointLimit) * 100)}%` }}
              />
            </div>
          </div>

          {/* Validation Status */}
          {validation.errors.length > 0 ? (
            <div className="rounded-lg border border-red-500/50 bg-red-950/35 p-2.5 text-[11px] text-red-200 space-y-1">
              {validation.errors.map((err, i) => (
                <div key={i} className="flex items-start gap-1.5">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                  <span>{err}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-2.5 py-1.5 text-[11px] text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> Legal {pointLimit}-pt Squad (Rule 5.1)
            </div>
          )}

          {/* Mechs List */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase text-zinc-400">Mechs ({squad.mechs.length})</span>
              <button
                onClick={handleAddMech}
                className="flex items-center gap-1 rounded bg-zinc-800 px-2 py-0.5 text-[10px] font-bold text-amber-300 hover:bg-zinc-700"
              >
                <Plus className="h-3 w-3" /> Add Mech
              </button>
            </div>
            {squad.mechs.map((m, idx) => (
              <div
                key={m.id}
                onClick={() => setSelectedMechIdx(idx)}
                className={`flex cursor-pointer items-center justify-between rounded-lg border px-2.5 py-2 text-xs transition ${
                  idx === safeMechIdx
                    ? 'border-amber-400 bg-amber-500/15 text-amber-100'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600'
                }`}
              >
                <div>
                  <div className="font-bold">{m.callsign}</div>
                  <div className="text-[10px] text-zinc-400">Pilot {m.pilotId} • {m.points} pts</div>
                </div>
                {squad.mechs.length > 1 && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoveMech(idx);
                    }}
                    className="text-zinc-500 hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Drones List */}
          <div className="space-y-1.5 border-t border-zinc-800 pt-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase text-zinc-400">Drones ({squad.drones.length})</span>
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) handleAddDrone(e.target.value);
                }}
                className="rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-[10px] text-sky-300"
              >
                <option value="">+ Add Drone...</option>
                {STARTER_CATALOG[factionKey].drones
                  .filter((d) => d.score > 0)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.score} pts)
                    </option>
                  ))}
              </select>
            </div>
            {squad.drones.map((d, idx) => (
              <div
                key={d.id}
                className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-300"
              >
                <span>{d.callsign} ({d.points} pts)</span>
                <button onClick={() => handleRemoveDrone(idx)} className="text-zinc-500 hover:text-red-400">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* Save & Deploy Actions */}
          <div className="flex gap-2 pt-1">
            <button
              onClick={handleSaveSquad}
              className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 text-xs font-bold text-zinc-100 hover:border-amber-400"
            >
              <Save className="h-3.5 w-3.5" /> Save
            </button>
            <button
              disabled={!validation.valid}
              onClick={() => onDeploySquad({ ...squad, totalPoints: validation.total })}
              className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-600 to-red-600 px-4 text-xs font-bold uppercase tracking-wider text-white hover:from-amber-500 hover:to-red-500 disabled:opacity-40"
            >
              <Play className="h-3.5 w-3.5" /> Deploy to 3D Tabletop
            </button>
          </div>
          {saveToast && <div className="text-center text-[11px] font-semibold text-emerald-300">{saveToast}</div>}
        </div>

        {/* Saved Custom Squads */}
        {savedSquads.length > 0 && (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-3 space-y-1.5">
            <span className="text-[10px] font-bold uppercase text-zinc-400">Saved Custom Squads</span>
            {savedSquads.map((sq) => (
              <div key={sq.id} className="flex items-center justify-between rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs">
                <button
                  onClick={() => {
                    setSquad(JSON.parse(JSON.stringify(sq)));
                    setSelectedMechIdx(0);
                  }}
                  className="text-left font-semibold text-zinc-200 hover:text-amber-300"
                >
                  [{sq.faction}] {sq.name} ({sq.totalPoints} pts)
                </button>
                <button
                  onClick={() => {
                    const next = savedSquads.filter((x) => x.id !== sq.id);
                    setSavedSquads(next);
                    saveSquadList(next);
                  }}
                  className="text-zinc-500 hover:text-red-400"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Center + Right: Live 3D Miniature Turntable + 5-Part Loadout Customizer */}
      <div className="space-y-4 lg:col-span-8">
        {/* Live 3D Rotating Diorama Mech Bay */}
        <div className="relative h-80 w-full overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 shadow-2xl">
          <div className="pointer-events-none absolute left-3 top-2.5 z-10 flex items-center gap-2">
            <span className="rounded border border-amber-500/40 bg-zinc-900/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-amber-300">
              Modular Assembly Bay • Live 3D Preview
            </span>
          </div>
          {previewMech && (
            <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex flex-wrap gap-2 text-[11px]">
              <span className="rounded border border-zinc-700 bg-zinc-900/85 px-2 py-0.5 font-bold text-zinc-100">
                {previewMech.callsign} ({getMechPoints(previewMech)} pts)
              </span>
              <span className="rounded border border-sky-500/40 bg-sky-950/60 px-2 py-0.5 text-sky-200">
                Dodge {getMechTotalDodge(previewMech)}B
              </span>
              <span className="rounded border border-amber-500/40 bg-amber-950/60 px-2 py-0.5 text-amber-200">
                EV {getMechTotalElectronic(previewMech)}Y
              </span>
            </div>
          )}

          <Canvas shadows camera={{ position: [2.7, 2.35, 4.1], fov: 36 }} dpr={[1, 2]}>
            <color attach="background" args={['#14161c']} />
            <Environment resolution={128} frames={1} environmentIntensity={0.65}>
              <Lightformer intensity={2.8} color="#fff7e6" position={[-5, 6, 4]} scale={[6, 4, 1]} />
              <Lightformer intensity={1.6} color="#93c5fd" position={[5, 4, -5]} scale={[6, 4, 1]} />
            </Environment>
            <hemisphereLight args={['#dce4f0', '#3f3a34', 0.72]} />
            <directionalLight position={[-4, 7, 4]} intensity={3.1} color="#fff3da" castShadow />
            <directionalLight position={[4, 3, -5]} intensity={1.2} color="#93c5fd" />
            <mesh receiveShadow position={[0, -0.06, 0]}>
              <cylinderGeometry args={[1.65, 1.8, 0.12, 32]} />
              <meshStandardMaterial color="#27282e" roughness={0.85} metalness={0.35} />
            </mesh>
            {previewMech && <MechMiniature mech={previewMech} position={[0, 0, 0]} />}
            <ContactShadows position={[0, 0.01, 0]} opacity={0.5} scale={6} blur={1.8} />
            <OrbitControls autoRotate autoRotateSpeed={1.2} enablePan={false} target={[0, 1.15, 0]} />
          </Canvas>
        </div>

        {/* Selected Mech Part & Pilot Customizer */}
        {activeBp && (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="mech-callsign" className="mb-1 block text-[10px] font-bold uppercase text-zinc-400">
                  Mech Callsign
                </label>
                <input
                  id="mech-callsign"
                  value={activeBp.callsign}
                  onChange={(e) => updateActiveMech({ callsign: e.target.value })}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs font-semibold text-zinc-100"
                />
              </div>
              <div>
                <label htmlFor="mech-pilot" className="mb-1 block text-[10px] font-bold uppercase text-zinc-400">
                  Assigned Pilot
                </label>
                <select
                  id="mech-pilot"
                  value={activeBp.pilotId}
                  onChange={(e) => updateActiveMech({ pilotId: e.target.value })}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100"
                >
                  {getPilotsForFaction(factionKey).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.score} pts • LV {p.linkMax} • Fire:{p.initiative.firing} Melee:{p.initiative.melee})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {ALL_PART_SLOTS.map((slot) => {
                const options = getPartsForFactionSlot(factionKey, slot);
                const curId = activeBp.parts[slot] ?? '';
                const curCard = options.find((o) => o.id === curId);
                return (
                  <div key={slot} className="rounded-lg border border-zinc-800 bg-zinc-950/75 p-2.5">
                    <div className="mb-1 flex items-center justify-between text-[10px] font-bold uppercase">
                      <span className="text-amber-300">{slot}</span>
                      {curCard && (
                        <span className="font-mono text-zinc-400">
                          A{curCard.armor} / S{curCard.structure} / D{curCard.dodge} / E{curCard.electronic}
                          {curCard.parry > 0 ? ` / P${curCard.parry}` : ''}
                        </span>
                      )}
                    </div>
                    <select
                      value={curId}
                      onChange={(e) => handleSwapPart(slot, e.target.value)}
                      className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-zinc-100"
                    >
                      {slot === 'backpack' && <option value="">— None (0 pts) —</option>}
                      {options.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name} ({o.score} pts)
                        </option>
                      ))}
                    </select>
                    {curCard && curCard.actions.length > 0 && (
                      <div className="mt-1.5 space-y-0.5 text-[10px] text-zinc-400">
                        {curCard.actions.map((a) => (
                          <div key={a.id} className="truncate">
                            <strong className="text-zinc-200">{a.name}</strong> ({a.type}, R{a.range === 0 ? '--' : a.range}
                            {a.yellowDice || a.redDice ? `, ${a.yellowDice}Y/${a.redDice}R` : ''})
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
