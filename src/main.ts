import Lenis from 'lenis';
import { Experience } from './core/experience';
import { locate, type Span } from './core/timeline';
import type { NearStar } from './core/birthstar';
import { YEAR } from './core/lookback';
import { createStages } from './scenes';
import { birthForm } from './ui/birth';
import { Hud } from './ui/hud';
import { liveNumbers } from './ui/live';
import { markMenu } from './ui/menu';
import { chapterMusic, Sound } from './ui/sound';

const root = document.documentElement;
const sections = [...document.querySelectorAll<HTMLElement>('.chapter')];
const beats = sections.map((s) =>
  [...s.querySelectorAll<HTMLElement>('.beat')].map((el) => {
    const [from, to] = el.dataset.at!.split(' ').map(Number) as [number, number];
    return { el, from, to };
  }),
);

function supportsWebGL() {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}

const live = liveNumbers();
let showStar: (star: NearStar) => void = () => {};
birthForm((star) => showStar(star));

function start() {
  const canvas = document.querySelector<HTMLCanvasElement>('#gl')!;
  const { stages, plate } = createStages();
  showStar = (star) => {
    plate.aim(star.ra, star.dec);
    live.lookbacks[sections.findIndex((s) => s.id === 'birthday')] = star.ly * YEAR;
  };
  const world = new Experience(canvas, stages);
  const hud = new Hud(sections, live.lookbacks);
  const sound = new Sound(chapterMusic());
  const lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9, smoothWheel: !world.calm });
  const steering = new AbortController();

  let spans: Span[] = [];
  const measure = () => {
    spans = sections.map((s) => ({ start: s.offsetTop, end: s.offsetTop + s.offsetHeight }));
  };
  measure();
  addEventListener('resize', measure, { signal: steering.signal });

  // Jumping: warp up, cut at the peak, warp down again.
  let jump: { to: number; age: number; cut: boolean } | undefined;
  const credits = document.querySelector<HTMLElement>('.credits')!;
  /** Which chapter a link leads to, and how far down the page. */
  const spot = (id: string) => {
    const real = id === credits.id;
    const i = real ? sections.length - 1 : sections.findIndex((s) => s.id === id);
    const span = spans[i];
    return span && { i, to: real ? Math.min(lenis.limit, credits.offsetTop - 90) : i === 0 ? 0 : span.start + (span.end - span.start) * 0.17 };
  };
  /** The chapter to open at. The header works while the page loads, so this can still change. */
  let asked = location.hash.slice(1);
  let begun = false;
  const go = (id: string) => {
    const goal = spot(id);
    if (!goal) return;
    if (id !== credits.id) history.replaceState(null, '', `#${id}`);
    if (!begun) {
      asked = id;
      return;
    }
    void world.prepare(goal.i);
    if (world.calm) lenis.scrollTo(goal.to, { immediate: true, force: true });
    else if (jump && !jump.cut) jump.to = goal.to;
    else if (Math.abs(lenis.animatedScroll - goal.to) < innerHeight) lenis.scrollTo(goal.to);
    else jump = { to: goal.to, age: 0, cut: false };
  };
  document.addEventListener('click', (e) => {
    const link = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
    if (!link) return;
    e.preventDefault();
    go(link.hash.slice(1));
  }, { signal: steering.signal });

  const caption = document.querySelector('[data-caption]')!;
  let last = performance.now();
  let lastY = 0;
  let at = -1;
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    lenis.raf(now);
    const y = lenis.animatedScroll;
    const reach = innerHeight * 0.42;
    const place = locate(spans, y, reach);
    let warp = place.warp;
    if (jump) {
      jump.age += dt;
      warp = Math.max(warp, Math.sin(Math.min(1, jump.age / 1.5) * Math.PI) ** 0.8);
      if (!jump.cut && jump.age >= 0.75) {
        jump.cut = true;
        lenis.scrollTo(jump.to, { immediate: true, force: true });
      }
      if (jump.age >= 1.5) jump = undefined;
    }
    const speed = Math.min(1, Math.abs(y - lastY) / (innerHeight * 0.08));
    lastY = y;
    const age = hud.update(place, warp);
    if (at !== place.index) markMenu(sections[(at = place.index)]!.id);
    world.frame(place.index, place.local, warp, age, speed, now / 1000, dt);
    // Every chapter, not just the current one: a jump can leave any of them mid-sentence.
    beats.forEach((list, i) => list.forEach(({ el, from, to }) => {
      const on = i === place.index && place.local >= from && place.local < to && warp < 0.6;
      el.classList.toggle('on', on);
      el.classList.toggle('past', place.local >= to);
      el.toggleAttribute('inert', !on);
    }));
    caption.classList.toggle('on', sections[place.index]!.id === 'birthday' && place.local > 0.14 && place.local < 0.9);
    root.classList.toggle('on-plate', sections[place.index]!.id === 'birthday' && warp < 0.5);
    root.classList.toggle('on-light', sections[place.index]!.id === 'firstlight' && place.local > 0.09);
    sound.update(place.index, place.local, warp, age, dt);
    live.tick(now);
  };

  const cover = document.querySelector<HTMLElement>('.loading')!;
  let fake = 0;
  const creep = setInterval(() => cover.style.setProperty('--load', `${(fake = fake + (92 - fake) * 0.12)}%`), 120);
  const opening = () => spot(asked) ?? { i: 0, to: 0 };
  const arrive = async () => {
    let i: number;
    do await world.prepare((i = opening().i));
    while (i !== opening().i);
  };
  void document.fonts.load('520 20px "Anybody Variable"');
  const tooLate = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('The first scene took over a minute to arrive.')), 60_000));
  Promise.race([arrive(), tooLate]).then(async () => {
    clearInterval(creep);
    cover.style.setProperty('--load', '100%');
    cover.classList.add('done');
    document.querySelector<HTMLElement>('.hud')!.hidden = false;
    const { i: first, to } = opening();
    if (to > 0) lenis.scrollTo(to, { immediate: true, force: true });
    else scrollTo(0, 0);
    begun = true;
    requestAnimationFrame(loop);
    // The rest arrives in travelling order while the first scene plays.
    for (let i = 1; i < stages.length; i++) await world.prepare((first + i) % stages.length).catch((e) => console.error(e));
  }, (error) => {
    // Only the loop moves the page, and it never started: hand scrolling and links back to the browser.
    clearInterval(creep);
    steering.abort();
    lenis.destroy();
    fail(error);
  });

  if (import.meta.env.DEV || location.search.includes('shoot')) {
    Object.assign(window, {
      shoot: async (id: string, t: number) => {
        const i = sections.findIndex((s) => s.id === id);
        await world.prepare(i);
        const s = spans[i]!;
        lenis.scrollTo(s.start + (s.end - s.start) * t, { immediate: true, force: true });
      },
      world,
    });
  }
}

function fail(error?: unknown) {
  if (error) console.error(error);
  root.classList.add('no-gl');
  setInterval(() => live.tick(performance.now()), 1000);
}

history.scrollRestoration = 'manual';
if (supportsWebGL()) {
  try {
    start();
  } catch (e) {
    fail(e);
  }
} else fail();
