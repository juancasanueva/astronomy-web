/** Everything the page can fly to. Sizes in kilometres, from the IAU working group report on cartographic coordinates (2015). */
export type WorldId =
  | 'sun' | 'mercury' | 'venus' | 'earth' | 'moon' | 'mars' | 'phobos' | 'deimos' | 'ceres'
  | 'jupiter' | 'io' | 'europa' | 'ganymede' | 'callisto'
  | 'saturn' | 'mimas' | 'enceladus' | 'tethys' | 'dione' | 'rhea' | 'titan' | 'iapetus'
  | 'uranus' | 'miranda' | 'ariel' | 'umbriel' | 'titania' | 'oberon'
  | 'neptune' | 'triton' | 'pluto' | 'charon' | 'voyager1';

export interface World {
  id: WorldId;
  name: string;
  parent?: WorldId;
  radius: number;
  /** Half axes as fractions of the radius: towards the prime meridian, the pole and 90 degrees west. */
  shape: readonly [number, number, number];
  /** Average colour in linear light, for when it is only a point. */
  colour: readonly [number, number, number];
  /** North pole and prime meridian: right ascension, declination and angle, each with its rate (per century, century, day). */
  spin?: readonly [ra: number, raRate: number, dec: number, decRate: number, w: number, wRate: number];
  /** Where the camera stops, in radii from the centre. */
  stop: number;
  /** The side worth seeing, as longitude and latitude in degrees. */
  face?: readonly [lon: number, lat: number];
}

const list: readonly (Omit<World, 'shape' | 'stop'> & { shape?: World['shape']; stop?: number })[] = [
  { id: 'sun', name: 'The Sun', radius: 695_700, colour: [1, 0.86, 0.66], spin: [286.13, 0, 63.87, 0, 84.176, 14.1844], stop: 4.6 },
  { id: 'mercury', name: 'Mercury', parent: 'sun', radius: 2439.7, colour: [0.3, 0.27, 0.24], spin: [281.0103, -0.0328, 61.4155, -0.0049, 329.5988, 6.1385108] },
  { id: 'venus', name: 'Venus', parent: 'sun', radius: 6051.8, colour: [0.9, 0.8, 0.58], spin: [272.76, 0, 67.16, 0, 160.2, -1.4813688] },
  { id: 'earth', name: 'Earth', parent: 'sun', radius: 6378.1, shape: [1, 0.99665, 1], colour: [0.24, 0.36, 0.6], spin: [0, -0.641, 90, -0.557, 190.147, 360.9856235] },
  { id: 'moon', name: 'The Moon', parent: 'earth', radius: 1737.4, colour: [0.32, 0.31, 0.3] },
  { id: 'mars', name: 'Mars', parent: 'sun', radius: 3396.2, shape: [1, 0.99411, 1], colour: [0.62, 0.3, 0.14], spin: [317.68143, -0.1061, 52.8865, -0.0609, 176.63, 350.89198226], face: [-75, -8] },
  { id: 'phobos', name: 'Phobos', parent: 'mars', radius: 11.1, shape: [1.17, 0.82, 1.03], colour: [0.14, 0.12, 0.11] },
  { id: 'deimos', name: 'Deimos', parent: 'mars', radius: 6.2, shape: [1.26, 0.84, 0.97], colour: [0.15, 0.13, 0.11] },
  { id: 'ceres', name: 'Ceres', parent: 'sun', radius: 482.1, shape: [1, 0.925, 1], colour: [0.16, 0.15, 0.14], spin: [291.418, 0, 66.764, 0, 170.65, 952.1532] },
  { id: 'jupiter', name: 'Jupiter', parent: 'sun', radius: 71_492, shape: [1, 0.93513, 1], colour: [0.72, 0.58, 0.42], spin: [268.056595, -0.006499, 64.495303, 0.002413, 284.95, 870.536], stop: 4 },
  { id: 'io', name: 'Io', parent: 'jupiter', radius: 1821.6, colour: [0.8, 0.68, 0.34] },
  { id: 'europa', name: 'Europa', parent: 'jupiter', radius: 1560.8, colour: [0.72, 0.64, 0.52] },
  { id: 'ganymede', name: 'Ganymede', parent: 'jupiter', radius: 2631.2, colour: [0.42, 0.36, 0.31] },
  { id: 'callisto', name: 'Callisto', parent: 'jupiter', radius: 2410.3, colour: [0.2, 0.17, 0.13] },
  { id: 'saturn', name: 'Saturn', parent: 'sun', radius: 60_268, shape: [1, 0.90204, 1], colour: [0.78, 0.64, 0.42], spin: [40.589, -0.036, 83.537, -0.004, 38.9, 810.7939024], stop: 6.4 },
  { id: 'mimas', name: 'Mimas', parent: 'saturn', radius: 198.2, shape: [1.048, 0.962, 0.992], colour: [0.5, 0.5, 0.5], face: [-104, 2] },
  { id: 'enceladus', name: 'Enceladus', parent: 'saturn', radius: 252.1, shape: [1.018, 0.985, 0.997], colour: [0.88, 0.9, 0.92], face: [-60, -35] },
  { id: 'tethys', name: 'Tethys', parent: 'saturn', radius: 531.1, colour: [0.72, 0.72, 0.7], face: [-129, 20] },
  { id: 'dione', name: 'Dione', parent: 'saturn', radius: 561.4, colour: [0.5, 0.5, 0.49] },
  { id: 'rhea', name: 'Rhea', parent: 'saturn', radius: 763.5, colour: [0.56, 0.55, 0.53] },
  { id: 'titan', name: 'Titan', parent: 'saturn', radius: 2574.7, colour: [0.78, 0.5, 0.18] },
  { id: 'iapetus', name: 'Iapetus', parent: 'saturn', radius: 734.3, shape: [1.015, 0.97, 1.015], colour: [0.34, 0.31, 0.27], face: [-20, 5] },
  { id: 'uranus', name: 'Uranus', parent: 'sun', radius: 25_559, shape: [1, 0.97707, 1], colour: [0.5, 0.74, 0.76], spin: [257.311, 0, -15.175, 0, 203.81, -501.1600928], stop: 4.6 },
  { id: 'miranda', name: 'Miranda', parent: 'uranus', radius: 235.8, colour: [0.28, 0.26, 0.26], face: [0, -90] },
  { id: 'ariel', name: 'Ariel', parent: 'uranus', radius: 578.9, colour: [0.34, 0.33, 0.32], face: [0, -90] },
  { id: 'umbriel', name: 'Umbriel', parent: 'uranus', radius: 584.7, colour: [0.18, 0.18, 0.18], face: [0, -90] },
  { id: 'titania', name: 'Titania', parent: 'uranus', radius: 788.9, colour: [0.28, 0.25, 0.23], face: [0, -90] },
  { id: 'oberon', name: 'Oberon', parent: 'uranus', radius: 761.4, colour: [0.24, 0.21, 0.19], face: [0, -90] },
  { id: 'neptune', name: 'Neptune', parent: 'sun', radius: 24_764, shape: [1, 0.98292, 1], colour: [0.4, 0.62, 0.78], spin: [299.36, 0, 43.46, 0, 249.978, 541.1397757], stop: 4.2 },
  { id: 'triton', name: 'Triton', parent: 'neptune', radius: 1353.4, colour: [0.62, 0.56, 0.55], face: [0, -20] },
  { id: 'pluto', name: 'Pluto', parent: 'sun', radius: 1188.3, colour: [0.52, 0.44, 0.37], spin: [132.993, 0, -6.163, 0, 302.695, 56.3625225], face: [175, 25] },
  { id: 'charon', name: 'Charon', parent: 'pluto', radius: 606, colour: [0.32, 0.31, 0.3], face: [0, 45] },
  { id: 'voyager1', name: 'Voyager 1', parent: 'sun', radius: 0.0065, colour: [0.6, 0.55, 0.45], stop: 2.3 },
];

export const WORLDS = Object.fromEntries(list.map((w) => [w.id, { shape: [1, 1, 1], stop: 4.2, ...w }])) as unknown as Record<WorldId, World>;
export const IDS = list.map((w) => w.id);
/** The stops of the grand tour, outward from the Sun. */
export const TOUR = IDS.filter((id) => id === 'sun' || WORLDS[id].parent === 'sun');
export const moonsOf = (id: WorldId) => (id === 'sun' ? [] : IDS.filter((k) => WORLDS[k].parent === id));
/** The planet a moon belongs to, or the world itself. */
export const familyOf = (id: WorldId): WorldId => {
  const { parent } = WORLDS[id];
  return parent && parent !== 'sun' ? parent : id;
};
