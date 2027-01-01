import { theme } from './themes/index.js';

const particles = [];
let spawned = 0;
const add = (p) => {
  spawned++;
  particles.push(p);
};
let shake = 0;
let flash = 0;
let flashColor = null;
export const calm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

export function sparks(x, y, color, n = 8, speed = 160) {
  if (calm.matches) n = Math.ceil(n / 2);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.4 + Math.random() * 0.8);
    add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.3, life: 0.35 + Math.random() * 0.25, age: 0, color, size: 1.5 + Math.random() * 1.5, g: 400, kind: 'spark' });
  }
}

export function confetti(x, y, colors, n = 70) {
  if (calm.matches) n = Math.round(n / 4);
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
    const v = 250 + Math.random() * 350;
    add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1.4 + Math.random() * 0.8, age: 0, color: colors[i % colors.length], size: 3 + Math.random() * 3, g: 520, kind: 'confetti', spin: Math.random() * 10, rot: Math.random() * 6 });
  }
}

/** Soft clouds that swell and drift up, for a ghost being muted. */
export function puff(x, y, color, n = 7) {
  if (calm.matches) n = Math.ceil(n / 2);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    particles.push({ x: x + Math.cos(a) * 4, y: y + Math.sin(a) * 4, vx: Math.cos(a) * 28, vy: Math.sin(a) * 18 - 30, life: 0.7 + Math.random() * 0.3, age: 0, color, size: 7 + Math.random() * 4, g: -20, kind: 'puff' });
  }
}

export function ring(x, y, color, radius = 40) {
  add({ x, y, vx: 0, vy: 0, life: 0.45, age: 0, color, size: radius, g: 0, kind: 'ring' });
}

let hapticGate = () => false;
/** Decides when the phone may buzz (the game passes "playing, with sound on"). */
export const gateHaptics = (fn) => (hapticGate = fn);

/** A short vibration on phones that have it; `pattern` is milliseconds, or on/off milliseconds. */
export function buzz(pattern) {
  if (calm.matches || !hapticGate() || typeof navigator === 'undefined' || !navigator.vibrate) return;
  navigator.vibrate(pattern);
}

export function kick(amount, color = theme.colors.flash, flashAmount = 0) {
  if (calm.matches) return;
  buzz(Math.round(amount * 4));
  shake = Math.max(shake, amount);
  if (flashAmount > flash) {
    flash = flashAmount;
    flashColor = color;
  }
}

export function clearFx() {
  particles.length = 0;
  shake = 0;
  flash = 0;
}

export function stepFx(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.age += dt;
    if (p.age >= p.life) {
      particles.splice(i, 1);
      continue;
    }
    p.vy += p.g * dt;
    if (p.kind === 'confetti') {
      p.vx *= 0.985;
      p.vy *= 0.985;
      p.rot += p.spin * dt;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  shake *= Math.pow(0.002, dt);
  flash *= Math.pow(0.01, dt);
  if (shake < 0.2) shake = 0;
  if (flash < 0.01) flash = 0;
}

export function fxState() {
  return { shake, flash, particles: particles.length, spawned };
}

export function shakeOffset() {
  if (!shake) return [0, 0];
  return [(Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 2];
}

export function drawFx(c, w, h) {
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (const p of particles) {
    const k = 1 - p.age / p.life;
    c.globalAlpha = p.kind === 'confetti' ? Math.min(1, k * 2) : k;
    if (p.kind === 'ring') {
      c.strokeStyle = p.color;
      c.lineWidth = 3 * k;
      c.beginPath();
      c.arc(p.x, p.y, p.size * (1 - k * k) + 6, 0, Math.PI * 2);
      c.stroke();
    } else if (p.kind === 'puff') {
      c.globalAlpha = k * 0.35;
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(p.x, p.y, p.size * (1.8 - k), 0, Math.PI * 2);
      c.fill();
    } else if (p.kind === 'confetti') {
      c.globalCompositeOperation = 'source-over';
      c.save();
      c.translate(p.x, p.y);
      c.rotate(p.rot);
      c.fillStyle = p.color;
      c.fillRect(-p.size / 2, -p.size / 4, p.size, (p.size / 2) * Math.abs(Math.cos(p.rot * 1.7)) + 1);
      c.restore();
      c.globalCompositeOperation = 'lighter';
    } else {
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(p.x, p.y, p.size * (0.5 + k * 0.5), 0, Math.PI * 2);
      c.fill();
    }
  }
  c.restore();
  if (flash) {
    c.save();
    c.globalAlpha = flash * 0.35;
    c.fillStyle = flashColor;
    c.fillRect(0, 0, w, h);
    c.restore();
  }
}
