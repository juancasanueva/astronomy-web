import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, LineSegments, PerspectiveCamera, Scene, ShaderMaterial } from 'three';

const COUNT = 2600;

/** Starlight streaking past the lens while the page jumps between chapters. */
export class Warp {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(70, 1, 0.05, 200);
  private travel = 0;
  private readonly uniforms = {
    uTravel: { value: 0 },
    uWarp: { value: 0 },
    uNear: { value: new Color(0.55, 0.75, 1) },
    uFar: { value: new Color(1, 0.72, 0.42) },
  };

  constructor() {
    const pos = new Float32Array(COUNT * 6);
    const end = new Float32Array(COUNT * 2);
    for (let i = 0; i < COUNT; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.5 + Math.random() ** 0.7 * 15;
      const z = Math.random() * 80;
      for (let k = 0; k < 2; k++) {
        pos.set([Math.cos(a) * r, Math.sin(a) * r, z], i * 6 + k * 3);
        end[i * 2 + k] = k;
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('end', new BufferAttribute(end, 1));
    const lines = new LineSegments(
      g,
      new ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: AdditiveBlending,
        vertexShader: /* glsl */ `
          attribute float end; uniform float uTravel, uWarp; varying float vA; varying float vS;
          void main(){
            float z = mod(position.z + uTravel, 80.) - 80.;
            vA = smoothstep(-80., -45., z) * (1. - end);
            vS = fract(position.z * 7.31);
            z -= end * (0.2 + uWarp * uWarp * 26.) * (.5 + vS);
            gl_Position = projectionMatrix * vec4(position.xy, min(z, -.06), 1.);
          }`,
        fragmentShader: /* glsl */ `
          uniform float uWarp; uniform vec3 uNear, uFar; varying float vA; varying float vS;
          void main(){ gl_FragColor = vec4(mix(uNear, uFar, vS) * vA * uWarp * (1.2 + 5.*vS*vS), 1.); }`,
      }),
    );
    lines.frustumCulled = false;
    this.scene.add(lines);
  }

  /** `redshift` 0..1 moves the streaks from blue-white towards red. */
  update(warp: number, dt: number, speed: number, redshift: number, aspect: number) {
    this.travel = (this.travel + dt * (4 + warp * 90 + speed * 60)) % 80;
    this.uniforms.uTravel.value = this.travel;
    this.uniforms.uWarp.value = warp;
    this.uniforms.uNear.value.setRGB(0.5 + redshift * 0.5, 0.75 - redshift * 0.35, 1 - redshift * 0.8);
    this.uniforms.uFar.value.setRGB(1, 0.78 - redshift * 0.45, 0.5 - redshift * 0.4);
    this.camera.aspect = aspect;
    this.camera.fov = 62 + warp * 38;
    this.camera.updateProjectionMatrix();
  }
}
