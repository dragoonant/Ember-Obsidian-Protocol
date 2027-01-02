import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Compass,
  Crosshair,
  Dices,
  Eye,
  EyeOff,
  Flag,
  Home,
  Info,
  MapPin,
  Play,
  Radio,
  Rocket,
  RotateCcw,
  ScrollText,
  Shield,
  Sliders,
  Swords,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { chooseAiAction, choosePlanningTimings } from '../ai/decider';
import { audio, type AudioStatusSnapshot } from '../audio/audio';
import {
  ALL_PART_SLOTS,
  getMechAttackActions,
  getMechTotalDodge,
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
import {
  TabletopBoard,
  type FocusedWeaponRange,
  type StagedAnimTrigger,
  type StagedVfxBurst,
} from '../scene/TabletopBoard';
import { ActionAnnouncementOverlay } from './ActionAnnouncementOverlay';
import { BattlefieldIntelModal } from './BattlefieldIntelModal';
import { CombatDiceModal, type CombatModalPayload } from './CombatDiceModal';
import { TacticalTooltip } from './TacticalTooltip';
import {
  buildOrderedDialEntries,
  TimingDialRevealModal,
  TimingDialRibbon,
} from './TimingDialRevealModal';
import { UnitDossierModal } from './UnitDossierModal';

const PHASES_DISPLAY = ['command', 'planning', 'action', 'automatic', 'delay', 'end'] as const;

const PHASE_EXPLANATIONS: Record<string, string> = {
  command: 'Spend Mech Command Tokens (CMD) to move allied Drones before Timing Dials are revealed.',
  planning: 'Secretly pick each Mech’s Timing Dial (Swift → Melee → Projectile → Firing → Move → Tactical) to set turn order.',
  action: 'Mechs activate in Timing order (ties broken by lowest Pilot Initiative). Choose Stance, spend Maneuver (✖) & Action (■) Ticks.',
  automatic: 'Active Drones automatically fire at the nearest valid enemy within Range and Line of Sight.',
  delay: 'Pending Missiles and Bombs seek nearby enemies and detonate with Explosion Damage.',
  end: 'Resolve Integrity Loss checks, flip round tokens, score Control Zones (+2 VP each), and advance to the next round.',
  gameover: 'Match complete! Inspect final Victory Points or start a fresh skirmish.',
};

const TIMING_EXPLANATIONS: Record<string, { label: string; order: number; desc: string }> = {
  swift: {
    label: 'Swift Timing',
    order: 1,
    desc: 'Acts 1st! Ideal for seizing initiative, quick repositioning, or Light/Swift weapons before heavier units fire.',
  },
  melee: {
    label: 'Melee Timing',
    order: 2,
    desc: 'Acts 2nd. Required if you want to open with a Melee strike (blades, pilebunkers, shields) against adjacent targets.',
  },
  projectile: {
    label: 'Projectile Timing',
    order: 3,
    desc: 'Acts 3rd. Opens with Missiles, Rockets, or Bombs that deploy onto the board and detonate in Delay Phase.',
  },
  firing: {
    label: 'Firing Timing',
    order: 4,
    desc: 'Acts 4th. Standard Timing for opening with Rifles, Autocannons, Snipers, and Railguns.',
  },
  move: {
    label: 'Move Timing',
    order: 5,
    desc: 'Acts 5th. Opens with special Move Actions (Sprint, Dash, Jump) to flank or grab Control Zones late in the round.',
  },
  tactical: {
    label: 'Tactical Timing',
    order: 6,
    desc: 'Acts 6th (last). Opens with Stabilize (+1 Link) or Electronic Warfare Jamming once enemy positions are committed.',
  },
};

const STANCE_EXPLANATIONS: Record<string, string> = {
  offensive: 'Offensive Stance: Activates hollow attack icons on Yellow & Red dice for peak firepower. No bonus defense/dodge hollow icons.',
  defensive: 'Defensive Stance: Activates hollow double-shield (🛡🛡) icons on White Armor dice to shrug off heavy hits.',
  mobility: 'Mobility Stance: Doubles Maneuver movement range and activates hollow Dodge (↪) icons on Blue Dodge dice to evade hits completely.',
  shutdown: 'Shutdown: Mech cannot spend ticks, gets no hollow defense icons, and attackers may freely pick which body part to hit until Rebooted.',
};

const STANCE_CARDS: Array<{
  id: 'offensive' | 'defensive' | 'mobility';
  title: string;
  accent: string;
  summary: string;
}> = [
  {
    id: 'offensive',
    title: 'Offensive',
    accent: 'border-red-500/70 bg-red-950/40 hover:bg-red-900/50 text-red-100',
    summary: 'Activates hollow Yellow/Red attack hits for maximum firepower.',
  },
  {
    id: 'defensive',
    title: 'Defensive',
    accent: 'border-amber-400/70 bg-amber-950/40 hover:bg-amber-900/50 text-amber-100',
    summary: 'Activates hollow White double-shield icons to tank incoming fire.',
  },
  {
    id: 'mobility',
    title: 'Mobility',
    accent: 'border-sky-400/70 bg-sky-950/40 hover:bg-sky-900/50 text-sky-100',
    summary: 'Doubles Maneuver range and activates hollow Blue Dodge icons.',
  },
];

function makeFreshSeed(): number {
  return ((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0) || 1;
}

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
  fullScreen?: boolean;
  onExitToTitle?: () => void;
  onSwitchScreen?: (target: 'builder' | 'dojo' | 'sandbox') => void;
  audioStatus?: AudioStatusSnapshot;
  onToggleMute?: () => void;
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
  fullScreen = false,
  onExitToTitle,
  onSwitchScreen,
  audioStatus,
  onToggleMute,
}: TabletopViewProps) {
  const initialLoad = useMemo(
    () => (disableAutosave || forceFreshLaunch > 0 ? { envelope: null } : loadMatchEnvelope()),
    [disableAutosave, forceFreshLaunch]
  );

  const [internalState, setInternalState] = useState<GameState>(() =>
    initialLoad.envelope ? initialLoad.envelope.state : createStarterMatch('alley', makeFreshSeed(), initialMode, 'normal')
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

  // Floating windows & on-demand modals
  const [dossierUnitId, setDossierUnitId] = useState<string | null>(null);
  const [intelOpen, setIntelOpen] = useState(false);
  const [navMenuOpen, setNavMenuOpen] = useState(false);
  const [peekBoard, setPeekBoard] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [gmOpen, setGmOpen] = useState(false);
  const [dialRevealRound, setDialRevealRound] = useState<number | null>(null);

  // Combat Dice Modal & Post-Dice 3D Reveal Staging (so firing/damage NEVER spoils the dice roll!)
  const [combatModal, setCombatModal] = useState<CombatModalPayload | null>(null);
  const [preCombatVisualState, setPreCombatVisualState] = useState<GameState | null>(null);
  const [stagedAnimTrigger, setStagedAnimTrigger] = useState<StagedAnimTrigger | null>(null);
  const [stagedVfx, setStagedVfx] = useState<StagedVfxBurst | null>(null);
  const [impactUnitId, setImpactUnitId] = useState<string | null>(null);
  const [impactSlot, setImpactSlot] = useState<PartSlot | null>(null);
  const [isRevealingCombat, setIsRevealingCombat] = useState(false);
  const [autoAdvanceDice, setAutoAdvanceDice] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('eop-dice-autoadvance') === '1';
    } catch {
      return false;
    }
  });
  const lastShownCombatSeqRef = useRef<number>(state.lastCombatSeq ?? 0);
  const prevStateRef = useRef<GameState>(state);
  const combatIdCounterRef = useRef(0);
  const vfxSeqRef = useRef(0);
  const revealTimersRef = useRef<number[]>([]);
  const pendingRevealRef = useRef<{
    actorId?: string;
    targetId?: string;
    fromPos?: GridPos;
    toPos?: GridPos;
    weaponKind: string;
    penetrated: boolean;
    targetSlot: PartSlot;
  } | null>(null);

  const clearRevealTimers = () => {
    revealTimersRef.current.forEach((id) => window.clearTimeout(id));
    revealTimersRef.current = [];
  };

  useEffect(() => {
    return () => clearRevealTimers();
  }, []);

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
  const defenderFocus = false;
  const [showOverlays, setShowOverlays] = useState(true);
  const [gmMoveMode, setGmMoveMode] = useState(false);
  const [hoveredPos, setHoveredPos] = useState<GridPos | null>(null);
  const [hoveredWeapon, setHoveredWeapon] = useState<FocusedWeaponRange | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ pos: GridPos; seq: number } | null>(null);
  const [matchNonce, setMatchNonce] = useState(0);

  const centerCameraOn = (pos: GridPos) => {
    setFocusRequest((prev) => ({ pos, seq: (prev?.seq ?? 0) + 1 }));
  };

  const aiSide = useMemo(() => (externalState ? null : getAiSide(state.mode)), [externalState, state.mode]);

  const handleToggleAutoAdvance = (next: boolean) => {
    setAutoAdvanceDice(next);
    try {
      window.localStorage.setItem('eop-dice-autoadvance', next ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  };

  // Detect ONLY genuinely new combat resolutions (via monotonic lastCombatSeq — immune to cloneState!)
  useEffect(() => {
    const seq = state.lastCombatSeq ?? 0;
    const prevSnapshot = prevStateRef.current;
    prevStateRef.current = state;

    if (!state.lastCombat || seq === 0) {
      lastShownCombatSeqRef.current = 0;
      return;
    }
    if (seq <= lastShownCombatSeqRef.current) return;
    lastShownCombatSeqRef.current = seq;

    // Hold the pre-combat visual board state until AFTER the player finishes watching the dice roll!
    if ((prevSnapshot.lastCombatSeq ?? 0) < seq) {
      setPreCombatVisualState((existing) => existing ?? prevSnapshot);
    }

    const latestAttackLog =
      [...state.log]
        .reverse()
        .find((e) => e.kind === 'attack' || e.kind === 'projectile' || (e.kind === 'drone' && e.weaponKind !== undefined)) ??
      state.log[state.log.length - 1];

    pendingRevealRef.current = {
      actorId: latestAttackLog?.actorId,
      targetId: latestAttackLog?.targetId ?? state.lastCombat.updatedDefender.id,
      fromPos: latestAttackLog?.fromPos,
      toPos: latestAttackLog?.toPos,
      weaponKind: latestAttackLog?.weaponKind ?? (state.lastCombat.kind === 'melee' ? 'melee' : 'rifle'),
      penetrated: state.lastCombat.offsets.penetration,
      targetSlot: state.lastCombat.targetSlot,
    };

    combatIdCounterRef.current += 1;
    setCombatModal({
      id: combatIdCounterRef.current,
      headline: latestAttackLog?.headline ?? 'Combat Resolution',
      detail: latestAttackLog?.detail ?? '',
      combat: state.lastCombat,
      attackerName: state.lastCombat.updatedAttacker.callsign,
      defenderName: state.lastCombat.updatedDefender.callsign,
      attackerFaction: state.lastCombat.updatedAttacker.faction === 'UN' ? 'UN' : 'RDL',
      defenderFaction: state.lastCombat.updatedDefender.faction === 'UN' ? 'UN' : 'RDL',
      isReplay: false,
    });
  }, [state]);

  // Dismiss CombatDiceModal → play Firing animation + Tracer Beam + Impact SFX + Blown-Off Limb/Death on unobstructed 3D board!
  const handleDismissCombatModal = () => {
    const activeModal = combatModal;
    setCombatModal(null);
    if (!activeModal || activeModal.isReplay) return;

    const reveal = pendingRevealRef.current;
    pendingRevealRef.current = null;
    clearRevealTimers();

    if (!reveal) {
      setPreCombatVisualState(null);
      return;
    }

    setIsRevealingCombat(true);

    // Beat 1 (t = 0ms): Play firing / melee 3D animation, weapon SFX, and kinetic tracer beam
    const w = reveal.weaponKind;
    if (w === 'railgun') void audio.playSfx('railgun');
    else if (w === 'melee') void audio.playSfx('melee');
    else if (w === 'explosion') void audio.playSfx('explosion');
    else void audio.playSfx('rifle');

    vfxSeqRef.current += 1;
    const burstSeq = vfxSeqRef.current;
    if (reveal.actorId) {
      setStagedAnimTrigger({
        unitId: reveal.actorId,
        clip: w === 'melee' ? 'Melee' : 'Shoot',
        seq: burstSeq,
      });
    }
    if (reveal.fromPos && reveal.toPos) {
      setStagedVfx({
        seq: burstSeq,
        fromPos: reveal.fromPos,
        toPos: reveal.toPos,
        weaponKind: w,
        penetrated: reveal.penetrated,
      });
    }

    // Beat 2 (t = 340ms): Reveal post-combat damage, blown-off magnetic limbs, sockets sparks, or Death collapse + impact SFX!
    const tImpact = window.setTimeout(() => {
      setPreCombatVisualState(null);
      void audio.playSfx(reveal.penetrated ? 'penetration' : 'armor-block');
      if (reveal.targetId) {
        setImpactUnitId(reveal.targetId);
        setImpactSlot(reveal.targetSlot);
      }
    }, 340);

    const tClearFlash = window.setTimeout(() => {
      setImpactUnitId(null);
      setImpactSlot(null);
    }, 1050);

    const tDone = window.setTimeout(() => {
      setIsRevealingCombat(false);
    }, 1350);

    revealTimersRef.current = [tImpact, tClearFlash, tDone];
  };

  // Deploy custom squad coming from Squad Builder
  useEffect(() => {
    if (!customDeployedSquad || externalState) return;
    const oppFaction = customDeployedSquad.faction === 'RDL' ? 'UN' : 'RDL';
    const oppSquad = STARTER_SQUADS.find((s) => s.faction === oppFaction)!;
    const blackSq = customDeployedSquad.faction === 'RDL' ? customDeployedSquad : oppSquad;
    const whiteSq = customDeployedSquad.faction === 'UN' ? customDeployedSquad : oppSquad;
    const mode: GameMode = customDeployedSquad.faction === 'RDL' ? 'vs-ai-rdl' : 'vs-ai-un';
    const fresh = createMatchFromSquads(blackSq, whiteSq, 'alley', makeFreshSeed(), mode, 'normal');
    clearSavedMatch();
    clearRevealTimers();
    pendingRevealRef.current = null;
    setPreCombatVisualState(null);
    setIsRevealingCombat(false);
    setImpactUnitId(null);
    setImpactSlot(null);
    lastShownCombatSeqRef.current = 0;
    setInternalState(fresh);
    setHistory([]);
    setSelectedUnitId(fresh.activeUnitId);
    setCombatModal(null);
    setMatchNonce((n) => n + 1);
    if (!disableAutosave) saveMatchEnvelope(fresh, []);
    onConsumedCustomSquad?.();
  }, [customDeployedSquad, externalState, disableAutosave, onConsumedCustomSquad]);

  useEffect(() => {
    if (state.activeUnitId) setSelectedUnitId(state.activeUnitId);
    setArmedAction(null);
    setArmedMoveAction(null);
    setArmedProjectile(null);
    setHoveredWeapon(null);
    setManeuverArmed(false);
    setGmMoveMode(false);
    setPeekBoard(false);
  }, [state.activeUnitId, state.phase, state.round]);

  const commitState = (next: GameState, recordHistory = true) => {
    if (next === state) return;
    const prevSeq = state.log.length > 0 ? state.log[state.log.length - 1].seq : 0;
    const newEntries = next.log.filter((e) => e.seq > prevSeq);
    const triggersCombatModal = (next.lastCombatSeq ?? 0) > (state.lastCombatSeq ?? 0);

    if (triggersCombatModal) {
      // Freeze the pre-combat 3D board immediately in the same render so no part pops off behind the dice modal!
      clearRevealTimers();
      setPreCombatVisualState(state);
      setIsRevealingCombat(false);
    } else if (onAudioEvent && newEntries.length > 0) {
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

  // Automatic Tactical AI turn driver (PAUSES cleanly while CombatDiceModal, Dial Reveal, OR post-dice 3D animations are active!)
  useEffect(() => {
    if (!isAiTurn || !aiSide || combatModal !== null || isRevealingCombat || dialRevealRound !== null) return;
    const latestEntry = state.log[state.log.length - 1];
    const delayMs = latestEntry?.kind === 'move' ? 1150 : 680;
    const timer = window.setTimeout(() => {
      const act = chooseAiAction(state, aiSide, state.aiDifficulty);
      if (act) {
        const next = dispatchGameAction(state, act);
        commitState(next, false);
      }
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [isAiTurn, aiSide, state, combatModal, isRevealingCombat, dialRevealRound]);

  const handleLockPlanningWithAi = () => {
    let working = state;
    if (aiSide) {
      const aiTimings = choosePlanningTimings(working, aiSide, working.aiDifficulty);
      for (const p of aiTimings) {
        working = dispatchGameAction(working, { type: 'SET_TIMING_DIAL', unitId: p.unitId, timing: p.timing });
      }
    }
    working = dispatchGameAction(working, { type: 'LOCK_PLANNING_PHASE' });
    setDialRevealRound(working.round);
    commitState(working, true);
  };

  const handleUndo = () => {
    if (history.length === 0 || externalState) return;
    void audio.playSfx('ui-click');
    const prev = history[history.length - 1];
    const nextHistory = history.slice(0, -1);
    clearRevealTimers();
    pendingRevealRef.current = null;
    setPreCombatVisualState(null);
    setIsRevealingCombat(false);
    setImpactUnitId(null);
    setImpactSlot(null);
    setDialRevealRound(null);
    lastShownCombatSeqRef.current = prev.lastCombatSeq ?? 0;
    setCombatModal(null);
    setInternalState(prev);
    setHistory(nextHistory);
    if (!disableAutosave) saveMatchEnvelope(prev, nextHistory);
  };

  const startFreshMatch = (scenarioId: 'alley' | 'crossroads') => {
    void audio.playSfx('ui-click');
    clearSavedMatch();
    clearRevealTimers();
    pendingRevealRef.current = null;
    setPreCombatVisualState(null);
    setIsRevealingCombat(false);
    setImpactUnitId(null);
    setImpactSlot(null);
    setDialRevealRound(null);
    const fresh = createStarterMatch(scenarioId, makeFreshSeed(), newMode, newDiff);
    lastShownCombatSeqRef.current = 0;
    setCombatModal(null);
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

  const dossierUnit = useMemo(
    () => (dossierUnitId ? state.units.find((u) => u.id === dossierUnitId) ?? null : null),
    [dossierUnitId, state.units]
  );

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
      if (selectedUnitId === occupant.id) {
        // Clicking the already-selected unit pops open its Unit Dossier window!
        setDossierUnitId(occupant.id);
      } else {
        setSelectedUnitId(occupant.id);
      }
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

  const orderedDialEntries = useMemo(
    () => (state.phase === 'action' ? buildOrderedDialEntries(state) : []),
    [state]
  );

  // Move-Preview LoS source unit & max weapon range (Option A+B!)
  const movePreviewUnit = useMemo(() => {
    if (state.phase === 'action' && activeUnit && (maneuverArmed || armedMoveAction)) return activeUnit;
    if (state.phase === 'command' && effectiveCommandMech && selectedDroneForCommand) return selectedDroneForCommand;
    return null;
  }, [state.phase, activeUnit, maneuverArmed, armedMoveAction, effectiveCommandMech, selectedDroneForCommand]);

  const movePreviewMaxRange = useMemo(() => {
    if (!movePreviewUnit) return 0;
    if (movePreviewUnit.mech) {
      const acts = getMechAttackActions(movePreviewUnit.mech);
      if (acts.length === 0) return 0;
      const maxR = Math.max(...acts.map((a) => ((a.action.range ?? 0) > 0 ? (a.action.range ?? 0) : 1)));
      return maxR;
    }
    if (movePreviewUnit.drone) {
      const droneActs = movePreviewUnit.drone.actions ?? [];
      if (droneActs.length === 0) return 4;
      return Math.max(...droneActs.map((a) => ((a.range ?? 0) > 0 ? (a.range ?? 0) : 1)));
    }
    return 0;
  }, [movePreviewUnit]);

  // Solution A: Isolate & fill a specific weapon's Manhattan range when hovering or arming its button
  const focusedWeapon = useMemo<FocusedWeaponRange | null>(() => {
    if (hoveredWeapon) return hoveredWeapon;
    if (armedAction) {
      return {
        id: armedAction.action.id,
        name: armedAction.action.name,
        range: armedAction.action.range,
        type: armedAction.action.type,
        description: armedAction.action.description,
      };
    }
    if (armedProjectile) {
      return {
        id: armedProjectile.action.id,
        name: armedProjectile.projectileCard.name,
        range: armedProjectile.action.range ?? 6,
        type: armedProjectile.action.type,
        description: armedProjectile.action.description,
        isProjectile: true,
      };
    }
    return null;
  }, [hoveredWeapon, armedAction, armedProjectile]);

  const needsPlanningModal = state.phase === 'planning' && !peekBoard;
  const needsStanceModal =
    state.phase === 'action' &&
    dialRevealRound === null &&
    !isAiTurn &&
    Boolean(activeUnit?.mech && !activeUnit.choseStanceThisActivation) &&
    !peekBoard;

  const containerHeightClass = fullScreen ? 'h-dvh' : 'h-[calc(100dvh-118px)] min-h-[560px]';

  return (
    <div className={`relative w-full overflow-hidden bg-zinc-950 ${containerHeightClass}`}>
      {/* 100% Edge-to-Edge Full-Screen 3D Battlefield */}
      <div className="absolute inset-0">
        <TabletopBoard
          state={preCombatVisualState ?? state}
          selectedUnitId={selectedUnitId}
          commandFocusUnitId={selectedDroneForCommand?.id ?? null}
          focusRequest={focusRequest}
          cameraResetKey={matchNonce}
          stagedAnimTrigger={stagedAnimTrigger}
          stagedVfx={stagedVfx}
          impactUnitId={impactUnitId}
          impactSlot={impactSlot}
          movePreviewUnit={movePreviewUnit}
          movePreviewMaxRange={movePreviewMaxRange}
          focusedWeapon={focusedWeapon}
          reachableTiles={reachableTiles}
          attackTargetIds={attackTargetIds}
          projectileRangeTiles={projectileRangeTiles}
          gmMoveMode={gmMoveMode}
          showOverlays={showOverlays}
          onTileClick={handleTileClick}
          onTileHover={setHoveredPos}
        />
      </div>

      {/* Top-Left: Inspected / Hovered Unit Compact Pill (click to open full Unit Dossier window) */}
      {inspectedUnit && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute left-3 top-3 z-20 flex items-center gap-2.5 rounded-xl border border-zinc-700/80 bg-zinc-950/88 px-3 py-2 text-xs shadow-xl backdrop-blur-md"
        >
          {pilotPortraitFor(inspectedUnit.mech?.pilot.name) && (
            <img
              src={pilotPortraitFor(inspectedUnit.mech?.pilot.name)!}
              alt={inspectedUnit.mech?.pilot.name}
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
              className="h-10 w-10 shrink-0 rounded-lg border border-zinc-700 object-cover"
            />
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-black text-zinc-100">{inspectedUnit.callsign}</span>
              <span
                className={`rounded px-1.5 py-0.5 text-[9px] font-black uppercase ${
                  inspectedUnit.faction === 'RDL' ? 'bg-amber-500/20 text-amber-300' : 'bg-sky-500/20 text-sky-300'
                }`}
              >
                {inspectedUnit.faction}
              </span>
            </div>
            <div className="mt-0.5 text-[11px] text-zinc-400">
              ({inspectedUnit.pos.col + 1},{inspectedUnit.pos.row + 1}) • {inspectedUnit.facing}
              {inspectedUnit.mech && (
                <>
                  {' '}•{' '}
                  <TacticalTooltip
                    title={`${inspectedUnit.mech.stance.toUpperCase()} Stance`}
                    body={<p>{STANCE_EXPLANATIONS[inspectedUnit.mech.stance]}</p>}
                  >
                    <strong className="cursor-help text-amber-200 underline decoration-dotted decoration-amber-400/50 underline-offset-2">
                      {inspectedUnit.mech.stance.slice(0, 3).toUpperCase()}
                    </strong>
                  </TacticalTooltip>
                  {' '}•{' '}
                  <TacticalTooltip
                    title="Link Value (L)"
                    badge={`${inspectedUnit.mech.linkValue}/${inspectedUnit.mech.linkMax}`}
                    body={
                      <p>
                        Neural sync & power reserve. At <strong>L ≥ 2</strong> you can spend 1 Link to <strong>Focus</strong> (reroll weak attack/defense dice). Dropping to 0 risks Shutdown!
                      </p>
                    }
                  >
                    <span className="cursor-help">L{inspectedUnit.mech.linkValue}/{inspectedUnit.mech.linkMax}</span>
                  </TacticalTooltip>
                  {' '}•{' '}
                  <TacticalTooltip
                    title="Dodge Pool (Blue d8)"
                    badge={`${getMechTotalDodge(inspectedUnit.mech)} Blue`}
                    body={
                      <p>
                        Rolls <strong>{getMechTotalDodge(inspectedUnit.mech)} Blue Dodge dice</strong> against incoming attacks. Each <strong>↪ Dodge</strong> cancels a Heavy (✸) or Light (♦) Hit completely.
                      </p>
                    }
                  >
                    <span className="cursor-help">D{getMechTotalDodge(inspectedUnit.mech)}B</span>
                  </TacticalTooltip>
                </>
              )}
              {inspectedUnit.drone && (
                <TacticalTooltip
                  title="Drone Combat Profile"
                  badge="Auto Unit"
                  body={
                    <p>
                      <strong>A{inspectedUnit.drone.armor}</strong> = White Armor dice rolled on defense.{' '}
                      <strong>S{inspectedUnit.drone.structure}</strong> = Structure HP before destruction.{' '}
                      <strong>M{inspectedUnit.drone.move}</strong> = Tile move range during Command Phase.
                    </p>
                  }
                >
                  <span className="cursor-help">
                    {' '}• A{inspectedUnit.drone.armor}/S{inspectedUnit.drone.structure} • M{inspectedUnit.drone.move}
                  </span>
                </TacticalTooltip>
              )}
            </div>
          </div>
          <TacticalTooltip
            title="Center Camera"
            badge="Key: C"
            body={<p>Smoothly pans the 3D camera directly onto {inspectedUnit.callsign}. Use WASD/Arrows to pan and Q/E to rotate.</p>}
          >
            <button
              onClick={() => centerCameraOn(inspectedUnit.pos)}
              className="ml-1 flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-[10px] font-bold uppercase text-sky-300 hover:border-sky-400 hover:bg-sky-500/15"
            >
              <Crosshair className="h-3.5 w-3.5" /> Find
            </button>
          </TacticalTooltip>
          <TacticalTooltip
            title="Unit Dossier & Parts"
            body={<p>Open the full mech/drone stat sheet to inspect every modular part&apos;s Armor, Structure, weapons, and status tokens.</p>}
          >
            <button
              onClick={() => setDossierUnitId(inspectedUnit.id)}
              aria-label="Open Unit Stats Window"
              className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-[10px] font-bold uppercase text-amber-300 hover:border-amber-400 hover:bg-amber-500/15"
            >
              <Info className="h-3.5 w-3.5" /> Stats
            </button>
          </TacticalTooltip>
        </div>
      )}

      {/* Top-Center: Slim Clickable Round / Phase / Score Pill (opens Battlefield Intel Window!) */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute left-1/2 top-3 z-20 -translate-x-1/2 flex flex-col items-center gap-1.5"
      >
        <TacticalTooltip
          title={`Round ${state.round}/${state.maxRounds} • ${state.phase.toUpperCase()} Phase`}
          badge="Click for Intel"
          body={
            <div className="space-y-1">
              <p>{PHASE_EXPLANATIONS[state.phase] ?? 'Click to inspect match status.'}</p>
              <p className="text-zinc-400">
                <strong>Score:</strong> RDL {state.vp.black} VP vs UN {state.vp.white} VP •{' '}
                <strong>First Player:</strong> {state.firstPlayer.toUpperCase()}.
              </p>
            </div>
          }
          footer="Tap to open Battlefield Intel, Activation Queue & Squad Roster"
        >
          <button
            onClick={() => setIntelOpen(true)}
            className="flex items-center gap-2.5 rounded-full border border-zinc-700/90 bg-zinc-950/90 px-4 py-1.5 text-xs shadow-2xl backdrop-blur-md hover:border-amber-400/70 transition"
          >
            <span className="font-mono font-black text-amber-300">
              R{state.round}/{state.maxRounds}
            </span>
            <span className="h-3 w-px bg-zinc-700" />
            <div className="hidden md:flex items-center gap-0.5">
              {PHASES_DISPLAY.map((p) => (
                <span
                  key={p}
                  className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${
                    state.phase === p ? 'bg-amber-500 text-zinc-950' : 'text-zinc-500'
                  }`}
                >
                  {p.slice(0, 4)}
                </span>
              ))}
            </div>
            <span className="md:hidden font-black uppercase text-amber-300">{state.phase}</span>
            <span className="h-3 w-px bg-zinc-700" />
            <span className="font-mono font-bold">
              <span className="text-amber-300">RDL {state.vp.black}</span>
              <span className="mx-1.5 text-zinc-600">—</span>
              <span className="text-sky-300">UN {state.vp.white}</span>
            </span>
            <span className="hidden lg:inline-flex items-center gap-1 text-[10px] text-zinc-400">
              <Flag className="h-3 w-3 text-amber-400" /> {state.firstPlayer.toUpperCase()}
            </span>
            <MapPin className="h-3.5 w-3.5 text-amber-400" />
          </button>
        </TacticalTooltip>

        {/* Persistent Action-Phase Speed Dial Turn-Order Ribbon (Option 1!) */}
        {state.phase === 'action' && dialRevealRound === null && orderedDialEntries.length > 0 && (
          <TimingDialRibbon
            entries={orderedDialEntries}
            onSelectUnit={(u) => {
              setSelectedUnitId(u.id);
              centerCameraOn(u.pos);
            }}
          />
        )}

        {/* Subtle AI Thinking / Autosave / Peek Board Chips */}
        {isAiTurn && !combatModal && (
          <div className="pointer-events-none flex items-center gap-2 rounded-full border border-violet-500/60 bg-zinc-950/92 px-3 py-1 text-[11px] font-bold text-violet-200 shadow-lg">
            <Bot className="h-3.5 w-3.5 animate-pulse text-violet-400" />
            AI ({aiSide === 'white' ? 'UN' : 'RDL'}) acting...
          </div>
        )}

        {peekBoard && (state.phase === 'planning' || (state.phase === 'action' && activeUnit?.mech && !activeUnit.choseStanceThisActivation)) && (
          <button
            onClick={() => setPeekBoard(false)}
            className="flex items-center gap-1.5 rounded-full border border-amber-400 bg-amber-500 px-3.5 py-1 text-xs font-black uppercase text-zinc-950 shadow-xl hover:brightness-110"
          >
            <Eye className="h-3.5 w-3.5" /> Resume {state.phase === 'planning' ? 'Timing Dials' : 'Stance Picker'}
          </button>
        )}

        {(storageWarning || showContinueNotice) && !externalState && (
          <div className="flex items-center gap-2 rounded-full border border-amber-500/40 bg-zinc-950/92 px-3 py-1 text-[11px] text-amber-200 shadow-lg">
            <span>
              {storageWarning
                ? storageWarning
                : `Resumed autosaved match (R${state.round} • ${state.phase.toUpperCase()})`}
            </span>
            <button
              onClick={() => {
                setShowContinueNotice(false);
                setStorageWarning(null);
              }}
              className="font-bold text-amber-400 hover:text-white"
            >
              ×
            </button>
          </div>
        )}
      </div>

      {/* Top-Right: Compact Floating Tools Cluster */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute right-3 top-3 z-20 flex items-center gap-1.5"
      >
        {state.lastCombat && !combatModal && (
          <TacticalTooltip
            title="Replay Last Combat Roll"
            body={<p>Re-open the animated d8 dice breakdown from the most recent attack to inspect hits, shields, dodges, and hit location.</p>}
          >
            <button
              onClick={() => {
                combatIdCounterRef.current += 1;
                setCombatModal({
                  id: combatIdCounterRef.current,
                  headline: 'Last Attack Roll Replay',
                  detail: state.log.filter((e) => e.kind === 'attack' || e.kind === 'drone').slice(-1)[0]?.detail ?? '',
                  combat: state.lastCombat!,
                  attackerName: state.lastCombat!.updatedAttacker.callsign,
                  defenderName: state.lastCombat!.updatedDefender.callsign,
                  attackerFaction: state.lastCombat!.updatedAttacker.faction === 'UN' ? 'UN' : 'RDL',
                  defenderFaction: state.lastCombat!.updatedDefender.faction === 'UN' ? 'UN' : 'RDL',
                  isReplay: true,
                });
              }}
              className="flex h-9 items-center gap-1 rounded-xl border border-red-500/50 bg-zinc-950/90 px-2.5 text-[11px] font-bold text-red-200 backdrop-blur hover:border-red-400"
            >
              <Dices className="h-3.5 w-3.5 text-red-400" />
              <span className="hidden xl:inline">Last Roll</span>
            </button>
          </TacticalTooltip>
        )}

        {!externalState && (
          <TacticalTooltip
            title="Undo Last Action"
            badge={`${history.length} saved`}
            body={<p>Step back one move, facing change, stance choice, or attack to practice alternative tactical lines.</p>}
          >
            <button
              onClick={handleUndo}
              disabled={history.length === 0 || isAiTurn}
              className="flex h-9 items-center gap-1 rounded-xl border border-zinc-700/80 bg-zinc-950/90 px-2.5 text-[11px] font-bold text-zinc-200 backdrop-blur hover:border-zinc-500 disabled:opacity-35"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">{history.length}</span>
            </button>
          </TacticalTooltip>
        )}

        <TacticalTooltip
          title="Firing Arcs & Grid Overlays"
          badge={showOverlays ? 'ON' : 'OFF'}
          body={<p>Show or hide 90° Front Firing Arcs, reachable movement tiles, and target range highlights on the 3D board.</p>}
        >
          <button
            onClick={() => setShowOverlays((v) => !v)}
            className={`flex h-9 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-bold backdrop-blur ${
              showOverlays
                ? 'border-sky-500/60 bg-sky-950/80 text-sky-200'
                : 'border-zinc-700/80 bg-zinc-950/90 text-zinc-400'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Arcs</span>
          </button>
        </TacticalTooltip>

        <TacticalTooltip
          title="Battle Log"
          body={<p>Open the chronological log of every move, dice roll, part destruction, and Control Zone score this match.</p>}
        >
          <button
            onClick={() => setLogOpen((v) => !v)}
            className={`flex h-9 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-bold backdrop-blur ${
              logOpen
                ? 'border-amber-500/70 bg-amber-950/80 text-amber-200'
                : 'border-zinc-700/80 bg-zinc-950/90 text-zinc-200 hover:border-zinc-500'
            }`}
          >
            <ScrollText className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Log</span>
          </button>
        </TacticalTooltip>

        {!externalState && (
          <TacticalTooltip
            title="GM Manual Override"
            badge="Sandbox"
            body={<p>Practice mode tools: relocate any unit on the board, force stances, adjust VP, or cycle part damage to test blown-off magnetic limbs.</p>}
          >
            <button
              onClick={() => setGmOpen((v) => !v)}
              className={`flex h-9 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-bold backdrop-blur ${
                gmOpen
                  ? 'border-purple-500/70 bg-purple-950/80 text-purple-200'
                  : 'border-zinc-700/80 bg-zinc-950/90 text-zinc-200 hover:border-zinc-500'
              }`}
            >
              <Sliders className="h-3.5 w-3.5" />
            </button>
          </TacticalTooltip>
        )}

        {onToggleMute && audioStatus && (
          <TacticalTooltip
            title={audioStatus.muted ? 'Unmute Audio' : 'Mute Audio'}
            body={<p>Toggle the tactical dark-synth soundtrack and weapon/explosion sound effects.</p>}
          >
            <button
              onClick={onToggleMute}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-700/80 bg-zinc-950/90 text-zinc-200 backdrop-blur hover:border-amber-400"
            >
              {audioStatus.muted ? <VolumeX className="h-4 w-4 text-red-400" /> : <Volume2 className="h-4 w-4 text-amber-400" />}
            </button>
          </TacticalTooltip>
        )}

        {fullScreen && (
          <div className="relative">
            <TacticalTooltip
              title="Game Menu"
              body={<p>Open Battlefield Intel, start a New Skirmish, or switch to Squad Builder, Tutorial Dojo, or Combat Lab.</p>}
            >
              <button
                onClick={() => setNavMenuOpen((v) => !v)}
                className="flex h-9 items-center gap-1 rounded-xl border border-zinc-700/80 bg-zinc-950/90 px-2.5 text-[11px] font-bold text-zinc-200 backdrop-blur hover:border-amber-400"
              >
                <Home className="h-3.5 w-3.5 text-amber-400" />
                <span className="hidden sm:inline">Menu</span>
              </button>
            </TacticalTooltip>
            {navMenuOpen && (
              <div className="absolute right-0 top-11 z-40 w-48 space-y-1 rounded-xl border border-zinc-700 bg-zinc-950/96 p-2 text-xs shadow-2xl backdrop-blur">
                <button
                  onClick={() => {
                    setNavMenuOpen(false);
                    setIntelOpen(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-semibold text-zinc-200 hover:bg-zinc-800"
                >
                  <MapPin className="h-3.5 w-3.5 text-amber-400" /> Battlefield Intel
                </button>
                <button
                  onClick={() => {
                    setNavMenuOpen(false);
                    setShowNewModal(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-semibold text-zinc-200 hover:bg-zinc-800"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-sky-400" /> New Skirmish
                </button>
                {onSwitchScreen && (
                  <>
                    <div className="my-1 border-t border-zinc-800" />
                    <button
                      onClick={() => {
                        setNavMenuOpen(false);
                        onSwitchScreen('builder');
                      }}
                      className="w-full rounded-lg px-2.5 py-1.5 text-left text-zinc-300 hover:bg-zinc-800"
                    >
                      Squad Builder
                    </button>
                    <button
                      onClick={() => {
                        setNavMenuOpen(false);
                        onSwitchScreen('dojo');
                      }}
                      className="w-full rounded-lg px-2.5 py-1.5 text-left text-zinc-300 hover:bg-zinc-800"
                    >
                      Tutorial Dojo
                    </button>
                    <button
                      onClick={() => {
                        setNavMenuOpen(false);
                        onSwitchScreen('sandbox');
                      }}
                      className="w-full rounded-lg px-2.5 py-1.5 text-left text-zinc-300 hover:bg-zinc-800"
                    >
                      Combat Lab
                    </button>
                  </>
                )}
                {onExitToTitle && (
                  <>
                    <div className="my-1 border-t border-zinc-800" />
                    <button
                      onClick={() => {
                        setNavMenuOpen(false);
                        onExitToTitle();
                      }}
                      className="w-full rounded-lg px-2.5 py-1.5 text-left font-bold text-amber-300 hover:bg-zinc-800"
                    >
                      ← Return to Title
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Sequential Non-Combat Event Banner (suppressed while CombatDiceModal is open so they don't overlap) */}
      {!combatModal && <ActionAnnouncementOverlay key={matchNonce} log={state.log} />}

      {/* ========================================================================
          BOTTOM-CENTER SLIM HORIZONTAL XCOM-STYLE ACTION BAR (ZERO SCROLL!)
         ======================================================================== */}

      {/* COMMAND PHASE Bottom Dock */}
      {state.phase === 'command' && !isAiTurn && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-3 left-1/2 z-20 w-[min(96vw,960px)] -translate-x-1/2 rounded-2xl border border-amber-500/45 bg-zinc-950/92 px-4 py-2.5 shadow-2xl backdrop-blur-md"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-amber-300">
                Command Phase ({state.activeTurnSide === 'black' ? 'RDL' : 'UN'})
              </span>
              <span className="text-xs text-zinc-300">
                Pick Ally Drone & tap a <strong className="text-cyan-300">cyan tile</strong> on board, or Pass:
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {eligibleCommandMechs.map((m) => (
                <TacticalTooltip
                  key={m.id}
                  title={`Issuing Mech: ${m.callsign}`}
                  badge={`CMD ×${m.commandTokens}`}
                  body={
                    <p>
                      Has <strong>{m.commandTokens} Command Token(s)</strong> left this round. Select this Mech, pick an allied Drone, then tap any glowing cyan tile to order it to move.
                    </p>
                  }
                >
                  <button
                    onClick={() => setSelectedCommandMechId(m.id)}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${
                      effectiveCommandMech?.id === m.id
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {m.callsign} (×{m.commandTokens})
                  </button>
                </TacticalTooltip>
              ))}

              <span className="mx-0.5 text-zinc-600">→</span>

              {state.units
                .filter((u) => u.kind === 'drone' && !u.destroyed && u.side === state.activeTurnSide)
                .map((d) => (
                  <TacticalTooltip
                    key={d.id}
                    title={`Allied Drone: ${d.callsign}`}
                    badge={d.receivedCommandThisPhase ? 'Moved ✓' : `Move ${d.drone?.move ?? 4}`}
                    body={
                      <p>
                        {d.receivedCommandThisPhase
                          ? 'Already received a Command order this phase (max 1 per Drone per round).'
                          : `Can move up to ${d.drone?.move ?? 4} tiles when ordered by a Mech spending 1 Command Token. Tap this Drone, then click a highlighted cyan tile.`}
                      </p>
                    }
                  >
                    <button
                      disabled={d.receivedCommandThisPhase}
                      onClick={() => setSelectedUnitId(d.id)}
                      className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold disabled:opacity-35 ${
                        selectedDroneForCommand?.id === d.id
                          ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-cyan-500/50'
                      }`}
                    >
                      {d.callsign} {d.receivedCommandThisPhase ? '✓' : `(M${d.drone?.move ?? 4})`}
                    </button>
                  </TacticalTooltip>
                ))}

              <TacticalTooltip
                title="Pass Command Phase"
                body={<p>Finish issuing Drone commands for this side. Once both sides pass, the round moves to Planning Phase (Timing Dials).</p>}
              >
                <button
                  onClick={() => applyAction({ type: 'ISSUE_COMMAND_PASS', side: state.activeTurnSide })}
                  className="ml-2 flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-black uppercase tracking-wider text-zinc-950 hover:bg-amber-400"
                >
                  <Play className="h-3.5 w-3.5" /> Pass Command
                </button>
              </TacticalTooltip>
            </div>
          </div>
        </div>
      )}

      {/* ACTION PHASE Bottom XCOM Action Bar */}
      {state.phase === 'action' && !isAiTurn && activeUnit?.mech && activeUnit.choseStanceThisActivation && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-3 left-1/2 z-20 flex w-[min(97vw,1160px)] -translate-x-1/2 flex-col items-center gap-2"
        >
          {/* Floating Target Quick-Pick Chips (when a weapon is armed) */}
          {armedAction && legalTargets.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-red-500/60 bg-zinc-950/92 px-3 py-1.5 shadow-xl backdrop-blur">
              <span className="text-[10px] font-black uppercase tracking-wider text-red-300">
                Click glowing enemy on board or fire:
              </span>
              {legalTargets.map((t) => {
                const targetU = state.units.find((u) => u.id === t.targetId)!;
                return (
                  <TacticalTooltip
                    key={t.targetId}
                    title={`Fire at ${targetU.callsign}`}
                    badge={`Range ${t.range}`}
                    body={
                      <div className="space-y-1">
                        <p>
                          Fires <strong>{armedAction.action.name}</strong> ({armedAction.action.yellowDice} Yellow / {armedAction.action.redDice} Red d8).
                        </p>
                        {t.backAttack && (
                          <p className="text-red-300">
                            <strong>BACK ATTACK:</strong> Target loses Defensive Stance hollow shields and you may designate hit location!
                          </p>
                        )}
                        {t.terrainProtection && (
                          <p className="text-amber-300">
                            <strong>+2W Terrain Cover:</strong> Intervening obstacle grants the defender +2 White Defense dice.
                          </p>
                        )}
                      </div>
                    }
                  >
                    <button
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
                      className="flex items-center gap-1.5 rounded-lg border border-red-400 bg-red-600/30 px-2.5 py-1 text-xs font-bold text-red-100 hover:bg-red-500/50"
                    >
                      <Crosshair className="h-3.5 w-3.5" /> {targetU.callsign}
                      <span className="font-mono text-[10px] text-red-200">
                        R{t.range}
                        {t.backAttack ? ' BACK' : ''}
                        {t.terrainProtection ? ' +2W' : ''}
                      </span>
                    </button>
                  </TacticalTooltip>
                );
              })}
            </div>
          )}

          {/* Main Horizontal Action Dock */}
          <div className="flex w-full flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-zinc-700/90 bg-zinc-950/92 px-3.5 py-2.5 shadow-[0_14px_50px_rgba(0,0,0,0.85)] backdrop-blur-md">
            {/* Active Mech Identity + Ticks */}
            <div className="flex items-center gap-2.5 border-r border-zinc-800 pr-3">
              {pilotPortraitFor(activeUnit.mech.pilot.name) && (
                <TacticalTooltip
                  title={`Center on ${activeUnit.callsign}`}
                  badge="Key: C"
                  body={<p>Pilot: <strong>{activeUnit.mech.pilot.name}</strong>. Click to focus the 3D camera on this active mech.</p>}
                >
                  <button
                    onClick={() => centerCameraOn(activeUnit.pos)}
                    className="shrink-0 rounded-xl ring-offset-zinc-950 hover:ring-2 hover:ring-amber-400 transition"
                  >
                    <img
                      src={pilotPortraitFor(activeUnit.mech.pilot.name)!}
                      alt={activeUnit.mech.pilot.name}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                      className="h-11 w-11 rounded-xl border border-amber-500/50 object-cover"
                    />
                  </button>
                </TacticalTooltip>
              )}
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-black text-zinc-100">{activeUnit.callsign}</span>
                  <TacticalTooltip
                    title="Open Mech Sheet"
                    body={<p>Inspect {activeUnit.callsign}&apos;s modular parts, Armor/Structure, weapons, and status tokens.</p>}
                  >
                    <button
                      onClick={() => setDossierUnitId(activeUnit.id)}
                      className="rounded bg-zinc-800 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-300 hover:bg-zinc-700"
                    >
                      Sheet
                    </button>
                  </TacticalTooltip>
                </div>
                <div className="mt-0.5 flex items-center gap-2 font-mono text-[11px]">
                  <TacticalTooltip
                    title={`${activeUnit.mech.stance.toUpperCase()} Stance`}
                    body={<p>{STANCE_EXPLANATIONS[activeUnit.mech.stance]}</p>}
                  >
                    <span className="cursor-help text-amber-300 font-bold">{activeUnit.mech.stance.slice(0, 3).toUpperCase()}</span>
                  </TacticalTooltip>
                  <TacticalTooltip
                    title="Link Value (L)"
                    badge={`${activeUnit.mech.linkValue}/${activeUnit.mech.linkMax}`}
                    body={<p>Power & neural sync. At <strong>L ≥ 2</strong> you can toggle <strong>Focus</strong> to reroll weak dice for 1 Link. Use <strong>+1L Stabilize</strong> to recharge.</p>}
                  >
                    <span className="cursor-help text-emerald-300">L{activeUnit.mech.linkValue}/{activeUnit.mech.linkMax}</span>
                  </TacticalTooltip>
                  <TacticalTooltip
                    title="Maneuver Ticks (✖)"
                    badge={`${activeUnit.maneuverTicks} left`}
                    body={<p><strong>✖ Maneuver Tick</strong> is spent to <strong>Move</strong> across tiles or change <strong>Facing (N/E/S/W)</strong>. Each mech gets 1 Maneuver Tick per activation.</p>}
                  >
                    <span className={`cursor-help ${activeUnit.maneuverTicks > 0 ? 'text-sky-300 font-bold' : 'text-zinc-600'}`}>
                      ✖{activeUnit.maneuverTicks}
                    </span>
                  </TacticalTooltip>
                  <TacticalTooltip
                    title="Action Ticks (■)"
                    badge={`${activeUnit.actionTicks} left`}
                    body={<p><strong>■ Action Ticks</strong> power attacks, projectiles, special Move Actions, Stabilize (+1L), and EW Jam. Each mech gets 2 Action Ticks per activation.</p>}
                  >
                    <span className={`cursor-help ${activeUnit.actionTicks > 0 ? 'text-amber-300 font-bold' : 'text-zinc-600'}`}>
                      ■{activeUnit.actionTicks}
                    </span>
                  </TacticalTooltip>
                </div>
              </div>
            </div>

            {/* Horizontal Action Buttons Strip */}
            <div className="flex flex-1 flex-wrap items-center gap-1.5">
              {/* Maneuver + Facing */}
              <TacticalTooltip
                title="Basic Maneuver Move"
                badge="Costs 1 ✖"
                body={
                  <p>
                    Spend your <strong>✖ Maneuver Tick</strong> to move up to{' '}
                    <strong>{getMechManeuverRange(activeUnit)} tiles</strong>
                    {activeUnit.mech.stance === 'mobility' ? ' (doubled by Mobility Stance!)' : ''}. Click this button, then click any glowing blue tile on the board.
                  </p>
                }
                footer={activeUnit.maneuverTicks < 1 ? 'No Maneuver Ticks remaining this activation.' : undefined}
              >
                <button
                  disabled={activeUnit.maneuverTicks < 1 || getMechManeuverRange(activeUnit) <= 0}
                  onClick={() => {
                    setArmedAction(null);
                    setArmedMoveAction(null);
                    setArmedProjectile(null);
                    setManeuverArmed((v) => !v);
                  }}
                  className={`flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition disabled:opacity-30 ${
                    maneuverArmed
                      ? 'border-sky-400 bg-sky-500/25 text-sky-100'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-sky-400'
                  }`}
                >
                  <Compass className="h-3.5 w-3.5 text-sky-400" />
                  {maneuverArmed ? 'Tap Tile' : `Move (${getMechManeuverRange(activeUnit)})`}
                </button>
              </TacticalTooltip>

              {activeUnit.maneuverTicks > 0 && (
                <div className="flex items-center rounded-xl border border-zinc-800 bg-zinc-900 p-0.5">
                  {(['N', 'E', 'S', 'W'] as Facing[]).map((f) => (
                    <TacticalTooltip
                      key={f}
                      title={`Turn to Face ${f === 'N' ? 'North' : f === 'E' ? 'East' : f === 'S' ? 'South' : 'West'}`}
                      badge="Costs 1 ✖"
                      body={
                        <p>
                          Rotates your 90° Front Firing Arc toward <strong>{f}</strong> to line up weapons and protect your rear from Back Attacks.
                        </p>
                      }
                      footer={activeUnit.facing === f ? 'Already facing this direction.' : undefined}
                    >
                      <button
                        disabled={activeUnit.facing === f}
                        onClick={() => applyAction({ type: 'CHANGE_FACING', unitId: activeUnit.id, facing: f })}
                        className="h-8 w-7 rounded-lg font-mono text-[11px] font-bold text-zinc-300 hover:bg-zinc-800 hover:text-amber-300 disabled:bg-amber-500/20 disabled:text-amber-300"
                      >
                        {f}
                      </button>
                    </TacticalTooltip>
                  ))}
                </div>
              )}

              {/* Firing & Melee Weapons */}
              {activeMechActions.map((item, idx) => {
                const check = canMechPerformActionNow(activeUnit, item.action, state);
                const targets = check.legal ? getLegalAttackTargets(activeUnit, item.action, state) : [];
                const isArmed = armedAction?.action.id === item.action.id;
                const lockReason = !check.legal
                  ? check.reason
                  : targets.length === 0
                    ? 'No legal enemy in Range, Front Arc, or Line of Sight.'
                    : null;
                return (
                  <div
                    key={`${item.slot}-${item.action.id}-${idx}`}
                    onMouseEnter={() =>
                      setHoveredWeapon({
                        id: item.action.id,
                        name: item.action.name,
                        range: item.action.range,
                        type: item.action.type,
                        description: item.action.description,
                      })
                    }
                    onMouseLeave={() => setHoveredWeapon(null)}
                    className="inline-flex"
                  >
                    <TacticalTooltip
                      title={item.action.name}
                      badge={`${item.action.type} • ${item.slot.toUpperCase()}`}
                      body={
                        <div className="space-y-1">
                          <p>
                            Rolls <strong className="text-amber-300">{item.action.yellowDice} Yellow (Precision)</strong> &amp;{' '}
                            <strong className="text-red-300">{item.action.redDice} Red (Heavy)</strong> d8 dice at{' '}
                            <strong>{item.action.range === 0 ? 'Adjacent Melee' : `Range ${item.action.range}`}</strong>.
                          </p>
                          {item.action.description && (
                            <p className="text-zinc-300">{item.action.description}</p>
                          )}
                          {lockReason && (
                            <p className="font-semibold text-red-300">Locked: {lockReason}</p>
                          )}
                        </div>
                      }
                      footer={
                        !lockReason
                          ? `Costs 1 ■ Action Tick • ${targets.length} valid target(s) in sight`
                          : 'Costs 1 ■ Action Tick'
                      }
                    >
                      <button
                        disabled={!check.legal || targets.length === 0}
                        onClick={() => {
                          setManeuverArmed(false);
                          setArmedMoveAction(null);
                          setArmedProjectile(null);
                          setArmedAction(isArmed ? null : { slot: item.slot, action: item.action });
                        }}
                        className={`flex h-10 flex-col justify-center rounded-xl border px-3 text-left transition disabled:opacity-30 ${
                          isArmed
                            ? 'border-red-400 bg-red-500/25 text-red-100 ring-1 ring-red-400'
                            : 'border-zinc-700 bg-zinc-900 text-zinc-100 hover:border-amber-400'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-[11px] font-black leading-tight">
                          <Swords className="h-3 w-3 text-amber-400" />
                          <span className="max-w-[130px] truncate">{item.action.name}</span>
                          {targets.length > 0 && (
                            <span className="rounded-full bg-red-500/30 px-1.5 text-[9px] font-mono text-red-200">
                              {targets.length}
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[9px] text-amber-300/90">
                          {item.action.yellowDice}Y/{item.action.redDice}R • R{item.action.range === 0 ? 'Melee' : item.action.range}
                        </div>
                      </button>
                    </TacticalTooltip>
                  </div>
                );
              })}

              {/* Projectiles */}
              {activeMechProjActions.map((item, idx) => {
                const check = canMechPerformActionNow(activeUnit, item.action, state);
                const isArmed = armedProjectile?.action.id === item.action.id;
                const ammoLeft = item.action.ammo ? activeUnit.ammoRemaining[item.action.id] ?? 0 : null;
                return (
                  <div
                    key={`proj-${item.slot}-${idx}`}
                    onMouseEnter={() =>
                      setHoveredWeapon({
                        id: item.action.id,
                        name: item.projectileCard.name,
                        range: item.action.range ?? 6,
                        type: item.action.type,
                        description: item.action.description,
                        isProjectile: true,
                      })
                    }
                    onMouseLeave={() => setHoveredWeapon(null)}
                    className="inline-flex"
                  >
                    <TacticalTooltip
                      title={item.projectileCard.name}
                      badge={`Projectile • R${item.action.range ?? 6}`}
                      body={
                        <div className="space-y-1">
                          <p>
                            Launches a guided ordnance token up to <strong>Range {item.action.range ?? 6}</strong>. In the <strong>Delay Phase</strong> it seeks nearby enemies and detonates for Explosion Damage!
                          </p>
                          {item.action.description && <p className="text-zinc-300">{item.action.description}</p>}
                          {!check.legal && <p className="font-semibold text-red-300">Locked: {check.reason}</p>}
                        </div>
                      }
                      footer={`Costs 1 ■ Action Tick${ammoLeft !== null ? ` • Ammo remaining: ${ammoLeft}` : ''}`}
                    >
                      <button
                        disabled={!check.legal}
                        onClick={() => {
                          setManeuverArmed(false);
                          setArmedAction(null);
                          setArmedMoveAction(null);
                          setArmedProjectile(isArmed ? null : item);
                        }}
                        className={`flex h-10 flex-col justify-center rounded-xl border px-3 text-left transition disabled:opacity-30 ${
                          isArmed
                            ? 'border-orange-400 bg-orange-500/25 text-orange-100'
                            : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-orange-400'
                        }`}
                      >
                        <div className="flex items-center gap-1 text-[11px] font-black leading-tight">
                          <Rocket className="h-3 w-3 text-orange-400" />
                          <span className="max-w-[110px] truncate">{item.projectileCard.name}</span>
                        </div>
                        <div className="font-mono text-[9px] text-orange-300">
                          R{item.action.range ?? 6}{ammoLeft !== null ? ` • ×${ammoLeft}` : ''}
                        </div>
                      </button>
                    </TacticalTooltip>
                  </div>
                );
              })}

              {/* Move Actions */}
              {activeMechMoveActions.map((item, idx) => {
                const check = canMechPerformActionNow(activeUnit, item.action, state);
                const isArmed = armedMoveAction?.action.id === item.action.id;
                return (
                  <TacticalTooltip
                    key={`mv-${item.slot}-${idx}`}
                    title={item.action.name}
                    badge={`Move Action • R${item.action.range}`}
                    body={
                      <div className="space-y-1">
                        <p>
                          Special chassis movement up to <strong>{item.action.range} tiles</strong> using an <strong>■ Action Tick</strong> instead of your Maneuver Tick.
                        </p>
                        {item.action.description && <p className="text-zinc-300">{item.action.description}</p>}
                        {!check.legal && <p className="font-semibold text-red-300">Locked: {check.reason}</p>}
                      </div>
                    }
                    footer="Costs 1 ■ Action Tick"
                  >
                    <button
                      disabled={!check.legal}
                      onClick={() => {
                        setManeuverArmed(false);
                        setArmedAction(null);
                        setArmedProjectile(null);
                        setArmedMoveAction(isArmed ? null : item);
                      }}
                      className={`flex h-10 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-bold disabled:opacity-30 ${
                        isArmed
                          ? 'border-sky-400 bg-sky-500/25 text-sky-100'
                          : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-sky-400'
                      }`}
                    >
                      <Compass className="h-3.5 w-3.5 text-sky-400" />
                      {item.action.name.replace('Basic ', '')} ({item.action.range})
                    </button>
                  </TacticalTooltip>
                );
              })}

              {/* Stabilize & EW Jam */}
              {activeMechCanStabilize && (
                <TacticalTooltip
                  title="Stabilize (+1 Link)"
                  badge="Tactical • 1 ■"
                  body={<p>Spend 1 Action Tick to restore <strong>+1 Link Value</strong> (up to Link Max), fueling Focus rerolls and preventing Shutdown.</p>}
                >
                  <button
                    onClick={() => applyAction({ type: 'PERFORM_STABILIZE', unitId: activeUnit.id })}
                    className="flex h-10 items-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-950/50 px-2.5 text-[11px] font-bold text-emerald-200 hover:border-emerald-400"
                  >
                    <Shield className="h-3.5 w-3.5" /> +1L
                  </button>
                </TacticalTooltip>
              )}
              {activeMechCanEwJam && (
                <TacticalTooltip
                  title="Electronic Warfare Jam"
                  badge="Tactical • 1 ■"
                  body={
                    <p>
                      Triggers an <strong>EW Counter-Roll</strong> using Yellow dice equal to each mech&apos;s Electronic Value. More <strong>⚡ Lightning</strong> wins (then <strong>♦ Light Hits</strong>, ties to initiator) to jam the enemy&apos;s Link or inflict Fragile!
                    </p>
                  }
                >
                  <button
                    onClick={() => {
                      const enemy = state.units.find(
                        (e) => e.kind === 'mech' && !e.destroyed && e.side !== activeUnit.side
                      );
                      if (enemy) applyAction({ type: 'PERFORM_EW_JAM', unitId: activeUnit.id, targetId: enemy.id });
                    }}
                    className="flex h-10 items-center gap-1 rounded-xl border border-cyan-500/40 bg-cyan-950/50 px-2.5 text-[11px] font-bold text-cyan-200 hover:border-cyan-400"
                  >
                    <Radio className="h-3.5 w-3.5" /> Jam
                  </button>
                </TacticalTooltip>
              )}

              {/* Focus Reroll Toggle (only when Link >= 2) */}
              {activeUnit.mech.linkValue >= 2 && (
                <TacticalTooltip
                  title="Focus Reroll"
                  badge="Costs 1 Link"
                  body={
                    <p>
                      When checked, your next attack spends <strong>1 Link Value</strong> (requires L ≥ 2) to automatically reroll blank or inactive Yellow/Red dice for higher penetration odds!
                    </p>
                  }
                >
                  <label className="flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-violet-500/40 bg-violet-950/40 px-2.5 text-[11px] font-bold text-violet-200">
                    <input
                      type="checkbox"
                      checked={attackerFocus}
                      onChange={(e) => setAttackerFocus(e.target.checked)}
                      className="accent-violet-500"
                    />
                    Focus
                  </label>
                </TacticalTooltip>
              )}
            </div>

            {/* End Activation CTA */}
            <TacticalTooltip
              title="End Activation"
              body={<p>Finish {activeUnit.callsign}&apos;s turn (forfeiting any unused ✖ / ■ ticks) and pass control to the next unit in Timing order.</p>}
            >
              <button
                onClick={() => applyAction({ type: 'END_ACTIVATION' })}
                className="h-10 shrink-0 rounded-xl bg-zinc-800 px-4 text-xs font-black uppercase tracking-wider text-zinc-100 hover:bg-amber-500 hover:text-zinc-950 transition"
              >
                End Turn →
              </button>
            </TacticalTooltip>
          </div>
        </div>
      )}

      {/* AUTOMATIC / DELAY / END / GAME OVER Bottom Floating Prompt Card */}
      {(state.phase === 'automatic' || state.phase === 'delay' || state.phase === 'end' || state.phase === 'gameover') && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-4 left-1/2 z-20 flex w-[min(94vw,600px)] -translate-x-1/2 items-center justify-between gap-4 rounded-2xl border border-amber-500/55 bg-zinc-950/94 px-5 py-3.5 shadow-2xl backdrop-blur-md"
        >
          {state.phase === 'automatic' && (
            <>
              <div>
                <div className="text-xs font-black uppercase tracking-wider text-cyan-300">
                  Automatic Phase — Drone Actions
                </div>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Drones fire automatically at the nearest valid enemy in Range & LoS.
                </p>
              </div>
              <button
                onClick={() => applyAction({ type: 'RUN_NEXT_AUTO_DRONE' })}
                className="shrink-0 rounded-xl bg-cyan-500 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-zinc-950 hover:bg-cyan-400"
              >
                {state.activationQueue.length > 0 ? `Run Drone (${state.activationQueue.length})` : 'Advance →'}
              </button>
            </>
          )}

          {state.phase === 'delay' && (
            <>
              <div>
                <div className="text-xs font-black uppercase tracking-wider text-orange-300">
                  Delay Phase — Pending Projectiles ({state.projectiles.length})
                </div>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Missiles seek nearest enemies and detonate with Explosion Damage.
                </p>
              </div>
              <button
                onClick={() => applyAction({ type: 'RESOLVE_DELAY_PHASE' })}
                className="shrink-0 rounded-xl bg-orange-500 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-zinc-950 hover:bg-orange-400"
              >
                Detonate →
              </button>
            </>
          )}

          {state.phase === 'end' && (
            <>
              <div>
                <div className="text-xs font-black uppercase tracking-wider text-amber-300">
                  End Phase — Round {state.round}
                </div>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Check Integrity Loss, flip tokens, score Control Zones (+2 VP), and start Round {state.round + 1}.
                </p>
              </div>
              <button
                onClick={() => applyAction({ type: 'RESOLVE_END_PHASE' })}
                className="shrink-0 rounded-xl bg-gradient-to-r from-amber-500 to-red-500 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-zinc-950 hover:brightness-110"
              >
                Resolve Round →
              </button>
            </>
          )}

          {state.phase === 'gameover' && (
            <>
              <div>
                <div className="text-sm font-black uppercase tracking-widest text-amber-300">
                  Match Complete — {state.winner === 'draw' ? 'DRAW' : `${state.winner?.toUpperCase()} WINS`}
                </div>
                <div className="mt-0.5 font-mono text-xs text-zinc-200">
                  RDL {state.vp.black} VP — UN {state.vp.white} VP
                </div>
              </div>
              <button
                onClick={() => setShowNewModal(true)}
                className="shrink-0 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-black uppercase text-zinc-950 hover:bg-amber-400"
              >
                New Skirmish
              </button>
            </>
          )}
        </div>
      )}

      {/* ========================================================================
          POP-UP DECISION WINDOWS (PLANNING DIALS + STANCE PICKER)
         ======================================================================== */}

      {/* PLANNING PHASE POP-UP WINDOW */}
      {needsPlanningModal && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-amber-500/50 bg-zinc-950/96 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/90 px-5 py-3.5">
              <div>
                <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                  Round {state.round} • Planning Phase — Set Timing Dials
                </span>
                <p className="text-[11px] text-zinc-400">
                  Earlier Timing acts first; ties break by lowest Pilot Initiative.
                </p>
              </div>
              <button
                onClick={() => setPeekBoard(true)}
                className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-[11px] font-bold text-zinc-200 hover:border-amber-400"
              >
                <EyeOff className="h-3.5 w-3.5" /> Peek Board
              </button>
            </div>

            <div className="space-y-3 p-5">
              {(['black', 'white'] as Side[])
                .filter((side) => side !== aiSide)
                .map((side) => (
                  <div key={side} className="space-y-2">
                    <span
                      className={`text-[10px] font-black uppercase tracking-wider ${
                        side === 'black' ? 'text-amber-300' : 'text-sky-300'
                      }`}
                    >
                      {side === 'black' ? 'RDL Core (Black Side)' : 'UN Core (White Side)'}
                    </span>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {state.units
                        .filter((u) => u.kind === 'mech' && !u.destroyed && u.side === side)
                        .map((m) => (
                          <div key={m.id} className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-3">
                            <div className="mb-2 flex items-center justify-between text-xs">
                              <strong className="text-zinc-100">{m.callsign}</strong>
                              <span className="text-[10px] text-zinc-400">{m.mech?.pilot.name}</span>
                            </div>
                            <div className="grid grid-cols-3 gap-1">
                              {TIMING_ORDER.map((t) => {
                                const init = m.mech?.pilot.initiative[t] ?? 9;
                                const selected = m.selectedTiming === t;
                                const info = TIMING_EXPLANATIONS[t];
                                return (
                                  <TacticalTooltip
                                    key={t}
                                    block
                                    title={info?.label ?? t.toUpperCase()}
                                    badge={`#${info?.order ?? ''} • Init ${init}`}
                                    body={
                                      <p>
                                        {info?.desc} Pilot <strong>{m.mech?.pilot.name}</strong> has Initiative{' '}
                                        <strong>{init}</strong> here (lower number breaks ties first).
                                      </p>
                                    }
                                  >
                                    <button
                                      onClick={() => applyAction({ type: 'SET_TIMING_DIAL', unitId: m.id, timing: t })}
                                      className={`w-full rounded-lg border px-1.5 py-1.5 text-[10px] font-bold uppercase transition ${
                                        selected
                                          ? 'border-amber-400 bg-amber-500/25 text-amber-100'
                                          : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                                      }`}
                                    >
                                      {t.slice(0, 4)} <span className="font-mono text-zinc-300">({init})</span>
                                    </button>
                                  </TacticalTooltip>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                ))}
            </div>

            <div className="border-t border-zinc-800 bg-zinc-900/80 px-5 py-3 flex justify-end">
              <button
                onClick={handleLockPlanningWithAi}
                className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-red-600 px-5 py-2.5 text-xs font-black uppercase tracking-wider text-white shadow-lg hover:brightness-110"
              >
                <Check className="h-4 w-4" /> Lock & Reveal Timing Dials
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STANCE PICKER POP-UP WINDOW (Action Phase Step 1) */}
      {needsStanceModal && activeUnit?.mech && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-amber-500/55 bg-zinc-950/96 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/90 px-5 py-3.5">
              <div>
                <div className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                  {activeUnit.callsign} Activating • {activeUnit.selectedTiming?.toUpperCase()} Timing
                </div>
                <h3 className="text-sm font-black text-zinc-100">
                  {activeUnit.mech.stance === 'shutdown'
                    ? 'Mech Shutdown — Select Reboot Stance'
                    : 'Choose Activation Stance'}
                </h3>
              </div>
              <button
                onClick={() => setPeekBoard(true)}
                className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-[11px] font-bold text-zinc-200 hover:border-amber-400"
              >
                <EyeOff className="h-3.5 w-3.5" /> Peek Board
              </button>
            </div>

            <div className="grid gap-3 p-5 sm:grid-cols-3">
              {STANCE_CARDS.map((st) => (
                <TacticalTooltip
                  key={st.id}
                  block
                  title={`${st.title} Stance`}
                  badge="Activation Choice"
                  body={<p>{STANCE_EXPLANATIONS[st.id]}</p>}
                >
                  <button
                    onClick={() =>
                      activeUnit.mech?.stance === 'shutdown'
                        ? applyAction({ type: 'REBOOT_MECH', unitId: activeUnit.id, newStance: st.id })
                        : applyAction({ type: 'CHOOSE_STANCE', unitId: activeUnit.id, stance: st.id })
                    }
                    className={`flex h-full w-full flex-col justify-between rounded-xl border-2 p-3.5 text-left transition ${st.accent}`}
                  >
                    <div className="text-sm font-black uppercase tracking-wider">
                      {activeUnit.mech?.stance === 'shutdown' ? `Reboot → ${st.title}` : st.title}
                    </div>
                    <p className="mt-2 text-[11px] leading-snug opacity-85">{st.summary}</p>
                  </button>
                </TacticalTooltip>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================
          SLIDE-OVER DRAWERS & ON-DEMAND MODALS
         ======================================================================== */}

      {/* Battle Log Drawer */}
      {logOpen && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-20 right-3 top-16 z-30 flex w-80 max-w-[90vw] flex-col rounded-2xl border border-zinc-700 bg-zinc-950/95 shadow-2xl backdrop-blur"
        >
          <div className="flex items-center justify-between border-b border-zinc-800 px-3.5 py-2.5">
            <span className="text-xs font-black uppercase tracking-wider text-amber-300">Battle Log</span>
            <button onClick={() => setLogOpen(false)} className="text-zinc-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5 text-[11px]">
            {[...state.log].reverse().map((e) => (
              <div key={e.seq} className="rounded-lg border border-zinc-800/80 bg-zinc-900/70 p-2">
                <div className="flex items-center justify-between text-[10px] text-zinc-500">
                  <span className="font-mono font-bold text-amber-400">
                    R{e.round} {e.phase.toUpperCase()}
                  </span>
                  <span>#{e.seq}</span>
                </div>
                <div className="mt-0.5 font-semibold text-zinc-200">{e.headline}</div>
                <div className="text-zinc-400">{e.detail}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* GM Manual Override Drawer */}
      {gmOpen && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-20 right-3 top-16 z-30 flex w-80 max-w-[90vw] flex-col rounded-2xl border border-purple-500/50 bg-zinc-950/95 shadow-2xl backdrop-blur"
        >
          <div className="flex items-center justify-between border-b border-zinc-800 px-3.5 py-2.5">
            <span className="text-xs font-black uppercase tracking-wider text-purple-300">GM Manual Override</span>
            <button onClick={() => setGmOpen(false)} className="text-zinc-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto p-3 text-xs">
            <div>
              <label htmlFor="gm-unit-select" className="mb-1 block text-[10px] uppercase text-zinc-400">
                Selected Unit
              </label>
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

            <div className="grid grid-cols-2 gap-1.5 border-t border-zinc-800 pt-2">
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

      {/* Simultaneous Speed (Timing) Dial Flip-Reveal Modal (right after Planning Phase lock-in!) */}
      {dialRevealRound !== null && state.phase === 'action' && orderedDialEntries.length > 0 && (
        <TimingDialRevealModal
          round={dialRevealRound}
          entries={orderedDialEntries}
          portraitFor={pilotPortraitFor}
          onContinue={() => setDialRevealRound(null)}
        />
      )}

      {/* Animated Combat & d8 Dice Resolution Modal */}
      {combatModal && (
        <CombatDiceModal
          payload={combatModal}
          autoAdvance={autoAdvanceDice}
          onToggleAutoAdvance={handleToggleAutoAdvance}
          onDismiss={handleDismissCombatModal}
        />
      )}

      {/* On-Demand Unit Stats / Dossier Window */}
      {dossierUnit && (
        <UnitDossierModal
          unit={dossierUnit}
          portraitUrl={pilotPortraitFor(dossierUnit.mech?.pilot.name)}
          onClose={() => setDossierUnitId(null)}
        />
      )}

      {/* On-Demand Battlefield Intel Window */}
      {intelOpen && (
        <BattlefieldIntelModal
          state={state}
          onInspectUnit={(u) => setDossierUnitId(u.id)}
          onClose={() => setIntelOpen(false)}
        />
      )}

      {/* New Match Modal */}
      {showNewModal && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-zinc-700 bg-zinc-900 p-5 shadow-2xl">
            <h3 className="text-sm font-black uppercase tracking-wider text-amber-300">Configure New Skirmish</h3>
            <p className="text-xs text-zinc-400">
              Starting a new match replaces your current autosaved game.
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
                className="min-h-[44px] rounded-xl border border-amber-500/60 bg-amber-500/20 text-xs font-bold text-amber-200 hover:bg-amber-500/30"
              >
                Deploy: Alley
              </button>
              <button
                onClick={() => startFreshMatch('crossroads')}
                className="min-h-[44px] rounded-xl border border-sky-500/60 bg-sky-500/20 text-xs font-bold text-sky-200 hover:bg-sky-500/30"
              >
                Deploy: Crossroads
              </button>
            </div>

            <button
              onClick={() => setShowNewModal(false)}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 py-2 text-xs font-semibold text-zinc-400 hover:text-white"
            >
              Cancel — Keep Current Match
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
