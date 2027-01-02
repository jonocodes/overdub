// "Studio": a four-track marble recorder. A dark screen-printed panel behind rubber-coated rails, fader-cap parts
// in the track colours, waveform trails, a polished steel marble that records and lit-LED ghosts. Static layers
// (the panel, its light and the rails' shadows, the rails) are cached offscreen per board through atmosphere.js's
// layer(); small repeated bits (screws, knobs, LEDs, marbles, the reel) are sprites.
import { PART_TYPES, R, W, H, PLANK_H, WALL_H, JUMP, PORTAL_R, STAR_R, partSegment, seesawArms, jumped } from '../sim.js';
import { calm } from '../fx.js';
import { strokeBent } from '../ring.js';
import { layer, lightCentre } from '../atmosphere.js';
import { strung, ringArc, ringSpan, rewindGlyph, speedText, latchAt, grow } from './space.js';
import { theme } from './index.js';
import sound from './studio-sound.js';

const colors = {
  page: '#161615',
  takes: ['#5bc8f4', '#ff5b9e', '#bde34a', '#9e82fe'],
  live: '#e9e6df',
  liveLight: '#ffe2b8',
  lastRun: '#b9b2a4',
  flash: '#fff6e0',
  shadow: 'rgba(0,0,0,0.5)',
  shine: '#fff8ec',
  invalid: '#ff5a1f',
  select: '#6ff0d8',
  wall: ['#d8d5ce', '#8e8c86', '#3a3936'],
  seesawStand: ['#8e8c86', '#3a3936'],
  seesawBase: '#2a2927',
  pin: '#101012',
  badge: '#0c0c0d',
  thumbBg: '#151618',
  vignette: '#000000',
  mote: '#ffe6c0',
  labelHalo: '#0a0a0bd9',
  goal: '#5dff9a',
  goalSparks: '#d0ffe0',
  plate: '#ffb13b',
  gate: '#ffb13b',
  delayTrack: '#1a1208',
  delayPulse: '#ffb13b',
  delayHead: '#fff0cf',
  glass: '#d6eef5',
  glassShine: '#ffffff',
  fan: '#cfe3f0',
  belt: '#8e8c86',
  beltTrack: '#0b0b0c',
  boardSeesaw: '#b9b6ae',
  portals: ['#ffb13b', '#6ff0d8'],
  portalSpark: '#fff0cf',
  star: '#ffcf5a',
  starShine: '#fff3c0',
  mutePad: '#0e0e0f',
  noBuild: '#ff6a3d',
  noBuildLabel: '#ff9a7a',
  spout: '#a8a59e',
  spoutThumb: '#e9e6df',
  scaffoldDash: '#e9f6ff',
  bounce: '#ffd27a',
  marbleShadow: 'rgba(0,0,0,0.55)',
  marbleCore: '#ffffff',
  marbleRim: '#7f7e7a',
  marbleGlint: '#ffffffcc',
  comet: '#ffe8d0',
  looper: '#e9e2d3',
  encoreBar: '#000',
  encoreText: '#ffd27a',
};

const MONO = 'ui-monospace, "SF Mono", "JetBrains Mono", Menlo, "DejaVu Sans Mono", monospace';
const mono = (spec) => `${spec} ${MONO}`;
const TAU = Math.PI * 2;
const AMBER = '#ffb13b';
const REC = '#ff3b30';
const ink = (a) => `rgba(236,226,204,${a})`;

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex2 = (v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
function mix(a, b, k) {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  return `#${hex2(r1 + (r2 - r1) * k)}${hex2(g1 + (g2 - g1) * k)}${hex2(b1 + (b2 - b1) * k)}`;
}
const alpha = (hex, a) => `rgba(${rgb(hex).join(',')},${a})`;
const now = () => (calm.matches ? 0 : performance.now() / 1000);

function rng(seed) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

const sprites = new Map();
function sprite(key, w, h, paint, scale = 4) {
  if (!sprites.has(key)) {
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(w * scale);
    cv.height = Math.ceil(h * scale);
    const g = cv.getContext('2d');
    g.scale(scale, scale);
    paint(g);
    sprites.set(key, cv);
  }
  return sprites.get(key);
}

function line(c, ax, ay, bx, by, width, color, cap = 'round') {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = cap;
  c.beginPath();
  c.moveTo(ax, ay);
  c.lineTo(bx, by);
  c.stroke();
}

/** Runs `body(L, up)` in a frame where the segment lies along +x from the origin; `up` is the local y sign facing the light. */
function along(c, ax, ay, bx, by, body) {
  const L = Math.hypot(bx - ax, by - ay) || 1;
  c.save();
  c.translate(ax, ay);
  c.rotate(Math.atan2(by - ay, bx - ax));
  body(L, bx >= ax ? -1 : 1);
  c.restore();
}

/** The unit normal of a segment that faces up, toward the overhead light. */
function upNormal(ax, ay, bx, by) {
  const L = Math.hypot(bx - ax, by - ay) || 1;
  let nx = -(by - ay) / L;
  let ny = (bx - ax) / L;
  if (ny > 0) {
    nx = -nx;
    ny = -ny;
  }
  return [nx, ny];
}

/** Brushed aluminium across a w×h box: a satin gradient with fine grain, for knobs, caps and clamps. */
function alu(c, y0, y1, dark = false) {
  const g = c.createLinearGradient(0, y0, 0, y1);
  const stops = dark ? ['#8d8b86', '#5a5955', '#3a3936', '#1c1c1b'] : ['#f1eee8', '#b9b6ae', '#8a8882', '#4a4946'];
  g.addColorStop(0, stops[0]);
  g.addColorStop(0.35, stops[1]);
  g.addColorStop(0.7, stops[2]);
  g.addColorStop(1, stops[3]);
  return g;
}

function screw(c, x, y, r) {
  const img = sprite(`screw${r}`, r * 2 + 4, r * 2 + 4, (g) => {
    const o = r + 1.5;
    g.fillStyle = 'rgba(0,0,0,.6)';
    g.beginPath();
    g.arc(o + 0.6, o + 1.2, r + 0.4, 0, TAU);
    g.fill();
    const gr = g.createRadialGradient(o - r * 0.4, o - r * 0.45, 0.2, o, o, r);
    gr.addColorStop(0, '#f3f0ea');
    gr.addColorStop(0.45, '#a8a59e');
    gr.addColorStop(1, '#3d3c39');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(o, o, r, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,.6)';
    g.lineWidth = 0.6;
    g.stroke();
    g.fillStyle = '#242321';
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.3;
      g.lineTo(o + Math.cos(a) * r * 0.42, o + Math.sin(a) * r * 0.42);
    }
    g.fill();
  });
  c.drawImage(img, x - r - 1.5, y - r - 1.5, r * 2 + 4, r * 2 + 4);
}

/** A small panel LED, lit or dark. */
function led(c, x, y, col, on, r = 2.6) {
  const img = sprite(`led${col}${on}${r}`, r * 8, r * 8, (g) => {
    const o = r * 4;
    if (on) {
      const halo = g.createRadialGradient(o, o, r * 0.5, o, o, r * 4);
      halo.addColorStop(0, alpha(col, 0.55));
      halo.addColorStop(1, alpha(col, 0));
      g.fillStyle = halo;
      g.fillRect(0, 0, o * 2, o * 2);
    }
    g.fillStyle = '#060606';
    g.beginPath();
    g.arc(o, o, r + 0.8, 0, TAU);
    g.fill();
    const b = g.createRadialGradient(o - r * 0.3, o - r * 0.35, 0, o, o, r);
    b.addColorStop(0, on ? '#ffffff' : mix(col, '#000000', 0.55));
    b.addColorStop(0.45, on ? col : mix(col, '#000000', 0.7));
    b.addColorStop(1, mix(col, '#000000', on ? 0.45 : 0.82));
    g.fillStyle = b;
    g.beginPath();
    g.arc(o, o, r, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.55)';
    g.beginPath();
    g.arc(o - r * 0.35, o - r * 0.4, r * 0.3, 0, TAU);
    g.fill();
  });
  c.drawImage(img, x - r * 4, y - r * 4, r * 8, r * 8);
}

/** Screen-printed text: a mono caption with a dark drop under it, the way the panel legends are printed. `fit` squeezes it into that width. */
function print(c, text, x, y, color, size = 8.5, align = 'left', weight = 700, fit) {
  c.font = mono(`${weight} ${size}px`);
  c.textAlign = align;
  c.letterSpacing = `${Math.max(0.6, size * 0.16).toFixed(1)}px`;
  c.fillStyle = 'rgba(0,0,0,.75)';
  c.fillText(text, x, y + 1, fit);
  c.fillStyle = color;
  c.fillText(text, x, y, fit);
  c.letterSpacing = '0px';
  c.textAlign = 'left';
}

// ---------- the panel, its light and the rails' shadows ----------

let panelCanvas = null;
function panel() {
  if (panelCanvas) return panelCanvas;
  const S = 2;
  const off = document.createElement('canvas');
  off.width = W * S;
  off.height = H * S;
  const g = off.getContext('2d');
  g.scale(S, S);
  const base = g.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, '#1e1f21');
  base.addColorStop(1, '#121315');
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);
  const rand = rng(17);
  g.lineWidth = 0.6;
  for (const [tone, n] of [['rgba(255,255,255,', 900], ['rgba(0,0,0,', 1100]]) {
    for (let i = 0; i < n; i++) {
      const y = rand() * H;
      const x = rand() * W - 60;
      const len = 30 + rand() * 220;
      g.strokeStyle = `${tone}${tone.includes('255') ? 0.012 + rand() * 0.02 : 0.03 + rand() * 0.05})`;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + len, y + (rand() - 0.5) * 0.6);
      g.stroke();
    }
  }
  const light = g.createRadialGradient(W * 0.48, -60, 20, W * 0.48, -60, 720);
  light.addColorStop(0, 'rgba(255,226,180,0.15)');
  light.addColorStop(0.5, 'rgba(255,210,160,0.04)');
  light.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = light;
  g.fillRect(0, 0, W, H);
  g.fillStyle = ink(0.055);
  for (let x = 20; x < W; x += 20) for (let y = 20; y < H; y += 20) if (x % 100 || y % 100) g.fillRect(x - 0.5, y - 0.5, 1, 1);
  g.fillStyle = ink(0.15);
  for (let x = 100; x < W; x += 100) {
    for (let y = 100; y < H; y += 100) {
      g.fillRect(x - 3.5, y - 0.5, 7, 1);
      g.fillRect(x - 0.5, y - 3.5, 1, 7);
    }
  }
  g.strokeStyle = ink(0.035);
  g.lineWidth = 1;
  g.beginPath();
  for (let x = 100; x < W; x += 100) {
    g.moveTo(x + 0.5, 0);
    g.lineTo(x + 0.5, H);
  }
  for (let y = 100; y < H; y += 100) {
    g.moveTo(0, y + 0.5);
    g.lineTo(W, y + 0.5);
  }
  g.stroke();
  g.fillStyle = ink(0.2);
  for (let x = 10; x < W; x += 10) g.fillRect(x - 0.3, 0, 0.6, x % 100 === 0 ? 7 : x % 50 === 0 ? 4.5 : 2.5);
  for (let y = 10; y < H; y += 10) g.fillRect(0, y - 0.3, y % 100 === 0 ? 7 : y % 50 === 0 ? 4.5 : 2.5, 0.6);
  g.font = mono('600 7px');
  g.letterSpacing = '1px';
  g.fillStyle = ink(0.22);
  for (let x = 100; x < W; x += 100) g.fillText(String(x), x + 3, 12);
  for (let y = 100; y < H; y += 100) g.fillText(String(y), 9, y - 3);
  g.textAlign = 'right';
  g.fillStyle = ink(0.17);
  g.font = mono('600 7.5px');
  g.letterSpacing = '2px';
  g.fillText('OVERDUB OD-4 · MARBLE TAPE MACHINE · SIDE A', W - 12, H - 9);
  const vig = g.createRadialGradient(W / 2, H * 0.45, H * 0.35, W / 2, H * 0.5, W * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.5)');
  g.fillStyle = vig;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(0,0,0,.8)';
  g.lineWidth = 4;
  g.strokeRect(0, 0, W, H);
  panelCanvas = off;
  return off;
}

const railW = (thumb) => WALL_H * (thumb ? 5 : 2) + 3;

function backdrop(c, lv, thumb) {
  const w = railW(thumb);
  layer(c, 'st-backdrop', `studio|${JSON.stringify([lv.spout, lv.goal, lv.walls, thumb])}`, (g, s) => {
    g.drawImage(panel(), 0, 0, W, H);
    const [lx, ly] = lightCentre(lv);
    const pool = g.createRadialGradient(lx, ly * 0.7, 20, lx, ly, 560);
    pool.addColorStop(0, 'rgba(255,214,160,.07)');
    pool.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = pool;
    g.fillRect(0, 0, W, H);
    g.save();
    g.shadowColor = 'rgba(0,0,0,.8)';
    g.shadowBlur = 7 * s;
    g.shadowOffsetX = 2 * s;
    g.shadowOffsetY = 5 * s;
    g.strokeStyle = '#000';
    g.lineCap = 'round';
    g.lineWidth = w;
    g.beginPath();
    for (const [ax, ay, bx, by] of lv.walls) {
      g.moveTo(ax, ay);
      g.lineTo(bx, by);
    }
    g.stroke();
    g.restore();
  });
}

/** Rubber-coated rails in passes, so where two rails meet their sleeves run together. */
function rails(g, list, w, tint = null) {
  const k = w / 11;
  const pass = (width, color, d = 0) => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    for (const [ax, ay, bx, by] of list) {
      const [nx, ny] = upNormal(ax, ay, bx, by);
      g.moveTo(ax + nx * d, ay + ny * d);
      g.lineTo(bx + nx * d, by + ny * d);
    }
    g.stroke();
  };
  g.lineCap = 'round';
  pass(w, tint ? tint[0] : '#060607');
  pass(w - 2 * k, tint ? tint[1] : '#3e3f43');
  pass(4.5 * k, tint ? tint[2] : '#2d2e31', -1.6 * k);
  pass(2.2 * k, tint ? tint[3] : '#74767c', 1.9 * k);
  pass(0.8 * k, tint ? tint[4] : 'rgba(255,248,235,0.5)', 2.6 * k);
}

function walls(c, list, thumb) {
  const w = railW(thumb);
  layer(c, 'st-walls', `studio|${JSON.stringify([list, thumb])}`, (g) => {
    rails(g, list, w);
    if (thumb) return;
    const ends = [];
    for (const [ax, ay, bx, by] of list) {
      for (const [x, y] of [[ax, ay], [bx, by]]) {
        if (x <= 1 || y <= 1 || x >= W - 1 || y >= H - 1) continue;
        if (!ends.some(([ex, ey]) => Math.hypot(ex - x, ey - y) < 6)) ends.push([x, y]);
      }
    }
    for (const [x, y] of ends) screw(g, x, y, 4.6);
  });
}

// ---------- board pieces ----------

const zones = new Map();
/** A taped-off patch: faint hatching inside a border of orange gaffer tape, painted once per zone size. */
function taped(w, h) {
  const key = `${w}x${h}|${theme.colors.noBuild}`;
  if (!zones.has(key)) {
    if (zones.size > 40) zones.clear();
    const S = 2;
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(w * S);
    cv.height = Math.ceil(h * S);
    const c = cv.getContext('2d');
    c.scale(S, S);
    const col = theme.colors.noBuild;
    c.fillStyle = 'rgba(6,6,7,.35)';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = alpha(col, 0.09);
    c.lineWidth = 1.2;
    c.beginPath();
    for (let d = -h; d < w; d += 9) {
      c.moveTo(d, h);
      c.lineTo(d + h, 0);
    }
    c.stroke();
    const b = 4;
    c.fillStyle = alpha(col, 0.55);
    c.fillRect(0, 0, w, b);
    c.fillRect(0, h - b, w, b);
    c.fillRect(0, b, b, h - 2 * b);
    c.fillRect(w - b, b, b, h - 2 * b);
    c.fillStyle = 'rgba(255,255,255,.12)';
    c.fillRect(0, 0, w, 1);
    c.fillRect(0, h - b, w, 1);
    c.fillStyle = 'rgba(0,0,0,.35)';
    const rand = rng(w * 31 + h);
    for (let x = 14; x < w - 8; x += 26 + rand() * 30) c.fillRect(x, 0, 0.8, b);
    for (let x = 20; x < w - 8; x += 26 + rand() * 30) c.fillRect(x, h - b, 0.8, b);
    zones.set(key, cv);
  }
  return zones.get(key);
}

function noBuild(c, z, labels) {
  c.drawImage(taped(z.w, z.h), z.x, z.y, z.w, z.h);
  labels.push({ text: 'NO PARTS HERE', x: z.x + z.w - 8, y: z.y + z.h - 9, color: theme.colors.noBuildLabel, font: '600 10px system-ui', align: 'right', fit: z.w - 16 });
}

const ladders = new Map();
/** A goal's stereo meter: every segment lit (`lit`) or dark, pre-drawn per goal size. */
function ladder(w, h, lit, thumb) {
  const key = `${w}x${h}|${lit}|${thumb}`;
  if (!ladders.has(key)) {
    if (ladders.size > 60) ladders.clear();
    const S = 3;
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(w * S);
    cv.height = Math.ceil(h * S);
    const c = cv.getContext('2d');
    c.scale(S, S);
    for (const s of segments(w, h, thumb)) {
      const col = s.f > 0.86 ? REC : s.f > 0.66 ? AMBER : theme.colors.goal;
      if (lit) {
        c.shadowColor = col;
        c.shadowBlur = 5 * S;
      }
      c.fillStyle = lit ? col : alpha(col, 0.1);
      c.fillRect(s.x, s.y, s.w, s.h);
      c.shadowBlur = 0;
      if (lit) {
        c.fillStyle = 'rgba(255,255,255,.45)';
        c.fillRect(s.x, s.y, s.w, Math.min(1, s.h / 3));
      }
    }
    ladders.set(key, cv);
  }
  return ladders.get(key);
}

/** The meter's segments in goal-local coords, each with `f`, how far up the scale it sits. */
function segments(w, h, thumb) {
  const pad = thumb ? 8 : 5;
  const out = [];
  if (w > h * 1.25) {
    const rows = h >= 26 ? 2 : 1;
    const gap = thumb ? 5 : 3;
    const rh = Math.min(thumb ? 18 : 9, (h - 2 * pad - gap * (rows - 1)) / rows);
    const y0 = h / 2 - (rows * rh + gap * (rows - 1)) / 2;
    const sw = thumb ? 10 : 5;
    const sg = thumb ? 5 : 2.5;
    const n = Math.max(3, Math.floor((w - 2 * pad + sg) / (sw + sg)));
    const x0 = (w - (n * sw + (n - 1) * sg)) / 2;
    for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) out.push({ x: x0 + i * (sw + sg), y: y0 + r * (rh + gap), w: sw, h: rh, f: (i + 0.5) / n, axis: 'x' });
  } else {
    const cols = w >= 34 ? 2 : 1;
    const gap = thumb ? 6 : 4;
    const cw = Math.min(thumb ? 30 : 16, (w - 2 * pad - gap * (cols - 1)) / cols);
    const x0 = w / 2 - (cols * cw + gap * (cols - 1)) / 2;
    const sh = thumb ? 7 : 3.2;
    const sg = thumb ? 5 : 2.4;
    const n = Math.max(3, Math.floor((h - 2 * pad + sg) / (sh + sg)));
    const y1 = h - (h - (n * sh + (n - 1) * sg)) / 2;
    for (let col = 0; col < cols; col++) for (let i = 0; i < n; i++) out.push({ x: x0 + col * (cw + gap), y: y1 - (i + 1) * sh - i * sg, w: cw, h: sh, f: (i + 0.5) / n, axis: 'y' });
  }
  return out;
}

/** The goal as MASTER OUT: a recessed stereo meter that idles on a low signal and peaks once the marble is in. */
function goal(c, g, { reached, thumb }, labels) {
  const t = thumb ? 0 : now();
  const wide = g.w > g.h * 1.25;
  c.save();
  c.fillStyle = 'rgba(0,0,0,.55)';
  c.beginPath();
  c.roundRect(g.x + 2, g.y + 4, g.w, g.h, 4);
  c.fill();
  const well = c.createLinearGradient(0, g.y, 0, g.y + g.h);
  well.addColorStop(0, '#050505');
  well.addColorStop(1, '#14130f');
  c.fillStyle = well;
  c.beginPath();
  c.roundRect(g.x, g.y, g.w, g.h, 4);
  c.fill();
  if (reached) {
    c.fillStyle = alpha(theme.colors.goal, 0.1);
    c.fill();
  }
  const signal = thumb ? 0.72 : reached ? 0.86 + 0.14 * Math.abs(Math.sin(t * 7.1)) : 0.22 + 0.16 * Math.abs(Math.sin(t * 4.3) * Math.sin(t * 1.7 + 1));
  c.drawImage(ladder(g.w, g.h, false, thumb), g.x, g.y, g.w, g.h);
  const lit = ladder(g.w, g.h, true, thumb);
  const S = lit.width / g.w;
  if (wide) {
    const lw = g.w * signal;
    c.drawImage(lit, 0, 0, lw * S, lit.height, g.x, g.y, lw, g.h);
  } else {
    const lh = g.h * signal;
    c.drawImage(lit, 0, (g.h - lh) * S, lit.width, lh * S, g.x, g.y + g.h - lh, g.w, lh);
  }
  const glare = c.createLinearGradient(0, g.y, 0, g.y + g.h);
  glare.addColorStop(0, 'rgba(255,255,255,.1)');
  glare.addColorStop(0.4, 'rgba(255,255,255,0)');
  c.fillStyle = glare;
  c.beginPath();
  c.roundRect(g.x, g.y, g.w, g.h, 4);
  c.fill();
  const f = thumb ? 6 : 3;
  c.lineWidth = f;
  c.strokeStyle = '#070707';
  c.beginPath();
  c.roundRect(g.x - f / 2, g.y - f / 2, g.w + f, g.h + f, 5);
  c.stroke();
  c.lineWidth = f * 0.55;
  c.strokeStyle = reached ? mix(theme.colors.goal, '#8a8882', 0.35) : '#6d6b66';
  c.stroke();
  c.restore();
  if (thumb) return;
  labels.push({ master: g, lit: reached });
}

/** A patch-bay jack: a knurled nut round a socket whose ring LEDs chase in or out. */
function portal(c, [x, y], col, end, thumb) {
  const r = PORTAL_R + (thumb ? 4 : 0);
  const t = thumb ? 0 : now();
  const img = sprite(`jack${r}`, r * 2 + 16, r * 2 + 16, (g) => {
    const o = r + 8;
    g.fillStyle = 'rgba(0,0,0,.6)';
    g.beginPath();
    g.arc(o + 1.5, o + 3, r + 5, 0, TAU);
    g.fill();
    const nut = g.createLinearGradient(o - r, o - r - 5, o + r, o + r + 5);
    nut.addColorStop(0, '#f1eee8');
    nut.addColorStop(0.45, '#8a8882');
    nut.addColorStop(1, '#2e2d2b');
    g.fillStyle = nut;
    g.beginPath();
    g.arc(o, o, r + 5, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,.35)';
    g.lineWidth = 0.6;
    g.beginPath();
    for (let k = 0; k < 36; k++) {
      const a = (k / 36) * TAU;
      g.moveTo(o + Math.cos(a) * (r + 3), o + Math.sin(a) * (r + 3));
      g.lineTo(o + Math.cos(a) * (r + 5), o + Math.sin(a) * (r + 5));
    }
    g.stroke();
    const hole = g.createRadialGradient(o, o - 2, 1, o, o, r);
    hole.addColorStop(0, '#000');
    hole.addColorStop(0.8, '#0b0b0c');
    hole.addColorStop(1, '#242426');
    g.fillStyle = hole;
    g.beginPath();
    g.arc(o, o, r, 0, TAU);
    g.fill();
  });
  c.drawImage(img, x - r - 8, y - r - 8, r * 2 + 16, r * 2 + 16);
  c.save();
  c.lineCap = 'round';
  c.strokeStyle = alpha(col, 0.22);
  c.lineWidth = 6;
  c.beginPath();
  c.arc(x, y, r - 3, 0, TAU);
  c.stroke();
  c.strokeStyle = col;
  c.lineWidth = 2;
  const dir = end === 'in' ? 1 : -1;
  for (let k = 0; k < 3; k++) {
    const a = dir * t * 2.2 + (k * TAU) / 3;
    c.beginPath();
    c.arc(x, y, r - 3, a, a + 1.1);
    c.stroke();
  }
  c.fillStyle = alpha(col, 0.85);
  c.beginPath();
  c.arc(x, y, thumb ? 5 : 3, 0, TAU);
  c.fill();
  c.restore();
}

function star(c, st, { got, thumb }) {
  const r = STAR_R + (thumb ? 5 : 0);
  if (got) {
    c.strokeStyle = 'rgba(255,207,90,.3)';
    c.lineWidth = 1;
    c.setLineDash([1, 3]);
    c.beginPath();
    c.arc(st.x, st.y, r + 8, 0, TAU);
    c.stroke();
    c.setLineDash([]);
    return;
  }
  const t = thumb ? 0 : now();
  const S = r * 2 + 36;
  const img = sprite(`star${r}`, S, S, (g) => {
    const o = S / 2;
    const halo = g.createRadialGradient(o, o, 2, o, o, o);
    halo.addColorStop(0, 'rgba(255,207,90,.45)');
    halo.addColorStop(1, 'rgba(255,170,60,0)');
    g.fillStyle = halo;
    g.fillRect(0, 0, S, S);
    g.strokeStyle = 'rgba(255,214,110,.4)';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(o, o, r + 5, 0, TAU);
    g.stroke();
    g.setLineDash([1, 3]);
    g.beginPath();
    g.arc(o, o, r + 8.5, 0, TAU);
    g.stroke();
    g.setLineDash([]);
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 ? r * 0.45 : r;
      g.lineTo(o + Math.cos(a) * rr, o + Math.sin(a) * rr);
    }
    g.closePath();
    const fill = g.createLinearGradient(o - r, o - r, o + r, o + r);
    fill.addColorStop(0, '#fff3c0');
    fill.addColorStop(0.45, '#ffcf5a');
    fill.addColorStop(1, '#b07610');
    g.fillStyle = fill;
    g.shadowColor = '#ffcf5a';
    g.shadowBlur = 10;
    g.fill();
    g.shadowBlur = 0;
    g.strokeStyle = '#5a3a05';
    g.lineWidth = 0.8;
    g.stroke();
  });
  c.drawImage(img, st.x - S / 2, st.y - S / 2 + (thumb ? 0 : Math.sin(t * 2) * 0.8), S, S);
}

/** A pressure plate as a rubber pad whose strip lights amber while it's held down. */
function plate(c, p, { on }, labels) {
  c.save();
  if (on) {
    const glow = c.createRadialGradient(p.x + p.w / 2, p.y + p.h, 2, p.x + p.w / 2, p.y + p.h, p.w * 0.85);
    glow.addColorStop(0, 'rgba(255,170,60,.4)');
    glow.addColorStop(1, 'rgba(255,170,60,0)');
    c.fillStyle = glow;
    c.fillRect(p.x - 30, p.y - 30, p.w + 60, p.h + 50);
  }
  c.fillStyle = 'rgba(0,0,0,.55)';
  c.beginPath();
  c.roundRect(p.x + 1, p.y + 3, p.w, p.h, 4);
  c.fill();
  const pad = c.createLinearGradient(0, p.y, 0, p.y + p.h);
  pad.addColorStop(0, on ? '#4d3310' : '#2a2824');
  pad.addColorStop(1, on ? '#241705' : '#151411');
  c.fillStyle = pad;
  c.beginPath();
  c.roundRect(p.x, p.y, p.w, p.h, 4);
  c.fill();
  c.strokeStyle = on ? 'rgba(255,200,120,.5)' : 'rgba(255,255,255,.1)';
  c.lineWidth = 1;
  c.stroke();
  c.fillStyle = on ? 'rgba(255,200,120,.16)' : 'rgba(255,255,255,.05)';
  for (let x = p.x + 6; x < p.x + p.w - 4; x += 4) c.fillRect(x, p.y + 3, 1, p.h - 10);
  const sy = p.y + p.h - 5;
  if (on) {
    c.fillStyle = 'rgba(255,177,59,.35)';
    c.fillRect(p.x + 2, sy - 2, p.w - 4, 6);
  }
  c.fillStyle = on ? '#ffd27a' : 'rgba(255,177,59,.35)';
  c.beginPath();
  c.roundRect(p.x + 4, sy, p.w - 8, 2.5, 1.2);
  c.fill();
  c.restore();
  labels.push({ key: p.id, x: p.x + p.w / 2, y: p.y - 10, lit: on });
}

/** A toggle plate's latch as a bat-handle switch on a hex nut, printed OFF and ON either side: thrown right, LED lit, while flipped on. */
function latch(c, p, { on, scale = 1 }, labels) {
  const [cx, cy] = latchAt(p);
  c.save();
  grow(c, cx, cy, scale);
  print(c, 'OFF', cx - 9, cy + 7, on ? 'rgba(255,236,200,.35)' : 'rgba(255,236,200,.9)', 6, 'right');
  print(c, 'ON', cx + 9, cy + 7, on ? '#ffd27a' : 'rgba(255,236,200,.35)', 6, 'left');
  c.fillStyle = 'rgba(0,0,0,.6)';
  c.beginPath();
  for (let k = 0; k < 6; k++) c.lineTo(cx + 1 + Math.cos((k * TAU) / 6) * 5, cy + 5 + Math.sin((k * TAU) / 6) * 5);
  c.fill();
  const nut = c.createLinearGradient(0, cy - 2, 0, cy + 8);
  nut.addColorStop(0, '#d9dce2');
  nut.addColorStop(1, '#5d6068');
  c.fillStyle = nut;
  c.beginPath();
  for (let k = 0; k < 6; k++) c.lineTo(cx + Math.cos((k * TAU) / 6) * 5, cy + 3 + Math.sin((k * TAU) / 6) * 5);
  c.fill();
  const tx = cx + (on ? 8 : -8);
  c.lineCap = 'round';
  c.strokeStyle = 'rgba(0,0,0,.7)';
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(cx + 1, cy + 4);
  c.lineTo(tx + 1, cy - 8);
  c.stroke();
  c.strokeStyle = '#eef0f4';
  c.lineWidth = 2.6;
  c.beginPath();
  c.moveTo(cx, cy + 3);
  c.lineTo(tx, cy - 9);
  c.stroke();
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.arc(tx, cy - 9, 2.4, 0, TAU);
  c.fill();
  const lx = cx + 18;
  if (on) {
    const g = c.createRadialGradient(lx, cy - 4, 0.5, lx, cy - 4, 8);
    g.addColorStop(0, 'rgba(90,255,150,.7)');
    g.addColorStop(1, 'rgba(90,255,150,0)');
    c.fillStyle = g;
    c.fillRect(lx - 8, cy - 12, 16, 16);
  }
  c.fillStyle = on ? '#8dffb0' : '#1c3324';
  c.beginPath();
  c.arc(lx, cy - 4, 2.2, 0, TAU);
  c.fill();
  c.restore();
  labels.push({ text: '⇄', x: p.x + p.w / 2 + 11, y: p.y - 5, color: on ? '#ffd27a' : 'rgba(255,177,59,.7)', font: '700 15px system-ui' });
}

function mute(c, m, { t, at, thumb }, labels) {
  const col = theme.colors.takes[m.take % theme.colors.takes.length];
  const done = at >= 0 && t >= at;
  const flash = done ? Math.max(0, 1 - (t - at) / 40) : 0;
  c.save();
  c.fillStyle = 'rgba(0,0,0,.5)';
  c.beginPath();
  c.roundRect(m.x + 2, m.y + 4, m.w, m.h, 6);
  c.fill();
  const pad = c.createLinearGradient(0, m.y, 0, m.y + m.h);
  pad.addColorStop(0, '#2c2b29');
  pad.addColorStop(1, '#151514');
  c.fillStyle = pad;
  c.beginPath();
  c.roundRect(m.x, m.y, m.w, m.h, 6);
  c.fill();
  if (done) {
    c.fillStyle = alpha(col, 0.14 + flash * 0.3);
    c.fill();
  }
  c.lineWidth = thumb ? 4 : 1.4;
  c.strokeStyle = done || thumb ? col : alpha(col, 0.6);
  c.setLineDash(done || thumb ? [] : [4, 3]);
  c.beginPath();
  c.roundRect(m.x + 3, m.y + 3, m.w - 6, m.h - 6, 4);
  c.stroke();
  c.setLineDash([]);
  const s = thumb ? Math.min(m.w, m.h) / 44 : Math.min(1.1, Math.min(m.w, m.h) / 42);
  c.translate(m.x + m.w / 2, thumb ? m.y + m.h / 2 : m.y + 17 * s);
  c.scale(s, s);
  c.fillStyle = done ? col : alpha(col, 0.75);
  c.beginPath();
  c.moveTo(-14, -4);
  c.lineTo(-9, -4);
  c.lineTo(-2, -10);
  c.lineTo(-2, 10);
  c.lineTo(-9, 4);
  c.lineTo(-14, 4);
  c.closePath();
  c.fill();
  c.strokeStyle = done ? col : alpha(col, 0.75);
  c.lineWidth = 2.6;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(4, -6);
  c.lineTo(14, 6);
  c.moveTo(14, -6);
  c.lineTo(4, 6);
  c.stroke();
  c.restore();
  if (!thumb) labels.push({ text: `MUTE ${m.take + 1}`, x: m.x + m.w / 2, y: m.y + 42, color: col, font: '700 11px system-ui', align: 'center' });
}

/** A gate as a long fader: its cap fills the slot while shut and slides back to one end when it opens. */
function gate(c, [ax, ay, bx, by], { open }) {
  along(c, ax, ay, bx, by, (L, up) => {
    const h = WALL_H + 1.5;
    c.fillStyle = 'rgba(0,0,0,.5)';
    c.beginPath();
    c.roundRect(-3 + 2, -h - 1 + 4, L + 6, 2 * h + 2, h);
    c.fill();
    c.fillStyle = '#070707';
    c.beginPath();
    c.roundRect(-3, -h - 1, L + 6, 2 * h + 2, h + 1);
    c.fill();
    c.fillStyle = 'rgba(255,177,59,.35)';
    c.fillRect(2, -0.5, L - 4, 1);
    const cap = open ? Math.min(14, L * 0.3) : L;
    const body = c.createLinearGradient(0, up * h, 0, -up * h);
    body.addColorStop(0, '#ffe2a6');
    body.addColorStop(0.35, '#e0952c');
    body.addColorStop(1, '#6e3f08');
    c.fillStyle = body;
    c.beginPath();
    c.roundRect(-1, -h + 0.5, cap + 2, 2 * h - 1, h - 1);
    c.fill();
    c.fillStyle = 'rgba(40,20,0,.35)';
    for (let x = 6; x < cap - 4; x += 3.5) if (Math.abs(x - L / 2) > 7) c.fillRect(x, -h + 2.5, 0.8, 2 * h - 5);
    c.fillStyle = 'rgba(255,255,255,.35)';
    c.fillRect(3, up < 0 ? -h + 1.2 : h - 2.2, Math.max(0, cap - 4), 1);
    if (!open) {
      c.fillStyle = '#0a0a0a';
      c.beginPath();
      c.roundRect(L / 2 - 5.5, -4.5, 11, 9, 2.5);
      c.fill();
    }
    led(c, L / 2, 0, open ? '#5dff8a' : REC, true, 2.4);
  });
}

/** A delay gate's tape loop: a press enters at the plate end as an amber signal and flips the gate at the far end. */
function gateDelay(c, [ax, ay, bx, by], delay, held) {
  along(c, ax, ay, bx, by, (L) => {
    c.fillStyle = 'rgba(26,18,8,.85)';
    c.fillRect(0, -3, L, 6);
    c.fillStyle = 'rgba(120,80,40,.5)';
    c.fillRect(0, -3, L, 1);
    c.fillRect(0, 2, L, 1);
    const steps = delay / 30;
    c.fillStyle = ink(0.45);
    for (let k = 0; k <= steps; k++) c.fillRect((L * k) / steps - 0.5, -5.5, 1, 11);
    if (!held) return;
    c.lineCap = 'round';
    let run = -1;
    for (let j = 0; j <= delay; j++) {
      const on = j < delay && held(j);
      if (on && run < 0) run = j;
      if (on || run < 0) continue;
      const s = (L * run) / delay;
      const e = (L * j) / delay;
      line(c, s, 0, e, 0, 10, 'rgba(255,177,59,.25)');
      line(c, s, 0, e, 0, 4, theme.colors.delayPulse);
      line(c, s, 0, e, 0, 1.2, theme.colors.delayHead);
      c.fillStyle = alu(c, -5, 5);
      c.beginPath();
      c.roundRect(e - 5, -5, 10, 10, [5, 5, 1, 1]);
      c.fill();
      led(c, e, -8, REC, true, 1.8);
      run = -1;
    }
  });
}

const cone = (r) =>
  sprite(`cone${r}`, r * 2 + 4, r * 2 + 4, (g) => {
    const o = r + 2;
    g.fillStyle = '#050505';
    g.beginPath();
    g.arc(o, o, r + 1, 0, TAU);
    g.fill();
    const surround = g.createRadialGradient(o - r * 0.3, o - r * 0.3, 0.5, o, o, r);
    surround.addColorStop(0, '#3a3a3a');
    surround.addColorStop(0.7, '#1b1b1b');
    surround.addColorStop(1, '#2d2d2d');
    g.fillStyle = surround;
    g.beginPath();
    g.arc(o, o, r, 0, TAU);
    g.fill();
    const body = g.createRadialGradient(o, o, r * 0.1, o, o, r * 0.78);
    body.addColorStop(0, '#0c0c0c');
    body.addColorStop(1, '#2a2a2a');
    g.fillStyle = body;
    g.beginPath();
    g.arc(o, o, r * 0.78, 0, TAU);
    g.fill();
    const cap = g.createRadialGradient(o - r * 0.12, o - r * 0.15, 0.2, o, o, r * 0.32);
    cap.addColorStop(0, '#d9d6cf');
    cap.addColorStop(1, '#4a4946');
    g.fillStyle = cap;
    g.beginPath();
    g.arc(o, o, r * 0.32, 0, TAU);
    g.fill();
  });

/** A fan as a speaker cabinet along its upwind edge, pushing sound-wave fronts through the zone. */
function fan(c, f, { on, thumb }, labels) {
  const AIR = theme.colors.fan;
  const len = Math.hypot(f.push[0], f.push[1]);
  const ux = f.push[0] / len;
  const uy = f.push[1] / len;
  const t = thumb ? 0 : now();
  c.save();
  c.fillStyle = on ? alpha(AIR, 0.05) : alpha(AIR, 0.02);
  c.fillRect(f.x, f.y, f.w, f.h);
  c.beginPath();
  c.rect(f.x, f.y, f.w, f.h);
  c.clip();
  const span = Math.abs(ux) * f.w + Math.abs(uy) * f.h;
  const across = Math.abs(uy) * f.w + Math.abs(ux) * f.h;
  const cx = f.x + f.w / 2;
  const cy = f.y + f.h / 2;
  const head = Math.atan2(uy, ux);
  c.lineCap = 'round';
  const lanes = Math.max(2, Math.round(across / 26));
  const fronts = Math.max(3, Math.round(span / 34));
  for (let k = 0; k < lanes; k++) {
    const off = ((k + 0.5) / lanes - 0.5) * across;
    const speed = on ? 70 + ((k * 37) % 30) : 0;
    for (let j = 0; j < fronts; j++) {
      const along = (((j + ((k * 0.37) % 1)) / fronts) * span + t * speed) % span;
      const fade = Math.sin((Math.PI * along) / span);
      const x = cx + ux * (along - span / 2) - uy * off;
      const y = cy + uy * (along - span / 2) + ux * off;
      const rr = 6 + (along / span) * 8;
      c.strokeStyle = alpha(AIR, (on ? 0.5 : 0.14) * fade);
      c.lineWidth = on ? 1.6 : 1.1;
      c.beginPath();
      c.arc(x - ux * rr, y - uy * rr, rr, head - 0.6, head + 0.6);
      c.stroke();
    }
  }
  c.restore();
  c.strokeStyle = on ? alpha(AIR, 0.45) : alpha(AIR, 0.18);
  c.setLineDash([2, 5]);
  c.lineWidth = 1.2;
  c.strokeRect(f.x + 0.5, f.y + 0.5, f.w - 1, f.h - 1);
  c.setLineDash([]);
  const vertical = Math.abs(ux) > Math.abs(uy);
  const d = thumb ? 22 : 16;
  const box = vertical ? { x: ux > 0 ? f.x : f.x + f.w - d, y: f.y, w: d, h: f.h } : { x: f.x, y: uy > 0 ? f.y : f.y + f.h - d, w: f.w, h: d };
  c.fillStyle = 'rgba(0,0,0,.5)';
  c.fillRect(box.x + 2, box.y + 3, box.w, box.h);
  const cab = vertical ? c.createLinearGradient(box.x, 0, box.x + box.w, 0) : c.createLinearGradient(0, box.y, 0, box.y + box.h);
  cab.addColorStop(0, '#2e2d2b');
  cab.addColorStop(1, '#141413');
  c.fillStyle = cab;
  c.fillRect(box.x, box.y, box.w, box.h);
  c.strokeStyle = 'rgba(255,255,255,.1)';
  c.lineWidth = 1;
  c.strokeRect(box.x + 0.5, box.y + 0.5, box.w - 1, box.h - 1);
  const edge = vertical ? box.h : box.w;
  const r = d / 2 - 2;
  const n = Math.max(1, Math.floor(edge / (d + 10)));
  const img = cone(r);
  const pump = on && !thumb ? 0.4 * Math.sin(t * 40) : 0;
  for (let i = 0; i < n; i++) {
    const s = ((i + 0.5) * edge) / n;
    const x = vertical ? box.x + box.w / 2 : box.x + s;
    const y = vertical ? box.y + s : box.y + box.h / 2;
    const rr = r + 2 + pump;
    c.drawImage(img, x - rr, y - rr, rr * 2, rr * 2);
  }
  if (!thumb) {
    led(c, vertical ? box.x + box.w / 2 : box.x + 8, vertical ? box.y + 8 : box.y + box.h / 2, on ? '#5dff8a' : '#ff3b30', on, 1.8);
    const lx = vertical && ux > 0 ? d + 5 : 5;
    labels.push({ text: f.when?.length ? `fan: ${f.when.join('+')}${on ? '' : ' (off)'}` : 'fan', x: f.x + lx, y: f.y + f.h - (!vertical && uy < 0 ? d + 6 : 7), color: on ? '#dcecf6' : '#8a969e', font: '600 10px system-ui', fit: f.w - lx - 5 });
  }
}

const capstan = (r) =>
  sprite(`capstan${r}`, r * 2 + 2, r * 2 + 2, (g) => {
    const o = r + 1;
    const gr = g.createRadialGradient(o - r * 0.35, o - r * 0.4, 0.2, o, o, r);
    gr.addColorStop(0, '#f1eee8');
    gr.addColorStop(0.5, '#9a978f');
    gr.addColorStop(1, '#3a3936');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(o, o, r, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,.45)';
    g.lineWidth = 0.5;
    g.beginPath();
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * TAU;
      g.moveTo(o + Math.cos(a) * r * 0.55, o + Math.sin(a) * r * 0.55);
      g.lineTo(o + Math.cos(a) * r, o + Math.sin(a) * r);
    }
    g.stroke();
    g.fillStyle = '#111';
    g.beginPath();
    g.arc(o, o, r * 0.28, 0, TAU);
    g.fill();
  });

/** A belt as a tape transport: a housing round a dark tape whose amber chevrons run toward the moving end, on capstans. */
function transport(c, s, m, { thumb = false, up = 0 } = {}) {
  const dir = Math.sign(s.belt) || 1;
  line(c, s.ax + 2 + up, s.ay + 5 + up, s.bx + 2 + up, s.by + 5 + up, 2 * PLANK_H + 9, 'rgba(0,0,0,.5)');
  along(c, s.ax, s.ay, s.bx, s.by, (L, u) => {
    const h = PLANK_H + 4;
    const body = c.createLinearGradient(0, u * h, 0, -u * h);
    body.addColorStop(0, m.hi);
    body.addColorStop(0.4, m.c);
    body.addColorStop(1, m.lo);
    c.fillStyle = '#070707';
    c.beginPath();
    c.roundRect(-h - 1, -h - 1, L + 2 * h + 2, 2 * h + 2, h + 1);
    c.fill();
    c.fillStyle = body;
    c.beginPath();
    c.roundRect(-h, -h, L + 2 * h, 2 * h, h);
    c.fill();
    c.fillStyle = '#0b0b0c';
    c.beginPath();
    c.roundRect(-h + 3, -h + 3, L + 2 * h - 6, 2 * h - 6, h - 3);
    c.fill();
    const gap = 9;
    const t = thumb ? 0 : now();
    const off = (t * Math.abs(s.belt) * 0.12) % gap;
    c.strokeStyle = AMBER;
    c.lineWidth = 1.5;
    c.lineJoin = 'round';
    c.beginPath();
    for (let d = 4 + (dir > 0 ? off : gap - off); d < L - 4; d += gap) {
      c.moveTo(d - 2 * dir, -2.4);
      c.lineTo(d + 1.5 * dir, 0);
      c.lineTo(d - 2 * dir, 2.4);
    }
    c.stroke();
    const img = capstan(5.5);
    const spin = (t * s.belt) / 40;
    for (const x of [0, L]) {
      c.save();
      c.translate(x, 0);
      c.rotate(spin);
      c.drawImage(img, -6.5, -6.5, 13, 13);
      c.restore();
    }
  });
}

function belt(c, seg) {
  transport(c, seg, { c: '#8e8c86', hi: '#e4e1da', lo: '#3a3936' });
}

/** Scaffolding as a rail anodised in take 1's colour, fading to a dashed outline once it has gone. */
function scaffold(c, list = [], { present, color, text, thumb }) {
  const col = color.slice(0, 7);
  const w = railW(thumb);
  if (present) {
    c.save();
    for (const [ax, ay, bx, by] of list) line(c, ax + 2, ay + 5, bx + 2, by + 5, w, 'rgba(0,0,0,.5)');
    rails(c, list, w, ['#060607', mix(col, '#000000', 0.5), mix(col, '#000000', 0.65), mix(col, '#ffffff', 0.15), 'rgba(255,255,255,.55)']);
    if (!thumb) {
      c.setLineDash([6, 8]);
      c.lineDashOffset = calm.matches ? 0 : -performance.now() / 80;
      for (const [ax, ay, bx, by] of list) line(c, ax, ay, bx, by, 1.2, alpha(theme.colors.scaffoldDash, 0.55), 'butt');
    }
    c.restore();
  } else {
    c.save();
    c.setLineDash([3, 6]);
    for (const [ax, ay, bx, by] of list) {
      const [nx, ny] = upNormal(ax, ay, bx, by);
      const o = w / 2;
      line(c, ax + nx * o, ay + ny * o, bx + nx * o, by + ny * o, 1.2, alpha(col, 0.5), 'butt');
      line(c, ax - nx * o, ay - ny * o, bx - nx * o, by - ny * o, 1.2, alpha(col, 0.5), 'butt');
    }
    c.restore();
  }
  if (thumb) return;
  for (const [ax, ay, bx, by] of list) {
    if (Math.hypot(bx - ax, by - ay) <= 80) continue;
    c.save();
    c.translate((ax + bx) / 2, (ay + by) / 2);
    let a = Math.atan2(by - ay, bx - ax);
    if (a > Math.PI / 2 || a < -Math.PI / 2) a += Math.PI;
    c.rotate(a);
    print(c, present ? text.toUpperCase() : `${text.toUpperCase()} · NOT NOW`, 0, -11, present ? mix(col, '#ffffff', 0.3) : alpha(col, 0.6), 8.5, 'center');
    c.restore();
  }
}

function glass(c, ta, { touches, broken, thumb }) {
  const [ax, ay, bx, by] = ta.wall;
  const hw = thumb ? 9 : 5;
  const rand = rng(ax * 7 + ay * 13 + bx * 17 + by);
  along(c, ax, ay, bx, by, (L) => {
    if (broken) {
      c.fillStyle = 'rgba(214,238,245,.3)';
      c.strokeStyle = 'rgba(230,248,255,.75)';
      c.lineWidth = 0.8;
      for (const [s, d] of [[0, 1], [L, -1]]) {
        c.beginPath();
        c.moveTo(s, -hw);
        c.lineTo(s + d * 11, -hw);
        c.lineTo(s + d * 6, -1);
        c.lineTo(s + d * 13, hw);
        c.lineTo(s, hw);
        c.closePath();
        c.fill();
        c.stroke();
      }
      if (!thumb) {
        c.lineWidth = 0.5;
        for (let k = 0; k < 18; k++) {
          const sx = 12 + rand() * (L - 24);
          const sy = -6 + rand() * 26;
          const sz = 1.5 + rand() * 3.2;
          const a = rand() * 6.28;
          c.fillStyle = `rgba(214,238,245,${0.15 + rand() * 0.3})`;
          c.strokeStyle = 'rgba(240,252,255,.35)';
          c.beginPath();
          c.moveTo(sx + Math.cos(a) * sz, sy + Math.sin(a) * sz);
          c.lineTo(sx + Math.cos(a + 2.3) * sz * 0.8, sy + Math.sin(a + 2.3) * sz * 0.8);
          c.lineTo(sx + Math.cos(a + 4.1) * sz * 0.6, sy + Math.sin(a + 4.1) * sz * 0.6);
          c.closePath();
          c.fill();
          c.stroke();
        }
        c.setLineDash([1, 6]);
        line(c, 0, 0, L, 0, 1, 'rgba(214,238,245,.3)', 'butt');
        c.setLineDash([]);
      }
    } else {
      const g = c.createLinearGradient(0, -hw, 0, hw);
      g.addColorStop(0, 'rgba(235,250,255,.5)');
      g.addColorStop(0.35, 'rgba(180,220,235,.14)');
      g.addColorStop(1, 'rgba(200,235,245,.32)');
      c.fillStyle = g;
      c.beginPath();
      c.roundRect(0, -hw, L, hw * 2, 2);
      c.fill();
      c.strokeStyle = 'rgba(214,238,245,.75)';
      c.lineWidth = 1;
      c.stroke();
      c.strokeStyle = 'rgba(255,255,255,.5)';
      c.lineWidth = 1.1;
      c.beginPath();
      for (const f of [0.22, 0.3, 0.72]) {
        c.moveTo(L * f, hw - 1);
        c.lineTo(L * f + hw * 1.4, -hw + 1);
      }
      c.stroke();
      c.strokeStyle = 'rgba(255,255,255,.9)';
      c.lineWidth = 0.8;
      for (let k = 0; k < touches; k++) {
        const f = 0.3 + 0.4 * ((k * 0.618) % 1);
        c.beginPath();
        for (let j = 0; j < 6; j++) {
          const a = j * 1.1 + k;
          const r = 4 + ((j * 7 + k * 3) % 8);
          c.moveTo(L * f, 0);
          c.lineTo(L * f + Math.cos(a) * r, Math.sin(a) * Math.min(r, hw));
        }
        c.stroke();
      }
    }
    c.fillStyle = alu(c, -hw - 2.5, hw + 2.5);
    for (const s of [0, L]) {
      c.beginPath();
      c.roundRect(s - 3.5, -hw - 2.5, 7, 2 * hw + 5, 1.5);
      c.fill();
    }
  });
  if (thumb || broken) return;
  print(c, `GLASS ${touches}/${ta.need}`, Math.min(ax, bx) - 20, Math.min(ay, by) - 7, 'rgba(214,238,245,.88)', 8.5);
}

// ---------- parts ----------

const caps = new Map();
/** A take colour as an anodised fader cap: its body, a lit top edge and a deep underside. */
function capColor(hex) {
  const base = hex.slice(0, 7);
  if (!caps.has(base)) caps.set(base, { c: base, hi: mix(base, '#ffffff', 0.55), lo: mix(base, '#000000', 0.55) });
  return caps.get(base);
}

/** A part's cap: dimmer once its take is kept, and unlit grey while it can't go where it's held. */
function look(color, { locked = false, invalid = false } = {}) {
  const m = capColor(invalid ? '#5d5e62' : color);
  return locked ? { ...m, hi: mix(m.hi, m.c, 0.5), c: mix(m.c, '#000000', 0.1) } : m;
}

/** The glow under a held or hovered part: its track colour, or the clip warning while it can't be placed. */
function partGlow(c, s, color, { held = false, hover = false, invalid = false }, w = 2 * PLANK_H + 10) {
  if (!held && !hover) return;
  const col = invalid ? theme.colors.invalid : color.slice(0, 7);
  line(c, s.ax, s.ay, s.bx, s.by, w + 8, alpha(col, invalid ? 0.22 : 0.16));
  line(c, s.ax, s.ay, s.bx, s.by, w, alpha(col, invalid ? 0.5 : 0.35));
}

const lift = (l) => (l.held ? 5 : 0);

/** A fader cap along a segment: a dark slot, a ribbed cap lit from above and a white index line at its middle. */
function fader(c, s, m, { h = PLANK_H + 0.5, bend = null, up = 0, index = true, invalid = false } = {}) {
  line(c, s.ax + 2 + up, s.ay + 5 + up, s.bx + 2 + up, s.by + 5 + up, 2 * h + 3, 'rgba(0,0,0,.55)');
  if (bend) {
    strokeBent(c, s, bend, { width: 2 * h + 3, color: '#08080a' });
    strokeBent(c, s, bend, { width: 2 * h - 1, color: m.c });
    strokeBent(c, s, bend, { width: 1.2, color: alpha(m.hi, 0.9), oy: -h * 0.4 });
    return;
  }
  along(c, s.ax, s.ay, s.bx, s.by, (L, u) => {
    c.fillStyle = '#08080a';
    c.beginPath();
    c.roundRect(-1.5, -h - 1.5, L + 3, 2 * h + 3, h + 1);
    c.fill();
    const body = c.createLinearGradient(0, u * h, 0, -u * h);
    body.addColorStop(0, m.hi);
    body.addColorStop(0.38, m.c);
    body.addColorStop(1, m.lo);
    c.fillStyle = body;
    c.beginPath();
    c.roundRect(0, -h, L, 2 * h, h * 0.8);
    c.fill();
    c.fillStyle = 'rgba(0,0,0,.22)';
    for (let x = 7; x < L - 5; x += 3) if (!index || Math.abs(x - L / 2) > 7) c.fillRect(x, -h + 2.2, 0.8, 2 * h - 4.4);
    c.fillStyle = 'rgba(255,255,255,.38)';
    c.fillRect(3, u < 0 ? -h + 0.8 : h - 1.8, L - 6, 1);
    if (invalid) {
      c.strokeStyle = alpha(theme.colors.invalid, 0.9);
      c.lineWidth = 1.2;
      c.beginPath();
      for (let x = 4; x < L - 4; x += 7) {
        c.moveTo(x, h - 1);
        c.lineTo(x + 4, -h + 1);
      }
      c.stroke();
    }
    if (index) {
      c.fillStyle = invalid ? theme.colors.invalid : 'rgba(255,255,255,.95)';
      c.fillRect(L / 2 - 1, -h, 2, 2 * h);
    }
  });
}

function plank(c, p, color, l = {}) {
  const s = partSegment(p);
  const m = look(color, l);
  partGlow(c, s, color, l);
  strung(c, p, s, 2 * PLANK_H + 2, (bend) => fader(c, s, m, { bend, up: lift(l), invalid: l.invalid }));
}

const knob = (r) =>
  sprite(`knob${r}`, r * 2 + 8, r * 2 + 8, (g) => {
    const o = r + 4;
    g.fillStyle = 'rgba(0,0,0,.6)';
    g.beginPath();
    g.arc(o + 1.5, o + 3, r, 0, TAU);
    g.fill();
    const kg = g.createRadialGradient(o - r * 0.3, o - r * 0.4, 1, o, o, r);
    kg.addColorStop(0, '#5a5955');
    kg.addColorStop(1, '#141413');
    g.fillStyle = kg;
    g.beginPath();
    g.arc(o, o, r, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.13)';
    g.lineWidth = 0.6;
    g.beginPath();
    for (let k = 0; k < 28; k++) {
      const a = (k / 28) * TAU;
      g.moveTo(o + Math.cos(a) * r * 0.8, o + Math.sin(a) * r * 0.8);
      g.lineTo(o + Math.cos(a) * r * 0.97, o + Math.sin(a) * r * 0.97);
    }
    g.stroke();
    const top = g.createRadialGradient(o - r * 0.2, o - r * 0.3, 0.2, o, o, r * 0.62);
    top.addColorStop(0, '#d9d6cf');
    top.addColorStop(0.6, '#8a8882');
    top.addColorStop(1, '#3a3936');
    g.fillStyle = top;
    g.beginPath();
    g.arc(o, o, r * 0.62, 0, TAU);
    g.fill();
  });

/** A seesaw as a crossfader on a knurled pivot knob, with a pan-pot scale printed behind it. */
function crossfader(c, p, angle, m, { glow = null, board = false } = {}) {
  const [left, right] = seesawArms(p);
  const cs = Math.cos(angle);
  const sn = Math.sin(angle);
  const a0 = ((p.angle ?? 0) * Math.PI) / 180;
  c.strokeStyle = ink(0.26);
  c.lineWidth = 1;
  c.beginPath();
  for (let k = -5; k <= 5; k++) {
    const ang = a0 + (k / 5) * 0.45 + Math.PI / 2;
    const r0 = k % 5 === 0 ? 16 : 18.5;
    c.moveTo(p.x + Math.cos(ang) * r0, p.y + Math.sin(ang) * r0);
    c.lineTo(p.x + Math.cos(ang) * 23, p.y + Math.sin(ang) * 23);
  }
  c.stroke();
  const seg = { ax: p.x - cs * left, ay: p.y - sn * left, bx: p.x + cs * right, by: p.y + sn * right };
  if (glow) partGlow(c, seg, glow.color, glow);
  strung(c, p, seg, 2 * PLANK_H + 3, (bend) => {
    fader(c, seg, m, { h: PLANK_H + 1, bend, up: glow?.held ? 5 : 0, index: false, invalid: glow?.invalid });
    if (left === right || bend) return;
    const k = (left > right ? right : -left) * 0.62;
    c.save();
    c.translate(p.x + cs * k, p.y + sn * k);
    c.rotate(angle);
    c.fillStyle = '#070707';
    c.beginPath();
    c.roundRect(-9, PLANK_H + 1, 18, 7, 2);
    c.fill();
    c.fillStyle = alu(c, PLANK_H + 1.5, PLANK_H + 7.5, true);
    c.beginPath();
    c.roundRect(-8, PLANK_H + 1.5, 16, 5.5, 1.5);
    c.fill();
    c.restore();
  });
  c.drawImage(knob(board ? 10 : 9), p.x - (board ? 14 : 13), p.y - (board ? 14 : 13), board ? 28 : 26, board ? 28 : 26);
  const ig = angle - Math.PI / 2;
  line(c, p.x + Math.cos(ig) * 1.5, p.y + Math.sin(ig) * 1.5, p.x + Math.cos(ig) * 5.5, p.y + Math.sin(ig) * 5.5, 1.8, board ? AMBER : m.c);
}

function seesaw(c, p, color, l = {}) {
  crossfader(c, p, l.angle, look(color, l), { glow: l.held || l.hover ? { ...l, color } : l.invalid ? { invalid: true, color } : null });
}

function trampoline(c, p, color, l = {}) {
  const s = partSegment(p);
  const m = look(color, l);
  partGlow(c, s, color, l);
  strung(c, p, s, 2 * PLANK_H, (bend) => {
    const L = Math.hypot(s.bx - s.ax, s.by - s.ay);
    const flip = s.bx - s.ax < 0 ? -1 : 1;
    const nx = (-(s.by - s.ay) / L) * flip;
    const ny = ((s.bx - s.ax) / L) * flip;
    const at = (f, k) => [s.ax + (s.bx - s.ax) * f + nx * k, s.ay + (s.by - s.ay) * f + ny * k];
    const give = (f) => (bend ? bend(f) * flip : 0);
    const up = lift(l);
    line(c, ...at(0.05, 13).map((v, i) => v + (i ? 5 : 2) + up), ...at(0.95, 13).map((v, i) => v + (i ? 5 : 2) + up), 5, 'rgba(0,0,0,.5)');
    line(c, ...at(0.04, 13), ...at(0.96, 13), 4.5, '#0a0a0b');
    line(c, ...at(0.04, 12.6), ...at(0.96, 12.6), 2.5, '#4a4b4f');
    line(c, ...at(0.04, 12), ...at(0.96, 12), 0.8, 'rgba(255,248,235,.4)');
    c.strokeStyle = '#b9b6ae';
    c.lineWidth = 1.3;
    c.lineJoin = 'round';
    for (const f of [0.22, 0.5, 0.78]) {
      const top = give(f) + 3;
      c.beginPath();
      for (let i = 0; i <= 6; i++) c.lineTo(...at(f + (i % 2 ? 0.04 : -0.04), top + ((11 - top) * i) / 6));
      c.stroke();
    }
    for (const f of [0.07, 0.93]) line(c, ...at(f, give(f)), ...at(f, 13), 2.6, '#2a2a2c');
    fader(c, s, m, { bend, up, index: false, invalid: l.invalid });
  });
}

function conveyor(c, p, color, l = {}) {
  const s = partSegment(p);
  partGlow(c, s, color, l, 2 * PLANK_H + 16);
  transport(c, s, look(color, l), { up: lift(l) });
}

const skirt = (r) =>
  sprite(`skirt${r}`, r * 2 + 4, r * 2 + 4, (g) => {
    const o = r + 2;
    g.fillStyle = '#060606';
    g.beginPath();
    g.arc(o, o, r + 1, 0, TAU);
    g.fill();
    const sk = g.createRadialGradient(o - r * 0.3, o - r * 0.4, 0.5, o, o, r);
    sk.addColorStop(0, '#4a4946');
    sk.addColorStop(1, '#111110');
    g.fillStyle = sk;
    g.beginPath();
    g.arc(o, o, r, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.14)';
    g.lineWidth = 0.7;
    g.beginPath();
    for (let k = 0; k < 40; k++) {
      const a = (k / 40) * TAU;
      g.moveTo(o + Math.cos(a) * (r - 3), o + Math.sin(a) * (r - 3));
      g.lineTo(o + Math.cos(a) * (r - 0.6), o + Math.sin(a) * (r - 0.6));
    }
    g.stroke();
  });

/** A bumper as a big rotary knob: a knurled skirt, a cap in the track colour and a pointer that flashes when it kicks. */
function bumper(c, p, color, l = {}) {
  const r = PART_TYPES.bumper.r;
  const m = look(color, l);
  const up = lift(l);
  c.fillStyle = 'rgba(0,0,0,.55)';
  c.beginPath();
  c.arc(p.x + 2 + up, p.y + 5 + up, r + 1, 0, TAU);
  c.fill();
  if (l.held || l.hover || l.lit) {
    const col = l.invalid ? theme.colors.invalid : m.c;
    const g = c.createRadialGradient(p.x, p.y, r, p.x, p.y, r + (l.lit ? 16 : 10));
    g.addColorStop(0, alpha(col, l.lit ? 0.8 : 0.5));
    g.addColorStop(1, alpha(col, 0));
    c.fillStyle = g;
    c.beginPath();
    c.arc(p.x, p.y, r + 16, 0, TAU);
    c.fill();
  }
  c.drawImage(skirt(r), p.x - r - 2, p.y - r - 2, r * 2 + 4, r * 2 + 4);
  const cap = c.createRadialGradient(p.x - 3, p.y - 4, 0.5, p.x, p.y, r - 3);
  cap.addColorStop(0, l.lit ? '#ffffff' : m.hi);
  cap.addColorStop(0.55, l.lit ? m.hi : m.c);
  cap.addColorStop(1, m.lo);
  c.fillStyle = cap;
  c.beginPath();
  c.arc(p.x, p.y, r - 3.5, 0, TAU);
  c.fill();
  if (l.invalid) {
    c.strokeStyle = theme.colors.invalid;
    c.lineWidth = 1.5;
    c.stroke();
  }
  c.fillStyle = 'rgba(255,255,255,.3)';
  c.beginPath();
  c.ellipse(p.x - 2.5, p.y - 4, 4.5, 2.2, -0.4, 0, TAU);
  c.fill();
  line(c, p.x, p.y - 1, p.x, p.y - r + 5, 2, l.lit ? '#ffffff' : l.invalid ? theme.colors.invalid : 'rgba(255,255,255,.9)');
}

/** The spout as the INPUT socket, fed by a short cable stub from the top edge when it sits near it. */
function spout(c, s, thumb) {
  const rr = thumb ? R * 1.9 : R + 5;
  if (!thumb && s.y < 90) {
    const top = Math.max(-4, s.y - 48);
    const bot = s.y - rr + 1;
    if (bot - top > 4) {
      line(c, s.x + 3, top + 4, s.x + 3, bot + 4, 9, 'rgba(0,0,0,.5)', 'butt');
      line(c, s.x, top, s.x, bot - 8, 8, '#0c0c0d', 'butt');
      line(c, s.x - 1.4, top, s.x - 1.4, bot - 8, 1.6, 'rgba(255,255,255,.12)', 'butt');
      const bg = c.createLinearGradient(s.x - 6, 0, s.x + 6, 0);
      bg.addColorStop(0, '#4a4946');
      bg.addColorStop(0.35, '#f1eee8');
      bg.addColorStop(0.7, '#8a8882');
      bg.addColorStop(1, '#2e2d2b');
      c.fillStyle = bg;
      c.fillRect(s.x - 6, bot - 10, 12, 10);
      c.fillStyle = 'rgba(0,0,0,.35)';
      for (let y = bot - 8; y < bot - 1; y += 2) c.fillRect(s.x - 6, y, 12, 0.7);
    }
  }
  const img = sprite(`xlr${rr}`, rr * 2 + 8, rr * 2 + 8, (g) => {
    const o = rr + 4;
    g.fillStyle = 'rgba(0,0,0,.6)';
    g.beginPath();
    g.arc(o + 1, o + 2.5, rr, 0, TAU);
    g.fill();
    const ring = g.createLinearGradient(o - rr, o - rr, o + rr, o + rr);
    ring.addColorStop(0, '#f4f1ea');
    ring.addColorStop(0.5, '#8a8882');
    ring.addColorStop(1, '#2c2b29');
    g.fillStyle = ring;
    g.beginPath();
    g.arc(o, o, rr, 0, TAU);
    g.fill();
    g.fillStyle = '#050505';
    g.beginPath();
    g.arc(o, o, rr - 3, 0, TAU);
    g.fill();
    g.fillStyle = '#5a5955';
    for (let k = 0; k < 3; k++) {
      const a = -Math.PI / 2 + (k * TAU) / 3;
      g.beginPath();
      g.arc(o + Math.cos(a) * (rr - 7), o + Math.sin(a) * (rr - 7), 1.3, 0, TAU);
      g.fill();
    }
    g.fillStyle = '#7a7873';
    g.fillRect(o - 1.2, o - rr + 0.5, 2.4, 2.5);
  });
  c.drawImage(img, s.x - rr - 4, s.y - rr - 4, rr * 2 + 8, rr * 2 + 8);
  if (thumb) return;
  const right = s.x < W - 110;
  const lx = right ? s.x + rr + 8 : s.x - rr - 8;
  print(c, 'INPUT', lx, s.y - 3, alpha(AMBER, 0.88), 8.5, right ? 'left' : 'right');
}

/** A plate's letter as a small keycap that lights amber while the plate is down. */
function keycap(c, text, x, y, lit) {
  const s = 15;
  if (lit) {
    const g = c.createRadialGradient(x, y, 4, x, y, 18);
    g.addColorStop(0, 'rgba(255,177,59,.5)');
    g.addColorStop(1, 'rgba(255,177,59,0)');
    c.fillStyle = g;
    c.fillRect(x - 18, y - 18, 36, 36);
  }
  c.fillStyle = 'rgba(0,0,0,.6)';
  c.beginPath();
  c.roundRect(x - s / 2 + 1, y - s / 2 + 2, s, s, 3);
  c.fill();
  const g = c.createLinearGradient(0, y - s / 2, 0, y + s / 2);
  g.addColorStop(0, lit ? '#ffe2a6' : '#3a3834');
  g.addColorStop(1, lit ? '#d9861c' : '#1c1b19');
  c.fillStyle = g;
  c.beginPath();
  c.roundRect(x - s / 2, y - s / 2, s, s, 3);
  c.fill();
  c.strokeStyle = lit ? 'rgba(255,240,210,.8)' : 'rgba(255,177,59,.55)';
  c.lineWidth = 1;
  c.stroke();
  c.font = mono('800 10px');
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = lit ? '#2a1600' : AMBER;
  c.fillText(text, x, y + 0.5);
  c.textBaseline = 'alphabetic';
  c.textAlign = 'left';
}

const shout = (text) => text.toUpperCase().replace(/(\d)S\b/g, '$1s');
const textSize = (l) => Math.max(7.5, (parseFloat(/([\d.]+)px/.exec(l.font)?.[1]) || 10) * 0.88);

/** A label's rough box as [x0, y0, x1, y1], so the goal's caption can step out of the way of the others. */
function box(l) {
  if (l.key) return [l.x - 9, l.y - 9, l.x + 9, l.y + 9];
  const size = textSize(l);
  const w = Math.min(l.text.length * size * 0.76, l.fit ?? Infinity);
  const x0 = l.align === 'center' ? l.x - w / 2 : l.align === 'right' ? l.x - w : l.x;
  return [x0, l.y - size, x0 + w, l.y + 2];
}

/** The MASTER OUT caption goes above the goal, or below it, or just inside its top, whichever is free. */
function masterAt(g, others) {
  const x = Math.max(40, Math.min(W - 40, g.x + g.w / 2));
  const spots = [g.y - 14, g.y + g.h + 21, g.y + 22].filter((y) => y > 20 && y < H - 4);
  const hit = (y) => others.some(([a, b, c2, d]) => a < x + 34 && c2 > x - 34 && b < y + 2 && d > y - 22);
  return [x, spots.find((y) => !hit(y)) ?? spots[0] ?? g.y + 22];
}

function labels(c, list) {
  c.save();
  const others = list.filter((l) => !l.master).map(box);
  for (const l of list) {
    if (l.key) keycap(c, l.key, l.x, l.y, l.lit);
    else if (l.master) {
      const [x, y] = masterAt(l.master, others);
      print(c, 'GOAL', x, y, l.lit ? '#eafff0' : 'rgba(255,236,200,.92)', 9.5, 'center', 800);
      print(c, 'MASTER OUT', x, y - 11, l.lit ? alpha(theme.colors.goal, 0.9) : 'rgba(255,200,120,.6)', 7, 'center');
    }
  }
  for (const l of list) if (!l.key && !l.master) print(c, shout(l.text), l.x, l.y, l.color, textSize(l), l.align || 'left', 700, l.fit);
  c.restore();
}

// ---------- marbles, trails and labels ----------

function ghostLabel(c, x, y, text, color, place) {
  c.font = mono('700 9.5px');
  c.letterSpacing = '1.2px';
  const t = shout(text);
  const [lx, ly] = place(c.measureText(t).width);
  c.letterSpacing = '0px';
  print(c, t, lx, ly, color.length === 7 ? mix(color, '#ffffff', 0.25) : color, 9.5);
}

const waves = new WeakMap();
/**
 * The path as an oscilloscope trace: points every few pixels along it, each pushed a little to alternate sides
 * by an amount that grows with the marble's speed. `t` is the tick each point belongs to; NaN marks a jump.
 */
function waveOf(rec) {
  let w = waves.get(rec);
  if (w && w.ticks === rec.ticks) return w;
  const F = rec.frames;
  const pts = [];
  let lx = F[0];
  let ly = F[1];
  pts.push(lx, ly, 0, 0);
  for (let i = 1; i < rec.ticks; i++) {
    const x = F[i * 2];
    const y = F[i * 2 + 1];
    const step = Math.hypot(x - F[i * 2 - 2], y - F[i * 2 - 1]);
    if (jumped(rec, i)) {
      pts.push(NaN, NaN, i, 0, x, y, i, 0);
      lx = x;
      ly = y;
      continue;
    }
    if (Math.hypot(x - lx, y - ly) < 2.6) continue;
    pts.push(x, y, i, step * 120);
    lx = x;
    ly = y;
  }
  const n = pts.length / 4;
  const zig = new Float32Array(n * 2);
  for (let j = 0; j < n; j++) {
    const x = pts[j * 4];
    if (Number.isNaN(x)) {
      zig[j * 2] = NaN;
      continue;
    }
    const p = Number.isNaN(pts[(j - 1) * 4]) || j === 0 ? j : j - 1;
    const q = j + 1 < n && !Number.isNaN(pts[(j + 1) * 4]) ? j + 1 : j;
    const dx = pts[q * 4] - pts[p * 4];
    const dy = pts[q * 4 + 1] - pts[p * 4 + 1];
    const d = Math.hypot(dx, dy) || 1;
    const amp = Math.min(2.2, 0.25 + pts[j * 4 + 3] / 340) * (j % 2 ? 1 : -1);
    zig[j * 2] = x - (dy / d) * amp;
    zig[j * 2 + 1] = pts[j * 4 + 1] + (dx / d) * amp;
  }
  const ticks = new Float32Array(n);
  for (let j = 0; j < n; j++) ticks[j] = pts[j * 4 + 2];
  const centre = new Float32Array(n * 2);
  for (let j = 0; j < n; j++) {
    centre[j * 2] = pts[j * 4];
    centre[j * 2 + 1] = pts[j * 4 + 1];
  }
  w = { ticks: rec.ticks, zig, centre, at: ticks };
  waves.set(rec, w);
  return w;
}

function tracePath(c, xy, at, upto) {
  c.beginPath();
  let pen = false;
  for (let j = 0; j < at.length && at[j] < upto; j++) {
    const x = xy[j * 2];
    if (Number.isNaN(x)) {
      pen = false;
      continue;
    }
    if (pen) c.lineTo(x, xy[j * 2 + 1]);
    else c.moveTo(x, xy[j * 2 + 1]);
    pen = true;
  }
}

/** Trails are tape: a soft band along the path with a thin waveform riding on it. Thumbnails keep just the band. */
function trail(c, rec, upto, color, a = 1, dashed = false, width = 2) {
  const n = Math.min(upto, rec.ticks);
  if (n < 2) return;
  const w = waveOf(rec);
  const col = color.slice(0, 7);
  c.save();
  c.lineJoin = 'round';
  c.lineCap = 'round';
  tracePath(c, w.centre, w.at, n);
  if (width >= 5) {
    c.globalAlpha = a;
    c.strokeStyle = col;
    c.lineWidth = width;
    c.stroke();
    c.restore();
    return;
  }
  if (dashed) c.setLineDash([5, 6]);
  c.globalAlpha = Math.min(1, a * 0.9);
  c.strokeStyle = 'rgba(0,0,0,.55)';
  c.lineWidth = width + 2.6;
  c.stroke();
  c.globalAlpha = Math.min(1, a * 0.55);
  c.strokeStyle = col;
  c.lineWidth = width + 1.4;
  c.stroke();
  tracePath(c, w.zig, w.at, n);
  c.globalAlpha = Math.min(1, a * 1.9);
  c.strokeStyle = width > 2 ? col : mix(col, '#ffffff', 0.25);
  c.lineWidth = width > 2 ? width * 0.6 : 1;
  c.stroke();
  c.restore();
}

const recPos = (rec, t) => {
  const i = Math.min(t, rec.ticks - 1) * 2;
  return [rec.frames[i], rec.frames[i + 1]];
};

/** Lit LEDs leave a short phosphor smear. */
function afterimages(c, rec, t, color) {
  const [x0, y0] = recPos(rec, t);
  const col = color.slice(0, 7);
  for (let k = 4; k >= 1; k--) {
    const tt = t - k * 4;
    if (tt < 0) continue;
    const [x, y] = recPos(rec, tt);
    const d = Math.hypot(x - x0, y - y0);
    if (d < 4 || d > JUMP * k * 4 * (rec.speed || 1)) continue;
    c.globalAlpha = 0.3 * (1 - k / 5);
    c.fillStyle = col;
    c.beginPath();
    c.arc(x, y, R * (0.62 - k * 0.08), 0, TAU);
    c.fill();
  }
  c.globalAlpha = 1;
}

/** The recording head: a warm streak behind the live marble and, until the take ends, its red REC ring and a REC tag beside it. */
function comet(c, rec, t, { avoid } = {}) {
  const n = Math.min(t, rec.ticks - 1);
  const len = 28;
  c.save();
  c.globalCompositeOperation = 'lighter';
  c.lineCap = 'round';
  for (let i = Math.max(1, n - len); i <= n; i += 2) {
    const j = Math.max(0, i - 2);
    if (Math.hypot(rec.frames[i * 2] - rec.frames[j * 2], rec.frames[i * 2 + 1] - rec.frames[j * 2 + 1]) > JUMP) continue;
    const k = 1 - (n - i) / len;
    c.strokeStyle = alpha(theme.colors.comet, 0.32 * k);
    c.lineWidth = 2 + k * R;
    c.beginPath();
    c.moveTo(rec.frames[j * 2], rec.frames[j * 2 + 1]);
    c.lineTo(rec.frames[i * 2], rec.frames[i * 2 + 1]);
    c.stroke();
  }
  c.restore();
  if (t >= rec.ticks - 1) return;
  const [x, y] = recPos(rec, n);
  const blink = calm.matches || Math.sin(performance.now() / 160) > -0.6;
  c.drawImage(recRing(), x - R - 10, y - R - 10, R * 2 + 20, R * 2 + 20);
  const spots = [[x < W - 60, y > 40], [x >= W - 60, y > 40], [x < W - 60, y <= 40], [x >= W - 60, y <= 40]].map(([right, up]) => [right ? x + R + 6 : x - R - 34, up ? y - R - 8 : y + R + 10]);
  const off = ([sx, sy], b) => sx + 28 < b.x || sx - 2 > b.x + b.w || sy + 5 < b.y || sy - 7 > b.y + b.h;
  const [goal, ...labels] = avoid || [];
  const clearOfGoal = (s) => !goal || off(s, goal);
  const [tx, ty] = spots.find((s) => clearOfGoal(s) && labels.every((b) => off(s, b))) ?? spots.find(clearOfGoal) ?? [];
  if (tx == null) return;
  c.fillStyle = 'rgba(12,6,5,.85)';
  c.beginPath();
  c.roundRect(tx - 2, ty - 7, 30, 12, 3);
  c.fill();
  led(c, tx + 4, ty - 1, REC, blink, 2.2);
  print(c, 'REC', tx + 9, ty + 2, '#ff8a7a', 7.5);
}

const recRing = () =>
  sprite('recring', R * 2 + 20, R * 2 + 20, (g) => {
    const o = R + 10;
    g.shadowColor = REC;
    g.shadowBlur = 8;
    g.strokeStyle = 'rgba(255,70,55,.95)';
    g.lineWidth = 1.6;
    g.beginPath();
    g.arc(o, o, R + 3.3, 0, TAU);
    g.stroke();
  });

function steel(c, x, y, spin) {
  const img = sprite('steel', R * 2 + 14, R * 2 + 14, (g) => {
    const o = R + 4;
    g.fillStyle = 'rgba(0,0,0,.55)';
    g.beginPath();
    g.ellipse(o + 2.5, o + 6, R * 0.95, R * 0.6, 0, 0, TAU);
    g.fill();
    const gr = g.createRadialGradient(o - 3.5, o - 4.5, 0.5, o, o, R);
    gr.addColorStop(0, '#ffffff');
    gr.addColorStop(0.25, '#e7e6e2');
    gr.addColorStop(0.55, '#7f7e7a');
    gr.addColorStop(0.8, '#2d2c2a');
    gr.addColorStop(1, '#9b9993');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(o, o, R, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255,200,170,.3)';
    g.beginPath();
    g.ellipse(o + 2, o + 5, 5, 2, 0, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.3)';
    g.lineWidth = 0.6;
    g.beginPath();
    g.arc(o, o, R - 0.4, Math.PI * 1.1, Math.PI * 1.6);
    g.stroke();
  });
  c.drawImage(img, x - R - 4, y - R - 4, R * 2 + 14, R * 2 + 14);
  c.save();
  c.translate(x, y);
  c.rotate(spin);
  c.strokeStyle = 'rgba(20,20,20,.3)';
  c.lineWidth = 1;
  c.beginPath();
  c.arc(0, 0, R * 0.62, -0.5, 0.9);
  c.stroke();
  c.restore();
}

/** A ghost as a track LED: lit in its take colour once armed, dark glass while still overlapping you. */
function ledMarble(c, x, y, color, n, state) {
  const col = color.slice(0, 7);
  const img = sprite(`ghost${col}${state}`, R * 2 + 30, R * 2 + 30, (g) => {
    const o = R + 15;
    if (state === 'lit') {
      const halo = g.createRadialGradient(o, o, R * 0.6, o, o, R + 14);
      halo.addColorStop(0, alpha(col, 0.55));
      halo.addColorStop(1, alpha(col, 0));
      g.fillStyle = halo;
      g.fillRect(0, 0, o * 2, o * 2);
    }
    g.fillStyle = 'rgba(0,0,0,.55)';
    g.beginPath();
    g.arc(o + 2, o + 4.5, R - 0.5, 0, TAU);
    g.fill();
    const gr = g.createRadialGradient(o - 3.5, o - 4, 1, o, o, R);
    if (state === 'lit') {
      gr.addColorStop(0, mix(col, '#ffffff', 0.75));
      gr.addColorStop(0.35, col);
      gr.addColorStop(1, mix(col, '#000000', 0.6));
    } else {
      gr.addColorStop(0, mix(col, '#000000', 0.45));
      gr.addColorStop(0.5, mix(col, '#000000', 0.72));
      gr.addColorStop(1, mix(col, '#000000', 0.86));
    }
    g.fillStyle = gr;
    g.beginPath();
    g.arc(o, o, R, 0, TAU);
    g.fill();
    g.strokeStyle = state === 'lit' ? 'rgba(255,255,255,.55)' : alpha(col, 0.55);
    g.lineWidth = 0.8;
    g.beginPath();
    g.arc(o, o, R - 0.4, 0, TAU);
    g.stroke();
    g.fillStyle = `rgba(255,255,255,${state === 'lit' ? 0.7 : 0.25})`;
    g.beginPath();
    g.ellipse(o - R * 0.4, o - R * 0.45, R * 0.26, R * 0.14, -0.6, 0, TAU);
    g.fill();
  });
  c.drawImage(img, x - R - 15, y - R - 15, R * 2 + 30, R * 2 + 30);
  c.font = mono('800 9.5px');
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = state === 'lit' ? 'rgba(10,10,12,.8)' : alpha(col, 0.8);
  c.fillText(String(n), x + 0.5, y + 1);
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
}

function marble(c, x, y, color, kind, spin = 0, notches = 1) {
  if (kind === 'live') steel(c, x, y, spin);
  else if (kind === 'armed') ledMarble(c, x, y, color, notches, 'lit');
  else {
    const col = color.slice(0, 7);
    c.fillStyle = alpha(col, 0.08);
    c.beginPath();
    c.arc(x, y, R, 0, TAU);
    c.fill();
    c.strokeStyle = alpha(col, 0.75);
    c.lineWidth = 1.3;
    c.setLineDash([3, 3]);
    c.stroke();
    c.setLineDash([]);
  }
}

/** A muted ghost's LED goes dark: it keeps replaying as unlit glass that touches nothing. */
function mutedMarble(c, x, y, color, fade, spin = 0, notches = 1) {
  if (fade < 1) {
    c.globalAlpha = 1 - fade;
    ledMarble(c, x, y, color, notches, 'lit');
  }
  c.globalAlpha = 0.25 + 0.4 * fade;
  ledMarble(c, x, y, color, notches, 'dark');
  c.globalAlpha = 1;
}

/** A kept part's take number, on a small channel chip over its index line. */
function takeBadge(c, x, y, k) {
  const col = theme.colors.takes[k % theme.colors.takes.length];
  c.fillStyle = '#0a0a0b';
  c.beginPath();
  c.roundRect(x - 6, y - 5.5, 12, 11, 2.5);
  c.fill();
  c.strokeStyle = alpha(col, 0.7);
  c.lineWidth = 0.8;
  c.stroke();
  c.font = mono('800 8.5px');
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = col;
  c.fillText(String(k + 1), x, y + 0.5);
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
}

/** The ◀◀ mark as a lit REW transport key in the take's colour. */
function reverseBadge(c, x, y, color, scale = 1) {
  const s = 3.6 * scale;
  c.fillStyle = '#0a0a0b';
  c.beginPath();
  c.roundRect(x - 1.7 * s, y - 1.3 * s, 3.4 * s, 2.6 * s, 0.7 * s);
  c.fill();
  c.strokeStyle = alpha(color, 0.7);
  c.lineWidth = 0.8;
  c.stroke();
  c.save();
  c.shadowColor = color;
  c.shadowBlur = 4;
  c.fillStyle = color;
  rewindGlyph(c, x, y, s * 0.85);
  c.fill();
  c.restore();
}

/** The 2× or ½× as a lit varispeed key in the take's colour. */
function speedBadge(c, x, y, color, scale = 1, speed = 2) {
  const s = 3.6 * scale;
  c.fillStyle = '#0a0a0b';
  c.beginPath();
  c.roundRect(x - 2.2 * s, y - 1.3 * s, 4.4 * s, 2.6 * s, 0.7 * s);
  c.fill();
  c.strokeStyle = alpha(color, 0.7);
  c.lineWidth = 0.8;
  c.stroke();
  c.save();
  c.shadowColor = color;
  c.shadowBlur = 4;
  c.fillStyle = color;
  c.font = `700 ${(2.3 * s).toFixed(1)}px ${MONO}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(speedText(speed), x, y + 0.15 * s);
  c.restore();
}

// ---------- the tape-reel looper and the timeline lanes ----------

const reelBase = () =>
  sprite('reel', 120, 120, (g) => {
    g.shadowColor = 'rgba(0,0,0,.7)';
    g.shadowBlur = 6;
    g.shadowOffsetY = 2;
    g.fillStyle = '#0d0d0c';
    g.beginPath();
    g.arc(60, 60, 55, 0, TAU);
    g.fill();
    g.shadowColor = 'transparent';
    g.strokeStyle = 'rgba(120,85,50,.16)';
    g.lineWidth = 0.5;
    for (let k = 20; k < 52; k += 1.6) {
      g.beginPath();
      g.arc(60, 60, k, 0, TAU);
      g.stroke();
    }
  }, 2);

const flange = () =>
  sprite('flange', 120, 120, (g) => {
    const fg = g.createLinearGradient(5, 5, 115, 115);
    fg.addColorStop(0, 'rgba(235,232,225,.55)');
    fg.addColorStop(0.5, 'rgba(150,148,142,.3)');
    fg.addColorStop(1, 'rgba(230,228,222,.5)');
    g.fillStyle = fg;
    g.beginPath();
    g.arc(60, 60, 56, 0, TAU);
    for (let k = 0; k < 3; k++) {
      const s = (k * TAU) / 3;
      g.moveTo(60 + Math.cos(s + 0.2) * 20, 60 + Math.sin(s + 0.2) * 20);
      g.arc(60, 60, 20, s + 0.2, s + TAU / 3 - 0.2);
      g.arc(60, 60, 51, s + TAU / 3 - 0.13, s + 0.13, true);
      g.closePath();
    }
    g.fill('evenodd');
    g.strokeStyle = 'rgba(255,255,255,.5)';
    g.lineWidth = 0.8;
    g.beginPath();
    g.arc(60, 60, 55.6, 0, TAU);
    g.stroke();
    const hg = g.createRadialGradient(57, 57, 1, 60, 60, 16);
    hg.addColorStop(0, '#f0ede6');
    hg.addColorStop(1, '#5a5853');
    g.fillStyle = hg;
    g.beginPath();
    g.arc(60, 60, 15, 0, TAU);
    g.fill();
    g.fillStyle = '#151514';
    for (let k = 0; k < 3; k++) {
      const s = (k * TAU) / 3;
      g.fillRect(60 + Math.cos(s) * 8.5 - 2, 60 + Math.sin(s) * 8.5 - 2, 4, 4);
    }
    g.beginPath();
    g.arc(60, 60, 4, 0, TAU);
    g.fill();
  }, 2);

/**
 * The looper as a tape reel: a band of tape per take wound round the hub, each lit from its ghost's arming to its
 * muting, the take being recorded in red, under a turning aluminium flange and an amber playhead.
 */
function looper(c, S, { n, k, rec, span, t, running, mutedAt, reversed = () => false, speed = () => 1 }) {
  const C = theme.colors;
  c.save();
  c.scale(S / 120, S / 120);
  c.drawImage(reelBase(), 0, 0, 120, 120);
  const a0 = -Math.PI / 2;
  const at = (v) => a0 + (TAU * v) / Math.max(1, span - 1);
  const hub = 17;
  const pack = 52;
  const rad = (i) => hub + 3 + ((pack - hub - 3) * (i + 0.5)) / n;
  const bw = ((pack - hub - 3) / n) * 0.78;
  c.lineCap = 'butt';
  for (let i = 0; i < n; i++) {
    const r = rad(i);
    const col = i === k ? REC : C.takes[i % C.takes.length];
    c.lineWidth = bw;
    c.setLineDash(i > k ? [2, 4] : []);
    c.strokeStyle = i > k ? 'rgba(233,226,211,.08)' : alpha(col, i === k ? 0.2 : 0.24);
    c.beginPath();
    c.arc(60, 60, r, 0, TAU);
    c.stroke();
    c.setLineDash([]);
    if (i > k || !span || (i === k && !rec)) continue;
    let from = 0;
    let to = t;
    if (i < k) {
      const armed = rec ? rec.armedAt[i] : 0;
      const muted = rec ? mutedAt(i) : -1;
      if (armed < 0 || t < armed) continue;
      from = armed;
      to = muted >= 0 ? Math.min(t, muted) : t;
      const since = t - armed;
      if (rec && running && since < 30) {
        c.shadowColor = col;
        c.shadowBlur = 12 * (1 - since / 30);
      }
    }
    if (to <= from) continue;
    if (i < k) [from, to] = ringSpan(from, to, speed(i), span);
    c.strokeStyle = col;
    c.beginPath();
    ringArc(c, 60, 60, r, at(from), at(to), i < k && reversed(i));
    c.stroke();
    c.shadowBlur = 0;
  }
  const f = span > 1 ? Math.min(1, t / (span - 1)) : 0;
  c.save();
  c.translate(60, 60);
  c.rotate(f * TAU * 3);
  c.drawImage(flange(), -60, -60, 120, 120);
  c.restore();
  if (span) {
    const a = a0 + TAU * f;
    c.strokeStyle = '#fff4dc';
    c.shadowColor = AMBER;
    c.shadowBlur = 6;
    c.lineWidth = 2.4;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(60 + Math.cos(a) * 16, 60 + Math.sin(a) * 16);
    c.lineTo(60 + Math.cos(a) * 57, 60 + Math.sin(a) * 57);
    c.stroke();
    c.shadowBlur = 0;
  }
  c.restore();
}

/** The timeline lanes as tape tracks: one region per take, lit from its arming to its muting, a level bar per hit. */
function lanes(c, w, h, { recs, plan, rec, span, mutedAt, kinds }) {
  const C = theme.colors;
  const rowH = h / recs.length;
  recs.forEach((r, k) => {
    const y0 = k * rowH;
    const mid = y0 + rowH / 2;
    const col = C.takes[k % C.takes.length];
    const ghost = !plan && k < recs.length - 1;
    const from = ghost && rec.armedAt[k] >= 0 ? rec.armedAt[k] : 0;
    const until = ghost && mutedAt(k) >= 0 ? mutedAt(k) : span;
    c.fillStyle = alpha(col, 0.05);
    c.fillRect(0, y0 + 0.5, w, rowH - 1);
    const x0 = (from / span) * w;
    const x1 = Math.min(w, (Math.min(until, r.ticks) / span) * w);
    if (x1 > x0) {
      c.fillStyle = alpha(col, 0.13);
      c.fillRect(x0, y0 + 0.5, x1 - x0, rowH - 1);
      c.fillStyle = alpha(col, 0.5);
      c.fillRect(x0, y0 + 0.5, x1 - x0, 0.6);
    }
    let lastX = -Infinity;
    for (const ev of r.events) {
      if (!kinds.has(ev.kind) || ev.t > until) continue;
      const x = (ev.t / span) * w;
      if (x - lastX < 3) continue;
      lastX = x;
      const loud = Math.min(1, (ev.v || 600) / 900);
      const bh = Math.max(1.5, (rowH - 1.5) * (0.35 + 0.65 * loud));
      c.globalAlpha = ev.t < from ? 0.3 : 0.6 + 0.4 * loud;
      c.fillStyle = col;
      c.fillRect(x - 0.9, mid - bh / 2, 1.8, bh);
    }
    c.globalAlpha = 1;
  });
}

function labelWidth(c, l) {
  const size = textSize(l);
  c.save();
  c.font = mono(`700 ${size}px`);
  c.letterSpacing = `${Math.max(0.6, size * 0.16).toFixed(1)}px`;
  const w = c.measureText(shout(l.text)).width;
  c.restore();
  return Math.min(w, l.fit ?? Infinity);
}

/** Goal confetti: curled snippets of recording tape, oxide brown with a sheen, every third one in the burst's colour. */
function confetti(c, p) {
  const len = p.size * 2.6;
  const curl = Math.sin(p.rot * 2.3) * p.size;
  c.lineCap = 'round';
  c.lineWidth = 2.2;
  c.strokeStyle = p.n % 3 === 0 ? p.color : '#5b3a24';
  c.beginPath();
  c.moveTo(-len / 2, 0);
  c.quadraticCurveTo(0, curl, len / 2, 0);
  c.stroke();
  c.lineWidth = 0.7;
  c.strokeStyle = 'rgba(255,225,190,.55)';
  c.beginPath();
  c.moveTo(-len / 2 + 1, -0.6);
  c.quadraticCurveTo(0, curl - 0.6, len / 2 - 1, -0.6);
  c.stroke();
}

export default {
  id: 'studio',
  name: 'Studio',
  colors,
  sound,
  draw: {
    backdrop,
    walls,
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
    boardSeesaw: (c, p, angle) => crossfader(c, p, angle, { c: '#8e8c86', hi: '#e4e1da', lo: '#3a3936' }, { board: true }),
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
    afterimages,
    comet,
    confetti,
    ghostLabel,
    looper,
    lanes,
  },
};
