// Screenshots a board a few ticks after the first event of a kind while playing its golden
// solution, for checking effects. Usage: node tools/moment.mjs <board#> <event kind> [after ticks] [out.png]
import { execSync } from 'node:child_process';

const pwPath = process.env.PLAYWRIGHT_CORE || execSync('ls -d /nix/store/*-playwright-test-*/lib/node_modules/playwright-core | tail -1').toString().trim();
const chrome = process.env.CHROME || execSync('ls -d /nix/store/*-playwright-chromium/chrome-linux64/chrome | tail -1').toString().trim();
const { chromium } = await import(`${pwPath}/index.mjs`);
const [board = '1', kind = 'goal', after = '6', out = '/tmp/moment.png'] = process.argv.slice(2);
const url = process.env.URL || 'http://127.0.0.1:8123/';

const browser = await chromium.launch({ executablePath: chrome });
const page = await browser.newPage({ viewport: { width: 1140, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${url}?level=${board}`);
await page.waitForFunction(() => window.game);
const at = await page.evaluate(async (kind) => {
  const g = window.game;
  const sol = g.state.level.solution;
  sol.forEach((parts, k) => {
    g.place(parts);
    if (k < sol.length - 1) { g.run(); g.finish(); g.keep(); }
  });
  g.run();
  const ev = g.state.rec.events.find((e) => e.kind === kind);
  return ev ? ev.t : -1;
}, kind);
if (at < 0) { console.log(`no ${kind} event`); process.exit(1); }
await page.waitForFunction((t) => window.game.state.tick >= t, at + Number(after));
await page.screenshot({ path: out });
console.log(`${kind} at tick ${at}; wrote ${out}`, errors.join('\n'));
await browser.close();
