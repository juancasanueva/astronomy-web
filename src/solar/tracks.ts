import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Line, ShaderMaterial, Vector3, type Vector4 } from 'three';
import { AU_KM, orbit } from '../core/ephemeris';
import { ELEMENTS, lunarOffset, moonOffset, type Motion } from './motion';
import { WORLDS, type WorldId } from './worlds';

const POINTS = 720;
const MONTH = 27.321661;
/** Where a moon is, was or will be, `ahead` degrees along its lap. */
const moonAhead = (id: WorldId, days: number, out: Vector3, ahead: number) => (id === 'moon' ? lunarOffset(days + (ahead / 360) * MONTH, out) : moonOffset(id, days, out, ahead));
const geometry = (() => {
  const g = new BufferGeometry();
  const back = new Float32Array(POINTS + 1);
  // points crowd just behind the world, where the line is brightest and the eye is
  for (let i = 0; i <= POINTS; i++) back[i] = (i / POINTS) ** 1.7;
  g.setAttribute('back', new BufferAttribute(back, 1));
  g.setAttribute('position', new BufferAttribute(new Float32Array((POINTS + 1) * 3), 3));
  return g;
})();

/** The path a world has travelled over its last lap, fading with age. */
export class Track {
  readonly line: Line;
  readonly period: number;
  /** Half the long axis of the path, in km. */
  readonly size: number;
  private readonly uniforms = {
    uCentre: { value: new Vector3() }, uA: { value: new Vector3() }, uB: { value: new Vector3() }, uPhase: { value: 0 }, uShow: { value: 0 }, uTint: { value: new Color(1, 1, 1) },
  };
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly centre = new Vector3();
  private fitted = Number.NaN;

  constructor(readonly id: WorldId, slot: { value: Vector4 }) {
    const el = ELEMENTS[id];
    this.size = el ? el.a * AU_KM : moonAhead(id, 0, new Vector3(), 0).length();
    this.period = el ? 36_525 / (el.L[1] / 360) : 1;
    const c = WORLDS[id].colour;
    this.uniforms.uTint.value.setRGB(0.45 + c[0] * 0.5, 0.45 + c[1] * 0.5, 0.45 + c[2] * 0.5);
    this.line = new Line(
      geometry,
      new ShaderMaterial({
        uniforms: { ...this.uniforms, uSlot: slot }, transparent: true, depthWrite: false, blending: AdditiveBlending,
        vertexShader: /* glsl */ `
          attribute float back; uniform vec4 uSlot; uniform vec3 uCentre, uA, uB; uniform float uPhase; varying float vBack;
          void main(){
            vBack = back; float t = uPhase - back*6.2831853;
            vec4 c = projectionMatrix*mat4(mat3(viewMatrix))*vec4(uCentre + uA*cos(t) + uB*sin(t), 1.);
            // within the slice of the world it circles, so the near side of the path passes in front
            float d = max(c.w, 1e-9), z = clamp(uSlot.y*(d - uSlot.x)/((uSlot.y - uSlot.x)*d), 0., 1.);
            gl_Position = vec4(c.xy, (2.*(uSlot.z + uSlot.w*z) - 1.)*c.w*.999998, c.w);
          }`,
        fragmentShader: 'uniform vec3 uTint; uniform float uShow; varying float vBack; void main(){ gl_FragColor = vec4(uTint*uShow*(.05 + .95*pow(1. - vBack, 1.6)), 1.); }',
      }),
    );
    this.line.frustumCulled = false;
  }

  /** Fits an ellipse to one lap around the present, and again once time has moved on. */
  private fit(m: Motion) {
    if (Math.abs(m.days - this.fitted) < this.period * 5 && Math.abs(m.days - this.fitted) < 900) return;
    this.fitted = m.days;
    const el = ELEMENTS[this.id];
    const at = (deg: number, out: Vector3) => {
      if (!el) return moonAhead(this.id, m.days, out, deg);
      const [x, y, z] = orbit({ ...el, L: [el.L[0] + deg, el.L[1]] }, m.days / 36_525);
      return out.set(x, z, -y).multiplyScalar(AU_KM);
    };
    const n = 64;
    const e = el ? el.e[0] : 0;
    const p = new Vector3();
    this.centre.set(0, 0, 0);
    this.a.set(0, 0, 0);
    this.b.set(0, 0, 0);
    // equal steps in eccentric anomaly turn an ellipse into a pure first harmonic
    const M0 = el ? el.L[0] + el.L[1] * (m.days / 36_525) - el.peri[0] - el.peri[1] * (m.days / 36_525) : 0;
    for (let i = 0; i < n; i++) {
      const E = (i / n) * Math.PI * 2;
      const M = ((E - e * Math.sin(E)) * 180) / Math.PI;
      at(M - M0, p);
      this.centre.addScaledVector(p, 1 / n);
      this.a.addScaledVector(p, (2 / n) * Math.cos(E));
      this.b.addScaledVector(p, (2 / n) * Math.sin(E));
    }
  }

  update(m: Motion, camera: Vector3, show: number) {
    this.line.visible = show > 0.003;
    if (!this.line.visible) return;
    this.fit(m);
    const parent = WORLDS[this.id].parent!;
    const home = m.position(parent);
    const u = this.uniforms;
    u.uCentre.value.copy(this.centre).add(home).sub(camera);
    u.uA.value.copy(this.a);
    u.uB.value.copy(this.b);
    const r = m.position(this.id).clone().sub(home).sub(this.centre);
    u.uPhase.value = Math.atan2(r.dot(this.b) / this.b.lengthSq(), r.dot(this.a) / this.a.lengthSq());
    u.uShow.value = show;
  }
}
