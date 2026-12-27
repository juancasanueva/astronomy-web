import { moonsOf, TOUR, WORLDS, type WorldId } from './solar/worlds.ts';

/** The two pages of the site. The build puts the same header and menu into both. */
export const PAGES = { old: 'index.html', near: 'solar-system.html' };

/** The chapters of Old Light, in page order, and how old their light is. */
export const STOPS: readonly [id: string, name: string, age: string][] = [
  ['observatory', 'Observatory', 'now'],
  ['moon', 'The Moon', '1.3 seconds ago'],
  ['sun', 'The Sun', '8 minutes ago'],
  ['saturn', 'Saturn', 'more than an hour ago'],
  ['voyager', 'Voyager 1', 'yesterday'],
  ['birthday', 'Your birthday star', 'your whole life ago'],
  ['pillars', 'The Pillars of Creation', '6,500 years ago'],
  ['blackhole', 'Sagittarius A*', '26,700 years ago'],
  ['andromeda', 'Andromeda', '2.5 million years ago'],
  ['unmaking', 'Before galaxies', 'billions of years ago'],
  ['firstlight', 'First light', '13.8 billion years ago'],
  ['home', 'Home', 'now again'],
];

/** The header and the menu for one of the pages. Links to the page itself are only a `#`, so it can follow them without loading again. */
export function header(page: keyof typeof PAGES): string {
  const [old, near] = page === 'old' ? ['', PAGES.near] : ['./', ''];
  const current = (of: typeof page) => (of === page ? ' aria-current="page"' : '');
  const world = (id: WorldId, ball = '') => `<a href="${near}#${id}">${ball}${WORLDS[id].name}</a>`;
  const ball = (id: string) => `<i class="ball ball--${id}"></i>`;
  return /* html */ `<header class="site">
      <a class="site__mark" href="${old}#observatory" tabindex="-1" aria-hidden="true"><svg viewBox="0 0 32 32"><path d="M16 3l2.2 10.8L29 16l-10.8 2.2L16 29l-2.2-10.8L3 16l10.8-2.2z" /><ellipse cx="16" cy="16" rx="14.5" ry="5" transform="rotate(-24 16 16)" /></svg></a>
      <nav class="site__pages" aria-label="Pages">
        <a href="${old}#observatory"${current('old')}>Back in time</a>
        <a href="${near}#all"${current('near')}>Solar system</a>
      </nav>
      <button class="sound" type="button" aria-label="Sound" aria-pressed="false"><span class="sound__bars" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span class="sound__text">Sound is off</span></button>
      <button class="site__menu" type="button" aria-haspopup="dialog">Menu</button>
    </header>
    <dialog class="menu" aria-label="Everywhere you can go" data-lenis-prevent>
      <button class="menu__close" type="button" autofocus>Close</button>
      <section>
        <h2><a href="${old}#observatory">Old Light</a></h2>
        <p>Back in time. Every stop is farther away, so its light is older.</p>
        <ol>
          ${STOPS.map(([id, name, age]) => `<li><a href="${old}#${id}">${name} <span>${age}</span></a></li>`).join('\n          ')}
        </ol>
      </section>
      <section>
        <h2><a href="${near}#all">Near Light</a></h2>
        <p>The solar system as it is right now. Fly to any world, and land on most of them.</p>
        <ul>
          <li><a href="${near}#all">${ball('all')}All of it</a></li>
          ${TOUR.map((id) => `<li>${[world(id, ball(id)), ...moonsOf(id).map((m) => world(m))].join(' ')}</li>`).join('\n          ')}
        </ul>
      </section>
      <p class="menu__foot"><a href="#real">What is real here</a></p>
    </dialog>
    <script>
      // Here and not with the rest of the code, so that the menu opens even when that cannot load.
      {
        const menu = document.querySelector('.menu');
        document.querySelector('.site__menu').addEventListener('click', () => menu.showModal());
        menu.addEventListener('click', (e) => (e.target === menu || e.target.closest('a, button')) && menu.close());
        menu.addEventListener('wheel', (e) => menu.scrollHeight <= menu.clientHeight && e.preventDefault(), { passive: false });
      }
    </script>`;
}
