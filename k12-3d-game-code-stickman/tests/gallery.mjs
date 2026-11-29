// 汇总截图：逐关展示 + 竖屏海龟关
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const out = 'E:/K12/k12-3d-game-code-stickman/screenshots';
await mkdir(out, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(`console.error: ${message.text()}`);
});
await page.addInitScript(() => localStorage.clear());
await page.goto('http://127.0.0.1:5198/', { waitUntil: 'load' });
await page.waitForFunction(() => Boolean(window.__codeStickman) && window.__codeStickman.ready, null, { timeout: 30000 });
await page.waitForTimeout(1500);
await page.click('#start-button');
await page.waitForTimeout(1600);

// 逐关：展示"运行前"的任务界面
for (let id = 1; id <= 9; id += 1) {
  await page.evaluate((levelId) => window.__codeStickman.skipToLevel(levelId), id);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/level-0${id}.png` });
}

// 第 5、7 关：运行成功的画面（不弹窗）
for (const id of [5, 7]) {
  await page.evaluate((levelId) => window.__codeStickman.skipToLevel(levelId), id);
  await page.waitForTimeout(700);
  const solution = await page.evaluate(() => window.__codeStickman.currentLevel.solution);
  await page.fill('#code-input', solution);
  await page.click('#btn-run');
  await page.waitForTimeout(2400);
  await page.screenshot({ path: `${out}/run-0${id}.png` });
  await page.evaluate(() => window.__codeStickman.ui.closeModal());
  await page.waitForTimeout(300);
}

// 竖屏海龟终章
const mobile = await browser.newPage({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
mobile.on('pageerror', (error) => errors.push(`mobile pageerror: ${error.message}`));
await mobile.addInitScript(() => localStorage.clear());
await mobile.goto('http://127.0.0.1:5198/', { waitUntil: 'load' });
await mobile.waitForFunction(() => Boolean(window.__codeStickman) && window.__codeStickman.ready, null, { timeout: 30000 });
await mobile.waitForTimeout(1400);
await mobile.click('#start-button');
await mobile.waitForTimeout(1500);
await mobile.evaluate(() => window.__codeStickman.skipToLevel(9));
await mobile.waitForTimeout(900);
await mobile.fill(
  '#code-input',
  'import turtle\nt = turtle.Turtle()\nt.speed("fast")\nfor i in range(3):\n    t.forward(200)\n    t.left(120)',
);
await mobile.click('#btn-run');
await mobile.waitForTimeout(2600);
await mobile.screenshot({ path: `${out}/17-mobile-turtle.png` });
await mobile.close();

console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
