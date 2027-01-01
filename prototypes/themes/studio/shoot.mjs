import { execSync } from 'node:child_process';
const pw = execSync('ls -d /nix/store/*-playwright-test-*/lib/node_modules/playwright-core | tail -1').toString().trim();
const exe = execSync('ls -d /nix/store/*-playwright-chromium/chrome-linux64/chrome | tail -1').toString().trim();
const { chromium } = await import(`${pw}/index.mjs`);
const base = 'http://127.0.0.1:8173/prototypes/themes/studio/index.html';
const browser = await chromium.launch({ executablePath: exe });
const errors = [];
async function shot(url, viewport, dsf, path, clip) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: dsf });
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url);
  await page.waitForFunction(() => window.__studioReady, null, { timeout: 10000 });
  await page.waitForTimeout(300);
  if (clip === 'board') {
    const b = await page.locator('#board').boundingBox();
    const s = b.width / 800;
    await page.screenshot({ path, clip: { x: b.x + 180 * s, y: b.y + 170 * s, width: 400 * s, height: 280 * s } });
  } else await page.screenshot({ path });
  await page.close();
}
await shot(base, { width: 1140, height: 760 }, 1, '/tmp/themes/studio-desktop.png');
await shot(base + '?layout=phone', { width: 844, height: 390 }, 2, '/tmp/themes/studio-phone.png');
await shot(base, { width: 1140, height: 760 }, 2, '/tmp/themes/studio-closeup.png', 'board');
await browser.close();
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no console errors');
