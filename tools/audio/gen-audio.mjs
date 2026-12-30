import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const AUDIO_URL = 'http://127.0.0.1:7890';
const OUT_DIR = path.resolve('public/audio');
const TMP_DIR = path.resolve('tools/out/audio-raw');

fs.mkdirSync(path.join(OUT_DIR, 'music'), { recursive: true });
fs.mkdirSync(path.join(OUT_DIR, 'sfx'), { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

const MUSIC_JOBS = [
  {
    id: 'briefing',
    duration: 38,
    seed: 9101,
    prompt:
      'dark subterranean lunar sci-fi tactical briefing music, deep pulsing analog bass, distant metallic sonar chimes, brooding cinematic pads, tense obsidian atmosphere, instrumental, looping, no vocals',
  },
  {
    id: 'battle',
    duration: 44,
    seed: 9102,
    prompt:
      'intense industrial sci-fi tactical mecha combat soundtrack, driving heavy percussion, gritty synth bassline, urgent brass hits, crisp rhythmic arpeggios, cinematic battle groove, instrumental, looping, no vocals',
  },
  {
    id: 'victory',
    duration: 18,
    seed: 9103,
    prompt:
      'triumphant sci-fi military tactical victory fanfare, bold cinematic brass and crisp snare cadence over warm glowing synth chords, heroic conclusion, instrumental, no vocals',
  },
];

// KB Rule 35: Every repeating SFX has 2 distinct takes (batch: 2) so no sound repeats back-to-back
const SFX_JOBS = [
  {
    id: 'railgun',
    seconds: 1.6,
    seed: 8201,
    prompt: 'heavy electromagnetic railgun shot, crisp high-energy crack, sharp magnetic snap and punchy shockwave, loud close recording',
  },
  {
    id: 'rifle',
    seconds: 1.4,
    seed: 8202,
    prompt: 'heavy armored autocannon rapid three-round burst, crisp mechanical bolt clatter, punchy metallic gunfire, close recording',
  },
  {
    id: 'melee',
    seconds: 1.5,
    seed: 8203,
    prompt: 'heavy steel cleaver blade striking thick iron armor plate, sharp resonant metallic clash and hydraulic impact',
  },
  {
    id: 'missile',
    seconds: 1.8,
    seed: 8204,
    prompt: 'compact tactical missile launcher ignition whoosh, sharp pressurized rocket burst and propellant hiss',
  },
  {
    id: 'explosion',
    seconds: 2.2,
    seed: 8205,
    prompt: 'armor-piercing warhead detonation on basalt rock, tight punchy concussion boom, crisp metallic shrapnel scatter',
  },
  {
    id: 'armor-block',
    seconds: 1.2,
    seed: 8206,
    prompt: 'ballistic round ricocheting off thick reinforced steel shield, crisp metallic ping and heavy armor thud',
  },
  {
    id: 'penetration',
    seconds: 1.6,
    seed: 8207,
    prompt: 'heavy steel armor plating tearing and breaching, metallic crunch with sharp electrical short-circuit spark',
  },
  {
    id: 'stance',
    seconds: 1.2,
    seed: 8208,
    prompt: 'heavy armored mechanical frame shifting into combat stance, pneumatic servo hiss and solid locking clamp click',
  },
  {
    id: 'move',
    seconds: 1.4,
    seed: 8209,
    prompt: 'heavy bipedal armored machine two solid footsteps on dusty moon gravel, low mechanical servo thud',
  },
  {
    id: 'ew-jam',
    seconds: 1.4,
    seed: 8210,
    prompt: 'electronic warfare radar jamming pulse, sharp digital telemetry sweep and crisp radio static burst',
  },
  {
    id: 'ui-click',
    seconds: 0.7,
    seed: 8211,
    prompt: 'crisp military tactical console toggle switch click, solid damped metallic detent',
  },
];

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function submitAndWait(payload, label) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`${AUDIO_URL}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, seed: (payload.seed || 1000) + attempt * 71 }),
    });
    if (!res.ok) {
      throw new Error(`Audio POST failed (${res.status}): ${await res.text()}`);
    }
    const { id } = await res.json();

    for (let i = 0; i < 240; i++) {
      await sleep(1500);
      const poll = await fetch(`${AUDIO_URL}/api/jobs/${id}`);
      const data = await poll.json();
      if (data.status === 'done') {
        const files = (data.audios || []).filter((f) => !String(f).startsWith('raw_'));
        if (files.length > 0) return { id, files };
      }
      if (data.status === 'failed' || data.status === 'cancelled') {
        console.warn(`[retry ${attempt + 1}] ${label} failed:`, data.error || data.status);
        await sleep(2500);
        break;
      }
    }
  }
  throw new Error(`Audio job ${label} failed after 3 attempts`);
}

function encodeMp3(rawFlac, outMp3, isMusic) {
  // Level cleanly with ffmpeg BS.1770 loudnorm (-16 LUFS music, -18 LUFS SFX)
  const targetI = isMusic ? -16 : -18;
  const bitrate = isMusic ? '128k' : '96k';
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-i',
      rawFlac,
      '-af',
      `loudnorm=I=${targetI}:TP=-1.5:LRA=11`,
      '-ar',
      '44100',
      '-b:a',
      bitrate,
      outMp3,
    ],
    { stdio: 'ignore' }
  );
}

async function main() {
  // 1. Generate all SFX first (Stable Audio 3 small-sfx)
  for (const job of SFX_JOBS) {
    const out1 = path.join(OUT_DIR, 'sfx', `${job.id}-1.mp3`);
    const out2 = path.join(OUT_DIR, 'sfx', `${job.id}-2.mp3`);
    if (fs.existsSync(out1) && fs.existsSync(out2) && !process.argv.includes('--force')) {
      console.log(`[skip] sfx/${job.id} already exists`);
      continue;
    }
    console.log(`[sfx] generating ${job.id} (2 takes, ${job.seconds}s)...`);
    const { id, files } = await submitAndWait(
      {
        mode: 'sfx',
        model: 'sa3-sfx',
        prompt: job.prompt,
        seconds: job.seconds,
        batch: 2,
        tidy: true,
        seed: job.seed,
      },
      `sfx:${job.id}`
    );
    for (let idx = 0; idx < Math.min(2, files.length); idx++) {
      const fRes = await fetch(`${AUDIO_URL}/files/${id}/${encodeURIComponent(files[idx])}`);
      const rawPath = path.join(TMP_DIR, `${job.id}-${idx + 1}.flac`);
      fs.writeFileSync(rawPath, Buffer.from(await fRes.arrayBuffer()));
      const outPath = path.join(OUT_DIR, 'sfx', `${job.id}-${idx + 1}.mp3`);
      encodeMp3(rawPath, outPath, false);
      console.log(`  -> sfx/${job.id}-${idx + 1}.mp3 (${Math.round(fs.statSync(outPath).size / 1024)} KB)`);
    }
  }

  // 2. Generate all Music tracks together (ACE-Music V1 Flash — triggers async offload once!)
  for (const job of MUSIC_JOBS) {
    const outMp3 = path.join(OUT_DIR, 'music', `${job.id}.mp3`);
    if (fs.existsSync(outMp3) && !process.argv.includes('--force')) {
      console.log(`[skip] music/${job.id}.mp3 already exists`);
      continue;
    }
    console.log(`[music] generating ${job.id} (${job.duration}s)...`);
    const { id, files } = await submitAndWait(
      {
        mode: 'music',
        model: 'ace-flash',
        prompt: job.prompt,
        lyrics: '[Instrumental]',
        duration: job.duration,
        batch: 1,
        level: true,
        seed: job.seed,
      },
      `music:${job.id}`
    );
    const fRes = await fetch(`${AUDIO_URL}/files/${id}/${encodeURIComponent(files[0])}`);
    const rawPath = path.join(TMP_DIR, `music-${job.id}.flac`);
    fs.writeFileSync(rawPath, Buffer.from(await fRes.arrayBuffer()));
    encodeMp3(rawPath, outMp3, true);
    console.log(`  -> music/${job.id}.mp3 (${Math.round(fs.statSync(outMp3).size / 1024)} KB)`);
  }

  console.log('All Audio Studio assets generated and loudness-leveled!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
