/** Edges of Saturn's main rings, in units of 10,000 km. */
export const INNER = 7.0;
export const OUTER = 14.2;

/** Optical depth across the main rings, following the real C, B, Cassini, A and F boundaries. */
export function ringDepth(): Float32Array<ArrayBuffer> {
  const n = 2048;
  const data = new Float32Array(n);
  let s = 99;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const octave = (cells: number) => {
    const v = Float32Array.from({ length: cells + 2 }, rnd);
    return (x: number) => {
      const p = x * cells;
      const i = Math.floor(p);
      const f = p - i;
      return v[i]! + (v[i + 1]! - v[i]!) * f * f * (3 - 2 * f);
    };
  };
  const [o1, o2, o3, o4] = [octave(26), octave(90), octave(300), octave(900)];
  const step = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1);
    const r = INNER + x * (OUTER - INNER);
    const f = o1(x) * 0.4 + o2(x) * 0.3 + o3(x) * 0.2 + o4(x) * 0.1;
    const C = step(7.45, 7.6, r) * (1 - step(9.12, 9.22, r));
    const B = step(9.17, 9.27, r) * (1 - step(11.73, 11.77, r));
    const gap = step(11.77, 11.8, r) * (1 - step(12.18, 12.22, r));
    const A = step(12.19, 12.23, r) * (1 - step(13.65, 13.69, r)) * (1 - 0.95 * Math.exp(-(((r - 13.36) / 0.022) ** 2)));
    const F = Math.exp(-(((r - 14.02) / 0.018) ** 2));
    data[i] = C * (0.04 + 0.2 * f ** 2 + (o2(x) > 0.8 ? 0.16 : 0)) + B * (0.9 + 2.1 * f + 0.6 * step(10, 11.4, r)) + gap * (0.05 + 0.1 * f) + A * (0.42 + 0.42 * f) + F * 0.12;
  }
  return data;
}
