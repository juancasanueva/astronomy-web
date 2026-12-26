import {
  type Blending, Matrix3, Mesh, NoBlending, HalfFloatType, LinearFilter, OrthographicCamera, PerspectiveCamera,
  PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, type IUniform, type WebGLRenderer,
} from 'three';
import { FULLSCREEN_VERT } from '../shaders/glsl';

/** Look of a frame. Stages change what they need; the rest returns to these defaults every frame. */
export interface Grade {
  exposure: number;
  bloom: number;
  vignette: number;
  negative: number;
  fade: number;
}
export const DEFAULT_GRADE: Grade = { exposure: 1, bloom: 0.55, vignette: 0.42, negative: 0, fade: 1 };

export interface Frame {
  /** Progress through the chapter, 0 to 1. */
  t: number;
  time: number;
  dt: number;
  /** Smoothed pointer, -1 to 1. */
  pointer: Vector2;
  /** Orbit from dragging, in radians, easing back to zero. */
  drag: Vector2;
  camera: PerspectiveCamera;
  aspect: number;
  grade: Grade;
}

export interface Stage {
  readonly scene: Scene;
  load(): Promise<void>;
  update(f: Frame): void;
  /** Offscreen work before the main pass. */
  prepass?(renderer: WebGLRenderer): void;
  resize?(w: number, h: number): void;
}

const quad = new PlaneGeometry(2, 2);
const ortho = new OrthographicCamera();

export function fullscreen(material: ShaderMaterial): Mesh {
  const m = new Mesh(quad, material);
  m.frustumCulled = false;
  return m;
}

/** A ray-marched fullscreen pass drawn at reduced resolution, then laid into the scene. */
export class LowRes {
  readonly material: ShaderMaterial;
  readonly blit: Mesh;
  readonly target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  private readonly scene = new Scene();
  private camera?: PerspectiveCamera;

  constructor(
    fragmentShader: string,
    readonly uniforms: Record<string, IUniform>,
    private readonly factor: number,
    blending: Blending = NoBlending,
  ) {
    Object.assign(uniforms, {
      uCam: { value: new Matrix3() },
      uPos: { value: new Vector3() },
      uTan: { value: new Vector2() },
    });
    this.material = new ShaderMaterial({ vertexShader: FULLSCREEN_VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false });
    this.scene.add(fullscreen(this.material));
    this.blit = fullscreen(
      new ShaderMaterial({
        vertexShader: FULLSCREEN_VERT,
        fragmentShader: 'uniform sampler2D uMap; varying vec2 vUv; void main(){ gl_FragColor = texture2D(uMap, vUv); }',
        uniforms: { uMap: { value: this.target.texture } },
        depthTest: false,
        depthWrite: false,
        blending,
        transparent: blending !== NoBlending,
        premultipliedAlpha: true,
      }),
    );
  }

  resize(w: number, h: number) {
    this.target.setSize(Math.max(2, Math.round(w * this.factor)), Math.max(2, Math.round(h * this.factor)));
  }

  /** The camera is read when drawing, so a zoom applied after the stage's own update still lines up. */
  aim(camera: PerspectiveCamera) {
    this.camera = camera;
  }

  render(renderer: WebGLRenderer) {
    const camera = this.camera!;
    camera.updateMatrixWorld();
    (this.uniforms.uCam!.value as Matrix3).setFromMatrix4(camera.matrixWorld);
    (this.uniforms.uPos!.value as Vector3).setFromMatrixPosition(camera.matrixWorld);
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    (this.uniforms.uTan!.value as Vector2).set(tan * camera.aspect, tan);
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, ortho);
  }
}

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Smoothstep. */
export const ease = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** On tall screens the words sit under the subject, not beside it: slide the view by a fraction of the frame. */
export function nudge(camera: PerspectiveCamera, x: number, y: number) {
  const k = 1 - ease(0.7, 1.15, camera.aspect);
  const tan = Math.tan((camera.fov * Math.PI) / 360);
  camera.rotateY(Math.atan(x * k * tan * camera.aspect));
  camera.rotateX(-Math.atan(y * k * tan));
}

/** Smooth path through keyed camera poses: [t, position, target, fov]. */
export type Key = readonly [t: number, pos: readonly [number, number, number], look: readonly [number, number, number], fov: number];

const catmull = (a: number, b: number, c: number, d: number, t: number) =>
  0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

const target = new Vector3();
export function fly(camera: PerspectiveCamera, keys: readonly Key[], t: number, aspect: number): Vector3 {
  let i = keys.findIndex((k) => t < k[0]) - 1;
  if (i === -2) i = keys.length - 2;
  i = Math.max(0, Math.min(keys.length - 2, i));
  const [k0, k1, k2, k3] = [keys[Math.max(0, i - 1)]!, keys[i]!, keys[i + 1]!, keys[Math.min(keys.length - 1, i + 2)]!];
  const u = clamp01((t - k1[0]) / (k2[0] - k1[0]));
  const s = (n: 1 | 2, axis: 0 | 1 | 2) => catmull(k0[n][axis], k1[n][axis], k2[n][axis], k3[n][axis], u);
  camera.position.set(s(1, 0), s(1, 1), s(1, 2));
  target.set(s(2, 0), s(2, 1), s(2, 2));
  const fov = mix(k1[3], k2[3], u * u * (3 - 2 * u));
  // Tall screens keep the subject in frame by widening the view.
  camera.fov = aspect < 1.2 ? Math.min(100, (Math.atan(Math.tan((fov * Math.PI) / 360) * mix(1, 1.2 / aspect, 0.75)) * 360) / Math.PI) : fov;
  camera.aspect = aspect;
  camera.up.set(0, 1, 0);
  camera.lookAt(target);
  camera.updateProjectionMatrix();
  return target;
}
