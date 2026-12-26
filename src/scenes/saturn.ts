import {
  AdditiveBlending, BackSide, BufferAttribute, DataTexture, DoubleSide, FloatType, InstancedBufferAttribute, InstancedBufferGeometry,
  LinearFilter, Mesh, RedFormat, RingGeometry, Scene, ShaderMaterial, SphereGeometry, Vector3,
} from 'three';
import { model, noise } from '../core/assets';
import { direction, orient, Sky } from '../core/sky';
import { ease, fly, type Frame, type Key, type Stage } from '../core/stage';
import { NOISE } from '../shaders/glsl';

/** One unit is 10,000 km. */
const PLANET = 6.03;
const INNER = 7.0;
const OUTER = 14.2;

const PATH: Key[] = [
  [0, [3, 17, 120], [0, 0, 0], 34],
  [0.18, [0.6, 7.0, 46], [-1.4, -1.3, 0], 34],
  [0.42, [2.6, 4.4, 31], [-1.0, -1.0, 0], 36],
  [0.57, [10.9, 1.9, 15.5], [4.6, 0.0, 0], 42],
  [0.72, [11.7, 0.17, 9.0], [6.4, -0.2, -2.4], 46],
  [0.88, [10.9, 0.12, 6.0], [5.4, 0.0, -6], 50],
  [1, [9.4, 0.5, 1.5], [0.6, 2.0, -12], 66],
];

/** Optical depth across the main rings, following the real C, B, Cassini, A and F boundaries. */
function ringProfile() {
  const n = 2048;
  const data = new Float32Array(n);
  let s = 99;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const octave = (cells: number) => {
    const v = Float32Array.from({ length: cells + 2 }, rnd);
    return (x: number) => {
      const p = x * cells;
      const i = Math.floor(p);
      const f = p - i;
      return v[i]! + (v[i + 1]! - v[i]!) * f * f * (3 - 2 * f);
    };
  };
  const [o1, o2, o3, o4] = [octave(26), octave(90), octave(300), octave(900)];
  const step = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1);
    const r = INNER + x * (OUTER - INNER);
    const f = o1(x) * 0.4 + o2(x) * 0.3 + o3(x) * 0.2 + o4(x) * 0.1;
    const C = step(7.45, 7.6, r) * (1 - step(9.12, 9.22, r));
    const B = step(9.17, 9.27, r) * (1 - step(11.73, 11.77, r));
    const gap = step(11.77, 11.8, r) * (1 - step(12.18, 12.22, r));
    const A = step(12.19, 12.23, r) * (1 - step(13.65, 13.69, r)) * (1 - 0.95 * Math.exp(-(((r - 13.36) / 0.022) ** 2)));
    const F = Math.exp(-(((r - 14.02) / 0.018) ** 2));
    data[i] = C * (0.04 + 0.2 * f ** 2 + (o2(x) > 0.8 ? 0.16 : 0)) + B * (0.9 + 2.1 * f + 0.6 * step(10, 11.4, r)) + gap * (0.05 + 0.1 * f) + A * (0.42 + 0.42 * f) + F * 0.12;
  }
  const t = new DataTexture(data, n, 1, RedFormat, FloatType);
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

const RING = /* glsl */ `
uniform sampler2D uRing; uniform vec3 uSun;
float tau(float r){ float x = (r - ${INNER.toFixed(2)})/${(OUTER - INNER).toFixed(2)}; return x < 0. || x > 1. ? 0. : texture2D(uRing, vec2(x, .5)).r; }
/** How much sunlight clears the planet at p. */
float sunlit(vec3 p){
  float along = dot(p, uSun); if (along > 0.) return 1.;
  return smoothstep(${(PLANET * 0.965).toFixed(3)}, ${(PLANET * 1.03).toFixed(3)}, length(p - uSun*along));
}`;

const ICE = 15000;

export class Saturn implements Stage {
  readonly scene = new Scene();
  /** The Sun sits behind the planet: this is the view Cassini had. */
  private readonly sun = new Vector3(-0.055, -0.15, -1).normalize();
  private readonly sky = new Sky({ milky: 0.16, stars: 0.45, dust: 0.2 });
  private readonly uniforms = {
    uTime: { value: 0 }, uNoise: { value: null as unknown }, uRing: { value: ringProfile() }, uSun: { value: this.sun }, uDive: { value: 0 },
    uEye: { value: new Vector3() },
  };

  constructor() {
    orient(direction(20, 10), new Vector3(0, 0.3, -1), 0, this.sky.orientation);
    const body = new Mesh(
      new SphereGeometry(PLANET, 160, 96),
      new ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: 'varying vec3 vP; varying vec3 vN; void main(){ vec3 p = position*vec3(1.,.902,1.); vP = p; vN = normalize(position/vec3(1.,.902,1.)); gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.); }',
        fragmentShader: /* glsl */ `
          varying vec3 vP; varying vec3 vN; uniform float uTime;
          ${RING} ${NOISE}
          void main(){
            vec3 n = normalize(vN), v = normalize(cameraPosition - vP); float lat = n.y;
            float wob = n3(vec3(atan(n.z,n.x)*6., lat*18., uTime*.02))*.012;
            float band = sin((lat+wob)*38.)*.35 + sin((lat+wob)*83.+1.)*.22 + sin((lat+wob)*21.+2.)*.4;
            vec3 base = mix(vec3(.62,.45,.27), vec3(.95,.80,.56), .5 + band*.38);
            float d = dot(n, uSun);
            // shadow of the rings on the globe
            float k = -vP.y/uSun.y; vec3 hit = vP + uSun*k;
            float rs = k > 0. ? exp(-tau(length(hit.xz))*2.2) : 1.;
            vec3 c = base * smoothstep(-.04, .5, d) * 1.7 * rs;
            // ringshine washes the night side, strongest near the equator
            float shine = pow(1. - abs(lat), 1.6);
            c += base * vec3(1.,.80,.52) * (.020 + .060*shine) * smoothstep(.3, -.2, d);
            // sunlight refracted through the whole ring of air
            float rim = pow(1. - max(dot(n, v), 0.), 7.);
            c += mix(vec3(1.,.50,.20), vec3(1.,.78,.48), rim) * rim * 1.5 * smoothstep(-.35, .1, d);
            gl_FragColor = vec4(c, 1.);
          }`,
      }),
    );
    const air = new Mesh(
      new SphereGeometry(PLANET * 1.022, 128, 64),
      new ShaderMaterial({
        uniforms: this.uniforms, side: BackSide, transparent: true, depthWrite: false, blending: AdditiveBlending,
        vertexShader: 'varying vec3 vN; varying vec3 vP; void main(){ vec3 p = position*vec3(1.,.902,1.); vP = p; vN = normalize(position/vec3(1.,.902,1.)); gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.); }',
        fragmentShader: 'varying vec3 vN; varying vec3 vP; uniform vec3 uSun; void main(){ vec3 v = normalize(cameraPosition - vP); float f = clamp(-dot(normalize(vN), v)*4.6, 0., 1.); float s = pow(max(dot(-v, uSun), 0.), 40.); gl_FragColor = vec4(vec3(1.,.70,.42)*f*f*(.35 + 2.4*s), 1.); }',
      }),
    );
    const rings = new Mesh(
      new RingGeometry(INNER, OUTER, 360, 1).rotateX(-Math.PI / 2),
      new ShaderMaterial({
        uniforms: this.uniforms, side: DoubleSide, transparent: true, depthWrite: false, premultipliedAlpha: true,
        blending: AdditiveBlending,
        vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: /* glsl */ `
          varying vec3 vP; uniform float uDive;
          ${RING}
          void main(){
            float r = length(vP.xz); float t = tau(r); if (t < .002) discard;
            vec3 v = normalize(cameraPosition - vP);
            float mu = max(abs(v.y), .03), mu0 = max(abs(uSun.y), .05);
            // the Sun is on the far side, so we see light that leaked through
            float through = (exp(-t/mu0*.30) - exp(-t/mu*.30)) / (mu/mu0 - 1. + 1e-3);
            through = abs(through) + t*.10*exp(-t*1.2);
            float phase = pow(max(dot(-v, uSun), 0.), 14.);
            vec3 ice = mix(vec3(1.,.76,.50), vec3(1.,.90,.76), smoothstep(9., 13., r));
            vec3 c = ice * through * (.55 + 3.4*phase) * sunlit(vP) * 1.5;
            float near = smoothstep(.4, 3.4, distance(vP, cameraPosition));
            gl_FragColor = vec4(c * mix(1., near, uDive), 1.);
          }`,
      }),
    );
    // The E ring: a huge faint halo of ice from Enceladus.
    const halo = new Mesh(
      new RingGeometry(14.5, 46, 180, 1).rotateX(-Math.PI / 2),
      new ShaderMaterial({
        uniforms: this.uniforms, side: DoubleSide, transparent: true, depthWrite: false, blending: AdditiveBlending,
        vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: `varying vec3 vP; ${RING} void main(){ float r = length(vP.xz); vec3 v = normalize(cameraPosition - vP); float g = exp(-pow((r-24.)/7., 2.)) + .35*exp(-pow((r-17.)/1., 2.)); float p = pow(max(dot(-v, uSun),0.), 10.); gl_FragColor = vec4(vec3(.40,.60,1.)*g*p*.075*sunlit(vP), 1.); }`,
      }),
    );
    this.scene.add(this.sky, body, air, halo, rings, this.paleBlueDot(), this.farSun());
  }

  /** Hidden behind the planet until the camera leaves its shadow. */
  private farSun() {
    const m = new Mesh(
      new SphereGeometry(1.1, 16, 12),
      new ShaderMaterial({ vertexShader: 'void main(){ gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'void main(){ gl_FragColor = vec4(vec3(1.,.93,.82)*420., 1.); }' }),
    );
    m.position.copy(this.sun).multiplyScalar(300);
    return m;
  }

  private paleBlueDot() {
    const m = new Mesh(
      new SphereGeometry(0.075, 12, 8),
      new ShaderMaterial({ uniforms: {}, vertexShader: 'void main(){ gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'void main(){ gl_FragColor = vec4(1.6,2.6,5.2,1.); }' }),
    );
    m.position.set(10.4, -7.6, -14);
    return m;
  }

  private async ice() {
    const gltf = await model('ice.glb');
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const material = new ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec4 place; attribute vec4 spin; uniform vec3 uEye; uniform float uTime;
        varying vec3 vN; varying vec3 vP; varying vec3 vL; varying float vFar; varying float vSeed;
        vec3 rot(vec3 p, vec3 a, float g){ return p*cos(g) + cross(a,p)*sin(g) + a*dot(a,p)*(1.-cos(g)); }
        void main(){
          // an endless slab of ice that wraps around the camera
          vec3 box = vec3(7., 1., 7.);
          vec3 c = place.xyz; c.x += uTime*.012*(.6 + spin.w); c.xz = mod(c.xz*box.xz - uEye.xz, box.xz) - box.xz*.5 + uEye.xz;
          vec3 a = normalize(spin.xyz); float g = uTime*(.1 + spin.w*.5) + spin.w*40.;
          vec3 p = c + rot(position, a, g)*place.w;
          vN = rot(normal, a, g); vP = p; vL = position; vSeed = spin.w;
          vFar = smoothstep(3.4, 2.2, distance(c.xz, uEye.xz));
          gl_Position = projectionMatrix*viewMatrix*vec4(mix(c, p, vFar), 1.);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vN; varying vec3 vP; varying vec3 vL; varying float vFar; varying float vSeed; ${RING} ${NOISE}
        void main(){
          vec3 n = normalize(vN), v = normalize(cameraPosition - vP);
          vec3 q = vL*5.; n = normalize(n + .55*vec3(n3(q), n3(q+9.), n3(q+17.)) + .45*vec3(n3(q*3.3), n3(q*3.3+9.), n3(q*3.3+17.)));
          float d = max(dot(n, uSun), 0.), fres = pow(1. - max(dot(n, v), 0.), 3.);
          float back = pow(max(dot(-v, uSun), 0.), 3.);
          float frost = .75 + .5*n3(vL*9. + vSeed*40.);
          vec3 c = vec3(1.,.88,.72)*d*1.5*frost;
          c += mix(vec3(.55,.74,1.), vec3(1.,.82,.60), fres*back)*(.035 + .34*back)*(.30 + fres*3.4)*frost;              // light bleeding through the ice
          c += vec3(1.,.86,.66)*pow(max(dot(reflect(-v, n), uSun), 0.), 40.)*5.;
          c *= mix(.12, 1., sunlit(vP));
          gl_FragColor = vec4(c*(.55 + vSeed*.6), 1.);
        }`,
    });
    for (let k = 0; k < 4; k++) {
      const src = gltf.scene.getObjectByName(`ice${k}`) as Mesh;
      const g = new InstancedBufferGeometry();
      g.index = src.geometry.index;
      const [p, nrm] = [src.geometry.getAttribute('position'), src.geometry.getAttribute('normal')];
      const scale = src.scale.x;
      const [pos, nor] = [new Float32Array(p.count * 3), new Float32Array(p.count * 3)];
      const q = new Vector3();
      for (let i = 0; i < p.count; i++) {
        q.fromBufferAttribute(p, i).multiplyScalar(scale).add(src.position).toArray(pos, i * 3);
        q.fromBufferAttribute(nrm, i).normalize().toArray(nor, i * 3);
      }
      g.setAttribute('position', new BufferAttribute(pos, 3));
      g.setAttribute('normal', new BufferAttribute(nor, 3));
      const n = ICE / 4;
      const place = new Float32Array(n * 4);
      const spin = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        const size = 0.0022 + rnd() ** 7 * 0.012 + rnd() ** 60 * 0.05;
        const y = (rnd() + rnd() + rnd() - 1.5) * 0.06;
        place.set([rnd(), y, rnd(), size], i * 4);
        spin.set([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5, rnd()], i * 4);
      }
      g.setAttribute('place', new InstancedBufferAttribute(place, 4));
      g.setAttribute('spin', new InstancedBufferAttribute(spin, 4));
      const m = new Mesh(g, material);
      m.frustumCulled = false;
      m.name = 'ice';
      this.scene.add(m);
    }
  }

  async load() {
    [this.uniforms.uNoise.value] = await Promise.all([noise(), this.sky.load(), this.ice()]);
  }

  update(f: Frame) {
    this.uniforms.uTime.value = f.time;
    fly(f.camera, PATH, f.t, f.aspect);
    const near = ease(0.45, 0.7, f.t);
    f.camera.position.x += f.pointer.x * (1.1 - near * 1.05);
    f.camera.position.y += f.pointer.y * (0.7 - near * 0.69);
    f.camera.near = 0.02;
    f.camera.far = 400;
    f.camera.updateProjectionMatrix();
    this.uniforms.uDive.value = near;
    this.uniforms.uEye.value.copy(f.camera.position);
    for (const o of this.scene.children) if (o.name === 'ice') o.visible = f.t > 0.44;
    this.sky.update(f.time, 1);
    f.grade.exposure = 1.05;
    f.grade.bloom = 0.55;
  }
}
