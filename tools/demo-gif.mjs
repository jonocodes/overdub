// Records a board's final take playing in real time (every earlier take kept as a ghost) and encodes the board area as a looping GIF.
// Usage: node tools/demo-gif.mjs [url] [board] [theme] [out.gif]
import { execFileSync, execSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const pwPath = process.env.PLAYWRIGHT_CORE || execSync('ls -d /nix/store/*-playwright-test-*/lib/node_modules/playwright-core | tail -1').toString().trim();
const chrome = process.env.CHROME || execSync('ls -d /nix/store/*-playwright-chromium/chrome-linux64/chrome | tail -1').toString().trim();
const { chromium } = await import(`${pwPath}/index.mjs`);
/** The first ffmpeg that runs: $FFMPEG, the one on PATH, or any in the Nix store (PATH's can be built against a different glibc). */
function findFfmpeg() {
  const runs = (f) => {
    try {
      execFileSync(f, ['-version'], { stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  };
  const store = execSync('ls -d /nix/store/*-ffmpeg-*-bin/bin/ffmpeg 2>/dev/null || true').toString().split('\n').filter(Boolean).reverse();
  return [process.env.FFMPEG, 'ffmpeg', ...store].filter(Boolean).find(runs);
}
const ffmpeg = findFfmpeg();
if (!ffmpeg) throw new Error('no working ffmpeg found; set FFMPEG');
const [url = 'http://127.0.0.1:8123/', id = 'quartet', theme = 'space', out = 'docs/demo.gif'] = process.argv.slice(2);
const WIDTH = 480;
const FPS = 15;

const dir = mkdtempSync(join(tmpdir(), 'overdub-demo-'));
const browser = await chromium.launch({ executablePath: chrome });
const context = await browser.newContext({ viewport: { width: 1140, height: 820 } });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${url}?theme=${theme}#${id}`);
await page.waitForFunction(() => window.game?.state.level, null, { timeout: 5000 });
for (const b of await page.$$('button:visible:has-text("Got it")')) await b.click({ timeout: 2000 }).catch(() => {});
await page.evaluate(() => {
  const g = window.game;
  g.audio.setMuted(true);
  const sol = g.state.level.solution;
  sol.forEach((take, k) => {
    g.place(take);
    if (k < sol.length - 1) {
      g.run();
      g.finish();
      g.keep();
    }
  });
});
await page.evaluate(() => document.getElementById('board').scrollIntoView({ block: 'center' }));
await page.waitForTimeout(2500);
const box = await (await page.$('#board')).boundingBox();
const cdp = await context.newCDPSession(page);
const frames = [];
cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
  frames.push({ data, t: metadata.timestamp });
  cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
});
await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
await page.evaluate(() => {
  window.game.run();
  window.game.state.rec.encored = true;
});
await page.waitForFunction(() => window.game.state.rec?.success && window.game.state.tick >= window.game.state.rec.successTick, null, { timeout: 30000 });
await page.waitForTimeout(1200);
await cdp.send('Page.stopScreencast');
await context.close();
await browser.close();
if (errors.length) {
  console.log(errors.join('\n'));
  process.exit(1);
}

const list = frames.map((f, i) => {
  writeFileSync(join(dir, `${i}.png`), Buffer.from(f.data, 'base64'));
  const next = frames[i + 1]?.t ?? f.t + 1 / FPS;
  return `file '${i}.png'\nduration ${Math.max(0.001, next - f.t).toFixed(4)}`;
});
writeFileSync(join(dir, 'frames.txt'), `${list.join('\n')}\nfile '${frames.length - 1}.png'\n`);
const even = (v) => Math.floor(v / 2) * 2;
const crop = `crop=${even(box.width)}:${even(box.height)}:${Math.round(box.x)}:${Math.round(box.y)}`;
execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(dir, 'frames.txt'),
  '-vf', `${crop},fps=${FPS},scale=${WIDTH}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`,
  '-loop', '0', out], { stdio: 'inherit' });
const length = frames.at(-1).t - frames[0].t;
console.log(`${out}: ${id} in ${theme}, ${length.toFixed(1)} s from ${frames.length} frames`);
