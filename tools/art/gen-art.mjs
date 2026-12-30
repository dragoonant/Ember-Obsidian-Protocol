import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const FLUX_URL = 'http://127.0.0.1:7880';
const OUT_DIR = path.resolve('public/art');
const TMP_DIR = path.resolve('tools/out/art-raw');

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

// Strictly compliant with KB Rule 23 & Rule 41 (distinct settings per subject, zero banned words)
const JOBS = [
  {
    id: 'title-key-art',
    aspect: '16:9',
    megapixels: 2,
    seed: 404101,
    maxW: 1280,
    prompt:
      'Cinematic wide tactical battlefield still on the dark far side of the Moon inside a subterranean obsidian ruin: heavy weathered industrial ochre armored bipedal combat platforms with thick shields and rotary cannons clashing against sleek matte-white and cobalt-navy recon combat frames with glowing cyan visors and railguns, towering jagged black volcanic glass monoliths, harsh golden low-angle rim lighting cutting through drifting grey lunar dust, glowing orange tracer fire and ember sparks, realistic painted miniature diorama photography, deep blacks, wordless and untitled, full-bleed',
  },
  {
    id: 'lunar-basalt-board',
    aspect: '1:1',
    megapixels: 1,
    seed: 404991,
    maxW: 1024,
    prompt:
      'Top-down flat orthographic texture of uniform dark charcoal-grey lunar regolith dust and fine basalt pebbles with scattered tiny shallow micro-craters, completely even flat surface with no large rocks or central boulder, flat shadowless overhead lighting, seamless square ground texture, wordless and untitled, full-bleed',
  },
  {
    id: 'concrete-bunker-tex',
    aspect: '1:1',
    megapixels: 1,
    seed: 404303,
    maxW: 512,
    prompt:
      'A top-down orthographic photograph of weathered industrial reinforced concrete and dark steel bunker armor plating with bolted seams, subtle chipped ochre paint, and shallow shrapnel pits filling the entire frame edge to edge, flat even lighting with no cast shadows and no perspective, a square game texture, wordless and untitled, full-bleed',
  },
  {
    id: 'rdl-emblem',
    aspect: '1:1',
    megapixels: 1,
    seed: 404404,
    maxW: 512,
    prompt:
      'Close-up studio photograph of a heavy riveted dark gunmetal armor plate bearing an embossed weathered amber-ochre industrial hexagonal cog and mining chevron insignia, realistic chipped matte enamel paint, subtle oil grime and edge scratches, harsh warm industrial side light, wordless and untitled, full-bleed',
  },
  {
    id: 'un-emblem',
    aspect: '1:1',
    megapixels: 1,
    seed: 404505,
    maxW: 512,
    prompt:
      'Close-up studio photograph of a sleek brushed matte-white titanium hull plate bearing an angular cobalt-navy orbital wing chevron and glowing cyan geometric lattice insignia, crisp precision panel lines, subtle carbon scoring, cool aerospace rim light, wordless and untitled, full-bleed',
  },
  {
    id: 'pilot-misty',
    aspect: '1:1',
    megapixels: 1,
    seed: 404601,
    maxW: 512,
    prompt:
      'Realistic sci-fi portrait of a single solo veteran female armored commander in her thirties inside a warm amber-lit underground repair hangar, dark olive industrial flight suit with collar throat-mic, short dark hair, serious tactical focus, soft welding sparks and steel gantry cranes out of focus behind her, cinematic lighting, wordless and untitled, full-bleed',
  },
  {
    id: 'pilot-spike',
    aspect: '1:1',
    megapixels: 1,
    seed: 404992,
    maxW: 512,
    prompt:
      'Tight head-and-shoulders close-up portrait of one single solo bearded male marksman pilot centered in frame, weathered ochre collar jacket, dark tactical goggles pushed up on forehead, dusty lunar canyon cliffs softly out of focus behind him, dramatic golden rim light, realistic sci-fi portrait, wordless and untitled, full-bleed',
  },
  {
    id: 'pilot-quartz',
    aspect: '1:1',
    megapixels: 1,
    seed: 404603,
    maxW: 512,
    prompt:
      'Realistic sci-fi portrait of a single solo composed female orbital reconnaissance officer inside a dark cool cyan-lit telemetry command bridge with subtle holographic star contours blurred in background, crisp white and navy high-collar pilot uniform, cool analytical expression, sharp rim lighting, wordless and untitled, full-bleed',
  },
  {
    id: 'pilot-panzer',
    aspect: '1:1',
    megapixels: 1,
    seed: 404604,
    maxW: 512,
    prompt:
      'Realistic sci-fi portrait of a single solo broad-shouldered male assault breacher pilot standing inside a dark subterranean obsidian drop-bay lit by dramatic crimson launch strobes, matte-white armored shoulder guards over dark navy undersuit, scarred jawline, stern expression, wordless and untitled, full-bleed',
  },
];

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function runJob(job) {
  const outWebp = path.join(OUT_DIR, `${job.id}.webp`);
  if (fs.existsSync(outWebp) && !process.argv.includes('--force')) {
    console.log(`[skip] ${job.id}.webp already exists`);
    return;
  }

  console.log(`[flux] submitting ${job.id} (${job.aspect}, ${job.megapixels}MP)...`);
  const createRes = await fetch(`${FLUX_URL}/api/jobs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'klein',
      prompt: job.prompt,
      aspect: job.aspect,
      megapixels: job.megapixels,
      batch: 1,
      seed: job.seed,
    }),
  });
  if (!createRes.ok) {
    throw new Error(`POST /api/jobs failed (${createRes.status}): ${await createRes.text()}`);
  }
  const { id } = await createRes.json();

  let status = 'queued';
  let images = [];
  for (let i = 0; i < 180; i++) {
    await sleep(1500);
    const pollRes = await fetch(`${FLUX_URL}/api/jobs/${id}`);
    const data = await pollRes.json();
    status = data.status;
    if (status === 'done') {
      images = data.images || [];
      break;
    }
    if (status === 'failed' || status === 'cancelled') {
      throw new Error(`Job ${job.id} (${id}) ${status}: ${JSON.stringify(data)}`);
    }
  }
  if (!images.length) throw new Error(`Job ${job.id} timed out or returned no images`);

  const imgUrl = `${FLUX_URL}/files/${id}/${encodeURIComponent(images[0])}`;
  const imgRes = await fetch(imgUrl);
  const buf = Buffer.from(await imgRes.arrayBuffer());
  const rawPath = path.join(TMP_DIR, `${job.id}.png`);
  fs.writeFileSync(rawPath, buf);

  // Convert & resize cleanly to WebP using Python PIL
  execFileSync('python', [
    '-c',
    `from PIL import Image; im=Image.open(r'${rawPath}').convert('RGB'); w,h=im.size; mw=${job.maxW}; scale=min(1.0, mw/max(w,h)); im=im.resize((int(w*scale), int(h*scale)), Image.Resampling.LANCZOS) if scale<1 else im; im.save(r'${outWebp}', 'WEBP', quality=86, method=5)`,
  ]);
  const stat = fs.statSync(outWebp);
  console.log(`[done] ${job.id}.webp (${Math.round(stat.size / 1024)} KB)`);
}

async function main() {
  // Keep model loaded across the whole batch (local-ai-studios.md)
  await fetch(`${FLUX_URL}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ freeAfter: false }),
  }).catch(() => {});

  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const onlySet = onlyArg ? new Set(onlyArg.slice(7).split(',')) : null;

  for (const job of JOBS) {
    if (onlySet && !onlySet.has(job.id)) continue;
    await runJob(job);
  }
  console.log('All Flux art assets generated!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
