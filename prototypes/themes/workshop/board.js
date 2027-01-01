import { LEVELS } from '../../../src/levels.js';
import { runAll, partSegment, wallSegment, seesawArms, PART_TYPES, R, W, H } from '../../../src/sim.js';
import { wood, WOODS, pencilGrain, hash, fbm } from './tex.js';

export const TAKES = [
  { name: 'Teal', stain: '#1c86a6', pencil: '#0f7ea3', glass: '#3cc8ea', deep: '#0b4f66' },
  { name: 'Madder', stain: '#c23d76', pencil: '#c22a6c', glass: '#ff5ca8', deep: '#741444' },
  { name: 'Amber', stain: '#de9414', pencil: '#c77b00', glass: '#ffba2e', deep: '#874f00' },
  { name: 'Sage', stain: '#3c9a4c', pencil: '#2a8a3d', glass: '#62d473', deep: '#1c5526' },
];

export const level = LEVELS.find((l) => l.id === 'quartet');
export const recs = runAll(level, level.solution);
const live = recs[recs.length - 1];
export const TICK = Math.round(live.ticks * 0.7);
export const takeNow = recs.length - 1;

const pos = (rec, t) => {
  const i = Math.min(t, rec.ticks - 1) * 2;
  return [rec.frames[i], rec.frames[i + 1]];
};

const PI2 = Math.PI * 2;
let tex;
function textures(dpr) {
  if (tex && tex.dpr === dpr) return tex;
  tex = {
    dpr,
    ply: wood(W * dpr, H * dpr, { ...WOODS.birch, base: [224, 198, 150], dark: [184, 142, 92], contrast: 0.55, seed: 7, scale: dpr, knots: 3 }),
    walnut: wood(512, 64, { ...WOODS.walnut, seed: 3 }),
    pale: wood(256, 48, { ...WOODS.pale, seed: 5 }),
    oak: wood(400, 48, { ...WOODS.oak, seed: 9 }),
    grain: TAKES.map((t, i) => pencilGrain(t.pencil, i + 2)),
    graphite: pencilGrain('#3d3a38', 9),
  };
  return tex;
}

function rrect(c, x, y, w, h, r) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

function shadowed(c, blur, ox, oy, a, fn) {
  c.save();
  c.shadowColor = `rgba(48,24,6,${a})`;
  c.shadowBlur = blur;
  c.shadowOffsetX = ox;
  c.shadowOffsetY = oy;
  fn();
  c.restore();
}

function pattern(c, img, ox, oy, s = 1) {
  const p = c.createPattern(img, 'repeat');
  p.setTransform(new DOMMatrix([s, 0, 0, s, ox, oy]));
  return p;
}

function along(c, ax, ay, bx, by, fn) {
  const L = Math.hypot(bx - ax, by - ay);
  c.save();
  c.translate(ax, ay);
  c.rotate(Math.atan2(by - ay, bx - ax));
  fn(L);
  c.restore();
}

function endGrain(c, x, y, r, seed, tone = [150, 104, 64]) {
  const g = c.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
  g.addColorStop(0, `rgb(${tone[0] + 30},${tone[1] + 24},${tone[2] + 16})`);
  g.addColorStop(1, `rgb(${tone[0] - 50},${tone[1] - 40},${tone[2] - 28})`);
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, y, r, 0, PI2);
  c.fill();
  c.strokeStyle = 'rgba(50,24,8,0.4)';
  c.lineWidth = 0.6;
  const ox = (hash(seed, 1, 3) - 0.5) * r * 0.5;
  const oy = (hash(seed, 2, 3) - 0.5) * r * 0.5;
  for (let k = 1; k <= 3; k++) {
    c.beginPath();
    c.arc(x + ox * (1 - k / 4), y + oy * (1 - k / 4), (r * k) / 3.6, 0, PI2);
    c.stroke();
  }
  c.beginPath();
  const a = hash(seed, 4, 1) * PI2;
  c.moveTo(x + ox * 0.5, y + oy * 0.5);
  c.lineTo(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9);
  c.stroke();
  c.strokeStyle = 'rgba(255,230,190,0.45)';
  c.lineWidth = 0.8;
  c.beginPath();
  c.arc(x, y, r - 0.5, Math.PI * 1.05, Math.PI * 1.7);
  c.stroke();
}

function rail(c, w, i) {
  const [ax, ay, bx, by] = w;
  const T = 10;
  along(c, ax, ay, bx, by, (L) => {
    shadowed(c, 5, 0, 0, 0, () => {});
    c.save();
    const rot = Math.atan2(by - ay, bx - ax);
    c.shadowColor = 'rgba(48,24,6,0.5)';
    c.shadowBlur = 6;
    c.shadowOffsetX = Math.cos(-rot) * 3 - Math.sin(-rot) * 5;
    c.shadowOffsetY = Math.sin(-rot) * 3 + Math.cos(-rot) * 5;
    rrect(c, 0, -T / 2, L, T, T / 2);
    c.fillStyle = pattern(c, tex.walnut, -hash(i, 1, 5) * 400, -hash(i, 2, 5) * 30);
    c.fill();
    c.restore();
    rrect(c, 0, -T / 2, L, T, T / 2);
    c.save();
    c.clip();
    const up = Math.cos(rot) >= 0 ? 1 : -1;
    const g = c.createLinearGradient(0, -T / 2 * up, 0, T / 2 * up);
    g.addColorStop(0, 'rgba(255,226,180,0.45)');
    g.addColorStop(0.3, 'rgba(255,240,210,0.12)');
    g.addColorStop(0.6, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(20,8,0,0.5)');
    c.fillStyle = g;
    c.fillRect(0, -T / 2, L, T);
    c.restore();
  });
}

function railCaps(c, walls) {
  const seen = new Map();
  walls.forEach((w, i) => {
    for (const [x, y] of [[w[0], w[1]], [w[2], w[3]]]) {
      const k = `${x},${y}`;
      if (seen.has(k) || x <= 0 || x >= W || y <= 0 || y >= H) continue;
      seen.set(k, 1);
      shadowed(c, 4, 2, 3, 0.45, () => endGrain(c, x, y, 6.5, i * 7 + x));
    }
  });
}

function brassScrew(c, x, y, r, seed) {
  const g = c.createRadialGradient(x - r * 0.4, y - r * 0.4, 0, x, y, r);
  g.addColorStop(0, '#fff2b8');
  g.addColorStop(0.45, '#d9ad4c');
  g.addColorStop(1, '#7a5518');
  shadowed(c, 1.5, 0.6, 1, 0.55, () => {
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, r, 0, PI2);
    c.fill();
  });
  const a = hash(seed, 7, 7) * Math.PI;
  c.strokeStyle = 'rgba(70,40,5,0.85)';
  c.lineWidth = 0.9;
  c.beginPath();
  c.moveTo(x - Math.cos(a) * r * 0.75, y - Math.sin(a) * r * 0.75);
  c.lineTo(x + Math.cos(a) * r * 0.75, y + Math.sin(a) * r * 0.75);
  c.stroke();
}

/** A stained plank seen from above, screwed down at both ends. */
export function plank(c, p, take, { icon = false } = {}) {
  const s = partSegment(p);
  const T = 12;
  const col = TAKES[take];
  along(c, s.ax, s.ay, s.bx, s.by, (L) => {
    const rot = Math.atan2(s.by - s.ay, s.bx - s.ax);
    c.save();
    c.shadowColor = 'rgba(48,24,6,0.55)';
    c.shadowBlur = 7;
    c.shadowOffsetX = Math.cos(-rot) * 4 - Math.sin(-rot) * 6;
    c.shadowOffsetY = Math.sin(-rot) * 4 + Math.cos(-rot) * 6;
    rrect(c, -2, -T / 2, L + 4, T, 2);
    c.fillStyle = pattern(c, tex.pale, -hash(take, p.x, 2) * 200, -hash(take, p.y, 2) * 30);
    c.fill();
    c.restore();
    c.save();
    rrect(c, -2, -T / 2, L + 4, T, 2);
    c.clip();
    c.globalCompositeOperation = 'multiply';
    c.fillStyle = col.stain;
    c.fillRect(-2, -T / 2, L + 4, T);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 0.18;
    c.fillStyle = col.glass;
    c.fillRect(-2, -T / 2, L + 4, T);
    c.globalAlpha = 1;
    const g = c.createLinearGradient(0, -T / 2, 0, T / 2);
    g.addColorStop(0, 'rgba(255,245,220,0.55)');
    g.addColorStop(0.18, 'rgba(255,245,220,0.08)');
    g.addColorStop(0.8, 'rgba(0,0,0,0.05)');
    g.addColorStop(1, 'rgba(0,0,0,0.45)');
    c.fillStyle = g;
    c.fillRect(-2, -T / 2, L + 4, T);
    c.fillStyle = 'rgba(30,10,0,0.28)';
    c.fillRect(-2, -T / 2, 2.5, T);
    c.fillRect(L + 0.5, -T / 2, 2.5, T);
    c.restore();
    brassScrew(c, 8, 0, 2.6, p.x + take);
    brassScrew(c, L - 8, 0, 2.6, p.y + take);
    if (!icon) {
      c.save();
      c.translate(L / 2, 0);
      if (Math.cos(rot) < 0) c.rotate(Math.PI);
      c.font = '700 8px "TeX Gyre Adventor", "DejaVu Sans", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = 'rgba(255,240,210,0.35)';
      c.fillText(`${take + 1}`, 0.5, 1.2);
      c.fillStyle = 'rgba(30,10,0,0.7)';
      c.fillText(`${take + 1}`, 0, 0.5);
      c.restore();
    }
  });
}

function turnedPivot(c, x, y) {
  const prof = [[0, 0], [5, 2], [4.5, 6], [7, 9], [4, 12], [4, 17], [8, 20], [11, 23], [11, 26]];
  c.save();
  c.translate(x, y);
  const g = c.createLinearGradient(-11, 0, 11, 0);
  g.addColorStop(0, '#e3b47a');
  g.addColorStop(0.35, '#b98148');
  g.addColorStop(0.75, '#6f431e');
  g.addColorStop(1, '#4a2a10');
  shadowed(c, 6, 4, 4, 0.5, () => {
    c.beginPath();
    c.moveTo(0, prof[0][1]);
    for (const [px, py] of prof) c.lineTo(px, py);
    for (let k = prof.length - 1; k >= 0; k--) c.lineTo(-prof[k][0], prof[k][1]);
    c.closePath();
    c.fillStyle = g;
    c.fill();
  });
  c.strokeStyle = 'rgba(40,18,4,0.45)';
  c.lineWidth = 0.7;
  for (const yy of [6, 9, 12, 20, 23]) {
    const wv = prof.find((q) => q[1] === yy)[0];
    c.beginPath();
    c.moveTo(-wv, yy);
    c.lineTo(wv, yy);
    c.stroke();
  }
  c.restore();
}

function seesaw(c, p, a) {
  const [left, right] = seesawArms(p);
  turnedPivot(c, p.x, p.y + 2);
  const cs = Math.cos(a), sn = Math.sin(a);
  const ax = p.x - cs * left, ay = p.y - sn * left, bx = p.x + cs * right, by = p.y + sn * right;
  const T = 12;
  along(c, ax, ay, bx, by, (L) => {
    c.save();
    c.shadowColor = 'rgba(48,24,6,0.55)';
    c.shadowBlur = 8;
    c.shadowOffsetX = 4;
    c.shadowOffsetY = 7;
    rrect(c, -3, -T / 2, L + 6, T, 3);
    c.fillStyle = pattern(c, tex.oak, -40, -8);
    c.fill();
    c.restore();
    rrect(c, -3, -T / 2, L + 6, T, 3);
    c.save();
    c.clip();
    const g = c.createLinearGradient(0, -T / 2, 0, T / 2);
    g.addColorStop(0, 'rgba(255,235,200,0.5)');
    g.addColorStop(0.2, 'rgba(255,235,200,0.05)');
    g.addColorStop(1, 'rgba(0,0,0,0.5)');
    c.fillStyle = g;
    c.fillRect(-3, -T / 2, L + 6, T);
    c.restore();
    const wx = left + right * 0.62;
    c.save();
    shadowed(c, 4, 3, 4, 0.5, () => {
      rrect(c, wx - 10, -T / 2 - 1, 20, T + 6, 2);
      const gg = c.createLinearGradient(0, -T / 2, 0, T / 2 + 6);
      gg.addColorStop(0, '#9aa0a6');
      gg.addColorStop(0.4, '#6c7278');
      gg.addColorStop(1, '#3a3e42');
      c.fillStyle = gg;
      c.fill();
    });
    c.fillStyle = 'rgba(255,255,255,0.25)';
    c.fillRect(wx - 9, -T / 2, 18, 1);
    c.restore();
    brassScrew(c, wx - 5, 2, 1.8, 3);
    brassScrew(c, wx + 5, 2, 1.8, 4);
    for (const k of [10, left - 30, left + 28]) brassScrew(c, k, 0, 2, k);
  });
  const g = c.createRadialGradient(p.x - 2, p.y - 2, 0, p.x, p.y, 6);
  g.addColorStop(0, '#fff3c0');
  g.addColorStop(0.5, '#cf9f3d');
  g.addColorStop(1, '#6b4a12');
  shadowed(c, 3, 1, 2, 0.6, () => {
    c.fillStyle = g;
    c.beginPath();
    c.arc(p.x, p.y, 5.5, 0, PI2);
    c.fill();
  });
  c.fillStyle = '#4a3208';
  c.beginPath();
  c.arc(p.x, p.y, 1.8, 0, PI2);
  c.fill();
}

function feltPocket(c, g) {
  c.save();
  rrect(c, g.x, g.y, g.w, g.h, 3);
  c.clip();
  c.fillStyle = '#1f4a34';
  c.fillRect(g.x, g.y, g.w, g.h);
  for (let k = 0; k < 900; k++) {
    const x = g.x + hash(k, 1, 21) * g.w, y = g.y + hash(k, 2, 21) * g.h;
    c.fillStyle = hash(k, 3, 21) > 0.5 ? 'rgba(120,190,140,0.18)' : 'rgba(0,20,10,0.25)';
    c.fillRect(x, y, 1, 1);
  }
  const ig = c.createLinearGradient(0, g.y, 0, g.y + 14);
  ig.addColorStop(0, 'rgba(0,10,5,0.7)');
  ig.addColorStop(1, 'rgba(0,10,5,0)');
  c.fillStyle = ig;
  c.fillRect(g.x, g.y, g.w, 14);
  c.setLineDash([2.5, 2]);
  c.strokeStyle = 'rgba(232,206,140,0.75)';
  c.lineWidth = 0.9;
  c.strokeRect(g.x + 3.5, g.y + 3.5, g.w - 7, g.h - 7);
  c.setLineDash([]);
  c.translate(g.x + g.w / 2, g.y + g.h / 2 + 2);
  c.font = '700 9px "TeX Gyre Adventor", "DejaVu Sans", sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = 'rgba(0,0,0,0.35)';
  c.fillText('GOAL', 0.5, 1);
  c.fillStyle = '#f0d184';
  c.fillText('GOAL', 0, 0);
  c.restore();
}

function brassPlate(c, p, down) {
  const sink = down ? 2.5 : 0;
  c.fillStyle = 'rgba(40,20,6,0.55)';
  rrect(c, p.x + 1, p.y + p.h - 10, p.w - 2, 10, 2);
  c.fill();
  const y = p.y + p.h - 9 + sink;
  const g = c.createLinearGradient(0, y, 0, y + 8);
  g.addColorStop(0, down ? '#ffe9a0' : '#f3d27a');
  g.addColorStop(0.5, '#c79a3b');
  g.addColorStop(1, '#7c5616');
  c.fillStyle = g;
  rrect(c, p.x + 3, y, p.w - 6, 8 - sink, 1.5);
  c.fill();
  c.strokeStyle = 'rgba(255,245,200,0.6)';
  c.lineWidth = 0.7;
  c.beginPath();
  c.moveTo(p.x + 4, y + 0.6);
  c.lineTo(p.x + p.w - 4, y + 0.6);
  c.stroke();
  brassScrew(c, p.x + 8, y + 4, 1.5, 1);
  brassScrew(c, p.x + p.w - 8, y + 4, 1.5, 2);
  if (down) {
    const gl = c.createRadialGradient(p.x + p.w / 2, y, 0, p.x + p.w / 2, y, 50);
    gl.addColorStop(0, 'rgba(255,214,120,0.35)');
    gl.addColorStop(1, 'rgba(255,214,120,0)');
    c.fillStyle = gl;
    c.fillRect(p.x - 20, y - 40, p.w + 40, 60);
  }
}

function brassTag(c, x, y, text, r = 9) {
  const g = c.createRadialGradient(x - r * 0.4, y - r * 0.5, 0, x, y, r);
  g.addColorStop(0, '#fff0b0');
  g.addColorStop(0.5, '#d2a244');
  g.addColorStop(1, '#6e4c14');
  shadowed(c, 3, 1.5, 2.5, 0.55, () => {
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, r, 0, PI2);
    c.fill();
  });
  c.strokeStyle = 'rgba(90,60,10,0.7)';
  c.lineWidth = 0.7;
  c.beginPath();
  c.arc(x, y, r - 2, 0, PI2);
  c.stroke();
  c.font = `800 ${r * 1.15}px "TeX Gyre Adventor", "DejaVu Sans", sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = 'rgba(255,248,210,0.7)';
  c.fillText(text, x + 0.4, y + 1.2);
  c.fillStyle = '#3e2806';
  c.fillText(text, x, y + 0.5);
}

function door(c, gt, open) {
  const [ax, ay, bx, by] = gt.wall;
  const L = Math.hypot(bx - ax, by - ay);
  c.save();
  c.setLineDash([3, 3]);
  c.strokeStyle = 'rgba(60,40,30,0.45)';
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(ax, ay);
  c.lineTo(bx, by);
  c.stroke();
  c.setLineDash([]);
  c.beginPath();
  c.arc(ax, ay, L, Math.PI / 2, -0.35, true);
  c.strokeStyle = 'rgba(60,40,30,0.25)';
  c.stroke();
  c.restore();
  const ang = open ? -0.35 : Math.PI / 2;
  along(c, ax, ay, ax + Math.cos(ang) * L, ay + Math.sin(ang) * L, (len) => {
    const T = 14;
    c.save();
    c.shadowColor = 'rgba(48,24,6,0.55)';
    c.shadowBlur = 7;
    c.shadowOffsetX = 5;
    c.shadowOffsetY = 5;
    rrect(c, 0, -T / 2, len, T, 1.5);
    c.fillStyle = pattern(c, tex.oak, -120, -20);
    c.fill();
    c.restore();
    c.save();
    rrect(c, 0, -T / 2, len, T, 1.5);
    c.clip();
    c.globalCompositeOperation = 'multiply';
    c.fillStyle = '#b8472e';
    c.fillRect(0, -T / 2, len, T);
    c.globalCompositeOperation = 'source-over';
    c.strokeStyle = 'rgba(40,10,0,0.45)';
    c.lineWidth = 0.7;
    for (const yy of [-T / 6, T / 6]) {
      c.beginPath();
      c.moveTo(0, yy);
      c.lineTo(len, yy);
      c.stroke();
    }
    c.fillStyle = 'rgba(60,20,5,0.55)';
    c.fillRect(6, -T / 2, 3, T);
    c.fillRect(len - 9, -T / 2, 3, T);
    c.strokeStyle = 'rgba(60,20,5,0.55)';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(9, T / 2 - 1);
    c.lineTo(len - 9, -T / 2 + 1);
    c.stroke();
    const g = c.createLinearGradient(0, -T / 2, 0, T / 2);
    g.addColorStop(0, 'rgba(255,230,200,0.45)');
    g.addColorStop(0.2, 'rgba(255,230,200,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.4)');
    c.fillStyle = g;
    c.fillRect(0, -T / 2, len, T);
    c.restore();
    const kb = c.createRadialGradient(len - 4, -1, 0, len - 3, 0, 3);
    kb.addColorStop(0, '#fff0b0');
    kb.addColorStop(1, '#8a6018');
    c.fillStyle = kb;
    c.beginPath();
    c.arc(len - 3.5, 0, 2.6, 0, PI2);
    c.fill();
  });
  for (const k of [0, 1]) {
    const hx = ax, hy = ay + k * 7 - 3;
    const g = c.createLinearGradient(hx - 4, 0, hx + 4, 0);
    g.addColorStop(0, '#f5d98a');
    g.addColorStop(1, '#6e4c14');
    c.fillStyle = g;
    rrect(c, hx - 3.5, hy - 2.5, 7, 5, 1.5);
    c.fill();
  }
}

function brokenGlass(c, ta, brokenAt) {
  const [ax, ay, bx, by] = ta.wall;
  along(c, ax, ay, bx, by, (L) => {
    c.setLineDash([4, 4]);
    c.strokeStyle = 'rgba(70,60,60,0.35)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(L, 0);
    c.stroke();
    c.setLineDash([]);
    for (const x0 of [0, L - 7]) {
      shadowed(c, 3, 2, 3, 0.45, () => {
        c.fillStyle = pattern(c, tex.walnut, 0, 0);
        rrect(c, x0, -6, 7, 12, 1.5);
        c.fill();
      });
    }
    for (let k = 0; k < 16; k++) {
      const x = 14 + hash(k, 1, 31) * (L - 28);
      const y = (hash(k, 2, 31) - 0.3) * 26;
      const r = 2.5 + hash(k, 3, 31) * 5;
      const a = hash(k, 4, 31) * PI2;
      c.save();
      c.translate(x, y);
      c.rotate(a);
      c.beginPath();
      c.moveTo(-r, -r * 0.3);
      c.lineTo(r * 0.8, -r * 0.6);
      c.lineTo(r * 0.2, r * 0.7);
      c.closePath();
      c.fillStyle = 'rgba(200,240,245,0.35)';
      c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.85)';
      c.lineWidth = 0.7;
      c.stroke();
      c.strokeStyle = 'rgba(40,70,80,0.35)';
      c.beginPath();
      c.moveTo(r * 0.8, -r * 0.6 + 0.8);
      c.lineTo(r * 0.2, r * 0.7 + 0.8);
      c.stroke();
      c.restore();
    }
  });
}

function starCoin(c, st) {
  const r = 11;
  const g = c.createRadialGradient(st.x - 4, st.y - 4, 0, st.x, st.y, r);
  g.addColorStop(0, '#fff6c8');
  g.addColorStop(0.5, '#e0b24a');
  g.addColorStop(1, '#7a5212');
  shadowed(c, 5, 3, 4, 0.55, () => {
    c.fillStyle = g;
    c.beginPath();
    c.arc(st.x, st.y, r, 0, PI2);
    c.fill();
  });
  c.strokeStyle = 'rgba(110,70,10,0.8)';
  c.lineWidth = 0.8;
  c.beginPath();
  c.arc(st.x, st.y, r - 2, 0, PI2);
  c.stroke();
  const star = (ox, oy, fill) => {
    c.beginPath();
    for (let k = 0; k < 10; k++) {
      const rr = k % 2 ? 2.9 : 6.6;
      const a = -Math.PI / 2 + (k * Math.PI) / 5;
      c.lineTo(st.x + ox + Math.cos(a) * rr, st.y + oy + Math.sin(a) * rr);
    }
    c.closePath();
    c.fillStyle = fill;
    c.fill();
  };
  star(0.6, 0.8, 'rgba(90,55,5,0.6)');
  star(0, 0, '#ffe58a');
}

function spout(c, s) {
  const x = s.x;
  shadowed(c, 7, 4, 6, 0.55, () => {
    c.beginPath();
    c.moveTo(x - 34, 0);
    c.lineTo(x + 30, 0);
    c.lineTo(x + 16, 14);
    c.lineTo(x - 20, 14);
    c.closePath();
    const g = c.createLinearGradient(0, 0, 0, 14);
    g.addColorStop(0, '#f2d07c');
    g.addColorStop(0.5, '#b8862c');
    g.addColorStop(1, '#6b4810');
    c.fillStyle = g;
    c.fill();
  });
  c.fillStyle = 'rgba(30,15,0,0.75)';
  c.beginPath();
  c.ellipse(x - 2, 6, 14, 3.2, 0, 0, PI2);
  c.fill();
  brassScrew(c, x - 26, 4, 1.6, 5);
  brassScrew(c, x + 22, 4, 1.6, 6);
}

/** Glass marble with a coloured ribbon inside, lit from the top-left lamp. */
export function marble(c, x, y, m, spin = 0, { ghost = false, r = R } = {}) {
  const sh = c.createRadialGradient(x + 5, y + 8, 0, x + 5, y + 8, r * 1.5);
  sh.addColorStop(0, 'rgba(40,20,5,0.45)');
  sh.addColorStop(1, 'rgba(40,20,5,0)');
  c.fillStyle = sh;
  c.beginPath();
  c.ellipse(x + 5, y + 8, r * 1.5, r * 1.2, 0.6, 0, PI2);
  c.fill();
  const ca = c.createRadialGradient(x + 6, y + 8, 0, x + 6, y + 8, r * 0.7);
  ca.addColorStop(0, m.caustic);
  ca.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = ca;
  c.beginPath();
  c.arc(x + 6, y + 8, r * 0.8, 0, PI2);
  c.fill();

  c.save();
  c.globalAlpha = ghost ? 0.93 : 1;
  c.beginPath();
  c.arc(x, y, r, 0, PI2);
  c.clip();
  const body = c.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
  body.addColorStop(0, m.glassLight);
  body.addColorStop(0.7, m.glass);
  body.addColorStop(1, m.rim);
  c.fillStyle = body;
  c.fillRect(x - r, y - r, r * 2, r * 2);
  c.translate(x, y);
  c.rotate(spin);
  for (const [k, off] of [[0, 0], [1, Math.PI]]) {
    c.save();
    c.rotate(off);
    c.beginPath();
    c.moveTo(-r * 0.9, r * 0.15);
    c.bezierCurveTo(-r * 0.3, -r * 0.7, r * 0.2, r * 0.6, r * 0.95, -r * 0.2);
    c.bezierCurveTo(r * 0.3, r * 0.2, -r * 0.2, -r * 0.2, -r * 0.9, r * 0.15);
    c.fillStyle = k ? m.swirl2 : m.swirl;
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.55)';
    c.lineWidth = 0.6;
    c.stroke();
    c.restore();
  }
  c.restore();
  c.save();
  const rim = c.createRadialGradient(x, y, r * 0.6, x, y, r);
  rim.addColorStop(0, 'rgba(0,0,0,0)');
  rim.addColorStop(1, 'rgba(10,20,25,0.35)');
  c.fillStyle = rim;
  c.beginPath();
  c.arc(x, y, r, 0, PI2);
  c.fill();
  c.strokeStyle = 'rgba(255,250,235,0.55)';
  c.lineWidth = 1.2;
  c.beginPath();
  c.arc(x, y, r - 1.6, Math.PI * 0.15, Math.PI * 0.6);
  c.stroke();
  c.fillStyle = 'rgba(255,255,255,0.95)';
  c.beginPath();
  c.ellipse(x - r * 0.38, y - r * 0.42, r * 0.28, r * 0.17, -0.7, 0, PI2);
  c.fill();
  c.fillStyle = 'rgba(255,255,255,0.35)';
  c.beginPath();
  c.ellipse(x - r * 0.2, y - r * 0.2, r * 0.6, r * 0.45, -0.7, 0, PI2);
  c.fill();
  c.restore();
}

export function marbleStyle(take) {
  if (take == null) return { glass: 'rgba(235,240,240,0.92)', glassLight: '#ffffff', rim: 'rgba(120,130,135,0.95)', swirl: '#f6efe2', swirl2: '#b0281e', caustic: 'rgba(255,250,230,0.55)' };
  const t = TAKES[take];
  return { glass: t.glass + 'cc', glassLight: '#ffffffdd', rim: t.deep, swirl: t.stain, swirl2: '#fff7e8', caustic: t.glass + '88' };
}

function pencilTrail(c, rec, upto, grainImg, color) {
  const n = Math.min(upto, rec.ticks - 1);
  if (n < 2) return;
  const f = rec.frames;
  const path = (jx, jy) => {
    c.beginPath();
    c.moveTo(f[0] + jx, f[1] + jy);
    for (let i = 1; i <= n; i++) {
      const x = f[2 * i], y = f[2 * i + 1];
      const w = (hash(i, 1, 9) - 0.5) * 0.5;
      c.lineTo(x + jx + w, y + jy + w);
    }
  };
  c.save();
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.globalAlpha = 0.55;
  c.strokeStyle = color;
  c.lineWidth = 1.1;
  path(0, 0);
  c.stroke();
  c.globalAlpha = 0.9;
  c.strokeStyle = c.createPattern(grainImg, 'repeat');
  c.lineWidth = 2.6;
  path(0.4, 0.3);
  c.stroke();
  c.restore();
}

function pencilNote(c, x, y, text, color, align = 'left', size = 13) {
  c.save();
  c.font = `italic 700 ${size}px "TeX Gyre Schola", "DejaVu Serif", serif`;
  c.textAlign = align;
  c.fillStyle = 'rgba(255,248,230,0.55)';
  c.fillText(text, x + 0.6, y + 0.8);
  c.fillStyle = color;
  c.globalAlpha = 0.92;
  c.fillText(text, x, y);
  c.restore();
}

function burnt(c, x, y, text, size = 10, align = 'left') {
  c.save();
  c.font = `700 ${size}px "TeX Gyre Adventor", "DejaVu Sans", sans-serif`;
  c.textAlign = align;
  c.shadowColor = 'rgba(110,50,10,0.75)';
  c.shadowBlur = 2.5;
  c.fillStyle = '#3a1c08';
  c.fillText(text, x, y);
  c.restore();
}

function rulerTicks(c) {
  c.save();
  c.strokeStyle = 'rgba(70,55,45,0.35)';
  c.lineWidth = 0.8;
  for (let x = 20; x < W; x += 20) {
    const l = x % 100 === 0 ? 9 : x % 50 === 0 ? 6 : 3.5;
    c.beginPath();
    c.moveTo(x, H);
    c.lineTo(x, H - l);
    c.stroke();
  }
  for (let y = 20; y < H; y += 20) {
    const l = y % 100 === 0 ? 9 : y % 50 === 0 ? 6 : 3.5;
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(l, y);
    c.stroke();
  }
  c.font = '9px "TeX Gyre Schola", serif';
  c.fillStyle = 'rgba(70,55,45,0.45)';
  for (let x = 100; x < W; x += 100) c.fillText(`${x / 10}`, x + 2, H - 4);
  c.restore();
}

function shavings(c) {
  const spots = [[746, 560, 0.4], [60, 520, 2.2], [700, 40, 4], [120, 90, 1]];
  for (const [x, y, a] of spots) {
    c.save();
    c.translate(x, y);
    c.rotate(a);
    shadowed(c, 3, 2, 3, 0.35, () => {
      c.beginPath();
      for (let k = 0; k < 70; k++) {
        const t = k / 69;
        const rr = 3 + t * 9;
        const ang = t * 9;
        c.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr * 0.55);
      }
      c.strokeStyle = 'rgba(246,226,186,0.95)';
      c.lineWidth = 2.6;
      c.stroke();
    });
    c.restore();
  }
}

function lamp(c) {
  c.save();
  c.globalCompositeOperation = 'soft-light';
  const g = c.createRadialGradient(80, 20, 0, 80, 20, 900);
  g.addColorStop(0, 'rgba(255,225,160,0.9)');
  g.addColorStop(0.45, 'rgba(255,200,130,0.2)');
  g.addColorStop(1, 'rgba(40,15,0,0.9)');
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  c.globalCompositeOperation = 'source-over';
  const v = c.createRadialGradient(W * 0.42, H * 0.38, H * 0.45, W * 0.5, H * 0.5, W * 0.72);
  v.addColorStop(0, 'rgba(30,12,0,0)');
  v.addColorStop(1, 'rgba(30,12,0,0.42)');
  c.fillStyle = v;
  c.fillRect(0, 0, W, H);
  c.restore();
}

export function drawBoard(canvas, dpr, ls = 1) {
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  const c = canvas.getContext('2d');
  textures(dpr);
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.drawImage(tex.ply, 0, 0);
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const lv = level;
  const t = TICK;

  rulerTicks(c);

  const down = live.platesDown[t];
  const gateBits = live.gateOpen[t];

  recs.forEach((rec, i) => {
    if (i < takeNow) pencilTrail(c, rec, t, tex.grain[i], TAKES[i].pencil);
  });
  pencilTrail(c, live, t, tex.graphite, '#2d2a28');

  feltPocket(c, lv.goal);
  for (const p of lv.plates) brassPlate(c, p, down.includes(p.id));
  lv.tallies.forEach((ta, i) => brokenGlass(c, ta, live.tallyBrokenAt[i]));
  if (lv.star && (live.starAt < 0 || live.starAt > t)) starCoin(c, lv.star);

  lv.walls.forEach((w, i) => rail(c, w, i));
  railCaps(c, lv.walls);
  lv.gates.forEach((gt, i) => door(c, gt, gateBits & (1 << i)));

  lv.seesaws.forEach((p, i) => seesaw(c, p, live.seesaws.find((s) => s.id === `L${i}`).angles[t]));

  level.solution.forEach((parts, take) => parts.forEach((p) => plank(c, p, take)));
  spout(c, lv.spout);

  brassTag(c, 366, 236, 'A');
  burnt(c, 600, 134, 'gate · A', 10 * ls, 'right');
  burnt(c, 296, 322, 'glass 2/2', 10 * ls);

  const labels = [];
  recs.forEach((rec, i) => {
    const [x, y] = pos(rec, t);
    marble(c, x, y, marbleStyle(i < takeNow ? i : null), i * 1.7 + t * 0.03, { ghost: i < takeNow });
    labels.push([x, y, i]);
  });
  const off = [[60, -24], [16, -12], [14, -16], [16, 4]];
  for (const [x, y, i] of labels) {
    const [dx, dy] = off[i];
    pencilNote(c, x + dx, y + dy, i < takeNow ? `ghost ${i + 1}` : 'you', i < takeNow ? TAKES[i].pencil : '#2d2a28', 'left', 13 * ls);
  }

  lamp(c);
}
