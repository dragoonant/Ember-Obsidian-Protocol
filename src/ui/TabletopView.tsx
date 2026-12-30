import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Compass,
  Crosshair,
  Eye,
  Flag,
  Layers,
  Play,
  RotateCcw,
  ScrollText,
  Shield,
  Sliders,
  Swords,
  Undo2,
  X,
} from 'lucide-react';
import {
  ALL_PART_SLOTS,
  getMechAttackActions,
  getMechTotalDodge,
  getMechTotalElectronic,
} from '../engine/catalog';
import {
  canMechPerformActionNow,
  clearSavedMatch,
  createStarterMatch,
  dispatchGameAction,
  getLegalAttackTargets,
  getMechManeuverRange,
  loadMatchEnvelope,
  saveMatchEnvelope,
  TIMING_ORDER,
  toUnitRefs,
  type BoardUnit,
  type GameAction,
  type GameState,
  type Side,
} from '../engine/game';
import { computeReachableMoves, gridKey, type Facing, type GridPos } from '../engine/grid';
import type { ActionCard, PartSlot, Stance } from '../engine/types';
import { TabletopBoard } from '../scene/TabletopBoard';
import { ActionAnnouncementOverlay } from './ActionAnnouncementOverlay';
import { DiceTray } from './DiceTray';

const PHASES_DISPLAY = ['command', 'planning', 'action', 'automatic', 'end'] as const;

export function TabletopView() {
  const initialLoad = useMemo(() => loadMatchEnvelope(), []);

  const [state, setState] = useState<GameState>(() =>
    initialLoad.envelope ? initialLoad.envelope.state : createStarterMatch('alley')
  );
  const [history, setHistory] = useState<GameState[]>(() =>
    initialLoad.envelope ? initialLoad.envelope.history : []
  );
  const [storageWarning, setStorageWarning] = useState<string | null>(initialLoad.error ?? null);
  const [showContinueNotice, setShowContinueNotice] = useState<boolean>(Boolean(initialLoad.envelope));
  const [confirmNewScenario, setConfirmNewScenario] = useState<'alley' | 'crossroads' | null>(null);

  // Interactive UI selection state
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(state.activeUnitId);
  const [selectedCommandMechId, setSelectedCommandMechId] = useState<string | null>(null);
  const [armedAction, setArmedAction] = useState<{ slot: PartSlot; action: ActionCard } | null>(null);
  const [maneuverArmed, setManeuverArmed] = useState(false);
  const [attackerFocus, setAttackerFocus] = useState(false);
  const [defenderFocus, setDefenderFocus] = useState(false);
  const [showOverlays, setShowOverlays] = useState(true);
  const [logOpen, setLogOpen] = useState(false);
  const [gmOpen, setGmOpen] = useState(false);
  const [gmMoveMode, setGmMoveMode] = useState(false);
  const [hoveredPos, setHoveredPos] = useState<GridPos | null>(null);
  const [matchNonce, setMatchNonce] = useState(0);

  // Keep active unit focused automatically on phase/activation shifts
  useEffect(() => {
    if (state.activeUnitId) {
      setSelectedUnitId(state.activeUnitId);
    }
    setArmedAction(null);
    setManeuverArmed(false);
    setGmMoveMode(false);
  }, [state.activeUnitId, state.phase, state.round]);

  // Rule 22: Autosave after every accepted action
  const applyAction = (action: GameAction) => {
    const next = dispatchGameAction(state, action);
    if (next === state) return;
    const nextHistory = [...history.slice(-29), state];
    setHistory(nextHistory);
    setState(next);
    setShowContinueNotice(false);
    const saved = saveMatchEnvelope(next, nextHistory);
    if (!saved.ok && saved.error) {
      setStorageWarning(`Autosave unavailable: ${saved.error}`);
    }
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    const nextHistory = history.slice(0, -1);
    setState(prev);
    setHistory(nextHistory);
    saveMatchEnvelope(prev, nextHistory);
  };

  const startFreshMatch = (scenarioId: 'alley' | 'crossroads') => {
    clearSavedMatch();
    const fresh = createStarterMatch(scenarioId, Date.now() % 100000);
    setState(fresh);
    setHistory([]);
    setSelectedUnitId(fresh.activeUnitId);
    setConfirmNewScenario(null);
    setShowContinueNotice(false);
    setStorageWarning(null);
    setMatchNonce((n) => n + 1);
    saveMatchEnvelope(fresh, []);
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

  // Auto-select an eligible command mech for current side during Command Phase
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
    if (state.phase !== 'command') return null;
    const u = state.units.find((x) => x.id === selectedUnitId);
    if (u && u.kind === 'drone' && !u.destroyed && u.side === state.activeTurnSide && !u.receivedCommandThisPhase) {
      return u;
    }
    return (
      state.units.find(
        (x) => x.kind === 'drone' && !x.destroyed && x.side === state.activeTurnSide && !x.receivedCommandThisPhase
      ) ?? null
    );
  }, [state.phase, state.units, state.activeTurnSide, selectedUnitId]);

  // Compute Reachable Move Tiles (Command Drone Move OR Action Phase Mech Maneuver)
  const reachableTiles = useMemo(() => {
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

    if (
      state.phase === 'action' &&
      activeUnit &&
      activeUnit.kind === 'mech' &&
      activeUnit.choseStanceThisActivation &&
      activeUnit.maneuverTicks > 0 &&
      maneuverArmed
    ) {
      const ref = refs.find((r) => r.id === activeUnit.id);
      const range = getMechManeuverRange(activeUnit);
      if (!ref || range <= 0) return new Map();
      return computeReachableMoves(ref, range, false, refs, state.terrain);
    }
    return new Map();
  }, [state, effectiveCommandMech, selectedDroneForCommand, activeUnit, maneuverArmed]);

  // Compute Legal Attack Target IDs when an Attack Action is armed
  const legalTargets = useMemo(() => {
    if (state.phase !== 'action' || !activeUnit || !armedAction) return [];
    return getLegalAttackTargets(activeUnit, armedAction.action, state);
  }, [state, activeUnit, armedAction]);

  const attackTargetIds = useMemo(() => new Set(legalTargets.map((t) => t.targetId)), [legalTargets]);

  // KB Rule 25: Single unified tile-click resolver
  const handleTileClick = (pos: GridPos) => {
    const k = gridKey(pos);
    const occupant = state.units.find((u) => !u.destroyed && u.pos.col === pos.col && u.pos.row === pos.row);

    // 1. GM Manual Relocate
    if (gmMoveMode && selectedUnitId) {
      applyAction({ type: 'GM_MOVE_UNIT', unitId: selectedUnitId, dest: pos });
      setGmMoveMode(false);
      return;
    }

    // 2. Armed Attack on Enemy Unit Tile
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

    // 3. Command Phase Drone Move
    if (state.phase === 'command' && effectiveCommandMech && selectedDroneForCommand && reachableTiles.has(k)) {
      applyAction({
        type: 'ISSUE_COMMAND_MOVE',
        mechId: effectiveCommandMech.id,
        droneId: selectedDroneForCommand.id,
        dest: pos,
      });
      return;
    }

    // 4. Action Phase Mech Maneuver
    if (state.phase === 'action' && activeUnit && maneuverArmed && reachableTiles.has(k)) {
      applyAction({
        type: 'MANEUVER_MOVE',
        unitId: activeUnit.id,
        dest: pos,
      });
      setManeuverArmed(false);
      return;
    }

    // 5. Otherwise select unit on tile (or clear armed state)
    if (occupant) {
      setSelectedUnitId(occupant.id);
    } else {
      setArmedAction(null);
      setManeuverArmed(false);
    }
  };

  const activeMechActions = useMemo(() => {
    if (!activeUnit || activeUnit.kind !== 'mech' || !activeUnit.mech) return [];
    return getMechAttackActions(activeUnit.mech);
  }, [activeUnit]);

  const activeMechCanStabilize = useMemo(() => {
    if (!activeUnit?.mech || !activeUnit.choseStanceThisActivation || activeUnit.actionTicks < 1) return false;
    if (!activeUnit.startedAction && activeUnit.selectedTiming !== 'tactical') return false;
    return !activeUnit.usedActionIds.includes('common_stabilize_system');
  }, [activeUnit]);

  return (
    <div className="relative flex h-[calc(100dvh-57px)] w-full flex-col overflow-hidden bg-zinc-950">
      {/* Top Phase, Round, Score & Tools Ribbon */}
      <div className="z-20 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-950/95 px-3 py-2 text-xs">
        {/* Left: Round & 5-Phase Stepper */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-1 font-mono text-[11px] font-bold text-amber-300">
            R{state.round}/{state.maxRounds}
          </span>
          <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 p-0.5">
            {PHASES_DISPLAY.map((p) => (
              <span
                key={p}
                className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                  state.phase === p
                    ? 'bg-amber-500 text-zinc-950'
                    : 'text-zinc-500'
                }`}
              >
                {p}
              </span>
            ))}
          </div>
          <span className="hidden md:inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[10px] text-zinc-300">
            <Flag className="h-3 w-3 text-amber-400" />
            1st: <strong className={state.firstPlayer === 'black' ? 'text-amber-300' : 'text-sky-300'}>{state.firstPlayer.toUpperCase()}</strong>
          </span>
        </div>

        {/* Center: Scoreboard */}
        <div className="flex items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-900/90 px-3 py-1 font-mono text-xs">
          <span className="text-amber-300 font-bold">RDL {state.vp.black} VP</span>
          <span className="text-zinc-600">vs</span>
          <span className="text-sky-300 font-bold">UN {state.vp.white} VP</span>
          <span className="hidden lg:inline text-[10px] text-zinc-500 uppercase">({state.scenarioId})</span>
        </div>

        {/* Right: Tactical Tools (Undo, Overlays, Log Drawer, GM Override, New Match) */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={handleUndo}
            disabled={history.length === 0}
            className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-200 hover:border-zinc-500 disabled:opacity-35"
          >
            <Undo2 className="h-3.5 w-3.5" /> Undo ({history.length})
          </button>
          <button
            onClick={() => setShowOverlays((v) => !v)}
            className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
              showOverlays
                ? 'border-sky-500/50 bg-sky-500/15 text-sky-200'
                : 'border-zinc-800 bg-zinc-900 text-zinc-400'
            }`}
          >
            <Eye className="h-3.5 w-3.5" /> Arcs
          </button>
          <button
            onClick={() => setLogOpen((v) => !v)}
            className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
              logOpen
                ? 'border-amber-500/60 bg-amber-500/20 text-amber-200'
                : 'border-zinc-700 bg-zinc-900 text-zinc-200'
            }`}
          >
            <ScrollText className="h-3.5 w-3.5" /> Log
          </button>
          <button
            onClick={() => setGmOpen((v) => !v)}
            className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
              gmOpen
                ? 'border-purple-500/60 bg-purple-500/20 text-purple-200'
                : 'border-zinc-700 bg-zinc-900 text-zinc-200'
            }`}
          >
            <Sliders className="h-3.5 w-3.5" /> GM
          </button>
          <button
            onClick={() => setConfirmNewScenario(state.scenarioId === 'alley' ? 'crossroads' : 'alley')}
            className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-300 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" /> New
          </button>
        </div>
      </div>

      {/* Honest Storage / Resumed Save Banner (KB Rule 22) */}
      {(storageWarning || showContinueNotice) && (
        <div className="z-20 flex items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-950/40 px-4 py-1.5 text-[11px] text-amber-200">
          <span>
            {storageWarning
              ? storageWarning
              : `Resumed autosaved match (Round ${state.round} • ${state.phase.toUpperCase()} • RDL ${state.vp.black} vs UN ${state.vp.white}).`}
          </span>
          <div className="flex items-center gap-2">
            {storageWarning && (
              <button
                onClick={() => startFreshMatch('alley')}
                className="rounded bg-amber-500/25 px-2 py-0.5 font-bold hover:bg-amber-500/40"
              >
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

      {/* Main Split: 3D Gritty Tabletop Viewport + Right Tactical Command Panel */}
      <div className="relative flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* 3D 12×12 Diorama Viewport */}
        <div className="relative min-h-[48dvh] flex-1 lg:min-h-0">
          <TabletopBoard
            state={state}
            selectedUnitId={selectedUnitId}
            reachableTiles={reachableTiles}
            attackTargetIds={attackTargetIds}
            gmMoveMode={gmMoveMode}
            showOverlays={showOverlays}
            onTileClick={handleTileClick}
            onTileHover={setHoveredPos}
          />

          {/* KB Rule 40: Sequential FIFO Action Announcement Overlay */}
          <ActionAnnouncementOverlay key={matchNonce} log={state.log} />

          {/* Hover / Selected Unit Quick Readout Pill */}
          {inspectedUnit && (
            <div className="pointer-events-none absolute left-3 top-3 z-10 hidden sm:block max-w-xs rounded-xl border border-zinc-800 bg-zinc-950/88 p-2.5 text-xs backdrop-blur">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-zinc-100">{inspectedUnit.callsign}</span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                    inspectedUnit.faction === 'RDL'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-sky-500/20 text-sky-300'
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
                  </>
                )}
                {inspectedUnit.drone && (
                  <>
                    {' '}• A{inspectedUnit.drone.armor}/S{inspectedUnit.drone.structure} • D{inspectedUnit.drone.dodge}B • M{inspectedUnit.drone.move}
                  </>
                )}
              </div>
            </div>
          )}

          {/* Slide-Over Battle Log Drawer (KB Rule 30 — never moves the board) */}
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
                  <label className="mb-1 block text-[10px] uppercase text-zinc-400">Selected Unit</label>
                  <select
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
                        gmMoveMode
                          ? 'border-purple-400 bg-purple-500/30 text-purple-100'
                          : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-purple-500'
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

                <div className="border-t border-zinc-800 pt-2">
                  <span className="mb-1 block text-[10px] uppercase text-zinc-400">Adjust Victory Points</span>
                  <div className="grid grid-cols-2 gap-1.5">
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
            </div>
          )}
        </div>

        {/* Right Command & Phase Control Rail */}
        <aside className="flex w-full shrink-0 flex-col gap-3 overflow-y-auto border-t border-zinc-800 bg-zinc-900/85 p-3.5 lg:w-[390px] lg:border-l lg:border-t-0">
          {/* === COMMAND PHASE === */}
          {state.phase === 'command' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                  Command Phase ({state.activeTurnSide === 'black' ? 'RDL Black' : 'UN White'})
                </span>
                <span className="text-[10px] text-zinc-400">Rule 3.2</span>
              </div>
              <p className="text-xs text-zinc-400">
                Select an Ally Mech with a Command Token and an Ally Drone, then tap any cyan tile on the 3D board to issue a Command Move—or Pass to enter Planning.
              </p>

              <div className="space-y-1.5">
                <span className="text-[10px] font-bold uppercase text-zinc-400">Issuing Mech ({eligibleCommandMechs.length} w/ Tokens)</span>
                <div className="grid grid-cols-1 gap-1">
                  {eligibleCommandMechs.map((m) => (
                    <button
                      key={m.id}
                      onClick={() => setSelectedCommandMechId(m.id)}
                      className={`flex items-center justify-between rounded-lg border px-2.5 py-2 text-xs font-semibold ${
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
              </div>

              <div className="space-y-1.5">
                <span className="text-[10px] font-bold uppercase text-zinc-400">Target Ally Drone (Click Cyan Tile to Move)</span>
                <div className="grid grid-cols-1 gap-1">
                  {state.units
                    .filter((u) => u.kind === 'drone' && !u.destroyed && u.side === state.activeTurnSide)
                    .map((d) => (
                      <button
                        key={d.id}
                        disabled={d.receivedCommandThisPhase}
                        onClick={() => setSelectedUnitId(d.id)}
                        className={`flex items-center justify-between rounded-lg border px-2.5 py-2 text-xs font-semibold disabled:opacity-40 ${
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
              </div>

              <button
                onClick={() => applyAction({ type: 'ISSUE_COMMAND_PASS', side: state.activeTurnSide })}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-xs font-bold uppercase tracking-wider text-white hover:bg-amber-500"
              >
                <Play className="h-3.5 w-3.5" /> Pass Command ({state.activeTurnSide.toUpperCase()})
              </button>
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
                Choose each Mech’s Timing Dial (lowest Initiative acts first within each Timing). Starting Action must match chosen Timing.
              </p>

              <div className="space-y-2.5">
                {(['black', 'white'] as Side[]).map((side) => (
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
                onClick={() => applyAction({ type: 'LOCK_PLANNING_PHASE' })}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-amber-600 to-red-600 px-4 py-2 text-xs font-bold uppercase tracking-wider text-white hover:from-amber-500 hover:to-red-500"
              >
                <Check className="h-4 w-4" /> Lock & Reveal Timing Dials
              </button>
            </div>
          )}

          {/* === ACTION PHASE === */}
          {state.phase === 'action' && activeUnit && activeUnit.mech && (
            <div className="space-y-3">
              {/* Active Mech Banner & Ticks */}
              <div className="rounded-xl border border-amber-500/40 bg-zinc-950/90 p-3">
                <div className="flex items-center justify-between">
                  <div>
                    <span className={`text-[10px] font-bold uppercase ${activeUnit.side === 'black' ? 'text-amber-300' : 'text-sky-300'}`}>
                      Active Mech • {activeUnit.selectedTiming?.toUpperCase()} Timing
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

              {/* Step 1: Choose Stance or Reboot */}
              {!activeUnit.choseStanceThisActivation ? (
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
                  {/* Step 2: Maneuver Tick (strictly before Action Ticks!) */}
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

                  {/* Step 3: Weapon & Common Actions */}
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/75 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                        Actions ({activeUnit.actionTicks} Action Ticks Left)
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
                              setArmedAction(isArmed ? null : { slot: item.slot, action: item.action });
                            }}
                            className={`flex w-full flex-col rounded-lg border px-2.5 py-2 text-left text-xs transition disabled:opacity-40 ${
                              isArmed
                                ? 'border-red-500 bg-red-500/20 text-red-100'
                                : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-amber-500/60'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold flex items-center gap-1">
                                <Swords className="h-3 w-3 text-amber-400" />
                                {item.action.name}
                              </span>
                              <span className="font-mono text-[10px] text-amber-300">
                                {item.action.yellowDice}Y/{item.action.redDice}R • R{item.action.range === 0 ? '--' : item.action.range}
                              </span>
                            </div>
                            <span className="mt-0.5 text-[10px] text-zinc-400">
                              {!check.legal
                                ? check.reason
                                : targets.length === 0
                                  ? 'No enemy in Range, Forward Arc & LoS'
                                  : isArmed
                                    ? `Tap crimson enemy tile on 3D board (${targets.length} target${targets.length > 1 ? 's' : ''})`
                                    : `${targets.length} legal target(s) in Arc & LoS`}
                            </span>
                          </button>
                        );
                      })}

                      {/* Common Action: Stabilize System */}
                      <button
                        disabled={!activeMechCanStabilize}
                        onClick={() => applyAction({ type: 'PERFORM_STABILIZE', unitId: activeUnit.id })}
                        className="flex w-full items-center justify-between rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs font-semibold text-zinc-200 hover:border-emerald-500/60 disabled:opacity-35"
                      >
                        <span className="flex items-center gap-1.5">
                          <Shield className="h-3.5 w-3.5 text-emerald-400" /> Stabilize System (Tactical, 1 Tick)
                        </span>
                        <span className="text-[10px] text-emerald-300">+1 Link</span>
                      </button>
                    </div>

                    {/* Quick Target Buttons when Armed (also touch-friendly!) */}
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
              )}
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
                {state.activationQueue.length > 0
                  ? `Run Next Drone (${state.activationQueue.length} Left)`
                  : 'Advance to End Phase'}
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
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  onClick={() => startFreshMatch('alley')}
                  className="rounded-lg bg-amber-600 py-2 text-xs font-bold text-white"
                >
                  Rematch (Alley)
                </button>
                <button
                  onClick={() => startFreshMatch('crossroads')}
                  className="rounded-lg bg-sky-600 py-2 text-xs font-bold text-white"
                >
                  Play Crossroads
                </button>
              </div>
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

      {/* Confirm New Match Modal (KB Rule 22: New Game explicitly warns it replaces save) */}
      {confirmNewScenario && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-sm rounded-xl border border-zinc-700 bg-zinc-900 p-5 shadow-2xl space-y-4">
            <h3 className="text-sm font-black uppercase tracking-wider text-amber-300">Start New Skirmish?</h3>
            <p className="text-xs text-zinc-300">
              Starting a new match will replace your current autosaved game in progress. Choose an official Battlefield Layout:
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => startFreshMatch('alley')}
                className="min-h-[44px] rounded-lg border border-amber-500/60 bg-amber-500/20 text-xs font-bold text-amber-200 hover:bg-amber-500/30"
              >
                Alley Layout
              </button>
              <button
                onClick={() => startFreshMatch('crossroads')}
                className="min-h-[44px] rounded-lg border border-sky-500/60 bg-sky-500/20 text-xs font-bold text-sky-200 hover:bg-sky-500/30"
              >
                Crossroads Layout
              </button>
            </div>
            <button
              onClick={() => setConfirmNewScenario(null)}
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
