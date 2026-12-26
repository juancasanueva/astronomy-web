import { describe, expect, it } from 'vitest';
import { bestMonth, findBirthStar, type NearStar, whereToLook } from '../src/core/birthstar';
import stars from '../src/data/near-stars.json';

const list = stars as NearStar[];
const now = new Date('2026-12-26T00:00Z');

describe('findBirthStar', () => {
  it('finds light within two years of every birth year from 1920 to 2016', () => {
    for (let y = 1920; y <= 2016; y++) {
      const r = findBirthStar(list, y, now);
      expect(r.kind, String(y)).toBe('star');
      if (r.kind === 'star') expect(Math.abs(r.leftYear - y), `${y} ${r.star.name}`).toBeLessThanOrEqual(2);
    }
  });
  it('gives Arcturus to someone born in 1990', () => {
    const r = findBirthStar(list, 1990, now);
    expect(r.kind === 'star' && r.star.name).toBe('Arcturus');
  });
  it('says no star is near enough for a child born in 2024', () => {
    expect(findBirthStar(list, 2024, now).kind).toBe('too-young');
  });
  it('rejects years outside its range', () => {
    expect(findBirthStar(list, 2030, now).kind).toBe('out-of-range');
    expect(findBirthStar(list, 1700, now).kind).toBe('out-of-range');
    expect(findBirthStar(list, Number.NaN, now).kind).toBe('out-of-range');
  });
});

describe('where to look', () => {
  it('knows the evening season', () => {
    expect(bestMonth(279.23)).toBe('August'); // Vega
    expect(bestMonth(101.29)).toBe('February'); // Sirius
  });
  it('knows which hemisphere sees it', () => {
    expect(whereToLook(-60.8)).toMatch(/south/i);
    expect(whereToLook(89)).toMatch(/north/i);
    expect(whereToLook(5)).toMatch(/almost anywhere/i);
  });
});
