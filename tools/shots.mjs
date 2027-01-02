// Screenshots each board while playing its golden solution: the first missed take,
// the build view of the final take, a mid-run frame and the result card.
// Usage: node tools/shots.mjs [url] [outdir] [--theme <id>]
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
const out = args[1] || 'shots';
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

// The editor: the starter draft, a board built with every tool (with each new piece's inspector, and a gate's delay), test-play, and the share card.
await page.evaluate(() => localStorage.removeItem('overdub.boards'));
await page.reload();
await page.waitForFunction(() => window.game);
await page.click('#make-board');
await page.screenshot({ path: `${out}/editor-1-empty.png` });
const box = await page.locator('#board').boundingBox();
const at = (x, y) => [box.x + (x / 800) * box.width, box.y + (y / 600) * box.height];
const drag = async (key, a, b) => {
  await page.keyboard.press(key);
  await page.mouse.move(...at(...a));
  await page.mouse.down();
  await page.mouse.move(...at(...b), { steps: 4 });
  await page.mouse.up();
};
await drag('w', [60, 180], [330, 260]);
await drag('w', [440, 330], [700, 290]);
await drag('p', [90, 530], [210, 575]);
await drag('d', [600, 470], [600, 575]);
await drag('l', [330, 420], [330, 575]);
await drag('n', [200, 40], [400, 140]);
await page.keyboard.press('o');
await page.mouse.click(...at(720, 120));
await page.mouse.click(...at(480, 200));
await drag('a', [380, 380], [560, 420]);
await drag('f', [700, 170], [770, 460]);
await drag('c', [60, 330], [260, 380]);
await page.keyboard.press('e');
await page.mouse.click(...at(180, 460));
await page.keyboard.press('v');
await page.mouse.click(...at(600, 520));
for (let i = 0; i < 3; i++) await page.locator('#ed-inspect .ed-row', { hasText: 'Delay' }).getByRole('button', { name: 'Increase delay', exact: true }).click();
await page.mouse.move(...at(470, 560));
await page.screenshot({ path: `${out}/editor-2-gate.png` });
for (const [name, x, y] of [['scaffold', 470, 400], ['fan', 735, 300], ['belt', 160, 355], ['seesaw', 180, 468], ['plate', 120, 552]]) {
  await page.mouse.click(...at(x, y));
  await page.mouse.move(...at(470, 560));
  await page.screenshot({ path: `${out}/editor-2-${name}.png` });
}
await page.mouse.click(...at(330, 500));
await page.mouse.move(...at(470, 320));
await page.screenshot({ path: `${out}/editor-2-built.png` });
await page.click('#ed-test');
await page.evaluate(() => {
  game.place([{ type: 'plank', x: 110, y: 110, angle: 15 }]);
  game.run();
});
await page.waitForFunction(() => window.game.state.tick > 150);
await page.evaluate(() => (game.state.paused = true));
await page.screenshot({ path: `${out}/editor-3-test.png` });
await page.evaluate(() => localStorage.removeItem('overdub.boards'));
await page.evaluate(() => localStorage.setItem('overdub.draft', JSON.stringify({ name: 'Straight down', takes: 1, tray: { plank: 1 }, spout: { x: 100, y: 60 }, goal: { x: 50, y: 480, w: 100, h: 96 }, walls: [[20, 580, 780, 580]], star: { x: 100, y: 300 } })));
await page.reload();
await page.waitForFunction(() => window.game);
await page.click('#make-board');
await page.click('#ed-test');
await page.evaluate(() => { game.run(); game.finish(); });
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/editor-4-solved.png` });
await page.locator('#card-buttons button', { hasText: 'Share board' }).click();
await page.screenshot({ path: `${out}/editor-5-share.png` });
await page.goto(themed(await page.inputValue('#share-url')));
await page.waitForFunction(() => window.game?.state.custom);
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/editor-6-link.png` });

console.log(errors.length ? `page errors:\n${errors.join('\n')}` : 'no page errors');
await browser.close();
