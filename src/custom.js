// Player-made boards: the editor's draft format, its level conversion, and the
// #custom/ share-link codec. No DOM, so the tests import it too.
import { PART_TYPES, W, H, R, runAll, validPlacement } from './sim.js';

export const LIMITS = { walls: 60, plates: 6, gates: 6, glass: 6, portals: 2, noBuild: 6, name: 40, tray: 5, takes: 3, par: 30, need: 4, link: 6000 };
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
    solution: null,
  };
}

// ---------- sanitizing untrusted input ----------

const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : null);
const list = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
const snap = (v) => Math.round(v / GRID) * GRID;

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
    .map((p) => ({ type: p.type, x: snap(p.x), y: snap(p.y), angle: (((Math.round(p.angle / 15) * 15) % 360) + 360) % 360 }));
}

/** A clean, bounded draft from anything (storage, a link), or null if it isn't a board at all. */
export function sanitizeDraft(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const d = starterDraft();
  const takes = num(v.takes, 1, LIMITS.takes);
  const tray = {};
  if (v.tray && typeof v.tray === 'object') {
    for (const type of TYPE_ORDER) {
      const n = Object.hasOwn(v.tray, type) ? num(v.tray[type], 0, LIMITS.tray) : 0;
      if (n) tray[type] = n;
    }
  }
  const plates = list(v.plates, LIMITS.plates).map(rect).filter(Boolean);
  const out = {
    name: cleanName(v.name),
    takes: takes ?? d.takes,
    tray,
    par: v.par == null ? null : num(v.par, 0, LIMITS.par),
    spout: point(v.spout) ?? d.spout,
    goal: rect(v.goal) ?? d.goal,
    walls: list(v.walls, LIMITS.walls).map(seg).filter(Boolean),
    plates,
    gates: list(v.gates, LIMITS.gates)
      .map((g) => g && { wall: seg(g.wall), plate: num(g.plate, -1, plates.length - 1) ?? -1 })
      .filter((g) => g && g.wall),
    glass: list(v.glass, LIMITS.glass)
      .map((g) => g && { wall: seg(g.wall), need: num(g.need, 2, LIMITS.need) ?? 2 })
      .filter((g) => g && g.wall),
    portals: list(v.portals, LIMITS.portals)
      .map((p) => p && { a: ring(p.a), b: ring(p.b) })
      .filter((p) => p && p.a && p.b),
    star: point(v.star),
    noBuild: list(v.noBuild, LIMITS.noBuild).map(rect).filter(Boolean),
    solution: null,
  };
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

export function toLevel(d, { hint = '' } = {}) {
  const ids = d.plates.map((_, i) => plateId(i));
  return {
    id: 'custom',
    name: cleanName(d.name) || 'Untitled board',
    hint,
    takes: d.takes,
    spout: { ...d.spout },
    walls: d.walls.map((w) => [...w]),
    plates: d.plates.map((p, i) => ({ id: ids[i], ...p })),
    gates: d.gates.map((g) => ({ wall: [...g.wall], opensWhen: g.plate >= 0 && g.plate < ids.length ? [ids[g.plate]] : ids })),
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
  if (d.gates.length) c.ga = flat(d.gates.map((g) => [...g.wall, g.plate]));
  if (d.glass.length) c.gl = flat(d.glass.map((g) => [...g.wall, g.need]));
  if (d.portals.length) c.po = flat(d.portals.map((p) => [...p.a, ...p.b]));
  if (d.star) c.st = [d.star.x, d.star.y];
  if (d.noBuild.length) c.nb = flat(d.noBuild.map((z) => [z.x, z.y, z.w, z.h]));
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
    plates: chunk(c.pl, 4).map(xywh),
    gates: chunk(c.ga, 5).map((g) => ({ wall: g.slice(0, 4), plate: g[4] })),
    glass: chunk(c.gl, 5).map((g) => ({ wall: g.slice(0, 4), need: g[4] })),
    portals: chunk(c.po, 4).map((p) => ({ a: p.slice(0, 2), b: p.slice(2) })),
    star: Array.isArray(c.st) ? { x: c.st[0], y: c.st[1] } : null,
    noBuild: chunk(c.nb, 4).map(xywh),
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
    return fromCompact(JSON.parse(json));
  } catch {
    return null;
  }
}
