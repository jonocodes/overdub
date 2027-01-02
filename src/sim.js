export const W = 800;
export const H = 600;
export const DT = 1 / 120;
export const GRAVITY = 900;
export const R = 10;
export const WALL_H = 4;
export const PLANK_H = 4;
export const MAX_TICKS = 120 * 14;

// Built from + - * / and sqrt only, which IEEE 754 rounds identically in every JS engine,
// so recordings match across browsers (Math.hypot/sin/cos differ in the last bit).
const PI = 3.141592653589793;
export function hypot(x, y) {
  return Math.sqrt(x * x + y * y);
}
export function sin(x) {
  x -= 2 * PI * Math.round(x / (2 * PI));
  if (x > PI / 2) x = PI - x;
  else if (x < -PI / 2) x = -PI - x;
  const q = x * x;
  return x * (1 - (q / 6) * (1 - (q / 20) * (1 - (q / 42) * (1 - (q / 72) * (1 - (q / 110) * (1 - (q / 156) * (1 - q / 210)))))));
}
export function cos(x) {
  return sin(x + PI / 2);
}

/** Feel constants, exported so tools/audit.mjs can try alternatives. */
export const TUNING = {
  wallBounce: 0.3,
  wallBounceMinSpeed: 40,
  ghostBounce: 0.75,
  slideKeep: 0.9995,
  rollDecel: 30,
};
const MAX_SPEED = 1400;
const REST_TICKS = 40;
const REST_DRIFT = 2;
const GOAL_LINGER = 50;
const ARM_GAP = 2 * R + 0.5;
const TOUCH_SLOP = 1.5;
export const STAR_R = 11;
export const PORTAL_R = 16;
/** Frame-to-frame moves longer than this are portal jumps, not motion. */
export const JUMP = 30;
const BELT_GRIP = 0.12;
const SEESAW_TILT = (25 * Math.PI) / 180;
const SEESAW_INERTIA = 3000;
const SEESAW_DAMP = 0.996;
const E_SEESAW = 0.2;
const SEESAW_TIP_SPEED = 1100;

export const PART_TYPES = {
  plank: { len: 90, label: 'Plank' },
  long: { len: 150, label: 'Long plank' },
  seesaw: { len: 135, left: 90, right: 45, label: 'Seesaw', seesaw: true },
  trampoline: { len: 70, label: 'Trampoline', bounce: 0.8 },
  conveyor: { len: 130, label: 'Conveyor', belt: 360 },
  bumper: { len: 0, r: 14, label: 'Bumper', kick: 600 },
};

export function partSegment(p) {
  const a = (p.angle * Math.PI) / 180;
  const [left, right] = PART_TYPES[p.type].seesaw ? seesawArms(p) : [PART_TYPES[p.type].len / 2, PART_TYPES[p.type].len / 2];
  const c = cos(a);
  const n = sin(a);
  const t = PART_TYPES[p.type];
  return { ax: p.x - c * left, ay: p.y - n * left, bx: p.x + c * right, by: p.y + n * right, h: t.r ?? PLANK_H, bounce: t.bounce, belt: t.belt, kick: t.kick };
}

export function wallSegment(w) {
  return { ax: w[0], ay: w[1], bx: w[2], by: w[3], h: WALL_H };
}

/** Level conveyors: `{ wall: [ax, ay, bx, by], speed }`; the belt runs from a to b. */
export function beltSegment(c) {
  return { ...wallSegment(c.wall), h: PLANK_H, belt: c.speed };
}

function closestOnSeg(px, py, s) {
  const dx = s.bx - s.ax;
  const dy = s.by - s.ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - s.ax) * dx + (py - s.ay) * dy) / len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return [s.ax + t * dx, s.ay + t * dy];
}

export function segDistance(px, py, s) {
  const [cx, cy] = closestOnSeg(px, py, s);
  return hypot(px - cx, py - cy);
}

function collideSeg(b, s) {
  const [cx, cy] = closestOnSeg(b.x, b.y, s);
  let nx = b.x - cx;
  let ny = b.y - cy;
  const d = hypot(nx, ny);
  const min = R + s.h;
  if (d >= min || d === 0) return 0;
  nx /= d;
  ny /= d;
  b.x = cx + nx * min;
  b.y = cy + ny * min;
  if (s.belt) driveBelt(b, s);
  const vn = b.vx * nx + b.vy * ny;
  if (vn >= 0) return 0;
  if (s.kick) {
    const out = Math.max(-vn * 0.8, s.kick);
    b.vx += (out - vn) * nx;
    b.vy += (out - vn) * ny;
    return -vn;
  }
  const e = s.bounce ? (-vn < 60 ? 0 : s.bounce) : -vn < TUNING.wallBounceMinSpeed ? 0 : TUNING.wallBounce;
  b.vx -= (1 + e) * vn * nx;
  b.vy -= (1 + e) * vn * ny;
  b.vx *= TUNING.slideKeep;
  b.vy *= TUNING.slideKeep;
  const sp = hypot(b.vx, b.vy);
  const k = sp > 0 ? Math.max(0, 1 - (TUNING.rollDecel * DT) / sp) : 0;
  b.vx *= k;
  b.vy *= k;
  return -vn;
}

function driveBelt(b, s) {
  const L = hypot(s.bx - s.ax, s.by - s.ay);
  const tx = (s.bx - s.ax) / L;
  const ty = (s.by - s.ay) / L;
  const vt = b.vx * tx + b.vy * ty;
  const dv = (s.belt - vt) * BELT_GRIP;
  b.vx += dv * tx;
  b.vy += dv * ty;
}

function crosses(ax, ay, bx, by, s) {
  const o = (px, py, qx, qy, rx, ry) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
  return o(ax, ay, bx, by, s.ax, s.ay) !== o(ax, ay, bx, by, s.bx, s.by) && o(s.ax, s.ay, s.bx, s.by, ax, ay) !== o(s.ax, s.ay, s.bx, s.by, bx, by);
}

function collideEcho(b, ex, ey, evx, evy) {
  let nx = b.x - ex;
  let ny = b.y - ey;
  const d = hypot(nx, ny);
  if (d >= 2 * R || d === 0) return 0;
  nx /= d;
  ny /= d;
  b.x = ex + nx * 2 * R;
  b.y = ey + ny * 2 * R;
  const rel = (b.vx - evx) * nx + (b.vy - evy) * ny;
  if (rel >= 0) return 0;
  b.vx -= (1 + TUNING.ghostBounce) * rel * nx;
  b.vy -= (1 + TUNING.ghostBounce) * rel * ny;
  return -rel;
}

/** Arm lengths either side of the pivot; level seesaws may be lopsided. */
export function seesawArms(p) {
  return [p.left ?? PART_TYPES.seesaw.left, p.right ?? PART_TYPES.seesaw.right];
}

function makeSeesaw(p, take, id) {
  const a = (p.angle * Math.PI) / 180;
  const [left, right] = seesawArms(p);
  return { id, take, px: p.x, py: p.y, left, right, a, a0: a, w: 0, side: 0, angles: [] };
}

export function seesawSegment(s, a = s.a) {
  const c = cos(a);
  const n = sin(a);
  return { ax: s.px - c * s.left, ay: s.py - n * s.left, bx: s.px + c * s.right, by: s.py + n * s.right, h: PLANK_H };
}

function stepSeesaw(s) {
  s.w *= SEESAW_DAMP;
  const wMax = SEESAW_TIP_SPEED / Math.max(s.left, s.right);
  s.w = Math.max(-wMax, Math.min(wMax, s.w));
  s.a += s.w * DT;
  if (s.a > s.a0 + SEESAW_TILT) {
    s.a = s.a0 + SEESAW_TILT;
    if (s.w > 0) s.w *= -E_SEESAW;
  } else if (s.a < s.a0 - SEESAW_TILT) {
    s.a = s.a0 - SEESAW_TILT;
    if (s.w < 0) s.w *= -E_SEESAW;
  }
}

/** Which side of the plank (+1/-1) a point is on, or 0 if it is beyond the ends. */
function seesawSide(s, x, y) {
  const seg = seesawSegment(s);
  const L = s.left + s.right;
  const ux = (seg.bx - seg.ax) / L;
  const uy = (seg.by - seg.ay) / L;
  const along = ux * (x - seg.ax) + uy * (y - seg.ay);
  if (along < 0 || along > L) return 0;
  return ux * (y - seg.ay) - uy * (x - seg.ax) >= 0 ? 1 : -1;
}

/**
 * Marble vs seesaw. invMass 0 means the marble is a ghost: it moves the seesaw but is never moved.
 * A fast-swinging plank can jump past the live marble in one tick, so a live marble is always
 * resolved back to the side it was on last tick.
 */
function collideSeesaw(b, s, vx, vy, invMass) {
  const seg = seesawSegment(s);
  let [cx, cy] = closestOnSeg(b.x, b.y, seg);
  let nx = b.x - cx;
  let ny = b.y - cy;
  let d = hypot(nx, ny);
  const min = R + PLANK_H;
  const side = invMass > 0 ? seesawSide(s, b.x, b.y) : 0;
  if (side && s.side && side !== s.side && d < 2 * min) {
    const L = s.left + s.right;
    nx = (-(seg.by - seg.ay) / L) * s.side;
    ny = ((seg.bx - seg.ax) / L) * s.side;
    d = 0.001;
  } else {
    if (d >= min || d === 0) return 0;
    nx /= d;
    ny /= d;
  }
  const rx = cx - s.px;
  const ry = cy - s.py;
  const rn = rx * ny - ry * nx;
  if (invMass === 0 && (Math.abs(rn) < 1 || hypot(rx, ry) < R)) return 0;
  if (invMass > 0) {
    b.x = cx + nx * min;
    b.y = cy + ny * min;
  } else if (Math.abs(rn) > 1) {
    s.a += Math.max(-0.05, Math.min(0.05, -(min - d) / rn));
  }
  const rel = (vx + s.w * ry) * nx + (vy - s.w * rx) * ny;
  if (rel >= 0) return 0;
  const e = -rel < 40 ? 0 : E_SEESAW;
  const j = (-(1 + e) * rel) / (invMass + (rn * rn) / SEESAW_INERTIA);
  s.w -= (j * rn) / SEESAW_INERTIA;
  if (invMass > 0) {
    b.vx += j * nx * invMass;
    b.vy += j * ny * invMass;
    b.vx *= TUNING.slideKeep;
    b.vy *= TUNING.slideKeep;
    const sp = hypot(b.vx, b.vy);
    const k = sp > 0 ? Math.max(0, 1 - (TUNING.rollDecel * DT) / sp) : 0;
    b.vx *= k;
    b.vy *= k;
  }
  return -rel;
}

export function inRect(x, y, r) {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

function echoPos(rec, t) {
  const i = Math.min(t, rec.ticks - 1) * 2;
  return [rec.frames[i], rec.frames[i + 1]];
}

function echoVel(rec, t) {
  if (t <= 0 || t >= rec.ticks) return [0, 0];
  const i = t * 2;
  const dx = rec.frames[i] - rec.frames[i - 2];
  const dy = rec.frames[i + 1] - rec.frames[i - 1];
  if (jumped(rec, t)) return echoVel(rec, t - 1);
  return [dx / DT, dy / DT];
}

/**
 * Whether `rec` went through a portal between ticks t-1 and t. A retimed replay lists its jumps, since at double
 * time an ordinary step can be longer than JUMP.
 */
export function jumped(rec, t) {
  if (rec.jumps) return rec.jumps.has(t);
  return hypot(rec.frames[2 * t] - rec.frames[2 * t - 2], rec.frames[2 * t + 1] - rec.frames[2 * t - 1]) > JUMP;
}

const reversed = new WeakMap();
const retimed = new WeakMap();

/**
 * Ghost `k` as it replays on `level`: its recording, played backwards if the board lists `k` in `reverse` (it starts
 * where its take ended and finishes at the spout), then retimed if `speed[k]` is 2 or 0.5 (double or half time).
 */
export function playback(level, rec, k) {
  const view = level.reverse?.includes(k) ? backwards(rec) : rec;
  const speed = speedOf(level, k);
  return speed === 1 ? view : retime(view, speed);
}

/** The speed ghost `k` replays at on `level`: 2 (double time), 0.5 (half time) or 1. */
export function speedOf(level, k) {
  const s = level.speed?.[k];
  return s === 2 || s === 0.5 ? s : 1;
}

function backwards(rec) {
  if (!reversed.has(rec)) {
    const n = rec.ticks;
    const frames = new Array(2 * n);
    for (let t = 0; t < n; t++) {
      frames[2 * t] = rec.frames[2 * (n - 1 - t)];
      frames[2 * t + 1] = rec.frames[2 * (n - 1 - t) + 1];
    }
    const events = rec.events
      .filter((e) => e.kind !== 'mute')
      .map((e) => (e.kind === 'portal' ? { ...e, t: n - e.t, x: e.tx, y: e.ty, tx: e.x, ty: e.y } : { ...e, t: n - 1 - e.t }))
      .sort((a, b) => a.t - b.t);
    const seesaws = (rec.seesaws || []).map((s) => ({ id: s.id, angles: s.angles.slice().reverse() }));
    reversed.set(rec, { ticks: n, frames, events, seesaws, reversed: true });
  }
  return reversed.get(rec);
}

/**
 * Double time keeps every second frame (and the last); half time splits each step in two at its midpoint, except
 * a portal jump, where the ghost carries on half a step before it jumps. A portal event stays on the first frame
 * past its jump; half time is cut off at MAX_TICKS.
 */
function retime(view, speed) {
  if (!retimed.has(view)) retimed.set(view, {});
  const cache = retimed.get(view);
  if (cache[speed]) return cache[speed];
  const n = view.ticks;
  const src = view.frames;
  const jumpAt = new Set(view.events.filter((e) => e.kind === 'portal').map((e) => e.t));
  const fast = speed === 2;
  const m = fast ? Math.floor(n / 2) + 1 : Math.min(2 * n - 1, MAX_TICKS);
  const at = fast ? (j) => Math.min(2 * j, n - 1) : (j) => j >> 1;
  const frames = new Array(2 * m);
  for (let j = 0; j < m; j++) {
    const i = at(j);
    for (let a = 0; a < 2; a++) {
      const v = src[2 * i + a];
      if (fast || j % 2 === 0) frames[2 * j + a] = v;
      else if (!jumpAt.has(i + 1)) frames[2 * j + a] = (v + src[2 * i + 2 + a]) / 2;
      else frames[2 * j + a] = i > 0 && !jumpAt.has(i) ? v + (v - src[2 * i - 2 + a]) / 2 : v;
    }
  }
  const tick = (e) => (!fast ? 2 * e.t : e.kind === 'portal' ? Math.ceil(e.t / 2) : Math.floor(e.t / 2));
  const events = view.events.map((e) => ({ ...e, t: tick(e) })).filter((e) => e.t < m);
  const seesaws = (view.seesaws || []).map((s) => ({
    id: s.id,
    angles: Array.from({ length: m }, (_, j) => {
      const i = Math.min(at(j), s.angles.length - 1);
      return fast || j % 2 === 0 || i + 1 >= s.angles.length ? s.angles[i] : (s.angles[i] + s.angles[i + 1]) / 2;
    }),
  }));
  const jumps = new Set(events.filter((e) => e.kind === 'portal').map((e) => e.t));
  return (cache[speed] = { ticks: m, frames, events, seesaws, jumps, reversed: !!view.reversed, speed });
}

/** The board's walls as they stand in `take`: scaffolding exists only in the first. */
export function wallsFor(level, take) {
  return take === 0 ? level.walls.concat(level.scaffold || []) : level.walls;
}

/**
 * Simulates one take. `parts` are all parts on the board (every take so far),
 * each tagged with the `take` it was added in (untagged means this take);
 * `echoes` are the recordings of earlier takes, oldest first.
 */
export function runTake(level, parts, echoes = []) {
  echoes = echoes.map((e, k) => playback(level, e, k));
  const isSeesaw = (p) => PART_TYPES[p.type].seesaw;
  const statics = wallsFor(level, echoes.length).map(wallSegment).concat((level.belts || []).map(beltSegment), parts.filter((p) => !isSeesaw(p)).map(partSegment));
  const seesaws = (level.seesaws || [])
    .map((p, i) => makeSeesaw(p, -1, `L${i}`))
    .concat(parts.filter(isSeesaw).map((p, i) => makeSeesaw(p, p.take ?? echoes.length, p.id ?? `P${i}`)));
  const gates = (level.gates || []).map((g) => ({ seg: wallSegment(g.wall), needs: g.opensWhen, delay: g.delay || 0, held: [] }));
  const tallies = (level.tallies || []).map((t) => ({ seg: wallSegment(t.wall), need: t.need, touched: new Set(), touches: [], brokenAt: -1 }));
  const plates = level.plates || [];
  const toggles = plates.filter((p) => p.toggle).map((p) => ({ p, on: false, live: false }));
  const fans = level.fans || [];
  const portals = level.portals || [];
  const mutes = level.mutes || [];
  let portalLock = -1;

  const b = { x: level.spout.x, y: level.spout.y, vx: level.spout.vx || 0, vy: level.spout.vy || 0 };
  const frames = [];
  const events = [];
  const armedAt = echoes.map(() => -1);
  const mutedAt = echoes.map(() => -1);
  const home = (i) => echoes[i].reversed && t >= echoes[i].ticks;
  const heard = (i) => mutedAt[i] < 0 && !home(i);
  const gateOpen = [];
  const fanOn = [];
  const platesDown = [];
  let successTick = -1;
  let starAt = -1;
  let t = 0;
  const echoLen = echoes.reduce((m, e) => Math.max(m, e.ticks), 0);

  for (; t < MAX_TICKS; t++) {
    const pressed = new Set();
    for (const p of plates) {
      if (p.toggle) continue;
      if (inRect(b.x, b.y, p)) pressed.add(p.id);
      echoes.forEach((e, i) => {
        if (heard(i) && inRect(...echoPos(e, t), p)) pressed.add(p.id);
      });
    }
    for (const tg of toggles) flipToggle(tg, t, b, echoes, (i) => armedAt[i] >= 0 && heard(i), events, pressed);
    platesDown.push([...pressed].sort().join(''));
    let openMask = 0;
    gates.forEach((g, i) => {
      g.held.push(g.needs.every((id) => pressed.has(id)));
      g.open = t >= g.delay && g.held[t - g.delay];
      if (g.open) openMask |= 1 << i;
    });
    gateOpen.push(openMask);
    let fanMask = 0;
    fans.forEach((f, i) => {
      if (!(f.when || []).every((id) => pressed.has(id))) return;
      fanMask |= 1 << i;
      if (!inRect(b.x, b.y, f)) return;
      b.vx += f.push[0] * DT;
      b.vy += f.push[1] * DT;
    });
    fanOn.push(fanMask);

    b.vy += GRAVITY * DT;
    const sp = hypot(b.vx, b.vy);
    if (sp > MAX_SPEED) {
      b.vx *= MAX_SPEED / sp;
      b.vy *= MAX_SPEED / sp;
    }
    b.x += b.vx * DT;
    b.y += b.vy * DT;
    for (const s of seesaws) stepSeesaw(s);

    tallies.forEach((ta, ti) => {
      if (ta.brokenAt >= 0) return;
      const touch = (who, x, y) => {
        if (ta.touched.has(who) || segDistance(x, y, ta.seg) > R + ta.seg.h + TOUCH_SLOP) return;
        ta.touched.add(who);
        ta.touches.push(t);
        events.push({ t, kind: 'tally-touch', x, y, tally: ti, echo: who === 'live' ? -1 : who });
      };
      touch('live', b.x, b.y);
      echoes.forEach((e, i) => {
        if (armedAt[i] < 0 || !heard(i)) return;
        const [ex, ey] = echoPos(e, t);
        touch(i, ex, ey);
      });
      if (ta.touched.size >= ta.need) {
        ta.brokenAt = t;
        events.push({ t, kind: 'break', x: (ta.seg.ax + ta.seg.bx) / 2, y: (ta.seg.ay + ta.seg.by) / 2, tally: ti });
      }
    });

    let hit = 0;
    for (let pass = 0; pass < 2; pass++) {
      for (const s of statics) {
        const h = collideSeg(b, s);
        if (s.kick && h > 0) events.push({ t, kind: 'bump', x: s.ax, y: s.ay, v: h });
        else if (s.bounce && h > 60) events.push({ t, kind: 'bounce', x: b.x, y: b.y, v: h });
        else hit = Math.max(hit, h);
      }
      for (const g of gates) if (!g.open) hit = Math.max(hit, collideSeg(b, g.seg));
      for (const ta of tallies) if (ta.brokenAt < 0) hit = Math.max(hit, collideSeg(b, ta.seg));
      for (const s of seesaws) hit = Math.max(hit, collideSeesaw(b, s, b.vx, b.vy, 1));
    }
    if (portalLock >= 0) {
      const { a, b: e } = portals[portalLock];
      if (hypot(b.x - a[0], b.y - a[1]) > PORTAL_R + R && hypot(b.x - e[0], b.y - e[1]) > PORTAL_R + R) portalLock = -1;
    }
    portals.forEach((pp, i) => {
      if (portalLock >= 0) return;
      for (const [from, to] of [[pp.a, pp.b], [pp.b, pp.a]]) {
        if (hypot(b.x - from[0], b.y - from[1]) >= PORTAL_R) continue;
        events.push({ t, kind: 'portal', pair: i, x: from[0], y: from[1], tx: to[0], ty: to[1] });
        b.x += to[0] - from[0];
        b.y += to[1] - from[1];
        portalLock = i;
        return;
      }
    });

    for (const s of seesaws) {
      const side = seesawSide(s, b.x, b.y);
      s.side = side && segDistance(b.x, b.y, seesawSegment(s)) < 2 * (R + PLANK_H) ? side : 0;
    }
    echoes.forEach((e, i) => {
      if (armedAt[i] < 0 || !heard(i)) return;
      const [ex, ey] = echoPos(e, t);
      const [evx, evy] = echoVel(e, t);
      const ghost = { x: ex, y: ey };
      for (const s of seesaws) {
        if (s.take > i) continue;
        const h = collideSeesaw(ghost, s, evx, evy, 0);
        if (h > 80) events.push({ t, kind: 'ghost-seesaw', x: ex, y: ey, v: h, echo: i });
      }
    });
    for (const s of seesaws) s.angles.push(s.a);
    const preX = b.x;
    const preY = b.y;
    echoes.forEach((e, i) => {
      if (armedAt[i] < 0 || !heard(i)) return;
      const [ex, ey] = echoPos(e, t);
      const [evx, evy] = echoVel(e, t);
      const h = collideEcho(b, ex, ey, evx, evy);
      if (h > 0) {
        events.push({ t, kind: 'echo-hit', x: b.x, y: b.y, v: h, echo: i });
      }
    });
    if (b.x !== preX || b.y !== preY) {
      const solid = statics.concat(gates.filter((g) => !g.open).map((g) => g.seg), tallies.filter((ta) => ta.brokenAt < 0).map((ta) => ta.seg));
      for (const s of solid) collideSeg(b, s);
      if (solid.some((s) => crosses(preX, preY, b.x, b.y, s))) {
        b.x = preX;
        b.y = preY;
        b.vx = 0;
        b.vy = 0;
      }
    }
    if (hit > 80) events.push({ t, kind: 'hit', x: b.x, y: b.y, v: hit });

    echoes.forEach((e, i) => {
      if (armedAt[i] >= 0 || home(i)) return;
      const [ex, ey] = echoPos(e, t);
      if (hypot(b.x - ex, b.y - ey) > ARM_GAP) armedAt[i] = t;
    });

    frames.push(b.x, b.y);
    for (const m of mutes) {
      const k = m.take;
      if (k >= echoes.length || !heard(k)) continue;
      const by = inRect(b.x, b.y, m) ? echoes.length : echoes.findIndex((e, j) => j > k && heard(j) && inRect(...echoPos(e, t), m));
      if (by < 0) continue;
      mutedAt[k] = t;
      const [gx, gy] = echoPos(echoes[k], t);
      events.push({ t, kind: 'mute', x: gx, y: gy, echo: k, by });
    }
    if (starAt < 0 && level.star) {
      const near = (x, y) => hypot(x - level.star.x, y - level.star.y) < R + STAR_R;
      if (near(b.x, b.y) || echoes.some((e, i) => heard(i) && near(...echoPos(e, t)))) {
        starAt = t;
        events.push({ t, kind: 'star', x: level.star.x, y: level.star.y });
      }
    }

    if (successTick < 0 && inRect(b.x, b.y, level.goal)) {
      successTick = t;
      events.push({ t, kind: 'goal', x: b.x, y: b.y });
    }
    if (successTick >= 0 && t - successTick >= GOAL_LINGER && t >= echoLen) {
      t++;
      break;
    }
    const out = b.y > H + 60 || b.x < -60 || b.x > W + 60;
    const n = frames.length;
    let resting = n >= 2 * REST_TICKS;
    for (let k = n - 2 * REST_TICKS; resting && k < n; k += 2) {
      resting = hypot(frames[n - 2] - frames[k], frames[n - 1] - frames[k + 1]) < REST_DRIFT;
    }
    if ((out || (resting && !gates.some(echoPending))) && t >= echoLen) {
      t++;
      break;
    }
  }

  return {
    ticks: t,
    frames,
    events,
    armedAt,
    mutedAt,
    gateOpen,
    fanOn,
    platesDown,
    tallyBrokenAt: tallies.map((ta) => ta.brokenAt),
    tallyTouches: tallies.map((ta) => ta.touches),
    seesaws: seesaws.map((s) => ({ id: s.id, angles: s.angles })),
    success: successTick >= 0,
    starAt,
    successTick,
  };
}

/**
 * A toggle plate flips on each arrival: a marble in it this tick that wasn't last tick. A ghost's arrivals come from
 * its recording, one tick behind like the live marble's, so it replays them at the ticks it made them, and only
 * count while it is solid and heard.
 */
function flipToggle(tg, t, b, echoes, counts, events, pressed) {
  const { p } = tg;
  const flip = (x, y, echo) => {
    tg.on = !tg.on;
    events.push({ t, kind: 'flip', x, y, plate: p.id, on: tg.on, echo });
  };
  const live = inRect(b.x, b.y, p);
  if (live && !tg.live) flip(b.x, b.y, -1);
  tg.live = live;
  echoes.forEach((e, i) => {
    if (t < 1 || !counts(i)) return;
    const [x, y] = echoPos(e, t - 1);
    if (inRect(x, y, p) && !(t >= 2 && inRect(...echoPos(e, t - 2), p))) flip(x, y, i);
  });
  if (tg.on) pressed.add(p.id);
}

/** Whether a delayed gate still has a press or release on its way, so a marble waiting at it isn't done yet. */
function echoPending(g) {
  for (let k = Math.max(0, g.held.length - g.delay); k < g.held.length; k++) if (g.held[k] !== g.open) return true;
  return false;
}

/** Runs every take in order; `takes` is an array of part lists, one per take. */
export function runAll(level, takes) {
  const parts = [];
  const recordings = [];
  for (const takeParts of takes) {
    parts.push(...takeParts.map((p) => ({ ...p, take: recordings.length })));
    recordings.push(runTake(level, parts, recordings.slice()));
  }
  return recordings;
}

export function hashRecording(rec) {
  let h = 2166136261;
  const f = new Float64Array(rec.frames);
  const u = new Uint32Array(f.buffer);
  for (let i = 0; i < u.length; i++) {
    h ^= u[i];
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(16);
}

function segsNear(a, b, gap) {
  for (let i = 0; i <= 10; i++) {
    const f = i / 10;
    if (segDistance(a.ax + (a.bx - a.ax) * f, a.ay + (a.by - a.ay) * f, b) < gap) return true;
    if (segDistance(b.ax + (b.bx - b.ax) * f, b.ay + (b.by - b.ay) * f, a) < gap) return true;
  }
  return false;
}

export function segsCross(a, b) {
  const side = (px, py, s) => Math.sign((s.bx - s.ax) * (py - s.ay) - (s.by - s.ay) * (px - s.ax));
  return side(a.ax, a.ay, b) * side(a.bx, a.by, b) < 0 && side(b.ax, b.ay, a) * side(b.bx, b.by, a) < 0;
}

/** Every pose a seesaw can swing through, sampled `2 * n + 1` times. */
export function seesawSweep(p, n = 2) {
  const s = makeSeesaw(p, 0, '');
  return Array.from({ length: 2 * n + 1 }, (_, k) => seesawSegment(s, s.a0 + (k / n - 1) * SEESAW_TILT));
}

/**
 * Whether `part` may go on the board: on screen, out of no-build zones, clear of the
 * spout, and no seesaw may swing into a wall or another part (it would carry the marble through).
 */
/** Why `part` may not go where it is, or null if it may. */
export function placementProblem(level, part, others = []) {
  const s = partSegment(part);
  const pts = [[s.ax, s.ay], [s.bx, s.by], [part.x, part.y]];
  if (pts.some(([x, y]) => x < 0 || x > W || y < 0 || y > H)) return 'off the board';
  for (const z of level.noBuild || []) {
    for (let i = 0; i <= 8; i++) {
      const x = s.ax + ((s.bx - s.ax) * i) / 8;
      const y = s.ay + ((s.by - s.ay) * i) / 8;
      if (inRect(x, y, z)) return 'no building in the shaded zone';
    }
  }
  if (segDistance(level.spout.x, level.spout.y, s) < R + s.h + 2) return 'too close to the spout';
  const fixed = level.walls.concat(level.scaffold || []).map(wallSegment).concat((level.gates || []).map((g) => wallSegment(g.wall)), (level.tallies || []).map((g) => wallSegment(g.wall)), (level.belts || []).map(beltSegment));
  const isSeesaw = (p) => PART_TYPES[p.type].seesaw;
  const mine = isSeesaw(part) ? seesawSweep(part) : [s];
  const blockers = fixed.concat(others.filter((o) => !isSeesaw(o)).map(partSegment));
  if (isSeesaw(part) && mine.some((m) => blockers.some((b) => segsNear(m, b, PLANK_H + WALL_H)))) return 'a seesaw needs room to swing';
  if (!isSeesaw(part) && fixed.some((f) => segsCross(s, f))) return 'it would cut through a wall';
  const swings = others.filter(isSeesaw).concat(level.seesaws || []).flatMap((p) => seesawSweep(p));
  if (mine.some((m) => swings.some((w) => segsNear(m, w, 2 * PLANK_H)))) return "in a seesaw's swing";
  return null;
}

export function validPlacement(level, part, others = []) {
  return !placementProblem(level, part, others);
}
