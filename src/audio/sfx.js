// Game sounds synthesized with WebAudio: no sound files, as there are no image files. Every voice is built from
// oscillators, filtered noise and envelopes when it plays, with a little random pitch and level so repeats don't
// machine-gun. Buses: sfx (work, ships, water), voice (villagers' chatter), amb (water lapping under the ships)
// -> master -> a limiter -> speakers. The scene places each sound with { gain, pan } from where it is on screen.
// The AudioContext starts on the first tap or key (browsers block sound before one). No Phaser import.

const KEY = 'gonna5-sound';
const MAX_VOICES = 28;

// vowel formants (F1, F2 in Hz) for the villagers' babble: a made-up tongue, no real words
const VOWELS = [[750, 1150], [450, 1900], [320, 2300], [520, 900], [370, 750], [620, 1600]];

export class Sfx {
  constructor() {
    this.ctx = null;
    this.on = globalThis.localStorage?.getItem(KEY) !== 'off';
    this.voices = 0;
    this.lap = null; // the water-lapping loop: { gain }
  }

  /** Create the audio graph on a user gesture; safe to call often. */
  unlock(ctx = null) {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!AC && !ctx) return;
    ctx = this.ctx = ctx ?? new AC(); // a given context (an OfflineAudioContext) renders the sounds for tests
    const limiter = ctx.createDynamicsCompressor(); // a safety net against summed peaks, not the mixer
    limiter.threshold.value = -8;
    limiter.knee.value = 4;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.2;
    limiter.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = this.on ? 0.7 : 0;
    this.master.connect(limiter);
    const bus = (v) => { const g = ctx.createGain(); g.gain.value = v; g.connect(this.master); return g; };
    this.sfx = bus(0.9);
    this.voice = bus(0.75);
    this.amb = bus(0.6);
    // 2 s of white noise, shared by every noisy voice
    const n = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    this.startLap();
  }

  /** Sound on or off (remembered). */
  setOn(on) {
    this.on = on;
    globalThis.localStorage?.setItem(KEY, on ? 'on' : 'off');
    if (on) this.unlock();
    if (this.ctx) this.master.gain.setTargetAtTime(on ? 0.7 : 0, this.ctx.currentTime, 0.05);
  }

  get ready() {
    return !!this.ctx && this.on && (this.ctx.state === 'running' || this.ctx instanceof (globalThis.OfflineAudioContext ?? Object));
  }

  // ------------------------------------------------------------ building blocks

  /** A voice's output: gain -> stereo pan -> bus. Returns the gain node, or null when too many are playing. */
  out(bus, gain, pan, life) {
    if (this.voices >= MAX_VOICES) return null;
    const { ctx } = this;
    const g = ctx.createGain();
    g.gain.value = gain;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    g.connect(p).connect(bus);
    this.voices++;
    const offline = globalThis.OfflineAudioContext && ctx instanceof OfflineAudioContext; // rendering ahead of time: keep the nodes
    setTimeout(() => { this.voices--; if (!offline) { g.disconnect(); p.disconnect(); } }, (life + 0.1) * 1000);
    return g;
  }

  /** Noise through a filter with a decaying envelope: { type, f, f1 (sweep to), q, a, d, at, level }. */
  burst(dst, { type = 'bandpass', f, f1, q = 1, a = 0.002, d = 0.1, at = 0, level = 1 }) {
    const { ctx } = this;
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const flt = ctx.createBiquadFilter();
    flt.type = type;
    flt.frequency.setValueAtTime(f, t);
    if (f1) flt.frequency.exponentialRampToValueAtTime(f1, t + a + d);
    flt.Q.value = q;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + a);
    env.gain.exponentialRampToValueAtTime(0.0008, t + a + d);
    src.connect(flt).connect(env).connect(dst);
    src.start(t, Math.random() * 1.5);
    src.stop(t + a + d + 0.02);
  }

  /** A tone: { type, f, f1 (glide to), a, d, at, level }. */
  tone(dst, { type = 'sine', f, f1, a = 0.002, d = 0.1, at = 0, level = 1 }) {
    const { ctx } = this;
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + a + d);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + a);
    env.gain.exponentialRampToValueAtTime(0.0008, t + a + d);
    o.connect(env).connect(dst);
    o.start(t);
    o.stop(t + a + d + 0.02);
  }

  // ------------------------------------------------------------ construction

  /** A hammer blow on timber: a dull thump and a woody knock, now and then the ring of a nail. */
  hammer({ gain = 1, pan = 0 } = {}) {
    if (!this.ready) return;
    const g = this.out(this.sfx, gain * 0.38, pan, 0.25);
    if (!g) return;
    const k = 0.88 + Math.random() * 0.24;
    this.tone(g, { f: 170 * k, f1: 70 * k, d: 0.07, level: 0.9 });
    this.burst(g, { f: 1900 * k, q: 3.5, d: 0.045, level: 1.1 });
    this.burst(g, { type: 'lowpass', f: 700, d: 0.03, level: 0.5 });
    if (Math.random() < 0.3) this.tone(g, { f: 3150 * k, d: 0.12, level: 0.08 });
  }

  /** A saw: two strokes of rasping noise, pushed and pulled. */
  saw({ gain = 1, pan = 0 } = {}) {
    if (!this.ready) return;
    const g = this.out(this.sfx, gain * 0.5, pan, 0.75);
    if (!g) return;
    const k = 0.9 + Math.random() * 0.2;
    this.burst(g, { f: 2600 * k, f1: 3400 * k, q: 2.2, a: 0.14, d: 0.16, level: 1 });
    this.burst(g, { f: 2200 * k, f1: 1700 * k, q: 2.2, a: 0.12, d: 0.18, at: 0.34, level: 0.8 });
  }

  /** A building finished: a heavy settle of timber and a puff of dust. */
  built({ gain = 1, pan = 0 } = {}) {
    if (!this.ready) return;
    const g = this.out(this.sfx, gain * 0.5, pan, 0.6);
    if (!g) return;
    this.tone(g, { f: 110, f1: 48, d: 0.22, level: 0.9 });
    this.burst(g, { type: 'lowpass', f: 900, f1: 200, a: 0.01, d: 0.45, level: 0.6 });
    for (let i = 0; i < 3; i++) this.burst(g, { f: 1500 + i * 300, q: 4, d: 0.04, at: 0.08 + i * 0.07, level: 0.4 });
  }

  // ------------------------------------------------------------ chatter

  /**
   * A villager says something: 2-5 syllables of babble. pitch is the speaker's voice in Hz (a man ~120, a woman ~200,
   * a child ~300); ask lifts the end like a question. Returns the line's length in seconds.
   */
  chatter({ gain = 1, pan = 0, pitch = 160, ask = false } = {}) {
    if (!this.ready) return 0;
    const n = 2 + Math.floor(Math.random() * 4);
    const syl = 0.085 + Math.random() * 0.04;
    const len = n * (syl + 0.02);
    const g = this.out(this.voice, gain * 0.42, pan, len + 0.2);
    if (!g) return 0;
    const { ctx } = this;
    let t = ctx.currentTime;
    for (let i = 0; i < n; i++) {
      const [f1, f2] = VOWELS[Math.floor(Math.random() * VOWELS.length)];
      const last = i === n - 1;
      const f0 = pitch * (1 + (Math.random() - 0.5) * 0.18) * (last ? (ask ? 1.3 : 0.85) : 1);
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0, t);
      o.frequency.linearRampToValueAtTime(f0 * (last && ask ? 1.25 : 0.94), t + syl);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(1, t + 0.012);
      env.gain.setValueAtTime(1, t + syl - 0.03);
      env.gain.linearRampToValueAtTime(0, t + syl);
      o.connect(env);
      for (const [f, q, l] of [[f1, 7, 1], [f2, 9, 0.55]]) { // two formant bands make the vowel
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = f * (pitch > 250 ? 1.15 : 1);
        bp.Q.value = q;
        const lv = ctx.createGain();
        lv.gain.value = l;
        env.connect(bp).connect(lv).connect(g);
      }
      o.start(t);
      o.stop(t + syl + 0.01);
      if (Math.random() < 0.5) this.burst(g, { type: 'highpass', f: 3500, d: 0.025, at: t - ctx.currentTime, level: 0.25 }); // a consonant
      t += syl + 0.02 + (Math.random() < 0.2 ? 0.06 : 0);
    }
    return len;
  }

  // ------------------------------------------------------------ ships and water

  /** The lapping of water against hulls: a loop whose level the scene sets from the ships in view. */
  startLap() {
    const { ctx } = this;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 520;
    const swell = ctx.createGain(); // slow waves: the level rises and falls
    swell.gain.value = 0.5;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.32;
    const depth = ctx.createGain();
    depth.gain.value = 0.45;
    lfo.connect(depth).connect(swell.gain);
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const pan = ctx.createStereoPanner();
    src.connect(lp).connect(swell).connect(gain).connect(pan).connect(this.amb);
    src.start();
    lfo.start();
    this.lap = { gain, pan };
  }

  /** Level (0..1) and pan of the water lapping. */
  setLap(level, pan = 0) {
    if (!this.ctx || !this.lap) return;
    const t = this.ctx.currentTime;
    this.lap.gain.gain.setTargetAtTime(Math.min(1, level) * 0.5, t, 0.4);
    this.lap.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.4);
  }

  /** A hull or a mast creaking: a slow, rough groan of wood. */
  creak({ gain = 1, pan = 0, big = false } = {}) {
    if (!this.ready) return;
    const d = 0.35 + Math.random() * 0.4;
    const g = this.out(this.sfx, gain * 0.2, pan, d + 0.1);
    if (!g) return;
    const { ctx } = this;
    const t = ctx.currentTime;
    const f = (big ? 55 : 80) * (0.85 + Math.random() * 0.3);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f, t);
    o.frequency.linearRampToValueAtTime(f * (0.8 + Math.random() * 0.5), t + d);
    const rough = ctx.createOscillator(); // a fast wobble makes the tone a rasp, like fibres catching
    rough.frequency.value = 23 + Math.random() * 14;
    const rd = ctx.createGain();
    rd.gain.value = f * 0.35;
    rough.connect(rd).connect(o.frequency);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = big ? 420 : 620;
    bp.Q.value = 5;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(1, t + d * 0.3);
    env.gain.linearRampToValueAtTime(0, t + d);
    o.connect(bp).connect(env).connect(g);
    o.start(t);
    rough.start(t);
    o.stop(t + d + 0.02);
    rough.stop(t + d + 0.02);
  }

  /** A sail flapping in a gust. */
  flap({ gain = 1, pan = 0 } = {}) {
    if (!this.ready) return;
    const g = this.out(this.sfx, gain * 0.35, pan, 0.5);
    if (!g) return;
    const n = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) this.burst(g, { type: 'lowpass', f: 900, f1: 300, d: 0.06, at: i * (0.07 + Math.random() * 0.05), level: 0.8 - i * 0.12 });
  }

  /** A harbour bell: struck bronze, inharmonic partials ringing out. */
  bell({ gain = 1, pan = 0 } = {}) {
    if (!this.ready) return;
    const g = this.out(this.sfx, gain * 0.16, pan, 2.4);
    if (!g) return;
    const f = 520 * (0.95 + Math.random() * 0.1);
    for (const [m, l, d] of [[0.5, 0.5, 2.2], [1, 1, 1.8], [1.19, 0.5, 1.3], [1.56, 0.35, 1], [2.0, 0.3, 0.8], [2.74, 0.2, 0.5]])
      this.tone(g, { f: f * m, a: 0.003, d, level: l });
  }

  /** A cannon: a boom and a rolling tail. */
  cannon({ gain = 1, pan = 0 } = {}) {
    if (!this.ready) return;
    const g = this.out(this.sfx, gain * 0.7, pan, 1.3);
    if (!g) return;
    this.tone(g, { f: 70, f1: 32, d: 0.5, level: 1 });
    this.burst(g, { type: 'lowpass', f: 1400, f1: 120, a: 0.004, d: 1.1, level: 1 });
  }

  /** A swimming stroke: a soft slap and splash. */
  splash({ gain = 1, pan = 0 } = {}) {
    if (!this.ready) return;
    const g = this.out(this.sfx, gain * 0.6, pan, 0.4);
    if (!g) return;
    const k = 0.85 + Math.random() * 0.3;
    this.burst(g, { f: 1300 * k, f1: 450 * k, q: 1.4, a: 0.01, d: 0.22, level: 1 });
    this.burst(g, { type: 'highpass', f: 4000, d: 0.06, at: 0.02, level: 0.25 });
  }
}
