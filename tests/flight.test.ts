import { describe, expect, it } from 'vitest';
import { Voyage } from '../src/solar/flight';

const steps = (v: Voyage, n = 400) => Array.from({ length: n + 1 }, (_, i) => v.at(i / n));

describe('a voyage between two worlds', () => {
  it('starts and ends exactly where it should, from a spacecraft to a planet', () => {
    const v = new Voyage(0.02, 260_000, 2.6e10);
    expect(v.at(0).along).toBeCloseTo(0, 9);
    expect(v.at(0).height / 0.02).toBeCloseTo(1, 6);
    expect(1 - v.at(1).along).toBeLessThan(1e-9);
    expect(v.at(1).height / 260_000).toBeCloseTo(1, 6);
  });
  it('pulls back until both worlds are in view, then dives', () => {
    const v = new Voyage(20_000, 260_000, 6e8);
    const heights = steps(v).map((p) => p.height);
    const top = Math.max(...heights);
    expect(top).toBeGreaterThan(2e8);
    expect(top).toBeLessThan(3e9);
    const peak = heights.indexOf(top);
    expect(peak).toBeGreaterThan(80);
    expect(peak).toBeLessThan(320);
  });
  it('never doubles back', () => {
    const p = steps(new Voyage(20_000, 260_000, 6e8));
    for (let i = 1; i < p.length; i++) expect(p[i]!.along).toBeGreaterThanOrEqual(p[i - 1]!.along);
  });
  it('looks equally fast all the way: no frame changes the view much more than another', () => {
    const p = steps(new Voyage(20_000, 260_000, 6e8), 600);
    const change = p.slice(1).map((q, i) => Math.hypot(Math.log(q.height / p[i]!.height), ((q.along - p[i]!.along) * 6e8) / q.height));
    expect(Math.max(...change)).toBeLessThan(0.08);
  });
  it('is a plain zoom when the target stays the same', () => {
    const v = new Voyage(1000, 8000, 0);
    expect(v.at(0.5).height).toBeCloseTo(Math.sqrt(1000 * 8000), 0);
    expect(v.at(0.5).along).toBe(1);
  });
  it('takes longer for longer trips, within reason', () => {
    const hop = new Voyage(7000, 7000, 400_000).seconds;
    const haul = new Voyage(20_000, 260_000, 6e8).seconds;
    const far = new Voyage(0.02, 260_000, 2.6e10).seconds;
    expect(hop).toBeGreaterThan(1.4);
    expect(haul).toBeGreaterThan(hop);
    expect(far).toBeLessThan(9);
  });
});
