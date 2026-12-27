import { C_KM_S } from './core/ephemeris';
import { Experience } from './core/experience';
import { spokenDuration } from './core/lookback';
import { PACES } from './solar/clock';
import { Labels } from './solar/labels';
import { Motion } from './solar/motion';
import { PHASE } from './solar/rig';
import { SolarSystem } from './solar/system';
import { IDS, TOUR, WORLDS, type WorldId } from './solar/worlds';

type Place = WorldId | 'all';
const root = document.documentElement;
const $ = <T extends Element>(q: string) => document.querySelector<T>(q)!;
const known = (id: string): id is Place => id === 'all' || (IDS as string[]).includes(id);
const kilometres = new Intl.NumberFormat('en', { maximumSignificantDigits: 3 });
const brisk = new Intl.NumberFormat('en', { maximumSignificantDigits: 2 });
const lightTime = (km: number) => (km / C_KM_S < 1.5 ? `${(km / C_KM_S).toFixed(1)} seconds` : spokenDuration(km / C_KM_S));

function distances(m: Motion, dimmed?: ReadonlyMap<WorldId, number>) {
  for (const p of document.querySelectorAll<HTMLElement>('[data-far]')) {
    const id = p.dataset.far as WorldId;
    if (id === 'earth') {
      p.textContent = `Sunlight takes ${lightTime(m.position('earth').length())} to get here.`;
      continue;
    }
    const km = m.position(id).distanceTo(m.position('earth'));
    const far = km > 1e9 ? `${kilometres.format(km / 1e9)} billion` : km > 1e6 ? `${kilometres.format(km / 1e6)} million` : kilometres.format(km);
    const host = WORLDS[id].parent;
    const dark = host && host !== 'sun' && (dimmed?.get(id) ?? 1) < 0.5 ? ` It is in ${WORLDS[host].name}’s shadow at this moment.` : '';
    p.textContent = `${far} kilometres from Earth. Light takes ${lightTime(km)}.${dark}`;
  }
}

function supportsWebGL() {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}

function start() {
  const canvas = $<HTMLCanvasElement>('#gl');
  const system = new SolarSystem();
  const world = new Experience(canvas, [system]);
  const { rig, clock } = system;
  const cards = [...document.querySelectorAll<HTMLElement>('.world')];
  const stops = [...document.querySelectorAll<HTMLAnchorElement>('.rail a')];
  const trip = $<HTMLElement>('.trip');
  const deck = $<HTMLElement>('.deck');
  const abort = new AbortController();
  const listen = { signal: abort.signal };
  let here: Place = 'all';

  const show = () => {
    for (const c of cards) {
      const on = c.id === here && !rig.travelling;
      c.classList.toggle('on', on);
      c.toggleAttribute('inert', !on);
    }
    const planet = here === 'all' ? 'all' : (WORLDS[here].parent ?? 'sun') === 'sun' ? here : WORLDS[here].parent;
    for (const a of stops) {
      if (a.dataset.id === planet) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    }
  };

  const go = (to: Place, instant = world.calm) => {
    const id = to === 'all' ? 'sun' : to;
    const km = rig.position.distanceTo(system.motion.position(id));
    if (to === 'all') system.overview(instant);
    else system.go(to, instant);
    if (here !== to) lift(false);
    if (visiting && !document.getElementById(to)?.querySelector(`.moment[data-when="${visiting.dataset.when}"]`)) visit();
    here = to;
    history.replaceState(null, '', to === 'all' ? location.pathname + location.search : `#${to}`);
    trip.firstElementChild!.textContent = instant ? '' : to === 'all' ? 'Pulling back' : `Light would need ${lightTime(km)} for this trip.`;
    trip.classList.toggle('on', !instant);
    show();
    stops.find((a) => a.hasAttribute('aria-current'))?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: world.calm ? 'auto' : 'smooth' });
    if (instant && begun) blink();
  };
  let begun = false;
  let dark = 0;
  const blink = () => (dark = 1);

  document.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
    const id = a?.hash.slice(1);
    if (!id || !known(id)) return;
    e.preventDefault();
    go(id);
  }, listen);

  // ---------- clouds that can be lifted ----------
  let veil = 1;
  const lift = (off: boolean) => {
    veil = off ? 0 : 1;
    for (const b of document.querySelectorAll<HTMLButtonElement>('.veil')) {
      b.setAttribute('aria-pressed', String(off));
      b.textContent = off ? b.dataset.on! : b.dataset.off!;
    }
  };
  for (const b of document.querySelectorAll<HTMLButtonElement>('.veil')) b.addEventListener('click', () => lift(veil === 1), listen);

  // ---------- moments worth travelling through time for ----------
  const moments = [...document.querySelectorAll<HTMLButtonElement>('.moment')];
  for (const b of moments) b.dataset.name = b.textContent!;
  let visiting: HTMLButtonElement | undefined;
  /** Marks the moment being shown; without one, the clock is the visitor's own. */
  const visit = (to?: HTMLButtonElement) => {
    visiting = to;
    rig.phase = to ? Number(to.dataset.phase) : PHASE;
    for (const b of moments) {
      const same = !!to && b.dataset.when === to.dataset.when;
      b.setAttribute('aria-pressed', String(same));
      b.textContent = same ? 'Back to today' : b.dataset.name!;
    }
  };
  /** The light has changed, so the camera takes a new place. */
  const resettle = (b?: HTMLButtonElement) => {
    system.motion.set(clock.days);
    rig.go(rig.focus, b?.dataset.from ? Number(b.dataset.from) * WORLDS[rig.focus].radius : undefined, true);
    blink();
  };
  for (const b of moments) {
    b.addEventListener('click', () => {
      const leaving = b.getAttribute('aria-pressed') === 'true';
      visit(leaving ? undefined : b);
      if (leaving) clock.now();
      else clock.visit(new Date(b.dataset.when!), Number(b.dataset.pace));
      shifted = !leaving;
      resettle(leaving ? undefined : b);
      showTime();
    }, listen);
  }

  // ---------- steering ----------
  const fingers = new Map<number, { x: number; y: number }>();
  let travelled = 0;
  let spread = 0;
  const gap = () => {
    const [a, b] = [...fingers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    travelled = 0;
    spread = gap();
    root.classList.add('steering');
  }, listen);
  canvas.addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) {
      canvas.style.cursor = under(e.clientX, e.clientY) ? 'pointer' : '';
      return;
    }
    const [dx, dy] = [e.clientX - f.x, e.clientY - f.y];
    Object.assign(f, { x: e.clientX, y: e.clientY });
    travelled += Math.abs(dx) + Math.abs(dy);
    if (fingers.size === 2) {
      const now = gap();
      if (spread > 0 && now > 0) rig.zoom(spread / now);
      spread = now;
    } else if (fingers.size === 1) rig.turn(dx * 0.021, dy * 0.017);
  }, listen);
  const release = (e: PointerEvent) => {
    if (!fingers.delete(e.pointerId)) return;
    spread = 0;
    if (!fingers.size) root.classList.remove('steering');
    if (e.type === 'pointerup' && travelled < 6) {
      const id = under(e.clientX, e.clientY);
      if (id && id !== rig.focus) go(id);
    }
  };
  canvas.addEventListener('pointerup', release, listen);
  canvas.addEventListener('pointercancel', release, listen);
  const under = (x: number, y: number) =>
    system.marks
      .filter((m) => m.shown && m.id !== 'voyager1' && (WORLDS[m.id].parent === 'sun' || m.id === 'sun' || m.size > 2) && Math.hypot(m.x - x, m.y - y) < Math.max(m.size, 14))
      .sort((a, b) => a.distance - b.distance)[0]?.id;
  addEventListener('wheel', (e) => {
    if ((e.target as Element).closest('.credits, .rail')) return;
    e.preventDefault();
    rig.zoom(Math.exp(Math.max(-240, Math.min(240, e.deltaY * (e.deltaMode ? 30 : 1))) * 0.0016));
  }, { passive: false, ...listen });
  addEventListener('keydown', (e) => {
    if ((e.target as Element).closest('input') || e.ctrlKey || e.metaKey || e.altKey) return;
    const order: Place[] = ['all', ...TOUR];
    const at = order.indexOf(here === 'all' ? 'all' : (WORLDS[here].parent ?? 'sun') === 'sun' ? here : WORLDS[here].parent!);
    const act: Record<string, () => void> = {
      ArrowRight: () => go(order[Math.min(order.length - 1, at + 1)]!),
      ArrowLeft: () => go(order[Math.max(0, at - 1)]!),
      ArrowUp: () => rig.zoom(0.75),
      ArrowDown: () => rig.zoom(1.33),
      '+': () => rig.zoom(0.75),
      '=': () => rig.zoom(0.75),
      '-': () => rig.zoom(1.33),
      Escape: () => go('all'),
    };
    if (!act[e.key]) return;
    e.preventDefault();
    act[e.key]!();
  }, listen);

  // ---------- time ----------
  const date = $<HTMLInputElement>('.time__date input');
  const hour = $<HTMLElement>('.time__hour');
  const pace = $<HTMLInputElement>('.time__pace input');
  const paceName = $<HTMLElement>('.time__label');
  const nowButton = $<HTMLButtonElement>('.time__now');
  pace.max = String(PACES.length - 1);
  pace.min = String(1 - PACES.length);
  let shifted = false;
  pace.addEventListener('input', () => {
    clock.level = Number(pace.value);
    shifted ||= clock.level !== 0;
  }, listen);
  date.addEventListener('change', () => {
    if (clock.jump(date.value)) shifted = true;
    else date.value = clock.iso;
  }, listen);
  nowButton.addEventListener('click', () => {
    clock.now();
    shifted = false;
    if (!visiting) return;
    visit();
    if (here !== 'all') resettle();
  }, listen);
  const showTime = () => {
    if (document.activeElement !== date) date.value = clock.iso;
    hour.textContent = `${clock.date.toISOString().slice(11, 16)} UTC`;
    pace.value = String(clock.level);
    pace.setAttribute('aria-valuetext', clock.pace.label);
    paceName.textContent = clock.pace.label;
    nowButton.hidden = !shifted;
    distances(system.motion, system.dimmed);
  };

  const labels = new Labels($('.marks'), go);
  let last = performance.now();
  let told = 0;
  let flying = false;
  let words: DOMRect | undefined;
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    system.veil += (veil - system.veil) * (1 - Math.exp(-dt * 2.6));
    world.frame(0, 0, 0, 0, 0, now / 1000, dt);
    dark = Math.max(0, dark - dt * 2.5);
    canvas.style.opacity = String(1 - dark);
    labels.update(system.marks, rig.focus, rig.travelling && (rig.progress ?? 0) > 0.75, words);
    if (flying !== rig.travelling) {
      flying = rig.travelling;
      if (!flying) trip.classList.remove('on');
      show();
    }
    if (now - told > 200) {
      told = now;
      const times = rig.speed / C_KM_S;
      trip.lastElementChild!.textContent = times > 1.5 ? `You are flying at ${brisk.format(times)} times the speed of light.` : '';
      words = rig.travelling ? undefined : cards.find((c) => c.id === here)?.getBoundingClientRect();
      showTime();
    }
  };

  const cover = $<HTMLElement>('.loading');
  let fake = 0;
  const creep = setInterval(() => cover.style.setProperty('--load', `${(fake = fake + (92 - fake) * 0.12)}%`), 120);
  void document.fonts.load('520 20px "Anybody Variable"');
  const asked = location.hash.slice(1);
  const first: Place = known(asked) ? asked : 'all';
  const opening: WorldId = first === 'all' ? 'earth' : first;
  const tooLate = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('The worlds took over a minute to arrive.')), 60_000));
  Promise.race([Promise.all([world.prepare(0), system.globe(opening)?.approach()]), tooLate]).then(() => {
    clearInterval(creep);
    cover.style.setProperty('--load', '100%');
    cover.classList.add('done');
    deck.hidden = false;
    if (first === 'all' && !world.calm) {
      // open at home, then pull back until everything is in view
      system.go('earth', true);
      go('all');
    } else go(first, true);
    begun = true;
    requestAnimationFrame(loop);
  }, (error) => {
    clearInterval(creep);
    abort.abort();
    fail(error);
  });

  addEventListener('hashchange', () => {
    const id = location.hash.slice(1) || 'all';
    if (known(id) && id !== here) go(id);
  }, listen);

  if (import.meta.env.DEV || location.search.includes('shoot')) Object.assign(window, { system, world, go });
}

function fail(error?: unknown) {
  if (error) console.error(error);
  root.classList.add('no-gl');
  const m = new Motion();
  const tell = () => {
    m.set((Date.now() - Date.UTC(2000, 0, 1, 12)) / 86_400_000);
    distances(m);
  };
  tell();
  setInterval(tell, 10_000);
}

if (supportsWebGL()) {
  try {
    start();
  } catch (e) {
    fail(e);
  }
} else fail();
