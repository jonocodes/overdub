// Runs every board's golden and star solutions in Node, Chromium and Firefox (and, on boards with reverse or
// varispeed takes, the golden solution with every ghost at half and at double time), and compares recording hashes.
// Usage: node tools/determinism.mjs [url] (needs `just serve`)
import { execSync } from 'node:child_process';
import { LEVELS } from '../src/levels.js';
import { runAll, hashRecording } from '../src/sim.js';

const url = process.argv[2] || 'http://127.0.0.1:8123/';
const pwPath = process.env.PLAYWRIGHT_CORE || execSync('ls -d /nix/store/*-playwright-test-*/lib/node_modules/playwright-core | tail -1').toString().trim();
const pw = await import(`${pwPath}/index.mjs`);

function hashes(LEVELS, runAll, hashRecording) {
  const out = {};
  for (const l of LEVELS) {
    for (const key of ['solution', 'starSolution']) if (l[key]) out[`${l.id}/${key}`] = runAll(l, l[key]).map(hashRecording).join(',');
    if (!l.speed && !l.reverse?.length) continue;
    for (const s of [0.5, 2]) out[`${l.id}/solution@${s}x`] = runAll({ ...l, speed: Object.fromEntries(l.solution.slice(1).map((_, k) => [k, s])) }, l.solution).map(hashRecording).join(',');
  }
  return out;
}

const node = hashes(LEVELS, runAll, hashRecording);
const browsers = {
  chromium: () => pw.chromium.launch({ executablePath: execSync('ls -d /nix/store/*-playwright-chromium/chrome-linux64/chrome | tail -1').toString().trim() }),
  firefox: async () => {
    for (const exe of execSync('ls -d /nix/store/*-playwright-firefox/firefox/firefox').toString().trim().split('\n')) {
      try {
        return await pw.firefox.launch({ executablePath: exe, timeout: 15000 });
      } catch {}
    }
    throw new Error('no Firefox build works with this playwright-core');
  },
};
let bad = 0;
for (const [name, launch] of Object.entries(browsers)) {
  let browser;
  try {
    browser = await launch();
  } catch (e) {
    console.log(`${name}: skipped (${e.message.split('\n')[0]})`);
    continue;
  }
  const page = await browser.newPage();
  await page.goto(url);
  const got = await page.evaluate(async (src) => {
    const { LEVELS } = await import('./src/levels.js');
    const { runAll, hashRecording } = await import('./src/sim.js');
    return new Function('LEVELS', 'runAll', 'hashRecording', `return (${src})(LEVELS, runAll, hashRecording)`)(LEVELS, runAll, hashRecording);
  }, hashes.toString());
  const diff = Object.keys(node).filter((k) => got[k] !== node[k]);
  bad += diff.length;
  console.log(`${name}: ${diff.length ? `${diff.length} differ: ${diff.join(' ')}` : `all ${Object.keys(node).length} recordings match Node`}`);
  await browser.close();
}
process.exit(bad ? 1 : 0);
