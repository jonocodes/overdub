import { LEVELS } from '../../../src/levels.js';
import { runAll, partSegment, wallSegment, seesawArms, PART_TYPES, R, W, H, JUMP, STAR_R } from '../../../src/sim.js';

const TAKE = [
  { name: 'Verdigris', c: '#2fb5a3', hi: '#8ff0df', lo: '#11574e' },
  { name: 'Vermilion', c: '#e2483d', hi: '#ffb09a', lo: '#6e1610' },
  { name: 'Cobalt', c: '#4a78e8', hi: '#b5cbff', lo: '#19307a' },
  { name: 'Amethyst', c: '#b064e0', hi: '#e8c4ff', lo: '#4e1f6e' },
];

const phone = new URLSearchParams(location.search).get('layout') === 'phone' || matchMedia('(max-height: 480px) and (orientation: landscape)').matches;
document.body.classList.toggle('phone', phone);

const idx = LEVELS.findIndex((l) => l.id === 'quartet');
const lv = LEVELS[idx];
const recs = runAll(lv, lv.solution);
const last = recs[recs.length - 1];
const T = Math.floor(last.ticks * 0.6);

document.getElementById('board-num').textContent = `${idx + 1} / ${LEVELS.length}`;
document.getElementById('hint').textContent = lv.hint;

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

const ctx = document.getElementById('board').getContext('2d');
ctx.scale(2, 2);

function rivet(c, x, y, r = 2.4) {
  c.fillStyle = 'rgba(0,0,0,.55)';
  c.beginPath(); c.arc(x + 0.8, y + 1.2, r + 0.6, 0, 7); c.fill();
  const g = c.createRadialGradient(x - r * 0.4, y - r * 0.4, 0.2, x, y, r);
  g.addColorStop(0, '#d8d2c6'); g.addColorStop(0.35, '#6f6a62'); g.addColorStop(1, '#1d1b18');
  c.fillStyle = g;
  c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
}

function brassRivet(c, x, y, r = 2.2) {
  const g = c.createRadialGradient(x - r * 0.4, y - r * 0.4, 0.2, x, y, r);
  g.addColorStop(0, '#fff3c4'); g.addColorStop(0.4, '#c8953e'); g.addColorStop(1, '#4a2e0c');
  c.fillStyle = g;
  c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
}

/* ---------- iron plate backdrop ---------- */
function backdrop() {
  const off = document.createElement('canvas');
  off.width = W * 2; off.height = H * 2;
  const c = off.getContext('2d');
  c.scale(2, 2);
  const base = c.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, '#2c2a28'); base.addColorStop(1, '#1a1817');
  c.fillStyle = base; c.fillRect(0, 0, W, H);

  const rand = rng(11);
  const cols = [0, 200, 400, 600, 800];
  const rows = [0, 150, 300, 450, 600];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    const x = cols[i], y = rows[j], w = 200, h = 150;
    const tone = 30 + rand() * 12;
    const g = c.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, `hsl(28, 7%, ${tone * 0.66}%)`);
    g.addColorStop(1, `hsl(25, 8%, ${tone * 0.44}%)`);
    c.fillStyle = g; c.fillRect(x + 1, y + 1, w - 2, h - 2);
    c.fillStyle = 'rgba(255,235,200,.07)'; c.fillRect(x + 1, y + 1, w - 2, 1.5); c.fillRect(x + 1, y + 1, 1.5, h - 2);
    c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(x + 1, y + h - 2.5, w - 2, 1.5); c.fillRect(x + w - 2.5, y + 1, 1.5, h - 2);
    for (let k = 0; k < 3; k++) {
      const rx = x + rand() * w, ry = y + rand() * h, rr = 20 + rand() * 60;
      const rg = c.createRadialGradient(rx, ry, 0, rx, ry, rr);
      rg.addColorStop(0, `rgba(${110 + rand() * 40 | 0},${48 + rand() * 20 | 0},18,${0.18 + rand() * 0.14})`);
      rg.addColorStop(1, 'rgba(90,40,15,0)');
      c.fillStyle = rg; c.fillRect(rx - rr, ry - rr, rr * 2, rr * 2);
    }
    for (let t = 9; t < w - 4; t += 19) { rivet(c, x + t, y + 7, 2); rivet(c, x + t, y + h - 7, 2); }
    for (let t = 26; t < h - 12; t += 19) { rivet(c, x + 7, y + t, 2); rivet(c, x + w - 7, y + t, 2); }
    for (let t = 9; t < w - 4; t += 38) {
      if (rand() < 0.5) continue;
      const sg = c.createLinearGradient(0, y + h - 5, 0, y + h + 30);
      sg.addColorStop(0, 'rgba(120,55,20,.35)'); sg.addColorStop(1, 'rgba(120,55,20,0)');
      c.fillStyle = sg; c.fillRect(x + t - 1.5, y + h - 5, 3 + rand() * 2, 20 + rand() * 20);
    }
  }
  const img = c.getImageData(0, 0, off.width, off.height);
  const d = img.data;
  const nr = rng(3);
  for (let p = 0; p < d.length; p += 4) {
    const n = (nr() - 0.5) * 22;
    d[p] += n; d[p + 1] += n * 0.9; d[p + 2] += n * 0.8;
  }
  c.putImageData(img, 0, 0);
  c.save();
  c.globalAlpha = 0.07; c.strokeStyle = '#fff'; c.lineWidth = 0.5;
  for (let k = 0; k < 260; k++) {
    const x = nr() * W, y = nr() * H, l = 6 + nr() * 30, a = -0.3 + nr() * 0.6;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke();
  }
  c.restore();
  return off;
}

/* ---------- copper pipes ---------- */
function pipeBody(c, ax, ay, bx, by, r) {
  const L = Math.hypot(bx - ax, by - ay);
  c.save();
  c.translate(ax, ay);
  c.rotate(Math.atan2(by - ay, bx - ax));
  const g = c.createLinearGradient(0, -r, 0, r);
  g.addColorStop(0, '#3b1a0b'); g.addColorStop(0.18, '#a0522a'); g.addColorStop(0.32, '#f7c591');
  g.addColorStop(0.45, '#d27a43'); g.addColorStop(0.75, '#7c3719'); g.addColorStop(1, '#2a1007');
  c.fillStyle = g;
  c.fillRect(0, -r, L, 2 * r);
  for (let s = 40; s < L - 20; s += 70) band(c, s, r);
  c.restore();
}
function band(c, s, r) {
  const g = c.createLinearGradient(0, -r - 1.5, 0, r + 1.5);
  g.addColorStop(0, '#4a2e0c'); g.addColorStop(0.3, '#f3d58a'); g.addColorStop(0.55, '#b07d30'); g.addColorStop(1, '#3a2208');
  c.fillStyle = g;
  c.fillRect(s - 2.5, -r - 1.5, 5, 2 * r + 3);
}
function joint(c, x, y, r) {
  const g = c.createRadialGradient(x - r * 0.5, y - r * 0.6, 0.5, x, y, r * 1.7);
  g.addColorStop(0, '#fff0c0'); g.addColorStop(0.35, '#c9953f'); g.addColorStop(0.8, '#6a430f'); g.addColorStop(1, '#2d1a05');
  c.fillStyle = g;
  c.beginPath(); c.arc(x, y, r * 1.6, 0, 7); c.fill();
  c.strokeStyle = 'rgba(30,15,3,.8)'; c.lineWidth = 0.8; c.stroke();
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2;
    brassRivet(c, x + Math.cos(a) * r * 1.05, y + Math.sin(a) * r * 1.05, 1.2);
  }
}
function drawPipes(c, segs, r = 5.5) {
  c.save();
  c.shadowColor = 'rgba(0,0,0,.75)'; c.shadowBlur = 8; c.shadowOffsetX = 4; c.shadowOffsetY = 6;
  c.strokeStyle = '#000'; c.lineCap = 'round'; c.lineWidth = r * 2;
  for (const [ax, ay, bx, by] of segs) { c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke(); }
  c.restore();
  for (const [ax, ay, bx, by] of segs) pipeBody(c, ax, ay, bx, by, r);
  const seen = new Map();
  for (const [ax, ay, bx, by] of segs) for (const [x, y] of [[ax, ay], [bx, by]]) seen.set(`${x},${y}`, [x, y]);
  for (const [x, y] of seen.values()) {
    if (x <= 0 || y <= 0 || x >= W || y >= H) continue;
    joint(c, x, y, r);
  }
}

/* ---------- board pieces ---------- */
function spout(c, s, t) {
  const x0 = 405, x1 = 435;
  const g = c.createLinearGradient(x0 - 8, 0, x1 + 8, 0);
  g.addColorStop(0, '#2a1007'); g.addColorStop(0.2, '#9a4c24'); g.addColorStop(0.36, '#f7c591'); g.addColorStop(0.55, '#c86c38'); g.addColorStop(1, '#2a1007');
  c.fillStyle = 'rgba(0,0,0,.6)';
  c.fillRect(x0 - 4, 0, x1 - x0 + 16, 58);
  c.fillStyle = g;
  c.fillRect(x0 - 8, 0, x1 - x0 + 16, 44);
  c.fillStyle = '#120a06';
  c.beginPath(); c.ellipse(s.x, 44, 14, 4, 0, 0, 7); c.fill();
  const fl = c.createLinearGradient(0, 38, 0, 50);
  fl.addColorStop(0, '#fbe39c'); fl.addColorStop(0.5, '#b5822f'); fl.addColorStop(1, '#4a2e0c');
  c.fillStyle = fl;
  c.beginPath(); c.roundRect(x0 - 13, 38, x1 - x0 + 26, 9, 2); c.fill();
  for (let k = 0; k < 5; k++) brassRivet(c, x0 - 8 + k * 11.5, 42.5, 1.4);
  const wx = x1 + 22, wy = 18;
  c.strokeStyle = 'rgba(0,0,0,.5)'; c.lineWidth = 4;
  c.beginPath(); c.moveTo(x1 + 8, wy); c.lineTo(wx, wy); c.stroke();
  wheel(c, wx, wy, 10);
  steam(c, s.x - 6, 52, t);
  steam(c, x1 + 6, 30, t + 30, 0.6);
}
function wheel(c, x, y, r) {
  c.save();
  c.lineCap = 'round';
  c.strokeStyle = '#5a0f0a'; c.lineWidth = 3.2;
  c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke();
  c.strokeStyle = '#c0332a'; c.lineWidth = 2;
  c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke();
  c.lineWidth = 1.6;
  for (let k = 0; k < 5; k++) {
    const a = (k * 2 * Math.PI) / 5 + 0.3;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); c.stroke();
  }
  brassRivet(c, x, y, 3);
  c.restore();
}
function steam(c, x, y, seed, s = 1) {
  const rand = rng(seed + 5);
  c.save();
  for (let k = 0; k < 9; k++) {
    const f = k / 9;
    const px = x + Math.sin(f * 5 + seed) * 10 * f * s + f * 26 * s;
    const py = y - f * 34 * s + 4;
    const pr = (5 + f * 14) * s;
    const g = c.createRadialGradient(px, py, 0, px, py, pr);
    const a = 0.16 * (1 - f) + 0.03 * rand();
    g.addColorStop(0, `rgba(240,235,225,${a})`); g.addColorStop(1, 'rgba(240,235,225,0)');
    c.fillStyle = g; c.fillRect(px - pr, py - pr, pr * 2, pr * 2);
  }
  c.restore();
}

function plate(c, p, down) {
  c.save();
  const g = c.createLinearGradient(0, p.y + p.h - 8, 0, p.y + p.h);
  g.addColorStop(0, down ? '#fff1b8' : '#d7a84f'); g.addColorStop(1, '#5e3d12');
  if (down) {
    const glow = c.createRadialGradient(p.x + p.w / 2, p.y + p.h - 4, 2, p.x + p.w / 2, p.y + p.h - 4, p.w * 0.75);
    glow.addColorStop(0, 'rgba(255,196,90,.55)'); glow.addColorStop(1, 'rgba(255,160,60,0)');
    c.fillStyle = glow; c.fillRect(p.x - 20, p.y - 30, p.w + 40, p.h + 40);
  }
  const top = p.y + p.h - (down ? 9 : 13), hgt = down ? 5 : 9;
  c.fillStyle = g;
  c.beginPath(); c.roundRect(p.x + 4, top, p.w - 8, hgt, 1.5); c.fill();
  c.strokeStyle = '#3a2208'; c.lineWidth = 0.8; c.stroke();
  c.fillStyle = 'rgba(40,20,5,.75)';
  for (let x = p.x + 9; x < p.x + p.w - 7; x += 6) c.fillRect(x, top + 1.5, 2, hgt - 3);
  if (down) { c.fillStyle = 'rgba(255,220,140,.9)'; c.fillRect(p.x + 6, top - 1, p.w - 12, 1); }
  c.restore();
  tag(c, p.x + p.w / 2, p.y + p.h + 20, p.id, down);
}
function tag(c, x, y, text, lit) {
  c.save();
  c.strokeStyle = 'rgba(20,10,2,.8)'; c.lineWidth = 1;
  c.beginPath(); c.moveTo(x, y - 14); c.lineTo(x, y - 9); c.stroke();
  c.shadowColor = 'rgba(0,0,0,.7)'; c.shadowBlur = 4; c.shadowOffsetY = 2;
  const g = c.createLinearGradient(0, y - 9, 0, y + 9);
  g.addColorStop(0, '#fbe39c'); g.addColorStop(0.5, '#c9953f'); g.addColorStop(1, '#7a4f16');
  c.fillStyle = g;
  c.beginPath(); c.arc(x, y, 9, 0, 7); c.fill();
  c.restore();
  c.strokeStyle = '#4a2e0c'; c.lineWidth = 1;
  c.beginPath(); c.arc(x, y, 9, 0, 7); c.stroke();
  c.beginPath(); c.arc(x, y, 7, 0, 7); c.strokeStyle = 'rgba(74,46,12,.5)'; c.stroke();
  c.font = 'bold 11px "Palatino Linotype", Palatino, "TeX Gyre Pagella", Georgia, serif';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = 'rgba(255,240,200,.7)'; c.fillText(text, x, y + 1.6);
  c.fillStyle = lit ? '#7a1a08' : '#3a2208'; c.fillText(text, x, y + 0.6);
}

function gate(c, gt, open) {
  const [ax, ay, bx, by] = gt.wall;
  c.save();
  c.setLineDash([3, 4]);
  c.strokeStyle = 'rgba(230,200,140,.45)'; c.lineWidth = 1.2;
  c.beginPath(); c.moveTo(ax - 7, ay); c.lineTo(bx - 7, by); c.moveTo(ax + 7, ay); c.lineTo(bx + 7, by); c.stroke();
  c.setLineDash([]);
  const top = Math.min(ay, by);
  const slats = open ? 2 : 6;
  const len = Math.abs(by - ay);
  for (let k = 0; k < slats; k++) {
    const y = top + (open ? -2 - k * 4 : (k * len) / slats);
    const g = c.createLinearGradient(ax - 5, 0, ax + 5, 0);
    g.addColorStop(0, '#2b2b2e'); g.addColorStop(0.4, '#8d8f96'); g.addColorStop(1, '#1b1b1e');
    c.fillStyle = g;
    c.fillRect(ax - 5, y, 10, open ? 3 : len / slats - 1);
  }
  const hx = ax - 11, hy = top - 18;
  c.shadowColor = 'rgba(0,0,0,.7)'; c.shadowBlur = 6; c.shadowOffsetY = 3;
  const hg = c.createLinearGradient(0, hy, 0, hy + 16);
  hg.addColorStop(0, '#f3d58a'); hg.addColorStop(0.5, '#b5822f'); hg.addColorStop(1, '#5e3d12');
  c.fillStyle = hg;
  c.beginPath(); c.roundRect(hx, hy, 22, 16, 2); c.fill();
  c.restore();
  brassRivet(c, hx + 3.5, hy + 3.5, 1.2); brassRivet(c, hx + 18.5, hy + 3.5, 1.2);
  lamp(c, ax, hy + 8, 3.6, open ? '#7dff7a' : '#ff5040');
  tag(c, ax + 20, top + 8, gt.opensWhen.join(''), open);
  c.save(); c.fillStyle = 'rgba(240,220,170,.55)'; c.font = 'italic 9px Georgia, serif'; c.textAlign = 'left';
  c.fillText(open ? 'open' : 'shut', ax + 32, top + 11); c.restore();
}
function lamp(c, x, y, r, col) {
  c.save();
  c.shadowColor = col; c.shadowBlur = 10;
  const g = c.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
  g.addColorStop(0, '#fff'); g.addColorStop(0.4, col); g.addColorStop(1, '#222');
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
  c.restore();
}

function glass(c, ta, i, t) {
  const [ax, ay, bx, by] = ta.wall;
  const broken = last.tallyBrokenAt[i] >= 0 && t >= last.tallyBrokenAt[i];
  const L = Math.hypot(bx - ax, by - ay);
  const ang = Math.atan2(by - ay, bx - ax);
  c.save();
  c.translate(ax, ay); c.rotate(ang);
  const rand = rng(99 + i);
  if (broken) {
    c.fillStyle = 'rgba(190,235,240,.55)';
    for (const [s, dir] of [[0, 1], [L, -1]]) {
      c.beginPath(); c.moveTo(s, -4); c.lineTo(s + dir * 14, -4); c.lineTo(s + dir * 8, 0); c.lineTo(s + dir * 17, 4); c.lineTo(s, 4); c.fill();
    }
    c.strokeStyle = 'rgba(220,245,250,.35)'; c.lineWidth = 0.8;
    for (let k = 0; k < 26; k++) {
      const sx = 18 + rand() * (L - 36), sy = 10 + rand() * 60, sz = 1.5 + rand() * 3.5, sa = rand() * 6;
      c.save(); c.translate(sx, sy); c.rotate(sa);
      c.fillStyle = `rgba(200,240,250,${0.18 + rand() * 0.35})`;
      c.beginPath(); c.moveTo(-sz, 0); c.lineTo(0, -sz * 0.6); c.lineTo(sz * 0.8, sz * 0.5); c.closePath(); c.fill(); c.stroke();
      c.restore();
    }
  } else {
    const g = c.createLinearGradient(0, -5, 0, 5);
    g.addColorStop(0, 'rgba(230,250,255,.75)'); g.addColorStop(0.4, 'rgba(160,220,235,.35)'); g.addColorStop(1, 'rgba(200,240,250,.6)');
    c.fillStyle = g; c.fillRect(0, -5, L, 10);
  }
  for (const s of [0, L]) {
    const cg = c.createLinearGradient(0, -8, 0, 8);
    cg.addColorStop(0, '#fbe39c'); cg.addColorStop(0.5, '#a8772c'); cg.addColorStop(1, '#4a2e0c');
    c.fillStyle = cg; c.fillRect(s - 5, -8, 10, 16);
    brassRivet(c, s, -4.5, 1.2); brassRivet(c, s, 4.5, 1.2);
  }
  c.restore();
  c.save();
  c.font = 'italic 10px "Palatino Linotype", Palatino, "TeX Gyre Pagella", Georgia, serif';
  c.fillStyle = broken ? 'rgba(200,235,240,.6)' : 'rgba(220,245,250,.8)';
  c.translate((ax + bx) / 2, (ay + by) / 2); c.rotate(ang);
  c.textAlign = 'center';
  c.fillText(broken ? 'glass — shattered' : `glass · ${ta.need} touches`, 0, -11);
  c.restore();
}

function hopper(c, g) {
  c.save();
  c.beginPath();
  c.moveTo(200, 440); c.lineTo(235, 330); c.lineTo(235, 270); c.lineTo(285, 270); c.lineTo(285, 330); c.lineTo(320, 440); c.closePath();
  const sheet = c.createLinearGradient(200, 0, 320, 0);
  sheet.addColorStop(0, 'rgba(120,80,25,.55)'); sheet.addColorStop(0.5, 'rgba(210,165,80,.38)'); sheet.addColorStop(1, 'rgba(90,58,18,.6)');
  c.fillStyle = sheet; c.fill();
  c.clip();
  c.strokeStyle = 'rgba(40,22,5,.35)'; c.lineWidth = 1;
  for (let y = 290; y < 440; y += 12) { c.beginPath(); c.moveTo(190, y); c.lineTo(330, y); c.stroke(); }
  c.restore();
  const cx = g.x + g.w / 2, cy = g.y + g.h / 2;
  const glow = c.createRadialGradient(cx, cy, 2, cx, cy, 70);
  glow.addColorStop(0, 'rgba(255,200,100,.5)'); glow.addColorStop(1, 'rgba(255,140,40,0)');
  c.fillStyle = glow; c.fillRect(cx - 80, cy - 80, 160, 160);
  const inner = c.createLinearGradient(0, g.y, 0, g.y + g.h);
  inner.addColorStop(0, '#ffe9a8'); inner.addColorStop(0.5, '#ffb347'); inner.addColorStop(1, '#a8471a');
  c.fillStyle = inner; c.fillRect(g.x + 1, g.y, g.w - 2, g.h);
  c.strokeStyle = 'rgba(80,30,5,.6)'; c.lineWidth = 1.2;
  for (let x = g.x + 7; x < g.x + g.w; x += 7) { c.beginPath(); c.moveTo(x, g.y); c.lineTo(x, g.y + g.h); c.stroke(); }
  c.beginPath(); c.moveTo(g.x, g.y + g.h * 0.55); c.lineTo(g.x + g.w, g.y + g.h * 0.55); c.stroke();
  const px = cx, py = 250;
  c.save();
  c.shadowColor = 'rgba(0,0,0,.7)'; c.shadowBlur = 5; c.shadowOffsetY = 2;
  const pg = c.createLinearGradient(0, py - 9, 0, py + 9);
  pg.addColorStop(0, '#fbe39c'); pg.addColorStop(0.5, '#c9953f'); pg.addColorStop(1, '#7a4f16');
  c.fillStyle = pg;
  c.beginPath(); c.roundRect(px - 30, py - 9, 60, 18, 3); c.fill();
  c.restore();
  brassRivet(c, px - 25, py, 1.3); brassRivet(c, px + 25, py, 1.3);
  c.font = 'bold 11px "Palatino Linotype", Palatino, "TeX Gyre Pagella", Georgia, serif';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = 'rgba(255,240,200,.7)'; c.fillText('G O A L', px, py + 1.5);
  c.fillStyle = '#3a2208'; c.fillText('G O A L', px, py + 0.5);
  c.textBaseline = 'alphabetic';
}

function gear(c, x, y, rOut, teeth, rot, fill = ['#fff0c0', '#c9953f', '#5e3d12']) {
  const rIn = rOut * 0.8;
  c.save();
  c.translate(x, y); c.rotate(rot);
  c.beginPath();
  for (let k = 0; k < teeth; k++) {
    const a0 = (k / teeth) * Math.PI * 2;
    const a1 = ((k + 0.25) / teeth) * Math.PI * 2;
    const a2 = ((k + 0.5) / teeth) * Math.PI * 2;
    const a3 = ((k + 0.75) / teeth) * Math.PI * 2;
    c.lineTo(Math.cos(a0) * rIn, Math.sin(a0) * rIn);
    c.lineTo(Math.cos(a1) * rOut, Math.sin(a1) * rOut);
    c.lineTo(Math.cos(a2) * rOut, Math.sin(a2) * rOut);
    c.lineTo(Math.cos(a3) * rIn, Math.sin(a3) * rIn);
  }
  c.closePath();
  c.moveTo(rOut * 0.5, 0); c.arc(0, 0, rOut * 0.5, 0, Math.PI * 2, true);
  const g = c.createRadialGradient(-rOut * 0.4, -rOut * 0.4, 1, 0, 0, rOut * 1.2);
  g.addColorStop(0, fill[0]); g.addColorStop(0.45, fill[1]); g.addColorStop(1, fill[2]);
  c.fillStyle = g;
  c.shadowColor = 'rgba(0,0,0,.7)'; c.shadowBlur = 6; c.shadowOffsetX = 2; c.shadowOffsetY = 4;
  c.fill('evenodd');
  c.shadowColor = 'transparent';
  c.strokeStyle = 'rgba(40,20,3,.7)'; c.lineWidth = 0.8; c.stroke();
  c.fillStyle = g;
  for (let k = 0; k < 4; k++) { c.save(); c.rotate((k * Math.PI) / 2); c.fillRect(-1.6, 0, 3.2, rOut * 0.55); c.restore(); }
  c.beginPath(); c.arc(0, 0, rOut * 0.2, 0, 7); c.fill(); c.stroke();
  c.restore();
}

function beam(c, ax, ay, bx, by, col, opts = {}) {
  const L = Math.hypot(bx - ax, by - ay);
  const h = opts.h ?? 5;
  c.save();
  c.translate(ax, ay); c.rotate(Math.atan2(by - ay, bx - ax));
  c.save();
  c.shadowColor = 'rgba(0,0,0,.75)'; c.shadowBlur = 7; c.shadowOffsetX = 3; c.shadowOffsetY = 6;
  c.fillStyle = '#000'; c.beginPath(); c.roundRect(-2, -h - 1, L + 4, 2 * h + 2, 2); c.fill();
  c.restore();
  const edge = c.createLinearGradient(0, -h - 1, 0, h + 1);
  edge.addColorStop(0, '#fff0c0'); edge.addColorStop(0.5, '#b5822f'); edge.addColorStop(1, '#3a2208');
  c.fillStyle = edge; c.beginPath(); c.roundRect(-2, -h - 1, L + 4, 2 * h + 2, 2); c.fill();
  const en = c.createLinearGradient(0, -h + 1, 0, h - 1);
  en.addColorStop(0, col.hi); en.addColorStop(0.35, col.c); en.addColorStop(1, col.lo);
  c.fillStyle = en; c.fillRect(4, -h + 1.3, L - 8, 2 * h - 2.6);
  c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(6, -h + 1.8, L - 12, 1);
  for (const s of [0, L]) { c.fillStyle = edge; c.fillRect(s - 2, -h - 1, 7 * (s ? -1 : 1) + (s ? 0 : 0), 2 * h + 2); }
  brassRivet(c, 2, 0, 1.6); brassRivet(c, L - 2, 0, 1.6);
  if (opts.rivets !== false) for (let s = 22; s < L - 14; s += 22) brassRivet(c, s, 0, 1.1);
  c.restore();
}

function lever(c, s, angle) {
  const [left, right] = seesawArms(s);
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const ax = s.x - ca * left, ay = s.y - sa * left, bx = s.x + ca * right, by = s.y + sa * right;
  c.save();
  const st = c.createLinearGradient(s.x - 10, 0, s.x + 10, 0);
  st.addColorStop(0, '#1a1816'); st.addColorStop(0.45, '#6d6760'); st.addColorStop(1, '#151311');
  c.fillStyle = st;
  c.beginPath(); c.moveTo(s.x - 5, s.y); c.lineTo(s.x + 5, s.y); c.lineTo(s.x + 15, s.y + 46); c.lineTo(s.x - 15, s.y + 46); c.closePath(); c.fill();
  c.fillRect(s.x - 24, s.y + 44, 48, 6);
  rivet(c, s.x - 19, s.y + 47, 1.6); rivet(c, s.x + 19, s.y + 47, 1.6);
  c.restore();
  const L = left + right;
  c.save();
  c.translate(ax, ay); c.rotate(angle);
  c.shadowColor = 'rgba(0,0,0,.75)'; c.shadowBlur = 8; c.shadowOffsetX = 3; c.shadowOffsetY = 7;
  const g = c.createLinearGradient(0, -6, 0, 6);
  g.addColorStop(0, '#fff3c4'); g.addColorStop(0.3, '#deae52'); g.addColorStop(0.7, '#9a6824'); g.addColorStop(1, '#3a2208');
  c.fillStyle = g;
  c.beginPath(); c.roundRect(-3, -6, L + 6, 12, 3); c.fill();
  c.shadowColor = 'transparent';
  c.fillStyle = 'rgba(30,14,2,.85)';
  for (let x = 16; x < L - 10; x += 20) {
    if (Math.abs(x - left) < 22) continue;
    c.beginPath(); c.ellipse(x, 0, 6, 2.6, 0, 0, 7); c.fill();
  }
  c.fillStyle = 'rgba(255,250,220,.45)'; c.fillRect(2, -5, L - 4, 1);
  for (let x = 6; x < L; x += 20) { brassRivet(c, x, -3.8, 0.9); brassRivet(c, x, 3.8, 0.9); }
  c.restore();
  gear(c, s.x, s.y, 17, 14, angle * 1.8);
  brassRivet(c, s.x, s.y, 4.5);
}

function token(c, st, taken) {
  c.save();
  const glow = c.createRadialGradient(st.x, st.y, 2, st.x, st.y, 34);
  glow.addColorStop(0, 'rgba(255,210,110,.45)'); glow.addColorStop(1, 'rgba(255,170,60,0)');
  c.fillStyle = glow; c.fillRect(st.x - 40, st.y - 40, 80, 80);
  c.shadowColor = 'rgba(0,0,0,.7)'; c.shadowBlur = 6; c.shadowOffsetY = 3;
  const g = c.createRadialGradient(st.x - 4, st.y - 4, 1, st.x, st.y, STAR_R + 3);
  g.addColorStop(0, '#fff3c4'); g.addColorStop(0.5, '#e0b050'); g.addColorStop(1, '#6e4613');
  c.fillStyle = g;
  c.beginPath(); c.arc(st.x, st.y, STAR_R + 2, 0, 7); c.fill();
  c.shadowColor = 'transparent';
  c.strokeStyle = 'rgba(74,46,12,.8)'; c.lineWidth = 0.8;
  for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; c.beginPath(); c.moveTo(st.x + Math.cos(a) * (STAR_R - 0.5), st.y + Math.sin(a) * (STAR_R - 0.5)); c.lineTo(st.x + Math.cos(a) * (STAR_R + 2), st.y + Math.sin(a) * (STAR_R + 2)); c.stroke(); }
  c.font = 'bold 15px "DejaVu Sans", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = 'rgba(255,245,210,.8)'; c.fillText('★', st.x, st.y + 1.8);
  c.fillStyle = '#7a1a08'; c.fillText('★', st.x, st.y + 0.8);
  c.restore();
}

/* ---------- marbles and trails ---------- */
function framesUpTo(rec, t) {
  const n = Math.min(t, rec.ticks - 1);
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push([rec.frames[i * 2], rec.frames[i * 2 + 1]]);
  return pts;
}
function strokePath(c, pts) {
  c.beginPath();
  pts.forEach(([x, y], i) => {
    if (i === 0 || Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]) > JUMP) c.moveTo(x, y);
    else c.lineTo(x, y);
  });
  c.stroke();
}
function trail(c, pts, col, live) {
  c.save();
  c.lineJoin = 'round'; c.lineCap = 'round';
  c.translate(0.8, 1.1);
  c.strokeStyle = 'rgba(0,0,0,.6)'; c.lineWidth = 3;
  strokePath(c, pts);
  c.translate(-0.8, -1.1);
  c.strokeStyle = live ? 'rgba(235,228,215,.75)' : col.c; c.globalAlpha = live ? 1 : 0.8; c.lineWidth = 1.6;
  strokePath(c, pts);
  c.globalAlpha = 1;
  c.fillStyle = live ? '#f4efe6' : col.hi;
  for (let i = 30; i < pts.length; i += 30) { c.beginPath(); c.arc(pts[i][0], pts[i][1], 1.5, 0, 7); c.fill(); }
  c.restore();
  if (live) {
    for (let i = Math.max(0, pts.length - 70); i < pts.length - 6; i += 7) {
      const [x, y] = pts[i];
      const f = (pts.length - i) / 70;
      const r = 4 + f * 10;
      const g = c.createRadialGradient(x, y - f * 8, 0, x, y - f * 8, r);
      g.addColorStop(0, `rgba(240,236,228,${0.16 * (1 - f)})`); g.addColorStop(1, 'rgba(240,236,228,0)');
      c.fillStyle = g; c.fillRect(x - r, y - f * 8 - r, r * 2, r * 2);
    }
  }
}
function bearing(c, x, y) {
  c.save();
  c.strokeStyle = 'rgba(255,214,130,.75)'; c.lineWidth = 1.2; c.setLineDash([3, 3]);
  c.beginPath(); c.arc(x, y, R + 5, 0, 7); c.stroke();
  c.setLineDash([]);
  const halo = c.createRadialGradient(x, y, R, x, y, R + 16);
  halo.addColorStop(0, 'rgba(255,220,150,.28)'); halo.addColorStop(1, 'rgba(255,220,150,0)');
  c.fillStyle = halo; c.beginPath(); c.arc(x, y, R + 16, 0, 7); c.fill();
  c.fillStyle = 'rgba(0,0,0,.55)';
  c.beginPath(); c.ellipse(x + 3, y + 7, R * 0.95, R * 0.55, 0, 0, 7); c.fill();
  const g = c.createRadialGradient(x - R * 0.35, y - R * 0.45, 0.5, x, y, R);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.18, '#e8e6e2'); g.addColorStop(0.5, '#8d8a85'); g.addColorStop(0.78, '#3a3835'); g.addColorStop(1, '#141312');
  c.fillStyle = g;
  c.beginPath(); c.arc(x, y, R, 0, 7); c.fill();
  c.globalCompositeOperation = 'screen';
  const w = c.createLinearGradient(0, y + R * 0.2, 0, y + R);
  w.addColorStop(0, 'rgba(255,170,80,0)'); w.addColorStop(1, 'rgba(255,170,80,.55)');
  c.fillStyle = w; c.beginPath(); c.arc(x, y, R - 0.5, 0, Math.PI); c.fill();
  c.globalCompositeOperation = 'source-over';
  c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 0.6;
  c.beginPath(); c.arc(x, y, R - 0.4, Math.PI * 1.1, Math.PI * 1.6); c.stroke();
  c.restore();
}
function orb(c, x, y, col, n, armed) {
  c.save();
  c.shadowColor = col.c; c.shadowBlur = armed ? 16 : 6;
  const g = c.createRadialGradient(x + R * 0.25, y + R * 0.35, 0.5, x, y, R);
  g.addColorStop(0, col.hi + 'cc'); g.addColorStop(0.45, col.c + '66'); g.addColorStop(0.85, col.c + 'aa'); g.addColorStop(1, col.lo + 'ee');
  c.fillStyle = g;
  c.beginPath(); c.arc(x, y, R, 0, 7); c.fill();
  c.shadowColor = 'transparent';
  c.strokeStyle = col.hi; c.lineWidth = 1.1; c.globalAlpha = armed ? 0.95 : 0.5;
  c.beginPath(); c.arc(x, y, R - 0.5, 0, 7); c.stroke();
  c.globalAlpha = 1;
  c.fillStyle = 'rgba(255,255,255,.85)';
  c.beginPath(); c.ellipse(x - R * 0.38, y - R * 0.45, R * 0.32, R * 0.18, -0.6, 0, 7); c.fill();
  c.font = 'bold 9px "Palatino Linotype", Palatino, "TeX Gyre Pagella", Georgia, serif';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = 'rgba(255,255,255,.92)'; c.fillText(String(n), x + 0.5, y + 2);
  c.restore();
}

/* ---------- board ---------- */
function drawBoard(c, t) {
  c.drawImage(backdrop(), 0, 0, W, H);
  const lampG = c.createRadialGradient(430, 120, 20, 430, 160, 620);
  lampG.addColorStop(0, 'rgba(255,190,110,.3)'); lampG.addColorStop(0.5, 'rgba(255,150,70,.1)'); lampG.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = lampG; c.fillRect(0, 0, W, H);

  hopper(c, lv.goal);
  (lv.tallies || []).forEach((ta, i) => glass(c, ta, i, t));
  const down = new Set(String(last.platesDown[t] || '').split(''));
  (lv.plates || []).forEach((p) => plate(c, p, down.has(p.id)));

  const walls = lv.walls.filter((w) => !(w[0] === 405 || w[0] === 435));
  if (lv.scaffold) {
    c.save(); c.setLineDash([6, 5]); c.strokeStyle = 'rgba(200,150,90,.5)'; c.lineWidth = 6;
    for (const [ax, ay, bx, by] of lv.scaffold) { c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke(); }
    c.restore();
  }
  drawPipes(c, walls);
  (lv.gates || []).forEach((g, i) => gate(c, g, !!(last.gateOpen[t] ?? 0)));
  (lv.seesaws || []).forEach((s, i) => lever(c, s, last.seesaws[i].angles[Math.min(t, last.seesaws[i].angles.length - 1)]));
  if (lv.star) token(c, lv.star, last.starAt >= 0 && t >= last.starAt);
  spout(c, lv.spout, 3);

  lv.solution.forEach((parts, k) => {
    for (const p of parts) {
      const s = partSegment(p);
      beam(c, s.ax, s.ay, s.bx, s.by, TAKE[k]);
    }
  });

  recs.forEach((rec, k) => trail(c, framesUpTo(rec, t), TAKE[k], k === recs.length - 1));
  recs.slice(0, -1).forEach((rec, k) => {
    const i = Math.min(t, rec.ticks - 1) * 2;
    orb(c, rec.frames[i], rec.frames[i + 1], TAKE[k], k + 1, last.armedAt[k] >= 0 && t >= last.armedAt[k]);
  });
  bearing(c, last.frames[t * 2], last.frames[t * 2 + 1]);

  const v = c.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 0.95);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.55)');
  c.fillStyle = v; c.fillRect(0, 0, W, H);
  c.strokeStyle = 'rgba(0,0,0,.7)'; c.lineWidth = 6; c.strokeRect(0, 0, W, H);
}

/* ---------- pressure-gauge looper ---------- */
function gauge(canvas, t) {
  const c = canvas.getContext('2d');
  const S = canvas.width;
  c.save();
  c.scale(S / 120, S / 120);
  const cx = 60, cy = 60;
  const bz = c.createLinearGradient(0, 0, 120, 120);
  bz.addColorStop(0, '#fff0c0'); bz.addColorStop(0.3, '#c9953f'); bz.addColorStop(0.6, '#6a430f'); bz.addColorStop(1, '#d8a850');
  c.fillStyle = bz; c.beginPath(); c.arc(cx, cy, 58, 0, 7); c.fill();
  c.strokeStyle = '#2d1a05'; c.lineWidth = 1; c.stroke();
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + 0.2; brassRivet(c, cx + Math.cos(a) * 54, cy + Math.sin(a) * 54, 1.5); }
  const face = c.createRadialGradient(cx - 10, cy - 14, 4, cx, cy, 50);
  face.addColorStop(0, '#fbf3dc'); face.addColorStop(0.75, '#e8d6a8'); face.addColorStop(1, '#a88a55');
  c.fillStyle = face; c.beginPath(); c.arc(cx, cy, 49, 0, 7); c.fill();
  const a0 = Math.PI * 0.75, sweep = Math.PI * 1.5;
  const at = (f) => a0 + sweep * f;
  const total = last.ticks;
  c.strokeStyle = '#3a2412';
  for (let k = 0; k <= 20; k++) {
    const a = at(k / 20), big = k % 5 === 0;
    c.lineWidth = big ? 1.4 : 0.7;
    c.beginPath(); c.moveTo(cx + Math.cos(a) * (big ? 38 : 41), cy + Math.sin(a) * (big ? 38 : 41)); c.lineTo(cx + Math.cos(a) * 45, cy + Math.sin(a) * 45); c.stroke();
  }
  c.fillStyle = '#3a2412';
  c.font = '7px "Palatino Linotype", Palatino, "TeX Gyre Pagella", Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (let k = 0; k <= 4; k++) { const a = at(k / 4); c.fillText(String(Math.round((total / 120) * (k / 4))), cx + Math.cos(a) * 31, cy + Math.sin(a) * 31); }
  c.fillStyle = '#7a1a08'; c.lineWidth = 3;
  c.strokeStyle = 'rgba(180,30,20,.55)';
  c.beginPath(); c.arc(cx, cy, 43, at(0.88), at(1)); c.stroke();
  recs.forEach((rec, k) => {
    const r = 24 - k * 4.2;
    c.lineWidth = 3;
    c.strokeStyle = 'rgba(58,36,18,.18)';
    c.beginPath(); c.arc(cx, cy, r, at(0), at(1)); c.stroke();
    const from = k < recs.length - 1 ? Math.max(0, last.armedAt[k]) : 0;
    const to = k < recs.length - 1 ? Math.min(t, rec.ticks) : t;
    if (to > from) {
      c.strokeStyle = TAKE[k].c; c.lineCap = 'round';
      c.beginPath(); c.arc(cx, cy, r, at(from / total), at(to / total)); c.stroke();
      c.lineCap = 'butt';
    }
  });
  c.font = 'italic 6.5px "Palatino Linotype", Palatino, "TeX Gyre Pagella", Georgia, serif'; c.fillStyle = '#5b3a1c';
  c.fillText('loop · sec', cx, cy + 30);
  const na = at(t / total);
  c.save();
  c.translate(cx, cy); c.rotate(na);
  c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 3; c.shadowOffsetX = 1.5; c.shadowOffsetY = 2.5;
  c.fillStyle = '#1d2a4a';
  c.beginPath(); c.moveTo(-10, -2.6); c.lineTo(44, -0.6); c.lineTo(44, 0.6); c.lineTo(-10, 2.6); c.closePath(); c.fill();
  c.beginPath(); c.arc(-10, 0, 4, 0, 7); c.fill();
  c.restore();
  gear(c, cx, cy, 6.5, 10, 0.3);
  const gl = c.createLinearGradient(cx - 40, cy - 50, cx + 20, cy + 10);
  gl.addColorStop(0, 'rgba(255,255,255,.45)'); gl.addColorStop(0.5, 'rgba(255,255,255,0)');
  c.fillStyle = gl; c.beginPath(); c.arc(cx, cy, 49, Math.PI * 0.9, Math.PI * 1.9); c.fill();
  c.restore();
}

function lamps(el) {
  el.innerHTML = TAKE.map((k, i) => `<span class="lamp${i === 3 ? ' current' : ''}" style="--c:${k.c}"><b>${i + 1}</b></span>`).join('');
}

function plankIcon(canvas) {
  const c = canvas.getContext('2d');
  c.scale(canvas.width / 100, canvas.width / 100);
  beam(c, 8, 15, 92, 15, TAKE[3], { h: 5 });
}

function gearSVG(teeth, rOut, holes) {
  const rIn = rOut * 0.84;
  let d = '';
  for (let k = 0; k < teeth; k++) {
    const p = (f, r) => { const a = ((k + f) / teeth) * Math.PI * 2; return `${(100 + Math.cos(a) * r).toFixed(1)},${(100 + Math.sin(a) * r).toFixed(1)}`; };
    d += `${k ? 'L' : 'M'}${p(0, rIn)} L${p(0.18, rOut)} L${p(0.5, rOut)} L${p(0.68, rIn)} `;
  }
  d += 'Z';
  let h = '';
  for (let k = 0; k < holes; k++) {
    const a = (k / holes) * Math.PI * 2;
    const x = 100 + Math.cos(a) * rOut * 0.48, y = 100 + Math.sin(a) * rOut * 0.48, r = rOut * 0.17;
    h += ` M${x + r},${y} a${r},${r} 0 1 0 ${-2 * r},0 a${r},${r} 0 1 0 ${2 * r},0`;
  }
  h += ` M${100 + rOut * 0.1},100 a${rOut * 0.1},${rOut * 0.1} 0 1 0 ${-rOut * 0.2},0 a${rOut * 0.1},${rOut * 0.1} 0 1 0 ${rOut * 0.2},0`;
  return d + h;
}
function corners() {
  const defs = `<defs><radialGradient id="gb" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#fff0c0"/><stop offset=".4" stop-color="#c9953f"/><stop offset="1" stop-color="#4a2e0c"/></radialGradient>
  <radialGradient id="gc" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#f7c591"/><stop offset=".45" stop-color="#a0522a"/><stop offset="1" stop-color="#2a1007"/></radialGradient></defs>`;
  const spec = { tl: [[0, 0, 24, 88, 6, 'gb', 10], [120, 118, 14, 48, 5, 'gc', -8]], tr: [[0, 0, 20, 82, 5, 'gc', 4], [-86, 108, 12, 44, 4, 'gb', 12]], bl: [[0, 0, 22, 86, 6, 'gc', 0], [112, -92, 12, 40, 4, 'gb', 7]], br: [[0, 0, 26, 90, 6, 'gb', 3], [-104, -70, 13, 42, 5, 'gc', 15]] };
  for (const [k, gears] of Object.entries(spec)) {
    const el = document.querySelector(`.gear-corner.${k}`);
    el.innerHTML = `<svg viewBox="0 0 200 200">${defs}${gears.map(([dx, dy, teeth, r, holes, fill, rot]) => `<path transform="translate(${dx} ${dy}) rotate(${rot} 100 100)" d="${gearSVG(teeth, r, holes)}" fill="url(#${fill})" fill-rule="evenodd" stroke="#2a1806" stroke-width="1.2"/>`).join('')}</svg>`;
  }
}

drawBoard(ctx, T);
gauge(document.getElementById('looper'), T);
gauge(document.getElementById('looper-phone'), T);
lamps(document.getElementById('takes'));
lamps(document.querySelector('.p-lamps'));
plankIcon(document.getElementById('plank-icon'));
corners();
const LEDGER = ['sits on plate A', 'taps the glass', 'slams the seesaw', 'rides it all (rolling)'];
document.getElementById('ledger').innerHTML = TAKE.map((k, i) => `<li style="--c:${k.c}"${i === 3 ? ' class="now"' : ''}><i></i><b>${['I', 'II', 'III', 'IV'][i]}</b> <em>${k.name}</em> ${LEDGER[i]}</li>`).join('');
document.body.dataset.ready = '1';
