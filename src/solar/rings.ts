import { CustomBlending, DataTexture, DoubleSide, type IUniform, LinearFilter, LinearMipmapLinearFilter, Mesh, OneFactor, OneMinusSrcAlphaFactor, RingGeometry, ShaderMaterial, Vector3 } from 'three';
import { INNER, OUTER, ringDepth } from '../core/rings';
import type { Rings } from './globe';
import { LIGHT, SLOT } from './glsl';

/** Share of light the rings stop when looked at from straight above. Kept as a share so that averaging it stays honest. */
function band(tau: ArrayLike<number>) {
  const px = new Uint8Array(tau.length * 4);
  for (let i = 0; i < tau.length; i++) px.fill(Math.round((1 - Math.exp(-tau[i]!)) * 255), i * 4, i * 4 + 4);
  const t = new DataTexture(px, tau.length, 1);
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

export const saturnRings = (): Rings => ({ texture: band(ringDepth()), inner: INNER / 6.0268, outer: OUTER / 6.0268 });

/** The ten narrow rings of Uranus: radius, width (both in km) and optical depth. */
const URANUS = [
  [41_837, 2, 0.3], [42_234, 3, 0.5], [42_571, 2.5, 0.3], [44_718, 7, 0.3], [45_661, 8, 0.3], [47_176, 1.6, 0.4], [47_627, 2.5, 1.3], [48_300, 5, 0.5], [50_024, 2, 0.1], [51_149, 58, 1.4],
] as const;
export function uranusRings(): Rings {
  const [inner, outer, n] = [1.6, 2.04, 4096];
  const tau = new Float32Array(n);
  const step = ((outer - inner) * 25_559) / n;
  for (const [r, w, t] of URANUS) {
    const at = (r / 25_559 - inner) / (outer - inner) * n;
    const half = Math.max(w / step, 1.6) / 2;
    for (let i = Math.floor(at - half); i <= at + half; i++) tau[i] = t * Math.min(1, w / step + 0.25);
  }
  return { texture: band(tau), inner, outer };
}

export function ringMesh(rings: Rings, shared: Record<string, IUniform>, tints: [Vector3, Vector3], gain: number) {
  const mesh = new Mesh(
    new RingGeometry(rings.inner, rings.outer, 512, 1).rotateX(-Math.PI / 2),
    new ShaderMaterial({
      uniforms: { ...shared, uIn: { value: tints[0] }, uOut: { value: tints[1] }, uGain: { value: gain } },
      side: DoubleSide, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, premultipliedAlpha: true,
      vertexShader: `${SLOT} varying vec3 vP; void main(){ vP = position; gl_Position = slotted(modelViewMatrix*vec4(position,1.)); }`,
      fragmentShader: /* glsl */ `
        varying vec3 vP; uniform sampler2D uRing; uniform vec4 uRingEdge; uniform float uFlat, uGain, uLit; uniform vec3 uIn, uOut;
        ${LIGHT}
        void main(){
          float r = length(vP.xz), x = (r - uRingEdge.x)/(uRingEdge.y - uRingEdge.x);
          float a = texture2D(uRing, vec2(x, .5)).r; if (a < .004 || x < 0. || x > 1.) discard;
          float t = -log(max(1. - a, .004));
          vec3 L = normalize(uSun*vec3(1., uFlat, 1.)), V = normalize((uEye - vP)*vec3(1., uFlat, 1.));
          float mu = max(abs(V.y), .02), mu0 = max(abs(L.y), .02), c = dot(V, L);
          float phase = .55 + .45*pow(max(c, 0.), 1.5) + .55*pow(max(c, 0.), 60.);      // brightest with the Sun behind you
          float back = mu0/(mu + mu0)*(1. - exp(-t*(1./mu + 1./mu0)));
          float through = abs(exp(-t/mu0) - exp(-t/mu))/max(abs(mu/mu0 - 1.), .02) + t*.10*exp(-t*1.2);
          float forward = 1. + 7.*pow(max(-c, 0.), 14.);
          float same = step(0., V.y*L.y);
          vec3 ice = mix(uIn, uOut, smoothstep(.18, .62, x));
          vec3 col = ice*mix(through*.32*forward, back*phase*1.75, same);
          vec3 p = vec3(vP.x, 0., vP.z);
          // the planet's own shadow, with the soft edge the Sun's size gives it
          float along = dot(p, uSun);
          if (along < 0.) col *= mix(.004, 1., smoothstep(1. + along*uSunSize*1.2 - .002, 1. - along*uSunSize*1.2 + .002, length(p - uSun*along)));
          gl_FragColor = vec4(col*uGain*uLit*sunlight(p), 1. - exp(-t/mu));
        }`,
    }),
  );
  mesh.frustumCulled = false;
  return mesh;
}
