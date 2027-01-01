// Difficulty audit: for each board, how many single-part placements solve its key
// step, and how many solve it one take early (cheese). Optional JSON arg overrides
// TUNING, e.g. node tools/audit.mjs catapult '{"wallBounce":0.15}'.
import { LEVELS } from '../src/levels.js';
import { TUNING } from '../src/sim.js';
import { sweep } from './solve.mjs';

const STEPS = {
  'first-take': [{ label: 'take 1 (plank)', prior: [], type: 'plank', goal: 'success' }],
  boing: [
    { label: 'take 1 (trampoline)', prior: [], type: 'trampoline', goal: 'success' },
    { label: 'cheese: plank only', prior: [], type: 'plank', goal: 'success' },
  ],
  'hold-the-door': [
    { label: 'take 1 -> plate A', prior: [], type: 'long', goal: 'A' },
    { label: 'take 2 solve', prior: 'golden:1', type: 'long', goal: 'success' },
  ],
  catapult: [
    { label: 'take 2 solve', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
  ],
  billiards: [
    { label: 'take 2 solve', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
  ],
  uphill: [
    { label: 'take 1 (conveyor)', prior: [], type: 'conveyor', goal: 'success' },
    { label: 'cheese: plank only', prior: [], type: 'plank', goal: 'success' },
  ],
  pinball: [
    { label: 'take 1 (one bumper)', prior: [], type: 'bumper', goal: 'success' },
    { label: 'cheese: plank only', prior: [], type: 'plank', goal: 'success' },
  ],
  'knock-twice': [
    { label: 'take 1 -> glass touch', prior: [], type: 'plank', goal: 'glass' },
    { label: 'take 2 solve', prior: 'golden:1', type: 'plank', goal: 'success' },
  ],
  'third-time': [
    { label: 'take 3 solve', prior: 'golden:2', type: 'plank', goal: 'success' },
    { label: 'cheese: take 2 solve', prior: 'golden:1', type: 'plank', goal: 'success' },
  ],
  wormhole: [
    { label: 'take 2 solve', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
  ],
  'vanishing-bridge': [
    { label: 'take 2 solve', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
  ],
  updraft: [
    { label: 'take 1 -> plate A', prior: [], type: 'plank', goal: 'A' },
    { label: 'take 2 solve', prior: 'golden:1', type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
  ],
  relay: [
    { label: 'take 2 -> plate A', prior: [[]], type: 'plank', goal: 'A' },
    { label: 'take 3 solve', prior: 'golden:2', type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 -> A', prior: [], type: 'plank', goal: 'A' },
    { label: 'cheese: take 2 solve', prior: [[]], type: 'plank', goal: 'success' },
  ],
  playground: [
    { label: 'take 1 -> plate A', prior: [], type: 'long', goal: 'A' },
    { label: 'take 2 solve', prior: 'golden:1', type: 'long', goal: 'success' },
  ],
};

const [only, overrides] = process.argv.slice(2);
if (overrides) Object.assign(TUNING, JSON.parse(overrides));
for (const level of LEVELS) {
  if (only && only !== 'all' && only !== level.id) continue;
  for (const step of STEPS[level.id] || []) {
    const prior = typeof step.prior === 'string' ? level.solution.slice(0, Number(step.prior.split(':')[1])) : step.prior;
    const accept = step.goal === 'success' ? (r) => r.success : step.goal === 'glass' ? (r) => r.tallyTouches.some((t) => t.length) : (r) => r.platesDown[r.ticks - 1].includes(step.goal);
    const n = sweep(level, prior, step.type, accept).length;
    console.log(`${level.id.padEnd(14)} ${step.label.padEnd(22)} ${String(n).padStart(5)}`);
  }
}
