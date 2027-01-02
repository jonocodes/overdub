// The theme seam: a registry of visual themes and the active one. Render only, so nothing here reaches the sim.
import space from './space.js';
import steampunk from './steampunk.js';
import studio from './studio.js';
import chalk from './chalk.js';
import testMono from './test-mono.js';

const KEY = 'overdub.theme';
const registry = new Map();
const listeners = [];

/** The active theme, already merged over 'space', so every colour and hook is present. */
export let theme = null;

/** Adds a theme. Anything it leaves out (colours, fonts, hooks, sound kit fields) falls back to 'space'. */
export function registerTheme(t) {
  const base = registry.get('space');
  registry.set(t.id, base ? { ...t, colors: { ...base.colors, ...t.colors }, draw: { ...base.draw, ...t.draw }, sound: { ...base.sound, ...t.sound } } : t);
}

const asked = new URLSearchParams(location.search).get('theme');

/** Themes for the picker: a hidden one only when the URL asks for it (`?theme=<id>`) or it's the active one. */
export const themeList = () => [...registry.values()].filter((t) => !t.hidden || t.id === asked || t.id === theme?.id);

const kebab = (s) => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

function apply(t) {
  theme = t;
  const body = document.body;
  for (const c of [...body.classList]) if (c.startsWith('theme-')) body.classList.remove(c);
  body.classList.add(`theme-${t.id}`);
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries(t.colors)) {
    if (typeof v === 'string') root.setProperty(`--board-${kebab(k)}`, v);
    else if (Array.isArray(v)) v.forEach((c, i) => typeof c === 'string' && root.setProperty(`--board-${kebab(k)}-${i + 1}`, c));
  }
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.colors.page);
}

/** Switches theme now; `remember` keeps the choice for next time. Listeners flush their caches and redraw. */
export function setTheme(id, remember = true) {
  const t = registry.get(id);
  if (!t) return false;
  if (remember) {
    try {
      localStorage.setItem(KEY, id);
    } catch {}
  }
  if (t === theme) return true;
  apply(t);
  for (const fn of listeners) fn(t);
  return true;
}

export const onThemeChange = (fn) => listeners.push(fn);

/** `?theme=<id>` wins over the stored choice, without replacing it. */
function initial() {
  if (registry.has(asked)) return asked;
  try {
    const stored = localStorage.getItem(KEY);
    if (registry.has(stored)) return stored;
  } catch {}
  return 'space';
}

registerTheme(space);
registerTheme(steampunk);
registerTheme(studio);
registerTheme(chalk);
registerTheme(testMono);
apply(registry.get(initial()));
