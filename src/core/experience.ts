import { Mesh, PerspectiveCamera, Vector2, WebGLRenderer } from 'three';
import { Post } from './post';
import { DEFAULT_GRADE, ease, type Frame, type Grade, type Stage } from './stage';
import { Warp } from './warp';

const MAX_PIXELS = 2.7e6;
const SCALES = [1, 0.84, 0.7, 0.58, 0.48];

/** Owns the renderer: draws one stage, the jump streaks and the grade, and keeps the frame rate up. */
export class Experience {
  readonly camera = new PerspectiveCamera(45, 1, 0.1, 5000);
  readonly pointer = new Vector2();
  readonly drag = new Vector2();
  readonly calm: boolean;
  private readonly renderer: WebGLRenderer;
  private readonly post: Post;
  private readonly warpField = new Warp();
  private readonly pointerTarget = new Vector2();
  private readonly dragVelocity = new Vector2();
  private readonly grade: Grade = { ...DEFAULT_GRADE };
  private readonly ready = new Set<number>();
  private readonly loading = new Map<number, Promise<void>>();
  private width = 1;
  private height = 1;
  private tier = 0;
  private slow = 0;
  private refresh = 1 / 60;
  private readonly recent: number[] = [];
  private dragging = false;
  /** Fixed resolution for screenshots. */
  frozen = false;

  constructor(canvas: HTMLCanvasElement, private readonly stages: readonly Stage[]) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false });
    this.renderer.autoClear = false;
    this.renderer.info.autoReset = false;
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.post = new Post(this.renderer, 4);
    this.listen(canvas);
    this.resize();
  }

  private listen(canvas: HTMLCanvasElement) {
    addEventListener('resize', () => this.resize());
    let last: PointerEvent | undefined;
    addEventListener('pointerdown', (e) => {
      if ((e.target as Element).closest('a, button, input, label, form, .hud, .credits')) return;
      this.dragging = true;
      last = e;
    });
    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') this.pointerTarget.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
      if (!this.dragging || !last) return;
      this.dragVelocity.x += (e.clientX - last.clientX) * 0.00035;
      this.dragVelocity.y += (e.clientY - last.clientY) * 0.00025;
      last = e;
    });
    const stop = () => (this.dragging = false);
    addEventListener('pointerup', stop);
    addEventListener('pointercancel', stop);
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  }

  resize() {
    const [w, h] = [innerWidth, innerHeight];
    const want = Math.min(devicePixelRatio, 2);
    const cap = Math.sqrt(MAX_PIXELS / (w * h));
    const ratio = Math.min(want, cap) * SCALES[this.tier]!;
    this.width = Math.max(2, Math.round(w * ratio));
    this.height = Math.max(2, Math.round(h * ratio));
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(this.width, this.height, false);
    this.post.resize(this.width, this.height);
    for (const s of this.stages) s.resize?.(this.width, this.height);
  }

  /** Loads a stage and compiles its shaders before it is first shown. */
  prepare(i: number): Promise<void> {
    const stage = this.stages[i];
    if (!stage) return Promise.resolve();
    let p = this.loading.get(i);
    if (!p) {
      p = stage.load().then(async () => {
        stage.resize?.(this.width, this.height);
        await this.renderer.compileAsync(stage.scene, this.camera);
        stage.scene.traverse((o) => {
          const map = (o as Mesh).material && ((o as Mesh).material as { uniforms?: Record<string, { value: unknown }> }).uniforms?.uMap?.value;
          if (map && (map as { isTexture?: boolean }).isTexture && !(map as { isRenderTargetTexture?: boolean }).isRenderTargetTexture) this.renderer.initTexture(map as never);
        });
        this.ready.add(i);
      });
      this.loading.set(i, p);
    }
    return p;
  }

  isReady = (i: number) => this.ready.has(i);

  frame(index: number, t: number, warp: number, redshift: number, speed: number, time: number, dt: number) {
    this.pointer.lerp(this.pointerTarget, 1 - Math.exp(-dt * 3.5));
    this.drag.add(this.dragVelocity);
    this.dragVelocity.multiplyScalar(Math.exp(-dt * 7));
    if (!this.dragging) this.drag.multiplyScalar(Math.exp(-dt * 0.35));
    this.drag.y = Math.max(-0.9, Math.min(0.9, this.drag.y));

    Object.assign(this.grade, DEFAULT_GRADE);
    const r = this.renderer;
    const stage = this.stages[index];
    const visible = stage && this.ready.has(index);
    const w = this.calm ? 0 : visible ? warp : Math.max(warp, 0.55);
    const f: Frame = { t, time, dt, pointer: this.pointer, drag: this.drag, camera: this.camera, aspect: this.width / this.height, grade: this.grade };
    if (visible) {
      stage.update(f);
      if (w > 0) {
        this.camera.fov = Math.min(130, this.camera.fov * (1 + w * 0.5));
        this.camera.updateProjectionMatrix();
      }
      stage.prepass?.(r);
    }
    r.setRenderTarget(this.post.hdr);
    r.setClearColor(0x000000, 1);
    r.clear();
    if (visible) r.render(stage.scene, this.camera);
    const hide = visible ? 1 - ease(0.7, 1, warp) : 0;
    if (w > 0.002 || !visible) {
      this.warpField.update(w, dt, speed, redshift, this.width / this.height);
      r.render(this.warpField.scene, this.warpField.camera);
    }
    if (this.calm) this.grade.fade *= hide;
    else this.grade.exposure *= 0.12 + 0.88 * Math.max(hide, w * 0.9);
    this.grade.negative *= hide;
    this.post.finish(this.grade, w, time);
    r.info.reset();
    this.watch(dt, warp);
  }

  /** Steps the resolution down when frames keep missing the display's own refresh interval. */
  private watch(dt: number, warp: number) {
    if (this.frozen || document.hidden || dt > 0.25) return;
    this.recent.push(dt);
    if (this.recent.length < 45) return;
    const sorted = [...this.recent].sort((a, b) => a - b);
    this.recent.length = 0;
    this.refresh = Math.min(this.refresh * 1.02, Math.max(1 / 165, sorted[6]!));
    const typical = sorted[27]!;
    const budget = Math.max(this.refresh * 1.4, 1 / 48);
    this.slow = typical > budget && warp < 0.5 ? this.slow + 1 : 0;
    if (this.slow >= 2 && this.tier < SCALES.length - 1) {
      this.tier++;
      this.slow = 0;
      this.resize();
    }
  }
}
