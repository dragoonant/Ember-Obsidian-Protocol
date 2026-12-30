import { useState } from 'react';
import { Dices, Flame, Grid3x3 } from 'lucide-react';
import { RELEASE } from './release';
import { CombatSandbox } from './ui/CombatSandbox';
import { TabletopView } from './ui/TabletopView';

export function App() {
  const [mode, setMode] = useState<'tabletop' | 'sandbox'>('tabletop');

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
              <p className="hidden sm:block text-[10px] text-zinc-400">
                Unofficial, non-commercial fan tactical trainer • Rulebook v1.0 + RDL/UN Core
              </p>
            </div>
          </div>

          {/* Mode Switcher */}
          <nav className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 p-1">
            <button
              onClick={() => setMode('tabletop')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition ${
                mode === 'tabletop'
                  ? 'bg-amber-500/20 text-amber-200 border border-amber-500/50'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Grid3x3 className="h-3.5 w-3.5" /> 3D Tabletop
            </button>
            <button
              onClick={() => setMode('sandbox')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition ${
                mode === 'sandbox'
                  ? 'bg-amber-500/20 text-amber-200 border border-amber-500/50'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Dices className="h-3.5 w-3.5" /> Combat Sandbox
            </button>
          </nav>
        </div>
      </header>

      <main>{mode === 'tabletop' ? <TabletopView /> : <CombatSandbox />}</main>
    </div>
  );
}

export default App;
