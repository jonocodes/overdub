// Chalkboard's sound kit: a classroom. Takes are a xylophone, a wood block, a kalimba and a log drum, each struck
// with a short woody click, over a soft felt bed; a tiny chalk squeak marks only the star and the goal.
const knock = { len: 0.01, shape: 3, type: 'bandpass', fx: 4, q: 2.5, gain: 0.45 };

export default {
  voices: [
    { partials: [['sine', 1, 1.3, 1], ['sine', 3.932, 0.33, 0.25], ['sine', 9.538, 0.05, 0.1]], decay: 0.5, octave: 0, lp: 4000, click: knock },
    { partials: [['triangle', 1, 1.35, 1], ['sine', 2.53, 0.45, 0.4]], decay: 0.22, octave: 0, lp: 2600, click: { ...knock, fx: 3, gain: 0.7 } },
    { partials: [['sine', 1, 1.35, 1], ['sine', 5.9, 0.15, 0.15], ['triangle', 2, 0.12, 0.4]], decay: 1.0, octave: 1, lp: 3500, click: { ...knock, gain: 0.25 } },
    { partials: [['sine', 1, 0.99, 1], ['sine', 4, 0.15, 0.3], ['triangle', 1, 0.2, 0.6]], decay: 0.6, octave: -1, lp: 1200, click: { ...knock, fx: 6, gain: 0.35 } },
  ],
  pick: { len: 0.012, shape: 2, fx: 2.5, q: 2, gain: 0.5 },
  bed: {
    gain: 0.0275,
    lp: 300,
    open: 220,
    swell: 0.3,
    tones: [[1, 'sine', 1], [2, 'sine', 0.15], [1.5, 'sine', 0.3]],
    arm: ['triangle', 0.45, 1],
  },
  keep: { gap: 80, velocity: 600, gain: 0.6 },
  cut: {
    fade: 0.08,
    blip: { type: 'sine', from: 300, to: 60, drop: 0.15, gain: 0.12, end: 0.2 },
    noise: { len: 0.15, shape: 2, type: 'lowpass', f: 600, gain: 0.08 },
  },
  accent: { len: 0.12, shape: 0.6, type: 'bandpass', f: 3300, q: 24, gain: 0.5, wobble: [11, 240] },
};
