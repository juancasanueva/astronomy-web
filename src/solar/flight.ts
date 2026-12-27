const CURVE = 1.25;

/**
 * The smoothest way to look from one place to another when the sizes differ wildly: rise until both are in view, glide, dive.
 * After van Wijk and Nuij, "Smooth and efficient zooming and panning" (2003).
 */
export class Voyage {
  readonly seconds: number;
  private readonly length: number;
  private readonly r0: number;

  constructor(private readonly from: number, private readonly to: number, private readonly distance: number) {
    if (this.plain) {
      this.r0 = 0;
      this.length = Math.abs(Math.log(to / from)) / CURVE;
    } else {
      const [p2, d2] = [CURVE * CURVE, distance * distance];
      const grow = (to - from) * (to + from);
      const b0 = (grow + p2 * p2 * d2) / (2 * from * p2 * distance);
      const b1 = (grow - p2 * p2 * d2) / (2 * to * p2 * distance);
      this.r0 = Math.asinh(-b0);
      this.length = (Math.asinh(-b1) - this.r0) / CURVE;
    }
    this.seconds = Math.min(8.5, Math.max(1.5, 0.9 + this.length * 0.34));
  }

  private get plain() {
    return this.distance < 1e-3 * Math.min(this.from, this.to);
  }

  /** Where to be at a fraction of the trip: how far along the line between the worlds, and how high above it. */
  at(u: number): { along: number; height: number } {
    const s = Math.min(1, Math.max(0, u)) * this.length;
    if (this.plain) return { along: 1, height: this.from * Math.exp(Math.sign(this.to - this.from) * CURVE * s) };
    const r = CURVE * s + this.r0;
    const height = (this.from * Math.cosh(this.r0)) / Math.cosh(r);
    // the same as cosh(r0)·tanh(r) − sinh(r0), without subtracting two huge numbers
    const along = (this.from * Math.sinh(CURVE * s)) / (Math.cosh(r) * CURVE * CURVE * this.distance);
    return { along: Math.min(1, Math.max(0, along)), height };
  }
}
