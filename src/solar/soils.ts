import type { WorldId } from './worlds';

/** What the ground is shaped like. Heights in metres. */
export interface Relief {
  /** Height of hills a kilometre across. Smaller ones follow from it. */
  hills: number;
  /** Share of the ground with craters on it, 0 to 1. */
  craters?: number;
  /** Mountains on the horizon, and whether they are sharp (1) or worn round (0). */
  mountains?: number;
  sharp?: number;
  /** Wind ripples. */
  ripples?: number;
  /** Pairs of long ridges, as on Europa. */
  ridges?: number;
  /** Dimples like the skin of a melon, as on Triton. */
  dimples?: number;
  /** Flat, broken plates. */
  plates?: number;
}

export type RockName = 'boulder_a' | 'boulder_b' | 'boulder_c' | 'cobble' | 'slab' | 'ice_a' | 'ice_b';

/** Air as seen from below. Colours are linear light. */
export interface Weather {
  zenith: [number, number, number];
  horizon: [number, number, number];
  /** Colour and tightness of the glow around the Sun. */
  glow: [number, number, number];
  tight: number;
  /** How much of what lies beyond is hidden straight up, 0 to 1. */
  cover: number;
  /** How quickly the horizon's colour gives way to the zenith's. */
  fall: number;
  /** Metres until the haze hides most of a hill. */
  sight: number;
  /** Share of light that arrives from the whole sky instead of straight from the Sun. */
  diffuse: number;
}

export interface Soil {
  relief: Relief;
  rocks: readonly RockName[];
  /** Rocks per visitor, so to speak: 1 is a stony field. */
  stones: number;
  /** Largest rock near the visitor, in metres. */
  largest?: number;
  /** Colour of the ground where the map cannot be trusted, in linear light. */
  tone?: [number, number, number];
  /** Brightness of rocks compared with the ground. */
  contrast?: number;
  /** 1 is powder, lower is glazed ice. */
  rough?: number;
  weather?: Weather;
  plume?: 'io' | 'triton' | 'enceladus';
  /** Brightness the ground is exposed for. */
  expose?: number;
  /** How high the Sun should stand, in degrees. */
  sun?: number;
}

const dust = (hills: number, stones: number, more: Partial<Relief> = {}): Soil => ({ relief: { hills, craters: 1, ...more }, rocks: ['boulder_a', 'boulder_b', 'boulder_c'], stones });
const ice = (hills: number, stones: number, more: Partial<Relief> = {}): Soil => ({ relief: { hills, craters: 0.4, ...more }, rocks: ['ice_a', 'ice_b', 'boulder_b'], stones, rough: 0.55, contrast: 1.12 });

export const SOILS: Partial<Record<WorldId, Soil>> = {
  mercury: { ...dust(34, 0.8, { mountains: 1100, sharp: 0.3 }), contrast: 1.15 },
  venus: {
    relief: { hills: 9, plates: 0.5, mountains: 700, sharp: 0.2 }, rocks: ['slab', 'slab', 'boulder_c'], stones: 1.5, largest: 1.1, tone: [0.1, 0.075, 0.055], contrast: 0.9, sun: 48, expose: 0.13,
    weather: { zenith: [0.5, 0.27, 0.075], horizon: [0.34, 0.155, 0.036], glow: [0.32, 0.19, 0.06], tight: 3, cover: 1, fall: 3.2, sight: 2600, diffuse: 0.86 },
  },
  moon: { ...dust(26, 0.7, { mountains: 1500, sharp: 0.1 }), contrast: 1.2 },
  mars: {
    relief: { hills: 13, craters: 0.12, ripples: 0.16, mountains: 900, sharp: 0.7 }, rocks: ['boulder_a', 'boulder_c', 'boulder_b'], stones: 1.25, tone: [0.3, 0.115, 0.045], contrast: 0.62, sun: 15,
    weather: { zenith: [0.17, 0.1, 0.05], horizon: [0.4, 0.235, 0.12], glow: [0.2, 0.36, 0.56], tight: 20, cover: 0.985, fall: 4.5, sight: 15_000, diffuse: 0.3 },
  },
  phobos: { ...dust(60, 0.9), contrast: 1.1 },
  deimos: { ...dust(38, 0.35), contrast: 1.1 },
  ceres: dust(30, 0.7, { mountains: 900, sharp: 0.2 }),
  io: { relief: { hills: 8, plates: 0.35, mountains: 800, sharp: 0.55 }, rocks: ['boulder_c', 'boulder_a', 'slab'], stones: 0.55, contrast: 0.42, plume: 'io' },
  europa: { ...ice(7, 0.6, { craters: 0.02, ridges: 1 }), rough: 0.42 },
  ganymede: ice(26, 0.7, { ridges: 0.5, mountains: 600, sharp: 0.3 }),
  callisto: { ...dust(24, 0.55, { mountains: 700, sharp: 0.5 }), contrast: 1.5 },
  mimas: ice(70, 0.5, { craters: 1 }),
  enceladus: { ...ice(16, 1.1, { craters: 0.1, ridges: 0.7 }), rough: 0.4, plume: 'enceladus' },
  tethys: ice(44, 0.5, { craters: 0.8 }),
  dione: ice(40, 0.5, { craters: 0.7, mountains: 500, sharp: 0.7 }),
  rhea: ice(46, 0.5, { craters: 0.9 }),
  titan: {
    relief: { hills: 5, mountains: 500, sharp: 0.2 }, rocks: ['cobble'], stones: 2.6, largest: 0.32, tone: [0.115, 0.062, 0.022], contrast: 1.35, rough: 0.75, sun: 38, expose: 0.1,
    weather: { zenith: [0.36, 0.185, 0.042], horizon: [0.25, 0.112, 0.022], glow: [0.1, 0.055, 0.012], tight: 2, cover: 1, fall: 2.4, sight: 2400, diffuse: 0.94 },
  },
  iapetus: ice(48, 0.5, { craters: 0.8, mountains: 1200, sharp: 0.3 }),
  miranda: ice(60, 0.8, { craters: 0.3, mountains: 950, sharp: 0.55 }),
  ariel: ice(36, 0.6, { ridges: 0.5, mountains: 800, sharp: 0.5 }),
  umbriel: dust(40, 0.5, { mountains: 500 }),
  titania: ice(38, 0.6, { mountains: 850, sharp: 0.6 }),
  oberon: ice(38, 0.6, { mountains: 1050, sharp: 0.4 }),
  triton: { ...ice(12, 0.4, { craters: 0.03, dimples: 1 }), plume: 'triton' },
  pluto: { ...ice(6, 0.7, { craters: 0.02, dimples: 0.35, mountains: 900, sharp: 0.7 }), rough: 0.5, tone: [0.6, 0.5, 0.41], sun: 30, weather: { zenith: [0.004, 0.008, 0.016], horizon: [0.05, 0.095, 0.17], glow: [0.16, 0.26, 0.42], tight: 7, cover: 0.03, fall: 13, sight: 120_000, diffuse: 0.012 } },
  charon: ice(34, 0.6, { mountains: 950, sharp: 0.5 }),
};

/** Pull at the ground, in m/s². From JPL's tables of planetary and satellite physical parameters. */
export const GRAVITY: Partial<Record<WorldId, number>> = {
  mercury: 3.7, venus: 8.87, moon: 1.625, mars: 3.73, phobos: 0.0057, deimos: 0.0025, ceres: 0.284, io: 1.796, europa: 1.315, ganymede: 1.428, callisto: 1.236,
  mimas: 0.0636, enceladus: 0.1135, tethys: 0.146, dione: 0.232, rhea: 0.264, titan: 1.354, iapetus: 0.223, miranda: 0.077, ariel: 0.25, umbriel: 0.25, titania: 0.365, oberon: 0.354, triton: 0.779, pluto: 0.62, charon: 0.288,
};

/** Who hangs in the sky there. */
export const COMPANION: Partial<Record<WorldId, WorldId>> = { pluto: 'charon' };
