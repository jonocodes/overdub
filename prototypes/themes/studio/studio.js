import { LEVELS } from '../../../src/levels.js';
import { runAll, partSegment, wallSegment, seesawArms, W, H, R, DT, JUMP, PART_TYPES } from '../../../src/sim.js';

const params = new URLSearchParams(location.search);
const phone = params.get('layout') === 'phone' || (params.get('layout') !== 'desktop' && matchMedia('(orientation: landscape) and (max-height: 480px)').matches);
document.body.classList.toggle('phone', phone);

const TRACK = ['#45c4f5', '#ff5b9e', '#bde34a', '#a98cff'];
const AMBER = '#ffb13b';
const GLASS = '#d6eef5';
const INK = 'rgba(236,226,204,';

const level = LEVELS.find((l) => l.id === 'quartet');
const recs = runAll(level, level.solution);
const live = recs[recs.length - 1];
const T = params.has('t') ? +params.get('t') : Math.round(live.ticks * 0.6);
const ghosts = recs.slice(0, -1);
const cur = ghosts.length;

document.getElementById('hint').textContent = level.hint;
const secs = (t) => `00:${(t * DT).toFixed(2).padStart(5, '0')}`;
document.getElementById('counter').textContent = secs(T);

const at = (rec, t) => {
  const i = Math.min(t, rec.ticks - 1) * 2;
  return [rec.frames[i], rec.frames[i + 1]];
};
const speedAt = (rec, t) => {
  if (t <= 0 || t >= rec.ticks) return 0;
  const [x0, y0] = at(rec, t - 1);
  const [x1, y1] = at(rec, t);
  const d = Math.hypot(x1 - x0, y1 - y0);
  return d > JUMP ? 0 : d / DT;
};
const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const rgba = (hex, a) => {
  const v = parseInt(hex.slice(1), 16);
  return `rgba(${v >> 16},${(v >> 8) & 255},${v & 255},${a})`;
};

// ---------- sizing ----------
const board = document.getElementById('board');
function layoutBoard() {
  let scale;
  if (phone) scale = (innerHeight - 12 - 12 - 6) / H;
  else scale = Math.min((innerHeight - 50 - 12 - 14 - 60 - 6) / H, (innerWidth - 266 - 14 * 3 - 24 - 6) / W);
  const cw = Math.round(W * scale);
  const ch = Math.round(H * scale);
  const dpr = devicePixelRatio || 1;
  board.style.width = `${cw}px`;
  board.style.height = `${ch}px`;
  board.width = Math.round(cw * dpr);
  board.height = Math.round(ch * dpr);
  return board.width / W;
}

// ---------- materials ----------
function panelTexture(k) {
  const c = document.createElement('canvas');
  c.width = Math.round(W * k);
  c.height = Math.round(H * k);
  const g = c.getContext('2d');
  g.scale(k, k);
  const base = g.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, '#1d1e20');
  base.addColorStop(1, '#121315');
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 2600; i++) {
    const y = hash(i) * H;
    const x = hash(i + 9000) * W - 60;
    const len = 30 + hash(i + 4000) * 220;
    g.strokeStyle = hash(i + 77) > 0.5 ? `rgba(255,255,255,${0.012 + hash(i + 3) * 0.02})` : `rgba(0,0,0,${0.03 + hash(i + 5) * 0.05})`;
    g.lineWidth = 0.6;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + len, y + (hash(i + 11) - 0.5) * 0.6);
    g.stroke();
  }
  const light = g.createRadialGradient(W * 0.48, -60, 20, W * 0.48, -60, 720);
  light.addColorStop(0, 'rgba(255,226,180,0.16)');
  light.addColorStop(0.5, 'rgba(255,210,160,0.04)');
  light.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = light;
  g.fillRect(0, 0, W, H);

  g.lineWidth = 1;
  for (let x = 20; x < W; x += 20) {
    for (let y = 20; y < H; y += 20) {
      const major = x % 100 === 0 && y % 100 === 0;
      g.fillStyle = major ? `${INK}0.16)` : `${INK}0.06)`;
      if (major) {
        g.fillRect(x - 3, y - 0.5, 6, 1);
        g.fillRect(x - 0.5, y - 3, 1, 6);
      } else g.fillRect(x - 0.5, y - 0.5, 1, 1);
    }
  }
  g.strokeStyle = `${INK}0.05)`;
  for (let x = 100; x < W; x += 100) {
    g.beginPath();
    g.moveTo(x + 0.5, 0);
    g.lineTo(x + 0.5, H);
    g.stroke();
  }
  for (let y = 100; y < H; y += 100) {
    g.beginPath();
    g.moveTo(0, y + 0.5);
    g.lineTo(W, y + 0.5);
    g.stroke();
  }
  g.font = '600 7px ui-monospace, Menlo, monospace';
  g.fillStyle = `${INK}0.22)`;
  g.letterSpacing = '1px';
  for (let x = 100; x < W; x += 100) g.fillText(String(x), x + 3, 9);
  for (let y = 100; y < H; y += 100) g.fillText(String(y), 3, y - 3);
  for (let x = 10; x < W; x += 10) g.fillRect(x, 0, 0.6, x % 50 === 0 ? 5 : 2.5);
  g.textAlign = 'right';
  g.fillStyle = `${INK}0.2)`;
  g.font = '600 7.5px ui-monospace, Menlo, monospace';
  g.letterSpacing = '2px';
  g.fillText('OVERDUB OD-4 · MARBLE TAPE MACHINE · SIDE A', W - 10, H - 8);
  g.textAlign = 'left';

  const vig = g.createRadialGradient(W / 2, H * 0.45, H * 0.35, W / 2, H * 0.5, W * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.55)');
  g.fillStyle = vig;
  g.fillRect(0, 0, W, H);
  return c;
}

function stroke(c, pts, width, style, cap = 'round') {
  c.lineCap = cap;
  c.lineJoin = 'round';
  c.lineWidth = width;
  c.strokeStyle = style;
  c.beginPath();
  c.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.stroke();
}

function shadowPass(c, fn, blur = 5, dx = 2, dy = 5, alpha = 0.6) {
  c.save();
  c.shadowColor = `rgba(0,0,0,${alpha})`;
  c.shadowBlur = blur * K;
  c.shadowOffsetX = dx * K;
  c.shadowOffsetY = dy * K;
  fn();
  c.restore();
}

/** Rubber-coated rail: dark gasket, satin body, a specular strip toward the overhead light. */
function rail(c, s, tint = null) {
  const L = Math.hypot(s.bx - s.ax, s.by - s.ay) || 1;
  let nx = -(s.by - s.ay) / L;
  let ny = (s.bx - s.ax) / L;
  if (ny > 0) {
    nx = -nx;
    ny = -ny;
  }
  const p = [s.ax, s.ay, s.bx, s.by];
  shadowPass(c, () => stroke(c, p, 11, '#0a0a0b'), 6, 2, 5, 0.75);
  stroke(c, p, 11, '#060607');
  stroke(c, p, 9, tint ? tint[0] : '#4a4b4f');
  const o = (d) => [s.ax + nx * d, s.ay + ny * d, s.bx + nx * d, s.by + ny * d];
  stroke(c, o(-1.6), 4.5, tint ? tint[1] : '#38393d');
  stroke(c, o(1.9), 2.2, tint ? tint[2] : '#7d7f85');
  stroke(c, o(2.6), 0.8, tint ? tint[3] : 'rgba(255,248,235,0.55)');
}

function standoff(c, x, y) {
  shadowPass(c, () => {
    c.fillStyle = '#111';
    c.beginPath();
    c.arc(x, y, 5.6, 0, Math.PI * 2);
    c.fill();
  }, 3, 1, 2, 0.7);
  const g = c.createRadialGradient(x - 1.8, y - 2, 0.5, x, y, 5.2);
  g.addColorStop(0, '#f3f0ea');
  g.addColorStop(0.45, '#a8a59e');
  g.addColorStop(1, '#3d3c39');
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, y, 4.8, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = 'rgba(0,0,0,0.6)';
  c.lineWidth = 0.8;
  c.stroke();
  c.fillStyle = '#2a2927';
  c.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    c.lineTo(x + Math.cos(a) * 2, y + Math.sin(a) * 2);
  }
  c.fill();
}

function label(c, text, x, y, color = `${INK}0.62)`, align = 'left', size = 8.5) {
  c.save();
  c.font = `700 ${size}px ui-monospace, Menlo, 'DejaVu Sans Mono', monospace`;
  c.letterSpacing = '1.6px';
  c.textAlign = align;
  c.fillStyle = 'rgba(0,0,0,0.7)';
  c.fillText(text, x, y + 1);
  c.fillStyle = color;
  c.fillText(text, x, y);
  c.restore();
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

// ---------- board pieces ----------
function drawPlate(c, p, down) {
  shadowPass(c, () => {
    c.fillStyle = '#0b0b0c';
    roundRect(c, p.x, p.y, p.w, p.h, 4);
    c.fill();
  }, 4, 0, 2, 0.8);
  const g = c.createLinearGradient(0, p.y, 0, p.y + p.h);
  g.addColorStop(0, down ? '#5a3a0c' : '#2a2620');
  g.addColorStop(1, down ? '#2c1c06' : '#17150f');
  c.fillStyle = g;
  roundRect(c, p.x + 1, p.y + 1, p.w - 2, p.h - 2, 4);
  c.fill();
  if (down) {
    c.save();
    c.shadowColor = AMBER;
    c.shadowBlur = 16 * K;
    c.fillStyle = rgba(AMBER, 0.9);
    roundRect(c, p.x + 4, p.y + p.h - 6, p.w - 8, 3, 1.5);
    c.fill();
    c.restore();
    const glow = c.createRadialGradient(p.x + p.w / 2, p.y + p.h, 2, p.x + p.w / 2, p.y + p.h, p.w * 0.8);
    glow.addColorStop(0, 'rgba(255,170,60,0.35)');
    glow.addColorStop(1, 'rgba(255,170,60,0)');
    c.fillStyle = glow;
    c.fillRect(p.x - 20, p.y - 30, p.w + 40, p.h + 40);
  }
  for (let x = p.x + 6; x < p.x + p.w - 4; x += 4) {
    c.fillStyle = down ? 'rgba(255,200,120,0.18)' : 'rgba(255,255,255,0.05)';
    c.fillRect(x, p.y + 4, 1, p.h - 12);
  }
  badge(c, p.id, p.x + 11, p.y + 11, AMBER, down);
}

function badge(c, text, x, y, col, lit) {
  c.save();
  c.fillStyle = lit ? col : '#1a1917';
  c.strokeStyle = lit ? 'rgba(255,240,210,0.9)' : rgba(col, 0.7);
  c.lineWidth = 1.2;
  if (lit) {
    c.shadowColor = col;
    c.shadowBlur = 10 * K;
  }
  c.beginPath();
  c.arc(x, y, 7, 0, Math.PI * 2);
  c.fill();
  c.shadowBlur = 0;
  c.stroke();
  c.fillStyle = lit ? '#2a1600' : col;
  c.font = '800 9px system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, x, y + 0.5);
  c.restore();
}

function drawGate(c, gt, open) {
  const [ax, ay, bx, by] = gt.wall;
  if (open) {
    c.save();
    c.setLineDash([2, 5]);
    stroke(c, [ax, ay, bx, by], 1.2, rgba(AMBER, 0.5));
    c.restore();
    for (const [x, y] of [[ax, ay], [bx, by]]) {
      c.save();
      c.shadowColor = AMBER;
      c.shadowBlur = 8 * K;
      c.fillStyle = AMBER;
      c.fillRect(x - 5, y - 1.5, 10, 3);
      c.restore();
    }
  } else {
    rail(c, wallSegment(gt.wall), ['#6b4a16', '#4d3510', '#d99a3a', 'rgba(255,230,180,0.8)']);
  }
  const lx = Math.max(ax, bx) + 10;
  const ly = (ay + by) / 2;
  led(c, lx + 3, ly - 3, open ? '#7dffa8' : '#ff5040', true);
  label(c, `GATE · ${gt.opensWhen.join('+')}`, lx + 11, ly, rgba(AMBER, 0.92));
  label(c, open ? 'OPEN' : 'SHUT', lx + 11, ly + 11, open ? 'rgba(160,255,190,0.75)' : 'rgba(255,120,100,0.8)', 'left', 7.5);
}

function led(c, x, y, col, on) {
  c.save();
  if (on) {
    c.shadowColor = col;
    c.shadowBlur = 8 * K;
  }
  c.fillStyle = on ? col : '#2a2a28';
  c.beginPath();
  c.arc(x, y, 2.6, 0, Math.PI * 2);
  c.fill();
  c.restore();
  c.fillStyle = 'rgba(255,255,255,0.7)';
  c.beginPath();
  c.arc(x - 0.8, y - 0.9, 0.8, 0, Math.PI * 2);
  c.fill();
}

function drawGlass(c, ta, i) {
  const [ax, ay, bx, by] = ta.wall;
  const broken = live.tallyBrokenAt[i] >= 0 && T >= live.tallyBrokenAt[i];
  const touches = live.tallyTouches[i].filter((k) => k <= T).length;
  const L = Math.hypot(bx - ax, by - ay);
  const ux = (bx - ax) / L;
  const uy = (by - ay) / L;
  if (!broken) {
    c.save();
    c.translate(ax, ay);
    c.rotate(Math.atan2(uy, ux));
    c.fillStyle = 'rgba(214,238,245,0.16)';
    c.strokeStyle = 'rgba(214,238,245,0.8)';
    c.lineWidth = 1;
    roundRect(c, 0, -5, L, 10, 2);
    c.fill();
    c.stroke();
    c.restore();
  } else {
    for (const [x, y, d] of [[ax, ay, 1], [bx, by, -1]]) {
      c.save();
      c.translate(x, y);
      c.rotate(Math.atan2(uy, ux));
      c.fillStyle = 'rgba(214,238,245,0.25)';
      c.strokeStyle = 'rgba(230,248,255,0.85)';
      c.lineWidth = 1;
      c.beginPath();
      if (d > 0) {
        c.moveTo(0, -5); c.lineTo(11, -5); c.lineTo(7, -1); c.lineTo(13, 5); c.lineTo(0, 5);
      } else {
        c.moveTo(0, -5); c.lineTo(-9, -5); c.lineTo(-13, 0); c.lineTo(-8, 5); c.lineTo(0, 5);
      }
      c.closePath();
      c.fill();
      c.stroke();
      c.restore();
    }
    for (let k = 0; k < 26; k++) {
      const f = 0.08 + 0.84 * hash(k + 40);
      const off = (hash(k + 90) - 0.2) * 26;
      const x = ax + ux * L * f - uy * off;
      const y = ay + uy * L * f + ux * off + 6;
      const s = 1.5 + hash(k + 7) * 3.5;
      const a = hash(k + 13) * 6.28;
      c.fillStyle = `rgba(214,238,245,${0.15 + hash(k + 21) * 0.35})`;
      c.strokeStyle = 'rgba(240,252,255,0.35)';
      c.lineWidth = 0.5;
      c.beginPath();
      c.moveTo(x + Math.cos(a) * s, y + Math.sin(a) * s);
      c.lineTo(x + Math.cos(a + 2.3) * s * 0.8, y + Math.sin(a + 2.3) * s * 0.8);
      c.lineTo(x + Math.cos(a + 4.1) * s * 0.6, y + Math.sin(a + 4.1) * s * 0.6);
      c.closePath();
      c.fill();
      c.stroke();
    }
    c.save();
    c.setLineDash([1, 6]);
    stroke(c, [ax, ay, bx, by], 1, 'rgba(214,238,245,0.3)');
    c.restore();
  }
  const lx = Math.min(ax, bx) + 8;
  const ly = Math.min(ay, by) - 10;
  label(c, `GLASS ${touches}/${ta.need}${broken ? ' · BROKEN' : ''}`, lx, ly, 'rgba(214,238,245,0.8)');
}

/** The level seesaw as a long crossfader on a knurled pivot knob, with a pan-pot scale behind it. */
function drawSeesaw(c, p, a, i) {
  const [left, right] = seesawArms(p);
  const a0 = (p.angle * Math.PI) / 180;
  c.save();
  c.translate(p.x, p.y);
  c.strokeStyle = `${INK}0.28)`;
  c.lineWidth = 1;
  for (let k = -5; k <= 5; k++) {
    const ang = a0 + (k / 5) * (25 * Math.PI) / 180 + Math.PI / 2;
    const r0 = k % 5 === 0 ? 18 : 20;
    c.beginPath();
    c.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0);
    c.lineTo(Math.cos(ang) * 25, Math.sin(ang) * 25);
    c.stroke();
  }
  c.restore();
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const seg = [p.x - ca * left, p.y - sa * left, p.x + ca * right, p.y + sa * right];
  shadowPass(c, () => stroke(c, seg, 10, '#0a0a0b'), 6, 3, 7, 0.7);
  stroke(c, seg, 10, '#121213');
  stroke(c, seg, 8, '#8e8c86');
  const nx = sa;
  const ny = -ca;
  const o = (d) => [seg[0] + nx * d, seg[1] + ny * d, seg[2] + nx * d, seg[3] + ny * d];
  stroke(c, o(2), 2.5, '#d9d6cf');
  stroke(c, o(-2.2), 2.4, '#5b5a56');
  stroke(c, o(0), 0.7, 'rgba(20,20,20,0.5)');
  for (const f of [0.15, 0.85]) {
    const x = seg[0] + (seg[2] - seg[0]) * f;
    const y = seg[1] + (seg[3] - seg[1]) * f;
    c.fillStyle = 'rgba(20,20,20,0.55)';
    c.beginPath();
    c.arc(x, y, 1.4, 0, Math.PI * 2);
    c.fill();
  }
  shadowPass(c, () => {
    c.fillStyle = '#111';
    c.beginPath();
    c.arc(p.x, p.y, 9.5, 0, Math.PI * 2);
    c.fill();
  }, 5, 2, 4, 0.8);
  const kg = c.createRadialGradient(p.x - 3, p.y - 4, 1, p.x, p.y, 10);
  kg.addColorStop(0, '#5a5955');
  kg.addColorStop(1, '#161615');
  c.fillStyle = kg;
  c.beginPath();
  c.arc(p.x, p.y, 9.5, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.12)';
  c.lineWidth = 0.6;
  for (let k = 0; k < 24; k++) {
    const ang = (k / 24) * Math.PI * 2;
    c.beginPath();
    c.moveTo(p.x + Math.cos(ang) * 7.8, p.y + Math.sin(ang) * 7.8);
    c.lineTo(p.x + Math.cos(ang) * 9.3, p.y + Math.sin(ang) * 9.3);
    c.stroke();
  }
  const ig = a - Math.PI / 2;
  stroke(c, [p.x + Math.cos(ig) * 2, p.y + Math.sin(ig) * 2, p.x + Math.cos(ig) * 7, p.y + Math.sin(ig) * 7], 1.8, AMBER);
}

/** A placed part as a fader cap in its track colour: slotted dark rail, lit cap, white index line. */
function drawFader(c, p, col, take) {
  const s = partSegment(p);
  const seg = [s.ax, s.ay, s.bx, s.by];
  const L = Math.hypot(s.bx - s.ax, s.by - s.ay);
  const ang = Math.atan2(s.by - s.ay, s.bx - s.ax);
  shadowPass(c, () => stroke(c, seg, 10, '#000'), 7, 2, 6, 0.8);
  c.save();
  c.translate((s.ax + s.bx) / 2, (s.ay + s.by) / 2);
  c.rotate(ang);
  c.save();
  c.shadowColor = col;
  c.shadowBlur = 10 * K;
  c.fillStyle = '#0a0a0b';
  roundRect(c, -L / 2 - 1, -5.5, L + 2, 11, 4);
  c.fill();
  c.restore();
  const up = Math.cos(ang) >= 0 ? -1 : 1;
  const g = c.createLinearGradient(0, -4.5 * up, 0, 4.5 * up);
  g.addColorStop(0, mix(col, '#ffffff', 0.55));
  g.addColorStop(0.35, col);
  g.addColorStop(1, mix(col, '#000000', 0.55));
  c.fillStyle = g;
  roundRect(c, -L / 2, -4.5, L, 9, 3.5);
  c.fill();
  c.fillStyle = 'rgba(0,0,0,0.22)';
  for (let x = -L / 2 + 8; x < L / 2 - 6; x += 3) {
    if (Math.abs(x) < 8) continue;
    c.fillRect(x, -2.5, 0.8, 5);
  }
  c.fillStyle = 'rgba(255,255,255,0.95)';
  c.fillRect(-1, -4.5, 2, 9);
  c.restore();
  const mx = (s.ax + s.bx) / 2;
  const my = (s.ay + s.by) / 2;
  const ox = Math.sin(ang) * 13 * (Math.cos(ang) >= 0 ? 1 : -1);
  const oy = -Math.cos(ang) * 13 * (Math.cos(ang) >= 0 ? 1 : -1);
  label(c, `T${take + 1}`, mx + ox + 10, my + oy + 3, rgba(col, 0.9), 'left', 7.5);
}

function mix(a, b, f) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (sh) => Math.round(((pa >> sh) & 255) * (1 - f) + ((pb >> sh) & 255) * f);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

function drawGoal(c, g, reached) {
  c.save();
  const glow = c.createLinearGradient(0, g.y, 0, g.y + g.h);
  glow.addColorStop(0, 'rgba(255,236,200,0.28)');
  glow.addColorStop(1, 'rgba(255,190,90,0.06)');
  c.fillStyle = '#0c0b09';
  roundRect(c, g.x, g.y, g.w, g.h, 3);
  c.fill();
  c.fillStyle = glow;
  c.fill();
  for (let k = 0; k < 7; k++) {
    const y = g.y + g.h - 7 - k * 6;
    const on = k < (reached ? 7 : 3);
    const col = k >= 6 ? '#ff5a3c' : k >= 4 ? AMBER : '#fff0cf';
    c.fillStyle = on ? col : 'rgba(255,240,210,0.08)';
    if (on) {
      c.shadowColor = col;
      c.shadowBlur = 6 * K;
    }
    roundRect(c, g.x + 7, y, g.w - 14, 3, 1);
    c.fill();
    c.shadowBlur = 0;
  }
  c.strokeStyle = 'rgba(255,232,190,0.55)';
  c.lineWidth = 1;
  c.setLineDash([3, 3]);
  c.strokeRect(g.x + 0.5, g.y + 0.5, g.w - 1, g.h - 1);
  c.restore();
  label(c, 'GOAL', g.x + g.w / 2, g.y - 12, 'rgba(255,236,200,0.95)', 'center', 9);
  label(c, 'MASTER OUT', g.x + g.w / 2, g.y - 24, 'rgba(255,200,120,0.55)', 'center', 7);
}

function drawSpout(c, s) {
  const g = c.createRadialGradient(s.x - 3, s.y - 3, 1, s.x, s.y, 11);
  g.addColorStop(0, '#f4f1ea');
  g.addColorStop(0.5, '#9a978f');
  g.addColorStop(1, '#2c2b29');
  shadowPass(c, () => {
    c.fillStyle = g;
    c.beginPath();
    c.arc(s.x, s.y, 10.5, 0, Math.PI * 2);
    c.fill();
  }, 4, 1, 3, 0.8);
  c.fillStyle = '#050505';
  c.beginPath();
  c.arc(s.x, s.y, 6.5, 0, Math.PI * 2);
  c.fill();
  for (let k = 0; k < 3; k++) {
    const a = -Math.PI / 2 + (k * Math.PI * 2) / 3;
    c.fillStyle = '#6a6862';
    c.beginPath();
    c.arc(s.x + Math.cos(a) * 3.6, s.y + Math.sin(a) * 3.6, 1.1, 0, Math.PI * 2);
    c.fill();
  }
  label(c, 'INPUT', s.x + 20, s.y - 14, rgba(AMBER, 0.85));
  label(c, 'XLR · TAKE IN', s.x + 20, s.y - 4, `${INK}0.35)`, 'left', 7);
}

function drawStar(c, st) {
  const got = live.starAt >= 0 && T >= live.starAt;
  const r = 11;
  c.save();
  c.translate(st.x, st.y);
  c.strokeStyle = 'rgba(255,214,110,0.35)';
  c.lineWidth = 1;
  c.beginPath();
  c.arc(0, 0, 16, 0, Math.PI * 2);
  c.stroke();
  c.setLineDash([1, 3]);
  c.beginPath();
  c.arc(0, 0, 19.5, 0, Math.PI * 2);
  c.stroke();
  c.setLineDash([]);
  if (!got) {
    c.shadowColor = '#ffcf5a';
    c.shadowBlur = 16 * K;
    const g = c.createLinearGradient(-r, -r, r, r);
    g.addColorStop(0, '#fff3c0');
    g.addColorStop(0.45, '#ffcf5a');
    g.addColorStop(1, '#b07610');
    c.fillStyle = g;
    starPath(c, r);
    c.fill();
    c.shadowBlur = 0;
    c.strokeStyle = '#5a3a05';
    c.lineWidth = 0.8;
    c.stroke();
  }
  c.restore();
}

function starPath(c, r) {
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  c.closePath();
}

// ---------- trails as waveforms ----------
/** A trail drawn as an audio waveform riding the path: its envelope swells with the marble's speed. */
function waveform(c, rec, upto, col, seed, strong) {
  const n = Math.min(upto, rec.ticks - 1);
  let run = [];
  const runs = [run];
  let env = 0;
  for (let t = 0; t <= n; t++) {
    const [x, y] = at(rec, t);
    if (run.length) {
      const [px, py] = run[run.length - 1];
      if (Math.hypot(x - px, y - py) > JUMP) runs.push((run = []));
      else if (Math.hypot(x - px, y - py) < 1.6 && t < n) continue;
    }
    env += (Math.min(8, 0.8 + speedAt(rec, t) / 95) - env) * 0.35;
    run.push([x, y, env, t]);
  }
  for (const pts of runs) {
    if (pts.length < 3) continue;
    const top = [];
    const bot = [];
    const bars = [];
    for (let i = 0; i < pts.length; i++) {
      const [x, y, e, t] = pts[i];
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = -(b[1] - a[1]) / d;
      const ny = (b[0] - a[0]) / d;
      const amp = e * (0.3 + 0.7 * Math.abs(Math.sin(t * 0.73 + seed) * (0.5 + hash(t + seed * 100))));
      top.push(x + nx * amp, y + ny * amp);
      bot.push(x - nx * amp, y - ny * amp);
      bars.push([x + nx * amp, y + ny * amp, x - nx * amp, y - ny * amp, t / Math.max(1, n)]);
    }
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.beginPath();
    c.moveTo(top[0], top[1]);
    for (let i = 2; i < top.length; i += 2) c.lineTo(top[i], top[i + 1]);
    for (let i = bot.length - 2; i >= 0; i -= 2) c.lineTo(bot[i], bot[i + 1]);
    c.closePath();
    c.fillStyle = rgba(col, strong ? 0.16 : 0.1);
    c.fill();
    c.lineWidth = 0.9;
    for (const [x0, y0, x1, y1, age] of bars) {
      c.strokeStyle = rgba(col, (strong ? 0.18 : 0.1) + age * (strong ? 0.4 : 0.3));
      c.beginPath();
      c.moveTo(x0, y0);
      c.lineTo(x1, y1);
      c.stroke();
    }
    stroke(c, top, 0.7, rgba(col, strong ? 0.55 : 0.35));
    stroke(c, bot, 0.7, rgba(col, strong ? 0.55 : 0.35));
    c.restore();
    stroke(c, pts.flatMap((p) => [p[0], p[1]]), strong ? 1.5 : 1.1, rgba(col, strong ? 1 : 0.85));
  }
}

// ---------- marbles ----------
function ghostMarble(c, x, y, col, n) {
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.7)';
  c.shadowBlur = 6 * K;
  c.shadowOffsetX = 2 * K;
  c.shadowOffsetY = 5 * K;
  c.fillStyle = '#000';
  c.beginPath();
  c.arc(x, y, R - 0.5, 0, Math.PI * 2);
  c.fill();
  c.restore();
  c.save();
  c.shadowColor = col;
  c.shadowBlur = 18 * K;
  const g = c.createRadialGradient(x - 3.5, y - 4, 1, x, y, R);
  g.addColorStop(0, mix(col, '#ffffff', 0.75));
  g.addColorStop(0.35, col);
  g.addColorStop(1, mix(col, '#000000', 0.6));
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, y, R, 0, Math.PI * 2);
  c.fill();
  c.restore();
  c.strokeStyle = 'rgba(255,255,255,0.55)';
  c.lineWidth = 0.8;
  c.beginPath();
  c.arc(x, y, R - 0.4, 0, Math.PI * 2);
  c.stroke();
  c.fillStyle = 'rgba(10,10,12,0.75)';
  c.font = '800 9px system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(String(n), x + 0.5, y + 1);
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
}

function liveMarble(c, x, y) {
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.8)';
  c.shadowBlur = 7 * K;
  c.shadowOffsetX = 2 * K;
  c.shadowOffsetY = 6 * K;
  c.fillStyle = '#000';
  c.beginPath();
  c.arc(x, y, R, 0, Math.PI * 2);
  c.fill();
  c.restore();
  c.save();
  c.shadowColor = '#ff3b30';
  c.shadowBlur = 14 * K;
  c.strokeStyle = 'rgba(255,70,55,0.95)';
  c.lineWidth = 1.6;
  c.beginPath();
  c.arc(x, y, R + 3.2, 0, Math.PI * 2);
  c.stroke();
  c.restore();
  const g = c.createRadialGradient(x - 3.5, y - 4.5, 0.5, x, y, R);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.25, '#e7e6e2');
  g.addColorStop(0.55, '#7f7e7a');
  g.addColorStop(0.8, '#2d2c2a');
  g.addColorStop(1, '#9b9993');
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, y, R, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = 'rgba(255,200,170,0.35)';
  c.beginPath();
  c.ellipse(x + 2, y + 5, 5, 2, 0, 0, Math.PI * 2);
  c.fill();
  const rx = x + R + 7;
  const ry = y - R - 6;
  c.fillStyle = 'rgba(12,6,5,0.85)';
  roundRect(c, rx - 3, ry - 8, 30, 12, 3);
  c.fill();
  led(c, rx + 3, ry - 2, '#ff3b30', true);
  label(c, 'REC', rx + 8, ry + 1, '#ff8a7a', 'left', 7.5);
}

// ---------- scene ----------
let K = 1;
function drawBoard() {
  K = layoutBoard();
  const c = board.getContext('2d');
  c.setTransform(K, 0, 0, K, 0, 0);
  c.drawImage(panelTexture(K), 0, 0, W, H);

  const down = live.platesDown[T] || '';
  const gateMask = live.gateOpen[T] || 0;

  drawGoal(c, level.goal, live.success && T >= live.successTick);
  for (const p of level.plates || []) drawPlate(c, p, down.includes(p.id));
  if (level.star) drawStar(c, level.star);

  for (const w of level.scaffold || []) {
    c.save();
    c.setLineDash([6, 5]);
    stroke(c, w, 5, rgba(TRACK[0], 0.35));
    c.restore();
    label(c, 'TAKE 1 ONLY', w[0] + 6, w[1] - 8, rgba(TRACK[0], 0.7));
  }
  for (const w of level.walls) rail(c, wallSegment(w));
  const ends = [];
  for (const w of level.walls) {
    for (const [x, y] of [[w[0], w[1]], [w[2], w[3]]]) {
      if (x <= 1 || y <= 1 || x >= W - 1 || y >= H - 1) continue;
      if (!ends.some(([ex, ey]) => Math.hypot(ex - x, ey - y) < 6)) ends.push([x, y]);
    }
  }
  for (const [x, y] of ends) standoff(c, x, y);
  (level.gates || []).forEach((gt, i) => drawGate(c, gt, gateMask & (1 << i)));
  (level.tallies || []).forEach((ta, i) => drawGlass(c, ta, i));
  (level.seesaws || []).forEach((p, i) => {
    const s = live.seesaws.find((q) => q.id === `L${i}`);
    drawSeesaw(c, p, s ? s.angles[Math.min(T, s.angles.length - 1)] : (p.angle * Math.PI) / 180, i);
  });
  drawSpout(c, level.spout);
  level.solution.forEach((parts, k) => parts.forEach((p) => drawFader(c, p, TRACK[k], k)));

  ghosts.forEach((rec, i) => waveform(c, rec, T, TRACK[i], i * 3.1 + 1, false));
  waveform(c, live, T, TRACK[cur], 9.7, true);
  ghosts.forEach((rec, i) => {
    const [x, y] = at(rec, T);
    ghostMarble(c, x, y, TRACK[i], i + 1);
  });
  const [lx, ly] = at(live, T);
  liveMarble(c, lx, ly);
}

// ---------- deck: reels + channel strips ----------
function drawReels() {
  const cv = document.getElementById('reels');
  const dpr = devicePixelRatio || 1;
  const w = cv.clientWidth;
  const h = cv.clientHeight;
  cv.width = w * dpr;
  cv.height = h * dpr;
  const c = cv.getContext('2d');
  c.scale(dpr, dpr);
  const f = T / live.ticks;
  const r = Math.min(h / 2 - 3, (w - (phone ? 20 : 46)) / 4);
  const cx1 = phone ? r + 2 : r + 6;
  const cx2 = w - (phone ? r + 2 : r + 6);
  const cy = h / 2;
  c.strokeStyle = 'rgba(70,45,25,0.95)';
  c.lineWidth = 2;
  const hx = (cx1 + cx2) / 2;
  const hy = cy + r * 0.78;
  c.beginPath();
  c.moveTo(cx1 - r * 0.2, cy + r * 0.92);
  c.lineTo(hx - 10, hy + 2);
  c.lineTo(hx + 10, hy + 2);
  c.lineTo(cx2 + r * 0.2, cy + r * 0.92);
  c.stroke();
  // head block
  const hg = c.createLinearGradient(0, hy - 8, 0, hy + 6);
  hg.addColorStop(0, '#d8d4cb');
  hg.addColorStop(1, '#5d5b56');
  c.fillStyle = hg;
  c.beginPath();
  c.roundRect(hx - 11, hy - 7, 22, 9, [5, 5, 1, 1]);
  c.fill();
  c.fillStyle = '#ff3b30';
  c.shadowColor = '#ff3b30';
  c.shadowBlur = 8;
  c.beginPath();
  c.arc(hx, hy - 14, 2.6, 0, Math.PI * 2);
  c.fill();
  c.shadowBlur = 0;
  if (!phone) {
    c.font = '700 8px ui-monospace, Menlo, monospace';
    c.textAlign = 'center';
    c.fillStyle = 'rgba(255,120,100,0.85)';
    c.fillText('REC', hx, hy - 20);
    c.fillStyle = 'rgba(255,200,120,0.9)';
    c.font = '700 10px ui-monospace, Menlo, monospace';
    c.fillText(secs(T).slice(3), hx, cy - r * 0.55);
    c.fillStyle = 'rgba(233,226,211,0.35)';
    c.font = '600 7px ui-monospace, Menlo, monospace';
    c.fillText('LOOP', hx, cy - r * 0.55 - 12);
  }
  reel(c, cx1, cy, r, f, true);
  reel(c, cx2, cy, r, f, false);
}

/** The looper as a reel: one tape band per take wound on the hub, a playhead sweeping over the pack. */
function reel(c, x, y, r, f, looper) {
  const n = level.takes;
  const hub = r * 0.3;
  const pack = r * 0.9;
  const rad = (i) => hub + 3 + ((pack - hub - 3) * (i + 0.5)) / n;
  const bw = ((pack - hub - 3) / n) * 0.82;
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.7)';
  c.shadowBlur = 8;
  c.shadowOffsetY = 3;
  c.fillStyle = '#0d0d0c';
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
  c.restore();
  const a0 = -Math.PI / 2;
  for (let i = 0; i < n; i++) {
    const col = TRACK[i];
    c.lineWidth = bw;
    c.strokeStyle = looper ? rgba(col, i < cur ? 0.22 : 0.1) : 'rgba(60,40,24,0.85)';
    c.beginPath();
    c.arc(x, y, rad(i), 0, Math.PI * 2);
    c.stroke();
    if (!looper) continue;
    let from = 0;
    if (i < cur) from = Math.max(0, live.armedAt[i]);
    const to = T;
    c.save();
    c.shadowColor = i === cur ? '#ff3b30' : col;
    c.shadowBlur = 8;
    c.strokeStyle = i === cur ? '#ff4d3f' : col;
    c.lineCap = 'butt';
    c.beginPath();
    c.arc(x, y, rad(i), a0 + (from / live.ticks) * Math.PI * 2, a0 + (to / live.ticks) * Math.PI * 2);
    c.stroke();
    c.restore();
  }
  if (!looper) {
    c.strokeStyle = 'rgba(120,85,50,0.35)';
    c.lineWidth = 0.5;
    for (let k = hub + 4; k < pack; k += 1.6) {
      c.beginPath();
      c.arc(x, y, k, 0, Math.PI * 2);
      c.stroke();
    }
  }
  // aluminium flange with three windows, rotated by the tape position
  const rot = f * Math.PI * 6 + (looper ? 0 : 1);
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  const fg = c.createLinearGradient(-r, -r, r, r);
  fg.addColorStop(0, 'rgba(235,232,225,0.55)');
  fg.addColorStop(0.5, 'rgba(150,148,142,0.35)');
  fg.addColorStop(1, 'rgba(230,228,222,0.5)');
  c.fillStyle = fg;
  c.beginPath();
  c.arc(0, 0, r, 0, Math.PI * 2);
  for (let k = 0; k < 3; k++) {
    const s = (k * Math.PI * 2) / 3;
    const ri = hub + 2;
    const ro = r - 4;
    c.moveTo(Math.cos(s + 0.18) * ri, Math.sin(s + 0.18) * ri);
    c.arc(0, 0, ri, s + 0.18, s + Math.PI * 2 / 3 - 0.18);
    c.arc(0, 0, ro, s + Math.PI * 2 / 3 - 0.12, s + 0.12, true);
    c.closePath();
  }
  c.fill('evenodd');
  c.strokeStyle = 'rgba(255,255,255,0.5)';
  c.lineWidth = 0.8;
  c.beginPath();
  c.arc(0, 0, r - 0.5, 0, Math.PI * 2);
  c.stroke();
  const hg = c.createRadialGradient(-2, -2, 1, 0, 0, hub);
  hg.addColorStop(0, '#f0ede6');
  hg.addColorStop(1, '#5a5853');
  c.fillStyle = hg;
  c.beginPath();
  c.arc(0, 0, hub, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#151514';
  for (let k = 0; k < 3; k++) {
    const s = (k * Math.PI * 2) / 3;
    c.fillRect(Math.cos(s) * hub * 0.55 - 1.5, Math.sin(s) * hub * 0.55 - 1.5, 3, 3);
  }
  c.beginPath();
  c.arc(0, 0, hub * 0.28, 0, Math.PI * 2);
  c.fill();
  c.restore();
  if (looper) {
    const a = a0 + f * Math.PI * 2;
    c.save();
    c.strokeStyle = '#fff4dc';
    c.shadowColor = AMBER;
    c.shadowBlur = 6;
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(x + Math.cos(a) * hub, y + Math.sin(a) * hub);
    c.lineTo(x + Math.cos(a) * (r + 2), y + Math.sin(a) * (r + 2));
    c.stroke();
    c.restore();
  }
}

function drawStrips() {
  const box = document.getElementById('strips');
  box.innerHTML = '';
  for (let i = 0; i < level.takes; i++) {
    const rec = i < cur ? ghosts[i] : live;
    const lvl = Math.min(1, speedAt(rec, Math.min(T, rec.ticks - 1)) / 700 + (i < cur && T < rec.ticks ? 0.12 : 0));
    const peak = Math.min(1, Math.max(...Array.from({ length: 60 }, (_, k) => speedAt(rec, Math.max(0, Math.min(rec.ticks - 1, T - k))))) / 700 + 0.05);
    const strip = document.createElement('div');
    strip.className = 'strip';
    const cv = document.createElement('canvas');
    strip.append(cv);
    const btn = document.createElement('button');
    btn.className = `arm ${i < cur ? 'done' : i === cur ? 'armed' : ''}`;
    btn.style.setProperty('--c', TRACK[i]);
    btn.textContent = String(i + 1);
    strip.append(btn);
    box.append(strip);
    requestAnimationFrame(() => meter(cv, TRACK[i], i === cur ? Math.max(lvl, 0.35) : lvl, peak));
  }
}

function meter(cv, col, lvl, peak) {
  const dpr = devicePixelRatio || 1;
  const w = cv.clientWidth;
  const h = cv.clientHeight;
  cv.width = w * dpr;
  cv.height = h * dpr;
  const c = cv.getContext('2d');
  c.scale(dpr, dpr);
  c.fillStyle = '#080807';
  c.beginPath();
  c.roundRect(0, 0, w, h, 3);
  c.fill();
  const segs = phone ? 6 : 10;
  const gap = 1.5;
  const sh = (h - 4 - gap * (segs - 1)) / segs;
  const pk = Math.min(segs - 1, Math.floor(peak * segs));
  for (let k = 0; k < segs; k++) {
    const y = h - 2 - (k + 1) * sh - k * gap;
    const on = k < Math.round(lvl * segs);
    const c2 = k >= segs - 1 ? '#ff3b30' : k >= segs - 3 ? AMBER : col;
    c.fillStyle = on || k === pk ? c2 : rgba(c2 === col ? col : c2, 0.1);
    if (on || k === pk) {
      c.shadowColor = c2;
      c.shadowBlur = 5;
    }
    c.fillRect(3, y, w - 6, sh);
    c.shadowBlur = 0;
  }
}

/** Master VU: a backlit analog meter reading the live take's level, with a peak lamp. */
function drawVU() {
  const cv = document.getElementById('vu');
  if (!cv || !cv.clientWidth || !cv.clientHeight) return;
  const dpr = devicePixelRatio || 1;
  const w = cv.clientWidth;
  const h = cv.clientHeight;
  cv.width = w * dpr;
  cv.height = h * dpr;
  const c = cv.getContext('2d');
  c.scale(dpr, dpr);
  const face = c.createRadialGradient(w / 2, h * 0.95, 10, w / 2, h * 0.7, w * 0.75);
  face.addColorStop(0, '#ffe2a6');
  face.addColorStop(0.55, '#f3b659');
  face.addColorStop(1, '#8a4f12');
  c.fillStyle = face;
  c.beginPath();
  c.roundRect(0, 0, w, h, 5);
  c.fill();
  const cx = w / 2;
  const cy = h + h * 0.55;
  const R0 = h * 1.18;
  const a0 = -Math.PI / 2 - 0.5;
  const a1 = -Math.PI / 2 + 0.5;
  const ang = (v) => a0 + (a1 - a0) * v;
  c.lineCap = 'butt';
  c.strokeStyle = '#2a1a08';
  c.lineWidth = 1.4;
  c.beginPath();
  c.arc(cx, cy, R0, a0, ang(0.72));
  c.stroke();
  c.strokeStyle = '#c0221a';
  c.lineWidth = 4;
  c.beginPath();
  c.arc(cx, cy, R0 + 1.5, ang(0.72), a1);
  c.stroke();
  const marks = ['20', '10', '7', '5', '3', '2', '1', '0', '1', '2', '3'];
  c.font = '700 8.5px ui-monospace, Menlo, monospace';
  c.textAlign = 'center';
  marks.forEach((m, i) => {
    const v = i / (marks.length - 1);
    const a = ang(v);
    const red = v > 0.72;
    c.strokeStyle = red ? '#b01a12' : '#2a1a08';
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(cx + Math.cos(a) * R0, cy + Math.sin(a) * R0);
    c.lineTo(cx + Math.cos(a) * (R0 + 7), cy + Math.sin(a) * (R0 + 7));
    c.stroke();
    c.fillStyle = red ? '#b01a12' : '#2a1a08';
    c.fillText((red ? '+' : i < 7 ? '-' : '') + m, cx + Math.cos(a) * (R0 + 15), cy + Math.sin(a) * (R0 + 15) + 3);
  });
  c.fillStyle = 'rgba(42,26,8,0.85)';
  c.font = '800 15px system-ui, sans-serif';
  c.fillText('VU', cx, h * 0.62);
  c.font = '700 7.5px ui-monospace, Menlo, monospace';
  c.fillStyle = 'rgba(42,26,8,0.6)';
  c.fillText('MASTER · TAKE 4', cx, h * 0.62 + 13);
  const v = Math.min(0.95, 0.18 + speedAt(live, T) / 900 + 0.2);
  const a = ang(v);
  c.save();
  c.shadowColor = 'rgba(60,30,0,0.5)';
  c.shadowBlur = 4;
  c.shadowOffsetX = 2;
  c.shadowOffsetY = 2;
  c.strokeStyle = '#1a1008';
  c.lineWidth = 1.5;
  c.beginPath();
  c.moveTo(cx + Math.cos(a) * (h * 0.5), cy + Math.sin(a) * (h * 0.5));
  c.lineTo(cx + Math.cos(a) * (R0 + 9), cy + Math.sin(a) * (R0 + 9));
  c.stroke();
  c.restore();
  const hub = c.createLinearGradient(0, h - 14, 0, h);
  hub.addColorStop(0, '#2a2624');
  hub.addColorStop(1, '#0d0c0b');
  c.fillStyle = hub;
  c.beginPath();
  c.ellipse(cx, h + 2, w * 0.22, 14, 0, Math.PI, 0);
  c.fill();
  led(c, w - 16, 14, '#ff3b30', v > 0.72);
  c.font = '700 7px ui-monospace, Menlo, monospace';
  c.fillStyle = 'rgba(42,26,8,0.6)';
  c.textAlign = 'right';
  c.fillText('PEAK', w - 22, 17);
  const glass = c.createLinearGradient(0, 0, 0, h);
  glass.addColorStop(0, 'rgba(255,255,255,0.28)');
  glass.addColorStop(0.35, 'rgba(255,255,255,0.04)');
  glass.addColorStop(1, 'rgba(0,0,0,0.25)');
  c.fillStyle = glass;
  c.beginPath();
  c.roundRect(0, 0, w, h, 5);
  c.fill();
  c.strokeStyle = 'rgba(0,0,0,0.8)';
  c.lineWidth = 2;
  c.stroke();
}

function render() {
  drawVU();
  drawBoard();
  drawReels();
  drawStrips();
}
render();
addEventListener('resize', render);
window.__studioReady = true;
