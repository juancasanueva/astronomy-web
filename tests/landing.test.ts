import { expect, test, vi } from 'vitest';
import { Vector3 } from 'three';

vi.mock('../src/core/assets', () => ({ model: async () => ({ scene: { traverse() {} } }), noise: async () => null }));

/** Shapes one order after the other, as the real worker does, and stops for good when told to. */
class SlowWorker extends EventTarget {
  private queue = Promise.resolve();
  private stopped = false;
  terminate() {
    this.stopped = true;
  }
  postMessage({ radius, rocks }: { radius: number; rocks: Float32Array }) {
    this.queue = this.queue.then(async () => {
      await new Promise((r) => setTimeout(r, 20));
      if (this.stopped) return;
      const v = new Float32Array(9);
      const data = { position: v, normal: v, hug: new Float32Array(3), index: new Uint32Array([0, 1, 2]), shade: new Float32Array(8), shadeSize: [1, 1], skyline: new Float32Array(1), reach: radius, heights: new Float32Array(rocks.length / 3) };
      this.dispatchEvent(new MessageEvent('message', { data }));
    });
  }
}

test('landing elsewhere before the first ground is ready shapes the right world', async () => {
  vi.stubGlobal('Worker', SlowWorker);
  vi.stubGlobal('innerWidth', 1440);
  vi.stubGlobal('innerHeight', 860);
  const { Ground } = await import('../src/solar/ground');
  const { WORLDS } = await import('../src/solar/worlds');
  const ground = new Ground();
  const tone = new Vector3(1, 1, 1);
  void ground.build('mercury', 1, 0, 50, tone);
  await ground.build('venus', 2, 0, 50, tone);
  expect(ground.isBuilt('venus')).toBe(true);
  // the stand-in worker sends the size of the world it was asked for as the reach of the ground
  expect(Math.exp(ground.uniforms.uShadeSpan!.value as number) / 2 / 1000).toBeCloseTo(WORLDS.venus.radius, 0);
});
