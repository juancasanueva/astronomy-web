import { dateAt, daysAt, FIRST_DAY, LAST_DAY } from './motion';

const DAY = 86_400;
/** Seconds that pass on the page's clock for each real one. */
export const PACES: readonly { rate: number; label: string }[] = [
  { rate: 1, label: 'Real time' },
  { rate: 60, label: '1 minute a second' },
  { rate: 600, label: '10 minutes a second' },
  { rate: 3600, label: '1 hour a second' },
  { rate: 6 * 3600, label: '6 hours a second' },
  { rate: DAY, label: '1 day a second' },
  { rate: 7 * DAY, label: '1 week a second' },
  { rate: 30.4375 * DAY, label: '1 month a second' },
  { rate: 365.25 * DAY, label: '1 year a second' },
];

/** The moment being shown, and how fast it moves. */
export class Clock {
  private pick = 0;

  constructor(public days = daysAt(new Date())) {}

  get level() {
    return this.pick;
  }
  /** Position in PACES; negative runs backwards. */
  set level(n: number) {
    const most = PACES.length - 1;
    this.pick = Math.max(-most, Math.min(most, Math.round(n)));
  }

  get pace() {
    const p = PACES[Math.abs(this.pick)]!;
    return this.pick < 0 ? { rate: -p.rate, label: `${p.label}, backwards` } : p;
  }

  tick(seconds: number) {
    const next = this.days + (seconds * this.pace.rate) / DAY;
    this.days = Math.max(FIRST_DAY, Math.min(LAST_DAY, next));
    if (next !== this.days) this.pick = 0;
  }

  now() {
    this.days = daysAt(new Date());
    this.pick = 0;
  }

  /** Goes to a famous moment and lets time run at a chosen pace. */
  visit(when: Date, level = 0) {
    this.days = Math.max(FIRST_DAY, Math.min(LAST_DAY, daysAt(when)));
    this.level = level;
  }

  get date() {
    return dateAt(this.days);
  }

  get iso() {
    return this.date.toISOString().slice(0, 10);
  }

  /** Moves to a day typed as year-month-day, keeping the time of day. */
  jump(iso: string): boolean {
    const day = daysAt(new Date(`${iso}T00:00Z`));
    if (!(day >= FIRST_DAY && day < LAST_DAY)) return false;
    const time = this.days + 0.5 - Math.floor(this.days + 0.5);
    this.days = Math.min(LAST_DAY, day + time);
    return true;
  }
}
