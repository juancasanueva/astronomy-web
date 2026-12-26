import { CubeCamera, HalfFloatType, LinearMipmapLinearFilter, NoBlending, Scene, WebGLCubeRenderTarget, type WebGLRenderer } from 'three';
import { noise } from '../core/assets';
import { Sky } from '../core/sky';
import { ease, fly, type Frame, type Key, LowRes, nudge, type Stage } from '../core/stage';
import { HASH, NOISE, RAY } from '../shaders/glsl';

/** Distances are in Schwarzschild radii. */
const PATH: Key[] = [
  [0, [0, 9, 90], [0, 0, 0], 40],
  [0.2, [-2, 3.1, 23], [-3.4, -0.6, 0], 40],
  [0.46, [5, 1.35, 17], [-2.2, 0.2, 0], 42],
  [0.72, [9.5, 3.0, 12.5], [-2.6, 1.5, 0], 44],
  [0.88, [7.0, 5.0, 8.5], [-1.2, 0.8, 0], 52],
  [1, [1.2, 5.4, 3.4], [0, 0, 0], 72],
];

/**
 * Light paths around a non-rotating black hole. For each ray the geodesic equation
 * x'' = -3/2 h² x / r⁵ is stepped through space, crossing the disk as many times as gravity sends it back.
 */
const FRAGMENT = /* glsl */ `
uniform samplerCube uSky; uniform float uTime; varying vec2 vUv;
${NOISE} ${HASH} ${RAY}
const float IN = 2.6, OUT = 12.5;
vec4 disk(vec3 p, vec3 dir){
  float r = length(p.xz); if (r < IN || r > OUT) return vec4(0.);
  float w = 1.9*pow(r, -1.5);                          // Kepler: the inside runs faster
  float a = atan(p.z, p.x);
  // two phases cross-fade so the shear never winds the texture up
  float T = uTime*.32; float f0 = fract(T*.10), f1 = fract(T*.10 + .5); float n = 0., m = 0.;
  for (int k = 0; k < 2; k++) {
    float f = k == 0 ? f0 : f1; float s = a - w*(f*10. + 6.)*1.5; float g = 1. - abs(f*2. - 1.);
    vec3 q = vec3(cos(s)*r, sin(s)*r, float(k)*9.);
    vec3 arc = vec3(r*4.2, cos(s)*3.2, sin(s)*3.2 + float(k)*5.);
    n += g*(fbm3(arc*1.6)*.75 + fbm3(arc*vec3(3.4,1.6,1.6) + 9.)*.45);
    m += g*fbm3(q*.9);
  }
  float edge = smoothstep(IN, IN + .7, r)*smoothstep(OUT, OUT*.55, r);
  float dens = clamp(.52 + n*1.05 + m*.45, 0., 1.6)*edge;
  // temperature falls outward; motion towards you brightens and blues the light
  vec3 v = normalize(vec3(-p.z, 0., p.x))*.70*inversesqrt(r - 1.);
  float gam = inversesqrt(1. - dot(v,v)); float dop = 1./(gam*(1. + dot(v, dir)));
  float grav = sqrt(max(1. - 1.5/r, .02)); float shift = dop*grav;
  float temp = pow(IN/r, .75)*shift*1.42;
  vec3 hot = mix(vec3(.95,.13,.015), vec3(1.,.42,.10), smoothstep(.22, .55, temp));
  hot = mix(hot, vec3(1.,.80,.52), smoothstep(.50, .95, temp));
  hot = mix(hot, vec3(.80,.90,1.15), smoothstep(1.05, 1.75, temp));
  float glow = pow(temp, 2.35)*3.1;
  return vec4(hot*glow*dens, clamp(dens*1.25, 0., .96));
}
void main(){
  vec3 d = rayDir(vUv), p = uPos; vec3 col = vec3(0.); float T = 1.;
  // far away space is flat: go straight to the neighbourhood
  float b0 = dot(p, d); float c0 = dot(p, p) - 900.; float disc = b0*b0 - c0; bool lost = false;
  if (c0 > 0.) { if (disc < 0. || b0 > 0.) lost = true; else p += d*(-b0 - sqrt(disc)); }
  float Tr = 1.; int crossed = 0;
  if (!lost) {
    vec3 h = cross(p, d); float h2 = dot(h, h); float jit = ign(gl_FragCoord.xy);
    for (int i = 0; i < 230; i++) {
      float r = length(p);
      if (r < 1.02) { Tr = T; T = 0.; break; }
      if (r > 30.5 && dot(p, d) > 0.) break;
      float ds = clamp(r*mix(.055, .10, smoothstep(2., 5., r)), .03, 1.6); if (i == 0) ds *= jit;
      ds = min(ds, max(abs(p.y)*.75 + .03, .05) + step(OUT*1.2, r)*2.);
      vec3 a = -1.5*h2*p/pow(r, 5.);
      vec3 mid = p + d*ds*.5; vec3 dm = d + a*ds*.5; float rm = length(mid);
      vec3 p2 = p + dm*ds; d += -1.5*h2*mid/pow(rm, 5.)*ds;
      if (p.y*p2.y < 0.) {
        float k = p.y/(p.y - p2.y); vec3 x = mix(p, p2, k); // light that circles the hole more than once is drawn as a clean ring below
        if (++crossed < 3) { vec4 s = disk(x, normalize(d)); col += T*s.rgb; T *= 1. - s.a; }
        if (T < .01) break;
      }
      // a little hot gas above and below the plane
      float rc = length(p2.xz); float g = exp(-abs(p2.y)*(5.5 - rc*.18))*smoothstep(IN*.8, IN+1., rc)*smoothstep(OUT, 4., rc);
      col += T*vec3(1.,.36,.10)*g*.020*ds;
      p = p2;
    }
  }
  // the photon ring: rays that graze the hole at the critical distance, 1.5 sqrt(3) radii
  vec3 d0 = rayDir(vUv); float miss = length(cross(uPos, d0)); float wide = max(fwidth(miss)*1.1, .012);
  col += max(T, Tr*step(T, 0.))*vec3(1.,.66,.34)*exp(-pow((miss - 2.615)/wide, 2.))*1.5*min(1., .03/wide + .35)*step(dot(uPos, d0), 0.);
  if (T > .0) { vec3 s = textureLod(uSky, normalize(d)*vec3(-1.,1.,1.), 0.).rgb; col += T*s; }
  gl_FragColor = vec4(min(col, vec3(40.)), 1.);
}`;

export class BlackHole implements Stage {
  readonly scene = new Scene();
  private readonly cube = new WebGLCubeRenderTarget(1024, { type: HalfFloatType, generateMipmaps: false, minFilter: LinearMipmapLinearFilter });
  private readonly sky = new Sky({ milky: 0.75, stars: 1.3, size: 0.75, dust: 0.7 });
  private readonly uniforms = { uSky: { value: this.cube.texture }, uNoise: { value: null as unknown }, uTime: { value: 0 } };
  private readonly rays = new LowRes(FRAGMENT, this.uniforms, 0.6, NoBlending);
  private drawn = false;

  constructor() {
    this.cube.texture.minFilter = 1006; // LinearFilter
    this.scene.add(this.rays.blit);
  }

  async load() {
    [this.uniforms.uNoise.value] = await Promise.all([noise(), this.sky.load()]);
  }

  resize(w: number, h: number) {
    this.rays.resize(w, h);
  }

  prepass(r: WebGLRenderer) {
    if (!this.drawn) {
      this.drawn = true;
      const s = new Scene();
      s.add(this.sky);
      this.sky.update(0, 1);
      new CubeCamera(0.1, 100, this.cube).update(r, s);
    }
    this.rays.render(r);
  }

  update(f: Frame) {
    this.uniforms.uTime.value = f.time;
    fly(f.camera, PATH, f.t, f.aspect);
    // orbit with the drag, staying out of the disk plane
    const c = f.camera;
    const look = c.position.clone();
    const yaw = -f.drag.x * 2 + f.pointer.x * 0.05;
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
    c.position.set(look.x * cos + look.z * sin, look.y + (f.drag.y * 16 + f.pointer.y * 0.5) * (look.length() / 18), -look.x * sin + look.z * cos);
    c.rotateY(yaw);
    const second = ease(0.42, 0.6, f.t);
    nudge(c, -0.42, 0.16 * (1 - second) - 0.08 * second);
    c.rotateZ(-0.09 * (1 - ease(0.8, 1, f.t)));
    c.near = 0.1;
    c.far = 1000;
    c.updateProjectionMatrix();
    this.rays.aim(c);
    f.grade.exposure = 0.92;
    f.grade.bloom = 0.75;
    f.grade.vignette = 0.3;
  }
}
