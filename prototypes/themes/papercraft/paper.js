import { LEVELS } from '../../../src/levels.js';
import { runAll, partSegment, wallSegment, seesawArms, PART_TYPES, R, JUMP, STAR_R, W, H } from '../../../src/sim.js';

/** Card stock per take: face, lit edge, shaded edge, ink for numbers. */
export const TAKES = [
  { card: '#2f6ad8', light: '#6b98f2', dark: '#1c479f', ink: '#123477' },
  { card: '#d63f8c', light: '#f27bb6', dark: '#a0266a', ink: '#7a1a50' },
  { card: '#f1a71f', light: '#ffcf6a', dark: '#c27f05', ink: '#7e5200' },
  { card: '#34985a', light: '#6cc58a', dark: '#22703f', ink: '#174f2b' },
];
const KRAFT = { card: '#9a6a43', light: '#d2a57a', dark: '#6a4226', edge: '#5a3820' };
const CHIP = { card: '#bdb4a3', light: '#d9d1c1', dark: '#8d8474', edge: '#6b6354' };
const MANILA = { card: '#ecd9a6', light: '#f7ebc8', dark: '#c9b27a', edge: '#9d8650' };
const INK = '#2a2622';
const STAMP = '#c2352b';

export function scene(fraction = 0.6) {
  const level = LEVELS.find((l) => l.id === 'quartet');
  const recs = runAll(level, level.solution);
  const last = recs[recs.length - 1];
  const t = Math.round(last.ticks * fraction);
  const parts = level.solution.flatMap((ps, take) => ps.map((p) => ({ ...p, take })));
  return { level, recs, last, t, parts };
}

function rng(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

let paperTex;
function paperTexture() {
  if (paperTex) return paperTex;
  const S = 2;
  const cv = document.createElement('canvas');
  cv.width = W * S;
  cv.height = H * S;
  const c = cv.getContext('2d');
  c.fillStyle = '#f3ead6';
  c.fillRect(0, 0, cv.width, cv.height);
  const r = rng(7);
  for (let i = 0; i < 26; i++) {
    const x = r() * cv.width, y = r() * cv.height, rad = 120 + r() * 380;
    const g = c.createRadialGradient(x, y, 0, x, y, rad);
    const warm = r() < 0.5;
    g.addColorStop(0, warm ? 'rgba(214,190,150,0.10)' : 'rgba(255,252,240,0.16)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, cv.width, cv.height);
  }
  const img = c.getImageData(0, 0, cv.width, cv.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * 14;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n * 0.9;
  }
  c.putImageData(img, 0, 0);
  c.lineCap = 'round';
  for (let i = 0; i < 2600; i++) {
    const x = r() * cv.width, y = r() * cv.height;
    const len = 6 + r() * 26, a = r() * Math.PI * 2, bend = (r() - 0.5) * 10;
    const dark = r() < 0.55;
    c.strokeStyle = dark ? `rgba(120,95,60,${0.05 + r() * 0.08})` : `rgba(255,255,250,${0.2 + r() * 0.3})`;
    c.lineWidth = 0.6 + r() * 0.9;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + Math.cos(a) * len * 0.5 - Math.sin(a) * bend, y + Math.sin(a) * len * 0.5 + Math.cos(a) * bend, x + Math.cos(a) * len, y + Math.sin(a) * len);
    c.stroke();
  }
  for (let i = 0; i < 90; i++) {
    c.fillStyle = `rgba(110,85,55,${0.08 + r() * 0.12})`;
    c.beginPath();
    c.arc(r() * cv.width, r() * cv.height, 0.6 + r() * 1.4, 0, Math.PI * 2);
    c.fill();
  }
  paperTex = cv;
  return cv;
}

let grainPat;
function grain(c) {
  if (grainPat) return grainPat;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 96;
  const g = cv.getContext('2d');
  const img = g.createImageData(96, 96);
  const r = rng(3);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = r() < 0.5 ? 0 : 255;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = r() * 26;
  }
  g.putImageData(img, 0, 0);
  grainPat = c.createPattern(cv, 'repeat');
  return grainPat;
}

/** Runs `fn` with a soft drop shadow for a layer `depth` sheets above the paper. */
function lifted(c, K, depth, fn) {
  c.save();
  c.shadowColor = `rgba(70,45,20,${0.22 + depth * 0.05})`;
  c.shadowBlur = (1.5 + depth * 2.2) * K;
  c.shadowOffsetX = depth * 0.9 * K;
  c.shadowOffsetY = depth * 1.6 * K;
  fn();
  c.restore();
}

function grainOver(c, path) {
  c.save();
  path();
  c.clip();
  c.fillStyle = grain(c);
  c.fillRect(-W, -H, W * 3, H * 3);
  c.restore();
}

function stripPath(c, ax, ay, bx, by, w, round = w / 2) {
  const L = Math.hypot(bx - ax, by - ay);
  const a = Math.atan2(by - ay, bx - ax);
  c.save();
  c.translate(ax, ay);
  c.rotate(a);
  c.beginPath();
  c.roundRect(-round, -w / 2, L + round * 2, w, round);
  c.restore();
}

/** Which side of a strip faces the top-left light: +1 is the left-hand normal. */
function litSide(ax, ay, bx, by) {
  const L = Math.hypot(bx - ax, by - ay) || 1;
  const nx = -(by - ay) / L, ny = (bx - ax) / L;
  return nx * -0.55 + ny * -0.83 >= 0 ? 1 : -1;
}

function foldedStrip(c, K, [ax, ay, bx, by], w, mat, depth = 2) {
  lifted(c, K, depth, () => {
    c.fillStyle = mat.card;
    stripPath(c, ax, ay, bx, by, w);
    c.fill();
  });
}

function foldedDetail(c, [ax, ay, bx, by], w, mat) {
  const L = Math.hypot(bx - ax, by - ay) || 1;
  const nx = -(by - ay) / L, ny = (bx - ax) / L;
  const s = litSide(ax, ay, bx, by);
  c.save();
  stripPath(c, ax, ay, bx, by, w);
  c.clip();
  c.fillStyle = mat.dark;
  stripPath(c, ax - nx * s * w * 0.25, ay - ny * s * w * 0.25, bx - nx * s * w * 0.25, by - ny * s * w * 0.25, w * 0.5, 0);
  c.fill();
  c.fillStyle = mat.light;
  stripPath(c, ax + nx * s * w * 0.32, ay + ny * s * w * 0.32, bx + nx * s * w * 0.32, by + ny * s * w * 0.32, w * 0.36, 0);
  c.fill();
  c.restore();
  grainOver(c, () => stripPath(c, ax, ay, bx, by, w));
  c.strokeStyle = 'rgba(40,22,10,0.45)';
  c.lineWidth = 0.7;
  c.beginPath();
  c.moveTo(ax, ay);
  c.lineTo(bx, by);
  c.stroke();
}

function splitPin(c, K, x, y, r = 3.6) {
  lifted(c, K, 1, () => {
    const g = c.createRadialGradient(x - r * 0.4, y - r * 0.5, r * 0.1, x, y, r);
    g.addColorStop(0, '#fff3c4');
    g.addColorStop(0.45, '#d6a94a');
    g.addColorStop(1, '#8a6420');
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  });
  c.strokeStyle = 'rgba(70,45,10,0.75)';
  c.lineWidth = 0.9;
  c.beginPath();
  c.moveTo(x - r * 0.55, y + r * 0.2);
  c.lineTo(x + r * 0.55, y - r * 0.2);
  c.stroke();
}

function punch(c, x, y, r) {
  c.save();
  c.fillStyle = '#efe4cc';
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = 'rgba(0,0,0,0.35)';
  c.lineWidth = 0.7;
  c.beginPath();
  c.arc(x, y, r, Math.PI * 0.9, Math.PI * 1.9);
  c.stroke();
  c.restore();
}

/** A take's plank: a card strip, split pin at the pivot, one punched hole per take number. */
export function drawPlank(c, K, p) {
  const col = TAKES[p.take];
  const s = partSegment(p);
  const w = 11;
  lifted(c, K, 3, () => {
    c.fillStyle = col.card;
    stripPath(c, s.ax, s.ay, s.bx, s.by, w, 2.5);
    c.fill();
  });
  const L = Math.hypot(s.bx - s.ax, s.by - s.ay);
  const ux = (s.bx - s.ax) / L, uy = (s.by - s.ay) / L;
  const nx = -uy, ny = ux;
  const side = litSide(s.ax, s.ay, s.bx, s.by);
  c.save();
  stripPath(c, s.ax, s.ay, s.bx, s.by, w, 2.5);
  c.clip();
  const g = c.createLinearGradient(p.x + nx * side * w / 2, p.y + ny * side * w / 2, p.x - nx * side * w / 2, p.y - ny * side * w / 2);
  g.addColorStop(0, col.light);
  g.addColorStop(0.3, col.card);
  g.addColorStop(0.85, col.card);
  g.addColorStop(1, col.dark);
  c.fillStyle = g;
  c.fillRect(-W, -H, W * 3, H * 3);
  c.restore();
  grainOver(c, () => stripPath(c, s.ax, s.ay, s.bx, s.by, w, 2.5));
  for (let k = 0; k <= p.take; k++) punch(c, s.bx - ux * (8 + k * 6.5), s.by - uy * (8 + k * 6.5), 1.7);
  splitPin(c, K, p.x, p.y);
}

function drawSeesaw(c, K, p, a) {
  const [left, right] = seesawArms(p);
  lifted(c, K, 2, () => {
    c.fillStyle = CHIP.card;
    c.beginPath();
    c.moveTo(p.x, p.y - 2);
    c.lineTo(p.x - 15, p.y + 26);
    c.lineTo(p.x + 15, p.y + 26);
    c.closePath();
    c.fill();
  });
  c.fillStyle = CHIP.dark;
  c.beginPath();
  c.moveTo(p.x, p.y - 2);
  c.lineTo(p.x + 15, p.y + 26);
  c.lineTo(p.x + 3, p.y + 26);
  c.closePath();
  c.fill();
  c.strokeStyle = 'rgba(60,50,40,0.5)';
  c.lineWidth = 0.7;
  c.beginPath();
  c.moveTo(p.x, p.y - 2);
  c.lineTo(p.x + 3, p.y + 26);
  c.stroke();
  const cs = Math.cos(a), sn = Math.sin(a);
  const ax = p.x - cs * left, ay = p.y - sn * left, bx = p.x + cs * right, by = p.y + sn * right;
  const w = 12;
  lifted(c, K, 3, () => {
    c.fillStyle = CHIP.card;
    stripPath(c, ax, ay, bx, by, w, 3);
    c.fill();
  });
  foldedDetail(c, [ax, ay, bx, by], w, CHIP);
  c.strokeStyle = 'rgba(70,60,45,0.55)';
  c.lineWidth = 0.7;
  for (let d = -left + 14; d < right - 8; d += 14) {
    const x = p.x + cs * d, y = p.y + sn * d;
    c.beginPath();
    c.moveTo(x - sn * 2.2, y + cs * 2.2);
    c.lineTo(x + sn * 2.2, y - cs * 2.2);
    c.stroke();
  }
  const k = right * 0.62;
  c.save();
  c.translate(p.x + cs * k, p.y + sn * k);
  c.rotate(a);
  lifted(c, K, 4, () => {
    c.fillStyle = KRAFT.card;
    c.beginPath();
    c.roundRect(-11, -w / 2 - 9, 22, 11, 2);
    c.fill();
  });
  c.fillStyle = KRAFT.light;
  c.fillRect(-11, -w / 2 - 9, 22, 3);
  c.restore();
  splitPin(c, K, p.x, p.y, 4.4);
}

function drawGoal(c, K, g) {
  const cx = g.x + g.w / 2;
  const top = g.y + 6, bot = g.y + g.h;
  const tw = g.w / 2 - 1, bw = g.w / 2 - 7;
  const cup = () => {
    c.beginPath();
    c.moveTo(cx - tw, top);
    c.lineTo(cx + tw, top);
    c.lineTo(cx + bw, bot);
    c.lineTo(cx - bw, bot);
    c.closePath();
  };
  lifted(c, K, 2, () => {
    c.fillStyle = '#fbf7ee';
    cup();
    c.fill();
  });
  c.save();
  cup();
  c.clip();
  for (let i = -3; i < 6; i++) {
    c.fillStyle = STAMP;
    c.beginPath();
    const x0 = cx - tw + i * 11;
    c.moveTo(x0, top);
    c.lineTo(x0 + 5.5, top);
    c.lineTo(x0 + 5.5 + 7, bot);
    c.lineTo(x0 + 7, bot);
    c.fill();
  }
  const sh = c.createLinearGradient(cx - tw, 0, cx + tw, 0);
  sh.addColorStop(0, 'rgba(255,255,255,0.35)');
  sh.addColorStop(0.35, 'rgba(255,255,255,0)');
  sh.addColorStop(1, 'rgba(60,20,10,0.35)');
  c.fillStyle = sh;
  c.fillRect(g.x, g.y, g.w, g.h);
  c.restore();
  grainOver(c, cup);
  c.fillStyle = '#fffaf0';
  c.beginPath();
  c.ellipse(cx, top, tw + 1.5, 3.2, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = 'rgba(90,40,20,0.35)';
  c.beginPath();
  c.ellipse(cx, top + 0.5, tw - 1.5, 1.8, 0, 0, Math.PI * 2);
  c.fill();
  c.save();
  c.translate(cx, g.y + g.h * 0.62);
  c.rotate(-0.06);
  c.fillStyle = '#fbf7ee';
  c.beginPath();
  c.roundRect(-15, -6.5, 30, 13, 2);
  c.fill();
  c.strokeStyle = INK;
  c.lineWidth = 0.8;
  c.strokeRect(-13.5, -5, 27, 10);
  c.fillStyle = INK;
  c.font = '700 8px "Courier New","TeX Gyre Cursor",monospace';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('GOAL', 0, 0.5);
  c.restore();
}

function drawPlate(c, K, p, down) {
  c.save();
  c.fillStyle = 'rgba(80,55,30,0.16)';
  c.beginPath();
  c.roundRect(p.x, p.y, p.w, p.h, 3);
  c.fill();
  c.restore();
  const inset = down ? 3 : 1;
  lifted(c, K, down ? 0.4 : 1.5, () => {
    c.fillStyle = MANILA.card;
    c.beginPath();
    c.roundRect(p.x + 2, p.y + p.h - 9 + inset, p.w - 4, 8 - inset, 2);
    c.fill();
  });
  c.strokeStyle = MANILA.edge;
  c.lineWidth = 0.8;
  c.setLineDash([2, 2]);
  c.strokeRect(p.x + 4, p.y + p.h - 7 + inset, p.w - 8, 4 - inset);
  c.setLineDash([]);
}

function sticker(c, K, x, y, text, { r = 9, rot = -0.12, fill = '#fffdf6', ink = INK, ring = STAMP } = {}) {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  lifted(c, K, 1.2, () => {
    c.fillStyle = fill;
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fill();
  });
  c.strokeStyle = ring;
  c.lineWidth = 1.6;
  c.beginPath();
  c.arc(0, 0, r - 2.4, 0, Math.PI * 2);
  c.stroke();
  const gl = c.createLinearGradient(-r, -r, r, r);
  gl.addColorStop(0, 'rgba(255,255,255,0.7)');
  gl.addColorStop(0.5, 'rgba(255,255,255,0)');
  c.fillStyle = gl;
  c.beginPath();
  c.arc(0, 0, r, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = ink;
  c.font = `800 ${Math.round(r * 1.15)}px "Futura","Avenir Next","TeX Gyre Adventor","Century Gothic",system-ui,sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, 0, 0.8);
  c.restore();
}

function typedTag(c, K, x, y, text, rot = 0.04) {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.font = '700 9px "Courier New","TeX Gyre Cursor",monospace';
  const w = c.measureText(text).width + 10;
  lifted(c, K, 1, () => {
    c.fillStyle = MANILA.light;
    c.beginPath();
    c.moveTo(0, -6);
    c.lineTo(w, -6);
    c.lineTo(w, 6);
    c.lineTo(0, 6);
    c.lineTo(-5, 0);
    c.closePath();
    c.fill();
  });
  c.fillStyle = '#efe4cc';
  c.beginPath();
  c.arc(-0.5, 0, 1.4, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = INK;
  c.textBaseline = 'middle';
  c.fillText(text, 4, 0.5);
  c.restore();
}

function drawGate(c, K, gt, open) {
  const [ax, ay, bx, by] = gt.wall;
  if (!open) {
    foldedStrip(c, K, gt.wall, 10, MANILA, 2);
    foldedDetail(c, gt.wall, 10, MANILA);
    return;
  }
  c.strokeStyle = 'rgba(80,60,40,0.45)';
  c.lineWidth = 1;
  c.setLineDash([3, 3]);
  c.beginPath();
  c.moveTo(ax, ay);
  c.lineTo(bx, by);
  c.stroke();
  c.setLineDash([]);
  const L = Math.hypot(bx - ax, by - ay);
  const lift = -0.42;
  const swung = [ax, ay, ax + Math.cos(lift) * L, ay + Math.sin(lift) * L];
  c.strokeStyle = 'rgba(80,60,40,0.35)';
  c.beginPath();
  c.arc(ax, ay, L * 0.82, lift + 0.12, Math.PI / 2 - 0.12);
  c.setLineDash([1.5, 3]);
  c.stroke();
  c.setLineDash([]);
  foldedStrip(c, K, swung, 10, MANILA, 3);
  foldedDetail(c, swung, 10, MANILA);
  c.strokeStyle = MANILA.edge;
  c.lineWidth = 0.9;
  stripPath(c, ...swung, 10);
  c.stroke();
  splitPin(c, K, ax, ay, 3.6);
}

function drawGlass(c, K, ta, broken, touches) {
  const [ax, ay, bx, by] = ta.wall;
  const L = Math.hypot(bx - ax, by - ay);
  const ux = (bx - ax) / L, uy = (by - ay) / L;
  const nx = -uy, ny = ux;
  const shard = (cx, cy, s, rot, r) => {
    c.save();
    c.translate(cx, cy);
    c.rotate(rot);
    c.beginPath();
    c.moveTo(-s, -s * 0.3);
    c.lineTo(s * (0.4 + r * 0.6), -s * 0.6);
    c.lineTo(s * 0.7, s * (0.3 + r * 0.4));
    c.lineTo(-s * 0.3, s * 0.5);
    c.closePath();
    c.fillStyle = 'rgba(170,220,235,0.45)';
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.9)';
    c.lineWidth = 0.9;
    c.stroke();
    c.strokeStyle = 'rgba(70,130,150,0.5)';
    c.lineWidth = 0.5;
    c.stroke();
    c.restore();
  };
  if (!broken) {
    c.fillStyle = 'rgba(170,220,235,0.4)';
    stripPath(c, ax, ay, bx, by, 9, 1);
    c.fill();
    return;
  }
  const r = rng(11);
  for (let i = 0; i < 16; i++) {
    const f = 0.08 + r() * 0.84;
    const off = 6 + r() * 30;
    lifted(c, K, 0.6, () => shard(ax + ux * L * f + nx * off, ay + uy * L * f + ny * off, 3 + r() * 5, r() * 6, r()));
  }
  for (const [x, y, s] of [[ax, ay, 1], [bx, by, -1]]) {
    lifted(c, K, 1, () => shard(x + ux * 7 * s, y + uy * 7 * s, 7, Math.atan2(uy, ux), 0.6));
  }
  c.strokeStyle = 'rgba(90,120,130,0.4)';
  c.lineWidth = 0.8;
  c.setLineDash([1.5, 4]);
  c.beginPath();
  c.moveTo(ax, ay);
  c.lineTo(bx, by);
  c.stroke();
  c.setLineDash([]);
  typedTag(c, K, ax + ux * L * 0.34 - nx * 16, ay + uy * L * 0.34 - ny * 16, `GLASS ${touches}/${ta.need} \u2715`, Math.atan2(uy, ux));
}

function drawSpout(c, K, s) {
  const x0 = s.x - 20, x1 = s.x + 20, yb = s.y + 18;
  lifted(c, K, 3, () => {
    c.fillStyle = '#e8dcc2';
    c.beginPath();
    c.rect(x0, -4, x1 - x0, yb + 4);
    c.fill();
  });
  const g = c.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, '#b8a684');
  g.addColorStop(0.25, '#f7eed9');
  g.addColorStop(0.55, '#e2d3b3');
  g.addColorStop(1, '#8f7d5c');
  c.fillStyle = g;
  c.fillRect(x0, -4, x1 - x0, yb + 4);
  c.strokeStyle = 'rgba(90,70,40,0.35)';
  c.lineWidth = 0.8;
  for (let y = -10; y < yb; y += 9) {
    c.beginPath();
    c.moveTo(x0, y);
    c.lineTo(x1, y + 7);
    c.stroke();
  }
  c.fillStyle = '#4a3b28';
  c.beginPath();
  c.ellipse(s.x, yb, 20, 5, 0, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = '#f7eed9';
  c.lineWidth = 1.4;
  c.beginPath();
  c.ellipse(s.x, yb, 20, 5, 0, 0, Math.PI);
  c.stroke();
  c.save();
  c.translate(x1 + 4, 10);
  c.rotate(0.05);
  c.font = '700 8px "Courier New","TeX Gyre Cursor",monospace';
  c.fillStyle = 'rgba(42,38,34,0.75)';
  c.fillText('\u2193 DROP', 0, 0);
  c.restore();
}

function starPath(c, x, y, r, rot) {
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? r * 0.45 : r;
    const a = rot - Math.PI / 2 + (i * Math.PI) / 5;
    c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  c.closePath();
}

function drawStar(c, K, st) {
  const r = STAR_R + 3;
  lifted(c, K, 1.5, () => {
    c.fillStyle = '#fffaf0';
    c.lineJoin = 'round';
    c.lineWidth = 4;
    c.strokeStyle = '#fffaf0';
    starPath(c, st.x, st.y, r, 0.12);
    c.fill();
    c.stroke();
  });
  const g = c.createLinearGradient(st.x - r, st.y - r, st.x + r, st.y + r);
  g.addColorStop(0, '#fff1b0');
  g.addColorStop(0.35, '#e7b730');
  g.addColorStop(0.5, '#fff6cf');
  g.addColorStop(0.65, '#d59b17');
  g.addColorStop(1, '#9a6a0a');
  c.fillStyle = g;
  starPath(c, st.x, st.y, r, 0.12);
  c.fill();
  c.strokeStyle = 'rgba(120,80,0,0.5)';
  c.lineWidth = 0.6;
  c.stroke();
}

function pathPoints(rec, upto) {
  const pts = [];
  let run = [];
  for (let t = 0; t <= Math.min(upto, rec.ticks - 1); t++) {
    const x = rec.frames[t * 2], y = rec.frames[t * 2 + 1];
    const prev = run[run.length - 1];
    if (prev && Math.hypot(x - prev[0], y - prev[1]) > JUMP) {
      pts.push(run);
      run = [];
    }
    run.push([x, y]);
  }
  pts.push(run);
  return pts;
}

/** Evenly spaced points along a run, so the punched confetti doesn't bunch where the marble slows. */
function spaced(run, step, phase = 0) {
  const out = [];
  let acc = step - phase;
  for (let i = 1; i < run.length; i++) {
    const [x0, y0] = run[i - 1], [x1, y1] = run[i];
    const d = Math.hypot(x1 - x0, y1 - y0);
    while (acc <= d) {
      const f = d ? acc / d : 0;
      out.push([x0 + (x1 - x0) * f, y0 + (y1 - y0) * f]);
      acc += step;
    }
    acc -= d;
  }
  return out;
}

function drawConfettiTrail(c, K, rec, upto, take) {
  const col = TAKES[take];
  const r = rng(100 + take);
  for (const run of pathPoints(rec, upto)) {
    const pts = spaced(run, 8.5, take * 2.1);
    pts.forEach(([x, y], i) => {
      const fade = 0.35 + 0.65 * (i / Math.max(1, pts.length - 1));
      c.globalAlpha = fade;
      const jx = (r() - 0.5) * 1.6, jy = (r() - 0.5) * 1.6;
      lifted(c, K, 0.35, () => {
        c.fillStyle = col.card;
        c.beginPath();
        c.arc(x + jx, y + jy, 2.3, 0, Math.PI * 2);
        c.fill();
      });
      c.fillStyle = col.light;
      c.beginPath();
      c.arc(x + jx - 0.6, y + jy - 0.6, 0.9, 0, Math.PI * 2);
      c.fill();
    });
  }
  c.globalAlpha = 1;
}

function drawPencilTrail(c, rec, upto) {
  const r = rng(5);
  c.save();
  c.lineCap = 'round';
  for (const pass of [0, 1]) {
    c.strokeStyle = pass ? 'rgba(45,43,48,0.7)' : 'rgba(70,68,74,0.25)';
    c.lineWidth = pass ? 1.3 : 2.6;
    c.setLineDash(pass ? [6, 4] : [6.5, 3.5]);
    for (const run of pathPoints(rec, upto)) {
      const pts = spaced(run, 3);
      c.beginPath();
      pts.forEach(([x, y], i) => {
        const j = (r() - 0.5) * 0.7;
        i ? c.lineTo(x + j, y + j) : c.moveTo(x, y);
      });
      c.stroke();
    }
  }
  c.restore();
}

function drawGhost(c, K, x, y, take) {
  const col = TAKES[take];
  lifted(c, K, 1, () => {
    c.fillStyle = 'rgba(250,248,244,0.55)';
    c.beginPath();
    c.arc(x, y, R, 0, Math.PI * 2);
    c.fill();
  });
  c.fillStyle = col.card + '73';
  c.beginPath();
  c.arc(x, y, R, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = col.dark;
  c.lineWidth = 1.2;
  c.setLineDash([2.6, 1.8]);
  c.beginPath();
  c.arc(x, y, R - 0.6, 0, Math.PI * 2);
  c.stroke();
  c.setLineDash([]);
  c.fillStyle = 'rgba(255,255,255,0.55)';
  c.beginPath();
  c.ellipse(x - 3.5, y - 4, 3.2, 1.8, -0.6, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = col.ink;
  c.font = '800 10px "Futura","Avenir Next","TeX Gyre Adventor",system-ui,sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(String(take + 1), x + 0.5, y + 1);
}

function drawLive(c, K, x, y) {
  lifted(c, K, 4, () => {
    c.fillStyle = '#fffdf8';
    c.beginPath();
    c.arc(x, y, R + 0.5, 0, Math.PI * 2);
    c.fill();
  });
  const g = c.createRadialGradient(x - 4, y - 5, 1, x, y, R + 1);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.6, '#f6f0e4');
  g.addColorStop(1, '#d9cfbd');
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, y, R + 0.5, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = INK;
  c.lineWidth = 1.5;
  c.beginPath();
  c.arc(x, y, R - 0.2, 0, Math.PI * 2);
  c.stroke();
  c.strokeStyle = 'rgba(42,38,34,0.55)';
  c.lineWidth = 0.9;
  c.beginPath();
  c.arc(x, y, R - 4.2, 0.4, 2.4);
  c.stroke();
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.ellipse(x - 3.6, y - 4.2, 3, 1.7, -0.6, 0, Math.PI * 2);
  c.fill();
}

function lighting(c) {
  const g = c.createRadialGradient(170, 60, 20, 260, 160, 760);
  g.addColorStop(0, 'rgba(255,252,240,0.4)');
  g.addColorStop(0.5, 'rgba(255,250,235,0)');
  g.addColorStop(1, 'rgba(90,60,30,0.13)');
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
}

function hills(c, base, amp, seed, fill, K, depth) {
  const r = rng(seed);
  const waves = [0.6 + r(), 1.4 + r() * 1.5, 3 + r() * 2].map((f) => [f, r() * 6.28]);
  lifted(c, K, depth, () => {
    c.fillStyle = fill;
    c.beginPath();
    c.moveTo(-10, H + 10);
    for (let x = -10; x <= W + 10; x += 8) {
      const y = base - amp * waves.reduce((a, [f, ph], i) => a + Math.sin((x / W) * f * 6.28 + ph) / (i + 1), 0);
      c.lineTo(x, y);
    }
    c.lineTo(W + 10, H + 10);
    c.closePath();
    c.fill();
  });
}

function cloud(c, K, x, y, s) {
  lifted(c, K, 0.8, () => {
    c.fillStyle = '#fbf6ea';
    c.beginPath();
    c.arc(x, y, 14 * s, Math.PI, 0);
    c.arc(x + 20 * s, y - 6 * s, 18 * s, Math.PI, 0);
    c.arc(x + 44 * s, y, 13 * s, Math.PI, 0);
    c.closePath();
    c.fill();
  });
}

/** The diorama's back layers: a paper sun, clouds and two rows of hills, kept pale so the machine reads first. */
function backdrop(c, K) {
  lifted(c, K, 0.8, () => {
    c.fillStyle = '#f6e3b4';
    c.beginPath();
    c.arc(118, 112, 46, 0, Math.PI * 2);
    c.fill();
  });
  c.strokeStyle = 'rgba(200,160,90,0.35)';
  c.lineWidth = 1;
  c.setLineDash([3, 4]);
  c.beginPath();
  c.arc(118, 112, 38, 0, Math.PI * 2);
  c.stroke();
  c.setLineDash([]);
  cloud(c, K, 560, 70, 1.1);
  cloud(c, K, 170, 190, 0.8);
  cloud(c, K, 660, 440, 0.7);
  hills(c, 520, 22, 21, '#ebdfc4', K, 0.8);
  hills(c, 565, 16, 34, '#e3d3b2', K, 1.2);
}

export function drawBoard(c, K, sc) {
  const { level: lv, recs, last, t, parts } = sc;
  const live = recs.length - 1;
  c.drawImage(paperTexture(), 0, 0, W, H);
  backdrop(c, K);
  const down = last.platesDown[t] || '';
  drawGoal(c, K, lv.goal);
  for (const p of lv.plates || []) drawPlate(c, K, p, down.includes(p.id));
  if (lv.star && !(last.starAt >= 0 && t >= last.starAt)) drawStar(c, K, lv.star);
  for (let i = 0; i < live; i++) drawConfettiTrail(c, K, recs[i], t, i);
  drawPencilTrail(c, last, t);
  (lv.tallies || []).forEach((ta, i) => drawGlass(c, K, ta, last.tallyBrokenAt[i] >= 0 && t >= last.tallyBrokenAt[i], last.tallyTouches[i].filter((k) => k <= t).length));
  const walls = lv.walls.concat(lv.scaffold || []);
  lifted(c, K, 2, () => {
    c.fillStyle = KRAFT.card;
    for (const w of walls) {
      stripPath(c, ...w, 10);
      c.fill();
    }
  });
  for (const w of walls) foldedDetail(c, w, 10, KRAFT);
  (lv.gates || []).forEach((gt, i) => drawGate(c, K, gt, last.gateOpen[t] & (1 << i)));
  (lv.seesaws || []).forEach((p, i) => drawSeesaw(c, K, p, last.seesaws.find((s) => s.id === `L${i}`).angles[t]));
  drawSpout(c, K, lv.spout);
  for (const p of parts) if (p.type === 'plank' || p.type === 'long') drawPlank(c, K, p);
  for (const p of lv.plates || []) sticker(c, K, p.x + p.w / 2 + 30, p.y - 14, p.id, { rot: -0.15 });
  for (const gt of lv.gates || []) for (const id of gt.opensWhen) sticker(c, K, gt.wall[0] - 13, gt.wall[1] - 2, id, { r: 7.5, rot: 0.2 });
  for (let i = 0; i < live; i++) {
    const k = Math.min(t, recs[i].ticks - 1) * 2;
    drawGhost(c, K, recs[i].frames[k], recs[i].frames[k + 1], i);
  }
  drawLive(c, K, last.frames[t * 2], last.frames[t * 2 + 1]);
  lighting(c);
}

/** The looper as a paper dial: a kraft disc, one card ring per take, a split-pinned pointer. */
export function drawLooper(c, S, sc) {
  const { recs, last, t } = sc;
  const n = recs.length;
  const span = Math.max(...recs.map((r) => r.ticks));
  const cx = S / 2, cy = S / 2;
  const K = c.getTransform().a;
  const at = (v) => -Math.PI / 2 + (Math.PI * 2 * v) / (span - 1);
  const Rout = S / 2 - 4;
  lifted(c, K, 2, () => {
    c.fillStyle = KRAFT.card;
    c.beginPath();
    c.arc(cx, cy, Rout, 0, Math.PI * 2);
    c.fill();
  });
  const g = c.createRadialGradient(cx - S * 0.2, cy - S * 0.25, 2, cx, cy, Rout);
  g.addColorStop(0, '#d4a678');
  g.addColorStop(1, '#8c5e39');
  c.fillStyle = g;
  c.beginPath();
  c.arc(cx, cy, Rout, 0, Math.PI * 2);
  c.fill();
  c.save();
  c.beginPath();
  c.arc(cx, cy, Rout, 0, Math.PI * 2);
  c.clip();
  c.fillStyle = grain(c);
  c.fillRect(0, 0, S, S);
  c.restore();
  c.strokeStyle = 'rgba(50,30,15,0.55)';
  c.lineWidth = 1;
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12;
    const l = i % 6 ? 2.5 : 5;
    c.beginPath();
    c.moveTo(cx + Math.cos(a) * (Rout - 2), cy + Math.sin(a) * (Rout - 2));
    c.lineTo(cx + Math.cos(a) * (Rout - 2 - l), cy + Math.sin(a) * (Rout - 2 - l));
    c.stroke();
  }
  const rad = (i) => Rout - 11 - i * ((Rout - 22) / (n - 1)) * 0.82;
  const bw = Math.max(4, S * 0.05);
  for (let i = 0; i < n; i++) {
    const r = rad(i);
    c.strokeStyle = 'rgba(255,240,215,0.35)';
    c.lineWidth = 1;
    c.setLineDash([1.5, 3]);
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
    const from = i === n - 1 ? 0 : last.armedAt[i];
    if (from < 0 || t <= from) continue;
    const a0 = at(from), a1 = at(t);
    const live = i === n - 1;
    lifted(c, K, 1.2, () => {
      c.strokeStyle = live ? '#fffdf6' : TAKES[i].card;
      c.lineWidth = bw;
      c.lineCap = 'butt';
      c.beginPath();
      c.arc(cx, cy, r, a0, a1);
      c.stroke();
    });
    if (live) {
      c.strokeStyle = INK;
      c.lineWidth = 0.8;
      c.setLineDash([2, 2]);
      c.beginPath();
      c.arc(cx, cy, r, a0, a1);
      c.stroke();
      c.setLineDash([]);
    } else {
      c.fillStyle = '#fffdf6';
      c.beginPath();
      c.arc(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, bw * 0.32, 0, Math.PI * 2);
      c.fill();
    }
  }
  const a = at(t);
  c.save();
  c.translate(cx, cy);
  c.rotate(a);
  lifted(c, K, 3, () => {
    c.fillStyle = STAMP;
    c.beginPath();
    c.moveTo(-6, -2.2);
    c.lineTo(Rout - 8, -1.2);
    c.lineTo(Rout - 2, 0);
    c.lineTo(Rout - 8, 1.2);
    c.lineTo(-6, 2.2);
    c.closePath();
    c.fill();
  });
  c.restore();
  splitPin(c, K, cx, cy, Math.max(3, S * 0.045));
}
