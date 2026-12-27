import { Vector3 } from 'three';
import type { Motion } from './motion';
import { COMPANION, SOILS } from './soils';
import { WORLDS, type WorldId } from './worlds';

const DEG = 180 / Math.PI;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

export interface Site {
  /** Direction from the centre, turning with the world. */
  place: Vector3;
  /** Direction to face, as an angle from north towards east. */
  yaw: number;
  /** How far to look up, in radians. */
  pitch: number;
  /** Height of the view in degrees, narrower where the companion looks small. */
  fov: number;
}

export const companionOf = (id: WorldId) => COMPANION[id] ?? (WORLDS[id].parent !== 'sun' ? WORLDS[id].parent : undefined);

/** North, east and up at a place, in the page's axes. */
export function compass(m: Motion, id: WorldId, place: Vector3) {
  const turn = m.orientation(id);
  const up = place.clone().applyQuaternion(turn).normalize();
  const pole = new Vector3(0, 1, 0).applyQuaternion(turn);
  const east = pole.cross(up).normalize();
  return { up, east, north: up.clone().cross(east) };
}
const bell = (x: number, middle: number, width: number) => Math.exp(-(((x - middle) / width) ** 2));

/** A place where the Sun is up, low enough for long shadows, with the planet standing over the horizon. */
export function pickSite(m: Motion, id: WorldId): Site {
  const at = m.position(id);
  const radius = WORLDS[id].radius;
  const soil = SOILS[id];
  const hidden = (soil?.weather?.cover ?? 0) > 0.9;
  const host = hidden ? undefined : companionOf(id);
  const turn = m.orientation(id).clone().invert();
  const sun = at.clone().negate().normalize().applyQuaternion(turn);
  const to = host && m.position(host).clone().sub(at).applyQuaternion(turn).divideScalar(radius);
  const size = host ? Math.asin(Math.min(1, WORLDS[host].radius / (to!.length() * radius))) * DEG : 0;
  const sunWish = soil?.sun ?? 24;
  const best = { score: -1, place: new Vector3(0, 0, 1) };
  const p = new Vector3();
  const v = new Vector3();
  for (let i = 0; i < 2400; i++) {
    const y = 1 - (2 * i + 1) / 2400;
    const r = Math.sqrt(1 - y * y);
    p.set(r * Math.cos(i * GOLDEN), y, r * Math.sin(i * GOLDEN));
    if (Math.abs(y) > 0.94) continue;
    const el = Math.asin(p.dot(sun)) * DEG;
    if (el < 3) continue;
    let score = 0.04 + bell(el, sunWish, 16);
    if (to) {
      v.copy(to).sub(p).normalize();
      score *= 0.001 + bell(Math.asin(v.dot(p)) * DEG, size * 0.9 + 8, 7);
      // light from the side shows the shape of the ground
      const flat = v.addScaledVector(p, -v.dot(p)).normalize().dot(sun.clone().addScaledVector(p, -sun.dot(p)).normalize());
      score *= 0.5 + 0.5 * bell(Math.acos(Math.max(-1, Math.min(1, flat))) * DEG, 95, 50);
    }
    if (score > best.score) Object.assign(best, { score, place: p.clone() });
  }
  const { up, east, north } = compass(m, id, best.place);
  const look = host ? m.position(host).clone().sub(at).addScaledVector(up, -radius) : at.clone().negate();
  let yaw = Math.atan2(look.dot(east), look.dot(north));
  // with only the Sun for company, keep it at the edge of the view
  if (!host) yaw += hidden && id !== 'mars' ? 1.1 : 0.42;
  const fov = host ? Math.min(52, Math.max(24, (size * 2) / 0.2)) : 50;
  const rise = host ? Math.asin(look.normalize().dot(up)) * DEG : 0;
  return { place: best.place, yaw, fov, pitch: Math.max(fov * 0.13, rise - fov * 0.2) / DEG };
}
