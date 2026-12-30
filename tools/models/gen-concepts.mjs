/**
 * Generates clean 1024x1024 white-background concept renders via local Flux Studio (port 7880)
 * for all 6 starter Mechs, 2 Drones, and 4 Gritty Lunar Terrain pieces (Hunyuan3D inputs).
 *
 * Usage:
 *   node tools/models/gen-concepts.mjs
 *   node tools/models/gen-concepts.mjs --only rdl-command,terrain-bunker --force
 */
import fs from 'node:fs';
import path from 'node:path';

const FLUX_URL = 'http://127.0.0.1:7880';
const OUT_DIR = path.resolve('tools/out/concepts');
fs.mkdirSync(OUT_DIR, { recursive: true });

const args = process.argv.slice(2);
const force = args.includes('--force');
const onlyIdx = args.indexOf('--only');
const onlySet = onlyIdx >= 0 && args[onlyIdx + 1]
  ? new Set(args[onlyIdx + 1].split(',').map((s) => s.trim()).filter(Boolean))
  : null;
const seedOffsetIdx = args.indexOf('--seed-offset');
const seedOffset = seedOffsetIdx >= 0 ? Number(args[seedOffsetIdx + 1] || 0) : 0;

const WHITE_BG_TAIL =
  'serious highly detailed painted wargame tabletop miniature, matte realistic paint with chipped edges and rivets, three-quarter front view facing slightly right, full body visible, single object centered, isolated on a plain pure white background, no display base, no shadow, wordless and untitled.';

const TERRAIN_TAIL =
  'gritty realistic painted tabletop wargame diorama scenery terrain piece, matte weathered finish, three-quarter view, full object visible, single object centered, isolated on a plain pure white background, no shadow, wordless and untitled.';

export const SUBJECTS = [
  {
    slug: 'rdl-command',
    seed: 710101,
    kind: 'mech',
    prompt: `Heavy industrial bipedal armored combat walker painted in weathered matte yellow-ochre and dark olive gunmetal with chipped hazard stripes, broad angular armored chest with glowing amber slit visor, twin square missile pod launchers mounted above both shoulders, heavy slab armored riot shield mounted on left forearm, heavy twin-barrel assault autocannon held in right hand, thick armored legs planted wide, ${WHITE_BG_TAIL}`,
  },
  {
    slug: 'rdl-vanguard',
    seed: 710202,
    kind: 'mech',
    prompt: `Heavy industrial bipedal armored breacher walker painted in weathered matte yellow-ochre and dark charred steel with chipped yellow-black hazard chevrons, sloped heavy chest armor with glowing amber visor slit, oversized thick reinforced bulwark tower shield bolted to left arm, heavy industrial hydraulic pile-bunker weapon with thick steel cleaver blade on right arm, broad armored boots in wide combat stance, ${WHITE_BG_TAIL}`,
  },
  {
    slug: 'rdl-railstriker',
    seed: 710303,
    kind: 'mech',
    prompt: `Heavy industrial bipedal armored fire-support walker painted in weathered matte yellow-ochre and dark iron gunmetal with chipped paint and dark oil grime, broad angular chest with glowing amber targeting visor, one long heavy rectangular electromagnetic railgun barrel mounted cleanly over right shoulder pointing forward, multi-barrel rotary gatling autocannon held in left arm, thick planted armored legs in braced stance, ${WHITE_BG_TAIL}`,
  },
  {
    slug: 'un-assault',
    seed: 710404,
    kind: 'mech',
    prompt: `Sleek high-tech military bipedal armored combat walker painted in weathered matte tactical white-grey ceramic armor plates over dark slate navy endo-frame with crisp panel lines and scuffed edges, faceted angular torso and helmet with glowing cyan optic visor and short sensor fin, long tactical bullpup rail-rifle aimed forward across body, compact dual back thrusters, athletic armored legs in wide planted combat stance, ${WHITE_BG_TAIL}`,
  },
  {
    slug: 'un-overwatch',
    seed: 710505,
    kind: 'mech',
    prompt: `Sleek high-tech military bipedal armored marksman walker painted in weathered matte tactical off-white ceramic armor over dark navy frame with crisp panel lines, asymmetric armored left shoulder shroud, sleek angular helmet with glowing cyan precision sensor visor, very long barrel electromagnetic sniper rifle with optic scope aimed forward, compact twin thruster pack on back, planted armored legs, ${WHITE_BG_TAIL}`,
  },
  {
    slug: 'un-scout',
    seed: 710606,
    kind: 'mech',
    prompt: `Agile high-tech reconnaissance bipedal armored walker painted in weathered matte tactical white-grey and dark slate blue-grey armor with subtle cyan tactical stripes, compact faceted chest with twin dorsal communications antennae, sleek helmet with glowing cyan visor, compact tactical carbine in right hand and glowing cyan-edged combat vibroblade mounted on left forearm, athletic armored legs in braced stance, ${WHITE_BG_TAIL}`,
  },
  {
    slug: 'drone-kyuno',
    seed: 710707,
    kind: 'drone',
    prompt: `Compact armored saucer-shaped military hover reconnaissance drone in dark gunmetal steel and weathered yellow-ochre trim with two angled dorsal antenna fins, glowing amber front optical sensor lens, armored rim panels with rivets, ${WHITE_BG_TAIL}`,
  },
  {
    slug: 'drone-tarantula',
    seed: 710808,
    kind: 'drone',
    prompt: `Compact angular tactical military hover combat drone in weathered matte white-grey ceramic armor and dark navy trim with glowing cyan front sensor optic, angled side stabilizer wings, and underslung compact twin-barrel autocannon, ${WHITE_BG_TAIL}`,
  },
  {
    slug: 'terrain-bunker',
    seed: 710909,
    kind: 'terrain',
    prompt: `Solid square ruined reinforced concrete military pillbox bunker building tabletop terrain piece with thick beveled weathered grey concrete walls, horizontal recessed dark armored firing slit window, cracked roof slab with blast-chipped corner and short exposed rusted rebar, scattered concrete rubble chunks around the exterior base, ${TERRAIN_TAIL}`,
  },
  {
    slug: 'terrain-barricade',
    seed: 711010,
    kind: 'terrain',
    prompt: `Battle-damaged industrial rusted corrugated steel defensive barricade wall with heavy riveted iron I-beam support struts, jagged blast notch torn out of top edge, bullet holes and scorched rust patina, ${TERRAIN_TAIL}`,
  },
  {
    slug: 'terrain-crate',
    seed: 711111,
    kind: 'terrain',
    prompt: `Heavy armored military supply cargo container box in weathered olive-grey and rusted dark steel with corrugated ribbed side panels, reinforced corner bumpers, heavy latch bolts, and chipped amber hazard stripe markings, ${TERRAIN_TAIL}`,
  },
  {
    slug: 'terrain-obsidian',
    seed: 711212,
    kind: 'terrain',
    prompt: `Cluster of tall jagged sharp jet-black volcanic obsidian crystal monolith shards erupting at steep angles from dark grey lunar basalt rubble and gravel, glossy dark fractured glass crystal facets catching sharp highlights, ${TERRAIN_TAIL}`,
  },
];

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function generateOne(item) {
  const outPng = path.join(OUT_DIR, `${item.slug}.png`);
  if (!force && fs.existsSync(outPng) && fs.statSync(outPng).size > 20000) {
    console.log(`[skip] ${item.slug}.png already exists`);
    return;
  }
  const seed = item.seed + seedOffset;
  console.log(`[gen] ${item.slug} (seed ${seed})...`);
  const res = await fetch(`${FLUX_URL}/api/jobs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'klein',
      prompt: item.prompt,
      aspect: '1:1',
      megapixels: 1,
      batch: 1,
      seed,
    }),
  });
  if (!res.ok) throw new Error(`Flux POST failed ${res.status}: ${await res.text()}`);
  const { id } = await res.json();

  let job;
  for (let i = 0; i < 180; i++) {
    await sleep(1000);
    const poll = await fetch(`${FLUX_URL}/api/jobs/${id}`);
    job = await poll.json();
    if (job.status === 'done') break;
    if (job.status === 'failed' || job.status === 'cancelled') {
      throw new Error(`Flux job ${id} (${item.slug}) ${job.status}: ${job.error || 'unknown'}`);
    }
  }
  if (!job || job.status !== 'done' || !job.images?.length) {
    throw new Error(`Flux job ${id} timed out or produced no images`);
  }
  const imgName = job.images[0];
  const imgRes = await fetch(`${FLUX_URL}/files/${id}/${encodeURIComponent(imgName)}`);
  if (!imgRes.ok) throw new Error(`Fetch image failed ${imgRes.status}`);
  const buf = Buffer.from(await imgRes.arrayBuffer());
  fs.writeFileSync(outPng, buf);
  console.log(`[ok]  ${item.slug}.png (${(buf.length / 1024).toFixed(1)} KB)`);
}

async function main() {
  // Keep FLUX.2 klein resident in VRAM across the batch
  await fetch(`${FLUX_URL}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ freeAfter: false }),
  }).catch(() => {});

  const targets = onlySet ? SUBJECTS.filter((s) => onlySet.has(s.slug)) : SUBJECTS;
  for (const item of targets) {
    await generateOne(item);
  }

  // Free ComfyUI VRAM cleanly after batch so Hunyuan3D gets full 16 GB VRAM
  await fetch(`${FLUX_URL}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ freeAfter: true }),
  }).catch(() => {});
  await fetch('http://127.0.0.1:8188/free', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ unload_models: true, free_memory: true }),
  }).catch(() => {});

  console.log('All requested concepts finished and ComfyUI VRAM freed.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
