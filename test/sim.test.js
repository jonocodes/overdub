import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../src/levels.js';
import { sweep } from '../src/sweep.js';
import { runAll, runTake, playback, speedOf, jumped, hashRecording, validPlacement, placementProblem, MAX_TICKS, JUMP } from '../src/sim.js';

for (const level of LEVELS) {
  test(`${level.id}: golden solution solves on its last take only`, () => {
    assert.ok(level.solution.length <= level.takes);
    const recs = runAll(level, level.solution);
    recs.slice(0, -1).forEach((r, i) => assert.equal(r.success, false, `take ${i + 1} should not solve`));
    assert.equal(recs.at(-1).success, true);
  });

  test(`${level.id}: golden parts fit the tray and the board`, () => {
    const parts = level.solution.flat();
    for (const p of parts) assert.ok(validPlacement(level, p), JSON.stringify(p));
    for (const [type, n] of Object.entries(level.tray)) assert.ok(parts.filter((p) => p.type === type).length <= n);
    assert.ok(parts.every((p) => p.type in level.tray));
  });

  test(`${level.id}: has a difficulty from 1 to 5 (suggested by tools/audit.mjs)`, () => {
    assert.ok(Number.isInteger(level.difficulty) && level.difficulty >= 1 && level.difficulty <= 5, String(level.difficulty));
  });

  test(`${level.id}: simulation is deterministic`, () => {
    const a = runAll(level, level.solution).map(hashRecording);
    const b = runAll(level, level.solution).map(hashRecording);
    assert.deepEqual(a, b);
  });
}

test('take invariance: a take with no new parts replays the previous take exactly (from take 2 on scaffold boards; not with reverse or varispeed takes)', () => {
  for (const level of LEVELS.filter((l) => !l.reverse?.length && !Object.keys(l.speed || {}).length)) {
    const before = level.scaffold ? [runTake(level, level.solution[0], [])] : [];
    const first = runTake(level, level.solution[0], before);
    const second = runTake(level, level.solution[0], [...before, first]);
    assert.equal(second.armedAt[before.length], -1, `${level.id}: echo should never arm`);
    assert.deepEqual(second.frames.slice(0, first.frames.length), first.frames, level.id);
  }
});

test('an echo arms once the live marble diverges from it', () => {
  const level = LEVELS.find((l) => l.id === 'billiards');
  const [, take2] = runAll(level, level.solution);
  assert.ok(take2.armedAt[0] > 0);
  assert.ok(take2.events.some((e) => e.kind === 'echo-hit'), 'billiards is solved by the echo hitting the live marble');
});

test('hold-the-door: the gate is open exactly while plate A is pressed', () => {
  const level = LEVELS.find((l) => l.id === 'hold-the-door');
  const recs = runAll(level, level.solution);
  recs.forEach((r) => r.gateOpen.forEach((open, t) => assert.equal(!!open, r.platesDown[t] === 'A')));
  assert.ok(recs[1].gateOpen.some(Boolean));
});

test('a seesaw may not be placed where it would swing into a wall', () => {
  const level = LEVELS.find((l) => l.id === 'playground');
  assert.equal(validPlacement(level, { type: 'seesaw', x: 600, y: 400, angle: 210 }), false);
  assert.equal(validPlacement(level, { type: 'seesaw', x: 250, y: 250, angle: 0 }), true);
});

test('parts may not cover the spout', () => {
  const level = LEVELS.find((l) => l.id === 'playground');
  assert.equal(validPlacement(level, { type: 'seesaw', x: 423, y: 70, angle: 270 }), false);
});

test('scaffolding is solid in take 1 only, and ghost 1 still rolls across it', () => {
  const level = LEVELS.find((l) => l.id === 'vanishing-bridge');
  const [take1, take2] = runAll(level, [[], []]);
  assert.equal(take1.platesDown[take1.ticks - 1], 'A');
  assert.ok(take2.frames[2 * 150 + 1] > take1.frames[2 * 150 + 1] + 40, 'the live marble falls through the missing bridge');
  assert.equal(take2.platesDown[take2.ticks - 1], 'A', 'ghost 1 still ends on plate A');
});

test('a fan blows only while its plates are pressed, and lifts against gravity', () => {
  const level = { walls: [], spout: { x: 100, y: 300 }, goal: { x: 0, y: 0, w: 1, h: 1 }, plates: [{ id: 'A', x: 90, y: 280, w: 20, h: 40 }] };
  const fan = { x: 50, y: 0, w: 100, h: 600, push: [0, -1800] };
  const off = runTake({ ...level, fans: [{ ...fan, when: ['B'] }] }, [], []);
  const on = runTake({ ...level, fans: [{ ...fan, when: ['A'] }] }, [], []);
  assert.equal(off.fanOn[0], 0);
  assert.equal(on.fanOn[0], 1);
  assert.ok(off.frames[2 * 60 + 1] > 300, 'falls with the fan off');
  assert.ok(on.frames[2 * 60 + 1] < 300, 'rises with the fan on');
});

test('parts may not cut through walls, but may touch them', () => {
  const level = { walls: [[400, 100, 400, 500]], spout: { x: 100, y: 30 }, goal: { x: 0, y: 0, w: 1, h: 1 } };
  assert.equal(placementProblem(level, { type: 'plank', x: 400, y: 300, angle: 0 }), 'it would cut through a wall');
  assert.equal(validPlacement(level, { type: 'plank', x: 350, y: 300, angle: 0 }), true);
  assert.equal(validPlacement(level, { type: 'plank', x: 450, y: 300, angle: 30 }), true);
});

test('a ghost resting on a pivot cannot jam the seesaw or produce NaN', () => {
  const level = { walls: [], spout: { x: 400, y: 30 }, goal: { x: 0, y: 0, w: 1, h: 1 } };
  const seesaw = { type: 'seesaw', id: 's', x: 400, y: 200, angle: 0, take: 0 };
  const [ghost] = runAll(level, [[seesaw]]);
  const live = runTake(level, [seesaw, { type: 'long', x: 400, y: 100, angle: 160, take: 1 }], [ghost]);
  assert.ok(live.frames.every(Number.isFinite));
  assert.ok(live.seesaws[0].angles.every(Number.isFinite));
});

test('catapult: the ghost slams the seesaw and launches the waiting marble', () => {
  const level = LEVELS.find((l) => l.id === 'catapult');
  const [, take2] = runAll(level, level.solution);
  assert.ok(take2.events.some((e) => e.kind === 'ghost-seesaw'));
  assert.ok(!take2.events.some((e) => e.kind === 'echo-hit'));
  assert.ok(take2.success);
});

test('ghosts pass through seesaws added after their take, but slam ones from their own take', () => {
  const level = { walls: [], spout: { x: 400, y: 30 }, goal: { x: 0, y: 0, w: 1, h: 1 } };
  const seesaw = { type: 'seesaw', id: 's', x: 380, y: 400, angle: 0 };
  const deflect = { type: 'long', x: 400, y: 100, angle: 30, take: 1 };
  const [ghost] = runAll(level, [[]]);
  const later = runTake(level, [deflect, { ...seesaw, take: 1 }], [ghost]);
  assert.ok(later.armedAt[0] > 0);
  assert.ok(later.seesaws[0].angles.every((a) => a === 0), 'a seesaw added after the ghost must not move');
  const own = runTake(level, [deflect, { ...seesaw, take: 0 }], [ghost]);
  assert.ok(own.seesaws[0].angles.some((a) => a !== 0), 'a seesaw from the ghost take is slammed');
});

test('a fast seesaw never tunnels through the marble resting on it', () => {
  const level = LEVELS.find((l) => l.id === 'catapult');
  const [, take2] = runAll(level, level.solution);
  const hit = take2.events.find((e) => e.kind === 'ghost-seesaw').t;
  const yAfter = take2.frames[(hit + 30) * 2 + 1];
  const yBefore = take2.frames[hit * 2 + 1];
  assert.ok(yAfter < yBefore - 50, `marble should fly up (before ${yBefore}, after ${yAfter})`);
});

test('a trampoline bounces far higher than a plank', () => {
  const level = { walls: [], spout: { x: 400, y: 30 }, goal: { x: 0, y: 0, w: 1, h: 1 } };
  const apexAfterFirstHit = (type) => {
    const r = runTake(level, [{ type, x: 400, y: 400, angle: 0 }]);
    const ys = r.frames.filter((_, i) => i % 2);
    const hit = ys.findIndex((y, i) => i > 0 && y < ys[i - 1]);
    return Math.min(...ys.slice(hit));
  };
  assert.ok(apexAfterFirstHit('trampoline') < 200);
  assert.ok(apexAfterFirstHit('plank') > 340);
});

test('placements off the board are rejected', () => {
  const level = LEVELS[0];
  assert.equal(validPlacement(level, { type: 'long', x: 10, y: 300, angle: 0 }), false);
  assert.equal(validPlacement(level, { type: 'plank', x: 400, y: 300, angle: 0 }), true);
});

test('knock-twice: glass holds for one marble and breaks for two different ones', () => {
  const level = LEVELS.find((l) => l.id === 'knock-twice');
  const [one] = runAll(level, level.solution.slice(0, 1));
  assert.equal(one.tallyTouches[0].length, 1);
  assert.equal(one.tallyBrokenAt[0], -1);
  const two = runAll(level, level.solution)[1];
  assert.equal(two.tallyTouches[0].length, 2);
  assert.ok(two.tallyBrokenAt[0] > 0);
});

test('a ghost separating from you still cannot squeeze you through a shut gate', () => {
  const level = LEVELS.find((l) => l.id === 'wormhole');
  const [, take2] = runAll(level, [[{ type: 'plank', x: 320, y: 130, angle: 165 }], [{ type: 'plank', x: 360, y: 110, angle: 165 }]]);
  assert.ok(!take2.platesDown.some((p) => p.includes('A')), 'plate A is never pressed');
  assert.equal(take2.success, false);
});

test('a ghost can never push the live marble through a wall', () => {
  const level = LEVELS.find((l) => l.id === 'knock-twice');
  const rec = runAll(level, [[{ type: 'plank', x: 350, y: 300, angle: 15 }], [{ type: 'plank', x: 400, y: 80, angle: 60 }]])[1];
  assert.equal(rec.tallyBrokenAt[0], -1);
  for (let t = 0; t < rec.ticks; t++) assert.ok(rec.frames[t * 2] < 560, `tick ${t}: x=${rec.frames[t * 2]}`);
});

for (const level of LEVELS) {
  test(`${level.id}: the star is reachable at par`, () => {
    const recs = runAll(level, level.starSolution);
    const last = recs[recs.length - 1];
    assert.ok(last.success, 'starSolution solves');
    assert.ok(last.starAt >= 0, 'starSolution collects the star');
    assert.ok(level.starSolution.flat().length <= level.par, 'starSolution is within par');
    assert.ok(level.solution.flat().length <= level.par, 'golden solution is within par');
  });
}

test('a conveyor carries a resting marble the way it runs, and rotating it 180° reverses it', () => {
  const level = { spout: { x: 400, y: 280 }, walls: [], goal: { x: 0, y: 0, w: 1, h: 1 } };
  const endX = (angle) => {
    const rec = runTake(level, [{ type: 'conveyor', x: 400, y: 300, angle }]);
    return rec.frames[Math.min(rec.ticks - 1, 60) * 2];
  };
  assert.ok(endX(0) > 420, `angle 0 moves right: ${endX(0)}`);
  assert.ok(endX(180) < 380, `angle 180 moves left: ${endX(180)}`);
});

test('uphill: no passive part can lift the marble above its start', () => {
  const level = LEVELS.find((l) => l.id === 'uphill');
  for (let x = 300; x <= 600; x += 20)
    for (let angle = 0; angle < 180; angle += 15) {
      const part = { type: 'plank', x, y: 360, angle };
      if (!validPlacement(level, part)) continue;
      assert.equal(runTake(level, [part]).success, false, JSON.stringify(part));
    }
});

test('portals keep speed and direction, and a ghost replaying a jump has no velocity spike', () => {
  const level = LEVELS.find((l) => l.id === 'wormhole');
  const [one, two] = runAll(level, level.solution);
  const jump = one.events.find((e) => e.kind === 'portal');
  assert.ok(jump, 'take 1 goes through the portal');
  const t = jump.t;
  const before = one.frames[(t - 1) * 2 + 1] - one.frames[(t - 2) * 2 + 1];
  const after = one.frames[(t + 1) * 2 + 1] - one.frames[t * 2 + 1];
  assert.ok(Math.abs(after - before) < 1, `vertical speed kept: ${before} vs ${after}`);
  assert.ok(two.success);
});

for (const level of LEVELS) {
  test(`${level.id}: the golden solution survives small nudges`, () => {
    const last = level.solution.length - 1;
    if (!level.solution[last].length) return;
    let ok = 0;
    for (const [dx, dy] of [[-10, 0], [10, 0], [0, -10], [0, 10]]) {
      const takes = level.solution.map((ps, k) => (k === last ? ps.map((p, j) => (j === 0 ? { ...p, x: p.x + dx, y: p.y + dy } : p)) : ps));
      const recs = runAll(level, takes);
      if (recs[last].success) ok++;
    }
    assert.ok(ok >= 2, `only ${ok}/4 nudges solve`);
  });
}

test('a bumper sends the marble off faster than it arrived', () => {
  const level = { spout: { x: 400, y: 300 }, walls: [], goal: { x: 0, y: 0, w: 1, h: 1 } };
  const rec = runTake(level, [{ type: 'bumper', x: 400, y: 360, angle: 0 }]);
  const bump = rec.events.find((e) => e.kind === 'bump');
  assert.ok(bump, 'bumped');
  const t = bump.t;
  const vyIn = rec.frames[t * 2 - 1] - rec.frames[t * 2 - 3];
  const vyOut = rec.frames[t * 2 + 3] - rec.frames[t * 2 + 1];
  assert.ok(-vyOut > vyIn * 1.2, `in ${vyIn}, out ${vyOut}`);
});

/** A fake ghost recording that sits at `pos(t)`, for driving mute pads by hand. */
function ghost(pos, ticks = 900) {
  const frames = [];
  for (let t = 0; t < ticks; t++) frames.push(...pos(t));
  return { ticks, frames, events: [] };
}

const MUTE_LEVEL = { walls: [[20, 560, 780, 560]], spout: { x: 100, y: 30 }, goal: { x: 0, y: 0, w: 1, h: 1 }, mutes: [{ x: 80, y: 100, w: 40, h: 40, take: 0 }] };

test('a muted ghost stops colliding: the live marble falls straight through it', () => {
  const rest = ghost(() => [100, 300]);
  const blocked = runTake({ ...MUTE_LEVEL, mutes: [] }, [], [rest]);
  assert.ok(blocked.events.some((e) => e.kind === 'echo-hit'));
  const muted = runTake(MUTE_LEVEL, [], [rest]);
  assert.ok(muted.mutedAt[0] > 0);
  assert.ok(!muted.events.some((e) => e.kind === 'echo-hit'));
  assert.ok(muted.frames[2 * (muted.ticks - 1) + 1] > 500, 'it lands on the floor below the ghost');
  assert.deepEqual(muted.events.filter((e) => e.kind === 'mute').map(({ t, echo, by }) => ({ t, echo, by })), [{ t: muted.mutedAt[0], echo: 0, by: 1 }]);
});

test('a muted ghost stops pressing plates, touching glass and grabbing the star', () => {
  const late = ghost((t) => (t < 100 ? [700, 100] : [400, 300]));
  const level = {
    ...MUTE_LEVEL,
    plates: [{ id: 'A', x: 380, y: 280, w: 40, h: 40 }],
    tallies: [{ wall: [380, 314, 420, 314], need: 2 }],
    star: { x: 400, y: 300 },
  };
  const heard = runTake({ ...level, mutes: [] }, [], [late]);
  assert.equal(heard.platesDown[150], 'A');
  assert.equal(heard.tallyTouches[0][0], 100, 'the ghost touches the glass');
  assert.equal(heard.starAt, 100);
  const muted = runTake(level, [], [late]);
  assert.ok(muted.mutedAt[0] > 0 && muted.mutedAt[0] < 100);
  assert.ok(muted.platesDown.every((p) => p === ''));
  assert.deepEqual(muted.tallyTouches[0], []);
  assert.equal(muted.starAt, -1);
});

test('only a later take mutes: a marble from the muted take or earlier does nothing', () => {
  const through = ghost((t) => (t < 50 ? [100, 120] : [700, 500]));
  const away = ghost(() => [600, 500]);
  const pad1 = { ...MUTE_LEVEL, mutes: [{ ...MUTE_LEVEL.mutes[0], take: 1 }] };
  const live = { ...pad1, spout: { x: 300, y: 30 } };
  assert.deepEqual(runTake(live, [], [through, away]).mutedAt, [-1, -1], 'ghost 1 in MUTE 2 does nothing');
  assert.deepEqual(runTake(live, [], [away, through]).mutedAt, [-1, -1], 'ghost 2 in its own MUTE 2 does nothing');
  assert.deepEqual(runTake(live, [], [away, away, through]).mutedAt, [-1, 0, -1], 'ghost 3 in MUTE 2 mutes ghost 2');
  assert.deepEqual(runTake(pad1, [], [away]).mutedAt, [-1], 'take 2 live in MUTE 2: there is no ghost 2 yet');
});

test('a ghost mutes at the same tick it muted when it was live', () => {
  const level = LEVELS.find((l) => l.id === 'step-aside');
  const recs = runAll(level, level.solution);
  const parts = level.solution.flatMap((ps, take) => ps.map((p) => ({ ...p, take })));
  const elsewhere = runTake(level, parts.concat([{ type: 'long', x: 140, y: 70, angle: 15, take: 2 }]), recs);
  assert.ok(recs[1].mutedAt[0] > 0);
  assert.equal(elsewhere.mutedAt[0], recs[1].mutedAt[0]);
  assert.equal(elsewhere.events.find((e) => e.kind === 'mute').by, 1, 'ghost 2 did the muting, not the live marble');
  const same = runTake(level, parts, recs);
  assert.deepEqual(same.frames.slice(0, recs[1].frames.length), recs[1].frames, 'a take with no new parts replays the muting take exactly');
});

test('step-aside: ghost 1 holds the gate until it is muted, and without the pad it blocks the way', () => {
  const level = LEVELS.find((l) => l.id === 'step-aside');
  const [, take2] = runAll(level, level.solution);
  const t = take2.mutedAt[0];
  assert.ok(take2.gateOpen[t] && !take2.gateOpen[t + 1], 'the gate shuts behind you');
  assert.ok(take2.success && t < take2.successTick);
  const [, blocked] = runAll({ ...level, mutes: [] }, level.solution);
  assert.equal(blocked.success, false);
  assert.ok(blocked.events.some((e) => e.kind === 'echo-hit'), 'ghost 1 is in the way');
});

const DELAY_LEVEL = { walls: [[20, 560, 780, 560]], spout: { x: 700, y: 30 }, goal: { x: 0, y: 0, w: 1, h: 1 }, plates: [{ id: 'A', x: 80, y: 280, w: 40, h: 40 }], gates: [{ wall: [300, 400, 300, 560], opensWhen: ['A'], delay: 60 }] };
const tap = ghost((t) => (t >= 50 && t < 100 ? [100, 300] : [500, 100]));

test('a delayed gate opens `delay` ticks after its plate is pressed and shuts `delay` ticks after the release', () => {
  const rec = runTake(DELAY_LEVEL, [], [tap]);
  rec.platesDown.forEach((down, t) => assert.equal(down, t >= 50 && t < 100 ? 'A' : '', `plate at tick ${t}`));
  rec.gateOpen.forEach((open, t) => assert.equal(!!open, t >= 110 && t < 160, `gate at tick ${t}`));
});

test('a gate with no delay, or delay 0, follows its plates on the same tick and replays identically', () => {
  const now = runTake({ ...DELAY_LEVEL, gates: [{ ...DELAY_LEVEL.gates[0], delay: 0 }] }, [], [tap]);
  now.gateOpen.forEach((open, t) => assert.equal(!!open, now.platesDown[t] === 'A', `tick ${t}`));
  for (const level of LEVELS.filter((l) => l.gates?.some((g) => !g.delay))) {
    const zero = { ...level, gates: level.gates.map((g) => ({ ...g, delay: g.delay || 0 })) };
    const plain = { ...level, gates: level.gates.map(({ delay, ...g }) => (delay ? { ...g, delay } : g)) };
    const a = runAll(plain, level.solution);
    const b = runAll(zero, level.solution);
    assert.deepEqual(b.map(hashRecording), a.map(hashRecording), level.id);
    assert.deepEqual(b.map((r) => r.gateOpen), a.map((r) => r.gateOpen), level.id);
  }
});

test('a marble resting at a delayed gate waits for a press on its way instead of ending the run', () => {
  const level = {
    walls: [[20, 480, 400, 560], [400, 560, 780, 560]],
    spout: { x: 60, y: 440 },
    goal: { x: 420, y: 500, w: 100, h: 56 },
    plates: [{ id: 'A', x: 80, y: 80, w: 40, h: 40 }],
    gates: [{ wall: [410, 470, 410, 556], opensWhen: ['A'], delay: 300 }],
  };
  const quick = ghost((t) => (t >= 100 && t < 200 ? [100, 100] : [700, 100]), 210);
  const rec = runTake(level, [], [quick]);
  assert.equal(rec.gateOpen.findIndex(Boolean), 400);
  assert.ok(rec.success && rec.successTick > 400, `success=${rec.success} at ${rec.successTick}`);
  const never = runTake({ ...level, gates: [{ ...level.gates[0], opensWhen: ['B'] }] }, [], [quick]);
  assert.ok(!never.success && never.ticks < 400, `with nothing on its way the run ends at rest (${never.ticks})`);
});

test('slapback: ghost 1 only taps plate A, and the gate opens for you 1.5 s later', () => {
  const level = LEVELS.find((l) => l.id === 'slapback');
  const [one, two] = runAll(level, level.solution);
  assert.ok(one.platesDown.some((d) => d === 'A') && one.platesDown.at(-1) === '', 'ghost 1 rolls over A and off it');
  const pressed = two.platesDown.indexOf('A');
  assert.equal(two.gateOpen.findIndex(Boolean), pressed + 180);
  assert.ok(two.success && two.successTick > pressed + 180);
  const [, undelayed] = runAll({ ...level, gates: level.gates.map(({ delay, ...g }) => g) }, level.solution);
  assert.equal(undelayed.success, false, 'without the delay the gate is open only while you are still far away');
});

test('every gallery machine solves its board with legal parts, and differs from the golden', async () => {
  const { GALLERY } = await import('../src/gallery.js');
  for (const [id, machines] of Object.entries(GALLERY)) {
    const level = LEVELS.find((l) => l.id === id);
    assert.ok(level, `gallery has unknown board ${id}`);
    for (const takes of machines) {
      assert.ok(takes.length <= level.takes, `${id}: too many takes`);
      assert.ok(runAll(level, takes).at(-1).success, `${id}: ${JSON.stringify(takes.at(-1))} does not solve`);
      const parts = takes.flatMap((ps, take) => ps.map((p) => ({ ...p, take })));
      for (const [type, n] of Object.entries(Object.groupBy(parts, (p) => p.type))) assert.ok(n.length <= (level.tray[type] || 0), `${id}: over the tray on ${type}`);
      assert.notDeepEqual(takes.at(-1), level.solution.at(-1), `${id}: same as the golden`);
    }
  }
});

test("a part may not sit in a board seesaw's swing, including the first seesaw's", () => {
  for (const level of LEVELS.filter((l) => l.seesaws?.length)) {
    const s = level.seesaws[0];
    assert.ok(!validPlacement(level, { type: 'plank', x: s.x, y: s.y - 20, angle: 0 }), `${level.id}: plank through the seesaw's swing was allowed`);
  }
});

test('a reversed ghost replays its frames backwards, with its events mirrored in time and its mutings dropped', () => {
  const level = LEVELS.find((l) => l.id === 'wormhole');
  const [rec] = runAll(level, level.solution);
  assert.equal(playback(level, rec, 0), rec, 'a board without reverse plays the recording as it is');
  const rev = { ...level, reverse: [0] };
  const view = playback(rev, rec, 0);
  assert.equal(playback(rev, rec, 0), view, 'cached');
  assert.equal(playback(rev, rec, 1), rec, 'only the listed ghosts reverse');
  assert.equal(view.ticks, rec.ticks);
  for (let t = 0; t < rec.ticks; t++) {
    assert.equal(view.frames[2 * t], rec.frames[2 * (rec.ticks - 1 - t)]);
    assert.equal(view.frames[2 * t + 1], rec.frames[2 * (rec.ticks - 1 - t) + 1]);
  }
  const jump = rec.events.find((e) => e.kind === 'portal');
  const back = view.events.find((e) => e.kind === 'portal');
  assert.deepEqual([back.x, back.y, back.tx, back.ty], [jump.tx, jump.ty, jump.x, jump.y], 'it enters the ring it came out of');
  const d = (t) => Math.hypot(view.frames[2 * t] - view.frames[2 * t - 2], view.frames[2 * t + 1] - view.frames[2 * t - 1]);
  assert.ok(d(back.t) > 30 && d(back.t - 1) < 30, 'the reversed jump lands on its event tick');
  const hits = rec.events.filter((e) => e.kind === 'hit');
  assert.deepEqual(view.events.filter((e) => e.kind === 'hit').map((e) => e.t), hits.map((e) => rec.ticks - 1 - e.t).reverse());
  const muted = playback(rev, { ...rec, events: [...rec.events, { t: 5, kind: 'mute', echo: 0 }] }, 0);
  assert.ok(!muted.events.some((e) => e.kind === 'mute'));
});

test('a reversed ghost replaying a portal jump has no velocity spike', () => {
  const level = { ...LEVELS.find((l) => l.id === 'wormhole'), reverse: [0] };
  const [, two] = runAll(level, level.solution);
  assert.ok(two.frames.every(Number.isFinite));
  assert.ok(two.events.filter((e) => e.kind === 'echo-hit').every((e) => e.v < 1500), 'no knock from a jump');
});

test('rewind: a ghost whose take ended on plate A holds A from tick 0 of the next take', () => {
  const level = LEVELS.find((l) => l.id === 'rewind');
  const [one, two] = runAll(level, level.solution);
  assert.equal(one.platesDown.at(-1), 'A');
  assert.equal(one.platesDown[0], '');
  assert.equal(two.platesDown[0], 'A', 'ghost 1 starts where take 1 ended');
  assert.ok(two.gateOpen[0], 'so the door is open at once');
  assert.equal(two.armedAt[0], 0, 'far from the spout, it is solid straight away');
  assert.ok(two.success);
  const [, forward] = runAll({ ...level, reverse: [] }, level.solution);
  assert.equal(forward.platesDown[0], '');
  assert.equal(forward.success, false, 'played forwards, ghost 1 reaches A too late');
});

test('boards without reverse replay bit for bit whether or not they say so', () => {
  for (const level of LEVELS.filter((l) => !l.reverse?.length)) {
    const plain = runAll(level, level.solution).map(hashRecording);
    assert.deepEqual(runAll({ ...level, reverse: [] }, level.solution).map(hashRecording), plain, level.id);
    assert.deepEqual(runAll({ ...level, reverse: [level.takes] }, level.solution).map(hashRecording), plain, level.id);
  }
});

test('a reversed ghost that ends by the spout never flings you at tick 0: it stays harmless while it overlaps you', () => {
  const level = { walls: [[60, 50, 140, 58], [125, 20, 125, 60], [60, 20, 60, 52]], spout: { x: 100, y: 30 }, goal: { x: 0, y: 0, w: 1, h: 1 }, reverse: [0] };
  const [one] = runAll(level, [[]]);
  const [ex, ey] = one.frames.slice(-2);
  assert.ok(Math.hypot(ex - 100, ey - 30) < 20, `take 1 ends overlapping the spout (${ex}, ${ey})`);
  const two = runTake(level, [], [one]);
  assert.equal(two.armedAt[0], -1, 'it never splits from you, so it never arms');
  assert.ok(!two.events.some((e) => e.kind === 'echo-hit'));
  assert.deepEqual(two.frames.slice(0, one.frames.length), one.frames, 'you replay take 1 untouched');
});

test('a reversed ghost that has rolled home into the spout is gone: it no longer plugs it or knocks you', () => {
  const level = LEVELS.find((l) => l.id === 'rewind');
  const [one] = runAll(level, [level.solution[0]]);
  assert.equal(one.platesDown.at(-1), 'A');
  const parts = level.solution[0].map((p) => ({ ...p, take: 0 })).concat([{ type: 'plank', x: 400, y: 50, angle: 0 }]);
  const late = (r) => r.events.filter((e) => e.t >= one.ticks && e.kind === 'echo-hit');
  const two = runTake(level, parts, [one]);
  assert.ok(two.ticks > one.ticks + 60, 'you are still by the spout after ghost 1 gets home');
  assert.deepEqual(late(two), []);
  const { reversed, ...parked } = playback(level, one, 0);
  assert.ok(reversed);
  const stuck = runTake({ ...level, reverse: [] }, parts, [parked]);
  assert.ok(late(stuck).length > 0, 'the same frames left parked in the spout would keep knocking you');
});

const TOGGLE_LEVEL = {
  walls: [[20, 560, 780, 560]],
  spout: { x: 700, y: 30 },
  goal: { x: 0, y: 0, w: 1, h: 1 },
  plates: [{ id: 'A', x: 80, y: 280, w: 40, h: 40, toggle: true }],
  gates: [{ wall: [300, 400, 300, 560], opensWhen: ['A'] }],
};
const flips = (rec) => rec.events.filter((e) => e.kind === 'flip').map(({ t, on, echo }) => ({ t, on, echo }));

test('a toggle plate flips on each arrival and its gate follows the latched state, not the press', () => {
  const twice = ghost((t) => ((t >= 50 && t < 100) || (t >= 200 && t < 250) ? [100, 300] : [500, 100]));
  const rec = runTake(TOGGLE_LEVEL, [], [twice]);
  assert.deepEqual(flips(rec), [{ t: 51, on: true, echo: 0 }, { t: 201, on: false, echo: 0 }], 'a ghost flips it one tick behind its frames, like the live marble');
  rec.platesDown.forEach((down, t) => assert.equal(down, t >= 51 && t < 201 ? 'A' : '', `plate at tick ${t}`));
  rec.gateOpen.forEach((open, t) => assert.equal(!!open, t >= 51 && t < 201, `gate at tick ${t}`));
  const sitting = runTake(TOGGLE_LEVEL, [], [ghost((t) => (t >= 50 ? [100, 300] : [500, 100]))]);
  assert.equal(flips(sitting).length, 1, 'resting on it is one arrival');
  assert.equal(sitting.platesDown.at(-1), 'A');
  const two = runTake(TOGGLE_LEVEL, [], [ghost((t) => (t >= 50 ? [100, 300] : [500, 100])), ghost((t) => (t >= 80 ? [100, 300] : [500, 150]))]);
  assert.equal(two.platesDown.at(-1), '', 'a second ghost arriving flips it back off');
});

test('a toggle plate ignores a ghost while it still overlaps you, so a take with no new parts flips it the same', () => {
  const level = { ...TOGGLE_LEVEL, spout: { x: 100, y: 30 } };
  const one = runTake(level, [], []);
  assert.deepEqual(flips(one).map((f) => f.echo), [-1]);
  const two = runTake(level, [], [one]);
  assert.equal(two.armedAt[0], -1);
  assert.deepEqual(flips(two), flips(one), 'only you count: the ghost in your shadow is not a second arrival');
  assert.deepEqual(two.frames.slice(0, one.frames.length), one.frames);
});

test('a ghost replays its toggle arrivals at the ticks it made them live, once it is solid', () => {
  const level = { ...TOGGLE_LEVEL, spout: { x: 100, y: 30 } };
  const one = runTake(level, [], []);
  const two = runTake(level, [{ type: 'plank', x: 100, y: 90, angle: 30 }], [one]);
  assert.ok(two.armedAt[0] >= 0 && two.armedAt[0] < flips(one)[0].t);
  assert.deepEqual(flips(two), [{ ...flips(one)[0], echo: 0 }]);
});

test('a muted ghost no longer flips a toggle plate', () => {
  const level = { ...MUTE_LEVEL, plates: [{ id: 'A', x: 380, y: 280, w: 40, h: 40, toggle: true }] };
  const late = ghost((t) => (t < 100 ? [700, 100] : [400, 300]));
  const heard = runTake({ ...level, mutes: [] }, [], [late]);
  assert.deepEqual(flips(heard), [{ t: 101, on: true, echo: 0 }]);
  const muted = runTake(level, [], [late]);
  assert.ok(muted.mutedAt[0] > 0 && muted.mutedAt[0] < 100);
  assert.deepEqual(flips(muted), []);
  assert.ok(muted.platesDown.every((p) => p === ''));
});

test('a delayed gate follows a toggle plate late: it opens `delay` ticks after the flip on and shuts `delay` after the flip off', () => {
  const twice = ghost((t) => ((t >= 50 && t < 100) || (t >= 200 && t < 250) ? [100, 300] : [500, 100]));
  const rec = runTake({ ...TOGGLE_LEVEL, gates: [{ ...TOGGLE_LEVEL.gates[0], delay: 60 }] }, [], [twice]);
  rec.gateOpen.forEach((open, t) => assert.equal(!!open, t >= 111 && t < 261, `gate at tick ${t}`));
});

test('a reversed ghost whose take ended on a toggle plate arrives on it at tick 1, and the plate stays on after it rolls home', () => {
  const level = { ...TOGGLE_LEVEL, spout: { x: 100, y: 30 }, plates: [{ id: 'A', x: 60, y: 500, w: 80, h: 60, toggle: true }], gates: [], reverse: [0] };
  const one = runTake(level, [], []);
  assert.deepEqual(flips(one).map(({ on, echo }) => [echo, on]), [[-1, true]]);
  assert.equal(one.platesDown.at(-1), 'A', 'take 1 ends resting on A');
  const two = runTake(level, [{ type: 'plank', x: 120, y: 150, angle: 30 }], [one]);
  assert.equal(two.armedAt[0], 0);
  assert.deepEqual(flips(two), [{ t: 1, on: true, echo: 0 }], 'it starts on A: that counts as one arrival, the same parity as take 1');
  assert.ok(two.ticks > one.ticks + 60, 'you are still rolling after ghost 1 gets home');
  assert.ok(two.platesDown.slice(1).every((d) => d === 'A'), 'A stays latched on after ghost 1 leaves it');
});

test('boards without toggle plates replay bit for bit whether or not they say so', () => {
  for (const level of LEVELS.filter((l) => l.plates?.length && !l.plates.some((p) => p.toggle))) {
    const plain = runAll(level, level.solution);
    const said = runAll({ ...level, plates: level.plates.map((p) => ({ ...p, toggle: false })) }, level.solution);
    assert.deepEqual(said.map(hashRecording), plain.map(hashRecording), level.id);
    assert.deepEqual(said.map((r) => r.platesDown), plain.map((r) => r.platesDown), level.id);
    assert.ok(plain.every((r) => !r.events.some((e) => e.kind === 'flip')), level.id);
  }
});

test('light-switch: landing on A again shuts the trapdoor ghost 1 opened, and as a hold plate A opens nothing', () => {
  const level = LEVELS.find((l) => l.id === 'light-switch');
  const [one, two] = runAll(level, level.solution);
  assert.deepEqual(flips(one).map((f) => f.on), [true]);
  assert.ok(two.success && !flips(two).some((f) => f.echo === -1), 'the golden take 2 flies over A');
  const [, landed] = runAll(level, [level.solution[0], [{ type: 'plank', x: 400, y: 120, angle: 30 }]]);
  assert.deepEqual(flips(landed).map(({ on, echo }) => [echo, on]), [[0, true], [-1, false]]);
  assert.equal(landed.success, false);
  const [, held] = runAll({ ...level, plates: level.plates.map(({ toggle, ...p }) => p) }, level.solution);
  assert.equal(held.success, false, 'as a hold plate nothing is on A when you land');
});

const step = (v, t) => Math.hypot(v.frames[2 * t] - v.frames[2 * t - 2], v.frames[2 * t + 1] - v.frames[2 * t - 1]);

test('a double-time ghost keeps every second frame and the last, with its events at half the tick', () => {
  const level = LEVELS.find((l) => l.id === 'wormhole');
  const [rec] = runAll(level, level.solution);
  const fast = { ...level, speed: { 0: 2 } };
  const view = playback(fast, rec, 0);
  assert.equal(playback(fast, rec, 0), view, 'cached');
  assert.equal(playback(fast, rec, 1), rec, 'only the listed ghosts are retimed');
  assert.equal(view.speed, 2);
  const n = rec.ticks;
  assert.equal(view.ticks, Math.floor(n / 2) + 1);
  for (let j = 0; j < view.ticks; j++) {
    const i = Math.min(2 * j, n - 1);
    assert.equal(view.frames[2 * j], rec.frames[2 * i]);
    assert.equal(view.frames[2 * j + 1], rec.frames[2 * i + 1]);
  }
  assert.deepEqual(view.frames.slice(-2), rec.frames.slice(-2), 'it ends where its take ended');
  const hits = rec.events.filter((e) => e.kind === 'hit');
  assert.deepEqual(view.events.filter((e) => e.kind === 'hit').map((e) => e.t), hits.map((e) => Math.floor(e.t / 2)));
  const jump = view.events.find((e) => e.kind === 'portal');
  assert.equal(jump.t, Math.ceil(rec.events.find((e) => e.kind === 'portal').t / 2));
  assert.ok(step(view, jump.t) > JUMP && step(view, jump.t - 1) < JUMP, 'the jump lands on its event tick');
  for (let t = 1; t < view.ticks; t++) if (t !== jump.t) assert.ok(step(view, t) < JUMP, `no false portal jump at tick ${t}: moves stay under JUMP at double time`);
});

test('at double time a long ordinary step is not a portal jump: a retimed ghost lists its jumps', () => {
  const level = LEVELS.find((l) => l.id === 'relay-race');
  const live = runAll(level, level.solution).at(-1);
  const fast = playback({ speed: { 0: 2 } }, live, 0);
  const long = Array.from({ length: fast.ticks - 1 }, (_, i) => i + 1).filter((t) => step(fast, t) > JUMP);
  assert.ok(long.length > 0, "relay-race's last take moves more than JUMP / 2 px a tick");
  assert.ok(long.every((t) => !jumped(fast, t)), 'none of them is a jump');
  assert.ok(!Array.from({ length: live.ticks - 1 }, (_, i) => i + 1).some((t) => jumped(live, t)), 'nor at normal speed');
  const worm = LEVELS.find((l) => l.id === 'wormhole');
  const [rec] = runAll(worm, worm.solution);
  for (const s of [2, 0.5]) {
    const v = playback({ speed: { 0: s } }, rec, 0);
    const jumps = Array.from({ length: v.ticks - 1 }, (_, i) => i + 1).filter((t) => jumped(v, t));
    assert.deepEqual(jumps, v.events.filter((e) => e.kind === 'portal').map((e) => e.t), `${s}x: only the portal tick`);
  }
});

test('a half-time ghost splits each step at its midpoint, with its events at twice the tick, and never between portal rings', () => {
  const level = LEVELS.find((l) => l.id === 'wormhole');
  const [rec] = runAll(level, level.solution);
  const view = playback({ ...level, speed: { 0: 0.5 } }, rec, 0);
  const n = rec.ticks;
  const jumpAt = rec.events.find((e) => e.kind === 'portal').t;
  assert.equal(view.ticks, 2 * n - 1);
  for (let i = 0; i < n; i++) {
    assert.equal(view.frames[4 * i], rec.frames[2 * i]);
    assert.equal(view.frames[4 * i + 1], rec.frames[2 * i + 1]);
    if (i < n - 1 && i + 1 !== jumpAt) {
      assert.equal(view.frames[4 * i + 2], (rec.frames[2 * i] + rec.frames[2 * i + 2]) / 2);
      assert.equal(view.frames[4 * i + 3], (rec.frames[2 * i + 1] + rec.frames[2 * i + 3]) / 2);
    }
  }
  assert.deepEqual(view.events.map((e) => e.t), rec.events.map((e) => 2 * e.t));
  const jump = view.events.find((e) => e.kind === 'portal');
  assert.ok(step(view, jump.t) > JUMP && step(view, jump.t - 1) < JUMP, 'it carries on half a step, then jumps on its event tick');
  const [, two] = runAll({ ...level, speed: { 0: 0.5 } }, level.solution);
  assert.ok(two.frames.every(Number.isFinite));
  assert.ok(two.events.filter((e) => e.kind === 'echo-hit').every((e) => e.v < 1500), 'no knock from a jump');
});

test('a half-time ghost is cut off at MAX_TICKS', () => {
  const long = ghost((t) => [100 + t * 0.1, 300], 1000);
  const view = playback({ speed: { 0: 0.5 } }, long, 0);
  assert.equal(view.ticks, MAX_TICKS);
  assert.equal(view.frames.length, 2 * MAX_TICKS);
  const i = (MAX_TICKS - 1) >> 1;
  assert.equal(view.frames[2 * (MAX_TICKS - 1)], (long.frames[2 * i] + long.frames[2 * i + 2]) / 2);
});

test('reverse then speed: a reversed ghost at double time is its reversed replay retimed, and still goes home at the end', () => {
  const level = LEVELS.find((l) => l.id === 'rewind');
  const [rec] = runAll(level, [level.solution[0]]);
  const back = playback(level, rec, 0);
  for (const s of [2, 0.5]) {
    const both = playback({ ...level, speed: { 0: s } }, rec, 0);
    assert.ok(both.reversed && both.speed === s);
    assert.equal(both.frames[0], back.frames[0], 'it starts where the take ended');
    if (both.ticks < MAX_TICKS) assert.deepEqual(both.frames.slice(-2), back.frames.slice(-2), 'and finishes at the spout');
    else assert.equal(s, 0.5, 'only half time can run out of time before it gets home');
    assert.deepEqual(both, playback({ speed: { 0: s } }, back, 0), 'the same as retiming the reversed view');
  }
  const [, two] = runAll({ ...level, speed: { 0: 2 } }, level.solution);
  const view = playback({ ...level, speed: { 0: 2 } }, rec, 0);
  assert.equal(two.platesDown[0], 'A', 'it still starts on A');
  assert.ok(two.platesDown.slice(view.ticks).every((d) => d === ''), 'and lets go once it is home');
});

test('boards replay bit for bit with an empty or unusable speed key', () => {
  for (const level of LEVELS.filter((l) => !Object.keys(l.speed || {}).length)) {
    const plain = runAll(level, level.solution).map(hashRecording);
    assert.deepEqual(runAll({ ...level, speed: {} }, level.solution).map(hashRecording), plain, level.id);
    assert.deepEqual(runAll({ ...level, speed: { 0: 1, 1: 3, 2: '2' } }, level.solution).map(hashRecording), plain, level.id);
  }
  assert.equal(speedOf({ speed: { 0: 2, 1: 0.5, 2: 1, 3: 4 } }, 0), 2);
  assert.equal(speedOf({ speed: { 0: 2, 1: 0.5, 2: 1, 3: 4 } }, 1), 0.5);
  assert.equal(speedOf({ speed: { 0: 2, 1: 0.5, 2: 1, 3: 4 } }, 3), 1);
  assert.equal(speedOf({}, 0), 1);
});

test('a double-time ghost knocks twice as hard: on fast-forward it lifts you above the spout, at normal speed it cannot', () => {
  const level = LEVELS.find((l) => l.id === 'fast-forward');
  const [one, two] = runAll(level, level.solution);
  const knock = (r) => r.events.find((e) => e.kind === 'echo-hit');
  const top = (r) => Math.min(...r.frames.filter((_, i) => i % 2 && i > 2 * knock(r).t));
  assert.ok(two.success && top(two) < level.spout.y);
  const [, slow] = runAll({ ...level, speed: {} }, level.solution);
  assert.equal(slow.success, false);
  assert.ok(top(slow) > level.spout.y + 100, `a normal knock peaks at y ${top(slow).toFixed(0)}`);
  const v = playback(level, one, 0);
  const vel = (r, t) => step(r, t) / (1 / 120);
  const fastKnock = knock(two);
  const slowKnock = knock(slow);
  assert.ok(fastKnock.t < slowKnock.t, 'and it gets there first');
  assert.ok(vel(v, fastKnock.t) > 1.8 * vel(one, slowKnock.t) && vel(v, fastKnock.t) < 2.2 * vel(one, slowKnock.t), 'the ghost moves twice as fast');
  assert.ok(fastKnock.v > 1.6 * slowKnock.v, `knock ${fastKnock.v.toFixed(0)} vs ${slowKnock.v.toFixed(0)}`);
});

test('fast-rewind: the nine take-1 planks that let an empty take 2 work still need ghost 1 backwards and at double time', () => {
  const level = LEVELS.find((l) => l.id === 'fast-rewind');
  const planks = [[140, 290, 165], [170, 260, 165], [190, 240, 165], [200, 330, 30], [150, 280, 165], [190, 220, 165], [150, 220, 165], [150, 290, 165], [190, 300, 30]];
  const wins = (lvl, [x, y, angle]) => runAll(lvl, [[{ type: 'plank', x, y, angle }], []])[1].success;
  for (const p of planks) {
    assert.ok(wins(level, p), `${p} solves`);
    assert.ok(!wins({ ...level, reverse: [] }, p), `${p} fails forwards`);
    assert.ok(!wins({ ...level, speed: {} }, p), `${p} fails at normal speed`);
  }
});

test('a half-time ghost holds a plate twice as long and arrives twice as late; it arms once you pull away', () => {
  const level = { walls: [[20, 560, 780, 560]], spout: { x: 100, y: 30 }, goal: { x: 0, y: 0, w: 1, h: 1 }, plates: [{ id: 'A', x: 380, y: 280, w: 40, h: 40 }], gates: [] };
  const pass = ghost((t) => (t >= 100 && t < 160 ? [400, 300] : [700, 100]), 300);
  const held = (r) => r.platesDown.filter((d) => d === 'A').length;
  const one = runTake(level, [], [pass]);
  const half = runTake({ ...level, speed: { 0: 0.5 } }, [], [pass]);
  assert.equal(held(one), 60);
  assert.equal(held(half), 2 * 60 - 1, 'its 59 steps on the plate take twice as long');
  assert.equal(one.platesDown.indexOf('A'), 100);
  assert.equal(half.platesDown.indexOf('A'), 200);
  const toggle = { ...level, plates: [{ ...level.plates[0], toggle: true }] };
  assert.deepEqual(flips(runTake({ ...toggle, speed: { 0: 0.5 } }, [], [pass])), [{ t: 201, on: true, echo: 0 }], 'a toggle arrival replays at the retimed tick');
  const [first] = runAll(level, [[{ type: 'plank', x: 120, y: 200, angle: 20 }]]);
  const two = runTake({ ...level, speed: { 0: 0.5 } }, [{ type: 'plank', x: 120, y: 200, angle: 20, take: 0 }], [first]);
  assert.ok(two.armedAt[0] > 0, 'following the same path at full speed you pull away, and it arms');
  assert.ok(!two.events.some((e) => e.kind === 'echo-hit' && e.t < two.armedAt[0]));
});

test('porch-light: played backwards, ghost 1 flips A on at tick 1 and is gone from the well seconds before you reach the trapdoor; forwards it flips too late, and a hold plate has shut by then', () => {
  const level = LEVELS.find((l) => l.id === 'porch-light');
  const [one, two] = runAll(level, level.solution);
  assert.equal(one.platesDown.at(-1), 'A');
  assert.deepEqual(flips(two).map(({ t, echo, on }) => [t, echo, on]), [[1, 0, true]]);
  assert.ok(two.platesDown.slice(1).every((d) => d === 'A'), 'A stays on for the rest of the run');
  assert.ok(two.success);
  const [, forward] = runAll({ ...level, reverse: [] }, level.solution);
  assert.equal(forward.success, false, 'played forwards, ghost 1 flips A after you have rolled over the trapdoor');
  const [, held] = runAll({ ...level, plates: level.plates.map(({ toggle, ...p }) => p) }, level.solution);
  assert.equal(held.success, false);
  assert.ok(held.gateOpen.lastIndexOf(1) + 3 * 120 < two.successTick, 'as a hold plate A lets go at least three seconds before you arrive');
});

test('porch-light: no take 1 that ends on A solves with an empty take 2, however ghost 1 meets your marble on its way home', () => {
  const level = LEVELS.find((l) => l.id === 'porch-light');
  const ends = sweep(level, [], 'plank', (r) => r.platesDown.at(-1).includes('A'), { region: { x0: 0, x1: 140, y0: 250, y1: 400 } });
  assert.ok(ends.length > 100);
  assert.deepEqual(ends.filter((p) => runAll(level, [[p], []]).at(-1).success), []);
});
