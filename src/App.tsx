import { useEffect, useState } from 'react';
import { Dices, Flame, GraduationCap, Grid3x3, Home, Volume2, VolumeX, Wrench } from 'lucide-react';
import { audio, type AudioStatusSnapshot } from './audio/audio';
import { clearSavedMatch, type GameLogEntry, type GameMode } from './engine/game';
import type { StarterSquad } from './engine/types';
import { RELEASE } from './release';
import { preloadAllModels } from './scene/models';
import { CombatSandbox } from './ui/CombatSandbox';
import { SquadBuilder } from './ui/SquadBuilder';
import { TabletopView } from './ui/TabletopView';
import { TitleScreen, type TitleNavTarget } from './ui/TitleScreen';
import { TutorialDojo } from './ui/TutorialDojo';

type AppMode = 'title' | 'tabletop' | 'builder' | 'dojo' | 'sandbox';

export function App() {
  const [mode, setMode] = useState<AppMode>('title');
  const [tabletopInitMode, setTabletopInitMode] = useState<GameMode>('vs-ai-rdl');
  const [freshNonce, setFreshNonce] = useState(0);
  const [pendingSquad, setPendingSquad] = useState<StarterSquad | null>(null);
  const [audioStatus, setAudioStatus] = useState<AudioStatusSnapshot>(() => audio.getStatus());
  const [audioDrawerOpen, setAudioDrawerOpen] = useState(false);

  // Preload all sculpted 3D GLB miniatures & terrain at startup (KB Rule 26)
  useEffect(() => {
    preloadAllModels();
  }, []);

  // Subscribe to live audio state (unlocked / muted / playing track)
  useEffect(() => {
    return audio.subscribe(() => setAudioStatus(audio.getStatus()));
  }, []);

  // Adaptive Music Director driven by active screen
  useEffect(() => {
    if (mode === 'tabletop' || mode === 'dojo') {
      void audio.playMusic('battle');
    } else {
      void audio.playMusic('briefing');
    }
  }, [mode]);

  const handleToggleMute = () => {
    void audio.wake();
    audio.setMuted(!audioStatus.muted);
  };

  const handleAudioEvent = (entry: GameLogEntry) => {
    if (entry.phase === 'gameover') {
      void audio.playMusic('victory');
      return;
    }
    if (entry.kind === 'attack' || entry.kind === 'drone') {
      const w = entry.weaponKind ?? 'rifle';
      if (w === 'railgun') void audio.playSfx('railgun');
      else if (w === 'melee') void audio.playSfx('melee');
      else void audio.playSfx('rifle');
      window.setTimeout(() => {
        void audio.playSfx(entry.penetrated ? 'penetration' : 'armor-block');
      }, 240);
    } else if (entry.kind === 'projectile') {
      void audio.playSfx(entry.weaponKind === 'explosion' ? 'explosion' : 'missile');
    } else if (entry.kind === 'ew') {
      void audio.playSfx('ew-jam');
    } else if (entry.kind === 'stance') {
      void audio.playSfx('stance');
    } else if (entry.kind === 'move') {
      void audio.playSfx('move');
    } else if (entry.kind === 'phase') {
      void audio.playSfx('ui-click');
    }
  };

  const handleTitleSelect = (target: TitleNavTarget) => {
    void audio.wake();
    void audio.playSfx('ui-click');
    if (target === 'continue') {
      setFreshNonce(0);
      setMode('tabletop');
    } else if (target === 'skirmish-ai-rdl') {
      clearSavedMatch();
      setTabletopInitMode('vs-ai-rdl');
      setFreshNonce((n) => n + 1);
      setMode('tabletop');
    } else if (target === 'skirmish-ai-un') {
      clearSavedMatch();
      setTabletopInitMode('vs-ai-un');
      setFreshNonce((n) => n + 1);
      setMode('tabletop');
    } else if (target === 'hotseat') {
      clearSavedMatch();
      setTabletopInitMode('hotseat');
      setFreshNonce((n) => n + 1);
      setMode('tabletop');
    } else {
      setMode(target);
    }
  };

  const handleDeployCustomSquad = (squad: StarterSquad) => {
    void audio.wake();
    void audio.playSfx('ui-click');
    setPendingSquad(squad);
    setFreshNonce(0);
    setMode('tabletop');
  };

  if (mode === 'title') {
    return (
      <TitleScreen
        onSelect={handleTitleSelect}
        audioStatus={audioStatus}
        onToggleMute={handleToggleMute}
      />
    );
  }

  if (mode === 'tabletop') {
    return (
      <div className="h-dvh w-screen overflow-hidden bg-zinc-950 text-zinc-100">
        <TabletopView
          key={`tt-${freshNonce}`}
          fullScreen
          initialMode={tabletopInitMode}
          forceFreshLaunch={freshNonce}
          customDeployedSquad={pendingSquad}
          onConsumedCustomSquad={() => setPendingSquad(null)}
          onAudioEvent={handleAudioEvent}
          onExitToTitle={() => {
            void audio.playSfx('ui-click');
            setMode('title');
          }}
          onSwitchScreen={(target) => {
            void audio.playSfx('ui-click');
            setMode(target);
          }}
          audioStatus={audioStatus}
          onToggleMute={handleToggleMute}
        />
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-zinc-950 text-zinc-100">
      {/* Top Navigation Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/90 bg-zinc-950/95 backdrop-blur">
        <div className="mx-auto flex flex-wrap items-center justify-between gap-2 px-4 py-2 lg:px-5">
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => {
                void audio.wake();
                void audio.playSfx('ui-click');
                setMode('title');
              }}
              aria-label="Return to Title Screen"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-amber-500 to-red-600 shadow-lg shadow-amber-900/30 hover:brightness-110 transition"
            >
              <Flame className="h-4 w-4 text-white" />
            </button>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-sm font-black uppercase tracking-widest text-zinc-100">
                  EMBER: Obsidian Protocol
                </h1>
                <span
                  data-testid="release-version-badge"
                  className="rounded-full border border-amber-500/45 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300"
                >
                  v{RELEASE.version} · {RELEASE.title}
                </span>
              </div>
            </div>
          </div>

          <div className="relative flex flex-wrap items-center gap-1.5">
            <nav className="flex flex-wrap items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 p-1">
              <button
                onClick={() => {
                  void audio.wake();
                  void audio.playSfx('ui-click');
                  setMode('title');
                }}
                className="flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-bold text-zinc-400 hover:text-zinc-200"
              >
                <Home className="h-3.5 w-3.5" />
              </button>
              {[
                { id: 'tabletop' as const, label: '3D Tabletop', icon: Grid3x3 },
                { id: 'builder' as const, label: 'Squad Builder', icon: Wrench },
                { id: 'dojo' as const, label: 'Tutorial Dojo', icon: GraduationCap },
                { id: 'sandbox' as const, label: 'Combat Lab', icon: Dices },
              ].map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    onClick={() => {
                      void audio.wake();
                      void audio.playSfx('ui-click');
                      setMode(tab.id);
                    }}
                    className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-bold transition ${
                      mode === tab.id
                        ? 'bg-amber-500/20 text-amber-200 border border-amber-500/50'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" /> {tab.label}
                  </button>
                );
              })}
            </nav>

            <button
              onClick={() => {
                void audio.wake();
                setAudioDrawerOpen((v) => !v);
              }}
              aria-label={audioStatus.muted ? 'Audio Muted' : 'Audio Controls'}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-[11px] font-bold text-zinc-300 hover:border-amber-400 hover:text-amber-300"
            >
              {audioStatus.muted ? (
                <VolumeX className="h-4 w-4 text-red-400" />
              ) : (
                <Volume2 className="h-4 w-4 text-amber-400" />
              )}
              <span className="hidden sm:inline">
                {audioStatus.muted ? 'Muted' : audioStatus.unlocked ? 'Audio On' : 'Enable Audio'}
              </span>
            </button>

            {audioDrawerOpen && (
              <div className="absolute right-0 top-10 z-50 w-64 rounded-xl border border-zinc-700 bg-zinc-950/95 p-3 shadow-2xl backdrop-blur">
                <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
                  <span className="text-[11px] font-black uppercase tracking-wider text-zinc-200">Audio Mixer</span>
                  <button
                    onClick={handleToggleMute}
                    className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                      audioStatus.muted
                        ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                        : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    }`}
                  >
                    {audioStatus.muted ? 'Unmute' : 'Mute All'}
                  </button>
                </div>
                <div className="mt-2.5 space-y-2.5 text-[11px]">
                  <label className="block">
                    <div className="flex justify-between text-zinc-400 mb-1">
                      <span>Music</span>
                      <span className="font-mono text-amber-300">{Math.round(audioStatus.musicVolume * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(audioStatus.musicVolume * 100)}
                      onChange={(e) => {
                        void audio.wake();
                        audio.setMusicVolume(Number(e.target.value) / 100);
                      }}
                      className="w-full accent-amber-500"
                    />
                  </label>
                  <label className="block">
                    <div className="flex justify-between text-zinc-400 mb-1">
                      <span>SFX</span>
                      <span className="font-mono text-amber-300">{Math.round(audioStatus.sfxVolume * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(audioStatus.sfxVolume * 100)}
                      onChange={(e) => {
                        void audio.wake();
                        audio.setSfxVolume(Number(e.target.value) / 100);
                      }}
                      className="w-full accent-amber-500"
                    />
                  </label>
                  <div className="flex items-center justify-between pt-1 border-t border-zinc-800/80 text-[10px] text-zinc-400">
                    <span>Track: {audioStatus.currentTrack ?? (audioStatus.unlocked ? 'loading...' : 'click to start')}</span>
                    <a href="./sounds.html" className="text-amber-400 hover:underline">
                      Sound Room
                    </a>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      <main>
        {mode === 'builder' && <SquadBuilder onDeploySquad={handleDeployCustomSquad} />}
        {mode === 'dojo' && <TutorialDojo onAudioEvent={handleAudioEvent} />}
        {mode === 'sandbox' && <CombatSandbox />}
      </main>
    </div>
  );
}

export default App;
