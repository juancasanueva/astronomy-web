import type { Relief } from './soils';
import { Terrain } from './terrain';

export interface TerrainOrder {
  relief: Relief;
  radius: number;
  seed: number;
  rings: number;
  around: number;
  /** Which way the visitor faces, and half the width of the view. */
  yaw: number;
  spread: number;
  /** Rocks as x, z and size. */
  rocks: Float32Array;
}

/** Shaping the ground takes most of a second, so it happens away from the page. */
addEventListener('message', (e: MessageEvent<TerrainOrder>) => {
  const { relief, radius, seed, rings, around, yaw, spread, rocks } = e.data;
  // look for a spot where no hill blocks the view
  let best = { rise: 9, t: undefined as unknown as Terrain };
  for (let i = 0; i < 9 && best.rise > 0.035; i++) {
    const t = new Terrain(relief, radius, seed + i * 1009);
    const rise = t.obstruction(yaw, spread);
    if (rise < best.rise) best = { rise, t };
  }
  const { t } = best;
  const mesh = t.mesh(rings, around, 1.7, rocks);
  const heights = new Float32Array(rocks.length / 3);
  for (let i = 0; i < heights.length; i++) {
    const [x, z] = [rocks[i * 3]!, rocks[i * 3 + 1]!];
    heights[i] = t.height(x, z, Math.hypot(x, z) * 0.015) - t.drop(Math.hypot(x, z));
  }
  const parts = [mesh.position, mesh.normal, mesh.index, mesh.shade, mesh.skyline, mesh.hug, heights];
  postMessage({ ...mesh, heights }, { transfer: parts.map((p) => p.buffer) });
});
