import { describe, expect, it } from 'vitest';
import { Leap, horizonAt } from '../src/solar/leap';
import { GRAVITY, SOILS } from '../src/solar/soils';
import { pickSite } from '../src/solar/site';
import { Terrain } from '../src/solar/terrain';
import { Motion } from '../src/solar/motion';
import { WORLDS, type WorldId } from '../src/solar/worlds';
import { Vector3 } from 'three';

const at = (iso: string) => {
  const m = new Motion();
  m.set((Date.parse(iso) - Date.UTC(2000, 0, 1, 12)) / 86_400_000);
  return m;
};
const up = (m: Motion, id: WorldId, place: Vector3) => place.clone().applyQuaternion(m.orientation(id));
const height = (m: Motion, id: WorldId, place: Vector3, of: WorldId) =>
  (Math.asin(m.position(of).clone().sub(m.position(id)).normalize().dot(up(m, id, place))) * 180) / Math.PI;

describe('jumping', () => {
  const fly = (g: number, radius: number) => {
    const l = new Leap(g, radius);
    l.jump();
    let [top, time] = [0, 0];
    while (l.airborne && time < 5000) {
      l.tick(1 / 60);
      top = Math.max(top, l.height);
      time += 1 / 60;
    }
    return { top, time };
  };
  it('lifts you 46 cm on Earth and 2.8 m on the Moon', () => {
    expect(fly(9.81, 6.4e6).top).toBeCloseTo(0.459, 2);
    expect(fly(1.625, 1.737e6).top).toBeCloseTo(2.77, 1);
  });
  it('lasts most of a minute on Enceladus', () => {
    const { top, time } = fly(GRAVITY.enceladus!, 252_100);
    expect(top).toBeGreaterThan(38);
    expect(top).toBeLessThan(42);
    expect(time).toBeGreaterThan(50);
    expect(time).toBeLessThan(56);
  });
  it('says how long until you land', () => {
    const l = new Leap(1.625, 1.737e6);
    l.jump();
    const all = l.left;
    expect(all).toBeCloseTo((2 * 3) / 1.625, 1);
    for (let i = 0; i < 60; i++) l.tick(1 / 60);
    expect(l.left).toBeCloseTo(all - 1, 1);
  });
  it('cannot start in mid-air, and a long pause does not bury you', () => {
    const l = new Leap(1.6, 1.7e6);
    l.jump();
    l.tick(0.5);
    const h = l.height;
    l.jump();
    l.tick(0);
    expect(l.height).toBeCloseTo(h, 6);
    l.tick(500);
    expect(l.height).toBe(0);
    expect(l.airborne).toBe(false);
  });
  it('follows a faster clock, but always leaves time to look around', () => {
    const last = (g: number, radius: number, rate: number) => {
      const l = new Leap(g, radius);
      l.jump();
      let t = 0;
      for (; l.airborne; t += 0.01) l.tick(0.01 * l.hurry(rate));
      return t;
    };
    expect(last(3.73, 3.39e6, 3600)).toBeCloseTo(last(3.73, 3.39e6, 1), 5);
    expect(last(0.0057, 1.1e4, 1)).toBeGreaterThan(1000);
    expect(last(0.0057, 1.1e4, 60)).toBeLessThan(25);
    expect(last(0.0057, 1.1e4, -86400)).toBeCloseTo(6, 0);
  });
});

it('the horizon is 2.4 km away on the Moon and under 200 m on Phobos', () => {
  expect(horizonAt(1737.4, 1.7)).toBeCloseTo(2430, -1);
  expect(horizonAt(11.1, 1.7)).toBeLessThan(200);
});

describe('landing sites', () => {
  const dates = ['2026-12-27T19:00Z', '1986-01-24T18:00Z', '2041-06-02T03:00Z'];
  for (const id of Object.keys(SOILS) as WorldId[]) {
    it(`${id}: the Sun is up`, () => {
      for (const iso of dates) {
        const m = at(iso);
        const s = pickSite(m, id);
        const el = height(m, id, s.place, 'sun');
        expect(el, iso).toBeGreaterThan(2.9);
        expect(el, iso).toBeLessThan(65);
      }
    });
  }
  for (const id of ['moon', 'phobos', 'io', 'europa', 'enceladus', 'mimas', 'iapetus', 'miranda', 'triton', 'charon', 'pluto'] as WorldId[]) {
    it(`${id}: its companion stands clear of the horizon`, () => {
      for (const iso of dates) {
        const m = at(iso);
        const s = pickSite(m, id);
        const companion = id === 'pluto' ? 'charon' : WORLDS[id].parent!;
        const el = height(m, id, s.place, companion);
        expect(el, iso).toBeGreaterThan(2);
        expect(el, iso).toBeLessThan(50);
      }
    });
  }
});

describe('terrain', () => {
  const t = new Terrain(SOILS.moon!.relief, 1_737_400, 7);
  it('is level where you stand', () => {
    expect(t.height(0, 0)).toBeCloseTo(0, 6);
    for (const [x, z] of [[1, 0], [0, 1.5], [-2, 1]] as const) expect(Math.abs(t.height(x, z))).toBeLessThan(0.6);
  });
  it('is the same every time for the same seed, and differs for another', () => {
    const again = new Terrain(SOILS.moon!.relief, 1_737_400, 7);
    expect(again.height(812, -345)).toBe(t.height(812, -345));
    expect(new Terrain(SOILS.moon!.relief, 1_737_400, 8).height(812, -345)).not.toBe(t.height(812, -345));
  });
  it('falls away with the curve of the world', () => {
    expect(t.drop(2430)).toBeCloseTo(1.7, 2);
    expect(new Terrain(SOILS.phobos!.relief, 11_100, 1).drop(400)).toBeGreaterThan(7);
  });
  it('builds a mesh without holes and with normals pointing up', () => {
    const m = t.mesh(48, 60);
    expect(m.position.every(Number.isFinite)).toBe(true);
    expect(m.normal.every(Number.isFinite)).toBe(true);
    for (let i = 1; i < m.normal.length; i += 3) expect(m.normal[i]).toBeGreaterThan(0);
    expect(Math.max(...m.index)).toBeLessThan(m.position.length / 3);
  });
  it('knows which way hills hide the Sun', () => {
    const m = t.mesh(48, 60);
    // horizons are angles: never straight up, never far below level
    expect(Math.min(...m.shade)).toBeGreaterThan(-0.8);
    expect(Math.max(...m.shade)).toBeLessThan(1.5);
    expect(m.skyline.length).toBe(60);
  });
});
