// Brute-force sweep of one part over the board for the next take, shared by the solver tools and the editor's estimate.
import { runAll, runTake, validPlacement, PART_TYPES } from './sim.js';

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

/** 1-5 from the scarcest key step's solution count (10px, 15°): fewer is harder, and a third take adds one. */
export function difficultyFor(count, takes) {
  const d = count >= 400 ? 1 : count >= 150 ? 2 : count >= 60 ? 3 : count >= 20 ? 4 : 5;
  return Math.min(5, d + (takes >= 3 ? 1 : 0));
}
