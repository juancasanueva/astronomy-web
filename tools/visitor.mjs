// Shared by the browser checks: opens pages, blocks files and keeps the score.
import puppeteer from 'puppeteer-core';

const args = ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--enable-gpu', '--no-first-run', '--autoplay-policy=no-user-gesture-required'];
let failed = 0;
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(ok ? 'ok  ' : 'FAIL', name, detail);
};
/** Ends the program: with an error if any check failed. */
export const finish = () => {
  console.log(failed ? `${failed} failed` : 'all good');
  process.exit(failed ? 1 : 0);
};
/** `without` names switches Puppeteer sets by itself, to have the browser behave as it does for a visitor. */
export const launch = (without = []) => puppeteer.launch({ executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium', headless: true, args, ignoreDefaultArgs: without });
export const open = async (browser, address, before) => {
  const page = await browser.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && page.errors.push(m.text()));
  page.on('response', (r) => r.status() >= 400 && page.errors.push(`${r.status()} ${r.url()}`));
  await page.setViewport({ width: 1440, height: 860 });
  await before?.(page);
  await page.goto(address, { waitUntil: 'load' });
  return page;
};
export const text = (page, selector) => page.$eval(selector, (e) => e.textContent.trim());
export const intercept = (pattern, answer) => async (page) => {
  await page.setRequestInterception(true);
  page.on('request', (r) => (pattern.test(new URL(r.url()).pathname) ? answer(r) : r.continue()));
};
export const refuse = (r) => r.abort();
export const clean = (page, when) => check(`no errors ${when}`, !page.errors.length, page.errors.slice(0, 3).join(' | '));
export const settle = (run) => run.catch((e) => check('ran to the end', false, String(e)));
/** Lets a page tell us about the audio it plays. */
export const listen = (page) => page.evaluateOnNewDocument(() => {
  const Real = AudioContext;
  window.AudioContext = class extends Real { constructor(...a) { super(...a); window.heard = this; } };
});
