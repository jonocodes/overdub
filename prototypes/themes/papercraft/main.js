import { scene, drawBoard, drawLooper, drawPlank, TAKES } from './paper.js';
import { W, H } from '../../../src/sim.js';

const params = new URLSearchParams(location.search);
const phone = params.get('layout') === 'phone' || (params.get('layout') !== 'desktop' && matchMedia('(max-height: 500px) and (orientation: landscape)').matches);
document.body.classList.toggle('phone', phone);

const sc = scene(Number(params.get('at')) || 0.6);
const dpr = window.devicePixelRatio || 1;

const LETTER_CARDS = ['#fffaf0', TAKES[0].card, '#fffaf0', TAKES[1].card, TAKES[2].card, '#fffaf0', TAKES[3].card];
const word = document.querySelector('.wordmark');
[...'OVERDUB'].forEach((ch, i) => {
  const s = document.createElement('span');
  s.textContent = ch;
  s.setAttribute('aria-hidden', 'true');
  s.style.setProperty('--card', LETTER_CARDS[i]);
  s.style.setProperty('--ink', LETTER_CARDS[i] === '#fffaf0' ? '#2a2622' : '#fffaf0');
  s.style.setProperty('--rot', `${[-4, 3, -2, 5, -3, 2, -5][i]}deg`);
  s.style.setProperty('--dy', `${[1, -2, 2, 0, -1, 2, -2][i]}px`);
  word.append(s);
});

const takes = document.getElementById('takes');
for (let i = 0; i < 4; i++) {
  const d = document.createElement('span');
  d.className = i < 3 ? 'dot done' : 'dot current';
  d.textContent = i + 1;
  if (i < 3) d.style.setProperty('--card', TAKES[i].card);
  takes.append(d);
}

function fit(canvas, cssW, cssH) {
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  return canvas.getContext('2d');
}

function render() {
  const board = document.getElementById('board');
  const box = board.parentElement.getBoundingClientRect();
  const bc = fit(board, box.width, box.height);
  const K = (box.width / W) * dpr;
  bc.setTransform(K, 0, 0, (box.height / H) * dpr, 0, 0);
  drawBoard(bc, K, sc);

  const looper = document.getElementById('looper');
  const S = looper.getBoundingClientRect().height;
  const lc = fit(looper, S, S);
  lc.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawLooper(lc, S, sc);

  const icon = document.querySelector('#tray .icon');
  const ib = icon.getBoundingClientRect();
  const ic = fit(icon, ib.width, ib.height);
  const k = (ib.width / 110) * dpr;
  ic.setTransform(k, 0, 0, k, 0, (ib.height / 2) * dpr);
  drawPlank(ic, k, { type: 'plank', x: 55, y: 0, angle: -14, take: 3 });
}

render();
