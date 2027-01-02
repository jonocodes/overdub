// Renders one fixed event script through every theme's sound kit in an OfflineAudioContext in Chromium, with
// Math.random seeded, checks levels and writes a WAV per theme. Usage: node tools/soundcheck.mjs [url] [out dir] (needs `just serve`)
//
// Space must stay sample-identical to the sound before kits existed. The reference is that code itself: the
// audio section of src/main.js and src/mix.js at REFERENCE (from before src/audio.js), read with
// `git show` and rendered through the same script. A deliberate change to Space's sound goes in INTENDED.
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const REFERENCE = 'eb3b10dc7eeedc3c26ad9e42d520b56fb4026055';
const THEMES = ['space', 'steampunk', 'studio', 'chalk', 'test-mono'];
const SPACE_LIKE = new Set(['test-mono']);
const LOUDER_DB = 2;
const HF_MAX = 0.02;
const HF_WINDOW_MAX = 0.2;

const args = process.argv.slice(2);
const base = args[0]?.startsWith('http') ? args.shift() : 'http://127.0.0.1:8123/';
const outDir = args[0] || '/tmp/overdub-sound';
const pwPath = process.env.PLAYWRIGHT_CORE || execSync('ls -d /nix/store/*-playwright-test-*/lib/node_modules/playwright-core | tail -1').toString().trim();
const chrome = process.env.CHROME || execSync('ls -d /nix/store/*-playwright-chromium/chrome-linux64/chrome | tail -1').toString().trim();
const { chromium } = await import(`${pwPath}/index.mjs`);

const git = (path) => execSync(`git show ${REFERENCE}:${path}`, { cwd: new URL('..', import.meta.url), maxBuffer: 1 << 24 }).toString();
const main = git('src/main.js');
/** Changes to Space's sound made on purpose since REFERENCE, applied to the reference before it renders. */
const INTENDED = [
  ['keep notes audible (they played at velocity 0.5, about -79 dB)', 'this.note(W * x, 0.5, { voice: i, gain: 0.6 })', 'this.note(W * x, 600, { voice: i, gain: 0.6 })'],
];
const refAudio = INTENDED.reduce((src, [why, from, to]) => {
  if (!src.includes(from)) throw new Error(`soundcheck: the intended change "${why}" no longer matches the reference`);
  return src.replace(from, to);
}, main.slice(main.indexOf('// ---------- audio ----------'), main.indexOf("$('mute').onclick")));
const refMix = git('src/mix.js').replace(/^export /m, '');

// Each section is measured in its own window against Space's same window (or `vs` another of Space's, where
// Space is silent or near it), with a gap between sections so reverb and echo tails stay mostly out of the
// next one. Events are [seconds into the section, method, ...args]; the board is 800 wide and notes rise from
// right to left. `louder` is the dB allowance over Space; `quieter` (when set) the allowance under it.
const SECTIONS = [
  ...[0, 1, 2, 3].map((voice) => ({
    name: `voice ${voice}`,
    len: 3.2,
    quieter: 6,
    events: [...[760, 520, 300, 60].map((x, j) => [j * 0.35, 'note', x, 650, { voice }]), [1.5, 'note', 400, 900, { voice, bright: true }]],
  })),
  {
    name: 'plucks',
    len: 1.8,
    louder: 3,
    quieter: 6,
    events: [[0, 'note', 420, 700, { voice: 0, len: 120 }], [0.25, 'note', 300, 900, { voice: 2, len: 60, octave: -1 }], [0.5, 'note', 500, 600, { voice: 3, len: 85, bright: true }]],
  },
  {
    name: 'echo hits',
    len: 1.8,
    quieter: 6,
    events: [[0, 'note', 240, 900, { bright: true, octave: 1 }], [0.07, 'note', 400, 900, { bright: true, octave: 1 }], ...[0, 4, 7, 12].map((st, i) => [0.5 + i * 0.09, 'note', 800 - (st / 12) * 400, 600, { bright: true }])],
  },
  ...[0, 1, 2, 3].map((voice) => ({ name: `swell ${voice}`, len: 2, quieter: 6, events: [[0, 'note', 500, 800, { voice, swell: true }]] })),
  { name: 'keep', len: 1.4, vs: 'voice 1', louder: 3, events: [[0, 'keep', 1], [0.7, 'keep', 2, true]] },
  { name: 'valve', len: 0.6, vs: 'voice 1', events: [[0, 'valve', 300]] },
  { name: 'cut', len: 1.2, louder: 3, events: [[0, 'note', 600, 900, { voice: 1 }], [0.05, 'cut', 600, 1]] },
  { name: 'accent', len: 0.6, vs: 'voice 1', events: [[0, 'accent', 400]] },
  { name: 'bed', len: 7.5, quieter: 6, events: [[0, 'bedStart'], [1.2, 'bedArm', 0], [2.4, 'bedArm', 1], [3.6, 'bedArm', 2], [5, 'bedStop', 2.5]] },
];
const GAP = 1.2;
const SCRIPT = [[0, 'mixFor', 3]];
let clock = 0.2;
for (const sec of SECTIONS) {
  sec.start = clock;
  for (const [t, ...e] of sec.events) SCRIPT.push([clock + t, ...e]);
  clock += sec.len + GAP;
}
const SECONDS = clock;

// Space against the reference on every board key: 4 scales and 6 roots repeat every 12 boards.
const LEVELS = [...Array(12).keys()];
const KEY_SCRIPT = [
  [0, 'bedStart'],
  [0, 'mixFor', 3],
  ...[0, 1, 2, 3].flatMap((voice) => [[0.2 + voice * 0.5, 'note', 700 - voice * 150, 700, { voice }], [0.45 + voice * 0.5, 'note', 250, 800, { voice, len: 90 }]]),
  [1.0, 'bedArm', 0],
  [1.6, 'bedArm', 1],
  [2.4, 'bedStop', 0.4],
];
const KEY_SECONDS = 3.2;

async function renderAll({ themes, script, seconds, sections, levels, keyScript, keySeconds, refAudio, refMix }) {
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

  async function render(make, events = script, length = seconds) {
    const random = Math.random;
    Math.random = seeded(1234);
    const ctx = new OfflineAudioContext(2, Math.round(SR * length), SR);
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
    for (const [t, method, ...a] of events) at(t, () => engine[method]?.(...a));
    const buf = await ctx.startRendering();
    Math.random = random;
    return [buf.getChannelData(0), buf.getChannelData(1)];
  }

  const build = new Function('load', 'save', '$', 'state', 'W', 'takeIndex', 'mutedAt', 'echoSend', 'setTimeout', 'AudioContext', `${refAudio}\nreturn { audio, SCALES, ROOTS, VOICES, BED_GAIN };`);
  const echoSend = new Function(`${refMix}\nreturn echoSend;`)();
  const reference = (level) => (ctx, later) =>
    build((k, fallback) => fallback, () => {}, () => ({}), { levelIndex: level, attract: false }, W, () => 0, () => -1, echoSend, later, function () {
      return ctx;
    }).audio;
  const refTables = build((k, fallback) => fallback, () => {}, () => ({}), {}, W, () => 0, () => -1, echoSend, () => {}, function () {});

  const engineFor = (kit, level = LEVEL) => (ctx, later) =>
    createAudio({ kit: () => kit, level: () => level, live: () => 0, silent: () => false, later, AudioContext: function () { return ctx; } });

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

  function spectrum(l, r, from, to, each) {
    const N = 2048;
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let off = from; off + N <= to; off += N / 2) {
      let sum = 0;
      for (let i = 0; i < N; i++) {
        const s = (l[off + i] + r[off + i]) / 2;
        sum += s * s;
        re[i] = s * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
        im[i] = 0;
      }
      fft(re, im);
      let mag = 0, fmag = 0, power = 0, high = 0;
      for (let b = 1; b < N / 2; b++) {
        const p = re[b] * re[b] + im[b] * im[b];
        const f = (b * SR) / N;
        mag += Math.sqrt(p);
        fmag += f * Math.sqrt(p);
        power += p;
        if (f > 8000) high += p;
      }
      each({ db: 10 * Math.log10(sum / N || 1e-30), mag, fmag, power, high });
    }
  }

  function level(l, r, from, to) {
    let peak = 0, sum = 0;
    for (const ch of [l, r])
      for (let i = from; i < to; i++) {
        peak = Math.max(peak, Math.abs(ch[i]));
        sum += ch[i] * ch[i];
      }
    return { peak, rmsDb: 10 * Math.log10(sum / (2 * (to - from)) || 1e-30) };
  }

  function measure([l, r]) {
    const nan = [l, r].some((ch) => ch.some((s) => !Number.isFinite(s)));
    let mag = 0, fmag = 0, power = 0, high = 0;
    spectrum(l, r, 0, l.length, (w) => ((mag += w.mag), (fmag += w.fmag), (power += w.power), (high += w.high)));
    const bySection = sections.map(({ name, start, len }) => {
      const from = Math.round(start * SR), to = Math.round((start + len) * SR);
      let hfWorst = 0;
      spectrum(l, r, from, to, (w) => {
        if (w.db > -40) hfWorst = Math.max(hfWorst, w.high / (w.power || 1));
      });
      return { name, ...level(l, r, from, to), hfWorst };
    });
    return { ...level(l, r, 0, l.length), centroid: fmag / (mag || 1), hf: high / (power || 1), nan, sections: bySection };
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

  registry.setTheme('space', false);
  const spaceKit = registry.theme.sound;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const tables = { scales: same(spaceKit.scales, refTables.SCALES), roots: same(spaceKit.roots, refTables.ROOTS), voices: same(spaceKit.voices, refTables.VOICES), 'bed gain': spaceKit.bed.gain === refTables.BED_GAIN };
  const keys = [];
  for (const k of levels) keys.push({ level: k, ...diff(await render(engineFor(spaceKit, k), keyScript, keySeconds), await render(reference(k), keyScript, keySeconds)) });

  const ref = await render(reference(LEVEL));
  const out = { reference: { ...measure(ref), wav: wav(ref) }, themes: [], tables, keys };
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
const res = await page.evaluate(renderAll, { themes: THEMES, script: SCRIPT, seconds: SECONDS, sections: SECTIONS, levels: LEVELS, keyScript: KEY_SCRIPT, keySeconds: KEY_SECONDS, refAudio, refMix });
await browser.close();

const problems = [...errors.map((e) => `page error: ${e}`)];
const space = res.themes.find((t) => t.id === 'space');
const spaceAt = (name) => space.sections.find((x) => x.name === name);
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
  if (t.hf > HF_MAX) problems.push(`${t.id}: ${(t.hf * 100).toFixed(1)}% of its energy is above 8 kHz`);
  if (t.rerender.count) problems.push(`${t.id}: two renders differ in ${t.rerender.count} samples, so the render isn't reproducible`);
  const same = t.vsSpace.count === 0;
  if (t.id !== 'space' && same !== SPACE_LIKE.has(t.id)) problems.push(same ? `${t.id}: sounds exactly like Space, so its kit isn't used` : `${t.id}: has no kit of its own but doesn't sound like Space`);
}

console.log(`\nRMS dB per section, and in brackets the dB against Space's same section (or the one named in \`vs\`)`);
console.log(`${'section'.padEnd(18)}${res.themes.map((t) => t.id.padStart(16)).join('')}`);
for (const sec of SECTIONS) {
  const base = spaceAt(sec.vs || sec.name);
  const cells = res.themes.map((t) => {
    const m = t.sections.find((x) => x.name === sec.name);
    const delta = m.rmsDb - base.rmsDb;
    const where = `${t.id} ${sec.name}${sec.vs ? ` (against Space's ${sec.vs})` : ''}`;
    if (delta > (sec.louder ?? LOUDER_DB)) problems.push(`${where}: ${delta.toFixed(1)} dB louder than Space`);
    if (sec.quieter != null && -delta > sec.quieter) problems.push(`${where}: ${(-delta).toFixed(1)} dB quieter than Space`);
    if (m.hfWorst > HF_WINDOW_MAX) problems.push(`${t.id} ${sec.name}: a 43 ms window has ${(m.hfWorst * 100).toFixed(0)}% of its energy above 8 kHz`);
    return `${m.rmsDb.toFixed(1)} (${delta >= 0 ? '+' : ''}${delta.toFixed(1)})`.padStart(16);
  });
  console.log(`${sec.name.padEnd(18)}${cells.join('')}`);
}
console.log(`worst 43 ms share above 8 kHz: ${res.themes.map((t) => `${t.id} ${(Math.max(...t.sections.map((x) => x.hfWorst)) * 100).toFixed(1)}%`).join(', ')}`);

mkdirSync(`${outDir}/reference`, { recursive: true });
writeFileSync(`${outDir}/reference/events.wav`, Buffer.from(res.reference.wav, 'base64'));
for (const [table, ok] of Object.entries(res.tables)) if (!ok) problems.push(`space's ${table} differ from the reference (${REFERENCE.slice(0, 7)})`);
const d = space.vsReference;
if (d.count) problems.push(`space differs from the reference (${REFERENCE.slice(0, 7)}) in ${d.count} samples, by up to ${d.most}`);
for (const k of res.keys) if (k.count) problems.push(`space differs from the reference (${REFERENCE.slice(0, 7)}) on board ${k.level + 1}'s key in ${k.count} samples, by up to ${k.most}`);
if (!d.count && res.keys.every((k) => !k.count) && Object.values(res.tables).every(Boolean))
  console.log(`space is sample-identical to the reference sound at ${REFERENCE.slice(0, 7)}, on all ${res.keys.length} board keys`);
console.log(`WAVs in ${outDir}/<theme>/events.wav`);
for (const p of problems) console.log(`FAIL ${p}`);
process.exit(problems.length ? 1 : 0);
