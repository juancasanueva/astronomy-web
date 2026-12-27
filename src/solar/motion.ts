import { Matrix4, Quaternion, Vector3 } from 'three';
import { AU_KM, EARTH, eccentric, type Elements, orbit, SATURN, voyager1At } from '../core/ephemeris';
import moonData from '../data/moons.json';
import { IDS, WORLDS, type WorldId } from './worlds';

const RAD = Math.PI / 180;
const DAY_MS = 86_400_000;
const J2000 = Date.UTC(2000, 0, 1, 12);
/** Orbits run on atomic time, clocks on the turning Earth: about 69 seconds apart these days. */
const CLOCK_LAG = 69.2 / 86_400;
const TILT = 23.4392911 * RAD;

/** Days since noon on 1 January 2000. */
export const daysAt = (d: Date) => (d.getTime() - J2000) / DAY_MS;
export const dateAt = (days: number) => new Date(J2000 + days * DAY_MS);

// JPL "Keplerian elements for approximate positions of the major planets", good from 1800 to 2050.
export const FIRST_DAY = daysAt(new Date('1800-01-01T00:00Z'));
export const LAST_DAY = daysAt(new Date('2049-12-31T23:59:59Z'));
/** Voyager 1 leaves the Earth. */
export const LAUNCH = daysAt(new Date('1977-09-05T12:56Z'));

export const ELEMENTS: Partial<Record<WorldId, Elements>> = {
  mercury: { a: 0.38709927, e: [0.20563593, 0.00001906], i: [7.00497902, -0.00594749], L: [252.2503235, 149472.67411175], peri: [77.45779628, 0.16047689], node: [48.33076593, -0.12534081] },
  venus: { a: 0.72333566, e: [0.00677672, -0.00004107], i: [3.39467605, -0.0007889], L: [181.9790995, 58517.81538729], peri: [131.60246718, 0.00268329], node: [76.67984255, -0.27769418] },
  earth: EARTH,
  mars: { a: 1.52371034, e: [0.0933941, 0.00007882], i: [1.84969142, -0.00813131], L: [-4.55343205, 19140.30268499], peri: [-23.94362959, 0.44441088], node: [49.55953891, -0.29257343] },
  // JPL Small-Body Database, from the elements of 2026
  ceres: { a: 2.7655526, e: [0.07969, 0], i: [10.58803, 0], L: [158.74556, 0.2143044506 * 36_525], peri: [153.54284, 0], node: [80.24863, 0] },
  jupiter: { a: 5.202887, e: [0.04838624, -0.00013253], i: [1.30439695, -0.00183714], L: [34.39644051, 3034.74612775], peri: [14.72847983, 0.21252668], node: [100.47390909, 0.20469106] },
  saturn: SATURN,
  uranus: { a: 19.18916464, e: [0.04725744, -0.00004397], i: [0.77263783, -0.00242939], L: [313.23810451, 428.48202785], peri: [170.9542763, 0.40805281], node: [74.01692503, 0.04240589] },
  neptune: { a: 30.06992276, e: [0.00859048, 0.00005105], i: [1.77004347, 0.00035372], L: [-55.12002969, 218.45945325], peri: [44.96476227, -0.32241464], node: [131.78422574, -0.00508664] },
  pluto: { a: 39.48211675, e: [0.2488273, 0.0000517], i: [17.14001206, 0.00004818], L: [238.92903833, 145.20780515], peri: [224.06891629, -0.04062942], node: [110.30393684, -0.01183482] },
};
interface MoonOrbit {
  a: number;
  e: number;
  L: number[];
  peri: number[];
  pole: number[];
  swing?: number[];
  turn?: number[];
}
export const MOON_ORBITS = moonData as Partial<Record<WorldId, MoonOrbit>>;

/** Ecliptic coordinates (z north) to the page's own, where y points north. */
const upright = (x: number, y: number, z: number, out: Vector3) => out.set(x, z, -y);
const wrap = (deg: number) => ((deg % 360) + 360) % 360;

/** Orbit frames, prepared once: the pole, the ascending node and the direction a quarter turn on. */
const frames = new Map(
  Object.entries(MOON_ORBITS).map(([id, o]) => {
    const pole = upright(o!.pole[0]!, o!.pole[1]!, o!.pole[2]!, new Vector3()).normalize();
    const x = new Vector3(0, 1, 0).cross(pole).normalize();
    const y = new Vector3().crossVectors(pole, x);
    const axis = o!.turn && upright(o!.turn[0]!, o!.turn[1]!, o!.turn[2]!, new Vector3()).normalize();
    return [id as WorldId, { pole, x, y, axis }];
  }),
);

/** Point on a moon's orbit, `ahead` degrees further along than the moon itself. */
export function moonOffset(id: WorldId, days: number, out: Vector3, ahead = 0): Vector3 {
  const o = MOON_ORBITS[id]!;
  const f = frames.get(id)!;
  const swing = o.swing ? o.swing[0]! * Math.sin((o.swing[2]! * days + o.swing[1]!) * RAD) : 0;
  const peri = (o.peri[0]! + o.peri[1]! * days) * RAD;
  const M = wrap(o.L[0]! + o.L[1]! * days + swing + ahead) * RAD - peri;
  const E = eccentric(M, o.e);
  const px = o.a * (Math.cos(E) - o.e);
  const py = o.a * Math.sqrt(1 - o.e * o.e) * Math.sin(E);
  const [c, s] = [Math.cos(peri), Math.sin(peri)];
  out.set(0, 0, 0).addScaledVector(f.x, px * c - py * s).addScaledVector(f.y, px * s + py * c);
  return f.axis ? out.applyAxisAngle(f.axis, o.turn![3]! * days * RAD) : out;
}

/** Largest terms of Meeus, Astronomical Algorithms, chapter 47: D, M, M', F and millionths of a degree. */
const MOON_LON = [
  [0, 0, 1, 0, 6288774], [2, 0, -1, 0, 1274027], [2, 0, 0, 0, 658314], [0, 0, 2, 0, 213618], [0, 1, 0, 0, -185116], [0, 0, 0, 2, -114332], [2, 0, -2, 0, 58793],
  [2, -1, -1, 0, 57066], [2, 0, 1, 0, 53322], [2, -1, 0, 0, 45758], [0, 1, -1, 0, -40923], [1, 0, 0, 0, -34720], [0, 1, 1, 0, -30383], [2, 0, 0, -2, 15327],
  [0, 0, 1, 2, -12528], [0, 0, 1, -2, 10980], [4, 0, -1, 0, 10675], [0, 0, 3, 0, 10034], [4, 0, -2, 0, 8548],
] as const;
const MOON_LAT = [
  [0, 0, 0, 1, 5128122], [0, 0, 1, 1, 280602], [0, 0, 1, -1, 277693], [2, 0, 0, -1, 173237], [2, 0, -1, 1, 55413], [2, 0, -1, -1, 46271], [2, 0, 0, 1, 32573],
  [0, 0, 2, 1, 17198], [2, 0, 1, -1, 9266], [0, 0, 2, -1, 8822], [2, -1, 0, -1, 8216],
] as const;
const MOON_DIST = [
  [0, 0, 1, 0, -20905355], [2, 0, -1, 0, -3699111], [2, 0, 0, 0, -2955968], [0, 0, 2, 0, -569925], [2, 0, -2, 0, 246158], [2, -1, 0, 0, -204586], [2, 0, 1, 0, -170733],
  [2, -1, -1, 0, -152138], [0, 1, -1, 0, -129620], [1, 0, 0, 0, 108743], [0, 1, 1, 0, 104755], [0, 0, 1, -2, 79661],
] as const;

/** The Moon as seen from the centre of the Earth, in kilometres. */
export function lunarOffset(days: number, out: Vector3): Vector3 {
  const T = days / 36_525;
  const D = (297.8501921 + 445267.1114034 * T) * RAD;
  const M = (357.5291092 + 35999.0502909 * T) * RAD;
  const Mp = (134.9633964 + 477198.8675055 * T) * RAD;
  const F = (93.272095 + 483202.0175233 * T) * RAD;
  const E = 1 - 0.002516 * T;
  const add = (table: readonly (readonly [number, number, number, number, number])[], f: (x: number) => number) =>
    table.reduce((sum, [d, m, mp, ff, k]) => sum + k * (m ? E : 1) * f(d * D + m * M + mp * Mp + ff * F), 0);
  const precession = 1.396971 * T;
  const lon = (218.3164477 + 481267.88123421 * T + add(MOON_LON, Math.sin) / 1e6 - precession) * RAD;
  const lat = (add(MOON_LAT, Math.sin) / 1e6) * RAD;
  const r = 385_000.56 + add(MOON_DIST, Math.cos) / 1000;
  return upright(r * Math.cos(lat) * Math.cos(lon), r * Math.cos(lat) * Math.sin(lon), r * Math.sin(lat), out);
}

const equatorial = (raDeg: number, decDeg: number) => {
  const [ra, dec] = [raDeg * RAD, decDeg * RAD];
  const [x, y, z] = [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
  return upright(x, y * Math.cos(TILT) + z * Math.sin(TILT), -y * Math.sin(TILT) + z * Math.cos(TILT), new Vector3());
};
const basis = new Matrix4();
/** A globe's own axes: x to the prime meridian, y to the north pole. */
const stand = (toMeridian: Vector3, pole: Vector3, out: Quaternion) => out.setFromRotationMatrix(basis.makeBasis(toMeridian, pole, new Vector3().crossVectors(toMeridian, pole)));

function spun(s: readonly number[], days: number, out: Quaternion) {
  const T = days / 36_525;
  const [ra, dec, w] = [s[0]! + s[1]! * T, s[2]! + s[3]! * T, wrap(s[4]! + s[5]! * days) * RAD];
  const pole = equatorial(ra, dec);
  const node = equatorial(ra + 90, 0);
  const quarter = new Vector3().crossVectors(pole, node);
  return stand(node.multiplyScalar(Math.cos(w)).addScaledVector(quarter, Math.sin(w)), pole, out);
}

/** Positions (kilometres from the Sun) and orientations of every world at one moment. */
export class Motion {
  days = 0;
  private readonly positions = new Map(IDS.map((id) => [id, new Vector3()]));
  private readonly turns = new Map(IDS.map((id) => [id, new Quaternion()]));

  position = (id: WorldId): Vector3 => this.positions.get(id)!;
  orientation = (id: WorldId): Quaternion => this.turns.get(id)!;

  set(days: number): void {
    this.days = days;
    const true_ = days + CLOCK_LAG;
    const T = true_ / 36_525;
    for (const [id, el] of Object.entries(ELEMENTS)) {
      const [x, y, z] = orbit(el!, T);
      upright(x, y, z, this.position(id as WorldId)).multiplyScalar(AU_KM);
    }
    // The table gives the point the Earth and the Moon both circle.
    const moon = lunarOffset(true_, this.position('moon'));
    const earth = this.position('earth').addScaledVector(moon, -1 / 82.3);
    moon.add(earth);
    for (const id of Object.keys(MOON_ORBITS) as WorldId[]) moonOffset(id, true_, this.position(id)).add(this.position(WORLDS[id].parent!));
    const [x, y, z] = voyager1At(dateAt(days));
    upright(x, y, z, this.position('voyager1')).multiplyScalar(AU_KM);

    for (const id of IDS) {
      const { spin, parent } = WORLDS[id];
      const q = this.turns.get(id)!;
      if (spin) spun(spin, days, q);
      else if (id === 'moon') spun(lunarSpin(days), days, q);
      else if (parent && MOON_ORBITS[id]) this.lock(id, parent, true_, q);
    }
  }

  /** Moons that always show their planet the same face. */
  private lock(id: WorldId, parent: WorldId, days: number, out: Quaternion) {
    const toParent = this.position(parent).clone().sub(this.position(id)).normalize();
    const f = frames.get(id)!;
    const pole = f.pole.clone();
    if (f.axis) pole.applyAxisAngle(f.axis, MOON_ORBITS[id]!.turn![3]! * days * RAD);
    // By convention north is whichever pole lies above the plane of the solar system, except around Pluto.
    if (pole.y < 0 && id !== 'charon') pole.negate();
    pole.addScaledVector(toParent, -pole.dot(toParent)).normalize();
    stand(toParent, pole, out);
  }
}

/** The Moon nods and sways a little, so we see slightly more than half of it. */
function lunarSpin(days: number): readonly number[] {
  const e1 = (125.045 - 0.0529921 * days) * RAD;
  const e2 = (250.089 - 0.1059842 * days) * RAD;
  const e3 = (260.008 + 13.0120009 * days) * RAD;
  return [
    269.9949 - 3.8787 * Math.sin(e1) - 0.1204 * Math.sin(e2) + 0.07 * Math.sin(e3), 0.0031, 66.5392 + 1.5419 * Math.cos(e1) + 0.0239 * Math.cos(e2) - 0.0278 * Math.cos(e3), 0.013,
    38.3213 + 3.561 * Math.sin(e1) + 0.1208 * Math.sin(e2) - 0.0642 * Math.sin(e3), 13.17635815,
  ];
}

/** Longitude (east) and latitude, in degrees, of the spot where `target` stands overhead. */
export function facing(m: Motion, id: WorldId, target: Vector3) {
  const d = target.clone().sub(m.position(id)).applyQuaternion(m.orientation(id).clone().invert()).normalize();
  return { lon: Math.atan2(-d.z, d.x) / RAD, lat: Math.asin(d.y) / RAD };
}
export const subsolar = (m: Motion, id: WorldId) => facing(m, id, m.position('sun'));
