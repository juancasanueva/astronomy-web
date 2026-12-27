import { Matrix4, type PerspectiveCamera, Vector3 } from 'three';
import { Leap } from './leap';
import type { Motion } from './motion';
import { compass, type Site } from './site';
import { GRAVITY } from './soils';
import { WORLDS, type WorldId } from './worlds';

const RAD = Math.PI / 180;

/** A visitor on the ground: where they are, where they look, and whether they are in the air. */
export class Stand {
  readonly leap: Leap;
  /** Position in kilometres from the Sun, and the directions there. */
  readonly position = new Vector3();
  axes = { up: new Vector3(0, 1, 0), east: new Vector3(1, 0, 0), north: new Vector3(0, 0, -1) };
  private yaw: number;
  private pitch: number;
  private fov: number;
  private wanted: { yaw: number; pitch: number; fov: number };
  private readonly widest: number;

  constructor(readonly id: WorldId, readonly site: Site, private readonly eye: number, tall: boolean) {
    this.leap = new Leap(GRAVITY[id]!, WORLDS[id].radius * 1000);
    this.fov = site.fov * (tall ? 1.3 : 1);
    this.widest = Math.max(58, this.fov);
    this.yaw = site.yaw;
    this.pitch = site.pitch;
    this.wanted = { yaw: this.yaw, pitch: this.pitch, fov: this.fov };
  }

  /** Height of the eyes above the ground, in metres. */
  get tall() {
    return this.eye + this.leap.height;
  }

  turn(dx: number, dy: number) {
    const k = this.fov * RAD * 0.055;
    this.look(-dx * k, dy * k);
  }

  private look(yaw: number, pitch: number) {
    this.wanted.yaw += yaw;
    this.wanted.pitch = Math.max(-1.2, Math.min(1.5, this.wanted.pitch + pitch));
  }

  /** Like a pair of binoculars: nothing comes closer, it only looks larger. `x` and `y` are half heights of the picture from its middle to the point that stays put. */
  zoom(factor: number, x = 0, y = 0) {
    const from = this.wanted.fov * RAD * 0.5;
    this.wanted.fov = Math.max(3, Math.min(this.widest, this.wanted.fov * factor));
    const change = Math.tan(from) - Math.tan(this.wanted.fov * RAD * 0.5);
    this.look(Math.atan(x * change) / Math.max(0.3, Math.cos(this.wanted.pitch)), Math.atan(y * change));
  }

  /** `rate` is how fast the page's clock runs. */
  update(dt: number, motion: Motion, rate = 1) {
    this.leap.tick(dt * this.leap.hurry(rate));
    const k = 1 - Math.exp(-dt * 9);
    this.yaw += (this.wanted.yaw - this.yaw) * k;
    this.pitch += (this.wanted.pitch - this.pitch) * k;
    this.fov += (this.wanted.fov - this.fov) * k;
    this.axes = compass(motion, this.id, this.site.place);
    this.position.copy(motion.position(this.id)).addScaledVector(this.axes.up, WORLDS[this.id].radius + this.tall * 0.001);
  }

  aim(camera: PerspectiveCamera, sway: { x: number; y: number }) {
    const { up, east, north } = this.axes;
    const [yaw, pitch] = [this.yaw + sway.x * 0.02, this.pitch + sway.y * 0.012];
    const ahead = up.clone().multiplyScalar(Math.sin(pitch)).addScaledVector(north, Math.cos(pitch) * Math.cos(yaw)).addScaledVector(east, Math.cos(pitch) * Math.sin(yaw));
    camera.fov = this.fov;
    camera.position.set(0, 0, 0);
    camera.quaternion.setFromRotationMatrix(new Matrix4().lookAt(new Vector3(), ahead, up));
    camera.updateMatrixWorld();
  }
}
