// Frame time of every chapter, or of every world in orbit and on the ground, one after another. Usage: node tools/pace.mjs <url> [WxH] [world ...]
import puppeteer from 'puppeteer-core';

const [url, size = '1600x900', ...asked] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const browser = await puppeteer.launch({
  executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium',
  headless: true,
  args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-frame-rate-limit', '--disable-gpu-vsync', '--no-first-run'],
});
const page = await browser.newPage();
await page.setViewport({ width, height, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('[pageerror]', String(e)));
await page.goto(`${url}?shoot`, { waitUntil: 'load' });
await page.waitForFunction(() => document.querySelector('.loading.done'), { timeout: 40000 });
/** The fastest of three short bursts: whatever else the computer does can only make a frame slower. */
const measure = async () => {
  const bursts = [];
  for (let i = 0; i < 3; i++) bursts.push(await burst());
  return Math.min(...bursts).toFixed(1);
};
const burst = () => page.evaluate(() => new Promise((done) => {
  const gl = document.querySelector('#gl').getContext('webgl2');
  const px = new Uint8Array(4);
  let n = 0;
  let start;
  const f = () => {
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // waits for the GPU, so the time is honest
    if (n === 3) start = performance.now();
    if (n++ < 15) requestAnimationFrame(f);
    else done((performance.now() - start) / 12);
  };
  requestAnimationFrame(f);
}));
const rest = (ms) => new Promise((r) => setTimeout(r, ms));
await page.evaluate(() => (window.world.frozen = true));
for (const id of await page.$$eval('.chapter', (all) => all.map((s) => s.id))) {
  const line = [];
  for (const t of [0.3, 0.72]) {
    await page.evaluate((i, k) => window.shoot(i, k), id, t);
    await rest(500);
    line.push(await measure());
  }
  console.log(id.padEnd(12), line.join(' / '), 'ms');
}
for (const id of await page.$$eval('.world', (all) => all.map((s) => s.id))) {
  if (asked.length && !asked.includes(id)) continue;
  await page.evaluate((id) => {
    go(id, true);
    return system.globe(id)?.approach();
  }, id);
  await rest(500);
  const line = [await measure()];
  if (await page.$(`#${id} .land`)) {
    await page.evaluate((id) => land(id), id);
    await page.waitForFunction(() => system.stand, { timeout: 20000 });
    await rest(700);
    line.push(await measure());
  }
  console.log(id.padEnd(12), line.join(' / '), 'ms');
}
await browser.close();
