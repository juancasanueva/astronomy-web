// Walks through the page the way a visitor would and reports what does not hold. Usage: node tools/walk.mjs <url> [out_dir]
import { check, clean, finish, intercept, launch, listen, open as openAt, refuse, settle, text, wait } from './visitor.mjs';

const [url, out] = process.argv.slice(2);
const open = (browser, hash = '', before) => openAt(browser, url + hash, before);
const ready = (page) => page.waitForFunction(() => document.querySelector('.loading.done') && !document.querySelector('.hud').hidden, { timeout: 40000 });
const shown = (page) =>
  page.$$eval('.beat', (all) => all.filter((b) => getComputedStyle(b).visibility === 'visible' && b.classList.contains('on')).map((b) => b.closest('.chapter').id).join());
const shot = (page, name) => out && page.screenshot({ path: `${out}/walk-${name}.jpg`, type: 'jpeg', quality: 85 });
const fallback = (page) =>
  page.waitForFunction(() => {
    const style = (e) => getComputedStyle(e);
    return style(document.querySelector('.loading')).display === 'none' && [...document.querySelectorAll('.beat')].every((b) => style(b).visibility === 'visible' && style(b).opacity === '1');
  }, { timeout: 20000 }).then(() => true, () => false);

async function visit() {
  const browser = await launch();
  const t0 = Date.now();
  const page = await open(browser, '', listen);
  await ready(page);
  console.log('     first scene after', Date.now() - t0, 'ms');
  await wait(900);
  check('opens on the observatory', (await shown(page)) === 'observatory', await shown(page));
  await page.mouse.move(700, 400);
  for (let i = 0; i < 12; i++) {
    await page.mouse.wheel({ deltaY: 420 });
    await wait(60);
  }
  await wait(1600);
  check('the wheel scrolls', (await page.evaluate(() => scrollY)) > 2000);
  const links = await page.$$('.spectrum a');
  check('one line in the spectrum per chapter', links.length === 12);
  await links[7].click();
  await wait(2600);
  check('a spectrum line jumps to its chapter', (await shown(page)) === 'blackhole', await shown(page));
  check('and marks it as current', await page.$eval('.spectrum a[href="#blackhole"]', (a) => a.getAttribute('aria-current') === 'step'));
  check('and updates the address', page.url().endsWith('#blackhole'));
  await links[5].click();
  await wait(2600);
  await page.type('#year', '1984');
  await page.keyboard.press('Enter');
  await wait(3400);
  const found = await text(page, '.birth__result');
  check('a birth year finds a star', /light-years/.test(found) && /1984/.test(found), found.slice(0, 130));
  const light = Number.parseFloat(await text(page, '.hud__value'));
  const since = new Date().getFullYear() - 1984;
  check('the counter shows the age of that light', light > since - 1.1 && light < since + 1.1, `${light} years`);
  check('the star is circled', await page.$eval('.ink', (e) => e.classList.contains('drawn')));
  await shot(page, 'star');
  await page.$eval('#year', (e) => (e.value = ''));
  await page.type('#year', '3000');
  await page.keyboard.press('Enter');
  await wait(300);
  const refused = await text(page, '.birth__result');
  check('an impossible year gets an explanation', refused.length > 10 && !/light-years away/.test(refused), refused.slice(0, 130));
  await page.click('.sound');
  await wait(400);
  check('the sound button says it is on', await page.$eval('.sound', (b) => b.getAttribute('aria-pressed') === 'true' && /is on/.test(b.textContent)));
  const running = await page.evaluate(() => heard.state);
  await page.click('.sound');
  await wait(2000);
  const resting = await page.evaluate(() => heard.state);
  await page.click('.sound');
  await wait(400);
  const again = await page.evaluate(() => heard.state);
  check('the audio engine rests while the sound is off', [running, resting, again].join() === 'running,suspended,running', [running, resting, again].join());
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await wait(1800);
  check('the credits come into view', await page.$eval('.credits', (e) => e.getBoundingClientRect().top < innerHeight));
  await shot(page, 'credits');
  check('nothing overflows sideways', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  clean(page, 'during a visit');
  await browser.close();
}

/** Both pages are one site: the same header, a menu of everything, and sound that goes along. */
async function crossing() {
  const browser = await launch();
  const page = await open(browser, '', listen);
  await ready(page);
  const header = () => page.$$eval('.site a:not([aria-hidden]), .site button', (all) => all.map((e) => [e.textContent, Math.round(e.getBoundingClientRect().x), Math.round(e.getBoundingClientRect().y)].join(' ')).join('; '));
  const current = () => text(page, '.site__pages [aria-current="page"]');
  const before = await header();
  check('the header says which page this is', (await current()) === 'Back in time', before);
  await page.click('.sound');
  await page.click('.site__menu');
  await wait(400);
  check('the menu opens over the page', await page.$eval('.menu', (m) => m.open && m.contains(document.activeElement) && m.scrollWidth <= innerWidth));
  await page.mouse.wheel({ deltaY: 900 });
  await wait(500);
  check('and the page behind it stays where it is', (await page.evaluate(() => scrollY)) < 5);
  await page.keyboard.press('Escape');
  await wait(300);
  check('Escape closes it and gives the keyboard back', await page.evaluate(() => !document.querySelector('.menu').open && document.activeElement.className === 'site__menu'));
  await page.evaluateOnNewDocument(() => addEventListener('pagereveal', (e) => (window.blended = !!e.viewTransition)));
  await page.click('.site__menu');
  await Promise.all([page.waitForNavigation(), page.$$eval('.menu a', (all) => all.find((a) => a.textContent === 'Titan').click())]);
  check('one page blends into the other', await page.evaluate(() => window.blended));
  await page.waitForFunction(() => document.querySelector('.world.on')?.id === 'titan', { timeout: 30000 });
  check('it leads to any world on the other page', page.url().endsWith('solar-system.html#titan'), page.url());
  check('where the header has not moved', (await header()).replace('Sound is on', 'Sound is off') === before && (await current()) === 'Solar system', await header());
  check('and the sound plays on', await page.waitForFunction(() => document.querySelector('.sound').getAttribute('aria-pressed') === 'true' && heard.state === 'running', { timeout: 4000 }).then(() => true, () => false));
  await page.click('.site__menu');
  await wait(300);
  check('the menu shows where one is', (await text(page, '.menu li [aria-current]')) === 'Titan');
  await page.keyboard.press('Escape');
  await wait(300);
  check('and closing it does not leave the world', await page.evaluate(() => document.querySelector('.world.on')?.id === 'titan'));
  await page.click('.site__menu');
  await page.$$eval('.menu a', (all) => all.find((a) => a.textContent === 'Mars').click());
  check('a world on the same page is a flight away', await page.waitForFunction(() => document.querySelector('.world.on')?.id === 'mars', { timeout: 20000 }).then(() => true, () => false), page.url());
  await page.click('.site__menu');
  await page.click('.menu__foot a');
  await wait(400);
  check('what is real can be read from anywhere', await page.$eval('.credits', (d) => d.open));
  await page.keyboard.press('Escape');
  await page.click('.site__menu');
  await Promise.all([page.waitForNavigation(), page.$$eval('.menu ol a', (all) => all.find((a) => /^Andromeda/.test(a.textContent)).click())]);
  await ready(page);
  await wait(1200);
  check('and every stop of the journey is there too', (await shown(page)) === 'andromeda', await shown(page));
  clean(page, 'between the pages');
  await browser.close();
}

async function deepLink() {
  const browser = await launch();
  const page = await open(browser, '#andromeda');
  await ready(page);
  await wait(1500);
  check('a link to a chapter opens there', (await shown(page)) === 'andromeda', await shown(page));
  clean(page, 'from a deep link');
  await browser.close();
}

async function calm() {
  const browser = await launch();
  const page = await open(browser, '', (p) => p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]));
  await ready(page);
  await wait(500);
  await (await page.$$('.spectrum a'))[3].click();
  await wait(1500);
  check('reduced motion still reaches the chapters', (await shown(page)) === 'saturn', await shown(page));
  clean(page, 'with reduced motion');
  await browser.close();
}

async function withoutWebGL() {
  const browser = await launch();
  const page = await open(browser, '', (p) => p.evaluateOnNewDocument(() => (HTMLCanvasElement.prototype.getContext = () => null)));
  await wait(900);
  const state = await page.evaluate(() => {
    const beats = [...document.querySelectorAll('.beat')];
    const style = (e) => getComputedStyle(e);
    return {
      readable: beats.every((b) => style(b).visibility === 'visible' && style(b).opacity === '1'),
      apart: beats.every((b, i) => !i || b.getBoundingClientRect().top >= beats[i - 1].getBoundingClientRect().bottom - 1),
      cover: style(document.querySelector('.loading')).display,
    };
  });
  check('without WebGL every line is readable and none sits on another', state.readable && state.apart && state.cover === 'none', JSON.stringify(state));
  await shot(page, 'nogl');
  await browser.close();
}

async function brokenScene() {
  const browser = await launch();
  const page = await open(browser, '', intercept(/^\/(models|tex|data)\//, refuse));
  check('when the first scene cannot load, the text shows', await fallback(page));
  await page.mouse.move(700, 400);
  for (let i = 0; i < 8; i++) {
    await page.mouse.wheel({ deltaY: 400 });
    await wait(60);
  }
  await wait(600);
  check('when the first scene cannot load, the text still scrolls', (await page.evaluate(() => scrollY)) > 1000);
  await page.$eval('.skip', (a) => a.click());
  await wait(300);
  const top = await page.$eval('#moon', (e) => Math.round(e.getBoundingClientRect().top));
  check('and its links still work', Math.abs(top) < 5, `chapter top at ${top}px`);
  await browser.close();
}

async function brokenCode() {
  const browser = await launch();
  const page = await open(browser, '', intercept(/main\.ts$|assets\/index-.*\.js$/, refuse));
  check('when the code cannot load, the text shows', await fallback(page));
  await page.click('.site__menu');
  await wait(300);
  await page.$$eval('.menu ol a', (all) => all.find((a) => /^Andromeda/.test(a.textContent)).click());
  await wait(300);
  check('and the menu still works', await page.evaluate(() => !document.querySelector('.menu').open && Math.abs(document.querySelector('#andromeda').getBoundingClientRect().top) < 5));
  await browser.close();
}

async function stalledScene() {
  const browser = await launch();
  const page = await open(browser, '', async (p) => {
    await intercept(/^\/models\//, () => {})(p);
    // The page waits up to a minute for the first scene: make that minute short.
    await p.evaluateOnNewDocument(() => {
      const real = window.setTimeout;
      window.setTimeout = (f, ms, ...rest) => real(f, ms >= 30000 ? 1500 : ms, ...rest);
    });
  });
  check('when the first scene never arrives, the text shows', await fallback(page));
  await browser.close();
}

async function brokenBirthday() {
  const browser = await launch();
  let online = false;
  const page = await open(browser, '#birthday', intercept(/near-stars/, (r) => (online ? r.continue() : r.abort())));
  await ready(page);
  await wait(1500);
  await page.type('#year', '1984');
  await wait(600);
  const said = await text(page, '.birth__result');
  check('when the star list cannot load, the form says so', /try again/i.test(said), said);
  online = true;
  await page.keyboard.press('Enter');
  await wait(1200);
  const then = await text(page, '.birth__result');
  check('and trying again works once the connection is back', /light-years away/.test(then), then.slice(0, 60));
  await browser.close();
}

await Promise.all([visit(), crossing(), deepLink(), calm(), withoutWebGL(), brokenScene(), brokenCode(), stalledScene(), brokenBirthday()].map(settle));
finish();
