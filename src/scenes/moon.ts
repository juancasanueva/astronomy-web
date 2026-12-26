import { BackSide, Color, AdditiveBlending, Mesh, Quaternion, Scene, ShaderMaterial, SphereGeometry, Vector3, type Texture } from 'three';
import { noise, texture } from '../core/assets';
import { direction, orient, Sky } from '../core/sky';
import { ease, fly, type Frame, type Key, mix, type Stage } from '../core/stage';
import { NOISE } from '../shaders/glsl';

/** Metres of relief across the 8-bit height map, over the lunar radius. */
const RELIEF = (10685.5 + 8981.5) / 1_737_400;

const PATH: Key[] = [
  [0, [1.5, 1.6, 14], [0, 0, 0], 38],
  [0.24, [-1.15, 0.42, 4.1], [-1.0, 0.12, 0], 38],
  [0.5, [-1.35, 0.62, 2.75], [-0.95, 0.46, 0], 40],
  [0.74, [-0.62, 1.36, 1.72], [-0.52, 0.92, -1.1], 42],
  [0.9, [-0.2, 1.62, 0.7], [-0.7, 1.5, -4], 48],
  [1, [0.1, 1.9, -1.6], [-1.6, 1.7, -8], 62],
];

/** Planet Earth, small enough that two maps and a rim of air are plenty. */
export function makeEarth(radius: number, sun: Vector3) {
  const uniforms = {
    uDay: { value: null as Texture | null },
    uNight: { value: null as Texture | null },
    uSun: { value: sun },
    uGain: { value: 1 },
  };
  const earth = new Mesh(
    new SphereGeometry(radius, 64, 32),
    new ShaderMaterial({
      uniforms,
      vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 w = modelMatrix*vec4(position,1.); vN = normalize(mat3(modelMatrix)*normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix*viewMatrix*w; }',
      fragmentShader: /* glsl */ `
        uniform sampler2D uDay, uNight; uniform vec3 uSun; uniform float uGain; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main(){
          vec3 n = normalize(vN); float d = dot(n, uSun), rim = 1. - max(dot(n, vV), 0.);
          vec3 c = pow(texture2D(uDay, vUv).rgb, vec3(2.2)) * smoothstep(-.05, .6, d) * 1.5;
          c += vec3(1.,.62,.28) * pow(texture2D(uNight, vUv).r, 1.6) * smoothstep(.08, -.12, d) * .7;
          c += vec3(.16,.42,1.) * pow(rim, 2.6) * smoothstep(-.18, .35, d) * 1.5;
          gl_FragColor = vec4(c * uGain, 1.);
        }`,
    }),
  );
  const air = new Mesh(
    new SphereGeometry(radius * 1.09, 48, 24),
    new ShaderMaterial({
      uniforms,
      side: BackSide,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 w = modelMatrix*vec4(position,1.); vN = normalize(mat3(modelMatrix)*normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix*viewMatrix*w; }',
      fragmentShader: 'uniform vec3 uSun; uniform float uGain; varying vec3 vN; varying vec3 vV; void main(){ float f = max(-dot(normalize(vN), vV), 0.); gl_FragColor = vec4(vec3(.18,.45,1.)*pow(f*2.1, 3.)*smoothstep(-.3,.5,dot(normalize(vN),uSun))*.8*uGain, 1.); }',
    }),
  );
  earth.add(air);
  const load = async () => {
    [uniforms.uDay.value, uniforms.uNight.value] = await Promise.all([texture('earth-day.webp'), texture('earth-night.webp')]);
  };
  return { earth, load, uniforms };
}

export class Moon implements Stage {
  readonly scene = new Scene();
  private readonly sun = new Vector3(-0.9, 0.26, -0.12).normalize();
  private readonly sky = new Sky({ milky: 0.32, stars: 0.75, dust: 0.5 });
  private readonly home = makeEarth(0.3, new Vector3(-0.72, 0.3, 0.62).normalize());
  private readonly turn = new Quaternion();
  private readonly body: Mesh;
  private readonly uniforms = {
    uNormalMap: { value: null as Texture | null },
    uColorMap: { value: null as Texture | null },
    uHeightMap: { value: null as Texture | null },
    uNoise: { value: null as unknown },
    uSun: { value: this.sun },
    uShine: { value: new Color(0.012, 0.018, 0.03) },
  };

  constructor() {
    orient(direction(83, -5), new Vector3(-0.5, 0.5, -1), 0.6, this.sky.orientation);
    this.body = new Mesh(
      new SphereGeometry(1, 512, 256),
      new ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: /* glsl */ `
          uniform sampler2D uHeightMap; varying vec3 vO; varying vec3 vW;
          void main(){
            vO = position;
            float h = textureLod(uHeightMap, uv, 0.).r - .4567;
            vec4 w = modelMatrix * vec4(position * (1. + h * ${(RELIEF * 1.7).toFixed(6)}), 1.);
            vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D uNormalMap, uColorMap, uHeightMap; uniform vec3 uSun, uShine; uniform mat4 modelMatrix;
          varying vec3 vO; varying vec3 vW;
          ${NOISE}
          const float PI = 3.14159265;
          vec2 toUv(vec3 d){ return vec2(.5 + atan(-d.z, d.x)/(2.*PI), .5 + asin(clamp(d.y,-1.,1.))/PI); }
          void main(){
            vec3 o = normalize(vO); vec2 uv = toUv(o);
            // the longitude wraps, so take derivatives from whichever copy is continuous
            vec2 a = vec2(fract(uv.x + .5), uv.y), dx = dFdx(uv), dy = dFdy(uv);
            if (abs(dx.x) > .5) dx.x = dFdx(a.x); if (abs(dy.x) > .5) dy.x = dFdy(a.x);
            vec3 t = textureGrad(uNormalMap, uv, dx, dy).rgb*2. - 1.;
            vec3 east = normalize(vec3(o.z, 0., -o.x) * -1.), north = normalize(cross(o, east));
            east = normalize(cross(north, o));
            // fine regolith the survey cannot resolve
            float e = .0016; vec3 q = o*420.;
            float g0 = fbm3(q); vec2 g = vec2(fbm3(q + east*.7) - g0, fbm3(q + north*.7) - g0);
            t.xy -= g * .30;
            t.xy *= .72; vec3 n = normalize(mat3(modelMatrix) * (east*t.x + north*t.y + o*max(t.z, .05)));
            vec3 up = normalize(mat3(modelMatrix) * o), v = normalize(cameraPosition - vW);
            vec3 s = uSun * mat3(modelMatrix);           // sun in the Moon's own frame
            float elev = dot(o, s);
            // march the height map towards the Sun: long shadows near the terminator
            float shade = 1.;
            if (elev > -.05 && elev < .55) {
              float h0 = textureLod(uHeightMap, uv, 0.).r, horizon = -1.;
              vec3 tdir = normalize(s - o*elev);
              for (int i = 1; i <= 14; i++) {
                float d = .0022 * pow(1.32, float(i));
                vec3 p = normalize(o + tdir*d);
                float h = (textureLod(uHeightMap, toUv(p), 0.).r - h0) * ${(RELIEF * 1.15).toFixed(6)} - d*d*.5;
                horizon = max(horizon, h/d);
              }
              shade = smoothstep(horizon - .030, horizon + .045, elev);
            }
            float mu0 = max(dot(n, uSun), 0.), mu = max(dot(n, v), .05);
            float lit = mu0 / (mu0 + mu) * 2. * mix(.6, 1., mu0) * shade * smoothstep(-.02, .06, elev);
            vec3 c = textureGrad(uColorMap, uv, dx, dy).rgb; c = pow(c, vec3(2.4)) * (1. + g0*.22);
            vec3 outc = c * lit * vec3(1.02,.99,.94);
            outc += c * uShine * max(dot(n, normalize(vec3(-.5,.6,-1.))), 0.) * 4.;
            gl_FragColor = vec4(outc, 1.);
          }`,
      }),
    );
    this.home.earth.position.set(-1.62, 1.72, -7.4);
    this.home.earth.rotation.set(0.35, 1.9, 0.3);
    this.scene.add(this.sky, this.body, this.home.earth);
  }

  async load() {
    const u = this.uniforms;
    [u.uNormalMap.value, u.uColorMap.value, u.uHeightMap.value, u.uNoise.value] = await Promise.all([
      texture('moon-normal.webp', { repeat: true, aniso: 8 }),
      texture('moon-color.webp', { repeat: true, aniso: 8 }),
      texture('moon-height.webp', { repeat: true }),
      noise(),
      this.sky.load(),
      this.home.load(),
    ]);
  }

  update(f: Frame) {
    fly(f.camera, PATH, f.t, f.aspect);
    f.camera.position.x += f.pointer.x * 0.07;
    f.camera.position.y += f.pointer.y * 0.05;
    f.camera.near = 0.01;
    f.camera.far = 100;
    f.camera.updateProjectionMatrix();
    this.turn.setFromAxisAngle(new Vector3(0.1, 1, 0).normalize(), 0.55 + f.t * 0.55 + f.time * 0.004 + f.drag.x);
    this.body.quaternion.copy(this.turn);
    this.home.earth.rotation.y = 1.9 + f.time * 0.02;
    this.sky.update(f.time, 1);
    f.grade.exposure = mix(1, 1.1, ease(0.6, 0.9, f.t));
    f.grade.bloom = 0.32;
  }
}
