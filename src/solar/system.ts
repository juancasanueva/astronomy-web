import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, type DataTexture, type PerspectiveCamera, Points, Quaternion, Scene, ShaderMaterial, type Texture, Vector3, Vector4, type WebGLRenderer } from 'three';
import { AU_KM } from '../core/ephemeris';
import { Sky } from '../core/sky';
import { ease, type Frame, mix, type Stage } from '../core/stage';
import { Clock } from './clock';
import { Craft } from './craft';
import { Globe } from './globe';
import { EYE, Ground, GROUND_DEPTH } from './ground';
import { LAUNCH, Motion } from './motion';
import { OVERVIEW, Rig } from './rig';
import { ringMesh, saturnRings, uranusRings } from './rings';
import { companionOf, pickSite, type Site } from './site';
import { SOILS } from './soils';
import { Stand } from './stand';
import { Star } from './star';
import { Swarm } from './swarm';
import { Track } from './tracks';
import { familyOf, IDS, moonsOf, WORLDS, type WorldId } from './worlds';

const TILT = (23.4392911 * Math.PI) / 180;

/** Where a world appears on screen, for its label. */
export interface Mark {
  id: WorldId;
  x: number;
  y: number;
  /** Radius on screen, in CSS pixels. */
  size: number;
  distance: number;
  shown: boolean;
}

/** The solar system at true scale: positions in kilometres, drawn around a camera that always sits at the origin. */
export class SolarSystem implements Stage {
  readonly scene = new Scene();
  readonly motion = new Motion();
  readonly clock = new Clock();
  readonly rig = new Rig(this.motion);
  readonly marks: Mark[] = IDS.map((id) => ({ id, x: 0, y: 0, size: 0, distance: 0, shown: false }));
  /** 1 with the clouds in place, 0 with them lifted. */
  veil = 1;
  showPaths = true;
  private readonly sky = new Sky({ milky: 0.3, stars: 0.6, dust: 0 });
  private readonly star = new Star();
  private readonly swarm = new Swarm();
  private readonly craft = new Craft();
  private readonly ground = new Ground();
  /** Set while the visitor stands on a world. */
  stand?: Stand;
  private readonly globes = new Map<WorldId, Globe>();
  private readonly tracks: Track[] = [];
  private readonly glints: Points;
  private readonly glintData = { pos: new Float32Array(IDS.length * 3), look: new Float32Array(IDS.length * 4), depth: new Float32Array(IDS.length) };
  private flow = 0;
  private descents = 0;
  private reference = AU_KM;

  constructor() {
    this.sky.orientation.setFromAxisAngle(new Vector3(1, 0, 0), -TILT);
    const [sat, ura] = [saturnRings(), uranusRings()];
    for (const id of IDS) {
      if (id === 'sun' || id === 'voyager1') continue;
      const rings = id === 'saturn' ? sat : id === 'uranus' ? ura : undefined;
      const g = new Globe(WORLDS[id], rings);
      if (rings) {
        const tints: [Vector3, Vector3] = id === 'saturn' ? [new Vector3(0.5, 0.38, 0.26), new Vector3(0.86, 0.7, 0.5)] : [new Vector3(0.16, 0.16, 0.17), new Vector3(0.24, 0.24, 0.26)];
        g.group.add(ringMesh(rings, g.uniforms, tints, id === 'saturn' ? 0.95 : 1.8));
      }
      this.globes.set(id, g);
      this.scene.add(g.group);
    }
    for (const id of IDS) {
      if (id === 'sun' || id === 'voyager1') continue;
      const { parent } = WORLDS[id];
      const slot = parent === 'sun' ? this.star.uniforms.uSlot : this.globes.get(parent!)!.uniforms.uSlot!;
      const t = new Track(id, slot as { value: Vector4 });
      this.tracks.push(t);
      this.scene.add(t.line);
    }
    this.glints = this.makeGlints();
    this.scene.add(this.sky, this.star.group, this.star.glare, this.glints, this.craft.group, this.craft.lights, this.ground.group, this.ground.lights);
  }

  /** Worlds too far away to show a disc are points of light, as they are in our own sky. */
  private makeGlints() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.glintData.pos, 3));
    g.setAttribute('look', new BufferAttribute(this.glintData.look, 4));
    g.setAttribute('depth', new BufferAttribute(this.glintData.depth, 1));
    const p = new Points(g, new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: 'attribute vec4 look; attribute float depth; varying vec3 vCol; void main(){ vec4 c = projectionMatrix*mat4(mat3(viewMatrix))*vec4(position, 1.); gl_Position = vec4(c.xy, (depth*2. - 1.)*c.w, c.w); gl_PointSize = look.w; vCol = look.rgb; }',
      fragmentShader: 'varying vec3 vCol; void main(){ vec2 p = gl_PointCoord*2. - 1.; float r = dot(p, p); if (r > 1.) discard; gl_FragColor = vec4(vCol*(exp(-r*9.)*3.2 + exp(-r*2.6)*.16*(1. - r)), 1.); }',
    }));
    p.frustumCulled = false;
    return p;
  }

  async load() {
    this.motion.set(this.clock.days);
    const near = IDS.filter((id) => WORLDS[id].parent === 'sun' && this.globes.has(id));
    const [, , points] = await Promise.all([this.sky.load(), this.star.load(), this.swarm.load(), ...near.map((id) => this.globes.get(id)!.glimpse())]);
    this.scene.add(points as Points);
  }

  /** Sets course for a world and fetches what is needed to show it well. */
  go(id: WorldId, instant = false) {
    const family = familyOf(id);
    for (const k of [family, ...moonsOf(family)]) if (k !== id) void this.globes.get(k)?.glimpse().catch((e) => console.error(e));
    if (id === 'voyager1') void this.craft.load().catch((e) => console.error(e));
    void this.globes.get(id)?.approach().catch((e) => console.error(e));
    this.rig.go(id, undefined, instant);
  }

  overview(instant = false) {
    this.rig.go('sun', OVERVIEW, instant);
  }

  globe = (id: WorldId) => this.globes.get(id);

  /** Chooses a spot on a world, dives towards it and shapes its ground meanwhile. */
  descend(id: WorldId, instant = false): { site: Site; ready: Promise<void> } {
    const site = pickSite(this.motion, id);
    const up = site.place.clone().applyQuaternion(this.motion.orientation(id));
    if (!instant) this.rig.go(id, WORLDS[id].radius * 1.045, false, up);
    // a different spot of ground every day, the same all day long
    const seed = IDS.indexOf(id) * 97 + (Math.floor(this.clock.days) % 89);
    const order = ++this.descents;
    // the visitor may have chosen another world before the map of this one arrived
    const ready = this.globes.get(id)!.glimpse().then(() => order === this.descents ? this.ground.build(id, seed, site.yaw, site.fov, this.toneAt(id, site.place)) : undefined);
    return { site, ready };
  }

  touchDown(id: WorldId, site: Site) {
    this.stand = new Stand(id, site, EYE, innerWidth < innerHeight);
    this.ground.show(true);
  }

  takeOff() {
    if (!this.stand) return;
    const { id } = this.stand;
    const up = this.stand.axes.up.clone();
    this.stand = undefined;
    for (const g of this.globes.values()) g.uniforms.uHalo!.value = 0;
    this.ground.show(false);
    this.rig.go(id, WORLDS[id].radius * 1.045, true, up);
    this.rig.go(id);
  }

  /** The colour of a world's map at a spot, in linear light. */
  private toneAt(id: WorldId, place: Vector3): Vector3 {
    const u = this.globes.get(id)!.uniforms;
    const tint = u.uTint!.value as Vector3;
    const plain = new Vector3(...WORLDS[id].colour);
    const small = u.uSmall!.value as Texture;
    // the stand-in for a map that did not load
    if ((small as DataTexture).isDataTexture) return plain;
    const image = small.image as CanvasImageSource & { width: number; height: number };
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d');
    if (!ctx) return plain;
    const x = (Math.atan2(-place.z, place.x) / (Math.PI * 2) + 0.5) * image.width;
    const y = (0.5 - Math.asin(place.y) / Math.PI) * image.height;
    ctx.drawImage(image, Math.max(0, x - 2), Math.max(0, y - 2), 4, 4, 0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data as unknown as [number, number, number, number];
    if (a < 200) return plain;
    return new Vector3((r / 255) ** 2.2, (g / 255) ** 2.2, (b / 255) ** 2.2).multiply(tint);
  }

  prepass(r: WebGLRenderer) {
    this.ground.prepass(r);
  }

  update(f: Frame) {
    const { motion, rig, clock } = this;
    clock.tick(f.dt);
    motion.set(clock.days);
    const { stand } = this;
    if (!stand) rig.update(f.dt, f.pointer);
    const { camera } = f;
    const wide = ease(0.8, 1.25, f.aspect);
    camera.fov = mix(54, 38, wide);
    camera.aspect = f.aspect;
    camera.near = 0.1;
    camera.far = 100;
    // Slide the picture sideways (or up, on tall screens) so that the subject sits beside the words.
    const settle = rig.focus === 'sun' && rig.height > 0.2 * AU_KM ? 0.35 : 1;
    const [w, h] = [1000 * f.aspect, 1000];
    camera.setViewOffset(w, h, -w * 0.12 * wide * settle, h * mix(settle < 1 ? 0.14 : 0.25, 0.035, wide), w, h);
    if (stand) {
      stand.update(f.dt, motion, this.clock.pace.rate);
      rig.position.copy(stand.position);
      rig.target.copy(motion.position(stand.id));
      stand.aim(camera, f.pointer);
    } else rig.aim(camera);
    camera.updateProjectionMatrix();
    this.flow += f.dt * (1 + Math.min(6, Math.abs(clock.pace.rate) / 7200));
    this.draw(f);
  }

  private draw(f: Frame) {
    const { motion, rig, star } = this;
    const eye = rig.position;
    const { camera } = f;
    const { stand } = this;
    const focal = 1 / Math.tan((camera.fov * Math.PI) / 360); // half heights per unit slope
    const half = innerHeight / 2;
    const away = (id: WorldId) => Math.max(motion.position(id).length(), 0.3 * AU_KM);
    // Light is judged by the world we are at, as a camera would set its exposure.
    const [a, b] = [rig.origin === 'sun' ? AU_KM : away(rig.origin), rig.focus === 'sun' ? AU_KM : away(rig.focus)];
    this.reference = Math.exp(mix(Math.log(a), Math.log(b), rig.along));

    const rel = new Vector3();
    const turn = new Quaternion();
    const view = camera.matrixWorldInverse;
    const drawn: { id: WorldId; d: number; reach: number }[] = [];
    let sunAhead = false;
    this.marks.forEach((m) => {
      rel.copy(motion.position(m.id)).sub(eye);
      m.distance = rel.length();
      m.size = (WORLDS[m.id].radius / m.distance) * focal * half;
      const p = rel.clone().applyMatrix4(view);
      const built = m.id !== 'voyager1' || motion.days >= LAUNCH;
      m.shown = p.z < 0 && built;
      if (m.id === 'sun') sunAhead = m.shown;
      p.applyMatrix4(camera.projectionMatrix);
      m.x = (p.x * 0.5 + 0.5) * innerWidth;
      m.y = (0.5 - p.y * 0.5) * innerHeight;
      const reach = m.id === 'sun' ? 8.2 : (this.globes.get(m.id)?.reach ?? 2);
      const inside = m.distance < WORLDS[m.id].radius * reach * 1.4;
      const spread = m.size * reach;
      const onScreen = m.shown && m.x > -spread && m.x < innerWidth + spread && m.y > -spread && m.y < innerHeight + spread;
      if (stand) {
        // the hills hide what is low, and nobody needs a label for the ground
        const rise = Math.asin(rel.dot(stand.axes.up) / m.distance);
        if (m.id === stand.id) m.shown = false;
        else m.shown &&= rise + (WORLDS[m.id].radius / m.distance) * 0.5 > this.ground.rim(rel);
      }
      if (built && m.size > 0.45 && (onScreen || inside) && m.id !== stand?.id) drawn.push({ id: m.id, d: m.distance, reach: WORLDS[m.id].radius * reach });
    });
    drawn.sort((p, q) => p.d - q.d);

    // Depth slices, nearest first, leaving a sliver at the back for lines and points.
    const front = stand ? GROUND_DEPTH : 0;
    const slice = (0.999 - front) / Math.max(1, drawn.length);
    const slots = new Map(drawn.map(({ id, d, reach }, i) => {
      const near = Math.max(d - reach, WORLDS[id].radius * 0.004);
      return [id, new Vector4(near, d + reach, front + i * slice, slice)] as const;
    }));

    for (const [id, g] of this.globes) {
      const slot = slots.get(id);
      g.group.visible = !!slot && g.visible;
      if (!slot || !g.visible) continue;
      const mark = this.marks[IDS.indexOf(id)]!;
      this.place(id, g, slot, rel, turn);
      g.update(f.dt, mark.size);
      g.group.children.forEach((o, i) => (o.renderOrder = 10 + Math.round((1 - slot.z) * 900) + i * 0.1));
    }

    const probe = slots.get('voyager1');
    this.craft.update(motion.position('voyager1'), eye, motion.position('earth'), probe, probe ? 10 + Math.round((1 - probe.z) * 900) : 0);

    const s = star.uniforms;
    const sunMark = this.marks[0]!;
    star.group.visible = slots.has('sun');
    if (star.group.visible) {
      s.uSlot.value.copy(slots.get('sun')!);
      star.group.position.copy(motion.position('sun')).sub(eye);
      star.group.scale.setScalar(WORLDS.sun.radius);
      star.group.quaternion.copy(motion.orientation('sun'));
      s.uEye.value.copy(star.group.position).negate().divideScalar(WORLDS.sun.radius).applyQuaternion(turn.copy(star.group.quaternion).invert());
      star.group.children.forEach((o, i) => (o.renderOrder = 10 + Math.round((1 - s.uSlot.value.z) * 900) + i * 0.1));
    } else s.uSlot.value.set(1, 2, 0.9985, 0.0005);
    s.uTime.value = f.time;
    s.uFilter.value = 1 - ease(9, 26, sunMark.distance / WORLDS.sun.radius);
    s.uAspect.value = f.aspect;
    s.uAt.value.set((sunMark.x / innerWidth) * 2 - 1, 1 - (sunMark.y / innerHeight) * 2);
    s.uDisc.value = Math.min(4, sunMark.size / half);
    s.uTilt.value = 0.35;
    const open = this.sunSeen(eye, drawn);
    s.uSeen.value = sunAhead ? open * this.glareLeft() * mix(0.75, 1.15, ease(40, 0.4, sunMark.distance / AU_KM)) : 0;
    star.glare.visible = s.uSeen.value > 0.002;
    star.glare.renderOrder = 2000;

    if (stand) this.light(stand, open, camera, f.time);
    this.paths(eye);
    this.points(eye, slots);

    const wide = ease(0.02, 1.2, rig.height / AU_KM);
    if (this.swarm.points) {
      const u = this.swarm.uniforms;
      u.uDays.value = this.clock.days;
      u.uCam.value.copy(eye);
      u.uShow.value = wide * mix(1, 0.62, ease(4, 40, rig.height / AU_KM));
      u.uPx.value = Math.max(1, camera.aspect > 1 ? innerHeight / 860 : 1) * (this.pixelRatio || 1);
      this.swarm.points.visible = wide > 0.002;
    }
    this.sky.uniforms.uMilky.value = mix(0.2, 0.34, wide);
    this.sky.uniforms.uStars.value = mix(0.5, 0.62, wide);
    if (stand) {
      // eyes open up once the Sun is gone
      const night = 1 - Math.min(this.ground.day, this.eclipsed ? 0.4 : 1);
      this.sky.uniforms.uMilky.value = mix(0.26, 0.62, night);
      this.sky.uniforms.uStars.value = mix(0.5, 0.85, night);
    }
    this.sky.update(f.time, 1);
    f.grade.exposure = 1;
    f.grade.bloom = 0.5;
    f.grade.vignette = 0.3;
  }
  private pixelRatio = 1;

  resize(_w: number, h: number) {
    this.pixelRatio = h / innerHeight;
  }

  private place(id: WorldId, g: Globe, slot: Vector4, rel: Vector3, turn: Quaternion) {
    const { motion, rig } = this;
    const w = WORLDS[id];
    const at = motion.position(id);
    const u = g.uniforms;
    rel.copy(at).sub(rig.position);
    g.group.position.copy(rel);
    g.group.quaternion.copy(motion.orientation(id));
    g.group.scale.set(w.shape[0] * w.radius, w.shape[1] * w.radius, w.shape[2] * w.radius);
    turn.copy(g.group.quaternion).invert();
    const shape = new Vector3(...w.shape);
    const local = (v: Vector3) => v.applyQuaternion(turn).divide(shape);
    (u.uSlot!.value as Vector4).copy(slot);
    (u.uEye!.value as Vector3).copy(local(rel.negate()).divideScalar(w.radius));
    const away = at.length();
    const sun = (u.uSun!.value as Vector3).copy(at).negate().divideScalar(away);
    const sunward = sun.clone();
    local(sun).normalize();
    u.uSunSize!.value = WORLDS.sun.radius / away;
    u.uLit!.value = (this.reference / away) ** 2;
    u.uVeil!.value = this.veil;
    u.uFlow!.value = this.flow;

    // Who stands between this world and the Sun?
    const shades = u.uShade!.value as Vector4[];
    let n = 0;
    const family = familyOf(id);
    for (const k of [family, ...moonsOf(family)]) {
      if (k === id || n === 4) continue;
      const q = motion.position(k).clone().sub(at);
      const ahead = q.dot(sunward);
      if (ahead <= 0) continue;
      const miss = Math.sqrt(Math.max(0, q.lengthSq() - ahead * ahead));
      if (miss > w.radius * 1.3 + WORLDS[k].radius + (ahead * WORLDS.sun.radius) / away) continue;
      local(q).divideScalar(w.radius);
      shades[n++]!.set(q.x, q.y, q.z, WORLDS[k].radius / w.radius);
    }
    for (; n < 4; n++) shades[n]!.set(0, 0, 0, 0);

    // Inside a planet's shadow only the light bent through its air is left, red as in a lunar eclipse. Brightened here.
    const left = this.sunlit(shades, sun, u.uSunSize!.value as number);
    this.dimmed.set(id, left);
    u.uGloom!.value = 0.2 * (1 - ease(0, 0.3, left));

    // Light from the planet next door.
    const shine = u.uShine!.value as Vector3;
    shine.set(0, 0, 0);
    if (w.parent && w.parent !== 'sun') {
      const q = motion.position(w.parent).clone().sub(at);
      const d = q.length();
      const lit = (1 + q.clone().divideScalar(d).dot(motion.position(w.parent).clone().normalize())) / 2;
      const p = WORLDS[w.parent];
      shine.set(...p.colour).multiplyScalar((p.radius / d) ** 2 * lit * 0.9);
      (u.uShineDir!.value as Vector3).copy(local(q)).normalize();
    }
  }

  /** Share of sunlight each drawn world gets at its centre: 0 inside another one's shadow. */
  readonly dimmed = new Map<WorldId, number>();
  private sunlit(shades: Vector4[], sun: Vector3, size: number) {
    let left = 1;
    for (const o of shades) {
      if (o.w <= 1) continue;
      const q = new Vector3(o.x, o.y, o.z);
      const along = q.dot(sun);
      if (along > 0) left *= ease(o.w / along - size, o.w / along + size, q.addScaledVector(sun, -along).length() / along);
    }
    return left;
  }

  /** How much of the Sun shows past the worlds in front of it. */
  private sunSeen(eye: Vector3, drawn: { id: WorldId; d: number }[]) {
    const sun = eye.clone().negate();
    const far = sun.length();
    const size = WORLDS.sun.radius / far;
    let seen = 1;
    const near = new Map(drawn.map(({ id, d }) => [id, d]));
    const { stand } = this;
    if (stand) {
      const family = familyOf(stand.id);
      for (const id of [family, ...moonsOf(family)]) near.set(id, this.motion.position(id).distanceTo(eye));
      near.delete(stand.id);
      const up = Math.asin(sun.dot(stand.axes.up) / far);
      seen = ease(-size, size, up - this.ground.rim(sun));
    }
    for (const [id, d] of near) {
      if (id === 'sun' || d > far || id === 'voyager1') continue;
      const w = WORLDS[id];
      const to = this.motion.position(id).clone().sub(eye);
      const gap = to.angleTo(sun);
      const r = Math.asin(Math.min(1, (w.radius * (w.shape[1] + 1)) / 2 / d));
      seen *= ease(r - size, r + size, gap);
    }
    return seen;
  }

  /** Standing where a planet hides the Sun. */
  eclipsed = false;

  /** Standing under a sky that hides the stars. */
  get overcast() {
    const { stand } = this;
    const cover = (stand && SOILS[stand.id]?.weather?.cover) ?? 0;
    return cover > 0.99 || (cover > 0.5 && this.ground.day > 0.1);
  }

  /** Night under clouds that let nothing through. */
  get pitchDark() {
    const { stand } = this;
    return !!stand && (SOILS[stand.id]?.weather?.cover ?? 0) > 0.99 && this.ground.day < 0.05;
  }

  /** Thick air hides the Sun's disc. */
  private glareLeft() {
    const cover = (this.stand && SOILS[this.stand.id]?.weather?.cover) ?? 0;
    return 1 - ease(0.985, 1, cover);
  }

  /** Light on the ground: the Sun, and the planet in the sky. */
  private light(stand: Stand, open: number, camera: PerspectiveCamera, time: number) {
    const { motion } = this;
    const at = motion.position(stand.id);
    const sun = stand.position.clone().negate().normalize();
    const host = companionOf(stand.id);
    const shine = stand.axes.up.clone();
    const shineColour = new Color(0, 0, 0);
    if (host) {
      const to = motion.position(host).clone().sub(stand.position);
      const d = to.length();
      shine.copy(to).divideScalar(d);
      const w = WORLDS[host];
      const lit = (1 + shine.dot(motion.position(host).clone().normalize())) / 2;
      const up = ease(-0.1, 0.1, shine.dot(stand.axes.up));
      shineColour.setRGB(...(w.colour as [number, number, number])).multiplyScalar((w.radius / d) ** 2 * lit * up);
    }
    // the hills' own shadows are drawn on the ground: here only what covers the Sun itself counts
    const el = Math.asin(Math.max(-1, Math.min(1, sun.dot(stand.axes.up))));
    const rim = this.ground.rim(sun);
    const size = WORLDS.sun.radius / at.length();
    const hidden = ease(-size, size, el - rim);
    const covered = hidden > 0.01 ? open / hidden : 1;
    this.eclipsed = el > 0 && covered < 0.02;
    const gloom = el > 0 ? 1 - ease(0, 0.25, covered) : 0;
    if (host) this.globe(host)!.uniforms.uHalo!.value = gloom;
    this.ground.update(stand.axes, stand.tall, { sun, open: covered, gloom, shine, shineColour }, camera.matrixWorldInverse, time);
  }

  private paths(eye: Vector3) {
    const { rig } = this;
    const family = familyOf(rig.focus);
    for (const t of this.tracks) {
      const { parent } = WORLDS[t.id];
      let show = 0;
      if (this.showPaths && !this.stand) {
        if (parent === 'sun') {
          const near = eye.distanceTo(this.motion.position(t.id)) / t.size;
          show = 0.34 * ease(0.004, 0.09, near) * ease(0.004, 0.05, rig.height / t.size);
        } else if (parent === family || t.id === rig.focus) {
          const k = rig.height / t.size;
          show = 0.2 * ease(0.05, 0.4, k) * (1 - ease(25, 90, k));
        }
      }
      t.update(this.motion, eye, show);
    }
  }

  private points(eye: Vector3, slots: Map<WorldId, Vector4>) {
    const { pos, look, depth } = this.glintData;
    const p = new Vector3();
    this.marks.forEach((m, i) => {
      const w = WORLDS[m.id];
      p.copy(this.motion.position(m.id)).sub(eye);
      // keep the numbers small enough for the graphics card: only the direction matters
      const d = p.length();
      p.multiplyScalar(100 / d).toArray(pos, i * 3);
      const planet = w.parent === 'sun';
      let show = m.id === 'sun' ? 0 : 1 - ease(0.7, 2.2, m.size);
      if (!planet && m.id !== 'sun') {
        const apart = (this.motion.position(m.id).distanceTo(this.motion.position(w.parent!)) / d) * innerHeight;
        show *= ease(6, 30, apart);
      }
      if (m.id === 'voyager1' || m.id === 'ceres') show *= 0.4;
      if (m.id === 'voyager1' && (this.motion.days < LAUNCH || (m.id === this.rig.focus && !this.rig.travelling))) show = 0;
      const gain = (planet ? 1.7 : 1) * show;
      look.set([(0.35 + w.colour[0]) * gain, (0.35 + w.colour[1]) * gain, (0.35 + w.colour[2]) * gain, (planet ? 9 : 6.5) * this.pixelRatio], i * 4);
      const host = !planet && w.parent ? slots.get(w.parent) : undefined;
      depth[i] = host && d < this.motion.position(w.parent!).distanceTo(eye) ? Math.max(0, host.z - 1e-5) : 0.9995;
    });
    for (const k of ['position', 'look', 'depth']) this.glints.geometry.getAttribute(k).needsUpdate = true;
  }
}
