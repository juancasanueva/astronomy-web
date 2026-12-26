import { AU_KM, auToSeconds, C_KM_S, earthSunAu, moonKm, saturnAu, voyager1Au } from '../core/ephemeris';
import { formatLookback, YEAR } from '../core/lookback';

const spoken = (s: number) => {
  if (s < 5400) return `${Math.round(s / 60)} minutes`;
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return `${h} hour${h > 1 ? 's' : ''}${m ? ` ${m} min` : ''}`;
};

/** Numbers worked out for the moment the page is opened. */
export function liveNumbers(now = new Date()) {
  const moon = moonKm(now) / C_KM_S;
  const sun = auToSeconds(earthSunAu(now));
  const saturn = auToSeconds(saturnAu(now));
  const voyagerAu = voyager1Au(now);
  const voyager = auToSeconds(voyagerAu);
  const set = (key: string, text: string) =>
    document.querySelectorAll(`[data-live="${key}"]`).forEach((el) => {
      if (el.textContent !== text) el.textContent = text;
    });
  set('moon', moon.toFixed(2));
  set('sun', spoken(sun));
  set('saturn', spoken(saturn));
  set('voyager', `${((voyagerAu * AU_KM) / 1e9).toFixed(1)} billion`);

  const opened = performance.now();
  let shown = 0;
  const marks: [number, string, string][] = [
    [moon, 'the Moon', 'the Moon'],
    [sun, 'the distance of the Sun', 'the Sun'],
    [saturn, 'the distance of Saturn', 'Saturn'],
    [voyager, 'Voyager 1', 'Voyager 1'],
  ];
  return {
    /** Seconds of lookback for each chapter, in page order. */
    lookbacks: [0, moon, sun, saturn, voyager, 36.7 * YEAR, 6500 * YEAR, 26_670 * YEAR, 2.5e6 * YEAR, 13.79e9 * YEAR, 13.8e9 * YEAR, 0],
    tick(t: number) {
      if (t - shown < 500) return;
      shown = t;
      const s = (t - opened) / 1000;
      const f = formatLookback(s);
      set('since', s < 59.5 ? `${Math.round(s)} seconds` : `${f.value} ${f.unit}`);
      const km = s * C_KM_S;
      set('gone', km < 1e9 ? `${Math.round(km / 1e6)} million` : `${(km / 1e9).toFixed(2)} billion`);
      const next = marks.findIndex(([d]) => s < d);
      const ahead = marks[next];
      const behind = marks[next < 0 ? marks.length - 1 : next - 1];
      const wait = ahead ? ahead[0] - s : 0;
      const eta = wait < 90 ? `${Math.ceil(wait)} seconds` : spoken(wait);
      set('passed', `${behind ? `It has already passed ${behind[2]}` : 'It is on its way'}${ahead ? `, and it reaches ${ahead[1]} in ${eta}` : ''}.`);
    },
  };
}
