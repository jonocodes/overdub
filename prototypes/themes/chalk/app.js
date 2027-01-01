import { LEVELS } from '../../../src/levels.js';
import { runAll, partSegment } from '../../../src/sim.js';
import { drawBoard } from './board.js';
import { CHALK, BLOCK, HAND, stroke, line, circle, dashedCircle, hatch, arrowHead, write, grain, slate, wood, circlePts, seedOf } from './chalk.js';

const params = new URLSearchParams(location.search);
const phone = params.get('layout') === 'phone' || (params.get('layout') == null && matchMedia('(max-height: 480px) and (orientation: landscape)').matches);
document.body.classList.toggle('phone', phone);

const index = LEVELS.findIndex((l) => l.id === 'quartet');
const level = LEVELS[index];
const recs = runAll(level, level.solution);
const last = recs[recs.length - 1];
const t = params.has('t') ? +params.get('t') : Math.round(last.ticks * 0.6);
const parts = level.solution.flatMap((ps, take) => ps.map((p) => ({ ...p, take })));

function textures() {
  const dpr = window.devicePixelRatio || 1;
  const root = document.documentElement.style;
  const slateEl = document.querySelector('.slate');
  const s = slate(Math.round(slateEl.clientWidth * dpr * 0.5), Math.round(slateEl.clientHeight * dpr * 0.5), 21);
  root.setProperty('--slate', `url(${s.toDataURL()})`);
  root.setProperty('--wood-h', `url(${wood(1200, 64, 5).toDataURL()})`);
  root.setProperty('--wood-v', `url(${wood(24, 800, 8, true).toDataURL()})`);
}

/** Draws into a transparent canvas through a chalk layer: grain knocked out, then a dust haze under the crisp pass. */
function chalkCanvas(el, draw) {
  const dpr = window.devicePixelRatio || 1;
  const w = el.clientWidth;
  const h = el.clientHeight;
  el.width = Math.round(w * dpr);
  el.height = Math.round(h * dpr);
  const layer = document.createElement('canvas');
  layer.width = el.width;
  layer.height = el.height;
  const L = layer.getContext('2d');
  L.setTransform(dpr, 0, 0, dpr, 0, 0);
  draw(L, w, h);
  grain(L, layer.width, layer.height, 13, 0.3);
  const c = el.getContext('2d');
  c.filter = `blur(${1.5 * dpr}px)`;
  c.globalAlpha = 0.3;
  c.drawImage(layer, 0, 0);
  c.filter = 'none';
  c.globalAlpha = 1;
  c.drawImage(layer, 0, 0);
}

function wordmark(L, w, h) {
  const letters = 'OVERDUB';
  const size = h * 0.78;
  L.font = `700 ${size}px ${BLOCK}`;
  const gap = size * 0.08;
  let x = 2;
  [...letters].forEach((ch, i) => {
    const col = i === 1 || i === 4 ? CHALK.takes[i === 1 ? 0 : 2] : i === 3 ? CHALK.takes[1] : i === 6 ? CHALK.takes[3] : CHALK.white;
    write(L, ch, x, h * 0.8, { size, font: BLOCK, weight: '700', color: col, rot: (((i * 37) % 7) - 3) * 0.012 });
    x += L.measureText(ch).width + gap;
  });
  stroke(L, [[2, h * 0.93], [x - gap, h * 0.9]], { width: 1.6, strands: 2, alpha: 0.55, seed: 44 });
}

function dots(L, w, h) {
  const r = Math.min(h * 0.36, w / 11);
  const step = (w - 2 * r - 8) / 3;
  for (let i = 0; i < 4; i++) {
    const x = r + 4 + i * step;
    const y = h * 0.48;
    if (i < 3) {
      const col = CHALK.takes[i];
      hatch(L, (c) => { c.beginPath(); c.arc(x, y, r - 1, 0, Math.PI * 2); }, [x - r, y - r, 2 * r, 2 * r], { color: col, gap: 2.6, alpha: 0.8, seed: i + 50 });
      circle(L, x, y, r, { color: col, width: 2, strands: 2, seed: i + 60 });
      write(L, String(i + 1), x, y + r * 0.42, { size: r * 1.15, font: BLOCK, weight: '700', color: '#20362e', align: 'center', alpha: 0.9 });
    } else {
      circle(L, x, y, r, { width: 2.4, strands: 3, seed: 70 });
      circle(L, x, y, r + 4, { width: 1.2, strands: 1, alpha: 0.6, seed: 71 });
      write(L, '4', x, y + r * 0.42, { size: r * 1.15, font: BLOCK, weight: '700', align: 'center' });
    }
    if (i < 3) line(L, x + r + 3, y, x + step - r - 5, y, { width: 1.2, strands: 1, alpha: 0.45 });
  }
}

function looper(L, w, h) {
  const cx = w / 2;
  const cy = h / 2;
  const R = Math.min(w, h) / 2 - 3;
  const p = t / last.ticks;
  const head = -Math.PI / 2 + p * Math.PI * 2;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const long = i % 6 === 0;
    line(L, cx + Math.cos(a) * (R - (long ? 6 : 3)), cy + Math.sin(a) * (R - (long ? 6 : 3)), cx + Math.cos(a) * R, cy + Math.sin(a) * R, { width: long ? 1.6 : 1, strands: 1, alpha: long ? 0.7 : 0.4 });
  }
  const ring = (i) => R * 0.34 + i * R * 0.13;
  const top = -Math.PI / 2;
  recs.forEach((rec, i) => {
    const rr = ring(i);
    const isLive = i === recs.length - 1;
    const col = isLive ? CHALK.white : CHALK.takes[i];
    const arm = isLive ? 0 : Math.max(0, last.armedAt[i]) / last.ticks;
    const a0 = top + arm * Math.PI * 2;
    if (a0 < head) stroke(L, circlePts(cx, cy, rr, a0, head, 0.1), { color: col, width: isLive ? 2.6 : 2.8, strands: 2, amp: 0.3, overshoot: 0, seed: 200 + i });
    const rest = circlePts(cx, cy, rr, head + 0.12, top + Math.PI * 2, 0.1);
    for (let j = 0; j < rest.length - 1; j += 2) stroke(L, [rest[j], rest[j + 1]], { color: col, width: 1.2, strands: 1, alpha: 0.42, amp: 0, overshoot: 0, seed: 300 + i * 40 + j });
    L.save();
    L.fillStyle = col;
    L.beginPath();
    L.arc(cx + Math.cos(head) * rr, cy + Math.sin(head) * rr, isLive ? 2.6 : 2.2, 0, Math.PI * 2);
    L.fill();
    L.restore();
  });
  stroke(L, [[cx, cy], [cx + Math.cos(head) * (R - 1), cy + Math.sin(head) * (R - 1)]], { width: 1.8, strands: 2, amp: 0.2, overshoot: 0, seed: 17 });
  arrowHead(L, cx + Math.cos(head) * (R - 1), cy + Math.sin(head) * (R - 1), head, 5, { width: 1.5 });
  circle(L, cx, cy, 3, { width: 1.5, strands: 1 });
}

function plankIcon(L, w, h) {
  const y = h / 2 + 2;
  stroke(L, [[6, y + 3], [w - 8, y - 3]], { color: CHALK.takes[3], width: 8, strands: 6, amp: 0.5, overshoot: 0, seed: 91 });
  stroke(L, [[6, y + 3], [w - 8, y - 3]], { color: '#fff', width: 1.6, strands: 1, alpha: 0.35, amp: 0.4, seed: 92 });
}

function key(L, w) {
  write(L, 'key', 4, 20, { size: 20, weight: '700' });
  stroke(L, [[4, 26], [44, 25]], { width: 1.4, strands: 2, alpha: 0.7, seed: 12 });
  const rows = [
    ['ghost 1 sits on plate A', 0],
    ['ghost 2 taps the glass', 1],
    ['ghost 3 slams the seesaw', 2],
    ['you: ride it into the goal', 3],
  ];
  rows.forEach(([text, i], n) => {
    const y = 46 + n * 21;
    const x = 16;
    if (i < 3) {
      hatch(L, (c) => { c.beginPath(); c.arc(x, y, 7, 0, Math.PI * 2); }, [x - 8, y - 8, 16, 16], { color: CHALK.takes[i], gap: 2.6, alpha: 0.5, seed: 80 + i });
      dashedCircle(L, x, y, 8, { color: CHALK.takes[i], width: 1.8, dashes: 7, fill: 0.6, seed: 90 + i });
    } else {
      hatch(L, (c) => { c.beginPath(); c.arc(x, y, 8, 0, Math.PI * 2); }, [x - 8, y - 8, 16, 16], { gap: 2, alpha: 0.7, seed: 85 });
      circle(L, x, y, 8, { width: 2.2, strands: 2, seed: 86 });
    }
    write(L, text, 34, y + 5, { size: 16, color: i < 3 ? CHALK.takes[i] : CHALK.white });
  });
}

function layout() {
  textures();
  document.getElementById('title').textContent = level.name;
  document.getElementById('status').textContent = 'Take 4 of 4 · ride it all';
  document.getElementById('hint').textContent = level.hint;
  document.getElementById('num').textContent = `${index + 1} / ${LEVELS.length}`;

  const stage = document.querySelector('.stage');
  const scale = Math.min(stage.clientWidth / 800, stage.clientHeight / 600);
  const board = document.getElementById('board');
  drawBoard(board, { level, recs, t, parts }, scale);
  const sr = stage.getBoundingClientRect();
  const br = board.getBoundingClientRect();
  stage.style.setProperty('--bx', `${br.left - sr.left - 1}px`);
  stage.style.setProperty('--by', `${br.top - sr.top - 1}px`);
  stage.style.setProperty('--bw', `${br.width + 2}px`);
  stage.style.setProperty('--bh', `${br.height + 2}px`);

  chalkCanvas(document.getElementById('wordmark'), wordmark);
  chalkCanvas(document.getElementById('dots'), dots);
  chalkCanvas(document.getElementById('looper'), looper);
  chalkCanvas(document.getElementById('plank-ico'), plankIcon);
  if (!phone) chalkCanvas(document.getElementById('key'), key);
  document.body.dataset.ready = '1';
}

document.fonts.ready.then(layout);
