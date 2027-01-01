// Colour-vision check: simulates protanopia, deuteranopia and tritanopia (Machado et al. 2009, full severity)
// on each theme's take colours and the live marble, and reports the closest pair by CIEDE2000.
// Usage: node tools/cvd.mjs [url]   (exits 1 if any pair falls under MIN_DE)
import { execSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const MIN_DE = 12;

const MACHADO = {
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
export const VISIONS = ['normal', ...Object.keys(MACHADO)];

const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const clamp = (v) => Math.min(1, Math.max(0, v));

/** `hex` as linear RGB 0..1, as seen with `vision`. */
export function simulate(hex, vision = 'normal') {
  const n = parseInt(hex.slice(1), 16);
  const rgb = [n >> 16, (n >> 8) & 255, n & 255].map((v) => toLinear(v / 255));
  const m = MACHADO[vision];
  return m ? m.map((row) => clamp(row[0] * rgb[0] + row[1] * rgb[1] + row[2] * rgb[2])) : rgb;
}

function lab([r, g, b]) {
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const x = f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047);
  const y = f(0.2126729 * r + 0.7151522 * g + 0.072175 * b);
  const z = f((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** CIEDE2000 between two CIELAB colours. */
export function deltaE([L1, a1, b1], [L2, a2, b2]) {
  const rad = Math.PI / 180;
  const Cbar = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cbar ** 7 / (Cbar ** 7 + 25 ** 7)));
  const ap1 = a1 * (1 + G), ap2 = a2 * (1 + G);
  const C1 = Math.hypot(ap1, b1), C2 = Math.hypot(ap2, b2);
  const hue = (a, b) => (a === 0 && b === 0 ? 0 : (Math.atan2(b, a) / rad + 360) % 360);
  const h1 = hue(ap1, b1), h2 = hue(ap2, b2);
  const dL = L2 - L1, dC = C2 - C1;
  let dh = 0;
  if (C1 * C2) dh = Math.abs(h2 - h1) <= 180 ? h2 - h1 : h2 - h1 > 180 ? h2 - h1 - 360 : h2 - h1 + 360;
  const dH = 2 * Math.sqrt(C1 * C2) * Math.sin((dh / 2) * rad);
  const Lbar = (L1 + L2) / 2, Cb = (C1 + C2) / 2;
  let hbar = h1 + h2;
  if (C1 * C2) hbar = Math.abs(h1 - h2) <= 180 ? hbar / 2 : hbar < 360 ? (hbar + 360) / 2 : (hbar - 360) / 2;
  const T = 1 - 0.17 * Math.cos((hbar - 30) * rad) + 0.24 * Math.cos(2 * hbar * rad) + 0.32 * Math.cos((3 * hbar + 6) * rad) - 0.2 * Math.cos((4 * hbar - 63) * rad);
  const SL = 1 + (0.015 * (Lbar - 50) ** 2) / Math.sqrt(20 + (Lbar - 50) ** 2);
  const SC = 1 + 0.045 * Cb, SH = 1 + 0.015 * Cb * T;
  const RT = -2 * Math.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((hbar - 275) / 25) ** 2)) * rad);
  return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH));
}

/** The closest pair among `colors` ({name: hex}) for each vision: [{vision, a, b, de}]. */
export function closest(colors) {
  const names = Object.keys(colors);
  return VISIONS.map((vision) => {
    const seen = Object.fromEntries(names.map((n) => [n, lab(simulate(colors[n], vision))]));
    let best = { vision, de: Infinity };
    for (let i = 0; i < names.length; i++)
      for (let j = i + 1; j < names.length; j++) {
        const de = deltaE(seen[names[i]], seen[names[j]]);
        if (de < best.de) best = { vision, a: names[i], b: names[j], de };
      }
    return best;
  });
}

/** The colours a theme tells marbles apart by: one per take, plus the live marble. */
export const marbleColors = (c) => ({ ...Object.fromEntries(c.takes.map((hex, i) => [`take ${i + 1}`, hex])), live: c.live });

/** Every listed theme's marble colours, read from the running game. */
export const themeColors = (page) =>
  page.evaluate(async () => {
    const { themeList } = await import('./src/themes/index.js');
    return themeList().map((t) => ({ id: t.id, takes: t.colors.takes, live: t.colors.live }));
  });

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pw = process.env.PLAYWRIGHT_CORE || execSync('ls -d /nix/store/*-playwright-test-*/lib/node_modules/playwright-core | tail -1').toString().trim();
  const chrome = process.env.CHROME || execSync('ls -d /nix/store/*-playwright-chromium/chrome-linux64/chrome | tail -1').toString().trim();
  const { chromium } = await import(`${pw}/index.mjs`);
  const browser = await chromium.launch({ executablePath: chrome });
  const page = await browser.newPage();
  await page.goto(process.argv[2] || 'http://127.0.0.1:8123/');
  await page.waitForFunction(() => window.game);
  let bad = 0;
  for (const t of await themeColors(page)) {
    const row = closest(marbleColors(t)).map((p) => {
      if (p.de < MIN_DE) bad++;
      return `${p.vision} ${p.de.toFixed(1)}${p.de < MIN_DE ? '!' : ''} (${p.a}/${p.b})`;
    });
    console.log(`${t.id.padEnd(10)} ${row.join('  ')}`);
  }
  await browser.close();
  console.log(bad ? `${bad} pair(s) closer than ΔE2000 ${MIN_DE}` : `every pair at least ΔE2000 ${MIN_DE} apart`);
  process.exit(bad ? 1 : 0);
}
