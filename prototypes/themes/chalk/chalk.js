// Chalk material: seeded wobble, strand strokes, grain, slate and wood textures.

export const HAND = '"Chalkduster", "Chalkboard SE", "Segoe Print", "Bradley Hand", "TeX Gyre Chorus", "URW Chancery L", "Apple Chancery", cursive';
export const BLOCK = '"Chalkduster", "Chalkboard SE", "TeX Gyre Adventor", "Avenir Next", "Futura", "Century Gothic", sans-serif';

export const CHALK = {
  white: '#f3f1e7',
  dim: 'rgba(243,241,231,0.55)',
  takes: ['#8fd3f4', '#f7a1c4', '#f6d36d', '#b6e68e'],
  takeNames: ['sky', 'rose', 'marigold', 'lime'],
};

export function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedOf(...n) {
  let h = 2166136261;
  for (const v of n) {
    h ^= Math.round(v * 97) | 0;
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Resamples a polyline into a hand-drawn wobble that is the same every frame for the same seed. */
export function wobble(pts, seed, { amp = 1.2, step = 7, overshoot = 0 } = {}) {
  const r = rng(seed);
  const ph1 = r() * 6.28;
  const ph2 = r() * 6.28;
  const f1 = 0.018 + r() * 0.02;
  const f2 = 0.07 + r() * 0.05;
  const out = [];
  let dist = 0;
  const p = pts.slice();
  if (overshoot && p.length >= 2) {
    const [ax, ay] = p[0];
    const [bx, by] = p[1];
    const L = Math.hypot(bx - ax, by - ay) || 1;
    p[0] = [ax - ((bx - ax) / L) * overshoot * r(), ay - ((by - ay) / L) * overshoot * r()];
    const n = p.length - 1;
    const [cx, cy] = p[n - 1];
    const [dx, dy] = p[n];
    const M = Math.hypot(dx - cx, dy - cy) || 1;
    p[n] = [dx + ((dx - cx) / M) * overshoot * r(), dy + ((dy - cy) / M) * overshoot * r()];
  }
  for (let i = 0; i < p.length - 1; i++) {
    const [ax, ay] = p[i];
    const [bx, by] = p[i + 1];
    const L = Math.hypot(bx - ax, by - ay);
    const nx = -(by - ay) / (L || 1);
    const ny = (bx - ax) / (L || 1);
    const k = Math.max(1, Math.ceil(L / step));
    for (let j = i === 0 ? 0 : 1; j <= k; j++) {
      const f = j / k;
      const d = dist + L * f;
      const off = amp * (0.65 * Math.sin(d * f1 + ph1) + 0.35 * Math.sin(d * f2 + ph2));
      out.push([ax + (bx - ax) * f + nx * off, ay + (by - ay) * f + ny * off]);
    }
    dist += L;
  }
  return out;
}

function path(c, pts) {
  c.beginPath();
  c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
}

/** A chalk stroke: several thin strands spread across the stick's width, each with its own pressure. */
export function stroke(c, pts, { color = CHALK.white, width = 3, seed = 1, strands = 3, alpha = 0.92, amp = 1, overshoot = 2 } = {}) {
  const r = rng(seed);
  c.save();
  c.strokeStyle = color;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  for (let s = 0; s < strands; s++) {
    const w = wobble(pts, seed + s * 131, { amp, overshoot });
    const spread = (r() - 0.5) * width * 0.55;
    const [ax, ay] = pts[0];
    const [bx, by] = pts[pts.length - 1];
    const L = Math.hypot(bx - ax, by - ay) || 1;
    const nx = (-(by - ay) / L) * spread;
    const ny = ((bx - ax) / L) * spread;
    c.globalAlpha = alpha * (0.55 + r() * 0.45);
    c.lineWidth = Math.max(0.8, (width / strands) * (1.2 + r() * 0.8));
    path(c, w.map(([x, y]) => [x + nx, y + ny]));
    c.stroke();
  }
  c.restore();
}

export function line(c, ax, ay, bx, by, o = {}) {
  stroke(c, [[ax, ay], [bx, by]], { seed: seedOf(ax, ay, bx, by), ...o });
}

export function circlePts(x, y, r, a0 = 0, a1 = Math.PI * 2, step = 0.18) {
  const pts = [];
  const n = Math.max(3, Math.ceil(Math.abs(a1 - a0) / step));
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
  }
  return pts;
}

/** A hand-drawn circle that starts and ends a little past itself, the way a quick chalk loop does. */
export function circle(c, x, y, r, o = {}) {
  const seed = o.seed ?? seedOf(x, y, r);
  const a0 = rng(seed)() * 6.28;
  stroke(c, circlePts(x, y, r, a0, a0 + Math.PI * 2 + 0.35), { amp: 0.6, overshoot: 0, seed, ...o });
}

export function dashedCircle(c, x, y, r, { dashes = 9, fill = 0.55, ...o } = {}) {
  const seed = o.seed ?? seedOf(x, y, r);
  const a0 = rng(seed)() * 6.28;
  for (let i = 0; i < dashes; i++) {
    const a = a0 + (i / dashes) * Math.PI * 2;
    stroke(c, circlePts(x, y, r, a, a + ((Math.PI * 2) / dashes) * fill, 0.12), { amp: 0.3, overshoot: 0, strands: 2, seed: seed + i, ...o });
  }
}

/** Parallel chalk hatching clipped to `clip` (called with the context to build the clip path). */
export function hatch(c, clip, box, { angle = -0.8, gap = 4, color = CHALK.white, width = 1.2, alpha = 0.6, seed = 7 } = {}) {
  c.save();
  clip(c);
  c.clip();
  const r = rng(seed);
  const [x, y, w, h] = box;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const R = Math.hypot(w, h) / 2 + 4;
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  c.strokeStyle = color;
  c.lineCap = 'round';
  for (let d = -R; d <= R; d += gap) {
    const j = (r() - 0.5) * gap * 0.5;
    c.globalAlpha = alpha * (0.5 + r() * 0.5);
    c.lineWidth = width * (0.7 + r() * 0.6);
    c.beginPath();
    c.moveTo(cx - ux * R - uy * (d + j), cy - uy * R + ux * (d + j));
    c.lineTo(cx + ux * R - uy * (d + j + 1), cy + uy * R + ux * (d + j + 1));
    c.stroke();
  }
  c.restore();
}

export function arrowHead(c, x, y, ang, size = 7, o = {}) {
  const a1 = ang + Math.PI - 0.5;
  const a2 = ang + Math.PI + 0.5;
  stroke(c, [[x + Math.cos(a1) * size, y + Math.sin(a1) * size], [x, y], [x + Math.cos(a2) * size, y + Math.sin(a2) * size]], { amp: 0.3, overshoot: 0, strands: 2, seed: seedOf(x, y), ...o });
}

/** A curved annotation arrow from (ax, ay) to (bx, by) bowing by `bend`. */
export function curvedArrow(c, ax, ay, bx, by, bend = 30, o = {}) {
  const mx = (ax + bx) / 2;
  const my = (ay + by) / 2;
  const L = Math.hypot(bx - ax, by - ay) || 1;
  const qx = mx + (-(by - ay) / L) * bend;
  const qy = my + ((bx - ax) / L) * bend;
  const pts = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    pts.push([(1 - t) * (1 - t) * ax + 2 * (1 - t) * t * qx + t * t * bx, (1 - t) * (1 - t) * ay + 2 * (1 - t) * t * qy + t * t * by]);
  }
  stroke(c, pts, { width: 1.6, strands: 2, amp: 0.5, overshoot: 0, ...o });
  arrowHead(c, bx, by, Math.atan2(by - qy, bx - qx), 7, o);
}

export function write(c, text, x, y, { size = 16, color = CHALK.white, font = HAND, align = 'left', alpha = 0.95, rot = 0, weight = '' } = {}) {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.font = `${weight} ${size}px ${font}`;
  c.textAlign = align;
  c.textBaseline = 'alphabetic';
  c.fillStyle = color;
  c.globalAlpha = alpha * 0.35;
  c.fillText(text, 0.7, 0.5);
  c.globalAlpha = alpha;
  c.fillText(text, 0, 0);
  c.restore();
}

/** Knocks speckled holes out of a chalk layer, so strokes read as powder on a rough surface. */
export function grain(c, w, h, seed = 3, density = 0.42) {
  const key = `${w}x${h}:${seed}:${density}`;
  if (!grain.cache.has(key)) {
    const g = document.createElement('canvas');
    g.width = w;
    g.height = h;
    const gc = g.getContext('2d');
    const img = gc.createImageData(w, h);
    const r = rng(seed);
    for (let i = 0; i < w * h; i++) {
      const v = r();
      const streak = Math.sin((i % w) * 0.9 + Math.floor(i / w) * 0.13) * 0.08;
      img.data[i * 4 + 3] = v + streak < density ? Math.floor(120 + r() * 135) : v < density + 0.18 ? 60 : 0;
    }
    gc.putImageData(img, 0, 0);
    grain.cache.set(key, g);
  }
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'destination-out';
  c.drawImage(grain.cache.get(key), 0, 0);
  c.restore();
}
grain.cache = new Map();

/** Dusty slate: mottled green-black with faint erased swirls. Returns a canvas of w x h device pixels. */
export function slate(w, h, seed = 11) {
  const s = document.createElement('canvas');
  s.width = w;
  s.height = h;
  const c = s.getContext('2d');
  const r = rng(seed);
  const base = c.createLinearGradient(0, 0, w * 0.3, h);
  base.addColorStop(0, '#2f4a40');
  base.addColorStop(0.5, '#2a433a');
  base.addColorStop(1, '#253c34');
  c.fillStyle = base;
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 38; i++) {
    const x = r() * w;
    const y = r() * h;
    const rad = (0.08 + r() * 0.25) * Math.max(w, h);
    const g = c.createRadialGradient(x, y, 0, x, y, rad);
    const light = r() < 0.55;
    g.addColorStop(0, light ? `rgba(210,230,215,${0.015 + r() * 0.03})` : `rgba(8,20,16,${0.04 + r() * 0.06})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
  const k = Math.max(w, h) / 900;
  c.lineCap = 'round';
  for (let i = 0; i < 14; i++) {
    const x = r() * w;
    const y = r() * h;
    const rad = (60 + r() * 160) * k;
    const a0 = r() * 6.28;
    c.strokeStyle = `rgba(225,235,225,${0.018 + r() * 0.025})`;
    c.lineWidth = (28 + r() * 40) * k;
    c.beginPath();
    for (let j = 0; j < 3; j++) c.arc(x + j * 9 * k, y + j * 5 * k, rad, a0, a0 + 1.2 + r() * 1.4);
    c.stroke();
  }
  const img = c.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * 14;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
    if (r() < 0.004) {
      img.data[i] += 40;
      img.data[i + 1] += 42;
      img.data[i + 2] += 38;
    }
  }
  c.putImageData(img, 0, 0);
  return s;
}

/** Warm oak with wavy grain and a few knots. `vertical` runs the grain top to bottom. */
export function wood(w, h, seed = 5, vertical = false) {
  const s = document.createElement('canvas');
  s.width = w;
  s.height = h;
  const c = s.getContext('2d');
  const r = rng(seed);
  const L = vertical ? h : w;
  const A = vertical ? w : h;
  c.fillStyle = '#8a5a33';
  c.fillRect(0, 0, w, h);
  const img = c.getImageData(0, 0, w, h);
  const knots = Array.from({ length: Math.max(1, Math.round(L / 380)) }, () => [r() * L, r() * A, 8 + r() * 14]);
  const ph = r() * 10;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = vertical ? y : x;
      const v = vertical ? x : y;
      let warp = Math.sin(u * 0.006 + ph) * 9 + Math.sin(u * 0.021 + v * 0.05) * 2.5;
      for (const [kx, ky, kr] of knots) {
        const d = Math.hypot(u - kx, (v - ky) * 2.2);
        warp += (kr * kr * 3) / (d * d + kr * 4) * Math.sign(v - ky || 1);
      }
      const ring = Math.sin((v + warp) * 0.55) * 0.5 + 0.5;
      const fine = Math.sin((v + warp * 1.3) * 2.3 + u * 0.002) * 0.5 + 0.5;
      const t = 0.62 + ring * ring * 0.28 + fine * 0.08 + (r() - 0.5) * 0.05;
      const i = (y * w + x) * 4;
      img.data[i] = 150 * t;
      img.data[i + 1] = 96 * t;
      img.data[i + 2] = 55 * t;
      img.data[i + 3] = 255;
    }
  }
  c.putImageData(img, 0, 0);
  return s;
}
