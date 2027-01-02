// The default theme, "Space": a lit blueprint in deep blue. Its hooks are the fallback for every other theme,
// so they read colours from the active theme rather than from this file.
import { PART_TYPES, R, PLANK_H, WALL_H, JUMP, PORTAL_R, partSegment, seesawArms, jumped } from '../sim.js';
import { calm } from '../fx.js';
import { bendFor, strokeBent, tintUnder, tintOver } from '../ring.js';
import { drawBackdrop, drawWalls, drawAtmosphere } from '../atmosphere.js';
import { theme } from './index.js';
import sound from './space-sound.js';

const colors = {
  page: '#0d1020',
  takes: ['#5ec4fd', '#fd77ca', '#f8c84a', '#82ffa3'],
  live: '#ffffff',
  liveLight: '#c4d0ff',
  lastRun: '#aab3e0',
  flash: '#ffffff',
  shadow: 'rgba(0,0,0,0.38)',
  shine: '#ffffff',
  grain: '#000',
  invalid: '#ff4466',
  select: '#4fd1ff',
  pin: '#0a0d1c',
  badge: '#0a0d1c',
  thumbBg: '#0a0d1c',

  backdrop: ['#13204a', '#070b1c'],
  backdropGlow: ['rgba(60,100,220,0.2)', 'rgba(50,80,200,0.08)', 'rgba(40,60,180,0)'],
  gridMinor: '#5a7fd414',
  gridMajor: '#6a8fe42c',
  gridCross: '#8fb0ff40',
  vignette: '#02030a',
  wall: ['#d3daf8', '#9ca6d8', '#565f90'],
  wallShine: 'rgba(255,255,255,0.75)',
  wallRim: '#262c55',
  wallShadow: '#000008',
  mote: '#dfe6ff',
  labelHalo: '#04050dcc',

  goal: '#7dff9a',
  goalSparks: '#c8ffd4',
  plate: '#ffd166',
  gate: '#ff9f43',
  delayTrack: '#2a1608',
  delayPulse: '#fff3c4',
  delayHead: '#fffbe8',
  glass: '#9be8ff',
  glassShine: '#ffffff',
  fan: '#8ff0ff',
  belt: '#9aa5d6',
  beltTrack: '#15182c',
  boardSeesaw: '#c9cfee',
  seesawStand: ['#8e97c4', '#4b5280'],
  seesawBase: '#3a4068',
  pivot: '#d8ddf5',
  pivotHole: '#2a2f50',
  portals: ['#b48cff', '#5ef2c8'],
  portalCore: ['#05060f', '#0b0a1f'],
  portalSpark: '#d9c8ff',
  star: '#ffd166',
  starShine: '#fff8e0',
  mutePad: '#04050d',
  noBuild: '#ff4466',
  noBuildLabel: '#ff7a95',
  spout: '#c9cfee',
  spoutThumb: '#ffffff',
  scaffoldDash: '#ffffff',

  trampolineLegs: '#6b7299',
  trampolineBase: '#555c8a',
  bumperShine: '#e8ecff',
  bounce: '#ff9fe0',

  marbleShadow: 'rgba(0,0,0,0.3)',
  marbleCore: '#ffffff',
  marbleRim: '#b8c4ff',
  marbleSwirl: ['#7f8fe0aa', '#ff9fe088'],
  marbleGlint: '#ffffffaa',
  comet: '#becdff',
  looper: '#ffffff',
  encoreBar: '#000',
  encoreText: '#ffffff',
};

/** `rgba()` for a `#rrggbb` colour at alpha a. */
export const rgba = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;

export function line(c, ax, ay, bx, by, width, color) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(ax, ay);
  c.lineTo(bx, by);
  c.stroke();
}

export function beam(c, ax, ay, bx, by, width, color, { shadow = true, grain = false, shine = 0.35, bend = null } = {}) {
  const C = theme.colors;
  const seg = { ax, ay, bx, by };
  const stroke = (f0, f1, ox, oy, w, col) =>
    bend ? strokeBent(c, seg, bend, { f0, f1, ox, oy, width: w, color: col }) : line(c, ax + (bx - ax) * f0 + ox, ay + (by - ay) * f0 + oy, ax + (bx - ax) * f1 + ox, ay + (by - ay) * f1 + oy, w, col);
  if (shadow) stroke(0, 1, 3, 5, width, C.shadow);
  stroke(0, 1, 0, 0, width, color);
  const L = Math.hypot(bx - ax, by - ay) || 1;
  let nx = -(by - ay) / L;
  let ny = (bx - ax) / L;
  if (ny > 0) {
    nx = -nx;
    ny = -ny;
  }
  const o = width * 0.22;
  if (grain) {
    c.save();
    c.globalAlpha = 0.28;
    for (const [k, a, b] of [[0.18, 0.08, 0.6], [-0.2, 0.35, 0.95], [0.02, 0.55, 0.85]]) stroke(a, b, -nx * width * k, -ny * width * k, 1, C.grain);
    c.restore();
  }
  if (shine) stroke(0, 1, nx * o, ny * o, Math.max(1, width * 0.28), rgba(C.shine, shine));
}

/** Only the board itself rings; thumbnails and icons hold still. */
const ringing = (c) => c.canvas?.id === 'board';

/** Draws a part a marble can strike through `body(bend)`, shivering and glowing while a strike rings on it. */
export function strung(c, key, seg, width, body) {
  if (!ringing(c)) return body(null);
  const bend = bendFor(key);
  tintUnder(c, seg, width, key, bend);
  body(bend);
  tintOver(c, seg, width, key, bend);
}

function drawSeesaw(c, p, a, color, { glow = false } = {}) {
  const C = theme.colors;
  const [left, right] = seesawArms(p);
  const cs = Math.cos(a);
  const sn = Math.sin(a);
  const fg = c.createLinearGradient(p.x - 10, 0, p.x + 10, 0);
  fg.addColorStop(0, C.seesawStand[0]);
  fg.addColorStop(1, C.seesawStand[1]);
  c.fillStyle = C.shadow;
  c.beginPath();
  c.moveTo(p.x + 3, p.y + 5);
  c.lineTo(p.x - 7, p.y + 23);
  c.lineTo(p.x + 13, p.y + 23);
  c.fill();
  c.fillStyle = fg;
  c.beginPath();
  c.moveTo(p.x, p.y);
  c.lineTo(p.x - 10, p.y + 18);
  c.lineTo(p.x + 10, p.y + 18);
  c.closePath();
  c.fill();
  c.fillStyle = C.seesawBase;
  c.fillRect(p.x - 13, p.y + 17, 26, 3);
  if (glow) line(c, p.x - cs * left, p.y - sn * left, p.x + cs * right, p.y + sn * right, PLANK_H * 2 + 8, color + '44');
  const seg = { ax: p.x - cs * left, ay: p.y - sn * left, bx: p.x + cs * right, by: p.y + sn * right };
  strung(c, p, seg, PLANK_H * 2 + 1, (bend) => {
    beam(c, seg.ax, seg.ay, seg.bx, seg.by, PLANK_H * 2 + 1, color, { grain: true, bend });
    if (left === right) return;
    const k = (left > right ? right : -left) * 0.7;
    c.save();
    c.translate(p.x + cs * k, p.y + sn * k);
    c.rotate(a);
    c.fillStyle = color;
    c.fillRect(-8, PLANK_H + (bend ? bend((left + k) / (left + right)) : 0), 16, 7);
    c.restore();
  });
  c.fillStyle = C.pivot;
  c.beginPath();
  c.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = C.pivotHole;
  c.beginPath();
  c.arc(p.x, p.y, 1.6, 0, Math.PI * 2);
  c.fill();
}

const hatches = new Map();
/** The no-parts zones' diagonal hatching as one repeating tile, so a big zone is a single fill instead of dozens of strokes. */
function hatch(c, color) {
  if (!hatches.has(color)) {
    const k = 2;
    const tile = document.createElement('canvas');
    tile.width = tile.height = 14 * k;
    const g = tile.getContext('2d');
    g.scale(k, k);
    g.fillStyle = color + '0d';
    g.fillRect(0, 0, 14, 14);
    g.strokeStyle = color + '22';
    g.lineWidth = 2;
    g.beginPath();
    for (const o of [-14, 0, 14]) {
      g.moveTo(o, 14);
      g.lineTo(o + 14, 0);
    }
    g.stroke();
    const pattern = c.createPattern(tile, 'repeat');
    pattern.setTransform(new DOMMatrix().scale(1 / k));
    hatches.set(color, pattern);
  }
  return hatches.get(color);
}

/** The no-parts zones are painted into the cached backdrop layer, so a frame doesn't refill their large translucent area. */
function backdrop(c, lv, thumb) {
  const zones = lv.noBuild || [];
  drawBackdrop(c, lv, thumb, zones.length ? (g) => zones.forEach((z) => paintNoBuild(g, z)) : null, JSON.stringify(zones));
}

function noBuild(c, z, labels) {
  if (theme.draw.backdrop !== backdrop) paintNoBuild(c, z);
  labels.push({ text: 'NO PARTS HERE', x: z.x + z.w - 6, y: z.y + z.h - 6, color: theme.colors.noBuildLabel + 'cc', font: '600 10px system-ui', align: 'right' });
}

function paintNoBuild(c, z) {
  const C = theme.colors;
  c.fillStyle = hatch(c, C.noBuild);
  c.fillRect(z.x, z.y, z.w, z.h);
  c.strokeStyle = C.noBuild + '55';
  c.setLineDash([5, 5]);
  c.strokeRect(z.x + 0.5, z.y + 0.5, z.w - 1, z.h - 1);
  c.setLineDash([]);
}

function goal(c, g, { reached, thumb }, labels) {
  const C = theme.colors;
  const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 300);
  c.fillStyle = thumb ? rgba(C.goal, 0.55) : reached ? rgba(C.goal, 0.35 + 0.15 * pulse) : rgba(C.goal, 0.1 + 0.08 * pulse);
  c.fillRect(g.x, g.y, g.w, g.h);
  if (!thumb) {
    c.save();
    c.beginPath();
    c.rect(g.x, g.y, g.w, g.h);
    c.clip();
    c.strokeStyle = reached ? C.goal + '55' : C.goal + '1c';
    c.lineWidth = 6;
    const off = (performance.now() / 60) % 24;
    for (let x = g.x - g.h - 24 + off; x < g.x + g.w; x += 24) {
      c.beginPath();
      c.moveTo(x, g.y + g.h);
      c.lineTo(x + g.h, g.y);
      c.stroke();
    }
    c.restore();
    c.strokeStyle = C.goal + '88';
    c.lineWidth = 1.5;
    c.setLineDash([6, 4]);
    c.strokeRect(g.x + 0.5, g.y + 0.5, g.w - 1, g.h - 1);
    c.setLineDash([]);
  }
  labels.push({ text: 'GOAL', x: g.x + 4, y: g.y + 13, color: C.goal, font: '600 11px system-ui' });
}

function plate(c, p, { on }, labels) {
  const C = theme.colors;
  c.fillStyle = on ? C.plate + '66' : C.plate + '18';
  c.fillRect(p.x, p.y, p.w, p.h);
  c.fillStyle = on ? C.plate : C.plate + '99';
  c.fillRect(p.x, p.y + p.h - 5, p.w, 5);
  labels.push({ text: p.id, x: p.x + p.w / 2 - 4, y: p.y - 4, color: on ? C.plate : C.plate + '99', font: '700 13px system-ui' });
}

/** Scales what's drawn next by `k` about (x, y), so a small mark stays readable on a phone-sized board. */
export function grow(c, x, y, k) {
  c.translate(x, y);
  c.scale(k, k);
  c.translate(-x, -y);
}

/** Where a toggle plate's latch sits: centred, in the plate's upper half. */
export const latchAt = (p) => [p.x + p.w / 2, p.y + Math.min(p.h * 0.45, 18)];

/**
 * A toggle plate's two-position latch, drawn over its plate: the knob sits right and filled while the plate is
 * flipped on, left and hollow while it's off. A ⇄ beside the plate's letter marks it as a switch.
 */
function latch(c, p, { on, scale = 1 }, labels) {
  const C = theme.colors;
  const [cx, cy] = latchAt(p);
  const w = 26;
  const h = 12;
  c.save();
  grow(c, cx, cy, scale);
  c.beginPath();
  c.roundRect(cx - w / 2, cy - h / 2, w, h, h / 2);
  c.fillStyle = on ? C.plate + '55' : C.plate + '14';
  c.fill();
  c.lineWidth = 1.5;
  c.strokeStyle = on ? C.plate : C.plate + '99';
  c.stroke();
  c.beginPath();
  c.arc(cx + (on ? 1 : -1) * (w / 2 - h / 2), cy, h / 2 - 2.5, 0, Math.PI * 2);
  if (on) {
    c.fillStyle = C.plate;
    c.fill();
  } else c.stroke();
  c.restore();
  labels.push({ text: '⇄', x: p.x + p.w / 2 + 8, y: p.y - 4, color: on ? C.plate : C.plate + '99', font: '700 13px system-ui' });
}

function gate(c, [ax, ay, bx, by], { open }) {
  const C = theme.colors;
  if (open) {
    c.setLineDash([4, 6]);
    line(c, ax, ay, bx, by, 2, C.gate + '55');
    c.setLineDash([]);
  } else beam(c, ax, ay, bx, by, WALL_H * 2 + 2, C.gate);
}

/**
 * A delayed gate as a delay line: its plates' recent state runs along it from the plate end (`ends` starts there),
 * so a press enters there and the gate flips when it reaches the far end. `held(j)` says whether the plates were
 * down j ticks ago; it's null while building.
 */
function gateDelay(c, [ax, ay, bx, by], delay, held) {
  const C = theme.colors;
  const L = Math.hypot(bx - ax, by - ay);
  const ux = (bx - ax) / L;
  const uy = (by - ay) / L;
  const at = (f) => [ax + ux * L * f, ay + uy * L * f];
  c.save();
  c.lineCap = 'round';
  line(c, ax, ay, bx, by, 3, C.delayTrack + '99');
  c.lineCap = 'butt';
  c.strokeStyle = C.delayTrack + 'cc';
  c.lineWidth = 1.5;
  const steps = delay / 30;
  for (let k = 0; k <= steps; k++) {
    const [x, y] = at(k / steps);
    c.beginPath();
    c.moveTo(x - uy * 6, y + ux * 6);
    c.lineTo(x + uy * 6, y - ux * 6);
    c.stroke();
  }
  if (held) {
    c.lineCap = 'round';
    c.shadowColor = C.plate;
    c.shadowBlur = 14;
    let run = -1;
    for (let j = 0; j <= delay; j++) {
      const on = j < delay && held(j);
      if (on && run < 0) run = j;
      if (on || run < 0) continue;
      const [sx, sy] = at(run / delay);
      const [hx, hy] = at(j / delay);
      line(c, sx, sy, hx, hy, 7, C.plate + '88');
      line(c, sx, sy, hx, hy, 3, C.delayPulse);
      c.fillStyle = C.delayHead;
      c.beginPath();
      c.arc(hx, hy, 5.5, 0, Math.PI * 2);
      c.fill();
      run = -1;
    }
  }
  c.restore();
}

/** Walls that exist only in some takes: solid when present, a faint dashed outline otherwise. */
function scaffold(c, walls = [], { present, color, text, thumb }) {
  const C = theme.colors;
  for (const [ax, ay, bx, by] of walls) {
    if (present) {
      line(c, ax + 3, ay + 5, bx + 3, by + 5, WALL_H * (thumb ? 5 : 2) + 2, C.shadow);
      beam(c, ax, ay, bx, by, WALL_H * (thumb ? 5 : 2) + 2, color, { shadow: false, shine: 0.5 });
      if (!thumb) {
        c.save();
        c.setLineDash([6, 8]);
        c.lineDashOffset = calm.matches ? 0 : -performance.now() / 80;
        line(c, ax, ay, bx, by, 2, C.scaffoldDash + 'aa');
        c.restore();
      }
    } else {
      c.setLineDash([3, 7]);
      line(c, ax, ay, bx, by, 2, `${color}77`);
      c.setLineDash([]);
    }
    if (thumb) continue;
    const len = Math.hypot(bx - ax, by - ay);
    c.save();
    c.translate((ax + bx) / 2, (ay + by) / 2);
    let a = Math.atan2(by - ay, bx - ax);
    if (a > Math.PI / 2 || a < -Math.PI / 2) a += Math.PI;
    c.rotate(a);
    c.fillStyle = present ? color : `${color}88`;
    c.font = '600 10px system-ui';
    c.textAlign = 'center';
    if (len > 80) c.fillText(present ? text.toUpperCase() : `${text} (not now)`, 0, -10);
    c.restore();
  }
}

/** `at` is the tick its ghost was muted in the run on screen, or -1. */
function mute(c, m, { t, at, thumb }, labels) {
  const C = theme.colors;
  const col = C.takes[m.take % C.takes.length];
  const done = at >= 0 && t >= at;
  const flash = done ? Math.max(0, 1 - (t - at) / 40) : 0;
  c.save();
  c.fillStyle = C.mutePad + 'd0';
  c.beginPath();
  c.roundRect(m.x, m.y, m.w, m.h, 6);
  c.fill();
  if (flash) {
    c.fillStyle = col;
    c.globalAlpha = flash * 0.35;
    c.fill();
    c.globalAlpha = 1;
  }
  c.strokeStyle = done ? col : `${col}99`;
  c.lineWidth = thumb ? 4 : 1.5;
  c.setLineDash(done || thumb ? [] : [5, 4]);
  c.stroke();
  c.setLineDash([]);
  const s = thumb ? Math.min(m.w, m.h) / 44 : Math.min(1.2, Math.min(m.w, m.h) / 40);
  c.translate(m.x + m.w / 2, thumb ? m.y + m.h / 2 : m.y + 16 * s);
  c.scale(s, s);
  c.fillStyle = col;
  c.strokeStyle = col;
  c.lineWidth = 2.2;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(-14, -4);
  c.lineTo(-9, -4);
  c.lineTo(-2, -10);
  c.lineTo(-2, 10);
  c.lineTo(-9, 4);
  c.lineTo(-14, 4);
  c.closePath();
  c.fill();
  c.beginPath();
  c.moveTo(4, -6);
  c.lineTo(14, 6);
  c.moveTo(14, -6);
  c.lineTo(4, 6);
  c.stroke();
  c.restore();
  if (!thumb) labels.push({ text: `MUTE ${m.take + 1}`, x: m.x + m.w / 2, y: m.y + 42, color: col, font: '700 11px system-ui', align: 'center' });
}

function fan(c, f, { on, thumb }, labels) {
  const AIR = theme.colors.fan;
  const len = Math.hypot(f.push[0], f.push[1]);
  const ux = f.push[0] / len;
  const uy = f.push[1] / len;
  c.save();
  c.fillStyle = on ? AIR + '14' : AIR + '06';
  c.fillRect(f.x, f.y, f.w, f.h);
  c.beginPath();
  c.rect(f.x, f.y, f.w, f.h);
  c.clip();
  const span = Math.abs(ux) * f.w + Math.abs(uy) * f.h;
  const across = Math.abs(uy) * f.w + Math.abs(ux) * f.h;
  const cx = f.x + f.w / 2;
  const cy = f.y + f.h / 2;
  const now = thumb ? 0 : performance.now() / 1000;
  c.lineCap = 'round';
  for (let k = 0; k < Math.max(3, across / 14); k++) {
    const off = (k + 0.5) * 14 - across / 2;
    const speed = on ? 120 + ((k * 37) % 60) : 0;
    const along = ((((k * 53) % 97) / 97) * span + now * speed) % span - span / 2;
    const x = cx + ux * along - uy * off;
    const y = cy + uy * along + ux * off;
    const tail = on ? 26 : 10;
    c.strokeStyle = on ? `${AIR}${k % 2 ? '66' : '40'}` : `${AIR}22`;
    c.lineWidth = on ? 2 : 1.5;
    c.beginPath();
    c.moveTo(x - ux * tail, y - uy * tail);
    c.lineTo(x, y);
    c.stroke();
  }
  c.restore();
  c.strokeStyle = on ? `${AIR}88` : `${AIR}33`;
  c.setLineDash([4, 6]);
  c.lineWidth = 1.5;
  c.strokeRect(f.x + 0.5, f.y + 0.5, f.w - 1, f.h - 1);
  c.setLineDash([]);
  if (!thumb) labels.push({ text: f.when?.length ? `fan: ${f.when.join('+')}${on ? '' : ' (off)'}` : 'fan', x: f.x + 4, y: f.y + f.h - 5, color: on ? AIR : `${AIR}88`, font: '600 10px system-ui' });
}

function portal(c, [x, y], col, end, thumb) {
  const C = theme.colors;
  const now = performance.now() / 1000;
  const r = PORTAL_R + (thumb ? 4 : 0);
  c.save();
  const g = c.createRadialGradient(x, y, 2, x, y, r);
  g.addColorStop(0, C.portalCore[0]);
  g.addColorStop(0.7, C.portalCore[1]);
  g.addColorStop(1, col + '88');
  c.fillStyle = g;
  c.shadowColor = col;
  c.shadowBlur = 16;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
  c.shadowBlur = 0;
  c.strokeStyle = col;
  c.lineWidth = 2.5;
  for (let k = 0; k < 3; k++) {
    const a = (end === 'in' ? 1 : -1) * now * 2.2 + (k * Math.PI * 2) / 3;
    c.beginPath();
    c.arc(x, y, r - 1, a, a + 1.2);
    c.stroke();
  }
  c.restore();
}

function starPath(c, x, y, r, rot) {
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = rot + (i * Math.PI) / 5 - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  c.closePath();
}

function star(c, st, { got, thumb }) {
  const C = theme.colors;
  const GOLD = C.star;
  const now = performance.now() / 1000;
  if (got) {
    c.strokeStyle = GOLD + '44';
    c.lineWidth = 1;
    starPath(c, st.x, st.y, 9, 0);
    c.stroke();
    return;
  }
  const r = thumb ? 16 : 10 + Math.sin(now * 3) * 1;
  c.save();
  c.shadowColor = GOLD;
  c.shadowBlur = 14;
  c.fillStyle = GOLD;
  starPath(c, st.x, st.y, r, thumb ? 0 : Math.sin(now * 1.5) * 0.25);
  c.fill();
  c.restore();
  c.fillStyle = C.starShine;
  starPath(c, st.x - 1.5, st.y - 1.5, r * 0.35, 0);
  c.fill();
}

/** `touches` is how many marbles have touched the pane so far this run. */
function glass(c, ta, { touches, broken, thumb }) {
  const C = theme.colors;
  const GLASS = C.glass;
  const [ax, ay, bx, by] = ta.wall;
  const L = Math.hypot(bx - ax, by - ay);
  const ux = (bx - ax) / L;
  const uy = (by - ay) / L;
  if (broken) {
    line(c, ax, ay, ax + ux * 6, ay + uy * 6, WALL_H * 2, GLASS + '88');
    line(c, bx, by, bx - ux * 6, by - uy * 6, WALL_H * 2, GLASS + '88');
    c.setLineDash([2, 7]);
    line(c, ax, ay, bx, by, 1, GLASS + '44');
    c.setLineDash([]);
    return;
  }
  const hw = thumb ? 10 : 6;
  c.save();
  c.translate(ax, ay);
  c.rotate(Math.atan2(uy, ux));
  c.fillStyle = GLASS + '40';
  c.strokeStyle = GLASS;
  c.lineWidth = 1.5;
  c.shadowColor = GLASS;
  c.shadowBlur = 8;
  c.fillRect(0, -hw, L, hw * 2);
  c.strokeRect(0, -hw, L, hw * 2);
  c.shadowBlur = 0;
  c.strokeStyle = C.glassShine + 'aa';
  for (const f of [0.2, 0.3, 0.75]) {
    c.beginPath();
    c.moveTo(L * f, hw - 1);
    c.lineTo(L * f + hw * 1.6, -hw + 1);
    c.stroke();
  }
  c.restore();
  c.strokeStyle = C.glassShine;
  c.lineWidth = 1.2;
  for (let k = 0; k < touches; k++) {
    const f = 0.3 + 0.4 * ((k * 0.618) % 1);
    const cx = ax + ux * L * f;
    const cy = ay + uy * L * f;
    c.beginPath();
    for (let j = 0; j < 5; j++) {
      const a = j * 1.3 + k;
      const r = 6 + ((j * 7 + k * 3) % 9);
      c.moveTo(cx, cy);
      c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    c.stroke();
  }
  if (!thumb) {
    c.fillStyle = GLASS;
    c.font = '600 10px system-ui';
    c.fillText(`glass ${touches}/${ta.need}`, Math.min(ax, bx) - 20, Math.min(ay, by) - 6);
  }
}

function drawConveyor(c, s, col) {
  const C = theme.colors;
  const L = Math.hypot(s.bx - s.ax, s.by - s.ay);
  const ux = (s.bx - s.ax) / L;
  const uy = (s.by - s.ay) / L;
  beam(c, s.ax, s.ay, s.bx, s.by, PLANK_H * 2 + 6, col, { shine: 0.3 });
  line(c, s.ax, s.ay, s.bx, s.by, PLANK_H * 2 - 1, C.beltTrack);
  const gap = 12;
  const off = ((performance.now() / 1000) * Math.abs(s.belt) * 0.25) % gap;
  const dir = Math.sign(s.belt);
  c.strokeStyle = col;
  c.lineWidth = 1.5;
  c.beginPath();
  for (let d = 8 + (dir > 0 ? off : gap - off); d < L - 8; d += gap) {
    const x = s.ax + ux * d;
    const y = s.ay + uy * d;
    c.moveTo(x - ux * 2.5 * dir - uy * 3, y - uy * 2.5 * dir + ux * 3);
    c.lineTo(x + ux * 2.5 * dir, y + uy * 2.5 * dir);
    c.lineTo(x - ux * 2.5 * dir + uy * 3, y - uy * 2.5 * dir - ux * 3);
  }
  c.stroke();
  for (const [x, y] of [[s.ax, s.ay], [s.bx, s.by]]) {
    c.fillStyle = col;
    c.beginPath();
    c.arc(x, y, 5, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = C.beltTrack;
    c.beginPath();
    c.arc(x, y, 1.8, 0, Math.PI * 2);
    c.fill();
  }
}

function drawBumper(c, p, col, lit, glow) {
  const C = theme.colors;
  const r = PART_TYPES.bumper.r;
  c.fillStyle = C.shadow;
  c.beginPath();
  c.arc(p.x + 3, p.y + 5, r, 0, Math.PI * 2);
  c.fill();
  if (glow || lit) {
    c.fillStyle = col + (lit ? '88' : '44');
    c.beginPath();
    c.arc(p.x, p.y, r + (lit ? 9 : 6), 0, Math.PI * 2);
    c.fill();
  }
  const g = c.createRadialGradient(p.x - 4, p.y - 4, 1, p.x, p.y, r);
  g.addColorStop(0, lit ? C.flash : C.bumperShine);
  g.addColorStop(0.45, col);
  g.addColorStop(1, C.beltTrack);
  c.fillStyle = g;
  c.beginPath();
  c.arc(p.x, p.y, r, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = lit ? C.flash : col;
  c.lineWidth = 2;
  c.beginPath();
  c.arc(p.x, p.y, r - 4, 0, Math.PI * 2);
  c.stroke();
}

function trampolineBody(c, s, col, bend) {
  const C = theme.colors;
  const L = Math.hypot(s.bx - s.ax, s.by - s.ay);
  const flip = s.bx - s.ax < 0 ? -1 : 1;
  const nx = (-(s.by - s.ay) / L) * flip;
  const ny = ((s.bx - s.ax) / L) * flip;
  const fx = (f, k) => [s.ax + (s.bx - s.ax) * f + nx * k, s.ay + (s.by - s.ay) * f + ny * k];
  const give = (f, k) => (bend ? bend(f) * flip * (1 - k / 11) : 0);
  line(c, ...fx(0.1, 11).map((v, i) => v + (i ? 5 : 3)), ...fx(0.9, 11).map((v, i) => v + (i ? 5 : 3)), 4, C.shadow);
  for (const f of [0.12, 0.88]) line(c, ...fx(f, give(f, 0)), ...fx(f, 11), 3, C.trampolineLegs);
  line(c, ...fx(0.08, 11), ...fx(0.92, 11), 3, C.trampolineBase);
  c.strokeStyle = col;
  c.lineWidth = 1.5;
  c.beginPath();
  for (let i = 0; i <= 8; i++) {
    const f = 0.15 + (0.7 * i) / 8;
    const k = i % 2 ? 7 : 3;
    c.lineTo(...fx(f, k + give(f, k)));
  }
  c.stroke();
  if (bend) {
    strokeBent(c, s, bend, { width: PLANK_H * 2, color: col });
    strokeBent(c, s, bend, { width: 2, color: C.shine + 'aa' });
  } else {
    line(c, s.ax, s.ay, s.bx, s.by, PLANK_H * 2, col);
    line(c, s.ax, s.ay, s.bx, s.by, 2, C.shine + 'aa');
  }
}

/** A placed part's colour: red while it can't go where it's held, dimmed once its take is kept. */
export const partColor = (color, { locked = false, invalid = false } = {}) => (invalid ? theme.colors.invalid : locked ? color + 'aa' : color);

/** The glow under a part that's held or hovered. */
function partGlow(c, s, color, { held = false, hover = false, invalid = false }) {
  if (held || hover) line(c, s.ax, s.ay, s.bx, s.by, PLANK_H * 2 + 8, invalid ? theme.colors.invalid + '55' : color + '44');
}

function plank(c, p, color, look = {}) {
  const col = partColor(color, look);
  const s = partSegment(p);
  partGlow(c, s, color, look);
  strung(c, p, s, PLANK_H * 2 + 1, (bend) => {
    beam(c, s.ax, s.ay, s.bx, s.by, PLANK_H * 2 + 1, col, { grain: true, shadow: !look.held, bend });
    const d = bend ? bend(0.5) / PART_TYPES[p.type].len : 0;
    c.fillStyle = theme.colors.pin;
    c.beginPath();
    c.arc(p.x - (s.by - s.ay) * d, p.y + (s.bx - s.ax) * d, 2.5, 0, Math.PI * 2);
    c.fill();
  });
}

function seesaw(c, p, color, look = {}) {
  drawSeesaw(c, p, look.angle, partColor(color, look), { glow: look.held || look.hover });
}

function trampoline(c, p, color, look = {}) {
  const s = partSegment(p);
  partGlow(c, s, color, look);
  const col = partColor(color, look);
  strung(c, p, s, PLANK_H * 2, (bend) => trampolineBody(c, s, col, bend));
}

function conveyor(c, p, color, look = {}) {
  const s = partSegment(p);
  partGlow(c, s, color, look);
  drawConveyor(c, s, partColor(color, look));
}

function bumper(c, p, color, look = {}) {
  partGlow(c, partSegment(p), color, look);
  drawBumper(c, p, partColor(color, look), look.lit, look.held || look.hover);
}

function spout(c, s, thumb) {
  const C = theme.colors;
  c.fillStyle = thumb ? C.spoutThumb : C.spout + '44';
  c.beginPath();
  c.arc(s.x, s.y, thumb ? R * 1.6 : R + 2, 0, Math.PI * 2);
  c.fill();
}

/** The board's own labels, in one haloed pass after the walls. */
function labels(c, list) {
  c.save();
  c.lineJoin = 'round';
  c.lineWidth = 3;
  c.strokeStyle = theme.colors.labelHalo;
  for (const l of list) {
    c.font = l.font;
    c.textAlign = l.align || 'left';
    c.strokeText(l.text, l.x, l.y);
    c.fillStyle = l.color;
    c.fillText(l.text, l.x, l.y);
  }
  c.restore();
}

/** A ghost's label; `place(width)` finds a free spot beside the marble and returns [x, y]. */
function ghostLabel(c, x, y, text, color, place) {
  c.font = '600 11px system-ui';
  const [lx, ly] = place(c.measureText(text).width);
  c.fillStyle = color;
  c.fillText(text, lx, ly);
}

function trail(c, rec, upto, color, alpha = 1, dashed = false, width = 2) {
  const n = Math.min(upto, rec.ticks);
  if (n < 2) return;
  c.strokeStyle = color;
  c.globalAlpha = alpha;
  c.lineWidth = width;
  if (dashed) c.setLineDash([3, 5]);
  c.beginPath();
  c.moveTo(rec.frames[0], rec.frames[1]);
  for (let i = 1; i < n; i++) {
    const x = rec.frames[i * 2];
    const y = rec.frames[i * 2 + 1];
    if (jumped(rec, i)) c.moveTo(x, y);
    else c.lineTo(x, y);
  }
  c.stroke();
  c.setLineDash([]);
  c.globalAlpha = 1;
}

const recPos = (rec, t) => {
  const i = Math.min(t, rec.ticks - 1) * 2;
  return [rec.frames[i], rec.frames[i + 1]];
};

function afterimages(c, rec, t, color) {
  const [x0, y0] = recPos(rec, t);
  for (let k = 4; k >= 1; k--) {
    const tt = t - k * 5;
    if (tt < 0) continue;
    const [x, y] = recPos(rec, tt);
    if (Math.hypot(x - x0, y - y0) < 4 || Math.hypot(x - x0, y - y0) > JUMP * k * 5 * (rec.speed || 1)) continue;
    c.globalAlpha = 0.28 * (1 - k / 5);
    c.strokeStyle = color;
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(x, y, R * (1 - k * 0.06), 0, Math.PI * 2);
    c.stroke();
  }
  c.globalAlpha = 1;
}

function comet(c, rec, t) {
  const C = theme.colors;
  const n = Math.min(t, rec.ticks - 1);
  const len = 36;
  c.save();
  c.globalCompositeOperation = 'lighter';
  c.lineCap = 'round';
  for (let i = Math.max(1, n - len); i <= n; i++) {
    if (jumped(rec, i)) continue;
    const k = 1 - (n - i) / len;
    c.strokeStyle = rgba(C.comet, 0.55 * k);
    c.lineWidth = 2 + k * (R * 1.2);
    c.beginPath();
    c.moveTo(rec.frames[(i - 1) * 2], rec.frames[(i - 1) * 2 + 1]);
    c.lineTo(rec.frames[i * 2], rec.frames[i * 2 + 1]);
    c.stroke();
  }
  c.restore();
}

/** `kind` is 'live', 'armed' (a solid ghost) or 'unarmed' (a ghost still overlapping you); `notches` is its take number. */
function marble(c, x, y, color, kind, spin = 0, notches = 1) {
  const C = theme.colors;
  if (kind !== 'unarmed') {
    c.fillStyle = C.marbleShadow;
    c.beginPath();
    c.ellipse(x + 3, y + 6, R * 0.9, R * 0.6, 0, 0, Math.PI * 2);
    c.fill();
  }
  c.beginPath();
  c.arc(x, y, R, 0, Math.PI * 2);
  if (kind === 'live') {
    const g = c.createRadialGradient(x - 3, y - 3, 1, x, y, R);
    g.addColorStop(0, C.marbleCore);
    g.addColorStop(1, C.marbleRim);
    c.shadowColor = C.marbleCore;
    c.shadowBlur = 10;
    c.fillStyle = g;
    c.fill();
    c.shadowBlur = 0;
    c.save();
    c.translate(x, y);
    c.rotate(spin);
    c.strokeStyle = C.marbleSwirl[0];
    c.lineWidth = 2.2;
    c.beginPath();
    c.arc(0, 0, R * 0.55, -0.4, 1.4);
    c.stroke();
    c.strokeStyle = C.marbleSwirl[1];
    c.beginPath();
    c.arc(0, 0, R * 0.55, 2.7, 4.5);
    c.stroke();
    c.restore();
  } else if (kind === 'armed') {
    c.fillStyle = color + '66';
    c.fill();
    c.strokeStyle = color;
    c.lineWidth = 2;
    c.stroke();
    c.fillStyle = C.marbleGlint;
    c.beginPath();
    c.arc(x - 3.5, y - 3.5, 2.5, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = color;
    c.lineWidth = 1.5;
    c.beginPath();
    for (let n = 0; n < notches; n++) {
      const a = spin + (n * Math.PI * 2) / notches;
      c.moveTo(x + Math.cos(a) * R * 0.2, y + Math.sin(a) * R * 0.2);
      c.lineTo(x + Math.cos(a) * R * 0.75, y + Math.sin(a) * R * 0.75);
    }
    c.stroke();
  } else {
    c.strokeStyle = color + 'aa';
    c.lineWidth = 1.5;
    c.setLineDash([3, 3]);
    c.stroke();
    c.setLineDash([]);
  }
}

/** A muted ghost fades (`fade` 0 to 1) to a faint dashed outline that keeps replaying but touches nothing. */
function mutedMarble(c, x, y, color, fade, spin = 0, notches = 1) {
  if (fade < 1) {
    c.globalAlpha = 1 - fade;
    theme.draw.marble(c, x, y, color, 'armed', spin, notches);
  }
  c.globalAlpha = 0.35 * fade;
  theme.draw.marble(c, x, y, color, 'unarmed');
  c.globalAlpha = 1;
}

/** The take number on a kept part, so takes never rely on colour alone. */
function takeBadge(c, x, y, k) {
  const C = theme.colors;
  c.fillStyle = C.badge;
  c.beginPath();
  c.arc(x, y, 5.5, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = C.takes[k];
  c.font = '700 8px system-ui';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(String(k + 1), x, y + 0.5);
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
}

/** A small arrowhead on a reversed ghost's trail, pointing the way it will replay; drawn at the origin already rotated. */
function trailArrow(c, color, alpha) {
  c.strokeStyle = color;
  c.globalAlpha = alpha;
  c.lineWidth = 1.6;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.beginPath();
  c.moveTo(-3, -4);
  c.lineTo(2, 0);
  c.lineTo(-3, 4);
  c.stroke();
  c.globalAlpha = 1;
}

/** The ◀◀ mark beside a ghost, and on its timeline lane, when it replays its take backwards. */
function reverseBadge(c, x, y, color, scale = 1) {
  const s = 3.6 * scale;
  c.fillStyle = theme.colors.badge;
  c.beginPath();
  c.roundRect(x - 1.6 * s, y - 1.25 * s, 3.2 * s, 2.5 * s, 1.25 * s);
  c.fill();
  c.fillStyle = color;
  rewindGlyph(c, x, y, s);
  c.fill();
}

/** The 2× or ½× mark beside a ghost, and on its timeline lane, when it replays its take at double or half time. */
function speedBadge(c, x, y, color, scale = 1, speed = 2) {
  const s = 3.6 * scale;
  c.fillStyle = theme.colors.badge;
  c.beginPath();
  c.roundRect(x - 2.1 * s, y - 1.25 * s, 4.2 * s, 2.5 * s, 1.25 * s);
  c.fill();
  c.fillStyle = color;
  c.font = `800 ${(2.3 * s).toFixed(1)}px system-ui`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(speedText(speed), x, y + 0.15 * s);
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
}

export const speedText = (speed) => (speed === 2 ? '2×' : '½×');

/** A looper ring's lit span: it starts where the ghost armed and sweeps at the ghost's replay speed from there (at most once round). */
export function ringSpan(from, to, speed, span) {
  return [from, Math.min(from + (to - from) * speed, from + span - 1)];
}

/** Two left-pointing triangles centred on (x, y), each `s` wide, as a path for the caller to fill or stroke. */
export function rewindGlyph(c, x, y, s) {
  c.beginPath();
  for (const tip of [x - s, x]) {
    c.moveTo(tip, y);
    c.lineTo(tip + s, y - s * 0.8);
    c.lineTo(tip + s, y + s * 0.8);
    c.closePath();
  }
}

/** A looper ring's lit arc from angle a to b; a take that replays backwards runs the other way round from the top. */
export function ringArc(c, x, y, r, a, b, backwards = false) {
  if (backwards) c.arc(x, y, r, Math.PI - a, Math.PI - b, true);
  else c.arc(x, y, r, a, b);
}

/** Each take's own dot shape (circle, square, triangle, diamond) for the timeline lanes. */
function takeMark(c, x, y, r, k) {
  c.beginPath();
  if (k % 4 === 0) c.arc(x, y, r, 0, Math.PI * 2);
  else if (k % 4 === 1) c.rect(x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7);
  else if (k % 4 === 2) {
    c.moveTo(x, y - r * 1.1);
    c.lineTo(x + r, y + r * 0.75);
    c.lineTo(x - r, y + r * 0.75);
  } else {
    c.moveTo(x, y - r * 1.15);
    c.lineTo(x + r, y);
    c.lineTo(x, y + r * 1.15);
    c.lineTo(x - r, y);
  }
  c.fill();
}

/** A tray icon: the part lying flat, centred in a 160×48 canvas. */
function partIcon(g, type, color) {
  g.translate(80, 18);
  g.scale(1, 1);
  const len = PART_TYPES[type].len;
  g.scale(Math.min(1, 140 / len), Math.min(1, 140 / len));
  const p = { type, id: 'icon', x: PART_TYPES[type].seesaw ? (PART_TYPES[type].left - PART_TYPES[type].right) / 2 : 0, y: 0, angle: 0 };
  theme.draw[type](g, p, color, { angle: 0 });
}

/**
 * The loop pedal in an S×S canvas: a ring per take (n of them, k the one being played) around a playhead at tick t
 * of span. A kept take's ring lights from its arming (`rec.armedAt`) to its muting; `running` flashes a fresh arming.
 * `reversed(i)` says ghost i replays backwards, so its ring runs counter-clockwise; `speed(i)` is its replay speed (see ringSpan).
 */
function looper(c, S, { n, k, rec, span, t, running, mutedAt, reversed = () => false, speed = () => 1 }) {
  const C = theme.colors;
  const f = span > 1 ? Math.min(1, t / (span - 1)) : 0;
  const a0 = -Math.PI / 2;
  const at = (v) => a0 + (Math.PI * 2 * v) / Math.max(1, span - 1);
  const radius = (i) => (n === 1 ? 40 : 18 + (i * 34) / (n - 1));
  c.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const r = radius(i);
    const color = i === k ? C.live : C.takes[i];
    c.lineWidth = 5;
    c.setLineDash(i > k ? [2, 6] : []);
    c.strokeStyle = i > k ? C.looper + '22' : `${C.takes[i]}40`;
    c.beginPath();
    c.arc(S / 2, S / 2, r, 0, Math.PI * 2);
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
        c.shadowBlur = 12 * (1 - since / 30);
      }
    }
    if (to <= from) continue;
    if (i < k) [from, to] = ringSpan(from, to, speed(i), span);
    c.strokeStyle = color;
    c.beginPath();
    ringArc(c, S / 2, S / 2, r, at(from), at(to), i < k && reversed(i));
    c.stroke();
    c.shadowBlur = 0;
  }
  if (!span) return;
  const a = a0 + Math.PI * 2 * f;
  c.strokeStyle = C.looper + 'cc';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(S / 2 + Math.cos(a) * 8, S / 2 + Math.sin(a) * 8);
  c.lineTo(S / 2 + Math.cos(a) * (radius(n - 1) + 5), S / 2 + Math.sin(a) * (radius(n - 1) + 5));
  c.stroke();
}

/**
 * The timeline lanes in a w×h canvas: one row per recording in `recs`, a dot per event whose kind is in `kinds`.
 * In a run (`plan` false) a ghost's dots are faint before it arms and stop at its muting.
 */
function lanes(c, w, h, { recs, plan, rec, span, mutedAt, kinds }) {
  const C = theme.colors;
  const rowH = h / recs.length;
  recs.forEach((r, k) => {
    const y = (k + 0.5) * rowH;
    const color = C.takes[k % C.takes.length];
    c.fillStyle = `${color}22`;
    c.fillRect(0, y - 0.5, w, 1);
    const from = !plan && k < recs.length - 1 && rec.armedAt[k] >= 0 ? rec.armedAt[k] : 0;
    const until = !plan && k < recs.length - 1 && mutedAt(k) >= 0 ? mutedAt(k) : span;
    let lastX = -Infinity;
    for (const ev of r.events) {
      if (!kinds.has(ev.kind) || ev.t > until) continue;
      const x = (ev.t / span) * w;
      if (x - lastX < 4) continue;
      lastX = x;
      const loud = Math.min(1, (ev.v || 600) / 900);
      c.globalAlpha = ev.t < from ? 0.25 : 0.5 + 0.5 * loud;
      c.fillStyle = color;
      theme.draw.takeMark(c, x, y, 1 + Math.min(rowH / 2 - 0.5, 1.5 + 2 * loud), k);
    }
    c.globalAlpha = 1;
  });
}

/** How wide `labels` draws a label, so the board can find it a spot no wall crosses. */
function labelWidth(c, l) {
  c.save();
  c.font = l.font;
  const w = c.measureText(l.text).width;
  c.restore();
  return w;
}

/** One piece of goal confetti, drawn at the origin already turned to `p.rot`; `p.n` is its index in the burst. */
function confetti(c, p) {
  c.fillStyle = p.color;
  c.fillRect(-p.size / 2, -p.size / 4, p.size, (p.size / 2) * Math.abs(Math.cos(p.rot * 1.7)) + 1);
}

export default {
  id: 'space',
  name: 'Space',
  colors,
  sound,
  draw: {
    backdrop,
    walls: drawWalls,
    atmosphere: drawAtmosphere,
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
    belt: (c, seg) => drawConveyor(c, seg, theme.colors.belt),
    scaffold,
    glass,
    boardSeesaw: (c, p, angle) => drawSeesaw(c, p, angle, theme.colors.boardSeesaw),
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
    trailArrow,
    speedBadge,
    marble,
    mutedMarble,
    trail,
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
