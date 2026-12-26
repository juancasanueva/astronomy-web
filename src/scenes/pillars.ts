import { AdditiveBlending, BufferGeometry, Float32BufferAttribute, NoBlending, Points, Scene, ShaderMaterial, Vector3, type WebGLRenderer } from 'three';
import { noise, volume } from '../core/assets';
import { ease, fly, type Frame, type Key, LowRes, nudge, type Stage } from '../core/stage';
import { HASH, NOISE, RAY } from '../shaders/glsl';

/** Half-size of the volume, in the same units as the camera path. */
const BOX = [1, 1.4, 0.9] as const;
const PATH: Key[] = [
  [0, [0.6, 0.5, 7.5], [-0.3, 0.1, 0], 40],
  [0.2, [0.15, 0.12, 3.5], [-0.62, 0.05, 0], 40],
  [0.5, [0.95, 0.36, 2.35], [-0.42, 0.18, 0], 42],
  [0.76, [0.86, 0.62, 0.95], [-0.36, 0.46, -0.12], 46],
  [0.92, [0.26, 0.86, 0.42], [-0.6, 0.72, -0.6], 54],
  [1, [0.1, 0.95, -0.3], [-0.6, 0.95, -2.6], 70],
];

const FRAGMENT = /* glsl */ `
precision highp sampler3D;
uniform sampler3D uVol; uniform float uTime; varying vec2 vUv;
${NOISE} ${HASH} ${RAY}
const vec3 B = vec3(${BOX.join(',')});
vec2 hitBox(vec3 o, vec3 d){ vec3 a = (-B - o)/d, b = (B - o)/d; vec3 n = min(a,b), f = max(a,b); return vec2(max(max(n.x,n.y),n.z), min(min(f.x,f.y),f.z)); }
vec3 backdrop(vec3 d){
  // the hot, thin gas of the Eagle Nebula behind the pillars
  float a = fbm5(d*7. + 3.), b = fbm5(d*13. + a*2.);
  vec3 c = mix(vec3(.010,.030,.045), vec3(.030,.115,.135), smoothstep(-.35, .5, a));
  c = mix(c, vec3(.150,.085,.050), smoothstep(.0, .75, b + d.y*.5 - .05)*.75);
  c += vec3(.26,.20,.13) * pow(max(dot(d, normalize(vec3(.42,.70,-.62))), 0.), 5.) * (.5 + .5*b);
  c *= .62 + .55*fbm3(d*22.);
  return c;
}
void main(){
  vec3 rd = rayDir(vUv); vec3 col = vec3(0.); float T = 1.;
  vec2 h = hitBox(uPos, rd); h.x = max(h.x, .02);
  if (h.y > h.x) {
    const int N = 84; float dt = min((h.y - h.x)/float(N), .034);
    float t = h.x + dt*ign(gl_FragCoord.xy);
    vec3 star = normalize(vec3(.42,.86,.30));
    float phase = .55 + .45*pow(max(dot(rd, star), 0.), 3.);
    for (int i = 0; i < N; i++) {
      if (t > h.y || T < .012) break;
      vec3 p = uPos + rd*t; vec3 q = p/B*.5 + .5;
      vec3 s = textureLod(uVol, q, 0.).rgb;
      float dens = s.r*s.r, light = s.g*s.g, rim = pow(s.b, 1.7);
      if (dens > .004) {
        // erode with fine noise so the edges break into wisps
        float n = n3(p*42. + vec3(0., -uTime*.10, 0.))*.6 + n3(p*97. - vec3(0., uTime*.12, 0.))*.4;
        dens = clamp(dens + n*.42*(1. - abs(dens*2. - 1.)) - .015, 0., 1.);
        float sigma = dens*dens*30. + dens*1.6;
        float a = 1. - exp(-sigma*dt);
        vec3 dust = mix(vec3(.020,.010,.012), vec3(.62,.27,.095), light*(.65 + .35*n));
        vec3 e = dust*(.30 + light*1.25*phase);
        e += vec3(1.6,.78,.36)*rim*(.75 + .5*n)*1.15;              // ionised skin facing the young stars
        e += vec3(.10,.42,.50)*light*(1. - smoothstep(.0, .22, dens))*.62;  // oxygen boiling off
        e += vec3(.80,.12,.07)*rim*light*.5;
        col += T*a*e; T *= 1. - a;
      }
      t += dt;
    }
  }
  gl_FragColor = vec4(col + backdrop(rd)*T, T);
}`;

export class Pillars implements Stage {
  readonly scene = new Scene();
  private readonly uniforms = { uVol: { value: null as unknown }, uNoise: { value: null as unknown }, uTime: { value: 0 } };
  private readonly gas = new LowRes(FRAGMENT, this.uniforms, 0.62, NoBlending);

  constructor() {
    this.scene.add(this.gas.blit, this.stars());
  }

  /** Young stars, with the four-point flare of a telescope's mirror supports. Dimmed by the gas in front of them. */
  private stars() {
    let s = 31;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const pos: number[] = [];
    const info: number[] = [];
    for (let i = 0; i < 900; i++) {
      const v = new Vector3(rnd() * 2 - 1, rnd() * 2 - 1, -(0.35 + rnd() * 1.4)).normalize().multiplyScalar(6 + rnd() * 6);
      pos.push(v.x * 1.3, v.y, v.z);
      info.push(rnd() ** 16, rnd());
    }
    for (const [x, y, z, k] of [[0.95, 2.1, -1.4, 1], [1.5, 1.7, -2.2, 0.7], [0.45, 2.4, -2.6, 0.55], [-1.7, 1.2, -2.4, 0.4], [-0.44, 0.78, 0.2, 0.25]] as const) {
      pos.push(x, y, z);
      info.push(k, 0.15);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('info', new Float32BufferAttribute(info, 2));
    const m = new Points(
      g,
      new ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { uGas: { value: this.gas.target.texture }, uH: { value: 900 } },
        vertexShader: 'attribute vec2 info; uniform float uH; varying vec2 vI; varying vec2 vS; void main(){ vI = info; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); vS = gl_Position.xy/gl_Position.w*.5 + .5; gl_PointSize = uH*(.004 + .16*info.x); }',
        fragmentShader: /* glsl */ `
          uniform sampler2D uGas; varying vec2 vI; varying vec2 vS;
          void main(){
            vec2 p = gl_PointCoord*2. - 1.; float r = length(p);
            float T = texture2D(uGas, vS).a; T *= T;
            float k = mix(7., 26., smoothstep(0., .2, vI.x));
            float core = exp(-r*r*k*k*.12);
            float flare = (exp(-abs(p.x)*70.)*exp(-abs(p.y)*4.5) + exp(-abs(p.y)*70.)*exp(-abs(p.x)*4.5))*smoothstep(.02, .2, vI.x);
            vec3 c = mix(vec3(.62,.78,1.), vec3(1.,.74,.48), smoothstep(.45, 1., vI.y));
            gl_FragColor = vec4(c*(core*(1.0 + 9.*vI.x) + flare*(.5 + vI.x*1.6))*T*smoothstep(1., .7, r), 1.);
          }`,
      }),
    );
    m.name = 'stars';
    m.frustumCulled = false;
    return m;
  }

  async load() {
    [this.uniforms.uVol.value, this.uniforms.uNoise.value] = await Promise.all([volume('pillars.webp', 160, 224, 144, 16), noise()]);
  }

  resize(w: number, h: number) {
    this.gas.resize(w, h);
    const stars = this.scene.getObjectByName('stars') as Points;
    (stars.material as ShaderMaterial).uniforms.uH!.value = h;
  }

  prepass(r: WebGLRenderer) {
    this.gas.render(r);
  }

  update(f: Frame) {
    this.uniforms.uTime.value = f.time;
    fly(f.camera, PATH, f.t, f.aspect);
    f.camera.position.x += f.pointer.x * 0.1;
    f.camera.position.y += f.pointer.y * 0.07;
    nudge(f.camera, -0.3, 0.34);
    f.camera.near = 0.01;
    f.camera.far = 100;
    f.camera.updateProjectionMatrix();
    this.gas.aim(f.camera);
    f.grade.exposure = 1.1 + ease(0.7, 1, f.t) * 0.2;
    f.grade.bloom = 0.5;
  }
}
