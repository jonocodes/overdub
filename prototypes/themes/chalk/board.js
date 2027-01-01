// The board drawn as a physics-lecture diagram in chalk.
import { W, H, R, WALL_H, partSegment, wallSegment, seesawSegment, PART_TYPES } from '../../../src/sim.js';
import { CHALK, HAND, BLOCK, stroke, line, circle, dashedCircle, hatch, arrowHead, curvedArrow, write, grain, slate, seedOf, rng, circlePts } from './chalk.js';

const TAU = Math.PI * 2;
const at = (rec, t) => {
  const i = Math.min(t, rec.ticks - 1) * 2;
  return [rec.frames[i], rec.frames[i + 1]];
};

function offsetSeg([ax, ay, bx, by], d) {
  const L = Math.hypot(bx - ax, by - ay) || 1;
  const nx = (-(by - ay) / L) * d;
  const ny = ((bx - ax) / L) * d;
  return [ax + nx, ay + ny, bx + nx, by + ny];
}

function drawWall(c, w) {
  const seed = seedOf(...w);
  for (const s of [-WALL_H, WALL_H]) {
    const [ax, ay, bx, by] = offsetSeg(w, s);
    stroke(c, [[ax, ay], [bx, by]], { width: 2.6, strands: 3, seed: seed + s, overshoot: 3 });
  }
  const [ax, ay, bx, by] = w;
  const L = Math.hypot(bx - ax, by - ay);
  const ux = (bx - ax) / L;
  const uy = (by - ay) / L;
  const r = rng(seed);
  c.save();
  c.strokeStyle = CHALK.white;
  c.lineCap = 'round';
  for (let d = 4; d < L - 2; d += 6) {
    c.globalAlpha = 0.28 + r() * 0.2;
    c.lineWidth = 1 + r() * 0.5;
    const x = ax + ux * d;
    const y = ay + uy * d;
    c.beginPath();
    c.moveTo(x - uy * WALL_H + ux * -2, y + ux * WALL_H + uy * -2);
    c.lineTo(x + uy * WALL_H + ux * 2, y - ux * WALL_H + uy * 2);
    c.stroke();
  }
  c.restore();
}

function drawPlank(c, p, color, take) {
  const s = partSegment(p);
  const seed = seedOf(p.x, p.y, p.angle);
  stroke(c, [[s.ax, s.ay], [s.bx, s.by]], { color, width: 9, strands: 7, seed, alpha: 0.95, amp: 0.7, overshoot: 1 });
  stroke(c, [[s.ax, s.ay], [s.bx, s.by]], { color: '#ffffff', width: 2, strands: 1, seed: seed + 9, alpha: 0.35, amp: 0.6 });
  const nx = -(s.by - s.ay) / 90;
  const ny = (s.bx - s.ax) / 90;
  const side = ny > 0 ? -1 : 1;
  const tx = s.bx + (s.bx - s.ax) * 0.08 + nx * 12 * side;
  const ty = s.by + (s.by - s.ay) * 0.08 + ny * 12 * side;
  circle(c, tx, ty + -4, 7.5, { color, width: 1.3, strands: 2, alpha: 0.8 });
  write(c, String(take + 1), tx, ty, { size: 12, color, align: 'center', font: BLOCK, weight: '700' });
}

function drawSeesaw(c, p, a) {
  const s = seesawSegment({ px: p.x, py: p.y, left: p.left, right: p.right }, a);
  const seg = [s.ax, s.ay, s.bx, s.by];
  for (const d of [-3.5, 3.5]) {
    const [ax, ay, bx, by] = offsetSeg(seg, d);
    stroke(c, [[ax, ay], [bx, by]], { width: 2.4, strands: 3, seed: seedOf(ax, ay) + d, overshoot: 2 });
  }
  hatch(c, (cc) => {
    const [a1, b1, c1, d1] = offsetSeg(seg, -3.5);
    const [a2, b2, c2, d2] = offsetSeg(seg, 3.5);
    cc.beginPath();
    cc.moveTo(a1, b1);
    cc.lineTo(c1, d1);
    cc.lineTo(c2, d2);
    cc.lineTo(a2, b2);
    cc.closePath();
  }, [Math.min(s.ax, s.bx), Math.min(s.ay, s.by) - 6, Math.abs(s.bx - s.ax), Math.abs(s.by - s.ay) + 12], { gap: 3.5, alpha: 0.5, angle: 0.9 });
  const tri = [[p.x, p.y + 2], [p.x - 16, p.y + 30], [p.x + 16, p.y + 30], [p.x, p.y + 2]];
  stroke(c, tri, { width: 2.4, strands: 3, seed: 41, overshoot: 0 });
  hatch(c, (cc) => {
    cc.beginPath();
    cc.moveTo(...tri[0]);
    cc.lineTo(...tri[1]);
    cc.lineTo(...tri[2]);
    cc.closePath();
  }, [p.x - 16, p.y, 32, 30], { gap: 3, alpha: 0.45 });
  line(c, p.x - 28, p.y + 31, p.x + 28, p.y + 31, { width: 2, strands: 2 });
  for (let k = -24; k <= 20; k += 8) line(c, p.x + k, p.y + 31, p.x + k - 6, p.y + 38, { width: 1, strands: 1, alpha: 0.6 });
  circle(c, p.x, p.y, 3.5, { width: 1.6, strands: 2 });
  const tilt = (25 * Math.PI) / 180;
  const r = p.left - 14;
  const arc = [];
  for (let i = 0; i <= 18; i++) {
    const q = Math.PI - tilt + (2 * tilt * i) / 18;
    arc.push([p.x + Math.cos(q) * r, p.y + Math.sin(q) * r]);
  }
  for (let i = 0; i < arc.length - 1; i += 2) stroke(c, [arc[i], arc[i + 1]], { width: 1, strands: 1, alpha: 0.45, seed: i + 5, overshoot: 0 });
  write(c, '±25°', p.x - r - 4, p.y - 48, { size: 13, alpha: 0.55, align: 'right' });
}

function drawGate(c, gate, open) {
  const [hx, hy, ex, ey] = gate.wall;
  const L = Math.hypot(ex - hx, ey - hy);
  if (open) {
    const a = Math.atan2(ey - hy, ex - hx) + 1.25;
    const lx = hx + Math.cos(a) * L;
    const ly = hy + Math.sin(a) * L;
    stroke(c, [[hx, hy], [lx, ly]], { width: 3, strands: 3, seed: 77 });
    const a0 = Math.atan2(ey - hy, ex - hx);
    const arc = circlePts(hx, hy, L, a0, a, 0.08);
    for (let i = 0; i < arc.length - 1; i += 2) stroke(c, [arc[i], arc[i + 1]], { width: 1.2, strands: 1, alpha: 0.6, seed: 90 + i, overshoot: 0 });
    for (let d = 0; d < L; d += 9) line(c, hx, hy + d, hx, hy + d + 3, { width: 1.4, strands: 1, alpha: 0.5, overshoot: 0 });
  } else {
    stroke(c, [[hx, hy], [ex, ey]], { width: 6, strands: 4, seed: 77 });
  }
  circle(c, hx, hy, 3.5, { width: 1.5, strands: 2 });
  write(c, open ? 'gate A · open' : 'gate A', hx + 10, hy + 26, { size: 14, alpha: 0.8 });
}

function drawPlate(c, p, down) {
  const pts = [[p.x, p.y + p.h - 6], [p.x + p.w, p.y + p.h - 6], [p.x + p.w, p.y + p.h - 1], [p.x, p.y + p.h - 1], [p.x, p.y + p.h - 6]];
  stroke(c, pts, { width: 1.8, strands: 2, seed: 61, overshoot: 0 });
  if (down) hatch(c, (cc) => { cc.beginPath(); cc.rect(p.x, p.y + p.h - 6, p.w, 5); }, [p.x, p.y + p.h - 6, p.w, 5], { gap: 2.5, alpha: 0.8 });
  const lx = p.x - 22;
  const ly = p.y + 12;
  circle(c, lx, ly, 11, { width: 2, strands: 2 });
  write(c, p.id, lx, ly + 6, { size: 17, font: BLOCK, weight: '700', align: 'center' });
  if (down) {
    for (let i = 0; i < 3; i++) {
      const a = -2.2 + i * 0.5;
      line(c, lx + Math.cos(a) * 15, ly + Math.sin(a) * 15, lx + Math.cos(a) * 21, ly + Math.sin(a) * 21, { width: 1.4, strands: 1 });
    }
  }
}

function drawGlass(c, ta, rec, t) {
  const [ax, ay, bx, by] = ta.wall;
  const broken = rec.tallyBrokenAt[0] >= 0 && t >= rec.tallyBrokenAt[0];
  const L = Math.hypot(bx - ax, by - ay);
  const ux = (bx - ax) / L;
  const uy = (by - ay) / L;
  const r = rng(303);
  if (!broken) {
    for (const d of [-5, 5]) {
      const [a1, b1, c1, d1] = offsetSeg(ta.wall, d);
      stroke(c, [[a1, b1], [c1, d1]], { width: 1.2, strands: 2, alpha: 0.7 });
    }
    return;
  }
  for (let d = 0; d < L; d += 14) {
    const s = d + r() * 4;
    line(c, ax + ux * s, ay + uy * s, ax + ux * (s + 5), ay + uy * (s + 5), { width: 1.2, strands: 1, alpha: 0.5 });
  }
  for (let i = 0; i < 9; i++) {
    const f = 0.15 + r() * 0.7;
    const x = ax + ux * L * f + (r() - 0.5) * 10;
    const y = ay + uy * L * f + 10 + r() * 38;
    const s = 3 + r() * 4;
    const a = r() * TAU;
    stroke(c, [[x, y], [x + Math.cos(a) * s, y + Math.sin(a) * s], [x + Math.cos(a + 2) * s, y + Math.sin(a + 2) * s], [x, y]], { width: 1.1, strands: 1, alpha: 0.7, overshoot: 0, seed: i + 400 });
  }
  write(c, 'glass: 2 taps, smashed', ax + ux * L * 0.55 + 8, ay + uy * L * 0.55 + 28, { size: 13, alpha: 0.7, rot: Math.atan2(uy, ux) });
}

function drawGoal(c, g) {
  const box = [[g.x, g.y], [g.x + g.w, g.y], [g.x + g.w, g.y + g.h], [g.x, g.y + g.h], [g.x, g.y]];
  stroke(c, box, { width: 1.6, strands: 2, seed: 88, overshoot: 0 });
  const cx = g.x + g.w / 2;
  const cy = g.y + g.h / 2;
  circle(c, cx, cy, 13, { width: 1.5, strands: 2, alpha: 0.85 });
  circle(c, cx, cy, 6, { width: 1.5, strands: 2, alpha: 0.85 });
  line(c, cx - 2, cy, cx + 2, cy, { width: 2.5, strands: 1 });
  curvedArrow(c, g.x - 58, g.y + 70, g.x - 6, g.y + g.h - 8, -18, { seed: 801 });
  write(c, 'goal', g.x - 92, g.y + 86, { size: 20, weight: '700' });
}

function drawSpout(c, s) {
  circle(c, s.x, s.y, R + 2, { width: 1.3, strands: 2, alpha: 0.6 });
  for (let i = 0; i < 3; i++) line(c, s.x, s.y + 16 + i * 7, s.x, s.y + 19 + i * 7, { width: 1.4, strands: 1, alpha: 0.6 });
  write(c, 'drop', s.x + 22, s.y + 4, { size: 14, alpha: 0.7 });
}

function drawStar(c, st) {
  const pts = [];
  for (let i = 0; i <= 5; i++) {
    const a = -Math.PI / 2 + (i * 4 * Math.PI) / 5;
    pts.push([st.x + Math.cos(a) * 13, st.y + Math.sin(a) * 13]);
  }
  stroke(c, pts, { width: 2, strands: 2, seed: 505, overshoot: 1 });
  for (const a of [-0.6, -2.5, 0.9]) line(c, st.x + Math.cos(a) * 17, st.y + Math.sin(a) * 17, st.x + Math.cos(a) * 22, st.y + Math.sin(a) * 22, { width: 1.2, strands: 1, alpha: 0.7 });
}

/** Path of one marble so far: dotted with a lecturer's arrows and, for the live take, strobe circles. */
function drawTrail(c, rec, t, color, phase, live) {
  const end = Math.min(t, rec.ticks - 1);
  const r = rng(1000 + phase * 7);
  let acc = phase * 2.5;
  let since = 60;
  let strobe = 0;
  c.save();
  c.fillStyle = color;
  for (let i = 1; i <= end; i++) {
    const x0 = rec.frames[i * 2 - 2];
    const y0 = rec.frames[i * 2 - 1];
    const x = rec.frames[i * 2];
    const y = rec.frames[i * 2 + 1];
    const d = Math.hypot(x - x0, y - y0);
    acc += d;
    since += d;
    while (acc >= 9) {
      acc -= 9;
      const f = 1 - acc / (d || 1);
      const px = x0 + (x - x0) * f + (r() - 0.5) * 1.2;
      const py = y0 + (y - y0) * f + (r() - 0.5) * 1.2;
      c.globalAlpha = (live ? 0.85 : 0.7) * (0.6 + r() * 0.4);
      c.beginPath();
      c.arc(px, py, (live ? 1.9 : 1.6) * (0.8 + r() * 0.4), 0, TAU);
      c.fill();
    }
    if (since > 150 && d > 0.8 && i > 20) {
      since = 0;
      c.globalAlpha = 1;
      arrowHead(c, x, y, Math.atan2(y - y0, x - x0), 7, { color, width: 1.8, alpha: 0.85 });
    }
    if (live && i - strobe >= 24 && i < end - 10 && d > 0.5) {
      strobe = i;
      dashedCircle(c, x, y, R, { color, width: 1, dashes: 12, fill: 0.4, alpha: 0.28, seed: i });
    }
  }
  c.restore();
}

function drawGhost(c, x, y, color, n) {
  hatch(c, (cc) => { cc.beginPath(); cc.arc(x, y, R - 1, 0, TAU); }, [x - R, y - R, R * 2, R * 2], { color, gap: 3.2, alpha: 0.45, seed: n * 17 });
  dashedCircle(c, x, y, R, { color, width: 2.2, dashes: 8, fill: 0.58, seed: n * 31 });
}

function drawLive(c, x, y) {
  hatch(c, (cc) => { cc.beginPath(); cc.arc(x, y, R, 0, TAU); }, [x - R, y - R, R * 2, R * 2], { gap: 2.2, alpha: 0.75, seed: 5 });
  hatch(c, (cc) => { cc.beginPath(); cc.arc(x, y, R, 0, TAU); }, [x - R, y - R, R * 2, R * 2], { gap: 3, alpha: 0.5, angle: 0.7, seed: 6 });
  circle(c, x, y, R + 0.5, { width: 3, strands: 3, seed: 9 });
  circle(c, x, y, R + 5, { width: 1, strands: 1, alpha: 0.4, seed: 10 });
}

function doodles(c) {
  write(c, 'v² = 2gh', 612, 560, { size: 22, alpha: 0.12, rot: -0.04 });
  write(c, 'F = ma', 640, 585, { size: 18, alpha: 0.09, rot: -0.02 });
  write(c, 'Δt = 1/120 s', 24, 590, { size: 15, alpha: 0.14 });
  write(c, 'm₁ v₁ + m₂ v₂', 30, 120, { size: 17, alpha: 0.07, rot: 0.05 });
  stroke(c, circlePts(95, 160, 30, 0.3, 4.2), { width: 1.6, strands: 2, alpha: 0.07, seed: 3 });
}

function annotate(c, scene) {
  const { recs, t } = scene;
  const g1 = at(recs[0], t);
  const g2 = at(recs[1], t);
  const g3 = at(recs[2], t);
  const me = at(recs[3], t);
  const col = CHALK.takes;
  write(c, 'ghost 1 holds A', 500, 250, { size: 17, color: col[0] });
  curvedArrow(c, 497, 246, g1[0] + 15, g1[1] - 4, 14, { color: col[0], seed: 901 });
  write(c, 'ghost 2 tapped', 330, 398, { size: 15, color: col[1] });
  write(c, 'the glass, then rests', 330, 414, { size: 15, color: col[1] });
  curvedArrow(c, 400, 384, g2[0] - 10, g2[1] + 8, -12, { color: col[1], seed: 902 });
  write(c, 'ghost 3 goes the long way', 548, 276, { size: 17, color: col[2] });
  curvedArrow(c, 700, 282, g3[0] + 4, g3[1] - 14, -10, { color: col[2], seed: 903 });
  write(c, '…then slams the short end', 600, 440, { size: 15, color: col[2], alpha: 0.8 });
  curvedArrow(c, 604, 432, 588, 437 - 30, 10, { color: col[2], seed: 904, alpha: 0.7 });
  write(c, 'you: wait on', 52, 482, { size: 19, weight: '700' });
  write(c, 'the long end', 60, 502, { size: 19, weight: '700' });
  curvedArrow(c, 150, 512, me[0] - 16, me[1] - 6, -22, { seed: 905, width: 2 });
  write(c, 'take 4', 22, 40, { size: 30, weight: '700' });
  stroke(c, [[22, 50], [120, 48]], { width: 2, strands: 2, seed: 7 });
  write(c, `t = ${(t / 120).toFixed(2)} s`, 24, 74, { size: 18, alpha: 0.8 });
}

/** The scene at tick `t` of the last take, drawn onto `canvas` at `scale` CSS px per board px. */
export function drawBoard(canvas, scene, scale) {
  const dpr = window.devicePixelRatio || 1;
  const k = scale * dpr;
  canvas.width = Math.round(W * k);
  canvas.height = Math.round(H * k);
  canvas.style.width = `${W * scale}px`;
  canvas.style.height = `${H * scale}px`;
  const c = canvas.getContext('2d');
  c.drawImage(slate(canvas.width, canvas.height, 21), 0, 0);
  const v = c.createRadialGradient(canvas.width / 2, canvas.height * 0.45, canvas.width * 0.25, canvas.width / 2, canvas.height / 2, canvas.width * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,10,6,0.45)');
  c.fillStyle = v;
  c.fillRect(0, 0, canvas.width, canvas.height);

  const layer = document.createElement('canvas');
  layer.width = canvas.width;
  layer.height = canvas.height;
  const L = layer.getContext('2d');
  L.setTransform(k, 0, 0, k, 0, 0);
  const { level, recs, t, parts } = scene;
  const last = recs[recs.length - 1];
  doodles(L);
  drawGoal(L, level.goal);
  for (const p of level.plates) drawPlate(L, p, last.platesDown[t].includes(p.id));
  level.gates.forEach((g, i) => drawGate(L, g, last.gateOpen[t] & (1 << i)));
  level.tallies.forEach((ta) => drawGlass(L, ta, last, t));
  for (const w of level.walls) drawWall(L, w);
  for (const w of level.scaffold || []) drawWall(L, w);
  level.seesaws.forEach((p, i) => drawSeesaw(L, p, last.seesaws[i].angles[t] ?? (p.angle * Math.PI) / 180));
  drawSpout(L, level.spout);
  if (level.star && !(last.starAt >= 0 && t >= last.starAt)) drawStar(L, level.star);
  for (const p of parts) if (!PART_TYPES[p.type].seesaw) drawPlank(L, p, CHALK.takes[p.take], p.take);
  recs.forEach((rec, i) => drawTrail(L, rec, t, i === recs.length - 1 ? CHALK.white : CHALK.takes[i], i, i === recs.length - 1));
  recs.slice(0, -1).forEach((rec, i) => drawGhost(L, ...at(rec, t), CHALK.takes[i], i + 1));
  drawLive(L, ...at(last, t));
  annotate(L, scene);
  grain(L, layer.width, layer.height, 9, 0.34);

  c.save();
  c.filter = `blur(${2 * k}px)`;
  c.globalAlpha = 0.28;
  c.drawImage(layer, 0, 0);
  c.restore();
  c.globalAlpha = 0.96;
  c.drawImage(layer, 0, 0);
  c.globalAlpha = 1;

  const dust = c.createLinearGradient(0, canvas.height * 0.9, 0, canvas.height);
  dust.addColorStop(0, 'rgba(230,235,225,0)');
  dust.addColorStop(1, 'rgba(230,235,225,0.07)');
  c.fillStyle = dust;
  c.fillRect(0, 0, canvas.width, canvas.height);
}

export { wallSegment };
