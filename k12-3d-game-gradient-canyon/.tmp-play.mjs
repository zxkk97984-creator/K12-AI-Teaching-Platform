// 临时：验证每关推荐学习率都能通过真实单步下降完成
import { chromium } from 'playwright';

const url = process.env.GAME_URL || 'http://127.0.0.1:5191/';
const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => Boolean(window.__gradientCanyon), null, { timeout: 30000 });
await page.waitForTimeout(800);
await page.click('#start-button');
await page.waitForTimeout(600);

const plan = [
  { index: 0, lr: 0.15 },
  { index: 1, lr: 0.1 },
  { index: 2, lr: 0.1 },
  { index: 3, lr: 0.4 },
  { index: 4, lr: 0.5 },
  { index: 5, lr: 0.4 },
];

for (const item of plan) {
  await page.evaluate((i) => window.__gradientCanyon.gotoLevel(i), item.index);
  await page.waitForTimeout(400);
  await page.evaluate((lr) => window.__gradientCanyon.setLearningRate(lr), item.lr);
  let final = null;
  let steps = 0;
  for (let i = 0; i < 60; i += 1) {
    const state = await page.evaluate(() => window.__gradientCanyon.stepOnce());
    steps += 1;
    final = state;
    if (state.phase !== 'playing') break;
    if (!state.isAnimating) continue;
  }
  await page.waitForTimeout(700);
  const phase = await page.evaluate(() => window.__gradientCanyon.state.phase);
  const maxSteps = (await page.evaluate(() => window.__gradientCanyon.level)).maxSteps;
  const loss = await page.evaluate(() => window.__gradientCanyon.state.loss);
  console.log(
    `level ${item.index + 1} lr=${item.lr} -> phase=${phase} steps=${steps} loss=${loss.toFixed(4)} / target ${(await page.evaluate(() => window.__gradientCanyon.level)).targetLoss} max=${maxSteps}`,
  );
}
console.log('errors:', errors.length ? errors.join('\n') : 'none');
await browser.close();
