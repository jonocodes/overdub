// Struck parts ring: a plank, seesaw or trampoline a marble hits shivers like a plucked string,
// tinted in the striking take's colour. Cosmetic only, so it never touches the sim.
import { calm } from './fx.js';
import { R, PLANK_H } from './sim.js';
import { theme } from './themes/index.js';

const LIFE = 1.2;
const POINTS = 20;
const strikes = new Map();
let total = 0;

const clock = () => performance.now() / 1000;

/** Where along `seg` (0..1) the point is nearest, and how far from it. */
function nearest(x, y, s) {
  const dx = s.bx - s.ax;
  const dy = s.by - s.ay;
  const L2 = dx * dx + dy * dy || 1;
  const f = Math.max(0, Math.min(1, ((x - s.ax) * dx + (y - s.ay) * dy) / L2));
  return { f, d: Math.hypot(x - s.ax - f * dx, y - s.ay - f * dy) };
}

/** The candidate (`{ key, seg, pivot? }`) a marble at x, y is touching, or null. */
export function struck(x, y, candidates) {
  let best = null;
  let bestD = R + PLANK_H + 3;
  for (const c of candidates) {
    const { d } = nearest(x, y, c.seg);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

/** The length of string that rings when `cand` is struck at x, y: a seesaw's arm, or the whole part. */
export function stringLength({ seg, pivot }, x, y) {
  const L = Math.hypot(seg.bx - seg.ax, seg.by - seg.ay);
  if (pivot == null) return L;
  return nearest(x, y, seg).f < pivot ? L * pivot : L * (1 - pivot);
}

/** Plucks `cand` where the marble at x, y hit it with speed v. */
export function strike(cand, x, y, v, color) {
  const { seg, pivot = null, key } = cand;
  const { f } = nearest(x, y, seg);
  const side = (x - seg.ax) * -(seg.by - seg.ay) + (y - seg.ay) * (seg.bx - seg.ax) > 0 ? -1 : 1;
  const len = stringLength(cand, x, y);
  const amp = Math.min(8, 2 + v / 80) * Math.max(0.7, Math.min(1.4, len / 90));
  const now = clock();
  for (const [k, l] of strikes) if (now - l[l.length - 1].born > LIFE) strikes.delete(k);
  let list = strikes.get(key);
  if (!list) strikes.set(key, (list = []));
  list.push({ born: now, f, pivot, amp: amp * side, color, hz: Math.max(4.5, Math.min(10, (7.5 * 90) / len)) });
  if (list.length > 4) list.shift();
  total++;
}

function live(key, now) {
  const list = strikes.get(key);
  if (!list) return null;
  while (list.length && now - list[0].born > LIFE) list.shift();
  if (!list.length) {
    strikes.delete(key);
    return null;
  }
  return list;
}

/**
 * Where f sits on the string one strike set ringing: `u` along its span (pinned at the ends and at
 * a seesaw's pivot), `p` where along that span the pluck landed, and `k`, the far arm's sympathetic share.
 */
function span(s, f) {
  const q = s.pivot;
  if (q == null) return { u: f, p: clampPluck(s.f), k: 1 };
  const [lo, hi] = f < q ? [0, q] : [q, 1];
  return { u: (f - lo) / (hi - lo), p: clampPluck(s.f < q ? s.f / q : (s.f - q) / (1 - q)), k: s.f < q === f < q ? 1 : -0.35 };
}

const clampPluck = (p) => Math.max(0.05, Math.min(0.95, p));

/** One strike's displacement at f, as its first two standing-wave modes. */
function shape(s, f, age) {
  const { u, p, k } = span(s, f);
  const w = 2 * Math.PI * s.hz * age;
  const m1 = Math.max(0.45, Math.sin(Math.PI * p)) * Math.sin(Math.PI * u) * Math.cos(w);
  const m2 = 0.45 * Math.sin(2 * Math.PI * p) * Math.sin(2 * Math.PI * u) * Math.cos(2.3 * w) * Math.exp(-age / 0.12);
  return s.amp * k * Math.exp(-age / 0.35) * (m1 + m2);
}

/** How far one strike can swing at f, for the blur a vibrating string leaves. */
function reach(s, f, age) {
  const { u, p, k } = span(s, f);
  return Math.abs(s.amp * k) * Math.exp(-age / 0.35) * Math.max(0.45, Math.sin(Math.PI * p)) * Math.sin(Math.PI * u);
}

/** The part's sideways displacement in px at f (0..1 along it), or null while it is still. */
export function bendFor(key) {
  if (calm.matches) return null;
  const now = clock();
  const list = live(key, now);
  if (!list) return null;
  return (f) => {
    let d = 0;
    for (const s of list) d += shape(s, f, now - s.born);
    return d;
  };
}

function trace(c, seg, bend, f0, f1, ox, oy) {
  const dx = seg.bx - seg.ax;
  const dy = seg.by - seg.ay;
  const L = Math.hypot(dx, dy) || 1;
  const nx = -dy / L;
  const ny = dx / L;
  const n = Math.max(2, Math.ceil(POINTS * (f1 - f0)));
  c.beginPath();
  for (let i = 0; i <= n; i++) {
    const f = f0 + ((f1 - f0) * i) / n;
    const d = bend(f);
    const x = seg.ax + dx * f + nx * d + ox;
    const y = seg.ay + dy * f + ny * d + oy;
    i ? c.lineTo(x, y) : c.moveTo(x, y);
  }
}

/** Strokes the stretch f0..f1 of the bent part, shifted by ox, oy. */
export function strokeBent(c, seg, bend, { f0 = 0, f1 = 1, ox = 0, oy = 0, width, color }) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = 'round';
  trace(c, seg, bend, f0, f1, ox, oy);
  c.stroke();
}

function tint(c, seg, width, key, bend, draw) {
  const now = clock();
  const list = live(key, now);
  if (!list) return;
  const path = bend || (() => 0);
  c.save();
  for (const s of list) {
    const k = Math.exp(-(now - s.born) / (calm.matches ? 0.5 : 0.32));
    if (k > 0.03) draw(s, k, path);
  }
  c.restore();
}

/** A glow behind the part for each strike still ringing, in the colour of the take that struck it. */
export function tintUnder(c, seg, width, key, bend) {
  tint(c, seg, width, key, bend, (s, k, path) => {
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = k * 0.22;
    strokeBent(c, seg, path, { width: width + 7, color: s.color });
  });
}

/** Over the part: the struck string lit along its length, and the blur of its swing. */
export function tintOver(c, seg, width, key, bend) {
  const dx = seg.bx - seg.ax;
  const dy = seg.by - seg.ay;
  const L = Math.hypot(dx, dy) || 1;
  const nx = -dy / L;
  const ny = dx / L;
  const now = clock();
  tint(c, seg, width, key, bend, (s, k, path) => {
    c.globalAlpha = k * 0.7;
    strokeBent(c, seg, path, { width: width * 0.3, color: s.color });
    c.globalCompositeOperation = 'lighter';
    if (k > 0.8) {
      c.globalAlpha = (k - 0.8) * 2.5;
      strokeBent(c, seg, path, { width: 1.2, color: theme.colors.flash });
    }
    if (calm.matches) return;
    const age = now - s.born;
    c.lineWidth = 1;
    c.strokeStyle = s.color;
    c.globalAlpha = k * 0.7;
    for (const sign of [1, -1]) {
      c.beginPath();
      for (let i = 0; i <= POINTS; i++) {
        const f = i / POINTS;
        const r = (reach(s, f, age) + width / 2 + 0.5) * sign;
        c.lineTo(seg.ax + dx * f + nx * r, seg.ay + dy * f + ny * r);
      }
      c.stroke();
    }
  });
}

export function clearRings() {
  strikes.clear();
}

export function ringState() {
  return { ringing: strikes.size, total, colors: [...new Set([...strikes.values()].flat().map((s) => s.color))] };
}
