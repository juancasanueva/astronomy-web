import { Matrix4, type PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { AU_KM } from '../core/ephemeris';
import { clamp01, ease } from '../core/stage';
import { Voyage } from './flight';
import type { Motion } from './motion';
import { WORLDS, type WorldId } from './worlds';

const UP = new Vector3(0, 1, 0);
const RAD = Math.PI / 180;
const LOWEST = 1.12;
export const PHASE = 58;
const HIGHEST = 130 * AU_KM;
/** Height of the first view: the inner planets, the asteroids and Jupiter. */
export const OVERVIEW = 15 * AU_KM;

const polar = (az: number, el: number, out: Vector3) => out.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
const between = (a: Vector3, b: Vector3, t: number, out: Vector3) => {
  const q = new Quaternion().setFromUnitVectors(a, b);
  return out.copy(a).applyQuaternion(new Quaternion().slerp(q, t));
};

/** The camera and whoever is steering it. Positions are kilometres from the Sun. */
export class Rig {
  readonly position = new Vector3();
  readonly target = new Vector3();
  focus: WorldId = 'sun';
  height = OVERVIEW;
  /** 0 to 1 while travelling, otherwise undefined. */
  progress?: number;
  origin: WorldId = 'sun';
  along = 1;
  private wanted = OVERVIEW;
  private az = 0.6;
  private el = 0.42;
  private spin = 0;
  private lift = 0;
  private trip?: { path: Voyage; age: number; offset: Vector3; from: Vector3; to: Vector3 };
  private readonly dir = polar(0.6, 0.42, new Vector3());
  private last = new Vector3();
  /** Kilometres a second the camera covered since the last frame. */
  speed = 0;

  constructor(private readonly motion: Motion) {}

  get travelling() {
    return !!this.trip;
  }

  /** Where the camera settles around a world: well lit, its best side in view, and with its planet in the picture if it is a moon. */
  private compose(id: WorldId): Vector3 {
    const w = WORLDS[id];
    if (id === 'sun') return polar(this.az, 0.24, new Vector3());
    const at = this.motion.position(id);
    const sun = at.clone().negate().normalize();
    const turn = this.motion.orientation(id);
    const pole = UP.clone().applyQuaternion(turn);
    // From Voyager the Sun itself is the companion: one star among the others.
    const host = id === 'voyager1' ? 'sun' : w.parent !== 'sun' ? w.parent : undefined;
    const to = host && this.motion.position(host).clone().sub(at);
    const wide = to && host !== 'sun' ? Math.asin(Math.min(1, WORLDS[host!].radius / to.length())) / RAD : 0;
    to?.normalize();
    const face = w.face && new Vector3(Math.cos(w.face[1] * RAD) * Math.cos(w.face[0] * RAD), Math.sin(w.face[1] * RAD), -Math.cos(w.face[1] * RAD) * Math.sin(w.face[0] * RAD)).applyQuaternion(turn);
    const best = { score: -99, dir: new Vector3() };
    const [d, right, up] = [new Vector3(), new Vector3(), new Vector3()];
    for (let i = 0; i < 72; i++) {
      for (let el = -0.9; el < 0.95; el += 0.1) {
        polar((i / 72) * Math.PI * 2, el, d);
        const phase = d.angleTo(sun) / RAD;
        let score = id === 'voyager1' ? 0 : 1.5 * Math.exp(-(((phase - this.phase) / 34) ** 2));
        if (id === 'saturn') score += Math.exp(-(((Math.abs(d.dot(pole)) - 0.24) / 0.1) ** 2)) * 0.8 * (d.dot(pole) * sun.dot(pole) > 0 ? 1 : 0.2);
        if (face) score += 0.7 * d.dot(face);
        if (to) {
          // The words fill the lower left, so the planet belongs above them, just past the moon's edge.
          right.crossVectors(UP, d).normalize();
          up.crossVectors(d, right);
          const ahead = -to.dot(d);
          const x = Math.atan2(to.dot(right), ahead) / RAD;
          const y = Math.atan2(to.dot(up), ahead) / RAD;
          const [wx, wy] = [x + 11 + 0.3 * wide, y - 10 - 0.45 * wide];
          score += 1.2 * Math.exp(-(wx * wx + wy * wy) / 110);
          // better hidden behind us than under the text
          if (ahead > 0 && x < 4 && y < wide * 0.6 && x > -34 - wide && y > -20 - wide) score -= 0.8;
        }
        // stay near the current bearing when nothing else decides
        score += 0.12 * d.dot(this.dir) - Math.abs(el - 0.2) * 0.22;
        if (score > best.score) Object.assign(best, { score, dir: d.clone() });
      }
    }
    return best.dir;
  }

  /** More than 1 on tall screens, where the globe has to share the width. */
  private get roomy() {
    return 1.55 - 0.55 * ease(0.8, 1.25, innerWidth / innerHeight);
  }

  /** Angle between the Sun and the camera that suits a globe: enough shadow to look round. */
  phase = PHASE;

  /** Sets course. A `height` in km overrides the usual distance. */
  go(id: WorldId, height = WORLDS[id].stop * WORLDS[id].radius * this.roomy, instant = false, toward?: Vector3): void {
    const place = this.motion.position(id);
    const to = toward?.clone() ?? this.compose(id);
    this.origin = this.focus;
    this.focus = id;
    if (instant) {
      this.trip = undefined;
      this.progress = undefined;
      this.along = 1;
      this.settle(to, height);
      this.target.copy(place);
      return;
    }
    const offset = this.target.clone().sub(place);
    this.trip = { path: new Voyage(this.height, height, offset.length()), age: 0, offset, from: this.dir.clone(), to };
    // travel with the world we are leaving until the pull-back hides that it moves
    this.wanted = height;
  }

  private settle(dir: Vector3, height: number) {
    this.dir.copy(dir);
    this.el = Math.asin(Math.max(-1, Math.min(1, dir.y)));
    this.az = Math.atan2(dir.x, dir.z);
    this.height = this.wanted = height;
    this.spin = this.lift = 0;
  }

  turn(dx: number, dy: number) {
    if (this.trip) return;
    this.spin -= dx;
    this.lift += dy;
  }

  zoom(factor: number) {
    if (this.trip) return;
    const r = WORLDS[this.focus].radius;
    this.wanted = Math.min(HIGHEST, Math.max(r * LOWEST, this.wanted * factor));
  }

  update(dt: number, sway: { x: number; y: number }) {
    const place = this.motion.position(this.focus);
    if (this.trip) {
      const { path, offset, from, to } = this.trip;
      this.trip.age += dt;
      const t = clamp01(this.trip.age / path.seconds);
      // gentle at both ends, steady in between
      const u = t < 0.5 ? 0.5 * (2 * t) ** 1.7 : 1 - 0.5 * (2 - 2 * t) ** 1.7;
      const p = path.at(u);
      this.progress = t;
      this.along = p.along;
      this.height = p.height;
      between(from, to, ease(0.05, 0.95, t), this.dir);
      this.target.copy(offset).multiplyScalar(1 - p.along).add(place);
      if (t >= 1) {
        this.trip = undefined;
        this.progress = undefined;
        this.along = 1;
        this.settle(to, path.at(1).height);
      }
    } else {
      this.az += this.spin * dt;
      this.el = Math.max(-1.45, Math.min(1.45, this.el + this.lift * dt));
      const drag = Math.exp(-dt * 4.2);
      this.spin *= drag;
      this.lift *= drag;
      this.height = Math.exp(Math.log(this.height) + (Math.log(this.wanted) - Math.log(this.height)) * (1 - Math.exp(-dt * 6)));
      polar(this.az + sway.x * 0.05, Math.max(-1.5, Math.min(1.5, this.el + sway.y * 0.035)), this.dir);
      this.target.copy(place);
    }
    this.position.copy(this.target).addScaledVector(this.dir, this.height);
    const moved = this.position.distanceTo(this.last);
    this.speed = dt > 0 ? moved / dt : 0;
    this.last.copy(this.position);
  }

  /** Points the camera, with the subject moved aside so the words have room. */
  aim(camera: PerspectiveCamera) {
    camera.position.set(0, 0, 0);
    camera.quaternion.setFromRotationMatrix(new Matrix4().lookAt(this.dir, new Vector3(), UP));
    camera.updateMatrixWorld();
  }
}
