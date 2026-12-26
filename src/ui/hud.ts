import { earthThen, formatLookback, lerpLookback, unmakingAge, YEAR } from '../core/lookback';
import type { Location } from '../core/timeline';

const OLDEST = Math.log10(13.8e9 * YEAR);

/** The counter, what Earth was doing, and the spectrum that doubles as the chapter list. */
export class Hud {
  private readonly root = document.querySelector<HTMLElement>('.hud')!;
  private readonly value = this.root.querySelector('b')!;
  private readonly unit = this.root.querySelector('i')!;
  private readonly event = this.root.querySelector('.hud__event')!;
  private readonly links: HTMLAnchorElement[] = [];
  private current = -1;

  /** `ages` holds one lookback time per chapter, in seconds. */
  constructor(private readonly sections: HTMLElement[], private readonly ages: number[]) {
    const list = this.root.querySelector('ol')!;
    sections.forEach((s, i) => {
      const li = document.createElement('li');
      li.style.setProperty('--x', `${this.position(i) * 100}%`);
      const a = document.createElement('a');
      a.href = `#${s.id}`;
      a.innerHTML = `<span>${s.dataset.name}</span>`;
      li.append(a);
      list.append(li);
      this.links.push(a);
    });
  }

  private position(i: number) {
    return 0.012 + (i / (this.sections.length - 1)) * 0.976;
  }

  /** Returns how far back we are, 0 to 1 on a logarithmic scale. */
  update({ index, local }: Location, warp: number): number {
    // The number holds still while a chapter is on stage and runs during the approach to the next one.
    const next = Math.min(index + 1, this.ages.length - 1);
    const prev = Math.max(index - 1, 0);
    let age: number;
    if (this.sections[index]!.id === 'unmaking') age = unmakingAge(local);
    else if (local > 0.86) age = lerpLookback(this.ages[index]!, this.ages[next]!, (local - 0.86) * 3.57);
    else if (local < 0.12) age = lerpLookback(this.ages[prev]!, this.ages[index]!, 0.5 + local * 4.17);
    else age = this.ages[index]!;
    if (index === 0 && local < 0.86) age = 0;
    if (index === this.ages.length - 1) age = local < 0.12 ? this.ages[prev]! * (1 - local * 8.3) ** 12 : 0;

    const f = formatLookback(age);
    this.value.textContent = f.value;
    this.unit.textContent = f.unit;
    this.event.textContent = age < 0.02 ? 'You are reading this.' : earthThen(age);
    const p = this.position(index) + local * (index < this.ages.length - 1 ? this.position(index + 1) - this.position(index) : 0);
    this.root.style.setProperty('--p', `${(p * 100).toFixed(2)}%`);
    const red = Math.max(0, Math.log10(Math.max(age, 1)) / OLDEST);
    document.documentElement.style.setProperty('--stretch', `${(60 + 90 * red ** 1.25).toFixed(1)}%`);
    this.root.style.opacity = String(1 - warp * 0.25);
    if (index !== this.current) {
      this.links[this.current]?.removeAttribute('aria-current');
      this.links[index]?.setAttribute('aria-current', 'step');
      this.current = index;
    }
    return red;
  }
}
