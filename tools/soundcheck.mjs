// Renders one fixed event script through every theme's sound kit in an OfflineAudioContext in Chromium, with
// Math.random seeded, checks levels and writes a WAV per theme. Usage: node tools/soundcheck.mjs [url] [out dir] (needs `just serve`)
//
// Space must stay sample-identical to the sound before kits existed. The reference is that code itself: the
// audio section of src/main.js and src/mix.js at REFERENCE (the last commit before src/audio.js), read with
// `git show` and rendered through the same script. Move REFERENCE only when Space's sound is meant to change.
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const REFERENCE = 'eb3b10dc7eeedc3c26ad9e42d520b56fb4026055';
const THEMES = ['space', 'steampunk', 'studio', 'chalk', 'test-mono'];
const SPACE_LIKE = new Set(['test-mono']);
const LOUDER_DB = 2;
const QUIETER_DB = 4;
const HF_MAX = 0.02;

const args = process.argv.slice(2);
const base = args[0]?.startsWith('http') ? args.shift() : 'http://127.0.0.1:8123/';
const outDir = args[0] || '/tmp/overdub-sound';
const pwPath = process.env.PLAYWRIGHT_CORE || execSync('ls -d /nix/store/*-playwright-test-*/lib/node_modules/playwright-core | tail -1').toString().trim();
const chrome = process.env.CHROME || execSync('ls -d /nix/store/*-playwright-chromium/chrome-linux64/chrome | tail -1').toString().trim();
const { chromium } = await import(`${pwPath}/index.mjs`);

const git = (path) => execSync(`git show ${REFERENCE}:${path}`, { cwd: new URL('..', import.meta.url), maxBuffer: 1 << 24 }).toString();
const main = git('src/main.js');
const refAudio = main.slice(main.indexOf('// ---------- audio ----------'), main.indexOf("$('mute').onclick"));
const refMix = git('src/mix.js').replace(/^export /m, '');

// [seconds, method, ...args]. The board is 800 wide and notes rise from right to left.
const SCRIPT = [
  [0, 'bedStart'],
  [0, 'mixFor', 3],
  ...[0, 1, 2, 3].flatMap((voice) => [760, 520, 300, 60].map((x, j) => [0.3 + voice * 1.7 + j * 0.35, 'note', x, 650, { voice }])),
  ...[0, 1, 2, 3].map((voice) => [1.7 + voice * 1.7, 'note', 400, 900, { voice, bright: true }]),
  [1.2, 'bedArm', 0],
  [3.6, 'bedArm', 1],
  [6.2, 'bedArm', 2],
  [7.2, 'note', 420, 700, { voice: 0, len: 120 }],
  [7.45, 'note', 300, 900, { voice: 2, len: 60, octave: -1 }],
  [7.7, 'note', 500, 600, { voice: 3, len: 85, bright: true }],
  [8.1, 'keep', 1],
  [8.6, 'note', 500, 800, { voice: 2, swell: true }],
  [9.3, 'note', 250, 700, { voice: 0, swell: true }],
  [10.0, 'valve', 300],
  [10.3, 'note', 600, 900, { voice: 1 }],
  [10.35, 'cut', 600, 1],
  [11.0, 'accent', 400],
  [11.0, 'note', 240, 900, { bright: true, octave: 1 }],
  [11.07, 'note', 400, 900, { bright: true, octave: 1 }],
  ...[0, 4, 7, 12].map((s, i) => [11.8 + i * 0.09, 'note', 800 - (s / 12) * 400, 600, { bright: true }]),
  [11.8, 'accent', 600],
  [12.2, 'bedStop', 2.5],
];
const SECONDS = 15.5;

async function renderAll({ themes, script, seconds, refAudio, refMix }) {
  const SR = 48000;
  const LEVEL = 2;
  const { W } = await import('/src/sim.js');
  const { createAudio } = await import('/src/audio.js');
  const registry = await import('/src/themes/index.js');

  const seeded = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // Chromium sums a node's inputs in an order that changes from run to run, and with three or more the float
  // rounding changes with it. Folding every input into pairs of unity gains makes each sum commutative, so a
  // render repeats bit for bit. Both the reference and the kits go through this, and the game never does.
  const connect = AudioNode.prototype.connect;
  const inputs = new WeakMap();
  AudioNode.prototype.connect = function (dest, output = 0, input = 0) {
    if (!(dest instanceof AudioNode)) return connect.call(this, dest, output);
    let byInput = inputs.get(dest);
    if (!byInput) inputs.set(dest, (byInput = new Map()));
    const direct = byInput.get(input) || [];
    byInput.set(input, direct);
    if (direct.length === 2) {
      const pair = new GainNode(this.context);
      for (const [node, out] of direct) {
        node.disconnect(dest, out, input);
        connect.call(node, pair, out);
      }
      connect.call(pair, dest, 0, input);
      direct.splice(0, 2, [pair, 0]);
    }
    direct.push([this, output]);
    return connect.call(this, dest, output, input);
  };

  async function render(make) {
    const random = Math.random;
    Math.random = seeded(1234);
    const ctx = new OfflineAudioContext(2, Math.round(SR * seconds), SR);
    const due = new Map();
    let running = -1;
    const at = (time, fn) => {
      const frame = Math.max(0, Math.ceil((time * SR) / 128 - 1e-9) * 128);
      if (frame <= running) return due.get(running).push(fn);
      if (!due.has(frame)) {
        due.set(frame, []);
        ctx.suspend(frame / SR).then(() => {
          running = frame;
          const list = due.get(frame);
          for (let i = 0; i < list.length; i++) list[i]();
          ctx.resume();
        });
      }
      due.get(frame).push(fn);
    };
    const engine = make(ctx, (fn, ms) => at(ctx.currentTime + ms / 1000, fn));
    engine.unlock();
    for (const [t, method, ...a] of script) at(t, () => engine[method]?.(...a));
    const buf = await ctx.startRendering();
    Math.random = random;
    return [buf.getChannelData(0), buf.getChannelData(1)];
  }

  function reference(ctx, later) {
    const state = { levelIndex: LEVEL, attract: false };
    const echoSend = new Function(`${refMix}\nreturn echoSend;`)();
    const build = new Function('load', 'save', '$', 'state', 'W', 'takeIndex', 'mutedAt', 'echoSend', 'setTimeout', 'AudioContext', `${refAudio}\nreturn audio;`);
    return build((k, fallback) => fallback, () => {}, () => ({}), state, W, () => 0, () => -1, echoSend, later, function () {
      return ctx;
    });
  }

  const engineFor = (kit) => (ctx, later) =>
    createAudio({ kit: () => kit, level: () => LEVEL, live: () => 0, silent: () => false, later, AudioContext: function () { return ctx; } });

  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) [re[i], re[j], im[i], im[j]] = [re[j], re[i], im[j], im[i]];
    }
    for (let len = 2; len <= n; len <<= 1) {
      const a = (-2 * Math.PI) / len;
      for (let i = 0; i < n; i += len)
        for (let k = 0; k < len / 2; k++) {
          const wr = Math.cos(a * k), wi = Math.sin(a * k);
          const xr = re[i + k + len / 2] * wr - im[i + k + len / 2] * wi;
          const xi = re[i + k + len / 2] * wi + im[i + k + len / 2] * wr;
          re[i + k + len / 2] = re[i + k] - xr;
          im[i + k + len / 2] = im[i + k] - xi;
          re[i + k] += xr;
          im[i + k] += xi;
        }
    }
  }

  function measure([l, r]) {
    let peak = 0, sum = 0, nan = false;
    for (const ch of [l, r])
      for (const s of ch) {
        if (!Number.isFinite(s)) nan = true;
        else {
          peak = Math.max(peak, Math.abs(s));
          sum += s * s;
        }
      }
    const N = 2048;
    let mag = 0, fmag = 0, power = 0, high = 0;
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let off = 0; off + N <= l.length; off += N) {
      for (let i = 0; i < N; i++) {
        re[i] = ((l[off + i] + r[off + i]) / 2) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
        im[i] = 0;
      }
      fft(re, im);
      for (let b = 1; b < N / 2; b++) {
        const p = re[b] * re[b] + im[b] * im[b];
        const f = (b * SR) / N;
        mag += Math.sqrt(p);
        fmag += f * Math.sqrt(p);
        power += p;
        if (f > 8000) high += p;
      }
    }
    return { peak, rmsDb: 10 * Math.log10(sum / (2 * l.length) || 1e-30), centroid: fmag / (mag || 1), hf: high / (power || 1), nan };
  }

  function wav([l, r]) {
    const bytes = new Uint8Array(44 + l.length * 4);
    const v = new DataView(bytes.buffer);
    const str = (o, s) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
    str(0, 'RIFF');
    v.setUint32(4, 36 + l.length * 4, true);
    str(8, 'WAVEfmt ');
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 2, true);
    v.setUint32(24, SR, true);
    v.setUint32(28, SR * 4, true);
    v.setUint16(32, 4, true);
    v.setUint16(34, 16, true);
    str(36, 'data');
    v.setUint32(40, l.length * 4, true);
    for (let i = 0; i < l.length; i++) {
      v.setInt16(44 + i * 4, Math.max(-1, Math.min(1, l[i])) * 32767, true);
      v.setInt16(46 + i * 4, Math.max(-1, Math.min(1, r[i])) * 32767, true);
    }
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }

  const diff = (a, b) => {
    let most = 0, count = 0;
    for (let c = 0; c < 2; c++)
      for (let i = 0; i < a[c].length; i++) {
        const d = Math.abs(a[c][i] - b[c][i]);
        if (d !== 0 || Number.isNaN(d)) count++;
        most = Math.max(most, d || 0);
      }
    return { most, count };
  };

  const ref = await render(reference);
  const out = { reference: { ...measure(ref), wav: wav(ref) }, themes: [] };
  let space = null;
  for (const id of themes) {
    registry.setTheme(id, false);
    const kit = registry.theme.sound;
    const pcm = await render(engineFor(kit));
    const again = await render(engineFor(kit));
    space ||= pcm;
    out.themes.push({ id, ...measure(pcm), wav: wav(pcm), vsReference: diff(pcm, ref), vsSpace: diff(pcm, space), rerender: diff(pcm, again) });
  }
  return out;
}

const browser = await chromium.launch({ executablePath: chrome });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.route(`${base}__soundcheck`, (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><body></body>' }));
await page.goto(`${base}__soundcheck`);
const res = await page.evaluate(renderAll, { themes: THEMES, script: SCRIPT, seconds: SECONDS, refAudio, refMix });
await browser.close();

const problems = [...errors.map((e) => `page error: ${e}`)];
const space = res.themes.find((t) => t.id === 'space');
const fmt = (n, d = 1) => n.toFixed(d).padStart(7);
console.log(`theme        peak   RMS dB  vs Space  centroid Hz  >8k %`);
const row = (id, t) => console.log(`${id.padEnd(10)} ${fmt(t.peak, 3)} ${fmt(t.rmsDb)} ${fmt(t.rmsDb - space.rmsDb)}  ${fmt(t.centroid, 0)}     ${fmt(t.hf * 100, 2)}`);
row('reference', res.reference);
for (const t of res.themes) {
  row(t.id, t);
  const dir = `${outDir}/${t.id}`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/events.wav`, Buffer.from(t.wav, 'base64'));
  if (t.nan) problems.push(`${t.id}: NaN in the render`);
  if (t.peak < 1e-3 || t.rmsDb < -60) problems.push(`${t.id}: silent (peak ${t.peak}, RMS ${t.rmsDb.toFixed(1)} dB)`);
  if (t.peak > 0.98) problems.push(`${t.id}: peak ${t.peak.toFixed(3)} clips`);
  if (t.rmsDb > space.rmsDb + LOUDER_DB) problems.push(`${t.id}: ${(t.rmsDb - space.rmsDb).toFixed(1)} dB louder than Space`);
  if (t.rmsDb < space.rmsDb - QUIETER_DB) problems.push(`${t.id}: ${(space.rmsDb - t.rmsDb).toFixed(1)} dB quieter than Space`);
  if (t.hf > HF_MAX) problems.push(`${t.id}: ${(t.hf * 100).toFixed(1)}% of its energy is above 8 kHz`);
  if (t.rerender.count) problems.push(`${t.id}: two renders differ in ${t.rerender.count} samples, so the render isn't reproducible`);
  const same = t.vsSpace.count === 0;
  if (t.id !== 'space' && same !== SPACE_LIKE.has(t.id)) problems.push(same ? `${t.id}: sounds exactly like Space, so its kit isn't used` : `${t.id}: has no kit of its own but doesn't sound like Space`);
}
mkdirSync(`${outDir}/reference`, { recursive: true });
writeFileSync(`${outDir}/reference/events.wav`, Buffer.from(res.reference.wav, 'base64'));
const d = space.vsReference;
if (d.count) problems.push(`space differs from the reference (${REFERENCE.slice(0, 7)}) in ${d.count} samples, by up to ${d.most}`);
else console.log(`space is sample-identical to the reference sound at ${REFERENCE.slice(0, 7)}`);
console.log(`WAVs in ${outDir}/<theme>/events.wav`);
for (const p of problems) console.log(`FAIL ${p}`);
process.exit(problems.length ? 1 : 0);
