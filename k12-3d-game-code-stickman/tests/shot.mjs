// 快速视觉检查：启动页 / 第一关 / 报错 / 编辑器 / 海龟关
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
await page.waitForTimeout(900);
await page.screenshot({ path: `${out}/check-01-start.png` });

await page.click('#start-button');
await page.waitForTimeout(1800);
await page.screenshot({ path: `${out}/check-02-level1.png` });

// 运行初始代码（会触发 NameError）
await page.click('#btn-run');
await page.waitForTimeout(2600);
await page.screenshot({ path: `${out}/check-03-error.png` });

// 输入正确代码
await page.fill('#code-input', 'print("hi")');
await page.click('#btn-run');
await page.waitForTimeout(2800);
await page.screenshot({ path: `${out}/check-04-success.png` });

// 关闭成功弹窗并跳过到第 4 关看布局
await page.evaluate(() => window.__codeStickman.ui.closeModal());
await page.evaluate(() => window.__codeStickman.skipToLevel(4));
await page.waitForTimeout(900);
await page.screenshot({ path: `${out}/check-05-level4.png` });

// 第 9 关海龟
await page.evaluate(() => window.__codeStickman.skipToLevel(9));
await page.waitForTimeout(900);
await page.fill(
  '#code-input',
  'import turtle\nt = turtle.Turtle()\nt.speed("fast")\nfor i in range(3):\n    t.forward(200)\n    t.left(120)',
);
await page.click('#btn-run');
await page.waitForTimeout(5200);
await page.screenshot({ path: `${out}/check-06-turtle.png` });

// 知识手册
await page.evaluate(() => window.__codeStickman.ui.closeModal());
await page.click('#btn-codex');
await page.waitForTimeout(700);
await page.screenshot({ path: `${out}/check-07-codex.png` });

console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
