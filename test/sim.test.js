import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../src/levels.js';
import { runAll, runTake, hashRecording, validPlacement, placementProblem } from '../src/sim.js';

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

test('take invariance: a take with no new parts replays the previous take exactly (from take 2 on scaffold boards)', () => {
  for (const level of LEVELS) {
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

const HOLD_LEVEL = { walls: [[20, 560, 780, 560]], spout: { x: 100, y: 30 }, goal: { x: 0, y: 0, w: 1, h: 1 }, holds: [{ x: 80, y: 100, w: 40, h: 40, take: 0 }] };

test('a frozen ghost stays where it froze for the rest of the run, and is solid there', () => {
  const passing = ghost((t) => (t < 80 ? [100, 300] : [600, 500]));
  const free = runTake({ ...HOLD_LEVEL, holds: [] }, [], [passing]);
  assert.ok(!free.events.some((e) => e.kind === 'echo-hit'), 'ghost 1 leaves before you get there');
  const held = runTake(HOLD_LEVEL, [], [passing]);
  const at = held.frozenAt[0];
  assert.ok(at > 0 && at < 80, String(at));
  assert.deepEqual(held.events.filter((e) => e.kind === 'freeze').map(({ t, echo, by, x, y }) => ({ t, echo, by, x, y })), [{ t: at, echo: 0, by: 1, x: 100, y: 300 }]);
  const hits = held.events.filter((e) => e.kind === 'echo-hit');
  assert.ok(hits.length && hits.every((e) => e.t > 80), 'you land on ghost 1 long after its recording moved on');
  for (let t = 100; t < held.ticks; t++) assert.ok(held.frames[t * 2 + 1] < 300, `tick ${t}: it holds you up`);
});

test('only a later take freezes: a marble from the held take or earlier does nothing', () => {
  const through = ghost((t) => (t < 50 ? [100, 120] : [700, 500]));
  const away = ghost(() => [600, 500]);
  const pad1 = { ...HOLD_LEVEL, holds: [{ ...HOLD_LEVEL.holds[0], take: 1 }] };
  const live = { ...pad1, spout: { x: 300, y: 30 } };
  assert.deepEqual(runTake(live, [], [through, away]).frozenAt, [-1, -1], 'ghost 1 in HOLD 2 does nothing');
  assert.deepEqual(runTake(live, [], [away, through]).frozenAt, [-1, -1], 'ghost 2 in its own HOLD 2 does nothing');
  assert.deepEqual(runTake(live, [], [away, away, through]).frozenAt, [-1, 0, -1], 'ghost 3 in HOLD 2 freezes ghost 2');
  assert.deepEqual(runTake(pad1, [], [away]).frozenAt, [-1], 'take 2 live in HOLD 2: there is no ghost 2 yet');
  assert.deepEqual(runTake({ ...MUTE_LEVEL, holds: [{ x: 80, y: 200, w: 40, h: 40, take: 0 }] }, [], [away]).frozenAt, [-1], 'a muted ghost cannot be frozen');
});

test('a frozen ghost keeps pressing its plate and touching glass', () => {
  const leaving = ghost((t) => (t < 70 ? [400, 300] : [700, 100]));
  const level = { ...HOLD_LEVEL, plates: [{ id: 'A', x: 380, y: 280, w: 40, h: 40 }], tallies: [{ wall: [380, 314, 420, 314], need: 2 }] };
  const free = runTake({ ...level, holds: [] }, [], [leaving]);
  assert.equal(free.platesDown[69], 'A');
  assert.equal(free.platesDown[70], '');
  const held = runTake(level, [], [leaving]);
  assert.ok(held.frozenAt[0] > 0 && held.frozenAt[0] < 70);
  assert.ok(held.platesDown.every((p) => p === 'A'), 'plate A stays down all run');
  assert.deepEqual(held.tallyTouches[0], [1], 'it touches the glass once it arms');
});

test('the hold replays: a take with no new parts is identical, and a later ghost re-freezes at the same tick', () => {
  const level = { walls: [[20, 400, 780, 560]], spout: { x: 100, y: 30 }, goal: { x: 0, y: 0, w: 1, h: 1 }, holds: [{ x: 60, y: 180, w: 80, h: 60, take: 0 }] };
  const recs = runAll(level, [[], []]);
  assert.ok(recs[1].frozenAt[0] > 0);
  const same = runTake(level, [], recs);
  assert.deepEqual(same.frames.slice(0, recs[1].frames.length), recs[1].frames, 'a take with no new parts replays the freezing take exactly');
  assert.equal(same.frozenAt[0], recs[1].frozenAt[0]);
  const elsewhere = runTake(level, [{ type: 'long', x: 100, y: 110, angle: 30, take: 2 }], recs);
  const ev = elsewhere.events.find((e) => e.kind === 'freeze');
  assert.equal(elsewhere.frozenAt[0], recs[1].frozenAt[0]);
  assert.equal(ev.by, 1, 'ghost 2 did the freezing, not the live marble');
});

test('a ghost cannot push you through a wall, even frozen against it', () => {
  const stuck = ghost(() => [285, 300]);
  const level = { walls: [[300, 0, 300, 560], [20, 560, 300, 560]], spout: { x: 270, y: 30 }, goal: { x: 0, y: 0, w: 1, h: 1 }, holds: [{ x: 250, y: 0, w: 40, h: 60, take: 0 }] };
  const rec = runTake(level, [], [stuck]);
  assert.ok(rec.frozenAt[0] >= 0);
  assert.ok(rec.events.some((e) => e.kind === 'echo-hit'));
  for (let t = 0; t < rec.ticks; t++) assert.ok(rec.frames[t * 2] < 300, `tick ${t}: x=${rec.frames[t * 2]}`);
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
