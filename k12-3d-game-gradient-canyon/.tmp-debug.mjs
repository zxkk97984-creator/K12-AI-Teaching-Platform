// 临时调试：第 2 关逐步打印 stepOnce 返回状态
import { chromium } from 'playwright';

const url = process.env.GAME_URL || 'http://127.0.0.1:5191/';
const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('pageerror', e.message));
page.on('console', (m) => {
  if (m.type() === 'error') console.log('console.error', m.text());
});
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => Boolean(window.__gradientCanyon), null, { timeout: 30000 });
await page.waitForTimeout(800);
await page.click('#start-button');
await page.waitForTimeout(600);
console.log('goto level 2:', await page.evaluate(() => window.__gradientCanyon.gotoLevel(1)));
await page.waitForTimeout(500);
console.log('set lr:', await page.evaluate(() => window.__gradientCanyon.setLearningRate(0.1)));
for (let i = 0; i < 6; i += 1) {
  const t0 = Date.now();
  const state = await page.evaluate(() => window.__gradientCanyon.stepOnce());
  console.log(`step ${i + 1} (${Date.now() - t0}ms)`, state.phase, 'steps=', state.steps, 'loss=', state.loss, 'anim=', state.isAnimating);
  await page.waitForTimeout(250);
  const now = await page.evaluate(() => window.__gradientCanyon.state);
  console.log('   after wait:', now.phase, 'steps=', now.steps, 'anim=', now.isAnimating);
}
await browser.close();
