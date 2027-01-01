// Renders src/icons/icon.svg to the PNG sizes the page and manifest ask for, and the 1200x630 link-preview card (docs/og.jpg) from a live board.
// Usage: node tools/icons.mjs [url]
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const pwPath = process.env.PLAYWRIGHT_CORE || execSync('ls -d /nix/store/*-playwright-test-*/lib/node_modules/playwright-core | tail -1').toString().trim();
const chrome = process.env.CHROME || execSync('ls -d /nix/store/*-playwright-chromium/chrome-linux64/chrome | tail -1').toString().trim();
const { chromium } = await import(`${pwPath}/index.mjs`);
const url = process.argv[2] || 'http://127.0.0.1:8123/';
const svg = readFileSync('src/icons/icon.svg', 'utf8');
const svgUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;

const browser = await chromium.launch({ executablePath: chrome });
const page = await browser.newPage();

async function png(size, path, { maskable = false } = {}) {
  await page.setViewportSize({ width: size, height: size });
  const inner = maskable ? Math.round(size * 0.8) : size;
  await page.setContent(`<body style="margin:0;display:grid;place-items:center;width:${size}px;height:${size}px;background:${maskable ? '#0b1230' : 'transparent'}">
    <img src="${svgUrl}" width="${inner}" height="${inner}"></body>`);
  await page.screenshot({ path, omitBackground: !maskable });
}

await png(512, 'src/icons/icon-512.png');
await png(192, 'src/icons/icon-192.png');
await png(180, 'src/icons/apple-touch-icon.png', { maskable: true });
await png(512, 'src/icons/maskable-512.png', { maskable: true });

await page.setViewportSize({ width: 1140, height: 760 });
await page.goto(`${url}?theme=space#quartet`);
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
const board = `data:image/png;base64,${(await (await page.$('#board')).screenshot()).toString('base64')}`;

await page.setViewportSize({ width: 1200, height: 630 });
await page.setContent(`<body style="margin:0;width:1200px;height:630px;overflow:hidden;font-family:system-ui,sans-serif;color:#e8ebff;
  background:radial-gradient(circle at 30% 40%,#1b2a5e,#070b1c 70%);display:flex;align-items:center;gap:44px;padding:0 48px;box-sizing:border-box">
  <div style="flex:0 0 380px">
    <img src="${svgUrl}" width="120" height="120">
    <div style="font-weight:800;font-size:64px;letter-spacing:.14em;margin:18px 0 10px">OVERDUB</div>
    <div style="font-size:27px;line-height:1.35;color:#b8c2f0">Build a marble machine in takes, like a loop pedal. Every take you keep replays as a ghost.</div>
    <div style="font-size:20px;margin-top:22px;color:#7dff9a">Play free in the browser</div>
  </div>
  <img src="${board}" style="width:660px;border-radius:14px;box-shadow:0 20px 60px #000a,0 0 0 2px #6a8fe455">
</body>`);
await page.screenshot({ path: 'docs/og.jpg', type: 'jpeg', quality: 86 });
await browser.close();
console.log('src/icons/*.png and docs/og.jpg written');
