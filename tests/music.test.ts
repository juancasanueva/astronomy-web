import { describe, expect, it } from 'vitest';
import { Motion } from '../src/solar/motion';
import { choir, Laps, notes, speedOf } from '../src/solar/music';
import type { WorldId } from '../src/solar/worlds';

/** Rings heard while the clock runs from one day to another, 60 pictures a second. */
function listen(ids: WorldId[], from: number, days: number, rate: number) {
  const m = new Motion();
  const laps = new Laps();
  const heard: Partial<Record<WorldId, number>> = {};
  const step = rate / 86_400 / 60;
  for (let i = 0; Math.abs(i * step) <= days; i++) {
    m.set(from + i * step);
    for (const id of laps.passed(m, ids, from + i * step, rate, 1 / 60)) heard[id] = (heard[id] ?? 0) + 1;
  }
  return heard;
}

describe('the music of the orbits', () => {
  it('lets the moons of Jupiter keep their rhythm of four to two to one', () => {
    const heard = listen(choir('io'), 9000, 7.155 * 8, 86_400);
    expect(heard.ganymede).toBe(8);
    expect(heard.europa).toBeGreaterThanOrEqual(16);
    expect(heard.europa).toBeLessThanOrEqual(17);
    expect(heard.io).toBeGreaterThanOrEqual(32);
    expect(heard.io).toBeLessThanOrEqual(33);
  });
  it('rings for Earth once a year, also when time runs backwards', () => {
    expect(listen(['earth'], 9000, 365.25 * 3 + 5, 30 * 86_400).earth).toBe(3);
    expect(listen(['earth'], 9000, 365.25 * 3 + 5, -30 * 86_400).earth).toBe(3);
  });
  it('stays silent when the clock leaps to another date', () => {
    const m = new Motion();
    const laps = new Laps();
    for (let i = 0; i < 40; i++) {
      m.set(i * 100);
      expect(laps.passed(m, choir('sun'), i * 100, 1, 1 / 60)).toEqual([]);
    }
  });
  it('gives faster worlds higher notes, a major third between the locked moons', () => {
    const jovian = notes(choir('jupiter'));
    expect(jovian.get('io')! / jovian.get('europa')!).toBeCloseTo(2 ** (1 / 3), 1);
    expect(jovian.get('europa')! / jovian.get('ganymede')!).toBeCloseTo(2 ** (1 / 3), 1);
    expect(speedOf('earth')).toBeCloseTo(29.78, 1);
    expect(speedOf('moon')).toBeCloseTo(1.02, 1);
    expect(speedOf('io')).toBeCloseTo(17.33, 1);
    const planets = [...notes(choir('sun')).values()];
    expect(planets).toHaveLength(10);
    expect(planets).toEqual([...planets].sort((a, b) => b - a));
    expect(Math.min(...planets)).toBeGreaterThan(80);
  });
  it('has the planets sing where a world has no moons', () => {
    expect(choir('venus')).toContain('jupiter');
    expect(choir('titan')).not.toContain('jupiter');
    expect(choir('titan')).toContain('mimas');
  });
});
