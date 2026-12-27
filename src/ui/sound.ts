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

/** The instruments: a slow chord, bells, wind and a deep rumble. */
export class Score {
  readonly ctx = new AudioContext();
  private readonly out = this.ctx.createGain();
  private readonly hall = this.ctx.createConvolver();
  private readonly tone = this.ctx.createBiquadFilter();
  private readonly voices: OscillatorNode[][] = [];
  private readonly rush = this.ctx.createGain();
  private readonly rushTone = this.ctx.createBiquadFilter();
  private readonly roar = this.ctx.createGain();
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
          o.frequency.value = hz(50) * ratio;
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

  /** Slides the chord to another root, as a MIDI number. */
  root(midi: number) {
    this.voices.forEach((pair, i) => pair.forEach((o) => o.frequency.setTargetAtTime(hz(midi) * CHORD[i]!, this.ctx.currentTime, 1.1)));
  }

  /** How bright the chord sounds, as the highest frequency let through. */
  open(cutoff: number) {
    this.tone.frequency.setTargetAtTime(cutoff, this.ctx.currentTime, 0.6);
  }

  wind(level: number, pitch: number) {
    const at = this.ctx.currentTime;
    this.rushTone.frequency.setTargetAtTime(pitch, at, 0.08);
    this.rush.gain.setTargetAtTime(level, at, 0.09);
  }

  rumble(level: number) {
    this.roar.gain.setTargetAtTime(level, this.ctx.currentTime, 1.2);
  }

  /** One bell. `side` goes from -1, left, to 1, right. */
  ring(f: number, loud: number, side: number) {
    const { ctx } = this;
    const at = ctx.currentTime;
    const g = ctx.createGain();
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.max(-0.8, Math.min(0.8, side));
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
}

/** The music of Old Light, which follows its chapters. */
export function chapterMusic() {
  let current = -1;
  return (score: Score, chapter: number, local: number, warp: number, red: number, dt: number) => {
    const last = chapter === ROOTS.length - 2;
    if (chapter !== current) {
      current = chapter;
      score.root(ROOTS[chapter]!);
    }
    const dark = STARS[chapter] && chapter === ROOTS.length - 3 ? Math.max(0, 1 - local * 1.3) : 1;
    score.open(last ? 420 : 260 + 1500 * (1 - red) ** 1.4 * (0.4 + 0.6 * dark));
    score.wind(warp * warp * 0.34, 180 + warp * 1500 * (1.15 - red));
    score.rumble(last ? 0.5 : 0);
    if (Math.random() < STARS[chapter]! * dark * dt) {
      const f = hz(ROOTS[chapter]! + 24 + SCALE[Math.floor(Math.random() * SCALE.length)]!);
      score.ring(f, 0.016 + Math.random() * 0.03, Math.random() * 1.6 - 0.8);
    }
  };
}

/** Whether the sound is on, remembered from one page to the next until the tab is closed. Storage can be switched off. */
const wanted = {
  get() {
    try {
      return sessionStorage.getItem('sound') === 'on';
    } catch {
      return false;
    }
  },
  set(on: boolean) {
    try {
      sessionStorage.setItem('sound', on ? 'on' : 'off');
    } catch {}
  },
};

/** Music made in the browser, off until someone asks for it. */
export class Sound<Now extends unknown[]> {
  private score?: Score;
  on = false;
  private rest = 0;
  private waiting?: AbortController;

  private readonly button = document.querySelector<HTMLButtonElement>('.sound')!;

  /** `compose` is asked for the music of every moment. */
  constructor(private readonly compose: (score: Score, ...now: Now) => void) {
    this.button.addEventListener('click', () => this.turn(!this.on));
    document.addEventListener('visibilitychange', () => {
      if (this.on) this.play(!document.hidden);
    });
    if (wanted.get()) this.carryOn();
    // Back and Forward can show the page as it was left: the setting may have changed since
    addEventListener('pageshow', (e) => {
      if (!e.persisted) return;
      this.waiting?.abort();
      if (wanted.get() && !this.on) this.carryOn();
      else if (!wanted.get() && this.on) this.turn(false);
    });
  }

  private turn(on: boolean) {
    this.waiting?.abort();
    this.on = on;
    wanted.set(on);
    this.score ??= new Score();
    this.play(on);
    this.button.setAttribute('aria-pressed', String(on));
    this.button.querySelector('.sound__text')!.textContent = on ? 'Sound is on' : 'Sound is off';
  }

  /** The visitor had the sound on when leaving the other page: play on as soon as the browser allows it, which may take a click or a key. */
  private carryOn() {
    const { ctx } = (this.score ??= new Score());
    const waiting = (this.waiting = new AbortController());
    const start = (e: Event) => {
      if (e.type === 'statechange' && ctx.state !== 'running') return;
      // the button does its own work
      if (!(e.target instanceof Node && this.button.contains(e.target))) this.turn(true);
    };
    ctx.addEventListener('statechange', start, { signal: waiting.signal });
    for (const type of ['pointerup', 'keydown']) document.addEventListener(type, start, { signal: waiting.signal });
    // kept by Back or Forward, the engine may never have stopped
    if (ctx.state === 'running') this.turn(true);
    else void ctx.resume();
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

  update(...now: Now) {
    if (this.on && this.score) this.compose(this.score, ...now);
  }
}
