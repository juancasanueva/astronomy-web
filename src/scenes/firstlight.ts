import { Scene, ShaderMaterial, type Texture } from 'three';
import { noise, texture } from '../core/assets';
import { ease, type Frame, fullscreen, type Stage } from '../core/stage';
import { HASH, NOISE } from '../shaders/glsl';

/** The oldest light there is, all around the viewer: WMAP's map seen from inside, behind the last of the glowing fog. */
export class FirstLight implements Stage {
  readonly scene = new Scene();
  private readonly uniforms = {
    uMap: { value: null as Texture | null }, uNoise: { value: null as unknown }, uTime: { value: 0 }, uOpen: { value: 0 }, uMapped: { value: 0 }, uLeave: { value: 0 },
  };

  constructor() {
    this.scene.add(
      fullscreen(
        new ShaderMaterial({
          uniforms: this.uniforms,
          depthTest: false,
          depthWrite: false,
          vertexShader: 'varying vec3 vD; varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); vec4 v = inverse(projectionMatrix)*vec4(position.xy, 1., 1.); vD = transpose(mat3(viewMatrix))*(v.xyz/v.w); }',
          fragmentShader: /* glsl */ `
            uniform sampler2D uMap; uniform float uTime, uOpen, uMapped, uLeave; varying vec3 vD; varying vec2 vUv;
            ${NOISE} ${HASH}
            float sky(vec3 d, float blur){
              vec2 uv = vec2(atan(d.z, d.x)/6.2831853 + .5, asin(clamp(d.y,-1.,1.))/3.14159265 + .5);
              return textureLod(uMap, uv, blur).r;
            }
            vec3 heat(float x){
              vec3 a = vec3(.60,.075,.010), b = vec3(1.05,.255,.026), c = vec3(1.55,.62,.10), e = vec3(2.3,1.45,.55);
              return x < .36 ? mix(a, b, x/.36) : x < .68 ? mix(b, c, (x-.36)/.32) : mix(c, e, min((x-.68)/.32, 1.));
            }
            void main(){
              vec3 d = normalize(vD);
              // the fog: hot gas drifting in front of the wall, clearing from the middle outwards
              vec3 q = d*3.2 + vec3(0., 0., uTime*.05); vec3 w = vec3(fbm3(q), fbm3(q + 17.), fbm3(q + 31.));
              float fog = fbm5(d*4.6 + w*2.4 + uTime*.03)*.5 + .5;
              float clear = smoothstep(.0, .9, uMapped*1.35 - (fog - .5)*.8);
              vec3 dd = normalize(d + w*.10*(1. - clear));
              float broad = sky(dd, 5.), fine = sky(dd, mix(2.6, .4, clear));
              float v = mix(.52 + (broad - .5)*.45 + (fine - .5)*.35 + (fog - .5)*.72, .47 + (fine - .5)*1.15 + (broad - .5)*.3, clear);
              // the warm front arrives out of the dark
              v += .13*exp(-dot(vUv*2. - 1., vUv*2. - 1.)*3.2)*clear;         // calmer behind the words
              float edge = length(vUv*2. - 1.)*.62 + (fog - .5)*.8;
              float front = smoothstep(edge - .05, edge + .55, uOpen*1.9);
              float rim = front*(1. - smoothstep(edge + .1, edge + 1.0, uOpen*1.9));
              vec3 col = heat(clamp(v + rim*.34, 0., 1.))*(.92 + .3*(1. - clear));
              col = mix(col, vec3(2.4,1.6,.8), uLeave);
              gl_FragColor = vec4(col*front*front, 1.);
            }`,
        }),
      ),
    );
  }

  async load() {
    [this.uniforms.uMap.value, this.uniforms.uNoise.value] = await Promise.all([texture('cmb.webp', { repeat: true }), noise()]);
  }

  update(f: Frame) {
    this.uniforms.uTime.value = f.time;
    this.uniforms.uOpen.value = ease(-0.06, 0.13, f.t);
    this.uniforms.uMapped.value = ease(0.44, 0.62, f.t);
    this.uniforms.uLeave.value = ease(0.92, 1.05, f.t) * 0.6;
    const c = f.camera;
    c.position.set(0, 0, 0);
    c.up.set(0, 1, 0);
    c.rotation.set(-f.drag.y + f.pointer.y * 0.06, 0.6 + f.t * 0.7 + f.drag.x - f.pointer.x * 0.1 + f.time * 0.004, 0, 'YXZ');
    c.fov = f.aspect < 1 ? 72 : 46;
    c.aspect = f.aspect;
    c.near = 0.1;
    c.far = 10;
    c.updateProjectionMatrix();
    f.grade.exposure = 0.66;
    f.grade.bloom = 0.35;
    f.grade.vignette = 0.3;
  }
}
