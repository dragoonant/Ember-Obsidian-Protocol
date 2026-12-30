import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowLeft, Music, Play, Square, Volume2 } from 'lucide-react';
import { audio, MUSIC_MANIFEST, SFX_MANIFEST, type MusicTrackId } from './audio/audio';
import { RELEASE } from './release';
import './index.css';

function SoundRoom() {
  const [playingTrack, setPlayingTrack] = useState<MusicTrackId | null>(null);
  const [lastClip, setLastClip] = useState<string>('Select any music track or SFX take below to audition by ear.');

  const handleMusic = async (id: MusicTrackId, label: string) => {
    await audio.wake();
    if (playingTrack === id) {
      audio.stopMusic();
      setPlayingTrack(null);
      setLastClip('Music stopped.');
    } else {
      await audio.playMusic(id);
      setPlayingTrack(id);
      setLastClip(`Playing Music: ${label}`);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
        <div>
          <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-amber-400">
            EMBER: Obsidian Protocol • v{RELEASE.version} Sound Room (KB Rule 9)
          </span>
          <h1 className="text-xl font-black text-zinc-100">Generated Music & Multi-Take SFX Audition</h1>
          <p className="text-xs text-zinc-400">
            Generated locally via Audio Studio (ACE-Music V1 Flash + Stable Audio 3), BS.1770 loudness-leveled. Status: pending ear verification.
          </p>
        </div>
        <a
          href="./index.html"
          className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-bold text-zinc-200 hover:border-amber-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Game
        </a>
      </header>

      <div className="rounded-lg border border-amber-500/35 bg-amber-950/25 px-4 py-2.5 text-xs text-amber-200">
        {lastClip}
      </div>

      {/* Adaptive Music Tracks */}
      <section className="space-y-2.5">
        <h2 className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-300">
          <Music className="h-4 w-4" /> Adaptive Music Tracks ({MUSIC_MANIFEST.length})
        </h2>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {MUSIC_MANIFEST.map((m) => {
            const isPlaying = playingTrack === m.id;
            return (
              <button
                key={m.id}
                onClick={() => void handleMusic(m.id, m.label)}
                className={`flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition ${
                  isPlaying
                    ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                    : 'border-zinc-800 bg-zinc-900/80 text-zinc-200 hover:border-zinc-600'
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="font-mono text-[10px] uppercase text-amber-300">{m.loop ? 'Seamless Loop' : 'One-Shot'}</span>
                  {isPlaying ? <Square className="h-4 w-4 text-red-400" /> : <Play className="h-4 w-4 text-amber-400" />}
                </div>
                <div className="text-xs font-bold">{m.label}</div>
                <div className="font-mono text-[10px] text-zinc-500">{m.url}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Multi-Take SFX Library */}
      <section className="space-y-2.5">
        <h2 className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-sky-300">
          <Volume2 className="h-4 w-4" /> Multi-Take Sound Effects ({SFX_MANIFEST.length} Families × 2 Takes)
        </h2>
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {SFX_MANIFEST.map((sfx) => (
            <div key={sfx.kind} className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-zinc-100">{sfx.label}</span>
                <button
                  onClick={() => {
                    void audio.playSfx(sfx.kind);
                    setLastClip(`Random non-repeating take: ${sfx.label}`);
                  }}
                  className="rounded bg-sky-500/20 border border-sky-500/40 px-2 py-0.5 text-[10px] font-bold text-sky-200 hover:bg-sky-500/35"
                >
                  Play Random
                </button>
              </div>
              <div className="flex gap-2">
                {sfx.takes.map((url, idx) => (
                  <button
                    key={url}
                    onClick={() => {
                      void audio.playSfx(sfx.kind, url);
                      setLastClip(`Auditioning ${sfx.label} — Take #${idx + 1} (${url})`);
                    }}
                    className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 py-1.5 font-mono text-[11px] text-zinc-300 hover:border-amber-400 hover:text-white"
                  >
                    <Play className="h-3 w-3 text-amber-400" /> Take {idx + 1}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SoundRoom />
  </StrictMode>
);
