import { describe, expect, it } from 'vitest';
import { AU_KM, C_KM_S, earthSunAu, moonKm, saturnAu, voyager1Au } from '../src/core/ephemeris';

const at = (iso: string) => new Date(iso);

describe('distances for a given date', () => {
  it('Sun: perihelion and aphelion', () => {
    expect(earthSunAu(at('2027-01-03T03:00Z'))).toBeCloseTo(0.9833, 3);
    expect(earthSunAu(at('2026-07-06T17:00Z'))).toBeCloseTo(1.0166, 3);
  });
  it('Moon: stays inside its real range all year', () => {
    for (let d = 0; d < 365; d++) {
      const km = moonKm(new Date(Date.UTC(2026, 0, 1) + d * 864e5));
      expect(km).toBeGreaterThan(355_500);
      expect(km).toBeLessThan(407_500);
    }
  });
  it('Moon: Meeus example 47.a, 12 April 1992', () => {
    expect(Math.abs(moonKm(at('1992-04-12T00:00Z')) - 368_409.7)).toBeLessThan(400);
  });
  it('Saturn: 898 million miles on the day Cassini photographed Earth', () => {
    expect(Math.abs(saturnAu(at('2013-07-19T21:27Z')) - (898e6 * 1.609344) / AU_KM)).toBeLessThan(0.08);
  });
  it('Voyager 1: one light-day from Earth on 18 November 2026', () => {
    const lightDay = (C_KM_S * 86_400) / AU_KM;
    expect(Math.abs(voyager1Au(at('2026-11-18T10:16Z')) - lightDay)).toBeLessThan(0.1);
  });
});
