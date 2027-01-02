// "Chalkboard": a physics lecture in coloured chalk on dusty slate. Every stroke wobbles by a seed taken from the
// piece's geometry (or a part's id), so nothing flickers. Chalk is costly to draw, so static strokes are cached:
// the slate and walls per board through atmosphere.js's layer(), and every other piece as a grained sprite.
import { PART_TYPES, R, W, H, PLANK_H, WALL_H, JUMP, PORTAL_R, STAR_R, partSegment, seesawArms, jumped } from '../sim.js';
import { calm } from '../fx.js';
import { strokeBent } from '../ring.js';
import { layer } from '../atmosphere.js';
import { strung, ringArc, ringSpan, speedText, latchAt, grow } from './space.js';
import { theme } from './index.js';
import sound from './chalk-sound.js';

const colors = {
  page: '#1f322b',
  takes: ['#8ed5f8', '#f39cbc', '#f6cf42', '#bdea9e'],
  live: '#f3f1e7',
  liveLight: '#f3f1e7',
  lastRun: '#d4dccf',
  flash: '#ffffff',
  shadow: 'rgba(8,16,12,0.35)',
  shine: '#ffffff',
  invalid: '#ff5a36',
  select: '#ffffff',
  wall: ['#ffffff', '#f3f1e7', '#a9ad9f'],
  seesawStand: ['#d9d3c0', '#8f958a'],
  seesawBase: '#a9ad9f',
  pin: '#1f322b',
  badge: '#1f322b',
  thumbBg: '#2a433a',
  vignette: '#0b1511',
  mote: '#f3f1e7',
  labelHalo: '#1f322bcc',
  goal: '#a8e6c1',
  goalSparks: '#e8f7ec',
  plate: '#f6d36d',
  gate: '#f3b27a',
  delayTrack: '#1f322b',
  delayPulse: '#f6d36d',
  delayHead: '#fff6d6',
  glass: '#bfe9f5',
  glassShine: '#ffffff',
  fan: '#dcefe6',
  belt: '#d9d3c0',
  beltTrack: '#1f322b',
  boardSeesaw: '#f3f1e7',
  portals: ['#c9a8f5', '#8ee6d0'],
  portalSpark: '#efe4ff',
  star: '#f6d36d',
  starShine: '#fff6d6',
  mutePad: '#1f322b',
  noBuild: '#f59a7c',
  noBuildLabel: '#f7b8a2',
  spout: '#f3f1e7',
  spoutThumb: '#f3f1e7',
  scaffoldDash: '#f3f1e7',
  bounce: '#f3f1e7',
  marbleShadow: 'rgba(0,0,0,0)',
  marbleCore: '#f3f1e7',
  marbleRim: '#cfd3c6',
  marbleGlint: '#ffffff',
  comet: '#f3f1e7',
  looper: '#f3f1e7',
  encoreBar: '#15221d',
  encoreText: '#f3f1e7',
};

const HAND = '"Chalkduster", "Chalkboard SE", "Segoe Print", "Bradley Hand", "TeX Gyre Chorus", "URW Chancery L", "Apple Chancery", "Palatino Linotype", Palatino, Georgia, "DejaVu Serif", serif';
const BLOCK = '"Chalkduster", "Chalkboard SE", "TeX Gyre Adventor", "Avenir Next", Futura, "Century Gothic", "DejaVu Sans", sans-serif';
const WHITE = '#f3f1e7';
const SLATE = '#1d2f28';
const GREY = '#9a9f98';
const TAU = Math.PI * 2;
const now = () => (calm.matches ? 0 : performance.now() / 1000);

// ---------- seeded wobble ----------

function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedOf(...vals) {
  let h = 2166136261;
  for (const v of vals) {
    const s = typeof v === 'number' ? String(Math.round(v * 10)) : String(v);
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    h = Math.imul(h ^ 44, 16777619);
  }
  return h >>> 0;
}

/** Resamples a polyline into a hand-drawn wobble: the same points every time for the same seed. */
function wobble(pts, seed, amp = 1.2, step = 7, over = 0) {
  const r = rng(seed);
  const ph1 = r() * TAU;
  const ph2 = r() * TAU;
  const f1 = 0.018 + r() * 0.02;
  const f2 = 0.07 + r() * 0.05;
  const p = pts.slice();
  if (over && p.length >= 2) {
    const n = p.length - 1;
    const ext = ([ax, ay], [bx, by], k) => {
      const L = Math.hypot(bx - ax, by - ay) || 1;
      return [bx + ((bx - ax) / L) * k, by + ((by - ay) / L) * k];
    };
    p[0] = ext(p[1], p[0], over * r());
    p[n] = ext(p[n - 1], p[n], over * r());
  }
  const out = [];
  let dist = 0;
  for (let i = 0; i < p.length - 1; i++) {
    const [ax, ay] = p[i];
    const [bx, by] = p[i + 1];
    const L = Math.hypot(bx - ax, by - ay);
    const nx = -(by - ay) / (L || 1);
    const ny = (bx - ax) / (L || 1);
    const k = Math.max(1, Math.ceil(L / step));
    for (let j = i === 0 ? 0 : 1; j <= k; j++) {
      const f = j / k;
      const d = dist + L * f;
      const off = amp * (0.65 * Math.sin(d * f1 + ph1) + 0.35 * Math.sin(d * f2 + ph2));
      out.push([ax + (bx - ax) * f + nx * off, ay + (by - ay) * f + ny * off]);
    }
    dist += L;
  }
  return out;
}

function trace(c, pts) {
  c.beginPath();
  c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
}

/** A chalk stroke: a faint dust line under a few thin strands, each with its own pressure and wobble. */
function stroke(c, pts, { color = WHITE, width = 3, seed = 1, n = 3, alpha = 0.92, amp = 1, over = 2, dust = 0.07 } = {}) {
  const r = rng(seed);
  c.save();
  c.strokeStyle = color;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  if (dust) {
    c.globalAlpha = dust;
    c.lineWidth = width * 1.6 + 2;
    trace(c, pts);
    c.stroke();
  }
  const [ax, ay] = pts[0];
  const [bx, by] = pts[pts.length - 1];
  const L = Math.hypot(bx - ax, by - ay) || 1;
  for (let s = 0; s < n; s++) {
    const w = wobble(pts, seed + s * 131, amp, 7, over);
    const spread = (r() - 0.5) * width * 0.55;
    const nx = (-(by - ay) / L) * spread;
    const ny = ((bx - ax) / L) * spread;
    c.globalAlpha = alpha * (0.55 + r() * 0.45);
    c.lineWidth = Math.max(0.8, (width / n) * (1.2 + r() * 0.8));
    c.beginPath();
    c.moveTo(w[0][0] + nx, w[0][1] + ny);
    for (let i = 1; i < w.length; i++) c.lineTo(w[i][0] + nx, w[i][1] + ny);
    c.stroke();
  }
  c.restore();
}

const line = (c, ax, ay, bx, by, o = {}) => stroke(c, [[ax, ay], [bx, by]], { seed: seedOf(ax, ay, bx, by), ...o });

function circlePts(x, y, r, a0 = 0, a1 = TAU, step = 0.18) {
  const pts = [];
  const n = Math.max(3, Math.ceil(Math.abs(a1 - a0) / step));
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
  }
  return pts;
}

/** A quick chalk loop that starts and ends a little past itself. */
function circle(c, x, y, r, o = {}) {
  const seed = o.seed ?? seedOf(x, y, r);
  const a0 = rng(seed)() * TAU;
  stroke(c, circlePts(x, y, r, a0, a0 + TAU + 0.35), { amp: 0.6, over: 0, seed, ...o });
}

function dashedCircle(c, x, y, r, { dashes = 9, fill = 0.55, ...o } = {}) {
  const seed = o.seed ?? seedOf(x, y, r);
  const a0 = rng(seed)() * TAU;
  for (let i = 0; i < dashes; i++) {
    const a = a0 + (i / dashes) * TAU;
    stroke(c, circlePts(x, y, r, a, a + (TAU / dashes) * fill, 0.12), { amp: 0.3, over: 0, n: 2, dust: 0, ...o, seed: seed + i });
  }
}

/** Parallel chalk hatching inside the path `clip` builds, over the box [x, y, w, h]. */
function hatch(c, clip, [x, y, w, h], { angle = -0.8, gap = 4, color = WHITE, width = 1.2, alpha = 0.6, seed = 7 } = {}) {
  c.save();
  c.beginPath();
  clip(c);
  c.clip();
  const r = rng(seed);
  const cx = x + w / 2;
  const cy = y + h / 2;
  const Rr = Math.hypot(w, h) / 2 + 4;
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  c.strokeStyle = color;
  c.lineCap = 'round';
  for (let d = -Rr; d <= Rr; d += gap) {
    const j = (r() - 0.5) * gap * 0.5;
    c.globalAlpha = alpha * (0.5 + r() * 0.5);
    c.lineWidth = width * (0.7 + r() * 0.6);
    c.beginPath();
    c.moveTo(cx - ux * Rr - uy * (d + j), cy - uy * Rr + ux * (d + j));
    c.lineTo(cx + ux * Rr - uy * (d + j + 1), cy + uy * Rr + ux * (d + j + 1));
    c.stroke();
  }
  c.restore();
}

function arrowHead(c, x, y, ang, size = 7, o = {}) {
  const a1 = ang + Math.PI - 0.5;
  const a2 = ang + Math.PI + 0.5;
  stroke(c, [[x + Math.cos(a1) * size, y + Math.sin(a1) * size], [x, y], [x + Math.cos(a2) * size, y + Math.sin(a2) * size]], { amp: 0.3, over: 0, n: 2, seed: seedOf(x, y), ...o });
}

function bezier(ax, ay, qx, qy, bx, by, n = 14) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push([(1 - t) * (1 - t) * ax + 2 * (1 - t) * t * qx + t * t * bx, (1 - t) * (1 - t) * ay + 2 * (1 - t) * t * qy + t * t * by]);
  }
  return pts;
}

/** A curved annotation arrow from a to b, bowing sideways by `bend`. */
function curvedArrow(c, ax, ay, bx, by, bend = 20, o = {}) {
  const L = Math.hypot(bx - ax, by - ay) || 1;
  const qx = (ax + bx) / 2 + (-(by - ay) / L) * bend;
  const qy = (ay + by) / 2 + ((bx - ax) / L) * bend;
  stroke(c, bezier(ax, ay, qx, qy, bx, by), { width: 1.6, n: 2, amp: 0.5, over: 0, ...o });
  arrowHead(c, bx, by, Math.atan2(by - qy, bx - qx), 7, o);
}

function write(c, text, x, y, { size = 16, color = WHITE, font = HAND, align = 'left', alpha = 0.95, rot = 0, weight = '', italic = true } = {}) {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.font = `${italic && font === HAND ? 'italic ' : ''}${weight} ${size}px ${font}`;
  c.textAlign = align;
  c.textBaseline = 'alphabetic';
  c.fillStyle = color;
  c.globalAlpha = alpha * 0.3;
  c.fillText(text, 0.7, 0.5);
  c.globalAlpha = alpha;
  c.fillText(text, 0, 0);
  c.restore();
}

// ---------- grain, sprites and cached layers ----------

const tiles = {};
/** Speckled holes to knock out of chalk, so strokes read as powder on a rough board. */
function grainTile(density) {
  if (!tiles[density]) {
    const S = 192;
    const cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const g = cv.getContext('2d');
    const img = g.createImageData(S, S);
    const r = rng(9);
    for (let i = 0; i < S * S; i++) {
      const v = r() + Math.sin((i % S) * 0.9 + Math.floor(i / S) * 0.13) * 0.08;
      img.data[i * 4 + 3] = v < density ? 120 + r() * 135 : v < density + 0.18 ? 60 : 0;
    }
    g.putImageData(img, 0, 0);
    tiles[density] = cv;
  }
  return tiles[density];
}

function grain(g, w, h, density = 0.32) {
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = g.createPattern(grainTile(density), 'repeat');
  g.fillRect(0, 0, w, h);
  g.restore();
}

const bucket = (c) => {
  const m = c.getTransform();
  const s = Math.hypot(m.a, m.b);
  return s <= 1.05 ? 1 : s <= 2.05 ? 2 : 3;
};

const sprites = new Map();
function sprite(key, w, h, k, paint, density = 0.32) {
  const id = `${key}|${k}`;
  let cv = sprites.get(id);
  if (!cv) {
    if (sprites.size > 900) sprites.clear();
    cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.ceil(w * k));
    cv.height = Math.max(1, Math.ceil(h * k));
    const g = cv.getContext('2d');
    g.scale(k, k);
    paint(g);
    if (density) grain(g, cv.width, cv.height, density);
    sprites.set(id, cv);
  }
  return cv;
}

/** A sprite covering the board rect x, y, w, h, painted in board coordinates. */
function at(c, key, x, y, w, h, paint, density) {
  x = Math.floor(x);
  y = Math.floor(y);
  w = Math.ceil(w);
  h = Math.ceil(h);
  const img = sprite(`${key}|${x}|${y}|${w}|${h}`, w, h, bucket(c), (g) => {
    g.translate(-x, -y);
    paint(g);
  }, density);
  c.drawImage(img, x, y, w, h);
}

/** A sprite painted round the origin, drawn at x, y turned by `angle`. */
function local(c, key, w, h, x, y, angle, paint, { sy = 1, alpha = 1, density } = {}) {
  const img = sprite(key, w, h, bucket(c), (g) => {
    g.translate(w / 2, h / 2);
    paint(g);
  }, density);
  c.save();
  c.translate(x, y);
  if (angle) c.rotate(angle);
  if (sy !== 1) c.scale(1, sy);
  if (alpha !== 1) c.globalAlpha *= alpha;
  c.drawImage(img, -w / 2, -h / 2, w, h);
  c.restore();
}

let scratch = null;
/** Paints chalk onto a clear sheet, grains it, then lays it over `g`, so the grain never eats what's underneath. */
function chalkSheet(g, s, paint, density = 0.32) {
  const k = Math.min(2, s);
  scratch ??= document.createElement('canvas');
  const cw = Math.ceil(W * k);
  const ch = Math.ceil(H * k);
  if (scratch.width !== cw || scratch.height !== ch) {
    scratch.width = cw;
    scratch.height = ch;
  }
  const x = scratch.getContext('2d');
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.clearRect(0, 0, cw, ch);
  x.setTransform(k, 0, 0, k, 0, 0);
  paint(x);
  grain(x, cw, ch, density);
  g.drawImage(scratch, 0, 0, W, H);
}

const textMeasure = document.createElement('canvas').getContext('2d');

/** Handwriting as a grained sprite; `x` is where `align` anchors it and `y` its baseline. Returns its width. */
function text(c, str, x, y, { size = 14, color = WHITE, align = 'left', weight = '', alpha = 1 } = {}) {
  const tw = textWidth(str, size, weight);
  const pad = Math.ceil(size * 0.4);
  const w = Math.ceil(tw + pad * 2);
  const h = Math.ceil(size * 1.6);
  const base = Math.ceil(size * 1.1);
  const img = sprite(`t|${str}|${size}|${weight}|${color}`, w, h, bucket(c), (g) => write(g, str, pad, base, { color, size, weight }), 0.22);
  const left = align === 'center' ? x - tw / 2 : align === 'right' ? x - tw : x;
  c.save();
  c.globalAlpha *= alpha;
  c.drawImage(img, left - pad, y - base, w, h);
  c.restore();
  return tw;
}

const textWidth = (str, size = 14, weight = '') => {
  textMeasure.font = `italic ${weight} ${size}px ${HAND}`;
  return textMeasure.measureText(str).width;
};

// ---------- the slate ----------

const slates = {};
/** Dusty slate: mottled green-black with faint erased swirls, shared by every board. */
function slate(k) {
  if (slates[k]) return slates[k];
  const w = W * k;
  const h = H * k;
  const s = document.createElement('canvas');
  s.width = w;
  s.height = h;
  const c = s.getContext('2d');
  const r = rng(11);
  const base = c.createLinearGradient(0, 0, w * 0.3, h);
  base.addColorStop(0, '#2f4a40');
  base.addColorStop(0.5, '#2a433a');
  base.addColorStop(1, '#253c34');
  c.fillStyle = base;
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 38; i++) {
    const x = r() * w;
    const y = r() * h;
    const rad = (0.08 + r() * 0.25) * Math.max(w, h);
    const g = c.createRadialGradient(x, y, 0, x, y, rad);
    const light = r() < 0.55;
    g.addColorStop(0, light ? `rgba(210,230,215,${0.015 + r() * 0.03})` : `rgba(8,20,16,${0.04 + r() * 0.06})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
  const img = c.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * 14;
    const fleck = r() < 0.004 ? 40 : 0;
    d[i] += n + fleck;
    d[i + 1] += n + fleck;
    d[i + 2] += n + fleck;
  }
  c.putImageData(img, 0, 0);
  slates[k] = s;
  return s;
}

/** The distance from (x, y) to the segment a-b. */
function segDist(x, y, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const L2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}

/** The board's pieces as rects and segments, for finding empty slate to write on. */
function obstacles(lv) {
  const rects = [lv.goal, ...(lv.plates || []), ...(lv.fans || []), ...(lv.mutes || []), ...(lv.noBuild || [])].map((r) => [r.x, r.y, r.w, r.h]);
  rects.push([lv.spout.x - 20, lv.spout.y - 20, 40, 40]);
  if (lv.star) rects.push([lv.star.x - 16, lv.star.y - 16, 32, 32]);
  for (const p of lv.portals || []) for (const [x, y] of [p.a, p.b]) rects.push([x - 22, y - 22, 44, 44]);
  for (const p of lv.seesaws || []) rects.push([p.x - (p.left ?? 60) - 10, p.y - 40, (p.left ?? 60) + (p.right ?? 60) + 20, 80]);
  const segs = [...lv.walls, ...(lv.scaffold || []), ...(lv.gates || []).map((g) => g.wall), ...(lv.tallies || []).map((t) => t.wall), ...(lv.belts || []).map((b) => b.wall)];
  return { rects, segs };
}

/** How clear the box x, y, w, h (y is the top) is of the board's pieces: the smallest gap in px, capped at 60. */
function clearance({ rects, segs }, x, y, w, h) {
  if (x < 8 || y < 8 || x + w > W - 8 || y + h > H - 8) return -1;
  let best = 60;
  const pts = [];
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 2; j++) pts.push([x + (w * i) / 4, y + (h * j) / 2]);
  for (const [px, py] of pts) {
    for (const s of segs) best = Math.min(best, segDist(px, py, ...s));
    for (const [rx, ry, rw, rh] of rects) best = Math.min(best, Math.hypot(Math.max(rx - px, 0, px - rx - rw), Math.max(ry - py, 0, py - ry - rh)));
  }
  return best;
}

const FORMULAS = ['v² = 2gh', 'F = ma', 'Δt = 1/120 s', 'p = mv', 'E = ½mv²', 'a = g sin θ', 'T = 2π√(l/g)', 'x = ½gt²'];

/** Faint half-erased lecture notes, written wherever the slate is empty. */
function doodles(g, lv, obs) {
  const r = rng(seedOf(lv.name || '', lv.walls.length, lv.goal.x, lv.goal.y));
  const picks = [...FORMULAS].sort(() => r() - 0.5).slice(0, 3);
  const used = [];
  for (const f of picks) {
    const size = 17 + Math.round(r() * 5);
    const w = textWidth(f, size);
    let best = null;
    for (let tries = 0; tries < 40; tries++) {
      const x = 20 + r() * (W - w - 40);
      const y = 30 + r() * (H - 60);
      const gap = clearance(obs, x, y - size, w, size + 6);
      if (gap < 26 || used.some(([ux, uy]) => Math.abs(ux - x) < 160 && Math.abs(uy - y) < 60)) continue;
      if (!best || gap > best[2]) best = [x, y, gap];
    }
    if (!best) continue;
    used.push(best);
    write(g, f, best[0], best[1], { size, alpha: 0.13 + r() * 0.05, rot: (r() - 0.5) * 0.08 });
  }
}

/** Where the goal's "goal" note and its arrow go: the emptiest side of the box. */
function goalNote(lv, obs) {
  const g = lv.goal;
  const w = textWidth('goal', 19, '700');
  const cands = [];
  const midY = g.y + g.h / 2;
  for (const dy of [0, -30, 30]) {
    cands.push({ x: g.x - 44 - w, y: midY + dy + 6, tx: g.x - 4, ty: midY + dy * 0.3, side: 'left' });
    cands.push({ x: g.x + g.w + 44, y: midY + dy + 6, tx: g.x + g.w + 4, ty: midY + dy * 0.3, side: 'right' });
  }
  for (const dx of [0, -50, 50]) {
    cands.push({ x: g.x + g.w / 2 + dx - w / 2, y: g.y - 40, tx: g.x + g.w / 2 + dx * 0.3, ty: g.y - 5, side: 'top' });
    cands.push({ x: g.x + g.w / 2 + dx - w / 2, y: g.y + g.h + 52, tx: g.x + g.w / 2 + dx * 0.3, ty: g.y + g.h + 5, side: 'bottom' });
  }
  let best = null;
  for (const cnd of cands) {
    const gap = clearance(obs, cnd.x, cnd.y - 18, w, 24);
    if (gap > (best?.gap ?? 6)) best = { ...cnd, w, gap };
  }
  return best;
}

/** The slate, a vignette, faint eraser marks and lecture notes, and the goal's note: one cached layer per board. */
function backdrop(c, lv, thumb) {
  const obs = obstacles(lv);
  layer(c, 'ch-backdrop', `chalk|${JSON.stringify([lv.name, lv.spout, lv.goal, lv.walls, obs, thumb])}`, (g, s) => {
    g.drawImage(slate(s > 1.05 ? 2 : 1), 0, 0, W, H);
    const r = rng(seedOf(lv.walls.length, lv.goal.x, lv.spout.x));
    g.save();
    g.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const x = r() * W;
      const y = r() * H;
      const rad = 60 + r() * 150;
      const a0 = r() * TAU;
      g.strokeStyle = `rgba(225,235,225,${0.01 + r() * 0.015})`;
      g.lineWidth = 28 + r() * 40;
      g.beginPath();
      for (let j = 0; j < 3; j++) g.arc(x + j * 9, y + j * 5, rad, a0, a0 + 1.2 + r() * 1.4);
      g.stroke();
    }
    g.restore();
    const v = g.createRadialGradient(W / 2, H * 0.45, W * 0.25, W / 2, H / 2, W * 0.75);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,10,6,0.42)');
    g.fillStyle = v;
    g.fillRect(0, 0, W, H);
    if (thumb) return;
    chalkSheet(g, s, (x) => {
      doodles(x, lv, obs);
      const n = goalNote(lv, obs);
      if (!n) return;
      write(x, 'goal', n.x, n.y, { size: 19, weight: '700', alpha: 0.9 });
      const sx = n.side === 'left' ? n.x + n.w + 4 : n.side === 'right' ? n.x - 4 : n.x + n.w / 2;
      const sy = n.side === 'top' ? n.y + 6 : n.side === 'bottom' ? n.y - 20 : n.y - 6;
      curvedArrow(x, sx, sy, n.tx, n.ty, n.side === 'left' || n.side === 'bottom' ? -14 : 14, { seed: 801, alpha: 0.85 });
    });
  });
}

function offsetSeg([ax, ay, bx, by], d) {
  const L = Math.hypot(bx - ax, by - ay) || 1;
  const nx = (-(by - ay) / L) * d;
  const ny = ((bx - ax) / L) * d;
  return [ax + nx, ay + ny, bx + nx, by + ny];
}

/** A wall as a bold double line with ticks across it, like a section drawn on the board. */
function wall(g, w, thumb, color = WHITE, alpha = 1) {
  const seed = seedOf(...w);
  const h = thumb ? WALL_H * 2.5 : WALL_H;
  for (const s of [-h, h]) {
    const [ax, ay, bx, by] = offsetSeg(w, s);
    stroke(g, [[ax, ay], [bx, by]], { color, width: thumb ? 6 : 3.4, n: thumb ? 3 : 4, seed: seed + s, over: 3, alpha: 0.92 * alpha });
  }
  const [ax, ay, bx, by] = w;
  const L = Math.hypot(bx - ax, by - ay);
  if (L < 4) return;
  const ux = (bx - ax) / L;
  const uy = (by - ay) / L;
  const r = rng(seed);
  g.save();
  g.strokeStyle = color;
  g.lineCap = 'round';
  g.globalAlpha = (0.38 + r() * 0.15) * alpha;
  g.lineWidth = thumb ? 2.5 : 1.2;
  g.beginPath();
  const step = thumb ? 12 : 6;
  for (let d = step * 0.7; d < L - 2; d += step) {
    const j = (r() - 0.5) * 1.5;
    const x = ax + ux * (d + j);
    const y = ay + uy * (d + j);
    g.moveTo(x - uy * h - ux * 2, y + ux * h - uy * 2);
    g.lineTo(x + uy * h + ux * 2, y - ux * h + uy * 2);
  }
  g.stroke();
  g.restore();
}

function walls(c, list, thumb) {
  layer(c, 'ch-walls', `chalk|${JSON.stringify([list, thumb])}`, (g, s) => chalkSheet(g, s, (x) => list.forEach((w) => wall(x, w, thumb))));
}

/** A little air between the board and the chalk, so the room reads as dim. */
function atmosphere(c, lv, lights, near) {
  if (near < 0.05) return;
  const g = lv.goal;
  const cx = g.x + g.w / 2;
  const cy = g.y + g.h / 2;
  const rr = Math.max(g.w, g.h) * 0.7 + 30;
  const img = sprite('dust', 64, 64, 1, (x) => {
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(235,245,238,0.5)');
    gr.addColorStop(1, 'rgba(235,245,238,0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, 64, 64);
  }, 0);
  c.save();
  c.globalAlpha = 0.35 * near;
  c.drawImage(img, cx - rr, cy - rr, rr * 2, rr * 2);
  c.restore();
}

// ---------- board pieces ----------

function noBuild(c, z, labels) {
  const col = theme.colors.noBuild;
  at(c, `nb|${col}`, z.x - 4, z.y - 4, z.w + 8, z.h + 8, (g) => {
    hatch(g, (p) => p.rect(z.x, z.y, z.w, z.h), [z.x, z.y, z.w, z.h], { color: col, gap: 11, alpha: 0.32, angle: -0.75, width: 1.6, seed: seedOf(z.x, z.y) });
    const pts = [[z.x, z.y], [z.x + z.w, z.y], [z.x + z.w, z.y + z.h], [z.x, z.y + z.h], [z.x, z.y]];
    for (let i = 0; i < 4; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[i + 1];
      const L = Math.hypot(bx - ax, by - ay);
      for (let d = 0; d < L; d += 14) {
        const e = Math.min(L, d + 8);
        stroke(g, [[ax + ((bx - ax) * d) / L, ay + ((by - ay) * d) / L], [ax + ((bx - ax) * e) / L, ay + ((by - ay) * e) / L]], { color: col, width: 1.8, n: 2, over: 0, dust: 0, alpha: 0.8, seed: seedOf(z.x, i, d) });
      }
    }
  });
  labels.push({ text: 'no parts here', x: z.x + z.w - 6, y: z.y + z.h - 7, color: theme.colors.noBuildLabel, align: 'right', size: 15 });
}

function goal(c, g, { reached, thumb }) {
  const col = theme.colors.goal;
  at(c, `goal|${reached}|${thumb}|${col}`, g.x - 8, g.y - 8, g.w + 16, g.h + 16, (x) => {
    const box = [[g.x, g.y], [g.x + g.w, g.y], [g.x + g.w, g.y + g.h], [g.x, g.y + g.h], [g.x, g.y]];
    hatch(x, (p) => p.rect(g.x + 2, g.y + 2, g.w - 4, g.h - 4), [g.x, g.y, g.w, g.h], { color: col, gap: thumb ? 7 : reached ? 4 : 7, alpha: thumb ? 0.6 : reached ? 0.55 : 0.26, angle: -0.8, width: thumb ? 3 : 1.3, seed: 90 });
    stroke(x, box, { width: thumb ? 5 : 2.4, n: 3, seed: seedOf(g.x, g.y), over: 2, color: reached ? col : WHITE });
    if (thumb) return;
    const cx = g.x + g.w / 2;
    const cy = g.y + g.h / 2;
    const rr = Math.min(15, Math.min(g.w, g.h) * 0.32);
    circle(x, cx, cy, rr, { width: 1.6, n: 2, alpha: 0.85, color: col });
    circle(x, cx, cy, rr * 0.45, { width: 1.6, n: 2, alpha: 0.85, color: col });
    if (reached) stroke(x, [[cx - rr * 0.9, cy], [cx - rr * 0.2, cy + rr * 0.8], [cx + rr * 1.3, cy - rr * 1.1]], { width: 4, n: 4, over: 1, seed: 5, color: WHITE });
  });
}

function portal(c, [x, y], col, end, thumb) {
  const r = PORTAL_R + (thumb ? 4 : 0);
  const spin = (end === 'in' ? 1 : -1) * (thumb ? 0 : now() * 1.6);
  local(c, `portal|${col}|${end}|${thumb}`, r * 2 + 14, r * 2 + 14, x, y, spin, (g) => {
    circle(g, 0, 0, r, { color: col, width: thumb ? 4 : 2.4, n: 3, seed: seedOf(col, end) });
    const pts = [];
    const dir = end === 'in' ? 1 : -1;
    for (let i = 0; i <= 40; i++) {
      const f = i / 40;
      const a = dir * f * TAU * 1.6;
      pts.push([Math.cos(a) * (r - 3) * (1 - f * 0.85), Math.sin(a) * (r - 3) * (1 - f * 0.85)]);
    }
    stroke(g, pts, { color: col, width: thumb ? 3 : 1.8, n: 2, over: 0, amp: 0.4, seed: seedOf(end, col, 2), alpha: 0.85 });
  });
}

function starPts(x, y, r) {
  const pts = [];
  for (let i = 0; i <= 5; i++) {
    const a = -Math.PI / 2 + (i * 4 * Math.PI) / 5;
    pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
  }
  return pts;
}

function star(c, st, { got, thumb }) {
  const col = theme.colors.star;
  const r = STAR_R + (thumb ? 6 : 2);
  if (got) {
    local(c, `star-got|${col}`, r * 2 + 10, r * 2 + 10, st.x, st.y, 0, (g) => dashedCircle(g, 0, 0, r, { color: col, width: 1.2, dashes: 10, fill: 0.4, alpha: 0.45, seed: 3 }));
    return;
  }
  const t = thumb ? 0 : now();
  local(c, `star|${col}|${thumb}`, r * 2 + 20, r * 2 + 20, st.x, st.y, thumb ? 0 : Math.sin(t * 1.5) * 0.08, (g) => {
    hatch(g, (p) => {
      const s = starPts(0, 0, r);
      p.moveTo(...s[0]);
      for (const q of s) p.lineTo(...q);
      p.closePath();
    }, [-r, -r, 2 * r, 2 * r], { color: col, gap: 2.6, alpha: 0.5, seed: 50 });
    stroke(g, starPts(0, 0, r), { color: col, width: thumb ? 4 : 2.4, n: 3, seed: 505, over: 1.5 });
    if (!thumb) for (const a of [-0.55, -2.55, 0.95, 2.2]) line(g, Math.cos(a) * (r + 3), Math.sin(a) * (r + 3), Math.cos(a) * (r + 8), Math.sin(a) * (r + 8), { color: col, width: 1.3, n: 1, alpha: 0.75, dust: 0 });
  });
}

function plate(c, p, { on }, labels) {
  const col = theme.colors.plate;
  at(c, `plate|${on}|${col}`, p.x - 6, p.y - 6, p.w + 12, p.h + 12, (g) => {
    const top = p.y + p.h - (on ? 5 : 9);
    for (let x = p.x; x < p.x + p.w; x += 12) line(g, x, p.y, Math.min(p.x + p.w, x + 6), p.y, { color: col, width: 1.2, n: 1, alpha: 0.35, dust: 0, over: 0 });
    for (const x of [p.x, p.x + p.w]) for (let y = p.y; y < p.y + p.h - 8; y += 12) line(g, x, y, x, Math.min(p.y + p.h - 8, y + 6), { color: col, width: 1.2, n: 1, alpha: 0.35, dust: 0, over: 0 });
    const pad = [[p.x + 3, top], [p.x + p.w - 3, top], [p.x + p.w - 3, p.y + p.h - 1], [p.x + 3, p.y + p.h - 1], [p.x + 3, top]];
    if (on) hatch(g, (q) => q.rect(p.x + 3, top, p.w - 6, p.y + p.h - 1 - top), [p.x, top, p.w, 9], { color: col, gap: 2.4, alpha: 0.9, seed: 61 });
    stroke(g, pad, { color: col, width: 2, n: 2, over: 0.5, seed: seedOf(p.x, p.y) });
    if (!on) for (const f of [0.25, 0.75]) line(g, p.x + p.w * f, top + 4, p.x + p.w * f, p.y + p.h - 1, { color: col, width: 1.2, n: 1, alpha: 0.6, dust: 0, over: 0 });
  });
  labels.push({ circle: p.id, x: p.x + p.w / 2, y: p.y - 13, lit: on });
}

/** A toggle plate's latch in chalk: a slot with the knob scribbled in at the right while the plate is flipped on, circled hollow at the left while it's off. */
function latch(c, p, { on, scale = 1 }, labels) {
  const col = theme.colors.plate;
  const [cx, cy] = latchAt(p);
  c.save();
  grow(c, cx, cy, scale);
  local(c, `latch|${on}|${col}`, 44, 24, cx, cy, 0, (g) => {
    const slot = [[-9, -5], [9, -5], [13, 0], [9, 5], [-9, 5], [-13, 0], [-9, -5]];
    stroke(g, slot, { color: col, width: 1.6, n: 2, over: 0.5, seed: 83 });
    const kx = on ? 7 : -7;
    if (on) {
      hatch(g, (q) => q.arc(kx, 0, 5, 0, TAU), [kx - 6, -6, 12, 12], { color: col, gap: 1.3, width: 1.5, alpha: 1, seed: 84 });
      hatch(g, (q) => q.arc(kx, 0, 5, 0, TAU), [kx - 6, -6, 12, 12], { color: col, gap: 1.6, width: 1.3, alpha: 0.9, angle: 0.8, seed: 87 });
    }
    circle(g, kx, 0, 4.5, { color: col, width: on ? 2.2 : 1.5, n: 2, seed: on ? 85 : 86 });
  });
  c.restore();
  labels.push({ text: '⇄', x: p.x + p.w / 2 + 12, y: p.y - 8, color: col, alpha: on ? 1 : 0.7 });
}

function mute(c, m, { t, at: when, thumb }, labels) {
  const col = theme.colors.takes[m.take % theme.colors.takes.length];
  const done = when >= 0 && t >= when;
  const flash = done ? Math.max(0, 1 - (t - when) / 40) : 0;
  at(c, `mute|${col}|${done}|${thumb}`, m.x - 6, m.y - 6, m.w + 12, m.h + 12, (g) => {
    const box = [[m.x, m.y], [m.x + m.w, m.y], [m.x + m.w, m.y + m.h], [m.x, m.y + m.h], [m.x, m.y]];
    if (done || thumb) stroke(g, box, { color: col, width: thumb ? 5 : 2, n: 2, seed: seedOf(m.x, m.y), over: 1.5 });
    else
      for (let i = 0; i < 4; i++) {
        const [ax, ay] = box[i];
        const [bx, by] = box[i + 1];
        const L = Math.hypot(bx - ax, by - ay);
        for (let d = 0; d < L; d += 12) {
          const e = Math.min(L, d + 7);
          stroke(g, [[ax + ((bx - ax) * d) / L, ay + ((by - ay) * d) / L], [ax + ((bx - ax) * e) / L, ay + ((by - ay) * e) / L]], { color: col, width: 1.6, n: 2, over: 0, dust: 0, alpha: 0.75, seed: seedOf(m.x, i, d) });
        }
      }
    const s = thumb ? Math.min(m.w, m.h) / 44 : Math.min(1.1, Math.min(m.w, m.h) / 42);
    const cx = m.x + m.w / 2;
    const cy = thumb ? m.y + m.h / 2 : m.y + 18 * s;
    const P = (x, y) => [cx + x * s, cy + y * s];
    stroke(g, [P(-14, -4), P(-9, -4), P(-2, -10), P(-2, 10), P(-9, 4), P(-14, 4), P(-14, -4)], { color: col, width: thumb ? 4 : 2, n: 2, over: 0, seed: 71 });
    stroke(g, [P(5, -6), P(15, 6)], { color: col, width: thumb ? 4 : 2.4, n: 2, over: 1, seed: 72 });
    stroke(g, [P(15, -6), P(5, 6)], { color: col, width: thumb ? 4 : 2.4, n: 2, over: 1, seed: 73 });
  });
  if (flash) {
    c.save();
    c.globalAlpha = flash * 0.3;
    c.fillStyle = col;
    c.fillRect(m.x, m.y, m.w, m.h);
    c.restore();
  }
  if (!thumb) labels.push({ text: `mute ${m.take + 1}`, x: m.x + m.w / 2, y: m.y + 42, color: col, align: 'center', size: 16 });
}

function gate(c, w, { open }) {
  const col = theme.colors.gate;
  const [ax, ay, bx, by] = w;
  at(c, `gate|${open}|${col}`, Math.min(ax, bx) - 12, Math.min(ay, by) - 12, Math.abs(bx - ax) + 24, Math.abs(by - ay) + 24, (g) => {
    const h = WALL_H + 1;
    const seed = seedOf(...w);
    if (open) {
      for (const s of [-h, h]) {
        const [a1, b1, c1, d1] = offsetSeg(w, s);
        const L = Math.hypot(c1 - a1, d1 - b1) || 1;
        for (let d = 0; d < L; d += 10) {
          const e = Math.min(L, d + 4);
          line(g, a1 + ((c1 - a1) * d) / L, b1 + ((d1 - b1) * d) / L, a1 + ((c1 - a1) * e) / L, b1 + ((d1 - b1) * e) / L, { color: col, width: 1.3, n: 1, alpha: 0.5, dust: 0, over: 0 });
        }
      }
    } else {
      for (const s of [-h, h]) {
        const [a1, b1, c1, d1] = offsetSeg(w, s);
        stroke(g, [[a1, b1], [c1, d1]], { color: col, width: 2.6, n: 3, seed: seed + s, over: 1.5 });
      }
      hatch(g, (p) => {
        const [a1, b1, c1, d1] = offsetSeg(w, -h);
        const [a2, b2, c2, d2] = offsetSeg(w, h);
        p.moveTo(a1, b1);
        p.lineTo(c1, d1);
        p.lineTo(c2, d2);
        p.lineTo(a2, b2);
        p.closePath();
      }, [Math.min(ax, bx) - h, Math.min(ay, by) - h, Math.abs(bx - ax) + 2 * h, Math.abs(by - ay) + 2 * h], { color: col, gap: 3.2, alpha: 0.75, angle: 0.8, seed });
    }
    circle(g, ax, ay, 3.2, { color: col, width: 1.5, n: 2, seed: seed + 1 });
    circle(g, bx, by, 3.2, { color: col, width: 1.5, n: 2, seed: seed + 2 });
  });
}

/** A fuse along a delayed gate: a press burns in from the plate end and flips the gate when it reaches the far end. */
function gateDelay(c, ends, delay, held) {
  const [ax, ay, bx, by] = ends;
  const L = Math.hypot(bx - ax, by - ay) || 1;
  const ux = (bx - ax) / L;
  const uy = (by - ay) / L;
  const C = theme.colors;
  at(c, `delay|${ends}|${delay}`, Math.min(ax, bx) - 10, Math.min(ay, by) - 10, Math.abs(bx - ax) + 20, Math.abs(by - ay) + 20, (g) => {
    const steps = delay / 30;
    for (let k = 0; k <= steps; k++) {
      const x = ax + ux * L * (k / steps);
      const y = ay + uy * L * (k / steps);
      line(g, x - uy * 8, y + ux * 8, x + uy * 8, y - ux * 8, { color: C.delayPulse, width: 1.4, n: 1, alpha: 0.6, dust: 0, over: 0 });
    }
  });
  if (!held) return;
  c.save();
  c.lineCap = 'round';
  let run = -1;
  for (let j = 0; j <= delay; j++) {
    const on = j < delay && held(j);
    if (on && run < 0) run = j;
    if (on || run < 0) continue;
    const s = (L * run) / delay;
    const e = (L * j) / delay;
    c.strokeStyle = C.delayPulse;
    c.globalAlpha = 0.18;
    c.lineWidth = 11;
    c.beginPath();
    c.moveTo(ax + ux * s, ay + uy * s);
    c.lineTo(ax + ux * e, ay + uy * e);
    c.stroke();
    c.globalAlpha = 0.9;
    c.lineWidth = 3;
    c.stroke();
    const hx = ax + ux * e;
    const hy = ay + uy * e;
    c.strokeStyle = C.delayHead;
    c.lineWidth = 1.5;
    c.beginPath();
    for (let k = 0; k < 5; k++) {
      const a = k * 1.26 + j * 0.3;
      c.moveTo(hx + Math.cos(a) * 2, hy + Math.sin(a) * 2);
      c.lineTo(hx + Math.cos(a) * 6, hy + Math.sin(a) * 6);
    }
    c.stroke();
    run = -1;
  }
  c.restore();
}

function fan(c, f, { on, thumb }, labels) {
  const AIR = theme.colors.fan;
  const len = Math.hypot(f.push[0], f.push[1]) || 1;
  const ux = f.push[0] / len;
  const uy = f.push[1] / len;
  at(c, `fan|${on}|${thumb}|${AIR}|${ux.toFixed(2)},${uy.toFixed(2)}`, f.x - 4, f.y - 4, f.w + 8, f.h + 8, (g) => {
    const box = [[f.x, f.y], [f.x + f.w, f.y], [f.x + f.w, f.y + f.h], [f.x, f.y + f.h], [f.x, f.y]];
    for (let i = 0; i < 4; i++) {
      const [ax, ay] = box[i];
      const [bx, by] = box[i + 1];
      const L = Math.hypot(bx - ax, by - ay);
      for (let d = 0; d < L; d += 16) {
        const e = Math.min(L, d + 7);
        stroke(g, [[ax + ((bx - ax) * d) / L, ay + ((by - ay) * d) / L], [ax + ((bx - ax) * e) / L, ay + ((by - ay) * e) / L]], { color: AIR, width: thumb ? 3 : 1.4, n: 1, over: 0, dust: 0, alpha: on ? 0.6 : 0.3, seed: seedOf(f.x, i, d) });
      }
    }
    const vertical = Math.abs(ux) > Math.abs(uy);
    const sx = vertical ? (ux > 0 ? f.x + 6 : f.x + f.w - 6) : f.x + f.w / 2;
    const sy = vertical ? f.y + f.h / 2 : uy > 0 ? f.y + 6 : f.y + f.h - 6;
    const across = vertical ? f.h : f.w;
    for (let o = -across / 2 + 10; o <= across / 2 - 10; o += 12) line(g, sx + (vertical ? 0 : o), sy + (vertical ? o : 0), sx + (vertical ? 0 : o + 6), sy + (vertical ? o + 6 : 0), { color: AIR, width: thumb ? 3 : 2, n: 2, alpha: on ? 0.85 : 0.45, over: 0, dust: 0 });
  });
  const span = Math.abs(ux) * f.w + Math.abs(uy) * f.h;
  const across = Math.abs(uy) * f.w + Math.abs(ux) * f.h;
  const cx = f.x + f.w / 2;
  const cy = f.y + f.h / 2;
  const t = thumb ? 0 : now();
  c.save();
  c.beginPath();
  c.rect(f.x, f.y, f.w, f.h);
  c.clip();
  c.strokeStyle = AIR;
  c.lineCap = 'round';
  c.lineWidth = thumb ? 3 : 1.6;
  c.globalAlpha = on ? 0.55 : 0.2;
  c.beginPath();
  const heads = [];
  for (let k = 0; k < Math.max(3, across / 22); k++) {
    const off = (k + 0.5) * 22 - across / 2;
    const speed = on ? 90 + ((k * 37) % 50) : 0;
    const a0 = (((((k * 53) % 97) / 97) * span + t * speed) % span) - span / 2;
    const x = cx + ux * a0 - uy * off;
    const y = cy + uy * a0 + ux * off;
    const tail = on ? 26 : 12;
    const wig = Math.sin(a0 * 0.15 + k) * 2.5;
    c.moveTo(x - ux * tail - uy * wig, y - uy * tail + ux * wig);
    c.quadraticCurveTo(x - ux * tail * 0.5 + uy * wig, y - uy * tail * 0.5 - ux * wig, x, y);
    if (on) heads.push([x, y]);
  }
  c.stroke();
  c.beginPath();
  for (const [x, y] of heads) {
    c.moveTo(x - ux * 5 - uy * 3.5, y - uy * 5 + ux * 3.5);
    c.lineTo(x, y);
    c.lineTo(x - ux * 5 + uy * 3.5, y - uy * 5 - ux * 3.5);
  }
  c.stroke();
  c.restore();
  if (!thumb) labels.push({ text: f.when?.length ? `fan: ${f.when.join('+')}${on ? '' : ' (off)'}` : 'fan', x: f.x + 6, y: f.y + f.h - 6, color: AIR, alpha: on ? 0.95 : 0.6, size: 15 });
}

/** A belt loop with wheels at both ends; its chevrons crawl toward the moving end. */
function beltBody(g, L, col, seed) {
  const h = PLANK_H + 4;
  stroke(g, [[-L / 2, -h], [L / 2, -h]], { color: col, width: 2.2, n: 3, seed, over: 1 });
  stroke(g, [[-L / 2, h], [L / 2, h]], { color: col, width: 2.2, n: 3, seed: seed + 1, over: 1 });
  stroke(g, circlePts(-L / 2, 0, h, Math.PI / 2, Math.PI * 1.5), { color: col, width: 2.2, n: 2, seed: seed + 2, over: 0, amp: 0.4 });
  stroke(g, circlePts(L / 2, 0, h, -Math.PI / 2, Math.PI / 2), { color: col, width: 2.2, n: 2, seed: seed + 3, over: 0, amp: 0.4 });
  for (const x of [-L / 2, L / 2]) {
    circle(g, x, 0, 4.5, { color: col, width: 1.5, n: 2, seed: seed + x });
    circle(g, x, 0, 1, { color: col, width: 1.5, n: 1, seed: seed + x + 1, dust: 0 });
  }
}

function chevrons(c, L, col, belt, still) {
  const dir = Math.sign(belt) || 1;
  const gap = 12;
  const off = still ? 0 : (now() * Math.abs(belt) * 0.12) % gap;
  c.strokeStyle = col;
  c.lineWidth = 1.5;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.globalAlpha *= 0.85;
  c.beginPath();
  for (let d = -L / 2 + 10 + (dir > 0 ? off : gap - off); d < L / 2 - 10; d += gap) {
    c.moveTo(d - 2.5 * dir, -3);
    c.lineTo(d + 2 * dir, 0);
    c.lineTo(d - 2.5 * dir, 3);
  }
  c.stroke();
}

function drawBelt(c, s, col, key, l = {}) {
  const L = Math.hypot(s.bx - s.ax, s.by - s.ay) || 1;
  const cx = (s.ax + s.bx) / 2;
  const cy = (s.ay + s.by) / 2;
  const a = Math.atan2(s.by - s.ay, s.bx - s.ax);
  const ww = L + 30;
  local(c, `belt|${col}|${Math.round(L)}|${key}`, ww, 34, cx, cy, a, (g) => beltBody(g, L, col, seedOf(key, L)), { alpha: l.locked ? 0.8 : 1 });
  c.save();
  c.translate(cx, cy);
  c.rotate(a);
  chevrons(c, L, col, s.belt, c.canvas?.id !== 'board');
  c.restore();
}

function belt(c, seg) {
  drawBelt(c, seg, theme.colors.belt, seedOf(seg.ax, seg.ay, seg.bx, seg.by));
}

function scaffold(c, list = [], { present, color, text: label, thumb }) {
  for (const w of list) {
    const [ax, ay, bx, by] = w;
    const L = Math.hypot(bx - ax, by - ay) || 1;
    const a = Math.atan2(by - ay, bx - ax);
    const hh = thumb ? 30 : 16;
    local(c, `scaf|${present}|${color}|${Math.round(L)}|${thumb}|${seedOf(...w)}`, L + 20, hh * 2, (ax + bx) / 2, (ay + by) / 2, a, (g) => {
      const h = thumb ? WALL_H * 2.5 : WALL_H;
      if (present) {
        wall(g, [-L / 2, 0, L / 2, 0], thumb, color, 0.95);
      } else {
        for (const s of [-h, h])
          for (let d = -L / 2; d < L / 2; d += 11) line(g, d, s, Math.min(L / 2, d + 4), s, { color, width: thumb ? 3 : 1.3, n: 1, alpha: 0.45, dust: 0, over: 0 });
      }
    });
    if (thumb || L <= 80) continue;
    c.save();
    c.translate((ax + bx) / 2, (ay + by) / 2);
    c.rotate(a > Math.PI / 2 || a < -Math.PI / 2 ? a + Math.PI : a);
    text(c, present ? label : `${label} (not now)`, 0, -11, { size: 15, color, align: 'center', alpha: present ? 1 : 0.6 });
    c.restore();
  }
}

function glass(c, ta, { touches, broken, thumb }) {
  const col = theme.colors.glass;
  const [ax, ay, bx, by] = ta.wall;
  const L = Math.hypot(bx - ax, by - ay) || 1;
  const ux = (bx - ax) / L;
  const uy = (by - ay) / L;
  at(c, `glass|${touches}|${broken}|${thumb}|${col}`, Math.min(ax, bx) - 20, Math.min(ay, by) - 14, Math.abs(bx - ax) + 40, Math.abs(by - ay) + (broken ? 64 : 28), (g) => {
    const seed = seedOf(...ta.wall);
    const r = rng(seed);
    const hw = thumb ? 9 : 5;
    if (!broken) {
      for (const d of [-hw, hw]) {
        const [a1, b1, c1, d1] = offsetSeg(ta.wall, d);
        stroke(g, [[a1, b1], [c1, d1]], { color: col, width: thumb ? 3 : 1.3, n: 2, alpha: 0.8, seed: seed + d, over: 1 });
      }
      for (const f of [0.22, 0.32, 0.72]) {
        const x = ax + ux * L * f;
        const y = ay + uy * L * f;
        line(g, x - uy * hw * 0.7 - ux * 3, y + ux * hw * 0.7 - uy * 3, x + uy * hw * 0.7 + ux * 3, y - ux * hw * 0.7 + uy * 3, { color: WHITE, width: 1.2, n: 1, alpha: 0.6, dust: 0 });
      }
      for (let k = 0; k < touches; k++) {
        const f = 0.3 + 0.4 * ((k * 0.618) % 1);
        const x = ax + ux * L * f;
        const y = ay + uy * L * f;
        for (let j = 0; j < 5; j++) {
          const a = j * 1.3 + k;
          const rr = 5 + ((j * 7 + k * 3) % 7);
          line(g, x, y, x + Math.cos(a) * rr, y + Math.sin(a) * Math.min(rr, hw + 2), { color: WHITE, width: 1.1, n: 1, alpha: 0.85, dust: 0, over: 0 });
        }
      }
      return;
    }
    for (let d = 0; d < L; d += 14) {
      const s = d + r() * 4;
      line(g, ax + ux * s, ay + uy * s, ax + ux * Math.min(L, s + 5), ay + uy * Math.min(L, s + 5), { color: col, width: 1.2, n: 1, alpha: 0.45, dust: 0 });
    }
    if (thumb) return;
    for (let i = 0; i < 9; i++) {
      const f = 0.15 + r() * 0.7;
      const x = ax + ux * L * f + (r() - 0.5) * 10;
      const y = ay + uy * L * f + 10 + r() * 38;
      const s = 3 + r() * 4;
      const a = r() * TAU;
      stroke(g, [[x, y], [x + Math.cos(a) * s, y + Math.sin(a) * s], [x + Math.cos(a + 2) * s, y + Math.sin(a + 2) * s], [x, y]], { color: col, width: 1.1, n: 1, alpha: 0.75, over: 0, dust: 0, seed: seed + i });
    }
  });
  if (!thumb) text(c, broken ? 'glass: smashed' : `glass ${touches}/${ta.need}`, (ax + bx) / 2, Math.min(ay, by) - 9, { size: 15, color: col, align: 'center', alpha: broken ? 0.7 : 1 });
}

/** A seesaw's stand: a hatched triangle on a ground line. */
function stand(g, col) {
  const tri = [[0, 2], [-14, 26], [14, 26], [0, 2]];
  hatch(g, (p) => {
    p.moveTo(...tri[0]);
    p.lineTo(...tri[1]);
    p.lineTo(...tri[2]);
    p.closePath();
  }, [-14, 0, 28, 28], { color: col, gap: 3, alpha: 0.5, seed: 41 });
  stroke(g, tri, { color: col, width: 2.2, n: 3, seed: 42, over: 0 });
  line(g, -24, 27, 24, 27, { color: col, width: 2, n: 2, seed: 43 });
  for (let k = -20; k <= 16; k += 7) line(g, k, 28, k - 5, 34, { color: col, width: 1, n: 1, alpha: 0.55, dust: 0, seed: 44 + k });
}

function pivot(c, x, y, col) {
  local(c, `pivot|${col}`, 14, 14, x, y, 0, (g) => {
    g.fillStyle = SLATE;
    g.beginPath();
    g.arc(0, 0, 3.6, 0, TAU);
    g.fill();
    circle(g, 0, 0, 3.6, { color: col, width: 1.6, n: 2, seed: 9 });
  });
}

function boardSeesaw(c, p, angle) {
  const col = theme.colors.boardSeesaw;
  const [left, right] = seesawArms(p);
  local(c, `stand|${col}`, 56, 40, p.x, p.y + 16, 0, (g) => {
    g.translate(0, -16);
    stand(g, col);
  });
  const L = left + right;
  const mid = (right - left) / 2;
  const seg = { ax: p.x - Math.cos(angle) * left, ay: p.y - Math.sin(angle) * left, bx: p.x + Math.cos(angle) * right, by: p.y + Math.sin(angle) * right };
  strung(c, p, seg, 2 * PLANK_H + 3, (bend) => {
    if (bend) return bentBar(c, seg, bend, col);
    local(c, `bsaw|${col}|${left}|${right}`, L + 20, 24, p.x + Math.cos(angle) * mid, p.y + Math.sin(angle) * mid, angle, (g) => {
      const seed = seedOf(left, right);
      for (const d of [-3.5, 3.5]) stroke(g, [[-L / 2, d], [L / 2, d]], { color: col, width: 2.4, n: 3, seed: seed + d, over: 2 });
      hatch(g, (q) => q.rect(-L / 2, -3.5, L, 7), [-L / 2, -4, L, 8], { color: col, gap: 3.5, alpha: 0.5, angle: 0.9, seed });
    });
  });
  pivot(c, p.x, p.y, col);
}

function spout(c, s, thumb) {
  const col = theme.colors.spout;
  local(c, `spout|${thumb}|${col}`, 60, 70, s.x, s.y + 10, 0, (g) => {
    g.translate(0, -10);
    if (thumb) {
      circle(g, 0, 0, R * 1.6, { color: col, width: 5, n: 3, seed: 3 });
      return;
    }
    dashedCircle(g, 0, 0, R + 4, { color: col, width: 1.4, dashes: 10, fill: 0.5, alpha: 0.7, seed: 4 });
    for (let i = 0; i < 3; i++) line(g, 0, R + 9 + i * 7, 0, R + 12 + i * 7, { color: col, width: 1.5, n: 1, alpha: 0.6, dust: 0, seed: 5 + i });
  });
  if (!thumb) text(c, 'drop', s.x + 18, s.y - 10, { size: 15, alpha: 0.6 });
}

/** A circled letter for a plate, with little rays while it's pressed. */
function plateTag(c, id, x, y, lit) {
  const col = theme.colors.plate;
  local(c, `tag|${id}|${lit}|${col}`, 44, 44, x, y, 0, (g) => {
    circle(g, 0, 0, 9, { color: col, width: 1.8, n: 2, seed: seedOf(id) });
    write(g, id, 0, 5, { size: 14, color: col, font: BLOCK, weight: '700', align: 'center' });
    if (lit) for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i - 2) * 0.55;
      line(g, Math.cos(a) * 13, Math.sin(a) * 13, Math.cos(a) * 19, Math.sin(a) * 19, { color: col, width: 1.4, n: 1, dust: 0 });
    }
  });
}

/** Chalk's gate bar and its slanted hand reach further than Space's, so gate labels step clear of it. */
const gateNudge = { left: [6, 0], right: [-6, 0], center: [0, -3] };

function labels(c, list) {
  for (const l of list) {
    const [dx, dy] = l.gate ? gateNudge[l.align] : [0, 0];
    if (l.circle) plateTag(c, l.circle, l.x, l.y, l.lit);
    else if (l.text === '⇄') swapArrows(c, l.x + 10, l.y - 5, l.color, l.alpha);
    else text(c, l.text, l.x + dx, l.y + dy, { size: l.size ?? 15, color: l.color.length === 9 ? l.color.slice(0, 7) : l.color, align: l.align || 'left', alpha: l.alpha ?? 1 });
  }
}

/** The toggle plate's ⇄ in chalk strokes: the font's arrowheads are too fine to survive the chalk texture. */
function swapArrows(c, x, y, col, alpha) {
  local(c, `swap|${col}`, 24, 18, x, y, 0, (g) => {
    const o = { color: col, width: 1.6, n: 2, over: 0.3, dust: 0, amp: 0.5 };
    stroke(g, [[-7, -3.5], [7, -3.5]], { ...o, seed: 91 });
    stroke(g, [[3, -7], [7.5, -3.5], [3, 0]], { ...o, seed: 92 });
    stroke(g, [[7, 3.5], [-7, 3.5]], { ...o, seed: 93 });
    stroke(g, [[-3, 0], [-7.5, 3.5], [-3, 7]], { ...o, seed: 94 });
  }, { alpha });
}

// ---------- parts ----------

const variant = (p) => seedOf(p.id ?? 0) % 3;

/** A coloured chalk bar lying along +x from x0 to x1: the side of the stick rubbed on, then hatched over. */
function bar(g, x0, x1, h, col, seed) {
  stroke(g, [[x0, 0], [x1, 0]], { color: col, width: 2 * h + 1, n: 6, seed, alpha: 0.7, amp: 0.5, over: 1, dust: 0.05 });
  stroke(g, [[x0, -h], [x1, -h]], { color: col, width: 1.8, n: 2, seed: seed + 1, amp: 0.4, over: 1.5, dust: 0 });
  stroke(g, [[x0, h], [x1, h]], { color: col, width: 1.8, n: 2, seed: seed + 2, amp: 0.4, over: 1.5, dust: 0 });
  hatch(g, (p) => p.rect(x0, -h - 1, x1 - x0, 2 * h + 2), [x0, -h, x1 - x0, 2 * h], { color: SLATE, gap: 4.5, alpha: 0.55, angle: -1.0, width: 1.1, seed: seed + 3 });
  stroke(g, [[x0 + 2, -h * 0.35], [x1 - 2, -h * 0.35]], { color: '#ffffff', width: 1.2, n: 1, alpha: 0.35, amp: 0.4, over: 0, dust: 0, seed: seed + 4 });
}

function bentBar(c, seg, bend, col) {
  strokeBent(c, seg, bend, { width: 2 * PLANK_H + 1, color: col });
  c.save();
  c.globalAlpha = 0.5;
  strokeBent(c, seg, bend, { width: 1.2, color: SLATE });
  c.restore();
}

/** What a part looks like in its state: colour (grey while it can't go where it's held) and the ring drawn round it. */
function looks(color, l) {
  return { col: l.invalid ? GREY : color, ring: l.invalid ? 'bad' : l.held ? 'held' : l.hover ? 'hover' : null, alpha: l.locked ? 0.82 : 1, lift: l.held ? -3 : 0 };
}

/** The chalk ellipse circled round a hovered or held part, or the red scribble on one that can't go there. */
function ring(c, key, rx, ry, x, y, angle, kind) {
  if (!kind) return;
  const col = kind === 'bad' ? theme.colors.invalid : WHITE;
  local(c, `ring|${key}|${kind}|${col}|${rx}|${ry}`, rx * 2 + 16, ry * 2 + 16, x, y, angle, (g) => {
    const pts = [];
    const a0 = 2.2;
    for (let i = 0; i <= 44; i++) {
      const a = a0 + (i / 40) * TAU;
      pts.push([Math.cos(a) * rx, Math.sin(a) * ry]);
    }
    if (kind === 'hover') {
      for (let i = 0; i < pts.length - 3; i += 4) stroke(g, pts.slice(i, i + 3), { color: col, width: 1.5, n: 1, alpha: 0.7, over: 0, dust: 0, amp: 0.3, seed: i });
    } else {
      stroke(g, pts, { color: col, width: kind === 'bad' ? 2 : 2.2, n: 2, alpha: kind === 'bad' ? 0.9 : 0.85, over: 0, amp: 0.8, seed: 77 });
    }
    if (kind === 'bad') {
      const s = Math.min(ry, 9);
      for (const [dx, dy] of [[-s, -s], [s, -s]]) stroke(g, [[dx, dy], [-dx, -dy]], { color: col, width: 3, n: 3, over: 1.5, seed: 80 + dx });
    }
  });
}

function partAt(c, p, s, color, l, len, paint) {
  const st = looks(color, l);
  const a = Math.atan2(s.by - s.ay, s.bx - s.ax);
  const cx = (s.ax + s.bx) / 2;
  const cy = (s.ay + s.by) / 2 + st.lift;
  if (l.held) {
    c.save();
    c.globalAlpha = 0.22;
    c.strokeStyle = '#000';
    c.lineCap = 'round';
    c.lineWidth = 2 * PLANK_H + 4;
    c.beginPath();
    c.moveTo(s.ax + 3, s.ay + 5);
    c.lineTo(s.bx + 3, s.by + 5);
    c.stroke();
    c.restore();
  }
  strung(c, p, s, 2 * PLANK_H + 1, (bend) => {
    if (bend) return bentBar(c, s, bend, st.col);
    local(c, `${p.type}|${st.col}|${variant(p)}`, len + 24, 40, cx, cy, a, (g) => paint(g, st.col, seedOf(p.type, variant(p))), { alpha: st.alpha, sy: p.type === 'trampoline' && Math.cos(a) < 0 ? -1 : 1 });
  });
  ring(c, p.type, len / 2 + 12, 15, cx, cy, a, st.ring);
  if (p.type !== 'trampoline') pin(c, p.x, p.y + st.lift, st.col);
}

function pin(c, x, y, col) {
  local(c, `pin|${col}`, 10, 10, x, y, 0, (g) => {
    g.fillStyle = SLATE;
    g.beginPath();
    g.arc(0, 0, 2.6, 0, TAU);
    g.fill();
    circle(g, 0, 0, 2.4, { color: col, width: 1.2, n: 1, dust: 0, seed: 2 });
  }, { density: 0 });
}

function plank(c, p, color, l = {}) {
  const len = PART_TYPES[p.type].len;
  partAt(c, p, partSegment(p), color, l, len, (g, col, seed) => bar(g, -len / 2, len / 2, PLANK_H, col, seed));
}

function trampoline(c, p, color, l = {}) {
  const len = PART_TYPES.trampoline.len;
  partAt(c, p, partSegment(p), color, l, len, (g, col, seed) => {
    const x0 = -len / 2;
    for (const f of [0.08, 0.92]) line(g, x0 + len * f, 2, x0 + len * f, 13, { color: col, width: 2, n: 2, seed: seed + f * 10 });
    line(g, x0 + 2, 13, -x0 - 2, 13, { color: col, width: 2, n: 2, seed: seed + 5 });
    for (const f of [0.28, 0.5, 0.72]) {
      const pts = [];
      for (let i = 0; i <= 6; i++) pts.push([x0 + len * f + (i % 2 ? 3.5 : -3.5), 4 + (8 * i) / 6]);
      stroke(g, pts, { color: col, width: 1.4, n: 1, over: 0, amp: 0.2, dust: 0, seed: seed + f * 100 });
    }
    bar(g, x0, -x0, PLANK_H, col, seed);
  });
}

function conveyor(c, p, color, l = {}) {
  const s = partSegment(p);
  const st = looks(color, l);
  const a = Math.atan2(s.by - s.ay, s.bx - s.ax);
  const len = PART_TYPES.conveyor.len;
  drawBelt(c, { ...s, ay: s.ay + st.lift, by: s.by + st.lift }, st.col, `part${variant(p)}`, l);
  ring(c, 'conveyor', len / 2 + 14, 17, p.x, p.y + st.lift, a, st.ring);
}

function seesaw(c, p, color, l = {}) {
  const st = looks(color, l);
  const [left, right] = seesawArms(p);
  const angle = l.angle ?? (p.angle * Math.PI) / 180;
  const L = left + right;
  const mid = (right - left) / 2;
  const y = p.y + st.lift;
  local(c, `stand|${st.col}`, 56, 40, p.x, y + 16, 0, (g) => {
    g.translate(0, -16);
    stand(g, st.col);
  }, { alpha: st.alpha });
  const seg = { ax: p.x - Math.cos(angle) * left, ay: y - Math.sin(angle) * left, bx: p.x + Math.cos(angle) * right, by: y + Math.sin(angle) * right };
  strung(c, p, seg, 2 * PLANK_H + 3, (bend) => {
    if (bend) return bentBar(c, seg, bend, st.col);
    local(c, `saw|${st.col}|${left}|${right}|${variant(p)}`, L + 24, 40, p.x + Math.cos(angle) * mid, y + Math.sin(angle) * mid, angle, (g) => {
      const seed = seedOf('saw', variant(p));
      bar(g, -L / 2, L / 2, PLANK_H + 0.5, st.col, seed);
      if (left === right) return;
      const k = (left > right ? right : -left) * 0.7 - mid;
      hatch(g, (q) => q.rect(k - 7, PLANK_H + 1, 14, 7), [k - 7, PLANK_H, 14, 8], { color: st.col, gap: 2.4, alpha: 0.8, seed: seed + 9 });
      stroke(g, [[k - 7, PLANK_H + 1], [k - 7, PLANK_H + 8], [k + 7, PLANK_H + 8], [k + 7, PLANK_H + 1]], { color: st.col, width: 1.6, n: 2, over: 0, seed: seed + 10 });
    }, { alpha: st.alpha });
  });
  ring(c, `saw${L}`, L / 2 + 12, 16, p.x + Math.cos(angle) * mid, y + Math.sin(angle) * mid, angle, st.ring);
  pivot(c, p.x, y, st.col);
}

function bumper(c, p, color, l = {}) {
  const r = PART_TYPES.bumper.r;
  const st = looks(color, l);
  const y = p.y + st.lift;
  local(c, `bumper|${st.col}|${!!l.lit}|${variant(p)}`, r * 2 + 30, r * 2 + 30, p.x, y, 0, (g) => {
    const seed = seedOf('bumper', variant(p));
    hatch(g, (q) => q.arc(0, 0, r - 4, 0, TAU), [-r, -r, 2 * r, 2 * r], { color: st.col, gap: l.lit ? 2.2 : 3.2, alpha: l.lit ? 0.9 : 0.55, seed });
    circle(g, 0, 0, r, { color: st.col, width: 2.6, n: 3, seed: seed + 1 });
    circle(g, 0, 0, r - 4.5, { color: st.col, width: 1.4, n: 2, seed: seed + 2, alpha: 0.8 });
    const burst = l.lit ? 8 : 0;
    for (let k = 0; k < 8; k++) {
      const a = (k * TAU) / 8 + 0.2;
      line(g, Math.cos(a) * (r + 3), Math.sin(a) * (r + 3), Math.cos(a) * (r + 6 + burst), Math.sin(a) * (r + 6 + burst), { color: l.lit ? WHITE : st.col, width: 1.4, n: 1, alpha: l.lit ? 1 : 0.55, dust: 0 });
    }
  }, { alpha: st.alpha });
  ring(c, 'bumper', r + 10, r + 10, p.x, y, 0, st.ring);
}

function takeBadge(c, x, y, k) {
  const col = theme.colors.takes[k];
  local(c, `badge|${k}|${col}`, 22, 22, x, y, 0, (g) => {
    g.fillStyle = SLATE;
    g.beginPath();
    g.arc(0, 0, 6.5, 0, TAU);
    g.fill();
    circle(g, 0, 0, 6.5, { color: col, width: 1.5, n: 2, seed: k + 60, dust: 0 });
    write(g, String(k + 1), 0, 3.6, { size: 10, color: col, font: BLOCK, weight: '700', align: 'center', alpha: 1 });
  }, { density: 0.15 });
}

/** The ◀◀ mark chalked in the take's colour on a dab of slate. */
function reverseBadge(c, x, y, color, scale = 1) {
  const s = 3.6 * scale;
  local(c, `rev|${color}|${s.toFixed(1)}`, Math.ceil(5 * s) + 4, Math.ceil(4 * s) + 4, x, y, 0, (g) => {
    g.fillStyle = SLATE;
    g.beginPath();
    g.roundRect(-1.7 * s, -1.35 * s, 3.4 * s, 2.7 * s, 1.35 * s);
    g.fill();
    const r = 1.35 * s;
    const ring = [...circlePts(0.35 * s, 0, r, -Math.PI / 2, Math.PI / 2), ...circlePts(-0.35 * s, 0, r, Math.PI / 2, 1.5 * Math.PI)];
    stroke(g, [...ring, ring[0]], { color, width: Math.max(1, s * 0.28), n: 1, seed: 70, dust: 0, amp: 0.3, over: 0, alpha: 0.7 });
    for (const tip of [-s, 0]) stroke(g, [[tip + s, -s * 0.8], [tip, 0], [tip + s, s * 0.8]], { color, width: Math.max(1.4, s * 0.5), n: 2, seed: tip ? 71 : 72, dust: 0, amp: 0.3, over: 0 });
  }, { density: 0.15 });
}

/** The 2× or ½× chalked in the take's colour on a dab of slate. */
function speedBadge(c, x, y, color, scale = 1, speed = 2) {
  const s = 3.6 * scale;
  local(c, `speed|${speed}|${color}|${s.toFixed(1)}`, Math.ceil(5 * s) + 4, Math.ceil(3 * s) + 4, x, y, 0, (g) => {
    g.fillStyle = SLATE;
    g.beginPath();
    g.roundRect(-2.2 * s, -1.35 * s, 4.4 * s, 2.7 * s, 1.35 * s);
    g.fill();
    write(g, speedText(speed), 0, 0.85 * s, { size: 2.5 * s, color, font: BLOCK, weight: '700', align: 'center', alpha: 1 });
  }, { density: 0.15 });
}

function partIcon(g, type, color) {
  const len = PART_TYPES[type].len;
  g.translate(80, type === 'seesaw' ? 14 : type === 'trampoline' ? 18 : 24);
  const k = Math.min(1.6, 150 / Math.max(1, len));
  g.scale(k, k);
  const p = { type, id: 0, x: PART_TYPES[type].seesaw ? (PART_TYPES[type].left - PART_TYPES[type].right) / 2 : 0, y: 0, angle: 0 };
  theme.draw[type](g, p, color, { angle: 0 });
}

// ---------- marbles, trails and notes ----------

const recPos = (rec, t) => {
  const i = Math.min(t, rec.ticks - 1) * 2;
  return [rec.frames[i], rec.frames[i + 1]];
};

function marbleSprite(c, x, y, kind, color, spin, notches) {
  const S = R * 2 + 16;
  if (kind === 'live') {
    local(c, 'm-live', S, S, x, y, spin, (g) => {
      hatch(g, (q) => q.arc(0, 0, R, 0, TAU), [-R, -R, 2 * R, 2 * R], { gap: 2.2, alpha: 0.8, seed: 5 });
      hatch(g, (q) => q.arc(0, 0, R, 0, TAU), [-R, -R, 2 * R, 2 * R], { gap: 3, alpha: 0.5, angle: 0.7, seed: 6 });
      circle(g, 0, 0, R + 0.5, { width: 3.6, n: 4, seed: 9 });
      circle(g, 0, 0, R + 5, { width: 1, n: 1, alpha: 0.4, seed: 10, dust: 0 });
    });
  } else if (kind === 'armed') {
    local(c, `m-armed|${color}|${notches}`, S, S, x, y, spin, (g) => {
      hatch(g, (q) => q.arc(0, 0, R - 1, 0, TAU), [-R, -R, 2 * R, 2 * R], { color, gap: 3.2, alpha: 0.42, seed: notches * 17 });
      circle(g, 0, 0, R, { color, width: 2.6, n: 3, seed: notches * 31 });
      g.save();
      g.strokeStyle = color;
      g.lineCap = 'round';
      g.lineWidth = 2;
      g.beginPath();
      for (let n = 0; n < notches; n++) {
        const a = (n * TAU) / notches - Math.PI / 2;
        g.moveTo(Math.cos(a) * R * 0.15, Math.sin(a) * R * 0.15);
        g.lineTo(Math.cos(a) * R * 0.7, Math.sin(a) * R * 0.7);
      }
      g.stroke();
      g.restore();
    });
  } else {
    local(c, `m-ghost|${color}`, S, S, x, y, 0, (g) => dashedCircle(g, 0, 0, R, { color, width: 2, dashes: 8, fill: 0.55, seed: 31 }));
  }
}

function marble(c, x, y, color, kind, spin = 0, notches = 1) {
  marbleSprite(c, x, y, kind, color.slice(0, 7), spin, notches);
}

/** A muted ghost is crossed out: it fades to a dashed circle with a chalk line through it. */
function mutedMarble(c, x, y, color, fade, spin = 0, notches = 1) {
  const col = color.slice(0, 7);
  c.save();
  if (fade < 1) {
    c.globalAlpha = 1 - fade;
    marbleSprite(c, x, y, 'armed', col, spin, notches);
  }
  c.globalAlpha = 0.45 * fade;
  marbleSprite(c, x, y, 'unarmed', col, 0, 1);
  local(c, `m-strike|${col}`, R * 2 + 16, R * 2 + 16, x, y, 0, (g) => line(g, -R - 3, R * 0.6, R + 3, -R * 0.6, { color: col, width: 2, n: 2, seed: 88 }));
  c.restore();
}

const trails = new WeakMap();
/**
 * A recording's path as chalk dots every `gap` px, with a little arrowhead every 150 px, worked out once per
 * recording and dot size. The dots are grouped into Path2Ds of 60 ticks each, so a frame only fills whole chunks.
 */
function trailData(rec, gap, rad, seed) {
  let byKey = trails.get(rec);
  if (!byKey) trails.set(rec, (byKey = new Map()));
  const key = `${gap}|${rad}`;
  if (byKey.has(key)) return byKey.get(key);
  const r = rng(seed);
  const CH = 60;
  const chunks = [];
  const dots = [];
  const arrows = [];
  let acc = 0;
  let since = 60;
  for (let i = 1; i < rec.ticks; i++) {
    const x0 = rec.frames[i * 2 - 2];
    const y0 = rec.frames[i * 2 - 1];
    const x = rec.frames[i * 2];
    const y = rec.frames[i * 2 + 1];
    const d = Math.hypot(x - x0, y - y0);
    if (jumped(rec, i)) {
      acc = 0;
      continue;
    }
    acc += d;
    since += d;
    while (acc >= gap) {
      acc -= gap;
      const f = 1 - acc / (d || 1);
      dots.push({ i, x: x0 + (x - x0) * f + (r() - 0.5) * 1.2, y: y0 + (y - y0) * f + (r() - 0.5) * 1.2, r: rad * (0.75 + r() * 0.45), b: Math.floor(r() * 3) });
    }
    if (since > 150 && d > 0.8 && i > 20) {
      since = 0;
      arrows.push({ i, x, y, a: Math.atan2(y - y0, x - x0) });
    }
  }
  for (let c0 = 0; c0 * CH < rec.ticks; c0++) {
    const paths = [new Path2D(), new Path2D(), new Path2D()];
    for (const dt of dots) {
      if (dt.i < c0 * CH || dt.i >= (c0 + 1) * CH) continue;
      paths[dt.b].moveTo(dt.x + dt.r, dt.y);
      paths[dt.b].arc(dt.x, dt.y, dt.r, 0, TAU);
    }
    chunks.push(paths);
  }
  const data = { CH, chunks, dots, arrows };
  byKey.set(key, data);
  return data;
}

const BAND = [0.55, 0.78, 1];

function trail(c, rec, upto, color, alpha = 1, dashed = false, width = 2) {
  const n = Math.min(upto, rec.ticks);
  if (n < 2) return;
  const gap = dashed ? 14 : width > 3 ? 11 : 9;
  const rad = Math.round((dashed ? 1.3 : 1.7) * Math.max(1, width / 2) * 10) / 10;
  const data = trailData(rec, gap, rad, seedOf(rec.ticks, rec.frames[2], rec.frames[3]));
  const full = Math.floor(n / data.CH);
  const a = Math.min(1, alpha * (dashed ? 1.1 : 2.2));
  c.save();
  c.fillStyle = color;
  for (let b = 0; b < 3; b++) {
    c.globalAlpha = a * BAND[b];
    for (let k = 0; k < full && k < data.chunks.length; k++) c.fill(data.chunks[k][b]);
  }
  const part = [new Path2D(), new Path2D(), new Path2D()];
  let any = false;
  for (const dt of data.dots) {
    if (dt.i < full * data.CH) continue;
    if (dt.i >= n) break;
    part[dt.b].moveTo(dt.x + dt.r, dt.y);
    part[dt.b].arc(dt.x, dt.y, dt.r, 0, TAU);
    any = true;
  }
  if (any)
    for (let b = 0; b < 3; b++) {
      c.globalAlpha = a * BAND[b];
      c.fill(part[b]);
    }
  if (!dashed && width <= 4) {
    c.strokeStyle = color;
    c.lineWidth = 1.6;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.globalAlpha = a * 0.9;
    c.beginPath();
    for (const ar of data.arrows) {
      if (ar.i >= n - 4) break;
      for (const s of [-0.55, 0.55]) {
        c.moveTo(ar.x + Math.cos(ar.a + Math.PI + s) * 6, ar.y + Math.sin(ar.a + Math.PI + s) * 6);
        c.lineTo(ar.x, ar.y);
      }
    }
    c.stroke();
  }
  c.restore();
}

/** Strobe circles behind a solid ghost, fixed to every tenth tick like a stroboscope photo. */
function afterimages(c, rec, t, color) {
  const col = color.slice(0, 7);
  const [x0, y0] = recPos(rec, t);
  c.save();
  for (let k = 1; k <= 3; k++) {
    const tt = t - (t % 10) - (k - 1) * 10;
    if (tt < 0 || tt >= t) continue;
    const [x, y] = recPos(rec, tt);
    const d = Math.hypot(x - x0, y - y0);
    if (d < 8 || d > JUMP * 4 * (rec.speed || 1)) continue;
    c.globalAlpha = 0.34 * (1 - k / 4);
    local(c, `strobe|${col}`, R * 2 + 10, R * 2 + 10, x, y, 0, (g) => dashedCircle(g, 0, 0, R, { color: col, width: 1.3, dashes: 12, fill: 0.4, seed: 12 }));
  }
  c.restore();
}

/** The live marble leaves strobe circles every 12 ticks, the way the lecture diagram shows motion. */
function comet(c, rec, t) {
  const n = Math.min(t, rec.ticks - 1);
  const [x0, y0] = recPos(rec, n);
  c.save();
  for (let k = 0; k < 4; k++) {
    const tt = n - (n % 12) - k * 12;
    if (tt <= 0) break;
    const [x, y] = recPos(rec, tt);
    if (jumped(rec, tt)) break;
    if (Math.hypot(x - x0, y - y0) < R * 1.4) continue;
    c.globalAlpha = 0.42 * (1 - k / 4.5);
    local(c, 'strobe-live', R * 2 + 10, R * 2 + 10, x, y, 0, (g) => dashedCircle(g, 0, 0, R, { color: WHITE, width: 1.2, dashes: 12, fill: 0.4, seed: 13 }));
  }
  c.restore();
}

/** A ghost's label is a handwritten note with a small chalk arrow back to its marble. */
function ghostLabel(c, x, y, str, color, place) {
  const col = color.slice(0, 7);
  const size = 17;
  const tw = textWidth(str, size);
  const [lx, ly] = place(tw + 14);
  const right = lx > x;
  const tx = right ? lx + 14 : lx;
  text(c, str, tx, ly, { size, color: col });
  const sx = right ? tx - 3 : tx + tw + 3;
  const sy = ly - 5;
  const ang = Math.atan2(y - sy, x - sx);
  const ex = x - Math.cos(ang) * (R + 3);
  const ey = y - Math.sin(ang) * (R + 3);
  if (Math.hypot(ex - sx, ey - sy) < 4) return;
  const bend = right ? 6 : -6;
  const L = Math.hypot(ex - sx, ey - sy) || 1;
  const qx = (sx + ex) / 2 + (-(ey - sy) / L) * bend;
  const qy = (sy + ey) / 2 + ((ex - sx) / L) * bend;
  const ha = Math.atan2(ey - qy, ex - qx);
  c.save();
  c.strokeStyle = col;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.globalAlpha *= 0.85;
  c.lineWidth = 1.4;
  c.beginPath();
  c.moveTo(sx, sy);
  c.quadraticCurveTo(qx, qy, ex, ey);
  c.moveTo(ex + Math.cos(ha + Math.PI - 0.5) * 5, ey + Math.sin(ha + Math.PI - 0.5) * 5);
  c.lineTo(ex, ey);
  c.lineTo(ex + Math.cos(ha + Math.PI + 0.5) * 5, ey + Math.sin(ha + Math.PI + 0.5) * 5);
  c.stroke();
  c.restore();
}

// ---------- the looper and the timeline ----------

function looperFace(n, k) {
  return sprite(`looper-face|${n}|${k}|${theme.colors.takes.join()}`, 120, 120, 1, (g) => {
    const cx = 60;
    const cy = 60;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      const long = i % 6 === 0;
      line(g, cx + Math.cos(a) * (long ? 49 : 52), cy + Math.sin(a) * (long ? 49 : 52), cx + Math.cos(a) * 56, cy + Math.sin(a) * 56, { width: long ? 2 : 1.3, n: 1, alpha: long ? 0.75 : 0.45, dust: 0 });
    }
    for (let i = 0; i < n; i++) {
      const r = ringR(i, n);
      const col = i === k ? WHITE : theme.colors.takes[i];
      if (i > k) {
        const pts = circlePts(cx, cy, r, 0, TAU, 0.08);
        for (let j = 0; j < pts.length - 1; j += 3) stroke(g, [pts[j], pts[j + 1]], { color: col, width: 2, n: 1, alpha: 0.35, amp: 0, over: 0, dust: 0, seed: j });
      } else circle(g, cx, cy, r, { color: col, width: 1.4, n: 1, alpha: 0.22, dust: 0, seed: 20 + i });
    }
  }, 0);
}

const ringR = (i, n) => (n === 1 ? 36 : 17 + (i * 26) / (n - 1));

function looper(c, S, { n, k, rec, span, t, running, mutedAt, reversed = () => false, speed = () => 1 }) {
  c.save();
  c.scale(S / 120, S / 120);
  c.drawImage(looperFace(n, k), 0, 0, 120, 120);
  const a0 = -Math.PI / 2;
  const at2 = (v) => a0 + (TAU * Math.min(1, v / Math.max(1, span - 1)));
  c.lineCap = 'round';
  for (let i = 0; i <= k && i < n; i++) {
    if (!span || (i === k && !rec)) continue;
    const back = i < k && reversed(i);
    let from = 0;
    let to = t;
    if (i < k) {
      const armed = rec ? rec.armedAt[i] : 0;
      const muted = rec ? mutedAt(i) : -1;
      if (armed < 0 || t < armed) continue;
      from = armed;
      to = muted >= 0 ? Math.min(t, muted) : t;
      if (rec && running && t - armed < 30) {
        c.globalAlpha = 1 - (t - armed) / 30;
        c.strokeStyle = theme.colors.takes[i];
        c.lineWidth = 9;
        c.beginPath();
        ringArc(c, 60, 60, ringR(i, n), at2(from), at2(from) + 0.5, back);
        c.stroke();
        c.globalAlpha = 1;
      }
    }
    if (to <= from) continue;
    if (i < k) [from, to] = ringSpan(from, to, speed(i), span);
    const col = i === k ? WHITE : theme.colors.takes[i];
    const r = ringR(i, n);
    c.strokeStyle = col;
    c.globalAlpha = 0.9;
    c.lineWidth = 3.4;
    c.beginPath();
    ringArc(c, 60, 60, r, at2(from), at2(to), back);
    c.stroke();
    c.globalAlpha = 0.5;
    c.lineWidth = 1.2;
    c.beginPath();
    ringArc(c, 60, 60, r + 2.2, at2(from) + 0.05, at2(to), back);
    c.stroke();
    c.globalAlpha = 1;
  }
  const head = at2(span ? t : 0);
  const Rr = 55;
  c.strokeStyle = WHITE;
  c.lineWidth = 2.2;
  c.beginPath();
  c.moveTo(60, 60);
  c.lineTo(60 + Math.cos(head) * Rr, 60 + Math.sin(head) * Rr);
  c.moveTo(60 + Math.cos(head) * Rr + Math.cos(head + Math.PI - 0.5) * 7, 60 + Math.sin(head) * Rr + Math.sin(head + Math.PI - 0.5) * 7);
  c.lineTo(60 + Math.cos(head) * Rr, 60 + Math.sin(head) * Rr);
  c.lineTo(60 + Math.cos(head) * Rr + Math.cos(head + Math.PI + 0.5) * 7, 60 + Math.sin(head) * Rr + Math.sin(head + Math.PI + 0.5) * 7);
  c.stroke();
  c.fillStyle = SLATE;
  c.beginPath();
  c.arc(60, 60, 4, 0, TAU);
  c.fill();
  c.lineWidth = 1.6;
  c.stroke();
  c.restore();
  grain(c, c.canvas.width, c.canvas.height, 0.24);
}

/** Each take's own mark (circle, square, triangle, diamond), drawn as a quick filled chalk shape. */
function takeMark(c, x, y, r, k) {
  c.beginPath();
  if (k % 4 === 0) c.arc(x, y, r, 0, TAU);
  else if (k % 4 === 1) c.rect(x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7);
  else if (k % 4 === 2) {
    c.moveTo(x, y - r * 1.1);
    c.lineTo(x + r, y + r * 0.75);
    c.lineTo(x - r, y + r * 0.75);
    c.closePath();
  } else {
    c.moveTo(x, y - r * 1.15);
    c.lineTo(x + r, y);
    c.lineTo(x, y + r * 1.15);
    c.lineTo(x - r, y);
    c.closePath();
  }
  c.fill();
  c.strokeStyle = c.fillStyle;
  c.lineWidth = 0.9;
  c.stroke();
}

function lanes(c, w, h, { recs, plan, rec, span, mutedAt, kinds }) {
  const C = theme.colors;
  const rowH = h / recs.length;
  recs.forEach((r, k) => {
    const y = (k + 0.5) * rowH;
    const color = C.takes[k % C.takes.length];
    c.save();
    c.strokeStyle = color;
    c.globalAlpha = 0.3;
    c.lineWidth = 1;
    c.setLineDash([5, 4]);
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(w, y);
    c.stroke();
    c.restore();
    const from = !plan && k < recs.length - 1 && rec.armedAt[k] >= 0 ? rec.armedAt[k] : 0;
    const until = !plan && k < recs.length - 1 && mutedAt(k) >= 0 ? mutedAt(k) : span;
    let lastX = -Infinity;
    for (const ev of r.events) {
      if (!kinds.has(ev.kind) || ev.t > until) continue;
      const x = (ev.t / span) * w;
      if (x - lastX < 4) continue;
      lastX = x;
      const loud = Math.min(1, (ev.v || 600) / 900);
      c.globalAlpha = ev.t < from ? 0.25 : 0.55 + 0.45 * loud;
      c.fillStyle = color;
      theme.draw.takeMark(c, x, y, 1 + Math.min(rowH / 2 - 0.5, 1.5 + 2 * loud), k);
    }
    c.globalAlpha = 1;
  });
  grain(c, c.canvas.width, c.canvas.height, 0.2);
}

function labelWidth(c, l) {
  return textWidth(l.text, l.size ?? 15);
}

/** A reversed ghost's trail arrowhead: a quick two-stroke chalk chevron, its wobble seeded by where it sits on the board. */
function trailArrow(c, color, alpha) {
  const m = c.getTransform();
  stroke(c, [[-4, -5], [2, 0], [-4, 5]], { color, width: 2.2, n: 2, alpha: Math.min(1, alpha * 1.4), amp: 0.5, over: 1, dust: 0.05, seed: seedOf(Math.round(m.e), Math.round(m.f), 7, 11) });
}

/** Goal confetti: broken stubs of coloured chalk, hatched like the parts, each trailing a little dust. */
function confetti(c, p) {
  const r = rng(p.n * 7919 + 13);
  const w = p.size * 1.5;
  const h = p.size * 0.7;
  c.globalAlpha *= 0.9;
  c.fillStyle = p.color;
  c.beginPath();
  c.moveTo(-w / 2, -h / 2 + r() * 0.8);
  c.lineTo(w / 2 - r() * 1.5, -h / 2);
  c.lineTo(w / 2, h / 2 - r() * 0.8);
  c.lineTo(-w / 2 + r() * 1.5, h / 2);
  c.closePath();
  c.fill();
  c.strokeStyle = 'rgba(255,255,255,.55)';
  c.lineWidth = 0.6;
  c.beginPath();
  for (let x = -w / 2 + 1.5; x < w / 2; x += 2) {
    c.moveTo(x, -h / 2 + 0.5);
    c.lineTo(x - 1, h / 2 - 0.5);
  }
  c.stroke();
  c.fillStyle = 'rgba(240,240,230,.35)';
  for (let k = 0; k < 3; k++) {
    c.beginPath();
    c.arc(-w / 2 - 1.5 - k * 1.8, (r() - 0.5) * h, 0.7, 0, TAU);
    c.fill();
  }
}

export default {
  id: 'chalk',
  name: 'Chalkboard',
  colors,
  sound,
  draw: {
    backdrop,
    walls,
    atmosphere,
    noBuild,
    goal,
    portal,
    star,
    plate,
    latch,
    mute,
    gate,
    gateDelay,
    fan,
    belt,
    scaffold,
    glass,
    boardSeesaw,
    spout,
    labels,
    labelWidth,
    plank,
    long: plank,
    seesaw,
    trampoline,
    conveyor,
    bumper,
    takeBadge,
    reverseBadge,
    speedBadge,
    marble,
    mutedMarble,
    trail,
    trailArrow,
    afterimages,
    comet,
    confetti,
    ghostLabel,
    partIcon,
    looper,
    lanes,
    takeMark,
  },
};
