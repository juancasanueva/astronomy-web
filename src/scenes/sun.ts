import {
  AdditiveBlending, BufferAttribute, BufferGeometry, LineSegments, Mesh, PlaneGeometry, Scene, ShaderMaterial, SphereGeometry, Vector3,
} from 'three';
import { noise } from '../core/assets';
import { direction, orient, Sky } from '../core/sky';
import { ease, fly, type Frame, type Key, mix, type Stage } from '../core/stage';
import { SUN_CORONA, SUN_SURFACE } from '../shaders/sun';
import { makeEarth } from './moon';

const R = 10;
const PATH: Key[] = [
  [0, [0, 8, 90], [0, 0, 0], 40],
  [0.22, [0, 6.5, 30], [0, 6.2, 0], 40],
  [0.5, [1.6, 8.6, 18.4], [1.2, 9.6, 0], 42],
  [0.8, [4.4, 10.2, 11.2], [2.2, 10.9, -1], 46],
  [1, [5.4, 13.2, 3.5], [1, 15.5, -14], 66],
];

/** Active regions: direction from the centre, footpoint distance, arcade length, strand count, arcade angle. */
const REGIONS: [dir: [number, number, number], span: number, length: number, strands: number, turn: number][] = [
  [[0.25, 1, 0.12], 2.9, 1.3, 420, 0.35],
  [[-0.44, 1, 0.1], 1.9, 1.5, 300, 1.0],
  [[0.74, 1, 0], 1.5, 1.0, 220, 0.2],
  [[-0.95, 0.95, 0.1], 2.1, 0.9, 200, 0.5],
  [[0.0, 0.9, 0.62], 0.9, 1.1, 200, 0.9],
  [[1.3, 0.8, 0.1], 2.2, 1.2, 200, 0.7],
];

export class Sun implements Stage {
  readonly scene = new Scene();
  private readonly sky = new Sky({ milky: 0.1, stars: 0.35, dust: 0 });
  private readonly earth = makeEarth((R / 109) * 1.0, new Vector3(-0.2, -1, 0.35).normalize());
  private readonly uniforms = { uTime: { value: 0 }, uNoise: { value: null as unknown }, uAspect: { value: 1 } };

  constructor() {
    orient(direction(180, 20), new Vector3(0, 0.6, -1), 0, this.sky.orientation);
    const surface = new Mesh(
      new SphereGeometry(R, 192, 128),
      new ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: 'varying vec3 vO; varying vec3 vV; void main(){ vO = normalize(position); vV = cameraPosition - position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: SUN_SURFACE,
      }),
    );
    // Spicules and glow just above the limb, then the corona fading into space.
    const corona = new Mesh(
      new PlaneGeometry(1, 1),
      new ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        vertexShader: /* glsl */ `
          varying vec2 vP; varying float vScale;
          void main(){
            // a disc through the visible limb, always facing the camera
            float d = length(cameraPosition); vec3 f = cameraPosition/d;
            float back = ${R.toFixed(1)}*${R.toFixed(1)}/d; float rim = sqrt(${(R * R).toFixed(1)} - back*back);
            vec3 r = normalize(cross(vec3(0.,1.,0.), f)), u = cross(f, r);
            vP = position.xy * 8.; vScale = rim;
            gl_Position = projectionMatrix * viewMatrix * vec4(f*back + (r*vP.x + u*vP.y)*rim, 1.);
          }`,
        fragmentShader: SUN_CORONA,
      }),
    );
    corona.frustumCulled = false;
    this.earth.earth.position.set(3.55, 12.55, 3.1);
    this.scene.add(this.sky, surface, corona, this.loops(), this.earth.earth);
  }

  /** Coronal loops: bundles of magnetic field lines with plasma running along them. */
  private loops() {
    const SEG = 56;
    const total = REGIONS.reduce((n, r) => n + r[3] * 2, 0);
    const pos = new Float32Array(total * SEG * 6);
    const info = new Float32Array(total * SEG * 6);
    let s = 1234;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;
    let k = 0;
    const [p, side, a, b, up] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
    for (const [dir, span, length, strands, turn] of REGIONS) {
      const c = new Vector3(...dir).normalize();
      side.crossVectors(new Vector3(0, 0, 1), c).normalize().applyAxisAngle(c, turn);
      const across = new Vector3().crossVectors(c, side);
      let [bundle, bundleSize, lean] = [0, 0.5, 0];
      for (let i = 0; i < strands * 2; i++) {
        // strands gather in bundles that share a height and a place along the arcade
        if (i % 5 === 0) [bundle, bundleSize, lean] = [gauss() * length * 1.25, 0.2 + rnd() ** 1.5 * 0.8, gauss() * 0.75];
        const size = bundleSize * (0.9 + rnd() * 0.2);
        const half = span * size * 0.5;
        a.copy(c).multiplyScalar(R).addScaledVector(side, -half + gauss() * 0.05).addScaledVector(across, bundle * 0.6 + gauss() * 0.06).setLength(R * 0.998);
        b.copy(c).multiplyScalar(R).addScaledVector(side, half + gauss() * 0.05).addScaledVector(across, bundle * 0.6 + lean * size + gauss() * 0.06).setLength(R * 0.998);
        up.copy(a).add(b).normalize().addScaledVector(across, lean * 0.45 + bundle * 0.12).normalize();
        const h = half * (1.2 + lean * 0.35 + gauss() * 0.16);
        const seed = rnd();
        const at = (u: number) => {
          const ang = u * Math.PI;
          return p.copy(a).lerp(b, 0.5 - 0.5 * Math.cos(ang)).addScaledVector(up, Math.sin(ang) * h);
        };
        for (let j = 0; j < SEG; j++) {
          for (const u of [j / SEG, (j + 1) / SEG]) {
            at(u).toArray(pos, k * 3);
            info.set([u, seed, size], k * 3);
            k++;
          }
        }
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('info', new BufferAttribute(info, 3));
    return new LineSegments(
      g,
      new ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        vertexShader: /* glsl */ `
          attribute vec3 info; uniform float uTime; varying vec3 vI;
          void main(){
            vI = info; float w = sin(info.x*3.14159);
            vec3 p = position + vec3(sin(uTime*.6 + info.y*30.), sin(uTime*.5 + info.y*17.), cos(uTime*.4 + info.y*23.)) * .02 * w;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
          }`,
        fragmentShader: /* glsl */ `
          uniform float uTime; varying vec3 vI;
          void main(){
            float dir = vI.y > .5 ? 1. : -1.;
            float run = fract(vI.x*1.2*dir - uTime*(.05 + vI.y*.09) + vI.y*13.);
            float blob = pow(run, 5.) + .5*pow(fract(run*2.3 + .4), 9.);
            float foot = exp(-min(vI.x, 1. - vI.x)*9.);
            vec3 c = mix(vec3(1.3,.30,.04), vec3(1.9,.92,.32), vI.y);
            gl_FragColor = vec4(c * (.022 + blob*.24 + foot*.17) * (.35 + vI.y), 1.);
          }`,
      }),
    );
  }

  async load() {
    [this.uniforms.uNoise.value] = await Promise.all([noise(), this.sky.load(), this.earth.load()]);
  }

  update(f: Frame) {
    this.uniforms.uTime.value = f.time;
    fly(f.camera, PATH, f.t, f.aspect);
    f.camera.position.x += f.pointer.x * 0.35;
    f.camera.position.y += f.pointer.y * 0.2;
    f.camera.near = 0.05;
    f.camera.far = 300;
    f.camera.updateProjectionMatrix();
    this.sky.update(f.time, 1);
    f.grade.exposure = mix(0.8, 0.9, ease(0.2, 0.6, f.t));
    f.grade.bloom = 0.6;
  }
}
