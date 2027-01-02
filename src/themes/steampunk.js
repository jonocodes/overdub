// "Steampunk": a riveted iron plate in a brass frame, copper-pipe walls, enamel takes on brass-capped beams,
// a steel ball bearing and glass-orb ghosts. Static layers (the iron, its lamp light, the pipes) are cached
// offscreen per board through atmosphere.js's layer(); small repeated bits (rivets, gears, steam) are sprites.
import { PART_TYPES, R, W, H, PLANK_H, WALL_H, JUMP, PORTAL_R, STAR_R, partSegment, seesawArms, jumped } from '../sim.js';
import { calm } from '../fx.js';
import { strokeBent } from '../ring.js';
import { layer, lightCentre } from '../atmosphere.js';
import { strung, ringArc, ringSpan, rewindGlyph, speedText, latchAt, grow } from './space.js';
import { theme } from './index.js';
import sound from './steampunk-sound.js';

const colors = {
  page: '#1c120b',
  takes: ['#2fc0ac', '#f0503f', '#5a8cff', '#b567b6'],
  live: '#efe9dc',
  liveLight: '#ffd9a0',
  lastRun: '#cbbfa8',
  flash: '#fff4d6',
  shadow: 'rgba(0,0,0,0.45)',
  shine: '#fff4d6',
  invalid: '#ff3b2f',
  select: '#f0d090',
  wall: ['#f2a877', '#c86c38', '#6e3418'],
  seesawStand: ['#a07a3c', '#4a3418'],
  seesawBase: '#2e1f10',
  pin: '#2a1806',
  badge: '#1a120a',
  thumbBg: '#1f1c19',
  vignette: '#000000',
  mote: '#ffd9a0',
  labelHalo: '#140b05d9',
  goal: '#ffa53d',
  goalSparks: '#ffe0a0',
  plate: '#f0c060',
  gate: '#e8b054',
  delayTrack: '#2a1608',
  delayPulse: '#ffc94a',
  delayHead: '#fff3c4',
  glass: '#bfeef7',
  glassShine: '#ffffff',
  fan: '#efe6d6',
  belt: '#b5822f',
  beltTrack: '#1a1410',
  boardSeesaw: '#d3a24c',
  portals: ['#ff9f5a', '#7ad8ff'],
  portalSpark: '#ffe0b0',
  star: '#f3c65a',
  starShine: '#fff3c4',
  mutePad: '#1e1410',
  noBuild: '#e0533a',
  noBuildLabel: '#ff9a7a',
  spout: '#c86c38',
  spoutThumb: '#f7c591',
  scaffoldDash: '#f4e6c2',
  bounce: '#ffcf7a',
  marbleShadow: 'rgba(0,0,0,0.5)',
  marbleCore: '#ffffff',
  marbleRim: '#7d7a75',
  marbleGlint: '#ffffffcc',
  comet: '#f0ece4',
  looper: '#3a2412',
  encoreBar: '#000',
  encoreText: '#f3d88f',
};

const SERIF = '"Palatino Linotype", Palatino, "TeX Gyre Pagella", "Book Antiqua", Georgia, "DejaVu Serif", serif';
const serif = (spec) => `${spec} ${SERIF}`;
const TAU = Math.PI * 2;
const BRASS = ['#fff3c4', '#deae52', '#b5822f', '#6e4613', '#3a2208'];
const STEEL = '#2b2a28';

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex2 = (v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
function mix(a, b, k) {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  return `#${hex2(r1 + (r2 - r1) * k)}${hex2(g1 + (g2 - g1) * k)}${hex2(b1 + (b2 - b1) * k)}`;
}
const alpha = (hex, a) => `rgba(${rgb(hex).join(',')},${a})`;

const enamels = new Map();
/** A take colour as enamel: its body, a glossy highlight and a deep edge. */
function enamel(hex) {
  const base = hex.slice(0, 7);
  if (!enamels.has(base)) enamels.set(base, { c: base, hi: mix(base, '#ffffff', 0.55), lo: mix(base, '#000000', 0.55), label: mix(base, '#ffffff', 0.3) });
  return enamels.get(base);
}

function rng(seed) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

function sprite(key, w, h, paint, scale = 4) {
  sprite.cache ??= new Map();
  if (!sprite.cache.has(key)) {
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(w * scale);
    cv.height = Math.ceil(h * scale);
    const g = cv.getContext('2d');
    g.scale(scale, scale);
    paint(g);
    sprite.cache.set(key, cv);
  }
  return sprite.cache.get(key);
}

function rivet(c, x, y, r, iron = false) {
  const img = sprite(`rivet${iron ? 'i' : 'b'}${r}`, r * 2 + 3, r * 2 + 3, (g) => {
    const o = r + 1;
    if (iron) {
      g.fillStyle = 'rgba(0,0,0,.55)';
      g.beginPath();
      g.arc(o + 0.6, o + 0.9, r + 0.5, 0, TAU);
      g.fill();
    }
    const gr = g.createRadialGradient(o - r * 0.4, o - r * 0.4, 0.1, o, o, r);
    if (iron) {
      gr.addColorStop(0, '#d8d2c6');
      gr.addColorStop(0.35, '#6f6a62');
      gr.addColorStop(1, '#1d1b18');
    } else {
      gr.addColorStop(0, '#fff3c4');
      gr.addColorStop(0.4, '#c8953e');
      gr.addColorStop(1, '#4a2e0c');
    }
    g.fillStyle = gr;
    g.beginPath();
    g.arc(o, o, r, 0, TAU);
    g.fill();
  });
  c.drawImage(img, x - r - 1, y - r - 1, r * 2 + 3, r * 2 + 3);
}

function gearPath(g, rOut, teeth, rIn = rOut * 0.8) {
  g.beginPath();
  for (let k = 0; k < teeth; k++) {
    for (const [f, r] of [[0, rIn], [0.25, rOut], [0.5, rOut], [0.75, rIn]]) {
      const a = ((k + f) / teeth) * TAU;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
  }
  g.closePath();
}

/** A brass (or copper) gear, pre-drawn once per size and turned by drawing it rotated. */
function gear(c, x, y, rOut, teeth, rot, copper = false) {
  const S = rOut * 2 + 6;
  const img = sprite(`gear${rOut}|${teeth}|${copper}`, S, S, (g) => {
    g.translate(S / 2, S / 2);
    gearPath(g, rOut, teeth);
    g.moveTo(rOut * 0.5, 0);
    g.arc(0, 0, rOut * 0.5, 0, TAU, true);
    const gr = g.createRadialGradient(-rOut * 0.4, -rOut * 0.4, 0.5, 0, 0, rOut * 1.2);
    const stops = copper ? ['#f7c591', '#a0522a', '#2a1007'] : ['#fff0c0', '#c9953f', '#5e3d12'];
    stops.forEach((s, i) => gr.addColorStop(i / 2, s));
    g.fillStyle = gr;
    g.fill('evenodd');
    g.strokeStyle = 'rgba(40,20,3,.7)';
    g.lineWidth = 0.8;
    g.stroke();
    for (let k = 0; k < 4; k++) {
      g.save();
      g.rotate((k * Math.PI) / 2);
      g.fillRect(-1.2, 0, 2.4, rOut * 0.55);
      g.restore();
    }
    g.beginPath();
    g.arc(0, 0, rOut * 0.22, 0, TAU);
    g.fill();
    g.stroke();
  });
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.drawImage(img, -S / 2, -S / 2, S, S);
  c.restore();
}

const puff = () =>
  sprite('puff', 32, 32, (g) => {
    const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(240,235,225,1)');
    gr.addColorStop(0.5, 'rgba(240,235,225,.35)');
    gr.addColorStop(1, 'rgba(240,235,225,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 32, 32);
  }, 2);

function steam(c, x, y, t, scale = 1) {
  const img = puff();
  c.save();
  for (let k = 0; k < 6; k++) {
    const f = (t * 0.35 + k / 6) % 1;
    const px = x + Math.sin(f * 5 + k) * 6 * f * scale + f * 14 * scale;
    const py = y - f * 34 * scale;
    const r = (4 + f * 13) * scale;
    c.globalAlpha = 0.22 * Math.sin(Math.PI * f) * (1 - f * 0.4);
    c.drawImage(img, px - r, py - r, r * 2, r * 2);
  }
  c.restore();
}

const now = () => (calm.matches ? 0 : performance.now() / 1000);

function brassGradient(c, y0, y1, stops = BRASS) {
  const g = c.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, stops[0]);
  g.addColorStop(0.3, stops[1]);
  g.addColorStop(0.62, stops[2]);
  g.addColorStop(1, stops[3]);
  return g;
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

/** Runs `body(L)` in a frame where the segment lies along +x from the origin. */
function along(c, ax, ay, bx, by, body) {
  const L = Math.hypot(bx - ax, by - ay) || 1;
  c.save();
  c.translate(ax, ay);
  c.rotate(Math.atan2(by - ay, bx - ax));
  body(L);
  c.restore();
}

// ---------- the iron plate, its lamp light and the pipes' shadows ----------

let ironCanvas = null;
function iron() {
  if (ironCanvas) return ironCanvas;
  const S = 2;
  const off = document.createElement('canvas');
  off.width = W * S;
  off.height = H * S;
  const c = off.getContext('2d');
  c.scale(S, S);
  const base = c.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, '#2c2a28');
  base.addColorStop(1, '#1a1817');
  c.fillStyle = base;
  c.fillRect(0, 0, W, H);
  const rand = rng(11);
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 4; i++) {
      const x = i * 200;
      const y = j * 150;
      const w = 200;
      const h = 150;
      const tone = 30 + rand() * 12;
      const g = c.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, `hsl(28, 7%, ${tone * 0.66}%)`);
      g.addColorStop(1, `hsl(25, 8%, ${tone * 0.44}%)`);
      c.fillStyle = g;
      c.fillRect(x + 1, y + 1, w - 2, h - 2);
      c.fillStyle = 'rgba(255,235,200,.07)';
      c.fillRect(x + 1, y + 1, w - 2, 1.5);
      c.fillRect(x + 1, y + 1, 1.5, h - 2);
      c.fillStyle = 'rgba(0,0,0,.55)';
      c.fillRect(x + 1, y + h - 2.5, w - 2, 1.5);
      c.fillRect(x + w - 2.5, y + 1, 1.5, h - 2);
      for (let k = 0; k < 3; k++) {
        const rx = x + rand() * w;
        const ry = y + rand() * h;
        const rr = 20 + rand() * 60;
        const rg = c.createRadialGradient(rx, ry, 0, rx, ry, rr);
        rg.addColorStop(0, `rgba(${(110 + rand() * 40) | 0},${(48 + rand() * 20) | 0},18,${0.18 + rand() * 0.14})`);
        rg.addColorStop(1, 'rgba(90,40,15,0)');
        c.fillStyle = rg;
        c.fillRect(rx - rr, ry - rr, rr * 2, rr * 2);
      }
      for (let t = 9; t < w - 4; t += 19) {
        rivet(c, x + t, y + 7, 2, true);
        rivet(c, x + t, y + h - 7, 2, true);
      }
      for (let t = 26; t < h - 12; t += 19) {
        rivet(c, x + 7, y + t, 2, true);
        rivet(c, x + w - 7, y + t, 2, true);
      }
      for (let t = 9; t < w - 4; t += 38) {
        if (rand() < 0.5) continue;
        const sg = c.createLinearGradient(0, y + h - 5, 0, y + h + 30);
        sg.addColorStop(0, 'rgba(120,55,20,.35)');
        sg.addColorStop(1, 'rgba(120,55,20,0)');
        c.fillStyle = sg;
        c.fillRect(x + t - 1.5, y + h - 5, 3 + rand() * 2, 20 + rand() * 20);
      }
    }
  }
  const img = c.getImageData(0, 0, off.width, off.height);
  const d = img.data;
  const nr = rng(3);
  for (let p = 0; p < d.length; p += 4) {
    const n = (nr() - 0.5) * 22;
    d[p] += n;
    d[p + 1] += n * 0.9;
    d[p + 2] += n * 0.8;
  }
  c.putImageData(img, 0, 0);
  c.globalAlpha = 0.07;
  c.strokeStyle = '#fff';
  c.lineWidth = 0.5;
  c.beginPath();
  for (let k = 0; k < 260; k++) {
    const x = nr() * W;
    const y = nr() * H;
    const l = 6 + nr() * 30;
    const a = -0.3 + nr() * 0.6;
    c.moveTo(x, y);
    c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
  }
  c.stroke();
  ironCanvas = off;
  return off;
}

const pipeR = (thumb) => (WALL_H * (thumb ? 5 : 2) + 2) / 2 + 0.5;

function backdrop(c, lv, thumb) {
  const r = pipeR(thumb);
  layer(c, 'sp-backdrop', `steampunk|${JSON.stringify([lv.spout, lv.goal, lv.walls, thumb])}`, (g, s) => {
    g.drawImage(iron(), 0, 0, W, H);
    const [lx, ly] = lightCentre(lv);
    const lamp = g.createRadialGradient(lx, ly * 0.7, 20, lx, ly, 620);
    lamp.addColorStop(0, 'rgba(255,190,110,.26)');
    lamp.addColorStop(0.5, 'rgba(255,150,70,.09)');
    lamp.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = lamp;
    g.fillRect(0, 0, W, H);
    const v = g.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 0.95);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,.5)');
    g.fillStyle = v;
    g.fillRect(0, 0, W, H);
    g.save();
    g.shadowColor = 'rgba(0,0,0,.75)';
    g.shadowBlur = 8 * s;
    g.shadowOffsetX = 4 * s;
    g.shadowOffsetY = 6 * s;
    g.strokeStyle = '#000';
    g.lineCap = 'round';
    g.lineWidth = r * 2;
    g.beginPath();
    for (const [ax, ay, bx, by] of lv.walls) {
      g.moveTo(ax, ay);
      g.lineTo(bx, by);
    }
    g.stroke();
    g.restore();
    g.strokeStyle = 'rgba(0,0,0,.7)';
    g.lineWidth = 6;
    g.strokeRect(0, 0, W, H);
  });
}

function pipeBody(c, ax, ay, bx, by, r) {
  along(c, ax, ay, bx, by, (L) => {
    const g = c.createLinearGradient(0, -r, 0, r);
    g.addColorStop(0, '#3b1a0b');
    g.addColorStop(0.18, '#a0522a');
    g.addColorStop(0.32, '#f7c591');
    g.addColorStop(0.45, '#d27a43');
    g.addColorStop(0.75, '#7c3719');
    g.addColorStop(1, '#2a1007');
    c.fillStyle = g;
    c.fillRect(0, -r, L, 2 * r);
    const b = brassGradient(c, -r - 1.5, r + 1.5, ['#4a2e0c', '#f3d58a', '#b07d30', '#3a2208']);
    c.fillStyle = b;
    for (let s = 40; s < L - 20; s += 70) c.fillRect(s - r * 0.45, -r - 1.5, r * 0.9, 2 * r + 3);
  });
}

function joint(c, x, y, r) {
  const g = c.createRadialGradient(x - r * 0.5, y - r * 0.6, 0.5, x, y, r * 1.7);
  g.addColorStop(0, '#fff0c0');
  g.addColorStop(0.35, '#c9953f');
  g.addColorStop(0.8, '#6a430f');
  g.addColorStop(1, '#2d1a05');
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, y, r * 1.6, 0, TAU);
  c.fill();
  c.strokeStyle = 'rgba(30,15,3,.8)';
  c.lineWidth = 0.8;
  c.stroke();
  const rr = Math.max(1, r * 0.22);
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2;
    rivet(c, x + Math.cos(a) * r * 1.05, y + Math.sin(a) * r * 1.05, rr);
  }
}

/** Where a pipe bends gently it just carries on round the bend. */
function elbow(c, x, y, r) {
  const g = c.createRadialGradient(x - r * 0.3, y - r * 0.4, 0.5, x, y, r);
  g.addColorStop(0, '#f7c591');
  g.addColorStop(0.5, '#c86c38');
  g.addColorStop(1, '#5a260e');
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fill();
}

function walls(c, list, thumb) {
  const r = pipeR(thumb);
  layer(c, 'sp-walls', `steampunk|${JSON.stringify([list, thumb])}`, (g) => {
    for (const [ax, ay, bx, by] of list) pipeBody(g, ax, ay, bx, by, r);
    const ends = new Map();
    for (const [ax, ay, bx, by] of list) {
      const L = Math.hypot(bx - ax, by - ay) || 1;
      for (const [x, y, dx, dy] of [[ax, ay, bx - ax, by - ay], [bx, by, ax - bx, ay - by]]) {
        const k = `${x},${y}`;
        if (!ends.has(k)) ends.set(k, { x, y, dirs: [] });
        ends.get(k).dirs.push([dx / L, dy / L]);
      }
    }
    for (const { x, y, dirs } of ends.values()) {
      if (x <= 0 || y <= 0 || x >= W || y >= H) continue;
      const smooth = dirs.length === 2 && dirs[0][0] * dirs[1][0] + dirs[0][1] * dirs[1][1] < -0.82;
      if (smooth) elbow(g, x, y, r);
      else joint(g, x, y, r);
    }
  });
}

// ---------- board pieces ----------

const zones = new Map();
/** Hazard-striped iron, painted once per zone size: clipping the stripes every frame is costly. */
function hazard(w, h) {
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
    c.fillStyle = 'rgba(12,8,6,.28)';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = alpha(col, 0.1);
    c.lineWidth = 7;
    c.beginPath();
    for (let d = -h; d < w; d += 22) {
      c.moveTo(d, h);
      c.lineTo(d + h, 0);
    }
    c.stroke();
    const b = 5;
    c.beginPath();
    c.rect(0, 0, w, h);
    c.rect(b, b, w - 2 * b, h - 2 * b);
    c.clip('evenodd');
    c.fillStyle = 'rgba(20,12,8,.7)';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = alpha(col, 0.7);
    c.lineWidth = 4;
    c.beginPath();
    for (let d = -h - 10; d < w + 10; d += 11) {
      c.moveTo(d, h);
      c.lineTo(d + h, 0);
    }
    c.stroke();
    zones.set(key, cv);
  }
  return zones.get(key);
}

function noBuild(c, z, labels) {
  c.drawImage(hazard(z.w, z.h), z.x, z.y, z.w, z.h);
  labels.push({ text: 'NO PARTS HERE', x: z.x + z.w - 8, y: z.y + z.h - 9, color: theme.colors.noBuildLabel, font: serif('italic 600 10px'), align: 'right' });
}

function goal(c, g, { reached, thumb }, labels) {
  const C = theme.colors;
  const t = thumb ? 0 : now();
  const flick = thumb ? 1 : 0.85 + 0.1 * Math.sin(t * 7.3) + 0.05 * Math.sin(t * 17.1);
  const cx = g.x + g.w / 2;
  const cy = g.y + g.h / 2;
  const reach = Math.max(g.w, g.h) * 0.6 + 50;
  const glow = c.createRadialGradient(cx, cy, 2, cx, cy, reach);
  glow.addColorStop(0, `rgba(255,190,90,${(reached ? 0.55 : 0.32) * flick})`);
  glow.addColorStop(1, 'rgba(255,140,40,0)');
  c.fillStyle = glow;
  c.fillRect(cx - reach, cy - reach, reach * 2, reach * 2);
  const inner = c.createLinearGradient(0, g.y, 0, g.y + g.h);
  inner.addColorStop(0, reached ? '#fff6d0' : '#ffe9a8');
  inner.addColorStop(0.5, reached ? '#ffc766' : '#ffb347');
  inner.addColorStop(1, '#a8471a');
  c.globalAlpha = thumb ? 1 : 0.78 + 0.22 * flick;
  c.fillStyle = inner;
  c.fillRect(g.x, g.y, g.w, g.h);
  c.globalAlpha = 1;
  c.strokeStyle = 'rgba(80,30,5,.55)';
  c.lineWidth = thumb ? 3 : 1.2;
  const step = thumb ? 16 : 8;
  c.beginPath();
  for (let x = g.x + step; x < g.x + g.w - 2; x += step) {
    c.moveTo(x, g.y);
    c.lineTo(x, g.y + g.h);
  }
  c.moveTo(g.x, g.y + g.h * 0.55);
  c.lineTo(g.x + g.w, g.y + g.h * 0.55);
  c.stroke();
  const f = thumb ? 7 : 3.5;
  c.lineWidth = f;
  c.strokeStyle = '#3a2208';
  c.strokeRect(g.x - f / 2, g.y - f / 2, g.w + f, g.h + f);
  c.lineWidth = f - 1.5;
  c.strokeStyle = '#c9953f';
  c.strokeRect(g.x - f / 2, g.y - f / 2, g.w + f, g.h + f);
  if (thumb) return;
  c.lineWidth = 0.8;
  c.strokeStyle = 'rgba(255,240,190,.6)';
  c.strokeRect(g.x - f + 0.5, g.y - f + 0.5, g.w + 2 * f - 1, g.h + 2 * f - 1);
  for (const [x, y] of [[g.x - 1.5, g.y - 1.5], [g.x + g.w + 1.5, g.y - 1.5], [g.x - 1.5, g.y + g.h + 1.5], [g.x + g.w + 1.5, g.y + g.h + 1.5]]) rivet(c, x, y, 2.4);
  const above = g.y > 34;
  labels.push({ plaque: 'GOAL', x: Math.max(36, Math.min(W - 36, cx)), y: above ? g.y - 15 : g.y + g.h + 15, lit: reached });
}

function portal(c, [x, y], col, end, thumb) {
  const r = PORTAL_R + (thumb ? 4 : 0);
  const t = thumb ? 0 : now();
  const e = enamel(col);
  c.save();
  const glow = c.createRadialGradient(x, y, r, x, y, r + 16);
  glow.addColorStop(0, alpha(col, 0.35));
  glow.addColorStop(1, alpha(col, 0));
  c.fillStyle = glow;
  c.fillRect(x - r - 16, y - r - 16, (r + 16) * 2, (r + 16) * 2);
  const ring = c.createRadialGradient(x - r * 0.5, y - r * 0.6, 1, x, y, r + 5);
  ring.addColorStop(0, '#fff0c0');
  ring.addColorStop(0.5, '#c9953f');
  ring.addColorStop(1, '#3a2208');
  c.fillStyle = ring;
  c.beginPath();
  c.arc(x, y, r + 4.5, 0, TAU);
  c.fill();
  const glass = c.createRadialGradient(x, y, 1, x, y, r);
  glass.addColorStop(0, '#07060a');
  glass.addColorStop(0.6, alpha(e.lo, 0.95));
  glass.addColorStop(1, e.c);
  c.fillStyle = glass;
  c.beginPath();
  c.arc(x, y, r - 0.5, 0, TAU);
  c.fill();
  c.strokeStyle = e.hi;
  c.lineWidth = 2;
  c.lineCap = 'round';
  const dir = end === 'in' ? 1 : -1;
  for (let k = 0; k < 3; k++) {
    const a = dir * t * 2.2 + (k * TAU) / 3;
    c.beginPath();
    c.arc(x, y, r * 0.62, a, a + 1.1);
    c.stroke();
  }
  c.strokeStyle = 'rgba(255,255,255,.45)';
  c.lineWidth = 1.5;
  c.beginPath();
  c.arc(x, y, r - 3, Math.PI * 1.05, Math.PI * 1.45);
  c.stroke();
  if (!thumb) for (let k = 0; k < 8; k++) rivet(c, x + Math.cos((k * TAU) / 8) * (r + 2.2), y + Math.sin((k * TAU) / 8) * (r + 2.2), 1.2);
  c.restore();
}

function star(c, st, { got, thumb }) {
  const r = STAR_R + (thumb ? 5 : 2);
  if (got) {
    c.strokeStyle = 'rgba(243,198,90,.35)';
    c.lineWidth = 1;
    c.setLineDash([2, 3]);
    c.beginPath();
    c.arc(st.x, st.y, r, 0, TAU);
    c.stroke();
    c.setLineDash([]);
    return;
  }
  const t = thumb ? 0 : now();
  const glow = c.createRadialGradient(st.x, st.y, 2, st.x, st.y, r + 24);
  glow.addColorStop(0, `rgba(255,210,110,${0.45 + 0.1 * Math.sin(t * 3)})`);
  glow.addColorStop(1, 'rgba(255,170,60,0)');
  c.fillStyle = glow;
  c.fillRect(st.x - r - 24, st.y - r - 24, (r + 24) * 2, (r + 24) * 2);
  const img = sprite(`token${r}`, r * 2 + 8, r * 2 + 8, (g) => {
    const o = r + 4;
    g.fillStyle = 'rgba(0,0,0,.5)';
    g.beginPath();
    g.arc(o + 1.5, o + 2.5, r, 0, TAU);
    g.fill();
    const gr = g.createRadialGradient(o - 4, o - 4, 1, o, o, r + 1);
    gr.addColorStop(0, '#fff3c4');
    gr.addColorStop(0.5, '#e0b050');
    gr.addColorStop(1, '#6e4613');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(o, o, r, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(74,46,12,.8)';
    g.lineWidth = 0.8;
    g.beginPath();
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * TAU;
      g.moveTo(o + Math.cos(a) * (r - 2.5), o + Math.sin(a) * (r - 2.5));
      g.lineTo(o + Math.cos(a) * r, o + Math.sin(a) * r);
    }
    g.stroke();
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const rr = i % 2 ? r * 0.27 : r * 0.62;
      g.lineTo(o + Math.cos(a) * rr, o + 0.6 + Math.sin(a) * rr);
    }
    g.closePath();
    g.fillStyle = 'rgba(255,245,210,.8)';
    g.save();
    g.translate(0, 1);
    g.fill();
    g.restore();
    g.fillStyle = '#8a1c0a';
    g.fill();
  });
  c.drawImage(img, st.x - r - 4, st.y - r - 4 + (thumb ? 0 : Math.sin(t * 2) * 0.8), r * 2 + 8, r * 2 + 8);
}

function plate(c, p, { on }, labels) {
  const C = theme.colors;
  c.save();
  if (on) {
    const glow = c.createRadialGradient(p.x + p.w / 2, p.y + p.h - 4, 2, p.x + p.w / 2, p.y + p.h - 4, p.w * 0.8);
    glow.addColorStop(0, 'rgba(255,196,90,.55)');
    glow.addColorStop(1, 'rgba(255,160,60,0)');
    c.fillStyle = glow;
    c.fillRect(p.x - 24, p.y - 30, p.w + 48, p.h + 40);
  }
  c.setLineDash([2, 4]);
  c.strokeStyle = on ? alpha(C.plate, 0.55) : alpha(C.plate, 0.28);
  c.lineWidth = 1;
  c.strokeRect(p.x + 0.5, p.y + 0.5, p.w - 1, p.h - 1);
  c.setLineDash([]);
  const top = p.y + p.h - (on ? 6 : 10);
  const hgt = on ? 5 : 9;
  c.fillStyle = brassGradient(c, top, top + hgt, on ? ['#fff6d0', '#ffd27a', '#c9953f', '#5e3d12'] : ['#f3d58a', '#d7a84f', '#9a6824', '#4a2e0c']);
  c.beginPath();
  c.roundRect(p.x + 3, top, p.w - 6, hgt, 1.5);
  c.fill();
  c.strokeStyle = '#3a2208';
  c.lineWidth = 0.8;
  c.stroke();
  c.fillStyle = 'rgba(40,20,5,.7)';
  for (let x = p.x + 8; x < p.x + p.w - 7; x += 6) c.fillRect(x, top + 1.5, 2, hgt - 3);
  if (on) {
    c.fillStyle = 'rgba(255,225,150,.95)';
    c.fillRect(p.x + 5, top - 1, p.w - 10, 1);
  }
  c.restore();
  labels.push({ tag: p.id, x: p.x + p.w / 2, y: p.y - 8, lit: on });
}

/** A toggle plate's latch as a brass lever on an escutcheon: thrown right, with a lamp lit, while the plate is flipped on. */
function latch(c, p, { on, scale = 1 }, labels) {
  const [cx, cy] = latchAt(p);
  c.save();
  grow(c, cx, cy, scale);
  if (on) {
    const glow = c.createRadialGradient(cx + 16, cy - 2, 1, cx + 16, cy - 2, 12);
    glow.addColorStop(0, 'rgba(255,200,100,.8)');
    glow.addColorStop(1, 'rgba(255,160,60,0)');
    c.fillStyle = glow;
    c.fillRect(cx + 4, cy - 14, 24, 24);
  }
  c.fillStyle = 'rgba(0,0,0,.45)';
  c.beginPath();
  c.roundRect(cx - 14, cy - 4, 30, 13, 4);
  c.fill();
  c.fillStyle = brassGradient(c, cy - 6, cy + 7, ['#efd38a', '#c29340', '#86591c', '#3e260a']);
  c.beginPath();
  c.roundRect(cx - 15, cy - 6, 30, 13, 4);
  c.fill();
  c.strokeStyle = '#3a2208';
  c.lineWidth = 0.8;
  c.stroke();
  line(c, cx - 9, cy + 2, cx + 9, cy + 2, 2.2, 'rgba(30,15,3,.85)');
  const tx = cx + (on ? 9 : -9);
  line(c, cx, cy + 3, tx, cy - 9, 2.6, '#2a1806');
  line(c, cx, cy + 2, tx, cy - 10, 1.5, on ? '#fff0c0' : '#d7a84f');
  rivet(c, tx, cy - 10, 2.6);
  rivet(c, cx, cy + 2, 2);
  c.fillStyle = on ? '#ffd27a' : '#4a2e0c';
  c.beginPath();
  c.arc(cx + 16, cy - 2, 2.4, 0, TAU);
  c.fill();
  c.strokeStyle = '#2a1806';
  c.lineWidth = 0.8;
  c.stroke();
  c.restore();
  labels.push({ text: '⇄', x: p.x + p.w / 2 + 11, y: p.y - 4, color: theme.colors.plate, font: '700 13px system-ui' });
}

function mute(c, m, { t, at, thumb }, labels) {
  const C = theme.colors;
  const e = enamel(C.takes[m.take % C.takes.length]);
  const done = at >= 0 && t >= at;
  const flash = done ? Math.max(0, 1 - (t - at) / 40) : 0;
  c.save();
  c.beginPath();
  c.roundRect(m.x, m.y, m.w, m.h, 5);
  const felt = c.createLinearGradient(0, m.y, 0, m.y + m.h);
  felt.addColorStop(0, 'rgba(70,30,26,.82)');
  felt.addColorStop(1, 'rgba(34,14,12,.88)');
  c.fillStyle = felt;
  c.fill();
  if (flash) {
    c.fillStyle = e.c;
    c.globalAlpha = flash * 0.4;
    c.fill();
    c.globalAlpha = 1;
  }
  c.lineWidth = thumb ? 6 : 3;
  c.strokeStyle = '#3a2208';
  c.stroke();
  c.lineWidth = thumb ? 4 : 1.8;
  c.strokeStyle = done || thumb ? '#d9a84e' : '#a8772c';
  c.stroke();
  c.strokeStyle = done ? e.hi : alpha(e.c, 0.8);
  c.lineWidth = thumb ? 3 : 1.2;
  c.setLineDash(done || thumb ? [] : [4, 3]);
  c.beginPath();
  c.roundRect(m.x + 4, m.y + 4, m.w - 8, m.h - 8, 3);
  c.stroke();
  c.setLineDash([]);
  if (!thumb) for (const [x, y] of [[m.x + 4, m.y + 4], [m.x + m.w - 4, m.y + 4], [m.x + 4, m.y + m.h - 4], [m.x + m.w - 4, m.y + m.h - 4]]) rivet(c, x, y, 1.6);
  const s = thumb ? Math.min(m.w, m.h) / 44 : Math.min(1.1, Math.min(m.w, m.h) / 42);
  c.translate(m.x + m.w / 2, thumb ? m.y + m.h / 2 : m.y + 17 * s);
  c.scale(s, s);
  c.fillStyle = brassGradient(c, -10, 10);
  c.beginPath();
  c.moveTo(-15, -4);
  c.lineTo(-9, -4);
  c.lineTo(-1, -11);
  c.lineTo(-1, 11);
  c.lineTo(-9, 4);
  c.lineTo(-15, 4);
  c.closePath();
  c.fill();
  c.strokeStyle = '#3a2208';
  c.lineWidth = 1;
  c.stroke();
  c.strokeStyle = done ? e.hi : e.c;
  c.lineWidth = 3;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(5, -6);
  c.lineTo(15, 6);
  c.moveTo(15, -6);
  c.lineTo(5, 6);
  c.stroke();
  c.restore();
  if (!thumb) labels.push({ text: `MUTE ${m.take + 1}`, x: m.x + m.w / 2, y: m.y + 42, color: e.label, font: serif('bold 11px'), align: 'center' });
}

function lamp(c, x, y, r, col) {
  const g = c.createRadialGradient(x, y, 0, x, y, r * 3.2);
  g.addColorStop(0, alpha(col, 0.55));
  g.addColorStop(1, alpha(col, 0));
  c.fillStyle = g;
  c.fillRect(x - r * 3.2, y - r * 3.2, r * 6.4, r * 6.4);
  c.fillStyle = '#2a1806';
  c.beginPath();
  c.arc(x, y, r + 1.5, 0, TAU);
  c.fill();
  const b = c.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
  b.addColorStop(0, '#fff');
  b.addColorStop(0.45, col);
  b.addColorStop(1, mix(col, '#000000', 0.6));
  c.fillStyle = b;
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fill();
}

function gate(c, [ax, ay, bx, by], { open }) {
  along(c, ax, ay, bx, by, (L) => {
    const h = WALL_H + 2;
    if (open) {
      c.setLineDash([3, 4]);
      c.strokeStyle = 'rgba(230,200,140,.45)';
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(0, -h);
      c.lineTo(L, -h);
      c.moveTo(0, h);
      c.lineTo(L, h);
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = brassGradient(c, -h - 1, h + 1);
      c.fillRect(-3, -h - 1, 7, 2 * h + 2);
      c.fillRect(L - 4, -h - 1, 7, 2 * h + 2);
    } else {
      c.fillStyle = 'rgba(0,0,0,.45)';
      c.fillRect(2, -h + 4, L, 2 * h);
      c.fillStyle = brassGradient(c, -h - 1, h + 1);
      c.beginPath();
      c.roundRect(-3, -h - 1, L + 6, 2 * h + 2, 2);
      c.fill();
      c.strokeStyle = '#3a2208';
      c.lineWidth = 0.8;
      c.stroke();
      c.fillStyle = 'rgba(58,34,8,.55)';
      for (let s = 7; s < L - 4; s += 8) c.fillRect(s, -h + 1, 2, 2 * h - 2);
      c.fillStyle = 'rgba(255,245,210,.45)';
      c.fillRect(1, -h, L - 2, 1);
      rivet(c, 1.5, 0, 1.6);
      rivet(c, L - 1.5, 0, 1.6);
    }
    lamp(c, L / 2, 0, 3, open ? '#7dff7a' : '#ff5040');
  });
}

/** A pneumatic tube along the gate: a press enters at the plate end as a pressure column and flips the gate at the far end. */
function gateDelay(c, [ax, ay, bx, by], delay, held) {
  along(c, ax, ay, bx, by, (L) => {
    c.fillStyle = 'rgba(8,14,18,.78)';
    c.fillRect(0, -4, L, 8);
    c.fillStyle = 'rgba(220,245,250,.25)';
    c.fillRect(0, -3, L, 1.5);
    c.strokeStyle = 'rgba(220,245,250,.55)';
    c.lineWidth = 0.8;
    c.beginPath();
    c.moveTo(0, -4);
    c.lineTo(L, -4);
    c.moveTo(0, 4);
    c.lineTo(L, 4);
    c.stroke();
    const steps = delay / 30;
    c.fillStyle = brassGradient(c, -6, 6);
    for (let k = 0; k <= steps; k++) c.fillRect((L * k) / steps - 1.5, -6, 3, 12);
    if (!held) return;
    c.lineCap = 'round';
    let run = -1;
    for (let j = 0; j <= delay; j++) {
      const on = j < delay && held(j);
      if (on && run < 0) run = j;
      if (on || run < 0) continue;
      const s = (L * run) / delay;
      const e = (L * j) / delay;
      line(c, s, 0, e, 0, 14, 'rgba(255,190,90,.3)');
      line(c, s, 0, e, 0, 5, theme.colors.delayPulse);
      line(c, s, 0, e, 0, 1.5, theme.colors.delayHead);
      c.fillStyle = brassGradient(c, -4, 4);
      c.beginPath();
      c.roundRect(e - 6, -3.5, 12, 7, 3.5);
      c.fill();
      c.fillStyle = theme.colors.delayHead;
      c.fillRect(e - 4, -2, 8, 1);
      run = -1;
    }
  });
}

function fan(c, f, { on, thumb }, labels) {
  const AIR = theme.colors.fan;
  const len = Math.hypot(f.push[0], f.push[1]);
  const ux = f.push[0] / len;
  const uy = f.push[1] / len;
  const t = thumb ? 0 : now();
  c.save();
  c.fillStyle = on ? 'rgba(240,230,210,.08)' : 'rgba(240,230,210,.03)';
  c.fillRect(f.x, f.y, f.w, f.h);
  c.beginPath();
  c.rect(f.x, f.y, f.w, f.h);
  c.clip();
  const span = Math.abs(ux) * f.w + Math.abs(uy) * f.h;
  const across = Math.abs(uy) * f.w + Math.abs(ux) * f.h;
  const cx = f.x + f.w / 2;
  const cy = f.y + f.h / 2;
  const img = puff();
  for (let k = 0; k < Math.max(3, across / 16); k++) {
    const off = (k + 0.5) * 16 - across / 2;
    const speed = on ? 110 + ((k * 37) % 60) : 0;
    const a0 = ((((k * 53) % 97) / 97) * span + t * speed) % span;
    const x = cx + ux * (a0 - span / 2) - uy * off;
    const y = cy + uy * (a0 - span / 2) + ux * off;
    const tail = on ? 24 : 9;
    c.strokeStyle = on ? alpha(AIR, k % 2 ? 0.6 : 0.4) : alpha(AIR, 0.16);
    c.lineWidth = on ? 2 : 1.2;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(x - ux * tail, y - uy * tail);
    c.lineTo(x, y);
    c.stroke();
    if (on && !thumb && k % 2 === 0) {
      const fr = a0 / span;
      c.globalAlpha = 0.2 * Math.sin(Math.PI * fr);
      const r = 6 + 8 * fr;
      c.drawImage(img, x - r, y - r, r * 2, r * 2);
      c.globalAlpha = 1;
    }
  }
  c.restore();
  c.strokeStyle = on ? 'rgba(230,190,120,.65)' : 'rgba(220,180,110,.28)';
  c.setLineDash([2, 5]);
  c.lineWidth = 1.2;
  c.strokeRect(f.x + 0.5, f.y + 0.5, f.w - 1, f.h - 1);
  c.setLineDash([]);
  const vertical = Math.abs(ux) > Math.abs(uy);
  const d = thumb ? 14 : 9;
  const vent = vertical ? { x: ux > 0 ? f.x : f.x + f.w - d, y: f.y, w: d, h: f.h } : { x: f.x, y: uy > 0 ? f.y : f.y + f.h - d, w: f.w, h: d };
  c.fillStyle = 'rgba(0,0,0,.4)';
  c.fillRect(vent.x + 2, vent.y + 3, vent.w, vent.h);
  const g = vertical ? c.createLinearGradient(vent.x, 0, vent.x + vent.w, 0) : c.createLinearGradient(0, vent.y, 0, vent.y + vent.h);
  ['#fbe39c', '#c9953f', '#8d5f1f', '#4a2e0c'].forEach((s, i) => g.addColorStop(i / 3, s));
  c.fillStyle = g;
  c.fillRect(vent.x, vent.y, vent.w, vent.h);
  c.fillStyle = on ? 'rgba(20,10,2,.85)' : 'rgba(40,22,6,.6)';
  const slots = vertical ? vent.h : vent.w;
  for (let s = 6; s < slots - 4; s += 6) {
    if (vertical) c.fillRect(vent.x + 2, vent.y + s, vent.w - 4, 2);
    else c.fillRect(vent.x + s, vent.y + 2, 2, vent.h - 4);
  }
  if (!thumb) {
    const rr = Math.min(11, Math.max(7, Math.min(f.w, f.h) / 8));
    const hx = vertical ? vent.x + vent.w / 2 : vent.x + vent.w * 0.7;
    const hy = vertical ? vent.y + vent.h * 0.3 : vent.y + vent.h / 2;
    const px = hx + ux * (d / 2 + rr + 2);
    const py = hy + uy * (d / 2 + rr + 2);
    c.fillStyle = 'rgba(20,12,6,.8)';
    c.beginPath();
    c.arc(px, py, rr, 0, TAU);
    c.fill();
    c.strokeStyle = '#c9953f';
    c.lineWidth = 2;
    c.stroke();
    c.strokeStyle = on ? '#e8c270' : '#8d6a30';
    c.lineWidth = 2.2;
    const spin = on ? t * 14 : 0.4;
    c.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = spin + (k * TAU) / 6;
      c.moveTo(px, py);
      c.quadraticCurveTo(px + Math.cos(a + 0.5) * rr * 0.6, py + Math.sin(a + 0.5) * rr * 0.6, px + Math.cos(a) * (rr - 2), py + Math.sin(a) * (rr - 2));
    }
    c.stroke();
    rivet(c, px, py, 2.2);
    labels.push({ text: f.when?.length ? `fan: ${f.when.join('+')}${on ? '' : ' (off)'}` : 'fan', x: f.x + (vertical && ux > 0 ? d + 4 : 4), y: f.y + f.h - (!vertical && uy < 0 ? d + 5 : 6), color: on ? '#f4e6c2' : '#b8a888', font: serif('italic 600 10.5px') });
  }
}

/** A chain belt: an enamel (or brass) housing round a dark track whose chevron links run toward the moving end. */
function chainBelt(c, s, col, { thumb = false, lift = 0 } = {}) {
  const e = enamel(col);
  const dir = Math.sign(s.belt) || 1;
  const L = Math.hypot(s.bx - s.ax, s.by - s.ay) || 1;
  line(c, s.ax + 3 + lift, s.ay + 5 + lift, s.bx + 3 + lift, s.by + 5 + lift, 2 * PLANK_H + 8, 'rgba(0,0,0,.45)');
  along(c, s.ax, s.ay, s.bx, s.by, () => {
    const h = PLANK_H + 4;
    const body = c.createLinearGradient(0, -h, 0, h);
    body.addColorStop(0, e.hi);
    body.addColorStop(0.35, e.c);
    body.addColorStop(1, e.lo);
    c.fillStyle = body;
    c.beginPath();
    c.roundRect(-h, -h, L + 2 * h, 2 * h, h);
    c.fill();
    c.strokeStyle = '#3a2208';
    c.lineWidth = 1;
    c.stroke();
    c.fillStyle = '#1a1410';
    c.beginPath();
    c.roundRect(-h + 3, -h + 3, L + 2 * h - 6, 2 * h - 6, h - 3);
    c.fill();
    const gap = 9;
    const t = thumb ? 0 : now();
    const off = (t * Math.abs(s.belt) * 0.12) % gap;
    c.strokeStyle = '#e0b45a';
    c.lineWidth = 1.6;
    c.lineJoin = 'round';
    c.beginPath();
    for (let d = 3 + (dir > 0 ? off : gap - off); d < L - 3; d += gap) {
      c.moveTo(d - 2 * dir, -2.6);
      c.lineTo(d + 1.5 * dir, 0);
      c.lineTo(d - 2 * dir, 2.6);
    }
    c.stroke();
    const spin = (t * s.belt) / 40;
    gear(c, 0, 0, 5.5, 8, spin);
    gear(c, L, 0, 5.5, 8, spin);
  });
}

function belt(c, seg) {
  chainBelt(c, seg, theme.colors.belt);
}

/** Scaffolding as an iron girder in take 1's paint, fading to a dashed outline once it has gone. */
function scaffold(c, list = [], { present, color, text, thumb }) {
  const e = enamel(color);
  for (const [ax, ay, bx, by] of list) {
    const h = thumb ? 11 : 5;
    along(c, ax, ay, bx, by, (L) => {
      if (present) {
        c.fillStyle = 'rgba(0,0,0,.45)';
        c.fillRect(3, -h + 5, L, 2 * h);
        c.fillStyle = e.lo;
        c.fillRect(0, -h, L, 2 * h);
        c.strokeStyle = '#4a4540';
        c.lineWidth = thumb ? 3 : 1.4;
        c.beginPath();
        const step = h * 2;
        for (let s = 0; s < L; s += step) {
          c.moveTo(s, -h + 1);
          c.lineTo(Math.min(L, s + step / 2), h - 1);
          c.lineTo(Math.min(L, s + step), -h + 1);
        }
        c.stroke();
        c.fillStyle = e.c;
        c.fillRect(0, -h, L, thumb ? 4 : 2);
        c.fillRect(0, h - (thumb ? 4 : 2), L, thumb ? 4 : 2);
        if (!thumb) {
          for (let s = 0; s <= L; s += step) rivet(c, s, -h + 1, 1.1, true);
          c.setLineDash([6, 8]);
          c.lineDashOffset = calm.matches ? 0 : -performance.now() / 80;
          line(c, 0, 0, L, 0, 1.2, alpha(theme.colors.scaffoldDash, 0.55), 'butt');
          c.setLineDash([]);
        }
      } else {
        c.setLineDash([3, 6]);
        c.strokeStyle = alpha(e.c, 0.5);
        c.lineWidth = 1.2;
        c.beginPath();
        c.moveTo(0, -h);
        c.lineTo(L, -h);
        c.moveTo(0, h);
        c.lineTo(L, h);
        c.stroke();
        c.setLineDash([]);
      }
    });
    if (thumb) continue;
    const len = Math.hypot(bx - ax, by - ay);
    if (len <= 80) continue;
    c.save();
    c.translate((ax + bx) / 2, (ay + by) / 2);
    let a = Math.atan2(by - ay, bx - ax);
    if (a > Math.PI / 2 || a < -Math.PI / 2) a += Math.PI;
    c.rotate(a);
    c.font = serif('italic 600 10.5px');
    c.textAlign = 'center';
    c.lineJoin = 'round';
    c.lineWidth = 3;
    c.strokeStyle = theme.colors.labelHalo;
    const label = present ? text : `${text} (not now)`;
    c.strokeText(label, 0, -10);
    c.fillStyle = present ? e.label : alpha(e.label, 0.6);
    c.fillText(label, 0, -10);
    c.restore();
  }
}

function glass(c, ta, { touches, broken, thumb }) {
  const [ax, ay, bx, by] = ta.wall;
  const L = Math.hypot(bx - ax, by - ay) || 1;
  const hw = thumb ? 9 : 5;
  const rand = rng(ax * 7 + ay * 13 + bx * 17 + by);
  along(c, ax, ay, bx, by, () => {
    if (broken) {
      c.fillStyle = 'rgba(190,235,240,.55)';
      for (const [s, d] of [[0, 1], [L, -1]]) {
        c.beginPath();
        c.moveTo(s, -hw);
        c.lineTo(s + d * 13, -hw);
        c.lineTo(s + d * 7, 0);
        c.lineTo(s + d * 16, hw);
        c.lineTo(s, hw);
        c.fill();
      }
      if (!thumb) {
        c.strokeStyle = 'rgba(220,245,250,.35)';
        c.lineWidth = 0.7;
        for (let k = 0; k < 16; k++) {
          const sx = 14 + rand() * (L - 28);
          const sy = -8 + rand() * 30;
          const sz = 1.5 + rand() * 3;
          c.save();
          c.translate(sx, sy);
          c.rotate(rand() * 6);
          c.fillStyle = `rgba(200,240,250,${0.15 + rand() * 0.3})`;
          c.beginPath();
          c.moveTo(-sz, 0);
          c.lineTo(0, -sz * 0.6);
          c.lineTo(sz * 0.8, sz * 0.5);
          c.closePath();
          c.fill();
          c.stroke();
          c.restore();
        }
      }
    } else {
      const g = c.createLinearGradient(0, -hw, 0, hw);
      g.addColorStop(0, 'rgba(235,252,255,.7)');
      g.addColorStop(0.35, 'rgba(160,220,235,.22)');
      g.addColorStop(0.7, 'rgba(140,205,225,.18)');
      g.addColorStop(1, 'rgba(200,240,250,.55)');
      c.fillStyle = g;
      c.fillRect(0, -hw, L, hw * 2);
      c.fillStyle = 'rgba(255,255,255,.85)';
      c.fillRect(2, -hw, L - 4, 1);
      c.fillStyle = 'rgba(120,190,210,.7)';
      c.fillRect(2, hw - 1, L - 4, 1);
      c.strokeStyle = 'rgba(255,255,255,.55)';
      c.lineWidth = 1.2;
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
    c.fillStyle = brassGradient(c, -hw - 3, hw + 3);
    for (const s of [0, L]) c.fillRect(s - 4, -hw - 3, 8, 2 * hw + 6);
    if (!thumb) for (const s of [0, L]) {
      rivet(c, s, -hw + 0.5, 1.2);
      rivet(c, s, hw - 0.5, 1.2);
    }
  });
  if (thumb) return;
  c.save();
  c.font = serif('italic 600 10.5px');
  c.lineJoin = 'round';
  c.lineWidth = 3;
  c.strokeStyle = theme.colors.labelHalo;
  const text = broken ? 'glass: shattered' : `glass ${touches}/${ta.need}`;
  const x = Math.min(ax, bx) - 20;
  const y = Math.min(ay, by) - 6;
  c.strokeText(text, x, y);
  c.fillStyle = broken ? 'rgba(200,235,240,.7)' : '#d8f4fa';
  c.fillText(text, x, y);
  c.restore();
}

// ---------- parts ----------

/** Enamel for a part: dimmer once its take is kept, and cold grey iron while it can't go where it's held. */
function look(color, { locked = false, invalid = false } = {}) {
  const e = enamel(invalid ? '#6d6760' : color);
  return locked ? { ...e, hi: mix(e.hi, e.c, 0.45) } : e;
}

/** A brass glow under a held or hovered part; red while it can't be placed. */
function partGlow(c, s, color, { held = false, hover = false, invalid = false }, w = 2 * PLANK_H + 12) {
  if (!held && !hover) return;
  line(c, s.ax, s.ay, s.bx, s.by, w + 6, invalid ? alpha(theme.colors.invalid, 0.3) : 'rgba(255,214,130,.2)');
  line(c, s.ax, s.ay, s.bx, s.by, w, invalid ? alpha(theme.colors.invalid, 0.55) : 'rgba(255,220,140,.45)');
}

const lift = (l) => (l.held ? 5 : 0);

/** An enamel beam with brass end caps and rivets; a ringing part is drawn bent as layered strokes. */
function enamelBeam(c, s, e, { h = PLANK_H + 1, bend = null, up = 0, rivets = true } = {}) {
  line(c, s.ax + 3 + up, s.ay + 5 + up, s.bx + 3 + up, s.by + 5 + up, 2 * h + 2, 'rgba(0,0,0,.5)');
  if (bend) {
    strokeBent(c, s, bend, { width: 2 * h + 2, color: '#8d5f1f' });
    strokeBent(c, s, bend, { width: 2 * h - 2.6, color: e.c });
    strokeBent(c, s, bend, { width: 1.2, color: alpha(e.hi, 0.9), oy: -h * 0.4 });
    return;
  }
  along(c, s.ax, s.ay, s.bx, s.by, (L) => {
    const edge = brassGradient(c, -h - 1, h + 1);
    c.fillStyle = edge;
    c.beginPath();
    c.roundRect(-2, -h - 1, L + 4, 2 * h + 2, 2);
    c.fill();
    const en = c.createLinearGradient(0, -h + 1, 0, h - 1);
    en.addColorStop(0, e.hi);
    en.addColorStop(0.35, e.c);
    en.addColorStop(1, e.lo);
    c.fillStyle = en;
    c.fillRect(4, -h + 1.3, L - 8, 2 * h - 2.6);
    c.fillStyle = 'rgba(255,255,255,.35)';
    c.fillRect(6, -h + 1.8, L - 12, 1);
    rivet(c, 1.5, 0, 1.6);
    rivet(c, L - 1.5, 0, 1.6);
    if (rivets) for (let x = 22; x < L - 14; x += 22) rivet(c, x, 0, 1.1);
  });
}

function plank(c, p, color, l = {}) {
  const s = partSegment(p);
  const e = look(color, l);
  partGlow(c, s, color, l);
  strung(c, p, s, 2 * PLANK_H + 2, (bend) => {
    enamelBeam(c, s, e, { bend, up: lift(l), rivets: false });
    const d = bend ? bend(0.5) / PART_TYPES[p.type].len : 0;
    rivet(c, p.x - (s.by - s.ay) * d, p.y + (s.bx - s.ax) * d, 2.4);
  });
}

function lever(c, p, angle, e, { glow = null, brass = false } = {}) {
  const [left, right] = seesawArms(p);
  const cs = Math.cos(angle);
  const sn = Math.sin(angle);
  c.fillStyle = 'rgba(0,0,0,.45)';
  c.beginPath();
  c.moveTo(p.x - 1, p.y + 4);
  c.lineTo(p.x - 9, p.y + 25);
  c.lineTo(p.x + 17, p.y + 25);
  c.lineTo(p.x + 9, p.y + 4);
  c.fill();
  const st = c.createLinearGradient(p.x - 10, 0, p.x + 10, 0);
  st.addColorStop(0, '#1a1816');
  st.addColorStop(0.45, '#6d6760');
  st.addColorStop(1, '#151311');
  c.fillStyle = st;
  c.beginPath();
  c.moveTo(p.x - 4, p.y);
  c.lineTo(p.x + 4, p.y);
  c.lineTo(p.x + 10, p.y + 20);
  c.lineTo(p.x - 10, p.y + 20);
  c.closePath();
  c.fill();
  c.fillRect(p.x - 17, p.y + 19, 34, 4);
  rivet(c, p.x - 13, p.y + 21, 1.3, true);
  rivet(c, p.x + 13, p.y + 21, 1.3, true);
  const seg = { ax: p.x - cs * left, ay: p.y - sn * left, bx: p.x + cs * right, by: p.y + sn * right };
  if (glow) partGlow(c, seg, glow.color, glow);
  strung(c, p, seg, 2 * PLANK_H + 3, (bend) => {
    if (brass) {
      line(c, seg.ax + 3, seg.ay + 6, seg.bx + 3, seg.by + 6, 12, 'rgba(0,0,0,.5)');
      if (bend) {
        strokeBent(c, seg, bend, { width: 12, color: '#b5822f' });
        strokeBent(c, seg, bend, { width: 3, color: '#fff0c0', oy: -2 });
        return;
      }
      along(c, seg.ax, seg.ay, seg.bx, seg.by, (L) => {
        c.fillStyle = brassGradient(c, -6, 6, ['#fff3c4', '#deae52', '#9a6824', '#3a2208']);
        c.beginPath();
        c.roundRect(-3, -6, L + 6, 12, 3);
        c.fill();
        c.fillStyle = 'rgba(30,14,2,.85)';
        for (let x = 14; x < L - 8; x += 18) {
          if (Math.abs(x - left) < 18) continue;
          c.beginPath();
          c.ellipse(x, 0, 5, 2.4, 0, 0, TAU);
          c.fill();
        }
        c.fillStyle = 'rgba(255,250,220,.45)';
        c.fillRect(2, -5, L - 4, 1);
      });
    } else {
      enamelBeam(c, seg, e, { h: PLANK_H + 1.5, bend, up: glow?.held ? 5 : 0 });
    }
    if (left === right || bend) return;
    const k = (left > right ? right : -left) * 0.68;
    c.save();
    c.translate(p.x + cs * k, p.y + sn * k);
    c.rotate(angle);
    c.fillStyle = brassGradient(c, PLANK_H, PLANK_H + 8, ['#fbe39c', '#b5822f', '#6e4613', '#3a2208']);
    c.beginPath();
    c.roundRect(-8, PLANK_H + 1, 16, 7, 2);
    c.fill();
    c.restore();
  });
  gear(c, p.x, p.y, 10, 12, angle * 1.8);
  rivet(c, p.x, p.y, 3);
}

function seesaw(c, p, color, l = {}) {
  lever(c, p, l.angle, look(color, l), { glow: l.held || l.hover ? { ...l, color } : null });
}

function trampoline(c, p, color, l = {}) {
  const s = partSegment(p);
  const e = look(color, l);
  partGlow(c, s, color, l);
  strung(c, p, s, 2 * PLANK_H, (bend) => {
    const L = Math.hypot(s.bx - s.ax, s.by - s.ay);
    const flip = s.bx - s.ax < 0 ? -1 : 1;
    const nx = (-(s.by - s.ay) / L) * flip;
    const ny = ((s.bx - s.ax) / L) * flip;
    const at = (f, k) => [s.ax + (s.bx - s.ax) * f + nx * k, s.ay + (s.by - s.ay) * f + ny * k];
    const give = (f) => (bend ? bend(f) * flip : 0);
    const up = lift(l);
    line(c, ...at(0.06, 13).map((v, i) => v + (i ? 5 : 3) + up), ...at(0.94, 13).map((v, i) => v + (i ? 5 : 3) + up), 5, 'rgba(0,0,0,.45)');
    line(c, ...at(0.04, 13), ...at(0.96, 13), 4, '#2a2623');
    line(c, ...at(0.04, 12.4), ...at(0.96, 12.4), 1, '#6d6760');
    c.strokeStyle = '#d9a84e';
    c.lineWidth = 1.4;
    c.lineJoin = 'round';
    for (const f of [0.25, 0.5, 0.75]) {
      const top = give(f) + 3;
      c.beginPath();
      for (let i = 0; i <= 6; i++) {
        const k = top + ((11 - top) * i) / 6;
        c.lineTo(...at(f + (i % 2 ? 0.045 : -0.045), k));
      }
      c.stroke();
    }
    for (const f of [0.08, 0.92]) line(c, ...at(f, give(f)), ...at(f, 13), 3, '#8d5f1f');
    if (bend) {
      strokeBent(c, s, bend, { width: 2 * PLANK_H + 1, color: '#8d5f1f' });
      strokeBent(c, s, bend, { width: 2 * PLANK_H - 3, color: e.c });
    } else {
      along(c, s.ax, s.ay, s.bx, s.by, (Ls) => {
        const h = PLANK_H + 0.5;
        c.fillStyle = brassGradient(c, -h, h);
        c.beginPath();
        c.roundRect(-2, -h, Ls + 4, 2 * h, h);
        c.fill();
        const en = c.createLinearGradient(0, -h + 1.5, 0, h - 1.5);
        en.addColorStop(0, e.hi);
        en.addColorStop(0.4, e.c);
        en.addColorStop(1, e.lo);
        c.fillStyle = en;
        c.fillRect(5, -h + 1.5, Ls - 10, 2 * h - 3);
        c.fillStyle = 'rgba(20,10,2,.35)';
        for (let x = 9; x < Ls - 7; x += 5) c.fillRect(x, -h + 1.5, 1, 2 * h - 3);
      });
    }
  });
}

function conveyor(c, p, color, l = {}) {
  const s = partSegment(p);
  partGlow(c, s, color, l, 2 * PLANK_H + 16);
  chainBelt(c, s, look(color, l).c, { lift: lift(l) });
}

function bumper(c, p, color, l = {}) {
  const r = PART_TYPES.bumper.r;
  const e = look(color, l);
  const up = lift(l);
  c.fillStyle = 'rgba(0,0,0,.5)';
  c.beginPath();
  c.arc(p.x + 3 + up, p.y + 5 + up, r + 1, 0, TAU);
  c.fill();
  if (l.held || l.hover || l.lit) {
    const g = c.createRadialGradient(p.x, p.y, r, p.x, p.y, r + (l.lit ? 14 : 9));
    g.addColorStop(0, l.invalid ? alpha(theme.colors.invalid, 0.6) : l.lit ? alpha(e.c, 0.8) : 'rgba(255,220,140,.5)');
    g.addColorStop(1, 'rgba(255,220,140,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(p.x, p.y, r + 14, 0, TAU);
    c.fill();
  }
  const ring = c.createRadialGradient(p.x - 4, p.y - 5, 1, p.x, p.y, r + 1);
  ring.addColorStop(0, e.hi);
  ring.addColorStop(0.55, e.c);
  ring.addColorStop(1, e.lo);
  c.fillStyle = ring;
  c.beginPath();
  c.arc(p.x, p.y, r, 0, TAU);
  c.fill();
  c.strokeStyle = '#3a2208';
  c.lineWidth = 1.2;
  c.stroke();
  const dome = c.createRadialGradient(p.x - 3, p.y - 3, 0.5, p.x, p.y, r - 4);
  dome.addColorStop(0, l.lit ? '#ffffff' : '#fff3c4');
  dome.addColorStop(0.45, l.lit ? '#ffe9a0' : '#deae52');
  dome.addColorStop(1, '#5e3d12');
  c.fillStyle = dome;
  c.beginPath();
  c.arc(p.x, p.y, r - 4.5, 0, TAU);
  c.fill();
  for (let k = 0; k < 6; k++) rivet(c, p.x + Math.cos((k * TAU) / 6 + 0.5) * (r - 2.2), p.y + Math.sin((k * TAU) / 6 + 0.5) * (r - 2.2), 1);
}

function spout(c, s, thumb) {
  const t = thumb ? 0 : now();
  const half = 13;
  const top = Math.max(-2, s.y - 48);
  const bot = s.y - R - 4;
  if (bot - top > 3) {
    const g = c.createLinearGradient(s.x - half, 0, s.x + half, 0);
    g.addColorStop(0, '#2a1007');
    g.addColorStop(0.2, '#9a4c24');
    g.addColorStop(0.36, '#f7c591');
    g.addColorStop(0.55, '#c86c38');
    g.addColorStop(1, '#2a1007');
    c.fillStyle = 'rgba(0,0,0,.5)';
    c.fillRect(s.x - half + 4, top + 4, half * 2, bot - top);
    c.fillStyle = g;
    c.fillRect(s.x - half, top, half * 2, bot - top);
  }
  c.fillStyle = '#120a06';
  c.beginPath();
  c.ellipse(s.x, bot + 3, half - 1, 3.5, 0, 0, TAU);
  c.fill();
  const fl = c.createLinearGradient(0, bot - 5, 0, bot + 3);
  fl.addColorStop(0, '#fbe39c');
  fl.addColorStop(0.5, '#b5822f');
  fl.addColorStop(1, '#4a2e0c');
  c.fillStyle = fl;
  c.beginPath();
  c.roundRect(s.x - half - 5, bot - 5, half * 2 + 10, 7, 2);
  c.fill();
  if (thumb) return;
  for (let k = 0; k < 4; k++) rivet(c, s.x - half - 1 + (k * (half * 2 + 2)) / 3, bot - 1.5, 1.2);
  if (top <= 0 && bot - top > 24) {
    const wy = top + (bot - top) * 0.45;
    const wx = s.x + half + 11;
    line(c, s.x + half, wy, wx, wy, 3.5, '#5a544d');
    c.save();
    c.strokeStyle = '#5a0f0a';
    c.lineWidth = 3.2;
    c.beginPath();
    c.arc(wx, wy, 8, 0, TAU);
    c.stroke();
    c.strokeStyle = '#c0332a';
    c.lineWidth = 1.8;
    c.stroke();
    c.lineWidth = 1.4;
    c.beginPath();
    for (let k = 0; k < 5; k++) {
      const a = (k * TAU) / 5 + 0.3;
      c.moveTo(wx, wy);
      c.lineTo(wx + Math.cos(a) * 8, wy + Math.sin(a) * 8);
    }
    c.stroke();
    c.restore();
    rivet(c, wx, wy, 2.4);
  }
  steam(c, s.x + half + 2, bot - 4, t, 0.8);
}

function plaque(c, text, x, y, lit) {
  c.font = serif('bold 11px');
  const w = c.measureText(text.split('').join(' ')).width + 22;
  c.fillStyle = 'rgba(0,0,0,.5)';
  c.beginPath();
  c.roundRect(x - w / 2 + 1.5, y - 9 + 2.5, w, 18, 3);
  c.fill();
  c.fillStyle = brassGradient(c, y - 9, y + 9, ['#fbe39c', '#dcb058', '#b5822f', '#7a4f16']);
  c.beginPath();
  c.roundRect(x - w / 2, y - 9, w, 18, 3);
  c.fill();
  c.strokeStyle = '#4a2e0c';
  c.lineWidth = 0.8;
  c.stroke();
  rivet(c, x - w / 2 + 5, y, 1.3);
  rivet(c, x + w / 2 - 5, y, 1.3);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const spaced = text.split('').join(' ');
  c.fillStyle = 'rgba(255,240,200,.7)';
  c.fillText(spaced, x, y + 1.5);
  c.fillStyle = lit ? '#7a1a08' : '#3a2208';
  c.fillText(spaced, x, y + 0.5);
}

function tag(c, text, x, y, lit) {
  const r = 8;
  if (lit) {
    const g = c.createRadialGradient(x, y, r, x, y, r + 9);
    g.addColorStop(0, 'rgba(255,200,100,.55)');
    g.addColorStop(1, 'rgba(255,200,100,0)');
    c.fillStyle = g;
    c.fillRect(x - r - 9, y - r - 9, (r + 9) * 2, (r + 9) * 2);
  }
  c.fillStyle = 'rgba(0,0,0,.5)';
  c.beginPath();
  c.arc(x + 1, y + 2, r, 0, TAU);
  c.fill();
  const g = c.createLinearGradient(0, y - r, 0, y + r);
  g.addColorStop(0, lit ? '#fff6d0' : '#fbe39c');
  g.addColorStop(0.5, lit ? '#e8b85a' : '#c9953f');
  g.addColorStop(1, '#7a4f16');
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fill();
  c.strokeStyle = '#4a2e0c';
  c.lineWidth = 1;
  c.stroke();
  c.strokeStyle = 'rgba(74,46,12,.5)';
  c.beginPath();
  c.arc(x, y, r - 2, 0, TAU);
  c.stroke();
  c.font = serif('bold 11px');
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = 'rgba(255,240,200,.7)';
  c.fillText(text, x, y + 1.6);
  c.fillStyle = lit ? '#8a1a08' : '#3a2208';
  c.fillText(text, x, y + 0.6);
}

function labels(c, list) {
  c.save();
  for (const l of list) {
    if (l.plaque) plaque(c, l.plaque, l.x, l.y, l.lit);
    else if (l.tag) tag(c, l.tag, l.x, l.y, l.lit);
  }
  c.textBaseline = 'alphabetic';
  c.lineJoin = 'round';
  c.lineWidth = 3;
  c.strokeStyle = theme.colors.labelHalo;
  for (const l of list) {
    if (l.plaque || l.tag) continue;
    c.font = l.font.includes(SERIF) ? l.font : serif(`italic ${l.font.replace(/system-ui.*$/, '').trim()}`);
    c.textAlign = l.align || 'left';
    c.strokeText(l.text, l.x, l.y);
    c.fillStyle = l.color.length === 7 ? mix(l.color, '#ffffff', 0.15) : l.color;
    c.fillText(l.text, l.x, l.y);
  }
  c.restore();
}

// ---------- marbles, trails and labels ----------

function ghostLabel(c, x, y, text, color, place) {
  c.font = serif('italic bold 11.5px');
  const [lx, ly] = place(c.measureText(text).width);
  c.lineJoin = 'round';
  c.lineWidth = 3;
  c.strokeStyle = theme.colors.labelHalo;
  c.strokeText(text, lx, ly);
  c.fillStyle = color.length === 7 ? mix(color, '#ffffff', 0.3) : color;
  c.fillText(text, lx, ly);
}

function trail(c, rec, upto, color, a = 1, dashed = false, width = 2) {
  const n = Math.min(upto, rec.ticks);
  if (n < 2) return;
  const path = new Path2D();
  path.moveTo(rec.frames[0], rec.frames[1]);
  for (let i = 1; i < n; i++) {
    const x = rec.frames[i * 2];
    const y = rec.frames[i * 2 + 1];
    if (jumped(rec, i)) path.moveTo(x, y);
    else path.lineTo(x, y);
  }
  c.save();
  c.lineJoin = 'round';
  c.lineCap = 'round';
  if (dashed) c.setLineDash([3, 5]);
  if (width <= 3) {
    c.globalAlpha = a * 0.8;
    c.strokeStyle = 'rgba(0,0,0,.6)';
    c.lineWidth = width + 1.4;
    c.translate(0.8, 1.1);
    c.stroke(path);
    c.translate(-0.8, -1.1);
  }
  c.globalAlpha = a;
  c.strokeStyle = color;
  c.lineWidth = width <= 3 ? width * 0.8 : width;
  c.stroke(path);
  c.restore();
}

const recPos = (rec, t) => {
  const i = Math.min(t, rec.ticks - 1) * 2;
  return [rec.frames[i], rec.frames[i + 1]];
};

/** The live marble leaves a wisp of steam. */
function comet(c, rec, t) {
  const n = Math.min(t, rec.ticks - 1);
  const img = puff();
  c.save();
  for (let i = Math.max(1, n - 60); i < n - 3; i += 6) {
    const [x, y] = recPos(rec, i);
    if (jumped(rec, i)) continue;
    const f = (n - i) / 60;
    const r = 5 + f * 12;
    c.globalAlpha = 0.28 * (1 - f);
    c.drawImage(img, x - r, y - f * 10 - r, r * 2, r * 2);
  }
  c.restore();
}

function bearing(c, x, y, spin) {
  const img = sprite('bearing', R * 2 + 12, R * 2 + 12, (g) => {
    const o = R + 4;
    g.fillStyle = 'rgba(0,0,0,.5)';
    g.beginPath();
    g.ellipse(o + 3, o + 6, R * 0.95, R * 0.55, 0, 0, TAU);
    g.fill();
    const gr = g.createRadialGradient(o - R * 0.35, o - R * 0.45, 0.5, o, o, R);
    gr.addColorStop(0, '#ffffff');
    gr.addColorStop(0.18, '#e8e6e2');
    gr.addColorStop(0.5, '#8d8a85');
    gr.addColorStop(0.78, '#3a3835');
    gr.addColorStop(1, '#141312');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(o, o, R, 0, TAU);
    g.fill();
    g.globalCompositeOperation = 'screen';
    const w = g.createLinearGradient(0, o + R * 0.2, 0, o + R);
    w.addColorStop(0, 'rgba(255,170,80,0)');
    w.addColorStop(1, 'rgba(255,170,80,.55)');
    g.fillStyle = w;
    g.beginPath();
    g.arc(o, o, R - 0.5, 0, Math.PI);
    g.fill();
    g.globalCompositeOperation = 'source-over';
    g.strokeStyle = 'rgba(255,255,255,.35)';
    g.lineWidth = 0.6;
    g.beginPath();
    g.arc(o, o, R - 0.4, Math.PI * 1.1, Math.PI * 1.6);
    g.stroke();
  });
  c.drawImage(img, x - R - 4, y - R - 4, R * 2 + 12, R * 2 + 12);
  c.save();
  c.translate(x, y);
  c.rotate(spin);
  c.strokeStyle = 'rgba(20,20,20,.35)';
  c.lineWidth = 1;
  c.beginPath();
  c.arc(0, 0, R * 0.62, -0.5, 0.9);
  c.stroke();
  c.restore();
}

function orb(c, x, y, color, n, armed) {
  const e = enamel(color);
  const img = sprite(`orb${e.c}${armed}`, R * 2 + 28, R * 2 + 28, (g) => {
    const o = R + 14;
    const halo = g.createRadialGradient(o, o, R * 0.6, o, o, R + 13);
    halo.addColorStop(0, alpha(e.c, armed ? 0.55 : 0.25));
    halo.addColorStop(1, alpha(e.c, 0));
    g.fillStyle = halo;
    g.fillRect(0, 0, o * 2, o * 2);
    const gr = g.createRadialGradient(o + R * 0.25, o + R * 0.35, 0.5, o, o, R);
    gr.addColorStop(0, alpha(e.hi, 0.8));
    gr.addColorStop(0.45, alpha(e.c, 0.45));
    gr.addColorStop(0.85, alpha(e.c, 0.72));
    gr.addColorStop(1, alpha(e.lo, 0.95));
    g.fillStyle = gr;
    g.beginPath();
    g.arc(o, o, R, 0, TAU);
    g.fill();
    g.strokeStyle = e.hi;
    g.lineWidth = 1.4;
    g.globalAlpha = armed ? 1 : 0.55;
    g.beginPath();
    g.arc(o, o, R - 0.6, 0, TAU);
    g.stroke();
    g.globalAlpha = 1;
    g.fillStyle = 'rgba(255,255,255,.85)';
    g.beginPath();
    g.ellipse(o - R * 0.42, o - R * 0.48, R * 0.28, R * 0.15, -0.6, 0, TAU);
    g.fill();
  });
  c.drawImage(img, x - R - 14, y - R - 14, R * 2 + 28, R * 2 + 28);
  c.font = serif('bold 11px');
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  c.lineWidth = 2.5;
  c.strokeStyle = alpha(e.lo, 0.95);
  c.strokeText(String(n), x + 0.5, y + 1.5);
  c.fillStyle = '#ffffff';
  c.fillText(String(n), x + 0.5, y + 1.5);
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
}

function marble(c, x, y, color, kind, spin = 0, notches = 1) {
  if (kind === 'live') {
    c.strokeStyle = 'rgba(255,214,130,.75)';
    c.lineWidth = 1.2;
    c.setLineDash([3, 3]);
    c.beginPath();
    c.arc(x, y, R + 5, 0, TAU);
    c.stroke();
    c.setLineDash([]);
    bearing(c, x, y, spin);
  } else if (kind === 'armed') {
    orb(c, x, y, color, notches, true);
  } else {
    c.fillStyle = alpha(color.slice(0, 7), 0.1);
    c.beginPath();
    c.arc(x, y, R, 0, TAU);
    c.fill();
    c.strokeStyle = alpha(color.slice(0, 7), 0.75);
    c.lineWidth = 1.4;
    c.setLineDash([3, 3]);
    c.stroke();
    c.setLineDash([]);
  }
}

function takeBadge(c, x, y, k) {
  const e = enamel(theme.colors.takes[k]);
  c.fillStyle = '#3a2208';
  c.beginPath();
  c.arc(x, y, 7, 0, TAU);
  c.fill();
  c.fillStyle = '#c9953f';
  c.beginPath();
  c.arc(x, y, 6.2, 0, TAU);
  c.fill();
  c.fillStyle = e.lo;
  c.beginPath();
  c.arc(x, y, 4.8, 0, TAU);
  c.fill();
  c.fillStyle = '#ffffff';
  c.font = serif('bold 9px');
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(String(k + 1), x, y + 0.5);
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
}

/** The ◀◀ mark as a small brass plate with the arrows in the take's enamel. */
function reverseBadge(c, x, y, color, scale = 1) {
  const s = 3.6 * scale;
  c.fillStyle = '#3a2208';
  c.beginPath();
  c.roundRect(x - 1.75 * s, y - 1.4 * s, 3.5 * s, 2.8 * s, 1.4 * s);
  c.fill();
  c.fillStyle = '#c9953f';
  c.beginPath();
  c.roundRect(x - 1.55 * s, y - 1.2 * s, 3.1 * s, 2.4 * s, 1.2 * s);
  c.fill();
  c.fillStyle = enamel(color).lo;
  rewindGlyph(c, x, y, s * 0.95);
  c.fill();
}

/** The 2× or ½× stamped on a small brass plate in the take's enamel. */
function speedBadge(c, x, y, color, scale = 1, speed = 2) {
  const s = 3.6 * scale;
  c.fillStyle = '#3a2208';
  c.beginPath();
  c.roundRect(x - 2.25 * s, y - 1.4 * s, 4.5 * s, 2.8 * s, 1.4 * s);
  c.fill();
  c.fillStyle = '#c9953f';
  c.beginPath();
  c.roundRect(x - 2.05 * s, y - 1.2 * s, 4.1 * s, 2.4 * s, 1.2 * s);
  c.fill();
  c.fillStyle = enamel(color).lo;
  c.font = serif(`bold ${(2.4 * s).toFixed(1)}px`);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(speedText(speed), x, y + 0.15 * s);
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
}

// ---------- the pressure-gauge looper ----------

function gaugeFace() {
  return sprite('gauge', 120, 120, (c) => {
    const cx = 60;
    const cy = 60;
    const bz = c.createLinearGradient(0, 0, 120, 120);
    bz.addColorStop(0, '#fff0c0');
    bz.addColorStop(0.3, '#c9953f');
    bz.addColorStop(0.6, '#6a430f');
    bz.addColorStop(1, '#d8a850');
    c.fillStyle = bz;
    c.beginPath();
    c.arc(cx, cy, 58, 0, TAU);
    c.fill();
    c.strokeStyle = '#2d1a05';
    c.lineWidth = 1;
    c.stroke();
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU + 0.2;
      rivet(c, cx + Math.cos(a) * 54, cy + Math.sin(a) * 54, 1.8);
    }
    const face = c.createRadialGradient(cx - 10, cy - 14, 4, cx, cy, 50);
    face.addColorStop(0, '#fbf3dc');
    face.addColorStop(0.75, '#e8d6a8');
    face.addColorStop(1, '#a88a55');
    c.fillStyle = face;
    c.beginPath();
    c.arc(cx, cy, 49, 0, TAU);
    c.fill();
    const at = (f) => Math.PI * 0.75 + Math.PI * 1.5 * f;
    c.strokeStyle = '#3a2412';
    for (let k = 0; k <= 20; k++) {
      const a = at(k / 20);
      const big = k % 5 === 0;
      c.lineWidth = big ? 1.6 : 0.8;
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * (big ? 38 : 41), cy + Math.sin(a) * (big ? 38 : 41));
      c.lineTo(cx + Math.cos(a) * 45, cy + Math.sin(a) * 45);
      c.stroke();
    }
    c.strokeStyle = 'rgba(180,30,20,.6)';
    c.lineWidth = 3;
    c.beginPath();
    c.arc(cx, cy, 43, at(0.88), at(1));
    c.stroke();
    c.font = serif('italic 7px');
    c.fillStyle = '#5b3a1c';
    c.textAlign = 'center';
    c.fillText('takes', cx, cy + 42);
  });
}

function looper(c, S, { n, k, rec, span, t, running, mutedAt, reversed = () => false, speed = () => 1 }) {
  const C = theme.colors;
  c.save();
  c.scale(S / 120, S / 120);
  const cx = 60;
  const cy = 60;
  c.drawImage(gaugeFace(), 0, 0, 120, 120);
  const a0 = Math.PI * 0.75;
  const sweep = Math.PI * 1.5;
  const at = (v) => a0 + sweep * (span > 1 ? Math.min(1, v / (span - 1)) : 0);
  const radius = (i) => (n === 1 ? 30 : 13 + (i * 19) / (n - 1));
  c.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const r = radius(i);
    const color = i === k ? STEEL : C.takes[i];
    c.lineWidth = 5.5;
    c.setLineDash(i > k ? [1.5, 5] : []);
    c.strokeStyle = i > k ? 'rgba(58,36,18,.35)' : alpha(C.takes[i], 0.25);
    c.beginPath();
    c.arc(cx, cy, r, a0, a0 + sweep);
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
        c.shadowColor = color;
        c.shadowBlur = 10 * (1 - since / 30);
      }
    }
    if (to <= from) continue;
    if (i < k) [from, to] = ringSpan(from, to, speed(i), span);
    c.strokeStyle = color;
    c.beginPath();
    ringArc(c, cx, cy, r, at(from), at(to), i < k && reversed(i));
    c.stroke();
    c.shadowBlur = 0;
  }
  c.save();
  c.translate(cx, cy);
  c.rotate(at(span ? t : 0));
  c.fillStyle = 'rgba(0,0,0,.35)';
  c.beginPath();
  c.moveTo(-9, -1.8);
  c.lineTo(44, 1.2);
  c.lineTo(-9, 4.6);
  c.fill();
  c.fillStyle = '#1d2a4a';
  c.beginPath();
  c.moveTo(-10, -2.8);
  c.lineTo(44, -0.6);
  c.lineTo(44, 0.6);
  c.lineTo(-10, 2.8);
  c.closePath();
  c.fill();
  c.restore();
  gear(c, cx, cy, 7, 10, 0.3);
  const gl = c.createLinearGradient(cx - 40, cy - 50, cx + 20, cy + 10);
  gl.addColorStop(0, 'rgba(255,255,255,.4)');
  gl.addColorStop(0.5, 'rgba(255,255,255,0)');
  c.fillStyle = gl;
  c.beginPath();
  c.arc(cx, cy, 49, Math.PI * 0.9, Math.PI * 1.9);
  c.fill();
  c.restore();
}

/** The timeline as ticker tape: a parchment strip per take, each event a brass-rimmed stud in the take's mark shape. */
function lanes(c, w, h, { recs, plan, rec, span, mutedAt, kinds }) {
  const C = theme.colors;
  const rowH = h / recs.length;
  recs.forEach((r, k) => {
    const y = (k + 0.5) * rowH;
    const color = C.takes[k % C.takes.length];
    const band = Math.max(3, rowH * 0.72);
    c.fillStyle = 'rgba(226, 204, 152, 0.10)';
    c.fillRect(0, y - band / 2, w, band);
    c.fillStyle = 'rgba(226, 204, 152, 0.22)';
    c.fillRect(0, y - band / 2, w, 0.75);
    c.fillRect(0, y + band / 2 - 0.75, w, 0.75);
    const from = !plan && k < recs.length - 1 && rec.armedAt[k] >= 0 ? rec.armedAt[k] : 0;
    const until = !plan && k < recs.length - 1 && mutedAt(k) >= 0 ? mutedAt(k) : span;
    let lastX = -Infinity;
    for (const ev of r.events) {
      if (!kinds.has(ev.kind) || ev.t > until) continue;
      const x = (ev.t / span) * w;
      if (x - lastX < 4) continue;
      lastX = x;
      const loud = Math.min(1, (ev.v || 600) / 900);
      const size = 1 + Math.min(rowH / 2 - 0.5, 1.5 + 2 * loud);
      c.globalAlpha = ev.t < from ? 0.3 : 0.6 + 0.4 * loud;
      c.fillStyle = '#c9a45c';
      theme.draw.takeMark(c, x, y, size + 1.2, k);
      c.fillStyle = color;
      theme.draw.takeMark(c, x, y, size, k);
    }
    c.globalAlpha = 1;
  });
}

function labelWidth(c, l) {
  c.save();
  c.font = l.font.includes(SERIF) ? l.font : serif(`italic ${l.font.replace(/system-ui.*$/, '').trim()}`);
  const w = c.measureText(l.text).width;
  c.restore();
  return w;
}

/** Goal confetti: every third piece a little brass or copper gear, the rest enamel rivets in the burst's colours. */
function confetti(c, p) {
  if (p.n % 3 === 0) return gear(c, 0, 0, Math.round(p.size) + 1, 7, 0, p.n % 2 === 1);
  const r = p.size * 0.55;
  c.fillStyle = 'rgba(40,20,3,.8)';
  c.beginPath();
  c.arc(0.6, 0.8, r + 0.6, 0, TAU);
  c.fill();
  c.fillStyle = p.color;
  c.beginPath();
  c.arc(0, 0, r, 0, TAU);
  c.fill();
  c.fillStyle = 'rgba(255,240,200,.7)';
  c.beginPath();
  c.arc(-r * 0.35, -r * 0.35, r * 0.35, 0, TAU);
  c.fill();
}

export default {
  id: 'steampunk',
  name: 'Steampunk',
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
    boardSeesaw: (c, p, angle) => lever(c, p, angle, null, { brass: true }),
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
    trail,
    comet,
    confetti,
    ghostLabel,
    looper,
    lanes,
  },
};
