import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { WORLDS, type WorldId } from '../src/solar/worlds';
import { daysAt, facing, Motion, subsolar } from '../src/solar/motion';

const at = (iso: string) => daysAt(new Date(iso));
/** The JPL tables below run on atomic time, 69.2 seconds ahead of the clock. */
const atomic = (iso: string) => at(iso) - 69.2 / 86_400;
/** JPL Horizons prints x and y in the ecliptic and z to its north; the page keeps north up. */
const jpl = ([x, y, z]: readonly number[]) => new Vector3(x, z, -y!);
const apart = (a: Vector3, b: Vector3) => (a.angleTo(b) * 180) / Math.PI;

// Kilometres from the Sun, from JPL Horizons.
const PLANETS: Record<string, Partial<Record<WorldId, readonly number[]>>> = {
  '1900-01-01T00:00Z': {
    mercury: [-57951015, -24332789, 3349521], venus: [104696702, -28974192, -6439748], earth: [-29453956, 144115461, 32005], mars: [65130016, -202332860, -5846244],
    jupiter: [-451193223, -667235481, 12836159], saturn: [-54897380, -1504708217, 28660663], uranus: [-969283005, -2670837230, 2657469], neptune: [226622345, 4461841893, -97106108],
    pluto: [1540431634, 6753704838, -1168941164],
  },
  '2026-12-27T00:00Z': {
    mercury: [-6494022, -69181244, -5058180], venus: [-73693923, 78056849, 5324843], earth: [-12440624, 146596049, -9144], mars: [-145321796, 198176627, 7716260],
    jupiter: [-593268677, 533578881, 11057137], saturn: [1365671430, 335043541, -60197203], uranus: [1289897001, 2604035682, -7053620], neptune: [4461223016, 247476108, -107904700],
    pluto: [3021413586, -4379789451, -405210780],
  },
  '2049-06-15T00:00Z': {
    mercury: [53862249, -12581261, -5965447], venus: [83694171, -69483050, -5786655], earth: [-16751694, -151012245, 17260], mars: [-78593798, 228008993, 6702729],
    jupiter: [-141741532, 760195656, -9486], saturn: [571607247, -1383892668, 1208268], uranus: [-2636499277, 728751899, 36835867], neptune: [2679124089, 3563742926, -135126076],
    pluto: [5560963677, -2326639643, -1359519660],
  },
};
// Kilometres from their planet on 27 December 2026.
const MOONS: Partial<Record<WorldId, readonly number[]>> = {
  moon: [-262212, 251326, 2743], phobos: [-8219, -2902, 3796], io: [-355300, 230464, 3237], europa: [415595, 525829, 23984], ganymede: [-107442, 1065589, 39166],
  callisto: [754070, -1720872, -43764], mimas: [-140594, 110130, -47196], titan: [-1240323, -89685, 169609], miranda: [-89139, 39012, 85747], triton: [113163, 291413, 167631],
  charon: [-14363, -12038, 5737],
};

/** Two moons are nudged by their neighbours more than one ellipse can follow. In degrees. */
const LOOSE: Partial<Record<string, number>> = { mimas: 2, miranda: 1.6 };

describe('where the worlds are', () => {
  for (const [date, bodies] of Object.entries(PLANETS)) {
    it(`planets agree with JPL on ${date.slice(0, 10)}`, () => {
      const m = new Motion();
      m.set(atomic(date));
      for (const [id, p] of Object.entries(bodies)) {
        const want = jpl(p);
        const got = m.position(id as WorldId);
        expect(apart(got, want), id).toBeLessThan(0.35);
        expect(Math.abs(got.length() / want.length() - 1), id).toBeLessThan(0.005);
      }
    });
  }
  it('moons agree with JPL', () => {
    const m = new Motion();
    m.set(atomic('2026-12-27T00:00Z'));
    for (const [id, p] of Object.entries(MOONS)) {
      const parent = WORLDS[id as WorldId].parent as WorldId;
      const got = m.position(id as WorldId).clone().sub(m.position(parent));
      expect(apart(got, jpl(p)), id).toBeLessThan(LOOSE[id] ?? 0.8);
      expect(Math.abs(got.length() / jpl(p).length() - 1), id).toBeLessThan(0.01);
    }
  });
  it('every world has a place, and moons stay outside their planet', () => {
    const m = new Motion();
    m.set(at('1801-01-01T00:00Z'));
    for (const w of Object.values(WORLDS)) {
      const p = m.position(w.id);
      expect([p.x, p.y, p.z].every(Number.isFinite), w.id).toBe(true);
      if (w.parent && w.parent !== 'sun') expect(p.distanceTo(m.position(w.parent)), w.id).toBeGreaterThan(WORLDS[w.parent].radius + w.radius);
    }
  });
});

describe('which way the worlds face', () => {
  it('at noon in Greenwich the Sun stands over the Greenwich meridian', () => {
    const m = new Motion();
    m.set(at('2026-04-15T12:00Z')); // the day clocks and the Sun agree
    const s = subsolar(m, 'earth');
    expect(Math.abs(s.lon)).toBeLessThan(0.6);
    expect(s.lat).toBeCloseTo(9.7, 0);
  });
  it('six hours later it stands over New Orleans', () => {
    const m = new Motion();
    m.set(at('2026-04-15T18:00Z'));
    expect(Math.abs(subsolar(m, 'earth').lon + 90)).toBeLessThan(0.6);
  });
  it('at the June solstice it stands over the Tropic of Cancer', () => {
    const m = new Motion();
    m.set(at('2026-06-21T08:24Z'));
    expect(subsolar(m, 'earth').lat).toBeCloseTo(23.44, 1);
  });
  it('the Moon keeps one face towards the Earth, give or take its wobble', () => {
    const m = new Motion();
    for (let d = 0; d < 60; d += 3) {
      m.set(at('2026-01-01T00:00Z') + d);
      const f = facing(m, 'moon', m.position('earth'));
      expect(Math.hypot(f.lon, f.lat)).toBeLessThan(11);
    }
  });
  it('locked moons face their planet', () => {
    const m = new Motion();
    m.set(at('2026-12-27T00:00Z'));
    for (const id of ['io', 'titan', 'triton', 'miranda', 'charon'] as const) {
      const f = facing(m, id, m.position(WORLDS[id].parent as WorldId));
      expect(Math.hypot(f.lon, f.lat), id).toBeLessThan(1);
    }
  });
});
