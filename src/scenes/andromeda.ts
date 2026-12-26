import { AdditiveBlending, BufferAttribute, BufferGeometry, NoBlending, Points, Scene, ShaderMaterial, type Texture, Vector3, type WebGLRenderer } from 'three';
import { noise, texture } from '../core/assets';
import { direction, orient, Sky } from '../core/sky';
import { ease, fly, type Frame, type Key, LowRes, type Stage } from '../core/stage';
import { HASH, NOISE, RAY } from '../shaders/glsl';

/** The disk lies in the xz plane with a radius of 1. */
const PATH: Key[] = [
  [0, [0.3, 1.5, 7.5], [0, 0.35, 0], 40],
  [0.2, [-0.25, 0.72, 2.75], [-0.05, 0.27, 0], 42],
  [0.5, [-0.95, 0.5, 1.75], [0.02, 0.17, 0], 44],
  [0.76, [-0.78, 0.155, 0.62], [0.12, 0.10, -0.12], 52],
  [0.92, [-0.34, 0.075, 0.36], [0.3, 0.09, -0.3], 60],
  [1, [0.0, 0.09, 0.2], [0.6, 0.5, -1], 74],
];

const FRAGMENT = /* glsl */ `
uniform sampler2D uLight, uDust; uniform sampler2D uSkyless; varying vec2 vUv;
${NOISE} ${HASH} ${RAY}
const float H = .15;
void main(){
  vec3 rd = rayDir(vUv), ro = uPos; vec3 col = vec3(0.); vec3 T = vec3(1.);
  float a = (-H - ro.y)/rd.y, b = (H - ro.y)/rd.y; float t0 = max(min(a, b), .004), t1 = max(a, b);
  // stay inside the cylinder that holds the disk
  float A = dot(rd.xz, rd.xz), B = dot(ro.xz, rd.xz), C = dot(ro.xz, ro.xz) - 1.05; float disc = B*B - A*C;
  if (disc > 0. && t1 > 0.) {
    float s = sqrt(disc); t0 = max(t0, (-B - s)/A); t1 = min(t1, (-B + s)/A);
    if (t1 > t0) {
      const int N = 46; float jit = ign(gl_FragCoord.xy); 
      float y0 = ro.y + rd.y*t0, y1 = ro.y + rd.y*t1; if (abs(y1 - y0) < 1e-4) y1 = y0 - 1e-4;
      float u0 = sign(y0)*pow(abs(y0)/H, 1./3.), u1 = sign(y1)*pow(abs(y1)/H, 1./3.), inv = (t1 - t0)/(y1 - y0);
      float prev = t0;
      for (int i = 0; i < N; i++) {
        // samples crowd towards the midplane, where the dust and the gas are
        float s_ = mix(u0, u1, (float(i) + jit)/float(N)); float t = t0 + (s_*s_*s_*H - y0)*inv; float dt = t - prev; prev = t;
        if (dt <= 0.) continue;
        vec3 p = ro + rd*t; float r = length(p.xz); float ay = abs(p.y); float near = 1. - smoothstep(.25, 1.6, t);
        // shear each layer a little, so the flat map does not extrude into columns
        vec2 uv = p.xz*.5 + .5 + vec2(n3(p*vec3(23.,70.,23.)), n3(p*vec3(23.,70.,23.) + 9.))*ay*.45; float lod = log2(1. + t*1.1) + ay*26.;
        vec3 L = textureLod(uLight, uv, lod).rgb; L = L*L*vec3(1.6,.62,.70);
        float D = textureLod(uDust, uv, lod*.6).r; D = D*D*1.1;
        float thick = .0075 + .014*r;
        float n = near > 0. && ay < thick*4. ? fbm3(p*vec3(38.,66.,38.))*near : 0.;
        float disk = exp(-ay/(thick*1.9)), gas = exp(-ay/(thick*.85));
        float bulge = exp(-pow(length(vec3(p.x, p.y*1.5, p.z))/.034, .66)*1.35)*30.;
        float dust = D*gas*max(0., 1. + n*2.4)*exp(-ay/(thick*.6))*270.;
        vec3 e = vec3(1.,.70,.42)*(L.r*disk*5.4 + bulge) + vec3(.40,.56,1.)*L.g*gas*50.*(1. + n) + vec3(1.,.20,.30)*L.b*gas*90.;
        e += vec3(.035,.045,.085)*disk*exp(-r*2.4)*4.5;
        vec3 ext = exp(-dust*vec3(.62,.92,1.35)*dt);
        col += T*e*dt; T *= ext;
      }
    }
  }
  gl_FragColor = vec4(col*.72, dot(T, vec3(.333)));
}`;

/** Two small elliptical companions, M32 and M110. */
const COMPANIONS = [
  { at: new Vector3(0.36, 0.06, 0.42), size: 0.05, k: 0.9 },
  { at: new Vector3(-0.5, 0.2, -0.62), size: 0.13, k: 0.34 },
];

export class Andromeda implements Stage {
  readonly scene = new Scene();
  private readonly sky = new Sky({ milky: 0.10, stars: 0.62, size: 0.9, dust: 0.45 });
  private readonly uniforms = { uLight: { value: null as Texture | null }, uDust: { value: null as Texture | null }, uNoise: { value: null as unknown } };
  private readonly gas = new LowRes(FRAGMENT, this.uniforms, 0.58, NoBlending);
  private readonly points = { uLight: this.uniforms.uLight, uH: { value: 900 }, uTime: { value: 0 } };

  constructor() {
    orient(direction(10.7, 41), new Vector3(0, -0.12, -1), 0.6, this.sky.orientation);
    // the gas dims whatever lies behind it, then adds its own light
    const m = this.gas.blit.material as ShaderMaterial;
    Object.assign(m, { transparent: true, blending: 5, blendSrc: 201, blendDst: 204, blendEquation: 100 });
    this.gas.blit.renderOrder = -10;
    this.scene.add(this.sky, this.gas.blit, this.stars(), this.companions());
  }

  /** Individual suns, thickest where the arms are brightest. They resolve as the camera comes down. */
  private stars() {
    const n = 150_000;
    const pos = new Float32Array(n * 3);
    const info = new Float32Array(n * 2);
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) {
      const r = rnd() ** 0.62;
      const a = rnd() * Math.PI * 2;
      pos.set([Math.cos(a) * r, Math.log(1 - rnd() * 0.98) * (rnd() < 0.5 ? 1 : -1) * (0.008 + 0.012 * r), Math.sin(a) * r], i * 3);
      info.set([rnd(), rnd()], i * 2);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('info', new BufferAttribute(info, 2));
    const m = new Points(
      g,
      new ShaderMaterial({
        uniforms: this.points,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: AdditiveBlending,
        vertexShader: /* glsl */ `
          attribute vec2 info; uniform sampler2D uLight; uniform float uH; varying vec3 vC; varying float vSoft;
          void main(){
            vec3 L = textureLod(uLight, position.xz*.5 + .5, 1.).rgb; L *= L;
            vec4 v = modelViewMatrix*vec4(position, 1.); float d = -v.z; gl_Position = projectionMatrix*v;
            float keep = step(info.y*.42, L.g*.9 + L.r*.10 + L.b*.6);
            float mag = pow(info.x, 14.);
            bool knot = info.x < .012 && L.b > .03;                    // glowing birth clouds
            float size = knot ? uH*.012/d : uH*(.0011 + .0030*mag)/sqrt(d);
            vSoft = knot ? 1. : 0.;
            float k = min(1., size/1.4); gl_PointSize = keep*clamp(size, 1.4, 60.);
            vec3 c = mix(vec3(.60,.74,1.), vec3(1.,.72,.46), smoothstep(.50, .95, info.y + L.r*.5));
            vC = knot ? vec3(1.,.22,.34)*.16 : c*(.20 + 3.6*mag)*k*k*smoothstep(.01, .05, d)*(1.3/(.5 + d));
            if (keep < .5) gl_Position = vec4(2.,2.,2.,1.);
          }`,
        fragmentShader: 'varying vec3 vC; varying float vSoft; void main(){ vec2 p = gl_PointCoord*2. - 1.; float r = dot(p,p); gl_FragColor = vec4(vC*mix(exp(-r*4.)*1.6, exp(-r*3.)*(1.-r), vSoft)*step(r, 1.), 1.); }',
      }),
    );
    m.frustumCulled = false;
    return m;
  }

  private companions() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(COMPANIONS.flatMap((c) => c.at.toArray())), 3));
    g.setAttribute('info', new BufferAttribute(new Float32Array(COMPANIONS.flatMap((c) => [c.size, c.k])), 2));
    const m = new Points(
      g,
      new ShaderMaterial({
        uniforms: this.points,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: AdditiveBlending,
        vertexShader: 'attribute vec2 info; uniform float uH; varying float vK; void main(){ vK = info.y; vec4 v = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*v; gl_PointSize = min(uH*info.x*2.6/-v.z, 700.); }',
        fragmentShader: 'varying float vK; void main(){ vec2 p = gl_PointCoord*2. - 1.; p.y *= 1.25; p.x += p.y*.2; float r = length(p); gl_FragColor = vec4(vec3(1.,.80,.58)*vK*(exp(-pow(r*14., .72)*1.5)*6. )*smoothstep(1., .5, r), 1.); }',
      }),
    );
    m.frustumCulled = false;
    return m;
  }

  async load() {
    [this.uniforms.uLight.value, this.uniforms.uDust.value, this.uniforms.uNoise.value] = await Promise.all([
      texture('galaxy.webp', { aniso: 8 }), texture('galaxy-dust.webp', { aniso: 8 }), noise(), this.sky.load(),
    ]);
  }

  resize(w: number, h: number) {
    this.gas.resize(w, h);
    this.points.uH.value = h;
  }

  prepass(r: WebGLRenderer) {
    this.gas.render(r);
  }

  update(f: Frame) {
    fly(f.camera, PATH, f.t, f.aspect);
    const c = f.camera;
    const reach = c.position.length();
    c.position.x += f.pointer.x * 0.05 * reach;
    c.position.y += f.pointer.y * 0.025 * reach;
    c.rotateZ(0.3 * (1 - ease(0.45, 0.85, f.t)));
    c.near = 0.002;
    c.far = 200;
    c.updateProjectionMatrix();
    this.gas.aim(c);
    this.sky.update(f.time, 1);
    f.grade.exposure = 1;
    f.grade.bloom = 0.6;
  }
}
