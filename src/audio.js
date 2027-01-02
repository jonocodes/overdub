// The sound engine: notes, the ambient bed, a tape-echo bus per take and mute cuts, all voiced by the active
// theme's sound kit. Render only: it hears about the game through the few functions main.js hands it.
//
// A kit (`theme.sound`, merged over Space's, so a kit lists only what it changes):
//   scales, roots  per-board scale (semitones) and root (Hz), picked by board index
//   voices         one instrument per take: { partials: [[type, ratio, amp, decay?]], decay, octave, lp, q?, sweep?, click? }
//                  type is an OscillatorType or 'pulse' (25% duty); a partial's own decay (a fraction of the note's)
//                  makes metal ring inharmonically (a reverse swell plays it backwards, so high modes swell in last); sweep [mult, seconds] starts the lowpass mult× higher and
//                  closes it; click is a noise burst on every struck note
//   pick           the noise burst when a marble plucks a part
//   bed            { gain, lp, open (Hz per armed ghost), swell, q?, tones: [[ratio, type, amp]], arm: [type, amp, attack], hiss?, tremolo? }
//   keep           { gap (ms), velocity, gain, tick? } for the three notes that print a kept take
//   cut            { fade, blip: { type, from, to, drop, gain, end, lp? }, noise } when a ghost is muted
//   valve, accent  optional bursts on a gate or plate moving, and on the rare accents (the star, the goal)
// A burst is { len, shape (decay power), type (filter), f (Hz) or fx (× the note), q?, gain, wobble?: [rate, Hz] }.
import { W } from './sim.js';
import { echoSend } from './mix.js';

const clampPan = (x) => Math.max(-0.8, Math.min(0.8, (x / W) * 1.6 - 0.8));

/** The pitch of a note: pitched by x across the board, or by `len` (a struck part's ringing length, shorter higher). */
export function noteFreq(kit, level, x, { len = 0, octave = 0, bright = false } = {}) {
  const k = Math.max(0, level);
  const scale = kit.scales[k % kit.scales.length];
  const root = kit.roots[k % kit.roots.length];
  const step = len ? Math.max(0, Math.min(9, 2 + Math.round(5 * Math.log2(150 / len)))) : Math.floor((1 - x / W) * 10);
  const semis = scale[step % 5] + 12 * (Math.floor(step / 5) + octave);
  return root * Math.pow(2, semis / 12) * (bright ? 2 : 1);
}

/** The tone each armed ghost adds to the bed, in the board's key. */
export const bedArmFreq = (root, scale, i) => root * Math.pow(2, (scale[(2 + 2 * i) % 5] + 12) / 12);

/**
 * `kit()` is the active kit, read on every note so a theme switch is heard at once; `level()` the board index;
 * `live()` the take being played; `silent()` true while muted or behind the picker; `later(fn, ms)` a timer.
 */
export function createAudio({ kit, level, live, silent, later = (fn, ms) => setTimeout(fn, ms), AudioContext = globalThis.AudioContext }) {
  return {
    ctx: null,
    out: null,
    bed: null,
    kit,
    unlock() {
      if (this.ctx) return;
      this.ctx = new AudioContext();
      const c = this.ctx;
      this.out = c.createGain();
      this.out.gain.value = 0.8;
      const verb = c.createConvolver();
      const len = c.sampleRate * 1.6;
      const ir = c.createBuffer(2, len, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
      }
      verb.buffer = ir;
      const wet = c.createGain();
      wet.gain.value = 0.22;
      const limiter = c.createDynamicsCompressor();
      limiter.threshold.value = -10;
      limiter.ratio.value = 8;
      limiter.connect(c.destination);
      this.out.connect(limiter);
      this.out.connect(verb).connect(wet).connect(limiter);
    },
    /** Decaying white noise, `len` seconds; kept for reuse unless `fresh`. */
    noise(len, shape, fresh = false) {
      const key = `${len}:${shape}`;
      this.buffers ||= new Map();
      if (!fresh && this.buffers.has(key)) return this.buffers.get(key);
      const c = this.ctx;
      const n = Math.floor(c.sampleRate * len);
      const buf = c.createBuffer(1, n, c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, shape);
      if (!fresh) this.buffers.set(key, buf);
      return buf;
    },
    /** A filtered noise burst into `dest`; `f` is the note it belongs to, for bursts tuned relative to it. */
    burst(b, f, dest, now, fresh = false) {
      const c = this.ctx;
      const buf = this.noise(b.len, b.shape ?? 1, fresh);
      const src = c.createBufferSource();
      src.buffer = buf;
      const filter = c.createBiquadFilter();
      filter.type = b.type ?? 'bandpass';
      filter.frequency.value = b.f ?? Math.min(9000, f * b.fx);
      if (b.q != null) filter.Q.value = b.q;
      const g = c.createGain();
      g.gain.value = b.gain;
      src.connect(filter).connect(g).connect(dest);
      src.start(now);
      if (b.wobble) {
        const lfo = c.createOscillator();
        const depth = c.createGain();
        lfo.frequency.value = b.wobble[0];
        depth.gain.value = b.wobble[1];
        lfo.connect(depth).connect(filter.frequency);
        lfo.start(now);
        lfo.stop(now + b.len);
      }
    },
    panned(x) {
      const pan = this.ctx.createStereoPanner();
      pan.pan.value = clampPan(x);
      pan.connect(this.out);
      return pan;
    },
    /** A low drone in the board's key under a run; each ghost that arms adds a tone and opens it up. */
    bedStart() {
      if (!this.ctx || silent() || this.bed) return;
      const c = this.ctx;
      const now = c.currentTime;
      const kt = kit();
      const spec = kt.bed;
      const k = Math.max(0, level());
      const root = kt.roots[k % kt.roots.length] / 2;
      const gain = c.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(spec.gain, now + 1.2);
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = spec.lp;
      if (spec.q != null) lp.Q.value = spec.q;
      this.bed = { gain, lp, oscs: [], root, scale: kt.scales[k % kt.scales.length], armed: new Set(), spec };
      if (spec.tremolo) {
        const trem = c.createGain();
        const lfo = c.createOscillator();
        const depth = c.createGain();
        lfo.frequency.value = spec.tremolo[0];
        depth.gain.value = spec.tremolo[1];
        trem.gain.value = 1 - spec.tremolo[1];
        lfo.connect(depth).connect(trem.gain);
        lfo.start(now);
        this.bed.oscs.push(lfo);
        lp.connect(trem).connect(gain).connect(this.out);
      } else lp.connect(gain).connect(this.out);
      for (const [ratio, type, amp] of spec.tones) this.bedTone(root * ratio, type, amp);
      if (spec.hiss) {
        const src = c.createBufferSource();
        src.buffer = this.noise(2, 0);
        src.loop = true;
        const hp = c.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = spec.hiss.hp;
        const lo = c.createBiquadFilter();
        lo.type = 'lowpass';
        lo.frequency.value = spec.hiss.lp;
        const g = c.createGain();
        g.gain.value = spec.hiss.gain;
        src.connect(hp).connect(lo).connect(g).connect(gain);
        src.start(now);
        this.bed.oscs.push(src);
      }
    },
    bedTone(f, type, amp, attack = 0) {
      const c = this.ctx;
      const now = c.currentTime;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = type;
      o.frequency.value = f;
      if (attack) {
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(amp, now + attack);
      } else g.gain.value = amp;
      o.connect(g).connect(this.bed.lp);
      o.start(now);
      this.bed.oscs.push(o);
    },
    bedArm(i) {
      const b = this.bed;
      if (!b || b.armed.has(i)) return;
      const now = this.ctx.currentTime;
      b.armed.add(i);
      const [type, amp, attack] = b.spec.arm;
      this.bedTone(bedArmFreq(b.root, b.scale, i), type, amp, attack);
      b.lp.frequency.setTargetAtTime(b.spec.lp + b.spec.open * b.armed.size, now, 0.4);
      b.gain.gain.setTargetAtTime(b.spec.gain * (1 + b.spec.swell * b.armed.size), now, 0.5);
    },
    bedStop(fade = 0.8) {
      const b = this.bed;
      if (!b) return;
      this.bed = null;
      const now = this.ctx.currentTime;
      b.gain.gain.cancelScheduledValues(now);
      b.gain.gain.setTargetAtTime(0.0001, now, fade / 4);
      for (const o of b.oscs) o.stop(now + fade + 0.2);
    },
    /** Keeping a take: three quick rising notes in that take's voice (falling for `down`, undoing one). */
    keep(i, down = false) {
      const { gap, velocity, gain, tick } = kit().keep;
      const xs = down ? [0.3, 0.55, 0.75] : [0.75, 0.55, 0.3];
      xs.forEach((x, k) =>
        later(() => {
          this.note(W * x, velocity, { voice: i, gain });
          if (tick && this.ctx && !silent()) this.burst(tick, 0, this.panned(W * x), this.ctx.currentTime);
        }, gap * k),
      );
    },
    /**
     * A note in the take's voice, pitched by x; a struck part (`len`, its ringing length in px) plucks it like a string instead, shorter ringing higher.
     * `speed` is tape varispeed for a ghost replaying at double (2) or half (0.5) time: the pitch and tone move an octave and the ring shortens or stretches with it.
     */
    note(x, velocity, { bright = false, gain = 1, octave = 0, voice = live(), len = 0, swell = false, speed = 1 } = {}) {
      if (!this.ctx || silent()) return;
      const c = this.ctx;
      const kt = kit();
      const vc = kt.voices[voice % kt.voices.length];
      const f = noteFreq(kt, level(), x, { len, octave: octave + vc.octave, bright }) * speed;
      const now = c.currentTime;
      const v = Math.min(0.2, velocity / 2500) * gain;
      const env = c.createGain();
      const decay = ((bright ? Math.max(1.1, vc.decay) : vc.decay) * (len ? Math.max(0.8, Math.min(1.3, Math.sqrt(len / 90))) : 1)) / speed;
      env.gain.setValueAtTime(0.0001, now);
      if (swell) {
        env.gain.exponentialRampToValueAtTime(v + 0.0001, now + decay);
        env.gain.linearRampToValueAtTime(0.0001, now + decay + 0.03);
      } else {
        env.gain.exponentialRampToValueAtTime(v + 0.0001, now + (len ? 0.003 : 0.006));
        env.gain.exponentialRampToValueAtTime(0.0001, now + decay);
      }
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      const cutoff = (bright ? vc.lp * 1.9 : vc.lp) * speed;
      lp.frequency.value = cutoff;
      if (vc.q != null) lp.Q.value = vc.q;
      if (len) {
        lp.frequency.setValueAtTime(Math.min(14000, cutoff * 3.5), now);
        lp.frequency.setTargetAtTime(cutoff, now + 0.004, 0.06);
      } else if (vc.sweep && !swell) {
        lp.frequency.setValueAtTime(Math.min(9000, cutoff * vc.sweep[0]), now);
        lp.frequency.setTargetAtTime(cutoff, now + 0.004, vc.sweep[1]);
      }
      const pan = c.createStereoPanner();
      pan.pan.value = clampPan(x);
      for (const [type, mult, amp, own] of vc.partials) {
        const o = c.createOscillator();
        const g = c.createGain();
        if (type === 'pulse') o.setPeriodicWave(this.pulse());
        else o.type = type;
        o.frequency.value = f * mult;
        if (len) {
          o.frequency.setValueAtTime(f * mult * 1.02, now);
          o.frequency.exponentialRampToValueAtTime(f * mult, now + 0.045);
        }
        if (!own) g.gain.value = amp;
        else if (swell) {
          g.gain.setValueAtTime(amp * 0.001, now);
          g.gain.setValueAtTime(amp * 0.001, now + decay * Math.max(0, 1 - own));
          g.gain.exponentialRampToValueAtTime(amp, now + decay);
        } else {
          g.gain.setValueAtTime(amp, now);
          g.gain.exponentialRampToValueAtTime(amp * 0.001, now + decay * own);
        }
        o.connect(g).connect(lp);
        o.start(now);
        o.stop(now + decay + 0.1);
      }
      if (len && !swell) this.burst(kt.pick, f, lp, now);
      if (vc.click && !swell) this.burst(vc.click, f, lp, now);
      lp.connect(env).connect(pan).connect(this.bus(voice));
    },
    pulse() {
      if (!this.pulseWave) {
        const n = 32;
        const real = new Float32Array(n);
        const imag = new Float32Array(n);
        for (let h = 1; h < n; h++) real[h] = (2 / (h * Math.PI)) * Math.sin(h * Math.PI * 0.25);
        this.pulseWave = this.ctx.createPeriodicWave(real, imag);
      }
      return this.pulseWave;
    },
    /** One gain per voice between its notes and the mix, so a muted ghost's voice can be cut. */
    bus(voice) {
      this.buses ||= [];
      if (!this.buses[voice]) {
        const c = this.ctx;
        const bus = c.createGain();
        bus.connect(this.out);
        const send = c.createGain();
        send.gain.value = 0;
        const delay = c.createDelay(1);
        const lp = c.createBiquadFilter();
        lp.type = 'lowpass';
        const fb = c.createGain();
        fb.gain.value = 0;
        bus.connect(send).connect(delay).connect(lp).connect(this.out);
        lp.connect(fb).connect(delay);
        const wow = c.createOscillator();
        const depth = c.createGain();
        wow.frequency.value = 0.3;
        depth.gain.value = 0.0015;
        wow.connect(depth).connect(delay.delayTime);
        wow.start();
        bus.echo = { send, delay, lp, fb };
        this.buses[voice] = bus;
      }
      return this.buses[voice];
    },
    /** Sets each take's tape-echo send for a run: older ghosts sit further back, the live take is dry. */
    mixFor(live) {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      for (let v = 0; v <= live; v++) {
        const { send, delay, lp, fb } = this.bus(v).echo;
        const e = echoSend(live - v);
        send.gain.setTargetAtTime(e.wet, now, 0.05);
        delay.delayTime.setTargetAtTime(e.time, now, 0.05);
        lp.frequency.setTargetAtTime(e.lp, now, 0.05);
        fb.gain.setTargetAtTime(e.feedback, now, 0.05);
      }
    },
    /** Cuts a voice mid-note with a thump and a falling blip, then lets it back in for later runs. */
    cut(x, voice) {
      if (!this.ctx || silent()) return;
      const { fade, blip, noise } = kit().cut;
      const c = this.ctx;
      const now = c.currentTime;
      const g = this.bus(voice).gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(0, now + fade);
      g.setValueAtTime(0, now + 0.6);
      g.linearRampToValueAtTime(1, now + 0.7);
      const pan = this.panned(x);
      const o = c.createOscillator();
      const env = c.createGain();
      o.type = blip.type;
      o.frequency.setValueAtTime(blip.from, now);
      o.frequency.exponentialRampToValueAtTime(blip.to, now + blip.drop);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.exponentialRampToValueAtTime(blip.gain, now + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, now + blip.end);
      if (blip.lp) {
        const lp = c.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(blip.lp[0], now);
        lp.frequency.exponentialRampToValueAtTime(blip.lp[1], now + blip.drop);
        o.connect(lp).connect(env).connect(pan);
      } else o.connect(env).connect(pan);
      o.start(now);
      o.stop(now + blip.end + 0.03);
      this.burst(noise, 0, pan, now, true);
    },
    /** A gate or plate moving: only kits with a `valve` hear it. */
    valve(x) {
      const b = kit().valve;
      if (b && this.ctx && !silent()) this.burst(b, 0, this.panned(x), this.ctx.currentTime);
    },
    /** The rare accents (the star, the goal): only kits with an `accent` hear it. */
    accent(x) {
      const b = kit().accent;
      if (b && this.ctx && !silent()) this.burst(b, 0, this.panned(x), this.ctx.currentTime);
    },
  };
}
