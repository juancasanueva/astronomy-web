import { BufferGeometry, Float32BufferAttribute, LineSegments, Matrix4, Quaternion, Scene, ShaderMaterial, Vector3 } from 'three';
import { direction, Sky } from '../core/sky';
import { ease, type Frame, type Stage } from '../core/stage';

const NORTH = new Vector3(0, 1, 0);

/** The real sky as an astronomer's glass negative. `aim` swings it to a star. */
export class Plate implements Stage {
  readonly scene = new Scene();
  private readonly sky = new Sky({ milky: 0.55, stars: 1.5, size: 1.25, dust: 1 });
  private readonly from = new Quaternion();
  private readonly to = new Quaternion();
  private readonly current = new Quaternion();
  private star = new Vector3();
  private moved = -10;
  private now = 0;
  private aspect = 1;
  private readonly grid;

  constructor() {
    const pos: number[] = [];
    const v = new Vector3();
    const arc = (a: [number, number], b: [number, number]) => {
      for (let i = 0; i < 48; i++) {
        for (const t of [i / 48, (i + 1) / 48]) pos.push(...direction(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, v).multiplyScalar(10).toArray());
      }
    };
    for (let ra = 0; ra < 360; ra += 15) arc([ra, -80], [ra, 80]);
    for (let dec = -80; dec <= 80; dec += 10) for (let ra = 0; ra < 360; ra += 45) arc([ra, dec], [ra + 45, dec]);
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    this.grid = new LineSegments(
      g,
      new ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        vertexShader: 'void main(){ gl_Position = projectionMatrix * mat4(mat3(viewMatrix)) * modelMatrix * vec4(position, 1.); }',
        fragmentShader: 'void main(){ gl_FragColor = vec4(vec3(.045), 1.); }',
      }),
    );
    this.grid.frustumCulled = false;
    this.grid.renderOrder = -18;
    this.star.copy(direction(213.9, 19.2));
    this.scene.add(this.sky, this.grid);
  }

  load = async () => void (await this.sky.load());

  aim(raDeg: number, decDeg: number) {
    direction(raDeg, decDeg, this.star);
    this.from.copy(this.current);
    this.to.copy(this.pose());
    this.moved = this.now;
  }

  /** Rotation that puts the star inside the drawn ink circle, north up. */
  private pose(): Quaternion {
    const tan = Math.tan((17 * Math.PI) / 180);
    const wide = this.aspect > 0.95;
    const [x, y] = wide ? [0.36, 0.06] : [0.24, 0.52];
    const seat = new Vector3(x * tan * this.aspect, y * tan, -1).normalize();
    const frame = (forward: Vector3) => new Matrix4().lookAt(new Vector3(), forward, NORTH);
    const a = new Quaternion().setFromRotationMatrix(frame(seat));
    const b = new Quaternion().setFromRotationMatrix(frame(this.star));
    return a.multiply(b.invert());
  }

  update(f: Frame) {
    this.now = f.time;
    if (this.aspect !== f.aspect) {
      this.aspect = f.aspect;
      this.to.copy(this.pose());
      if (this.moved < 0) this.from.copy(this.to);
    }
    this.current.slerpQuaternions(this.from, this.to, ease(0, 1, (f.time - this.moved) / 2.2));
    this.sky.orientation.copy(this.current);
    this.grid.quaternion.copy(this.current);
    const c = f.camera;
    c.position.set(0, 0, 0);
    c.quaternion.identity();
    c.fov = 34;
    c.aspect = f.aspect;
    c.near = 0.1;
    c.far = 100;
    c.updateProjectionMatrix();
    this.sky.update(f.time, 1);
    f.grade.negative = 1;
    f.grade.bloom = 0.15;
    f.grade.vignette = 0;
    f.grade.exposure = 1.25;
  }
}
