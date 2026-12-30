import { useMemo, useRef } from 'react';
import { Bot, Dices, Flame, GraduationCap, Grid3x3, Play, Volume2, VolumeX, Wrench } from 'lucide-react';
import { audio, type AudioStatusSnapshot } from '../audio/audio';
import { loadMatchEnvelope } from '../engine/game';
import { RELEASE } from '../release';
import { useModelsReady } from '../scene/models';

export type TitleNavTarget =
  | 'continue'
  | 'skirmish-ai-rdl'
  | 'skirmish-ai-un'
  | 'hotseat'
  | 'builder'
  | 'dojo'
  | 'sandbox';

interface TitleScreenProps {
  onSelect: (target: TitleNavTarget) => void;
  audioStatus: AudioStatusSnapshot;
  onToggleMute: () => void;
}

/**
 * Bespoke Gritty Lunar Obsidian Title & Briefing Screen.
 * - KB Rule 39: Real `<img>` backdrop (never CSS relative var URL) at rich clarity.
 * - KB Rule 22: Continue banner naming exact Round, Phase, Score, and saved time.
 * - KB Rule 26: Shows 3D miniature preload progress so models never flash placeholders.
 * - KB Rule 42: Prominent `[data-testid="release-version-badge"]` above the fold.
 */
export function TitleScreen({ onSelect, audioStatus, onToggleMute }: TitleScreenProps) {
  const saved = useMemo(() => loadMatchEnvelope(), []);
  const modelsReady = useModelsReady();
  const wasUnlockedOnPointerDown = useRef(false);

  return (
    <div className="relative flex min-h-dvh w-full flex-col justify-between overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Real <img> Key Art Backdrop (KB Rule 39 — bright & unmistakable) */}
      <img
        src="./art/title-key-art.webp"
        alt="Lunar obsidian mech skirmish battlefield"
        onError={(e) => {
          (e.currentTarget as HTMLImageElement).style.display = 'none';
        }}
        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-72"
      />
      {/* Balanced Cinematic Vignette so Key Art stays vivid while cards stay crisp */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-zinc-950/55 via-zinc-950/35 to-zinc-950/88" />

      {/* Top Bar */}
      <header className="relative z-10 mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-5 pt-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-amber-500 to-red-600 shadow-lg shadow-amber-900/40">
            <Flame className="h-5 w-5 text-white" />
          </div>
          <span
            data-testid="release-version-badge"
            className="rounded-full border border-amber-400/55 bg-zinc-950/85 px-3 py-1 font-mono text-xs font-bold text-amber-300 shadow backdrop-blur"
          >
            v{RELEASE.version} · {RELEASE.title}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onPointerDown={() => {
              wasUnlockedOnPointerDown.current = audioStatus.unlocked;
            }}
            onClick={() => {
              if (!wasUnlockedOnPointerDown.current) {
                void audio.wake();
                void audio.playSfx('ui-click');
              } else {
                onToggleMute();
              }
            }}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-700/80 bg-zinc-950/85 px-3 py-1.5 text-xs font-bold text-zinc-200 backdrop-blur hover:border-amber-400 hover:text-amber-200"
          >
            {audioStatus.muted ? (
              <VolumeX className="h-3.5 w-3.5 text-red-400" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-amber-400" />
            )}
            {audioStatus.muted ? 'Audio Muted' : audioStatus.unlocked ? 'Music Active' : 'Enable Music & SFX'}
          </button>

          <a
            href="./sounds.html"
            className="flex items-center gap-1.5 rounded-lg border border-zinc-700/80 bg-zinc-950/85 px-3 py-1.5 text-xs font-bold text-zinc-200 backdrop-blur hover:border-amber-400 hover:text-amber-200"
          >
            Sound Room
          </a>
        </div>
      </header>

      {/* Center Hero & Mission Controls */}
      <main className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center px-5 py-8 text-center">
        {/* Faction Emblems */}
        <div className="mb-4 flex items-center gap-4">
          <img
            src="./art/rdl-emblem.webp"
            alt="RDL Faction Emblem"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
            className="h-14 w-14 rounded-xl border-2 border-amber-500/70 object-cover shadow-lg shadow-amber-950/60"
          />
          <span className="font-mono text-xs font-black uppercase tracking-[0.35em] text-zinc-200 drop-shadow">VS</span>
          <img
            src="./art/un-emblem.webp"
            alt="UN Faction Emblem"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
            className="h-14 w-14 rounded-xl border-2 border-sky-400/70 object-cover shadow-lg shadow-sky-950/60"
          />
        </div>

        <h1 className="text-3xl font-black uppercase tracking-[0.18em] text-zinc-50 drop-shadow-[0_4px_20px_rgba(0,0,0,0.95)] sm:text-5xl">
          EMBER: OBSIDIAN PROTOCOL
        </h1>
        <p className="mt-2 max-w-2xl text-sm font-medium text-zinc-200 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
          3D Lunar Diorama Tactical Trainer — Official Rulebook v1.0 • RDL Core vs. UN Core
        </p>

        {!modelsReady.ready && modelsReady.total > 0 && (
          <div className="mt-3 rounded-full border border-amber-500/40 bg-zinc-950/85 px-3 py-1 font-mono text-[11px] text-amber-300 backdrop-blur">
            Loading 3D Miniatures {modelsReady.loaded}/{modelsReady.total}…
          </div>
        )}

        {/* KB Rule 22: Continue Match Card if Autosave Exists */}
        {saved.envelope && (
          <button
            onClick={() => onSelect('continue')}
            className="mt-5 flex w-full max-w-xl items-center justify-between gap-4 rounded-xl border-2 border-amber-400/80 bg-zinc-950/88 px-5 py-3.5 text-left shadow-2xl shadow-amber-950/50 backdrop-blur hover:bg-amber-500/20 transition"
          >
            <div>
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-300">
                <Play className="h-4 w-4 fill-amber-300" /> Continue Match in Progress
              </div>
              <div className="mt-1 text-xs text-zinc-200">
                Round {saved.envelope.state.round}/{saved.envelope.state.maxRounds} •{' '}
                {saved.envelope.state.phase.toUpperCase()} • RDL {saved.envelope.state.vp.black} VP vs UN{' '}
                {saved.envelope.state.vp.white} VP ({saved.envelope.state.scenarioId.toUpperCase()})
              </div>
              <div className="mt-0.5 text-[10px] text-zinc-400">
                Saved {new Date(saved.envelope.savedAt).toLocaleString()}
              </div>
            </div>
            <span className="shrink-0 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-black uppercase text-zinc-950">
              Resume
            </span>
          </button>
        )}

        {/* Primary Play Cards */}
        <div className="mt-6 grid w-full max-w-4xl grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <button
            onClick={() => onSelect('skirmish-ai-rdl')}
            className="group flex min-h-[96px] flex-col justify-between rounded-xl border border-amber-500/60 bg-zinc-950/80 p-4 text-left backdrop-blur-md hover:border-amber-400 hover:bg-amber-500/20 transition"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-amber-300">Skirmish vs. AI (RDL)</span>
              <Bot className="h-4 w-4 text-amber-400" />
            </div>
            <p className="text-xs text-zinc-200">Lead RDL Core heavy armor & railguns against Tactical UN AI.</p>
          </button>

          <button
            onClick={() => onSelect('skirmish-ai-un')}
            className="group flex min-h-[96px] flex-col justify-between rounded-xl border border-sky-500/60 bg-zinc-950/80 p-4 text-left backdrop-blur-md hover:border-sky-400 hover:bg-sky-500/20 transition"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-sky-300">Skirmish vs. AI (UN)</span>
              <Bot className="h-4 w-4 text-sky-400" />
            </div>
            <p className="text-xs text-zinc-200">Lead UN Core snipers, pile bunkers & drones against RDL AI.</p>
          </button>

          <button
            onClick={() => onSelect('hotseat')}
            className="group flex min-h-[96px] flex-col justify-between rounded-xl border border-zinc-700/80 bg-zinc-950/80 p-4 text-left backdrop-blur-md hover:border-zinc-500 hover:bg-zinc-900/90 transition"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-zinc-100">Solo Hotseat / 2P</span>
              <Grid3x3 className="h-4 w-4 text-zinc-300" />
            </div>
            <p className="text-xs text-zinc-300">Command both squads with infinite Undo & GM Override.</p>
          </button>

          <button
            onClick={() => onSelect('dojo')}
            className="group flex min-h-[96px] flex-col justify-between rounded-xl border border-emerald-500/50 bg-zinc-950/80 p-4 text-left backdrop-blur-md hover:border-emerald-400 hover:bg-emerald-500/20 transition"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-emerald-300">Tutorial Dojo</span>
              <GraduationCap className="h-4 w-4 text-emerald-400" />
            </div>
            <p className="text-xs text-zinc-200">Anatomy & Board Tour + 5 hands-on tactical rule drills.</p>
          </button>

          <button
            onClick={() => onSelect('builder')}
            className="group flex min-h-[96px] flex-col justify-between rounded-xl border border-zinc-700/80 bg-zinc-950/80 p-4 text-left backdrop-blur-md hover:border-amber-400/70 hover:bg-zinc-900/90 transition"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-zinc-100">Squad Builder</span>
              <Wrench className="h-4 w-4 text-amber-300" />
            </div>
            <p className="text-xs text-zinc-300">Assemble modular 5-part Mechs in 3D & deploy custom rosters.</p>
          </button>

          <button
            onClick={() => onSelect('sandbox')}
            className="group flex min-h-[96px] flex-col justify-between rounded-xl border border-zinc-700/80 bg-zinc-950/80 p-4 text-left backdrop-blur-md hover:border-red-400/70 hover:bg-zinc-900/90 transition"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-zinc-100">Combat & Dice Lab</span>
              <Dices className="h-4 w-4 text-red-400" />
            </div>
            <p className="text-xs text-zinc-300">Test weapons, stances, Surplus Damage, EW & 1,500-trial odds.</p>
          </button>
        </div>

        {/* Featured Pilot Roster Preview Strip */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {[
            { name: 'Misty', role: 'RDL Commander', img: './art/pilot-misty.webp', border: 'border-amber-500/50' },
            { name: 'Spike', role: 'RDL Marksman', img: './art/pilot-spike.webp', border: 'border-amber-500/50' },
            { name: 'Quartz', role: 'UN Sniper', img: './art/pilot-quartz.webp', border: 'border-sky-400/50' },
            { name: 'Panzer', role: 'UN Breacher', img: './art/pilot-panzer.webp', border: 'border-sky-400/50' },
          ].map((p) => (
            <div
              key={p.name}
              className={`flex items-center gap-2 rounded-lg border ${p.border} bg-zinc-950/82 pr-3 overflow-hidden backdrop-blur`}
            >
              <img
                src={p.img}
                alt={p.name}
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
                className="h-10 w-10 object-cover"
              />
              <div className="text-left">
                <div className="text-[11px] font-bold text-zinc-100">{p.name}</div>
                <div className="text-[9px] text-zinc-400">{p.role}</div>
              </div>
            </div>
          ))}
        </div>
      </main>

      {/* Footer Notice (KB Rule 3: Mallet IP posture) */}
      <footer className="relative z-10 border-t border-zinc-800/70 bg-zinc-950/85 px-5 py-3 text-center text-[11px] text-zinc-400 backdrop-blur">
        Unofficial, non-commercial fan project by <strong>evilgouki</strong>. <em>Ember: Obsidian Protocol</em> rules & IP © Beijing Queti Technology Co., Ltd. Autosaves are stored locally per browser origin.
      </footer>
    </div>
  );
}
