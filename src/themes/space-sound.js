// Space's sound kit, the default every other kit falls back to and is measured against (tools/soundcheck.mjs).
// The shape of a kit, field by field, is documented in src/audio.js.
export default {
  scales: [
    [0, 2, 4, 7, 9],
    [0, 3, 5, 7, 10],
    [0, 2, 5, 7, 9],
    [0, 2, 4, 7, 11],
  ],
  roots: [196, 220, 174.6, 233.1, 207.7, 246.9],
  voices: [
    { partials: [['sine', 1, 1], ['triangle', 2, 0.25]], decay: 0.5, octave: 0, lp: 2200 },
    { partials: [['sine', 1, 1], ['sine', 4, 0.35], ['sine', 9.9, 0.08]], decay: 0.35, octave: -1, lp: 3000 },
    { partials: [['sine', 1, 0.8], ['sine', 2.76, 0.4], ['sine', 5.4, 0.18]], decay: 1.5, octave: 1, lp: 6000 },
    { partials: [['sawtooth', 1, 0.5], ['sine', 1, 0.6]], decay: 0.4, octave: -1, lp: 1100 },
  ],
  pick: { len: 0.015, fx: 3, q: 3, gain: 0.6 },
  bed: {
    gain: 0.022,
    lp: 380,
    open: 320,
    swell: 0.3,
    tones: [[1, 'sine', 1], [1.003, 'triangle', 0.4], [1.5, 'sine', 0.35]],
    arm: ['sine', 0.5, 0.8],
  },
  keep: { gap: 80, velocity: 0.5, gain: 0.6 },
  cut: {
    fade: 0.05,
    blip: { type: 'sine', from: 420, to: 70, drop: 0.18, gain: 0.12, end: 0.22 },
    noise: { len: 0.12, shape: 2, type: 'lowpass', f: 900, gain: 0.1 },
  },
};
