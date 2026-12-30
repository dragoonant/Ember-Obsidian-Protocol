import { useEffect, useMemo, useState } from 'react';
import {
  Bot,
  Check,
  Compass,
  Crosshair,
  Eye,
  Flag,
  Layers,
  Play,
  Radio,
  Rocket,
  RotateCcw,
  ScrollText,
  Shield,
  Sliders,
  Swords,
  Undo2,
  X,
} from 'lucide-react';
import { chooseAiAction, choosePlanningTimings } from '../ai/decider';
import { audio } from '../audio/audio';
import {
  ALL_PART_SLOTS,
  getMechAttackActions,
  getMechTotalDodge,
  getMechTotalElectronic,
  STARTER_SQUADS,
} from '../engine/catalog';
import {
  canMechPerformActionNow,
  clearSavedMatch,
  createMatchFromSquads,
  createStarterMatch,
  dispatchGameAction,
  getAiSide,
  getLegalAttackTargets,
  getMechManeuverRange,
  getMechMoveActions,
  getMechProjectileActions,
  loadMatchEnvelope,
  saveMatchEnvelope,
  TIMING_ORDER,
  toUnitRefs,
  type AiDifficulty,
  type BoardUnit,
  type GameAction,
  type GameMode,
  type GameState,
  type Side,
} from '../engine/game';
import { computeReachableMoves, gridKey, manhattanRange, type Facing, type GridPos } from '../engine/grid';
import type { ActionCard, PartSlot, ProjectileCard, Stance, StarterSquad } from '../engine/types';
import { TabletopBoard } from '../scene/TabletopBoard';
import { ActionAnnouncementOverlay } from './ActionAnnouncementOverlay';
import { DiceTray } from './DiceTray';

const PHASES_DISPLAY = ['command', 'planning', 'action', 'automatic', 'delay', 'end'] as const;

function pilotPortraitFor(pilotName?: string): string | null {
  if (!pilotName) return null;
  const n = pilotName.toLowerCase();
  if (n.includes('misty')) return './art/pilot-misty.webp';
  if (n.includes('spike')) return './art/pilot-spike.webp';
  if (n.includes('quartz')) return './art/pilot-quartz.webp';
  if (n.includes('panzer')) return './art/pilot-panzer.webp';
  return null;
}

interface TabletopViewProps {
  externalState?: GameState;
  onExternalStateChange?: (next: GameState) => void;
  disableAutosave?: boolean;
  initialMode?: GameMode;
  forceFreshLaunch?: number;
  customDeployedSquad?: StarterSquad | null;
  onConsumedCustomSquad?: () => void;
  onAudioEvent?: (entry: GameState['log'][number]) => void;
}

export function TabletopView({
  externalState,
  onExternalStateChange,
  disableAutosave = false,
  initialMode = 'vs-ai-rdl',
  forceFreshLaunch = 0,
  customDeployedSquad = null,
  onConsumedCustomSquad,
  onAudioEvent,
}: TabletopViewProps) {
  const initialLoad = useMemo(
    () => (disableAutosave || forceFreshLaunch > 0 ? { envelope: null } : loadMatchEnvelope()),
    [disableAutosave, forceFreshLaunch]
  );

  const [internalState, setInternalState] = useState<GameState>(() =>
    initialLoad.envelope ? initialLoad.envelope.state : createStarterMatch('alley', 2026, initialMode, 'normal')
  );
  const state = externalState ?? internalState;

  const [history, setHistory] = useState<GameState[]>(() =>
    initialLoad.envelope ? initialLoad.envelope.history : []
  );
  const [storageWarning, setStorageWarning] = useState<string | null>(initialLoad.error ?? null);
  const [showContinueNotice, setShowContinueNotice] = useState<boolean>(Boolean(initialLoad.envelope));
  const [showNewModal, setShowNewModal] = useState(false);
  const [newMode, setNewMode] = useState<GameMode>(state.mode ?? 'vs-ai-rdl');
  const [newDiff, setNewDiff] = useState<AiDifficulty>(state.aiDifficulty ?? 'normal');

  // Interactive UI selection state
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(state.activeUnitId);
  const [selectedCommandMechId, setSelectedCommandMechId] = useState<string | null>(null);
  const [armedAction, setArmedAction] = useState<{ slot: PartSlot; action: ActionCard } | null>(null);
  const [armedMoveAction, setArmedMoveAction] = useState<{
    slot: PartSlot;
    action: ActionCard;
    isFlying: boolean;
  } | null>(null);
  const [armedProjectile, setArmedProjectile] = useState<{
    slot: PartSlot;
    action: ActionCard;
    projectileCard: ProjectileCard;
  } | null>(null);
  const [maneuverArmed, setManeuverArmed] = useState(false);
  const [attackerFocus, setAttackerFocus] = useState(false);
  const [defenderFocus, setDefenderFocus] = useState(false);
  const [showOverlays, setShowOverlays] = useState(true);
  const [logOpen, setLogOpen] = useState(false);
  const [gmOpen, setGmOpen] = useState(false);
  const [gmMoveMode, setGmMoveMode] = useState(false);
  const [hoveredPos, setHoveredPos] = useState<GridPos | null>(null);
  const [matchNonce, setMatchNonce] = useState(0);

  const aiSide = useMemo(() => (externalState ? null : getAiSide(state.mode)), [externalState, state.mode]);

  // Deploy custom squad coming from Squad Builder
  useEffect(() => {
    if (!customDeployedSquad || externalState) return;
    const oppFaction = customDeployedSquad.faction === 'RDL' ? 'UN' : 'RDL';
    const oppSquad = STARTER_SQUADS.find((s) => s.faction === oppFaction)!;
    const blackSq = customDeployedSquad.faction === 'RDL' ? customDeployedSquad : oppSquad;
    const whiteSq = customDeployedSquad.faction === 'UN' ? customDeployedSquad : oppSquad;
    const mode: GameMode = customDeployedSquad.faction === 'RDL' ? 'vs-ai-rdl' : 'vs-ai-un';
    const fresh = createMatchFromSquads(blackSq, whiteSq, 'alley', Date.now() % 100000, mode, 'normal');
    clearSavedMatch();
    setInternalState(fresh);
    setHistory([]);
    setSelectedUnitId(fresh.activeUnitId);
    setMatchNonce((n) => n + 1);
    if (!disableAutosave) saveMatchEnvelope(fresh, []);
    onConsumedCustomSquad?.();
  }, [customDeployedSquad, externalState, disableAutosave, onConsumedCustomSquad]);

  useEffect(() => {
    if (state.activeUnitId) setSelectedUnitId(state.activeUnitId);
    setArmedAction(null);
    setArmedMoveAction(null);
    setArmedProjectile(null);
    setManeuverArmed(false);
    setGmMoveMode(false);
  }, [state.activeUnitId, state.phase, state.round]);

  const commitState = (next: GameState, recordHistory = true) => {
    if (next === state) return;
    // Emit audio triggers for newly appended log entries
    const prevSeq = state.log.length > 0 ? state.log[state.log.length - 1].seq : 0;
    const newEntries = next.log.filter((e) => e.seq > prevSeq);
    if (onAudioEvent && newEntries.length > 0) {
      onAudioEvent(newEntries[newEntries.length - 1]);
    } else if (recordHistory) {
      void audio.playSfx('ui-click');
    }

    if (onExternalStateChange) {
      onExternalStateChange(next);
      return;
    }
    const nextHistory = recordHistory ? [...history.slice(-29), state] : history;
    setHistory(nextHistory);
    setInternalState(next);
    setShowContinueNotice(false);
    if (!disableAutosave) {
      const saved = saveMatchEnvelope(next, nextHistory);
      if (!saved.ok && saved.error) {
        setStorageWarning(`Autosave unavailable: ${saved.error}`);
      }
    }
  };

  const applyAction = (action: GameAction) => {
    const next = dispatchGameAction(state, action);
    commitState(next, true);
  };

  // Determine whether it is currently the AI's turn to act
  const isAiTurn = useMemo(() => {
    if (!aiSide || state.phase === 'gameover') return false;
    if (state.phase === 'command') return state.activeTurnSide === aiSide;
    if (state.phase === 'action') {
      const u = state.units.find((x) => x.id === state.activeUnitId);
      return Boolean(u && u.side === aiSide);
    }
    return false;
  }, [aiSide, state]);

  // Automatic Tactical AI turn driver (paced comfortably so players can follow every move & shot!)
  useEffect(() => {
    if (!isAiTurn || !aiSide) return;
    const timer = window.setTimeout(() => {
      const act = chooseAiAction(state, aiSide, state.aiDifficulty);
      if (act) {
        const next = dispatchGameAction(state, act);
        commitState(next, false);
      }
    }, 620);
    return () => window.clearTimeout(timer);
  }, [isAiTurn, aiSide, state]);

  const handleLockPlanningWithAi = () => {
    let working = state;
    if (aiSide) {
      const aiTimings = choosePlanningTimings(working, aiSide, working.aiDifficulty);
      for (const p of aiTimings) {
        working = dispatchGameAction(working, { type: 'SET_TIMING_DIAL', unitId: p.unitId, timing: p.timing });
      }
    }
    working = dispatchGameAction(working, { type: 'LOCK_PLANNING_PHASE' });
    commitState(working, true);
  };

  const handleUndo = () => {
    if (history.length === 0 || externalState) return;
    void audio.playSfx('ui-click');
    const prev = history[history.length - 1];
    const nextHistory = history.slice(0, -1);
    setInternalState(prev);
    setHistory(nextHistory);
    if (!disableAutosave) saveMatchEnvelope(prev, nextHistory);
  };

  const startFreshMatch = (scenarioId: 'alley' | 'crossroads') => {
    void audio.playSfx('ui-click');
    clearSavedMatch();
    const fresh = createStarterMatch(scenarioId, Date.now() % 100000, newMode, newDiff);
    setInternalState(fresh);
    setHistory([]);
    setSelectedUnitId(fresh.activeUnitId);
    setShowNewModal(false);
    setShowContinueNotice(false);
    setStorageWarning(null);
    setMatchNonce((n) => n + 1);
    if (!disableAutosave) saveMatchEnvelope(fresh, []);
  };

  const activeUnit = useMemo(
    () => state.units.find((u) => u.id === state.activeUnitId && !u.destroyed) ?? null,
    [state.units, state.activeUnitId]
  );

  const inspectedUnit: BoardUnit | null = useMemo(() => {
    if (hoveredPos) {
      const hoveredU = state.units.find(
        (u) => !u.destroyed && u.pos.col === hoveredPos.col && u.pos.row === hoveredPos.row
      );
      if (hoveredU) return hoveredU;
    }
    return state.units.find((u) => u.id === selectedUnitId && !u.destroyed) ?? activeUnit;
  }, [hoveredPos, state.units, selectedUnitId, activeUnit]);

  const eligibleCommandMechs = useMemo(
    () =>
      state.units.filter(
        (u) => u.kind === 'mech' && !u.destroyed && u.side === state.activeTurnSide && u.commandTokens > 0
      ),
    [state.units, state.activeTurnSide]
  );

  const effectiveCommandMech = useMemo(() => {
    const picked = eligibleCommandMechs.find((m) => m.id === selectedCommandMechId);
    return picked ?? eligibleCommandMechs[0] ?? null;
  }, [eligibleCommandMechs, selectedCommandMechId]);

  const selectedDroneForCommand = useMemo(() => {
    if (state.phase !== 'command' || isAiTurn) return null;
    const u = state.units.find((x) => x.id === selectedUnitId);
    if (u && u.kind === 'drone' && !u.destroyed && u.side === state.activeTurnSide && !u.receivedCommandThisPhase) {
      return u;
    }
    return (
      state.units.find(
        (x) => x.kind === 'drone' && !x.destroyed && x.side === state.activeTurnSide && !x.receivedCommandThisPhase
      ) ?? null
    );
  }, [state.phase, state.units, state.activeTurnSide, selectedUnitId, isAiTurn]);

  // Reachable Move Tiles (Command Drone OR Maneuver OR Move Action)
  const reachableTiles = useMemo(() => {
    if (isAiTurn) return new Map();
    const refs = toUnitRefs(state.units);
    if (state.phase === 'command' && effectiveCommandMech && selectedDroneForCommand) {
      const ref = refs.find((r) => r.id === selectedDroneForCommand.id);
      if (!ref) return new Map();
      return computeReachableMoves(
        ref,
        selectedDroneForCommand.drone?.move ?? 4,
        selectedDroneForCommand.isFlying,
        refs,
        state.terrain
      );
    }

    if (state.phase === 'action' && activeUnit?.kind === 'mech' && activeUnit.choseStanceThisActivation) {
      const ref = refs.find((r) => r.id === activeUnit.id);
      if (!ref) return new Map();
      if (maneuverArmed && activeUnit.maneuverTicks > 0) {
        const range = getMechManeuverRange(activeUnit);
        if (range > 0) return computeReachableMoves(ref, range, false, refs, state.terrain);
      }
      if (armedMoveAction) {
        return computeReachableMoves(
          ref,
          armedMoveAction.action.range ?? 1,
          armedMoveAction.isFlying,
          refs,
          state.terrain,
          armedMoveAction.action.id !== 'common_basic_move'
        );
      }
    }
    return new Map();
  }, [state, effectiveCommandMech, selectedDroneForCommand, activeUnit, maneuverArmed, armedMoveAction, isAiTurn]);

  // Projectile Landing Range Tiles
  const projectileRangeTiles = useMemo(() => {
    const out = new Set<string>();
    if (state.phase !== 'action' || !activeUnit || !armedProjectile || isAiTurn) return out;
    const maxR = armedProjectile.action.range ?? 6;
    for (let c = 0; c < 12; c++) {
      for (let r = 0; r < 12; r++) {
        if (manhattanRange(activeUnit.pos, { col: c, row: r }) <= maxR) {
          out.add(gridKey({ col: c, row: r }));
        }
      }
    }
    return out;
  }, [state.phase, activeUnit, armedProjectile, isAiTurn]);

  const legalTargets = useMemo(() => {
    if (state.phase !== 'action' || !activeUnit || !armedAction || isAiTurn) return [];
    return getLegalAttackTargets(activeUnit, armedAction.action, state);
  }, [state, activeUnit, armedAction, isAiTurn]);

  const attackTargetIds = useMemo(() => new Set(legalTargets.map((t) => t.targetId)), [legalTargets]);

  const handleTileClick = (pos: GridPos) => {
    if (isAiTurn) return;
    void audio.wake();
    const k = gridKey(pos);
    const occupant = state.units.find((u) => !u.destroyed && u.pos.col === pos.col && u.pos.row === pos.row);

    if (gmMoveMode && selectedUnitId) {
      applyAction({ type: 'GM_MOVE_UNIT', unitId: selectedUnitId, dest: pos });
      setGmMoveMode(false);
      return;
    }

    if (state.phase === 'action' && activeUnit && armedAction && occupant && attackTargetIds.has(occupant.id)) {
      applyAction({
        type: 'PERFORM_ATTACK_ACTION',
        unitId: activeUnit.id,
        slot: armedAction.slot,
        action: armedAction.action,
        targetId: occupant.id,
        attackerFocus,
        defenderFocus,
      });
      setArmedAction(null);
      return;
    }

    if (state.phase === 'action' && activeUnit && armedProjectile && projectileRangeTiles.has(k)) {
      applyAction({
        type: 'PERFORM_PROJECTILE_ACTION',
        unitId: activeUnit.id,
        slot: armedProjectile.slot,
        action: armedProjectile.action,
        projectileCard: armedProjectile.projectileCard,
        landingPos: pos,
      });
      setArmedProjectile(null);
      return;
    }

    if (state.phase === 'action' && activeUnit && armedMoveAction && reachableTiles.has(k)) {
      applyAction({
        type: 'PERFORM_MOVE_ACTION',
        unitId: activeUnit.id,
        slot: armedMoveAction.slot,
        action: armedMoveAction.action,
        dest: pos,
        isFlying: armedMoveAction.isFlying,
      });
      setArmedMoveAction(null);
      return;
    }

    if (state.phase === 'command' && effectiveCommandMech && selectedDroneForCommand && reachableTiles.has(k)) {
      applyAction({
        type: 'ISSUE_COMMAND_MOVE',
        mechId: effectiveCommandMech.id,
        droneId: selectedDroneForCommand.id,
        dest: pos,
      });
      return;
    }

    if (state.phase === 'action' && activeUnit && maneuverArmed && reachableTiles.has(k)) {
      applyAction({ type: 'MANEUVER_MOVE', unitId: activeUnit.id, dest: pos });
      setManeuverArmed(false);
      return;
    }

    if (occupant) {
      setSelectedUnitId(occupant.id);
    } else {
      setArmedAction(null);
      setArmedMoveAction(null);
      setArmedProjectile(null);
      setManeuverArmed(false);
    }
  };

  const activeMechActions = useMemo(
    () => (activeUnit?.kind === 'mech' && activeUnit.mech ? getMechAttackActions(activeUnit.mech) : []),
    [activeUnit]
  );
  const activeMechMoveActions = useMemo(() => (activeUnit ? getMechMoveActions(activeUnit) : []), [activeUnit]);
  const activeMechProjActions = useMemo(() => (activeUnit ? getMechProjectileActions(activeUnit) : []), [activeUnit]);

  const activeMechCanStabilize = useMemo(() => {
    if (!activeUnit?.mech || !activeUnit.choseStanceThisActivation || activeUnit.actionTicks < 1) return false;
    if (!activeUnit.startedAction && activeUnit.selectedTiming !== 'tactical') return false;
    return !activeUnit.usedActionIds.includes('common_stabilize_system');
  }, [activeUnit]);

  const activeMechCanEwJam = useMemo(() => {
    if (!activeUnit?.mech || !activeUnit.choseStanceThisActivation || activeUnit.actionTicks < 1) return false;
    if (!activeUnit.startedAction && activeUnit.selectedTiming !== 'tactical') return false;
    if (activeUnit.usedActionIds.includes('ew_jam')) return false;
    return state.units.some((e) => e.kind === 'mech' && !e.destroyed && e.side !== activeUnit.side);
  }, [activeUnit, state.units]);

  return (
    <div className="relative flex h-[calc(100dvh-57px)] w-full flex-col overflow-hidden bg-zinc-950">
      {/* Top Phase, Round, Score & Tools Ribbon */}
      <div className="z-20 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-950/95 px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-1 font-mono text-[11px] font-bold text-amber-300">
            R{state.round}/{state.maxRounds}
          </span>
          <div className="flex items-center gap-0.5 rounded-lg border border-zinc-800 bg-zinc-900 p-0.5">
            {PHASES_DISPLAY.map((p) => (
              <span
                key={p}
                className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                  state.phase === p ? 'bg-amber-500 text-zinc-950' : 'text-zinc-500'
                }`}
              >
                {p.slice(0, 4)}
              </span>
            ))}
          </div>
          <span className="hidden md:inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[10px] text-zinc-300">
            <Flag className="h-3 w-3 text-amber-400" />
            1st: <strong className={state.firstPlayer === 'black' ? 'text-amber-300' : 'text-sky-300'}>{state.firstPlayer.toUpperCase()}</strong>
          </span>
          {aiSide && (
            <span className="inline-flex items-center gap-1 rounded border border-violet-500/40 bg-violet-500/15 px-2 py-1 text-[10px] font-bold text-violet-200">
              <Bot className="h-3 w-3" /> AI: {aiSide === 'white' ? 'UN' : 'RDL'} ({state.aiDifficulty})
            </span>
          )}
        </div>

        {/* Scoreboard */}
        <div className="flex items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-900/90 px-3 py-1 font-mono text-xs">
          <span className="text-amber-300 font-bold">RDL {state.vp.black} VP</span>
          <span className="text-zinc-600">vs</span>
          <span className="text-sky-300 font-bold">UN {state.vp.white} VP</span>
          <span className="hidden lg:inline text-[10px] text-zinc-500 uppercase">({state.scenarioId})</span>
        </div>

        {/* Tools */}
        <div className="flex items-center gap-1.5">
          {!externalState && (
            <button
              onClick={handleUndo}
              disabled={history.length === 0 || isAiTurn}
              className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-200 hover:border-zinc-500 disabled:opacity-35"
            >
              <Undo2 className="h-3.5 w-3.5" /> Undo ({history.length})
            </button>
          )}
          <button
            onClick={() => setShowOverlays((v) => !v)}
            className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
              showOverlays ? 'border-sky-500/50 bg-sky-500/15 text-sky-200' : 'border-zinc-800 bg-zinc-900 text-zinc-400'
            }`}
          >
            <Eye className="h-3.5 w-3.5" /> Arcs
          </button>
          <button
            onClick={() => setLogOpen((v) => !v)}
            className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
              logOpen ? 'border-amber-500/60 bg-amber-500/20 text-amber-200' : 'border-zinc-700 bg-zinc-900 text-zinc-200'
            }`}
          >
            <ScrollText className="h-3.5 w-3.5" /> Log
          </button>
          {!externalState && (
            <>
              <button
                onClick={() => setGmOpen((v) => !v)}
                className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                  gmOpen ? 'border-purple-500/60 bg-purple-500/20 text-purple-200' : 'border-zinc-700 bg-zinc-900 text-zinc-200'
                }`}
              >
                <Sliders className="h-3.5 w-3.5" /> GM
              </button>
              <button
                onClick={() => setShowNewModal(true)}
                className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-300 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" /> New
              </button>
            </>
          )}
        </div>
      </div>

      {/* Autosave Notice (KB Rule 22) */}
      {(storageWarning || showContinueNotice) && !externalState && (
        <div className="z-20 flex items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-950/40 px-4 py-1.5 text-[11px] text-amber-200">
          <span>
            {storageWarning
              ? storageWarning
              : `Resumed autosaved match (Round ${state.round} • ${state.phase.toUpperCase()} • RDL ${state.vp.black} vs UN ${state.vp.white}).`}
          </span>
          <div className="flex items-center gap-2">
            {storageWarning && (
              <button onClick={() => startFreshMatch('alley')} className="rounded bg-amber-500/25 px-2 py-0.5 font-bold">
                Discard & Reset
              </button>
            )}
            <button
              onClick={() => {
                setShowContinueNotice(false);
                setStorageWarning(null);
              }}
              className="text-amber-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Split */}
      <div className="relative flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="relative min-h-[48dvh] flex-1 lg:min-h-0">
          <TabletopBoard
            state={state}
            selectedUnitId={selectedUnitId}
            reachableTiles={reachableTiles}
            attackTargetIds={attackTargetIds}
            projectileRangeTiles={projectileRangeTiles}
            gmMoveMode={gmMoveMode}
            showOverlays={showOverlays}
            onTileClick={handleTileClick}
            onTileHover={setHoveredPos}
          />

          <ActionAnnouncementOverlay key={matchNonce} log={state.log} />

          {/* AI Thinking Badge */}
          {isAiTurn && (
            <div className="pointer-events-none absolute right-3 top-3 z-20 flex items-center gap-2 rounded-lg border border-violet-500/60 bg-zinc-950/90 px-3 py-1.5 text-xs font-bold text-violet-200 shadow-lg">
              <Bot className="h-4 w-4 animate-pulse text-violet-400" />
              AI ({aiSide === 'white' ? 'UN' : 'RDL'}) executing turn...
            </div>
          )}

          {/* Unit Hover Pill */}
          {inspectedUnit && (
            <div className="pointer-events-none absolute left-3 top-3 z-10 hidden sm:flex items-center gap-2.5 max-w-sm rounded-xl border border-zinc-800 bg-zinc-950/88 p-2.5 text-xs backdrop-blur">
              {pilotPortraitFor(inspectedUnit.mech?.pilot.name) && (
                <img
                  src={pilotPortraitFor(inspectedUnit.mech?.pilot.name)!}
                  alt={inspectedUnit.mech?.pilot.name}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                  }}
                  className="h-12 w-12 shrink-0 rounded-lg border border-zinc-700 object-cover"
                />
              )}
              <div className="min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-zinc-100">{inspectedUnit.callsign}</span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                    inspectedUnit.faction === 'RDL' ? 'bg-amber-500/20 text-amber-300' : 'bg-sky-500/20 text-sky-300'
                  }`}
                >
                  {inspectedUnit.faction} {inspectedUnit.kind}
                </span>
              </div>
              <div className="mt-1 text-[11px] text-zinc-400">
                Grid ({inspectedUnit.pos.col + 1}, {inspectedUnit.pos.row + 1}) • Facing {inspectedUnit.facing}
                {inspectedUnit.mech && (
                  <>
                    {' '}• <strong>{inspectedUnit.mech.stance.toUpperCase()}</strong> • Link {inspectedUnit.mech.linkValue}/{inspectedUnit.mech.linkMax}
                    {' '}• Dodge {getMechTotalDodge(inspectedUnit.mech)}B • EV {getMechTotalElectronic(inspectedUnit.mech)}Y
                    {inspectedUnit.interceptTokens > 0 && ` • AMS ×${inspectedUnit.interceptTokens}`}
                  </>
                )}
                {inspectedUnit.drone && (
                  <>
                    {' '}• A{inspectedUnit.drone.armor}/S{inspectedUnit.drone.structure} • D{inspectedUnit.drone.dodge}B • M{inspectedUnit.drone.move}
                  </>
                )}
              </div>
              </div>
            </div>
          )}

          {/* Slide-Over Battle Log Drawer (KB Rule 30) */}
          {logOpen && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute bottom-3 left-3 top-3 z-30 flex w-80 max-w-[90vw] flex-col rounded-xl border border-zinc-700 bg-zinc-950/95 shadow-2xl backdrop-blur"
            >
              <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-2">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-300">Battle Log</span>
                <button onClick={() => setLogOpen(false)} className="text-zinc-400 hover:text-white">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5 text-[11px]">
                {[...state.log].reverse().map((e) => (
                  <div key={e.seq} className="rounded-lg border border-zinc-800/80 bg-zinc-900/70 p-2">
                    <div className="flex items-center justify-between text-[10px] text-zinc-500">
                      <span className="font-mono font-bold text-amber-400">R{e.round} {e.phase.toUpperCase()}</span>
                      <span>#{e.seq}</span>
                    </div>
                    <div className="mt-0.5 font-semibold text-zinc-200">{e.headline}</div>
                    <div className="text-zinc-400">{e.detail}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Slide-Over GM Manual Override Drawer */}
          {gmOpen && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute bottom-3 right-3 top-3 z-30 flex w-80 max-w-[90vw] flex-col rounded-xl border border-purple-500/50 bg-zinc-950/95 shadow-2xl backdrop-blur"
            >
              <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-2">
                <span className="text-xs font-bold uppercase tracking-wider text-purple-300">GM Manual Override</span>
                <button onClick={() => setGmOpen(false)} className="text-zinc-400 hover:text-white">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto p-3 text-xs">
                <div>
                  <label htmlFor="gm-unit-select" className="mb-1 block text-[10px] uppercase text-zinc-400">Selected Unit</label>
                  <select
                    id="gm-unit-select"
                    value={selectedUnitId ?? ''}
                    onChange={(e) => setSelectedUnitId(e.target.value)}
                    className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-zinc-100"
                  >
                    {state.units.map((u) => (
                      <option key={u.id} value={u.id}>
                        [{u.faction}] {u.callsign} {u.destroyed ? '(DEAD)' : `(${u.pos.col + 1},${u.pos.row + 1})`}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedUnitId && (
                  <>
                    <button
                      onClick={() => setGmMoveMode((v) => !v)}
                      className={`w-full rounded-lg border py-2 text-xs font-bold ${
                        gmMoveMode ? 'border-purple-400 bg-purple-500/30 text-purple-100' : 'border-zinc-700 bg-zinc-900 text-zinc-200'
                      }`}
                    >
                      {gmMoveMode ? 'Click Any 3D Tile to Relocate...' : 'Relocate Unit on Board'}
                    </button>

                    {state.units.find((u) => u.id === selectedUnitId)?.mech && (
                      <>
                        <div>
                          <span className="mb-1 block text-[10px] uppercase text-zinc-400">Force Stance</span>
                          <div className="grid grid-cols-4 gap-1">
                            {(['offensive', 'defensive', 'mobility', 'shutdown'] as Stance[]).map((st) => (
                              <button
                                key={st}
                                onClick={() => applyAction({ type: 'GM_SET_STANCE', unitId: selectedUnitId, stance: st })}
                                className="rounded border border-zinc-700 bg-zinc-900 py-1 text-[10px] font-bold uppercase hover:border-purple-400"
                              >
                                {st.slice(0, 4)}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <span className="mb-1 block text-[10px] uppercase text-zinc-400">Cycle Part Damage</span>
                          <div className="space-y-1">
                            {ALL_PART_SLOTS.map((slot) => {
                              const u = state.units.find((x) => x.id === selectedUnitId);
                              const part = u?.mech?.parts[slot];
                              if (!part) return null;
                              return (
                                <button
                                  key={slot}
                                  onClick={() => applyAction({ type: 'GM_CYCLE_PART', unitId: selectedUnitId, slot })}
                                  className="flex w-full items-center justify-between rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] hover:border-purple-400"
                                >
                                  <span>{slot.toUpperCase()}: {part.card.name}</span>
                                  <span className="font-mono font-bold text-amber-300">
                                    {part.destroyed ? 'DEAD' : part.damaged ? 'DMG' : 'OK'}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </>
                    )}
                  </>
                )}

                <div className="border-t border-zinc-800 pt-2 grid grid-cols-2 gap-1.5">
                  <button
                    onClick={() => applyAction({ type: 'GM_ADD_VP', side: 'black', delta: 1 })}
                    className="rounded border border-amber-500/40 bg-amber-500/10 py-1 text-[11px] font-bold text-amber-300"
                  >
                    RDL +1 VP
                  </button>
                  <button
                    onClick={() => applyAction({ type: 'GM_ADD_VP', side: 'white', delta: 1 })}
                    className="rounded border border-sky-500/40 bg-sky-500/10 py-1 text-[11px] font-bold text-sky-300"
                  >
                    UN +1 VP
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Command & Phase Rail */}
        <aside className="flex w-full shrink-0 flex-col gap-3 overflow-y-auto border-t border-zinc-800 bg-zinc-900/85 p-3.5 lg:w-[395px] lg:border-l lg:border-t-0">
          {/* === COMMAND PHASE === */}
          {state.phase === 'command' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                  Command Phase ({state.activeTurnSide === 'black' ? 'RDL Black' : 'UN White'})
                </span>
                <span className="text-[10px] text-zinc-400">Rule 3.2</span>
              </div>
              {isAiTurn ? (
                <p className="text-xs text-violet-300">AI is issuing drone commands...</p>
              ) : (
                <>
                  <p className="text-xs text-zinc-400">
                    Pick an Ally Mech + Ally Drone and tap a cyan tile on the 3D board to issue a Command Move—or Pass to enter Planning.
                  </p>
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold uppercase text-zinc-400">Issuing Mech ({eligibleCommandMechs.length} w/ Tokens)</span>
                    {eligibleCommandMechs.map((m) => (
                      <button
                        key={m.id}
                        onClick={() => setSelectedCommandMechId(m.id)}
                        className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-xs font-semibold ${
                          effectiveCommandMech?.id === m.id
                            ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                            : 'border-zinc-800 bg-zinc-950 text-zinc-300'
                        }`}
                      >
                        <span>{m.callsign}</span>
                        <span className="font-mono text-[10px] text-amber-300">CMD ×{m.commandTokens}</span>
                      </button>
                    ))}
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold uppercase text-zinc-400">Target Ally Drone (Click Cyan Tile)</span>
                    {state.units
                      .filter((u) => u.kind === 'drone' && !u.destroyed && u.side === state.activeTurnSide)
                      .map((d) => (
                        <button
                          key={d.id}
                          disabled={d.receivedCommandThisPhase}
                          onClick={() => setSelectedUnitId(d.id)}
                          className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-xs font-semibold disabled:opacity-40 ${
                            selectedDroneForCommand?.id === d.id
                              ? 'border-sky-400 bg-sky-500/15 text-sky-200'
                              : 'border-zinc-800 bg-zinc-950 text-zinc-300'
                          }`}
                        >
                          <span>{d.callsign} {d.isFlying ? '(FLY)' : ''}</span>
                          <span className="font-mono text-[10px]">
                            {d.receivedCommandThisPhase ? 'COMMANDED' : `Move ${d.drone?.move ?? 4}`}
                          </span>
                        </button>
                      ))}
                  </div>
                  <button
                    onClick={() => applyAction({ type: 'ISSUE_COMMAND_PASS', side: state.activeTurnSide })}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-xs font-bold uppercase tracking-wider text-white hover:bg-amber-500"
                  >
                    <Play className="h-3.5 w-3.5" /> Pass Command ({state.activeTurnSide.toUpperCase()})
                  </button>
                </>
              )}
            </div>
          )}

          {/* === PLANNING PHASE === */}
          {state.phase === 'planning' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                  Planning Phase — Timing Dials
                </span>
                <span className="text-[10px] text-zinc-400">Rule 3.3</span>
              </div>
              <p className="text-xs text-zinc-400">
                {aiSide
                  ? 'Set your squad’s Timing Dials below; AI dials lock secretly when you click Reveal!'
                  : 'Set each Mech’s Timing Dial (lowest Initiative acts first within each Timing).'}
              </p>

              <div className="space-y-2.5">
                {(['black', 'white'] as Side[])
                  .filter((side) => side !== aiSide)
                  .map((side) => (
                    <div key={side} className="space-y-1.5">
                      <span className={`text-[10px] font-bold uppercase ${side === 'black' ? 'text-amber-300' : 'text-sky-300'}`}>
                        {side === 'black' ? 'Black Side — RDL Core' : 'White Side — UN Core'}
                      </span>
                      {state.units
                        .filter((u) => u.kind === 'mech' && !u.destroyed && u.side === side)
                        .map((m) => (
                          <div key={m.id} className="rounded-lg border border-zinc-800 bg-zinc-950/80 p-2">
                            <div className="mb-1.5 flex items-center justify-between text-xs">
                              <strong className="text-zinc-100">{m.callsign}</strong>
                              <span className="text-[10px] text-zinc-400">{m.mech?.pilot.name}</span>
                            </div>
                            <div className="grid grid-cols-3 gap-1">
                              {TIMING_ORDER.map((t) => {
                                const init = m.mech?.pilot.initiative[t] ?? 9;
                                const selected = m.selectedTiming === t;
                                return (
                                  <button
                                    key={t}
                                    onClick={() => applyAction({ type: 'SET_TIMING_DIAL', unitId: m.id, timing: t })}
                                    className={`rounded border px-1.5 py-1 text-[10px] font-bold uppercase transition ${
                                      selected
                                        ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                                        : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                                    }`}
                                  >
                                    {t.slice(0, 4)} <span className="font-mono text-zinc-300">({init})</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                    </div>
                  ))}
              </div>

              <button
                onClick={handleLockPlanningWithAi}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-amber-600 to-red-600 px-4 py-2 text-xs font-bold uppercase tracking-wider text-white hover:from-amber-500 hover:to-red-500"
              >
                <Check className="h-4 w-4" /> Lock & Reveal Timing Dials
              </button>
            </div>
          )}

          {/* === ACTION PHASE === */}
          {state.phase === 'action' && activeUnit && activeUnit.mech && (
            <div className="space-y-3">
              <div className="rounded-xl border border-amber-500/40 bg-zinc-950/90 p-3">
                <div className="flex items-center justify-between">
                  <div>
                    <span className={`text-[10px] font-bold uppercase ${activeUnit.side === 'black' ? 'text-amber-300' : 'text-sky-300'}`}>
                      {isAiTurn ? 'AI Active Mech' : 'Active Mech'} • {activeUnit.selectedTiming?.toUpperCase()} Timing
                    </span>
                    <h2 className="text-sm font-black text-zinc-100">{activeUnit.callsign}</h2>
                  </div>
                  <div className="text-right font-mono text-xs">
                    <div className="text-emerald-300">Link {activeUnit.mech.linkValue}/{activeUnit.mech.linkMax}</div>
                    <div className="text-[10px] text-zinc-400">
                      Ticks: <span className={activeUnit.maneuverTicks > 0 ? 'text-sky-300 font-bold' : 'text-zinc-600'}>✖{activeUnit.maneuverTicks}</span>{' '}
                      <span className={activeUnit.actionTicks > 0 ? 'text-amber-300 font-bold' : 'text-zinc-600'}>■{activeUnit.actionTicks}</span>
                    </div>
                  </div>
                </div>
              </div>

              {!isAiTurn && (!activeUnit.choseStanceThisActivation ? (
                <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/75 p-3">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    {activeUnit.mech.stance === 'shutdown'
                      ? 'Shutdown — Reboot Required (Rule 4.1.1)'
                      : 'Step 1: Choose Stance (Rule 3.4.2)'}
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['offensive', 'defensive', 'mobility'] as const).map((st) => (
                      <button
                        key={st}
                        onClick={() =>
                          activeUnit.mech?.stance === 'shutdown'
                            ? applyAction({ type: 'REBOOT_MECH', unitId: activeUnit.id, newStance: st })
                            : applyAction({ type: 'CHOOSE_STANCE', unitId: activeUnit.id, stance: st })
                        }
                        className="min-h-[44px] rounded-lg border border-zinc-700 bg-zinc-900 py-2 text-xs font-bold uppercase text-zinc-100 hover:border-amber-400 hover:bg-amber-500/15"
                      >
                        {activeUnit.mech?.stance === 'shutdown' ? `Reboot → ${st.slice(0, 3)}` : st.slice(0, 3)}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  {/* Maneuver Tick */}
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/75 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                        Maneuver Tick (Range {getMechManeuverRange(activeUnit)})
                      </span>
                      <span className="font-mono text-[10px] text-zinc-400">
                        {activeUnit.maneuverTicks > 0 ? 'AVAILABLE' : 'SPENT'}
                      </span>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        disabled={activeUnit.maneuverTicks < 1 || getMechManeuverRange(activeUnit) <= 0}
                        onClick={() => {
                          setArmedAction(null);
                          setArmedMoveAction(null);
                          setArmedProjectile(null);
                          setManeuverArmed((v) => !v);
                        }}
                        className={`flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg border text-xs font-bold disabled:opacity-35 ${
                          maneuverArmed
                            ? 'border-sky-400 bg-sky-500/25 text-sky-100'
                            : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-sky-500'
                        }`}
                      >
                        <Compass className="h-3.5 w-3.5" />
                        {maneuverArmed ? 'Tap Cyan Tile...' : 'Maneuver'}
                      </button>
                      {(['N', 'E', 'S', 'W'] as Facing[]).map((f) => (
                        <button
                          key={f}
                          disabled={activeUnit.maneuverTicks < 1 || activeUnit.facing === f}
                          onClick={() => applyAction({ type: 'CHANGE_FACING', unitId: activeUnit.id, facing: f })}
                          className="min-h-[42px] w-9 rounded-lg border border-zinc-800 bg-zinc-900 font-mono text-xs font-bold text-zinc-300 hover:border-amber-400 disabled:opacity-30"
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/75 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                        Actions ({activeUnit.actionTicks} Ticks Left)
                      </span>
                      <div className="flex items-center gap-2 text-[10px] text-zinc-400">
                        <label className="flex items-center gap-1 cursor-pointer">
                          <input type="checkbox" checked={attackerFocus} onChange={(e) => setAttackerFocus(e.target.checked)} className="accent-violet-500" />
                          ATK Focus
                        </label>
                        <label className="flex items-center gap-1 cursor-pointer">
                          <input type="checkbox" checked={defenderFocus} onChange={(e) => setDefenderFocus(e.target.checked)} className="accent-violet-500" />
                          DEF Focus
                        </label>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      {/* Firing & Melee Actions */}
                      {activeMechActions.map((item, idx) => {
                        const check = canMechPerformActionNow(activeUnit, item.action, state);
                        const targets = check.legal ? getLegalAttackTargets(activeUnit, item.action, state) : [];
                        const isArmed = armedAction?.action.id === item.action.id;
                        return (
                          <button
                            key={`${item.slot}-${item.action.id}-${idx}`}
                            disabled={!check.legal || targets.length === 0}
                            onClick={() => {
                              setManeuverArmed(false);
                              setArmedMoveAction(null);
                              setArmedProjectile(null);
                              setArmedAction(isArmed ? null : { slot: item.slot, action: item.action });
                            }}
                            className={`flex w-full flex-col rounded-lg border px-2.5 py-2 text-left text-xs transition disabled:opacity-40 ${
                              isArmed ? 'border-red-500 bg-red-500/20 text-red-100' : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-amber-500/60'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold flex items-center gap-1">
                                <Swords className="h-3 w-3 text-amber-400" /> {item.action.name}
                              </span>
                              <span className="font-mono text-[10px] text-amber-300">
                                {item.action.yellowDice}Y/{item.action.redDice}R • R{item.action.range === 0 ? '--' : item.action.range}
                              </span>
                            </div>
                            <span className="mt-0.5 text-[10px] text-zinc-400">
                              {!check.legal ? check.reason : targets.length === 0 ? 'No enemy in Range, Arc & LoS' : isArmed ? `Tap crimson enemy tile (${targets.length})` : `${targets.length} legal target(s)`}
                            </span>
                          </button>
                        );
                      })}

                      {/* Projectile Actions (Missiles / Grenades / Mines) */}
                      {activeMechProjActions.map((item, idx) => {
                        const check = canMechPerformActionNow(activeUnit, item.action, state);
                        const isArmed = armedProjectile?.action.id === item.action.id;
                        const ammoLeft = item.action.ammo ? activeUnit.ammoRemaining[item.action.id] ?? 0 : null;
                        return (
                          <button
                            key={`proj-${item.slot}-${idx}`}
                            disabled={!check.legal}
                            onClick={() => {
                              setManeuverArmed(false);
                              setArmedAction(null);
                              setArmedMoveAction(null);
                              setArmedProjectile(isArmed ? null : item);
                            }}
                            className={`flex w-full flex-col rounded-lg border px-2.5 py-2 text-left text-xs transition disabled:opacity-40 ${
                              isArmed ? 'border-orange-400 bg-orange-500/20 text-orange-100' : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-orange-500/60'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold flex items-center gap-1">
                                <Rocket className="h-3 w-3 text-orange-400" /> {item.action.name} ({item.projectileCard.name})
                              </span>
                              <span className="font-mono text-[10px] text-orange-300">
                                R{item.action.range ?? 6}{ammoLeft !== null ? ` • Ammo ${ammoLeft}` : ''}
                              </span>
                            </div>
                            <span className="mt-0.5 text-[10px] text-zinc-400">
                              {!check.legal ? check.reason : isArmed ? 'Tap orange tile to Launch/Deploy!' : 'Click to arm projectile landing grid'}
                            </span>
                          </button>
                        );
                      })}

                      {/* Movement Actions (Sprint / Jump / Common Basic Move) */}
                      {activeMechMoveActions.map((item, idx) => {
                        const check = canMechPerformActionNow(activeUnit, item.action, state);
                        const isArmed = armedMoveAction?.action.id === item.action.id;
                        return (
                          <button
                            key={`mv-${item.slot}-${idx}`}
                            disabled={!check.legal}
                            onClick={() => {
                              setManeuverArmed(false);
                              setArmedAction(null);
                              setArmedProjectile(null);
                              setArmedMoveAction(isArmed ? null : item);
                            }}
                            className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs font-semibold disabled:opacity-35 ${
                              isArmed ? 'border-sky-400 bg-sky-500/20 text-sky-100' : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-sky-500/60'
                            }`}
                          >
                            <span className="flex items-center gap-1.5">
                              <Compass className="h-3.5 w-3.5 text-sky-400" /> {item.action.name} (R{item.action.range})
                            </span>
                            <span className="text-[10px] text-sky-300">{isArmed ? 'Tap Cyan Tile' : item.isFlying ? 'FLY' : 'MOVE'}</span>
                          </button>
                        );
                      })}

                      {/* Common Tactical: Stabilize & Electronic Warfare Jam */}
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          disabled={!activeMechCanStabilize}
                          onClick={() => applyAction({ type: 'PERFORM_STABILIZE', unitId: activeUnit.id })}
                          className="flex items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-2 text-[11px] font-semibold text-emerald-200 hover:border-emerald-500/60 disabled:opacity-35"
                        >
                          <Shield className="h-3.5 w-3.5 text-emerald-400" /> Stabilize (+1L)
                        </button>
                        <button
                          disabled={!activeMechCanEwJam}
                          onClick={() => {
                            const enemy = state.units.find(
                              (e) => e.kind === 'mech' && !e.destroyed && e.side !== activeUnit.side
                            );
                            if (enemy) applyAction({ type: 'PERFORM_EW_JAM', unitId: activeUnit.id, targetId: enemy.id });
                          }}
                          className="flex items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-2 text-[11px] font-semibold text-cyan-200 hover:border-cyan-500/60 disabled:opacity-35"
                        >
                          <Radio className="h-3.5 w-3.5 text-cyan-400" /> EW Jam
                        </button>
                      </div>
                    </div>

                    {/* Direct Target Buttons when Armed */}
                    {armedAction && legalTargets.length > 0 && (
                      <div className="space-y-1 border-t border-zinc-800 pt-2">
                        <span className="text-[10px] font-bold uppercase text-red-300">Or Tap Target Directly:</span>
                        {legalTargets.map((t) => {
                          const targetU = state.units.find((u) => u.id === t.targetId)!;
                          return (
                            <button
                              key={t.targetId}
                              onClick={() => {
                                applyAction({
                                  type: 'PERFORM_ATTACK_ACTION',
                                  unitId: activeUnit.id,
                                  slot: armedAction.slot,
                                  action: armedAction.action,
                                  targetId: t.targetId,
                                  attackerFocus,
                                  defenderFocus,
                                });
                                setArmedAction(null);
                              }}
                              className="flex min-h-[40px] w-full items-center justify-between rounded-lg border border-red-500/60 bg-red-500/15 px-2.5 py-1.5 text-xs font-bold text-red-100 hover:bg-red-500/30"
                            >
                              <span className="flex items-center gap-1.5">
                                <Crosshair className="h-3.5 w-3.5" /> {targetU.callsign}
                              </span>
                              <span className="font-mono text-[10px] text-red-200">
                                R{t.range}
                                {t.backAttack ? ' • BACK' : ''}
                                {t.terrainProtection ? ' • +2W COV' : ''}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <button
                    onClick={() => applyAction({ type: 'END_ACTIVATION' })}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-zinc-800 px-4 py-2 text-xs font-bold uppercase tracking-wider text-zinc-100 hover:bg-zinc-700"
                  >
                    End {activeUnit.callsign} Activation →
                  </button>
                </>
              ))}
            </div>
          )}

          {/* === AUTOMATIC PHASE === */}
          {state.phase === 'automatic' && (
            <div className="space-y-3">
              <span className="text-xs font-black uppercase tracking-wider text-cyan-300">
                Automatic Phase — Drone Target Logic (!)
              </span>
              <p className="text-xs text-zinc-400">
                Drones execute mandatory Automatic Actions against the nearest valid enemy in Range & LoS (Rule 3.5.2).
              </p>
              <button
                onClick={() => applyAction({ type: 'RUN_NEXT_AUTO_DRONE' })}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-cyan-600 px-4 py-2 text-xs font-bold uppercase tracking-wider text-white hover:bg-cyan-500"
              >
                <Play className="h-4 w-4" />
                {state.activationQueue.length > 0 ? `Run Next Drone (${state.activationQueue.length} Left)` : 'Advance Phase'}
              </button>
            </div>
          )}

          {/* === DELAY PHASE === */}
          {state.phase === 'delay' && (
            <div className="space-y-3">
              <span className="text-xs font-black uppercase tracking-wider text-orange-300">
                Delay Phase — Projectiles & Mines ({state.projectiles.length})
              </span>
              <p className="text-xs text-zinc-400">
                Pending Missiles seek nearest enemies in range and detonate with Explosion Damage (Rule 3.6 & 4.7.6).
              </p>
              <button
                onClick={() => applyAction({ type: 'RESOLVE_DELAY_PHASE' })}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-xs font-bold uppercase tracking-wider text-white hover:bg-orange-500"
              >
                <Rocket className="h-4 w-4" /> Resolve Delay Detonations →
              </button>
            </div>
          )}

          {/* === END PHASE === */}
          {state.phase === 'end' && (
            <div className="space-y-3">
              <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                End Phase — Round {state.round}
              </span>
              <ul className="space-y-1 text-xs text-zinc-400 list-disc pl-4">
                <li>Remove Mechs with Integrity Loss (≤ 2 remaining Parts).</li>
                <li>Expire Red tokens, flip Yellow → Red, clear Command tokens.</li>
                <li>Capture Control Zones & score +2 VP/zone (from Round 2).</li>
                <li>Flip First Player Token & advance to Round {state.round + 1}.</li>
              </ul>
              <button
                onClick={() => applyAction({ type: 'RESOLVE_END_PHASE' })}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-amber-600 to-red-600 px-4 py-2 text-xs font-bold uppercase tracking-wider text-white"
              >
                Resolve End Phase →
              </button>
            </div>
          )}

          {/* === GAME OVER === */}
          {state.phase === 'gameover' && (
            <div className="space-y-3 rounded-xl border border-amber-500/60 bg-amber-500/10 p-4 text-center">
              <div className="text-sm font-black uppercase tracking-widest text-amber-300">
                Match Complete — {state.winner === 'draw' ? 'DRAW' : `${state.winner?.toUpperCase()} WINS`}
              </div>
              <div className="font-mono text-sm text-zinc-100">
                RDL {state.vp.black} VP — UN {state.vp.white} VP
              </div>
              <button
                onClick={() => setShowNewModal(true)}
                className="w-full rounded-lg bg-amber-600 py-2.5 text-xs font-bold uppercase text-white hover:bg-amber-500"
              >
                Start New Skirmish
              </button>
            </div>
          )}

          {/* Last Combat Dice Breakdown */}
          {state.lastCombat && (
            <div className="space-y-2 border-t border-zinc-800 pt-3">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                <span className="flex items-center gap-1">
                  <Layers className="h-3 w-3 text-amber-400" /> Last Attack Roll
                </span>
                <span className={state.lastCombat.offsets.penetration ? 'text-red-400' : 'text-emerald-400'}>
                  {state.lastCombat.offsets.penetration ? 'PENETRATION' : state.lastCombat.offsets.hit ? 'BLOCKED' : 'EVADED'}
                </span>
              </div>
              <DiceTray
                title="Attack"
                dice={state.lastCombat.attackDice}
                stance={state.lastCombat.updatedAttacker.stance}
                subtitle={`${state.lastCombat.attackTotals.heavyHit}✸ ${state.lastCombat.attackTotals.lightHit}♦`}
              />
              <DiceTray
                title="Defense"
                dice={state.lastCombat.defenseDice}
                stance={state.lastCombat.defenderStanceEffective}
                subtitle={`${state.lastCombat.defenseTotals.defense}🛡 ${state.lastCombat.defenseTotals.dodge}↪`}
              />
            </div>
          )}
        </aside>
      </div>

      {/* New Match Modal (Mode + AI Difficulty + Official Layout) */}
      {showNewModal && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-xl border border-zinc-700 bg-zinc-900 p-5 shadow-2xl space-y-4">
            <h3 className="text-sm font-black uppercase tracking-wider text-amber-300">Configure New Skirmish</h3>
            <p className="text-xs text-zinc-400">
              Starting a new match replaces your current autosaved game (`eop-save`).
            </p>

            <div>
              <span className="mb-1 block text-[10px] font-bold uppercase text-zinc-400">Play Mode</span>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'vs-ai-rdl' as const, label: 'Play RDL vs AI' },
                  { id: 'vs-ai-un' as const, label: 'Play UN vs AI' },
                  { id: 'hotseat' as const, label: 'Hotseat / 2P' },
                ].map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setNewMode(m.id)}
                    className={`rounded-lg border py-2 text-[11px] font-bold ${
                      newMode === m.id ? 'border-amber-400 bg-amber-500/20 text-amber-200' : 'border-zinc-800 bg-zinc-950 text-zinc-400'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {newMode !== 'hotseat' && (
              <div>
                <span className="mb-1 block text-[10px] font-bold uppercase text-zinc-400">AI Difficulty</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['easy', 'normal', 'hard'] as AiDifficulty[]).map((d) => (
                    <button
                      key={d}
                      onClick={() => setNewDiff(d)}
                      className={`rounded-lg border py-1.5 text-[11px] font-bold uppercase ${
                        newDiff === d ? 'border-violet-400 bg-violet-500/20 text-violet-200' : 'border-zinc-800 bg-zinc-950 text-zinc-400'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                onClick={() => startFreshMatch('alley')}
                className="min-h-[44px] rounded-lg border border-amber-500/60 bg-amber-500/20 text-xs font-bold text-amber-200 hover:bg-amber-500/30"
              >
                Deploy: Alley
              </button>
              <button
                onClick={() => startFreshMatch('crossroads')}
                className="min-h-[44px] rounded-lg border border-sky-500/60 bg-sky-500/20 text-xs font-bold text-sky-200 hover:bg-sky-500/30"
              >
                Deploy: Crossroads
              </button>
            </div>

            <button
              onClick={() => setShowNewModal(false)}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 py-2 text-xs font-semibold text-zinc-400 hover:text-white"
            >
              Cancel — Keep Current Match
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
