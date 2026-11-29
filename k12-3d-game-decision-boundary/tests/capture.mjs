// =============================================================================
// 《边界实验室 · Boundary Lab》关键界面截图脚本（Playwright）
//
// 依次截取：开场、数据空间玩法、执行分类结果、知识卡、测验、
//           线性不可分关卡、通关结算、知识档案库、帮助面板。
//
// 运行（默认连接开发服务器）：
//   node tests/capture.mjs
// 指定地址 / 输出目录：
//   $env:GAME_URL="file:///E:/K12/k12-3d-game-decision-boundary/standalone/decision-boundary.html"
//   $env:OUT_DIR="screenshots"; node tests/capture.mjs
// =============================================================================
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.OUT_DIR
  ? path.resolve(process.env.OUT_DIR)
  : path.resolve(here, '..', 'screenshots');
const GAME_URL = process.env.GAME_URL || 'http://127.0.0.1:5192/';

await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'],
});

const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(`console.error: ${message.text()}`);
});

async function shot(name) {
  await page.screenshot({ path: path.join(outputDir, name) });
  console.log(`captured ${name}`);
}

/** 清空当前 toast，避免多关快速切换时旧提示叠在新画面上 */
async function clearToasts() {
  await page.evaluate(() => {
    const layer = document.getElementById('toast-layer');
    if (layer) layer.innerHTML = '';
  });
}

async function setSliders(pose) {
  await page.evaluate((next) => {
    const angle = document.getElementById('slider-angle');
    angle.value = String(next.angle);
    angle.dispatchEvent(new Event('input', { bubbles: true }));
    const offset = document.getElementById('slider-offset');
    offset.value = String(next.offset);
    offset.dispatchEvent(new Event('input', { bubbles: true }));
  }, pose);
  await page.waitForTimeout(500);
}

async function answerQuiz() {
  await page.waitForSelector('.quiz-option', { state: 'visible', timeout: 10000 });
  const answer = await page.evaluate(() => window.__boundaryLab.getQuizAnswer());
  await page.click(`.quiz-option[data-index="${answer}"]`);
  await page.waitForSelector('.quiz-feedback.success', { state: 'visible', timeout: 8000 });
  await page.click('[data-action="finish"]');
}

async function waitLevel(index) {
  await page.waitForFunction(
    (expected) => {
      const state = window.__boundaryLab?.getState();
      return state && state.levelIndex === expected && state.phase === 'play';
    },
    index,
    { timeout: 15000 },
  );
  await page.waitForTimeout(500);
}

try {
  await page.goto(GAME_URL, { waitUntil: 'load' });
  await page.waitForFunction(() => Boolean(window.__boundaryLab), null, { timeout: 40000 });
  await page.waitForSelector('#start-screen:not(.closed)', { state: 'visible', timeout: 15000 });
  await page.waitForTimeout(1000);
  await shot('01-start.png');

  // 数据空间玩法
  await page.click('#start-button');
  await page.waitForSelector('#hud:not(.hidden)', { state: 'visible', timeout: 10000 });
  await page.waitForTimeout(1800);
  await shot('02-data-space.png');

  // 执行分类（故意使用一个不完美的角度，展示错误样本标记）
  await setSliders({ angle: 75, offset: 0 });
  await clearToasts();
  await page.click('#btn-evaluate');
  await page.waitForTimeout(800);
  await shot('03-classify.png');

  // 调到参考解 → 知识卡
  const firstTarget = await page.evaluate(() => window.__boundaryLab.getTarget());
  const afterFirst = await page.evaluate(() => window.__boundaryLab.getState());
  if (afterFirst.phase === 'play') {
    await setSliders(firstTarget.bestSolution);
    await page.click('#btn-evaluate');
  }
  await page.waitForSelector('.knowledge-header', { state: 'visible', timeout: 10000 });
  await page.waitForTimeout(500);
  await shot('04-knowledge.png');

  // 知识测验
  await page.click('[data-action="primary"]');
  await page.waitForSelector('.quiz-option', { state: 'visible', timeout: 8000 });
  await page.waitForTimeout(400);
  await shot('05-quiz.png');
  await answerQuiz();

  // 后续关卡：第 5 关（线性不可分）单独取景
  for (let index = 1; index < 6; index += 1) {
    await waitLevel(index);
    const state = await page.evaluate(() => window.__boundaryLab.getState());
    if (state.goalType === 'infeasible') {
      await clearToasts();
      await page.evaluate(() => window.__boundaryLab.setCamera({ yaw: 0.55, pitch: 0.72, distance: 40 }));
      await page.waitForTimeout(900);
      await shot('06-inseparable-data.png');
      await page.click('#btn-evaluate');
      await page.waitForTimeout(900);
      await page.click('#btn-inseparable');
      await page.waitForSelector('.confirm-title', { state: 'visible', timeout: 8000 });
      await page.waitForTimeout(400);
      await shot('07-inseparable-confirm.png');
      await page.click('[data-action="confirm"]');
      await page.waitForSelector('.knowledge-header', { state: 'visible', timeout: 10000 });
    } else {
      await page.evaluate(() => window.__boundaryLab.solveLevel());
      await page.waitForSelector('.knowledge-header', { state: 'visible', timeout: 10000 });
    }
    await page.click('[data-action="primary"]');
    await answerQuiz();
  }

  // 通关结算
  await page.waitForSelector('.victory-header', { state: 'visible', timeout: 15000 });
  await page.waitForTimeout(900);
  await clearToasts();
  await shot('08-victory.png');
  await page.click('[data-action="finish"]');
  await page.waitForTimeout(500);

  // 知识档案库
  await page.click('#btn-archive');
  await page.waitForSelector('.archive-grid', { state: 'visible', timeout: 8000 });
  await page.waitForTimeout(500);
  await clearToasts();
  await shot('09-archive.png');
  await page.click('[data-action="close"]');
  await page.waitForTimeout(400);

  // 帮助面板
  await page.click('#btn-help');
  await page.waitForSelector('.help-grid', { state: 'visible', timeout: 8000 });
  await page.waitForTimeout(400);
  await clearToasts();
  await shot('10-help.png');

  if (errors.length > 0) {
    console.error('页面错误：', errors.join('\n'));
    process.exitCode = 1;
  } else {
    console.log('\n截图完成，页面无控制台错误。');
    console.log(`输出目录：${outputDir}`);
  }
} catch (error) {
  console.error('截图失败：', error);
  console.error('页面错误：', errors.join('\n'));
  process.exitCode = 1;
} finally {
  await browser.close();
}
