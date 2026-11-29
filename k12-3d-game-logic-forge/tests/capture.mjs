// =============================================================================
// 《逻辑工坊 · Logic Forge》场景截图脚本
// 依次切换 8 个关卡并截图，输出到 test-results/levels/
// 运行：node tests/capture.mjs
// =============================================================================
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const outputDir = path.resolve(here, '..', 'test-results', 'levels');
await mkdir(outputDir, { recursive: true });

const GAME_URL = process.env.GAME_URL || 'http://127.0.0.1:5190/';
const NAMES = ['01-bits', '02-and', '03-or', '04-not', '05-xor', '06-half-adder', '07-binary', '08-nand'];

const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
await page.goto(GAME_URL, { waitUntil: 'load' });
await page.waitForFunction(() => Boolean(window.__logicForge), null, { timeout: 30000 });
await page.click('#start-button');
await page.waitForTimeout(900);

for (let index = 0; index < NAMES.length; index += 1) {
  await page.evaluate((idx) => window.__logicForge.goToLevel(idx), index);
  await page.waitForTimeout(700);
  if (index === 6) {
    await page.evaluate(() => {
      window.__logicForge.setInput('bit3', 1);
      window.__logicForge.setInput('bit2', 0);
      window.__logicForge.setInput('bit1', 1);
      window.__logicForge.setInput('bit0', 1);
    });
    await page.waitForTimeout(400);
  }
  await page.screenshot({ path: path.join(outputDir, `${NAMES[index]}.png`) });
  console.log(`captured ${NAMES[index]}`);
}

await browser.close();
