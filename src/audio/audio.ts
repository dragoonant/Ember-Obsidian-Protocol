/**
 * EMBER: Obsidian Protocol — Adaptive Music Director & Multi-Take SFX Engine
 * Implements KB Rules 9 & 35 + gundam-forge seamless equal-power crossfade music looping
 * + Mallet M12 iOS Safari AudioContext unlock.
 */

export type MusicTrackId = 'briefing' | 'battle' | 'victory';

export type SfxKind =
  | 'railgun'
  | 'rifle'
  | 'melee'
  | 'missile'
  | 'explosion'
  | 'armor-block'
  | 'penetration'
  | 'stance'
  | 'move'
  | 'ew-jam'
  | 'ui-click';

export const MUSIC_MANIFEST: Array<{ id: MusicTrackId; label: string; url: string; loop: boolean }> = [
  { id: 'briefing', label: 'Lunar Briefing (Title & Hangar)', url: './audio/music/briefing.mp3', loop: true },
  { id: 'battle', label: 'Obsidian Frontline (Battle Theme)', url: './audio/music/battle.mp3', loop: true },
  { id: 'victory', label: 'Mission Complete (Victory Fanfare)', url: './audio/music/victory.mp3', loop: false },
];

export const SFX_MANIFEST: Array<{ kind: SfxKind; label: string; takes: string[] }> = [
  { kind: 'railgun', label: 'Railgun / Sniper Discharge', takes: ['./audio/sfx/railgun-1.mp3', './audio/sfx/railgun-2.mp3'] },
  { kind: 'rifle', label: 'Autocannon / HMG Burst', takes: ['./audio/sfx/rifle-1.mp3', './audio/sfx/rifle-2.mp3'] },
  { kind: 'melee', label: 'Cleaver / Pile Bunker Impact', takes: ['./audio/sfx/melee-1.mp3', './audio/sfx/melee-2.mp3'] },
  { kind: 'missile', label: 'Missile Launch Ignition', takes: ['./audio/sfx/missile-1.mp3', './audio/sfx/missile-2.mp3'] },
  { kind: 'explosion', label: 'Warhead Detonation', takes: ['./audio/sfx/explosion-1.mp3', './audio/sfx/explosion-2.mp3'] },
  { kind: 'armor-block', label: 'Shield / Armor Ricochet', takes: ['./audio/sfx/armor-block-1.mp3', './audio/sfx/armor-block-2.mp3'] },
  { kind: 'penetration', label: 'Armor Penetration Breach', takes: ['./audio/sfx/penetration-1.mp3', './audio/sfx/penetration-2.mp3'] },
  { kind: 'stance', label: 'Stance Hydraulic Shift', takes: ['./audio/sfx/stance-1.mp3', './audio/sfx/stance-2.mp3'] },
  { kind: 'move', label: 'Armored Walker Footsteps', takes: ['./audio/sfx/move-1.mp3', './audio/sfx/move-2.mp3'] },
  { kind: 'ew-jam', label: 'Electronic Warfare Jamming', takes: ['./audio/sfx/ew-jam-1.mp3', './audio/sfx/ew-jam-2.mp3'] },
  { kind: 'ui-click', label: 'Tactical Console Click', takes: ['./audio/sfx/ui-click-1.mp3', './audio/sfx/ui-click-2.mp3'] },
];

const AUDIO_PREFS_KEY = 'eop-audio-prefs';

interface AudioPrefs {
  muted: boolean;
  musicVolume: number;
  sfxVolume: number;
}

function loadPrefs(): AudioPrefs {
  try {
    const raw = localStorage.getItem(AUDIO_PREFS_KEY);
    if (!raw) return { muted: false, musicVolume: 0.42, sfxVolume: 0.72 };
    const p = JSON.parse(raw);
    return {
      muted: Boolean(p.muted),
      musicVolume: typeof p.musicVolume === 'number' ? p.musicVolume : 0.42,
      sfxVolume: typeof p.sfxVolume === 'number' ? p.sfxVolume : 0.72,
    };
  } catch {
    return { muted: false, musicVolume: 0.42, sfxVolume: 0.72 };
  }
}

function savePrefs(prefs: AudioPrefs): void {
  try {
    localStorage.setItem(AUDIO_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

/**
 * Trims near-silent head/tail and bakes a smooth 2.4s equal-power sin/cos crossfade
 * so looping AI-generated music never hits an abrupt outro gap (KB gundam-forge gotcha).
 */
function buildSeamlessLoopBuffer(ctx: AudioContext, buf: AudioBuffer): AudioBuffer {
  const sr = buf.sampleRate;
  const chCount = buf.numberOfChannels;
  const ch0 = buf.getChannelData(0);
  const threshold = 0.012;

  let start = 0;
  while (start < ch0.length - 1 && Math.abs(ch0[start]) < threshold) start++;
  let end = ch0.length - 1;
  while (end > start + sr * 4 && Math.abs(ch0[end]) < threshold) end--;

  const usableLen = end - start;
  const xfade = Math.min(Math.floor(sr * 2.4), Math.floor(usableLen * 0.2));
  const outLen = Math.max(sr, usableLen - xfade);
  const out = ctx.createBuffer(chCount, outLen, sr);

  for (let c = 0; c < chCount; c++) {
    const src = buf.getChannelData(c);
    const dst = out.getChannelData(c);
    for (let i = 0; i < outLen; i++) {
      dst[i] = src[start + i];
    }
    // Equal-power crossfade tail into head
    for (let i = 0; i < xfade; i++) {
      const t = i / xfade;
      const fadeIn = Math.sin(t * Math.PI * 0.5);
      const fadeOut = Math.cos(t * Math.PI * 0.5);
      dst[i] = src[start + i] * fadeIn + src[start + outLen + i] * fadeOut;
    }
  }
  return out;
}

class EmberAudioManager {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private bufferCache = new Map<string, AudioBuffer>();
  private currentMusicSource: AudioBufferSourceNode | null = null;
  private currentMusicId: MusicTrackId | null = null;
  private desiredMusicId: MusicTrackId | null = null;
  private musicLoadToken = 0;
  private lastTakeIndex = new Map<SfxKind, number>();
  private prefs: AudioPrefs = loadPrefs();
  private unlocked = false;

  constructor() {
    if (typeof window !== 'undefined') {
      const unlock = () => {
        void this.wake();
      };
      window.addEventListener('pointerup', unlock, { passive: true });
      window.addEventListener('touchend', unlock, { passive: true });
      window.addEventListener('click', unlock, { passive: true });
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.musicGain.connect(this.ctx.destination);
      this.sfxGain.connect(this.ctx.destination);
      this.applyVolumes();
    }
    return this.ctx;
  }

  private applyVolumes(): void {
    if (this.musicGain) {
      this.musicGain.gain.value = this.prefs.muted ? 0 : this.prefs.musicVolume;
    }
    if (this.sfxGain) {
      this.sfxGain.gain.value = this.prefs.muted ? 0 : this.prefs.sfxVolume;
    }
  }

  public async wake(): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return;
      }
    }
    if (!this.unlocked && ctx.state === 'running') {
      this.unlocked = true;
      if (this.desiredMusicId && this.desiredMusicId !== this.currentMusicId) {
        void this.playMusic(this.desiredMusicId);
      }
    }
  }

  public getPrefs(): AudioPrefs {
    return { ...this.prefs };
  }

  public setMuted(muted: boolean): void {
    this.prefs.muted = muted;
    savePrefs(this.prefs);
    this.applyVolumes();
  }

  public setMusicVolume(v: number): void {
    this.prefs.musicVolume = Math.max(0, Math.min(1, v));
    savePrefs(this.prefs);
    this.applyVolumes();
  }

  public setSfxVolume(v: number): void {
    this.prefs.sfxVolume = Math.max(0, Math.min(1, v));
    savePrefs(this.prefs);
    this.applyVolumes();
  }

  private async fetchBuffer(url: string, seamlessLoop = false): Promise<AudioBuffer | null> {
    const cacheKey = `${url}:${seamlessLoop ? 'loop' : 'raw'}`;
    if (this.bufferCache.has(cacheKey)) return this.bufferCache.get(cacheKey)!;
    const ctx = this.ensureContext();
    if (!ctx) return null;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arr);
      const finalBuf = seamlessLoop ? buildSeamlessLoopBuffer(ctx, decoded) : decoded;
      this.bufferCache.set(cacheKey, finalBuf);
      return finalBuf;
    } catch {
      return null;
    }
  }

  public stopMusic(): void {
    this.musicLoadToken++;
    if (this.currentMusicSource) {
      try {
        this.currentMusicSource.stop();
      } catch {
        // ignore
      }
      this.currentMusicSource.disconnect();
      this.currentMusicSource = null;
    }
    this.currentMusicId = null;
  }

  public async playMusic(trackId: MusicTrackId): Promise<void> {
    this.desiredMusicId = trackId;
    if (this.currentMusicId === trackId && this.currentMusicSource) return;

    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    const meta = MUSIC_MANIFEST.find((m) => m.id === trackId);
    if (!meta) return;

    const token = ++this.musicLoadToken;
    const buf = await this.fetchBuffer(meta.url, meta.loop);
    if (!buf || token !== this.musicLoadToken) return;

    if (this.currentMusicSource) {
      try {
        this.currentMusicSource.stop();
      } catch {
        // ignore
      }
      this.currentMusicSource.disconnect();
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = meta.loop;
    src.connect(this.musicGain!);
    src.start(0);
    this.currentMusicSource = src;
    this.currentMusicId = trackId;
  }

  /** KB Rule 35: Never repeat the same SFX take twice in a row. */
  public async playSfx(kind: SfxKind, explicitUrl?: string): Promise<void> {
    if (this.prefs.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    if (ctx.state !== 'running') return;

    let url = explicitUrl;
    if (!url) {
      const entry = SFX_MANIFEST.find((s) => s.kind === kind);
      if (!entry || entry.takes.length === 0) return;
      const last = this.lastTakeIndex.get(kind) ?? -1;
      let nextIdx = Math.floor(Math.random() * entry.takes.length);
      if (entry.takes.length > 1 && nextIdx === last) {
        nextIdx = (last + 1) % entry.takes.length;
      }
      this.lastTakeIndex.set(kind, nextIdx);
      url = entry.takes[nextIdx];
    }

    const buf = await this.fetchBuffer(url, false);
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.sfxGain!);
    src.start(0);
  }
}

export const audio = new EmberAudioManager();
