// Steampunk's sound kit: struck metal and steam. Takes ring with the inharmonic partials of a bar, a plate, a
// tube bell and a boiler pipe (their higher modes die first), gates and plates let off a puff of steam, the bed
// breathes like a bellows organ and keeping a take clicks a ratchet.
const clank = { len: 0.02, shape: 3, type: 'bandpass', fx: 2.6, q: 5, gain: 0.5 };

export default {
  voices: [
    { partials: [['sine', 1, 1.15, 1], ['sine', 2.756, 0.52, 0.5], ['sine', 5.404, 0.23, 0.3], ['sine', 8.933, 0.08, 0.2]], decay: 0.9, octave: 0, lp: 4200, click: clank },
    { partials: [['triangle', 1, 1.44, 1], ['sine', 1.593, 0.72, 0.6], ['sine', 2.135, 0.48, 0.45], ['sine', 2.653, 0.32, 0.3]], decay: 0.45, octave: -1, lp: 2600, click: { ...clank, fx: 3.4, gain: 0.7 } },
    { partials: [['sine', 1, 1.2, 1], ['sine', 0.5, 0.48, 1.3], ['sine', 1.19, 0.56, 0.7], ['sine', 1.5, 0.32, 0.6], ['sine', 2, 0.4, 0.5], ['sine', 2.74, 0.16, 0.3]], decay: 1.6, octave: 1, lp: 5000 },
    { partials: [['sine', 1, 1.14, 1], ['triangle', 2.01, 0.36, 0.5], ['sine', 3.9, 0.17, 0.3]], decay: 0.55, octave: -1, lp: 1000, click: { ...clank, fx: 5, gain: 0.4 } },
  ],
  pick: { len: 0.02, shape: 2, fx: 3.5, q: 6, gain: 0.7 },
  bed: {
    gain: 0.045,
    lp: 320,
    open: 240,
    swell: 0.3,
    tones: [[0.5, 'sine', 0.6], [1, 'square', 0.22], [2, 'sine', 0.3], [1.5, 'triangle', 0.25]],
    arm: ['square', 0.18, 0.8],
    tremolo: [0.17, 0.3],
  },
  keep: { gap: 80, velocity: 600, gain: 0.5, tick: { len: 0.008, shape: 4, type: 'bandpass', f: 3000, q: 4, gain: 0.6 } },
  cut: {
    fade: 0.05,
    blip: { type: 'triangle', from: 280, to: 50, drop: 0.2, gain: 0.12, end: 0.24 },
    noise: { len: 0.3, shape: 1.5, type: 'bandpass', f: 1800, q: 1.2, gain: 0.12 },
  },
  valve: { len: 0.16, shape: 1.5, type: 'bandpass', f: 2600, q: 1.4, gain: 0.15 },
};
