// Screenshots the game on touch devices (portrait phone, landscape phone, tablet):
// the picker, a build, a selected part, a run, the miss and result cards, and the editor.
// Usage: node tools/mobile-shots.mjs [url] [outdir] [--theme <id>]
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const pwPath = process.env.PLAYWRIGHT_CORE || execSync('ls -d /nix/store/*-playwright-test-*/lib/node_modules/playwright-core | tail -1').toString().trim();
const chrome = process.env.CHROME || execSync('ls -d /nix/store/*-playwright-chromium/chrome-linux64/chrome | tail -1').toString().trim();
const { chromium } = await import(`${pwPath}/index.mjs`);
const args = process.argv.slice(2);
const themeAt = args.indexOf('--theme');
const theme = themeAt >= 0 ? args.splice(themeAt, 2)[1] : null;
/** Opens pages in the theme asked for with `--theme <id>`, through `?theme=`. */
const themed = (u) => {
  if (!theme) return u;
  const x = new URL(u);
  x.searchParams.set('theme', theme);
  return x.href;
};
const url = themed(args[0] || 'http://127.0.0.1:8123/');
const out = args[1] || 'shots-mobile';
mkdirSync(out, { recursive: true });

const DEVICES = {
  phone: { width: 390, height: 844 },
  landscape: { width: 844, height: 390 },
  tablet: { width: 820, height: 1180 },
};

const browser = await chromium.launch({ executablePath: chrome });
const errors = [];
for (const [name, viewport] of Object.entries(DEVICES)) {
  const ctx = await browser.newContext({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${name}: ${m.text()}`));
  const shot = (what, opts) => page.screenshot({ path: `${out}/${name}-${what}.png`, ...opts });
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

  await page.goto(url);
  await page.waitForFunction(() => window.game);
  await page.waitForTimeout(600);
  await shot('1-picker');
  await page.evaluate(() => document.getElementById('select').scrollTo(0, 1e5));
  await shot('1-picker-end');

  const level = await page.evaluate(() => window.game.LEVELS.findIndex((l) => l.id === 'hold-the-door'));
  await page.locator('#select-grid .board-card').nth(level).tap();
  await page.waitForTimeout(300);
  await shot('2-build');
  if (name === 'phone') await shot('2-build-full', { fullPage: true });

  await page.evaluate(() => window.game.place(window.game.state.level.solution[0]));
  const part = await page.evaluate(() => {
    const p = window.game.state.current[0];
    const r = document.getElementById('board').getBoundingClientRect();
    return { x: r.left + (p.x / 800) * r.width, y: r.top + (p.y / 600) * r.height };
  });
  await page.touchscreen.tap(part.x, part.y);
  await page.waitForTimeout(100);
  await shot('3-selected');

  await page.evaluate(() => window.game.run());
  await page.waitForFunction(() => window.game.state.tick > 90);
  await shot('4-run');
  await page.evaluate(() => window.game.finish());
  await page.waitForTimeout(300);
  await shot('5-missed');
  await page.evaluate(() => {
    const g = window.game;
    g.keep();
    g.place(g.state.level.solution[1]);
    g.run();
    g.finish();
  });
  await page.waitForTimeout(600);
  await shot('6-result');

  await page.evaluate(() => window.game.openSelect?.() ?? document.getElementById('boards-btn').click());
  await page.waitForTimeout(200);
  await page.locator('#make-board').tap();
  await page.waitForTimeout(300);
  await shot('7-editor');
  if (name !== 'landscape') await shot('7-editor-full', { fullPage: true });

  const over = await overflow();
  if (over > 0) errors.push(`${name}: page is ${over}px wider than the viewport`);
  await ctx.close();
}

console.log(errors.length ? `page errors:\n${errors.join('\n')}` : 'no page errors');
await browser.close();
