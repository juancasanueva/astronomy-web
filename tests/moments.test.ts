import { expect, test } from 'vitest';
import { daysAt, facing, Motion } from '../src/solar/motion';
import type { WorldId } from '../src/solar/worlds';

const at = (iso: string) => {
  const m = new Motion();
  m.set(daysAt(new Date(iso)));
  return m;
};
const apart = (m: Motion, a: WorldId, b: WorldId) => (m.position(a).clone().sub(m.position('earth')).angleTo(m.position(b).clone().sub(m.position('earth'))) * 180) / Math.PI;

test('the Moon’s shadow crosses Egypt on 2 August 2027', () => {
  const m = at('2027-08-02T10:07Z');
  const way = m.position('moon').clone().normalize();
  const w = m.position('moon').clone().sub(m.position('earth'));
  const b = w.dot(way);
  const hit = m.position('moon').clone().addScaledVector(way, -b - Math.sqrt(b * b - w.lengthSq() + 6378.1 ** 2));
  const { lon, lat } = facing(m, 'earth', hit);
  expect(Math.abs(lon - 33.2)).toBeLessThan(1);
  expect(Math.abs(lat - 25.5)).toBeLessThan(1);
});

test('the Moon is deep in the Earth’s shadow on 31 December 2028', () => {
  expect(180 - apart(at('2028-12-31T16:52Z'), 'moon', 'sun')).toBeLessThan(0.4);
});

test('Venus and Mercury cross the Sun when they did', () => {
  expect(apart(at('2012-06-06T01:29Z'), 'venus', 'sun')).toBeCloseTo(0.154, 2);
  expect(apart(at('2019-11-11T15:20Z'), 'mercury', 'sun')).toBeLessThan(0.03);
});

test('three moons shade Jupiter at once on 24 January 2015', () => {
  const m = at('2015-01-24T06:05Z');
  const sunward = m.position('jupiter').clone().normalize();
  for (const id of ['io', 'europa', 'callisto'] as const) {
    const q = m.position(id).clone().sub(m.position('jupiter'));
    const along = q.dot(sunward);
    expect(along).toBeLessThan(0);
    expect(Math.sqrt(q.lengthSq() - along * along)).toBeLessThan(71_492);
  }
});
