import { drawBoard, plank, level, recs, TICK, TAKES, takeNow } from './board.js';
import { woodURL, pegboard, cork } from './tex.js';

const root = document.documentElement;
const phone = root.classList.contains('phone') || matchMedia('(max-height: 480px) and (orientation: landscape)').matches;
root.classList.toggle('phone', phone);
const dpr = window.devicePixelRatio || 1;

const css = {
  '--tex-maple': woodURL('maple', 320, 120, 4),
  '--tex-maple2': woodURL('maple', 320, 120, 8),
  '--tex-walnut': woodURL('walnut', 480, 160, 2),
  '--tex-oak': woodURL('oak', 420, 420, 6, { warp: 30 }),
  '--tex-peg': pegboard(),
  '--tex-cork': cork(),
};
for (const [k, v] of Object.entries(css)) root.style.setProperty(k, `url(${v})`);
TAKES.forEach((t, i) => {
  root.style.setProperty(`--take${i + 1}`, t.stain);
  root.style.setProperty(`--take${i + 1}-glass`, t.glass);
});

drawBoard(document.getElementById('board'), dpr, phone ? 1.3 : 1);

document.getElementById('hint').textContent = level.hint;

const takes = document.getElementById('takes');
for (let i = 0; i < level.takes; i++) {
  const d = document.createElement('span');
  d.className = 'dot' + (i < takeNow ? ' done' : ' now');
  d.style.setProperty('--c', TAKES[i].stain);
  d.textContent = i + 1;
  takes.append(d);
}

const stains = document.getElementById('stains');
TAKES.forEach((t, i) => {
  const d = document.createElement('div');
  d.className = 'chip' + (i === takeNow ? ' now' : '');
  d.style.setProperty('--c', t.stain);
  d.style.setProperty('--r', `${[-2, 1.5, -1, 2][i]}deg`);
  d.innerHTML = `<small>${t.name}</small>${i < takeNow ? `ghost ${i + 1}` : 'take 4'}`;
  stains.append(d);
});

function looper(cv, size) {
  cv.width = cv.height = size * dpr;
  cv.style.width = cv.style.height = `${size}px`;
  const c = cv.getContext('2d');
  c.scale(dpr, dpr);
  const m = size / 2;
  const R0 = m - 3;
  const sh = c.createRadialGradient(m + 3, m + 4, R0 * 0.8, m + 3, m + 4, R0 + 4);
  sh.addColorStop(0, 'rgba(30,12,0,0.5)');
  sh.addColorStop(1, 'rgba(30,12,0,0)');
  c.fillStyle = sh;
  c.fillRect(0, 0, size, size);
  const g = c.createRadialGradient(m - R0 * 0.4, m - R0 * 0.5, 0, m, m, R0);
  g.addColorStop(0, '#ecc994');
  g.addColorStop(0.6, '#c3894e');
  g.addColorStop(1, '#7a4a22');
  c.fillStyle = g;
  c.beginPath();
  c.arc(m, m, R0, 0, Math.PI * 2);
  c.fill();
  c.lineWidth = 0.5;
  for (let r = 3; r < R0; r += 1.6) {
    c.strokeStyle = `rgba(${r % 3 < 1.6 ? '80,40,10,0.18' : '255,235,200,0.12'})`;
    c.beginPath();
    c.arc(m, m, r, 0, Math.PI * 2);
    c.stroke();
  }
  const live = recs[takeNow];
  const p = TICK / live.ticks;
  const a0 = -Math.PI / 2;
  const w = size * 0.075;
  const radii = [0.86, 0.7, 0.54, 0.38].map((f) => f * R0);
  radii.forEach((r, i) => {
    c.lineCap = 'butt';
    c.strokeStyle = 'rgba(40,18,4,0.55)';
    c.lineWidth = w + 1.5;
    c.beginPath();
    c.arc(m, m, r, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = 'rgba(255,230,190,0.25)';
    c.lineWidth = 0.8;
    c.beginPath();
    c.arc(m, m, r + w / 2 + 0.8, Math.PI * 0.1, Math.PI * 0.9);
    c.stroke();
    const from = i < takeNow ? live.armedAt[i] / live.ticks : 0;
    c.lineWidth = w;
    c.strokeStyle = 'rgba(40,18,4,0.35)';
    c.beginPath();
    c.arc(m, m, r, a0 + from * Math.PI * 2, a0 + Math.PI * 2);
    c.stroke();
    c.strokeStyle = TAKES[i].stain;
    c.shadowColor = TAKES[i].glass;
    c.shadowBlur = i < takeNow ? 3 : 0;
    c.beginPath();
    c.arc(m, m, r, a0 + from * Math.PI * 2, a0 + p * Math.PI * 2);
    c.stroke();
    c.shadowBlur = 0;
  });
  const ang = a0 + p * Math.PI * 2;
  c.save();
  c.shadowColor = 'rgba(30,12,0,0.6)';
  c.shadowBlur = 3;
  c.shadowOffsetX = 1.5;
  c.shadowOffsetY = 2;
  c.strokeStyle = '#e8c36a';
  c.lineWidth = Math.max(1.6, size * 0.022);
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(m, m);
  c.lineTo(m + Math.cos(ang) * (R0 - 1), m + Math.sin(ang) * (R0 - 1));
  c.stroke();
  const hub = c.createRadialGradient(m - 2, m - 2, 0, m, m, size * 0.11);
  hub.addColorStop(0, '#fff3c0');
  hub.addColorStop(0.5, '#cf9f3d');
  hub.addColorStop(1, '#6b4a12');
  c.fillStyle = hub;
  c.beginPath();
  c.arc(m, m, size * 0.1, 0, Math.PI * 2);
  c.fill();
  c.restore();
}
looper(document.getElementById('looper'), phone ? 58 : 80);

const icon = document.getElementById('icon-plank');
const iw = phone ? 76 : 104, ih = phone ? 26 : 34;
icon.width = iw * dpr;
icon.height = ih * dpr;
icon.style.width = `${iw}px`;
icon.style.height = `${ih}px`;
const ic = icon.getContext('2d');
ic.scale(dpr, dpr);
const s = iw / 104;
ic.scale(s, s);
plank(ic, { type: 'plank', x: 50, y: 15, angle: -8 }, takeNow, { icon: true });
