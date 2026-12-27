import type { Relief } from './soils';

const TAU = Math.PI * 2;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface GroundMesh {
  position: Float32Array;
  normal: Float32Array;
  index: Uint32Array;
  /** How high hills stand above each spot, as an angle, towards eight compass points: two sets of four, ring by ring. */
  shade: Float32Array;
  shadeSize: [around: number, rings: number];
  /** The same from the visitor's eyes, all the way round. */
  skyline: Float32Array;
  /** How much nearby rocks darken each spot of ground, 0 to 1. */
  hug: Float32Array;
  reach: number;
}

/** Where the mountains begin, in metres. */
const RANGE = 3200;

/** Ground around one spot, in metres. x is east, z is south, and the visitor stands at the origin. */
export class Terrain {
  /** How far the ground is drawn. */
  readonly reach: number;
  private readonly base: number;

  constructor(private readonly relief: Relief, private readonly radius: number, private readonly seed: number) {
    this.reach = Math.min(14_000, radius * 0.7);
    this.base = this.raw(0, 0, 0);
  }

  private hash(x: number, z: number, k: number) {
    let h = Math.imul(x | 0, 374_761_393) ^ Math.imul(z | 0, 668_265_263) ^ Math.imul((k + this.seed * 131) | 0, 1_274_126_177);
    h = Math.imul(h ^ (h >>> 13), 1_103_515_245);
    h = Math.imul(h ^ (h >>> 16), 2_246_822_519);
    return ((h ^ (h >>> 15)) >>> 0) / 4_294_967_296;
  }

  /** Smooth noise between -1 and 1, one bump per unit. */
  private noise(x: number, z: number, k: number) {
    const [ix, iz] = [Math.floor(x), Math.floor(z)];
    const [fx, fz] = [x - ix, z - iz];
    const dot = (cx: number, cz: number) => {
      const a = this.hash(ix + cx, iz + cz, k) * TAU;
      return Math.cos(a) * (fx - cx) + Math.sin(a) * (fz - cz);
    };
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
    const [a, b, c, d] = [dot(0, 0), dot(1, 0), dot(0, 1), dot(1, 1)];
    return 1.5 * (a + (b - a) * u + (c + (d - c) * u - a - (b - a) * u) * v);
  }

  private craters(x: number, z: number, cell: number, share: number, k: number) {
    const [ix, iz] = [Math.floor(x / cell), Math.floor(z / cell)];
    let h = 0;
    for (let i = ix - 1; i <= ix + 1; i++) {
      for (let j = iz - 1; j <= iz + 1; j++) {
        const lot = this.hash(i, j, k);
        if (lot > share) continue;
        const r = cell * (0.12 + 0.3 * this.hash(i, j, k + 1) ** 2);
        const d = Math.hypot(x - (i + 0.5 + (this.hash(i, j, k + 2) - 0.5) * 0.7) * cell, z - (j + 0.5 + (this.hash(i, j, k + 3) - 0.5) * 0.7) * cell) / r;
        if (d > 3) continue;
        const age = 0.35 + 0.65 * this.hash(i, j, k + 4);
        const bowl = d < 1 ? 0.24 * (d * d - 1) + 0.05 : 0.05 * Math.exp(-(d - 1) * 3.2);
        h += bowl * r * age * (1 - smooth(2.2, 3, d));
      }
    }
    return h;
  }

  private raw(x: number, z: number, finest: number) {
    const { hills, craters = 0, mountains = 0, sharp = 0, ripples = 0, ridges = 0, dimples = 0, plates = 0 } = this.relief;
    const r = Math.hypot(x, z);
    // big shapes are held back around the visitor, who would otherwise often stand on a slope
    const calm = (size: number) => 0.12 + 0.88 * smooth(0, 60 + size * 0.12, r);
    let h = 0;
    for (let size = 4200, k = 0; size > Math.max(finest * 2, 0.35); size *= 0.47, k += 7) {
      h += this.noise(x / size + 17.3, z / size - 4.1, k) * hills * (size / 1000) ** 0.92 * (size > 30 ? calm(size) : 1);
    }
    if (craters) for (let cell = 5200, k = 100; cell > Math.max(finest * 3, 1.6); cell *= 0.31, k += 9) h += this.craters(x, z, cell, craters * 0.75, k) * (cell > 60 ? calm(cell) : 1);
    if (mountains && finest < 900) {
      const far = smooth(3200, 8200, r) * (1 - 0.35 * smooth(11_000, 14_000, r));
      if (far > 0) {
        let [m, w, size, last] = [0, 1, 5200, 1];
        const [bx, bz] = [x + 420 * this.noise(x / 1900, z / 1900, 240), z + 420 * this.noise(x / 1900 + 7, z / 1900, 241)];
        for (let i = 0; i < 7 && size > finest * 1.6; i++, size *= 0.47, w *= 0.4) {
          const n = this.noise(bx / size + 3.7, bz / size + 9.2, 200 + i);
          const crest = 1 - Math.min(1, Math.sqrt(n * n + 0.0009) * 1.6);
          // crags grow on ridges, valleys stay smooth
          m += w * (sharp * crest * last * 1.1 + (1 - sharp) * (0.5 + 0.5 * n));
          last = Math.min(1, 0.35 + crest);
        }
        const range = smooth(-0.25, 0.5, this.noise(x / 6400 - 2.2, z / 6400 + 5.5, 230));
        h += mountains * far * range * Math.max(0, m - 0.35);
      }
    }
    if (ripples) {
      const bend = this.noise(x / 9, z / 9, 300) * 2.2 + this.noise(x / 31, z / 31, 301) * 5;
      const [a, b] = [(x * 0.93 + z * 0.37 + bend) / 2.6, (x * 0.88 + z * 0.47 + bend * 3) / 38];
      const crest = (t: number) => (1 - Math.abs(Math.sin(t * Math.PI))) ** 1.4;
      if (finest < 1.2) h += ripples * crest(a) * smooth(-0.3, 0.4, this.noise(x / 23, z / 23, 302));
      if (finest < 14) h += ripples * 9 * crest(b) * smooth(20, 90, r) * smooth(-0.2, 0.5, this.noise(x / 210, z / 210, 303));
    }
    if (ridges) {
      for (let i = 0; i < 9; i++) {
        const a = this.hash(i, 0, 400) * Math.PI;
        const off = (120 + 5200 * this.hash(i, 1, 400) ** 1.5) * (this.hash(i, 2, 400) < 0.5 ? -1 : 1);
        const wide = Math.min(Math.abs(off) * 0.2, 90 + 420 * this.hash(i, 3, 400));
        const d = (x * Math.cos(a) + z * Math.sin(a) - off + 260 * this.noise(x / 2600, z / 2600, 410 + i)) / wide;
        if (Math.abs(d) > 4) continue;
        h += ridges * wide * 0.24 * (Math.exp(-((Math.abs(d) - 0.95) ** 2) * 4.5) - 0.25 * Math.exp(-d * d * 7)) * (0.8 + 0.35 * this.noise(x / 330, z / 330, 420 + i));
      }
    }
    if (dimples && finest < 500) {
      const [u, v] = [x / 1500 + 0.3 * this.noise(x / 2100, z / 2100, 500), z / 1500 + 0.3 * this.noise(x / 2100 + 5, z / 2100, 501)];
      let [a, b] = [9, 9];
      for (let i = Math.floor(u) - 1; i <= Math.floor(u) + 1; i++) {
        for (let j = Math.floor(v) - 1; j <= Math.floor(v) + 1; j++) {
          const d = Math.hypot(u - i - this.hash(i, j, 510), v - j - this.hash(i, j, 511));
          if (d < a) [a, b] = [d, a];
          else if (d < b) b = d;
        }
      }
      // the visitor stands on a floor between the ridges, never against a wall
      h += dimples * 150 * (1 - smooth(0, 0.42, b - a)) * smooth(350, 3000, r);
    }
    if (plates && finest < 3) {
      const n = this.noise(x / 4.2, z / 4.2, 600) + 0.5 * this.noise(x / 1.7, z / 1.7, 601);
      h += plates * 0.16 * (Math.round(n * 3) / 3 + 0.12 * n);
    }
    return h;
  }

  /** Height above the visitor's feet. Shapes smaller than `finest` are left out. */
  height(x: number, z: number, finest = 0): number {
    return this.raw(x, z, finest) - this.base;
  }

  /** How far the ground has curved away at a distance. */
  drop(r: number): number {
    return this.radius * (1 - Math.cos(r / this.radius));
  }

  /** How high the hills stand in the direction of the view, as an angle. */
  obstruction(yaw: number, spread: number, eye = 1.7): number {
    let top = -1;
    for (let i = -5; i <= 5; i++) {
      const a = yaw + (i / 5) * spread;
      for (let r = 12; r < RANGE; r *= 1.14) top = Math.max(top, (this.height(r * Math.sin(a), -r * Math.cos(a), r * 0.04) - this.drop(r) - eye) / r);
    }
    return Math.atan(top);
  }

  mesh(rings = 300, around = 960, eye = 1.7, rocks: Float32Array = new Float32Array()): GroundMesh {
    const inner = 0.5;
    // rings crowd around the visitor, and then keep an even distance through the mountains
    const near = this.reach > RANGE * 1.5 ? Math.round(rings * 0.56) : rings - 1;
    const turn = near < rings - 1 ? RANGE : this.reach;
    const step = Math.log(turn / inner) / near;
    const even = (this.reach - turn) / Math.max(1, rings - 1 - near);
    const at = (i: number) => (i <= near ? inner * Math.exp(i * step) : turn + (i - near) * even);
    const ring = (r: number) => (r <= turn ? Math.log(Math.max(r, inner) / inner) / step : near + (r - turn) / even);
    const count = rings * around + 1;
    const position = new Float32Array(count * 3);
    const height = new Float32Array(rings * around);
    for (let i = 0; i < rings; i++) {
      const r = at(i);
      const finest = i <= near ? r * Math.min(step, 0.02) * 0.9 : Math.min(even, r * 0.012);
      const drop = this.drop(r);
      for (let j = 0; j < around; j++) {
        const a = (j / around) * TAU;
        const [x, z] = [r * Math.cos(a), r * Math.sin(a)];
        const y = (height[i * around + j] = this.height(x, z, finest) - drop);
        position.set([x, y, z], (i * around + j) * 3);
      }
    }
    const index = new Uint32Array(((rings - 1) * 2 + 1) * around * 3);
    let k = 0;
    for (let j = 0; j < around; j++) {
      const n = (j + 1) % around;
      index.set([rings * around, n, j], k);
      k += 3;
      for (let i = 0; i < rings - 1; i++) {
        const [a, b, c, d] = [i * around + j, i * around + n, (i + 1) * around + j, (i + 1) * around + n];
        index.set([a, b, c, b, d, c], k);
        k += 6;
      }
    }

    const normal = new Float32Array(count * 3);
    for (let i = 0; i < rings; i++) {
      const [lo, hi] = [Math.max(0, i - 1), Math.min(rings - 1, i + 1)];
      const r = at(i);
      for (let j = 0; j < around; j++) {
        const out = (height[hi * around + j]! - height[lo * around + j]!) / (at(hi) - at(lo));
        const side = (height[i * around + ((j + 1) % around)]! - height[i * around + ((j + around - 1) % around)]!) / ((2 * TAU * r) / around);
        const a = (j / around) * TAU;
        const [nx, nz] = [-out * Math.cos(a) + side * Math.sin(a), -out * Math.sin(a) - side * Math.cos(a)];
        const l = Math.hypot(nx, 1, nz);
        normal.set([nx / l, 1 / l, nz / l], (i * around + j) * 3);
      }
    }
    normal.set([0, 1, 0], rings * around * 3);

    const skyline = new Float32Array(around);
    for (let j = 0; j < around; j++) {
      let top = -0.2;
      for (let i = 0; i < rings; i++) top = Math.max(top, (height[i * around + j]! - eye) / at(i));
      skyline[j] = Math.atan(top);
    }
    const hug = new Float32Array(count);
    for (let n = 0; n < rocks.length; n += 3) {
      const [x, z, size] = [rocks[n]!, rocks[n + 1]!, rocks[n + 2]!];
      const r = Math.hypot(x, z);
      const reach = size * 1.15;
      if (r > 90 || reach < r * 0.02) continue;
      const wide = Math.ceil((Math.asin(Math.min(1, reach / r)) / TAU) * around);
      const mid = Math.round((Math.atan2(z, x) / TAU) * around);
      for (let i = Math.max(0, Math.floor(ring(r - reach))); i <= Math.min(rings - 1, Math.ceil(ring(r + reach))); i++) {
        for (let j = mid - wide; j <= mid + wide; j++) {
          const v = i * around + ((j + around * 2) % around);
          const d = Math.hypot(position[v * 3]! - x, position[v * 3 + 2]! - z) / reach;
          if (d < 1) hug[v] = Math.max(hug[v]!, 1 - smooth(0.3, 1, d));
        }
      }
    }
    return { position, normal, index, ...this.horizons(height, rings, around, inner, ring), skyline, hug, reach: this.reach };
  }

  /** Marches outwards from a coarse grid of spots, so that hills can throw shadows wherever the Sun goes. */
  private horizons(height: Float32Array, rings: number, around: number, inner: number, ring: (r: number) => number): Pick<GroundMesh, 'shade' | 'shadeSize'> {
    const [w, h] = [Math.min(256, around), Math.min(128, rings)];
    const look = (x: number, z: number) => {
      const r = Math.hypot(x, z);
      const f = Math.min(rings - 1.001, Math.max(0, ring(r)));
      const g = ((Math.atan2(z, x) / TAU + 1) % 1) * around;
      const [i, j] = [Math.floor(f), Math.floor(g) % around];
      const [u, v, n] = [f - i, g - Math.floor(g), (j + 1) % around];
      const [a, b, c, d] = [height[i * around + j]!, height[i * around + n]!, height[(i + 1) * around + j]!, height[(i + 1) * around + n]!];
      return (a * (1 - v) + b * v) * (1 - u) + (c * (1 - v) + d * v) * u;
    };
    const shade = new Float32Array(w * h * 8);
    const compass = Array.from({ length: 8 }, (_, k) => [Math.cos((k / 8) * TAU), Math.sin((k / 8) * TAU)] as const);
    for (let i = 0; i < h; i++) {
      const r = inner * (this.reach / inner) ** (i / (h - 1));
      for (let j = 0; j < w; j++) {
        const a = (j / w) * TAU;
        const [x, z] = [r * Math.cos(a), r * Math.sin(a)];
        const y = look(x, z);
        for (let k = 0; k < 8; k++) {
          let top = -0.6;
          for (let n = 0, d = Math.max(0.5, r * 0.03); n < 15 && d < this.reach; n++, d *= 1.62) {
            const [px, pz] = [x + compass[k]![0] * d, z + compass[k]![1] * d];
            if (px * px + pz * pz > this.reach * this.reach) break;
            top = Math.max(top, (look(px, pz) - y) / d);
          }
          shade[(k < 4 ? 0 : w * h * 4) + (i * w + j) * 4 + (k % 4)] = Math.atan(top);
        }
      }
    }
    return { shade, shadeSize: [w, h] };
  }
}
