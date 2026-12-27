import {
  AmbientLight, BufferAttribute, BufferGeometry, Color, CustomBlending, DataArrayTexture, DataUtils, DirectionalLight, DynamicDrawUsage, Group, HalfFloatType, type IUniform, IcosahedronGeometry,
  InstancedMesh, LinearFilter, Matrix3, Matrix4, Mesh, MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor, PCFShadowMap, Quaternion, RepeatWrapping, RGBAFormat, ShaderChunk, ShaderMaterial, SphereGeometry,
  Vector3, Vector4, type WebGLRenderer,
} from 'three';
import { model, noise } from '../core/assets';
import { NOISE } from '../shaders/glsl';
import { SLOT } from './glsl';
import { SOILS, type RockName, type Soil } from './soils';
import type { GroundMesh } from './terrain';
import type { TerrainOrder } from './terrain-worker';
import { WORLDS, type WorldId } from './worlds';

/** Share of the depth buffer the ground takes: everything in the sky lies behind it. */
export const GROUND_DEPTH = 0.9;
export const EYE = 1.7;
const KM = 0.001;

/** Air seen from below, shared by the sky and by hills fading into it. `d` points away from the visitor, y up. */
const WEATHER = /* glsl */ `
uniform vec3 uZenith, uHorizon, uGlow, uSunDir; uniform vec4 uAirs; // tightness, cover, fall, sight
vec4 weather(vec3 d){
  float day = smoothstep(-.16, .12, uSunDir.y), low = exp(-max(d.y, 0.)*uAirs.z), s = max(dot(d, uSunDir), 0.);
  vec3 c = mix(uZenith, uHorizon, low) + uGlow*(pow(s, uAirs.x)*.36 + pow(s, uAirs.x*14.)*.8);
  // after dark the dust only dims the stars, while closed cloud hides them for good
  float cover = mix(uAirs.y, 1., low*step(.5, uAirs.y));
  return vec4(c*day, uAirs.y > .99 ? cover : cover*mix(.25 + .7*low, 1., day));
}`;

interface Light {
  /** Towards the Sun, in the page's axes, and the share of its disc in view. */
  sun: Vector3;
  open: number;
  /** 1 while a planet hides the Sun: only light bent through its air is left. */
  gloom: number;
  /** Towards the planet in the sky, and its light. */
  shine: Vector3;
  shineColour: Color;
}

/** The ground under the visitor's feet, its rocks and its air. Drawn in metres, scaled down to the page's kilometres. */
export class Ground {
  readonly group = new Group();
  readonly lights = new Group();
  readonly uniforms: Record<string, IUniform> = {
    uSlot: { value: new Vector4(0.0002, 40, 0, GROUND_DEPTH) }, uNoise: { value: null }, uShadeMap: { value: null }, uShadeSpan: { value: 1 }, uSunDir: { value: new Vector3(0, 1, 0) }, uTurn: { value: new Matrix3() },
    uTone: { value: new Vector3() }, uTone2: { value: new Vector3() }, uGrit: { value: 1 }, uIce: { value: 0 }, uFoggy: { value: 0 }, uFeet: { value: 0 },
    uZenith: { value: new Vector3() }, uHorizon: { value: new Vector3() }, uGlow: { value: new Vector3() }, uAirs: { value: new Vector4(1, 0, 1, 1) },
    uPlume: { value: new Vector4() }, uTime: { value: 0 }, uStrength: { value: 1 },
  };
  private readonly sun = new DirectionalLight(0xffffff, 3);
  private readonly shine = new DirectionalLight(0xffffff, 0);
  private readonly sky = new AmbientLight(0xffffff, 0);
  private readonly material: MeshStandardMaterial;
  private readonly rockMaterial: MeshStandardMaterial;
  private readonly dome: Mesh;
  private worker?: Worker;
  private built?: WorldId;
  private soil: Soil = SOILS.moon!;
  private skyline: Float32Array = new Float32Array(1);
  private orders = 0;
  private readonly frame = new Quaternion();

  constructor() {
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const reach = 0.055;
    Object.assign(this.sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.01, far: 0.3 });
    this.sun.shadow.normalBias = 0.00004;
    this.sun.shadow.bias = -0.0004;
    this.lights.add(this.sun, this.sun.target, this.shine, this.shine.target, this.sky);
    this.material = this.patched(false);
    this.rockMaterial = this.patched(true);
    this.dome = new Mesh(new SphereGeometry(1, 48, 32), this.air());
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 1500;
    this.group.add(this.dome);
    this.group.scale.setScalar(KM);
    this.group.visible = this.lights.visible = false;
  }

  /** Dust and stone: grain at every distance, shadows of far hills from the horizon map and of near rocks from the shadow map. */
  private patched(rock: boolean) {
    const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, vertexColors: rock });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\n${SLOT}\nvarying vec3 vSpot, vRock; varying float vHug; ${rock ? '' : 'attribute float hug;'}`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          gl_Position = slotted(mvPosition); vRock = position;
          #ifdef USE_INSTANCING
            vRock += instanceMatrix[3].xyz*.37; vSpot = (instanceMatrix*vec4(position, 1.)).xyz;
            vHug = 1. - smoothstep(-.75, .35, (vSpot.y - instanceMatrix[3].y)/length(instanceMatrix[1].xyz));
          #else
            vSpot = position;
            vHug = ${rock ? '0.' : 'hug'};
          #endif`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vSpot, vRock; varying float vHug; ${NOISE} ${WEATHER}
          uniform highp sampler2DArray uShadeMap; uniform mat3 uTurn; uniform vec3 uTone, uTone2; uniform float uShadeSpan, uGrit, uIce, uFoggy, uFeet;
          float hillShade(vec3 p){
            float r = max(length(p.xz), .5); vec2 uv = vec2(atan(p.z, p.x)*.15915494, log(r*2.)/uShadeSpan);
            float w = fract(atan(uSunDir.z, uSunDir.x)*.15915494 + 1.)*8., k = floor(w);
            vec4 a = texture(uShadeMap, vec3(uv, 0.)), b = texture(uShadeMap, vec3(uv, 1.));
            float h[8] = float[8](a.x, a.y, a.z, a.w, b.x, b.y, b.z, b.w);
            float top = mix(h[int(k) % 8], h[int(k + 1.) % 8], w - k);
            return smoothstep(-.012, .016, asin(clamp(uSunDir.y, -1., 1.)) - top);
          }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float far = length(vSpot.xz), px = max(length(fwidth(vSpot)), 1e-4);
          #define FINE(size) smoothstep(size, size*.22, px)
          ${rock
            ? `vec3 q = vRock*7.; float patches = n3(q*.35)*.5 + n3(q)*.32 + n3(q*3.1)*.18;
               diffuseColor.rgb = mix(uTone, uTone2, .72 + .28*patches)*(.42 + .95*vColor.r)*(1. + .22*n3(q*7.)*FINE(.02));`
            : `float patches = n3(vec3(vSpot.xz*.004, 2.)) *.45 + n3(vec3(vSpot.xz*.037, 5.))*.35 + n3(vec3(vSpot.xz*.31, 8.))*.2*FINE(3.);
               float grain = n3(vSpot*vec3(9., 3., 9.))*.5*FINE(.11) + n3(vSpot*vec3(43., 9., 43.))*.5*FINE(.024);
               diffuseColor.rgb = mix(uTone, uTone2, clamp(.22 + .5*patches, 0., 1.))*(1. + .30*grain*uGrit + .16*patches);`}
        `)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          { vec3 g = vec3(0.); ${rock
            ? 'vec3 p = vRock*9. + 3.; g = vec3(n3(p), n3(p + 11.), n3(p + 23.))*.20*FINE(.12) + vec3(n3(p*3.3), n3(p*3.3 + 11.), n3(p*3.3 + 23.))*.20*FINE(.04);'
            : `vec3 p = vSpot; g += vec3(n3(p*1.9), 0., n3(p*1.9 + 17.))*.20*FINE(.5);
               g += vec3(n3(p*.021), 0., n3(p*.021 + 17.))*.55*FINE(48.)*smoothstep(900., 3000., far); g += vec3(n3(p*.083), 0., n3(p*.083 + 17.))*.42*FINE(12.)*smoothstep(500., 2000., far);
               g += vec3(n3(p*7.3), 0., n3(p*7.3 + 17.))*.26*FINE(.13); g += vec3(n3(p*31.), 0., n3(p*31. + 17.))*.30*FINE(.032);`}
            normal = normalize(normal + uTurn*g*uGrit); }`)
        .replace('#include <lights_fragment_begin>', ShaderChunk.lights_fragment_begin.replace(
          'getDirectionalLightInfo( directionalLight, directLight );',
          'getDirectionalLightInfo( directionalLight, directLight );\n\t\tif ( UNROLLED_LOOP_INDEX == 0 ) directLight.color *= hillShade( vSpot );',
        ))
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          { float open = .5 + .5*dot(normal, uTurn*vec3(0., 1., 0.)); reflectedLight.indirectDiffuse *= (.30 + .70*open)*(1. - .72*vHug); reflectedLight.directDiffuse *= 1. - .30*vHug;
            { vec3 k = reflectedLight.directSpecular*uIce; reflectedLight.directSpecular = k/(1. + 3.5*max(k.r, max(k.g, k.b))); } reflectedLight.indirectSpecular *= uIce; }`)
        .replace('#include <opaque_fragment>', `
          if (uFoggy > 0.) { vec3 away = vSpot - vec3(0., uFeet, 0.); vec4 w = weather(normalize(away)); outgoingLight = mix(outgoingLight, w.rgb, 1. - exp(-length(away)*uFoggy)); }
          #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => `ground${rock ? '-rock' : ''}`;
    return m;
  }

  private air() {
    return new ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, premultipliedAlpha: true, side: 2,
      vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 c = projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position*1e3, 1.); gl_Position = vec4(c.xy, ${(GROUND_DEPTH * 2 - 1).toFixed(3)}*c.w, c.w); }`,
      fragmentShader: /* glsl */ `
        varying vec3 vD; uniform vec4 uPlume; uniform float uTime, uStrength; ${NOISE} ${WEATHER}
        void main(){
          vec3 d = normalize(vD); vec4 w = weather(d); vec3 c = w.rgb*step(1e-5, uHorizon.x); float a = w.a*step(1e-5, uHorizon.x);
          if (uPlume.x > .5) {
            // seen from the ground: how far round and how far up, in radians, from the foot of the plume
            float az = mod(atan(d.z, d.x) - uPlume.y + 9.42478, 6.28318) - 3.14159, el = asin(clamp(d.y, -1., 1.)) + .012;
            vec2 p = vec2(az, el)/uPlume.z; float day = smoothstep(-.35, .05, uSunDir.y), glow = 0.;
            float swirl = n3(vec3(p*5., uTime*.05))*.5 + n3(vec3(p*13., uTime*.09))*.5;
            if (uPlume.x < 1.5) {                                      // Io: a fountain three hundred kilometres high that falls back as an umbrella
              float r = length(vec2(p.x*.86, p.y)), rim = exp(-pow((r - .90 - .05*swirl)/.085, 2.)), inside = smoothstep(1., .55, r)*.30;
              float jet = exp(-pow(p.x/(.035 + .13*max(p.y, 0.)), 2.))*smoothstep(1., .1, p.y);
              glow = (rim*(.30 + .35*pow(max(p.y, 0.), 2.)) + inside*1.25 + jet*.75)*smoothstep(-.02, .06, p.y)*(1. + .45*swirl);
              c += vec3(.62, .72, 1.)*glow*day*.42*uStrength; a = max(a, min(glow*.35, .5));
              c += vec3(1., .22, .03)*exp(-p.x*p.x*26. - max(p.y, 0.)*9.)*(1. - day*.8)*1.3;
            } else if (uPlume.x < 2.5) {                               // Triton: a dark column, bent over by the wind eight kilometres up
              // the column leans more and more until the wind has it all; dust lit from behind glows, dust lit from the front is dark
              float s = max(p.x, 0.), puff = .62*swirl + .38*n3(vec3(p*31., uTime*.12));
              float stem = exp(-pow((p.x - .13*pow(clamp(p.y/.86, 0., 1.), 3.2) + .012*puff)/(.014 + .035*p.y), 2.))*smoothstep(.90, .70, p.y);
              float cloud = exp(-pow((p.y - .83 - .05*s + .05*puff)/(.03 + .09*s), 2.))*smoothstep(.02, .22, p.x)*exp(-s*.62);
              float dust = clamp((stem*.95 + cloud*.8)*(1. + .9*puff), 0., 1.)*smoothstep(-.02, .015, p.y);
              float back = pow(.5 + .5*dot(d, uSunDir), 5.);
              a = dust*.8; c += vec3(.62, .50, .43)*dust*day*(.035 + .55*back)*uStrength;
            } else {                                                   // Enceladus: curtains of spray over the southern horizon
              for (int i = 0; i < 9; i++) { float k = float(i), x = p.x - (k - 4.)*.33 - .12*sin(k*7.1), w = .02 + (.10 + .05*sin(k*3.3))*max(p.y, 0.);
                glow += (.6 + .4*sin(k*4.7))*.03/w*exp(-pow((x - .12*sin(k*2.3)*p.y)/w, 2.)); }
              c += vec3(.72, .84, 1.)*glow*exp(-max(p.y, 0.)*2.3)*smoothstep(-.02, .03, p.y)*(1. + .4*swirl)*day*.32*uStrength;
            }
          }
          if (a + dot(c, vec3(1.)) < .0004) discard;
          gl_FragColor = vec4(c, a);
        }`,
    });
  }

  /** Every order gets a worker of its own, so that no answer can be taken for another one. A newer order stops an older one, which then never answers. */
  private shape(order: TerrainOrder) {
    this.worker?.terminate();
    const worker = (this.worker = new Worker(new URL('./terrain-worker.ts', import.meta.url), { type: 'module' }));
    return new Promise<GroundMesh & { heights: Float32Array }>((resolve, reject) => {
      worker.addEventListener('message', (e) => {
        worker.terminate();
        resolve(e.data);
      });
      worker.addEventListener('error', (e) => reject(new Error(e.message)));
      worker.postMessage(order, [order.rocks.buffer]);
    });
  }

  /** Shapes the ground of a world. `tone` is the colour of its map at this spot, in linear light. */
  async build(id: WorldId, seed: number, yaw: number, fov: number, tone: Vector3): Promise<void> {
    const soil = SOILS[id]!;
    const ticket = ++this.orders;
    const lots = scatter(soil, seed, yaw, fov, WORLDS[id].radius * 1000);
    const stones = new Float32Array(lots.flatMap((l) => [l.x, l.z, l.size]));
    const small = innerWidth * innerHeight < 500_000;
    const order: TerrainOrder = { relief: soil.relief, radius: WORLDS[id].radius * 1000, seed, rings: small ? 270 : 360, around: small ? 720 : 1100, yaw, spread: (fov / 115) * 0.9, rocks: stones };
    // ground without boulders is better than no ground
    const [mesh, rocks, volume] = await Promise.all([this.shape(order), model('rocks.glb').catch((e) => console.error(e)), noise()]);
    if (ticket !== this.orders) return;
    this.clear();
    this.soil = soil;
    this.uniforms.uNoise!.value = volume;

    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(mesh.position, 3));
    g.setAttribute('normal', new BufferAttribute(mesh.normal, 3));
    g.setAttribute('hug', new BufferAttribute(mesh.hug, 1));
    g.setIndex(new BufferAttribute(mesh.index, 1));
    const land = new Mesh(g, this.material);
    land.receiveShadow = true;
    land.frustumCulled = false;
    land.name = 'land';
    this.group.add(land);

    const [w, h] = mesh.shadeSize;
    const shade = new DataArrayTexture(Uint16Array.from(mesh.shade, (v) => DataUtils.toHalfFloat(v)), w, h, 2);
    Object.assign(shade, { format: RGBAFormat, type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, needsUpdate: true });
    this.uniforms.uShadeMap!.value = shade;
    this.uniforms.uShadeSpan!.value = Math.log(mesh.reach * 2);
    this.skyline = mesh.skyline;

    const shapes = new Map<string, BufferGeometry>();
    rocks?.scene.traverse((o) => (o as Mesh).isMesh && shapes.set(o.name.replace(/\.\d+$/, '').replace(/\d{3}$/, ''), (o as Mesh).geometry));
    this.strew(lots, mesh.heights, shapes);

    const c = soil.tone ? new Vector3(...soil.tone) : tone;
    const u = this.uniforms;
    (u.uTone!.value as Vector3).copy(c);
    (u.uTone2!.value as Vector3).copy(c).multiplyScalar(soil.contrast ?? 1.12);
    u.uIce!.value = soil.rough && soil.rough < 0.8 ? 0.35 : 0;
    u.uGrit!.value = soil.rough && soil.rough < 0.6 ? 0.55 : 1;
    this.material.roughness = soil.rough ?? 1;
    this.rockMaterial.roughness = Math.min(1, (soil.rough ?? 1) + 0.1);
    const air = soil.weather;
    (u.uZenith!.value as Vector3).set(...(air?.zenith ?? [0, 0, 0]));
    (u.uHorizon!.value as Vector3).set(...(air?.horizon ?? [0, 0, 0]));
    (u.uGlow!.value as Vector3).set(...(air?.glow ?? [0, 0, 0]));
    (u.uAirs!.value as Vector4).set(air?.tight ?? 1, air?.cover ?? 0, air?.fall ?? 1, 0);
    u.uFoggy!.value = air ? 1.6 / air.sight : 0;
    const plume = soil.plume ? { io: 1, triton: 2, enceladus: 3 }[soil.plume] : 0;
    // angles in the ground's own axes run from east (x) towards south (z)
    const side = yaw - Math.PI / 2 + { 0: 0, 1: 0.5, 2: 0.3, 3: 0.42 }[plume]! * (fov / 50);
    (u.uPlume!.value as Vector4).set(plume, side, plume === 1 ? 0.42 : plume === 2 ? 0.42 : 0.3, 0);
    this.dome.visible = !!air || plume > 0;
    this.built = id;
  }

  private strew(lots: Lot[], heights: Float32Array, shapes: Map<string, BufferGeometry>) {
    const pebble = new IcosahedronGeometry(1, 1);
    const p = pebble.getAttribute('position');
    const v = new Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      v.multiplyScalar(0.82 + 0.16 * Math.sin(v.x * 5 + v.y * 3) * Math.cos(v.z * 4.3) + 0.1 * Math.sin(v.y * 9)).toArray(p.array, i * 3);
    }
    pebble.computeVertexNormals();
    pebble.setAttribute('color', new BufferAttribute(new Float32Array(p.count * 3).fill(0.6), 3));
    shapes.set('pebble', pebble);
    const m = new Matrix4();
    const q = new Quaternion();
    const tilt = new Quaternion();
    for (const [name, shape] of shapes) {
      const mine = lots.map((l, i) => [l, heights[i]!] as const).filter(([l]) => l.kind === name);
      if (!mine.length) continue;
      const mesh = new InstancedMesh(shape, this.rockMaterial, mine.length);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mine.forEach(([l, y], i) => {
        q.setFromAxisAngle(new Vector3(0, 1, 0), l.turn);
        if (l.kind !== 'slab') q.multiply(tilt.setFromAxisAngle(new Vector3(Math.cos(l.turn * 3), 0, Math.sin(l.turn * 3)), l.lean));
        const s = l.size / 2;
        mesh.setMatrixAt(i, m.compose(new Vector3(l.x, y + s * (l.kind === 'slab' ? 0.1 : 0.32), l.z), q, new Vector3(s, s * (l.kind === 'cobble' ? 0.8 : 1), s)));
      });
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
  }

  private clear() {
    for (const o of [...this.group.children]) {
      if (o === this.dome) continue;
      this.group.remove(o);
      if ((o as Mesh).name === 'land') (o as Mesh).geometry.dispose();
      if ((o as InstancedMesh).isInstancedMesh) (o as InstancedMesh).dispose();
    }
    (this.uniforms.uShadeMap!.value as DataArrayTexture | null)?.dispose();
  }

  isBuilt = (id: WorldId) => this.built === id;

  /** How high the ground stands in a direction, as an angle. `d` is in the page's axes. */
  rim(d: Vector3): number {
    const l = d.clone().applyQuaternion(this.frame.clone().invert());
    const a = (((Math.atan2(l.z, l.x) / (Math.PI * 2) + 1) % 1) * this.skyline.length) | 0;
    return this.skyline[a] ?? 0;
  }

  /** Shadows need the renderer's own support switched on. */
  prepass(r: WebGLRenderer) {
    if (!this.group.visible || r.shadowMap.enabled) return;
    r.shadowMap.enabled = true;
    r.shadowMap.type = PCFShadowMap;
  }

  show(on: boolean) {
    this.group.visible = this.lights.visible = on;
  }

  /** How light the sky is, from 0 at night to 1. */
  day = 1;

  update(axes: { east: Vector3; north: Vector3; up: Vector3 }, eye: number, light: Light, view: Matrix4, time: number) {
    const { east, north, up } = axes;
    this.frame.setFromRotationMatrix(new Matrix4().makeBasis(east, up, north.clone().negate()));
    this.group.quaternion.copy(this.frame);
    this.group.position.copy(up).multiplyScalar(-eye * KM);
    const u = this.uniforms;
    const sun = (u.uSunDir!.value as Vector3).copy(light.sun).applyQuaternion(this.frame.clone().invert());
    (u.uTurn!.value as Matrix3).setFromMatrix4(view.clone().multiply(new Matrix4().makeRotationFromQuaternion(this.frame)));
    u.uFeet!.value = eye;
    u.uTime!.value = time;

    const air = this.soil.weather;
    const tone = u.uTone!.value as Vector3;
    const grey = tone.x * 0.3 + tone.y * 0.59 + tone.z * 0.11;
    const day = Math.max(0, sun.y);
    // expose for the ground, the way a visitor's eyes would settle
    const reach = Math.min(9, Math.max(0.5, (this.soil.expose ?? 0.27) / (grey * Math.max(0.4, day ** 0.6 + 0.05))));
    const diffuse = air?.diffuse ?? 0;
    const high = Math.min(1, Math.max(0, (sun.y + 0.1) / 0.25));
    this.day = Math.min(1, Math.max(0, (sun.y + 0.16) / 0.28));
    this.sun.position.copy(light.sun).multiplyScalar(0.15);
    this.sun.color.setRGB(1, 0.95, 0.89);
    if (air && diffuse > 0.2) this.sun.color.setRGB(1, 0.86, 0.72);
    this.sun.intensity = Math.PI * reach * light.open * (1 - diffuse) * Math.min(1, high * 2);
    this.shine.position.copy(light.shine);
    this.shine.color.copy(light.shineColour);
    this.shine.intensity = Math.PI * reach * 1.6;
    // light scattered by the air, or by the lit ground all around
    const h = u.uHorizon!.value as Vector3;
    const z = u.uZenith!.value as Vector3;
    if (air) this.sky.color.setRGB(h.x + z.x, h.y + z.y, h.z + z.z).multiplyScalar(1 / Math.max(h.x + z.x, 0.01));
    else this.sky.color.setRGB(tone.x, tone.y, tone.z).multiplyScalar(1 / Math.max(grey, 0.02));
    this.sky.intensity = Math.PI * reach * (diffuse * high * 0.62 + (1 - diffuse) * (0.022 * day * light.open + 0.006));
    // starlight, once the eyes are used to it
    this.sky.color.lerp(new Color(0.75, 0.86, 1), 1 - high);
    this.sky.intensity += Math.PI * reach * 0.012 * (1 - high);
    if (light.gloom > 0) {
      this.sky.color.lerp(new Color(1, 0.56, 0.38), light.gloom);
      this.sky.intensity += Math.PI * reach * 0.075 * light.gloom;
    }
  }
}

interface Lot {
  x: number;
  z: number;
  size: number;
  kind: RockName | 'pebble';
  turn: number;
  lean: number;
}

/** Where the rocks lie: many small ones, few large ones, none in the visitor's face. */
function scatter(soil: Soil, seed: number, yaw: number, fov: number, radius: number): Lot[] {
  let s = seed * 7919 + 13;
  const random = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  const lots: Lot[] = [];
  const add = (count: number, near: number, far: number, least: number, most: number, slope: number) => {
    for (let i = 0; i < count; i++) {
      const r = near * (far / near) ** (random() ** 0.8);
      if (r > radius * 0.2) continue;
      const a = random() * Math.PI * 2;
      const size = Math.min(most, least * random() ** (-1 / slope));
      const [x, z] = [r * Math.cos(a), r * Math.sin(a)];
      // angle from the middle of the view
      const off = Math.abs(((Math.atan2(x, -z) - yaw + Math.PI * 5) % (Math.PI * 2)) - Math.PI);
      if (size > r * 0.3 || (off < (fov * Math.PI) / 300 && size > r * 0.11)) continue;
      const plain = size / r < 0.018;
      lots.push({ x, z, size, kind: plain ? 'pebble' : soil.rocks[Math.floor(random() * soil.rocks.length)]!, turn: random() * 6.28, lean: (random() - 0.5) * 1.1 });
    }
  };
  const { stones, largest = 2.6 } = soil;
  add(Math.round(1700 * stones), 1.6, 26, 0.035, largest * 0.4, 1.9);
  add(Math.round(900 * stones), 8, 140, 0.16, largest, 1.8);
  add(Math.round(420 * stones), 60, 1100, 0.9, largest * 2.4, 1.9);
  return lots;
}
