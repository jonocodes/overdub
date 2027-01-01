// Board atmosphere: the blueprint backdrop, bevelled walls, light pools, the goal beacon and dust motes.
// Render only: nothing here reads or writes sim state.
import { W, H, WALL_H } from './sim.js';
import { calm } from './fx.js';
import { theme } from './themes/index.js';
import { rgba } from './themes/space.js';

const layers = new Map();
const lastKey = {};

/**
 * Paints a static layer through an offscreen cache once the same layer is asked for twice in a row at one scale.
 * While the scale keeps changing (the encore zoom) it stretches the cache it already has.
 */
export function layer(c, kind, key, paint) {
  const m = c.getTransform();
  const s = Math.hypot(m.a, m.b);
  const k = `${kind}|${s}|${key}`;
  const again = lastKey[kind] === k;
  lastKey[kind] = k;
  let img = layers.get(k);
  if (!img && !(again && s <= 2.01)) {
    const any = [...layers.keys()].findLast((old) => old.startsWith(kind + '|') && old.endsWith('|' + key));
    if (!any) return paint(c, s);
    img = layers.get(any);
  } else if (!img) {
    img = document.createElement('canvas');
    img.width = Math.ceil(W * s);
    img.height = Math.ceil(H * s);
    const g = img.getContext('2d');
    g.scale(s, s);
    paint(g, s);
    const mine = [...layers.keys()].filter((old) => old.startsWith(kind + '|'));
    if (mine.length > 1) layers.delete(mine[0]);
    layers.set(k, img);
  }
  c.drawImage(img, 0, 0, W, H);
}

export function lightCentre(lv) {
  const g = lv.goal;
  const mx = (lv.spout.x + g.x + g.w / 2) / 2;
  const my = (lv.spout.y + g.y + g.h / 2) / 2;
  return [(mx + W / 2) / 2, (my + H / 2) / 2];
}

function paintBackdrop(g, lv) {
  const C = theme.colors;
  const bg = g.createRadialGradient(W / 2, H * 0.4, 50, W / 2, H / 2, W * 0.75);
  bg.addColorStop(0, C.backdrop[0]);
  bg.addColorStop(1, C.backdrop[1]);
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  const [lx, ly] = lightCentre(lv);
  const glow = g.createRadialGradient(lx, ly, 0, lx, ly, 440);
  glow.addColorStop(0, C.backdropGlow[0]);
  glow.addColorStop(0.5, C.backdropGlow[1]);
  glow.addColorStop(1, C.backdropGlow[2]);
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);
  g.lineWidth = 1;
  for (let x = 0; x <= W; x += 20) {
    g.strokeStyle = x % 100 ? C.gridMinor : C.gridMajor;
    g.beginPath();
    g.moveTo(x + 0.5, 0);
    g.lineTo(x + 0.5, H);
    g.stroke();
  }
  for (let y = 0; y <= H; y += 20) {
    g.strokeStyle = y % 100 ? C.gridMinor : C.gridMajor;
    g.beginPath();
    g.moveTo(0, y + 0.5);
    g.lineTo(W, y + 0.5);
    g.stroke();
  }
  g.strokeStyle = C.gridCross;
  g.beginPath();
  for (let x = 100; x < W; x += 100) {
    for (let y = 100; y < H; y += 100) {
      g.moveTo(x - 3, y + 0.5);
      g.lineTo(x + 4, y + 0.5);
      g.moveTo(x + 0.5, y - 3);
      g.lineTo(x + 0.5, y + 4);
    }
  }
  g.stroke();
  const v = g.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, W * 0.66);
  v.addColorStop(0, rgba(C.vignette, 0));
  v.addColorStop(1, rgba(C.vignette, 0.6));
  g.fillStyle = v;
  g.fillRect(0, 0, W, H);
}

/** The blueprint, its light and vignette, and the walls' shadows and dark rims, which sit under every board piece. */
/** `statics(g)` paints extra never-moving pieces into the same cached layer, on top of the wall shadows. */
export function drawBackdrop(c, lv, thumb, statics = null, staticsKey = '') {
  const wd = wallWidth(thumb);
  layer(c, 'backdrop', `${theme.id}|${JSON.stringify([lv.spout, lv.goal, lv.walls, wd])}|${staticsKey}`, (g, s) => {
    paintBackdrop(g, lv);
    paintShade(g, lv.walls, wd, s);
    statics?.(g);
  });
}

const wallWidth = (thumb) => WALL_H * (thumb ? 5 : 2) + 2;

/** The unit normal of a segment that faces the light, which comes from the top left. */
function litNormal(ax, ay, bx, by) {
  const L = Math.hypot(bx - ax, by - ay) || 1;
  let nx = -(by - ay) / L;
  let ny = (bx - ax) / L;
  if (nx * -0.45 + ny * -0.9 < 0) {
    nx = -nx;
    ny = -ny;
  }
  return [nx, ny];
}

function strokeAll(g, walls, width, style) {
  g.lineWidth = width;
  g.strokeStyle = style;
  g.beginPath();
  for (const [ax, ay, bx, by] of walls) {
    g.moveTo(ax, ay);
    g.lineTo(bx, by);
  }
  g.stroke();
}

function paintShade(g, walls, wd, s) {
  const C = theme.colors;
  g.save();
  g.lineCap = 'round';
  g.shadowColor = rgba(C.wallShadow, 0.45);
  g.shadowBlur = 18 * s;
  strokeAll(g, walls, wd, C.wallRim);
  g.shadowColor = rgba(C.wallShadow, 0.6);
  g.shadowBlur = 5 * s;
  g.shadowOffsetX = 3 * s;
  g.shadowOffsetY = 5 * s;
  strokeAll(g, walls, wd + 2, C.wallRim);
  g.restore();
}

/** Wall bodies as lit tubes: a gradient across each wall and a highlight on the side facing the light. */
export function drawWalls(c, walls, thumb) {
  const C = theme.colors;
  const wd = wallWidth(thumb);
  c.save();
  c.lineCap = 'round';
  c.lineWidth = wd;
  for (const [ax, ay, bx, by] of walls) {
    const [nx, ny] = litNormal(ax, ay, bx, by);
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;
    const h = wd / 2;
    const body = c.createLinearGradient(mx + nx * h, my + ny * h, mx - nx * h, my - ny * h);
    body.addColorStop(0, C.wall[0]);
    body.addColorStop(0.4, C.wall[1]);
    body.addColorStop(1, C.wall[2]);
    c.strokeStyle = body;
    c.beginPath();
    c.moveTo(ax, ay);
    c.lineTo(bx, by);
    c.stroke();
  }
  c.strokeStyle = C.wallShine;
  c.lineWidth = Math.max(1, wd * 0.14);
  c.beginPath();
  for (const [ax, ay, bx, by] of walls) {
    const [nx, ny] = litNormal(ax, ay, bx, by);
    const o = wd * 0.24;
    c.moveTo(ax + nx * o, ay + ny * o);
    c.lineTo(bx + nx * o, by + ny * o);
  }
  c.stroke();
  c.restore();
}

const sprites = new Map();
function sprite(color) {
  if (!sprites.has(color)) {
    const S = 128;
    const cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const g = cv.getContext('2d');
    const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    const [r, gg, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
    for (const [at, a] of [[0, 1], [0.2, 0.6], [0.5, 0.2], [0.75, 0.06], [1, 0]]) gr.addColorStop(at, `rgba(${r},${gg},${b},${a})`);
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
    sprites.set(color, cv);
  }
  return sprites.get(color);
}

function glow(c, x, y, r, color, alpha) {
  c.globalAlpha = alpha;
  c.drawImage(sprite(color), x - r, y - r, r * 2, r * 2);
}

const MOTES = (() => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  return Array.from({ length: 70 }, () => ({ x: rnd() * W, y: rnd() * H, v: 4 + rnd() * 8, f: 0.2 + rnd() * 0.5, p: rnd() * 6.3, size: 0.7 + rnd() * 1.1 }));
})();

function beacon(c, g, near, now) {
  const GOAL_GREEN = theme.colors.goal;
  const k = 0.25 + 0.75 * near;
  c.globalAlpha = 0.12 + 0.2 * near;
  c.drawImage(sprite(GOAL_GREEN), g.x - 50, g.y - 50, g.w + 100, g.h + 100);
  const hgt = 110 + 70 * near;
  const top = g.y - hgt * 0.8;
  c.globalAlpha = 0.08 + 0.2 * near;
  c.drawImage(sprite(GOAL_GREEN), g.x - 10, g.y - hgt, g.w + 20, hgt * 2);
  const t = calm.matches ? 0 : now / 1000;
  c.fillStyle = theme.colors.goalSparks;
  for (let i = 0; i < 9; i++) {
    const rise = ((t * (0.18 + (i % 3) * 0.05) + i * 0.37) % 1);
    const x = g.x + 6 + ((i * 0.618) % 1) * (g.w - 12) + Math.sin(t * 1.3 + i) * 2;
    const y = g.y + g.h * 0.6 - rise * (g.h * 0.6 + (g.y - top) * 0.8);
    c.globalAlpha = k * 0.7 * Math.sin(rise * Math.PI);
    c.fillRect(x - 0.75, y - 0.75, 1.5, 1.5);
  }
}

/**
 * Lights the board: a pool around each marble in its take colour, the goal beacon (brighter as `near` goes 0 to 1)
 * and dust motes that only show inside the light. `lights` is [{ x, y, color, r, a }].
 */
export function drawAtmosphere(c, lv, lights, near, now = performance.now()) {
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (const l of lights) glow(c, l.x, l.y, l.r, l.color, l.a);
  beacon(c, lv.goal, near, now);
  const t = calm.matches ? 0 : now / 1000;
  const g = lv.goal;
  const all = lights.concat([{ x: g.x + g.w / 2, y: g.y + g.h / 2, r: 90 + 60 * near, a: 0.1 + 0.3 * near, color: theme.colors.goal }]);
  for (const m of MOTES) {
    const x = (m.x + Math.sin(t * m.f + m.p) * 10 + W) % W;
    const y = (((m.y - t * m.v) % H) + H) % H;
    let best = 0;
    let color = theme.colors.mote;
    for (const l of all) {
      const d2 = ((x - l.x) ** 2 + (y - l.y) ** 2) / (l.r * l.r);
      const b = d2 < 1 ? l.a * (1 - d2) : 0;
      if (b > best) {
        best = b;
        color = l.color;
      }
    }
    if (best < 0.02) continue;
    c.globalAlpha = Math.min(0.85, best * 3.5 * (0.6 + 0.4 * Math.sin(t * 2 + m.p)));
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, m.size, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

/** How close a marble at (x, y) is to the goal box, from 0 (far) to 1 (inside). */
export function goalNear(g, x, y) {
  const dx = Math.max(g.x - x, 0, x - g.x - g.w);
  const dy = Math.max(g.y - y, 0, y - g.y - g.h);
  const k = Math.max(0, 1 - Math.hypot(dx, dy) / 260);
  return k * k;
}
