/** Distances for a given date, good to well under one percent. */
export const AU_KM = 149_597_870.7;
export const C_KM_S = 299_792.458;

const RAD = Math.PI / 180;
const DAY_MS = 86_400_000;
const J2000 = Date.UTC(2000, 0, 1, 12);
const centuries = (d: Date) => (d.getTime() - J2000) / DAY_MS / 36_525;

export type Vec = [number, number, number];
const length = ([x, y, z]: Vec) => Math.hypot(x, y, z);
const between = (a: Vec, b: Vec) => length([a[0] - b[0], a[1] - b[1], a[2] - b[2]]);

/** JPL approximate elements: value at J2000 and change per century. */
export interface Elements {
  a: number;
  e: [number, number];
  i: [number, number];
  L: [number, number];
  peri: [number, number];
  node: [number, number];
}
export const EARTH: Elements = {
  a: 1.00000261,
  e: [0.01671123, -0.00004392],
  i: [-0.00001531, -0.01294668],
  L: [100.46457166, 35_999.37244981],
  peri: [102.93768193, 0.32327364],
  node: [0, 0],
};
export const SATURN: Elements = {
  a: 9.53667594,
  e: [0.05386179, -0.00050991],
  i: [2.48599187, 0.00193609],
  L: [49.95424423, 1222.49362201],
  peri: [92.59887831, -0.41897216],
  node: [113.66242448, -0.28867794],
};

/** Angle from the centre of an ellipse for a mean anomaly, both in radians. */
export function eccentric(M: number, e: number): number {
  let E = M;
  for (let k = 0; k < 8; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  return E;
}

/** Heliocentric ecliptic position in AU, T centuries after 2000. */
export function orbit(el: Elements, T: number): Vec {
  const at = ([v, rate]: [number, number]) => v + rate * T;
  const e = at(el.e);
  const node = at(el.node) * RAD;
  const inc = at(el.i) * RAD;
  const w = at(el.peri) * RAD - node;
  const M = (((at(el.L) - at(el.peri)) % 360) + 360) % 360 * RAD;
  const E = eccentric(M, e);
  const x = el.a * (Math.cos(E) - e);
  const y = el.a * Math.sqrt(1 - e * e) * Math.sin(E);
  const u = x * Math.cos(w) - y * Math.sin(w);
  const v = x * Math.sin(w) + y * Math.cos(w);
  return [
    u * Math.cos(node) - v * Math.sin(node) * Math.cos(inc),
    u * Math.sin(node) + v * Math.cos(node) * Math.cos(inc),
    v * Math.sin(inc),
  ];
}

const position = (el: Elements, date: Date) => orbit(el, centuries(date));

export const earthSunAu = (d: Date) => length(position(EARTH, d));
export const saturnAu = (d: Date) => between(position(SATURN, d), position(EARTH, d));

/** Largest distance terms of Meeus, Astronomical Algorithms, table 47.A: D, M, M', F, metres. */
const MOON: ReadonlyArray<readonly [number, number, number, number, number]> = [
  [0, 0, 1, 0, -20905355], [2, 0, -1, 0, -3699111], [2, 0, 0, 0, -2955968], [0, 0, 2, 0, -569925],
  [2, 0, -2, 0, 246158], [2, -1, 0, 0, -204586], [2, 0, 1, 0, -170733], [2, -1, -1, 0, -152138],
  [0, 1, -1, 0, -129620], [1, 0, 0, 0, 108743], [0, 1, 1, 0, 104755], [0, 0, 1, -2, 79661],
  [0, 1, 0, 0, 48888], [4, 0, -1, 0, -34782], [2, 1, 0, 0, 30824], [2, 1, -1, 0, 24208],
  [0, 0, 3, 0, -23210], [4, 0, -2, 0, -21636], [1, 1, 0, 0, -16675], [2, 0, -3, 0, 14403],
  [2, -1, 1, 0, -12831], [4, 0, 0, 0, -11650], [2, 0, 2, 0, -10445], [2, 0, 0, -2, 10321],
  [1, 0, -1, 0, -8379], [0, 0, 0, 2, -3149],
];

export function moonKm(date: Date): number {
  const T = centuries(date);
  const D = (297.8501921 + 445267.1114034 * T) * RAD;
  const M = (357.5291092 + 35999.0502909 * T) * RAD;
  const Mp = (134.9633964 + 477198.8675055 * T) * RAD;
  const F = (93.272095 + 483202.0175233 * T) * RAD;
  const E = 1 - 0.002516 * T;
  let sum = 0;
  for (const [d, m, mp, f, r] of MOON) sum += r * (m ? E : 1) * Math.cos(d * D + m * M + mp * Mp + f * F);
  return 385_000.56 + sum / 1000;
}

/** Voyager 1 coasts outward at a steady 3.565 AU a year in an almost fixed direction. Heliocentric ecliptic position in AU. */
export function voyager1At(date: Date): Vec {
  const years = (date.getTime() - Date.UTC(2027, 1, 2)) / DAY_MS / 365.25;
  const r = Math.max(1, 173.145 + 3.565 * years);
  const lon = 256 * RAD;
  const lat = 35 * RAD;
  return [r * Math.cos(lat) * Math.cos(lon), r * Math.cos(lat) * Math.sin(lon), r * Math.sin(lat)];
}
export const voyager1Au = (date: Date) => between(voyager1At(date), position(EARTH, date));

export const auToSeconds = (au: number) => (au * AU_KM) / C_KM_S;
