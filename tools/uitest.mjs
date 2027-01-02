// Browser regression tests for the UI (main.js): each case gets a fresh profile.
// Usage: node tools/uitest.mjs [url] [name-prefix]
import { execSync } from 'node:child_process';
import { LEVELS } from '../src/levels.js';
import { starterDraft, encodeBoard } from '../src/custom.js';
import { closest, marbleColors, themeColors, MIN_DE } from './cvd.mjs';

const pwPath = process.env.PLAYWRIGHT_CORE || execSync('ls -d /nix/store/*-playwright-test-*/lib/node_modules/playwright-core | tail -1').toString().trim();
const chrome = process.env.CHROME || execSync('ls -d /nix/store/*-playwright-chromium/chrome-linux64/chrome | tail -1').toString().trim();
const { chromium } = await import(`${pwPath}/index.mjs`);
const args = process.argv.slice(2);
const base = args[0]?.startsWith('http') ? args.shift() : 'http://127.0.0.1:8123/';
const only = args[0];
const browser = await chromium.launch({ executablePath: chrome });

async function open(path, init, device) {
  const ctx = await browser.newContext({ viewport: { width: 1140, height: 760 }, acceptDownloads: true, ...device });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + path);
  await page.waitForFunction(() => window.game, null, { timeout: 5000 }).catch(() => {});
  const id = boardIds.get(path);
  const opened = id && (await page.evaluate(() => window.game?.state.level?.id));
  if (opened !== id) {
    await ctx.close();
    throw new Error(`${path} opened board ${opened}, not ${id}: did src/levels.js change after uitest started?`);
  }
  return { page, errors, ctx };
}

const boardIds = new Map();
function board(id) {
  const path = `?level=${LEVELS.findIndex((l) => l.id === id) + 1}`;
  boardIds.set(path, id);
  return path;
}
/** Waits for a theme picked from the menu to land and its crossfade to finish. */
const themed = async (page, id) => {
  await page.waitForFunction((id) => document.body.classList.contains(`theme-${id}`), id, { timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(450);
};
const storage = (page) => page.evaluate(() => ({ solved: localStorage.getItem('overdub.solved'), best: localStorage.getItem('overdub.best') }));
const filled = (page) => page.waitForFunction(() => { const cards = [...document.querySelectorAll('#select-grid .board-card')]; return cards.length && !cards.some((c) => c.fill); }, null, { timeout: 20000 });
const cardText = (page) => page.evaluate(() => document.getElementById('card-text').textContent);
const status = (page) => page.evaluate(() => document.getElementById('status').textContent);

function expect(cond, msg) {
  if (!cond) throw new Error(msg);
}

let failed = 0;
async function test(name, fn) {
  if (only && !name.startsWith(only)) return;
  const ctxs = [];
  try {
    const t = await fn((path, init, device) => open(path, init, device).then((o) => (ctxs.push(o.ctx), o)));
    console.log(`ok   ${name}`);
    return t;
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}: ${e.message}`);
  } finally {
    await Promise.all(ctxs.map((c) => c.close()));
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
  await page.evaluate(() => game.place([{ type: 'plank', x: 600, y: 300, angle: 0 }]));
  await page.click('#watch');
  await page.waitForFunction(() => window.game.state.demo?.done, null, { timeout: 30000 });
  await page.keyboard.press(' ');
  await page.keyboard.press(' ');
  await page.mouse.click(400, 300);
  const s = await storage(page);
  expect(!s.solved?.includes('first-take'), `solved=${s.solved}`);
  await page.keyboard.press('Escape');
  const st = await page.evaluate(() => ({ mode: game.state.mode, demo: !!game.state.demo, current: game.state.current.map((p) => `${p.x},${p.y}`) }));
  expect(st.mode === 'build' && !st.demo && st.current.join() === '600,300', `Esc did not return to the attempt: ${JSON.stringify(st)}`);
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

await test('share link: a working machine offers Watch it run, which plays their takes and does not save', async (open) => {
  const hold = LEVELS.find((l) => l.id === 'hold-the-door').solution;
  const code = (takes) => takes.map((ps) => ps.map((p) => `${p.type === 'long' ? 'l' : 'p'}${p.x}.${p.y}.${p.angle}`).join('_')).join('~');
  const { page, errors } = await open(`#hold-the-door/${code(hold)}`);
  expect((await cardText(page)).includes('Someone sent you a machine'), await cardText(page));
  await page.locator('#card-buttons button', { hasText: 'Watch it run' }).click();
  expect((await status(page)).includes('Their Take 1'), await status(page));
  await page.waitForFunction(() => document.getElementById('card').textContent.includes("That's their machine"), null, { timeout: 60000 });
  expect((await storage(page)).solved === null, 'watching their machine saved a solve');
  await page.locator('#card-buttons button', { hasText: 'Start from theirs' }).click();
  const st = await page.evaluate(() => ({ mode: game.state.mode, committed: game.state.committed.length, current: game.state.current.length }));
  expect(st.mode === 'build' && st.committed === 1 && st.current === 1, JSON.stringify(st));
  expect(errors.length === 0, errors.join('; '));
});

await test('share link: a machine that does not reach the goal just loads, with no offer', async (open) => {
  const { page, errors } = await open('#first-take/p700.100.0');
  expect(await page.locator('#card').isHidden(), await cardText(page));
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

await test('two tabs keep each other\'s solved boards and bests', async (open) => {
  const { page: a, ctx, errors } = await open(board('first-take'));
  const b = await ctx.newPage();
  b.on('pageerror', (e) => errors.push(e.message));
  await b.goto(base + board('vanishing-bridge'));
  await b.waitForFunction(() => window.game);
  await playGolden(a);
  await a.evaluate(() => game.finish());
  await playGolden(b);
  await b.evaluate(() => game.finish());
  const st = await storage(b);
  const best = JSON.parse(st.best);
  expect(JSON.parse(st.solved).sort().join() === 'first-take,vanishing-bridge', st.solved);
  expect(best['first-take'] && best['vanishing-bridge'], st.best);
  expect((await a.evaluate(() => game.state.solved.has('vanishing-bridge'))), 'tab A never heard about B\'s solve');
  expect(errors.length === 0, errors.join('; '));
});

await test('Backspace with nothing selected never undoes a ghost', async (open) => {
  const { page } = await open(board('hold-the-door'));
  await page.evaluate(() => { const g = game; g.place(g.state.level.solution[0]); g.run(); g.finish(); g.keep(); });
  await page.keyboard.press('Backspace');
  await page.evaluate(() => { game.run(); game.finish(); });
  await page.keyboard.press('Backspace');
  expect((await page.evaluate(() => game.state.committed.length)) === 1, 'ghost undone by Backspace');
});

await test('Space on a focused summary toggles it and does not run', async (open) => {
  const { page } = await open(board('hold-the-door'));
  await page.focus('#how summary');
  await page.keyboard.press(' ');
  expect((await page.evaluate(() => game.state.mode)) === 'build', 'Space on the summary started a run');
});

await test('take card on a fan board reports the press instead of a gate', async (open) => {
  const { page } = await open(board('crosswind'));
  await page.evaluate(() => { const g = game; g.place(g.state.level.solution[0]); g.run(); g.finish(); });
  const text = await cardText(page);
  expect(/pressed plate A/.test(text) && !/gate/.test(text), text);
});

await test('picking the current board in the picker keeps its ghosts', async (open) => {
  const { page } = await open(board('hold-the-door'));
  await page.evaluate(() => { const g = game; g.place(g.state.level.solution[0]); g.run(); g.finish(); g.keep(); });
  await page.keyboard.press('b');
  await page.click('.board-card.current');
  expect((await page.evaluate(() => game.state.committed.length)) === 1, 'current board restarted');
});

await test('the picker is modal: the card behind is hidden and unreachable', async (open) => {
  const { page } = await open(board('first-take'));
  await playGolden(page);
  await page.evaluate(() => game.finish());
  await page.keyboard.press('b');
  const st = await page.evaluate(() => ({ inert: document.querySelector('main').inert, vis: getComputedStyle(document.getElementById('card')).visibility, inPicker: !!document.activeElement.closest('#select') }));
  expect(st.inert && st.vis === 'hidden' && st.inPicker, JSON.stringify(st));
  await page.keyboard.press('Escape');
  expect(!(await page.evaluate(() => document.querySelector('main').inert)), 'main still inert after closing');
});

await test('scrubbing a running take silences the bed', async (open) => {
  const { page } = await open(board('echo-of-an-echo'));
  await page.evaluate(() => { const g = game, s = g.state.level.solution; for (const k of [0, 1]) { g.place(s[k]); g.run(); g.finish(); g.keep(); } g.place(s[2]); g.run(); });
  await page.waitForFunction(() => game.state.tick > 120);
  await page.keyboard.press(',');
  expect((await page.evaluate(() => game.audio.bed)) == null, 'bed still playing while paused');
});

await test('tray button keeps keyboard focus after placing', async (open) => {
  const { page } = await open(board('hold-the-door'));
  await page.focus('#tray button');
  await page.keyboard.press('Enter');
  expect((await page.evaluate(() => !!document.activeElement.closest('#tray'))), 'focus left the tray');
});

await test('keyboard placement avoids existing parts, and [ ] cycle the selection', async (open) => {
  const { page } = await open(board('playground'));
  const types = await page.evaluate(() => Object.keys(game.state.level.tray));
  await page.focus('#tray button');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  const ps = await page.evaluate(() => game.state.current.map((p) => [p.x, p.y]));
  expect(ps.length === 2 && Math.hypot(ps[0][0] - ps[1][0], ps[0][1] - ps[1][1]) > 20, JSON.stringify(ps) + types);
  await page.locator('#board').focus().catch(() => {});
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press(']');
  const a = await page.evaluate(() => game.state.current.indexOf(game.state.selected));
  await page.keyboard.press(']');
  const b = await page.evaluate(() => game.state.current.indexOf(game.state.selected));
  expect(a === 0 && b === 1, `selection ${a} -> ${b}`);
});

await test('watching a solution keeps your build undo history', async (open) => {
  const { page } = await open(board('hold-the-door'));
  await page.focus('#tray button');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(50);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(50);
  await page.click('#watch');
  await page.waitForFunction(() => window.game.state.demo?.done, null, { timeout: 30000 });
  await page.click('#watch');
  await page.waitForFunction(() => !window.game.state.demo);
  const n = await page.evaluate(() => game.state.current.length);
  await page.keyboard.press('Control+z');
  const m = await page.evaluate(() => game.state.current.length);
  expect(m < n, `undo after watching did nothing: ${n} -> ${m}`);
});

await test('a link to an unknown board says so in the picker', async (open) => {
  const { page } = await open('#no-such-board/abc');
  expect((await page.locator('#select-progress').textContent()).includes("doesn't have"), 'no explanation');
});

await test('picker thumbnails are small JPEGs, one machine thumbnail per board', async (open) => {
  const { page } = await open('');
  await page.waitForFunction(() => !document.getElementById('select').hidden);
  await filled(page);
  const st = await page.evaluate(() => {
    const srcs = [...document.querySelectorAll('#select-grid img')].map((i) => i.src);
    return { jpeg: srcs.every((s) => s.startsWith('data:image/jpeg')), mb: srcs.reduce((n, s) => n + s.length, 0) / 1e6 };
  });
  expect(st.jpeg && st.mb < 3, JSON.stringify(st));
});

await test('the looper hides in the editor', async (open) => {
  const { page } = await open('#edit');
  expect((await page.evaluate(() => getComputedStyle(document.getElementById('looper')).visibility)) === 'hidden', 'looper still shown');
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
  expect((await cardText(page)).includes("never touched plate A, so as a ghost it won't open a gate"), await cardText(page));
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

await test('ambient bed: a drone under each run, a layer per armed ghost, gone at the result', async (open) => {
  const { page, errors } = await open(board('relay'));
  const seen = await page.evaluate(async () => {
    const g = window.game;
    g.audio.unlock();
    const sol = g.state.level.solution;
    const layers = [];
    for (const [k, take] of sol.entries()) {
      g.place(take);
      g.state.fast = true;
      g.run();
      let most = -1;
      await new Promise((res) => (function poll() {
        if (g.audio.bed) most = Math.max(most, g.audio.bed.armed.size);
        g.state.mode === 'run' ? requestAnimationFrame(poll) : res();
      })());
      layers.push(most);
      if (k < sol.length - 1) g.keep();
    }
    return { layers, after: !!g.audio.bed };
  });
  expect(JSON.stringify(seen.layers) === '[0,1,2]' && !seen.after, JSON.stringify(seen));
  expect(errors.length === 0, errors.join('; '));
});

await test('a muted ghost falls silent: its voice is cut and it plays no more notes', async (open) => {
  const { page, errors } = await open(board('step-aside'));
  const got = await page.evaluate(async () => {
    const g = window.game;
    g.audio.unlock();
    const notes = [];
    const cuts = [];
    const note = g.audio.note.bind(g.audio);
    const cut = g.audio.cut.bind(g.audio);
    g.audio.note = (x, v, opts = {}) => {
      notes.push({ voice: opts.voice, t: g.state.tick });
      note(x, v, opts);
    };
    g.audio.cut = (x, voice) => {
      cuts.push({ voice, t: g.state.tick });
      cut(x, voice);
    };
    const sol = g.state.level.solution;
    g.place(sol[0]);
    g.run();
    g.finish();
    g.keep();
    g.place(sol[1]);
    g.state.fast = true;
    g.run();
    await new Promise((res) => (function poll() { g.state.mode === 'run' ? requestAnimationFrame(poll) : res(); })());
    return { notes, cuts, mutedAt: g.state.rec.mutedAt[0], success: g.state.rec.success };
  });
  expect(got.success && got.mutedAt > 0, JSON.stringify(got.mutedAt));
  expect(got.cuts.length === 1 && got.cuts[0].voice === 0, JSON.stringify(got.cuts));
  expect(got.notes.some((n) => n.voice === 0 && n.t < got.mutedAt), 'ghost 1 is heard before the mute');
  expect(!got.notes.some((n) => n.voice === 0 && n.t > got.mutedAt + 2), JSON.stringify(got.notes.filter((n) => n.voice === 0)));
  expect(errors.length === 0, errors.join('; '));
});

await test('struck parts ring in the colour of the take that hit them, and pluck by length', async (open) => {
  const { page, errors } = await open(board('quartet'));
  const got = await page.evaluate(async () => {
    const g = window.game;
    g.audio.unlock();
    const lens = new Set();
    const note = g.audio.note.bind(g.audio);
    g.audio.note = (x, v, opts = {}) => {
      if (opts.len) lens.add(Math.round(opts.len));
      note(x, v, opts);
    };
    const sol = g.state.level.solution;
    sol.forEach((take, k) => {
      g.place(take);
      if (k < sol.length - 1) {
        g.run();
        g.finish();
        g.keep();
      }
    });
    g.state.fast = true;
    g.run();
    const colors = new Set();
    await new Promise((res) => (function poll() {
      g.rings().colors.forEach((c) => colors.add(c));
      g.state.mode === 'run' ? requestAnimationFrame(poll) : res();
    })());
    return { colors: [...colors], lens: [...lens], total: g.rings().total };
  });
  expect(got.colors.length >= 3, `want strikes from 3 takes, got ${JSON.stringify(got)}`);
  expect(got.lens.length >= 2, `want plucks of different lengths, got ${JSON.stringify(got.lens)}`);
  expect(errors.length === 0, errors.join('; '));
});

// ---------- editor and #custom/ links ----------

const FIRST_TAKE = {
  name: 'Tiny First Take',
  takes: 1,
  tray: { plank: 2, long: 1 },
  spout: { x: 143, y: 30 },
  walls: [[125, 0, 125, 45], [155, 0, 155, 45], [230, 280, 400, 330], [420, 430, 420, 520], [420, 520, 560, 520], [560, 520, 560, 400]],
  goal: { x: 425, y: 465, w: 130, h: 52 },
  star: { x: 260, y: 160 },
  solution: [[{ type: 'plank', x: 160, y: 120, angle: 15 }]],
};
const DROP = { name: 'Straight down', takes: 1, tray: {}, spout: { x: 100, y: 60 }, goal: { x: 50, y: 480, w: 100, h: 96 }, walls: [[20, 580, 780, 580]] };
const withDraft = (d) => `localStorage.setItem('overdub.draft', ${JSON.stringify(JSON.stringify(d))})`;
const encode = (page, d) => page.evaluate(async (d) => {
  const c = await import('./src/custom.js');
  return c.encodeBoard(c.sanitizeDraft(d));
}, d);
const b64 = (s) => Buffer.from(s).toString('base64url');
const draft = (page) => page.evaluate(() => {
  const b = JSON.parse(localStorage.getItem('overdub.boards'));
  return b.list[b.current];
});
const picking = (page) => page.evaluate(() => !document.getElementById('select').hidden);

async function boardMouse(page) {
  await page.waitForFunction(() => document.getElementById('board').getAnimations().length === 0);
  const box = await page.locator('#board').boundingBox();
  const at = (x, y) => [box.x + (x / 800) * box.width, box.y + (y / 600) * box.height];
  return {
    async drag(a, b) {
      await page.mouse.move(...at(...a));
      await page.mouse.down();
      await page.mouse.move(...at(...b), { steps: 4 });
      await page.mouse.up();
    },
    click: (x, y) => page.mouse.click(...at(x, y)),
    at,
  };
}

await test('editor: opens from the picker and draws a wall, goal and spout', async (open) => {
  const { page, errors } = await open('');
  await page.click('#make-board');
  expect(await page.evaluate(() => document.body.classList.contains('editing') && game.editor.active), 'editor not open');
  expect(!(await picking(page)), 'picker still open');
  const m = await boardMouse(page);
  await page.keyboard.press('w');
  await m.drag([101, 199], [304, 296]);
  await page.keyboard.press('g');
  await m.drag([500, 100], [600, 160]);
  await page.keyboard.press('s');
  await m.click(200, 80);
  const d = await draft(page);
  expect(JSON.stringify(d.walls.at(-1)) === '[100,200,300,300]', JSON.stringify(d.walls));
  expect(JSON.stringify(d.goal) === '{"x":500,"y":100,"w":100,"h":60}', JSON.stringify(d.goal));
  expect(d.spout.x === 200 && d.spout.y === 80, JSON.stringify(d.spout));
  await page.keyboard.press('Control+z');
  expect((await draft(page)).spout.x !== 200, 'undo did not move the spout back');
  await page.keyboard.press('v');
  await m.drag([780, 580], [700, 500]);
  const corner = await draft(page);
  expect(JSON.stringify(corner.walls[1]) === '[20,580,700,500]' && JSON.stringify(corner.walls[2]) === '[700,500,780,20]', `joined walls came apart: ${JSON.stringify(corner.walls)}`);
  await page.keyboard.press('b');
  expect(await picking(page), 'B did not open the picker');
  await page.keyboard.press('Escape');
  expect(!(await picking(page)) && (await page.evaluate(() => game.editor.active)), 'Esc did not return to the editor');
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: Test plays the draft and Edit returns with it intact', async (open) => {
  const { page, errors } = await open('?level=1', withDraft({ ...FIRST_TAKE, solution: null }));
  await page.evaluate(() => game.editor.open());
  const before = await draft(page);
  await page.click('#ed-test');
  const st = await page.evaluate(() => ({ custom: game.state.custom?.label, name: game.state.level.name, num: document.getElementById('board-num').textContent, watch: document.getElementById('watch').hidden, edit: !document.getElementById('edit-board').hidden, editing: game.editor.active }));
  expect(st.custom === 'Test' && st.name === 'Tiny First Take' && st.num === 'Test' && st.watch && st.edit && !st.editing, JSON.stringify(st));
  await page.evaluate(() => { game.place([{ type: 'plank', x: 400, y: 200, angle: 0 }]); game.run(); game.finish(); });
  await page.click('#edit-board');
  expect(await page.evaluate(() => game.editor.active), 'not back in the editor');
  expect(JSON.stringify(await draft(page)) === JSON.stringify(before), 'draft changed');
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: Share unlocks only after solving the draft in Test', async (open) => {
  const { page, errors } = await open('?level=1', withDraft(DROP));
  await page.evaluate(() => game.editor.open());
  expect(await page.evaluate(() => document.getElementById('ed-share').disabled), 'share enabled before solving');
  await page.click('#ed-test');
  expect(await page.evaluate(() => document.getElementById('share').disabled), 'play share enabled before solving');
  await page.evaluate(() => { game.run(); game.finish(); });
  expect((await cardText(page)).includes('Solved'), await cardText(page));
  const s = await storage(page);
  expect(s.solved === null && s.best === null, `custom solve saved progress: ${JSON.stringify(s)}`);
  await page.locator('#card-buttons button', { hasText: 'Share board' }).click();
  const url = await page.inputValue('#share-url');
  expect(url.includes('#custom/'), url);
  const shared = await page.evaluate(async (code) => (await import('./src/custom.js')).decodeBoard(code), url.split('#custom/')[1]);
  expect(shared?.name === 'Straight down' && JSON.stringify(shared.solution) === '[[]]', JSON.stringify(shared));
  await page.click('#edit-board');
  expect(!(await page.evaluate(() => document.getElementById('ed-share').disabled)), 'share still locked after solving');
  const m = await boardMouse(page);
  await page.keyboard.press('w');
  await m.drag([300, 300], [400, 300]);
  expect(await page.evaluate(() => document.getElementById('ed-share').disabled), 'an edit kept the verification');
  expect((await draft(page)).solution === null, 'stored draft kept its solution');
  await page.keyboard.press('Control+z');
  expect(!(await page.evaluate(() => document.getElementById('ed-share').disabled)), 'undo did not restore the verified board');
  expect(errors.length === 0, errors.join('; '));
});

await test('custom link: plays, watches the maker solution, saves nothing, and remixes', async (open) => {
  const probe = await open('?level=1');
  const code = await encode(probe.page, FIRST_TAKE);
  const { page, errors } = await open(`#custom/${code}`);
  const st = await page.evaluate(() => ({ label: game.state.custom?.label, title: document.getElementById('title').textContent, watch: document.getElementById('watch').hidden, remix: document.getElementById('edit-board').textContent, share: document.getElementById('share').disabled }));
  expect(st.label === 'Custom' && st.title === 'Tiny First Take' && !st.watch && st.remix === '✎ Remix' && !st.share, JSON.stringify(st));
  expect(!(await picking(page)), 'picker opened over a custom link');
  await page.click('#watch');
  await page.waitForFunction(() => game.state.demo?.done && game.state.mode === 'result', null, { timeout: 30000 });
  expect(await page.evaluate(() => game.state.rec.success), 'the maker solution missed');
  await page.keyboard.press('Escape');
  await page.evaluate(() => { game.state.level.solution.forEach((t) => game.place(t)); game.run(); game.finish(); });
  await page.evaluate(() => { game.run(); game.finish(); });
  const s = await storage(page);
  expect(s.solved === null && s.best === null, `custom solve saved progress: ${JSON.stringify(s)}`);
  await page.click('#edit-board');
  const d = await draft(page);
  expect(await page.evaluate(() => game.editor.active), 'remix did not open the editor');
  expect(d.name === 'Tiny First Take' && d.walls.length === FIRST_TAKE.walls.length && d.solution === null, JSON.stringify(d));
  expect(errors.length === 0, errors.join('; '));
});

const hostile = {
  v: 1,
  n: '<img src=x onerror="window.pwned=1">Evil',
  k: 99,
  t: [99, -5, 1e308, 'x', null, 3],
  p: 1e308,
  s: [1e308, -1e308],
  g: ['a', null, 1e9, -1],
  w: Array.from({ length: 240 }, (_, i) => (i % 3 ? 1e300 : -1e300)),
  pl: Array.from({ length: 60 }, () => 5e5),
  ga: [0, 0, 100, 100, 1e9],
  gl: [0, 0, 0, 0, 2, 10, 10, 50, 50, -1e9],
  po: Array.from({ length: 80 }, () => 123456789),
  st: [1e999, 5],
  nb: [1, 2],
  sc: Array.from({ length: 84 }, (_, i) => i % 9),
  fa: Array.from({ length: 35 }, (_, i) => [700, 500, 1e99, -5, 1e99, -1e99, 99][i % 7]),
  be: Array.from({ length: 35 }, (_, i) => [0, 0, 99, 0, 1e99][i % 5]),
  ss: Array.from({ length: 25 }, (_, i) => [400, 300, 1e99, 1e99, -1e99][i % 5]),
  so: 'p1e999.1.1_zzz~' + 'p10.10.0_'.repeat(60),
};
for (const [label, hash, broken] of [
  ['empty', '#custom/', true],
  ['bad base64', '#custom/!!!%%%', true],
  ['not JSON', `#custom/${b64('not json at all')}`, true],
  ['wrong shape', `#custom/${b64('[1,2,3]')}`, true],
  ['too long', `#custom/${'A'.repeat(7000)}`, true],
  ['huge numbers and script in the name', `#custom/${b64(JSON.stringify(hostile).replace('"st":[null,5]', '"st":[1e999,5]'))}`, false],
]) {
  await test(`custom link: ${label} does not throw`, async (open) => {
    const { page, errors } = await open(hash);
    expect(errors.length === 0, errors.join('; '));
    if (broken) {
      expect(await picking(page), 'broken link did not fall back to the picker');
      expect(await page.evaluate(() => !document.getElementById('toast')?.hidden), 'no notice for a broken link');
      return;
    }
    const st = await page.evaluate(() => {
      const lv = game.state.level;
      return { title: document.getElementById('title').textContent, img: !!document.querySelector('#title img, #hud img'), pwned: !!window.pwned, takes: lv.takes, walls: lv.walls.length, plates: lv.plates.length, portals: lv.portals.length, spout: lv.spout, par: lv.par, tray: lv.tray, scaffold: lv.scaffold.length, fans: lv.fans, belts: lv.belts, seesaws: lv.seesaws };
    });
    expect(!st.img && !st.pwned && st.title === 'img src=x onerror="window.pwned=1"Evil', JSON.stringify(st));
    expect(st.takes === 4 && st.walls <= 60 && st.plates <= 6 && st.portals <= 2 && st.par <= 30, JSON.stringify(st));
    expect(st.spout.x <= 800 && st.spout.y >= 0 && Object.values(st.tray).every((n) => n <= 5), JSON.stringify(st));
    expect(st.scaffold <= 20 && st.fans.length <= 4 && st.belts.length <= 6 && st.seesaws.length <= 4, JSON.stringify(st));
    expect(st.fans.every((f) => f.push.every((v) => Number.isFinite(v) && Math.abs(v) <= 2700) && f.x + f.w <= 800 && f.y + f.h <= 600), JSON.stringify(st.fans));
    expect(st.belts.every((b) => b.speed > 0 && b.speed <= 720) && st.seesaws.every((p) => p.left >= 45 && p.left <= 220 && p.right >= 45 && p.right <= 220), JSON.stringify(st));
    await page.evaluate(() => { game.run(); game.finish(); });
    expect(errors.length === 0, errors.join('; '));
  });
}

await test('custom link: a broken link on hashchange opens the picker', async (open) => {
  const { page, errors } = await open('?level=2');
  await page.evaluate(() => (location.hash = '#custom/@@@'));
  await page.waitForFunction(() => !document.getElementById('select').hidden, null, { timeout: 3000 });
  expect(errors.length === 0, errors.join('; '));
});

for (const value of ['not json', '{"walls":5,"spout":"x"}', '[1]', 'null']) {
  await test(`editor: corrupt overdub.draft=${value} is ignored`, async (open) => {
    const { page, errors } = await open('', `localStorage.setItem('overdub.draft', ${JSON.stringify(value)})`);
    await page.click('#make-board');
    const d = await page.evaluate(() => game.editor.draft);
    expect(d.walls.length >= 0 && d.spout && d.goal, JSON.stringify(d));
    expect(errors.length === 0, errors.join('; '));
  });
}

const verifiedDraft = async (page) => {
  await page.evaluate(() => game.editor.open());
  await page.click('#ed-test');
  await page.evaluate(() => { game.run(); game.finish(); });
  await page.click('#edit-board');
  expect(!(await page.evaluate(() => document.getElementById('ed-share').disabled)), 'draft did not verify');
};

await test('editor: Esc, right-click or a tool key mid-drag puts the board back and keeps Share honest', async (open) => {
  const { page, errors } = await open('?level=1', withDraft(DROP));
  await verifiedDraft(page);
  const before = JSON.stringify(await page.evaluate(() => game.editor.draft));
  const m = await boardMouse(page);
  for (const [tool, from, cancel] of [['v', [100, 520], 'Escape'], ['s', [300, 300], 'Escape'], ['v', [100, 520], 'w'], ['v', [100, 520], 'right']]) {
    await page.keyboard.press(tool);
    await page.mouse.move(...m.at(...from));
    await page.mouse.down();
    await page.mouse.move(...m.at(600, 200), { steps: 4 });
    if (cancel === 'right') await page.mouse.click(...m.at(600, 200), { button: 'right' });
    else await page.keyboard.press(cancel);
    await page.mouse.up();
    const st = await page.evaluate(() => ({ draft: JSON.stringify(game.editor.draft), locked: document.getElementById('ed-share').disabled }));
    expect(st.draft === before, `${tool}/${cancel} left the board changed: ${st.draft}`);
    expect(!st.locked, `${tool}/${cancel} locked an unchanged board`);
  }
  const url = await page.evaluate(() => game.editor.shareUrl());
  const ok = await page.evaluate(async (code) => {
    const c = await import('./src/custom.js');
    const d = c.decodeBoard(code);
    return c.verifySolution(c.toLevel(d), d.solution);
  }, url.split('#custom/')[1]);
  expect(ok, 'the shared solution does not solve the shared board');
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: typing a name is one undo step, and renaming keeps the verification', async (open) => {
  const { page, errors } = await open('?level=1', withDraft(DROP));
  await verifiedDraft(page);
  await page.fill('#ed-name', '');
  await page.type('#ed-name', 'Hello world');
  await page.press('#ed-name', 'Enter');
  expect((await draft(page)).name === 'Hello world', JSON.stringify(await draft(page)));
  expect(!(await page.evaluate(() => document.getElementById('ed-share').disabled)), 'renaming locked Share');
  await page.click('#ed-undo');
  expect((await draft(page)).name === 'Straight down', `one undo left ${(await draft(page)).name}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: Enter on a focused button presses it, and M mutes', async (open) => {
  const { page, errors } = await open('?level=1', withDraft(DROP));
  await page.evaluate(() => game.editor.open());
  await page.keyboard.press('m');
  expect(await page.evaluate(() => localStorage.getItem('overdub.muted') === '1'), 'M did not mute in the editor');
  await page.focus('#ed-test');
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => !game.editor.active && game.state.custom?.label === 'Test'), 'Enter on Test did nothing');
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: the share card closes on Esc and on any edit', async (open) => {
  const { page, errors } = await open('?level=1', withDraft(DROP));
  await verifiedDraft(page);
  const card = () => page.evaluate(() => !document.getElementById('card').hidden);
  await page.click('#ed-share');
  expect(await card(), 'no share card');
  await page.keyboard.press('Escape');
  expect(!(await card()), 'Esc left the share card open');
  await page.click('#ed-share');
  await page.locator('#ed-tray .stepper button', { hasText: '+' }).first().click();
  expect(!(await card()), 'an edit left a stale share card open');
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: Clear asks first, and Cancel keeps the board', async (open) => {
  const { page, errors } = await open('?level=1', withDraft(DROP));
  await page.evaluate(() => game.editor.open());
  await page.click('#ed-clear');
  expect((await cardText(page)).includes('Clear the board'), await cardText(page));
  await page.locator('#card-buttons button', { hasText: 'Cancel' }).click();
  expect((await draft(page)).name === 'Straight down', 'Cancel cleared the board');
  await page.click('#ed-clear');
  await page.locator('#card-buttons button', { hasText: 'Clear' }).click();
  expect((await draft(page)).name === 'My board', 'Clear did not clear');
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: the Test par is the par the link plays with', async (open) => {
  const { page, errors } = await open('?level=1', withDraft({ ...FIRST_TAKE, solution: null }));
  await page.evaluate(() => game.editor.open());
  await page.click('#ed-test');
  await page.evaluate((sol) => { game.place(sol[0]); game.run(); game.finish(); }, FIRST_TAKE.solution);
  const text = await cardText(page);
  const url = await page.evaluate(() => game.editor.shareUrl());
  const par = await page.evaluate(async (code) => (await import('./src/custom.js')).toLevel((await import('./src/custom.js')).decodeBoard(code)).par, url.split('#custom/')[1]);
  expect(text.includes(`par: ${par} part`), `card "${text}" vs link par ${par}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('custom link: Remix adds a board, and a reload reopens the editor with it, not the link', async (open) => {
  const probe = await open('?level=1');
  const code = await encode(probe.page, FIRST_TAKE);
  const { page, errors } = await open(`#custom/${code}`, `localStorage.getItem('overdub.draft') || ${withDraft(DROP)}`);
  await page.click('#edit-board');
  expect(await page.evaluate(() => location.hash === '#edit'), await page.evaluate(() => location.hash));
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('overdub.boards')).list.map((d) => d.name));
  expect(JSON.stringify(kept) === '["Straight down","Tiny First Take"]', `Remix should add a board, not replace one: ${kept}`);
  await page.reload();
  await page.waitForFunction(() => window.game);
  const st = await page.evaluate(() => ({ active: game.editor.active, name: game.editor.draft.name }));
  expect(st.active && st.name === 'Tiny First Take', JSON.stringify(st));
  await page.keyboard.press('b');
  await page.locator('.board-card').nth(2).click();
  expect(await page.evaluate(() => location.hash === ''), 'leaving the editor kept #edit');
  expect(errors.length === 0, errors.join('; '));
});

await test('custom link: leaving a shared built-in board drops its link from the URL', async (open) => {
  const { page, errors } = await open('#first-take/p160.120.15');
  await page.click('#next-btn');
  expect(await page.evaluate(() => location.hash === ''), await page.evaluate(() => location.hash));
  expect(errors.length === 0, errors.join('; '));
});

await test('custom link: a link whose solution fails cannot be re-shared', async (open) => {
  const probe = await open('?level=1');
  const code = await encode(probe.page, { ...FIRST_TAKE, solution: [[{ type: 'plank', x: 700, y: 100, angle: 0 }]] });
  const { page, errors } = await open(`#custom/${code}`);
  const st = await page.evaluate(() => ({ watch: document.getElementById('watch').hidden, share: document.getElementById('share').disabled, url: game.state.custom.shareUrl() }));
  expect(st.watch && st.share && st.url === null, JSON.stringify(st));
  expect(errors.length === 0, errors.join('; '));
});

await test('the solved card shows the time, the best and the maker time', async (open) => {
  const { page } = await open(board('first-take'));
  await playGolden(page, {});
  await page.evaluate(() => game.finish());
  const first = await cardText(page);
  expect(first.includes('⏱') && /(beat|matched) the maker's/.test(first), first);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('overdub.best'))['first-take'].time);
  expect(stored > 0, `stored time ${stored}`);
  await page.evaluate(() => { game.loadLevel(0); game.place([{ type: 'plank', x: 300, y: 250, angle: 15 }]); game.run(); game.finish(); });
  const second = await cardText(page);
  expect(!second.includes('Solved') || /best \d|new best/.test(second), second);
});

// ---------- editor pieces: scaffolding, fans, belts, seesaws ----------

const FAN_RELAY = {
  name: 'Fan relay',
  takes: 2,
  tray: {},
  spout: { x: 80, y: 60 },
  goal: { x: 630, y: 500, w: 140, h: 76 },
  walls: [[20, 20, 20, 580], [20, 580, 780, 580], [780, 580, 780, 20], [380, 280, 380, 340], [380, 340, 560, 340], [560, 340, 560, 260]],
  scaffold: [[40, 120, 380, 240]],
  plates: [{ x: 385, y: 310, w: 170, h: 28 }],
  fans: [{ x: 30, y: 470, w: 170, h: 105, push: [1800, 0], plate: 0 }],
};

await test('editor: places scaffolding, a fan, a belt and a seesaw, and sets each up in the inspector', async (open) => {
  const { page, errors } = await open('');
  await page.click('#make-board');
  const m = await boardMouse(page);
  const insp = page.locator('#ed-inspect');
  const chip = (name) => insp.getByRole('button', { name, exact: true }).click();
  const step = (row, sign) => insp.getByRole('button', { name: `${sign === '+' ? 'Increase' : 'Decrease'} ${row.toLowerCase()}`, exact: true }).click();
  await page.keyboard.press('p');
  await m.drag([60, 540], [180, 570]);
  await page.keyboard.press('p');
  await m.drag([300, 540], [400, 570]);
  await page.keyboard.press('a');
  await m.drag([60, 200], [360, 260]);
  expect((await insp.textContent()).includes('take 1 only'), await insp.textContent());
  await page.keyboard.press('f');
  await m.drag([640, 100], [740, 480]);
  await chip('→');
  await chip('Gale');
  await chip('B');
  await page.keyboard.press('c');
  await m.drag([200, 420], [480, 470]);
  await chip('Fast');
  await chip('⇄ Reverse');
  await page.keyboard.press('e');
  await m.click(420, 330);
  await step('Left arm', '+');
  await step('Right arm', '+');
  await step('Angle', '+');
  await page.keyboard.press('r');
  const d = await draft(page);
  expect(JSON.stringify(d.scaffold) === '[[60,200,360,260]]', JSON.stringify(d.scaffold));
  expect(JSON.stringify(d.fans) === '[{"x":640,"y":100,"w":100,"h":380,"push":[2700,0],"plate":1}]', JSON.stringify(d.fans));
  expect(JSON.stringify(d.belts) === '[{"wall":[480,470,200,420],"speed":360}]', JSON.stringify(d.belts));
  expect(JSON.stringify(d.seesaws) === '[{"x":420,"y":330,"angle":30,"left":100,"right":60}]', JSON.stringify(d.seesaws));
  await page.keyboard.press('x');
  await m.click(120, 555);
  expect((await draft(page)).fans[0].plate === 0, 'deleting plate A did not keep the fan on the old plate B');
  await page.keyboard.press('v');
  await m.drag([420, 338], [300, 338]);
  expect((await draft(page)).seesaws[0].x === 300, JSON.stringify((await draft(page)).seesaws));
  await page.keyboard.press('e');
  for (let i = 0; i < 4; i++) await m.click(100 + i * 150, 150);
  expect((await draft(page)).seesaws.length === 4 && (await status(page)).includes('up to 4 seesaws'), await status(page));
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: Test plays a draft where ghost 1 rides scaffolding onto the plate that powers a fan', async (open) => {
  const { page, errors } = await open('?level=1', withDraft(FAN_RELAY));
  await page.evaluate(() => game.editor.open());
  await page.click('#ed-test');
  const first = await page.evaluate(() => {
    game.run();
    game.finish();
    const { rec, level } = game.state;
    return { success: rec.success, plates: rec.platesDown.at(-1), scaffold: level.scaffold.length, when: level.fans[0].when };
  });
  expect(!first.success && first.plates === 'A' && first.scaffold === 1 && first.when.join() === 'A', JSON.stringify(first));
  const second = await page.evaluate(() => {
    game.keep();
    game.run();
    game.finish();
    return { success: game.state.rec.success, fan: game.state.rec.fanOn.some(Boolean) };
  });
  expect(second.success && second.fan, JSON.stringify(second));
  await page.click('#edit-board');
  expect(!(await page.evaluate(() => document.getElementById('ed-share').disabled)), 'the fan relay did not verify');
  const url = await page.evaluate(() => game.editor.shareUrl());
  const shared = await page.evaluate(async (code) => {
    const c = await import('./src/custom.js');
    const d = c.decodeBoard(code);
    return { scaffold: d.scaffold, fans: d.fans, ok: c.verifySolution(c.toLevel(d), d.solution) };
  }, url.split('#custom/')[1]);
  expect(shared.ok && JSON.stringify(shared.scaffold) === JSON.stringify(FAN_RELAY.scaffold) && JSON.stringify(shared.fans) === JSON.stringify(FAN_RELAY.fans), JSON.stringify(shared));
  expect(errors.length === 0, errors.join('; '));
});

await test('custom link: scaffolding, fans, belts and seesaws survive the link and a Remix', async (open) => {
  const probe = await open('?level=1');
  const board = { ...FAN_RELAY, belts: [{ wall: [420, 200, 600, 180], speed: 100 }], seesaws: [{ x: 300, y: 420, angle: 345, left: 120, right: 60 }], solution: [[], []] };
  const code = await encode(probe.page, board);
  const { page, errors } = await open(`#custom/${code}`);
  const lv = await page.evaluate(() => {
    const { scaffold, fans, belts, seesaws } = game.state.level;
    return { scaffold, fans, belts, seesaws, watch: !document.getElementById('watch').hidden };
  });
  expect(lv.watch, 'the maker solution did not verify');
  expect(JSON.stringify(lv.scaffold) === JSON.stringify(board.scaffold) && lv.fans[0].when.join() === 'A', JSON.stringify(lv));
  expect(JSON.stringify(lv.belts) === JSON.stringify(board.belts) && JSON.stringify(lv.seesaws) === JSON.stringify(board.seesaws), JSON.stringify(lv));
  await page.click('#edit-board');
  const d = await draft(page);
  for (const key of ['scaffold', 'fans', 'belts', 'seesaws']) expect(JSON.stringify(d[key]) === JSON.stringify(board[key]), `${key}: ${JSON.stringify(d[key])}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: a mute pad picks its ghost, and survives the link', async (open) => {
  const { page, errors } = await open('');
  await page.click('#make-board');
  const m = await boardMouse(page);
  const insp = page.locator('#ed-inspect');
  await page.keyboard.press('u');
  await m.drag([300, 300], [400, 380]);
  expect((await insp.textContent()).includes('Mutes'), await insp.textContent());
  await page.locator('.ed-rules [data-step="takes"] button', { hasText: '+' }).click();
  await page.keyboard.press('v');
  await m.click(350, 340);
  await insp.getByRole('button', { name: 'ghost 2', exact: true }).click();
  const d = await draft(page);
  expect(JSON.stringify(d.mutes) === '[{"x":300,"y":300,"w":100,"h":80,"take":1}]', JSON.stringify(d.mutes));
  const round = await page.evaluate(async (d) => {
    const c = await import('./src/custom.js');
    return c.decodeBoard(c.encodeBoard(c.sanitizeDraft(d))).mutes;
  }, d);
  expect(JSON.stringify(round) === JSON.stringify(d.mutes), JSON.stringify(round));
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: a seesaw that cuts through a wall blocks Test and says why', async (open) => {
  const { page, errors } = await open('?level=1', withDraft({ ...DROP, walls: [...DROP.walls, [450, 300, 450, 500]], seesaws: [{ x: 400, y: 400, angle: 0, left: 100, right: 100 }] }));
  await page.evaluate(() => game.editor.open());
  expect((await page.textContent('#ed-verify')).includes('cuts through a wall'), await page.textContent('#ed-verify'));
  await page.click('#ed-test');
  expect(await page.evaluate(() => game.editor.active), 'Test ran with a broken seesaw');
  expect((await status(page)).includes('cuts through a wall'), await status(page));
  expect((await page.textContent('#ed-inspect')).includes("can't stand here"), await page.textContent('#ed-inspect'));
  const m = await boardMouse(page);
  await page.keyboard.press('v');
  await m.drag([400, 408], [200, 408]);
  await page.click('#ed-test');
  expect(await page.evaluate(() => !game.editor.active && game.state.level.seesaws[0].x === 200), 'moving the seesaw clear did not allow Test');
  expect(errors.length === 0, errors.join('; '));
});

await test('my boards: New, switch, rename, delete, and they survive a reload', async (open) => {
  const { page, errors } = await open('', withDraft(DROP));
  await page.click('#make-board');
  const names = () => page.evaluate(() => [...document.querySelectorAll('#ed-board option')].map((o) => o.textContent));
  expect(JSON.stringify(await names()) === '["1. Straight down"]', JSON.stringify(await names()));
  await page.click('#ed-new');
  expect(await page.evaluate(() => game.editor.draft.name === 'My board' && !game.editor.draft.solution), 'New did not start from the starter board');
  await page.click('#ed-new');
  expect((await status(page)).includes('still empty'), await status(page));
  await page.fill('#ed-name', 'Second');
  await page.press('#ed-name', 'Enter');
  expect(JSON.stringify(await names()) === '["1. Straight down","2. Second"]', JSON.stringify(await names()));
  expect((await page.textContent('#make-board')).includes('Your boards (2)'), await page.textContent('#make-board'));
  await page.selectOption('#ed-board', '0');
  expect(await page.evaluate(() => game.editor.draft.name) === 'Straight down', 'switching did not open the first board');
  await page.keyboard.press('Control+z');
  expect(await page.evaluate(() => game.editor.draft.name) === 'Straight down', 'undo crossed into the other board');
  await page.reload();
  await page.waitForFunction(() => window.game);
  expect(await page.evaluate(() => game.editor.active && game.editor.draft.name === 'Straight down'), 'reload lost the open board');
  await page.click('#ed-delete');
  expect((await cardText(page)).includes("can't be undone"), await cardText(page));
  await page.locator('#card-buttons button', { hasText: 'Delete' }).click();
  expect(JSON.stringify(await names()) === '["1. Second"]', JSON.stringify(await names()));
  await page.click('#ed-delete');
  await page.locator('#card-buttons button', { hasText: 'Delete' }).click();
  expect(JSON.stringify(await names()) === '["1. My board"]', `deleting the last board: ${JSON.stringify(await names())}`);
  expect((await page.textContent('#make-board')).includes('Make a board'), await page.textContent('#make-board'));
  await page.click('#ed-delete');
  expect(await page.locator('#card').isHidden(), 'deleting an untouched board asked first');
  expect(errors.length === 0, errors.join('; '));
});

await test('my boards: the picker lists your boards and opens the one you click', async (open) => {
  const boards = { current: 0, list: [DROP, { ...DROP, name: 'Second' }] };
  const { page, errors } = await open('', `localStorage.setItem('overdub.boards', ${JSON.stringify(JSON.stringify(boards))})`);
  expect(await picking(page), 'picker not open');
  const names = await page.$$eval('#mine-grid .board-card.mine .name', (els) => els.map((e) => e.textContent));
  expect(JSON.stringify(names) === '["Straight down","Second"]', JSON.stringify(names));
  await page.locator('#mine-grid .board-card.mine', { hasText: 'Second' }).click();
  expect(await page.evaluate(() => game.editor.active && game.editor.draft.name === 'Second'), 'clicking a board did not open it');
  await page.keyboard.press('b');
  await page.locator('#mine-grid .new-board').click();
  expect(await page.evaluate(() => game.editor.active && game.editor.draft.name === 'My board'), 'New board did not open a fresh board');
  await page.evaluate(() => game.openSelect());
  expect(await page.$$eval('#mine-grid .board-card.mine', (els) => els.length) === 2, 'an untouched board was listed');
  expect(errors.length === 0, errors.join('; '));
});

await test('my boards: no section until you build something', async (open) => {
  const { page, errors } = await open('');
  expect(await page.evaluate(() => document.getElementById('select-mine').hidden), 'Your boards shown with nothing built');
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: old boards get ids, and saving keeps a board another tab added', async (open) => {
  const boards = { current: 0, list: [DROP, { ...DROP, name: 'Second' }] };
  const { page, errors } = await open('#edit', `localStorage.getItem('overdub.boards') || localStorage.setItem('overdub.boards', ${JSON.stringify(JSON.stringify(boards))})`);
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('overdub.boards')).list);
  const ids = (await saved()).map((d) => d.id);
  expect(ids.every((id) => typeof id === 'string' && id) && new Set(ids).size === 2, JSON.stringify(ids));
  await page.evaluate(() => {
    const b = JSON.parse(localStorage.getItem('overdub.boards'));
    b.list.push({ ...b.list[1], id: 'other-tab', name: 'From elsewhere' });
    localStorage.setItem('overdub.boards', JSON.stringify(b));
  });
  await page.locator('#ed-tray .stepper button', { hasText: '+' }).first().click();
  const names = (await saved()).map((d) => d.name);
  expect(JSON.stringify(names) === '["Straight down","Second","From elsewhere"]', `a stale save dropped a board: ${names}`);
  expect((await draft(page)).tray.plank === 1, JSON.stringify(await draft(page)));
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: two tabs see each other\'s new and deleted boards and keep their open one', async (open) => {
  const { page: a, errors, ctx } = await open('#edit', withDraft(DROP));
  const b = await ctx.newPage();
  b.on('pageerror', (e) => errors.push(e.message));
  await b.goto(base + '#edit');
  await b.waitForFunction(() => window.game?.editor.active);
  const names = (page) => page.evaluate(() => [...document.querySelectorAll('#ed-board option')].map((o) => o.textContent));
  await b.click('#ed-new');
  await b.fill('#ed-name', 'From B');
  await b.press('#ed-name', 'Enter');
  await a.waitForFunction(() => document.querySelectorAll('#ed-board option').length === 2);
  expect(JSON.stringify(await names(a)) === '["1. Straight down","2. From B"]', JSON.stringify(await names(a)));
  expect(await a.evaluate(() => game.editor.draft.name) === 'Straight down', 'tab A lost its open board');
  await a.locator('#ed-tray .stepper button', { hasText: '+' }).first().click();
  await b.waitForFunction(() => JSON.parse(localStorage.getItem('overdub.boards')).list[0].tray.plank === 1);
  expect(JSON.stringify(await names(b)) === '["1. Straight down","2. From B"]', `tab A's save dropped B's board: ${await names(b)}`);
  expect(await b.evaluate(() => game.editor.draft.name) === 'From B', 'tab B lost its open board');
  await b.selectOption('#ed-board', '0');
  expect(await b.evaluate(() => game.editor.draft.tray.plank) === 1, "tab B opened a stale copy of A's board");
  await b.selectOption('#ed-board', '1');
  await b.click('#ed-delete');
  await b.locator('#card-buttons button', { hasText: 'Delete' }).click();
  await a.waitForFunction(() => document.querySelectorAll('#ed-board option').length === 1);
  await a.locator('#ed-tray .stepper button', { hasText: '+' }).first().click();
  const saved = await a.evaluate(() => JSON.parse(localStorage.getItem('overdub.boards')).list.map((d) => d.name));
  expect(JSON.stringify(saved) === '["Straight down"]', `a deleted board came back: ${saved}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: across tabs, Undo never wipes the other tab\'s edits, and a deleted board stays deleted', async (open) => {
  const { page: a, errors, ctx } = await open('#edit', withDraft(DROP));
  const b = await ctx.newPage();
  b.on('pageerror', (e) => errors.push(e.message));
  await b.goto(base + '#edit');
  await b.waitForFunction(() => window.game?.editor.active);
  const ma = await boardMouse(a);
  const mb = await boardMouse(b);
  const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('overdub.boards')));
  await a.keyboard.press('w');
  await ma.drag([300, 300], [400, 300]);
  await b.waitForFunction(() => game.editor.draft.walls.length === 2);
  await b.keyboard.press('w');
  await mb.drag([300, 400], [400, 400]);
  await a.waitForFunction(() => game.editor.draft.walls.length === 3);
  expect(await a.evaluate(() => document.getElementById('ed-undo').disabled), "tab A can still undo back past tab B's edit");
  await a.keyboard.press('Control+z');
  const walls = [await a.evaluate(() => game.editor.draft.walls.length), (await draft(a)).walls.length];
  expect(JSON.stringify(walls) === '[3,3]', `Undo in tab A wiped tab B's wall: ${walls}`);

  await b.click('#ed-new');
  await b.fill('#ed-name', 'One');
  await b.press('#ed-name', 'Enter');
  await a.waitForFunction(() => document.querySelectorAll('#ed-board option').length === 2);
  await a.selectOption('#ed-board', '1');
  expect(await a.evaluate(() => game.editor.draft.name) === 'One', 'tab A did not open One');
  const one = (await saved(a)).list[1];
  await b.click('#ed-delete');
  await b.locator('#card-buttons button', { hasText: 'Delete' }).click();
  await a.waitForFunction(() => game.editor.draft.name === 'Straight down');
  expect((await status(a)).includes('That board was deleted in another tab'), await status(a));
  await a.keyboard.press('w');
  await ma.drag([300, 500], [400, 500]);
  const after = await saved(a);
  expect(JSON.stringify(after.list.map((d) => d.name)) === '["Straight down"]' && after.list[0].walls.length === 4, `a deleted board came back: ${JSON.stringify(after.list.map((d) => [d.name, d.walls.length]))}`);
  await b.evaluate((one) => {
    const s = JSON.parse(localStorage.getItem('overdub.boards'));
    s.list.push(one);
    localStorage.setItem('overdub.boards', JSON.stringify(s));
  }, one);
  await a.locator('#ed-tray .stepper button', { hasText: '+' }).first().click();
  const names = (await saved(a)).list.map((d) => d.name);
  expect(JSON.stringify(names) === '["Straight down"]', `a stale save brought a deleted board back: ${names}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: Delete or R while dragging edits the dragged item and ends the drag', async (open) => {
  const { page, errors } = await open('#edit');
  await page.waitForFunction(() => window.game?.editor.active);
  const m = await boardMouse(page);
  const hold = async (from, key, to) => {
    await page.mouse.move(...m.at(...from));
    await page.mouse.down();
    await page.keyboard.press(key);
    await page.mouse.move(...m.at(...to), { steps: 4 });
    await page.mouse.up();
  };
  await page.keyboard.press('v');
  await hold([400, 580], 'Delete', [400, 450]);
  const d = await draft(page);
  expect(JSON.stringify(d.walls) === '[[20,20,20,580],[780,580,780,20]]', `Delete mid-drag moved the wrong wall: ${JSON.stringify(d.walls)}`);
  await page.keyboard.press('Control+z');
  expect((await draft(page)).walls.length === 3, 'Undo did not bring the floor back');
  await page.keyboard.press('d');
  await m.drag([400, 150], [400, 250]);
  await page.keyboard.press('v');
  await hold([400, 200], 'Backspace', [500, 200]);
  expect((await draft(page)).gates.length === 0, JSON.stringify((await draft(page)).gates));
  await page.keyboard.press('e');
  await hold([300, 400], 'r', [200, 200]);
  const saw = (await draft(page)).seesaws;
  expect(saw.length === 1 && saw[0].x === 300 && saw[0].y === 400 && saw[0].angle === 15, `R mid-drag: ${JSON.stringify(saw)}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('my boards: a solved board on the starter layout is listed, asks before Delete, and Remix keeps it', async (open) => {
  const solved = { ...starterDraft(), id: 'solved-starter', solution: [[{ type: 'plank', x: 60, y: 100, angle: 30 }]] };
  const boards = { current: 0, list: [solved] };
  const { page, errors } = await open('', `localStorage.getItem('overdub.boards') || localStorage.setItem('overdub.boards', ${JSON.stringify(JSON.stringify(boards))})`);
  expect(!(await page.evaluate(() => document.getElementById('select-mine').hidden)), 'Your boards hidden');
  expect(await page.$$eval('#mine-grid .board-card.mine', (els) => els.length) === 1, 'the solved board is not listed');
  expect((await page.textContent('#make-board')).includes('Your board'), await page.textContent('#make-board'));
  await page.evaluate((code) => (location.hash = `#custom/${code}`), encodeBoard({ ...starterDraft(), ...DROP, solution: null }));
  await page.waitForFunction(() => game.state.custom?.label === 'Custom');
  await page.click('#edit-board');
  const list = (await page.evaluate(() => JSON.parse(localStorage.getItem('overdub.boards')).list)).map((d) => [d.name, !!d.solution]);
  expect(JSON.stringify(list) === '[["My board",true],["Straight down",false]]', `Remix overwrote the solved board: ${JSON.stringify(list)}`);
  await page.selectOption('#ed-board', '0');
  await page.click('#ed-delete');
  expect((await cardText(page)).includes("can't be undone"), 'deleting a solved board did not ask first');
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: Redo button, Ctrl+Shift+Z and Ctrl+Y redo an undo; a new edit clears redo', async (open) => {
  const { page, errors } = await open('?level=1', withDraft(DROP));
  await page.evaluate(() => game.editor.open());
  const m = await boardMouse(page);
  const walls = async () => (await draft(page)).walls.length;
  const redoOff = () => page.evaluate(() => document.getElementById('ed-redo').disabled);
  expect(await redoOff(), 'Redo enabled with nothing to redo');
  await page.keyboard.press('w');
  await m.drag([300, 300], [400, 300]);
  expect((await walls()) === 2, String(await walls()));
  await page.keyboard.press('Control+z');
  expect((await walls()) === 1 && !(await redoOff()), 'undo did not offer redo');
  await page.keyboard.press('Control+Shift+z');
  expect((await walls()) === 2, 'Ctrl+Shift+Z did not redo');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+y');
  expect((await walls()) === 2, 'Ctrl+Y did not redo');
  await page.click('#ed-undo');
  await page.click('#ed-redo');
  expect((await walls()) === 2 && (await redoOff()), 'the Redo button did not redo');
  await page.keyboard.press('Control+z');
  await m.drag([300, 400], [400, 400]);
  expect(await redoOff(), 'a new edit kept the redo stack');
  await page.keyboard.press('Control+Shift+z');
  expect(JSON.stringify((await draft(page)).walls.at(-1)) === '[300,400,400,400]', JSON.stringify((await draft(page)).walls));
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: a gate delay steps through its settings, and survives the link', async (open) => {
  const { page, errors } = await open('');
  await page.click('#make-board');
  const m = await boardMouse(page);
  const row = page.locator('#ed-inspect .ed-row', { hasText: 'Delay' });
  const shown = () => row.locator('output').textContent();
  const button = (sign) => row.getByRole('button', { name: `${sign === '+' ? 'Increase' : 'Decrease'} delay`, exact: true });
  await page.keyboard.press('p');
  await m.drag([60, 540], [180, 570]);
  await page.keyboard.press('d');
  await m.drag([400, 300], [400, 450]);
  expect((await shown()) === 'none' && (await button('−').isDisabled()), `a new gate has no delay: ${await shown()}`);
  for (const want of ['0.25s', '0.5s', '1s', '1.5s', '2s']) {
    await button('+').click();
    expect((await shown()) === want, `${await shown()} != ${want}`);
  }
  expect(await button('+').isDisabled(), 'the stepper stops at 2s');
  await button('−').click();
  const d = await draft(page);
  expect(d.gates.length === 1 && d.gates[0].delay === 180, JSON.stringify(d.gates));
  const round = await page.evaluate(async (d) => {
    const c = await import('./src/custom.js');
    const back = c.decodeBoard(c.encodeBoard(c.sanitizeDraft(d)));
    return { gates: back.gates, level: c.toLevel(back).gates };
  }, d);
  expect(JSON.stringify(round.gates) === JSON.stringify(d.gates) && round.level[0].delay === 180, JSON.stringify(round));
  await page.click('#ed-test');
  expect((await page.evaluate(() => game.state.level.gates[0].delay)) === 180, 'Test lost the delay');
  const code = await encode(page, { ...DROP, plates: [{ x: 600, y: 540, w: 60, h: 30 }], gates: [{ wall: [300, 400, 300, 580], plate: 0, delay: 60 }] });
  const shared = await open(`#custom/${code}`);
  expect((await shared.page.evaluate(() => game.state.level.gates[0].delay)) === 60, 'the opened link lost the delay');
  expect(errors.length === 0 && shared.errors.length === 0, errors.concat(shared.errors).join('; '));
});

await test('slapback: arriving after the delayed gate shut again says so', async (open) => {
  const { page, errors } = await open(board('slapback'));
  await page.evaluate(() => {
    const sol = game.state.level.solution;
    game.place(sol[0]);
    game.run();
    game.finish();
    game.keep();
    game.place([{ type: 'plank', x: 360, y: 80, angle: 15 }]);
    game.run();
    game.finish();
  });
  const text = await cardText(page);
  expect(text.includes('reached the gate late') && text.includes('1.5s'), text);
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: a mute pad or fan inside a no-parts zone can be picked, resized and erased', async (open) => {
  const zone = { x: 200, y: 150, w: 400, h: 350 };
  const { page, errors } = await open('?level=1', withDraft({ ...DROP, takes: 2, noBuild: [zone], mutes: [{ x: 300, y: 300, w: 90, h: 80, take: 0 }, { x: 510, y: 420, w: 90, h: 80, take: 0 }], fans: [{ x: 450, y: 200, w: 60, h: 100, push: [0, -1800], plate: -2 }] }));
  await page.evaluate(() => game.editor.open());
  const m = await boardMouse(page);
  const title = () => page.textContent('#ed-inspect b');
  await page.keyboard.press('v');
  await m.click(340, 340);
  expect((await title()) === 'Mute pad', await title());
  await m.click(480, 250);
  expect((await title()) === 'Fan', await title());
  await m.drag([600, 500], [580, 470]);
  const d = await draft(page);
  expect(d.mutes[1].w === 70 && d.mutes[1].h === 50 && JSON.stringify(d.noBuild[0]) === JSON.stringify(zone), `the shared corner did not resize the mute pad: ${JSON.stringify(d)}`);
  await page.keyboard.press('x');
  await m.click(340, 340);
  await m.click(480, 250);
  const after = await draft(page);
  expect(after.mutes.length === 1 && !after.fans.length && after.noBuild.length === 1, JSON.stringify(after));
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: Test stores only a solve that verifies, and keeps a leaner stored one', async (open) => {
  const { page, errors } = await open('?level=1', withDraft({ ...DROP, tray: { plank: 1 } }));
  const plank = { type: 'plank', x: 600, y: 300, angle: 0 };
  const solve = async (parts) => {
    await page.evaluate(() => game.editor.open());
    await page.click('#ed-test');
    await page.evaluate((parts) => { game.place(parts); game.run(); game.finish(); }, parts);
    expect((await cardText(page)).includes('Solved'), await cardText(page));
    await page.click('#edit-board');
    return page.evaluate(() => game.editor.draft.solution);
  };
  const cheat = await solve([plank, { ...plank, y: 200 }]);
  expect(cheat === null, `a machine over the tray was stored: ${JSON.stringify(cheat)}`);
  expect((await solve([plank])).flat().length === 1, 'a fair solve was not stored');
  expect(JSON.stringify(await solve([])) === '[[]]', 'a leaner solve did not replace the stored one');
  expect(JSON.stringify(await solve([plank])) === '[[]]', 'a solve with more parts replaced a leaner one');
  expect((await draft(page)).solution.flat().length === 0, JSON.stringify(await draft(page)));
  expect(errors.length === 0, errors.join('; '));
});

const missOnce = (page) => page.evaluate(() => { game.run(); game.finish(); });

await test('hint ladder: after 3 misses a Nudge glows, then Show the part outlines it, then no more', async (open) => {
  const { page, errors } = await open(board('first-take'));
  for (let i = 0; i < 2; i++) {
    await missOnce(page);
    expect(!(await cardText(page)).includes('Nudge'), `Nudge offered after ${i + 1} misses`);
    await page.locator('#card-buttons button', { hasText: 'Redo' }).click();
  }
  await missOnce(page);
  await page.locator('#card-buttons button', { hasText: 'Nudge' }).click();
  let st = await page.evaluate(() => ({ mode: game.state.mode, hint: game.state.hint }));
  expect(st.mode === 'build' && st.hint.take === 0 && st.hint.level === 1, JSON.stringify(st));
  expect((await status(page)).includes('glow'), await status(page));
  await missOnce(page);
  await page.locator('#card-buttons button', { hasText: 'Show the part' }).click();
  st = await page.evaluate(() => game.state.hint);
  expect(st.level === 2, JSON.stringify(st));
  expect((await status(page)).includes('dashed outline'), await status(page));
  await missOnce(page);
  expect(!(await cardText(page)).includes('💡'), 'a hint was offered after the outline');
  await page.evaluate(() => game.loadLevel(1));
  expect(await page.evaluate(() => game.state.hint === null && game.state.misses === 0), 'hint carried to the next board');
  expect(errors.length === 0, errors.join('; '));
});

await test('hint ladder: a ghost off the maker route points back at its take', async (open) => {
  const { page, errors } = await open(board('hold-the-door'));
  await missOnce(page);
  await page.locator('#card-buttons button', { hasText: 'Keep' }).click();
  for (let i = 0; i < 3; i++) {
    await missOnce(page);
    if (i < 2) await page.locator('#card-buttons button', { hasText: 'Redo' }).click();
  }
  await page.locator('#card-buttons button', { hasText: 'Nudge' }).click();
  const st = await page.evaluate(() => game.state.hint);
  expect(st.take === 0, JSON.stringify(st));
  expect((await status(page)).includes('undo back to take 1'), await status(page));
  expect(errors.length === 0, errors.join('; '));
});

await test('piece tips: the first board with a piece points at it once; Got it or a run dismisses it for good', async (open) => {
  const { page, errors } = await open(board('hold-the-door'));
  await page.waitForTimeout(100);
  expect(await page.isVisible('#tip'), 'no tip on the first board with plates');
  expect((await page.textContent('#tip-text')).includes('Plate A'), await page.textContent('#tip-text'));
  await page.click('#tip-ok');
  expect(await page.isHidden('#tip'), 'Got it did not close the tip');
  await page.reload();
  await page.waitForFunction(() => window.game);
  await page.waitForTimeout(100);
  expect(await page.isHidden('#tip'), 'the plates tip came back');
  await page.evaluate(() => game.loadLevel(game.LEVELS.findIndex((l) => l.id === 'vanishing-bridge')));
  await page.waitForTimeout(100);
  expect((await page.textContent('#tip-text')).includes('Scaffolding'), await page.textContent('#tip-text'));
  await page.evaluate(() => game.run());
  await page.waitForTimeout(100);
  expect(await page.isHidden('#tip'), 'running did not close the tip');
  const seen = await page.evaluate(() => JSON.parse(localStorage.getItem('overdub.tips')));
  expect(JSON.stringify(seen) === '["plates","scaffold"]', JSON.stringify(seen));
  expect(errors.length === 0, errors.join('; '));
});

await test('ghost scrub: in build mode the timeline previews where kept ghosts are', async (open) => {
  const { page, errors } = await open(board('hold-the-door'));
  expect(await page.evaluate(() => getComputedStyle(document.getElementById('timeline')).visibility === 'hidden'), 'timeline shown with no ghosts');
  await page.evaluate(() => { const g = window.game; g.place(g.state.level.solution[0]); g.run(); g.finish(); g.keep(); });
  const shown = await page.waitForFunction(() => game.state.mode === 'build' && getComputedStyle(document.getElementById('timeline')).visibility === 'visible', null, { timeout: 3000 }).then(() => true, () => false);
  expect(shown, 'no timeline in build mode with a ghost');
  await page.locator('#scrub').fill('240');
  expect(await page.evaluate(() => game.state.peek) === 240, await page.evaluate(() => game.state.peek));
  await page.waitForFunction(() => document.getElementById('tl-time').textContent === '2.0s', null, { timeout: 5000 }).catch(() => {});
  expect((await page.textContent('#tl-time')) === '2.0s', await page.textContent('#tl-time'));
  await page.click('#tl-play');
  await page.waitForTimeout(300);
  const st = await page.evaluate(() => ({ peek: game.state.peek, playing: game.state.peekPlaying }));
  expect(st.playing && st.peek > 240, `play carries on from the scrubbed moment: ${JSON.stringify(st)}`);
  await page.evaluate(() => game.run());
  expect(await page.evaluate(() => game.state.peek === null && !game.state.peekPlaying), 'the preview leaked into the run');
  expect(errors.length === 0, errors.join('; '));
});

await test('build undo: Ctrl+Z steps back through placing, moving and removing, Ctrl+Shift+Z redoes', async (open) => {
  const { page, errors } = await open(board('hold-the-door'));
  const parts = () => page.evaluate(() => JSON.stringify(game.state.current.map(({ x, y, angle }) => [x, y, angle])));
  const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.evaluate(() => game.place([{ type: 'long', x: 300, y: 120, angle: 15 }]));
  await settle();
  await page.evaluate(() => { game.state.current[0].x = 340; game.state.current[0].angle = 30; });
  await settle();
  await page.evaluate(() => { game.state.current = []; });
  await settle();
  expect((await parts()) === '[]', await parts());
  await page.keyboard.press('Control+z');
  expect((await parts()) === '[[340,120,30]]', await parts());
  await page.keyboard.press('Control+z');
  expect((await parts()) === '[[300,120,15]]', await parts());
  await page.keyboard.press('Control+z');
  expect((await parts()) === '[]', await parts());
  await page.keyboard.press('Control+z');
  expect((await parts()) === '[]', 'undo past the start did something');
  await page.keyboard.press('Control+Shift+Z');
  await page.keyboard.press('Control+Shift+Z');
  expect((await parts()) === '[[340,120,30]]', await parts());
  await page.evaluate(() => { game.run(); game.finish(); });
  await page.locator('#card-buttons button', { hasText: 'Keep' }).click();
  await settle();
  await page.keyboard.press('Control+z');
  expect(await page.evaluate(() => game.state.committed.length === 1 && game.state.current.length === 0), 'undo reached into a kept take');
  expect(errors.length === 0, errors.join('; '));
});

await test('picker cards show each board\'s difficulty', async (open) => {
  const { page, errors } = await open('');
  const shown = await page.$$eval('#select-grid .board-card', (cards) => cards.map((c) => c.querySelector('.diff')?.getAttribute('title')));
  const want = LEVELS.map((l) => `Difficulty ${l.difficulty} of 5`);
  expect(JSON.stringify(shown) === JSON.stringify(want), JSON.stringify(shown));
  expect(errors.length === 0, errors.join('; '));
});

await test('the solved card tells what each ghost did', async (open) => {
  const { page, errors } = await open(board('step-aside'));
  await page.evaluate(() => {
    const g = window.game;
    const sol = g.state.level.solution;
    sol.forEach((take, k) => { g.place(take); g.run(); g.finish(); if (k < sol.length - 1) g.keep(); });
  });
  const story = await page.textContent('#card .story');
  expect(/ghost 1 held plate A for \d\.\d s, then was muted at \d\.\d s/.test(story), story);
  await page.evaluate(() => game.loadLevel(0));
  await page.evaluate(() => { game.place(game.state.level.solution[0]); game.run(); game.finish(); });
  expect(await page.locator('#card .story').count() === 0, 'a one-take board told a ghost story');
  expect(errors.length === 0, errors.join('; '));
});

await test('living title: the attract run lights up the OVERDUB letters', async (open) => {
  const { page, errors } = await open('');
  await page.waitForFunction(() => [...document.querySelectorAll('#select .big-title span')].some((s) => s.getAnimations().length), null, { timeout: 20000 });
  expect(await page.getAttribute('#select .big-title', 'aria-label') === 'OVERDUB', 'title lost its accessible name');
  expect(errors.length === 0, errors.join('; '));
});

await test('solved cards show your own winning machine; a machine that no longer solves falls back', async (open) => {
  const golden = LEVELS.find((l) => l.id === 'relay').solution;
  const seed = `localStorage.setItem('overdub.solved', JSON.stringify(['relay', 'catapult']));
    localStorage.setItem('overdub.best', JSON.stringify({ relay: { parts: 2, takes: 3, stars: 2, time: 1000, machine: ${JSON.stringify(golden)} }, catapult: { parts: 1, takes: 2, stars: 1, time: 900, machine: [[], []] } }));`;
  const { page, errors } = await open('', seed);
  await filled(page);
  const card = (name) => page.locator('#select-grid .board-card').filter({ has: page.locator('.name', { hasText: new RegExp(`^\\d+\\. ${name}$`) }) });
  expect(await card('Relay').evaluate((c) => c.classList.contains('has-machine')), 'Relay card does not show the machine');
  expect(!(await card('Catapult').evaluate((c) => c.classList.contains('has-machine'))), 'a failing machine was drawn');
  await page.evaluate(() => { game.loadLevel(0); game.place(game.state.level.solution[0]); game.run(); game.finish(); });
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('overdub.best'))['first-take'].machine);
  expect(JSON.stringify(stored) === JSON.stringify(LEVELS[0].solution), JSON.stringify(stored));
  expect(errors.length === 0, errors.join('; '));
});

await test('review 2: a kept part under a resting mouse cannot be turned or deleted', async (open) => {
  const { page, errors } = await open(board('hold-the-door'));
  await page.evaluate(() => game.place([{ type: 'long', x: 350, y: 120, angle: 150 }]));
  const box = await page.locator('#board').boundingBox();
  await page.mouse.move(box.x + (350 / 800) * box.width, box.y + (120 / 600) * box.height);
  await page.keyboard.press(' ');
  await page.evaluate(() => game.finish());
  await page.keyboard.press('Enter');
  await page.keyboard.press('e');
  await page.mouse.wheel(0, 100);
  const a = await page.evaluate(() => game.state.committed[0]?.parts[0].angle);
  expect(a === 150, `locked part turned to ${a}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('review 2: Enter on a keyboard-focused button presses it instead of a shortcut', async (open) => {
  const { page, errors } = await open(board('hold-the-door'));
  await page.evaluate(() => { game.place([{ type: 'long', x: 350, y: 120, angle: 150 }]); game.run(); game.finish(); });
  await page.focus('#card-buttons button:nth-child(2)');
  await page.keyboard.press('Enter');
  const st = await page.evaluate(() => ({ mode: game.state.mode, committed: game.state.committed.length }));
  expect(st.mode === 'build' && st.committed === 0, `Enter on Redo did: ${JSON.stringify(st)}`);
  await page.focus('#tray button');
  await page.keyboard.press('Enter');
  const held = await page.evaluate(() => ({ n: game.state.current.length, held: !!game.state.held }));
  expect(held.n === 2 && !held.held, `Enter on a tray button: ${JSON.stringify(held)}`);
  const before = await page.evaluate(() => game.state.selected && { x: game.state.selected.x, y: game.state.selected.y });
  await page.keyboard.press('ArrowLeft');
  const after = await page.evaluate(() => game.state.selected && { x: game.state.selected.x, y: game.state.selected.y });
  expect(before && after && after.x === before.x - 10 && after.y === before.y, `arrow nudge: ${JSON.stringify([before, after])}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('review 2: shortcuts still work after touching the timeline', async (open) => {
  const { page, errors } = await open(board('first-take'));
  await page.evaluate(() => { game.place([{ type: 'plank', x: 600, y: 300, angle: 0 }]); game.run(); game.finish(); });
  await page.click('#scrub');
  await page.keyboard.press(' ');
  expect((await page.evaluate(() => game.state.mode)) === 'build', 'Space after the scrubber did not redo');
  expect(errors.length === 0, errors.join('; '));
});

await test('review 2: Ctrl+Z does not bring back parts from before Reset or from another board', async (open) => {
  const { page, errors } = await open(board('first-take'));
  await page.evaluate(() => game.place([{ type: 'plank', x: 600, y: 300, angle: 0 }]));
  await page.waitForTimeout(100);
  await page.click('#reset');
  await page.keyboard.press('Control+z');
  expect((await page.evaluate(() => game.state.current.length)) === 0, 'undo crossed Reset');
  expect(errors.length === 0, errors.join('; '));
});

await test('review 2: the hint ladder moves on to the next take', async (open) => {
  const { page, errors } = await open(board('hold-the-door'));
  const miss = () => page.evaluate(() => { game.run(); game.finish(); });
  await page.evaluate(() => game.place(game.state.level.solution[0]));
  await miss();
  await page.evaluate(() => game.keep());
  for (let i = 0; i < 3; i++) {
    await miss();
    if (i < 2) await page.keyboard.press(' ');
  }
  const labels = () => page.evaluate(() => [...document.querySelectorAll('#card-buttons button')].map((b) => b.textContent));
  expect((await labels()).includes('💡 Nudge'), JSON.stringify(await labels()));
  await page.locator('#card-buttons button', { hasText: 'Nudge' }).click();
  expect((await page.evaluate(() => game.state.hint)).take === 1, 'hint not on take 2');
  expect(errors.length === 0, errors.join('; '));
});

await test('review 2: the game still starts when localStorage throws', async (open) => {
  const { page, errors } = await open(board('first-take'), () => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } }));
  expect(await page.evaluate(() => !!window.game), 'no game');
  expect(errors.length === 0, errors.join('; '));
});

await test('review 2: replaying a solve fires its goal burst again', async (open) => {
  const { page, errors } = await open(board('first-take'));
  await page.evaluate(() => { game.place(game.state.level.solution[0]); });
  await page.keyboard.press(' ');
  await page.waitForFunction(() => game.state.mode === 'result' || game.state.encore, null, { timeout: 30000 });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => game.state.mode === 'result', null, { timeout: 30000 });
  const before = await page.evaluate(() => game.fx().spawned);
  await page.keyboard.press('p');
  await page.waitForFunction(() => game.state.mode === 'result', null, { timeout: 30000 });
  const after = await page.evaluate(() => game.fx().spawned);
  expect(after - before > 40, `replay spawned only ${after - before}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('stats strip: lifetime numbers and a jump to the first unsolved board', async (open) => {
  const { page: fresh } = await open('');
  expect(await fresh.evaluate(() => document.getElementById('select-stats').hidden), 'stats shown with nothing solved');
  const { page, errors } = await open('', () => {
    localStorage.setItem('overdub.solved', JSON.stringify(['first-take', 'hold-the-door']));
    localStorage.setItem('overdub.best', JSON.stringify({ 'first-take': { parts: 1, takes: 1, stars: 3, time: 1 }, 'hold-the-door': { parts: 3, takes: 2, stars: 1, time: 99999, machine: [[], []] } }));
  });
  await page.waitForFunction(() => /⏱ 1 beat/.test(document.getElementById('select-stats').textContent), null, { timeout: 10000 }).catch(() => {});
  const text = await page.evaluate(() => document.getElementById('select-stats').textContent);
  const next = LEVELS.findIndex((l) => !['first-take', 'hold-the-door'].includes(l.id));
  expect(/🎯 1 at par/.test(text) && /⏱ 1 beat/.test(text) && /👻 1 ghost/.test(text) && text.includes(`${next + 1}. ${LEVELS[next].name}`), text);
  await page.locator('#select-stats .continue').click();
  expect((await page.evaluate(() => game.state.level.id)) === LEVELS[next].id, 'continue went elsewhere');
  expect(errors.length === 0, errors.join('; '));
});

await test('solution gallery: Other ways plays solver finishes, steps through them, and returns to your machine', async (open) => {
  const { page, errors } = await open(board('first-take'));
  await page.evaluate(() => { game.place(game.state.level.solution[0]); game.run(); game.finish(); });
  await page.waitForFunction(() => document.getElementById('card-text').textContent.includes('Solved'), null, { timeout: 30000 });
  const mine = await storage(page);
  await page.locator('#card-buttons button', { hasText: 'Other ways' }).click();
  expect((await status(page)).includes('Another way (1 of'), await status(page));
  await page.waitForFunction(() => game.state.demo?.done, null, { timeout: 30000 });
  expect((await cardText(page)).includes('Another way (1 of'), await cardText(page));
  await page.locator('#card-buttons button', { hasText: 'Next way' }).click();
  expect((await status(page)).includes('(2 of'), await status(page));
  await page.waitForFunction(() => game.state.demo?.done, null, { timeout: 30000 });
  await page.locator('#card-buttons button', { hasText: 'Back to mine' }).click();
  const st = await page.evaluate(() => ({ mode: game.state.mode, demo: !!game.state.demo, parts: game.state.current.map((p) => `${p.x},${p.y}`) }));
  expect(st.mode === 'build' && !st.demo && st.parts.join() === '160,120', JSON.stringify(st));
  expect(JSON.stringify(await storage(page)) === JSON.stringify(mine), 'watching other ways changed your saved best');
  expect(errors.length === 0, errors.join('; '));
});

await test('looper: a ring per take, and a ghost ring lights once its ghost arms', async (open) => {
  const { page, errors } = await open(board('hold-the-door'));
  const lit = () => page.evaluate(() => {
    const d = document.getElementById('looper').getContext('2d').getImageData(0, 0, 120, 120).data;
    let blue = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i + 2] > 200 && d[i] < 140) blue++;
    return blue;
  });
  await page.evaluate(() => { const g = window.game; g.place(g.state.level.solution[0]); g.run(); g.finish(); g.keep(); g.place(g.state.level.solution[1]); });
  const before = await lit();
  await page.evaluate(() => { game.run(); game.finish(); });
  await page.waitForTimeout(100);
  const after = await lit();
  expect(after > before + 50, `ghost 1 ring did not light: ${before} -> ${after}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('keeping a take sweeps its path in its colour; undoing it rewinds', async (open) => {
  const { page, errors } = await open(board('hold-the-door'));
  await page.evaluate(() => { game.place(game.state.level.solution[0]); game.run(); game.finish(); game.keep(); });
  expect((await page.evaluate(() => game.state.keepFx?.i)) === 0, 'no sweep after keeping');
  await page.waitForTimeout(1400);
  expect((await page.evaluate(() => game.state.keepFx)) == null, 'sweep never ended');
  await page.click('#undo');
  const rw = await page.evaluate(() => ({ committed: game.state.committed.length, i: game.state.rewindFx?.i }));
  expect(rw.committed === 0 && rw.i === 0, `undo did not rewind: ${JSON.stringify(rw)}`);
  await page.waitForTimeout(900);
  expect((await page.evaluate(() => game.state.rewindFx)) == null, 'rewind never ended');
  expect(errors.length === 0, errors.join('; '));
});

await test('hovering a solved card plays your machine in it, and leaving stops it', async (open) => {
  const golden = LEVELS.find((l) => l.id === 'hold-the-door').solution;
  const { page, errors } = await open('', `localStorage.setItem('overdub.solved', '["hold-the-door"]'); localStorage.setItem('overdub.best', JSON.stringify({ 'hold-the-door': { parts: 2, takes: 2, stars: 2, time: 500, machine: ${JSON.stringify(golden)} } }));`);
  await filled(page);
  const card = page.locator('#select-grid .board-card.has-machine');
  await card.hover();
  await page.waitForTimeout(300);
  expect((await page.locator('.card-run').count()) === 1, 'no run canvas on hover');
  await page.mouse.move(2, 2);
  expect((await page.locator('.card-run').count()) === 0, 'run canvas stayed after leaving');
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: Estimate difficulty sweeps the solved board in workers and reports a difficulty', async (open) => {
  const { page, errors } = await open('?level=1', withDraft(FIRST_TAKE));
  await page.evaluate(() => game.editor.open());
  const out = () => page.evaluate(() => document.getElementById('ed-est-out').textContent);
  expect(!(await page.locator('#ed-est').isDisabled()), 'estimate disabled on a solved draft');
  await page.click('#ed-est');
  await page.waitForFunction(() => /difficulty \d of 5/.test(document.getElementById('ed-est-out').textContent), null, { timeout: 90000 });
  expect(/About \d+ ways to finish take 1 with one plank/.test(await out()), await out());
  await page.locator('[data-step="takes"] button').last().click();
  expect((await out()) === '', `a stale estimate stayed after an edit: ${await out()}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: Estimate difficulty says so when a worker fails instead of sticking on Stop', async (open) => {
  const failing = `window.Worker = class { postMessage() { setTimeout(() => this.onerror?.(Object.assign(new Event('error'), { message: 'worker crashed' }))); } terminate() {} };`;
  const { page, errors } = await open('?level=1', `${withDraft(FIRST_TAKE)}; ${failing}`);
  await page.evaluate(() => game.editor.open());
  await page.click('#ed-est');
  await page.waitForFunction(() => document.getElementById('ed-est-out').textContent.includes('failed'));
  const st = await page.evaluate(() => ({ button: document.getElementById('ed-est').textContent, out: document.getElementById('ed-est-out').textContent, live: document.getElementById('ed-est-out').getAttribute('aria-live') }));
  expect(st.button === '📊 Estimate difficulty' && st.out.includes('worker crashed') && st.live === 'polite', JSON.stringify(st));
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: after a solve in Test the hint and Watch catch up, and a solved draft tests that way', async (open) => {
  const { page, errors } = await open('?level=1', withDraft(DROP));
  await page.evaluate(() => game.editor.open());
  const chrome = () => page.evaluate(() => ({ hint: document.getElementById('hint').textContent, watch: !document.getElementById('watch').hidden }));
  await page.click('#ed-test');
  let c = await chrome();
  expect(c.hint.includes('Solve it to unlock') && !c.watch, JSON.stringify(c));
  await page.evaluate(() => { game.place([]); game.run(); game.finish(); });
  expect((await cardText(page)).includes('Solved'), await cardText(page));
  c = await chrome();
  expect(c.hint.includes('solved') && c.watch, `stale after the solve: ${JSON.stringify(c)}`);
  await page.click('#edit-board');
  await page.click('#ed-test');
  c = await chrome();
  expect(c.hint.includes('solved') && c.watch, `a solved draft tested as unsolved: ${JSON.stringify(c)}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: ＋ New goes back to an empty board instead of piling up another', async (open) => {
  const { page, errors } = await open('?level=1', withDraft(DROP));
  await page.evaluate(() => game.editor.open());
  await page.click('#ed-new');
  await page.selectOption('#ed-board', '0');
  await page.click('#ed-new');
  const b = await page.evaluate(() => JSON.parse(localStorage.getItem('overdub.boards')));
  expect(b.list.length === 2 && b.current === 1, `${b.list.length} boards, open ${b.current}`);
  await page.selectOption('#ed-board', '0');
  await page.evaluate(() => game.editor.openNew());
  const again = await page.evaluate(() => JSON.parse(localStorage.getItem('overdub.boards')));
  expect(again.list.length === 2 && again.current === 1, `the picker's new board piled up: ${again.list.length} boards`);
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: steppers and tools are labelled for assistive tech, and arrow keys nudge the selection undoably', async (open) => {
  const { page, errors } = await open('?level=1', withDraft(DROP));
  await page.evaluate(() => game.editor.open());
  const names = await page.evaluate(() => [...document.querySelectorAll('#editor .stepper button')].map((b) => b.getAttribute('aria-label')));
  expect(names.includes('Increase takes') && names.includes('Decrease par') && names.includes('Increase plank count') && names.every(Boolean), JSON.stringify(names));
  const pressed = () => page.evaluate(() => [...document.querySelectorAll('#ed-tools .tool')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.tool));
  expect(JSON.stringify(await pressed()) === '["select"]', JSON.stringify(await pressed()));
  await page.keyboard.press('w');
  expect(JSON.stringify(await pressed()) === '["wall"]', JSON.stringify(await pressed()));
  await page.keyboard.press('v');
  const m = await boardMouse(page);
  await m.click(100, 60);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  expect(JSON.stringify((await draft(page)).spout) === '{"x":120,"y":70}', JSON.stringify((await draft(page)).spout));
  await page.keyboard.press('Control+z');
  expect(JSON.stringify((await draft(page)).spout) === '{"x":120,"y":60}', `undo did not take back one nudge: ${JSON.stringify((await draft(page)).spout)}`);
  await page.keyboard.press('o');
  await m.click(300, 200);
  await m.click(500, 200);
  await page.keyboard.press('v');
  await m.click(300, 200);
  await page.keyboard.press('ArrowUp');
  expect(JSON.stringify((await draft(page)).portals) === '[{"a":[300,190],"b":[500,190]}]', JSON.stringify((await draft(page)).portals));
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: a gate with no plates has no delay to set, and losing its last plate clears the delay', async (open) => {
  const { page, errors } = await open('');
  await page.click('#make-board');
  const m = await boardMouse(page);
  const delayRow = () => page.locator('#ed-inspect .ed-row', { hasText: 'Delay' }).count();
  await page.keyboard.press('d');
  await m.drag([400, 300], [400, 450]);
  expect((await delayRow()) === 0, 'a gate with no plates offers a delay');
  await page.keyboard.press('p');
  await m.drag([60, 540], [180, 570]);
  await page.keyboard.press('v');
  await m.click(400, 380);
  expect((await delayRow()) === 1, 'a gate with a plate offers no delay');
  await page.getByRole('button', { name: 'Increase delay', exact: true }).click();
  expect((await draft(page)).gates[0].delay === 30, JSON.stringify((await draft(page)).gates));
  await page.keyboard.press('x');
  await m.click(120, 555);
  expect((await draft(page)).gates[0].delay === 0, `the delay outlived the last plate: ${JSON.stringify((await draft(page)).gates)}`);
  await page.click('#ed-test');
  expect((await page.evaluate(() => game.state.level.gates[0].delay)) === undefined, 'Test kept a delay with no plates');
  expect(errors.length === 0, errors.join('; '));
});

await test('picker cards badge the pieces and parts a board is the first to use', async (open) => {
  const { page, errors } = await open('');
  const badges = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#select-grid .board-card')].filter((c) => c.querySelector('.new-piece')).map((c) => [c.querySelector('.name').textContent.replace(/^\d+\. /, ''), c.querySelector('.new-piece').textContent])));
  expect(badges['Call and Response'] === 'first: plate + gate' && !badges['Hold the Door'] && badges['Catapult'] === 'first: fixed seesaw' && badges['Step Aside'] === 'first: mute pad' && !badges['First Take'], JSON.stringify(badges));
  expect(errors.length === 0, errors.join('; '));
});

await test('tape echo: the live take is dry and older ghosts sit further back', async (open) => {
  const { page, errors } = await open(board('relay'));
  const sends = await page.evaluate(async () => {
    const g = window.game;
    g.audio.unlock();
    const sol = g.state.level.solution;
    sol.slice(0, -1).forEach((t) => { g.place(t); g.run(); g.finish(); g.keep(); });
    g.place(sol.at(-1));
    g.run();
    await new Promise((r) => setTimeout(r, 400));
    return g.audio.buses.slice(0, sol.length).map((b) => +b.echo.send.gain.value.toFixed(3));
  });
  expect(sends.length === 3 && sends[2] === 0 && sends[1] > 0 && sends[0] > sends[1], JSON.stringify(sends));
  expect(errors.length === 0, errors.join('; '));
});

await test('reduced motion: no shake or flash and a light confetti on a solve', async (open) => {
  const peak = async (reduce) => {
    const { page, errors } = await open(board('catapult'));
    await page.emulateMedia({ reducedMotion: reduce ? 'reduce' : 'no-preference' });
    await page.evaluate(() => {
      window.peak = { shake: 0, flash: 0, particles: 0 };
      const watch = () => {
        const f = game.fx();
        for (const k in f) window.peak[k] = Math.max(window.peak[k] ?? 0, f[k]);
        requestAnimationFrame(watch);
      };
      watch();
    });
    await playGolden(page);
    await page.waitForFunction(() => game.state.mode === 'result', null, { timeout: 30000 });
    await page.waitForTimeout(300);
    expect(errors.length === 0, errors.join('; '));
    return page.evaluate(() => window.peak);
  };
  const calm = await peak(true);
  const full = await peak(false);
  expect(full.shake > 0 && full.flash > 0, `no effects without reduced motion: ${JSON.stringify(full)}`);
  expect(calm.shake === 0 && calm.flash === 0, JSON.stringify(calm));
  expect(calm.spawned < full.spawned * 0.6, `${calm.spawned} vs ${full.spawned} particles`);
});

await test('a long status line never moves the board, and its title holds the whole text', async (open) => {
  const long = `▶ ${'ghost 1 rolls down the ramp and holds the gate open while you '.repeat(6)}(Esc to stop)`;
  for (const device of [undefined, { viewport: { width: 901, height: 700 } }, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }]) {
    const { page, errors } = await open(board('hold-the-door'), null, device);
    await page.waitForFunction(() => document.getElementById('board').getAnimations().length === 0);
    const st = await page.evaluate(async (long) => {
      const top = () => document.getElementById('board').getBoundingClientRect().top;
      const el = document.getElementById('status');
      el.textContent = 'Solved!';
      const short = top();
      el.textContent = long;
      await new Promise((r) => setTimeout(r));
      return { short, long: top(), title: el.title === long, clipped: el.scrollHeight > el.clientHeight };
    }, long);
    expect(Math.abs(st.short - st.long) < 0.5 && st.title && st.clipped, `${JSON.stringify(device?.viewport ?? 'desktop')}: ${JSON.stringify(st)}`);
    expect(errors.length === 0, errors.join('; '));
  }
});

await test('picker: the solved ✓ survives a long name and the difficulty dots sit above the hover run', async (open) => {
  const hold = LEVELS.find((l) => l.id === 'hold-the-door');
  const { page, errors } = await open('', `localStorage.setItem('overdub.solved', '["hold-the-door"]'); localStorage.setItem('overdub.best', ${JSON.stringify(JSON.stringify({ 'hold-the-door': { parts: 2, stars: 2, machine: hold.solution } }))})`);
  const card = page.locator('#select-grid .board-card.solved');
  const mark = await card.evaluate((c) => {
    const m = c.querySelector('.solved-mark');
    const name = c.querySelector('.name');
    const [mb, cb] = [m?.getBoundingClientRect(), c.getBoundingClientRect()];
    return { found: !!m, inName: name.contains(m), inside: !!m && mb.right <= cb.right && mb.width > 0 };
  });
  expect(mark.found && !mark.inName && mark.inside, JSON.stringify(mark));
  await card.hover();
  await page.waitForSelector('#select-grid .board-card.solved .card-run');
  const onTop = await card.evaluate((c) => {
    const b = c.querySelector('.diff').getBoundingClientRect();
    return !!document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest('.diff');
  });
  expect(onTop, 'the hover run covers the difficulty dots');
  expect(errors.length === 0, errors.join('; '));
});

await test('studio: every board renders built, mid-run and solved with no page errors and no blank board', async (open) => {
  const { page, errors } = await open(`${board('first-take')}&theme=studio`);
  const bad = await page.evaluate(async () => {
    const g = window.game;
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const spread = () => {
      const cv = document.getElementById('board');
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      let lo = 765;
      let hi = 0;
      for (let i = 0; i < d.length; i += 4 * 97) {
        const v = d[i] + d[i + 1] + d[i + 2];
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
      return hi - lo;
    };
    const out = [];
    for (let i = 0; i < g.LEVELS.length; i++) {
      const id = g.LEVELS[i].id;
      g.loadLevel(i);
      const sol = g.state.level.solution;
      sol.forEach((take, k) => {
        g.place(take);
        if (k < sol.length - 1) {
          g.run();
          g.finish();
          g.keep();
        }
      });
      await frame();
      if (spread() < 200) out.push(`${id} build looks blank`);
      g.run();
      g.state.paused = true;
      g.state.tick = Math.floor(g.state.rec.ticks * 0.6);
      await frame();
      if (spread() < 200) out.push(`${id} mid-run looks blank`);
      g.finish();
      await frame();
      if (spread() < 200) out.push(`${id} solved looks blank`);
      if (!g.state.rec.success) out.push(`${id} golden did not solve`);
    }
    return out;
  });
  expect(await page.evaluate(() => game.theme()) === 'studio', 'studio is not active');
  expect(bad.length === 0, bad.join('; '));
  expect(errors.length === 0, errors.join('; '));
});

await test('studio: every part in every state, the picker, the editor and the phones render with no page errors', async (open) => {
  const { page, errors } = await open(`${board('billiards')}&theme=studio`);
  const drawn = await page.evaluate(async () => {
    const g = window.game;
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const types = ['plank', 'long', 'seesaw', 'trampoline', 'conveyor', 'bumper'];
    g.state.level = { ...g.state.level, takes: 3, tray: Object.fromEntries(types.map((t) => [t, 9])) };
    g.place(types.map((type, i) => ({ type, x: 90 + i * 125, y: 470, angle: -10 })));
    g.run();
    g.finish();
    g.keep();
    g.place(types.map((type, i) => ({ type, x: 90 + i * 125, y: 400, angle: 0 })));
    const seen = [];
    for (const p of g.state.current) {
      g.state.hover = p;
      await frame();
      g.state.hover = null;
      g.state.held = { part: p };
      await frame();
      p.y = 580;
      await frame();
      p.y = 400;
      g.state.held = null;
      seen.push(p.type);
    }
    g.run();
    await frame();
    g.state.paused = true;
    g.state.tick = 60;
    await frame();
    return seen;
  });
  expect(drawn.length === 6, `drew ${drawn}`);
  expect((await page.evaluate(() => document.querySelectorAll('#tray img').length)) === 6, 'a tray icon is missing');
  expect(await page.evaluate(() => getComputedStyle(document.getElementById('status')).fontFamily.includes('monospace')), 'the LCD status is not monospace');
  await page.evaluate(() => game.openSelect());
  await page.waitForTimeout(200);
  await page.click('#make-board');
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => document.body.classList.contains('editing')), 'the editor did not open');
  const sizes = [[390, 844], [844, 390], [360, 780]];
  for (const [width, height] of sizes) {
    const phone = await open(`${board('quartet')}&theme=studio`, null, { viewport: { width, height }, hasTouch: true, isMobile: true });
    await phone.page.evaluate(() => {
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
    });
    await phone.page.waitForTimeout(300);
    const w = await phone.page.evaluate(() => [innerWidth, document.documentElement.scrollWidth]);
    expect(w[0] === width && w[1] === width, `${width}x${height}: layout is ${w}`);
    expect(phone.errors.length === 0, phone.errors.join('; '));
  }
  expect(errors.length === 0, errors.join('; '));
});

await test('studio: picking it from the 🎨 menu restyles the page and redraws the board', async (open) => {
  const { page, errors } = await open(board('hold-the-door'));
  const pixel = () => page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => {
    const cv = document.getElementById('board');
    const k = cv.width / 800;
    res([...cv.getContext('2d').getImageData(5 * k, 5 * k, 1, 1).data].slice(0, 3).join());
  }))));
  const space = await pixel();
  const bg = () => page.evaluate(() => getComputedStyle(document.querySelector('#run')).backgroundImage);
  const spaceBg = await bg();
  await page.click('#theme-btn');
  expect(await page.locator('#theme-menu [data-theme="studio"]').isVisible(), 'Studio is not in the menu');
  await page.click('#theme-menu [data-theme="studio"]');
  await themed(page, 'studio');
  const t = await page.evaluate(() => ({ body: [...document.body.classList].filter((c) => c.startsWith('theme-')).join(), stored: localStorage.getItem('overdub.theme') }));
  expect(t.body === 'theme-studio' && t.stored === 'studio', `after picking Studio: ${JSON.stringify(t)}`);
  expect((await pixel()) !== space, 'the board did not redraw');
  expect((await bg()) !== spaceBg, 'the Run button did not become a console key');
  expect(errors.length === 0, errors.join('; '));
});

const chalkPixel = (page, x, y) =>
  page.evaluate(([x, y]) => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => {
    const cv = document.getElementById('board');
    const k = cv.width / 800;
    res([...cv.getContext('2d').getImageData(x * k, y * k, 1, 1).data].slice(0, 3).join());
  }))), [x, y]);

await test('chalk: every board renders built, mid-run and solved with no page errors', async (open) => {
  const { page, errors } = await open(`${board('first-take')}&theme=chalk`);
  const bad = await page.evaluate(async () => {
    const g = window.game;
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const spread = () => {
      const cv = document.getElementById('board');
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      let lo = 765;
      let hi = 0;
      for (let i = 0; i < d.length; i += 4 * 97) {
        const v = d[i] + d[i + 1] + d[i + 2];
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
      return hi - lo;
    };
    const out = [];
    for (let i = 0; i < g.LEVELS.length; i++) {
      g.loadLevel(i);
      const sol = g.state.level.solution;
      sol.forEach((take, k) => {
        g.place(take);
        if (k < sol.length - 1) {
          g.run();
          g.finish();
          g.keep();
        }
      });
      await frame();
      if (spread() < 200) out.push(`${g.LEVELS[i].id} build looks blank`);
      g.run();
      g.state.paused = true;
      g.state.tick = Math.floor(g.state.rec.ticks * 0.6);
      await frame();
      if (spread() < 200) out.push(`${g.LEVELS[i].id} mid-run looks blank`);
      g.finish();
      await frame();
      if (!g.state.rec.success) out.push(`${g.LEVELS[i].id} golden did not solve`);
    }
    return out;
  });
  expect(await page.evaluate(() => game.theme()) === 'chalk', 'chalk is not active');
  expect(bad.length === 0, bad.join('; '));
  expect(errors.length === 0, errors.join('; '));
});

await test('chalk: the chalk wobble is seeded, so a paused frame redraws identically', async (open) => {
  const { page, errors } = await open(`${board('quartet')}&theme=chalk`);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const same = await page.evaluate(async () => {
    const g = window.game;
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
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
    g.state.tick = Math.floor(g.state.rec.ticks * 0.6);
    await new Promise((r) => setTimeout(r, 1500));
    const grab = () => {
      const cv = document.getElementById('board');
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      let h = 0;
      for (let i = 0; i < d.length; i += 7) h = (h * 31 + d[i]) | 0;
      return h;
    };
    await frame();
    await frame();
    const a = grab();
    await frame();
    return a === grab();
  });
  expect(same, 'two frames of the same paused tick differ');
  expect(errors.length === 0, errors.join('; '));
});

await test('chalk: every part in every state, the picker, the editor and phones render with no page errors', async (open) => {
  const { page, errors } = await open(`${board('billiards')}&theme=chalk`);
  const drawn = await page.evaluate(async () => {
    const g = window.game;
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const types = ['plank', 'long', 'seesaw', 'trampoline', 'conveyor', 'bumper'];
    g.state.level = { ...g.state.level, takes: 3, tray: Object.fromEntries(types.map((t) => [t, 9])) };
    g.place(types.map((type, i) => ({ type, x: 90 + i * 125, y: 470, angle: -10 })));
    g.run();
    g.finish();
    g.keep();
    const [ax, ay, bx, by] = g.state.level.walls[0];
    const states = [];
    for (const [i, type] of types.entries()) {
      g.state.current = [];
      g.place([{ type, x: 90 + i * 125, y: 400, angle: 0 }, { type, x: Math.round((ax + bx) / 2), y: Math.round((ay + by) / 2), angle: 45 }]);
      const [ok, bad] = g.state.current;
      for (const look of ['hover', 'held', 'invalid']) {
        g.state.hover = look === 'hover' ? ok : null;
        g.state.held = look === 'held' ? { part: ok } : look === 'invalid' ? { part: bad } : null;
        await frame();
        states.push(`${type}:${look}`);
      }
    }
    g.state.held = null;
    g.state.hover = null;
    g.run();
    await frame();
    return states.length;
  });
  expect(drawn === 18, `drew ${drawn} part states`);
  expect((await page.evaluate(() => document.querySelectorAll('#tray img').length)) === 6, 'a tray icon is missing');
  expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily.includes('Chancery') || getComputedStyle(document.body).fontFamily.includes('Chalk')), 'the page is not in the handwriting font');
  const C = await page.evaluate(() => {
    const s = getComputedStyle(document.documentElement);
    return { invalid: s.getPropertyValue('--board-invalid').trim(), takes: [1, 2, 3, 4].map((i) => s.getPropertyValue(`--board-takes-${i}`).trim()) };
  });
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const near = C.takes.filter((t) => Math.hypot(...rgb(t).map((v, i) => v - rgb(C.invalid)[i])) < 110);
  expect(near.length === 0, `the invalid colour ${C.invalid} looks like take ${near}`);
  await page.evaluate(() => game.openSelect());
  await page.click('#make-board');
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => document.body.classList.contains('editing')), 'the editor did not open');
  for (const device of [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 360, height: 780 }]) {
    const phone = await open(`${board('quartet')}&theme=chalk`, null, { viewport: device, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    await phone.page.evaluate(() => {
      const g = window.game;
      g.place(g.state.level.solution[0]);
      g.run();
    });
    await phone.page.waitForTimeout(300);
    const w = await phone.page.evaluate(() => [innerWidth, document.documentElement.scrollWidth]);
    expect(w[1] <= w[0], `${device.width}px: the page overflows sideways (${w})`);
    expect(phone.errors.length === 0, phone.errors.join('; '));
  }
  expect(errors.length === 0, errors.join('; '));
});

await test('chalk: picking it from the 🎨 menu restyles the page and redraws the board', async (open) => {
  const { page, errors } = await open(board('hold-the-door'));
  const space = await chalkPixel(page, 5, 5);
  const bg = () => page.evaluate(() => getComputedStyle(document.querySelector('#run')).backgroundImage);
  const spaceBg = await bg();
  await page.click('#theme-btn');
  await page.click('#theme-menu [data-theme="chalk"]');
  await themed(page, 'chalk');
  const t = await page.evaluate(() => ({ body: [...document.body.classList].filter((c) => c.startsWith('theme-')), stored: localStorage.getItem('overdub.theme') }));
  expect(t.body.join() === 'theme-chalk' && t.stored === 'chalk', `after picking Chalkboard: ${JSON.stringify(t)}`);
  expect((await chalkPixel(page, 5, 5)) !== space, 'the board did not redraw');
  expect((await bg()) !== spaceBg, 'the Run button did not turn to chalk');
  expect(errors.length === 0, errors.join('; '));
});

await test('studio: the REC ring lights while the take records and goes out once it ends', async (open) => {
  const { page, errors } = await open(`${board('hold-the-door')}&theme=studio`);
  const red = await page.evaluate(async () => {
    const g = window.game;
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const ring = () => {
      const cv = document.getElementById('board');
      const k = cv.width / 800;
      const i = Math.min(g.state.tick, g.state.rec.ticks - 1) * 2;
      const [x, y] = [g.state.rec.frames[i], g.state.rec.frames[i + 1]];
      const c = cv.getContext('2d');
      let n = 0;
      for (let a = 0; a < 48; a++) {
        const [r, gr, b] = c.getImageData(Math.round((x + Math.cos(a) * 13.3) * k), Math.round((y + Math.sin(a) * 13.3) * k), 1, 1).data;
        if (r > 200 && gr < 110 && b < 100) n++;
      }
      return n;
    };
    const sol = g.state.level.solution;
    g.place(sol[0]);
    g.run();
    g.state.paused = true;
    g.state.tick = 40;
    await frame();
    const recording = ring();
    g.finish();
    await frame();
    const missed = ring();
    g.keep();
    g.place(sol[1]);
    g.run();
    g.finish();
    await frame();
    return { recording, missed, solved: ring(), success: g.state.rec.success };
  });
  expect(red.success, 'the golden solution did not solve');
  expect(red.recording >= 8, `the REC ring is not lit mid-take (${red.recording} red samples)`);
  expect(red.missed <= 2 && red.solved <= 2, `the REC ring is still lit after the take ended: ${JSON.stringify(red)}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('studio: on phones the LCD keeps its width, clears the board, and tray counts fit their buttons', async (open) => {
  for (const [width, height] of [[390, 844], [844, 390], [740, 360], [667, 375], [820, 1180]]) {
    const { page, errors } = await open(`${board('hold-the-door')}&theme=studio`, null, { viewport: { width, height }, hasTouch: true, isMobile: true });
    await themed(page, 'studio');
    const lcd = () => page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {})));
      const r = document.querySelector('#hud > div:first-child').getBoundingClientRect();
      return { w: Math.round(r.width), bottom: r.bottom, board: document.getElementById('board').getBoundingClientRect().top };
    });
    const build = await lcd();
    await page.evaluate(() => {
      const g = window.game;
      g.place(g.state.level.solution[0]);
      g.run();
      g.finish();
    });
    const missed = await lcd();
    await page.evaluate(() => {
      const g = window.game;
      g.keep();
      g.place(g.state.level.solution[1]);
      g.run();
      g.finish();
    });
    const solved = await lcd();
    expect(build.w === missed.w && build.w === solved.w, `${width}x${height}: the LCD width changes ${build.w} → ${missed.w} → ${solved.w}`);
    expect(build.bottom <= build.board - 6, `${width}x${height}: the LCD (bottom ${build.bottom}) runs into the board's bezel (board top ${build.board})`);
    for (const id of ['first-take', 'hold-the-door', 'boing', 'chord']) {
      const spill = await page.evaluate((id) => {
        const g = window.game;
        g.loadLevel(g.LEVELS.findIndex((l) => l.id === id));
        return [...document.querySelectorAll('#tray button')].filter((b) => b.scrollWidth > b.clientWidth).map((b) => b.textContent.trim());
      }, id);
      expect(spill.length === 0, `${width}x${height} ${id}: tray buttons overflow: ${spill}`);
    }
    expect(errors.length === 0, errors.join('; '));
  }
});

await test('chalk: on a landscape phone the status stays off the board and the timeline inside the frame', async (open) => {
  const { page, errors } = await open(`${board('hold-the-door')}&theme=chalk`, null, { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  const at = () => page.evaluate(() => {
    const b = (s) => document.querySelector(s).getBoundingClientRect();
    return { status: b('#status').bottom, board: b('#board').top, timeline: Math.max(b('#tl-play').bottom, b('#scrub').bottom), floor: innerHeight - parseFloat(getComputedStyle(document.body).getPropertyValue('--rail')) };
  });
  const build = await at();
  expect(build.status <= build.board - 2, `the status runs onto the board's outline (${JSON.stringify(build)})`);
  expect(build.timeline <= build.floor, `the frame covers the timeline (${JSON.stringify(build)})`);
  expect(errors.length === 0, errors.join('; '));
});

await test('chalk: the picker clears the ledge, the story keeps its size and both disclosures match', async (open) => {
  const { page, errors } = await open(`${board('hold-the-door')}&theme=chalk`);
  const sol = await page.evaluate(() => game.state.level.solution.length);
  for (let k = 0; k < sol; k++) {
    await page.evaluate((k) => {
      game.place(game.state.level.solution[k]);
      game.run();
      game.finish();
    }, k);
    if (k < sol - 1) await page.evaluate(() => game.keep());
  }
  const sizes = await page.evaluate(() => [...document.querySelectorAll('#card .story, #card .story b')].map((e) => getComputedStyle(e).fontSize));
  expect(sizes.length > 1 && new Set(sizes).size === 1, `the story's ghost names are not story-sized: ${sizes}`);
  const looks = await page.evaluate(() => ['#how', '#controls-help'].map((s) => {
    const d = document.querySelector(s);
    const m = getComputedStyle(d.querySelector('summary'));
    return [getComputedStyle(d).borderLeftWidth, m.maskImage || m.webkitMaskImage, m.fontSize].join(' ');
  }));
  expect(looks[0] === looks[1], `How it works and Controls differ: ${looks.join(' | ')}`);
  await page.evaluate(() => game.openSelect());
  await page.waitForTimeout(200);
  const gap = await page.evaluate(() => {
    const s = document.getElementById('select');
    s.scrollTop = s.scrollHeight;
    const last = [...s.querySelectorAll('.board-card')].at(-1).getBoundingClientRect().bottom;
    return innerHeight - parseFloat(getComputedStyle(document.body).getPropertyValue('--ledge')) - last;
  });
  expect(gap >= 0, `the ledge covers the last row of boards by ${-gap}px`);
  expect(errors.length === 0, errors.join('; '));
});

await test('the coach hint and the locked-part tag go through the theme labels hook', async (open) => {
  const spy = async (page) => {
    await page.evaluate(async () => {
      const { theme } = await import(new URL('src/themes/index.js', location.href));
      const draw = theme.draw.labels;
      window.labelled = new Set();
      theme.draw.labels = (c, list) => (list.forEach((l) => l.text && window.labelled.add(l.text)), draw(c, list));
    });
    await page.waitForTimeout(150);
    return page.evaluate(() => [...window.labelled]);
  };
  const first = await open(board('first-take'));
  const coach = await spy(first.page);
  expect(coach.includes('drag a plank here ↓'), `labels drawn: ${coach}`);
  const { page, errors } = await open(board('hold-the-door'));
  const part = await page.evaluate(() => {
    const g = window.game;
    g.place(g.state.level.solution[0]);
    g.run();
    g.finish();
    g.keep();
    return g.state.committed[0].parts[0];
  });
  const r = await page.locator('#board').boundingBox();
  await page.mouse.move(r.x + (part.x / 800) * r.width, r.y + (part.y / 600) * r.height);
  const locked = await spy(page);
  expect(locked.includes('🔒 locked (take 1)'), `labels drawn: ${locked}`);
  expect(first.errors.length === 0 && errors.length === 0, [...first.errors, ...errors].join('; '));
});

await test('picker: every new-piece badge sits inside its thumbnail, at every screen shape', async (open) => {
  for (const viewport of [{ width: 360, height: 780 }, { width: 390, height: 844 }, { width: 375, height: 667 }, { width: 844, height: 390 }, { width: 1280, height: 800 }])
    for (const th of ['space', 'chalk']) {
      const { page, errors } = await open(`?theme=${th}`, null, { viewport });
      await page.waitForFunction(() => window.game);
      const off = await page.evaluate(() =>
        [...document.querySelectorAll('#select-grid .board-card')].flatMap((c) => {
          const b = c.querySelector('.new-piece')?.getBoundingClientRect();
          const i = c.querySelector('img').getBoundingClientRect();
          return b && (b.top < i.top || b.bottom > i.bottom + 0.5) ? [`${c.querySelector('.name').textContent}: badge ${b.top | 0}-${b.bottom | 0}, thumbnail ${i.top | 0}-${i.bottom | 0}`] : [];
        }),
      );
      expect(off.length === 0, `${th} ${viewport.width}x${viewport.height}: ${off.join('; ')}`);
      expect(errors.length === 0, errors.join('; '));
    }
});

await test('labels: no wall, gate or pane crosses a no-parts or fan label on any board, bar a fan column too narrow for its caption (Space)', async (open) => {
  const { page, errors } = await open(board('first-take'));
  const bad = await page.evaluate(async () => {
    const { theme } = await import('/src/themes/index.js');
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const seen = [];
    const draw = theme.draw.labels;
    theme.draw.labels = (c, list) => {
      seen.push(...list.filter((l) => l.room).map((l) => ({ ...l, w: theme.draw.labelWidth(c, l) })));
      return draw(c, list);
    };
    const out = [];
    for (let i = 0; i < game.LEVELS.length; i++) {
      game.loadLevel(i);
      seen.length = 0;
      await frame();
      const lv = game.state.level;
      const segs = [...lv.walls, ...(lv.gates || []).map((g) => g.wall), ...(lv.tallies || []).map((t) => t.wall), ...(lv.belts || []).map((b) => b.wall)];
      for (const l of seen) {
        const x0 = l.align === 'right' ? l.x - l.w : l.x;
        const hit = segs.find(([ax, ay, bx, by]) => {
          for (let k = 0; k <= 200; k++) {
            const x = ax + ((bx - ax) * k) / 200;
            const y = ay + ((by - ay) * k) / 200;
            if (x > x0 + 1 && x < x0 + l.w - 1 && y > l.y - 9 && y < l.y + 1) return true;
          }
          return false;
        });
        if (hit) out.push(`${lv.id}: "${l.text}" crossed by ${hit}`);
      }
    }
    theme.draw.labels = draw;
    return [...new Set(out)];
  });
  const cramped = (b) => b.startsWith('relay-race: "fan: A');
  expect(bad.filter((b) => !cramped(b)).length === 0, bad.join('; '));
  expect(errors.length === 0, errors.join('; '));
});

await test('the icon, manifest and link-preview image all resolve, and the manifest icons exist', async (open) => {
  const { page, errors } = await open(board('first-take'));
  const bad = await page.evaluate(async () => {
    const urls = [...document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="manifest"]')].map((l) => l.href);
    const manifest = await (await fetch(document.querySelector('link[rel="manifest"]').href)).json();
    urls.push(...manifest.icons.map((i) => new URL(i.src, document.querySelector('link[rel="manifest"]').href).href));
    urls.push(new URL('docs/og.jpg', location.href).href);
    const out = [];
    for (const u of urls) {
      const r = await fetch(u);
      if (!r.ok) out.push(`${r.status} ${u}`);
    }
    if (manifest.start_url !== './' || manifest.display !== 'standalone') out.push('manifest start_url/display');
    return out;
  });
  expect(bad.length === 0, bad.join('; '));
  expect(errors.length === 0, errors.join('; '));
});

await test('phones held sideways: the header fits at 667 and 844 wide in every theme, and ⛶ goes full screen', async (open) => {
  for (const theme of ['space', 'steampunk', 'studio', 'chalk']) {
    for (const [width, height] of [[667, 375], [844, 390]]) {
      const { page, errors, ctx } = await open(`${board('hold-the-door')}&theme=${theme}`, null, { viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
      const r = await page.evaluate(() => {
        const edge = (id) => document.getElementById(id).getBoundingClientRect().right;
        return { vw: innerWidth, fs: getComputedStyle(document.getElementById('fs-btn')).display !== 'none', right: Math.max(edge('fs-btn'), edge('theme-btn')) };
      });
      expect(r.vw === width, `${theme} ${width}x${height}: the page lays out ${r.vw}px wide, so the phone zooms out`);
      expect(r.fs && r.right <= width, `${theme} ${width}x${height}: ⛶ or 🎨 is off screen (${r.right})`);
      if (theme === 'space' && width === 844) {
        await page.click('#fs-btn');
        await page.waitForFunction(() => document.getElementById('fs-btn').getAttribute('aria-pressed') === 'true', null, { timeout: 3000 }).catch(() => {});
        expect(await page.evaluate(() => !!document.fullscreenElement), '⛶ did not go full screen');
        await page.click('#fs-btn');
        await page.waitForFunction(() => !document.fullscreenElement && document.getElementById('fs-btn').getAttribute('aria-pressed') === 'false', null, { timeout: 3000 }).catch(() => {});
        const left = await page.evaluate(() => ({ el: document.fullscreenElement?.tagName ?? null, pressed: document.getElementById('fs-btn').getAttribute('aria-pressed') }));
        expect(!left.el && left.pressed === 'false', `⛶ did not leave full screen: ${JSON.stringify(left)}`);
      }
      expect(errors.length === 0, errors.join('; '));
      await ctx.close();
    }
  }
  const { page } = await open(board('hold-the-door'));
  expect(await page.evaluate(() => getComputedStyle(document.getElementById('fs-btn')).display === 'none'), '⛶ shows on desktop');
  const phone = await open(board('hold-the-door'), null, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  expect(await phone.page.evaluate(() => getComputedStyle(document.getElementById('fs-btn')).display === 'none'), '⛶ shows on a portrait phone');
});

await test('haptics: a phone buzzes when a ghost arms and at the goal, but not when muted or behind the picker', async (open) => {
  const stub = () => {
    window.__buzz = [];
    navigator.vibrate = (p) => (window.__buzz.push(p), true);
  };
  const device = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
  const play = async (page) => {
    await page.evaluate(() => {
      const g = window.game;
      const sol = g.state.level.solution;
      g.place(sol[0]);
      g.run();
      g.finish();
      g.keep();
      g.place(sol[1]);
      window.__buzz.length = 0;
      g.run();
    });
    await page.waitForFunction(() => game.state.rec && game.state.tick >= game.state.rec.ticks - 1, null, { timeout: 30000 });
    await page.waitForTimeout(300);
    return page.evaluate(() => window.__buzz);
  };
  const on = await open(board('hold-the-door'), stub, device);
  const buzzes = await play(on.page);
  expect(buzzes.includes(18), `no arm buzz: ${JSON.stringify(buzzes)}`);
  expect(buzzes.some((b) => Array.isArray(b) && b.length === 5), `no goal pattern: ${JSON.stringify(buzzes)}`);
  const muted = await open(board('hold-the-door'), () => {
    window.__buzz = [];
    navigator.vibrate = (p) => (window.__buzz.push(p), true);
    localStorage.setItem('overdub.muted', '1');
  }, device);
  expect(await muted.page.evaluate(() => game.audio.muted), 'the stored mute did not apply');
  expect((await play(muted.page)).length === 0, 'buzzed while muted');
  const picker = await open('', stub, device);
  await picker.page.waitForTimeout(3000);
  expect((await picker.page.evaluate(() => window.__buzz)).length === 0, 'buzzed behind the board picker');
  expect(on.errors.length + muted.errors.length + picker.errors.length === 0, [...on.errors, ...muted.errors, ...picker.errors].join('; '));
});

await test('haptics: a switch clicks on a phone, twice when it latches on and once when it goes off', async (open) => {
  const { page, errors } = await open(board('light-switch'), () => {
    window.__buzz = [];
    navigator.vibrate = (p) => (window.__buzz.push(p), true);
  }, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await page.evaluate(() => {
    const g = window.game;
    const sol = g.state.level.solution;
    sol.forEach((take, k) => {
      g.place(take);
      if (k < sol.length - 1) { g.run(); g.finish(); g.keep(); }
    });
    window.__buzz.length = 0;
    g.run();
  });
  await page.waitForFunction(() => game.state.rec && game.state.tick >= game.state.rec.ticks - 1, null, { timeout: 30000 });
  await page.waitForTimeout(300);
  const { buzzes, flips } = await page.evaluate(() => ({ buzzes: window.__buzz, flips: game.state.rec.events.filter((e) => e.kind === 'flip' && e.t <= game.state.rec.ticks - 1).map((e) => e.on) }));
  const clicks = buzzes.filter((b) => Array.isArray(b) && (b.join() === '14' || b.join() === '14,50,14')).map((b) => b.length > 1);
  expect(flips.length > 0 && flips.includes(true), `Light Switch's golden run never latches a switch on: ${JSON.stringify(flips)}`);
  expect(JSON.stringify(clicks) === JSON.stringify(flips), `switch buzzes ${JSON.stringify(buzzes)} don't follow the flips ${JSON.stringify(flips)}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('themes: picking one crossfades through a view transition, or switches at once under reduced motion', async (open) => {
  const spy = () => {
    window.__vt = 0;
    const real = document.startViewTransition?.bind(document);
    if (real) document.startViewTransition = (fn) => (window.__vt++, real(fn));
  };
  const pick = async (page, id) => {
    await page.click('#theme-btn');
    await page.click(`#theme-menu [data-theme="${id}"]`);
    await page.waitForFunction((id) => document.body.classList.contains(`theme-${id}`), id, { timeout: 3000 }).catch(() => {});
    return page.evaluate((id) => ({ on: document.body.classList.contains(`theme-${id}`), vt: window.__vt, supported: 'startViewTransition' in document }), id);
  };
  const a = await open(`${board('quartet')}&theme=space`, spy);
  const r = await pick(a.page, 'steampunk');
  expect(r.on, 'steampunk did not apply');
  expect(!r.supported || r.vt === 1, `expected one view transition, got ${r.vt}`);
  const b = await open(`${board('quartet')}&theme=space`, spy);
  await b.page.emulateMedia({ reducedMotion: 'reduce' });
  const q = await pick(b.page, 'chalk');
  expect(q.on && q.vt === 0, `reduced motion: ${JSON.stringify(q)}`);
  expect(a.errors.length + b.errors.length === 0, [...a.errors, ...b.errors].join('; '));
});

await test('themes: every take colour and the live marble stay apart under protanopia, deuteranopia and tritanopia', async (open) => {
  const { page, errors } = await open(board('quartet'));
  const themes = await themeColors(page);
  expect(themes.length >= 4, `only ${themes.length} themes listed`);
  const close = themes.flatMap((t) => closest(marbleColors(t)).filter((p) => p.de < MIN_DE).map((p) => `${t.id} ${p.vision}: ${p.a}/${p.b} ΔE ${p.de.toFixed(1)}`));
  expect(!close.length, close.join('; '));
  expect(!errors.length, errors.join('; '));
});

await test('share: after a solve the copied text leads with the board, stars, ghosts and parts; before it, just the link', async (open) => {
  const { page, errors } = await open(board('quartet'), null, { permissions: ['clipboard-read', 'clipboard-write'] });
  await page.click('#share');
  const plain = await page.evaluate(() => navigator.clipboard.readText());
  expect(plain.startsWith('http') && !(await page.$('#share-line')), `before solving: ${plain}`);
  await page.keyboard.press('Escape');
  await playGolden(page);
  await page.evaluate(() => game.finish());
  await page.waitForFunction(() => game.state.mode === 'result' && !game.state.encore);
  await page.evaluate(() => [...document.querySelectorAll('#card-buttons button')].find((b) => b.textContent.includes('Share')).click());
  const text = await page.evaluate(() => navigator.clipboard.readText());
  const n = LEVELS.findIndex((l) => l.id === 'quartet') + 1;
  expect(new RegExp(`^Overdub #${n} Quartet [★☆]{3} · 3 ghosts · \\d+ parts? http.*#quartet/`).test(text), text);
  expect((await page.textContent('#share-line')) === text.split(' http')[0], 'card line differs from the clipboard');
  await page.click('#card-buttons button:has-text("Close")');
  expect((await cardText(page)).includes('Solved!'), 'Close did not return to the solved card');
  expect(!errors.length, errors.join('; '));
});

await test('splash: the stored theme shows its backdrop and wordmark before the modules load, then the game replaces it', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1140, height: 760 } });
  await ctx.addInitScript(() => localStorage.setItem('overdub.theme', 'steampunk'));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let release;
  const held = new Promise((r) => (release = r));
  await page.route('**/src/main.js', async (r) => (await held, r.continue()));
  try {
    page.goto(base).catch(() => {});
    await page.waitForSelector('#splash img', { state: 'visible', timeout: 5000 });
    const early = await page.evaluate(() => ({ cls: document.body.className, header: getComputedStyle(document.querySelector('header')).visibility }));
    expect(early.cls.includes('theme-steampunk') && early.header === 'hidden', JSON.stringify(early));
    release();
    await page.waitForFunction(() => window.game && !document.getElementById('splash'), null, { timeout: 5000 });
    expect(!(await page.evaluate(() => document.body.classList.contains('loading'))), 'still loading');
    expect(!errors.length, errors.join('; '));
  } finally {
    await ctx.close();
  }
});

await test('reverse takes: Rewind tips the mechanic, marks ghost 1 ◀◀ in every theme, and it holds plate A from tick 0', async (open) => {
  const { page, errors } = await open(board('rewind'));
  await page.waitForTimeout(100);
  expect((await page.textContent('#tip-text')).includes('plays backwards'), await page.textContent('#tip-text'));
  await page.evaluate(() => { const g = window.game; g.place(g.state.level.solution[0]); g.run(); g.finish(); });
  expect((await cardText(page)).includes('replays backwards as ghost 1'), await cardText(page));
  await page.evaluate(() => game.keep());
  expect((await status(page)).includes('replay take 1 backwards'), await status(page));
  const got = await page.evaluate(async () => {
    const themes = await import('/src/themes/index.js');
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const g = window.game;
    const badges = [];
    const out = { themes: {} };
    for (const id of ['space', 'steampunk', 'studio', 'chalk']) {
      g.setTheme(id, false);
      const theme = themes.theme;
      const draw = theme.draw.reverseBadge;
      const loop = theme.draw.looper;
      let backwards = null;
      theme.draw.reverseBadge = (c, x, y, color, scale = 1) => (badges.push([id, c.canvas.id, Math.round(x), Math.round(y)]), draw(c, x, y, color, scale));
      theme.draw.looper = (c, S, o) => ((backwards = o.reversed(0)), loop(c, S, o));
      g.setTheme(id === 'space' ? 'chalk' : 'space', false);
      g.setTheme(id, false);
      await frame();
      out.themes[id] = { board: badges.filter((b) => b[0] === id && b[1] === 'board').length, gutter: badges.filter((b) => b[0] === id && b[1] === 'tl-gutter').length, backwards };
      theme.draw.reverseBadge = draw;
      theme.draw.looper = loop;
    }
    const v = g.state.committed[0].view;
    const lv = g.state.level;
    out.restsOnA = v.reversed && lv.plates[0].x <= v.frames[0] && v.frames[0] <= lv.plates[0].x + lv.plates[0].w;
    g.place(lv.solution[1]);
    g.run();
    g.finish();
    out.plateAt0 = g.state.rec.platesDown[0];
    out.success = g.state.rec.success;
    return out;
  });
  for (const [id, t] of Object.entries(got.themes)) expect(t.board > 0 && t.gutter > 0 && t.backwards === true, `${id}: ${JSON.stringify(t)}`);
  expect(got.restsOnA, 'between takes ghost 1 waits where take 1 ended, on plate A');
  expect(got.plateAt0 === 'A' && got.success, JSON.stringify(got));
  expect(errors.length === 0, errors.join('; '));
});

await test('reverse takes on a phone: the ◀◀ stays readable, and ghost 1 fades out once it rolls home into the spout', async (open) => {
  const { page, errors } = await open(board('rewind'), null, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const got = await page.evaluate(async () => {
    const { theme } = await import('/src/themes/index.js');
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const g = window.game;
    g.place(g.state.level.solution[0]);
    g.run();
    g.finish();
    g.keep();
    const draw = theme.draw.reverseBadge;
    const marble = theme.draw.marble;
    let scale = 0;
    let ghostDrawn = 0;
    theme.draw.reverseBadge = (c, x, y, color, k = 1) => (c.canvas.id === 'board' && (scale = k), draw(c, x, y, color, k));
    theme.draw.marble = (c, x, y, color, ...rest) => (c.canvas.id === 'board' && color === theme.colors.takes[0] && ghostDrawn++, marble(c, x, y, color, ...rest));
    await frame();
    const px = 2.5 * 3.6 * scale * (document.getElementById('board').clientWidth / 800);
    g.place([{ type: 'plank', x: 400, y: 50, angle: 0 }]);
    g.run();
    g.finish();
    const home = g.state.rec.ticks - g.state.committed[0].view.ticks;
    ghostDrawn = 0;
    await frame();
    theme.draw.reverseBadge = draw;
    theme.draw.marble = marble;
    return { px, home, ghostDrawn, lateHits: g.state.rec.events.filter((e) => e.kind === 'echo-hit' && e.t >= g.state.committed[0].view.ticks).length };
  });
  expect(got.px >= 10, `the board's ◀◀ is ${got.px.toFixed(1)} CSS px tall on a phone`);
  expect(got.home > 60 && got.ghostDrawn === 0 && got.lateHits === 0, `ghost 1 is still out after getting home: ${JSON.stringify(got)}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: Backwards toggles a ghost to replay in reverse, and mute pads rule it out', async (open) => {
  const { page, errors } = await open('#edit');
  const rev = () => page.evaluate(() => ({ hidden: document.getElementById('ed-reverse').hidden, buttons: [...document.querySelectorAll('#ed-reverse button')].map((b) => [b.textContent, b.getAttribute('aria-pressed'), b.disabled]), draft: game.editor.draft.reverse }));
  const takes = await page.evaluate(() => game.editor.draft.takes);
  for (let k = takes; k > 1; k--) await page.click('[aria-label="Decrease takes"]');
  expect((await rev()).hidden, 'Backwards shows on a one-take board');
  await page.click('[aria-label="Increase takes"]');
  await page.click('[aria-label="Increase takes"]');
  let r = await rev();
  expect(!r.hidden && r.buttons.length === 2 && r.buttons.every(([, on, off]) => on === 'false' && !off), JSON.stringify(r));
  await page.click('#ed-reverse button:has-text("ghost 2")');
  r = await rev();
  expect(JSON.stringify(r.draft) === '[1]' && r.buttons[1][1] === 'true', JSON.stringify(r));
  const level = await page.evaluate(async () => (await import('./src/custom.js')).toLevel(game.editor.draft).reverse);
  expect(JSON.stringify(level) === '[1]', `toLevel reverse ${JSON.stringify(level)}`);
  await page.keyboard.press('Control+z');
  expect(JSON.stringify((await rev()).draft) === '[]', 'undo did not clear it');
  await page.evaluate(() => game.editor.draft.mutes.push({ x: 300, y: 300, w: 80, h: 40, take: 0 }));
  await page.click('[aria-label="Increase takes"]');
  r = await rev();
  expect(r.buttons.every(([, , off]) => off), `toggles enabled beside a mute pad: ${JSON.stringify(r)}`);
  expect(!errors.length, errors.join('; '));
});

await test('offline: after one visit the service worker has every runtime file, and the game loads and solves with the network off', async () => {
  const files = execSync('git ls-files index.html manifest.webmanifest src', { cwd: new URL('..', import.meta.url) }).toString().split('\n').filter((f) => f && !f.endsWith('.md'));
  const ctx = await browser.newContext({ viewport: { width: 1140, height: 760 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(base);
    await page.waitForFunction(() => window.game);
    const want = files.map((f) => (f === 'index.html' ? '' : f));
    const uncached = () => page.evaluate(async (want) => {
      const have = new Set((await (await caches.open('overdub')).keys()).map((r) => new URL(r.url).pathname.replace(/^\//, '')));
      return want.filter((f) => !have.has(f));
    }, want);
    let missing = await uncached();
    for (let i = 0; i < 40 && missing.length; i++) await page.waitForTimeout(250), (missing = await uncached());
    expect(!missing.length, `not cached: ${missing.join(', ')}`);
    await ctx.setOffline(true);
    await page.goto(`${base}?level=${LEVELS.findIndex((l) => l.id === 'quartet') + 1}`);
    await page.waitForFunction(() => window.game, null, { timeout: 10000 });
    await playGolden(page);
    await page.evaluate(() => game.finish());
    expect(await page.evaluate(() => game.state.level.id === 'quartet' && game.state.rec.success), 'did not solve Quartet offline');
    expect(!errors.length, errors.join('; '));
  } finally {
    await ctx.close();
  }
});

await test('studio: the REC tag beside the live marble keeps off the goal, and goes out once the marble is at it', async (open) => {
  const { page, errors } = await open(`${board('quartet')}&theme=studio`);
  const tags = await page.evaluate(async () => {
    const { theme } = await import('./src/themes/index.js');
    const goal = { x: 400, y: 300, w: 120, h: 60 };
    const c = document.createElement('canvas').getContext('2d');
    const at = (x, y) => {
      const seen = [];
      const real = c.fillText;
      c.fillText = (text, tx, ty) => text === 'REC' && seen.push([tx, ty]);
      theme.draw.comet(c, { ticks: 10, frames: Array.from({ length: 20 }, (_, i) => (i % 2 ? y : x)) }, 5, { avoid: [goal] });
      c.fillText = real;
      return seen[0] ?? null;
    };
    return { left: at(375, 335), under: at(460, 390), far: at(150, 150), at: at(460, 330) };
  });
  const inside = (p) => p && p[0] + 20 > 400 && p[0] - 10 < 520 && p[1] + 4 > 300 && p[1] - 8 < 360;
  expect(tags.left && !inside(tags.left) && tags.under && !inside(tags.under) && tags.far, JSON.stringify(tags));
  expect(tags.at === null, `REC still drawn with the marble in the goal: ${JSON.stringify(tags.at)}`);
  expect(!errors.length, errors.join('; '));
});

await test('keyboard only: Hold the Door solves with Tab, Enter, arrows, E and F, no mouse', async (open) => {
  const { page, errors } = await open(board('hold-the-door'));
  await page.keyboard.press('Escape');
  const focusTo = async (sel) => {
    for (let i = 0; i < 60; i++) {
      if (await page.evaluate((sel) => document.activeElement?.matches(sel), sel)) return;
      await page.keyboard.press('Tab');
    }
    throw new Error(`Tab never reached ${sel}`);
  };
  const held = () => page.evaluate(() => { const p = game.state.selected; return p && { x: p.x, y: p.y, angle: p.angle }; });
  const build = async ({ x, y, angle }) => {
    await focusTo('#tray button');
    await page.keyboard.press('Enter');
    for (let steps = 0; steps < 120; steps++) {
      const p = await held();
      const dx = x - p.x, dy = y - p.y;
      if (!dx && !dy) break;
      const big = Math.abs(dx) >= 50 || Math.abs(dy) >= 50;
      const key = Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 'ArrowLeft' : 'ArrowRight') : dy < 0 ? 'ArrowUp' : 'ArrowDown';
      await page.keyboard.press(big ? `Shift+${key}` : key);
      const q = await held();
      if (q.x === p.x && q.y === p.y) {
        const other = Math.abs(dx) >= Math.abs(dy) ? (dy < 0 ? 'ArrowUp' : 'ArrowDown') : dx < 0 ? 'ArrowLeft' : 'ArrowRight';
        await page.keyboard.press(other);
      }
    }
    for (let turns = 0; turns < 24 && (await held()).angle !== angle; turns++) await page.keyboard.press('e');
    expect(JSON.stringify(await held()) === JSON.stringify({ x, y, angle }), `placed ${JSON.stringify(await held())}, wanted ${JSON.stringify({ x, y, angle })}`);
    await focusTo('#run');
    await page.keyboard.press('Enter');
    await page.keyboard.down('f');
    await page.waitForFunction(() => game.state.mode === 'result', null, { timeout: 20000 });
    await page.keyboard.up('f');
  };
  const [t1, t2] = LEVELS.find((l) => l.id === 'hold-the-door').solution;
  const golden = (p) => ({ x: p.x - (p.x % 10), y: p.y - (p.y % 10), angle: p.angle });
  await build(golden(t1[0]));
  await focusTo('#keep');
  await page.keyboard.press('Enter');
  await build(golden(t2[0]));
  const end = await page.evaluate(() => ({ success: game.state.rec.success, parts: game.state.committed.flat().length, mode: game.state.mode }));
  expect(end.success, `not solved: ${JSON.stringify(end)} ${await cardText(page)}`);
  expect(!errors.length, errors.join('; '));
});

await test('picker filter: All, Unsolved and ★ to get show the right boards, stick across a reload, and hide until something is solved', async (open) => {
  const fresh = await open('');
  expect(await fresh.page.evaluate(() => document.getElementById('select-filter').hidden), 'filter shown with nothing solved');
  const seed = `localStorage.setItem('overdub.solved', JSON.stringify(['first-take', 'boing', 'hold-the-door']));
    localStorage.setItem('overdub.best', JSON.stringify({ 'first-take': { parts: 1, takes: 1, stars: 3 }, boing: { parts: 1, takes: 1, stars: 2 } }));`;
  const { page, errors } = await open('', seed);
  const shown = () => page.evaluate(() => [...document.querySelectorAll('#select-grid .board-card')].filter((c) => !c.hidden).length);
  expect((await shown()) === LEVELS.length, 'All hides boards');
  await page.click('#select-filter [data-filter="unsolved"]');
  expect((await shown()) === LEVELS.length - 3, `Unsolved shows ${await shown()}`);
  await page.click('#select-filter [data-filter="stars"]');
  const names = await page.evaluate(() => [...document.querySelectorAll('#select-grid .board-card:not([hidden]) .name')].map((n) => n.textContent.replace(/^\d+\. /, '')));
  expect(JSON.stringify(names.sort()) === JSON.stringify(['Boing', 'Hold the Door']), JSON.stringify(names));
  await page.reload();
  await page.waitForFunction(() => window.game);
  expect((await page.getAttribute('#select-filter [data-filter="stars"]', 'aria-checked')) === 'true' && (await shown()) === 2, 'filter did not stick');
  expect(!errors.length && !fresh.errors.length, [...errors, ...fresh.errors].join('; '));
});

await test('new boards: a board added since your last visit wears NEW until you open it; a first visit marks nothing new', async (open) => {
  const fresh = await open('');
  expect(await fresh.page.evaluate(() => !document.querySelector('.board-card.fresh') && !document.querySelector('.fresh-count')), 'a first visit shows NEW boards');
  const seen = LEVELS.map((l) => l.id).filter((id) => id !== 'rewind');
  const once = `if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', 1); localStorage.setItem('overdub.seen', ${JSON.stringify(JSON.stringify(seen))}); localStorage.setItem('overdub.solved', '["first-take"]'); }`;
  const { page, errors } = await open('', once);
  const state = () => page.evaluate(() => ({ fresh: [...document.querySelectorAll('.board-card.fresh .name')].map((n) => n.textContent), count: document.querySelector('.fresh-count')?.textContent ?? null, filter: !!document.querySelector('#select-filter [data-filter="new"]') }));
  let st = await state();
  expect(st.fresh.length === 1 && st.fresh[0].endsWith('Rewind') && st.count === '1 new' && st.filter, JSON.stringify(st));
  await page.click('#select-filter [data-filter="new"]');
  expect((await page.evaluate(() => [...document.querySelectorAll('#select-grid .board-card')].filter((c) => !c.hidden).length)) === 1, 'New filter');
  await page.click('.board-card.fresh');
  await page.evaluate(() => game.openSelect());
  st = await state();
  expect(!st.fresh.length && st.count === null && !st.filter, `still new after opening: ${JSON.stringify(st)}`);
  expect((await page.getAttribute('#select-filter [data-filter="all"]', 'aria-checked')) === 'true', 'an empty New filter did not fall back to All');
  const back = await open('', "if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', 1); localStorage.setItem('overdub.solved', '[\"first-take\"]'); }");
  const carried = await back.page.evaluate(() => [...document.querySelectorAll('.board-card.fresh .name')].map((n) => n.textContent.replace(/^\d+\. /, '')));
  expect(JSON.stringify(carried) === JSON.stringify(['Call and Response', 'Rewind', 'Return Ticket', 'Slow Fuse', 'Pre-echo', 'Fast Forward', 'Half Time', 'Light Switch', 'Porch Light', 'Ballast', 'Left On', 'Hairpin', 'Retrograde', 'Fast Rewind', 'Overtake', 'Odd One Out', 'Headcount', 'Round Trip']), `a player from before overdub.seen sees ${JSON.stringify(carried)} as new`);
  expect(!errors.length && !fresh.errors.length && !back.errors.length, [...errors, ...fresh.errors, ...back.errors].join('; '));
});

await test('sound kits: picking a theme switches the kit on the next note, and gates let off steam in Steampunk', async (open) => {
  const { page, errors } = await open(board('hold-the-door'));
  const heard = () => page.evaluate(async () => {
    const g = window.game;
    g.audio.unlock();
    const types = [];
    const c = g.audio.ctx;
    const make = c.createOscillator;
    c.createOscillator = function () {
      const o = make.call(this);
      const wave = o.setPeriodicWave.bind(o);
      o.setPeriodicWave = (w) => (types.push('pulse'), wave(w));
      queueMicrotask(() => types.push(o.type));
      return o;
    };
    g.audio.note(400, 800, { voice: 0 });
    await Promise.resolve();
    c.createOscillator = make;
    const { theme } = await import('/src/themes/index.js');
    return { types: [...new Set(types)].sort().join(), same: g.audio.kit() === theme.sound };
  });
  const space = await heard();
  expect(space.types === 'sine,triangle' && space.same, `Space: ${JSON.stringify(space)}`);
  await page.click('#theme-btn');
  await page.click('#theme-menu [data-theme="studio"]');
  await themed(page, 'studio');
  const studio = await heard();
  expect(studio.types === 'square' && studio.same, `after picking Studio: ${JSON.stringify(studio)}`);
  await page.evaluate(() => game.setTheme('test-mono', false));
  const mono = await heard();
  expect(mono.types === space.types && mono.same, `a theme without a kit should sound like Space: ${JSON.stringify(mono)}`);
  expect(errors.length === 0, errors.join('; '));

  const steam = await open(`${board('hold-the-door')}&theme=steampunk`);
  const valves = await steam.page.evaluate(async () => {
    const g = window.game;
    g.audio.unlock();
    const xs = [];
    const valve = g.audio.valve.bind(g.audio);
    g.audio.valve = (x) => (xs.push(Math.round(x)), valve(x));
    const sol = g.state.level.solution;
    for (const [k, take] of sol.entries()) {
      g.place(take);
      g.state.fast = true;
      g.run();
      await new Promise((res) => (function poll() { g.state.mode === 'run' ? requestAnimationFrame(poll) : res(); })());
      if (k < sol.length - 1) g.keep();
    }
    return { xs, kit: !!g.audio.kit().valve, gate: g.state.level.gates[0].wall[0] };
  });
  expect(valves.kit && valves.xs.includes(valves.gate), `Steampunk's valve never hissed at the gate: ${JSON.stringify(valves)}`);
  expect(steam.errors.length === 0, steam.errors.join('; '));
});

await test('picker on a phone: a returning player gets the stats on one row and the boards start high (top third upright, 160px sideways), in every theme', async (open) => {
  const seed = `localStorage.setItem('overdub.solved', JSON.stringify(['first-take', 'boing', 'hold-the-door']));`;
  const out = [];
  for (const theme of ['space', 'steampunk', 'studio', 'chalk']) {
    for (const [width, height] of [[360, 844], [390, 844], [667, 375], [844, 390]]) {
      const { page, errors } = await open(`?theme=${theme}`, seed, { viewport: { width, height }, hasTouch: true, isMobile: true });
      const m = await page.evaluate(() => {
        const mids = [...document.querySelectorAll('#select-stats > *')].map((el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; });
        return { rows: Math.max(...mids) - Math.min(...mids) < 8 ? 1 : 2, gridTop: document.getElementById('select-grid').getBoundingClientRect().top, over: document.documentElement.scrollWidth - innerWidth, tagline: getComputedStyle(document.querySelector('.tagline')).display, label: document.querySelector('#select-stats .stat').textContent.includes('at par') };
      });
      if (m.rows !== 1 || m.gridTop > (height > width ? height / 3 + 10 : 160) || m.over > 0 || m.tagline !== 'none' || !m.label || errors.length) out.push(`${theme}@${width}x${height} ${JSON.stringify(m)} ${errors.join('; ')}`);
    }
  }
  const first = await open('?theme=space', null, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  expect(await first.page.evaluate(() => getComputedStyle(document.querySelector('.tagline')).display !== 'none'), 'a first visit lost the tagline');
  expect(!out.length, out.join(' | '));
});

await test('toggle plates: Light Switch tips the switch once, badges it, marks flips, says why the trapdoor stayed shut, and the golden solves', async (open) => {
  const { page, errors } = await open(board('light-switch'), `localStorage.getItem('overdub.tips') || localStorage.setItem('overdub.tips', '["plates"]')`);
  await page.waitForTimeout(100);
  expect((await page.textContent('#tip-text')).includes('is a switch'), await page.textContent('#tip-text'));
  await page.click('#tip-ok');
  const badge = await page.evaluate(() => {
    game.openSelect();
    const text = [...document.querySelectorAll('#select-grid .board-card')].find((c) => c.querySelector('.name').textContent.includes('Light Switch'))?.querySelector('.new-piece')?.textContent;
    game.closeSelect();
    return text;
  });
  expect(badge === 'first: toggle plate', `picker badge: ${badge}`);
  await page.evaluate(() => { const g = window.game; g.place(g.state.level.solution[0]); g.run(); g.finish(); });
  expect((await cardText(page)).includes('flipped plate A once, leaving it on'), await cardText(page));
  await page.evaluate(() => { game.keep(); game.place([{ type: 'plank', x: 400, y: 120, angle: 30 }]); game.run(); game.finish(); });
  expect((await cardText(page)).includes('plate A was flipped off') && (await cardText(page)).includes('2 arrivals'), await cardText(page));
  const marks = await page.evaluate(() => [...document.querySelectorAll('#tl-marks i.flip')].map((i) => [i.title, i.classList.contains('on')]));
  expect(JSON.stringify(marks) === JSON.stringify([['ghost 1 flipped plate A on', true], ['you flipped plate A off', false]]), JSON.stringify(marks));
  await page.evaluate(() => { game.state.current = []; game.place(game.state.level.solution[1]); game.run(); game.finish(); });
  const story = await page.evaluate(() => ({ success: game.state.rec.success, text: document.getElementById('card-text').textContent }));
  expect(story.success && story.text.includes('ghost 1 flipped plate A on at'), JSON.stringify(story));
  await page.reload();
  await page.waitForFunction(() => window.game);
  await page.waitForTimeout(100);
  expect(await page.isHidden('#tip'), 'the toggle tip came back');
  expect(errors.length === 0, errors.join('; '));
});

await test('toggle plates: on a fresh profile Light Switch tips the switch first, then names hold plate B, and a shut trapdoor with A on blames only B', async (open) => {
  const { page, errors } = await open(board('light-switch'));
  await page.waitForTimeout(100);
  expect((await page.textContent('#tip-text')).includes('Plate A is a switch'), await page.textContent('#tip-text'));
  await page.click('#tip-ok');
  await page.reload();
  await page.waitForFunction(() => window.game);
  await page.waitForTimeout(100);
  const second = await page.textContent('#tip-text');
  expect(second.startsWith('Plate B:') && !second.includes('Plate A'), second);
  await page.click('#tip-ok');
  await page.evaluate(() => { const g = window.game; g.place([]); g.run(); g.finish(); g.keep(); g.place([{ type: 'plank', x: 320, y: 60, angle: 90 }]); g.run(); g.finish(); });
  const miss = await cardText(page);
  expect(miss.includes('nothing was holding plate B down (switch A was on)'), miss);
  expect(errors.length === 0, errors.join('; '));
});

await test('toggle plates: each theme draws the latch in its place, knob or lever moved by the flip, with ⇄ by the letter', async (open) => {
  const { page, errors } = await open(board('light-switch'));
  const got = await page.evaluate(async () => {
    const themes = await import('/src/themes/index.js');
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const g = window.game;
    const sol = g.state.level.solution;
    g.place(sol[0]);
    g.run();
    g.finish();
    g.keep();
    g.place(sol[1]);
    g.run();
    g.finish();
    g.state.paused = true;
    const out = {};
    for (const id of ['space', 'steampunk', 'studio', 'chalk']) {
      g.setTheme(id, false);
      const theme = themes.theme;
      const draw = theme.draw.latch;
      const labels = theme.draw.labels;
      const seen = [];
      let arrows = 0;
      theme.draw.latch = (c, p, o, list) => (c.canvas.id === 'board' && seen.push(o.on), draw(c, p, o, list));
      theme.draw.labels = (c, list) => ((arrows += list.filter((l) => l.text === '⇄').length), labels(c, list));
      const at = (t) => { g.state.tick = t; return frame(); };
      await at(0);
      const before = seen.at(-1);
      const canvas = document.getElementById('board');
      const sample = () => { const k = canvas.width / 800; return [...canvas.getContext('2d').getImageData(Math.round(380 * k), Math.round(262 * k), Math.round(40 * k), Math.round(20 * k)).data].join(','); };
      const off = sample();
      await at(g.state.rec.ticks - 1);
      out[id] = { before, after: seen.at(-1), arrows: arrows > 0, changed: sample() !== off };
      theme.draw.latch = draw;
      theme.draw.labels = labels;
    }
    return out;
  });
  for (const [id, t] of Object.entries(got)) expect(t.before === false && t.after === true && t.arrows && t.changed, `${id}: ${JSON.stringify(t)}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: ⇄ Toggle turns a plate into a switch, undoes, and survives the link and Test', async (open) => {
  const { page, errors } = await open('#edit');
  const m = await boardMouse(page);
  await page.keyboard.press('p');
  await m.drag([60, 540], [180, 570]);
  const button = page.locator('#ed-inspect button.ed-toggle');
  expect((await button.getAttribute('aria-pressed')) === 'false', 'a new plate is a hold plate');
  await button.click();
  expect((await page.locator('#ed-inspect button.ed-toggle').getAttribute('aria-pressed')) === 'true', 'the toggle did not stick');
  expect((await page.textContent('#ed-inspect')).includes('every marble or solid ghost that arrives flips it'), await page.textContent('#ed-inspect'));
  let d = await draft(page);
  expect(d.plates.length === 1 && d.plates[0].toggle === true, JSON.stringify(d.plates));
  const round = await page.evaluate(async (d) => {
    const c = await import('./src/custom.js');
    const back = c.decodeBoard(c.encodeBoard(c.sanitizeDraft(d)));
    return { plates: back.plates, level: c.toLevel(back).plates };
  }, d);
  expect(round.plates[0].toggle === true && round.level[0].toggle === true && round.level[0].id === 'A', JSON.stringify(round));
  await page.keyboard.press('Control+z');
  d = await draft(page);
  expect(!d.plates[0].toggle, `undo kept the toggle: ${JSON.stringify(d.plates)}`);
  await page.keyboard.press('Control+Shift+z');
  await page.click('#ed-test');
  expect((await page.evaluate(() => game.state.level.plates[0].toggle)) === true, 'Test lost the toggle');
  expect(errors.length === 0, errors.join('; '));
});

await test('labels: no plate letter sits inside a no-parts or fan label on any board (Space); Muffle\'s plate A sat in its NO PARTS HERE', async (open) => {
  const { page, errors } = await open(board('first-take'));
  const bad = await page.evaluate(async () => {
    const { theme } = await import('/src/themes/index.js');
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const seen = [];
    const draw = theme.draw.labels;
    theme.draw.labels = (c, list) => {
      seen.push(...list.filter((l) => l.room).map((l) => ({ ...l, w: theme.draw.labelWidth(c, l) })));
      return draw(c, list);
    };
    const out = [];
    for (let i = 0; i < game.LEVELS.length; i++) {
      game.loadLevel(i);
      seen.length = 0;
      await frame();
      const lv = game.state.level;
      for (const l of seen) {
        const x0 = l.align === 'right' ? l.x - l.w : l.x;
        for (const p of lv.plates || []) {
          const lx = p.x + p.w / 2 - 5;
          const ly = p.y - 15;
          if (lx < x0 + l.w && lx + 11 > x0 && ly < l.y + 1 && ly + 12 > l.y - 9) out.push(`${lv.id}: plate ${p.id} in "${l.text}"`);
        }
      }
    }
    theme.draw.labels = draw;
    return [...new Set(out)];
  });
  expect(bad.length === 0, bad.join('; '));
  expect(errors.length === 0, errors.join('; '));
});

await test('labels: a ghost resting on a toggle plate puts its label clear of the latch, in every theme', async (open) => {
  const out = [];
  for (const theme of ['space', 'steampunk', 'studio', 'chalk']) {
    const { page, errors } = await open(`${board('light-switch')}&theme=${theme}`);
    const got = await page.evaluate(async () => {
      const { theme } = await import('./src/themes/index.js');
      const { latchAt } = await import('./src/themes/space.js');
      const g = window.game;
      const sol = g.state.level.solution;
      g.place(sol[0]); g.run(); g.finish(); g.keep(); g.place(sol[1]); g.run(); g.finish();
      const real = theme.draw.ghostLabel;
      const seen = [];
      theme.draw.ghostLabel = (c, x, y, text, color, place) => real(c, x, y, text, color, (w) => { const at = place(w); seen.push({ text, x: at[0], y: at[1], w }); return at; });
      const plate = g.state.level.plates.find((p) => p.toggle);
      const [cx, cy] = latchAt(plate);
      const ghost = g.state.committed[0].view;
      let worst = null;
      for (let t = 0; t < g.state.rec.ticks; t += 6) {
        const x = ghost.frames[Math.min(t, ghost.ticks - 1) * 2], y = ghost.frames[Math.min(t, ghost.ticks - 1) * 2 + 1];
        if (Math.hypot(x - cx, y - cy) > 80) continue;
        g.state.tick = t; g.state.paused = true;
        seen.length = 0;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        for (const l of seen) if (l.x < cx + 15 && l.x + l.w > cx - 15 && Math.abs(l.y - cy) < 10) worst = { t, ...l, cx, cy };
      }
      theme.draw.ghostLabel = real;
      return worst;
    });
    if (got || errors.length) out.push(`${theme}: ${JSON.stringify(got)} ${errors.join('; ')}`);
  }
  expect(!out.length, out.join(' | '));
});

await test('picker cards: "2 takes · par 2" and "best 2 parts" never break mid-phrase, in every theme', async (open) => {
  const best = Object.fromEntries(LEVELS.slice(0, 9).map((l) => [l.id, { parts: 2, takes: 2, stars: 2, time: 1000 }]));
  const seed = `localStorage.setItem('overdub.solved', ${JSON.stringify(JSON.stringify(Object.keys(best)))}); localStorage.setItem('overdub.best', ${JSON.stringify(JSON.stringify(best))});`;
  const out = [];
  for (const theme of ['space', 'steampunk', 'studio', 'chalk']) {
    const { page, errors } = await open(`?theme=${theme}`, seed);
    await themed(page, theme);
    const broken = await page.evaluate(() => [...document.querySelectorAll('#select-grid .board-card .row.meta > span')]
      .filter((s) => {
        if (!s.textContent) return false;
        const r = document.createRange();
        r.selectNodeContents(s);
        return new Set([...r.getClientRects()].map((b) => Math.round(b.top))).size > 1;
      }).map((s) => s.textContent));
    if (broken.length || errors.length) out.push(`${theme}: ${broken.slice(0, 3).join(', ')} ${errors.join('; ')}`);
  }
  expect(!out.length, out.join(' | '));
});

await test('picker on a phone: the first solved card wholly on screen plays its machine, one at a time, and stops when the picker closes', async (open) => {
  const ids = ['first-take', 'hold-the-door', 'vanishing-bridge', 'trapdoor', 'through-the-floor', 'boing'];
  const best = Object.fromEntries(ids.map((id) => [id, { parts: 2, takes: 2, stars: 2, time: 1000, machine: LEVELS.find((l) => l.id === id).solution }]));
  const seed = `localStorage.setItem('overdub.solved', ${JSON.stringify(JSON.stringify(ids))}); localStorage.setItem('overdub.best', ${JSON.stringify(JSON.stringify(best))});`;
  const { page, errors } = await open('', seed, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const playing = () => page.evaluate(() => [...document.querySelectorAll('#select-grid .card-run')].map((c) => c.parentElement.querySelector('.name').textContent));
  await page.waitForFunction(() => document.querySelectorAll('#select-grid .card-run').length > 0, null, { timeout: 5000 }).catch(() => {});
  const first = await playing();
  expect(first.length === 1, `expected one card playing on arrival, got ${JSON.stringify(first)}`);
  const top = await page.evaluate(() => [...document.querySelectorAll('#select-grid .has-machine')].find((c) => { const r = c.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })?.querySelector('.name').textContent);
  expect(first[0] === top, `${first[0]} plays, but the first solved card wholly on screen is ${top}`);
  await page.evaluate(() => document.querySelector('#select-grid .board-card:nth-child(5)').scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(500);
  const after = await playing();
  expect(after.length === 1 && after[0] !== first[0], `after scrolling ${JSON.stringify(first)} -> ${JSON.stringify(after)}`);
  await page.evaluate(() => document.querySelector('#select-grid .board-card:not(.has-machine)').click());
  await page.waitForTimeout(300);
  expect((await playing()).length === 0, 'a card kept playing behind the closed picker');
  const desk = await open('', seed);
  await desk.page.waitForTimeout(800);
  expect((await desk.page.evaluate(() => document.querySelectorAll('#select-grid .card-run').length)) === 0, 'a card plays on desktop without hovering');
  expect(errors.length + desk.errors.length === 0, [...errors, ...desk.errors].join('; '));
});

await test('goal confetti is drawn by the theme: each of Steampunk, Studio and Chalkboard brings its own pieces', async (open) => {
  const out = [];
  for (const id of ['space', 'steampunk', 'studio', 'chalk']) {
    const { page, errors } = await open(`${board('first-take')}&theme=${id}`);
    await themed(page, id);
    const got = await page.evaluate(async () => {
      const { theme } = await import('./src/themes/index.js');
      const space = (await import('./src/themes/space.js')).default;
      const real = theme.draw.confetti;
      let calls = 0;
      theme.draw.confetti = (...a) => (calls++, real(...a));
      const g = window.game;
      g.place(g.state.level.solution[0]);
      g.run();
      await new Promise((r) => { const t = () => (g.state.mode === 'result' || g.state.rec?.success && g.state.tick > g.state.rec.successTick + 20 ? r() : requestAnimationFrame(t)); t(); });
      await new Promise((r) => setTimeout(r, 200));
      theme.draw.confetti = real;
      return { calls, own: real !== space.draw.confetti };
    });
    if (!got.calls || got.own !== (id !== 'space') || errors.length) out.push(`${id}: ${JSON.stringify(got)} ${errors.join('; ')}`);
  }
  expect(!out.length, out.join(' | '));
});

await test('keys: ? opens the shortcuts card, ? or Esc closes it, and keys do nothing to the board while it is open', async (open) => {
  const { page, errors } = await open(board('hold-the-door'));
  const isOpen = () => page.evaluate(() => document.getElementById('keys').open);
  await page.keyboard.press('Shift+Slash');
  expect(await isOpen(), '? did not open the shortcuts card');
  expect((await page.locator('#keys dt').count()) >= 10, 'the card lists too few shortcuts');
  const muted = await page.evaluate(() => game.audio.muted);
  await page.keyboard.press('b');
  await page.keyboard.press('m');
  expect(await isOpen(), 'B or M closed the card');
  expect(await page.evaluate((m) => document.getElementById('select').hidden && game.audio.muted === m, muted), 'a key reached the game through the card');
  await page.keyboard.press('Shift+Slash');
  expect(!(await isOpen()), '? did not close it');
  await page.keyboard.press('Shift+Slash');
  await page.keyboard.press('Escape');
  expect(!(await isOpen()), 'Esc did not close it');
  await page.keyboard.press('Shift+Slash');
  await page.click('#keys button');
  expect(!(await isOpen()), 'Got it did not close it');
  expect(errors.length === 0, errors.join('; '));
});

await test('confetti: once per run at the goal, not again on scrubbing back, and never behind the picker', async (open) => {
  const { page, errors } = await open(board('first-take'));
  const bursts = await page.evaluate(async () => {
    const { theme } = await import('./src/themes/index.js');
    const real = theme.draw.confetti;
    const seen = new Set();
    theme.draw.confetti = (c, p) => (seen.add(p), real(c, p));
    const g = window.game;
    const frames = (n) => new Promise((r) => { let k = 0; const t = () => (++k >= n ? r() : requestAnimationFrame(t)); t(); });
    g.place(g.state.level.solution[0]);
    g.run();
    await new Promise((r) => { const t = () => (g.state.rec?.success && g.state.tick > g.state.rec.successTick + 10 ? r() : requestAnimationFrame(t)); t(); });
    await frames(5);
    const first = seen.size;
    seen.clear();
    await new Promise((r) => setTimeout(r, 2500));
    seen.clear();
    g.state.tick = Math.max(0, g.state.rec.successTick - 40);
    g.state.paused = false;
    g.state.mode = 'run';
    await new Promise((r) => { const t = () => (g.state.tick > g.state.rec.successTick + 10 ? r() : requestAnimationFrame(t)); t(); });
    await frames(5);
    theme.draw.confetti = real;
    return { first, again: seen.size };
  });
  expect(bursts.first > 0 && bursts.first <= 40, `first burst drew ${bursts.first} pieces`);
  expect(bursts.again === 0, `scrubbing back over the goal burst again (${bursts.again} pieces)`);
  const picker = await open('');
  const behind = await picker.page.evaluate(async () => {
    const { theme } = await import('./src/themes/index.js');
    const real = theme.draw.confetti;
    const seen = new Set();
    theme.draw.confetti = (c, p) => (seen.add(p), real(c, p));
    let reachedGoal = false;
    const t0 = performance.now();
    let goalAt = 0;
    while (performance.now() - t0 < 40000 && !(goalAt && performance.now() - goalAt > 1000)) {
      await new Promise((r) => setTimeout(r, 200));
      const g = window.game.state;
      if (!goalAt && g.attract && g.rec?.success && g.tick > g.rec.successTick) goalAt = performance.now();
    }
    reachedGoal = !!goalAt;
    theme.draw.confetti = real;
    return { confetti: seen.size, reachedGoal, attract: !!window.game.state.attract };
  });
  expect(behind.attract && behind.reachedGoal, `the title loop never reached a goal in 40 s: ${JSON.stringify(behind)}`);
  expect(behind.confetti === 0, `confetti behind the picker: ${JSON.stringify(behind)}`);
  expect(errors.length + picker.errors.length === 0, [...errors, ...picker.errors].join('; '));
});

await test('Retrograde: ghost 1 plays backwards and knocks the golden take 3 up the tube, while ghost 2, playing forwards, holds A by then', async (open) => {
  const { page, errors } = await open(board('retrograde'));
  await page.evaluate(() => { const g = window.game; g.place(g.state.level.solution[0]); g.run(); g.finish(); });
  expect((await cardText(page)).includes('replays backwards as ghost 1'), await cardText(page));
  await page.evaluate(() => { const g = window.game; g.keep(); g.place(g.state.level.solution[1]); g.run(); g.finish(); });
  expect((await cardText(page)).includes('replays as ghost 2'), await cardText(page));
  await page.evaluate(() => game.keep());
  expect((await status(page)).includes('ghost 1 backwards'), await status(page));
  const got = await page.evaluate(() => {
    const g = window.game;
    const [one, two] = g.state.committed.map((t) => !!t.view.reversed);
    g.place(g.state.level.solution[2]);
    g.run();
    g.finish();
    const rec = g.state.rec;
    const knock = rec.events.find((e) => e.kind === 'echo-hit' && e.echo === 0);
    return { one, two, knockAt: knock?.t, aAtKnock: knock && rec.platesDown[knock.t], goalAt: rec.successTick, success: rec.success, saved: localStorage.getItem('overdub.solved') };
  });
  expect(got.one && !got.two, `ghost directions: ${JSON.stringify(got)}`);
  expect(got.knockAt > 0 && got.aAtKnock.includes('A') && got.goalAt > got.knockAt, JSON.stringify(got));
  expect(got.success && got.saved?.includes('retrograde'), `not solved: ${JSON.stringify(got)}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('labels: a no-parts zone can put its label in another corner (Retrograde keeps its pit label clear of the resting ghost), in every theme', async (open) => {
  const out = [];
  for (const theme of ['space', 'steampunk', 'studio', 'chalk']) {
    const { page, errors } = await open(`${board('retrograde')}&theme=${theme}`);
    await themed(page, theme);
    const got = await page.evaluate(async () => {
      const { theme } = await import('./src/themes/index.js');
      const real = theme.draw.labels;
      let seen = [];
      theme.draw.labels = (c, labels) => ((seen = labels.filter((l) => /^no parts here$/i.test(l.text)).map((l) => ({ x: l.x, y: l.y }))), real(c, labels));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      theme.draw.labels = real;
      const z = window.game.state.level.noBuild.find((q) => q.corner === 'tr');
      return { seen, z };
    });
    const inTopRight = got.z && got.seen.some((l) => l.y < got.z.y + 40 && l.x > got.z.x + got.z.w / 2);
    if (!inTopRight || errors.length) out.push(`${theme}: ${JSON.stringify(got)} ${errors.join('; ')}`);
  }
  expect(!out.length, out.join(' | '));
});

await test('labels: no gate label on any board sits on a wall, and Retrograde\'s ghost 2 tag stays off plate A\'s slot', async (open) => {
  const { page, errors } = await open(board('first-take'));
  const bad = await page.evaluate(async () => {
    const { theme } = await import('./src/themes/index.js');
    const g = window.game;
    const hit = ([ax, ay, bx, by], r) => {
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 2));
      for (let i = 0; i <= n; i++) {
        const x = ax + ((bx - ax) * i) / n, y = ay + ((by - ay) * i) / n;
        if (x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h) return true;
      }
      return false;
    };
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const out = [];
    const real = theme.draw.labels;
    let seen = [];
    theme.draw.labels = (c, labels) => ((seen = labels.filter((l) => l.gate)), real(c, labels));
    for (let i = 0; i < g.LEVELS.length; i++) {
      const lv = g.LEVELS[i];
      if (!lv.gates?.length) continue;
      g.loadLevel(i);
      await frame();
      const walls = [...lv.walls, ...(lv.tallies || []).map((t) => t.wall), ...(lv.scaffold || [])];
      for (const l of seen) {
        const w = l.text.length * 5.5;
        const r = { x: { center: l.x - w / 2, right: l.x - w, left: l.x }[l.align], y: l.y - 9, w, h: 10 };
        const on = walls.filter((wl) => hit(wl, r));
        if (on.length) out.push(`${lv.id} "${l.text}" on ${JSON.stringify(on)}`);
      }
    }
    const i = g.LEVELS.findIndex((l) => l.id === 'retrograde');
    g.loadLevel(i);
    const sol = g.state.level.solution;
    sol.forEach((take, k) => { g.place(take); g.run(); if (k < sol.length - 1) { g.finish(); g.keep(); } });
    const tags = [];
    const realTag = theme.draw.ghostLabel;
    theme.draw.ghostLabel = (c, x, y, text, color, place) => realTag(c, x, y, text, color, (w) => { const at = place(w); tags.push({ text, x: at[0], y: at[1], w }); return at; });
    for (const t of [300, 480, 700]) {
      g.state.paused = true;
      g.state.tick = t;
      tags.length = 0;
      await frame();
      for (const l of tags.filter((l) => l.text === 'ghost 2')) {
        const on = g.state.level.walls.filter((wl) => hit(wl, { x: l.x, y: l.y - 9, w: l.w, h: 10 }));
        if (on.length) out.push(`retrograde ghost 2 tag at t${t} on ${JSON.stringify(on)}`);
      }
    }
    theme.draw.labels = real;
    theme.draw.ghostLabel = realTag;
    return out;
  });
  expect(!bad.length, bad.join(' | '));
  expect(errors.length === 0, errors.join('; '));
});

await test('varispeed takes: Fast Forward tips double time once, badges it, marks ghost 1 2× on the board, lane and looper in every theme, plays it an octave up, and the golden solves and stays in the chimney', async (open) => {
  const { page, errors } = await open(board('fast-forward'));
  await page.waitForTimeout(100);
  expect((await page.textContent('#tip-text')).includes('plays at double time'), await page.textContent('#tip-text'));
  await page.click('#tip-ok');
  const badge = await page.evaluate(() => {
    game.openSelect();
    const text = [...document.querySelectorAll('#select-grid .board-card')].find((c) => c.querySelector('.name').textContent.includes('Fast Forward'))?.querySelector('.new-piece')?.textContent;
    game.closeSelect();
    return text;
  });
  expect(badge === 'first: varispeed take', `picker badge: ${badge}`);
  await page.evaluate(() => { const g = window.game; g.place(g.state.level.solution[0]); g.run(); g.finish(); });
  expect((await cardText(page)).includes('replays at double time as ghost 1'), await cardText(page));
  await page.evaluate(() => game.keep());
  expect((await status(page)).includes('replay take 1 at double time'), await status(page));
  const got = await page.evaluate(async () => {
    const themes = await import('/src/themes/index.js');
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const g = window.game;
    const out = { themes: {} };
    for (const id of ['space', 'steampunk', 'studio', 'chalk']) {
      g.setTheme(id, false);
      const theme = themes.theme;
      const draw = theme.draw.speedBadge;
      const loop = theme.draw.looper;
      const badges = [];
      let pace = null;
      theme.draw.speedBadge = (c, x, y, color, scale, speed) => (badges.push([c.canvas.id, speed]), draw(c, x, y, color, scale, speed));
      theme.draw.looper = (c, S, o) => ((pace = o.speed(0)), loop(c, S, o));
      g.setTheme(id === 'space' ? 'chalk' : 'space', false);
      g.setTheme(id, false);
      await frame();
      out.themes[id] = { board: badges.filter((b) => b[0] === 'board' && b[1] === 2).length, gutter: badges.filter((b) => b[0] === 'tl-gutter' && b[1] === 2).length, pace };
      theme.draw.speedBadge = draw;
      theme.draw.looper = loop;
    }
    g.setTheme('space', false);
    g.audio.unlock();
    const heard = [];
    const note = g.audio.note.bind(g.audio);
    g.audio.note = (x, v, opts = {}) => (heard.push([opts.voice, opts.speed ?? 1]), note(x, v, opts));
    g.place(g.state.level.solution[1]);
    g.state.fast = true;
    g.run();
    await new Promise((res) => (function poll() { g.state.mode === 'run' ? requestAnimationFrame(poll) : res(); })());
    g.audio.note = note;
    out.ghostNotes = [...new Set(heard.filter(([v]) => v === 0).map(([, s]) => s))];
    out.liveNotes = [...new Set(heard.filter(([v]) => v === 1).map(([, s]) => s))];
    out.success = g.state.rec.success;
    const f = g.state.rec.frames;
    out.end = [f[f.length - 2], f[f.length - 1]];
    const { ringSpan } = await import('/src/themes/space.js');
    out.spans = [ringSpan(200, 400, 0.5, 1680), ringSpan(15, 35, 2, 1680), ringSpan(10, 1600, 2, 1680)];
    return out;
  });
  for (const [id, t] of Object.entries(got.themes)) expect(t.board > 0 && t.gutter > 0 && t.pace === 2, `${id}: ${JSON.stringify(t)}`);
  expect(JSON.stringify(got.spans) === '[[200,300],[15,55],[10,1689]]', `a retimed ring should light from the arming tick and sweep at its speed: ${JSON.stringify(got.spans)}`);
  expect(got.end[1] > 40 && got.end[0] > 736 && got.end[0] < 780, `the winning marble should end inside the capped chimney: ${JSON.stringify(got.end)}`);
  expect(JSON.stringify(got.ghostNotes) === '[2]' && JSON.stringify(got.liveNotes) === '[1]', `ghost 1 should play an octave up, you at pitch: ${JSON.stringify(got)}`);
  expect(got.success, 'the golden did not solve');
  await page.waitForFunction(() => game.state.mode === 'result' || game.state.encore, null, { timeout: 30000 });
  if (await page.evaluate(() => !!game.state.encore)) await page.keyboard.press('Escape');
  await page.waitForFunction(() => game.state.mode === 'result' && !game.state.encore, null, { timeout: 30000 });
  const story = await page.evaluate(() => document.getElementById('card-text').textContent);
  expect(story.includes('ghost 1, at double time, knocked you at'), story);
  await page.reload();
  await page.waitForFunction(() => window.game);
  await page.waitForTimeout(100);
  expect(await page.isHidden('#tip'), 'the varispeed tip came back');
  expect(errors.length === 0, errors.join('; '));
});

await test('varispeed takes on a phone: the 2× stays readable, and a half-time ghost is marked ½× and described as half time', async (open) => {
  const { page, errors } = await open(board('fast-forward'), null, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const got = await page.evaluate(async () => {
    const { theme } = await import('/src/themes/index.js');
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const g = window.game;
    g.place(g.state.level.solution[0]);
    g.run();
    g.finish();
    g.keep();
    const draw = theme.draw.speedBadge;
    let scale = 0;
    theme.draw.speedBadge = (c, x, y, color, k, speed) => (c.canvas.id === 'board' && (scale = k), draw(c, x, y, color, k, speed));
    await frame();
    theme.draw.speedBadge = draw;
    return { px: 2.5 * 3.6 * scale * (document.getElementById('board').clientWidth / 800) };
  });
  expect(got.px >= 10, `the board's 2× is ${got.px.toFixed(1)} CSS px tall on a phone`);
  const half = await page.evaluate(async () => {
    const { theme } = await import('/src/themes/index.js');
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const g = window.game;
    const lv = g.state.level;
    const draw = theme.draw.speedBadge;
    const seen = [];
    theme.draw.speedBadge = (c, x, y, color, k, speed) => (seen.push(speed), draw(c, x, y, color, k, speed));
    g.loadLevel(g.LEVELS.indexOf(lv));
    g.state.level.speed = { 0: 0.5 };
    g.place(lv.solution[0]);
    g.run();
    g.finish();
    const card = document.getElementById('card-text').textContent;
    g.keep();
    await frame();
    theme.draw.speedBadge = draw;
    const v = g.state.committed[0].view;
    return { card, seen: [...new Set(seen)], ticks: v.ticks, recTicks: g.state.committed[0].rec.ticks, status: document.getElementById('status').textContent };
  });
  expect(JSON.stringify(half.seen) === '[0.5]' && half.card.includes('replays at half time as ghost 1') && half.status.includes('at half time'), JSON.stringify(half));
  expect(half.ticks === Math.min(2 * half.recTicks - 1, 1680), `the half-time view lasts ${half.ticks} ticks for a ${half.recTicks}-tick take`);
  expect(errors.length === 0, errors.join('; '));
});

await test('editor: Speed sets each ghost to ½×, 1× or 2×, undoes, survives Test, and mute pads rule it out', async (open) => {
  const { page, errors } = await open('#edit');
  const sp = () => page.evaluate(() => ({ hidden: document.getElementById('ed-speed').hidden, groups: [...document.querySelectorAll('#ed-speed .ed-speed')].map((g) => [...g.querySelectorAll('button')].map((b) => [b.textContent, b.getAttribute('aria-pressed'), b.disabled])), draft: game.editor.draft.speed }));
  const takes = await page.evaluate(() => game.editor.draft.takes);
  for (let k = takes; k > 1; k--) await page.click('[aria-label="Decrease takes"]');
  expect((await sp()).hidden, 'Speed shows on a one-take board');
  await page.click('[aria-label="Increase takes"]');
  await page.click('[aria-label="Increase takes"]');
  let r = await sp();
  expect(!r.hidden && r.groups.length === 2 && r.groups.every((g) => JSON.stringify(g.map(([t, on]) => [t, on])) === JSON.stringify([['½×', 'false'], ['1×', 'true'], ['2×', 'false']])), JSON.stringify(r));
  await page.click('#ed-speed [aria-label="Ghost 2 speed"] button[data-speed="2"]');
  await page.click('#ed-speed [aria-label="Ghost 1 speed"] button[data-speed="0.5"]');
  r = await sp();
  expect(JSON.stringify(r.draft) === '{"0":0.5,"1":2}' && r.groups[1][2][1] === 'true' && r.groups[0][0][1] === 'true', JSON.stringify(r));
  const level = await page.evaluate(async () => (await import('./src/custom.js')).toLevel(game.editor.draft).speed);
  expect(JSON.stringify(level) === '{"0":0.5,"1":2}', `toLevel speed ${JSON.stringify(level)}`);
  await page.keyboard.press('Control+z');
  expect(JSON.stringify((await sp()).draft) === '{"1":2}', `undo: ${JSON.stringify((await sp()).draft)}`);
  await page.click('#ed-speed [aria-label="Ghost 2 speed"] button[data-speed="1"]');
  expect(JSON.stringify((await sp()).draft) === '{}', `1× did not clear it: ${JSON.stringify((await sp()).draft)}`);
  await page.click('#ed-speed [aria-label="Ghost 1 speed"] button[data-speed="2"]');
  await page.click('#ed-test');
  expect(JSON.stringify(await page.evaluate(() => game.state.level.speed)) === '{"0":2}', 'Test lost the speed');
  await page.click('#edit-board');
  await page.evaluate(() => game.editor.draft.mutes.push({ x: 300, y: 300, w: 80, h: 40, take: 0 }));
  await page.click('[aria-label="Increase takes"]');
  r = await sp();
  expect(r.groups.flat().every(([, , off]) => off), `speed enabled beside a mute pad: ${JSON.stringify(r)}`);
  expect(!errors.length, errors.join('; '));
});

await test('picker: maker times are kept in localStorage after the picker fills in, and a stale one is ignored', async (open) => {
  const seed = () => {
    localStorage.setItem('overdub.solved', JSON.stringify(['first-take', 'hold-the-door']));
    localStorage.setItem('overdub.best', JSON.stringify({ 'first-take': { parts: 1, takes: 1, stars: 3, time: 1 }, 'hold-the-door': { parts: 3, takes: 2, stars: 1, time: 99999 } }));
    localStorage.setItem('overdub.maker', JSON.stringify({ 'first-take': ['stale', 0] }));
  };
  const { page, errors } = await open('', seed);
  await filled(page);
  await page.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem('overdub.maker') || '{}')).length >= 2, null, { timeout: 10000 }).catch(() => {});
  const got = await page.evaluate(() => ({ maker: JSON.parse(localStorage.getItem('overdub.maker')), stats: document.getElementById('select-stats').textContent }));
  expect(got.maker['first-take'][0] !== 'stale' && got.maker['first-take'][1] > 0 && got.maker['hold-the-door'][1] > 0, JSON.stringify(got.maker));
  expect(/⏱ 1 beat/.test(got.stats), got.stats);
  expect(errors.length === 0, errors.join('; '));
});

await test('Call and Response: an empty take 1 ends on plate A, and the golden take 2 drops through the trapdoor its ghost holds open', async (open) => {
  const { page, errors } = await open(board('call-and-response'));
  const first = await page.evaluate(() => {
    const g = window.game;
    g.run();
    g.finish();
    return { parts: g.state.level.solution[0].length, success: g.state.rec.success, endsOn: g.state.rec.platesDown[g.state.rec.ticks - 1] };
  });
  expect(first.parts === 0 && !first.success && first.endsOn === 'A', JSON.stringify(first));
  await page.evaluate(() => game.keep());
  const st = await page.evaluate(() => {
    const g = window.game;
    g.place(g.state.level.solution[1]);
    g.run();
    g.finish();
    return { mode: g.state.mode, success: g.state.rec.success, opened: g.state.rec.gateOpen.some(Boolean) };
  });
  expect(st.mode === 'result' && st.success && st.opened, JSON.stringify(st));
  expect((await cardText(page)).includes('ghost 1'), await cardText(page));
  expect((await storage(page)).solved?.includes('call-and-response'), 'the solve was not saved');
  expect(errors.length === 0, errors.join('; '));
});

await test('Porch Light: played backwards, ghost 1 flips switch A on at the start, and the golden take 2 drops through the trapdoor it opened', async (open) => {
  const { page, errors } = await open(board('porch-light'));
  const got = await page.evaluate(() => {
    const g = window.game;
    const sol = g.state.level.solution;
    g.place(sol[0]);
    g.run();
    g.finish();
    const one = { endsOn: g.state.rec.platesDown.at(-1), flips: g.state.rec.events.filter((e) => e.kind === 'flip').map((e) => e.t) };
    g.keep();
    g.place(sol[1]);
    g.run();
    g.finish();
    const rec = g.state.rec;
    return { one, flips: rec.events.filter((e) => e.kind === 'flip').map(({ t, echo, on }) => [t, echo, on]), success: rec.success };
  });
  expect(got.one.endsOn === 'A' && got.one.flips.length === 1 && got.one.flips[0] > 600, `take 1 should flip A once, late: ${JSON.stringify(got.one)}`);
  expect(JSON.stringify(got.flips) === '[[1,0,true]]' && got.success, JSON.stringify(got));
  const card = await cardText(page);
  expect(card.includes('flipped plate A on'), card);
  expect((await storage(page)).solved?.includes('porch-light'), 'not saved as solved');
  expect(errors.length === 0, errors.join('; '));
});

await test('Left On: ghost 2 mutes ghost 1 between its two flips of switch A, so the golden take 3 drops through the open lid', async (open) => {
  const { page, errors } = await open(board('left-on'));
  const takes = await page.evaluate(() => {
    const g = window.game;
    const sol = g.state.level.solution;
    return sol.map((take, k) => {
      g.place(take);
      g.run();
      g.finish();
      const r = g.state.rec;
      const got = { success: r.success, flips: r.events.filter((e) => e.kind === 'flip').map((e) => `${e.echo}${e.on ? '+' : '-'}`).join(' '), mutes: r.events.filter((e) => e.kind === 'mute').map((e) => `${e.echo}<${e.by}`).join(' ') };
      if (k < sol.length - 1) g.keep();
      return got;
    });
  });
  const [one, two, three] = takes;
  expect(!one.success && one.flips === '-1+ -1-' && !one.mutes, `take 1 should flip A on, then off: ${JSON.stringify(one)}`);
  expect(!two.success && two.flips === '0+' && two.mutes === '0<1', `take 2 should mute ghost 1 after its first flip: ${JSON.stringify(two)}`);
  expect(three.success && three.flips === '0+' && three.mutes === '0<1', `ghost 2 should mute ghost 1 again and take 3 solve: ${JSON.stringify(three)}`);
  await page.waitForFunction(() => game.state.mode === 'result', null, { timeout: 5000 });
  expect((await cardText(page)).includes('Solved!'), await cardText(page));
  expect(errors.length === 0, errors.join('; '));
});

await test('two switches: in Odd One Out a second marble down the chute shuts B again, and the golden (a bare drop first) solves', async (open) => {
  const { page, errors } = await open(board('two-switches'));
  const trap = await page.evaluate(() => {
    const g = window.game;
    const [, left, right] = g.state.level.solution;
    for (const parts of [left, [], right]) {
      g.place(parts);
      g.run();
      g.finish();
      if (parts !== right) g.keep();
    }
    const out = { success: g.state.rec.success, text: document.getElementById('card-text').textContent };
    g.loadLevel(g.state.levelIndex);
    return out;
  });
  expect(!trap.success && trap.text.includes('plate B was flipped off') && trap.text.includes('2 arrivals'), JSON.stringify(trap));
  await playGolden(page);
  await page.evaluate(() => window.game.finish());
  const story = await page.evaluate(() => ({ success: window.game.state.rec.success, text: document.getElementById('card-text').textContent }));
  expect(story.success && story.text.includes('flipped plate B on'), JSON.stringify(story));
  expect((await storage(page)).solved?.includes('two-switches'), 'the solve was not saved');
  expect(errors.length === 0, errors.join('; '));
});

await test('Round Trip: the golden machine plays through, ghost 1 slams the seesaw, ghost 2 holds A, and you ride the ring up into the fan', async (open) => {
  const { page, errors } = await open(board('round-trip'));
  await page.evaluate(() => {
    const g = window.game;
    const sol = g.state.level.solution;
    sol.forEach((take, k) => {
      g.place(take);
      if (k < sol.length - 1) { g.run(); g.finish(); g.keep(); }
    });
    g.run();
  });
  await page.waitForSelector('#card .story', { timeout: 30000 }).catch(() => {});
  const got = await page.evaluate(() => {
    const r = game.state.rec;
    const slam = r.events.find((e) => e.kind === 'ghost-seesaw');
    const ring = r.events.find((e) => e.kind === 'portal' && e.t > slam?.t);
    return {
      success: r.success,
      slamBy: slam?.echo,
      upward: !!ring && r.frames[2 * ring.t - 1] < r.frames[2 * ring.t - 3],
      fanAtGoal: r.fanOn[r.successTick] === 1,
      solved: JSON.parse(localStorage.getItem('overdub.solved') || '[]').includes('round-trip'),
      story: document.querySelector('#card .story')?.textContent || '',
    };
  });
  expect(got.success && got.solved, `the golden machine didn't solve Round Trip: ${JSON.stringify(got)}`);
  expect(got.slamBy === 0 && got.upward && got.fanAtGoal, `expected ghost 1's slam to throw you up through the ring into the fan: ${JSON.stringify(got)}`);
  expect(/ghost 1 slammed the seesaw/.test(got.story) && /ghost 2 held plate A/.test(got.story), got.story);
  expect(errors.length === 0, errors.join('; '));
});

await test('Return Ticket: ghost 1 plays backwards through the portal, in at the exit ring and out of the entrance, and knocks the golden take 2 up the tube onto the goal shelf', async (open) => {
  const { page, errors } = await open(board('return-ticket'));
  await page.evaluate(() => { const g = window.game; g.place(g.state.level.solution[0]); g.run(); g.finish(); });
  expect((await cardText(page)).includes('replays backwards as ghost 1'), await cardText(page));
  const got = await page.evaluate(() => {
    const g = window.game;
    g.keep();
    const ghost = g.state.committed[0].view;
    const jump = ghost.events.find((e) => e.kind === 'portal');
    g.place(g.state.level.solution[1]);
    g.run();
    g.finish();
    const rec = g.state.rec;
    const knock = rec.events.find((e) => e.kind === 'echo-hit' && e.echo === 0);
    const { a, b } = g.state.level.portals[0];
    const { x, y, w, h } = g.state.level.goal;
    const [ex, ey] = rec.frames.slice(-2);
    return { restsInGoal: ex > x && ex < x + w && ey > y && ey < y + h, reversed: !!ghost.reversed, inAtExit: jump && jump.x === b[0] && jump.y === b[1] && jump.tx === a[0] && jump.ty === a[1], jumpAt: jump?.t, knockAt: knock?.t, goalAt: rec.successTick, success: rec.success, saved: localStorage.getItem('overdub.solved') };
  });
  expect(got.reversed && got.inAtExit, `ghost 1 should go in at the exit ring and out of the entrance: ${JSON.stringify(got)}`);
  expect(got.jumpAt < got.knockAt && got.knockAt < got.goalAt, JSON.stringify(got));
  expect(got.success && got.saved?.includes('return-ticket'), `not solved: ${JSON.stringify(got)}`);
  expect(got.restsInGoal, `the winning marble should come to rest on the goal's shelf: ${JSON.stringify(got)}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('Headcount: two ghosts break the glass over plate A, and the no-parts ghost knocks the golden take 4 through the open door', async (open) => {
  const { page, errors } = await open(board('headcount'));
  await playGolden(page, { keepLast: false });
  await page.waitForFunction(() => window.game.state.rec?.success, null, { timeout: 30000 });
  const got = await page.evaluate(() => {
    const g = window.game;
    g.finish();
    const rec = g.state.rec;
    const knock = rec.events.find((e) => e.kind === 'echo-hit' && e.echo === 0);
    const touchedBy = rec.events.filter((e) => e.kind === 'tally-touch').map((e) => e.echo);
    return { brokeAt: rec.tallyBrokenAt[0], touchedBy, knockAt: knock?.t, aAtGoal: rec.platesDown[rec.successTick], success: rec.success, saved: localStorage.getItem('overdub.solved') };
  });
  expect([...got.touchedBy].sort().join() === '1,2' && got.brokeAt > 0, `the glass should break for ghosts 2 and 3: ${JSON.stringify(got)}`);
  expect(got.knockAt > got.brokeAt && got.aAtGoal?.includes('A'), JSON.stringify(got));
  expect(got.success && got.saved?.includes('headcount'), `not solved: ${JSON.stringify(got)}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('Slow Fuse: ghost 1 landing on A starts the fan at once and drops the bridge 2s later, and the golden take 2 rides the air most of the way over it in between', async (open) => {
  const { page, errors } = await open(board('slow-fuse'));
  await page.evaluate(() => { const g = window.game; g.place(g.state.level.solution[0]); g.run(); g.finish(); g.keep(); });
  const got = await page.evaluate(() => {
    const g = window.game;
    g.place(g.state.level.solution[1]);
    g.run();
    g.finish();
    const { rec, level } = g.state;
    const fan = level.fans[0];
    const [bx0, , bx1] = level.gates[0].wall;
    const dropAt = rec.gateOpen.findIndex((m) => m);
    const lifted = rec.fanOn.some((on, t) => on && rec.frames[2 * t] >= fan.x && rec.frames[2 * t] <= fan.x + fan.w && rec.frames[2 * t + 1] >= fan.y && rec.frames[2 * t + 1] <= fan.y + fan.h);
    return { pressAt: rec.platesDown.findIndex((d) => d.includes('A')), fanAt: rec.fanOn.findIndex((m) => m), dropAt, xAtDrop: rec.frames[2 * dropAt], bridgeMid: (bx0 + bx1) / 2, delay: level.gates[0].delay, lifted, goalAt: rec.successTick, success: rec.success, saved: localStorage.getItem('overdub.solved') };
  });
  expect(got.pressAt > 0 && got.fanAt === got.pressAt && got.dropAt === got.pressAt + got.delay, `fan and bridge timing: ${JSON.stringify(got)}`);
  expect(got.lifted && got.xAtDrop < got.bridgeMid && got.goalAt > got.dropAt - 60, `not lifted and most of the way across when the bridge drops: ${JSON.stringify(got)}`);
  expect(got.success && got.saved?.includes('slow-fuse'), `not solved: ${JSON.stringify(got)}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('Hairpin: ghost 1 rides the whole road onto the short end late, so the golden take 2 waits on the long end and is thrown up the chimney', async (open) => {
  const { page, errors } = await open(board('hairpin'));
  const got = await page.evaluate(() => {
    const g = window.game;
    const sol = g.state.level.solution;
    g.place(sol[0]);
    g.run();
    g.finish();
    const missed = !g.state.rec.success;
    g.keep();
    g.place(sol[1]);
    g.run();
    g.finish();
    const rec = g.state.rec;
    const slam = rec.events.find((e) => e.kind === 'ghost-seesaw' && e.echo === 0);
    return { missed, slamAt: slam?.t, liveXAtSlam: slam && rec.frames[slam.t * 2], goalAt: rec.successTick, success: rec.success, saved: localStorage.getItem('overdub.solved') };
  });
  expect(got.missed, `take 1 alone should miss: ${JSON.stringify(got)}`);
  expect(got.slamAt > 0 && got.liveXAtSlam > 700 && got.goalAt > got.slamAt, JSON.stringify(got));
  expect(got.success && got.saved?.includes('hairpin'), `not solved: ${JSON.stringify(got)}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('Ballast: an empty take 1 is dumped off the long arm, the golden ghost 1 pins the seesaw from the short arm, take 2 rolls down the long arm onto A, and ghost 2 holds the gate open for take 3', async (open) => {
  const { page, errors } = await open(board('seesaw-relay'));
  const got = await page.evaluate(async () => {
    const g = window.game;
    const sol = g.state.level.solution;
    const pinned = ((g.state.level.seesaws[0].angle - 25) * Math.PI) / 180;
    const out = {};
    const empty = (await import('./src/sim.js')).runAll(g.state.level, [[]])[0];
    out.emptyDumped = Math.max(...empty.seesaws[0].angles) > pinned + 0.8 && Math.abs(empty.seesaws[0].angles.at(-1) - pinned) > 0.05;
    g.place(sol[0]);
    g.run();
    g.finish();
    out.oneAngle = g.state.rec.seesaws[0].angles.at(-1) - pinned;
    g.keep();
    g.place(sol[1]);
    g.run();
    g.finish();
    out.twoOnA = g.state.rec.platesDown.at(-1);
    g.keep();
    g.place(sol[2]);
    g.run();
    g.finish();
    const rec = g.state.rec;
    const rest = g.state.committed[0].view.ticks;
    out.heldPinned = rec.seesaws[0].angles.slice(rest).every((a) => Math.abs(a - pinned) < 0.02);
    const through = rec.frames.findIndex((v, i) => i % 2 === 0 && v < 100);
    out.gateOpenThere = through >= 0 && !!(rec.gateOpen[through / 2] & 1);
    out.success = rec.success;
    out.saved = localStorage.getItem('overdub.solved');
    return out;
  });
  expect(got.emptyDumped, `an empty take 1 should tip the seesaw and not pin it: ${JSON.stringify(got)}`);
  expect(Math.abs(got.oneAngle) < 1e-6, `take 1 should leave the seesaw pinned: ${JSON.stringify(got)}`);
  expect(got.twoOnA === 'A', `take 2 should end on A: ${JSON.stringify(got)}`);
  expect(got.heldPinned && got.gateOpenThere, JSON.stringify(got));
  expect(got.success && got.saved?.includes('seesaw-relay'), `not solved: ${JSON.stringify(got)}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('a reversed ghost\'s trail carries arrowheads the way it will replay, and a forward or retimed ghost\'s trail has none', async (open) => {
  const out = [];
  for (const id of ['rewind', 'porch-light', 'hold-the-door', 'fast-forward']) {
    const { page, errors } = await open(board(id));
    const got = await page.evaluate(async () => {
      const { theme } = await import('./src/themes/index.js');
      const g = window.game;
      g.place(g.state.level.solution[0]);
      g.run();
      g.finish();
      g.keep();
      const { trail, trailArrow } = theme.draw;
      let base = null;
      const arrows = [];
      theme.draw.trail = (c, ...a) => ((base = c.getTransform()), trail(c, ...a));
      theme.draw.trailArrow = (c, ...a) => {
        const m = base.inverse().multiply(c.getTransform());
        arrows.push({ x: m.e, y: m.f, angle: Math.atan2(m.b, m.a) });
        return trailArrow(c, ...a);
      };
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      theme.draw.trail = trail;
      theme.draw.trailArrow = trailArrow;
      const v = g.state.committed[0].view;
      const f = v.frames;
      const wrong = arrows.filter((p) => {
        let best = 0;
        for (let i = 1; i < v.ticks; i++) if (Math.hypot(f[2 * i] - p.x, f[2 * i + 1] - p.y) < Math.hypot(f[2 * best] - p.x, f[2 * best + 1] - p.y)) best = i;
        const a = Math.max(0, best - 3);
        const b = Math.min(v.ticks - 1, best + 3);
        return Math.cos(p.angle) * (f[2 * b] - f[2 * a]) + Math.sin(p.angle) * (f[2 * b + 1] - f[2 * a + 1]) <= 0;
      });
      return { reversed: !!v.reversed, n: arrows.length, wrong: wrong.length };
    });
    const ok = got.reversed ? got.n >= 3 && got.wrong === 0 : got.n === 0;
    if (!ok || errors.length) out.push(`${id}: ${JSON.stringify(got)} ${errors.join('; ')}`);
  }
  expect(!out.length, out.join(' | '));
});

await test('labels: a ghost tag keeps off a mute pad\'s icon and caption, a glass pane\'s caption and a board seesaw\'s beam (Left On, Headcount, Ballast), in every theme', async (open) => {
  const out = [];
  for (const theme of ['space', 'steampunk', 'studio', 'chalk']) {
    for (const id of ['left-on', 'headcount', 'seesaw-relay']) {
      const { page, errors } = await open(`${board(id)}&theme=${theme}`);
      await themed(page, theme);
      const bad = await page.evaluate(async () => {
        const { theme } = await import('./src/themes/index.js');
        const g = window.game;
        const lv = g.state.level;
        lv.solution.forEach((take, k) => { g.place(take); g.run(); if (k < lv.solution.length - 1) { g.finish(); g.keep(); } });
        g.state.paused = true;
        g.state.tick = Math.floor(g.state.rec.ticks * 0.6);
        const real = theme.draw.ghostLabel;
        const tags = [];
        theme.draw.ghostLabel = (c, x, y, text, color, place) => real(c, x, y, text, color, (w) => { const at = place(w); tags.push({ text, x: at[0], y: at[1] - 10, w, h: 12 }); return at; });
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        theme.draw.ghostLabel = real;
        const boxes = [];
        for (const m of lv.mutes || []) boxes.push({ what: 'mute caption', x: m.x + m.w / 2 - 24, y: m.y + 4, w: 48, h: 42 });
        for (const { wall: [ax, ay, bx, by] } of lv.tallies || []) {
          const from = Math.min(Math.min(ax, bx) - 20, (ax + bx) / 2 - 48);
          boxes.push({ what: 'glass caption', x: from, y: Math.min(ay, by) - 18, w: Math.max(Math.min(ax, bx) + 64, (ax + bx) / 2 + 48) - from, h: 12 });
        }
        const meet = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
        const beams = (lv.seesaws || []).map((p, i) => {
          const a = g.state.rec.seesaws.find((s) => s.id === `L${i}`).angles[g.state.tick];
          const left = p.left ?? 0, right = p.right ?? 0;
          return [p.x - Math.cos(a) * left, p.y - Math.sin(a) * left, p.x + Math.cos(a) * right, p.y + Math.sin(a) * right];
        });
        const onBeam = (r, [ax, ay, bx, by]) => Array.from({ length: 41 }, (_, i) => [ax + ((bx - ax) * i) / 40, ay + ((by - ay) * i) / 40]).some(([x, y]) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h);
        return tags.flatMap((t) => [...boxes.filter((b) => meet(t, b)).map((b) => `${t.text} on the ${b.what}`), ...beams.filter((bm) => onBeam(t, bm)).map(() => `${t.text} on the seesaw`)]);
      });
      if (bad.length || errors.length) out.push(`${theme} ${id}: ${bad.join(', ')} ${errors.join('; ')}`);
    }
  }
  expect(!out.length, out.join(' | '));
});

await test('Overtake: ghost 1 at double time takes the long way to A and opens the chimney door before ghost 2 comes round and knocks the golden take 3 into the pocket, which a ghost 1 at normal speed would miss', async (open) => {
  const { page, errors } = await open(board('double-relay'));
  await page.evaluate(() => { const g = window.game; g.place(g.state.level.solution[0]); g.run(); g.finish(); });
  expect((await cardText(page)).includes('replays at double time as ghost 1'), await cardText(page));
  await page.evaluate(() => { const g = window.game; g.keep(); g.place(g.state.level.solution[1]); g.run(); g.finish(); });
  expect((await cardText(page)).includes('replays as ghost 2'), await cardText(page));
  await page.evaluate(() => game.keep());
  const got = await page.evaluate(async () => {
    const { runAll } = await import('/src/sim.js');
    const g = window.game;
    const lv = g.state.level;
    const speeds = g.state.committed.map((t) => t.view.speed || 1);
    g.place(lv.solution[2]);
    g.run();
    g.finish();
    const rec = g.state.rec;
    const knock = rec.events.find((e) => e.kind === 'echo-hit' && e.echo === 1);
    const f = rec.frames;
    const slow = runAll({ ...lv, speed: {} }, lv.solution)[2];
    return {
      speeds,
      aAt: rec.platesDown.findIndex((d) => d.includes('A')),
      knockAt: knock?.t,
      goalAt: rec.successTick,
      success: rec.success,
      end: [f[f.length - 2], f[f.length - 1]],
      slowA: slow.platesDown.findIndex((d) => d.includes('A')),
      slowSuccess: slow.success,
      saved: localStorage.getItem('overdub.solved'),
    };
  });
  expect(JSON.stringify(got.speeds) === '[2,1]', `ghost speeds: ${JSON.stringify(got)}`);
  expect(got.aAt > 0 && got.knockAt > got.aAt && got.goalAt > got.knockAt, `A should be down before ghost 2 knocks you: ${JSON.stringify(got)}`);
  expect(got.end[0] > 150 && got.end[0] < 220 && got.end[1] > 300 && got.end[1] < 370, `the winning marble should stay in the pocket: ${JSON.stringify(got)}`);
  expect(!got.slowSuccess && got.slowA > got.knockAt, `at normal speed ghost 1 should reach A after the knock: ${JSON.stringify(got)}`);
  expect(got.success && got.saved?.includes('double-relay'), `not solved: ${JSON.stringify(got)}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('Pre-echo: a take 1 that rolls on past the glass leaves the backwards ghost touching it too late; stopped just past the pane, it touches first and the golden take 2 breaks it', async (open) => {
  const { page, errors } = await open(board('pre-echo'));
  const play = (take1) =>
    page.evaluate((take1) => {
      const g = window.game;
      g.loadLevel(g.LEVELS.findIndex((l) => l.id === 'pre-echo'));
      g.place(take1);
      g.run();
      g.finish();
      g.keep();
      g.place(g.state.level.solution[1]);
      g.run();
      g.finish();
      const rec = g.state.rec;
      const touch = (echo) => rec.events.find((e) => e.kind === 'tally-touch' && e.echo === echo)?.t;
      return { ghost: touch(0), live: touch(-1), brokenAt: rec.tallyBrokenAt[0], success: rec.success, saved: localStorage.getItem('overdub.solved') };
    }, take1);
  const late = await play([]);
  expect(!late.success && late.live < late.ghost, `the natural take 1 should not solve it: ${JSON.stringify(late)}`);
  const golden = await play(await page.evaluate(() => window.game.state.level.solution[0]));
  expect(golden.ghost < golden.live && golden.brokenAt === golden.live, `ghost 1 should touch the glass first: ${JSON.stringify(golden)}`);
  expect(golden.success && golden.saved?.includes('pre-echo'), `not solved: ${JSON.stringify(golden)}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('Fast Rewind: ghost 1 plays backwards at double time, marked ◀◀ and 2× in every theme, and the golden take 2 meets it head-on and is knocked up above the spout into the goal', async (open) => {
  const { page, errors } = await open(board('fast-rewind'));
  await page.waitForTimeout(100);
  if (await page.isVisible('#tip')) await page.click('#tip-ok');
  await page.evaluate(() => { const g = window.game; g.place(g.state.level.solution[0]); g.run(); g.finish(); });
  expect((await cardText(page)).includes('replays backwards at double time as ghost 1'), await cardText(page));
  await page.evaluate(() => game.keep());
  expect((await status(page)).includes('replay take 1 backwards at double time'), await status(page));
  const got = await page.evaluate(async () => {
    const themes = await import('/src/themes/index.js');
    const { runAll } = await import('/src/sim.js');
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const g = window.game;
    const lv = g.state.level;
    const view = g.state.committed[0].view;
    const out = { reversed: !!view.reversed, speed: view.speed, themes: {} };
    for (const id of ['space', 'steampunk', 'studio', 'chalk']) {
      g.setTheme(id, false);
      const theme = themes.theme;
      const [rev, spd] = [theme.draw.reverseBadge, theme.draw.speedBadge];
      const marks = { rev: 0, spd: 0 };
      theme.draw.reverseBadge = (c, ...a) => (c.canvas.id === 'board' && marks.rev++, rev(c, ...a));
      theme.draw.speedBadge = (c, ...a) => (c.canvas.id === 'board' && a[4] === 2 && marks.spd++, spd(c, ...a));
      g.setTheme(id === 'space' ? 'chalk' : 'space', false);
      g.setTheme(id, false);
      await frame();
      out.themes[id] = marks;
      theme.draw.reverseBadge = rev;
      theme.draw.speedBadge = spd;
    }
    g.setTheme('space', false);
    out.forwards = runAll({ ...lv, reverse: [] }, lv.solution)[1].success;
    out.normal = runAll({ ...lv, speed: {} }, lv.solution)[1].success;
    g.place(lv.solution[1]);
    g.run();
    g.finish();
    const rec = g.state.rec;
    const knock = rec.events.find((e) => e.kind === 'echo-hit' && e.echo === 0);
    out.knock = knock && { t: knock.t, x: knock.x };
    out.goalAt = rec.successTick;
    out.peak = Math.min(...rec.frames.filter((_, i) => i % 2));
    out.spoutY = lv.spout.y;
    out.success = rec.success;
    out.saved = localStorage.getItem('overdub.solved');
    return out;
  });
  expect(got.reversed && got.speed === 2, `ghost 1 should be reversed and at double time: ${JSON.stringify(got)}`);
  for (const [id, t] of Object.entries(got.themes)) expect(t.rev > 0 && t.spd > 0, `${id} should mark ghost 1 ◀◀ and 2×: ${JSON.stringify(t)}`);
  expect(!got.forwards && !got.normal, `the golden should need ghost 1 both backwards and at double time: ${JSON.stringify(got)}`);
  expect(got.knock && got.knock.x > 430 && got.goalAt > got.knock.t && got.peak < got.spoutY, `ghost 1 should meet you past the hump and knock you above the spout: ${JSON.stringify(got)}`);
  expect(got.success && got.saved?.includes('fast-rewind'), `not solved: ${JSON.stringify(got)}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('Half Time: the quick drop reaches the trapdoor long before ghost 1, at half time, gets to plate A; the golden takes the long way round and crosses the trapdoor while the slow ghost holds A, which a normal-speed ghost cannot', async (open) => {
  const { page, errors } = await open(board('half-time'));
  await page.waitForTimeout(100);
  expect((await page.textContent('#tip-text')).includes('plays at half time'), await page.textContent('#tip-text'));
  await page.click('#tip-ok');
  await page.evaluate(() => { const g = window.game; g.place(g.state.level.solution[0]); g.run(); g.finish(); });
  expect((await cardText(page)).includes('replays at half time as ghost 1'), await cardText(page));
  const got = await page.evaluate(async () => {
    const { runAll } = await import('/src/sim.js');
    const g = window.game;
    const level = g.state.level;
    const [x0, y0, x1, y1] = level.gates[0].wall;
    const reachesDoor = (rec) => {
      for (let t = 0; t < rec.ticks; t++) {
        const x = rec.frames[2 * t], y = rec.frames[2 * t + 1];
        if (x > x0 && x < x1 && y > Math.min(y0, y1) - 25 && y < Math.max(y0, y1)) return t;
      }
      return -1;
    };
    const held = (rec) => [rec.platesDown.findIndex((d) => d.includes('A')), rec.platesDown.findLastIndex((d) => d.includes('A'))];
    const quick = runAll(level, [[], [{ type: 'plank', x: 440, y: 70, angle: 135 }]]).at(-1);
    g.keep();
    g.place(level.solution[1]);
    g.run();
    g.finish();
    const rec = g.state.rec;
    return {
      take1: held(runAll(level, [[]])[0]),
      ghost: held(rec),
      door: reachesDoor(rec),
      quick: { door: reachesDoor(quick), success: quick.success },
      success: rec.success,
      normal: runAll({ ...level, speed: {} }, level.solution).at(-1).success,
    };
  });
  expect(got.success, 'the golden did not solve');
  expect(got.ghost[0] > 1.8 * got.take1[0] && got.ghost[1] - got.ghost[0] > 1.8 * (got.take1[1] - got.take1[0]), `ghost 1 should reach A about twice as late and stay twice as long: ${JSON.stringify(got)}`);
  expect(got.door > got.take1[1] && got.door >= got.ghost[0] && got.door <= got.ghost[1], `the long way should reach the trapdoor after take 1 left A, while the slow ghost is on it: ${JSON.stringify(got)}`);
  expect(!got.quick.success && got.quick.door > 0 && got.quick.door < got.ghost[0], `the quick drop should reach the trapdoor before the slow ghost reaches A: ${JSON.stringify(got.quick)}`);
  expect(!got.normal, 'at normal speed the same machine should miss');
  await page.waitForFunction(() => game.state.mode === 'result' || game.state.encore, null, { timeout: 30000 });
  if (await page.evaluate(() => !!game.state.encore)) await page.keyboard.press('Escape');
  await page.waitForFunction(() => game.state.mode === 'result' && !game.state.encore, null, { timeout: 30000 });
  const story = await cardText(page);
  expect(story.includes('ghost 1, at half time, held plate A'), story);
  expect(errors.length === 0, errors.join('; '));
});

await test('a take card describes the live marble\'s own plate presses, not a ghost resting on the plate (Overtake take 2)', async (open) => {
  const { page, errors } = await open(board('double-relay'));
  await page.evaluate(() => { const g = window.game; g.place(g.state.level.solution[0]); g.run(); g.finish(); });
  const one = await cardText(page);
  await page.evaluate(() => { const g = window.game; g.keep(); g.place(g.state.level.solution[1]); g.run(); g.finish(); });
  const two = await cardText(page);
  const ghostEnds = await page.evaluate(() => window.game.state.rec.platesDown.at(-1));
  expect(one.includes('ended holding plate A'), `take 1 rests on A: ${one}`);
  expect(ghostEnds.includes('A') && !two.includes('ended holding plate A'), `take 2's marble is not on A, ghost 1 is: ${two}`);
  expect(errors.length === 0, errors.join('; '));
});

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const PHONE_LANDSCAPE = { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true };
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const centre = async (page, sel) => {
  const b = await page.locator(sel).first().boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const onBoard = async (page, x, y) => {
  const b = await page.locator('#board').boundingBox();
  return { x: b.x + (x / 800) * b.width, y: b.y + (y / 600) * b.height };
};
async function touchDrag(page, from, to) {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
  await touch('touchStart', from);
  for (let i = 1; i <= 8; i++) await touch('touchMove', { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 });
  await touch('touchEnd');
}

await test('phone: drag a part from the tray onto the board by touch (it rides above the finger), turn it with a handle, and run', async (open) => {
  const { page, errors } = await open(board('first-take'), null, PHONE);
  await touchDrag(page, await centre(page, '#tray button'), await onBoard(page, 160, 190));
  const placed = await page.evaluate(() => game.state.current.map((p) => `${p.type}@${p.x},${p.y}`));
  expect(placed.join() === 'plank@160,120', `placed ${placed}`);
  await page.locator('#h-right').waitFor({ timeout: 3000 }).catch(() => {});
  const size = await page.locator('#h-right').boundingBox();
  expect(size, `no handles: ${JSON.stringify(await page.evaluate(() => ({ sel: game.state.selected?.id, held: !!game.state.held, mode: game.state.mode })))}`);
  expect(size.width >= 40 && size.height >= 40, `handle is ${size.width}x${size.height}`);
  await page.locator('#h-right').tap();
  const turned = await page.evaluate(() => game.state.current.map((p) => `${p.x},${p.y},${p.angle}`).join());
  expect(turned === '160,120,15', `after the ⟳ handle: ${turned}`);
  await page.locator('#run').tap();
  expect(await page.evaluate(() => game.state.mode) === 'run', 'Run did not start');
  await page.evaluate(() => game.finish());
  expect(await page.evaluate(() => game.state.rec.success), 'the golden plank placed by touch did not solve the board');
  expect(errors.length === 0, errors.join('; '));
});

await test('phone: a touch drag from the tray works even when the tray is not rebuilt mid-press', async (open) => {
  const { page, errors } = await open(board('first-take'), null, PHONE);
  await page.evaluate(() => {
    const tray = document.getElementById('tray');
    Object.defineProperty(tray, 'innerHTML', { set() {}, get() { return ''; } });
    tray.append = () => {};
  });
  await touchDrag(page, await centre(page, '#tray button'), await onBoard(page, 160, 190));
  const placed = await page.evaluate(() => game.state.current.map((p) => `${p.type}@${p.x},${p.y}`));
  expect(placed.join() === 'plank@160,120', `placed ${placed}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('phone: a 360px-wide phone fits the page without zooming out, in both themes', async (open) => {
  for (const theme of ['space', 'steampunk']) {
    const { page, errors } = await open(`${board('hold-the-door')}&theme=${theme}`, null, { viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true });
    const w = await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth]);
    expect(w[0] === 360 && w[1] === 360, `${theme}: layout is ${w}`);
    expect(errors.length === 0, errors.join('; '));
  }
});

await test('phone: tap a tray part, then tap the board to place it; tap it again to select it', async (open) => {
  const { page, errors } = await open(board('first-take'), null, PHONE);
  await page.locator('#tray button').first().tap();
  const at = await onBoard(page, 400, 200);
  await page.touchscreen.tap(at.x, at.y);
  expect(await page.evaluate(() => game.state.current.map((p) => `${p.x},${p.y}`).join()) === '400,200', 'tap did not place the part');
  await page.touchscreen.tap(10, 10);
  await page.touchscreen.tap(at.x, at.y);
  expect(await page.locator('#handles').isVisible(), 'tapping the part did not show its handles');
  expect(errors.length === 0, errors.join('; '));
});

for (const [label, device] of [['portrait', PHONE], ['landscape', PHONE_LANDSCAPE]]) {
  await test(`phone ${label}: nothing is wider than the screen, and the result card fits on it`, async (open) => {
    const { page, errors } = await open(board('hold-the-door'), null, device);
    expect(await overflow(page) <= 0, `build view overflows by ${await overflow(page)}px`);
    await playGolden(page);
    await page.evaluate(() => game.finish());
    await page.waitForFunction(() => game.state.mode === 'result' && !document.getElementById('card').hidden);
    await page.waitForTimeout(300);
    const fit = await page.evaluate(() => {
      const r = document.getElementById('card').getBoundingClientRect();
      const buttons = [...document.querySelectorAll('#card-buttons button')].map((b) => b.getBoundingClientRect());
      const inside = (q) => q.left >= 0 && q.top >= 0 && q.right <= innerWidth && q.bottom <= innerHeight;
      return { card: inside(r), buttons: buttons.every(inside) || document.getElementById('card').scrollHeight > document.getElementById('card').clientHeight };
    });
    expect(fit.card && fit.buttons, `card does not fit: ${JSON.stringify(fit)}`);
    expect(await overflow(page) <= 0, `result view overflows by ${await overflow(page)}px`);
    await page.click('#boards-btn');
    expect(await overflow(page) <= 0, `picker overflows by ${await overflow(page)}px`);
    await page.locator('#make-board').tap();
    expect(await overflow(page) <= 0, `editor overflows by ${await overflow(page)}px`);
    expect(errors.length === 0, errors.join('; '));
  });
}

await test('phone: the picker shows 2 columns and a tap opens a board', async (open) => {
  const { page, errors } = await open('', null, PHONE);
  await page.waitForFunction(() => !document.getElementById('select').hidden);
  const cols = await page.evaluate(() => getComputedStyle(document.getElementById('select-grid')).gridTemplateColumns.split(' ').length);
  expect(cols === 2, `${cols} columns`);
  await page.locator('#select-grid .board-card').nth(2).tap();
  const st = await page.evaluate(() => ({ picking: !document.getElementById('select').hidden, level: game.state.levelIndex }));
  expect(!st.picking && st.level === 2, JSON.stringify(st));
  expect(errors.length === 0, errors.join('; '));
});

const canvasLight = (page, x, y, r0, r1) => page.evaluate(([x, y, r0, r1]) => {
  const d = document.getElementById('board').getContext('2d').getImageData(x - r1, y - r1, r1 * 2, r1 * 2).data;
  let sum = 0;
  let n = 0;
  for (let j = 0; j < r1 * 2; j++) for (let i = 0; i < r1 * 2; i++) {
    const rr = (i - r1) ** 2 + (j - r1) ** 2;
    if (rr < r0 * r0 || rr > r1 * r1) continue;
    const k = (j * r1 * 2 + i) * 4;
    sum += d[k] + d[k + 1] + d[k + 2];
    n++;
  }
  return sum / n;
}, [Math.round(x), Math.round(y), r0, r1]);

await test('atmosphere: the marble lights the board around it, and the goal glows brighter as it nears', async (open) => {
  const { page, errors } = await open(board('first-take'));
  const at = (tick) => page.evaluate((tick) => new Promise((res) => {
    game.state.tick = tick;
    requestAnimationFrame(() => requestAnimationFrame(() => res([game.state.rec.frames[tick * 2], game.state.rec.frames[tick * 2 + 1]])));
  }), tick);
  await page.evaluate(() => { game.place(game.state.level.solution[0]); game.run(); game.state.paused = true; });
  const end = await page.evaluate(() => game.state.rec.successTick);
  const [x, y] = await at(Math.floor(end * 0.64));
  const lit = await canvasLight(page, x, y, 24, 60);
  const [x0, y0] = await at(5);
  expect(Math.hypot(x - x0, y - y0) > 200, 'the marble did not travel');
  const dark = await canvasLight(page, x, y, 24, 60);
  expect(lit > dark * 1.25, `no light pool around the marble: ${lit.toFixed(1)} vs ${dark.toFixed(1)}`);
  const g = await page.evaluate(() => game.state.level.goal);
  const above = () => canvasLight(page, g.x + g.w / 2, g.y - 30, 0, 24);
  const far = await above();
  await at(end - 8);
  const near = await above();
  expect(near > far * 1.4, `the goal beacon did not brighten: ${far.toFixed(1)} -> ${near.toFixed(1)}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('atmosphere: dust motes drift in the light, and hold still under reduced motion', async (open) => {
  const { page, errors } = await open(board('pinball'));
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {})));
  });
  const spout = () => page.evaluate(() => Array.from(document.getElementById('board').getContext('2d').getImageData(100, 230, 200, 200).data).join());
  const changes = async (reduce) => {
    await page.emulateMedia({ reducedMotion: reduce ? 'reduce' : 'no-preference' });
    await page.waitForTimeout(100);
    const a = await spout();
    await page.waitForTimeout(400);
    return a !== (await spout());
  };
  expect(!(await changes(true)), 'the board moved under reduced motion');
  expect(await changes(false), 'no drifting motes in the spout light');
  expect(errors.length === 0, errors.join('; '));
});

const themeState = (page) => page.evaluate(() => ({
  body: [...document.body.classList].filter((c) => c.startsWith('theme-')),
  stored: localStorage.getItem('overdub.theme'),
  menu: [...document.querySelectorAll('#theme-menu button')].map((b) => `${b.dataset.theme}${b.getAttribute('aria-checked') === 'true' ? '*' : ''}`),
}));
const boardPixel = (page, x, y) =>
  page.evaluate(([x, y]) => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => {
    const cv = document.getElementById('board');
    const k = cv.width / 800;
    res([...cv.getContext('2d').getImageData(x * k, y * k, 1, 1).data].slice(0, 3).join());
  }))), [x, y]);

await test('themes: the 🎨 menu lists Space and Steampunk, and test-mono only when asked for', async (open) => {
  const { page, errors } = await open(board('first-take'));
  await page.click('#theme-btn');
  let t = await themeState(page);
  expect(t.body.join() === 'theme-space', `default theme is ${t.body}`);
  expect(t.menu.join() === 'space*,steampunk,studio,chalk', `menu lists ${t.menu}`);
  expect(await page.evaluate(() => document.activeElement?.dataset.theme) === 'space', 'the checked item is not focused');
  await page.keyboard.press('Escape');
  expect(await page.locator('#theme-menu').isHidden(), 'Esc did not close the menu');
  expect(await page.evaluate(() => document.activeElement?.id) === 'theme-btn', 'focus did not return to the 🎨 button');
  expect(await page.evaluate(() => game.state.mode) === 'build', 'Esc in the menu reached the game');
  const p2 = await open(`${board('first-take')}&theme=test-mono`);
  await p2.page.click('#theme-btn');
  t = await themeState(p2.page);
  expect(t.body.join() === 'theme-test-mono', `?theme=test-mono gave ${t.body}`);
  expect(t.menu.join() === 'space,steampunk,studio,chalk,test-mono*', `menu lists ${t.menu}`);
  expect(t.stored === null, '?theme should not be remembered by itself');
  const p3 = await open(`${board('first-take')}&theme=nope`);
  expect((await themeState(p3.page)).body.join() === 'theme-space', 'an unknown ?theme did not fall back to Space');
  expect(errors.length + p2.errors.length + p3.errors.length === 0, [...errors, ...p2.errors, ...p3.errors].join('; '));
});

await test('themes: picking a theme switches it at once and persists across a reload; ?theme overrides it', async (open) => {
  const { page, errors } = await open(`${board('hold-the-door')}&theme=test-mono`);
  const mono = await boardPixel(page, 5, 5);
  const icon = () => page.evaluate(() => document.querySelector('#tray img').src);
  const monoIcon = await icon();
  await page.click('#theme-btn');
  await page.click('#theme-menu [data-theme="space"]');
  await themed(page, 'space');
  let t = await themeState(page);
  expect(t.body.join() === 'theme-space' && t.stored === 'space', `after picking Space: ${JSON.stringify(t)}`);
  expect(await page.locator('#theme-menu').isHidden(), 'the menu stayed open after a pick');
  const space = await boardPixel(page, 5, 5);
  expect(space !== mono, `the board did not redraw: ${mono} -> ${space}`);
  expect((await icon()) !== monoIcon, 'the tray icons were not redrawn');
  const bg = () => page.evaluate(() => getComputedStyle(document.querySelector('#run')).backgroundColor);
  const spaceBg = await bg();
  await page.click('#theme-btn');
  await page.click('#theme-menu [data-theme="test-mono"]');
  await themed(page, 'test-mono');
  expect((await bg()) !== spaceBg, 'the page chrome did not restyle');
  await page.goto(new URL(board('hold-the-door'), page.url()).href);
  await page.waitForFunction(() => window.game);
  t = await themeState(page);
  expect(t.body.join() === 'theme-test-mono' && t.stored === 'test-mono', `after a reload: ${JSON.stringify(t)}`);
  expect((await boardPixel(page, 5, 5)) === mono, 'the reloaded board is not in the stored theme');
  await page.goto(new URL(`${board('hold-the-door')}&theme=space`, page.url()).href);
  await page.waitForFunction(() => window.game);
  t = await themeState(page);
  expect(t.body.join() === 'theme-space' && t.stored === 'test-mono', `?theme=space: ${JSON.stringify(t)}`);
  expect(errors.length === 0, errors.join('; '));
});

await test('themes: the editor tool icons take the active theme colours, and recolour on a switch', async (open) => {
  const { page, errors } = await open(board('first-take'));
  await page.evaluate(() => game.openSelect());
  await page.click('#make-board');
  const icon = () => page.evaluate(() => document.querySelector('#ed-tools [data-tool="wall"] svg line').getAttribute('stroke'));
  const space = await icon();
  await page.evaluate(() => game.setTheme('steampunk'));
  const brass = await icon();
  expect(space && brass && space !== brass, `wall icon stayed ${space} -> ${brass}`);
  expect(await page.evaluate(() => document.querySelectorAll('#ed-tools svg').length) === 16, 'lost a tool icon on the switch');
  expect(errors.length === 0, errors.join('; '));
});

await test('themes: switching redraws the picker thumbnails, your machine and your boards', async (open) => {
  const draft = { name: 'Straight down', takes: 1, tray: { plank: 1 }, spout: { x: 100, y: 60 }, goal: { x: 50, y: 480, w: 100, h: 96 }, walls: [[20, 580, 780, 580]] };
  const { page, errors } = await open(board('first-take'), `localStorage.setItem('overdub.draft', ${JSON.stringify(JSON.stringify(draft))})`);
  await playGolden(page);
  await page.evaluate(() => game.finish());
  await page.evaluate(() => game.openSelect());
  await filled(page);
  expect(await page.locator('#mine-grid img').count() === 1, 'your board is not listed');
  expect(await page.locator('#select-grid .has-machine').count() === 1, 'no machine thumbnail for the solved board');
  const srcs = () => page.evaluate(() => [...document.querySelectorAll('#select-grid img, #mine-grid img')].map((i) => i.src));
  const before = await srcs();
  await page.evaluate(() => game.setTheme('test-mono'));
  const after = await srcs();
  expect(before.length === after.length && before.length >= LEVELS.length, `thumbnail count changed: ${before.length} -> ${after.length}`);
  const same = after.filter((s, i) => s === before[i]).length;
  expect(same === 0, `${same} of ${after.length} thumbnails were not redrawn`);
  expect(await page.evaluate(() => game.theme()) === 'test-mono', 'setTheme did not switch');
  expect(errors.length === 0, errors.join('; '));
});

await test('themes: on a narrow phone the 🎨 lives in the board picker', async (open) => {
  const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
  const { page, errors } = await open('?theme=test-mono', null, phone);
  expect(await page.locator('#theme-btn').isHidden(), 'the header 🎨 should make room on a narrow phone');
  const first = () => page.evaluate(() => document.querySelector('#select-grid img').src);
  await filled(page);
  const before = await first();
  await page.locator('#theme-btn-picker').tap();
  expect((await themeState(page)).menu.join() === 'space,steampunk,studio,chalk,test-mono*', 'the menu did not open from the picker');
  await page.locator('#theme-menu [data-theme="space"]').tap();
  await themed(page, 'space');
  expect((await themeState(page)).body.join() === 'theme-space', 'tapping Space did not switch');
  expect(!(await page.locator('#select').isHidden()), 'picking a theme closed the board picker');
  await filled(page);
  expect((await first()) !== before, 'the picker thumbnails were not redrawn');
  expect(errors.length === 0, errors.join('; '));
});

await test('steampunk: every board renders built, mid-run and solved with no page errors', async (open) => {
  const { page, errors } = await open(`${board('first-take')}&theme=steampunk`);
  const bad = await page.evaluate(async () => {
    const g = window.game;
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const spread = () => {
      const cv = document.getElementById('board');
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      let lo = 255;
      let hi = 0;
      for (let i = 0; i < d.length; i += 4 * 97) {
        const v = d[i] + d[i + 1] + d[i + 2];
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
      return hi - lo;
    };
    const out = [];
    for (let i = 0; i < g.LEVELS.length; i++) {
      g.loadLevel(i);
      const sol = g.state.level.solution;
      sol.forEach((take, k) => {
        g.place(take);
        if (k < sol.length - 1) {
          g.run();
          g.finish();
          g.keep();
        }
      });
      await frame();
      if (spread() < 200) out.push(`${g.LEVELS[i].id} build looks blank`);
      g.run();
      g.state.paused = true;
      g.state.tick = Math.floor(g.state.rec.ticks * 0.6);
      await frame();
      g.finish();
      await frame();
      if (!g.state.rec.success) out.push(`${g.LEVELS[i].id} golden did not solve`);
    }
    return out;
  });
  expect(await page.evaluate(() => game.theme()) === 'steampunk', 'steampunk is not active');
  expect(bad.length === 0, bad.join('; '));
  expect(errors.length === 0, errors.join('; '));
});

await test('steampunk: every part in every state, the picker, the editor and a phone render with no page errors', async (open) => {
  const { page, errors } = await open(`${board('billiards')}&theme=steampunk`);
  await page.evaluate(async () => {
    const g = window.game;
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const types = ['plank', 'long', 'seesaw', 'trampoline', 'conveyor', 'bumper'];
    g.state.level = { ...g.state.level, takes: 3, tray: Object.fromEntries(types.map((t) => [t, 9])) };
    g.place(types.map((type, i) => ({ type, x: 90 + i * 125, y: 470, angle: -10 })));
    g.run();
    g.finish();
    g.keep();
    g.place(types.map((type, i) => ({ type, x: 90 + i * 125, y: 400, angle: 0 })));
    g.state.selected = g.state.current[0];
    g.state.held = { part: g.state.current[1] };
    await frame();
    g.state.held = null;
    g.run();
    await frame();
  });
  expect((await page.evaluate(() => document.querySelectorAll('#tray img').length)) === 6, 'a tray icon is missing');
  expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily.includes('Palatino')), 'the page is not in the serif font');
  await page.evaluate(() => game.openSelect());
  await page.click('#make-board');
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => document.body.classList.contains('editing')), 'the editor did not open');
  const phone = await open('?theme=steampunk', null, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await phone.page.waitForTimeout(300);
  expect(await phone.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the phone page overflows sideways');
  expect(errors.length + phone.errors.length === 0, [...errors, ...phone.errors].join('; '));
});

await test('steampunk: picking it from the 🎨 menu restyles the page and redraws the board', async (open) => {
  const { page, errors } = await open(board('hold-the-door'));
  const space = await boardPixel(page, 5, 5);
  const bg = () => page.evaluate(() => getComputedStyle(document.querySelector('#run')).backgroundImage);
  const spaceBg = await bg();
  await page.click('#theme-btn');
  await page.click('#theme-menu [data-theme="steampunk"]');
  await themed(page, 'steampunk');
  const t = await themeState(page);
  expect(t.body.join() === 'theme-steampunk' && t.stored === 'steampunk', `after picking Steampunk: ${JSON.stringify(t)}`);
  expect((await boardPixel(page, 5, 5)) !== space, 'the board did not redraw');
  expect((await bg()) !== spaceBg, 'the Run button did not turn brass');
  expect(errors.length === 0, errors.join('; '));
});

await test('phone: a ghost tag keeps off its own ◀◀ and 2× badges (Fast Rewind, Overtake, Half Time, Rewind, Fast Forward), in every theme', async (open) => {
  const out = [];
  for (const theme of ['space', 'steampunk', 'studio', 'chalk']) {
    for (const id of ['fast-rewind', 'double-relay', 'half-time', 'rewind', 'fast-forward']) {
      const { page, errors } = await open(`${board(id)}&theme=${theme}`, null, PHONE);
      await themed(page, theme);
      const bad = await page.evaluate(async () => {
        const { theme } = await import('./src/themes/index.js');
        const g = window.game;
        const lv = g.state.level;
        lv.solution.forEach((take, k) => { g.place(take); g.run(); if (k < lv.solution.length - 1) { g.finish(); g.keep(); } });
        g.state.paused = true;
        const { ghostLabel, reverseBadge, speedBadge } = theme.draw;
        const found = [];
        for (const f of [0.1, 0.3, 0.5, 0.7, 0.9]) {
          g.state.tick = Math.floor(g.state.rec.ticks * f);
          const badges = [];
          const tags = [];
          theme.draw.reverseBadge = (c, x, y, color, s = 1) => (badges.push({ x: x - 5.8 * s, y: y - 4.5 * s, w: 11.6 * s, h: 9 * s }), reverseBadge(c, x, y, color, s));
          theme.draw.speedBadge = (c, x, y, color, s = 1, sp) => (badges.push({ x: x - 7.6 * s, y: y - 4.5 * s, w: 15.2 * s, h: 9 * s }), speedBadge(c, x, y, color, s, sp));
          theme.draw.ghostLabel = (c, x, y, text, color, place) => ghostLabel(c, x, y, text, color, (w) => { const at = place(w); tags.push({ text, x: at[0], y: at[1] - 10, w, h: 12 }); return at; });
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          theme.draw.reverseBadge = reverseBadge;
          theme.draw.speedBadge = speedBadge;
          theme.draw.ghostLabel = ghostLabel;
          const meet = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
          for (const t of tags) if (badges.some((b) => meet(t, b))) found.push(`${t.text} at ${f}`);
        }
        return [...new Set(found)];
      });
      if (bad.length || errors.length) out.push(`${theme} ${id}: ${bad.join(', ')} ${errors.join('; ')}`);
    }
  }
  expect(!out.length, out.join(' | '));
});

await browser.close();
if (failed) {
  console.log(`${failed} failed`);
  process.exit(1);
}
