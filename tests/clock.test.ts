import { describe, expect, it } from 'vitest';
import { Clock, PACES } from '../src/solar/clock';
import { FIRST_DAY, LAST_DAY } from '../src/solar/motion';

describe('the clock', () => {
  it('runs in real time to begin with', () => {
    const c = new Clock(100);
    c.tick(43.2);
    expect((c.days - 100) * 86_400).toBeCloseTo(43.2, 3);
    expect(c.pace.label).toBe('Real time');
  });
  it('runs faster, slower and backwards', () => {
    const c = new Clock(100);
    c.level = PACES.findIndex((p) => p.label === '1 day a second');
    c.tick(2);
    expect(c.days).toBeCloseTo(102, 6);
    c.level = -c.level;
    c.tick(3);
    expect(c.days).toBeCloseTo(99, 6);
    expect(c.pace.label).toBe('1 day a second, backwards');
  });
  it('stops at the edges of what the orbits are good for, and drops to real time', () => {
    const c = new Clock(LAST_DAY - 5);
    c.level = PACES.length - 1;
    c.tick(1);
    expect(c.days).toBe(LAST_DAY);
    expect(c.level).toBe(0);
    expect(c.iso).toBe('2049-12-31');
    c.days = FIRST_DAY + 1;
    c.level = 1 - PACES.length;
    c.tick(1);
    expect(c.days).toBe(FIRST_DAY);
    expect(c.level).toBe(0);
  });
  it('jumps to a date typed by hand, and ignores what is not one', () => {
    const c = new Clock(100);
    expect(c.jump('1969-07-20')).toBe(true);
    expect(c.iso).toBe('1969-07-20');
    expect(c.jump('')).toBe(false);
    expect(c.jump('1492-10-12')).toBe(false);
    expect(c.iso).toBe('1969-07-20');
  });
  it('keeps the levels within the ones there are', () => {
    const c = new Clock(100);
    c.level = 99;
    expect(c.level).toBe(PACES.length - 1);
    c.level = -99;
    expect(c.level).toBe(1 - PACES.length);
  });
});
