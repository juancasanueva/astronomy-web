import { describe, expect, it } from 'vitest';
import nearPage from '../solar-system.html?raw';
import oldPage from '../index.html?raw';
import { header, STOPS } from '../src/site';
import { IDS } from '../src/solar/worlds';

const links = (html: string) => [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]!);

describe('the header both pages share', () => {
  it('has its place in both', () => {
    for (const page of [oldPage, nearPage]) expect(page.split('<!-- site -->')).toHaveLength(2);
  });
  it('lists every chapter of the journey, in order and by its own name', () => {
    const chapters = [...oldPage.matchAll(/<section class="chapter[^"]*" id="(\w+)" data-name="([^"]*)"/g)].map((m) => [m[1], m[2]]);
    expect(chapters).toHaveLength(12);
    expect(STOPS.map(([id, name]) => [id, name])).toEqual(chapters);
    for (const [id] of STOPS) {
      expect(links(header('old'))).toContain(`#${id}`);
      expect(links(header('near'))).toContain(`./#${id}`);
    }
  });
  it('lists every world', () => {
    for (const id of IDS) {
      expect(nearPage).toContain(`id="${id}"`);
      expect(links(header('near'))).toContain(`#${id}`);
      expect(links(header('old'))).toContain(`solar-system.html#${id}`);
    }
  });
  it('marks the page one is on, and only that', () => {
    expect(header('old').match(/<a [^>]*aria-current="page">[^<]*/g)).toEqual(['<a href="#observatory" aria-current="page">Back in time']);
    expect(header('near').match(/<a [^>]*aria-current="page">[^<]*/g)).toEqual(['<a href="#all" aria-current="page">Solar system']);
  });
});

it('links from one page to the other lead somewhere', () => {
  const chapters = new Set(STOPS.map(([id]) => id));
  const worlds = new Set<string>(IDS);
  for (const to of links(nearPage).filter((l) => l.startsWith('./#'))) expect(chapters).toContain(to.slice(3));
  for (const to of links(oldPage).filter((l) => l.startsWith('solar-system.html#'))) expect(worlds).toContain(to.split('#')[1]);
});
