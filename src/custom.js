// Player-made boards: the editor's draft format, its level conversion, and the
// #custom/ share-link codec. No DOM, so the tests import it too.
import { PART_TYPES, W, H, R, PLANK_H, runAll, validPlacement, wallSegment, beltSegment, partSegment, seesawSweep, segsCross, segDistance } from './sim.js';

export const LIMITS = { walls: 60, scaffold: 20, plates: 6, gates: 6, glass: 6, portals: 2, noBuild: 6, fans: 4, belts: 6, seesaws: 4, mutes: 4, name: 40, tray: 5, takes: 4, par: 30, need: 4, link: 6000 };
export const FAN_PUSH = [900, 1800, 2700];
export const BELT_SPEEDS = [100, 200, 360];
export const ARM = { min: 45, max: 220 };
/** A gate's delay steps, in ticks (120 a second). */
export const GATE_DELAYS = [0, 30, 60, 120, 180, 240];
export const delayText = (ticks) => `${+(ticks / 120).toFixed(2)}s`;
/** A fan's or gate's `plate`: an index, ALL plates, or (fans only) NONE, i.e. always on. */
export const ALL = -1;
export const NONE = -2;
export const TYPE_ORDER = Object.keys(PART_TYPES);
const CODES = { plank: 'p', long: 'l', seesaw: 's', trampoline: 't', conveyor: 'c', bumper: 'b' };
const TYPES = Object.fromEntries(Object.entries(CODES).map(([k, v]) => [v, k]));
const GRID = 10;
const MIN_RECT = 10;

export const plateId = (i) => String.fromCharCode(65 + i);

export function starterDraft() {
  return {
    name: 'My board',
    takes: 2,
    tray: { plank: 2 },
    par: null,
    spout: { x: 80, y: 60 },
    goal: { x: 630, y: 500, w: 140, h: 76 },
    walls: [
      [20, 20, 20, 580],
      [20, 580, 780, 580],
      [780, 580, 780, 20],
    ],
    plates: [],
    gates: [],
    glass: [],
    portals: [],
    star: { x: 400, y: 300 },
    noBuild: [],
    scaffold: [],
    fans: [],
    belts: [],
    seesaws: [],
    mutes: [],
    reverse: [],
    speed: {},
    solution: null,
  };
}

// ---------- sanitizing untrusted input ----------

const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : null);
const list = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
const snap = (v) => Math.round(v / GRID) * GRID;
const angle15 = (a) => (((Math.round(a / 15) * 15) % 360) + 360) % 360;
const delayStep = (v) => {
  const d = num(v, 0, GATE_DELAYS.at(-1)) ?? 0;
  return GATE_DELAYS.reduce((best, s) => (Math.abs(s - d) < Math.abs(best - d) ? s : best));
};

export function cleanName(v) {
  const s = String(typeof v === 'string' ? v : '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(s).slice(0, LIMITS.name).join('');
}

function point(v) {
  if (!v || typeof v !== 'object') return null;
  const x = num(v.x, R, W - R);
  const y = num(v.y, R, H - R);
  return x == null || y == null ? null : { x, y };
}

function seg(v) {
  if (!Array.isArray(v) || v.length < 4) return null;
  const s = [num(v[0], 0, W), num(v[1], 0, H), num(v[2], 0, W), num(v[3], 0, H)];
  if (s.includes(null) || (s[0] === s[2] && s[1] === s[3])) return null;
  return s;
}

function rect(v) {
  if (!v || typeof v !== 'object') return null;
  const x = num(v.x, 0, W - MIN_RECT);
  const y = num(v.y, 0, H - MIN_RECT);
  if (x == null || y == null) return null;
  const w = num(v.w, MIN_RECT, W - x);
  const h = num(v.h, MIN_RECT, H - y);
  return w == null || h == null ? null : { x, y, w, h };
}

function ring(v) {
  if (!Array.isArray(v)) return null;
  const p = point({ x: v[0], y: v[1] });
  return p && [p.x, p.y];
}

function parts(v, max) {
  return list(v, max)
    .map((p) => p && typeof p === 'object' && {
      type: Object.hasOwn(CODES, p.type) ? p.type : null,
      x: num(p.x, 0, W),
      y: num(p.y, 0, H),
      angle: num(p.angle, -1e6, 1e6),
    })
    .filter((p) => p && p.type && p.x != null && p.y != null && p.angle != null)
    .map((p) => ({ type: p.type, x: snap(p.x), y: snap(p.y), angle: angle15(p.angle) }));
}

function fan(v, plates) {
  const r = rect(v);
  if (!r) return null;
  const push = Array.isArray(v.push) ? [0, 1].map((i) => num(v.push[i], -FAN_PUSH.at(-1), FAN_PUSH.at(-1)) ?? 0) : [];
  return { ...r, push: push[0] || push[1] ? push : [0, -FAN_PUSH[1]], plate: num(v.plate, NONE, plates - 1) ?? ALL };
}

/** A plate; `toggle` makes each arrival flip it instead of holding it only while pressed. */
function plate(v) {
  const r = rect(v);
  return r && (v.toggle === true ? { ...r, toggle: true } : r);
}

/** A mute pad; `take` is the ghost it silences. Drafts keep pads no later take can reach, in case Takes goes back up; levels and links drop them. */
function mute(v) {
  const r = rect(v);
  const take = r && num(v.take, 0, LIMITS.takes - 2);
  return take == null ? null : { ...r, take };
}

function seesaw(v) {
  if (!v || typeof v !== 'object') return null;
  const x = num(v.x, 0, W);
  const y = num(v.y, 0, H);
  if (x == null || y == null) return null;
  const arm = (a, d) => Math.round((num(a, ARM.min, ARM.max) ?? d) / 5) * 5;
  return { x, y, angle: angle15(num(v.angle, -1e6, 1e6) ?? 0), left: arm(v.left, PART_TYPES.seesaw.left), right: arm(v.right, PART_TYPES.seesaw.right) };
}

/** A clean, bounded draft from anything (storage, a link), or null if it isn't a board at all. */
export function sanitizeDraft(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const d = starterDraft();
  const takes = num(v.takes, 1, LIMITS.takes) ?? d.takes;
  const tray = {};
  if (v.tray && typeof v.tray === 'object') {
    for (const type of TYPE_ORDER) {
      const n = Object.hasOwn(v.tray, type) ? num(v.tray[type], 0, LIMITS.tray) : 0;
      if (n) tray[type] = n;
    }
  }
  const plates = list(v.plates, LIMITS.plates).map(plate).filter(Boolean);
  const out = {
    name: cleanName(v.name),
    takes,
    tray,
    par: v.par == null ? null : num(v.par, 0, LIMITS.par),
    spout: point(v.spout) ?? d.spout,
    goal: rect(v.goal) ?? d.goal,
    walls: list(v.walls, LIMITS.walls).map(seg).filter(Boolean),
    plates,
    gates: list(v.gates, LIMITS.gates)
      .map((g) => g && { wall: seg(g.wall), plate: num(g.plate, ALL, plates.length - 1) ?? ALL, delay: plates.length ? delayStep(g.delay) : 0 })
      .filter((g) => g && g.wall),
    glass: list(v.glass, LIMITS.glass)
      .map((g) => g && { wall: seg(g.wall), need: num(g.need, 2, LIMITS.need) ?? 2 })
      .filter((g) => g && g.wall),
    portals: list(v.portals, LIMITS.portals)
      .map((p) => p && { a: ring(p.a), b: ring(p.b) })
      .filter((p) => p && p.a && p.b),
    star: point(v.star),
    noBuild: list(v.noBuild, LIMITS.noBuild).map(rect).filter(Boolean),
    scaffold: list(v.scaffold, LIMITS.scaffold).map(seg).filter(Boolean),
    fans: list(v.fans, LIMITS.fans).map((f) => fan(f, plates.length)).filter(Boolean),
    belts: list(v.belts, LIMITS.belts)
      .map((b) => b && { wall: seg(b.wall), speed: num(b.speed, BELT_SPEEDS[0] / 2, BELT_SPEEDS.at(-1) * 2) ?? BELT_SPEEDS[1] })
      .filter((b) => b && b.wall),
    seesaws: list(v.seesaws, LIMITS.seesaws).map(seesaw).filter(Boolean),
    mutes: list(v.mutes, LIMITS.mutes).map(mute).filter(Boolean),
    reverse: [],
    speed: {},
    solution: null,
  };
  if (!reachableMutes(out).length) {
    out.reverse = [...new Set(list(v.reverse, LIMITS.takes).filter((k) => Number.isInteger(k) && k >= 0 && k < takes - 1))].sort((a, b) => a - b);
    out.speed = ghostSpeeds(v.speed, takes);
  }
  if (Array.isArray(v.solution) && v.solution.length) {
    const sol = list(v.solution, out.takes).map((t) => parts(t, 30));
    const left = { ...out.tray };
    const fits = sol.flat().every((p) => left[p.type]-- > 0);
    if (fits) out.solution = sol;
  }
  return out;
}

// ---------- draft -> playable level ----------

export const trayTotal = (d) => Object.values(d.tray).reduce((a, b) => a + b, 0);
export const autoPar = (d) => (d.solution ? d.solution.flat().length : trayTotal(d));
export const reachableMutes = (d) => d.mutes.filter((m) => m.take < d.takes - 1);
/** The ghosts that replay backwards. A board can't have both: a reversed ghost would replay its mutings at the wrong ticks. */
const reachableReverse = (d) => (reachableMutes(d).length ? [] : (d.reverse ?? []).filter((k) => k < d.takes - 1));
/** `{ ghost index: 2 | 0.5 }` for the ghosts replaying at double or half time; like reverse, never with mute pads. */
const reachableSpeed = (d) => (reachableMutes(d).length ? {} : ghostSpeeds(d.speed, d.takes));
function ghostSpeeds(v, takes) {
  const entries = v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v).slice(0, LIMITS.takes) : [];
  return Object.fromEntries(entries.filter(([k, s]) => /^\d+$/.test(k) && Number(k) < takes - 1 && (s === 2 || s === 0.5)).map(([k, s]) => [Number(k), s]));
}

export function toLevel(d, { hint = '' } = {}) {
  const ids = d.plates.map((_, i) => plateId(i));
  const needs = (plate) => (plate === NONE ? [] : plate >= 0 && plate < ids.length ? [ids[plate]] : ids);
  return {
    id: 'custom',
    name: cleanName(d.name) || 'Untitled board',
    hint,
    takes: d.takes,
    spout: { ...d.spout },
    walls: d.walls.map((w) => [...w]),
    scaffold: d.scaffold.map((w) => [...w]),
    belts: d.belts.map((b) => ({ wall: [...b.wall], speed: b.speed })),
    seesaws: d.seesaws.map((s) => ({ ...s })),
    mutes: reachableMutes(d).map((m) => ({ ...m })),
    reverse: reachableReverse(d),
    speed: reachableSpeed(d),
    fans: d.fans.map(({ x, y, w, h, push, plate }) => ({ x, y, w, h, push: [...push], when: needs(plate) })),
    plates: d.plates.map((p, i) => ({ id: ids[i], ...p })),
    gates: d.gates.map((g) => ({ wall: [...g.wall], opensWhen: needs(g.plate), ...(g.delay && ids.length ? { delay: g.delay } : {}) })),
    tallies: d.glass.map((g) => ({ wall: [...g.wall], need: g.need })),
    portals: d.portals.map((p) => ({ a: [...p.a], b: [...p.b] })),
    noBuild: d.noBuild.map((z) => ({ ...z })),
    goal: { ...d.goal },
    star: d.star ? { ...d.star } : null,
    tray: Object.fromEntries(TYPE_ORDER.filter((t) => d.tray[t] > 0).map((t) => [t, d.tray[t]])),
    par: d.par ?? autoPar(d),
    solution: d.solution ? d.solution.map((t) => t.map((p) => ({ ...p }))) : [],
    notes: [],
  };
}

/** The rest pose of a board seesaw, for hit tests. */
export const seesawRest = (p) => partSegment({ ...p, type: 'seesaw' });

const solids = (level) =>
  level.walls.concat(level.scaffold || [], (level.gates || []).map((g) => g.wall), (level.tallies || []).map((g) => g.wall)).map(wallSegment).concat((level.belts || []).map(beltSegment));

/** Why a board seesaw can't stand where it is, or null. */
export function seesawProblem(level, p, others = []) {
  const sweep = seesawSweep(p, 5);
  if (sweep.some((s) => Math.min(s.ax, s.bx) < 0 || Math.max(s.ax, s.bx) > W || Math.min(s.ay, s.by) < 0 || Math.max(s.ay, s.by) > H)) return 'its swing leaves the board';
  if (sweep.some((s) => segDistance(level.spout.x, level.spout.y, s) < R + PLANK_H)) return 'it swings into the spout';
  const rest = seesawRest(p);
  if (solids(level).some((f) => segsCross(rest, f))) return 'it cuts through a wall';
  const swings = others.flatMap((o) => seesawSweep(o, 5));
  if (sweep.some((m) => swings.some((o) => segsCross(m, o)))) return 'it swings into another seesaw';
  return null;
}

/**
 * Whether a board seesaw's swing passes through a wall, which can carry a marble riding the
 * arm through it. Only a warning: Catapult's long arm clips its chimney on purpose.
 */
export function seesawClips(level, p) {
  const walls = solids(level);
  return seesawSweep(p, 5).some((m) => walls.some((f) => segsCross(m, f)));
}

/** Whether `solution` is legal on `level` (tray, placement) and its last take reaches the goal. */
export function verifySolution(level, solution) {
  if (!solution?.length || solution.length > level.takes) return false;
  const placed = [];
  const left = { ...level.tray };
  for (const take of solution) {
    for (const p of take) {
      if (!(left[p.type]-- > 0) || !validPlacement(level, p, placed)) return false;
      placed.push(p);
    }
  }
  const recs = runAll(level, solution);
  return recs.at(-1).success && recs.slice(0, -1).every((r) => !r.success);
}

// ---------- link codec ----------

export function encodeTakes(takes) {
  return takes.map((ps) => ps.map((p) => `${CODES[p.type]}${p.x}.${p.y}.${p.angle}`).join('_')).join('~');
}

export function decodeTakes(enc) {
  return String(enc)
    .split('~')
    .slice(0, LIMITS.takes)
    .map((t) => parts(t ? t.split('_').slice(0, 30).map((c) => {
      const [x, y, angle] = c.slice(1).split('.').map(Number);
      return { type: TYPES[c[0]], x, y, angle };
    }) : [], 30));
}

const flat = (rows) => rows.flat();
const chunk = (v, n) => {
  const a = list(v, 400);
  const out = [];
  for (let i = 0; i + n <= a.length; i += n) out.push(a.slice(i, i + n));
  return out;
};

function toCompact(d) {
  const c = {
    v: 1,
    n: cleanName(d.name),
    k: d.takes,
    t: TYPE_ORDER.map((t) => d.tray[t] || 0),
    s: [d.spout.x, d.spout.y],
    g: [d.goal.x, d.goal.y, d.goal.w, d.goal.h],
    w: flat(d.walls),
  };
  if (d.par != null) c.p = d.par;
  if (d.plates.length) c.pl = flat(d.plates.map((p) => [p.x, p.y, p.w, p.h]));
  if (d.plates.some((p) => p.toggle)) c.pt = d.plates.flatMap((p, i) => (p.toggle ? [i] : []));
  if (d.gates.length) c.ga = flat(d.gates.map((g) => [...g.wall, g.plate]));
  if (d.gates.some((g) => g.delay)) c.gd = d.gates.map((g) => g.delay);
  if (d.glass.length) c.gl = flat(d.glass.map((g) => [...g.wall, g.need]));
  if (d.portals.length) c.po = flat(d.portals.map((p) => [...p.a, ...p.b]));
  if (d.star) c.st = [d.star.x, d.star.y];
  if (d.noBuild.length) c.nb = flat(d.noBuild.map((z) => [z.x, z.y, z.w, z.h]));
  if (d.scaffold.length) c.sc = flat(d.scaffold);
  if (d.fans.length) c.fa = flat(d.fans.map((f) => [f.x, f.y, f.w, f.h, ...f.push, f.plate]));
  if (d.belts.length) c.be = flat(d.belts.map((b) => [...b.wall, b.speed]));
  if (d.seesaws.length) c.ss = flat(d.seesaws.map((s) => [s.x, s.y, s.angle, s.left, s.right]));
  const mutes = reachableMutes(d);
  if (mutes.length) c.mu = flat(mutes.map((m) => [m.x, m.y, m.w, m.h, m.take]));
  const reverse = reachableReverse(d);
  if (reverse.length) c.rv = reverse;
  const speed = Object.entries(reachableSpeed(d));
  if (speed.length) c.sp = speed.flatMap(([k, s]) => [Number(k), s]);
  if (d.solution) c.so = encodeTakes(d.solution);
  return c;
}

function fromCompact(c) {
  if (!c || typeof c !== 'object' || c.v !== 1) return null;
  const xywh = ([x, y, w, h]) => ({ x, y, w, h });
  const t = list(c.t, TYPE_ORDER.length);
  return sanitizeDraft({
    name: c.n,
    takes: c.k,
    tray: Object.fromEntries(TYPE_ORDER.map((type, i) => [type, t[i]])),
    par: c.p,
    spout: Array.isArray(c.s) ? { x: c.s[0], y: c.s[1] } : null,
    goal: Array.isArray(c.g) ? xywh(c.g) : null,
    walls: chunk(c.w, 4),
    plates: chunk(c.pl, 4).map((p, i) => ({ ...xywh(p), toggle: list(c.pt, LIMITS.plates).includes(i) })),
    gates: chunk(c.ga, 5).map((g, i) => ({ wall: g.slice(0, 4), plate: g[4], delay: list(c.gd, LIMITS.gates)[i] })),
    glass: chunk(c.gl, 5).map((g) => ({ wall: g.slice(0, 4), need: g[4] })),
    portals: chunk(c.po, 4).map((p) => ({ a: p.slice(0, 2), b: p.slice(2) })),
    star: Array.isArray(c.st) ? { x: c.st[0], y: c.st[1] } : null,
    noBuild: chunk(c.nb, 4).map(xywh),
    scaffold: chunk(c.sc, 4),
    fans: chunk(c.fa, 7).map(([x, y, w, h, ax, ay, plate]) => ({ x, y, w, h, push: [ax, ay], plate })),
    belts: chunk(c.be, 5).map((b) => ({ wall: b.slice(0, 4), speed: b[4] })),
    seesaws: chunk(c.ss, 5).map(([x, y, angle, left, right]) => ({ x, y, angle, left, right })),
    mutes: chunk(c.mu, 5).map(([x, y, w, h, take]) => ({ x, y, w, h, take })),
    reverse: c.rv,
    speed: Object.fromEntries(chunk(c.sp, 2)),
    solution: typeof c.so === 'string' ? decodeTakes(c.so.slice(0, 2000)) : null,
  });
}

function toBase64Url(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function encodeBoard(draft) {
  return toBase64Url(new TextEncoder().encode(JSON.stringify(toCompact(draft))));
}

/** The draft in a #custom/ link payload, or null for anything malformed. Never throws. */
export function decodeBoard(code) {
  try {
    if (typeof code !== 'string' || !code || code.length > LIMITS.link || /[^A-Za-z0-9_-]/.test(code)) return null;
    const bin = atob(code.replace(/-/g, '+').replace(/_/g, '/'));
    const json = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
    const d = fromCompact(JSON.parse(json));
    if (d) {
      const lv = toLevel(d);
      d.seesaws = d.seesaws.reduce((kept, p) => (seesawProblem(lv, p, kept) ? kept : [...kept, p]), []);
    }
    return d;
  } catch {
    return null;
  }
}
