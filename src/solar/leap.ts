/** Take-off speed of a jump that lifts you 46 centimetres at home, in metres a second. */
export const JUMP = 3;

/** Distance to the horizon in metres, for a world of this radius (km) and eyes this high (m). */
export const horizonAt = (radiusKm: number, eye: number) => Math.sqrt(2 * radiusKm * 1000 * eye + eye * eye);

/** A jump under another world's gravity, which itself weakens on the way up. */
export class Leap {
  height = 0;
  speed = 0;
  private whole = 0;

  /** Gravity in m/s² at the ground, radius in metres. */
  constructor(private readonly gravity: number, private readonly radius: number) {}

  get airborne() {
    return this.height > 0 || this.speed > 0;
  }

  jump() {
    if (this.airborne) return;
    this.speed = JUMP;
    this.whole = this.left;
  }

  /** How much faster than real time the jump runs when the page's clock does. Long ones still last six seconds, so nobody misses them. */
  hurry(rate: number) {
    return Math.max(1, Math.min(Math.abs(rate), this.whole / 6));
  }

  private step(s: { height: number; speed: number }, dt: number) {
    const g = this.gravity * (this.radius / (this.radius + s.height)) ** 2;
    s.height += s.speed * dt - 0.5 * g * dt * dt;
    s.speed -= g * dt;
  }

  tick(seconds: number) {
    let left = Math.min(seconds, 4000);
    while (left > 0 && this.airborne) {
      const dt = Math.min(left, 0.05);
      this.step(this, dt);
      left -= dt;
      if (this.height <= 0 && this.speed <= 0) this.height = this.speed = 0;
    }
  }

  /** Seconds until you are back on the ground. */
  get left() {
    if (!this.airborne) return 0;
    const s = { height: this.height, speed: this.speed };
    const dt = Math.max(0.01, this.speed / this.gravity / 400);
    let t = 0;
    while ((s.height > 0 || s.speed > 0) && t < 20_000) {
      this.step(s, dt);
      t += dt;
    }
    return t;
  }
}
