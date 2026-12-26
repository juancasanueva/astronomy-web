import {
  Color, CylinderGeometry, CircleGeometry, DirectionalLight, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PCFShadowMap, PMREMGenerator, Scene, ShaderMaterial,
  SphereGeometry, Vector3, type Texture, type WebGLRenderer,
} from 'three';
import { model, noise, texture } from '../core/assets';
import { direction, orient, Sky } from '../core/sky';
import { ease, fly, type Frame, type Key, nudge, type Stage } from '../core/stage';
import { NOISE } from '../shaders/glsl';

/** The record sits on one face of the ten-sided bus. */
const RECORD = new Vector3(-0.517, -0.54, -0.712);
const FACING = new Vector3(-0.588, 0, -0.809).normalize();

const PATH: Key[] = [
  [0, [-18, 10, -27], [4, 0, 1], 34],
  [0.2, [-2.6, 4.1, -9.8], [3.5, 0.0, 1.2], 38],
  [0.44, [-5.0, 2.9, -7.8], [2.7, -0.2, 0.9], 38],
  [0.55, [-2.3, 0.35, -3.0], [-0.05, -0.5, -0.5], 36],
  [0.62, [-1.32, -0.22, -1.82], [-0.36, -0.54, -0.83], 34],
  [0.88, [-0.95, -0.49, -1.31], [-0.385, -0.535, -0.81], 30],
  [1, [-1.9, -0.2, -2.6], [1.4, -0.6, -1.4], 60],
];

export class Voyager implements Stage {
  readonly scene = new Scene();
  private readonly sun = new Vector3(0.16, 0.74, -0.66).normalize();
  private readonly sky = new Sky({ milky: 0.42, stars: 0.8, dust: 0.5 });
  private readonly light = new DirectionalLight(new Color(1, 0.95, 0.87), 2.3);
  private readonly craft = new Group();
  private readonly record: Mesh;
  private lit = false;
  private readonly uniforms = {
    uNoise: { value: null as unknown }, uCut: { value: null as Texture | null }, uSun: { value: this.sun }, uTime: { value: 0 },
  };

  constructor() {
    orient(direction(266, -29), new Vector3(0.72, 0.02, 0.8), 1.2, this.sky.orientation);
    this.light.position.copy(this.sun).multiplyScalar(20);
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(2048, 2048);
    Object.assign(this.light.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 5, far: 40 });
    this.light.shadow.bias = -0.0006;
    this.light.shadow.normalBias = 0.01;
    this.record = new Mesh(new CircleGeometry(0.152, 128), this.gold());
    this.record.position.copy(RECORD).addScaledVector(FACING, 0.028);
    this.record.lookAt(this.record.position.clone().add(FACING));
    const rim = new Mesh(new CylinderGeometry(0.153, 0.153, 0.02, 96, 1, true), new MeshStandardMaterial({ color: 0xd9a441, metalness: 1, roughness: 0.3 }));
    rim.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), FACING);
    rim.position.copy(RECORD).addScaledVector(FACING, 0.018);
    this.craft.add(this.record, rim);
    this.scene.add(this.sky, this.craft, this.light);
  }

  /** Gold with the cover's engraving cut into it, lit by hand so the lines catch a moving glint. */
  private gold() {
    return new ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: 'varying vec2 vUv; varying vec3 vP; varying vec3 vN; varying vec3 vT; varying vec3 vB; void main(){ vUv = uv; vec4 w = modelMatrix*vec4(position,1.); vP = w.xyz; mat3 m = mat3(modelMatrix); vN = m*vec3(0.,0.,1.); vT = m*vec3(1.,0.,0.); vB = m*vec3(0.,1.,0.); gl_Position = projectionMatrix*viewMatrix*w; }',
      fragmentShader: /* glsl */ `
        uniform sampler2D uCut; uniform vec3 uSun; uniform float uTime; varying vec2 vUv; varying vec3 vP; varying vec3 vN; varying vec3 vT; varying vec3 vB;
        ${NOISE}
        float h(vec2 p){ return texture2D(uCut, p).r; }
        vec3 room(vec3 d){                                       // what the gold reflects: a dark sky, the Milky Way, the craft
          float band = exp(-pow(dot(d, normalize(vec3(.3,.8,.5)))*3.2, 2.));
          return vec3(.020,.026,.040) + vec3(.34,.30,.28)*band*(.7 + .5*fbm3(d*6.)) + vec3(.55,.50,.42)*smoothstep(.35,.95,d.y)*.9;
        }
        void main(){
          vec2 e = vec2(1.4/2048., 0.); vec2 c = vUv - .5; float r = length(c);
          vec2 g = vec2(h(vUv+e.xy) - h(vUv-e.xy), h(vUv+e.yx) - h(vUv-e.yx));
          vec3 v = normalize(cameraPosition - vP);
          float grain = n3(vec3(r*900., atan(c.y,c.x)*3., 1.))*.5 + n3(vec3(vUv*300., 2.))*.5;
          vec2 t = c/max(r,1e-4);
          vec3 n = normalize(vN + (vT*g.x + vB*g.y)*.85 + (vT*t.x + vB*t.y)*grain*.030 + (vT*n3(vec3(vUv*9.,5.)) + vB*n3(vec3(vUv*9.,8.)))*.035);
          vec3 l = reflect(-v, n), half_ = normalize(uSun + v);
          float nh = max(dot(n, half_), 0.);
          // brushed in circles, so highlights stretch into spokes
          vec3 tan_ = normalize(vT*-t.y + vB*t.x); float th = dot(tan_, half_);
          float spoke = pow(max(1. - th*th, 0.), 60.) * max(dot(vN, uSun), 0.);
          float cut = h(vUv);
          vec3 F = vec3(1.,.70,.27);
          vec3 col = F*room(l)*1.5 + F*vec3(1.,.95,.87)*(pow(nh, 180.)*9. + pow(nh, 22.)*1.0 + spoke*.55 + max(dot(n,uSun),0.)*.24);
          col *= 1. - cut*.42;
          gl_FragColor = vec4(col, 1.);
        }`,
    });
  }

  async load() {
    const [gltf, volume, cut] = await Promise.all([model('voyager.glb'), noise(), texture('record.webp', { aniso: 16 }), this.sky.load()]);
    this.uniforms.uNoise.value = volume;
    this.uniforms.uCut.value = cut;
    gltf.scene.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      m.castShadow = m.receiveShadow = true;
      const mat = m.material as MeshStandardMaterial;
      mat.envMapIntensity = 1;
      if (mat.name === 'v_black' || mat.name === 'v_gold') this.crinkle(mat, mat.name === 'v_black' ? 0.55 : 0.8);
    });
    this.craft.add(gltf.scene);
  }

  /** Thermal blankets are foil: give them creases. */
  private crinkle(mat: MeshStandardMaterial, amount: number) {
    mat.onBeforeCompile = (s) => {
      s.uniforms.uNoise = this.uniforms.uNoise;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vRest;\n${NOISE}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          { vec3 q = vRest*26.; vec3 a = vec3(n3(q), n3(q+13.), n3(q+29.)); vec3 b = vec3(n3(q*2.7+3.), n3(q*2.7+19.), n3(q*2.7+37.));
            normal = normalize(normal + (sign(a)*pow(abs(a), vec3(.6)) + .6*b) * ${amount.toFixed(2)}); }`);
    };
    mat.customProgramCacheKey = () => `crinkle${amount}`;
  }

  prepass(r: WebGLRenderer) {
    if (this.lit) return;
    this.lit = true;
    r.shadowMap.enabled = true;
    r.shadowMap.type = PCFShadowMap;
    // A black room with a few soft panels standing in for the Milky Way.
    const room = new Scene();
    const panel = (x: number, y: number, z: number, size: number, c: Color) => {
      const m = new Mesh(new SphereGeometry(size, 16, 12), new MeshBasicMaterial({ color: c }));
      m.position.set(x, y, z);
      room.add(m);
    };
    panel(-6, 3, -7, 3.2, new Color(0.7, 0.8, 1.05).multiplyScalar(0.9));
    panel(8, 5, 1, 2.6, new Color(1.2, 0.95, 0.75).multiplyScalar(1.3));
    panel(1, -8, 4, 2.8, new Color(0.35, 0.45, 0.8).multiplyScalar(0.7));
    panel(-8, -2, 5, 1.8, new Color(1, 0.7, 0.5).multiplyScalar(0.8));
    room.background = new Color(0.006, 0.008, 0.013);
    const pmrem = new PMREMGenerator(r);
    this.scene.environment = pmrem.fromScene(room, 0.06, 0.1, 40).texture;
    pmrem.dispose();
  }

  update(f: Frame) {
    this.uniforms.uTime.value = f.time;
    fly(f.camera, PATH, f.t, f.aspect);
    const close = ease(0.45, 0.62, f.t);
    f.camera.position.x += f.pointer.x * (0.5 - close * 0.42);
    f.camera.position.y += f.pointer.y * (0.35 - close * 0.29);
    nudge(f.camera, -0.75 * (1 - close) - 0.12 * close, 0.22 + 0.12 * close);
    f.camera.rotateZ(-0.2 * (1 - close) + Math.sin(f.time * 0.1) * 0.012);
    f.camera.near = 0.02;
    f.camera.far = 500;
    f.camera.updateProjectionMatrix();
    this.craft.rotation.y = (1 - close) * (Math.sin(f.time * 0.07) * 0.05 + f.drag.x);
    this.sky.update(f.time, 1);
    f.grade.exposure = 1;
    f.grade.bloom = 0.5;
  }
}
