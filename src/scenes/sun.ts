import {
  AdditiveBlending, BufferAttribute, BufferGeometry, LineSegments, Mesh, PlaneGeometry, Scene, ShaderMaterial, SphereGeometry, Vector3,
} from 'three';
import { noise } from '../core/assets';
import { direction, orient, Sky } from '../core/sky';
import { ease, fly, type Frame, type Key, mix, type Stage } from '../core/stage';
import { NOISE } from '../shaders/glsl';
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
        fragmentShader: /* glsl */ `
          uniform float uTime; varying vec3 vO; varying vec3 vV;
          ${NOISE}
          void main(){
            vec3 o = normalize(vO), v = normalize(vV); float mu = clamp(dot(o, v), 0., 1.);
            float t = uTime*.05;
            vec3 w = vec3(n3(o*9.+t), n3(o*9.+11.-t), n3(o*9.+23.));
            vec3 q = o*34. + w*2.2;
            float big = fbm5(o*6. + w*.5 + t*.3);
            float cells = fbm5(q*1.9 + vec3(0., t*2., 0.));
            float net = 1. - abs(n3(o*52. + w*1.6 + t) + .35*n3(o*121. + w*2.));   // chromospheric network
            float fine = n3(o*260. + w*7. + t*5.)*.55 + n3(o*560. + w*9. - t*8.)*.45;
            // fibrils combed along the field, tighter near the active regions
            vec3 f = vec3(n3(o*4.+3.), n3(o*4.+17.), n3(o*4.+29.));
            vec3 along = normalize(cross(o, f + .001));
            float comb = n3((o - along*dot(o, along)*.9)*170. + w*4.)*.6 + n3((o - along*dot(o, along)*.9)*340. + w*4.)*.4;
            float field = n3(o*3.1 + 41.) + big*.22;
            float spots = smoothstep(.50, .62, field), pen = smoothstep(.40, .52, field);
            float heat = .50 + big*.34 + cells*.34 + (net - .55)*.42 + comb*.36 + fine*.22;
            float line = abs(n3(o*2.3 + 9.) + .30*n3(o*7. + 2.) + .10*n3(o*23.));
            heat -= smoothstep(.055, .0, line) * smoothstep(-.1, .25, n3(o*3.3 + 70.)) * .55;   // dark filaments
            heat += pen * (1. - spots) * .34 - spots * .95;
            heat = max(heat, 0.);
            vec3 c = mix(vec3(.10,.005,.0), vec3(.95,.115,.010), smoothstep(0., .5, heat));
            c = mix(c, vec3(2.3,.62,.075), smoothstep(.42, .90, heat));
            c = mix(c, vec3(5.0,2.9,1.10), smoothstep(.86, 1.45, heat));
            float limb = pow(1. - mu, 3.);
            c *= mix(1., .62, smoothstep(0., .8, 1. - mu));
            c += vec3(1.9,.40,.05) * pow(1. - mu, 5.) * (1. + cells*.8);
            gl_FragColor = vec4(c * .82, 1.);
          }`,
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
        fragmentShader: /* glsl */ `
          uniform float uTime; varying vec2 vP; varying float vScale;
          ${NOISE}
          void main(){
            float r = length(vP); if (r < .985) discard;
            float h = (r - 1.) * vScale; vec2 a = vP/r; float t = uTime*.05;
            float spic = n3(vec3(a*130., t*3.))*.5 + n3(vec3(a*300., -t*5.))*.5;
            float fringe = exp(-max(h,0.)*(7. - spic*5.)) * (1.1 + spic);
            float ray = fbm3(vec3(a*7., h*.10 - t)) + .5*fbm3(vec3(a*22., h*.25 - t*2.));
            float cor = exp(-max(h,0.)*.34) * (.40 + ray*.55) + exp(-max(h,0.)*.10)*.07*(1. + ray);
            vec3 c = vec3(2.6,.55,.07)*fringe + vec3(1.1,.34,.09)*max(cor, 0.)*.55;
            gl_FragColor = vec4(c * smoothstep(8., 5., r), 1.);
          }`,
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
