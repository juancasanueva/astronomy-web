/** Lookback time: how long ago the light in front of you set out. Everything is in seconds. */
export const DAY = 86_400;
export const YEAR = 365.25 * DAY;

export interface Lookback {
  value: string;
  unit: string;
}

const group = (n: number) => Math.round(n).toLocaleString('en-US');
const significant = (n: number, digits: number) => {
  const p = 10 ** Math.max(0, Math.floor(Math.log10(n)) + 1 - digits);
  return Math.round(n / p) * p;
};
const decimals = (n: number) => n.toFixed(n < 100 ? 2 : 0);

export function formatLookback(s: number): Lookback {
  if (s < 59.995) return { value: s.toFixed(2), unit: 'seconds' };
  if (s < 3599.5) {
    const t = Math.round(s);
    return { value: `${Math.floor(t / 60)} min`, unit: `${t % 60} s` };
  }
  if (s < 2 * DAY) {
    const m = Math.round(s / 60);
    return { value: `${Math.floor(m / 60)} hr`, unit: `${m % 60} min` };
  }
  if (s < YEAR) return { value: group(s / DAY), unit: 'days' };
  const y = s / YEAR;
  if (y < 100) return { value: y.toFixed(1), unit: 'years' };
  if (y < 1e4) return { value: group(y), unit: 'years' };
  if (y < 999_500) return { value: group(significant(y, 3)), unit: 'years' };
  if (y < 999.5e6) return { value: decimals(y / 1e6), unit: 'million years' };
  return { value: decimals(y / 1e9), unit: 'billion years' };
}

/** Moves geometrically, so each stretch of scroll covers the same number of powers of ten. */
export function lerpLookback(a: number, b: number, t: number): number {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const floor = 0.01;
  const from = Math.max(a, floor);
  return from * (Math.max(b, floor) / from) ** t;
}

/** Where the cosmic web chapter stands at each point of the scroll, matched to the lines on screen. */
const UNMAKING: ReadonlyArray<readonly [local: number, years: number]> = [
  [0, 2.5e6], [0.08, 3e7], [0.24, 6e8], [0.44, 3.4e9], [0.49, 4.7e9], [0.62, 1.05e10], [0.67, 1.355e10], [0.79, 1.364e10], [0.83, 1.371e10],
  [0.96, 1.3795e10], [1, 1.38e10],
];

export function unmakingAge(local: number): number {
  const i = Math.max(1, UNMAKING.findIndex(([at]) => local <= at));
  const [[t0, a], [t1, b]] = [UNMAKING[i - 1]!, UNMAKING[i]!];
  return lerpLookback(a * YEAR, b * YEAR, (local - t0) / (t1 - t0));
}

/** What the counter shows: `ages` holds one lookback per chapter, and `unmaking` is the chapter that follows its own table. */
export function chapterAge(ages: readonly number[], unmaking: number, index: number, local: number): number {
  const home = ages.length - 1;
  const age = ages[index]!;
  if (index === unmaking) return unmakingAge(local);
  if (index === home) return local < 0.12 ? ages[home - 1]! * (1 - local / 0.12) ** 12 : 0;
  // The number holds still while a chapter is on stage. Half the way to the next one runs at the end of a chapter and half
  // at the start of the following one, except beside the table, which has its own ends, and before the fall home.
  if (local > 0.86 && index + 1 !== unmaking && index + 1 !== home) return lerpLookback(age, ages[index + 1]!, ((local - 0.86) / 0.14) * 0.5);
  if (local < 0.12 && index > 0 && index - 1 !== unmaking) return lerpLookback(ages[index - 1]!, age, 0.5 + (local / 0.12) * 0.5);
  return age;
}

/** A duration in words, to the minute. */
export function spokenDuration(s: number): string {
  const minutes = Math.round(s / 60);
  if (minutes < 90) return `${minutes} minutes`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h} hour${h > 1 ? 's' : ''}${m ? ` ${m} min` : ''}`;
}

const THEN: ReadonlyArray<readonly [years: number, text: string]> = [
  [60 / 31_557_600, 'You blinked.'],
  [3600 / 31_557_600, 'Two songs ago.'],
  [0.9 / 365.25, 'One film ago.'],
  [3 / 365.25, 'This time yesterday.'],
  [1, 'Some time in the past year.'],
  [130, 'Within one human lifetime.'],
  [600, 'The telescope is a new invention.'],
  [2_200, 'Empires rise and fall.'],
  [5_000, 'The pyramids are going up.'],
  [8_000, 'Nobody has invented the wheel.'],
  [15_000, 'The last ice age is ending.'],
  [45_000, 'People are painting caves by firelight.'],
  [320_000, 'We share the planet with Neanderthals.'],
  [3.4e6, 'Our ancestors are chipping stone tools.'],
  [66e6, 'Mammals are taking over.'],
  [235e6, 'Dinosaurs walk the Earth.'],
  [540e6, 'Life is crawling out of the sea.'],
  [3.7e9, 'Life is a film of microbes.'],
  [4.54e9, 'Earth is young, molten and empty.'],
  [13.7e9, 'There is no Earth yet, and no Sun.'],
  [13.79e9, 'There are no stars yet.'],
];

export function earthThen(seconds: number): string {
  const y = seconds / YEAR;
  return THEN.find(([limit]) => y < limit)?.[1] ?? 'There is no darkness yet. Everything glows.';
}
