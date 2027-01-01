import { LEVELS } from '../src/levels.js';
import { runAll } from '../src/sim.js';

const [id, json] = process.argv.slice(2);
const level = LEVELS.find((l) => l.id === id);
const takes = json ? JSON.parse(json) : [[]];
runAll(level, takes).forEach((rec, i) => {
  const pts = [];
  for (let t = 0; t < rec.ticks; t += 30) pts.push(`${(t / 120).toFixed(2)}s:(${rec.frames[t * 2].toFixed(0)},${rec.frames[t * 2 + 1].toFixed(0)})`);
  const last = rec.ticks - 1;
  console.log(`take ${i + 1}: ticks=${rec.ticks} success=${rec.success} armedAt=${rec.armedAt} end=(${rec.frames[last * 2].toFixed(0)},${rec.frames[last * 2 + 1].toFixed(0)}) plates=${rec.platesDown[last]} events=${rec.events.filter(e=>e.kind!=='hit').map(e=>e.kind+'@'+e.t).join(',')}`);
  console.log('  ' + pts.join(' '));
});
