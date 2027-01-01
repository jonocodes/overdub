// One contact sheet of every board mid-run (golden solution, final take at 60%), for reviewing a look across all boards at once.
// Usage: node tools/contact.mjs [url] [out.png] [theme]
import { execSync } from 'node:child_process';

const pwPath = process.env.PLAYWRIGHT_CORE || execSync('ls -d /nix/store/*-playwright-test-*/lib/node_modules/playwright-core | tail -1').toString().trim();
const chrome = process.env.CHROME || execSync('ls -d /nix/store/*-playwright-chromium/chrome-linux64/chrome | tail -1').toString().trim();
const { chromium } = await import(`${pwPath}/index.mjs`);
const url = process.argv[2] || 'http://127.0.0.1:8123/';
const theme = process.argv[4] || '';
const out = process.argv[3] || `/tmp/overdub-contact${theme ? `-${theme}` : ''}.png`;
const COLS = 6;
const TW = 400;
const TH = 300;
const LABEL = 26;

const browser = await chromium.launch({ executablePath: chrome });
const page = await browser.newPage({ viewport: { width: 1140, height: 760 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${url}?level=1${theme ? `&theme=${theme}` : ''}`);
await page.waitForFunction(() => window.game, null, { timeout: 5000 });

const n = await page.evaluate(() => window.game.LEVELS.length);
const frames = [];
for (let i = 0; i < n; i++) {
  await page.evaluate((i) => {
    const g = window.game;
    g.loadLevel(i);
    const sol = g.state.level.solution;
    sol.forEach((take, k) => {
      g.place(take);
      g.run();
      if (k < sol.length - 1) {
        g.finish();
        g.keep();
      }
    });
    g.state.paused = true;
    g.state.tick = Math.floor(g.state.rec.ticks * 0.6);
  }, i);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  frames.push(await page.evaluate(() => ({ name: window.game.state.level.name, src: document.getElementById('board').toDataURL('image/jpeg', 0.9) })));
}

const rows = Math.ceil(n / COLS);
const sheet = await page.evaluate(async ({ frames, COLS, TW, TH, LABEL, rows, theme }) => {
  const c = document.createElement('canvas');
  c.width = COLS * TW;
  c.height = rows * (TH + LABEL);
  const g = c.getContext('2d');
  g.fillStyle = '#111';
  g.fillRect(0, 0, c.width, c.height);
  g.font = '600 15px system-ui';
  for (const [i, f] of frames.entries()) {
    const img = new Image();
    img.src = f.src;
    await img.decode();
    const x = (i % COLS) * TW;
    const y = Math.floor(i / COLS) * (TH + LABEL);
    g.drawImage(img, x, y + LABEL, TW, TH);
    g.fillStyle = '#ddd';
    g.fillText(`${i + 1}. ${f.name}${theme && !i ? `  ·  theme: ${theme}` : ''}`, x + 8, y + 18);
  }
  return c.toDataURL('image/png');
}, { frames, COLS, TW, TH, LABEL, rows, theme });

const { writeFileSync } = await import('node:fs');
writeFileSync(out, Buffer.from(sheet.split(',')[1], 'base64'));
await browser.close();
console.log(errors.length ? errors.join('\n') : `no page errors · ${out}`);
process.exit(errors.length ? 1 : 0);
