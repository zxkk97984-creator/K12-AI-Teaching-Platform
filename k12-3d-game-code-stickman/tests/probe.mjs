// 检查：开始页、运行中的输出气泡 / 打字姿态、关卡 3 目标、知识手册
import { chromium } from 'playwright';

const out = 'E:/K12/k12-3d-game-code-stickman/screenshots';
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
await page.waitForTimeout(1000);
await page.screenshot({ path: `${out}/probe-01-start.png` });

await page.click('#start-button');
await page.waitForTimeout(1900);
await page.evaluate(() => window.__codeStickman.skipToLevel(3));
await page.waitForTimeout(700);
await page.fill('#code-input', 'print(3//2)\nprint(3/2)');
await page.click('#btn-run');
await page.waitForTimeout(550);
await page.screenshot({ path: `${out}/probe-02-typing.png` });
await page.waitForTimeout(700);
await page.screenshot({ path: `${out}/probe-03-outputs.png` });

await page.waitForTimeout(1500);
await page.evaluate(() => window.__codeStickman.ui.closeModal());
await page.waitForTimeout(400);

await page.evaluate(() => window.__codeStickman.skipToLevel(9));
await page.waitForTimeout(900);
await page.fill(
  '#code-input',
  'import turtle\nt = turtle.Turtle()\nt.speed("fast")\nfor i in range(3):\n    t.forward(200)\n    t.left(120)',
);
await page.click('#btn-run');
await page.waitForTimeout(2800);
await page.screenshot({ path: `${out}/probe-04-turtle.png` });
await page.evaluate(() => window.__codeStickman.ui.closeModal());
await page.waitForTimeout(300);

// 知识点手册
await page.click('#btn-codex');
await page.waitForTimeout(700);
await page.screenshot({ path: `${out}/probe-05-codex.png` });
await page.evaluate(() => window.__codeStickman.ui.closeModal());

// 玩法
await page.click('#btn-help');
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/probe-06-help.png` });

console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
