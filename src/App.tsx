import { useState } from 'react';
import { Dices, Flame, GraduationCap, Grid3x3, Wrench } from 'lucide-react';
import type { StarterSquad } from './engine/types';
import { RELEASE } from './release';
import { CombatSandbox } from './ui/CombatSandbox';
import { SquadBuilder } from './ui/SquadBuilder';
import { TabletopView } from './ui/TabletopView';
import { TutorialDojo } from './ui/TutorialDojo';

type AppMode = 'tabletop' | 'builder' | 'dojo' | 'sandbox';

export function App() {
  const [mode, setMode] = useState<AppMode>('tabletop');
  const [pendingSquad, setPendingSquad] = useState<StarterSquad | null>(null);

  const handleDeployCustomSquad = (squad: StarterSquad) => {
    setPendingSquad(squad);
    setMode('tabletop');
  };

  return (
    <div className="min-h-dvh bg-zinc-950 text-zinc-100">
      {/* Top Navigation Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/90 bg-zinc-950/95 backdrop-blur">
        <div className="mx-auto flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 lg:px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-amber-500 to-red-600 shadow-lg shadow-amber-900/30">
              <Flame className="h-4 w-4 text-white" />
            </div>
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
              <p className="hidden md:block text-[10px] text-zinc-400">
                Unofficial, non-commercial fan tactical trainer • Rulebook v1.0 + RDL/UN Core
              </p>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 p-1">
            {[
              { id: 'tabletop' as const, label: '3D Tabletop', icon: Grid3x3 },
              { id: 'builder' as const, label: 'Squad Builder', icon: Wrench },
              { id: 'dojo' as const, label: 'Tutorial Dojo', icon: GraduationCap },
              { id: 'sandbox' as const, label: 'Combat Sandbox', icon: Dices },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setMode(tab.id)}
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
        </div>
      </header>

      <main>
        {mode === 'tabletop' && (
          <TabletopView
            customDeployedSquad={pendingSquad}
            onConsumedCustomSquad={() => setPendingSquad(null)}
          />
        )}
        {mode === 'builder' && <SquadBuilder onDeploySquad={handleDeployCustomSquad} />}
        {mode === 'dojo' && <TutorialDojo />}
        {mode === 'sandbox' && <CombatSandbox />}
      </main>
    </div>
  );
}

export default App;
