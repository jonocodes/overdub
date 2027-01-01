// Screenshots each board while playing its golden solution: the first missed take,
// the build view of the final take, a mid-run frame and the result card.
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const pwPath = process.env.PLAYWRIGHT_CORE || execSync('ls -d /nix/store/*-playwright-test-*/lib/node_modules/playwright-core | tail -1').toString().trim();
const chrome = process.env.CHROME || execSync('ls -d /nix/store/*-playwright-chromium/chrome-linux64/chrome | tail -1').toString().trim();
const { chromium } = await import(`${pwPath}/index.mjs`);
const url = process.argv[2] || 'http://127.0.0.1:8123/';
const out = process.argv[3] || 'shots';
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ executablePath: chrome });
const page = await browser.newPage({ viewport: { width: 1140, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(url);
await page.waitForFunction(() => window.game, null, { timeout: 5000 }).catch(() => { console.log(errors.join('\n')); process.exit(1); });

const n = await page.evaluate(() => window.game.LEVELS.length);
for (let i = 0; i < n; i++) {
  await page.evaluate((i) => window.game.loadLevel(i), i);
  const takes = await page.evaluate(() => window.game.state.level.solution.length);
  for (let k = 0; k < takes; k++) {
    await page.evaluate((k) => window.game.place(window.game.state.level.solution[k]), k);
    if (k === takes - 1) {
      await page.screenshot({ path: `${out}/${i + 1}-build.png` });
      await page.evaluate(() => window.game.run());
      await page.waitForFunction(() => window.game.state.tick > window.game.state.rec.ticks * 0.6);
      await page.screenshot({ path: `${out}/${i + 1}-run.png` });
      await page.evaluate(() => window.game.finish());
      await page.screenshot({ path: `${out}/${i + 1}-result.png` });
    } else {
      await page.evaluate(() => window.game.run());
      await page.evaluate(() => window.game.finish());
      if (k === 0) await page.screenshot({ path: `${out}/${i + 1}-missed.png` });
      await page.evaluate(() => window.game.keep());
    }
  }
}
console.log(errors.length ? `page errors:\n${errors.join('\n')}` : 'no page errors');
await browser.close();
