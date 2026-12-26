import { bestMonth, findBirthStar, type NearStar, whereToLook } from '../core/birthstar';

/** The birth-year form: finds the star, hands it to the page and inks the circle. */
export function birthForm(show: (star: NearStar) => void) {
  const form = document.querySelector<HTMLFormElement>('.birth')!;
  const input = form.querySelector('input')!;
  const out = document.querySelector<HTMLElement>('.birth__result')!;
  const ink = document.querySelector<SVGElement>('.ink')!;
  let timer = 0;

  const say = (title: string, ...lines: string[]) => {
    out.replaceChildren();
    if (title) {
      const h = document.createElement('h3');
      h.textContent = title;
      out.append(h);
    }
    for (const text of lines) {
      const p = document.createElement('p');
      p.textContent = text;
      out.append(p);
    }
  };

  const search = async (year: number) => {
    const list = await import('../data/near-stars.json').catch(() => undefined);
    if (!list) return say('', 'The list of stars did not load. Check your connection and try again.');
    const found = findBirthStar(list.default as NearStar[], year, new Date());
    clearTimeout(timer);
    ink.classList.remove('drawn');
    if (found.kind === 'out-of-range') return say('', 'Enter a year from 1905 to this one.');
    if (found.kind === 'too-young') return say('Still on its way', `No star is close enough yet. The first light from that year gets here around ${found.nextYear}, from Alpha Centauri.`);
    const { star, leftYear } = found;
    show(star);
    ink.querySelector('.ink__name')!.textContent = star.name;
    ink.querySelector('.ink__year')!.textContent = `light of ${leftYear}`;
    timer = window.setTimeout(() => ink.classList.add('drawn'), 1900);
    say(
      `${star.name}, in ${star.con}`,
      `It is ${star.ly.toFixed(1)} light-years away. The light reaching you tonight left in ${leftYear}.`,
      `Look for it on ${bestMonth(star.ra)} evenings, from ${whereToLook(star.dec)}.`,
    );
  };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    void search(Number.parseInt(input.value, 10));
  });
  input.addEventListener('input', () => {
    input.value = input.value.replace(/\D/g, '');
    if (input.value.length === 4) void search(Number(input.value));
  });
}
