// Procedural workshop materials: wood, pegboard, cork, pencil grain.

function hash(x, y, s) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function vnoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x, y, s, oct = 4) {
  let f = 0, amp = 0.5, norm = 0;
  for (let i = 0; i < oct; i++) {
    f += vnoise(x, y, s + i * 17) * amp;
    norm += amp;
    x *= 2.03; y *= 2.03; amp *= 0.5;
  }
  return f / norm;
}

const mix = (a, b, t) => a + (b - a) * t;

/** Grain runs along x. `scale` lets a hi-dpi texture keep the same figure. */
export function wood(w, h, o) {
  const { base, dark, light = base, rings = 0.06, warp = 30, figure = 0.5, fibre = 0.12, contrast = 0.7, seed = 1, scale = 1, knots = 0 } = o;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  const img = g.createImageData(w, h);
  const d = img.data;
  const ks = [];
  for (let k = 0; k < knots; k++) ks.push([hash(k, 3, seed) * w / scale, hash(k, 9, seed) * h / scale, 8 + hash(k, 5, seed) * 14]);
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const x = px / scale, y = py / scale;
      let yy = y + fbm(x * 0.0025, y * 0.01, seed, 4) * warp + Math.sin(x * 0.004 + y * 0.002) * warp * 0.3;
      for (const [kx, ky, kr] of ks) {
        const dx = (x - kx) * 0.35, dy = y - ky;
        const dd = dx * dx + dy * dy;
        yy += (kr * kr * 2.2 * Math.sign(dy || 1)) / (Math.sqrt(dd) + kr) * Math.exp(-dd / (kr * kr * 30));
      }
      const r = yy * rings;
      let t = r - Math.floor(r);
      t = Math.pow(Math.min(t, 1 - t) * 2, 5) * 0.85 + Math.pow(t, 8) * 0.6;
      const fib = vnoise(x * 0.04, y * 1.3, seed + 5) * 0.6 + vnoise(x * 0.11, y * 2.7, seed + 7) * 0.4;
      const fig = fbm(x * 0.006, y * 0.03, seed + 11, 3);
      const k = Math.min(1, t * contrast + (fib - 0.5) * fibre * 2 + (fig - 0.5) * figure);
      const lt = Math.max(0, (fig - 0.55) * 1.6);
      const i = (py * w + px) * 4;
      for (let c = 0; c < 3; c++) {
        let v = k >= 0 ? mix(base[c], dark[c], k) : mix(base[c], light[c], -k);
        v = mix(v, light[c], lt * 0.5);
        d[i + c] = v;
      }
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return cv;
}

export const WOODS = {
  birch: { base: [230, 210, 170], dark: [196, 160, 112], light: [244, 228, 196], rings: 0.028, warp: 60, figure: 0.55, fibre: 0.1, contrast: 0.42 },
  walnut: { base: [104, 66, 40], dark: [56, 32, 18], light: [138, 92, 58], rings: 0.11, warp: 14, figure: 0.5, fibre: 0.35, contrast: 0.8 },
  maple: { base: [222, 186, 132], dark: [180, 132, 80], light: [240, 212, 166], rings: 0.07, warp: 22, figure: 0.45, fibre: 0.22, contrast: 0.5 },
  oak: { base: [150, 104, 60], dark: [92, 58, 30], light: [180, 134, 86], rings: 0.09, warp: 18, figure: 0.5, fibre: 0.4, contrast: 0.75 },
  pale: { base: [236, 220, 190], dark: [190, 160, 120], light: [250, 240, 220], rings: 0.1, warp: 12, figure: 0.3, fibre: 0.35, contrast: 0.55 },
};

export function woodURL(kind, w, h, seed = 1, extra = {}) {
  return wood(w, h, { ...WOODS[kind], seed, ...extra }).toDataURL();
}

export function pegboard(w = 48, h = 48) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  const img = g.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const n = hash(i % w, (i / w) | 0, 41) * 0.5 + vnoise((i % w) * 0.3, ((i / w) | 0) * 0.3, 3) * 0.5;
    img.data[i * 4] = 122 + n * 22;
    img.data[i * 4 + 1] = 86 + n * 16;
    img.data[i * 4 + 2] = 54 + n * 12;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const cx = w / 2, cy = h / 2;
  const sh = g.createRadialGradient(cx + 1.5, cy + 2, 0, cx + 1.5, cy + 2, 8);
  sh.addColorStop(0, 'rgba(30,15,5,0.55)');
  sh.addColorStop(1, 'rgba(30,15,5,0)');
  g.fillStyle = sh;
  g.beginPath(); g.arc(cx + 1.5, cy + 2, 8, 0, 7); g.fill();
  g.fillStyle = '#1b0f07';
  g.beginPath(); g.arc(cx, cy, 4.2, 0, 7); g.fill();
  g.strokeStyle = 'rgba(255,220,170,0.25)';
  g.lineWidth = 1;
  g.beginPath(); g.arc(cx, cy, 4.8, Math.PI * 0.1, Math.PI * 0.9); g.stroke();
  return cv.toDataURL();
}

export function cork(w = 160, h = 160) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const n = vnoise(x * 0.5, y * 0.5, 9) * 0.5 + hash(x, y, 2) * 0.3 + fbm(x * 0.05, y * 0.05, 4, 3) * 0.4;
    const i = (y * w + x) * 4;
    img.data[i] = 150 + n * 60; img.data[i + 1] = 104 + n * 46; img.data[i + 2] = 62 + n * 30; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return cv.toDataURL();
}

/** Coloured-pencil grain: a speckled tile used as a strokeStyle. */
export function pencilGrain(color, seed = 1) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  g.fillStyle = color;
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const a = hash(x, y, seed) * 0.6 + vnoise(x * 0.5, y * 0.5, seed) * 0.5;
    if (a > 0.42) { g.globalAlpha = Math.min(1, (a - 0.3) * 1.3); g.fillRect(x, y, 1, 1); }
  }
  return cv;
}

export { hash, vnoise };
