import { useState } from 'react';
import { ArrowRight, BookOpen, CheckCircle2, GraduationCap, RotateCcw, Shield } from 'lucide-react';
import { audio } from '../audio/audio';
import {
  DOJO_LESSONS,
  loadDojoProgress,
  markDojoLessonComplete,
  type DojoLesson,
} from '../engine/dojo';
import type { GameState } from '../engine/game';
import { TabletopView } from './TabletopView';

const ANATOMY_CARDS = [
  {
    title: 'Armor vs. Structure (NOT HP!)',
    badge: 'White d8 Dice',
    detail:
      'Every Mech Part has an Armor Value (White Dice rolled to defend). If even 1 Hit gets past Armor & Dodge, PENETRATION happens! Parts with Structure gain a Damaged Token (switching defense from Armor to Structure); Parts with no Structure—or already Damaged—are DESTROYED immediately!',
  },
  {
    title: 'Custom d8 Dice & Stance Synergy',
    badge: 'OFF / DEF / MOB',
    detail:
      'Yellow d8 rolls Light Hits (♦, blocked by Armor 🛡 or Dodge ↪). Red d8 rolls Heavy Hits (✸, blocked ONLY by Dodge ↪!). OFF Stance activates hollow Yellow/Red hits; DEF Stance activates hollow White double-shields (⛨⛨); MOB Stance adds Blue Dodge dice and doubles Maneuver range!',
  },
  {
    title: 'Timing Dials & Ascending Initiative',
    badge: 'Planning Phase',
    detail:
      'Each round, every Mech picks 1 of 6 Timings: Swift → Melee → Projectile → Firing → Movement → Tactical. Earlier Timings ALWAYS go first; ties break by Pilot Initiative (LOWEST number acts first!). Your Starting Action MUST match your chosen Timing.',
  },
  {
    title: 'The Strict Tick Pool (✖ ■ ■)',
    badge: 'Action Phase',
    detail:
      'Every Mech gets 1 Maneuver Tick (✖) + 2 Action Ticks (■■). You MUST spend Maneuver BEFORE spending Action Ticks. Short Action = 1■, Medium = 2■■, Long = ✖■■ (no Maneuver). After your Starting Action, a second Short Action can be ANY Timing!',
  },
  {
    title: 'Link Dial, Focus & Shutdown',
    badge: 'Pilot Control',
    detail:
      'Spend 1 Link Value (Focus) to reroll any Attack, Defense, EW, or Black Die—but you CANNOT self-spend Link to 0 (must have ≥ 2 Link). Losing a non-Torso Part or taking Concussion drops Link by 1; hitting 0 Link forces immediate SHUTDOWN Stance!',
  },
  {
    title: '12×12 Board, Terrain & Control Zones',
    badge: 'Board Tour',
    detail:
      'Range is orthogonal Manhattan Large Grids; Adjacency is all 8 neighbors (R--). 3" Buildings/Walls block Line of Sight; 2" Walls grant +2W Terrain Protection (unless Attacker is in Contact!); 1" Containers can be Crushed by Large Mechs. Control Zones score +2 VP/round starting Round 2!',
  },
];

export function TutorialDojo({
  onAudioEvent,
}: {
  onAudioEvent?: (entry: GameState['log'][number]) => void;
}) {
  const [completed, setCompleted] = useState<string[]>(() => loadDojoProgress());
  const [activeLesson, setActiveLesson] = useState<DojoLesson>(DOJO_LESSONS[0]);
  const [scenarioState, setScenarioState] = useState<GameState | null>(null);
  const [lessonCleared, setLessonCleared] = useState(false);

  const openLesson = (lesson: DojoLesson) => {
    void audio.playSfx('ui-click');
    setActiveLesson(lesson);
    setLessonCleared(completed.includes(lesson.id));
    if (lesson.kind === 'scenario' && lesson.buildState) {
      setScenarioState(lesson.buildState());
    } else {
      setScenarioState(null);
    }
  };

  const handleCompleteLesson = (id: string) => {
    void audio.playSfx('stance');
    const next = markDojoLessonComplete(id);
    setCompleted(next);
    setLessonCleared(true);
  };

  const handleScenarioUpdate = (nextState: GameState) => {
    setScenarioState(nextState);
    if (activeLesson.checkComplete && activeLesson.checkComplete(nextState) && !lessonCleared) {
      handleCompleteLesson(activeLesson.id);
    }
  };

  const nextLesson = DOJO_LESSONS.find((l) => l.number === activeLesson.number + 1) ?? null;

  return (
    <div className="flex min-h-[calc(100dvh-57px)] flex-col bg-zinc-950">
      {/* Lesson Selector Strip */}
      <div className="border-b border-zinc-800 bg-zinc-900/90 px-4 py-2.5">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GraduationCap className="h-4 w-4 text-amber-400" />
            <span className="text-xs font-black uppercase tracking-wider text-zinc-100">
              Tactical Training Dojo ({completed.length}/{DOJO_LESSONS.length})
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {DOJO_LESSONS.map((l) => {
              const done = completed.includes(l.id);
              const isActive = l.id === activeLesson.id;
              return (
                <button
                  key={l.id}
                  onClick={() => openLesson(l)}
                  className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                    isActive
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : done
                        ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300 hover:border-emerald-400'
                        : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {done && <CheckCircle2 className="h-3 w-3 text-emerald-400" />}
                  <span>L{l.number}: {l.title.split('&')[0].trim()}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Lesson 1: Visual Anatomy & Interactive 12×12 Board Tour (KB Rule 38) */}
      {activeLesson.kind === 'anatomy' ? (
        <div className="mx-auto max-w-5xl space-y-5 p-4 lg:p-6">
          <div className="rounded-xl border border-amber-500/40 bg-gradient-to-br from-zinc-900 to-zinc-950 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-widest text-amber-400">
                  Lesson 1 • {activeLesson.ruleRef}
                </span>
                <h2 className="mt-0.5 text-lg font-black text-zinc-100">{activeLesson.title}</h2>
                <p className="text-xs text-zinc-400">{activeLesson.subtitle}</p>
              </div>
              <button
                onClick={() => {
                  handleCompleteLesson(activeLesson.id);
                  if (nextLesson) openLesson(nextLesson);
                }}
                className="flex min-h-[42px] items-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-600 to-red-600 px-4 text-xs font-bold uppercase tracking-wider text-white hover:from-amber-500 hover:to-red-500"
              >
                Start Hands-On Drills <ArrowRight className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 rounded-lg border border-zinc-800 bg-zinc-950/80 p-3 text-xs leading-relaxed text-amber-200/90">
              <strong className="text-amber-300">Coach Tip:</strong> {activeLesson.coachTip}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {ANATOMY_CARDS.map((c) => (
              <div key={c.title} className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-zinc-100">
                    <BookOpen className="h-3.5 w-3.5 text-amber-400" />
                    {c.title}
                  </h3>
                  <span className="rounded bg-zinc-950 border border-zinc-700 px-2 py-0.5 font-mono text-[10px] text-amber-300">
                    {c.badge}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-zinc-300">{c.detail}</p>
              </div>
            ))}
          </div>

          {/* Interactive Board Terrain & Stance Legend */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-4">
            <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-sky-300">
              <Shield className="h-4 w-4" /> Quick Tabletop Reference Legend
            </h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-xs">
              <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2.5">
                <div className="font-bold text-red-400">OFFENSIVE (Red Ring)</div>
                <p className="mt-0.5 text-[11px] text-zinc-400">Activates hollow Yellow/Red attack hits. Best when firing or finishing targets.</p>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2.5">
                <div className="font-bold text-amber-400">DEFENSIVE (Amber Ring)</div>
                <p className="mt-0.5 text-[11px] text-zinc-400">Activates hollow White double-shields (⛨⛨). Crushes Yellow Light-Hit guns.</p>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2.5">
                <div className="font-bold text-sky-400">MOBILITY (Cyan Ring)</div>
                <p className="mt-0.5 text-[11px] text-zinc-400">Doubles Maneuver Range (×2) & adds Blue Dodge dice to evade Red Heavy Hits!</p>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Lessons 2–6: Deterministic Real-Engine 3D Tabletop Drills */
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Floating Coach Banner */}
          <div
            className={`border-b px-4 py-2.5 text-xs ${
              lessonCleared
                ? 'border-emerald-500/50 bg-emerald-950/40 text-emerald-100'
                : 'border-amber-500/40 bg-amber-950/30 text-amber-100'
            }`}
          >
            <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 font-black uppercase tracking-wider">
                  {lessonCleared && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
                  <span>
                    Lesson {activeLesson.number}: {activeLesson.title} {lessonCleared ? '— COMPLETED!' : ''}
                  </span>
                  <span className="font-mono text-[10px] font-normal opacity-75">({activeLesson.ruleRef})</span>
                </div>
                <p className="text-zinc-200">{activeLesson.objective}</p>
                <p className="text-[11px] text-zinc-400">Tip: {activeLesson.coachTip}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => openLesson(activeLesson)}
                  className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-[11px] font-bold text-zinc-200 hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Replay
                </button>
                {nextLesson && (
                  <button
                    onClick={() => openLesson(nextLesson)}
                    className="flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-amber-500"
                  >
                    Next Lesson <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {scenarioState && (
            <TabletopView
              externalState={scenarioState}
              onExternalStateChange={handleScenarioUpdate}
              onAudioEvent={onAudioEvent}
              disableAutosave
            />
          )}
        </div>
      )}
    </div>
  );
}
