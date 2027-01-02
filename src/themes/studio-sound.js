// Studio's sound kit: a synth and tape studio. Takes are square, pulse and saw blips whose resonant filters snap
// shut, the bed is a detuned saw pad with a little tape hiss under it, and a mute cut winds the tape to a stop.
export default {
  voices: [
    { partials: [['square', 1, 0.92]], decay: 0.4, octave: 0, lp: 1500, q: 5, sweep: [4, 0.07] },
    { partials: [['pulse', 1, 1.4], ['sine', 1, 0.6]], decay: 0.3, octave: -1, lp: 2000, q: 4, sweep: [3, 0.05] },
    { partials: [['sawtooth', 1, 0.7], ['sawtooth', 1.006, 0.7]], decay: 1.1, octave: 1, lp: 2600, q: 6, sweep: [2.5, 0.25] },
    { partials: [['square', 1, 0.5], ['sine', 0.5, 0.79]], decay: 0.42, octave: -1, lp: 650, q: 9, sweep: [5, 0.06] },
  ],
  bed: {
    gain: 0.04,
    lp: 320,
    open: 280,
    swell: 0.3,
    q: 3,
    tones: [[1, 'sawtooth', 0.35], [1.006, 'sawtooth', 0.35], [1.5, 'triangle', 0.3]],
    arm: ['sawtooth', 0.22, 0.8],
    hiss: { hp: 1500, lp: 4000, gain: 0.1 },
  },
  keep: { gap: 80, velocity: 600, gain: 0.6 },
  cut: {
    fade: 0.35,
    blip: { type: 'sawtooth', from: 330, to: 28, drop: 0.45, gain: 0.09, end: 0.5, lp: [2400, 180] },
    noise: { len: 0.08, shape: 2, type: 'lowpass', f: 700, gain: 0.08 },
  },
};
