import { describe, expect, it } from 'vitest';
import { locate, type Span } from '../src/core/timeline';

const spans: Span[] = [
  { start: 0, end: 200 },
  { start: 200, end: 500 },
  { start: 500, end: 700 },
];

describe('locate', () => {
  it('finds the chapter and its local progress', () => {
    expect(locate(spans, 0, 40)).toMatchObject({ index: 0, local: 0 });
    expect(locate(spans, 350, 40)).toMatchObject({ index: 1, local: 0.5 });
    expect(locate(spans, 700, 40)).toMatchObject({ index: 2, local: 1 });
  });
  it('clamps outside the page', () => {
    expect(locate(spans, -50, 40)).toMatchObject({ index: 0, local: 0 });
    expect(locate(spans, 9999, 40)).toMatchObject({ index: 2, local: 1 });
  });
  it('warps only around the joins, never at the ends of the page', () => {
    expect(locate(spans, 200, 40).warp).toBeCloseTo(1, 5);
    expect(locate(spans, 180, 40).warp).toBeGreaterThan(0);
    expect(locate(spans, 350, 40).warp).toBe(0);
    expect(locate(spans, 0, 40).warp).toBe(0);
    expect(locate(spans, 700, 40).warp).toBe(0);
  });
});
