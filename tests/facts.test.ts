import { expect, test } from 'vitest';
import html from '../solar-system.html?raw';
import { horizonAt, Leap } from '../src/solar/leap';
import { GRAVITY } from '../src/solar/soils';
import { WORLDS, type WorldId } from '../src/solar/worlds';

const cards = [...html.matchAll(/<article class="world" id="(\w+)">([\s\S]*?)<\/article>/g)].map((m) => [m[1] as WorldId, m[2]!] as const);
const fact = (card: string, name: string) => card.match(new RegExp(`<dt>${name}</dt><dd>([^<]*)`))?.[1];
/** Number and size of the last printed digit. */
const read = (text: string) => {
  const n = text.replace(/,/g, '').match(/[\d.]+/)![0];
  return { value: Number(n), step: 10 ** -(n.split('.')[1]?.length ?? 0) };
};

test.each(cards.filter(([, c]) => c.includes('class="ground"')))('%s: the printed horizon and jump follow from its size and gravity', (id, card) => {
  const near = (name: string, real: number) => {
    const { value, step } = read(fact(card, name)!);
    // whole numbers may be rounded to two figures
    expect(Math.abs(value - real), `${name}: ${fact(card, name)}, worked out ${real}`).toBeLessThanOrEqual(Math.max(step * 0.51, value * 0.035));
  };
  const leap = new Leap(GRAVITY[id]!, WORLDS[id].radius * 1000);
  leap.jump();
  const seconds = leap.left;
  let top = 0;
  while (leap.airborne) {
    leap.tick(0.05);
    top = Math.max(top, leap.height);
  }
  near('Horizon', horizonAt(WORLDS[id].radius, 1.7) / (/ km/.test(fact(card, 'Horizon')!) ? 1000 : 1));
  near('A jump lifts you', top);
  near('And lasts', /minutes/.test(fact(card, 'And lasts')!) ? seconds / 60 : seconds);
});

test.each(cards.filter(([id, c]) => GRAVITY[id] && fact(c, 'Gravity')))('%s: the printed gravity is its own', (id, card) => {
  const { value, step } = read(fact(card, 'Gravity')!);
  expect(Math.abs(value - GRAVITY[id]! / 9.80665)).toBeLessThanOrEqual(step * 0.51);
});
