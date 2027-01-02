// Frame-time check on the busiest boards: plays each golden solution's final take and samples frame intervals with
// the frame-rate limit off, at desktop size and on an emulated phone with the CPU slowed 4x.
// Headless Chromium rasterises canvas in software, so the phone rows are pessimistic and only advisory: compare them
// between themes or commits. Usage: node tools/perf.mjs [url] [theme]   Exits 1 if a desktop p95 misses 60fps.
import { execSync } from 'node:child_process';

const pwPath = process.env.PLAYWRIGHT_CORE || execSync('ls -d /nix/store/*-playwright-test-*/lib/node_modules/playwright-core | tail -1').toString().trim();
const chrome = process.env.CHROME || execSync('ls -d /nix/store/*-playwright-chromium/chrome-linux64/chrome | tail -1').toString().trim();
const { chromium } = await import(`${pwPath}/index.mjs`);
const url = process.argv[2] || 'http://127.0.0.1:8123/';
const theme = process.argv[3] || '';
const BOARDS = ['quartet', 'pinball', 'relay', 'chord', 'bellows', 'headcount', 'double-relay', 'round-trip'];
const BUDGET = 1000 / 60;
const SETUPS = [
  { name: 'desktop', context: { viewport: { width: 1140, height: 760 } }, throttle: 1, gate: true },
  { name: 'phone 4x', context: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, throttle: 4, gate: false },
];

const browser = await chromium.launch({ executablePath: chrome, args: ['--disable-frame-rate-limit', '--disable-gpu-vsync'] });
const pct = (xs, p) => xs.slice().sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))];
let over = false;
const errors = [];
for (const setup of SETUPS) {
  const ctx = await browser.newContext(setup.context);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  const cdp = await ctx.newCDPSession(page);
  await page.goto(`${url}?level=1${theme ? `&theme=${theme}` : ''}`);
  await page.waitForFunction(() => window.game, null, { timeout: 5000 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: setup.throttle });
  for (const id of BOARDS) {
    const frames = await page.evaluate(async (id) => {
      const g = window.game;
      g.loadLevel(g.LEVELS.findIndex((l) => l.id === id));
      const sol = g.state.level.solution;
      sol.forEach((take, k) => {
        g.place(take);
        if (k < sol.length - 1) {
          g.run();
          g.finish();
          g.keep();
        }
      });
      g.run();
      const out = [];
      let last = performance.now();
      const until = last + 2500;
      await new Promise((done) => {
        const step = (now) => {
          out.push(now - last);
          last = now;
          if (now < until && g.state.mode === 'run') requestAnimationFrame(step);
          else done();
        };
        requestAnimationFrame(step);
      });
      return out.slice(5);
    }, id);
    const p50 = pct(frames, 0.5);
    const p95 = pct(frames, 0.95);
    const bad = setup.gate && p95 > BUDGET;
    over ||= bad;
    console.log(`${setup.name.padEnd(9)} ${id.padEnd(8)} p50 ${p50.toFixed(1).padStart(5)} ms  p95 ${p95.toFixed(1).padStart(5)} ms  (${frames.length} frames)${bad ? '  OVER BUDGET' : setup.gate ? '' : '  advisory'}`);
  }
  await ctx.close();
}
await browser.close();
if (errors.length) console.log(errors.join('\n'));
console.log(over || errors.length ? `desktop p95 over the ${BUDGET.toFixed(1)} ms budget, or page errors${theme ? ` (theme ${theme})` : ''}` : `desktop p95 within ${BUDGET.toFixed(1)} ms${theme ? ` (theme ${theme})` : ''}`);
process.exit(over || errors.length ? 1 : 0);
