import { chromium } from 'playwright';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';

const out = path.resolve('test-results', 'smoke');
await mkdir(out, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (error) => errors.push(`pageerror: ${error.stack || error.message}`));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(`console.error: ${message.text()}`);
});

await page.goto('http://127.0.0.1:5192/', { waitUntil: 'load' });
try {
  await page.waitForFunction(() => Boolean(window.__boundaryLab), null, { timeout: 30000 });
} catch (error) {
  console.log('NO API:', error.message);
}
await page.waitForTimeout(1500);
await page.screenshot({ path: path.join(out, '01-start.png') });
console.log('state intro:', JSON.stringify(await page.evaluate(() => window.__boundaryLab?.game ?? null)));

await page.click('#start-button');
await page.waitForTimeout(1600);
await page.screenshot({ path: path.join(out, '02-play.png') });
console.log('state play:', JSON.stringify(await page.evaluate(() => window.__boundaryLab?.game ?? null)));

const target = await page.evaluate(() => window.__boundaryLab?.getTarget());
console.log('target:', JSON.stringify(target));

console.log('sample screen:', JSON.stringify(await page.evaluate(() => window.__boundaryLab?.worldToScreen({ x: 0, y: 6, z: 0 }))));
console.log('ground screen:', JSON.stringify(await page.evaluate(() => window.__boundaryLab?.worldToScreen({ x: 10, y: 0, z: 10 }))));

// try setting solution and evaluate
const acc = await page.evaluate(() => {
  window.__boundaryLab.setPlane(window.__boundaryLab.getTarget().bestSolution);
  return window.__boundaryLab.evaluate();
});
console.log('solution accuracy:', acc);
await page.waitForTimeout(1400);
await page.screenshot({ path: path.join(out, '03-pass.png') });
console.log('state after:', JSON.stringify(await page.evaluate(() => window.__boundaryLab?.game ?? null)));
console.log('modal?', await page.evaluate(() => Boolean(document.querySelector('.knowledge-header'))));
console.log('errors:', JSON.stringify(errors, null, 2));
await browser.close();
