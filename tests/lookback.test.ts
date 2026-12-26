import { describe, expect, it } from 'vitest';
import { chapterAge, spokenDuration, DAY, earthThen, formatLookback, lerpLookback, YEAR, unmakingAge } from '../src/core/lookback';

const text = (s: number) => {
  const f = formatLookback(s);
  return `${f.value} ${f.unit}`;
};

describe('formatLookback', () => {
  it.each([
    [0, '0.00 seconds'],
    [1.28, '1.28 seconds'],
    [59.94, '59.94 seconds'],
    [499, '8 min 19 s'],
    [4800, '1 hr 20 min'],
    [DAY * 1.0049, '24 hr 7 min'],
    [DAY * 12.4, '12 days'],
    [YEAR * 36.7, '36.7 years'],
    [YEAR * 6500, '6,500 years'],
    [YEAR * 26_670, '26,700 years'],
    [YEAR * 2.5e6, '2.50 million years'],
    [YEAR * 13.8e9, '13.80 billion years'],
  ])('%d s -> %s', (s, out) => expect(text(s)).toBe(out));

  it('never prints a rounded-up 60 seconds or 60 minutes', () => {
    expect(text(59.999)).toBe('1 min 0 s');
    expect(text(3599.8)).toBe('1 hr 0 min');
    expect(text(179.7)).toBe('3 min 0 s');
  });
});

describe('lerpLookback', () => {
  it('returns the ends exactly and moves geometrically between them', () => {
    expect(lerpLookback(1, 10_000, 0)).toBe(1);
    expect(lerpLookback(1, 10_000, 1)).toBe(10_000);
    expect(lerpLookback(1, 10_000, 0.5)).toBeCloseTo(100, 6);
  });
  it('can leave from zero', () => {
    expect(lerpLookback(0, 1.28, 0)).toBe(0);
    expect(lerpLookback(0, 1.28, 1)).toBe(1.28);
    expect(lerpLookback(0, 1.28, 0.5)).toBeGreaterThan(0);
  });
});

describe('earthThen', () => {
  it('names what was happening on Earth when the light left', () => {
    expect(earthThen(YEAR * 66.1e6)).toMatch(/dinosaurs/i);
    expect(earthThen(YEAR * 5e9)).toMatch(/no Earth/i);
    expect(earthThen(YEAR * 26_700)).toMatch(/cave/i);
  });
});

describe('unmakingAge', () => {
  const at = (local: number) => unmakingAge(local) / YEAR;
  it('only ever moves back in time', () => {
    for (let t = 0.01; t <= 1; t += 0.01) expect(at(t)).toBeGreaterThanOrEqual(at(t - 0.01));
  });
  it('leaves from Andromeda and arrives at the first light', () => {
    expect(at(0)).toBeCloseTo(2.5e6, 0);
    expect(at(1)).toBeCloseTo(13.8e9, 0);
  });
  it('agrees with what each line on screen claims', () => {
    expect(at(0.49)).toBeGreaterThanOrEqual(4.6e9); // "there is no Earth. No Sun."
    expect(at(0.67)).toBeGreaterThanOrEqual(13.5e9); // "Then no galaxies."
    expect(at(0.79)).toBeLessThan(13.7e9);
    expect(at(0.83)).toBeGreaterThanOrEqual(13.7e9); // "Then no stars."
    expect(earthThen(unmakingAge(0.7))).toMatch(/no Earth/i);
    expect(earthThen(unmakingAge(0.84))).toMatch(/no stars/i);
  });
});

describe('chapterAge', () => {
  // The page's own order: Observatory, Moon, Sun, Saturn, Voyager, birthday, pillars, black hole, Andromeda, unmaking, first light, home.
  const ages = [0, 1.3, 495, 4900, 86_300, 36.7 * YEAR, 6500 * YEAR, 26_670 * YEAR, 2.5e6 * YEAR, 13.79e9 * YEAR, 13.8e9 * YEAR, 0];
  const at = (index: number, local: number) => Math.max(0.01, chapterAge(ages, 9, index, local));

  it.each(ages.slice(1).map((_, i) => i))('does not jump between chapter %i and the next', (i) => {
    expect(Math.abs(Math.log10(at(i, 1) / at(i + 1, 0)))).toBeLessThan(0.01);
  });

  it('only falls once on the way home', () => {
    const way = [10, 11].flatMap((i) => Array.from({ length: 101 }, (_, k) => at(i, k / 100)));
    const from = way.indexOf(Math.max(...way));
    expect(way.slice(from).every((age, k, rest) => !k || age <= rest[k - 1]!)).toBe(true);
    expect(way.at(-1)).toBe(0.01);
  });

  it('holds each age while its chapter is on stage', () => {
    for (const i of [0, 1, 4, 8, 10]) expect(chapterAge(ages, 9, i, 0.5)).toBe(ages[i]);
  });
});

describe('spokenDuration', () => {
  it.each([
    [495, '8 minutes'],
    [4900, '82 minutes'],
    [7190, '2 hours'],
    [9000, '2 hours 30 min'],
    [86_385, '24 hours'],
  ])('says %i seconds as %s', (s, text) => expect(spokenDuration(s)).toBe(text));
});
