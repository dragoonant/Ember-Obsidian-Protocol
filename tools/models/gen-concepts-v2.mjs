/**
 * Generates source-faithful Ember: Obsidian Protocol M.A.P. (Modular Armor Platform) & Drone
 * concept renders via local Flux Studio (port 7880), matching the real hard-military industrial
 * silhouettes from Rulebook v1.0 (p011, p015):
 *   - RDL (Dune / Mire): squat boxy headless tank-turret torso, asymmetric optical camera sensor pod,
 *     tubular steel roll-cage bars, reactive armor blocks, exposed hydraulic pistons, mechanical walker legs.
 *   - UN (Caracal / Gray Wolf): sharp stealth-faceted angular composite armor, tiny low-profile angular
 *     optical camera turret recessed between tall angled shoulder pods, lean mechanical legs.
 *   - Drones: Hyena (4-legged mechanical robotic dog with dorsal MG turret), Raven (sleek angular swept-wing
 *     VTOL stealth scout drone), Tarantula (4-legged white-grey mechanical spider walker with gun turret).
 *
 * Strictly obeys KB Rule 23 (zero forbidden words) and Rule 3 (original renders, no publisher text/logos).
 */
import fs from 'node:fs';
import path from 'node:path';

const FLUX_URL = 'http://127.0.0.1:7880';
const OUT_DIR = path.resolve('tools/out/concepts-v2');
fs.mkdirSync(OUT_DIR, { recursive: true });

const args = process.argv.slice(2);
const force = args.includes('--force');
const onlyIdx = args.indexOf('--only');
const onlySet = onlyIdx >= 0 && args[onlyIdx + 1]
  ? new Set(args[onlyIdx + 1].split(',').map((s) => s.trim()).filter(Boolean))
  : null;
const seedOffsetIdx = args.indexOf('--seed-offset');
const seedOffset = seedOffsetIdx >= 0 ? Number(args[seedOffsetIdx + 1] || 0) : 0;

const MAP_TAIL =
  'hard-science military tactical machine, completely mechanical exposed hydraulic joints and actuators, no human face, no human helmet, weathered matte painted tabletop wargame miniature with chipped edge highlights and panel lines, three-quarter front view facing slightly right, full body visible, single machine centered, isolated on a plain pure white background, no display base, no shadow, wordless and untitled.';

export const SUBJECTS = [
  {
    slug: 'rdl-command',
    label: 'RDL Dune Command (RT-07T)',
    seed: 920101,
    prompt: `Heavy squat industrial military bipedal armored combat machine in weathered olive-drab khaki and dark gunmetal steel, completely headless boxy tank-like armored hull torso with an asymmetric rectangular multi-lens optical camera box and glowing amber sensor lens recessed into the front armor plate, protective steel tubular roll-cage bars and twin square multi-tube missile pod racks bolted on top of the hull, thick blocky rectangular armored shoulder plates, heavy slab rectangular steel riot shield bolted to left mechanical arm, bulky boxy industrial assault autocannon held by right mechanical manipulator arm, exposed hydraulic pistons and chunky angled mechanical reverse-jointed bipedal walker legs with wide clawed industrial steel feet, ${MAP_TAIL}`,
  },
  {
    slug: 'rdl-vanguard',
    label: 'RDL Mire Vanguard (RT-06)',
    seed: 920202,
    prompt: `Heavy brutal industrial military bipedal combat machine in weathered dusty yellow-ochre and dark charcoal gunmetal steel with chipped hazard stripes, completely headless squat armored box-hull torso covered in bolted reactive armor bricks and steel grab-bars with a small recessed three-lens military optical camera turret on the upper chest, massive heavy rectangular slab steel tower shield bolted to left mechanical arm, heavy industrial hydraulic pile-driver and straight rectangular steel cleaver blade mounted on right mechanical arm, bulky mechanical waist and thick piston-driven mechanical bipedal walker legs with wide splayed armored steel feet, ${MAP_TAIL}`,
  },
  {
    slug: 'rdl-railstriker',
    label: 'RDL Mire Rail-Striker (RT-06)',
    seed: 920303,
    prompt: `Heavy squat industrial military bipedal armored combat machine in weathered olive-tan ochre and dark charcoal gunmetal steel, completely headless boxy armored hull torso with an asymmetric rectangular multi-lens optical camera box and glowing amber sensor recessed behind steel tubular roll-cage bars, broad blocky rectangular armored shoulder plates, one long heavy angular rectangular electromagnetic railgun cannon barrel mounted over the right shoulder pointing forward, bulky mechanical right arm holding a compact stabilizer grip and bulky mechanical left arm equipped with a heavy multi-barrel rotary autocannon, exposed hydraulic pistons and chunky angled mechanical bipedal walker legs with wide clawed industrial steel feet, ${MAP_TAIL}`,
  },
  {
    slug: 'un-assault',
    label: 'UN Gray Wolf Gunner (TM31C)',
    seed: 920404,
    prompt: `Sleek angular high-tech military bipedal combat machine in weathered matte pale white-grey and dark slate navy composite armor over exposed dark graphite mechanical joints, sharp faceted angular chest hull with a tiny low-profile square optical camera sensor with glowing cyan lens tucked neatly between compact angled dark slate navy shoulder armor plates, exposed dark mechanical elbow and knee hydraulic linkages, heavy angular military bullpup rail-rifle held forward in both mechanical hands, agile faceted mechanical two-legged bipedal walker legs with mechanical armored feet, ${MAP_TAIL}`,
  },
  {
    slug: 'un-overwatch',
    label: 'UN Caracal Marksman (TM31R)',
    seed: 920505,
    prompt: `Sleek angular high-tech reconnaissance and marksman military bipedal combat machine in weathered matte pale arctic white-grey and dark slate navy composite armor over exposed dark graphite mechanical joints, sharp faceted angular chest hull with a tiny low-profile square optical camera sensor with glowing cyan lens tucked neatly between compact asymmetric angled dark slate navy shoulder plates and two thin short radio antennae on back, long slender barrel electromagnetic sniper railgun with rectangular scope held forward in both mechanical hands, strictly two agile faceted mechanical bipedal walker legs with armored feet, ${MAP_TAIL}`,
  },
  {
    slug: 'un-scout',
    label: 'UN Gray Wolf Breacher (TM31C)',
    seed: 920606,
    prompt: `Sleek angular high-tech close-quarters military bipedal combat machine in weathered matte tactical white-grey and dark slate navy composite armor over exposed dark graphite mechanical joints, sharp faceted angular chest hull with a tiny low-profile angular rectangular optical sensor turret with glowing cyan lens tucked between sharp raised shoulder plates, angled diamond-faceted composite tower shield and heavy hydraulic pile-bunker mounted on left mechanical arm, compact tactical carbine and angular combat vibroblade on right mechanical arm, agile faceted mechanical bipedal walker legs with mechanical feet, ${MAP_TAIL}`,
  },
  {
    slug: 'drone-hyena',
    label: 'RDL Hyena MG Quad-Drone (DTG-30M)',
    seed: 920707,
    prompt: `Compact military four-legged quadrupedal robotic dog ground combat drone in weathered olive-tan and dark gunmetal steel, squat angular armored rectangular body hull supported by four articulated mechanical dog-like robotic legs with exposed hydraulic pistons, compact armored rotating machine-gun turret with long gun barrel and optical camera sensor mounted on top of the back, ${MAP_TAIL}`,
  },
  {
    slug: 'drone-raven',
    label: 'UN Raven Flying Scout Drone (ADK60R)',
    seed: 920808,
    prompt: `Sleek angular high-tech military stealth VTOL flying reconnaissance drone in weathered matte arctic white-grey and dark slate navy composite panels, sharp forward-swept twin wing pods flanking a compact angular sensor fuselage with recessed glowing cyan optical camera dome and twin tail stabilizers, ducted thruster vents, ${MAP_TAIL}`,
  },
  {
    slug: 'drone-tarantula',
    label: 'UN Tarantula Quad-Walker Drone',
    seed: 920909,
    prompt: `Compact angular high-tech military four-legged spider-like robotic ground combat drone in weathered matte white-grey composite armor and dark graphite mechanical joints, low faceted armored carapace resting on four splayed articulated mechanical spider legs, angular twin-barrel rapid autocannon turret with glowing cyan optical sensor mounted on top, ${MAP_TAIL}`,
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
  await fetch(`${FLUX_URL}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ freeAfter: false }),
  }).catch(() => {});

  const targets = onlySet ? SUBJECTS.filter((s) => onlySet.has(s.slug)) : SUBJECTS;
  for (const item of targets) {
    await generateOne(item);
  }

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

  console.log('All v2 source-faithful concepts finished and ComfyUI VRAM freed.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
