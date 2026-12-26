/** Finds the star whose light, arriving tonight, set out in the year you were born. */
export interface NearStar {
  name: string;
  proper: boolean;
  con: string;
  ly: number;
  ra: number;
  dec: number;
  mag: number;
}

export type BirthStar =
  | { kind: 'star'; star: NearStar; leftYear: number }
  | { kind: 'too-young'; nextYear: number }
  | { kind: 'out-of-range' };

export const OLDEST_YEAR = 1905;

const yearOf = (d: Date) => {
  const start = Date.UTC(d.getUTCFullYear(), 0, 1);
  return d.getUTCFullYear() + (d.getTime() - start) / (365.25 * 864e5);
};

export function findBirthStar(stars: NearStar[], birthYear: number, now: Date): BirthStar {
  const today = yearOf(now);
  if (!Number.isFinite(birthYear) || birthYear < OLDEST_YEAR || birthYear > Math.floor(today)) {
    return { kind: 'out-of-range' };
  }
  const nearest = stars.reduce((a, b) => (b.ly < a.ly ? b : a));
  // Aim for the middle of the birth year, since the month is unknown.
  const wanted = today - (birthYear + 0.5);
  if (wanted < nearest.ly - 0.6) return { kind: 'too-young', nextYear: Math.ceil(birthYear + 0.5 + nearest.ly) };

  let best = nearest;
  let bestCost = Infinity;
  for (const s of stars) {
    const miss = Math.abs(s.ly - wanted);
    // Accuracy first; brightness and a proper name break near ties.
    const cost = Math.max(0, miss - 0.6) * 4 + miss * 0.4 + Math.max(0, s.mag) * 0.22 + (s.proper ? 0 : 0.6);
    if (cost < bestCost) [best, bestCost] = [s, cost];
  }
  return { kind: 'star', star: best, leftYear: Math.floor(today - best.ly) };
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** Month in which the star stands highest at about nine in the evening. */
export function bestMonth(raDeg: number): string {
  const m = 8.72 + (raDeg / 15 - 21) / 2;
  return MONTHS[((Math.floor(m) % 12) + 12) % 12]!;
}

export function whereToLook(dec: number): string {
  if (dec > 55) return 'the Northern Hemisphere';
  if (dec < -55) return 'the Southern Hemisphere';
  if (dec > 30) return 'the Northern Hemisphere and the tropics';
  if (dec < -30) return 'the Southern Hemisphere and the tropics';
  return 'almost anywhere on Earth';
}
