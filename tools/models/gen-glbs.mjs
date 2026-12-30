/**
 * Drives local Hunyuan Studio (port 7860) to convert all 12 QC-approved concept PNGs
 * into sculpted, painted 3D GLB models (Hunyuan3D 2.1 shape -> 2.0 paint), then
 * optimizes and writes them into public/models/<slug>.glb.
 *
 * Usage:
 *   node tools/models/gen-glbs.mjs
 *   node tools/models/gen-glbs.mjs --only rdl-command,un-assault --force
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const HUNYUAN_URL = 'http://127.0.0.1:7860';
const CONCEPTS_DIR = path.resolve('tools/out/concepts');
const RAW_GLB_DIR = path.resolve('tools/out/glbs-raw');
const PUB_GLB_DIR = path.resolve('public/models');
fs.mkdirSync(RAW_GLB_DIR, { recursive: true });
fs.mkdirSync(PUB_GLB_DIR, { recursive: true });

const args = process.argv.slice(2);
const force = args.includes('--force');
const onlyIdx = args.indexOf('--only');
const onlySet = onlyIdx >= 0 && args[onlyIdx + 1]
  ? new Set(args[onlyIdx + 1].split(',').map((s) => s.trim()).filter(Boolean))
  : null;

const JOBS = [
  // 6 Starter Mechs (16k tris, 1024 tex, cutBase false because concepts have no base)
  { slug: 'rdl-command', faceCount: 16000, octree: 384, steps: 45, texRes: 1024, cutBase: false, seed: 8101 },
  { slug: 'rdl-vanguard', faceCount: 16000, octree: 384, steps: 45, texRes: 1024, cutBase: false, seed: 8102 },
  { slug: 'rdl-railstriker', faceCount: 16000, octree: 384, steps: 45, texRes: 1024, cutBase: false, seed: 8103 },
  { slug: 'un-assault', faceCount: 16000, octree: 384, steps: 45, texRes: 1024, cutBase: false, seed: 8104 },
  { slug: 'un-overwatch', faceCount: 16000, octree: 384, steps: 45, texRes: 1024, cutBase: false, seed: 8105 },
  { slug: 'un-scout', faceCount: 16000, octree: 384, steps: 45, texRes: 1024, cutBase: false, seed: 8106 },
  // 2 Drones (8k tris, 1024 tex)
  { slug: 'drone-kyuno', faceCount: 8000, octree: 320, steps: 40, texRes: 1024, cutBase: false, seed: 8107 },
  { slug: 'drone-tarantula', faceCount: 8000, octree: 320, steps: 40, texRes: 1024, cutBase: false, seed: 8108 },
  // 4 Sculpted Gritty Lunar Terrain Props (6-8k tris per KB terrain frame-time budget!)
  { slug: 'terrain-bunker', faceCount: 7500, octree: 320, steps: 40, texRes: 1024, cutBase: false, seed: 8109 },
  { slug: 'terrain-barricade', faceCount: 6500, octree: 320, steps: 40, texRes: 1024, cutBase: false, seed: 8110 },
  { slug: 'terrain-crate', faceCount: 5500, octree: 320, steps: 35, texRes: 1024, cutBase: false, seed: 8111 },
  { slug: 'terrain-obsidian', faceCount: 6500, octree: 320, steps: 40, texRes: 1024, cutBase: false, seed: 8112 },
];

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function runOne(spec) {
  const pubPath = path.join(PUB_GLB_DIR, `${spec.slug}.glb`);
  const rawPath = path.join(RAW_GLB_DIR, `${spec.slug}.glb`);
  const conceptPath = path.join(CONCEPTS_DIR, `${spec.slug}.png`);

  if (!force && fs.existsSync(pubPath) && fs.statSync(pubPath).size > 50_000) {
    console.log(`[skip] ${spec.slug}.glb already exists (${(fs.statSync(pubPath).size / 1024).toFixed(0)} KB)`);
    return;
  }
  if (!fs.existsSync(conceptPath)) {
    throw new Error(`Missing concept image: ${conceptPath}`);
  }

  const b64 = fs.readFileSync(conceptPath).toString('base64');
  console.log(`[submit] ${spec.slug} (octree=${spec.octree}, faces=${spec.faceCount}, tex=${spec.texRes})...`);
  const res = await fetch(`${HUNYUAN_URL}/api/jobs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: 'image',
      name: spec.slug,
      image: b64,
      params: {
        texture: true,
        removeBg: true,
        seed: spec.seed,
        steps: spec.steps,
        guidance: 5,
        octree: spec.octree,
        faceCount: spec.faceCount,
        texRes: spec.texRes,
        cutBase: spec.cutBase,
      },
    }),
  });
  if (!res.ok) throw new Error(`Hunyuan POST failed ${res.status}: ${await res.text()}`);
  const created = await res.json();
  const id = created.id;
  const t0 = Date.now();
  let lastStage = '';

  let job;
  for (let i = 0; i < 600; i++) {
    await sleep(3000);
    const poll = await fetch(`${HUNYUAN_URL}/api/jobs/${id}`);
    job = await poll.json();
    if (job.stage && job.stage !== lastStage) {
      lastStage = job.stage;
      console.log(`  [${spec.slug}] ${job.stage} (${Math.round((job.progress || 0) * 100)}%)`);
    }
    if (job.status === 'completed') break;
    if (job.status === 'failed' || job.status === 'cancelled') {
      throw new Error(`Hunyuan job ${id} (${spec.slug}) ${job.status}: ${job.error || 'unknown'}\n${(job.log || []).slice(-10).join('\n')}`);
    }
  }
  if (!job || job.status !== 'completed') {
    throw new Error(`Hunyuan job ${id} (${spec.slug}) timed out`);
  }

  const fileName = job.model || 'textured.glb';
  const dl = await fetch(`${HUNYUAN_URL}/api/jobs/${id}/files/${encodeURIComponent(fileName)}`);
  if (!dl.ok) throw new Error(`Download GLB failed ${dl.status}`);
  const buf = Buffer.from(await dl.arrayBuffer());
  fs.writeFileSync(rawPath, buf);
  fs.copyFileSync(rawPath, pubPath);

  // Shrink vertex attributes + compress embedded texture cleanly via pack_glb.py
  try {
    execFileSync('python', [path.resolve('tools/models/pack_glb.py'), pubPath], { stdio: 'inherit' });
  } catch (err) {
    console.warn(`[warn] pack_glb.py failed on ${spec.slug}, keeping raw GLB: ${err.message}`);
  }

  const sec = ((Date.now() - t0) / 1000).toFixed(1);
  const rawKb = (buf.length / 1024).toFixed(0);
  const pubKb = (fs.statSync(pubPath).size / 1024).toFixed(0);
  console.log(`[done] ${spec.slug}.glb in ${sec}s (raw ${rawKb} KB -> packed ${pubKb} KB)`);
}

async function main() {
  const stRes = await fetch(`${HUNYUAN_URL}/api/local`);
  if (!stRes.ok) throw new Error(`Hunyuan Studio not reachable on ${HUNYUAN_URL}`);
  const st = await stRes.json();
  if (!st.available) throw new Error(`Hunyuan Studio venvs missing: ${JSON.stringify(st)}`);

  const targets = onlySet ? JOBS.filter((j) => onlySet.has(j.slug)) : JOBS;
  for (const spec of targets) {
    await runOne(spec);
  }
  console.log('All requested 3D GLBs generated and packed.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
