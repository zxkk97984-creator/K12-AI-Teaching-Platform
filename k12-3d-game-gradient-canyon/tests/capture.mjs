// =============================================================================
// 截图脚本：《梯度峡谷》关键界面归档
// 输出到 screenshots/：
//   01-start              开场界面
//   02-gameplay           第 1 关地形与 HUD
//   03-gameplay-trail     下降若干步后的轨迹与损失曲线
//   04-level-1 ... 09-level-6  六关地形
//   10-knowledge          知识卡
//   11-quiz               知识测验
//   12-fail-diverge       学习率过大导致的发散提示
//   13-victory            通关结算
//   14-codex              知识档案库
//
// 运行前先启动开发服务器：npm run dev
//   可直接使用 http://127.0.0.1:5191/，也可以用 GAME_URL 指向单文件构建产物：
//   GAME_URL="file:///E:/K12/k12-3d-game-gradient-canyon/standalone/gradient-canyon.html"
// =============================================================================
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.OUT_DIR
  ? path.resolve(process.env.OUT_DIR)
  : path.resolve(here, '..', 'screenshots');
const GAME_URL = process.env.GAME_URL || 'http://127.0.0.1:5191/';

await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
// 软件渲染（SwiftShader）下截一帧可能较慢，放宽默认超时
page.setDefaultTimeout(90000);
page.on('pageerror', (error) => console.error('pageerror:', error.message));
page.on('console', (message) => {
  if (message.type() === 'error') console.error('console.error:', message.text());
});

const shot = async (name) => {
  await page.screenshot({ path: path.join(outputDir, `${name}.png`), timeout: 90000 });
  console.log(`saved ${name}.png`);
};

const waitPhase = async (predicate, timeout = 15000) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const state = await page.evaluate(() => window.__gradientCanyon.state);
    if (predicate(state)) return state;
    await page.waitForTimeout(80);
  }
  throw new Error('等待状态超时');
};

const solveAndQuiz = async ({ correct = true, screenshotName = null } = {}) => {
  const level = await page.evaluate(() => window.__gradientCanyon.level);
  await page.evaluate(() => window.__gradientCanyon.solveLevel());
  await page.waitForSelector('.knowledge-header', { state: 'visible', timeout: 8000 });
  if (screenshotName) {
    await page.waitForTimeout(350);
    await shot(screenshotName);
  }
  await page.click('[data-action="primary"]');
  await page.waitForSelector('.quiz-option', { state: 'visible', timeout: 8000 });
  if (screenshotName === '10-knowledge') {
    await page.waitForTimeout(300);
    await shot('11-quiz');
  }
  const answer = await page.evaluate(() => window.__gradientCanyon.quizAnswer);
  const choice = correct ? answer : (answer + 1) % 3;
  await page.click(`.quiz-option[data-index="${choice}"]`);
  await page.waitForTimeout(250);
  await page.click('[data-action="finish"]');
  return level;
};

await page.goto(GAME_URL, { waitUntil: 'load' });
await page.waitForFunction(() => Boolean(window.__gradientCanyon), null, { timeout: 30000 });
await page.waitForTimeout(1200);
await shot('01-start');

await page.click('#start-button');
await page.waitForSelector('#hud:not(.hidden)', { state: 'visible', timeout: 8000 });
await waitPhase((state) => state.phase === 'playing');
await page.waitForTimeout(800);
await shot('02-gameplay');

// 第 1 关：真实下降几步，展示轨迹与损失曲线
for (let i = 0; i < 5; i += 1) {
  await page.evaluate(() => window.__gradientCanyon.stepOnce());
  await page.waitForTimeout(120);
}
await page.waitForTimeout(400);
await shot('03-gameplay-trail');

// 六关地形总览（用调试接口逐关切换，并调成统一视角）
const levels = await page.evaluate(() => window.__gradientCanyon.levelCount);
for (let index = 0; index < levels; index += 1) {
  await page.evaluate((i) => {
    window.__gradientCanyon.gotoLevel(i);
    window.__gradientCanyon.setCamera({ yaw: 0.9, pitch: 0.62, distance: i === 3 ? 60 : 50 });
  }, index);
  await page.waitForTimeout(1300);
  await shot(`0${4 + index}-level-${index + 1}`);
}

// 知识卡 + 测验（回到第 1 关）
await page.evaluate(() => window.__gradientCanyon.gotoLevel(0));
await page.waitForTimeout(800);
await solveAndQuiz({ screenshotName: '10-knowledge' });
await waitPhase((state) => state.levelIndex === 1 && state.phase === 'playing');
// 顺手通过第 2 关，保证档案库截图里 6 张知识卡全部解锁
await solveAndQuiz();
await waitPhase((state) => state.levelIndex === 2 && state.phase === 'playing');

// 第 3 关：学习率陷阱（默认 1.0）→ 发散提示
await page.evaluate(() => window.__gradientCanyon.gotoLevel(2));
await page.waitForTimeout(900);
await page.evaluate(() => window.__gradientCanyon.stepOnce());
await page.evaluate(() => window.__gradientCanyon.stepOnce());
await page.waitForSelector('.fail-title', { state: 'visible', timeout: 12000 });
await page.waitForTimeout(500);
await shot('12-fail-diverge');
await page.click('[data-action="retry"]');
await page.waitForTimeout(600);

// 依次通过剩余关卡，拿到通关结算
for (let index = 0; index < levels; index += 1) {
  const state = await page.evaluate(() => window.__gradientCanyon.state);
  if (state.phase === 'victory' || state.phase === 'intro') break;
  if (state.phase !== 'playing') {
    // 防御：如果卡在某个弹窗上，尽量恢复
    const retry = await page.$('[data-action="retry"]');
    if (retry) await retry.click();
    await page.waitForTimeout(600);
    continue;
  }
  await page.evaluate(() => window.__gradientCanyon.solveLevel());
  await page.waitForSelector('.knowledge-header', { state: 'visible', timeout: 8000 });
  await page.click('[data-action="primary"]');
  await page.waitForSelector('.quiz-option', { state: 'visible', timeout: 8000 });
  const answer = await page.evaluate(() => window.__gradientCanyon.quizAnswer);
  await page.click(`.quiz-option[data-index="${answer}"]`);
  await page.waitForTimeout(220);
  await page.click('[data-action="finish"]');
  await page.waitForTimeout(1100);
}

await page.waitForSelector('.rank-letter', { state: 'visible', timeout: 15000 });
await page.waitForTimeout(800);
await shot('13-victory');

await page.click('[data-action="codex"]');
await page.waitForSelector('.codex-grid', { state: 'visible', timeout: 8000 });
await page.waitForTimeout(500);
await shot('14-codex');

await browser.close();
console.log(`\n截图完成：${outputDir}`);
