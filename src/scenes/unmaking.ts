import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Data3DTexture, LinearFilter, NoBlending, Points, RepeatWrapping, RGBAFormat, Scene, ShaderMaterial, Vector3,
  Vector4, type WebGLRenderer,
} from 'three';
import { binary, noise, slices } from '../core/assets';
import { clamp01, ease, type Frame, LowRes, type Stage } from '../core/stage';
import { HASH, NOISE, RAY } from '../shaders/glsl';

/** Particles per side of the simulated box, and cells per side of the gas maps. */
const SIDE = 128;
/** How far ahead of the camera the repeating box is centred, so that almost every particle is in view. */
const AHEAD = 0.4;
/** Growth of structure at which each gas map was taken. */
const EPOCHS = [0.28, 0.55, 1] as const;
/** Longest distance a particle can have fallen, as a share of the box. */
const FALL = 0.11;

const GAS = /* glsl */ `
uniform highp sampler3D uGas; uniform vec4 uEpoch; uniform vec3 uEye; uniform float uStars, uGlow; varying vec2 vUv;
${NOISE} ${HASH} ${RAY}
void main(){
  vec3 rd = rayDir(vUv); vec3 col = vec3(0.); float jit = ign(gl_FragCoord.xy);
  const int N = 50; float prev = .02;
  for (int i = 0; i < N; i++) {
    float u = (float(i) + jit)/float(N); float t = .02 + .93*u*(.55 + .45*u); float dt = t - prev; prev = t;
    vec3 p = uEye + rd*t; p += n3(p*420.)*.0036;   // fray the threads below the map's own detail
    vec4 g = textureLod(uGas, p + .5/128., 0.);
    float d = dot(vec4(g.rgb, .211), uEpoch);                       // .211 is perfectly even gas
    float thread = smoothstep(.24, .74, d), knot = smoothstep(.60, .98, d);
    vec3 e = mix(vec3(.05,.11,.42), vec3(.52,.22,.95), smoothstep(.1, .8, thread))*thread*thread*7.;
    e += vec3(1.5,.58,.18)*knot*knot*15.*uStars + vec3(1.,.85,.7)*pow(knot, 5.)*16.*uStars;
    e += vec3(.020,.030,.062)*d*1.6;
    col += e*dt*smoothstep(.02, .12, t)*exp(-t*1.9)*smoothstep(.95, .70, t);
  }
  gl_FragColor = vec4(col*uGlow, 1.);
}`;

/**
 * The cosmic web, run backwards. A gravity simulation (tools/build_volumes.py) gives the gas at three epochs and says how
 * far every particle fell from where it began, so scrolling back in time lets all of it climb out again.
 */
export class Unmaking implements Stage {
  readonly scene = new Scene();
  private readonly eye = new Vector3();
  private readonly epoch = new Vector4(0, 0, 1, 0);
  private readonly uniforms = {
    uGrowth: { value: 1 }, uEye: { value: this.eye }, uH: { value: 900 }, uStars: { value: 1 }, uGalaxies: { value: 1 }, uGlow: { value: 1 },
    uGas: { value: null as Data3DTexture | null }, uNoise: { value: null as unknown }, uEpoch: { value: this.epoch },
  };
  private readonly gas = new LowRes(GAS, this.uniforms, 0.46, NoBlending);

  constructor() {
    this.gas.blit.renderOrder = -1;
    this.scene.add(this.gas.blit);
  }

  async load() {
    const [grain, raw, maps] = await Promise.all([noise(), binary('web-psi.bin'), slices('web.webp', SIDE, SIDE, SIDE * EPOCHS.length, 16)]);
    this.uniforms.uNoise.value = grain;
    const cells = SIDE ** 3;
    const packed = new Uint8Array(cells * 4);
    for (let e = 0; e < 3; e++) for (let i = 0; i < cells; i++) packed[i * 4 + e] = maps[(e * cells + i) * 4]!;
    const t = new Data3DTexture(packed, SIDE, SIDE, SIDE);
    t.format = RGBAFormat;
    t.minFilter = t.magFilter = LinearFilter;
    t.wrapS = t.wrapT = t.wrapR = RepeatWrapping;
    t.needsUpdate = true;
    this.uniforms.uGas.value = t;
    this.scene.add(this.matter(raw));
  }

  private matter(raw: ArrayBuffer) {
    const count = raw.byteLength / 8;
    const index = new Uint32Array(raw);
    const bytes = new Int8Array(raw);
    const home = new Uint8Array(count * 4);
    const fall = new Int8Array(count * 4);
    for (let i = 0; i < count; i++) {
      const c = index[i * 2]!;
      home[i * 4] = Math.floor(c / (SIDE * SIDE));
      home[i * 4 + 1] = Math.floor(c / SIDE) % SIDE;
      home[i * 4 + 2] = c % SIDE;
      for (let k = 0; k < 4; k++) fall[i * 4 + k] = bytes[i * 8 + 4 + k]!;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(home, 4));
    g.setAttribute('fall', new BufferAttribute(fall, 4, true));
    g.setDrawRange(0, matchMedia('(pointer: coarse)').matches ? Math.round(count * 0.45) : count);
    const back = `vec3(.5, .5, ${(0.5 + AHEAD).toFixed(2)})`;
    const m = new Points(
      g,
      new ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: AdditiveBlending,
        vertexShader: /* glsl */ `
          attribute vec4 fall; uniform float uGrowth, uH, uStars, uGalaxies, uGlow; uniform vec3 uEye; varying vec3 vC; varying vec4 vShape;
          ${HASH}
          void main(){
            vec3 h = hash33(position.xyz + 11.);
            vec3 p = (position.xyz + .5 + (h - .5)*(1. - uGrowth*.7))/${SIDE}. + fall.xyz*FALL*uGrowth;
            p = fract(p - uEye + ${back}) - ${back};                      // the box repeats, so the flight never runs out
            vec4 v = viewMatrix*vec4(p, 1.); float d = -v.z; gl_Position = projectionMatrix*v;
            float dens = mix(.16, max(fall.w, 0.), smoothstep(0., .85, uGrowth));
            vec2 side = smoothstep(vec2(.5), vec2(.40), abs(p.xy));
            float fade = smoothstep(.88, .30, -p.z)*side.x*side.y*smoothstep(.03, .15, d);
            bool galaxy = h.x < .045*fall.w*fall.w && fall.w > .5;
            float a = h.y*6.28; vShape = vec4(cos(a), sin(a), 1. + h.z*3.2, galaxy ? uGalaxies : 0.);
            float size = uH*.00085/max(d, .02);
            if (galaxy) size = max(size, uH*(.0017 + .0055*pow(h.z, 4.))/max(d, .05)*uGalaxies);
            float k = min(1., size/1.6); gl_PointSize = clamp(size, 1.6, 40.);
            vec3 c = mix(vec3(.10,.16,.46), vec3(.62,.46,1.), smoothstep(.3, .7, dens));
            c = mix(c, vec3(1.4,.85,.5), smoothstep(.70, 1., dens)*uStars)*(.55 + .75*dens);
            c = mix(vec3(.13,.16,.26), c, max(uStars, smoothstep(.05,.8,uGrowth)*.8));
            if (galaxy) c = mix(c, mix(vec3(.75,.84,1.), vec3(1.,.76,.50), h.y)*(.8 + 1.8*h.z), uGalaxies);
            vC = c*fade*k*k*uGlow;
          }`.replace('FALL', FALL.toFixed(4)),
        fragmentShader: /* glsl */ `
          varying vec3 vC; varying vec4 vShape;
          void main(){
            vec2 p = gl_PointCoord*2. - 1.; float r0 = dot(p,p); if (r0 > 1.) discard;
            float soft = exp(-r0*3.4)*(1. - r0);
            vec2 q = vec2(p.x*vShape.x + p.y*vShape.y, (-p.x*vShape.y + p.y*vShape.x)*vShape.z); float r = length(q);
            float g = (exp(-r*9.)*2.4 + exp(-r*3.2)*.45)*(1. - r0);
            gl_FragColor = vec4(vC*mix(soft, g, vShape.w), 1.);
          }`,
      }),
    );
    m.frustumCulled = false;
    return m;
  }

  resize(w: number, h: number) {
    this.uniforms.uH.value = h;
    this.gas.resize(w, h);
  }

  prepass(r: WebGLRenderer) {
    this.gas.render(r);
  }

  update(f: Frame) {
    const { t } = f;
    // The web dissolves between the second line and the last one.
    const growth = (1 - ease(0.24, 0.92, t)) ** 1.1;
    this.uniforms.uGrowth.value = growth;
    const [a, b, c] = EPOCHS;
    const first = clamp01(growth / a);
    const second = clamp01((growth - a) / (b - a));
    const third = clamp01((growth - b) / (c - b));
    this.epoch.set(first * (1 - second), second * (1 - third), third, 1 - first);
    this.uniforms.uGalaxies.value = 1 - ease(0.52, 0.7, t);
    this.uniforms.uStars.value = 1 - ease(0.66, 0.84, t);
    this.uniforms.uGlow.value = 1 - 0.4 * ease(0.8, 0.95, t);
    const way = t * 0.5 + f.time * 0.0022;
    this.eye.set(0.21 + way * 0.12, 0.37 + Math.sin(way * 3) * 0.05, 0.64 - way);
    const cam = f.camera;
    cam.position.set(0, 0, 0);
    cam.up.set(0, 1, 0);
    cam.rotation.set(f.pointer.y * 0.04 - f.drag.y * 0.25, -f.pointer.x * 0.05 + Math.sin(f.drag.x) * 0.25, 0.1 + t * 0.3, 'YXZ');
    cam.fov = f.aspect < 1 ? 58 : 42;
    cam.aspect = f.aspect;
    cam.near = 0.001;
    cam.far = 4;
    cam.updateProjectionMatrix();
    this.gas.aim(cam);
    f.grade.exposure = 1.05;
    f.grade.bloom = 0.6;
    f.grade.vignette = 0.5;
  }
}
