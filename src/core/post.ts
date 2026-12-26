import {
  HalfFloatType, LinearFilter, NoBlending, OrthographicCamera, Scene, ShaderMaterial, Vector2, WebGLRenderTarget,
  type Texture, type WebGLRenderer,
} from 'three';
import { FULLSCREEN_VERT, HASH } from '../shaders/glsl';
import { fullscreen, type Grade } from './stage';

const LEVELS = 6;
const pass = (fragmentShader: string, uniforms: ShaderMaterial['uniforms']) =>
  new ShaderMaterial({ vertexShader: FULLSCREEN_VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: NoBlending });

/** HDR target, progressive bloom and one final grading pass. */
export class Post {
  readonly hdr: WebGLRenderTarget;
  private readonly chain: WebGLRenderTarget[] = [];
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera();
  private readonly quad;

  private readonly down = pass(
    /* glsl */ `
    uniform sampler2D uMap; uniform vec2 uTexel; uniform float uFirst; varying vec2 vUv;
    vec3 s(float x, float y){ return min(texture2D(uMap, vUv + uTexel*vec2(x,y)).rgb, vec3(60.)); }
    float w(vec3 c){ return 1. / (1. + max(c.r, max(c.g, c.b))); }
    void main(){
      vec3 a=s(-1.,-1.), b=s(1.,-1.), c=s(-1.,1.), d=s(1.,1.), e=s(0.,0.);
      vec3 f=s(-2.,0.), g=s(2.,0.), h=s(0.,-2.), i=s(0.,2.);
      vec3 o;
      if (uFirst > .5) {
        float wa=w(a), wb=w(b), wc=w(c), wd=w(d), we=w(e)*2.;
        o = (a*wa + b*wb + c*wc + d*wd + e*we) / (wa+wb+wc+wd+we);
        float l = max(o.r, max(o.g, o.b));
        o *= smoothstep(.10, 1.25, l);
      } else o = (a+b+c+d)*.17 + e*.12 + (f+g+h+i)*.05;
      gl_FragColor = vec4(o, 1.);
    }`,
    { uMap: { value: null as Texture | null }, uTexel: { value: new Vector2() }, uFirst: { value: 0 } },
  );

  private readonly up = pass(
    /* glsl */ `
    uniform sampler2D uMap, uBase; uniform vec2 uTexel; uniform float uSpread; varying vec2 vUv;
    void main(){
      vec2 t = uTexel;
      vec3 c = texture2D(uMap, vUv).rgb*4.;
      c += (texture2D(uMap, vUv+vec2(t.x,0.)).rgb + texture2D(uMap, vUv-vec2(t.x,0.)).rgb + texture2D(uMap, vUv+vec2(0.,t.y)).rgb + texture2D(uMap, vUv-vec2(0.,t.y)).rgb)*2.;
      c += texture2D(uMap, vUv+t).rgb + texture2D(uMap, vUv-t).rgb + texture2D(uMap, vUv+vec2(t.x,-t.y)).rgb + texture2D(uMap, vUv+vec2(-t.x,t.y)).rgb;
      gl_FragColor = vec4(texture2D(uBase, vUv).rgb + c/16.*uSpread, 1.);
    }`,
    { uMap: { value: null as Texture | null }, uBase: { value: null as Texture | null }, uTexel: { value: new Vector2() }, uSpread: { value: 0.85 } },
  );

  private readonly grade = pass(
    /* glsl */ `
    uniform sampler2D uMap, uBloomMap;
    uniform float uExposure, uBloom, uVignette, uNegative, uFade, uWarp, uTime, uAspect;
    varying vec2 vUv;
    ${HASH}
    // ACES fit by Stephen Hill
    vec3 aces(vec3 v){
      v = mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777) * v;
      v = (v*(v + .0245786) - .000090537) / (v*(.983729*v + .4329510) + .238081);
      return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602) * v, 0., 1.);
    }
    vec3 srgb(vec3 c){ return mix(c*12.92, 1.055*pow(c, vec3(1./2.4)) - .055, step(.0031308, c)); }
    void main(){
      vec2 p = vUv*2. - 1.; float r2 = dot(p*vec2(1., 1./uAspect), p*vec2(1., 1./uAspect));
      vec3 c;
      if (uWarp > .004) {
        // the lens smears outward during a jump, red trailing behind blue
        c = vec3(0.); float n = ign(gl_FragCoord.xy);
        for (int i = 0; i < 7; i++) {
          float k = (float(i) + n)/7.; vec2 q = .5 + (vUv - .5)*(1. - uWarp*.22*k);
          vec2 o = (vUv - .5)*uWarp*.018;
          c += vec3(texture2D(uMap, q + o).r, texture2D(uMap, q).g, texture2D(uMap, q - o).b);
        }
        c /= 7.;
      } else c = texture2D(uMap, vUv).rgb;
      c += texture2D(uBloomMap, vUv).rgb * uBloom;
      c *= uExposure * 1.35;
      c *= 1. - uVignette * smoothstep(.15, 1.75, r2);
      vec3 o = srgb(aces(c));
      if (uNegative > .001) {
        // a glass photographic plate: starlight turns silver black
        float l = dot(c, vec3(.35,.5,.15));
        float density = 1. - exp(-l * 3.4);
        float mott = (hash33(vec3(gl_FragCoord.xy*.5, 3.)).x - .5)*.030 + (hash33(vec3(gl_FragCoord.xy, 9.)).x - .5)*.035;
        vec3 glass = mix(vec3(.800,.826,.800), vec3(.640,.690,.672), smoothstep(.1, 1.9, r2)) + mott;
        vec3 plate = mix(glass, vec3(.085,.098,.112), density);
        o = mix(o, plate, uNegative);
      }
      o *= uFade;
      float g = hash33(vec3(gl_FragCoord.xy, fract(uTime)*977.)).x + hash33(vec3(gl_FragCoord.yx, fract(uTime)*431.)).y - 1.;
      gl_FragColor = vec4(o + g*(1./255. + .012*(1. - uNegative)*uFade), 1.);
    }`,
    {
      uMap: { value: null as Texture | null }, uBloomMap: { value: null as Texture | null }, uExposure: { value: 1 }, uBloom: { value: 0.5 },
      uVignette: { value: 0.4 }, uNegative: { value: 0 }, uFade: { value: 1 }, uWarp: { value: 0 }, uTime: { value: 0 }, uAspect: { value: 1 },
    },
  );

  constructor(private readonly renderer: WebGLRenderer, samples: number) {
    this.hdr = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples, minFilter: LinearFilter, magFilter: LinearFilter });
    for (let i = 0; i < LEVELS * 2 - 1; i++) {
      this.chain.push(new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter }));
    }
    this.quad = fullscreen(this.down);
    this.scene.add(this.quad);
  }

  resize(w: number, h: number) {
    this.hdr.setSize(w, h);
    for (let i = 0; i < LEVELS; i++) {
      const s = 2 ** (i + 1);
      const [a, b] = [Math.max(2, Math.round(w / s)), Math.max(2, Math.round(h / s))];
      this.chain[i]!.setSize(a, b);
      if (i < LEVELS - 1) this.chain[LEVELS + i]!.setSize(a, b);
    }
  }

  private draw(material: ShaderMaterial, to: WebGLRenderTarget | null) {
    this.quad.material = material;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.scene, this.camera);
  }

  finish(g: Grade, warp: number, time: number) {
    const d = this.down.uniforms;
    let src = this.hdr;
    for (let i = 0; i < LEVELS; i++) {
      d.uMap!.value = src.texture;
      d.uTexel!.value.set(1 / src.width, 1 / src.height);
      d.uFirst!.value = i === 0 ? 1 : 0;
      this.draw(this.down, this.chain[i]!);
      src = this.chain[i]!;
    }
    const u = this.up.uniforms;
    for (let i = LEVELS - 2; i >= 0; i--) {
      u.uMap!.value = src.texture;
      u.uBase!.value = this.chain[i]!.texture;
      u.uTexel!.value.set(1 / src.width, 1 / src.height);
      this.draw(this.up, this.chain[LEVELS + i]!);
      src = this.chain[LEVELS + i]!;
    }
    const c = this.grade.uniforms;
    c.uMap!.value = this.hdr.texture;
    c.uBloomMap!.value = src.texture;
    c.uExposure!.value = g.exposure;
    c.uBloom!.value = g.bloom / 3;
    c.uVignette!.value = g.vignette;
    c.uNegative!.value = g.negative;
    c.uFade!.value = g.fade;
    c.uWarp!.value = warp;
    c.uTime!.value = time;
    c.uAspect!.value = this.hdr.width / this.hdr.height;
    this.draw(this.grade, null);
  }
}
