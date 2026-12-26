// Screenshots of any chapter. Usage: node tools/shoot.mjs <url> <out_dir> [WxH] moon:.3 sun:.5 ...
import puppeteer from 'puppeteer-core';

const [url, out, ...rest] = process.argv.slice(2);
const size = /^\d+x\d+$/.test(rest[0] ?? '') ? rest.shift() : '1600x900';
const [width, height] = size.split('x').map(Number);
const browser = await puppeteer.launch({
  executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium',
  headless: true,
  args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--enable-gpu', '--hide-scrollbars', '--no-first-run'],
});
const page = await browser.newPage();
await page.setViewport({ width, height, deviceScaleFactor: 1, hasTouch: width < 700, isMobile: width < 700 });
page.on('console', (m) => ['error', 'warn'].includes(m.type()) && console.log(`[${m.type()}]`, m.text().slice(0, 1500)));
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 800)));
await page.goto(`${url}?shoot`, { waitUntil: 'load' });
await page.waitForFunction(() => document.querySelector('.loading.done'), { timeout: 40000 });
console.log(await page.evaluate(() => {
  const gl = document.createElement('canvas').getContext('webgl2');
  return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
}));
for (const shot of rest) {
  const [id, t, year] = shot.split(':');
  await page.evaluate((i, k) => window.shoot(i, k), id, Number(t));
  await new Promise((r) => setTimeout(r, id === 'observatory' ? 4200 : 1500));
  if (year) {
    await page.type('#year', year);
    await new Promise((r) => setTimeout(r, 4200));
  }
  const fps = await page.evaluate(() => new Promise((res) => {
    let n = 0; const s = performance.now();
    const f = () => (++n < 30 ? requestAnimationFrame(f) : res(((performance.now() - s) / n).toFixed(1)));
    requestAnimationFrame(f);
  }));
  const file = `${out}/${width}-${id}-${String(t).replace('.', '')}.jpg`;
  await page.screenshot({ path: file, type: 'jpeg', quality: 86 });
  console.log(file, `${fps} ms/frame`);
}
await browser.close();
