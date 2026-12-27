import { AdditiveBlending, CustomBlending, DataTexture, DoubleSide, Group, type IUniform, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial, SphereGeometry, type Texture, Vector3, Vector4 } from 'three';
import { noise, texture } from '../core/assets';
import { NOISE } from '../shaders/glsl';
import { AIR, GLOBE_VERT, LIGHT, MAPPING, SLOT } from './glsl';
import type { World, WorldId } from './worlds';

interface Atmosphere {
  /** Scattering per radius at ground level, blue-weighted air and grey haze, and how much light the haze takes. */
  ray: [number, number, number];
  mie: [number, number, number];
  loss?: [number, number, number];
  /** Scale heights of both and the top of the shell, in radii. */
  heights: [number, number, number];
  /** How strongly the haze throws light forward. */
  forward: number;
  gain?: number;
}

const AIRS: Partial<Record<WorldId, Atmosphere>> = {
  earth: { ray: [37, 86, 211], mie: [16, 16, 16], heights: [0.00126, 0.0003, 1.0125], forward: 0.76 },
  mars: { ray: [6, 8, 12], mie: [46, 32, 19], loss: [48, 40, 34], heights: [0.0033, 0.0031, 1.024], forward: 0.62 },
  venus: { ray: [60, 90, 130], mie: [420, 380, 270], loss: [420, 400, 350], heights: [0.0012, 0.0009, 1.01], forward: 0.7 },
  titan: { ray: [0.25, 0.6, 1.5], mie: [13, 6.6, 1.5], loss: [14, 12, 12], heights: [0.034, 0.017, 1.19], forward: 0.5, gain: 0.72 },
  pluto: { ray: [0.12, 0.22, 0.42], mie: [0.1, 0.16, 0.26], heights: [0.035, 0.02, 1.22], forward: 0.72, gain: 1.5 },
  triton: { ray: [0.1, 0.16, 0.3], mie: [0.1, 0.1, 0.12], heights: [0.012, 0.006, 1.07], forward: 0.7 },
  jupiter: { ray: [20, 26, 34], mie: [70, 58, 44], heights: [0.0014, 0.001, 1.01], forward: 0.5 },
  saturn: { ray: [20, 24, 28], mie: [70, 58, 38], heights: [0.0018, 0.0014, 1.013], forward: 0.5 },
  uranus: { ray: [10, 34, 48], mie: [16, 26, 28], heights: [0.003, 0.002, 1.022], forward: 0.5 },
  neptune: { ray: [10, 34, 62], mie: [14, 26, 34], heights: [0.003, 0.002, 1.022], forward: 0.5 },
};

type Kind = 'ROCK' | 'EARTH' | 'VEILED' | 'GAS' | 'ICE';
interface Look {
  kind: Kind;
  gain?: number;
  /** Relief guessed from the brightness of the map, where no height map is used. */
  bump?: number;
  /** Colour correction, and how saturated the map is shown. */
  tint?: [number, number, number];
  vivid?: number;
  extra?: string;
  normal?: string;
  map?: string;
  small?: string;
}
const LOOKS: Partial<Record<WorldId, Look>> = {
  mercury: { kind: 'ROCK', gain: 1.75, bump: 1.3 },
  venus: { kind: 'VEILED', gain: 1.25, extra: 'worlds/venus-air.webp' },
  earth: { kind: 'EARTH', gain: 1.5, extra: 'worlds/earth-clouds.webp', normal: 'worlds/earth-night.webp' },
  moon: { kind: 'ROCK', gain: 2.0, normal: 'moon-normal.webp', map: 'moon-color.webp', small: 'moon-color.webp' },
  mars: { kind: 'ROCK', gain: 1.7, normal: 'worlds/mars-normal.webp', bump: 0.35 },
  jupiter: { kind: 'GAS', gain: 1.14 },
  saturn: { kind: 'GAS', gain: 1.3 },
  titan: { kind: 'VEILED', gain: 1.0 },
  uranus: { kind: 'ICE', gain: 1.15 },
  neptune: { kind: 'ICE', gain: 1.15 },
  phobos: { kind: 'ROCK', gain: 1.05, bump: 1.3, tint: [1, 0.86, 0.74] },
  deimos: { kind: 'ROCK', gain: 0.62, bump: 2.6, tint: [1, 0.87, 0.74] },
  enceladus: { kind: 'ROCK', gain: 0.95, bump: 1.2, tint: [0.94, 0.98, 1] },
  mimas: { kind: 'ROCK', gain: 1.5, bump: 0.8 },
  tethys: { kind: 'ROCK', gain: 1.25, bump: 1.1 },
  dione: { kind: 'ROCK', gain: 1.4, bump: 1.1 },
  rhea: { kind: 'ROCK', gain: 1.25, bump: 1.1 },
  europa: { kind: 'ROCK', gain: 1.05, bump: 0.7, vivid: 1.6 },
  io: { kind: 'ROCK', gain: 1.02, bump: 0.5, tint: [1, 0.9, 0.8], vivid: 0.92 },
  pluto: { kind: 'ROCK', gain: 0.92, bump: 0.8, tint: [1, 0.94, 0.86] },
  triton: { kind: 'ROCK', gain: 0.88, bump: 1.6, tint: [1, 0.92, 0.88] },
};

const SURFACE = /* glsl */ `
uniform sampler2D uMap, uSmall, uExtra, uNormal;
uniform float uReady, uVivid, uGain, uBump, uTime, uVeil, uFlow, uLit; uniform float uGloom; uniform vec3 uTint, uShineDir, uShine; uniform vec2 uTexel;
varying vec3 vP;
${LIGHT} ${AIR} ${MAPPING} ${NOISE}
vec4 pick(vec2 uv, vec2 gx, vec2 gy){
  vec4 far = textureGrad(uSmall, uv, gx, gy);
  return uReady > 0. ? mix(far, textureGrad(uMap, uv, gx, gy), uReady) : far;
}
#ifdef RINGED
uniform sampler2D uRing; uniform vec4 uRingEdge; uniform float uFlat;
float ringTau(float r){ float x = (r - uRingEdge.x)/(uRingEdge.y - uRingEdge.x); return x < 0. || x > 1. ? 0. : -log(max(1. - texture2D(uRing, vec2(x, .5)).r, .004)); }
/** Sunlight left after crossing the rings. */
float throughRings(vec3 p){
  float k = -p.y/uSun.y; if (k <= 0.) return 1.;
  vec3 h = p + uSun*k; return exp(-ringTau(length(h.xz))/max(abs(uSun.y)*1.6, .06));
}
#endif
void main(){
  vec3 d = normalize(vP), V = normalize(uEye - d);
  vec2 uv = lonlat(d), gx = dFdx(uv), gy = dFdy(uv);
  gx.x -= round(gx.x); gy.x -= round(gy.x);                            // no seam at the 180th meridian
  float foot = max(length(fwidth(d)), 1e-6);                           // size of a pixel on the ground, in radii
  vec3 east = normalize(vec3(d.z, 0., -d.x) + vec3(0., 0., 1e-5)), north = cross(d, east);
  vec3 n = d;
  vec4 m = pick(uv, gx, gy);
  vec3 c;
  float mu = max(dot(d, V), 0.), sun = dot(d, uSun);
  float open = sunlight(d);

#if defined(ROCK) || defined(VEILED)
  c = linear(m.rgb); c = max(mix(vec3(grey(c)), c, uVivid), 0.)*uTint;
  #ifdef BUMP
    vec2 t = max(uTexel, vec2(length(gx), length(gy))*.75);
    float e = grey(pick(uv + vec2(t.x, 0.), gx, gy).rgb) - grey(pick(uv - vec2(t.x, 0.), gx, gy).rgb);
    float o = grey(pick(uv + vec2(0., t.y), gx, gy).rgb) - grey(pick(uv - vec2(0., t.y), gx, gy).rgb);
    n -= (east*e + north*o) * uBump * smoothstep(.02, .3, sun + .25) * m.a;
  #endif
  #ifdef NORMALS
    vec3 s = textureGrad(uNormal, uv, gx, gy).xyz*2. - 1.;
    n = mix(n, normalize(east*s.x + north*s.y + d*s.z) + (n - d), uReady);
  #endif
  // grain finer than the map, only once the map has run out of pixels
  float near = smoothstep(uTexel.y*3.2, uTexel.y*.4, foot);
  if (near > 0.) {
    vec3 q = d*(.9/uTexel.y); float g = n3(q*.11)*.5 + n3(q*.31)*.3 + n3(q*.83)*.2;
    c *= 1. + g*.26*near;
    n += near*.10*vec3(n3(q*.23 + 5.), n3(q*.23 + 11.), n3(q*.23 + 17.));
  }
  n = normalize(n);
#endif

#ifdef ROCK
  float mu0 = max(dot(n, uSun), 0.) * smoothstep(-.02, .03, sun);
  // dusty ground sends light straight back, so a full disc looks flat
  float f = mix(mu0, 1.6*mu0/(mu0 + mu + .05), .55);
  vec3 air = sunThrough(d*1.00001, uSun);
  vec3 lit = c * uGain * (f*open*air + uShine*max(dot(n, uShineDir), 0.) + .0022 + uGloom*vec3(1., .42, .26)*max(dot(n, V), 0.));
  #ifdef PARTLY_SEEN
    // nobody has photographed this part: rule it off like an empty chart
    vec2 deg = (uv - .5)*vec2(360., 180.), w = max(vec2(length(gx)*360., length(gy)*180.), 1e-4);
    vec2 a = abs(fract(deg/15. + .5) - .5)*15.;
    float pole = smoothstep(80., 74., abs(deg.y));
    float line = max((1. - smoothstep(.0, 1.3, a.x/w.x))*pole, 1. - smoothstep(0., 1.3, a.y/w.y));
    lit = mix(vec3(.010, .012, .016) + vec3(.17, .16, .14)*line*(.35 + .65*mu)*(.16 + .84*smoothstep(-.12, .3, sun)) + .035*pow(1. - mu, 3.), lit, m.a);
  #endif
  c = lit;
#endif

#ifdef VEILED
  // the ground, seen by radar or infrared: no sunlight reaches it as we know it, so it lights itself
  float relief = .55 + .45*max(dot(n, normalize(V + east*.6 + north*.5)), 0.);
  vec3 ground = c * relief * (1.15*pow(mu, .35)) * 1.1;
  #ifdef EXTRA
    vec2 q = uv + vec2(uFlow*.02, 0.) + .004*vec2(n3(d*14. + uFlow*.3), n3(d*14. + 9.));
    vec3 cloud = linear(textureGrad(uExtra, q, gx, gy).rgb); float l = grey(cloud);
    cloud = mix(vec3(.80, .64, .40), vec3(1., .90, .70), smoothstep(.36, .72, l + .05*fbm3(d*22.)))*.92;
  #else
    vec3 cloud = vec3(.80, .47, .13)*(1. + .05*fbm3(d*vec3(3., 14., 3.)) + .10*smoothstep(.2, 1., d.y));
  #endif
  float wrapLight = smoothstep(-.16, 1., sun); wrapLight *= wrapLight*(1.6 - .6*wrapLight);
  cloud *= uGain * wrapLight * mix(.55, 1., pow(mu, .45)) * open + .001;
  c = mix(ground, cloud, uVeil);
#endif

#ifdef EARTH
  c = linear(m.rgb);
  float sea = smoothstep(.02, .10, c.b - max(c.r, c.g)*1.02) * (1. - smoothstep(.3, .5, c.g));
  c = mix(c*1.12, vec3(.006, .022, .062) + c*.18, sea);
  vec3 air = sunThrough(d*1.00001, uSun);
  vec3 h = normalize(uSun + V);
  vec2 drift = uv + .0012*vec2(n3(d*30.), n3(d*30. + 7.));
  float cloud = textureGrad(uExtra, drift, gx, gy).r; cloud = pow(cloud, 1.25);
  // clouds stand above the ground: their shadow falls away from the Sun
  vec2 fall = vec2(dot(uSun, east), dot(uSun, north))*.0011/max(sun, .18); fall.x /= max(length(d.xz), .1)*2.; 
  float under = pow(textureGrad(uExtra, drift + fall, gx, gy).r, 1.25);
  float day = max(sun, 0.) * smoothstep(-.02, .06, sun);
  float ripple = .012 + .02*uAir.x*0.;
  float glint = pow(max(dot(normalize(d + .035*vec3(n3(d*220.), n3(d*220. + 3.), n3(d*220. + 8.))*smoothstep(.01, .002, foot)), h), 0.), 420.)*1.7 + pow(max(dot(d, h), 0.), 60.)*.09;
  float sky = pow(1. - mu, 5.)*.25;
  vec3 ground = c*day*(1. - .62*under) + sea*(glint*(1. - under)*day*vec3(1., .93, .80) + sky*vec3(.25, .45, .9)*day);
  float puff = .82 + .30*(cloud - under)*4.*smoothstep(0., .4, day);
  vec3 white = vec3(.92, .95, 1.)*clamp(puff, .45, 1.3)*pow(day, .85);
  vec3 lit = mix(ground, white, clamp(cloud*1.12, 0., .97)) * air * open;
  float lamps = textureGrad(uNormal, uv, gx, gy).r; lamps = pow(lamps, 1.5)*1.5*uReady;
  float dark = smoothstep(.06, -.10, sun*open);
  // curtains of aurora stand in a ring around each magnetic pole
  float ring = abs(dot(d, vec3(.048, .9869, .1541))), curtain = n3(vec3(atan(d.z, d.x)*9., ring*40., uFlow*.05));
  vec3 aurora = (vec3(.10, 1., .42)*exp(-pow((ring - .925)/.010, 2.)) + vec3(.45, .12, .55)*exp(-pow((ring - .912)/.012, 2.))*.4)*smoothstep(-.5, .8, curtain)*.10;
  c = lit*uGain + aurora*smoothstep(-.02, -.22, sun) + (vec3(1., .62, .27)*lamps*(1. - .8*cloud) + vec3(.010, .016, .032)*(.06 + .30*cloud))*dark;
#endif

#ifdef GAS
  // the cloud belts slide past each other: two copies of the map are carried along, each resetting while the other shows
  float lat = d.y, jet = sin(lat*26.)*.6 + sin(lat*61. + 1.)*.4;
  vec3 z = d*vec3(9., 22., 9.);
  vec2 v = vec2(jet*.0032, 0.) + .0024*vec2(n3(z + uFlow*.03), .5*n3(z + 13.)) + .0011*vec2(n3(z*3.1), n3(z*3.1 + 5.));
  float a = fract(uFlow*.05), b = fract(uFlow*.05 + .5);
  c = mix(linear(pick(uv - v*(b - .5)*4.*uFlowing, gx, gy).rgb), linear(pick(uv - v*(a - .5)*4.*uFlowing, gx, gy).rgb), 1. - abs(a*2. - 1.));
  float near = smoothstep(.004, .0005, foot);
  if (near > 0.) c *= 1. + near*.10*fbm3(vec3(d.x, d.y*3.2, d.z)*150. + vec3(0., 0., jet*uFlow*.02));
  float light = max(sun, 0.)*smoothstep(-.03, .10, sun);
  float dim = pow(max(mu, .02), .24);                                  // the edge of a gas ball fades
  #ifdef RINGED
    float bands = n3(vec3(3., lat*70., 1.))*.05 + n3(vec3(7., lat*170., 2.))*.03;
    c *= 1. + bands;
    light *= throughRings(d);
    // the rings light the night side
    float up = sign(uSun.y)*d.y, shine = .055*pow(1. - abs(d.y), 1.5)*(.4 + .6*step(0., up))*smoothstep(.35, -.25, sun);
  #else
    float shine = 0.;
  #endif
  c = c*uGain*(light*dim*open + uShine*max(dot(d, uShineDir), 0.) + shine*vec3(1., .86, .62) + .0006);
#endif

#ifdef ICE
  float l = grey(m.rgb), lat = d.y;
  float band = sin(lat*9. + 1.)*.03 + sin(lat*21.)*.018 + n3(vec3(2., lat*30., 5.))*.018;
  c = uTint*(1. + band + (l - uTexel.x)*uBump);
  c = mix(c, vec3(grey(c))*vec3(1., 1.03, 1.05)*1.12, POLAR*smoothstep(.35, .95, d.x*0. + lat*uFlat));
  float light = max(sun, 0.)*smoothstep(-.04, .12, sun);
  // methane swallows red light, most of all where we look through more of it
  c *= mix(vec3(.30, .72, .92), vec3(1.), pow(mu, .55));
  #ifdef RINGED
    light *= throughRings(d);
  #endif
  c = c*uGain*(light*pow(max(mu, .02), .20)*open + .0008);
#endif
  gl_FragColor = vec4(c*uLit, 1.);
}`;

const SHELL = /* glsl */ `
uniform float uForward, uGain, uLit, uHalo; varying vec3 vP;
${LIGHT} ${AIR}
float hg(float c, float g){ return .0795775*(1. - g*g)/pow(1. + g*g - 2.*g*c, 1.5); }
void main(){
  vec3 V = normalize(vP - uEye);
  float b = dot(uEye, V), q = dot(uEye, uEye);
  float s = b*b - q + uAir.z*uAir.z; if (s <= 0.) discard;
  float t0 = max(-b - sqrt(s), 0.), t1 = -b + sqrt(s);
  float g = b*b - q + 1.; if (g > 0. && b < 0.) t1 = min(t1, -b - sqrt(g));
  // samples crowd towards the lowest point, where the air is
  float low = clamp(-b, t0, t1), c = dot(V, uSun);
  vec3 sum = vec3(0.); vec2 od = vec2(0.); float dt; const int N = 12;
  for (int i = 0; i < N; i++) {
    float u0 = float(i)/float(N), u1 = float(i + 1)/float(N);
    float k0 = u0 < .5 ? low - (low - t0)*pow(1. - 2.*u0, 2.) : low + (t1 - low)*pow(2.*u0 - 1., 2.);
    float k1 = u1 <= .5 ? low - (low - t0)*pow(1. - 2.*u1, 2.) : low + (t1 - low)*pow(2.*u1 - 1., 2.);
    dt = k1 - k0; vec3 p = uEye + V*(k0 + k1)*.5; float h = max(length(p) - 1., 0.);
    vec2 den = exp(-h/uAir.xy)*dt; od += den*.5;
    vec3 through = exp(-(uRay*od.x + uMieLoss*od.y)); od += den*.5;
    vec3 light = sunThrough(p, uSun)*sunlight(p);
    float soft = smoothstep(-.12, .5, dot(normalize(p), uSun));
    sum += through*((uRay*den.x*(.0596831*(1. + c*c)) + uMie*den.y*hg(c, uForward))*light + (uRay*den.x + uMie*den.y)*.035*soft);
  }
  vec3 left = exp(-(uRay*od.x + uMieLoss*od.y));
  if (uHalo > 0. && b < 0.) {
    // every sunset around the edge at once: sunlight bent through the air towards the eye
    float miss = sqrt(max(q - b*b, 0.)) - 1., thin = max(uAir.x*1.6, fwidth(miss)*.8);
    float turn = acos(clamp(c, -1., 1.))/asin(1./sqrt(q));
    sum += uHalo*exp(-pow(miss/thin, 2.))*mix(vec3(1., .30, .09), vec3(1., .72, .46), clamp(miss/thin + .5, 0., 1.))*(.25 + 2.4*exp(-pow(turn/.75, 2.)));
  }
  gl_FragColor = vec4(sum*uGain*5.4*uLit, 1. - dot(left, vec3(.3, .5, .2)));
}`;

const fine = new SphereGeometry(1, 256, 160);
const coarse = new SphereGeometry(1, 64, 40);
const UP = new Vector3(0, 1, 0);

export interface Rings {
  texture: Texture;
  inner: number;
  outer: number;
}

/** One world: its ground or cloud tops, and its air. */
export class Globe {
  readonly group = new Group();
  readonly uniforms: Record<string, IUniform>;
  /** Furthest reach of anything drawn, in radii. */
  readonly reach: number;
  private readonly body: Mesh;
  private readonly look: Look;
  private wanted = false;
  private arrived = false;

  constructor(readonly world: World, rings?: Rings) {
    const look = (this.look = LOOKS[world.id] ?? { kind: 'ROCK', gain: 1.8, bump: 1.5 });
    const air = AIRS[world.id];
    const partly = ['pluto', 'charon', 'triton', 'miranda', 'ariel', 'umbriel', 'titania', 'oberon'].includes(world.id);
    this.reach = Math.max(rings ? rings.outer * 1.02 : 1.02, air ? air.heights[2] * 1.02 : 1.02, ...world.shape);
    this.uniforms = {
      uSlot: { value: new Vector4(0.1, 10, 0, 1) }, uSun: { value: new Vector3(1, 0, 0) }, uEye: { value: new Vector3(0, 0, 5) }, uSunSize: { value: 0.005 },
      uShade: { value: Array.from({ length: 4 }, () => new Vector4()) }, uLit: { value: 1 }, uTime: { value: 0 }, uFlow: { value: 0 }, uFlowing: { value: 1 }, uVeil: { value: 1 },
      uMap: { value: null }, uSmall: { value: null }, uExtra: { value: null }, uNormal: { value: null }, uNoise: { value: null }, uReady: { value: 0 },
      uGain: { value: look.gain ?? 1.5 }, uBump: { value: look.bump ?? 0 }, uTint: { value: new Vector3(...(look.tint ?? [1, 1, 1])) }, uVivid: { value: look.vivid ?? 1 }, uGloom: { value: 0 }, uHalo: { value: 0 }, uTexel: { value: { x: 1 / 512, y: 1 / 256 } },
      uShine: { value: new Vector3() }, uShineDir: { value: UP.clone() },
      uRay: { value: new Vector3(...(air?.ray ?? [0, 0, 0])) }, uMie: { value: new Vector3(...(air?.mie ?? [0, 0, 0])) }, uMieLoss: { value: new Vector3(...(air?.loss ?? air?.mie ?? [0, 0, 0])) },
      uAir: { value: new Vector4(air?.heights[0] ?? 0.01, air?.heights[1] ?? 0.01, air?.heights[2] ?? 1.01, 0) }, uForward: { value: air?.forward ?? 0 },
      uRing: { value: rings?.texture ?? null }, uRingEdge: { value: new Vector4(rings?.inner ?? 0, rings?.outer ?? 0) }, uFlat: { value: world.shape[1] },
    };
    const defines: Record<string, string> = { [look.kind]: '' };
    if (look.bump) defines.BUMP = '';
    if (look.kind === 'ROCK' && look.normal) defines.NORMALS = '';
    if (look.extra) defines.EXTRA = '';
    if (rings) defines.RINGED = '';
    if (partly) defines.PARTLY_SEEN = '';
    let fragmentShader = SURFACE.replaceAll('POLAR', world.id === 'uranus' ? '.55' : '.0');
    fragmentShader = fragmentShader.replace('uniform float uReady,', 'uniform float uFlowing, uReady,');
    if (look.kind === 'ICE') {
      fragmentShader = fragmentShader.replace('uniform vec4 uRingEdge; uniform float uFlat;', 'uniform vec4 uRingEdge;').replace('uniform float uFlowing,', 'uniform float uFlat, uFlowing,');
      this.uniforms.uTint!.value = world.id === 'uranus' ? new Vector3(0.47, 0.74, 0.78) : new Vector3(0.33, 0.58, 0.8);
      this.uniforms.uBump!.value = world.id === 'uranus' ? 0.35 : 0.8;
    }
    this.body = new Mesh(coarse, new ShaderMaterial({ defines, uniforms: this.uniforms, vertexShader: GLOBE_VERT, fragmentShader }));
    this.group.add(this.body);
    if (air) {
      const shell = new Mesh(
        fine,
        new ShaderMaterial({
          uniforms: { ...this.uniforms, uGain: { value: air.gain ?? 1 } }, vertexShader: GLOBE_VERT.replace('vP = position;', `vP = position*${air.heights[2].toFixed(4)};`).replace('vec4(position, 1.)', 'vec4(vP, 1.)'),
          fragmentShader: SHELL, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, premultipliedAlpha: true,
        }),
      );
      shell.name = 'air';
      this.group.add(shell);
    }
    if (world.id === 'enceladus') this.group.add(this.plume());
    if (world.id === 'phobos') this.body.geometry = this.dented();
    for (const o of this.group.children) o.frustumCulled = false;
  }

  /** Sea water from under the ice, thrown out of four cracks at the south pole. Seen best with the Sun behind it. */
  private plume() {
    return new Mesh(
      new PlaneGeometry(2.4, 2.1),
      new ShaderMaterial({
        uniforms: this.uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
        vertexShader: `${SLOT} uniform vec3 uEye; varying vec2 vP; void main(){ vec3 r = normalize(cross(vec3(0.,1.,0.), uEye)); vP = vec2(position.x, 1.05 - position.y); gl_Position = slotted(modelViewMatrix*vec4(r*position.x - vec3(0., .90 + vP.y, 0.), 1.)); }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uSun, uEye; uniform float uFlow, uLit; varying vec2 vP; ${NOISE}
          void main(){
            float h = max(vP.y - .08, 0.), sum = 0.;
            for (int i = 0; i < 7; i++) {
              float k = float(i), x0 = (k - 3.)*.04 + .03*sin(k*5.1), lean = x0*2.4 + .10*sin(k*7.3), w = .010 + h*(.15 + .09*sin(k*4.1));
              float x = vP.x - x0 - lean*h; sum += (.5 + .5*sin(k*2.7 + 1.))*.014/w*exp(-x*x/(w*w));
            }
            sum *= exp(-h*2.6)*(.8 + .5*n3(vec3(vP.x*9., vP.y*5. - uFlow*.25, 3.)))*smoothstep(0., .04, vP.y)*smoothstep(1.2, .8, abs(vP.x))*smoothstep(2., 1.3, vP.y);
            float c = dot(normalize(uEye), uSun);
            gl_FragColor = vec4(vec3(.80, .90, 1.)*sum*(.16 + 1.5*pow(max(.5 - .5*c, 0.), 3.))*uLit, 1.);
          }`,
      }),
    );
  }

  /** Phobos nearly broke apart when Stickney was made. The crater is nine kilometres wide on a moon of twenty-two. */
  private dented() {
    const g = fine.clone();
    const p = g.getAttribute('position');
    const lon = (-49 * Math.PI) / 180;
    const c = new Vector3(Math.cos(lon), 0.02, -Math.sin(lon)).normalize();
    const v = new Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const a = v.angleTo(c) / 0.42;
      const bowl = a < 1 ? -0.13 * (1 - a * a) + 0.02 : 0.02 * Math.exp(-((a - 1) ** 2) * 18);
      const lumps = 0.03 * Math.sin(v.x * 4.1 + v.y * 2.3) * Math.cos(v.z * 3.7 - v.y * 1.9) + 0.02 * Math.sin(v.x * 7 + v.z * 6);
      v.multiplyScalar(1 + bowl + lumps).toArray(p.array, i * 3);
    }
    p.needsUpdate = true;
    return g;
  }

  get hasVeil() {
    return this.look.kind === 'VEILED';
  }

  /** The small map, enough for a distant disc. If it cannot be had, the world shows its average colour. */
  async glimpse(): Promise<void> {
    const { id, colour } = this.world;
    const plain = () => {
      const t = new DataTexture(new Uint8Array([...colour.map((c) => Math.round(255 * c ** (1 / 2.2))), 255]), 1, 1);
      t.needsUpdate = true;
      return t;
    };
    const ice = this.look.kind === 'ICE';
    const [n, small] = await Promise.all([noise(), texture(this.look.small ?? (ice ? `worlds/${id}.webp` : `worlds/${id}-s.webp`), { repeat: true, aniso: 8 }).catch(plain)]);
    this.uniforms.uNoise!.value = n;
    this.uniforms.uSmall!.value = small;
    this.uniforms.uMap!.value ??= small;
    this.uniforms.uNormal!.value ??= small;
    this.uniforms.uExtra!.value ??= small;
    if (ice) this.uniforms.uTexel!.value = { x: id === 'uranus' ? 0.69 : 0.56, y: 1 / 512 };
    this.arrived = true;
  }

  get visible() {
    return this.arrived;
  }

  /** The full map, fetched when someone sets course for this world. */
  approach(): Promise<void> {
    if (this.wanted) return Promise.resolve();
    this.wanted = true;
    const { id } = this.world;
    const { look } = this;
    const get = (name: string) => texture(name, { repeat: true, aniso: 8 });
    if (look.kind === 'ICE') return this.glimpse();
    return Promise.all([this.glimpse(), get(look.map ?? `worlds/${id}.webp`), look.extra && get(look.extra), look.normal && get(look.normal)]).then(([, map, extra, normal]) => {
      const u = this.uniforms;
      u.uMap!.value = map;
      if (extra) u.uExtra!.value = extra;
      if (normal) u.uNormal!.value = normal;
      const img = map.image as { width: number; height: number };
      u.uTexel!.value = { x: 1 / img.width, y: 1 / img.height };
      this.fadeIn = true;
    }).catch((e) => {
      this.wanted = false; // the next visit tries again
      throw e;
    });
  }
  private fadeIn = false;

  update(dt: number, pixels: number) {
    if (this.fadeIn) this.uniforms.uReady!.value = Math.min(1, this.uniforms.uReady!.value + dt * 1.6);
    if (this.world.id !== 'phobos') this.body.geometry = pixels > 40 ? fine : coarse;
  }
}
