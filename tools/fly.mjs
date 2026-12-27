// Screenshots of any world. Usage: node tools/fly.mjs <page_url> <out_dir> [WxH] jupiter saturn:2.5 io@2026-12-27T10:00Z ...
// `saturn!` presses the button that jumps to a famous moment.
// `europa^` lands there. On the ground the numbers are the width of the view and the turn, both in degrees.
// A number after the colon is the distance in radii, after a second colon a turn in degrees. `all` is the whole system.
import puppeteer from 'puppeteer-core';

const [url, out, ...rest] = process.argv.slice(2);
const size = /^\d+x\d+$/.test(rest[0] ?? '') ? rest.shift() : '1600x900';
const [width, height] = size.split('x').map(Number);
const browser = await puppeteer.launch({
  executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium',
  headless: true,
  args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--enable-gpu', '--hide-scrollbars', '--no-first-run'],
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const page = await browser.newPage();
await page.setViewport({ width, height, deviceScaleFactor: 1, hasTouch: width < 700, isMobile: width < 700 });
const said = new Set();
const report = (kind, text) => {
  if (said.has(text)) return;
  said.add(text);
  console.log(`[${kind}]`, text.slice(0, 1800));
};
page.on('console', (m) => ['error', 'warn'].includes(m.type()) && report(m.type(), m.text()));
page.on('pageerror', (e) => report('pageerror', String(e)));
await page.goto(`${url}?shoot#earth`, { waitUntil: 'load' });
await page.waitForFunction(() => document.querySelector('.loading.done') || document.documentElement.classList.contains('no-gl'), { timeout: 25000 });
if (await page.evaluate(() => document.documentElement.classList.contains('no-gl'))) {
  console.log('FAIL the page fell back to text');
  await browser.close();
  process.exit(1);
}
await page.evaluate(() => (world.frozen = true));
for (const shot of rest) {
  const [spec, date] = shot.split('@');
  const [name, far, turn, lift] = spec.split(':');
  const id = name.replace(/[!^]/, '');
  try {
    await page.evaluate(async (id, far, turn, lift, date, moment, down) => {
      if (date) system.clock.days = (new Date(date) - Date.UTC(2000, 0, 1, 12)) / 864e5;
      system.motion.set(system.clock.days);
      go(id, true);
      const focus = id === 'all' ? 'sun' : id;
      await system.globe(focus)?.approach();
      if (moment) document.querySelector(`#${id} .moment`).click();
      if (down) {
        land(id);
        const s = performance.now();
        while (!system.stand && performance.now() - s < 9000) await new Promise((r) => setTimeout(r, 50));
        if (far) system.stand.zoom(Number(far) / system.stand.fov);
        if (turn) system.stand.wanted.yaw += (Number(turn) * Math.PI) / 180;
        if (lift) system.stand.wanted.pitch = (Number(lift) * Math.PI) / 180;
        return;
      }
      if (far) system.rig.wanted = system.rig.height = Number(far) * (id === 'all' ? 149597870.7 : { ...system.globe(focus)?.world }.radius ?? 695700);
      if (turn) system.rig.az += (Number(turn) * Math.PI) / 180;
      if (lift) system.rig.el = (Number(lift) * Math.PI) / 180;
    }, id, far, turn, lift, date, name.endsWith('!'), name.endsWith('^'));
    await wait(1900);
    const ms = await page.evaluate(() => new Promise((res) => {
      let n = 0; const s = performance.now();
      const f = () => (++n < 24 ? requestAnimationFrame(f) : res(((performance.now() - s) / n).toFixed(1)));
      requestAnimationFrame(f);
    }));
    const file = `${out}/${width}-${spec.replaceAll(/[^\w-]/g, '_')}.jpg`;
    await page.screenshot({ path: file, type: 'jpeg', quality: 88 });
    console.log(file, `${ms} ms/frame`);
  } catch (e) {
    failed = true;
    console.log('FAIL', shot, String(e).slice(0, 300));
  }
}
await browser.close();
process.exit(failed ? 1 : 0);
