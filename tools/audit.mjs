// Difficulty audit: for each board, how many single-part placements solve its key
// step, and how many solve it one take early (cheese). A step's `level` overrides board
// keys, e.g. removing a piece to show it's needed. A goal of 'A' means the take ends on plate A,
// 'pass A' that it presses A at some point. Optional JSON arg overrides
// TUNING, e.g. node tools/audit.mjs catapult '{"wallBounce":0.15}'.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { LEVELS } from '../src/levels.js';
import { TUNING } from '../src/sim.js';
import { sweep, difficultyFor } from '../src/sweep.js';

const STEPS = {
  'first-take': [{ label: 'take 1 (plank)', prior: [], type: 'plank', goal: 'success' }],
  'call-and-response': [
    { label: 'take 2 solve', prior: 'golden:1', type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: take 2, no plate', prior: 'golden:1', type: 'plank', goal: 'success', level: { plates: [] } },
  ],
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
  'fast-forward': [
    { label: 'take 2 solve', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: no speed', prior: [[]], type: 'plank', goal: 'success', level: { speed: {} } },
    { label: 'cheese: half time', prior: [[]], type: 'plank', goal: 'success', level: { speed: { 0: 0.5 } } },
  ],
  'half-time': [
    { label: 'take 2 solve', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: no speed', prior: [[]], type: 'plank', goal: 'success', level: { speed: {} } },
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
  brittle: [
    { label: 'take 1 -> glass touch', prior: [], type: 'plank', goal: 'glass' },
    { label: 'take 2 solve', prior: 'golden:1', type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: take 2, empty 1', prior: [[]], type: 'plank', goal: 'success' },
  ],
  bellows: [
    { label: 'take 1 -> plate A', prior: [], type: 'plank', goal: 'A' },
    { label: 'take 2 -> glass touch', prior: 'golden:1', type: 'plank', goal: 'glass' },
    { label: 'take 3 solve', prior: 'golden:2', type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: take 2 solve', prior: 'golden:1', type: 'plank', goal: 'success' },
    { label: 'cheese: take 2, empty 1', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 3, empty 1', prior: [[], [{ type: 'plank', x: 430, y: 130, angle: 30 }]], type: 'plank', goal: 'success' },
    { label: 'cheese: empty 1 and 2', prior: [[], []], type: 'plank', goal: 'success' },
    { label: 'cheese: fan first, then A', prior: [[{ type: 'plank', x: 430, y: 130, angle: 30 }], [{ type: 'plank', x: 380, y: 220, angle: 150 }]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 3, no fan', prior: 'golden:2', type: 'plank', goal: 'success', level: { fans: [] } },
  ],
  'light-switch': [
    { label: 'take 1 -> plate B', prior: [], type: 'plank', goal: 'B' },
    { label: 'take 2 solve', prior: 'golden:1', type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: take 2, empty 1', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: A holds, not flips', prior: 'golden:1', type: 'plank', goal: 'success', level: { plates: [{ id: 'A', x: 300, y: 253, w: 200, h: 50 }, { id: 'B', x: 24, y: 520, w: 132, h: 38 }] } },
  ],
  'porch-light': [
    { label: 'take 1 -> switch A', prior: [], type: 'plank', goal: 'A' },
    { label: 'take 2 solve', prior: 'golden:1', type: 'plank', goal: 'success' },
    { label: 'take 2 after a flat take 1', prior: [[{ type: 'plank', x: 80, y: 370, angle: 0 }]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: take 2, empty 1', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: no reverse', prior: 'golden:1', type: 'plank', goal: 'success', level: { reverse: [] } },
    { label: 'cheese: A holds, not flips', prior: 'golden:1', type: 'plank', goal: 'success', level: { plates: [{ id: 'A', x: 134, y: 524, w: 89, h: 38 }] } },
  ],
  'third-time': [
    { label: 'take 3 solve', prior: 'golden:2', type: 'plank', goal: 'success' },
    { label: 'cheese: take 2 solve', prior: 'golden:1', type: 'plank', goal: 'success' },
    { label: 'cheese: take 2 (empty 1)', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
  ],
  wormhole: [
    { label: 'take 1 -> plate A', prior: [], type: 'plank', goal: 'A' },
    { label: 'take 2 solve', prior: 'golden:1', type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: take 2, no ghost', prior: [[]], type: 'plank', goal: 'success' },
  ],
  slapback: [
    { label: 'take 1 -> taps plate A', prior: [], type: 'plank', goal: 'pass A' },
    { label: 'take 2 solve', prior: 'golden:1', type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 ends on A', prior: [], type: 'plank', goal: 'A' },
    { label: 'cheese: take 2, empty 1', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 2, no delay', prior: 'golden:1', type: 'plank', goal: 'success', level: { gates: [{ wall: [510, 400, 510, 560], opensWhen: ['A'] }] } },
  ],
  rewind: [
    { label: 'take 1 -> plate A', prior: [], type: 'plank', goal: 'A' },
    { label: 'take 2 solve', prior: 'golden:1', type: 'plank', goal: 'success' },
    { label: 'take 2 after a high take 1', prior: [[{ type: 'plank', x: 400, y: 80, angle: 165 }]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: take 2, empty 1', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: no reverse', prior: 'golden:1', type: 'plank', goal: 'success', level: { reverse: [] } },
    { label: 'cheese: no reverse, high take 1', prior: [[{ type: 'plank', x: 400, y: 80, angle: 165 }]], type: 'plank', goal: 'success', level: { reverse: [] } },
  ],
  'return-ticket': [
    { label: 'take 2 solve', prior: 'golden:1', type: 'plank', goal: 'success' },
    { label: 'take 2 after a low take 1', prior: [[{ type: 'plank', x: 300, y: 200, angle: 150 }]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: take 2, empty 1', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: no reverse', prior: 'golden:1', type: 'plank', goal: 'success', level: { reverse: [] } },
    { label: 'cheese: no reverse, low take 1', prior: [[{ type: 'plank', x: 300, y: 200, angle: 150 }]], type: 'plank', goal: 'success', level: { reverse: [] } },
    { label: 'cheese: no portal', prior: 'golden:1', type: 'plank', goal: 'success', level: { portals: [] } },
  ],
  'pre-echo': [
    { label: 'take 2 solve', prior: 'golden:1', type: 'plank', goal: 'success' },
    { label: 'take 2, late catch', prior: [[{ type: 'plank', x: 300, y: 490, angle: 45 }]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: take 2, empty 1', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: no reverse', prior: 'golden:1', type: 'plank', goal: 'success', level: { reverse: [] } },
    { label: 'cheese: no reverse, late', prior: [[{ type: 'plank', x: 300, y: 490, angle: 45 }]], type: 'plank', goal: 'success', level: { reverse: [] } },
    { label: 'cheese: no reverse, empty', prior: [[]], type: 'plank', goal: 'success', level: { reverse: [] } },
  ],
  'conveyor-loop': [
    { label: 'take 1 -> plate A', prior: [], type: 'plank', goal: 'A' },
    { label: 'take 2 solve', prior: 'golden:1', type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: take 2, empty 1', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: 1 -> A, no belt', prior: [], type: 'plank', goal: 'A', level: { belts: [] } },
    { label: 'cheese: 1 -> A, no ring', prior: [], type: 'plank', goal: 'A', level: { portals: [] } },
    { label: 'cheese: take 2, no belt', prior: 'golden:1', type: 'plank', goal: 'success', level: { belts: [] } },
    { label: 'cheese: take 2, no ring', prior: 'golden:1', type: 'plank', goal: 'success', level: { portals: [] } },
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
  'through-the-floor': [
    { label: 'take 1 -> plate A', prior: [], type: 'plank', goal: 'A' },
    { label: 'take 2 solve', prior: 'golden:1', type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
  ],
  trapdoor: [
    { label: 'take 2 solve', prior: 'golden:1', type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: take 2, empty 1', prior: [[]], type: 'plank', goal: 'success' },
  ],
  'jet-stream': [
    { label: 'take 2 solve', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
  ],
  chord: [
    { label: 'take 1 -> plate A', prior: [], type: 'long', goal: 'A' },
    { label: 'take 2 -> plate B', prior: 'golden:1', type: 'long', goal: 'B' },
    { label: 'take 3 solve', prior: 'golden:2', type: 'long', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'long', goal: 'success' },
    { label: 'cheese: take 2 solve', prior: 'golden:1', type: 'long', goal: 'success' },
    { label: 'cheese: take 2 -> B', prior: [[]], type: 'long', goal: 'B' },
  ],
  hairpin: [
    { label: 'take 2 solve', prior: 'golden:1', type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: take 2, empty 1', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: wait first', prior: [[{ type: 'plank', x: 440, y: 170, angle: 30 }]], type: 'plank', goal: 'success' },
    { label: 'cheese: no seesaw', prior: 'golden:1', type: 'plank', goal: 'success', level: { seesaws: [] } },
  ],
  'relay-race': [
    { label: 'take 3 solve', prior: 'golden:2', type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: take 2 solve', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: race first', prior: [[{ type: 'plank', x: 320, y: 120, angle: 150 }]], type: 'plank', goal: 'success' },
    { label: 'cheese: seesaw first', prior: [[{ type: 'plank', x: 350, y: 90, angle: 30 }]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 3, no fan', prior: 'golden:2', type: 'plank', goal: 'success', level: { fans: [] } },
  ],
  retrograde: [
    { label: 'take 2 -> plate A', prior: 'golden:1', type: 'plank', goal: 'A' },
    { label: 'take 3 solve', prior: 'golden:2', type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: take 2 solve', prior: 'golden:1', type: 'plank', goal: 'success' },
    { label: 'cheese: take 2, empty 1', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 3, empty 1', prior: [[], [{ type: 'plank', x: 260, y: 180, angle: 90 }]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 3, empty 2', prior: [[{ type: 'plank', x: 370, y: 130, angle: 150 }], []], type: 'plank', goal: 'success' },
    { label: 'cheese: no reverse', prior: 'golden:2', type: 'plank', goal: 'success', level: { reverse: [] } },
    { label: 'alt: take 3, empty 2 (knocked onto A)', prior: [[{ type: 'plank', x: 360, y: 90, angle: 165 }], []], type: 'plank', goal: 'success' },
  ],
  'fast-rewind': [
    { label: 'take 2 solve', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: no reverse', prior: [[]], type: 'plank', goal: 'success', level: { reverse: [] } },
    { label: 'cheese: normal speed', prior: [[]], type: 'plank', goal: 'success', level: { speed: {} } },
    { label: 'cheese: half time', prior: [[]], type: 'plank', goal: 'success', level: { speed: { 0: 0.5 } } },
    { label: 'cheese: forwards, 1x', prior: [[]], type: 'plank', goal: 'success', level: { reverse: [], speed: {} } },
  ],
  'double-relay': [
    { label: 'take 1 -> plate A', prior: [], type: 'plank', goal: 'A' },
    { label: 'take 3 solve', prior: 'golden:2', type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: take 2 solve', prior: 'golden:1', type: 'plank', goal: 'success' },
    { label: 'cheese: take 2, empty 1', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 3, empty 1', prior: [[], [{ type: 'plank', x: 390, y: 120, angle: 30 }]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 3, empty 2', prior: [[{ type: 'plank', x: 330, y: 180, angle: 150 }], []], type: 'plank', goal: 'success' },
    { label: 'cheese: no speed', prior: 'golden:2', type: 'plank', goal: 'success', level: { speed: {} } },
    { label: 'cheese: no speed, slow 2', prior: [[{ type: 'plank', x: 330, y: 180, angle: 150 }], [{ type: 'plank', x: 400, y: 80, angle: 15 }]], type: 'plank', goal: 'success', level: { speed: {} } },
    { label: 'cheese: no speed, fast 1', prior: [[{ type: 'plank', x: 370, y: 170, angle: 150 }], [{ type: 'plank', x: 400, y: 80, angle: 15 }]], type: 'plank', goal: 'success', level: { speed: {} } },
    { label: 'cheese: no speed, late 2', prior: [[{ type: 'plank', x: 410, y: 160, angle: 0 }], [{ type: 'plank', x: 370, y: 150, angle: 75 }]], type: 'plank', goal: 'success', level: { speed: {} } },
    { label: 'cheese: half time', prior: 'golden:2', type: 'plank', goal: 'success', level: { speed: { 0: 0.5 } } },
    { label: 'cheese: knock, then A', prior: [[{ type: 'plank', x: 390, y: 120, angle: 30 }], [{ type: 'plank', x: 350, y: 80, angle: 150 }]], type: 'plank', goal: 'success' },
  ],
  'two-switches': [
    { label: 'take 2 -> switch B on', prior: 'golden:1', type: 'long', goal: 'B' },
    { label: 'take 3 solve', prior: 'golden:2', type: 'long', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'long', goal: 'success' },
    { label: 'cheese: take 2 solve', prior: 'golden:1', type: 'long', goal: 'success' },
    { label: 'cheese: take 2 after B a', prior: [[{ type: 'long', x: 360, y: 140, angle: 165 }]], type: 'long', goal: 'success' },
    { label: 'cheese: take 2 after B b', prior: [[{ type: 'long', x: 330, y: 120, angle: 165 }]], type: 'long', goal: 'success' },
    { label: 'cheese: take 2 after B c', prior: [[{ type: 'long', x: 340, y: 120, angle: 150 }]], type: 'long', goal: 'success' },
    { label: 'cheese: take 2 after B d', prior: [[{ type: 'long', x: 390, y: 120, angle: 150 }]], type: 'long', goal: 'success' },
    { label: 'cheese: B, then bare', prior: [[{ type: 'long', x: 360, y: 140, angle: 165 }], []], type: 'long', goal: 'success' },
    { label: 'cheese: two bare drops', prior: [[], []], type: 'long', goal: 'success' },
    { label: 'cheese: no toggles', prior: 'golden:2', type: 'long', goal: 'success', level: { plates: [{ id: 'A', x: 44, y: 250, w: 712, h: 36 }, { id: 'B', x: 44, y: 400, w: 152, h: 60 }] } },
    { label: 'compare: B a hold plate', prior: 'golden:2', type: 'long', goal: 'success', level: { plates: [{ id: 'A', x: 44, y: 250, w: 712, h: 36, toggle: true }, { id: 'B', x: 44, y: 400, w: 152, h: 60 }] } },
    { label: 'cheese: A a hold plate', prior: 'golden:2', type: 'long', goal: 'success', level: { plates: [{ id: 'A', x: 44, y: 250, w: 712, h: 36 }, { id: 'B', x: 44, y: 400, w: 152, h: 60, toggle: true }] } },
  ],
  'echo-of-an-echo': [
    { label: 'take 3 solve', prior: 'golden:2', type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: take 2 solve', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: shortcut first', prior: [[{ type: 'plank', x: 440, y: 80, angle: 150 }]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 3, 1 part', prior: [[], []], type: 'plank', goal: 'success' },
  ],
  'seesaw-relay': [
    { label: 'take 2 -> plate A', prior: 'golden:1', type: 'plank', goal: 'A' },
    { label: 'take 3 solve', prior: 'golden:2', type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 -> A', prior: [], type: 'plank', goal: 'pass A' },
    { label: 'cheese: take 2 solve', prior: 'golden:1', type: 'plank', goal: 'success' },
    { label: 'cheese: empty 1, 2 -> A', prior: [[]], type: 'plank', goal: 'pass A' },
    { label: 'cheese: funnel first', prior: [[], [{ type: 'plank', x: 320, y: 120, angle: 150 }]], type: 'plank', goal: 'success' },
    { label: 'cheese: no seesaw', prior: 'golden:1', type: 'plank', goal: 'A', level: { seesaws: [] } },
  ],
  relay: [
    { label: 'take 2 -> plate A', prior: [[]], type: 'plank', goal: 'A' },
    { label: 'take 3 solve', prior: 'golden:2', type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 -> A', prior: [], type: 'plank', goal: 'A' },
    { label: 'cheese: take 2 solve', prior: [[]], type: 'plank', goal: 'success' },
  ],
  'memory-lane': [
    { label: 'take 2 solve', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
  ],
  'belt-relay': [
    { label: 'take 2 solve', prior: 'golden:1', type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 conveyor', prior: [], type: 'conveyor', goal: 'success' },
    { label: 'cheese: take 1 plank', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: take 2, empty 1', prior: [[]], type: 'conveyor', goal: 'success' },
    { label: 'cheese: plank first', prior: [[{ type: 'plank', x: 200, y: 240, angle: 30 }]], type: 'conveyor', goal: 'success' },
  ],
  crosswind: [
    { label: 'take 2 solve', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
  ],
  'slow-fuse': [
    { label: 'take 1 -> plate A', prior: [], type: 'plank', goal: 'A' },
    { label: 'take 2 solve', prior: 'golden:1', type: 'plank', goal: 'success' },
    { label: 'alt: take 2, slow take 1', prior: [[{ type: 'plank', x: 400, y: 140, angle: 165 }]], type: 'plank', goal: 'success' },
    { label: 'alt: take 2, fast take 1', prior: [[{ type: 'plank', x: 430, y: 140, angle: 60 }]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: take 2, empty 1', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 2, no delay', prior: 'golden:1', type: 'plank', goal: 'success', level: { gates: [{ wall: [660, 177, 550, 183], opensWhen: ['A'] }] } },
    { label: 'cheese: take 2, no fan', prior: 'golden:1', type: 'plank', goal: 'success', level: { fans: [] } },
  ],
  'step-aside': [
    { label: 'take 1 -> plate A', prior: [], type: 'plank', goal: 'A' },
    { label: 'take 2 solve', prior: 'golden:1', type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: take 2, empty 1', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: no mute pad', prior: 'golden:1', type: 'plank', goal: 'success', level: { mutes: [] } },
  ],
  muffle: [
    { label: 'take 2 solve', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: no mute pads', prior: [[]], type: 'plank', goal: 'success', level: { mutes: [] } },
    { label: 'cheese: early pad only', prior: [[]], type: 'plank', goal: 'success', level: { mutes: [{ x: 265, y: 175, w: 80, h: 50, take: 0 }] } },
  ],
  'left-on': [
    { label: 'take 2 -> A on', prior: [[]], type: 'plank', goal: 'A' },
    { label: 'take 3 solve', prior: 'golden:2', type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: take 2 solve', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: no mute pad', prior: 'golden:2', type: 'plank', goal: 'success', level: { mutes: [] } },
    { label: 'cheese: 2 -> A, no mute', prior: [[]], type: 'plank', goal: 'A', level: { mutes: [] } },
    { label: 'cheese: A holds, not flips', prior: 'golden:2', type: 'plank', goal: 'success', level: { plates: [{ id: 'A', x: 660, y: 145, w: 60, h: 150 }] } },
    { label: 'cheese: muted too soon', prior: [[], [{ type: 'plank', x: 380, y: 230, angle: 135 }]], type: 'plank', goal: 'success' },
  ],
  quartet: [
    { label: 'take 2 -> glass touch', prior: 'golden:1', type: 'plank', goal: 'glass' },
    { label: 'take 4 solve', prior: 'golden:3', type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: take 2 solve', prior: 'golden:1', type: 'plank', goal: 'success' },
    { label: 'cheese: take 2, empty 1', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 3 solve', prior: 'golden:2', type: 'plank', goal: 'success' },
    { label: 'cheese: empty 1 and 2', prior: [[], []], type: 'plank', goal: 'success' },
    { label: 'cheese: lap before glass', prior: [[], [{ type: 'plank', x: 440, y: 120, angle: 15 }]], type: 'plank', goal: 'success' },
    { label: 'cheese: lap, no plate', prior: [[{ type: 'plank', x: 440, y: 120, angle: 15 }], [{ type: 'plank', x: 430, y: 180, angle: 150 }]], type: 'plank', goal: 'success' },
    { label: 'cheese: glass, then lap', prior: [[{ type: 'plank', x: 430, y: 180, angle: 150 }], [{ type: 'plank', x: 440, y: 120, angle: 15 }]], type: 'plank', goal: 'success' },
  ],
  'round-trip': [
    { label: 'take 2 -> plate A', prior: 'golden:1', type: 'plank', goal: 'A' },
    { label: 'take 3 solve', prior: 'golden:2', type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: take 2 solve', prior: 'golden:1', type: 'plank', goal: 'success' },
    { label: 'cheese: shaft first', prior: [[{ type: 'plank', x: 410, y: 90, angle: 15 }]], type: 'plank', goal: 'success' },
    { label: 'cheese: 2 -> A, no ring', prior: 'golden:1', type: 'plank', goal: 'A', level: { portals: [] } },
    { label: 'cheese: take 3, no fan', prior: 'golden:2', type: 'plank', goal: 'success', level: { fans: [] } },
    { label: 'cheese: take 3, no seesaw', prior: 'golden:2', type: 'plank', goal: 'success', level: { seesaws: [] } },
  ],
  headcount: [
    { label: 'take 2 -> glass touch', prior: [[]], type: 'plank', goal: 'glass' },
    { label: 'take 3 -> plate A', prior: 'golden:2', type: 'plank', goal: 'A' },
    { label: 'take 4 solve', prior: 'golden:3', type: 'plank', goal: 'success' },
    { label: 'cheese: take 1 solve', prior: [], type: 'plank', goal: 'success' },
    { label: 'cheese: take 2 solve', prior: [[]], type: 'plank', goal: 'success' },
    { label: 'cheese: take 2 -> plate A', prior: [[]], type: 'plank', goal: 'A' },
    { label: 'cheese: take 3 solve', prior: 'golden:2', type: 'plank', goal: 'success' },
    { label: 'cheese: empty 1 and 2', prior: [[], []], type: 'plank', goal: 'success' },
    { label: 'cheese: no knocker', prior: [[{ type: 'plank', x: 600, y: 180, angle: 90 }], [{ type: 'plank', x: 570, y: 150, angle: 60 }]], type: 'plank', goal: 'success' },
    { label: 'cheese: shelf, no knocker', prior: [[{ type: 'plank', x: 600, y: 180, angle: 90 }], [{ type: 'plank', x: 560, y: 150, angle: 60 }]], type: 'plank', goal: 'success' },
    { label: 'cheese: glass never gives', prior: 'golden:3', type: 'plank', goal: 'success', level: { tallies: [{ wall: [540, 300, 640, 320], need: 5 }] } },
  ],
  playground: [
    { label: 'take 1 -> plate A', prior: [], type: 'long', goal: 'A' },
    { label: 'take 2 solve', prior: 'golden:1', type: 'long', goal: 'success' },
  ],
};

function count(base, step) {
  const level = { ...base, ...step.level };
  const prior = typeof step.prior === 'string' ? level.solution.slice(0, Number(step.prior.split(':')[1])) : step.prior;
  const accept =
    step.goal === 'success' ? (r) => r.success
    : step.goal === 'glass' ? (r) => r.tallyTouches.some((t) => t.length)
    : step.goal.startsWith('pass ') ? (r) => r.platesDown.some((down) => down.includes(step.goal.slice(5)))
    : (r) => r.platesDown[r.ticks - 1].includes(step.goal);
  return sweep(level, prior, step.type, accept).length;
}

/** 1-5 from the scarcest key step: fewer solutions is harder, and a third take adds one. */
function suggestDifficulty(level, counts) {
  const key = (STEPS[level.id] || []).filter((s) => !/^(cheese|alt|compare):/.test(s.label)).map((s) => counts[s.label]);
  if (!key.length) return null;
  return difficultyFor(Math.min(...key), level.takes);
}

if (isMainThread) {
  const [only, overrides = '{}'] = process.argv.slice(2);
  const jobs = LEVELS.filter((l) => !only || only === 'all' || only === l.id).flatMap((level) => (STEPS[level.id] || []).map((step) => ({ id: level.id, step })));
  const lines = new Array(jobs.length);
  const counts = {};
  let next = 0;
  let printed = 0;
  const flush = () => {
    while (printed < jobs.length && lines[printed] != null) {
      const { id } = jobs[printed];
      console.log(lines[printed++]);
      if (jobs[printed]?.id === id) continue;
      const level = LEVELS.find((l) => l.id === id);
      const d = suggestDifficulty(level, counts[id]);
      if (d != null) console.log(`${id.padEnd(18)} ${'difficulty'.padEnd(24)} ${String(d).padStart(5)}${level.difficulty === d ? '' : `  <- levels.js has ${level.difficulty ?? 'none'}`}`);
    }
  };
  const workers = Math.min(jobs.length, Math.max(1, availableParallelism() - 1));
  for (let w = 0; w < workers; w++) {
    const worker = new Worker(new URL(import.meta.url), { workerData: { overrides } });
    const feed = () => (next < jobs.length ? worker.postMessage({ i: next, ...jobs[next++] }) : worker.terminate());
    worker.on('message', ({ i, n }) => {
      const { id, step } = jobs[i];
      (counts[id] ??= {})[step.label] = n;
      lines[i] = `${id.padEnd(18)} ${step.label.padEnd(24)} ${String(n).padStart(5)}`;
      flush();
      feed();
    });
    feed();
  }
} else {
  Object.assign(TUNING, JSON.parse(workerData.overrides));
  parentPort.on('message', ({ i, id, step }) => parentPort.postMessage({ i, n: count(LEVELS.find((l) => l.id === id), step) }));
}
