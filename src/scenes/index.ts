import type { Stage } from '../core/stage';
import { Andromeda } from './andromeda';
import { BlackHole } from './blackhole';
import { FirstLight } from './firstlight';
import { Moon } from './moon';
import { Observatory } from './observatory';
import { Pillars } from './pillars';
import { Plate } from './plate';
import { Saturn } from './saturn';
import { Sun } from './sun';
import { Unmaking } from './unmaking';
import { Voyager } from './voyager';

/** One stage per chapter, in page order. */
export function createStages() {
  const plate = new Plate();
  const stages: Stage[] = [
    new Observatory(), new Moon(), new Sun(), new Saturn(), new Voyager(), plate, new Pillars(), new BlackHole(),
    new Andromeda(), new Unmaking(), new FirstLight(), new Observatory(true),
  ];
  return { stages, plate };
}
