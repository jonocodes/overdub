import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../src/levels.js';
import { runAll, W, H } from '../src/sim.js';
import { starterDraft, sanitizeDraft, toLevel, encodeBoard, decodeBoard, verifySolution, encodeTakes, decodeTakes, LIMITS } from '../src/custom.js';

/** A built-in board as an editor draft, for boards made only of editor pieces. */
function asDraft(lv) {
  const plates = lv.plates || [];
  return {
    name: lv.name,
    takes: lv.takes,
    tray: lv.tray,
    par: lv.par,
    spout: lv.spout,
    goal: lv.goal,
    walls: lv.walls,
    plates: plates.map(({ x, y, w, h }) => ({ x, y, w, h })),
    gates: (lv.gates || []).map((g) => ({ wall: g.wall, plate: g.opensWhen.length === 1 && plates.length > 1 ? plates.findIndex((p) => p.id === g.opensWhen[0]) : -1 })),
    glass: (lv.tallies || []).map((t) => ({ wall: t.wall, need: t.need })),
    portals: lv.portals || [],
    star: lv.star,
    noBuild: lv.noBuild || [],
    solution: lv.solution,
  };
}

const editable = LEVELS.filter((lv) => !lv.belts && !lv.seesaws && !lv.scaffold && !lv.fans);

test('editable built-in boards survive draft -> link -> level and still solve', () => {
  assert.ok(editable.length >= 6);
  for (const lv of editable) {
    const d = decodeBoard(encodeBoard(sanitizeDraft(asDraft(lv))));
    assert.ok(d, lv.id);
    const level = toLevel(d);
    assert.deepEqual(level.solution, lv.solution.map((t) => t.map(({ type, x, y, angle }) => ({ type, x, y, angle }))), lv.id);
    assert.ok(verifySolution(level, d.solution), lv.id);
    assert.equal(runAll(level, lv.solution).at(-1).success, true, lv.id);
  }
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
  assert.deepEqual(decodeTakes('z1.2.3_p10.20.30_pNaN.1.1~~~p1.1.1'), [[{ type: 'plank', x: 10, y: 20, angle: 30 }], [], []]);
});
