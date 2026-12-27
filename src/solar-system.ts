import { C_KM_S } from './core/ephemeris';
import { Experience } from './core/experience';
import { spokenDuration } from './core/lookback';
import { PACES } from './solar/clock';
import { Labels } from './solar/labels';
import { LAUNCH, Motion } from './solar/motion';
import { orbitMusic } from './solar/music';
import { PHASE } from './solar/rig';
import { companionOf } from './solar/site';
import { SolarSystem } from './solar/system';
import { IDS, TOUR, WORLDS, type WorldId } from './solar/worlds';
import { markMenu } from './ui/menu';
import { Sound } from './ui/sound';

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
    if (id === 'voyager1' && m.days < LAUNCH) {
      p.textContent = 'On this day it has not left yet. It took off on 5 September 1977.';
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
  const credits = $<HTMLDialogElement>('.credits');
  const reading = () => !!document.querySelector('dialog[open]');
  const abort = new AbortController();
  const listen = { signal: abort.signal };
  let here: Place = 'all';
  /** The place to open at. The header works while the page loads, so this can still change. */
  const linked = location.hash.slice(1);
  let asked: Place = known(linked) ? linked : 'all';
  let begun = false;
  /** Whatever had the keyboard goes away with the old words: what gets it once the new ones are there. */
  let handTo = '';

  const show = () => {
    for (const c of cards) {
      const on = c.id === here && !rig.travelling && !descent;
      if (on && !c.classList.contains('on')) c.scrollTop = 0;
      c.classList.toggle('on', on);
      c.toggleAttribute('inert', !on);
    }
    const card = cards.find((c) => c.classList.contains('on'));
    if (card && handTo) {
      const held = document.activeElement;
      // unless it has moved on to the controls meanwhile
      if (!held || held === document.body || held.closest('.words')) card.querySelector<HTMLElement>(handTo)?.focus();
      handTo = '';
    }
    const planet = here === 'all' ? 'all' : (WORLDS[here].parent ?? 'sun') === 'sun' ? here : WORLDS[here].parent;
    for (const a of stops) {
      if (a.dataset.id === planet) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    }
  };

  const go = (to: Place, instant = world.calm) => {
    history.replaceState(null, '', to === 'all' ? location.pathname + location.search : `#${to}`);
    if (!begun) {
      asked = to;
      return;
    }
    leaveGround(false);
    if (document.activeElement?.closest('.world')) handTo = document.activeElement.closest('.family') ? '.family [aria-current]' : '.land, .family [aria-current]';
    const id = to === 'all' ? 'sun' : to;
    const km = rig.position.distanceTo(system.motion.position(id));
    if (to === 'all') system.overview(instant);
    else system.go(to, instant);
    if (here !== to) lift(false);
    if (visiting && !document.getElementById(to)?.querySelector(`.moment[data-when="${visiting.dataset.when}"]`)) visit();
    here = to;
    markMenu(to);
    trip.firstElementChild!.textContent = instant ? '' : to === 'all' ? 'Pulling back' : `Light would need ${lightTime(km)} for this trip.`;
    trip.classList.toggle('on', !instant);
    show();
    stops.find((a) => a.hasAttribute('aria-current'))?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: world.calm ? 'auto' : 'smooth' });
    if (instant) blink();
  };
  let dark = 0;
  const blink = () => (dark = 1);

  document.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
    const id = a?.hash.slice(1);
    if (!id || !(id === 'real' || known(id))) return;
    e.preventDefault();
    if (id === 'real') credits.showModal();
    else go(id);
  }, listen);

  const note = $<HTMLElement>('.note');
  let hush = 0;
  /** A few words in the corner that go away by themselves. */
  const say = (words: string) => {
    clearTimeout(hush);
    note.textContent = words;
    note.classList.add('on');
    hush = window.setTimeout(() => note.classList.remove('on'), 12_000);
  };

  // ---------- landing ----------
  interface Descent {
    id: WorldId;
    land: () => void;
    ready: boolean;
    age: number;
  }
  let descent: Descent | undefined;
  const land = (id: WorldId) => {
    if (descent || system.stand) return;
    // nobody can look around while the Sun races across the sky
    if (Math.abs(clock.pace.rate) > 600) clock.level = 0;
    const { site, ready } = system.descend(id, world.calm);
    const mine: Descent = { id, ready: false, age: 0, land: () => system.touchDown(id, site) };
    descent = mine;
    ready.then(() => (mine.ready = true), (e) => {
      console.error(e);
      if (descent !== mine) return;
      descent = undefined;
      go(id);
      say(`The ground of ${WORLDS[id].name.replace('The ', 'the ')} did not load. Please try again.`);
    });
    trip.firstElementChild!.textContent = `Going down to ${WORLDS[id].name.replace('The ', 'the ')}`;
    trip.classList.add('on');
    show();
  };
  const leaveGround = (rise = true): void => {
    descent = undefined;
    if (!system.stand) return;
    if (rise && document.activeElement?.closest('.ground')) handTo = '.land';
    if (rise) blink();
    system.takeOff();
    root.classList.remove('landed');
    if (rise) show();
  };
  /** Waits for the dive to end and the ground to be ready, then swaps one for the other in the dark. */
  const settleDown = (dt: number) => {
    if (!descent || rig.travelling || !descent.ready) return;
    descent.age += dt;
    dark = Math.min(1, descent.age / 0.35) + dt * 2.5;
    if (descent.age < 0.45) return;
    descent.land();
    descent = undefined;
    dark = 1.35;
    root.classList.add('landed');
    trip.classList.remove('on');
    handTo = '.jump';
    show();
  };
  for (const c of cards) {
    c.querySelector('.land')?.addEventListener('click', () => land(c.id as WorldId), listen);
    c.querySelector('.leave')?.addEventListener('click', () => leaveGround(), listen);
    c.querySelector('.jump')?.addEventListener('click', () => system.stand?.leap.jump(), listen);
  }
  const showJump = () => {
    const leap = system.stand?.leap;
    const card = leap && cards.find((c) => c.id === here);
    if (!card) return;
    const { airborne, height, left } = leap;
    // not `disabled`: that would take the keyboard focus away in mid-air
    card.querySelector('.jump')!.setAttribute('aria-disabled', String(airborne));
    const note = card.querySelector('.air')!;
    const up = height < 10 ? height.toFixed(1) : Math.round(height).toLocaleString('en');
    const wait = left < 100 ? Math.ceil(left) : Math.round(left / 60);
    note.textContent = airborne ? `${up} metres up. Down again in ${wait} ${left < 100 ? 'second' : 'minute'}${wait === 1 ? '' : 's'}${left > 100 && clock.level === 0 ? ', or sooner if you speed up time' : ''}.` : system.eclipsed ? `${WORLDS[companionOf(system.stand!.id)!].name} hides the Sun at this moment.` : system.pitchDark ? 'It is night, and no star shines through these clouds.' : '';
  };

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
  /** On the ground the point under the pointer or between the fingers stays where it is. */
  const zoom = (factor: number, x = innerWidth / 2, y = innerHeight / 2) =>
    system.stand ? system.stand.zoom(factor, (x * 2 - innerWidth) / innerHeight, 1 - (y * 2) / innerHeight) : rig.zoom(factor);
  const fingers = new Map<number, { x: number; y: number }>();
  let travelled = 0;
  let spread = 0;
  const gap = () => {
    const [a, b] = [...fingers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  /** The name the pointer went down on, if any: a drag may start there, and a tap flies to its world. */
  let named: WorldId | undefined;
  const press = (e: PointerEvent) => {
    canvas.setPointerCapture(e.pointerId);
    named = (e.target as HTMLElement).dataset.id as WorldId | undefined;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    travelled = 0;
    spread = gap();
    root.classList.add('steering');
  };
  canvas.addEventListener('pointerdown', press, listen);
  $<HTMLElement>('.marks').addEventListener('pointerdown', press, listen);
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
      const [a, b] = [...fingers.values()] as [typeof f, typeof f];
      if (spread > 0 && now > 0) zoom(spread / now, (a.x + b.x) / 2, (a.y + b.y) / 2);
      spread = now;
    } else if (fingers.size === 1) {
      if (system.stand) system.stand.turn(dx * 0.036, dy * 0.036);
      else rig.turn(dx * 0.021, dy * 0.017);
    }
  }, listen);
  const release = (e: PointerEvent) => {
    if (!fingers.delete(e.pointerId)) return;
    spread = 0;
    if (!fingers.size) root.classList.remove('steering');
    if (e.type === 'pointerup' && !e.button && travelled < 6) {
      const id = named ?? (descent ? undefined : under(e.clientX, e.clientY));
      if (id && id !== here) go(id);
    }
  };
  canvas.addEventListener('pointerup', release, listen);
  canvas.addEventListener('pointercancel', release, listen);
  const under = (x: number, y: number) =>
    system.marks
      .filter((m) => m.shown && m.id !== 'voyager1' && (WORLDS[m.id].parent === 'sun' || m.id === 'sun' || m.size > 2) && Math.hypot(m.x - x, m.y - y) < Math.max(m.size, 14))
      .sort((a, b) => a.distance - b.distance)[0]?.id;
  $('.about').addEventListener('click', () => credits.showModal(), listen);
  // a click beside the panel closes it, as Escape does
  credits.addEventListener('click', (e) => e.target === credits && e.clientX > credits.clientWidth && credits.close(), listen);
  addEventListener('wheel', (e) => {
    if (reading() || (e.target as Element).closest('.rail, .world.long')) return;
    e.preventDefault();
    zoom(Math.exp(Math.max(-240, Math.min(240, e.deltaY * (e.deltaMode ? 30 : 1))) * 0.0016), e.clientX, e.clientY);
  }, { passive: false, ...listen });
  addEventListener('keydown', (e) => {
    if (reading() || (e.target as Element).closest('input') || e.ctrlKey || e.metaKey || e.altKey) return;
    const order: Place[] = ['all', ...TOUR];
    const at = order.indexOf(here === 'all' ? 'all' : (WORLDS[here].parent ?? 'sun') === 'sun' ? here : WORLDS[here].parent!);
    const { stand } = system;
    const act: Record<string, () => void> = {
      ArrowRight: () => go(order[Math.min(order.length - 1, at + 1)]!),
      ArrowLeft: () => go(order[Math.max(0, at - 1)]!),
      ArrowUp: () => zoom(0.75),
      ArrowDown: () => zoom(1.33),
      '+': () => zoom(0.75),
      '=': () => zoom(0.75),
      '-': () => zoom(1.33),
      Escape: () => (stand ? leaveGround() : go('all')),
      ...(stand && {
        ArrowRight: () => stand.turn(-3, 0),
        ArrowLeft: () => stand.turn(3, 0),
        ArrowUp: () => stand.turn(0, 3),
        ArrowDown: () => stand.turn(0, -3),
      }),
    };
    // Space presses a focused button or link by itself
    if (stand && !(e.target as Element).closest('a, button')) act[' '] = () => stand.leap.jump();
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
    // while a year is being typed it passes through 0001, 0019 and 0196: leave the box alone until the visitor has left it
    if (clock.jump(date.value)) shifted = true;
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

  const labels = new Labels($('.marks'), (id) => id !== here && go(id));

  // ---------- music ----------
  const flash = (id: WorldId) => {
    if (world.calm) return;
    labels.flash(id);
    stops.find((a) => a.dataset.id === id)?.querySelector('.ball')?.animate([{ scale: 1 }, { scale: 1.7, offset: 0.12 }, { scale: 1 }], { duration: 700, easing: 'ease-out' });
  };
  const sound = new Sound(orbitMusic(system, flash));
  $('.sound').addEventListener('click', () => {
    if (sound.on) say(`Every world rings once a lap, and faster ones ring higher.${clock.level === 0 ? ' Speed up time to hear them.' : ''}`);
    else note.classList.remove('on');
  }, listen);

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
    settleDown(dt);
    canvas.style.opacity = String(1 - Math.min(1, dark));
    if (system.stand) showJump();
    sound.update(dt);
    labels.update(system.marks, rig.focus, (rig.travelling && (rig.progress ?? 0) > 0.75) || system.overcast, words);
    if (flying !== rig.travelling) {
      flying = rig.travelling;
      if (!flying && !descent) trip.classList.remove('on');
      show();
    }
    if (now - told > 200) {
      told = now;
      const times = rig.speed / C_KM_S;
      trip.lastElementChild!.textContent = times > 1.5 ? `You are flying at ${brisk.format(times)} times the speed of light.` : '';
      const card = rig.travelling || descent ? undefined : cards.find((c) => c.id === here);
      words = card?.getBoundingClientRect();
      if (card) {
        const below = card.scrollHeight - card.clientHeight;
        card.classList.toggle('long', below > 1);
        card.classList.toggle('more', below - card.scrollTop > 4);
      }
      showTime();
    }
  };

  const cover = $<HTMLElement>('.loading');
  let fake = 0;
  const creep = setInterval(() => cover.style.setProperty('--load', `${(fake = fake + (92 - fake) * 0.12)}%`), 120);
  void document.fonts.load('520 20px "Anybody Variable"');
  const arrive = async () => {
    let at: Place;
    do {
      at = asked;
      await Promise.all([world.prepare(0), system.globe(at === 'all' ? 'earth' : at)?.approach().catch((e) => console.error(e))]);
    } while (at !== asked);
  };
  const tooLate = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('The worlds took over a minute to arrive.')), 60_000));
  Promise.race([arrive(), tooLate]).then(() => {
    clearInterval(creep);
    cover.style.setProperty('--load', '100%');
    cover.classList.add('done');
    deck.hidden = false;
    begun = true;
    if (asked === 'all' && !world.calm) {
      // open at home, then pull back until everything is in view
      system.go('earth', true);
      go('all');
    } else go(asked, true);
    dark = 0; // the cover lifts by itself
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

  if (import.meta.env.DEV || location.search.includes('shoot')) Object.assign(window, { system, world, go, land });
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
