// 临时冒烟测试 2：视觉与性能检查
import { chromium } from 'playwright';
import path from 'node:path';

const url = process.env.GAME_URL || 'http://127.0.0.1:5191/';
const out = path.resolve('test-results');
const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
});
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => Boolean(window.__gradientCanyon), null, { timeout: 30000 });
await page.waitForTimeout(1200);
await page.screenshot({ path: path.join(out, 'smoke2-01-start.png') });

// 帧率采样
const fps = await page.evaluate(
  () =>
    new Promise((resolve) => {
      let frames = 0;
      const start = performance.now();
      const tick = () => {
        frames += 1;
        if (performance.now() - start < 2000) requestAnimationFrame(tick);
        else resolve((frames * 1000) / (performance.now() - start));
      };
      requestAnimationFrame(tick);
    }),
);
console.log('FPS (intro):', fps.toFixed(1));

await page.click('#start-button');
await page.waitForTimeout(900);
console.log('arrow state:', JSON.stringify(await page.evaluate(() => window.__gradientCanyon.getArrowState())));
await page.screenshot({ path: path.join(out, 'smoke2-02-playing.png') });

const fps2 = await page.evaluate(
  () =>
    new Promise((resolve) => {
      let frames = 0;
      const start = performance.now();
      const tick = () => {
        frames += 1;
        if (performance.now() - start < 2000) requestAnimationFrame(tick);
        else resolve((frames * 1000) / (performance.now() - start));
      };
      requestAnimationFrame(tick);
    }),
);
console.log('FPS (playing):', fps2.toFixed(1));

// 相机拉近看球与箭头
await page.evaluate(() => window.__gradientCanyon.setCamera({ distance: 18, pitch: 0.5, yaw: 0.9 }));
await page.waitForTimeout(700);
await page.screenshot({ path: path.join(out, 'smoke2-03-closeup.png') });

// 下降 4 步（等待动画完成）
for (let i = 0; i < 4; i += 1) {
  const t0 = Date.now();
  const state = await page.evaluate(() => window.__gradientCanyon.stepOnce());
  console.log(`step ${i + 1} (${Date.now() - t0}ms):`, state.phase, 'steps=', state.steps, 'loss=', state.loss, 'anim=', state.isAnimating);
  await page.waitForTimeout(120);
}
await page.waitForTimeout(400);
await page.screenshot({ path: path.join(out, 'smoke2-04-after-steps.png') });
console.log('state:', JSON.stringify(await page.evaluate(() => window.__gradientCanyon.state)));
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
