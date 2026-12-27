// Explores Near Light the way a visitor would and reports what does not hold. Usage: node tools/explore.mjs <page_url> [out_dir [part ...]]
import { check, clean, finish, intercept, launch, listen, open as openAt, refuse, settle, text, wait } from './visitor.mjs';

const [url, out] = process.argv.slice(2);
// `?shoot` lets this script read the state of the page in a production build too
const open = (browser, hash = '', before) => openAt(browser, `${url}?shoot${hash}`, before);
const ready = (page) => page.waitForFunction(() => document.querySelector('.loading.done') && !document.querySelector('.deck').hidden, { timeout: 40000 });
const shot = (page, name) => out && page.screenshot({ path: `${out}/explore-${name}.jpg`, type: 'jpeg', quality: 85 });
const card = (page) => page.$$eval('.world.on', (all) => all.map((c) => c.id).join());
const arrive = (page, id) => page.waitForFunction((id) => document.querySelector('.world.on')?.id === id, { timeout: 25000 }, id).then(() => true, () => false);
const press = (page, selector) => page.evaluate((s) => [...document.querySelectorAll(`.world.on ${s}`)].find((b) => b.offsetParent).click(), selector);
const state = (page) => page.evaluate(() => ({ az: system.rig.az, el: system.rig.el, height: system.rig.wanted, date: document.querySelector('.time input[type=date]').value, stand: system.stand && { up: system.stand.leap.height } }));
const still = (p) => p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
const touch = (p) => p.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, hasTouch: true, isMobile: true });

async function visit() {
  const browser = await launch();
  const t0 = Date.now();
  const page = await open(browser);
  await ready(page);
  console.log('     first sight after', Date.now() - t0, 'ms');
  check('opens on the whole system', await arrive(page, 'all'));
  await page.keyboard.press('Tab');
  check('the first press of Tab offers the list of worlds', await page.evaluate(() => document.activeElement.className === 'skip'));
  check('one stop in the list for every planet, the Sun and Voyager 1', (await page.$$('.rail a')).length === 13);
  await page.click('.rail a[data-id="jupiter"]');
  await wait(900);
  const said = await text(page, '.trip');
  check('a trip says how long light would need', /Light would need .+ for this trip/.test(said), said);
  check('and ends at Jupiter', await arrive(page, 'jupiter'), await card(page));
  check('which is marked in the list and in the address', page.url().endsWith('#jupiter') && (await page.$eval('.rail a[data-id="jupiter"]', (a) => a.getAttribute('aria-current') === 'location')));
  const before = await state(page);
  await page.mouse.move(900, 400);
  await page.mouse.down();
  await page.mouse.move(1100, 420, { steps: 6 });
  await page.mouse.up();
  await page.mouse.wheel({ deltaY: -300 });
  await wait(500);
  const after = await state(page);
  check('dragging turns the view', Math.abs(after.az - before.az) > 0.05, (after.az - before.az).toFixed(2));
  check('scrolling moves closer', after.height < before.height * 0.8, (after.height / before.height).toFixed(2));
  await page.keyboard.press('ArrowRight');
  check('the arrow keys go to the next world', await arrive(page, 'saturn'), await card(page));
  await page.focus('.world.on .family a[href="#titan"]');
  await page.keyboard.press('Enter');
  check('a moon is one click away', await arrive(page, 'titan'), await card(page));
  check('and the keyboard arrives there too', await page.evaluate(() => document.activeElement.closest('#titan .family') && document.activeElement.textContent === 'Titan'));
  await page.keyboard.press('Escape');
  check('Escape pulls back to the whole system', await arrive(page, 'all'), await card(page));
  await wait(600);
  const label = await page.$$eval('.mark.on', (all) => all.map((m) => ({ name: m.textContent, box: m.getBoundingClientRect().toJSON() })).find((m) => m.name !== 'Sun'));
  check('names float beside the worlds', !!label, label?.name);
  await page.mouse.click(label.box.x + label.box.width / 2, label.box.y + label.box.height / 2);
  await wait(400);
  check('and clicking one flies there', new RegExp(label.name.slice(0, 4), 'i').test(page.url()), page.url().split('#')[1]);
  check('nothing overflows sideways', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  clean(page, 'during a visit');
  await browser.close();
}

async function time() {
  const browser = await launch();
  const page = await open(browser, '#earth', listen);
  await ready(page);
  await arrive(page, 'earth');
  const today = (await state(page)).date;
  // key by key: the box says something new after every one of them
  const day = await (await page.$('.time input[type=date]')).boundingBox();
  await page.mouse.click(day.x + 12, day.y + day.height / 2);
  for (const key of '07201969') {
    await page.keyboard.press(key);
    await wait(60);
  }
  await wait(500);
  check('a date can be typed', (await state(page)).date === '1969-07-20', (await state(page)).date);
  check('and the way back to now appears', await page.$eval('.time__now', (b) => !b.hidden));
  await page.click('.time__now');
  await wait(400);
  check('which works', (await state(page)).date === today);
  const slide = (level) => page.$eval('.time input[type=range]', (i, level) => {
    i.value = level;
    i.dispatchEvent(new Event('input', { bubbles: true }));
  }, level);
  await page.click('.rail a[data-id="jupiter"]');
  await arrive(page, 'jupiter');
  await page.click('.sound');
  await wait(400);
  check('the sound button says it is on', await page.$eval('.sound', (b) => b.getAttribute('aria-pressed') === 'true' && /is on/.test(b.textContent)), await text(page, '.note'));
  await page.evaluate(() => {
    window.rung = {};
    const real = Element.prototype.animate;
    Element.prototype.animate = function (...a) {
      if (this.classList.contains('mark')) rung[this.textContent] = (rung[this.textContent] ?? 0) + 1;
      return real.apply(this, a);
    };
  });
  await slide(5);
  const paced = await text(page, '.time__pace');
  await wait(15_000);
  const rung = await page.evaluate(() => rung);
  check('at a day a second the moons ring in their rhythm', rung.Io >= 7 && rung.Io <= 9 && rung.Europa >= 3 && rung.Europa <= 5 && rung.Ganymede >= 1 && rung.Ganymede <= 3, `${paced}: ${JSON.stringify(rung)}`);
  await slide(0);
  const running = await page.evaluate(() => heard.state);
  await page.click('.sound');
  await wait(1700);
  const resting = await page.evaluate(() => heard.state);
  check('the audio engine rests while the sound is off', running === 'running' && resting === 'suspended', [running, resting].join());
  await page.evaluate(() => document.querySelector('#jupiter .moment').click());
  await wait(900);
  const then = await state(page);
  check('a famous moment sets the clock', then.date === '2015-01-24', then.date);
  await shot(page, 'moment');
  await page.evaluate(() => document.querySelector('#jupiter .moment').click());
  await wait(400);
  check('and pressing it again returns to today', (await state(page)).date === today);
  const at = (when, id) => page.evaluate((when, id) => (system.clock.visit(new Date(when)), go(id, true)), when, id).then(() => wait(700));
  await at('1850-06-01', 'voyager1');
  check('before 1977 there is no Voyager', /not left yet/.test(await text(page, '#voyager1 .far')) && !(await page.evaluate(() => system.marks.find((m) => m.id === 'voyager1').shown)), await text(page, '#voyager1 .far'));
  await at('1990-02-14', 'voyager1');
  check('and later there is', /kilometres from Earth/.test(await text(page, '#voyager1 .far')) && (await page.evaluate(() => system.marks.find((m) => m.id === 'voyager1').shown)), await text(page, '#voyager1 .far'));
  clean(page, 'while time runs');
  await browser.close();
}

async function ground() {
  const browser = await launch();
  const page = await open(browser, '#moon');
  await ready(page);
  await arrive(page, 'moon');
  await press(page, '.land');
  const down = await page.waitForFunction(() => document.documentElement.classList.contains('landed'), { timeout: 20000 }).then(() => true, () => false);
  check('the Moon can be landed on', down);
  await wait(800);
  await shot(page, 'moon');
  await press(page, '.jump');
  await wait(900);
  const up = (await state(page)).stand?.up;
  const said = await text(page, '#moon .air');
  check('a jump lifts the visitor', up > 1.5 && up < 3, `${up?.toFixed(2)} m: ${said}`);
  await wait(3400);
  check('and the Moon pulls them back within four seconds', (await state(page)).stand?.up === 0);
  await page.keyboard.press('Space');
  check('the space bar jumps too', await page.waitForFunction(() => system.stand.leap.height > 0.8, { timeout: 3000 }).then(() => true, () => false));
  check('the keyboard is on the ground too', await page.evaluate(() => document.activeElement.className === 'jump'));
  await press(page, '.leave');
  await wait(3500);
  check('taking off returns to orbit', !(await state(page)).stand && (await card(page)) === 'moon');
  check('and leaves the keyboard where one can land again', await page.evaluate(() => document.activeElement.className === 'land'));
  await page.click('.rail a[data-id="venus"]');
  await arrive(page, 'venus');
  await press(page, '.veil');
  await wait(1800);
  check('the clouds of Venus can be lifted', await page.evaluate(() => system.veil < 0.1 && document.querySelector('.veil').getAttribute('aria-pressed') === 'true'));
  await page.keyboard.press('Escape');
  await arrive(page, 'all');
  await page.click('.about');
  await wait(300);
  check('what is real is one click away', await page.$eval('.credits', (d) => d.open && d.getBoundingClientRect().height > 500));
  await shot(page, 'credits');
  await page.keyboard.press('Escape');
  await wait(200);
  check('and Escape closes it', await page.$eval('.credits', (d) => !d.open));
  clean(page, 'on the ground');
  await browser.close();
}

async function phone() {
  const browser = await launch();
  const page = await open(browser, '#saturn', touch);
  await ready(page);
  await arrive(page, 'saturn');
  const before = await state(page);
  const client = await page.createCDPSession();
  const fingers = (type, ...at) => client.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([x, y], id) => ({ x, y, id })) });
  await fingers('touchStart', [150, 250]);
  for (let i = 1; i < 7; i++) await fingers('touchMove', [150 + i * 15, 250]);
  await fingers('touchEnd');
  await wait(300);
  const turned = await state(page);
  check('one finger turns the view', Math.abs(turned.az - before.az) > 0.04, (turned.az - before.az).toFixed(2));
  await fingers('touchStart', [170, 250], [210, 250]);
  for (let i = 1; i < 9; i++) await fingers('touchMove', [170 - i * 8, 250], [210 + i * 8, 250]);
  await fingers('touchEnd');
  await wait(300);
  const near = await state(page);
  check('two fingers zoom', near.height < turned.height * 0.6, (near.height / turned.height).toFixed(2));
  const layout = await page.evaluate(() => {
    const box = (q) => document.querySelector(q).getBoundingClientRect();
    return { wide: document.documentElement.scrollWidth, apart: box('.world.on').bottom <= box('.time').top + 1, top: box('.world.on').top, small: [...document.querySelectorAll('.world.on button, .world.on a, .deck a, .deck input, .site a, .site button')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 24).map((e) => e.textContent) };
  });
  check('on a phone the words stay clear of the controls', layout.wide <= 390 && layout.apart && layout.top > 40, JSON.stringify(layout));
  check('and everything is large enough to touch', !layout.small.length, layout.small.join());
  await shot(page, 'phone');
  // names float over the picture: a drag may start on one of them, a tap flies there
  await page.keyboard.press('Escape');
  await arrive(page, 'all');
  const sun = () => page.$eval('.mark[data-id="sun"]', (m) => ((b) => [b.x + b.width / 2, b.y + b.height / 2])(m.getBoundingClientRect()));
  await page.waitForSelector('.mark.on[data-id="sun"]', { timeout: 20000 });
  await wait(1500);
  const [x, y] = await sun();
  const whole = await state(page);
  await fingers('touchStart', [x, y]);
  for (let i = 1; i < 7; i++) await fingers('touchMove', [x - i * 9, y]);
  await fingers('touchEnd');
  await wait(1000);
  const swung = (await state(page)).az - whole.az;
  check('a drag may start on a floating name', Math.abs(swung) > 0.03 && (await card(page)) === 'all', swung.toFixed(2));
  await fingers('touchStart', await sun());
  await fingers('touchEnd');
  check('and a tap on the name flies there', await arrive(page, 'sun'), await card(page));
  clean(page, 'on a phone');
  await browser.close();
}

/** The names beside the worlds, under a mouse. */
async function names() {
  const browser = await launch();
  const page = await open(browser);
  await ready(page);
  await arrive(page, 'all');
  await page.evaluate(() => system.clock.visit(new Date('2026-12-27T12:00:00Z')));
  await wait(1200);
  const seen = (not) => page.$$eval('.mark.on', (all, not) => all.map((m) => ((b) => ({ id: m.dataset.id, x: b.x + b.width / 2, y: b.y + b.height / 2 }))(m.getBoundingClientRect())).find((m) => m.id !== not && document.elementFromPoint(m.x, m.y)?.dataset.id === m.id), not);
  const name = await seen('sun');
  await page.mouse.click(name.x, name.y, { button: 'right' });
  await wait(500);
  check('the right mouse button does not fly anywhere', new URL(page.url()).hash === '', `${name.id}: ${page.url()}`);
  await page.mouse.click(name.x, name.y);
  check('the left one does', await arrive(page, name.id), name.id);
  await page.evaluate(() => go('moon', true));
  await arrive(page, 'moon');
  await wait(900);
  await press(page, '.land');
  let other;
  for (let i = 0; i < 40 && !other; i++) await wait(50), (other = await seen('moon'));
  if (other) await page.mouse.click(other.x, other.y);
  check('a name calls off a landing', !!other && (await arrive(page, other.id)) && !(await state(page)).stand, other?.id);
  clean(page, 'among the names');
  await browser.close();
}

async function calm() {
  const browser = await launch();
  const page = await open(browser, '#mars', still);
  await ready(page);
  await wait(600);
  await page.click('.rail a[data-id="neptune"]');
  await wait(700);
  check('with reduced motion a trip is a cut', (await card(page)) === 'neptune', await card(page));
  await page.click('.rail a[data-id="mars"]');
  await wait(700);
  await press(page, '.land');
  check('and so is a landing', await page.waitForFunction(() => document.documentElement.classList.contains('landed'), { timeout: 8000 }).then(() => true, () => false));
  // change of mind while the first ground is still being shaped
  await page.evaluate(() => go('mercury'));
  await wait(500);
  await page.evaluate(() => land('mercury'));
  await wait(300);
  await page.evaluate(() => (go('venus'), land('venus')));
  await page.waitForFunction(() => document.documentElement.classList.contains('landed'), { timeout: 15000 });
  const spot = await page.evaluate(() => {
    const { ground, stand } = system;
    const rocks = ground.group.children.filter((o) => o.isInstancedMesh);
    return { on: stand.id, built: ground.isBuilt('venus'), rocks: rocks.length, lost: rocks.filter((r) => !r.instanceMatrix.array.every(Number.isFinite)).length };
  });
  check('changing your mind about where to land leads to the right ground', spot.on === 'venus' && spot.built && spot.rocks > 1 && !spot.lost, JSON.stringify(spot));
  clean(page, 'with reduced motion');
  await browser.close();
}

/** Phones held sideways, small phones and pages enlarged to 200%. */
async function short() {
  const browser = await launch();
  // with reduced motion no card waits a little below its place
  const page = await open(browser, '#titania', still);
  await ready(page);
  await arrive(page, 'titania');
  for (const [width, height] of [[844, 390], [667, 375], [720, 430], [320, 568], [1280, 720]]) {
    await page.setViewport({ width, height });
    await page.evaluate(() => (document.querySelector('.world.on').scrollTop = 0));
    await wait(500);
    const out = await page.evaluate(() => {
      const bar = document.querySelector('.site__pages').getBoundingClientRect();
      const time = document.querySelector('.time').getBoundingClientRect();
      const meets = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
      return [...document.querySelectorAll('.world')].filter((c) => c.getBoundingClientRect().top < (bar.top + bar.bottom) / 2 + 8 || meets(c.getBoundingClientRect(), time)).map((c) => c.id);
    });
    const box = await page.$eval('.world.on', (c) => c.getBoundingClientRect().toJSON());
    await page.mouse.move(box.x + 60, box.y + 60);
    for (let i = 0; i < 6; i++) await page.mouse.wheel({ deltaY: 200 });
    await wait(500);
    const end = await page.$eval('.world.on', (c) => {
      const [a, b] = [c.getBoundingClientRect(), c.querySelector('.orbit').lastElementChild.getBoundingClientRect()];
      return { last: b.bottom <= a.bottom + 1 && b.top >= a.top, faded: c.classList.contains('more') };
    });
    check(`at ${width} by ${height} every card keeps to its place and can be read to the end`, !out.length && end.last && !end.faded, [out.join(), JSON.stringify(end)].join(' '));
  }
  await page.setViewport({ width: 844, height: 390 });
  await page.evaluate(() => land('titania'));
  await page.waitForFunction(() => document.documentElement.classList.contains('landed'), { timeout: 20000 });
  await wait(700);
  check('and the ways to jump and to leave are in view', await page.evaluate(() => ['.jump', '.leave'].every((q) => {
    const b = document.querySelector(`.world.on ${q}`).getBoundingClientRect();
    return document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.matches(q);
  })));
  await shot(page, 'short');
  clean(page, 'on short screens');
  await browser.close();
}

const readable = (page) =>
  page.waitForFunction(() => {
    const style = (e) => getComputedStyle(e);
    const words = [...document.querySelectorAll('.world, .ground, .credits')];
    const tops = [...document.querySelectorAll('.world')].map((w) => w.getBoundingClientRect());
    return style(document.querySelector('.loading')).display === 'none' && words.every((w) => style(w).visibility === 'visible' && style(w).opacity === '1' && w.offsetHeight > 0) &&
      tops.every((t, i) => !i || t.top >= tops[i - 1].bottom - 1) && document.documentElement.scrollHeight > 5000;
  }, { timeout: 20000 }).then(() => true, () => false);

async function without() {
  const browser = await launch();
  const noGL = await open(browser, '', (p) => p.evaluateOnNewDocument(() => (HTMLCanvasElement.prototype.getContext = () => null)));
  check('without WebGL every world can be read about', await readable(noGL));
  check('with its distance', /kilometres from Earth/.test(await text(noGL, '#saturn .far')), await text(noGL, '#saturn .far'));
  check('and nothing offers what cannot work', await noGL.$$eval('.skip, .land, .jump, .veil, .moment, .sound, .deck, .about', (all) => all.every((e) => !e.offsetParent && getComputedStyle(e).display === 'none' || !e.getClientRects().length)));
  const hidden = [];
  for (const id of ['mars', 'titan', 'real']) {
    await noGL.evaluate((id) => (location.hash = id), id);
    await wait(200);
    if (await noGL.evaluate((id) => (document.querySelector(`#${id} :is(h1, h2, h3)`) ?? document.getElementById(id)).getBoundingClientRect().top < document.querySelector('.site').getBoundingClientRect().bottom, id)) hidden.push(id);
  }
  check('and no link ends with its title under the header', !hidden.length, hidden.join());
  await shot(noGL, 'nogl');
  const noCode = await open(browser, '', intercept(/solar-system\.ts$|assets\/solar-system-.*\.js$/, refuse));
  check('the same when the code cannot load', await readable(noCode));
  const noScript = await open(browser, '', (p) => p.setJavaScriptEnabled(false));
  await noScript.setJavaScriptEnabled(true);
  check('and with scripts switched off', await readable(noScript));
  await browser.close();
}

async function missingMap() {
  const browser = await launch();
  const page = await open(browser, '#mars', intercept(/worlds\/jupiter/, refuse));
  await ready(page);
  await page.click('.rail a[data-id="jupiter"]');
  check('when one map cannot load, the trip still ends there', await arrive(page, 'jupiter'), await card(page));
  await page.click('.rail a[data-id="saturn"]');
  check('and the rest of the system goes on', await arrive(page, 'saturn'), await card(page));
  const landed = (p, ms) => p.waitForFunction(() => document.documentElement.classList.contains('landed'), { timeout: ms }).then(() => true, () => false);
  const poor = await open(browser, '#mercury', intercept(/worlds\/mercury|rocks\.glb/, refuse));
  await ready(poor);
  await arrive(poor, 'mercury');
  await press(poor, '.land');
  check('a world without its map, and without boulders, can still be landed on', await landed(poor, 20000));
  const stuck = await open(browser, '#moon', (p) => p.evaluateOnNewDocument(() => {
    const Real = Worker;
    window.Worker = class extends Real { constructor(url, o) { super(window.mended ? url : '/no-such-worker.js', o); } };
  }));
  await ready(stuck);
  await arrive(stuck, 'moon');
  await press(stuck, '.land');
  const told = await stuck.waitForFunction(() => document.querySelector('.note.on')?.textContent, { timeout: 15000 }).then((h) => h.jsonValue(), () => '');
  check('when the ground cannot be made, the page says so', /did not load/.test(told) && (await arrive(stuck, 'moon')), told);
  await stuck.evaluate(() => (window.mended = true));
  await press(stuck, '.land');
  check('and the next try works', await landed(stuck, 20000));
  await browser.close();
}

// Three at a time, so that each page still draws quickly. Name parts after the folder to run only those.
const parts = { visit, time, ground, phone, names, calm, short, without, missingMap };
const asked = process.argv.slice(4).filter((n) => parts[n]);
const queue = asked.length ? asked : Object.keys(parts);
await Promise.all([0, 1, 2].map(async () => {
  for (let n = queue.shift(); n; n = queue.shift()) await settle(parts[n]());
}));
finish();
