import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../src/levels.js';
import { runAll, hashRecording, W, H } from '../src/sim.js';
import { starterDraft, sanitizeDraft, toLevel, encodeBoard, decodeBoard, verifySolution, encodeTakes, decodeTakes, seesawProblem, seesawClips, LIMITS, ALL, NONE, ARM, FAN_PUSH, GATE_DELAYS } from '../src/custom.js';

/** A built-in board as an editor draft. */
function asDraft(lv) {
  const plates = lv.plates || [];
  const plate = (when) => (!when.length ? NONE : when.length === 1 && plates.length > 1 ? plates.findIndex((p) => p.id === when[0]) : ALL);
  return {
    name: lv.name,
    takes: lv.takes,
    tray: lv.tray,
    par: lv.par,
    spout: lv.spout,
    goal: lv.goal,
    walls: lv.walls,
    plates: plates.map(({ x, y, w, h, toggle }) => ({ x, y, w, h, ...(toggle ? { toggle } : {}) })),
    gates: (lv.gates || []).map((g) => ({ wall: g.wall, plate: plate(g.opensWhen), delay: g.delay })),
    glass: (lv.tallies || []).map((t) => ({ wall: t.wall, need: t.need })),
    portals: lv.portals || [],
    star: lv.star,
    noBuild: lv.noBuild || [],
    scaffold: lv.scaffold || [],
    fans: (lv.fans || []).map(({ x, y, w, h, push, when }) => ({ x, y, w, h, push, plate: plate(when) })),
    belts: lv.belts || [],
    seesaws: lv.seesaws || [],
    mutes: lv.mutes || [],
    reverse: lv.reverse || [],
    speed: lv.speed || {},
    solution: lv.solution,
  };
}

test('every built-in board survives draft -> link -> level and replays bit for bit', () => {
  for (const lv of LEVELS) {
    const d = decodeBoard(encodeBoard(sanitizeDraft(asDraft(lv))));
    assert.ok(d, lv.id);
    const level = toLevel(d);
    for (const key of ['scaffold', 'belts', 'seesaws', 'mutes', 'gates', 'reverse']) assert.deepEqual(level[key], lv[key] || [], `${lv.id} ${key}`);
    assert.deepEqual(level.speed, lv.speed || {}, `${lv.id} speed`);
    assert.deepEqual(level.fans, (lv.fans || []).map((f) => ({ ...f })), lv.id);
    assert.deepEqual(level.solution, lv.solution.map((t) => t.map(({ type, x, y, angle }) => ({ type, x, y, angle }))), lv.id);
    assert.ok(verifySolution(level, d.solution), lv.id);
    assert.deepEqual(runAll(level, lv.solution).map(hashRecording), runAll(lv, lv.solution).map(hashRecording), lv.id);
  }
});

test('a draft or link from before scaffolding, fans, belts and seesaws still loads', () => {
  const old = { name: 'Old', walls: [[20, 580, 780, 580]], plates: [{ x: 100, y: 500, w: 80, h: 30 }], gates: [{ wall: [300, 400, 300, 580], plate: 0 }] };
  const d = sanitizeDraft(old);
  for (const key of ['scaffold', 'fans', 'belts', 'seesaws', 'mutes']) assert.deepEqual(d[key], [], key);
  const link = Buffer.from(JSON.stringify({ v: 1, n: 'Old', k: 1, t: [1], s: [100, 60], g: [50, 480, 100, 96], w: [20, 580, 780, 580] })).toString('base64url');
  const fromLink = decodeBoard(link);
  assert.equal(fromLink.name, 'Old');
  for (const key of ['scaffold', 'fans', 'belts', 'seesaws', 'mutes']) assert.deepEqual(fromLink[key], [], key);
  assert.deepEqual(toLevel(fromLink).fans, []);
});

test('a gate delay survives the link, snaps to a step, and is clamped', () => {
  const gate = (delay) => ({ wall: [300, 400, 300, 580], plate: 0, delay });
  const d = sanitizeDraft({ plates: [{ x: 100, y: 500, w: 80, h: 30 }], gates: [gate(60), gate(0), gate(100), gate(1e9), gate(-40), gate(undefined)] });
  assert.deepEqual(d.gates.map((g) => g.delay), [60, 0, 120, GATE_DELAYS.at(-1), 0, 0]);
  assert.deepEqual(decodeBoard(encodeBoard(d)).gates, d.gates);
  assert.deepEqual(toLevel(d).gates.slice(0, 3), [{ wall: [300, 400, 300, 580], opensWhen: ['A'], delay: 60 }, { wall: [300, 400, 300, 580], opensWhen: ['A'] }, { wall: [300, 400, 300, 580], opensWhen: ['A'], delay: 120 }]);
  const plain = sanitizeDraft({ plates: [{ x: 100, y: 500, w: 80, h: 30 }], gates: [gate(0)] });
  assert.ok(!JSON.parse(Buffer.from(encodeBoard(plain), 'base64url').toString()).gd, 'a board without delays keeps its old link');
  const hostile = Buffer.from(JSON.stringify({ v: 1, k: 1, t: [1], s: [100, 60], g: [50, 480, 100, 96], w: [20, 580, 780, 580], pl: [100, 500, 80, 30], ga: [300, 400, 300, 580, -1, 300, 400, 300, 580, -1], gd: [9e9, 'x', 5] })).toString('base64url');
  assert.deepEqual(decodeBoard(hostile).gates.map((g) => g.delay), [GATE_DELAYS.at(-1), 0]);
});

test('a gate with no plates to hear has no delay, so it is open from the first tick', () => {
  const d = sanitizeDraft({ gates: [{ wall: [300, 400, 300, 580], plate: ALL, delay: 120 }] });
  assert.equal(d.gates[0].delay, 0);
  assert.deepEqual(toLevel({ ...d, gates: [{ ...d.gates[0], delay: 120 }] }).gates, [{ wall: [300, 400, 300, 580], opensWhen: [] }]);
});

test('a fan follows its plate: none is always on, all needs every plate', () => {
  const d = sanitizeDraft({ plates: [{ x: 0, y: 0, w: 20, h: 20 }, { x: 40, y: 0, w: 20, h: 20 }], fans: [0, 1, ALL, NONE].map((plate) => ({ x: 100, y: 100, w: 50, h: 50, push: [0, -1800], plate })) });
  assert.deepEqual(toLevel(d).fans.map((f) => f.when), [['A'], ['B'], ['A', 'B'], []]);
});

test('a board seesaw may not cut through a wall, and swinging through one is flagged', () => {
  const lv = toLevel(sanitizeDraft({ spout: { x: 60, y: 60 }, walls: [[20, 580, 780, 580]] }));
  const p = { x: 400, y: 400, angle: 0, left: 100, right: 100 };
  assert.equal(seesawProblem(lv, p), null);
  assert.equal(seesawClips(lv, p), false);
  assert.match(seesawProblem({ ...lv, walls: [[450, 300, 450, 500]] }, p), /wall/);
  assert.match(seesawProblem({ ...lv, belts: [{ wall: [350, 380, 350, 480], speed: 100 }] }, p), /wall/);
  assert.match(seesawProblem(lv, { ...p, x: 50 }), /board/);
  assert.match(seesawProblem(lv, p, [{ ...p, x: 500 }]), /another seesaw/);
  assert.match(seesawProblem({ ...lv, spout: { x: 480, y: 400 } }, p), /spout/);
  const clipped = { ...lv, walls: [[480, 330, 480, 380]] };
  assert.equal(seesawProblem(clipped, p), null);
  assert.equal(seesawClips(clipped, p), true);
  assert.equal(seesawClips({ ...lv, walls: [[500, 400, 560, 400]] }, p), false, 'a wall the arm only touches is a stop');
  const link = encodeBoard(sanitizeDraft({ walls: [[450, 300, 450, 500]], seesaws: [p, { ...p, x: 200, left: 60, right: 60 }] }));
  assert.deepEqual(decodeBoard(link).seesaws.map((s) => s.x), [200], 'a link drops a seesaw that cuts through a wall');
});

test('a maximal board still fits in a link', () => {
  const big = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  const plates = big(LIMITS.plates, (i) => ({ x: 100 + i * 100, y: 555, w: 95, h: 35, toggle: true }));
  const d = sanitizeDraft({
    name: 'W'.repeat(LIMITS.name),
    takes: LIMITS.takes,
    tray: { plank: 5, long: 5, seesaw: 5, trampoline: 5, conveyor: 5, bumper: 5 },
    par: 29,
    spout: { x: 789, y: 589 },
    goal: { x: 705, y: 505, w: 85, h: 85 },
    walls: big(LIMITS.walls, (i) => [705 + i, 555, 795 - i, 595]),
    scaffold: big(LIMITS.scaffold, (i) => [705 + i, 455, 795 - i, 595]),
    plates,
    gates: big(LIMITS.gates, (i) => ({ wall: [705 + i, 555, 795, 595], plate: 5, delay: GATE_DELAYS.at(-1) })),
    glass: big(LIMITS.glass, (i) => ({ wall: [705 + i, 555, 795, 595], need: 4 })),
    portals: big(LIMITS.portals, () => ({ a: [705, 555], b: [785, 585] })),
    star: { x: 785, y: 585 },
    noBuild: big(LIMITS.noBuild, () => ({ x: 705, y: 505, w: 85, h: 85 })),
    fans: big(LIMITS.fans, () => ({ x: 705, y: 505, w: 85, h: 85, push: [-2700, -2700], plate: NONE })),
    belts: big(LIMITS.belts, (i) => ({ wall: [705 + i, 555, 795, 595], speed: 360 })),
    seesaws: big(LIMITS.seesaws, (i) => ({ x: 105 + 200 * i, y: 305, angle: 345, left: 95, right: 95 })),
    mutes: big(LIMITS.mutes, () => ({ x: 705, y: 505, w: 85, h: 85, take: 1 })),
  });
  d.solution = big(LIMITS.takes, () => big(10, () => ({ type: 'conveyor', x: 790, y: 590, angle: 345 })));
  assert.ok(encodeBoard(d).length <= LIMITS.link, String(encodeBoard(d).length));
  assert.ok(decodeBoard(encodeBoard(d)));
});

test('a link is compact', () => {
  const full = starterDraft();
  full.walls = Array.from({ length: LIMITS.walls }, (_, i) => [i * 10, 100, i * 10 + 50, 590]);
  assert.ok(encodeBoard(sanitizeDraft(full)).length < 2500);
});

test('verifySolution rejects solutions that miss, break the tray or sit in a no-build zone', () => {
  const lv = toLevel(sanitizeDraft(asDraft(LEVELS.find((l) => l.id === 'first-take'))));
  assert.equal(verifySolution(lv, [[]]), false);
  assert.equal(verifySolution(lv, [[{ type: 'bumper', x: 160, y: 120, angle: 0 }]]), false);
  assert.equal(verifySolution(lv, [[{ type: 'plank', x: 160, y: 120, angle: 15 }], []]), false);
  assert.equal(verifySolution({ ...lv, noBuild: [{ x: 0, y: 0, w: 800, h: 300 }] }, lv.solution), false);
});

test('sanitizeDraft clamps hostile values and caps counts', () => {
  const d = sanitizeDraft({
    name: '<img src=x onerror=alert(1)>\u202e' + 'x'.repeat(100),
    takes: 1e9,
    tray: { plank: 99, long: -4, rocket: 3, __proto__: { bumper: 5 } },
    par: Infinity,
    spout: { x: 1e308, y: -1e308 },
    goal: { x: NaN, y: 'a', w: 5, h: 5 },
    walls: Array.from({ length: 500 }, () => [1e9, -1e9, 'x', 4]).concat([[0, 0, 0, 0]], Array.from({ length: 100 }, () => [10, 10, 900, 700])),
    plates: Array.from({ length: 50 }, () => ({ x: 790, y: 590, w: 1e6, h: 1e6 })),
    gates: [{ wall: [0, 0, 100, 100], plate: 99 }],
    glass: [{ wall: [0, 0, 100, 100], need: 1000 }],
    portals: Array.from({ length: 9 }, () => ({ a: [1, 2], b: [3e9, 4] })),
    star: 'nope',
    scaffold: Array.from({ length: 50 }, () => [1e9, 'x', 3, 4]).concat([[10, 10, 50, 50]]),
    fans: [
      { x: 700, y: 500, w: 1e9, h: -5, push: [NaN, 1e9], plate: 99 },
      { x: 10, y: 10, w: 50, h: 50, push: 'up', plate: -99 },
      { x: 10, y: 10, w: 50, h: 50, push: [0, 0], plate: 'A' },
      'fan', null, { x: 'a' },
    ].concat(Array.from({ length: 20 }, () => ({ x: 10, y: 10, w: 50, h: 50, push: [1e308, -1e308], plate: 0 }))),
    belts: [{ wall: [0, 0, 100, 0], speed: 1e9 }, { wall: [0, 0, 100, 0], speed: -50 }, { wall: [0, 0, 0, 0], speed: 100 }, { wall: [0, 0, 100, 0], speed: 'x' }].concat(Array.from({ length: 20 }, () => ({ wall: [0, 0, 100, 0], speed: 100 }))),
    seesaws: [{ x: 1e9, y: -1e9, angle: 1e300, left: 1e9, right: -1e9 }, { x: 400, y: 300, angle: 'x', left: NaN, right: 103 }, { x: 'a', y: 1 }, null].concat(Array.from({ length: 20 }, () => ({ x: 400, y: 300, angle: 0, left: 90, right: 90 }))),
    mutes: [{ x: 10, y: 10, w: 50, h: 50, take: 99 }, { x: 10, y: 10, w: 50, h: 50, take: 'x' }, { x: 1e9, y: 10, w: 1e9, h: -1, take: -5 }, null].concat(Array.from({ length: 9 }, () => ({ x: 10, y: 10, w: 50, h: 50, take: 0 }))),
    solution: [[{ type: 'plank', x: 1e12, y: 5, angle: 1e300 }]],
  });
  assert.ok(!d.name.includes('<') && !d.name.includes('\u202e') && [...d.name].length <= LIMITS.name, d.name);
  assert.equal(d.takes, LIMITS.takes);
  assert.deepEqual(d.tray, { plank: LIMITS.tray });
  assert.equal(d.par, null);
  assert.deepEqual(d.spout, { x: W - 10, y: 10 });
  assert.deepEqual(d.goal, starterDraft().goal);
  assert.equal(d.walls.length, 0, 'the first 60 entries are all junk, so nothing past the cap sneaks in');
  assert.equal(d.plates.length, LIMITS.plates);
  for (const p of d.plates) assert.ok(p.x + p.w <= W && p.y + p.h <= H && p.w >= 10, JSON.stringify(p));
  assert.equal(d.gates[0].plate, LIMITS.plates - 1);
  assert.equal(d.glass[0].need, LIMITS.need);
  assert.equal(d.portals.length, LIMITS.portals);
  assert.equal(d.star, null);
  assert.equal(d.scaffold.length, 0, 'the first 20 scaffold entries are junk');
  assert.equal(d.fans.length, 3, 'junk fans are dropped and the cap counts them');
  assert.deepEqual(d.fans[0], { x: 700, y: 500, w: 100, h: 10, push: [0, FAN_PUSH.at(-1)], plate: d.plates.length - 1 });
  assert.deepEqual(d.fans[1].push, [0, -1800], 'a fan with no push blows up');
  assert.equal(d.fans[1].plate, NONE);
  assert.deepEqual([d.fans[2].push, d.fans[2].plate], [[0, -1800], ALL]);
  assert.equal(d.belts.length, LIMITS.belts - 1);
  assert.deepEqual(d.belts.slice(0, 3).map((b) => b.speed), [720, 50, 200]);
  assert.equal(d.seesaws.length, 2, 'junk seesaws count towards the cap');
  assert.deepEqual(d.seesaws[0], { x: W, y: 0, angle: d.seesaws[0].angle, left: ARM.max, right: ARM.min });
  assert.ok(d.seesaws[0].angle >= 0 && d.seesaws[0].angle < 360 && d.seesaws[0].angle % 15 === 0);
  assert.deepEqual(d.seesaws[1], { x: 400, y: 300, angle: 0, left: 90, right: 105 });
  assert.deepEqual(d.mutes.map((m) => m.take), [LIMITS.takes - 2, 0], 'a mute pad names a ghost, never the last take; junk counts towards the cap');
  assert.deepEqual(d.mutes[1], { x: W - 10, y: 10, w: 10, h: 10, take: 0 });
  for (const f of toLevel(d).fans) assert.ok(f.push.every(Number.isFinite) && f.x + f.w <= W && f.y + f.h <= H, JSON.stringify(f));
  assert.deepEqual(d.solution, [[{ type: 'plank', x: W, y: 10, angle: d.solution[0][0].angle }]]);
  assert.ok(d.solution[0][0].angle >= 0 && d.solution[0][0].angle < 360);
});

test('decodeBoard returns null for malformed links instead of throwing', () => {
  const b64 = (s) => Buffer.from(s).toString('base64url');
  for (const code of ['', '!!!', 'a', '%%%', b64('not json'), b64('[]'), b64('null'), b64('{"v":2}'), b64('"str"'), 'A'.repeat(LIMITS.link + 1), b64('\xff\xfe'), null, 42]) {
    assert.equal(decodeBoard(code), null, String(code).slice(0, 30));
  }
  assert.ok(decodeBoard(b64('{"v":1}')), 'an empty v1 board falls back to defaults');
});

test('take codec round-trips and drops junk', () => {
  const takes = [[{ type: 'plank', x: 160, y: 120, angle: 15 }], [], [{ type: 'bumper', x: 400, y: 300, angle: 0 }]];
  assert.deepEqual(decodeTakes(encodeTakes(takes)), takes);
  assert.deepEqual(decodeTakes('z1.2.3_p10.20.30_pNaN.1.1~~~~p1.1.1'), [[{ type: 'plank', x: 10, y: 20, angle: 30 }], [], [], []]);
});

test('a mute pad no later take can reach stays in the draft but not in the level or link', () => {
  const pad = (take) => ({ x: 100, y: 100, w: 50, h: 50, take });
  const d = sanitizeDraft({ takes: 2, mutes: [pad(0), pad(1)] });
  assert.deepEqual(d.mutes.map((m) => m.take), [0, 1], 'lowering Takes keeps the pad for when it goes back up');
  assert.deepEqual(toLevel(d).mutes.map((m) => m.take), [0]);
  assert.deepEqual(decodeBoard(encodeBoard(d)).mutes.map((m) => m.take), [0]);
  assert.deepEqual(toLevel(sanitizeDraft({ takes: 1, mutes: [pad(0)] })).mutes, []);
  assert.deepEqual(toLevel(sanitizeDraft({ ...d, takes: 3 })).mutes.map((m) => m.take), [0, 1]);
});

test('reverse takes survive the link; junk, the last take and boards with mute pads get none', () => {
  const d = sanitizeDraft({ takes: 3, reverse: [1, 0, 0, 2, -1, 'x', 1.5, null] });
  assert.deepEqual(d.reverse, [0, 1], 'only ghosts: never the last take');
  assert.deepEqual(decodeBoard(encodeBoard(d)).reverse, [0, 1]);
  assert.deepEqual(toLevel(d).reverse, [0, 1]);
  assert.deepEqual(toLevel({ ...d, takes: 2 }).reverse, [0], 'lowering Takes drops a reverse that is now the last take');
  assert.deepEqual(sanitizeDraft({ takes: 3, reverse: 'abc' }).reverse, []);
  assert.deepEqual(sanitizeDraft({}).reverse, []);
  const muted = sanitizeDraft({ takes: 3, reverse: [0], mutes: [{ x: 10, y: 10, w: 50, h: 50, take: 0 }] });
  assert.deepEqual(muted.reverse, [], 'reverse and mute pads do not mix');
  assert.equal(decodeBoard(encodeBoard(muted)).mutes.length, 1);
});

test('ghost speeds survive the link; junk, the last take, other values and boards with mute pads get none', () => {
  const d = sanitizeDraft({ takes: 4, speed: { 0: 2, 1: 0.5, 2: 2, 3: 2, x: 2, '-1': 0.5, 1.5: 2, __proto__: 2 } });
  assert.deepEqual(d.speed, { 0: 2, 1: 0.5, 2: 2 }, 'only ghosts: never the last take');
  assert.deepEqual(sanitizeDraft({ takes: 3, speed: { 0: 3, 1: '2', 2: 0.5 } }).speed, {}, 'only 2 and 0.5, and only ghosts');
  assert.deepEqual(decodeBoard(encodeBoard(d)).speed, { 0: 2, 1: 0.5, 2: 2 });
  assert.deepEqual(toLevel(d).speed, { 0: 2, 1: 0.5, 2: 2 });
  assert.deepEqual(toLevel({ ...d, takes: 2 }).speed, { 0: 2 }, 'lowering Takes drops a speed that is now the last take');
  for (const junk of ['abc', [2, 2], null, 7]) assert.deepEqual(sanitizeDraft({ takes: 3, speed: junk }).speed, {});
  assert.deepEqual(sanitizeDraft({}).speed, {});
  const muted = sanitizeDraft({ takes: 3, speed: { 0: 2 }, mutes: [{ x: 10, y: 10, w: 50, h: 50, take: 0 }] });
  assert.deepEqual(muted.speed, {}, 'speed and mute pads do not mix');
  assert.ok(!('sp' in JSON.parse(Buffer.from(encodeBoard(sanitizeDraft({ takes: 3 })), 'base64url').toString())), 'a board at normal speed keeps its old link');
  const link = (sp) => Buffer.from(JSON.stringify({ v: 1, n: 'S', k: 3, t: [1], s: [100, 60], g: [50, 480, 100, 96], w: [20, 580, 780, 580], sp })).toString('base64url');
  assert.deepEqual(decodeBoard(link([1, 0.5, 0, 2, 2, 2, 9, 2, 'x', 2])).speed, { 0: 2, 1: 0.5 });
  assert.deepEqual(decodeBoard(link('junk')).speed, {});
  const both = sanitizeDraft({ takes: 3, reverse: [0], speed: { 0: 2 } });
  assert.deepEqual([toLevel(both).reverse, toLevel(both).speed], [[0], { 0: 2 }], 'a ghost can be reversed and retimed');
});

test('toggle plates survive the link and the level; junk is a hold plate, and a board without toggles keeps its old link', () => {
  const rect = (x) => ({ x, y: 500, w: 80, h: 30 });
  const d = sanitizeDraft({ plates: [rect(100), { ...rect(200), toggle: true }, { ...rect(300), toggle: 'yes' }, { ...rect(400), toggle: 1 }] });
  assert.deepEqual(d.plates.map((p) => !!p.toggle), [false, true, false, false]);
  assert.deepEqual(decodeBoard(encodeBoard(d)).plates, d.plates);
  assert.deepEqual(toLevel(d).plates.map(({ id, toggle }) => [id, !!toggle]), [['A', false], ['B', true], ['C', false], ['D', false]]);
  const plain = sanitizeDraft({ plates: [rect(100)] });
  assert.ok(!('pt' in JSON.parse(Buffer.from(encodeBoard(plain), 'base64url').toString())));
  assert.ok(!('toggle' in decodeBoard(encodeBoard(plain)).plates[0]));
  const hostile = Buffer.from(JSON.stringify({ v: 1, k: 1, t: [1], s: [100, 60], g: [50, 480, 100, 96], w: [20, 580, 780, 580], pl: [100, 500, 80, 30, 200, 500, 80, 30], pt: [1, 7, 'x', -1, 1] })).toString('base64url');
  assert.deepEqual(decodeBoard(hostile).plates.map((p) => !!p.toggle), [false, true]);
  assert.deepEqual(decodeBoard(Buffer.from(JSON.stringify({ v: 1, k: 1, t: [1], s: [100, 60], g: [50, 480, 100, 96], w: [], pl: [100, 500, 80, 30], pt: 'abc' })).toString('base64url')).plates.map((p) => !!p.toggle), [false]);
});
