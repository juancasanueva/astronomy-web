// Frame time of every chapter, one after another. Usage: node tools/pace.mjs <url> [WxH]
import puppeteer from 'puppeteer-core';

const [url, size = '1600x900'] = process.argv.slice(2);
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
const ids = await page.$$eval('.chapter', (all) => all.map((s) => s.id));
for (const id of ids) {
  const line = [];
  for (const t of [0.3, 0.72]) {
    await page.evaluate((i, k) => { window.world.frozen = true; return window.shoot(i, k); }, id, t);
    await new Promise((r) => setTimeout(r, 500));
    line.push(await page.evaluate(() => new Promise((done) => {
      const gl = document.querySelector('#gl').getContext('webgl2');
      const px = new Uint8Array(4);
      let n = 0;
      let start;
      const f = () => {
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // waits for the GPU, so the time is honest
        if (n === 4) start = performance.now();
        if (n++ < 28) requestAnimationFrame(f);
        else done(((performance.now() - start) / 24).toFixed(1));
      };
      requestAnimationFrame(f);
    })));
  }
  console.log(id.padEnd(12), line.join(' / '), 'ms');
}
await browser.close();
