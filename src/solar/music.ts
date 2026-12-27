import { Vector3 } from 'three';
import type { Score } from '../ui/sound';
import { AU_KM } from '../core/ephemeris';
import { ELEMENTS, MOON_ORBITS, type Motion } from './motion';
import { SOILS } from './soils';
import type { SolarSystem } from './system';
import { familyOf, IDS, WORLDS, type WorldId } from './worlds';

/** Root of the chord around each planet, as MIDI numbers: large worlds are low. */
const ROOTS: Partial<Record<WorldId, number>> = { sun: 38, mercury: 50, venus: 43, earth: 50, mars: 45, ceres: 52, jupiter: 31, saturn: 33, uranus: 40, neptune: 36, pluto: 47, voyager1: 28 };
/** No world rings more often than this, in seconds. */
const REST = 0.16;

const circling = (host: WorldId) => IDS.filter((id) => WORLDS[id].parent === host && id !== 'voyager1');

/** Who is heard near a world: its moons, or the planets if it has none. */
export const choir = (focus: WorldId): WorldId[] => {
  const moons = circling(familyOf(focus));
  return moons.length && familyOf(focus) !== 'sun' ? moons : circling('sun');
};

/** Average speed around its parent in km/s, from the size of its orbit and the time it takes. */
export function speedOf(id: WorldId): number {
  const moon = MOON_ORBITS[id];
  const planet = ELEMENTS[id];
  // the Moon has its own, longer theory in motion.ts
  const [size, degreesADay] = moon ? [moon.a, moon.L[1]!] : planet ? [planet.a * AU_KM, planet.L[1]! / 36_525] : [384_400, 13.176358];
  return (size * degreesADay * Math.PI) / 180 / 86_400;
}

/** Kepler gave every planet a note that follows its speed. This is the same idea with today's numbers, tuned to each family. */
export function notes(ids: readonly WorldId[]): Map<WorldId, number> {
  const speeds = ids.map(speedOf);
  const top = Math.max(...speeds);
  return new Map(ids.map((id, i) => [id, ((ids.length > 2 ? 1050 : 620) * speeds[i]!) / top]));
}

/** Watches worlds go round, and tells who has just finished a lap. */
export class Laps {
  private readonly side = new Map<WorldId, number>();
  private readonly heard = new Map<WorldId, number>();
  private readonly at = new Vector3();
  private days = NaN;
  private time = 0;

  /** `rate` is how fast the clock runs; when it leaps instead, nobody rings. */
  passed(motion: Motion, ids: readonly WorldId[], days: number, rate: number, dt: number): WorldId[] {
    this.time += dt;
    const step = days - this.days;
    const smooth = Math.abs(step) <= Math.abs((rate * dt) / 86_400) * 3 + 1e-9;
    this.days = days;
    return ids.filter((id) => {
      const x = this.at.copy(motion.position(id)).sub(motion.position(WORLDS[id].parent!)).x;
      const was = this.side.get(id);
      this.side.set(id, x);
      if (!smooth || was === undefined || !(step > 0 ? was < 0 && x >= 0 : was >= 0 && x < 0)) return false;
      if (this.time - (this.heard.get(id) ?? -9) < REST) return false;
      this.heard.set(id, this.time);
      return true;
    });
  }
}

/** The music of Near Light. `flash` is told about every world that rings. */
export function orbitMusic(system: SolarSystem, flash: (id: WorldId) => void) {
  const laps = new Laps();
  let family: WorldId | undefined;
  let singers: WorldId[] = [];
  let pitch = new Map<WorldId, number>();
  return (score: Score, dt: number) => {
    const { rig, clock, motion, stand, marks } = system;
    const now = familyOf(rig.focus);
    if (now !== family) {
      family = now;
      singers = choir(now);
      pitch = notes(singers);
      score.root(ROOTS[now] ?? 45);
    }
    const flight = rig.travelling ? Math.sin(Math.PI * (rig.progress ?? 0)) ** 2 : 0;
    const air = stand && SOILS[stand.id]?.weather;
    // no air, no sound: on most worlds you only hear the inside of your helmet
    score.open(stand ? (air ? 700 : 340) : 1100 + 700 * flight);
    if (stand && air && air.cover > 0.5) score.wind(air.cover > 0.99 ? 0.07 : 0.035, (air.cover > 0.99 ? 240 : 620) * (1 + 0.25 * Math.sin(performance.now() / 2300)));
    else score.wind(flight * 0.3, 180 + 1300 * flight);
    score.rumble(stand?.id === 'venus' ? 0.35 : 0);
    const side = (id: WorldId) => ((marks[IDS.indexOf(id)]?.x ?? innerWidth / 2) / innerWidth) * 1.6 - 0.8;
    for (const id of laps.passed(motion, singers, clock.days, clock.pace.rate, dt)) {
      score.ring(pitch.get(id)!, 0.075, side(id));
      flash(id);
    }
    // in real time a lap takes days or years: a faint reminder of who is out there
    if (clock.level === 0 && Math.random() < dt / 7) {
      const id = singers[Math.floor(Math.random() * singers.length)]!;
      score.ring(pitch.get(id)!, 0.014, side(id));
    }
  };
}
