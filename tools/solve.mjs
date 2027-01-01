// Brute-force a single part for the next take, given earlier takes. Prints every
// placement that satisfies the goal; the count is a rough difficulty signal.
import { LEVELS } from '../src/levels.js';
import { runAll, runTake, validPlacement, PART_TYPES } from '../src/sim.js';

export function sweep(level, priorTakes, type, accept, { step = 10, angles = 15, region, fixed = [] } = {}) {
  const parts = priorTakes.flatMap((ps, take) => ps.map((p) => ({ ...p, take }))).concat(fixed);
  const recs = runAll(level, priorTakes);
  const r = region || { x0: 0, x1: 800, y0: 0, y1: 600 };
  const hits = [];
  for (let x = r.x0; x <= r.x1; x += step)
    for (let y = r.y0; y <= r.y1; y += step)
      for (let angle = 0; angle < (PART_TYPES[type].belt ? 360 : PART_TYPES[type].kick ? 1 : 180); angle += angles) {
        const part = { type, x, y, angle };
        if (!validPlacement(level, part)) continue;
        const rec = runTake(level, parts.concat([part]), recs);
        if (accept(rec)) hits.push(part);
      }
  return hits;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [id, type, priorJson, goal = 'success', regionJson, fixedJson] = process.argv.slice(2);
  const level = LEVELS.find((l) => l.id === id);
  const prior = priorJson ? JSON.parse(priorJson) : [];
  const accept =
    goal === 'success' ? (r) => r.success
    : goal === 'glass' ? (r) => r.tallyTouches.some((t) => t.length)
    : goal === 'catapult' ? (r) => r.success && r.events.some((e) => e.kind === 'ghost-seesaw') && !r.events.some((e) => e.kind === 'echo-hit')
    : (r) => goal.split('').every((p) => r.platesDown[r.ticks - 1].includes(p));
  const t0 = performance.now();
  const hits = sweep(level, prior, type, accept, { region: regionJson && regionJson !== '-' ? JSON.parse(regionJson) : undefined, fixed: fixedJson ? JSON.parse(fixedJson) : [] });
  console.log(`${hits.length} placements in ${((performance.now() - t0) / 1000).toFixed(1)}s`);
  for (const h of hits.slice(0, 40)) console.log(JSON.stringify(h));
}
