import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Group, Matrix3, Mesh, NoBlending, Points, Quaternion, ShaderMaterial,
  SphereGeometry, Vector3, type Texture,
} from 'three';
import { HASH, SKY } from '../shaders/glsl';
import { binary, texture } from './assets';

const RAD = Math.PI / 180;
/** Equatorial coordinates to a direction: y is the north celestial pole. */
export const direction = (raDeg: number, decDeg: number, out = new Vector3()) =>
  out.set(Math.cos(decDeg * RAD) * Math.cos(raDeg * RAD), Math.sin(decDeg * RAD), -Math.cos(decDeg * RAD) * Math.sin(raDeg * RAD));

export interface SkyOptions {
  milky?: number;
  stars?: number;
  size?: number;
  twinkle?: number;
  dust?: number;
  /** Adds the sky to what is already there, such as a lit atmosphere. */
  over?: boolean;
}

let starGeometry: BufferGeometry | undefined;

/** The real night sky: NASA's Milky Way map behind the 19,000 brightest catalogued stars. */
export class Sky extends Group {
  readonly orientation = new Quaternion();
  readonly uniforms;
  private readonly rot = new Matrix3();

  constructor(private readonly opts: SkyOptions = {}) {
    super();
    this.uniforms = {
      uMap: { value: null as Texture | null },
      uRot: { value: this.rot },
      uMilky: { value: opts.milky ?? 1 },
      uStars: { value: opts.stars ?? 1 },
      uSize: { value: opts.size ?? 1 },
      uTwinkle: { value: opts.twinkle ?? 0 },
      uDust: { value: opts.dust ?? 1 },
      uHorizon: { value: 0 },
      uTime: { value: 0 },
      uPx: { value: 1 },
    };
  }

  async load(): Promise<this> {
    const [map, buf] = await Promise.all([texture('milkyway.webp', { mip: false }), binary('stars.bin')]);
    this.uniforms.uMap.value = map;
    if (!starGeometry) {
      const src = new Float32Array(buf);
      const n = src.length / 4;
      const pos = new Float32Array(n * 3);
      const info = new Float32Array(n * 2);
      const d = new Vector3();
      for (let i = 0; i < n; i++) {
        direction(src[i * 4]!, src[i * 4 + 1]!, d).toArray(pos, i * 3);
        info[i * 2] = src[i * 4 + 2]!;
        info[i * 2 + 1] = src[i * 4 + 3]!;
      }
      starGeometry = new BufferGeometry();
      starGeometry.setAttribute('position', new BufferAttribute(pos, 3));
      starGeometry.setAttribute('info', new BufferAttribute(info, 2));
    }
    const dome = new Mesh(
      new SphereGeometry(1, 48, 24),
      new ShaderMaterial({
        side: BackSide,
        blending: this.opts.over ? AdditiveBlending : NoBlending,
        transparent: this.opts.over ?? false,
        depthWrite: false,
        depthTest: false,
        uniforms: this.uniforms,
        vertexShader: /* glsl */ `
          uniform mat3 uRot; varying vec3 vDir; varying vec3 vWorld;
          void main(){
            vWorld = position; vDir = transpose(uRot) * position;
            gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position * 10., 1.);
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D uMap; uniform float uMilky, uDust, uHorizon;
          varying vec3 vDir; varying vec3 vWorld;
          ${HASH} ${SKY}
          void main(){
            vec3 d = normalize(vDir), w = normalize(vWorld);
            vec3 m = textureLod(uMap, skyUv(d), 0.).rgb; m *= m;
            m = max(m - .012, 0.); float l = dot(m, vec3(.3,.5,.2)); // drop the survey's grey floor, hold the core
            m = mix(vec3(l), m, 1.25) * mix(vec3(.62,.80,1.20), vec3(1.06,.98,.90), smoothstep(.0, .22, l)) * (.55 + 1.6*smoothstep(0., .35, l)) / (1. + l*2.2);
            vec3 c = m * uMilky;
            // unresolved stars, thickest where the Milky Way is brightest
            vec3 q = d * 250.; vec3 h = hash33(q);
            float s = smoothstep(.16, .0, length(fract(q) - .2 - h*.6));
            c += s * step(.90 - 1.5*m.g, h.x*.5 + h.y*.5) * (m*1.2 + .006) * uDust;
            // air: extinction and airglow towards the horizon
            float a = smoothstep(.42, -.02, w.y);
            c *= mix(1., .16, a*uHorizon);
            c += uHorizon * (vec3(.0012,.0028,.0052) + vec3(.004,.0105,.0125)*pow(a, 2.) + vec3(.020,.022,.018)*pow(a, 7.));
            gl_FragColor = vec4(c, 1.);
          }`,
      }),
    );
    dome.renderOrder = -20;
    const stars = new Points(
      starGeometry,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: this.uniforms,
        vertexShader: /* glsl */ `
          attribute vec2 info;
          uniform mat3 uRot; uniform float uSize, uStars, uTwinkle, uTime, uPx, uHorizon;
          varying vec3 vCol;
          ${SKY}
          void main(){
            vec3 w = uRot * position;
            vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * w * 10., 1.);
            gl_Position = p.xyww * vec4(1.,1.,.999999,1.);
            float flux = pow(10., -.4 * info.x);
            float r = (1.35 + 2.6 * pow(flux, .30)) * uSize * uPx;
            gl_PointSize = r * 2.;
            float seed = fract(sin(dot(position.xy, vec2(127.1, 311.7))) * 43758.5);
            float tw = 1. + uTwinkle * (sin(uTime*(5. + seed*9.) + seed*60.) * .5 + sin(uTime*(11. + seed*5.)) * .3) * (1.15 - w.y);
            float air = mix(1., smoothstep(-.02, .30, w.y), uHorizon);
            vCol = blackbody(info.y) * uStars * tw * air * (.10 + 1.9 * pow(flux, .52));
          }`,
        fragmentShader: /* glsl */ `
          varying vec3 vCol;
          void main(){
            vec2 p = gl_PointCoord * 2. - 1.; float r = dot(p, p);
            if (r > 1.) discard;
            gl_FragColor = vec4(vCol * (exp(-r * 7.) * 1.6 + exp(-r * 2.2) * .10), 1.);
          }`,
      }),
    );
    for (const o of [dome, stars]) {
      o.frustumCulled = false;
      this.add(o);
    }
    stars.renderOrder = -19;
    return this;
  }

  update(time: number, pixelRatio: number) {
    this.uniforms.uTime.value = time;
    this.uniforms.uPx.value = pixelRatio;
    const m = this.orientation;
    const e = quatToMat3(m, this.rot);
    this.uniforms.uRot.value = e;
  }
}

function quatToMat3(q: Quaternion, out: Matrix3): Matrix3 {
  const { x, y, z, w } = q;
  return out.set(
    1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y),
    2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x),
    2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y),
  );
}

/** Rotation that brings a sky direction to `towards`, keeping `up` (a sky direction) as upright as possible. */
export function orient(from: Vector3, towards: Vector3, roll = 0, out = new Quaternion()): Quaternion {
  out.setFromUnitVectors(from, towards.clone().normalize());
  return roll ? out.premultiply(new Quaternion().setFromAxisAngle(towards.clone().normalize(), roll)) : out;
}
