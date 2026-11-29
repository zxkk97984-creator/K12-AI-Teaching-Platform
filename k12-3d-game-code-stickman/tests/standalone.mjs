// 单文件离线版验证：用 file:// 直接打开 standalone/code-stickman.html
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const file = path.resolve('E:/K12/k12-3d-game-code-stickman/standalone/code-stickman.html');
const url = pathToFileURL(file).href;
const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
const errors = [];
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(`console.error: ${message.text()}`);
});
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => Boolean(window.__codeStickman) && window.__codeStickman.ready, null, { timeout: 30000 });
await page.waitForTimeout(1500);
await page.click('#start-button');
await page.waitForFunction(() => window.__codeStickman.state.phase === 'idle', null, { timeout: 10000 });
await page.waitForTimeout(600);
await page.fill('#code-input', 'print("hi")');
await page.click('#btn-run');
await page.waitForFunction(() => window.__codeStickman.state.phase === 'success', null, { timeout: 25000 });
const completed = await page.evaluate(() => [...window.__codeStickman.state.completed]);
assert.deepEqual(completed, [1]);
await page.screenshot({ path: 'E:/K12/k12-3d-game-code-stickman/test-results/standalone-01.png' });
await page.evaluate(() => window.__codeStickman.ui.closeModal());
await page.evaluate(() => window.__codeStickman.skipToLevel(9));
await page.waitForTimeout(900);
await page.fill('#code-input', 'import turtle\nt = turtle.Turtle()\nfor i in range(3):\n    t.forward(200)\n    t.left(120)');
await page.click('#btn-run');
await page.waitForFunction(() => window.__codeStickman.state.phase === 'success', null, { timeout: 25000 });
await page.evaluate(() => window.__codeStickman.ui.closeModal());
await page.waitForTimeout(600);
await page.screenshot({ path: 'E:/K12/k12-3d-game-code-stickman/test-results/standalone-02.png' });
const resources = await page.evaluate(() => performance.getEntriesByType('resource').map((entry) => entry.name));
const external = resources.filter((name) => /^https?:/.test(name));
assert.deepEqual(external, [], `单文件不应请求外部资源：${external.join(', ')}`);
console.log('PASS  单文件离线版：file:// 打开可运行，第 1 关与海龟关均通过');
console.log(`PASS  零外部网络请求（共 ${resources.length} 个资源条目）`);
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
if (errors.length) process.exitCode = 1;
await browser.close();
