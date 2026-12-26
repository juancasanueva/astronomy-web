import {
  AdditiveBlending, BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, PlaneGeometry, Quaternion,
  Scene, ShaderMaterial, ShapeGeometry, ShapePath, Vector3, type Object3D, type Texture,
} from 'three';
import title from '../data/title.json';
import { model, noise, texture } from '../core/assets';
import { direction, orient, Sky } from '../core/sky';
import { ease, fly, type Frame, type Key, mix, nudge, type Stage } from '../core/stage';
import { NOISE } from '../shaders/glsl';

type Op = [string, ...number[]];
/** The telescope leans 38 degrees out of the slit, and the lasers run parallel to it. */
const BEAM = new Vector3(0, Math.cos((38 * Math.PI) / 180), Math.sin((38 * Math.PI) / 180));

const NIGHT: Key[] = [
  [0, [-13.5, 1.0, 39], [1.5, 12.4, 0], 47],
  [0.2, [-12, 2.4, 33], [0.8, 11.8, 0], 46],
  [0.42, [-6.4, 12.5, 24], [0.2, 9.8, 0], 44],
  [0.62, [-1.2, 15.4, 15.2], [0, 9.6, 0.5], 46],
  [0.78, [-0.2, 16.5, 11.5], [0, 13.5, 0], 52],
  [0.9, [0, 21, 9.5], [0, 40, -3], 62],
  [1, [0, 60, 8], [0, 130, -9], 74],
];
const DAWN: Key[] = [
  [0, [-2, 30, 46], [-6, 18, 0], 50],
  [0.35, [-9, 6.0, 41], [-9.5, 11.5, 0], 45],
  [1, [-11, 2.2, 43], [-10.5, 13.6, 0], 45],
];

function word(name: 'OLD' | 'LIGHT'): BufferGeometry {
  const path = new ShapePath();
  for (const [op, ...v] of title[name].ops as Op[]) {
    if (op === 'm') path.moveTo(v[0]!, v[1]!);
    else if (op === 'l') path.lineTo(v[0]!, v[1]!);
    else if (op === 'q') path.quadraticCurveTo(v[0]!, v[1]!, v[2]!, v[3]!);
  }
  return new ShapeGeometry(path.toShapes(), 14);
}

export class Observatory implements Stage {
  readonly scene = new Scene();
  private readonly sky: Sky;
  private readonly base = new Quaternion();
  private readonly spin = new Quaternion();
  private readonly pole = new Vector3(0, 0.45, -0.9).normalize();
  private readonly title = new Group();
  private readonly words: Mesh[] = [];
  private readonly uniforms = {
    uTime: { value: 0 },
    uLaser: { value: 0 },
    uDawn: { value: 0 },
    uReveal: { value: 0 },
    uNoise: { value: null as unknown },
    uSun: { value: new Vector3(0.86, 0.05, -0.5).normalize() },
  };
  private born = -1;

  constructor(private readonly dawn = false) {
    this.uniforms.uDawn.value = dawn ? 1 : 0;
    this.sky = new Sky({ milky: dawn ? 0.03 : 0.8, stars: dawn ? 0.22 : 0.9, twinkle: 0.45, dust: dawn ? 0.1 : 1, over: dawn });
    this.sky.uniforms.uHorizon.value = dawn ? 0 : 1;
    // The galactic centre rises to the right of the dome, the band leaning back over it.
    orient(direction(266.4, -29), new Vector3(0.84, 0.25, -1), 2.45, this.base);
  }

  async load() {
    const mood = this.dawn ? 'dawn' : 'night';
    const [gltf, volume, ...maps] = await Promise.all([
      model('observatory.glb'),
      noise(),
      texture(`station-${mood}.webp`, { aniso: 8 }),
      texture(`rocks-${mood}.webp`),
      texture(`terrain-${mood}.webp`, { aniso: 8 }),
      this.sky.load(),
    ]);
    this.uniforms.uNoise.value = volume;
    if (this.dawn) this.scene.add(this.dawnSky());
    this.scene.add(this.sky);
    this.scene.add(this.clouds());
    ['station', 'rocks', 'terrain'].forEach((name, i) => {
      const src = gltf.scene.getObjectByName(name) as Mesh;
      const mesh = new Mesh(src.geometry, this.baked(maps[i] as Texture));
      src.updateWorldMatrix(true, false);
      mesh.applyMatrix4(src.matrixWorld);
      this.scene.add(mesh);
    });
    if (!this.dawn) this.scene.add(this.lasers(), this.makeTitle());
  }

  private baked(map: Texture) {
    // glTF puts the texture origin at the top
    map.flipY = false;
    map.needsUpdate = true;
    return new ShaderMaterial({
      side: DoubleSide,
      uniforms: { ...this.uniforms, uMap: { value: map } },
      vertexShader: /* glsl */ `
        varying vec2 vUv; varying vec3 vP; varying float vD;
        void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vec4 v = viewMatrix * w; vD = -v.z; gl_Position = projectionMatrix * v; }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; uniform float uLaser, uDawn;
        varying vec2 vUv; varying vec3 vP; varying float vD;
        void main(){
          vec3 c = texture2D(uMap, vUv).rgb; c = c*c*4.;
          c *= mix(.62, 1.2, uDawn);
          c += c * smoothstep(1.6, 4., max(c.r, max(c.g, c.b))) * 1.5;
          // sodium light spilling from the lasers onto whatever faces them
          vec3 n = normalize(cross(dFdx(vP), dFdy(vP)));
          vec3 l = vec3(0., 17., 5.) - vP; float d2 = dot(l, l);
          c += vec3(1.,.50,.10) * uLaser * (1. - uDawn) * max(dot(n, normalize(l)), 0.) * 1.6 / (d2 + 14.);
          vec3 haze = mix(vec3(.006,.012,.018), vec3(.42,.30,.30), uDawn);
          c = mix(c, haze, smoothstep(45., 150., vD) * .85);
          gl_FragColor = vec4(c, 1.);
        }`,
    });
  }

  /** A sea of cloud far below the summit, with other peaks standing out of it. */
  private clouds(): Object3D {
    const g = new Group();
    const sea = new Mesh(
      new PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2),
      new ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: /* glsl */ `
          uniform float uTime, uDawn; uniform vec3 uSun; varying vec3 vP;
          ${NOISE}
          float h(vec2 p){ return fbm5(vec3(p*.011, uTime*.012)) + .55*n3(vec3(p*.0026, 4.)); }
          void main(){
            vec2 p = vP.xz + vec2(uTime*1.4, 0.); float d = length(vP.xz);
            float a = h(p), b = h(p + vec2(14., -5.));
            float lit = clamp(.42 + (a - b)*1.5, 0., 1.);
            vec3 night = mix(vec3(.0025,.005,.010), vec3(.075,.112,.165), lit*smoothstep(-.8,.6,a));
            vec3 day = mix(vec3(.16,.15,.24), vec3(1.05,.62,.42), lit*smoothstep(-.6,.6,a));
            vec3 far = mix(vec3(.020,.028,.029), vec3(.95,.56,.40), uDawn);
            vec3 c = mix(mix(night, day, uDawn), far, smoothstep(200., 1900., d));
            gl_FragColor = vec4(c, 1.);
          }`,
      }),
    );
    sea.position.y = -58;
    g.add(sea);
    for (let layer = 0; layer < 3; layer++) {
      const r = 420 + layer * 420;
      const pos: number[] = [];
      const idx: number[] = [];
      const n = 1400;
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        let h = 0;
        for (let o = 0; o < 8; o++) h += (1 - Math.abs(Math.sin(a * (2.5 + layer) * 2.13 ** o + layer * 9 + o * o * 1.7))) * 0.52 ** o;
        const y = -58 + Math.max(-10, (h - 1.3) * (46 + layer * 26));
        pos.push(Math.sin(a) * r, -90, -Math.cos(a) * r, Math.sin(a) * r, y, -Math.cos(a) * r);
        if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
      }
      const geo = new BufferGeometry();
      geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      const tone = this.dawn ? new Color().setRGB(0.2 + layer * 0.16, 0.14 + layer * 0.1, 0.2 + layer * 0.07) : new Color().setRGB(0.004 + layer * 0.003, 0.007 + layer * 0.0045, 0.011 + layer * 0.006);
      g.add(
        new Mesh(
          geo,
          new ShaderMaterial({
            side: DoubleSide,
            uniforms: { uTone: { value: tone }, uMist: { value: this.dawn ? new Color(0.8, 0.5, 0.42) : new Color(0.02, 0.032, 0.046) } },
            vertexShader: 'varying float vY; void main(){ vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
            fragmentShader: 'uniform vec3 uTone, uMist; varying float vY; void main(){ gl_FragColor = vec4(mix(uMist, uTone, smoothstep(-60., -22., vY)), 1.); }',
          }),
        ),
      );
    }
    return g;
  }

  private lasers(): Object3D {
    const g = new Group();
    const length = 900;
    const geo = new CylinderGeometry(1, 1, length, 10, 1, true).translate(0, length / 2, 0);
    const mat = new ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV; varying float vL;
        void main(){
          vL = position.y;
          vec4 c = viewMatrix * modelMatrix * vec4(0., position.y, 0., 1.);
          float r = max(.035, -c.z * .0011);         // never thinner than a pixel or so
          vec4 p = modelMatrix * vec4(position.x*r, position.y, position.z*r, 1.);
          vN = mat3(viewMatrix) * mat3(modelMatrix) * vec3(position.x, 0., position.z);
          vec4 v = viewMatrix * p; vV = -v.xyz; gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uLaser, uTime; varying vec3 vN; varying vec3 vV; varying float vL;
        void main(){
          float f = abs(dot(normalize(vN), normalize(vV)));
          float tip = smoothstep(uLaser*1000., uLaser*1000. - 60., vL);
          float shimmer = .85 + .15*sin(vL*.6 - uTime*40.);
          gl_FragColor = vec4(vec3(1.,.36,.028) * f*f * 2.6 * tip * shimmer * step(.001, uLaser) * exp(-vL*.0016), 1.);
        }`,
    });
    for (const [x, y] of [[-2.35, -1.2], [2.35, -1.2], [-2.35, 0.9], [2.35, 0.9]] as const) {
      const beam = new Mesh(geo, mat);
      beam.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), BEAM);
      const lift = new Vector3(0, 0, 1).applyQuaternion(beam.quaternion).multiplyScalar(y);
      beam.position.set(x * 0.5, 7, 0.3).add(lift).addScaledVector(BEAM, 3.2);
      beam.frustumCulled = false;
      g.add(beam);
    }
    return g;
  }

  private makeTitle(): Object3D {
    const mat = new ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: /* glsl */ `
        uniform float uReveal; varying vec2 vP; // vP.y runs from the baseline to the cap height
        void main(){
          float a = smoothstep(0., .35, uReveal*1.7 - vP.x*.14);
          vec3 c = mix(vec3(1.,.90,.76), vec3(.80,.88,1.), smoothstep(0., .68, vP.y));
          gl_FragColor = vec4(c * .95, a);
        }`,
    });
    for (const w of ['OLD', 'LIGHT'] as const) {
      const m = new Mesh(word(w), mat);
      this.words.push(m);
      this.title.add(m);
    }
    this.title.renderOrder = -5;
    return this.title;
  }

  private dawnSky(): Object3D {
    const m = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        uniforms: this.uniforms,
        depthTest: false,
        depthWrite: false,
        vertexShader: /* glsl */ `
          varying vec3 vD;
          void main(){ gl_Position = vec4(position.xy, 0., 1.); vec4 v = inverse(projectionMatrix) * vec4(position.xy, 1., 1.); vD = transpose(mat3(viewMatrix)) * (v.xyz / v.w); }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uSun; varying vec3 vD;
          void main(){
            vec3 d = normalize(vD); float y = max(d.y, 0.), s = max(dot(d, uSun), 0.);
            vec3 c = mix(vec3(.95,.52,.34), vec3(.40,.30,.42), smoothstep(0., .16, y));
            c = mix(c, vec3(.075,.13,.30), smoothstep(.10, .48, y));
            c = mix(c, vec3(.018,.04,.13), smoothstep(.4, 1., y));
            c += vec3(1.3,.62,.26) * pow(s, 9.) * exp(-y*5.) * 1.2;
            gl_FragColor = vec4(c, 1.);
          }`,
      }),
    );
    m.frustumCulled = false;
    m.renderOrder = -30;
    return m;
  }

  /** Lays the title out behind the dome: one line on wide screens, two on tall ones. */
  private placeTitle(f: Frame) {
    const pose = fly(f.camera, NIGHT, 0, f.aspect);
    const forward = pose.clone().sub(f.camera.position).normalize();
    const depth = 74;
    const h = 2 * depth * Math.tan((f.camera.fov * Math.PI) / 360);
    const w = h * f.aspect;
    const [old, light] = this.words as [Mesh, Mesh];
    const [a, b] = [title.OLD.width, title.LIGHT.width];
    this.title.position.copy(f.camera.position).addScaledVector(forward, depth);
    this.title.quaternion.copy(f.camera.quaternion);
    if (f.aspect > 1.05) {
      const gap = 0.42;
      const s = (w * 0.9) / (a + gap + b);
      this.title.scale.setScalar(s);
      const y = (h * 0.075) / s;
      old.position.set(-(a + gap + b) / 2, y, 0);
      light.position.set(-(a + gap + b) / 2 + a + gap, y, 0);
    } else {
      const s = (w * 0.88) / b;
      this.title.scale.setScalar(s);
      old.position.set(-b / 2, (h * 0.15) / s + 0.86, 0);
      light.position.set(-b / 2, (h * 0.15) / s, 0);
    }
  }

  update(f: Frame) {
    if (this.born < 0) this.born = f.time;
    const age = f.time - this.born;
    this.uniforms.uTime.value = f.time;
    if (!this.dawn) {
      this.placeTitle(f);
      this.uniforms.uReveal.value = ease(0.3, 2.6, age);
      this.uniforms.uLaser.value = Math.min(1, Math.max(0, (age - 2.4) / 0.7) ** 2);
    }
    fly(f.camera, this.dawn ? DAWN : NIGHT, f.t, f.aspect);
    const sway = 1 - ease(0.7, 0.9, f.t);
    f.camera.position.x += f.pointer.x * 0.9 * sway;
    f.camera.position.y += f.pointer.y * 0.35 * sway;
    nudge(f.camera, this.dawn ? -0.3 : 0, this.dawn ? -0.05 : 0.14 * sway);
    f.camera.near = 0.3;
    f.camera.far = 5000;
    f.camera.updateProjectionMatrix();
    this.spin.setFromAxisAngle(this.pole, f.time * 0.0035);
    this.sky.orientation.copy(this.base).premultiply(this.spin);
    this.sky.update(f.time, 1);
    f.grade.exposure = this.dawn ? 0.66 : mix(1.0, 1.25, ease(0.6, 1, f.t));
    f.grade.bloom = this.dawn ? 0.6 : 0.6;
    f.grade.vignette = this.dawn ? 0.25 : 0.38;
  }
}
