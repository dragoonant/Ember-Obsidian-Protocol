import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = path.resolve('public/audio');
const files = [];
for (const sub of ['music', 'sfx']) {
  const dir = path.join(root, sub);
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir).sort()) {
    if (f.endsWith('.mp3')) files.push(path.join(dir, f));
  }
}

console.log(`Auditing ${files.length} MP3 files with ffmpeg volumedetect...`);
let bad = 0;
for (const f of files) {
  const rel = path.relative(root, f).replace(/\\/g, '/');
  let stderr = '';
  try {
    execFileSync('ffmpeg', ['-i', f, '-af', 'volumedetect', '-f', 'null', '-'], {
      stdio: ['ignore', 'ignore', 'pipe'],
    });
  } catch (e) {
    stderr = e.stderr?.toString() || '';
  }
  // ffmpeg exits 0 on valid files, so read stderr via spawnSync instead
  const { spawnSync } = await import('node:child_process');
  const res = spawnSync('ffmpeg', ['-i', f, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' });
  stderr = res.stderr || '';
  const mMean = stderr.match(/mean_volume:\s*([-\d.]+)\s*dB/);
  const mMax = stderr.match(/max_volume:\s*([-\d.]+)\s*dB/);
  const mean = mMean ? parseFloat(mMean[1]) : -99;
  const max = mMax ? parseFloat(mMax[1]) : -99;
  const ok = max >= -25 && mean >= -42;
  if (!ok) bad++;
  console.log(`  [${ok ? 'OK' : 'FAIL'}] ${rel.padEnd(28)} mean=${mean.toFixed(1)} dB  max=${max.toFixed(1)} dB`);
}
console.log(`Audit complete: ${files.length - bad}/${files.length} healthy.`);
if (bad > 0) process.exit(2);
