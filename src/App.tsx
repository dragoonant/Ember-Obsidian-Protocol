import { Flame, Shield } from 'lucide-react';
import { RELEASE } from './release';
import { CombatSandbox } from './ui/CombatSandbox';

export function App() {
  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      {/* Top Navigation Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/90 bg-zinc-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-3 lg:px-6">
          <div className="flex items-center gap-3">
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
              <p className="text-[11px] text-zinc-400">
                Unofficial, non-commercial fan tactical trainer • Rulebook v1.0 + RDL/UN Core
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11px]">
            <span className="flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 font-semibold text-amber-300">
              <Shield className="h-3 w-3" /> Phase 1 Active
            </span>
            <span className="hidden sm:inline-block rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-zinc-500">
              Phase 2: 3D 12×12 Tabletop (Next)
            </span>
          </div>
        </div>
      </header>

      <main>
        <CombatSandbox />
      </main>
    </div>
  );
}

export default App;
