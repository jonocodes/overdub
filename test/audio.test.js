import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAudio, noteFreq, bedArmFreq } from '../src/audio.js';
import space from '../src/themes/space-sound.js';
import steampunk from '../src/themes/steampunk-sound.js';
import studio from '../src/themes/studio-sound.js';
import chalk from '../src/themes/chalk-sound.js';

const KITS = { space, steampunk: { ...space, ...steampunk }, studio: { ...space, ...studio }, chalk: { ...space, ...chalk } };
const TYPES = new Set(['sine', 'square', 'sawtooth', 'triangle', 'pulse']);
const FILTERS = new Set(['lowpass', 'highpass', 'bandpass']);
const inScale = (kit, level, f) => {
  const root = kit.roots[level % kit.roots.length];
  const semis = Math.round(12 * Math.log2(f / root));
  return Math.abs(12 * Math.log2(f / root) - semis) < 1e-9 && kit.scales[level % kit.scales.length].includes(((semis % 12) + 12) % 12);
};

test('every note and bed tone is in the board key, in every kit', () => {
  for (const [id, kit] of Object.entries(KITS))
    for (let level = 0; level < 8; level++) {
      for (let x = 0; x < 800; x += 37) for (const octave of [-1, 0, 1]) assert.ok(inScale(kit, level, noteFreq(kit, level, x, { octave })), `${id} level ${level} x ${x}`);
      for (const len of [20, 60, 150, 400]) assert.ok(inScale(kit, level, noteFreq(kit, level, 0, { len })), `${id} pluck ${len}`);
      const k = level % kit.roots.length;
      for (let i = 0; i < 4; i++) assert.ok(inScale(kit, level, bedArmFreq(kit.roots[k] / 2, kit.scales[level % kit.scales.length], i) * 2), `${id} bed ${i}`);
    }
});

test('a shorter ringing length plucks higher, and further left plays higher', () => {
  for (let len = 20; len < 400; len += 10) assert.ok(noteFreq(space, 0, 0, { len }) >= noteFreq(space, 0, 0, { len: len + 10 }), `len ${len}`);
  for (let x = 0; x < 790; x += 10) assert.ok(noteFreq(space, 0, x) >= noteFreq(space, 0, x + 10), `x ${x}`);
});

test('every kit has an instrument per take, the bed, the keep and the cut, with sane numbers', () => {
  const burst = (b, where) => {
    assert.ok(b.len > 0 && b.len <= 0.5 && b.gain > 0 && b.gain <= 1 && FILTERS.has(b.type ?? 'bandpass'), where);
    assert.ok((b.f > 0 && b.f <= 8000) || b.fx > 0, `${where}: tuned neither to a frequency up to 8 kHz nor to the note`);
  };
  for (const [id, kit] of Object.entries(KITS)) {
    assert.equal(kit.voices.length, 4, id);
    kit.voices.forEach((v, i) => {
      assert.ok(v.partials.length && v.decay > 0 && v.decay <= 2 && v.lp > 0 && v.lp <= 6000 && Number.isInteger(v.octave), `${id} voice ${i}`);
      for (const [type, ratio, amp, own] of v.partials) assert.ok(TYPES.has(type) && ratio > 0 && amp > 0 && amp <= 2 && (own == null || (own > 0 && own <= 1.5)), `${id} voice ${i} ${type}`);
      if (v.click) burst(v.click, `${id} voice ${i} click`);
    });
    burst(kit.pick, `${id} pick`);
    burst(kit.cut.noise, `${id} cut noise`);
    for (const key of ['valve', 'accent']) if (kit[key]) burst(kit[key], `${id} ${key}`);
    if (kit.keep.tick) burst(kit.keep.tick, `${id} keep tick`);
    assert.ok(kit.bed.gain > 0 && kit.bed.gain < 0.05 && kit.bed.tones.length && kit.bed.arm.length === 3, `${id} bed`);
    assert.ok(kit.cut.blip.end > kit.cut.blip.drop * 0.5 && kit.cut.fade < 0.6, `${id} cut`);
  }
});

test('each theme plays its own instruments, over the same per-board keys', () => {
  const sig = (kit) => JSON.stringify(kit.voices);
  const sigs = Object.values(KITS).map(sig);
  assert.equal(new Set(sigs).size, sigs.length);
  for (const kit of Object.values(KITS)) assert.ok(kit.scales === space.scales && kit.roots === space.roots);
});

/** Just enough of a Web Audio context to see which oscillators and bursts the engine makes. */
function fakeContext(log) {
  const param = () => {
    const p = { value: 0, calls: [] };
    for (const m of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'cancelScheduledValues']) p[m] = (...a) => p.calls.push([m, ...a]);
    return p;
  };
  const node = (kind) => {
    const n = { kind, connect: (d) => (n.to = d), start() {}, stop() {}, setPeriodicWave: () => (n.type = 'pulse'), gain: param(), frequency: param(), Q: param(), pan: param(), delayTime: param(), threshold: param(), ratio: param() };
    return n;
  };
  return {
    currentTime: 0,
    sampleRate: 8000,
    destination: node('destination'),
    createBuffer: (ch, n) => ({ getChannelData: () => new Float32Array(n) }),
    createPeriodicWave: () => ({}),
    createOscillator: () => {
      const o = node('osc');
      log.push(o);
      return o;
    },
    createBufferSource: () => {
      const s = node('noise');
      log.push(s);
      return s;
    },
    ...Object.fromEntries(['Gain', 'Convolver', 'DynamicsCompressor', 'BiquadFilter', 'StereoPanner', 'Delay'].map((k) => [`create${k}`, () => node(k)])),
  };
}

test('the engine reads the kit on every note, and stays silent while told to', () => {
  const log = [];
  let kit = KITS.space;
  let quiet = false;
  const audio = createAudio({ kit: () => kit, level: () => 0, live: () => 0, silent: () => quiet, later: (fn) => fn(), AudioContext: function () { return fakeContext(log); } });
  audio.unlock();
  audio.mixFor(3);
  const played = (fn) => {
    log.length = 0;
    fn();
    return log.map((n) => n.type ?? n.kind).sort().join();
  };
  assert.equal(played(() => audio.note(400, 800, { voice: 0 })), 'sine,triangle');
  kit = KITS.studio;
  assert.equal(played(() => audio.note(400, 800, { voice: 1 })), 'pulse,sine');
  assert.equal(played(() => audio.valve(300)), '', 'Studio has no valve');
  kit = KITS.steampunk;
  assert.equal(played(() => audio.valve(300)), 'noise');
  assert.equal(played(() => audio.keep(0)), [...Array(6).fill('noise'), ...Array(12).fill('sine')].join(), 'three struck bars, each with a clank and a ratchet tick');
  kit = KITS.chalk;
  assert.equal(played(() => audio.accent(300)), 'noise,osc', 'the squeak wobbles');
  quiet = true;
  assert.equal(played(() => [audio.note(400, 800), audio.cut(400, 0), audio.valve(1), audio.accent(1), audio.bedStart()]), '');
  assert.equal(audio.bed, null);
});

test("a reverse swell plays each partial's own decay backwards, so metal swells in to the strike it ends on", () => {
  const log = [];
  const audio = createAudio({ kit: () => KITS.steampunk, level: () => 0, live: () => 0, silent: () => false, AudioContext: function () { return fakeContext(log); } });
  audio.unlock();
  const voice = KITS.steampunk.voices[2];
  const gains = (swell) => {
    log.length = 0;
    audio.note(400, 800, { voice: 2, swell });
    return log.filter((n) => n.kind === 'osc').map((o) => o.to.gain.calls);
  };
  const struck = gains(false);
  gains(true).forEach((calls, i) => {
    const [, , amp, own] = voice.partials[i];
    const decay = voice.decay;
    assert.deepEqual(struck[i], [['setValueAtTime', amp, 0], ['exponentialRampToValueAtTime', amp * 0.001, decay * own]], `partial ${i} struck`);
    assert.deepEqual(calls, [['setValueAtTime', amp * 0.001, 0], ['setValueAtTime', amp * 0.001, decay * Math.max(0, 1 - own)], ['exponentialRampToValueAtTime', amp, decay]], `partial ${i} swelled`);
  });
});

test('tape varispeed: a ghost at double time plays an octave up and rings half as long, at half time an octave down and twice as long, in every kit', () => {
  for (const [id, kit] of Object.entries(KITS)) {
    const log = [];
    const audio = createAudio({ kit: () => kit, level: () => 0, live: () => 0, silent: () => false, AudioContext: function () { return fakeContext(log); } });
    audio.unlock();
    const play = (speed, opts = {}) => {
      log.length = 0;
      audio.note(400, 800, { voice: 1, speed, ...opts });
      return log.filter((n) => n.kind === 'osc' && n.to?.to?.kind === 'BiquadFilter').map((o) => [o.frequency.value, Math.max(0, ...o.to.gain.calls.map((c) => c[2])), o.to.to.frequency.value]);
    };
    for (const opts of [{}, { len: 60 }, { bright: true }]) {
      const plain = play(1, opts);
      assert.ok(plain.length, id);
      for (const s of [2, 0.5]) {
        const shifted = play(s, opts);
        assert.equal(shifted.length, plain.length);
        shifted.forEach(([f, ring, lp], i) => {
          assert.ok(Math.abs(f - plain[i][0] * s) < 1e-9, `${id} ${JSON.stringify(opts)} ${s}x partial ${i}: ${f} vs ${plain[i][0]}`);
          assert.ok(Math.abs(lp - plain[i][2] * s) < 1e-9, `${id} ${s}x filter`);
          assert.ok(Math.abs(ring - plain[i][1] / s) < 1e-9, `${id} ${s}x ring ${ring} vs ${plain[i][1]}`);
        });
      }
    }
  }
});
