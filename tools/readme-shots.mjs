// The README screenshots: a few boards mid-run with the golden solution, one per theme plus two phones, as JPEGs in docs/screenshots/.
// Usage: node tools/readme-shots.mjs [url]
import { execSync } from 'node:child_process';

const pwPath = process.env.PLAYWRIGHT_CORE || execSync('ls -d /nix/store/*-playwright-test-*/lib/node_modules/playwright-core | tail -1').toString().trim();
const chrome = process.env.CHROME || execSync('ls -d /nix/store/*-playwright-chromium/chrome-linux64/chrome | tail -1').toString().trim();
const { chromium } = await import(`${pwPath}/index.mjs`);
const url = process.argv[2] || 'http://127.0.0.1:8123/';

const SHOTS = [
  ['space', 'quartet', 'desktop'],
  ['steampunk', 'chord', 'desktop'],
  ['studio', 'echo-of-an-echo', 'desktop'],
  ['chalk', 'bellows', 'desktop'],
  ['space', 'relay-race', 'phone'],
  ['chalk', 'quartet', 'phone'],
];
const DEVICES = {
  desktop: { viewport: { width: 1140, height: 720 } },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
};

const browser = await chromium.launch({ executablePath: chrome });
const errors = [];
for (const [theme, id, device] of SHOTS) {
  const context = await browser.newContext(DEVICES[device]);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${theme} ${id}: ${e.message}`));
  await page.goto(`${url}?theme=${theme}#${id}`);
  await page.waitForFunction(() => window.game?.state.level, null, { timeout: 5000 });
  await page.evaluate(() => {
    const g = window.game;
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
    g.state.paused = true;
    g.state.tick = Math.floor(g.state.rec.ticks * 0.55);
  });
  await page.waitForTimeout(700);
  for (const b of await page.$$('button:visible:has-text("Got it")')) await b.click({ timeout: 2000 }).catch(() => {});
  await page.waitForTimeout(300);
  await page.screenshot({ path: `docs/screenshots/${theme}-${id}-${device}.jpg`, type: 'jpeg', quality: 84 });
  await context.close();
}
await browser.close();
if (errors.length) {
  console.log(errors.join('\n'));
  process.exit(1);
}
console.log(`no page errors · docs/screenshots/ (${SHOTS.length} shots)`);
