/** Root note of each chapter, as MIDI numbers. The farther back, the lower: the music is redshifted too. */
const ROOTS = [50, 50, 48, 45, 43, 41, 38, 36, 33, 31, 26, 50];
/** How often a star rings, per second. Before there were stars there is nothing to hear. */
const STARS = [0.5, 0.25, 0.1, 0.25, 0.2, 0.7, 0.4, 0.15, 0.55, 0.45, 0, 0.6];
const CHORD = [1, 1.5, 2, 2.25, 3, 4];
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19];
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

function noiseBuffer(ctx: AudioContext, seconds: number, shape: (t: number) => number, channels = 2) {
  const b = ctx.createBuffer(channels, seconds * ctx.sampleRate, ctx.sampleRate);
  for (let c = 0; c < channels; c++) {
    const d = b.getChannelData(c);
    for (let i = 0, low = 0; i < d.length; i++) {
      low += ((Math.random() * 2 - 1) - low) * 0.35;
      d[i] = low * shape(i / d.length);
    }
  }
  return b;
}

class Score {
  readonly ctx = new AudioContext();
  private readonly out = this.ctx.createGain();
  private readonly hall = this.ctx.createConvolver();
  private readonly tone = this.ctx.createBiquadFilter();
  private readonly voices: OscillatorNode[][] = [];
  private readonly rush = this.ctx.createGain();
  private readonly rushTone = this.ctx.createBiquadFilter();
  private readonly roar = this.ctx.createGain();
  private chapter = -1;

  constructor() {
    const { ctx } = this;
    const limit = ctx.createDynamicsCompressor();
    this.out.gain.value = 0;
    this.out.connect(limit).connect(ctx.destination);
    this.hall.buffer = noiseBuffer(ctx, 6, (t) => (1 - t) ** 3.2);
    const wet = ctx.createGain();
    wet.gain.value = 0.9;
    this.hall.connect(wet).connect(this.out);
    this.tone.type = 'lowpass';
    this.tone.connect(this.out);
    this.tone.connect(this.hall);
    CHORD.forEach((ratio, i) => {
      const level = ctx.createGain();
      level.gain.value = 0.055 / (1 + i * 0.35);
      const swell = ctx.createOscillator();
      const depth = ctx.createGain();
      swell.frequency.value = 0.031 + i * 0.013;
      depth.gain.value = level.gain.value * 0.75;
      swell.connect(depth).connect(level.gain);
      swell.start();
      const pan = ctx.createStereoPanner();
      pan.pan.value = (i % 2 ? 1 : -1) * i * 0.13;
      level.connect(pan).connect(this.tone);
      this.voices.push(
        [-4, 5].map((cents, k) => {
          const o = ctx.createOscillator();
          o.type = k ? 'triangle' : 'sine';
          o.detune.value = cents;
          o.frequency.value = hz(ROOTS[0]!) * ratio;
          o.connect(level);
          o.start();
          return o;
        }),
      );
    });
    const air = ctx.createBufferSource();
    air.buffer = noiseBuffer(ctx, 5, () => 1);
    air.loop = true;
    this.rushTone.type = 'bandpass';
    this.rushTone.Q.value = 0.8;
    this.rush.gain.value = 0;
    air.connect(this.rushTone).connect(this.rush).connect(this.out);
    this.rush.connect(this.hall);
    const deep = ctx.createBiquadFilter();
    deep.type = 'lowpass';
    deep.frequency.value = 130;
    this.roar.gain.value = 0;
    air.connect(deep).connect(this.roar).connect(this.out);
    air.start();
  }

  fade(to: number) {
    this.out.gain.setTargetAtTime(to, this.ctx.currentTime, to ? 0.9 : 0.12);
  }

  private ring() {
    const { ctx } = this;
    const at = ctx.currentTime;
    const f = hz(ROOTS[this.chapter]! + 24 + SCALE[Math.floor(Math.random() * SCALE.length)]!);
    const g = ctx.createGain();
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    const loud = 0.016 + Math.random() * 0.03;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(loud, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 3.4);
    [1, 2.756].forEach((partial, k) => {
      const o = ctx.createOscillator();
      const soft = ctx.createGain();
      soft.gain.value = k ? 0.18 : 1;
      o.frequency.value = f * partial;
      o.connect(soft).connect(g);
      o.start(at);
      o.stop(at + 3.5);
    });
    g.connect(pan);
    pan.connect(this.hall);
    pan.connect(this.out);
  }

  update(chapter: number, local: number, warp: number, red: number, dt: number) {
    const at = this.ctx.currentTime;
    const last = chapter === ROOTS.length - 2;
    if (chapter !== this.chapter) {
      this.chapter = chapter;
      this.voices.forEach((pair, i) => pair.forEach((o) => o.frequency.setTargetAtTime(hz(ROOTS[chapter]!) * CHORD[i]!, at, 1.1)));
    }
    const dark = STARS[chapter] && chapter === ROOTS.length - 3 ? Math.max(0, 1 - local * 1.3) : 1;
    this.tone.frequency.setTargetAtTime(last ? 420 : 260 + 1500 * (1 - red) ** 1.4 * (0.4 + 0.6 * dark), at, 0.6);
    this.rushTone.frequency.setTargetAtTime(180 + warp * 1500 * (1.15 - red), at, 0.08);
    this.rush.gain.setTargetAtTime(warp * warp * 0.34, at, 0.09);
    this.roar.gain.setTargetAtTime(last ? 0.5 : 0, at, 1.2);
    if (Math.random() < STARS[chapter]! * dark * dt) this.ring();
  }
}

/** Music made in the browser, off until someone asks for it. */
export class Sound {
  private score?: Score;
  private on = false;
  private rest = 0;

  constructor() {
    const button = document.querySelector<HTMLButtonElement>('.sound')!;
    const text = button.querySelector('.sound__text')!;
    button.addEventListener('click', () => {
      this.on = !this.on;
      this.score ??= new Score();
      this.play(this.on);
      button.setAttribute('aria-pressed', String(this.on));
      text.textContent = this.on ? 'Sound is on' : 'Sound is off';
    });
    document.addEventListener('visibilitychange', () => {
      if (this.on) this.play(!document.hidden);
    });
  }

  /** Fades in or out, and stops the audio engine once it is silent. */
  private play(audible: boolean) {
    const { score } = this;
    if (!score) return;
    clearTimeout(this.rest);
    if (audible) void score.ctx.resume();
    else this.rest = window.setTimeout(() => void score.ctx.suspend(), 1200);
    score.fade(audible ? 0.8 : 0);
  }

  update(chapter: number, local: number, warp: number, red: number, dt: number) {
    if (this.on) this.score?.update(chapter, local, warp, red, dt);
  }
}
