// Suggests star-token spots for a board: points that some, but not most, solutions of
// the key step pass through. Usage: node tools/starfind.mjs <board id> <type> <prior takes json>
import { LEVELS } from '../src/levels.js';
import { runAll, runTake, playback, R, STAR_R } from '../src/sim.js';
import { sweep } from './solve.mjs';

const [id, type, priorJson = '[]'] = process.argv.slice(2);
const level = LEVELS.find((l) => l.id === id);
const prior = priorJson.startsWith('golden:') ? level.solution.slice(0, Number(priorJson.split(':')[1])) : JSON.parse(priorJson);
const recs = runAll(level, prior);
const parts = prior.flatMap((ps, take) => ps.map((p) => ({ ...p, take })));
const hits = sweep(level, prior, type, (r) => r.success);
const G = 20;
const cover = new Map();
for (const p of hits) {
  const rec = runTake(level, parts.concat([p]), recs);
  const seen = new Set();
  const mark = (frames, n) => {
    for (let t = 0; t < n; t++) {
      const x = frames[t * 2];
      const y = frames[t * 2 + 1];
      for (let gx = Math.floor((x - R - STAR_R) / G); gx <= Math.ceil((x + R + STAR_R) / G); gx++)
        for (let gy = Math.floor((y - R - STAR_R) / G); gy <= Math.ceil((y + R + STAR_R) / G); gy++)
          if (Math.hypot(gx * G - x, gy * G - y) < R + STAR_R) seen.add(`${gx * G},${gy * G}`);
    }
  };
  mark(rec.frames, rec.ticks);
  for (const e of recs.map((r, k) => playback(level, r, k))) mark(e.frames, e.ticks);
  for (const k of seen) cover.set(k, (cover.get(k) || 0) + 1);
}
const rows = [...cover].map(([k, n]) => [k, n / hits.length]).filter(([, f]) => f > 0.04 && f < 0.3);
rows.sort((a, b) => a[1] - b[1]);
console.log(`${hits.length} solutions; ${rows.length} candidate spots (4-30% of solutions)`);
const pick = rows.filter((_, i) => i % Math.max(1, Math.floor(rows.length / 40)) === 0);
console.log(pick.map(([k, f]) => `${k}:${(f * 100).toFixed(0)}%`).join('  '));
