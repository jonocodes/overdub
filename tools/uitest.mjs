// Browser regression tests for the UI (main.js): each case gets a fresh profile.
// Usage: node tools/uitest.mjs [url] [name-prefix]
import { execSync } from 'node:child_process';
import { LEVELS } from '../src/levels.js';

const pwPath = process.env.PLAYWRIGHT_CORE || execSync('ls -d /nix/store/*-playwright-test-*/lib/node_modules/playwright-core | tail -1').toString().trim();
const chrome = process.env.CHROME || execSync('ls -d /nix/store/*-playwright-chromium/chrome-linux64/chrome | tail -1').toString().trim();
const { chromium } = await import(`${pwPath}/index.mjs`);
const args = process.argv.slice(2);
const base = args[0]?.startsWith('http') ? args.shift() : 'http://127.0.0.1:8123/';
const only = args[0];
const browser = await chromium.launch({ executablePath: chrome });

async function open(path, init) {
  const ctx = await browser.newContext({ viewport: { width: 1140, height: 760 } });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + path);
  await page.waitForFunction(() => window.game, null, { timeout: 5000 }).catch(() => {});
  return { page, errors, ctx };
}

const board = (id) => `?level=${LEVELS.findIndex((l) => l.id === id) + 1}`;
const storage = (page) => page.evaluate(() => ({ solved: localStorage.getItem('overdub.solved'), best: localStorage.getItem('overdub.best') }));

function expect(cond, msg) {
  if (!cond) throw new Error(msg);
}

let failed = 0;
async function test(name, fn) {
  if (only && !name.startsWith(only)) return;
  let ctx;
  try {
    const t = await fn((path, init) => open(path, init).then((o) => ((ctx = o.ctx), o)));
    console.log(`ok   ${name}`);
    return t;
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}: ${e.message}`);
  } finally {
    await ctx?.close();
  }
}

async function playGolden(page, { keepLast = false } = {}) {
  await page.evaluate((keepLast) => {
    const g = window.game;
    const sol = g.state.level.solution;
    sol.forEach((take, k) => {
      g.place(take);
      g.run();
      if (k < sol.length - 1 || keepLast) {
        g.finish();
        g.keep();
      }
    });
  }, keepLast);
}

await test('watching a solution does not count as solving', async (open) => {
  const { page, errors } = await open(board('first-take'));
  await page.click('#watch');
  await page.waitForFunction(() => !window.game.state.demo, null, { timeout: 30000 });
  await page.keyboard.press('p');
  await page.waitForFunction(() => window.game.state.mode === 'result', null, { timeout: 30000 });
  const s = await storage(page);
  expect(!s.solved?.includes('first-take'), `solved=${s.solved}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('leaving during the encore keeps the solve', async (open) => {
  const { page, errors } = await open(board('catapult'));
  await playGolden(page);
  await page.waitForFunction(() => window.game.state.encore, null, { timeout: 30000 });
  await page.click('#next-btn');
  const s = await storage(page);
  expect(s.solved?.includes('catapult'), `solved=${s.solved}`);
  expect(JSON.parse(s.best).catapult.stars >= 1, `best=${s.best}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('share link whose middle take wins stops there and does not save', async (open) => {
  const { page, errors } = await open('#playground/l380.130.150~l170.320.45~s600.420.0_s650.250.0_t600.500.0');
  const st = await page.evaluate(() => ({ mode: game.state.mode, success: game.state.rec?.success, current: game.state.current.map((p) => p.type), committed: game.state.committed.length }));
  expect(st.success && st.mode === 'result', JSON.stringify(st));
  expect(st.committed === 1 && st.current.join() === 'long', JSON.stringify(st));
  expect((await storage(page)).solved === null, 'share link saved a solve');
  await page.keyboard.press('p');
  await page.waitForFunction(() => game.state.tick > 60, null, { timeout: 3000 });
  expect(errors.length === 0, errors.join('; '));
});

await test('share link angles and positions are normalised', async (open) => {
  const { page, errors } = await open('#first-take/p401.299.1e100');
  const parts = await page.evaluate(() => game.state.current);
  expect(parts.length <= 1, JSON.stringify(parts));
  for (const p of parts) expect(p.angle >= 0 && p.angle < 360 && p.x % 10 === 0 && p.y % 10 === 0, JSON.stringify(p));
  expect(errors.length === 0, errors.join('; '));
});

for (const level of ['abc', '1.5', '-3', '999']) {
  await test(`?level=${level} loads a board`, async (open) => {
    const { page, errors } = await open(`?level=${level}`);
    expect(errors.length === 0, errors.join('; '));
    expect(await page.evaluate(() => !!game.state.level), 'no level');
  });
}

for (const [key, value] of [['overdub.best', 'null'], ['overdub.solved', '{"a":1}'], ['overdub.best', '[1]'], ['overdub.solved', 'not json']]) {
  await test(`corrupt ${key}=${value} is ignored`, async (open) => {
    const { page, errors } = await open('', `localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(value)})`);
    expect(errors.length === 0, errors.join('; '));
    expect(await page.evaluate(() => !!window.game), 'game missing');
  });
}

await test('Enter on a focused header button acts once', async (open) => {
  const { page, errors } = await open(board('first-take'));
  await page.click('#next-btn');
  await page.keyboard.press('Enter');
  expect((await page.evaluate(() => game.state.levelIndex)) === 1, 'skipped two boards');
  expect(errors.length === 0, errors.join('; '));
});

await test('typing in the share box does not trigger shortcuts', async (open) => {
  const { page } = await open(board('hold-the-door'));
  await playGolden(page);
  await page.evaluate(() => game.finish());
  await page.click('#share');
  await page.keyboard.press(' ');
  await page.keyboard.press('Backspace');
  const st = await page.evaluate(() => ({ mode: game.state.mode, committed: game.state.committed.length }));
  expect(st.mode === 'result' && st.committed === 1, JSON.stringify(st));
});

await test('Esc closes the picker during an encore', async (open) => {
  const { page } = await open(board('catapult'));
  await playGolden(page);
  await page.waitForFunction(() => window.game.state.encore, null, { timeout: 30000 });
  await page.evaluate(() => game.openSelect());
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => document.getElementById('select').hidden), 'picker still open');
});

await test('R rotates the selected part', async (open) => {
  const { page } = await open(board('first-take'));
  await page.evaluate(() => game.place([{ type: 'plank', x: 400, y: 300, angle: 0 }]));
  await page.evaluate(() => (game.state.selected = game.state.current[0]));
  await page.keyboard.press('r');
  const st = await page.evaluate(() => ({ angle: game.state.current[0].angle, mode: game.state.mode }));
  expect(st.angle === 15 && st.mode === 'build', JSON.stringify(st));
});

const cardText = (page) => page.evaluate(() => document.getElementById('card-text').textContent);
const status = (page) => page.evaluate(() => document.getElementById('status').textContent);

await test('a miss with no parts says to place one', async (open) => {
  const { page } = await open(board('first-take'));
  await page.evaluate(() => { game.run(); game.finish(); });
  expect((await cardText(page)).includes('Drag a part'), await cardText(page));
  expect((await status(page)) === 'Missed.', await status(page));
});

await test('a miss at a shut gate names the plate', async (open) => {
  const { page } = await open(board('hold-the-door'));
  await page.evaluate(() => { game.run(); game.finish(); game.keep(); game.place(game.state.level.solution[1]); game.run(); game.finish(); });
  const text = await cardText(page);
  expect(text.includes('nothing was holding plate A'), text);
});

await test('keeping a take that missed plate A warns', async (open) => {
  const { page } = await open(board('hold-the-door'));
  await page.evaluate(() => { game.run(); game.finish(); });
  expect((await cardText(page)).includes("didn't end on plate A"), await cardText(page));
});

await test('an invalid drop says why', async (open) => {
  const { page } = await open(board('first-take'));
  const box = await page.locator('#board').boundingBox();
  const spout = await page.evaluate(() => game.state.level.spout);
  await page.locator('#tray button').first().click();
  await page.mouse.move(box.x + (spout.x / 800) * box.width, box.y + (spout.y / 600) * box.height);
  await page.mouse.down();
  await page.mouse.up();
  expect((await status(page)).includes('too close to the spout'), await status(page));
});

await test('HOW IT WORKS starts open for newcomers and closed once Hold the Door is solved', async (open) => {
  const fresh = await open(board('first-take'));
  expect(await fresh.page.evaluate(() => document.getElementById('how').open), 'closed for a newcomer');
  const vet = await open(board('first-take'), `localStorage.setItem('overdub.solved', '["hold-the-door"]')`);
  expect(!(await vet.page.evaluate(() => document.getElementById('how').open)), 'open for a veteran');
});

await test('each take plays in its own voice, and ghosts are heard', async (open) => {
  const { page, errors } = await open(board('relay'));
  const voices = await page.evaluate(async () => {
    const g = window.game;
    g.audio.unlock();
    const heard = [];
    const note = g.audio.note.bind(g.audio);
    g.audio.note = (x, v, opts = {}) => {
      heard.push(opts.voice ?? 'default');
      note(x, v, opts);
    };
    const sol = g.state.level.solution;
    for (const [k, take] of sol.entries()) {
      heard.length = 0;
      g.place(take);
      g.state.fast = true;
      g.run();
      await new Promise((res) => (function poll() { g.state.mode === 'run' ? requestAnimationFrame(poll) : res(); })());
      if (k < sol.length - 1) g.keep();
    }
    return [...new Set(heard)].sort();
  });
  expect(voices.includes(0) && voices.includes(1) && voices.includes(2), JSON.stringify(voices));
  expect(errors.length === 0, errors.join('; '));
});

await browser.close();
if (failed) {
  console.log(`${failed} failed`);
  process.exit(1);
}
