// =============================================================================
// 《梯度峡谷 · Gradient Canyon》自动化验收脚本（Playwright）
//
// 覆盖：
//   页面加载 / 开场 → 开始游戏 → 拖拽旋转 + 滚轮缩放 → 地形悬停 → 调整学习率
//   → 单步下降（损失下降 + 曲线更新）→ 第 1 关真实下降通关 → 知识卡 → 测验
//   → 第 3 关「学习率陷阱」发散与重试 → 第 5 关「局部最优」卡住与重试
//   → 6 关全部通过 → 通关结算 → 知识档案库复习 → 控制台零报错
//
// 运行：
//   1) 先启动开发服务器：npm run dev
//   2) node tests/verify.mjs
//   可选环境变量：
//     GAME_URL  （默认 http://127.0.0.1:5191/）
//     OUT_DIR   （默认 <项目>/test-results）
// =============================================================================
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.OUT_DIR ? path.resolve(process.env.OUT_DIR) : path.resolve(here, '..', 'test-results');
const GAME_URL = process.env.GAME_URL || 'http://127.0.0.1:5191/';

const results = [];
const pageErrors = [];

await mkdir(outputDir, { recursive: true });

function record(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
}

async function screenshot(page, name) {
  await page.screenshot({ path: path.join(outputDir, name) });
}

async function waitForState(page, predicate, timeout = 12000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const state = await page.evaluate(() => window.__gradientCanyon.state);
    if (predicate(state)) return state;
    await page.waitForTimeout(80);
  }
  throw new Error('等待游戏状态超时');
}

async function stepUntilPhaseChanges(page, maxSteps = 45) {
  for (let i = 0; i < maxSteps; i += 1) {
    const state = await page.evaluate(() => window.__gradientCanyon.stepOnce());
    if (state.phase !== 'playing' || state.isAnimating) {
      // 等待动画结束并进入下一阶段
      await page.waitForTimeout(120);
    }
    await page.waitForTimeout(100);
    const phase = await page.evaluate(() => window.__gradientCanyon.state.phase);
    if (phase !== 'playing' && phase !== 'stepping') return phase;
  }
  return 'playing';
}

async function answerCurrentQuiz(page, { correct = true } = {}) {
  await page.waitForSelector('.quiz-option', { state: 'visible', timeout: 8000 });
  const optionCount = await page.locator('.quiz-option').count();
  assert.equal(optionCount, 3, '每道测验应有 3 个选项');
  const answer = await page.evaluate(() => window.__gradientCanyon.quizAnswer);
  const chosen = correct ? answer : (answer + 1) % 3;
  await page.click(`.quiz-option[data-index="${chosen}"]`);
  await page.waitForTimeout(200);
  const feedbackSelector = correct ? '.quiz-feedback.success' : '.quiz-feedback.error';
  await page.waitForSelector(feedbackSelector, { state: 'visible', timeout: 5000 });
  return optionCount;
}

async function completeKnownLevel(page, { firstTry = true } = {}) {
  // 当前处于 knowledge 弹窗：进入测验，答题，点击继续
  const before = await page.evaluate(() => ({
    index: window.__gradientCanyon.state.levelIndex,
    passed: window.__gradientCanyon.state.passed.length,
    score: window.__gradientCanyon.state.score,
  }));
  await page.click('[data-action="primary"]');
  await answerCurrentQuiz(page, { correct: firstTry });
  await page.click('[data-action="finish"]');
  return before;
}

const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'],
});

try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  page.on('pageerror', (error) => pageErrors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') pageErrors.push(`console.error: ${message.text()}`);
  });

  // 1. 加载与开场
  await page.goto(GAME_URL, { waitUntil: 'load' });
  await page.waitForFunction(() => Boolean(window.__gradientCanyon), null, { timeout: 30000 });
  await page.waitForSelector('#start-screen:not(.closed)', { state: 'visible', timeout: 10000 });
  await page.waitForTimeout(700);
  await screenshot(page, '01-start.png');
  const startState = await page.evaluate(() => window.__gradientCanyon.state);
  const levelCount = await page.evaluate(() => window.__gradientCanyon.levelCount);
  assert.equal(startState.phase, 'intro');
  assert.equal(levelCount, 6);
  record('页面加载 + 开场界面', true, `phase=${startState.phase}，共 ${levelCount} 关`);

  // 2. 开始游戏
  await page.click('#start-button');
  await page.waitForSelector('#hud:not(.hidden)', { state: 'visible', timeout: 8000 });
  const playing = await waitForState(page, (state) => state.phase === 'playing', 8000);
  assert.equal(playing.levelIndex, 0);
  assert.ok(Math.abs(playing.loss - 1.44) < 0.02, `第 1 关起点损失应约为 1.44，实际 ${playing.loss}`);
  await page.waitForTimeout(600);
  await screenshot(page, '02-playing.png');
  record('开始游戏 + HUD 读数', true, `第 1 关起点 loss=${playing.loss.toFixed(3)}`);

  // 3. 鼠标拖拽旋转视角 + 滚轮缩放
  const yawBefore = await page.evaluate(() => window.__gradientCanyon.cameraYaw);
  await page.mouse.move(820, 470);
  await page.mouse.down();
  await page.mouse.move(1030, 520, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  const yawAfter = await page.evaluate(() => window.__gradientCanyon.cameraYaw);
  assert.ok(Math.abs(yawAfter - yawBefore) > 0.05, `拖拽应改变相机 yaw：${yawBefore} → ${yawAfter}`);
  const distanceBefore = await page.evaluate(() => window.__gradientCanyon.cameraDistance);
  await page.mouse.move(800, 450);
  await page.mouse.wheel(0, -420);
  await page.waitForTimeout(500);
  const distanceAfter = await page.evaluate(() => window.__gradientCanyon.cameraDistance);
  assert.ok(distanceAfter < distanceBefore - 1, `滚轮应拉近相机：${distanceBefore} → ${distanceAfter}`);
  record('拖拽旋转 + 滚轮缩放', true, `yaw ${yawBefore.toFixed(2)}→${yawAfter.toFixed(2)}，距离 ${distanceBefore.toFixed(1)}→${distanceAfter.toFixed(1)}`);

  // 4. 悬停地形显示损失采样
  await page.mouse.move(800, 430);
  await page.waitForTimeout(600);
  const tooltipVisible = await page.evaluate(() => {
    const el = document.querySelector('#terrain-tooltip');
    return Boolean(el && !el.classList.contains('hidden') && el.textContent.includes('损失'));
  });
  assert.ok(tooltipVisible, '悬停地形应显示参数坐标与损失值');
  await page.mouse.move(60, 60);
  await page.waitForTimeout(300);
  record('悬停地形显示损失采样', true);

  // 5. 调整学习率（滑块）
  await page.evaluate(() => {
    const slider = document.getElementById('lr-slider');
    slider.value = '0.32';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(200);
  const lrState = await page.evaluate(() => window.__gradientCanyon.state.learningRate);
  const lrText = (await page.textContent('#lr-value')).trim();
  assert.equal(lrState, 0.32);
  assert.equal(lrText, '0.32');
  record('学习率滑块生效', true, `α=${lrState}`);

  // 调回默认值附近，便于真实下降
  await page.evaluate(() => {
    const slider = document.getElementById('lr-slider');
    slider.value = '0.15';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(150);

  // 6. 单步下降：损失下降、步数 +1、曲线数据更新
  const beforeStep = await page.evaluate(() => window.__gradientCanyon.state);
  const afterStep = await page.evaluate(() => window.__gradientCanyon.stepOnce());
  assert.equal(afterStep.steps, 1);
  assert.ok(afterStep.loss < beforeStep.loss - 0.01, `下降一步后损失应下降：${beforeStep.loss} → ${afterStep.loss}`);
  assert.equal(afterStep.isAnimating, false);
  const historyLength = await page.evaluate(() => window.__gradientCanyon.state.historyLength);
  assert.equal(historyLength, 2);
  const stepsText = (await page.textContent('#steps-value')).trim();
  assert.equal(stepsText, '1');
  const chartPixels = await page.evaluate(() => {
    const canvas = document.getElementById('loss-chart');
    return canvas.width * canvas.height;
  });
  assert.ok(chartPixels > 0);
  record('单步下降：损失下降 + 曲线更新', true, `loss ${beforeStep.loss.toFixed(3)} → ${afterStep.loss.toFixed(3)}`);

  // 7. 通过第 1 关（真实下降直到到达谷底）
  const phase1 = await stepUntilPhaseChanges(page, 45);
  assert.notEqual(phase1, 'playing', '第 1 关应能通过真实下降完成');
  await page.waitForSelector('.knowledge-header', { state: 'visible', timeout: 12000 });
  const knowledgeState = await page.evaluate(() => window.__gradientCanyon.state);
  assert.ok(knowledgeState.loss <= knowledgeState.targetLoss + 1e-6, `通关时损失应低于目标：${knowledgeState.loss}`);
  await page.waitForTimeout(400);
  await screenshot(page, '03-knowledge.png');
  record('第 1 关真实下降通关 + 知识卡', true, `steps=${knowledgeState.steps}，loss=${knowledgeState.loss.toFixed(3)}`);

  // 8. 知识测验（第 1 关）
  await page.click('[data-action="primary"]');
  await page.waitForSelector('.quiz-option', { state: 'visible', timeout: 8000 });
  await page.waitForTimeout(350);
  await screenshot(page, '04-quiz.png');
  const optionCount = await answerCurrentQuiz(page, { correct: true });
  await page.click('[data-action="finish"]');
  const afterLevel1 = await waitForState(page, (state) => state.passed.length === 1, 8000);
  assert.deepEqual(afterLevel1.passed, ['canyon-1']);
  record('第 1 关知识测验', true, `${optionCount} 个选项，首次答对`);

  // 9. 第 2 关：椭圆山谷，两步真实下降 + 快速通关
  await waitForState(page, (state) => state.levelIndex === 1 && state.phase === 'playing', 12000);
  const level2a = await page.evaluate(() => window.__gradientCanyon.state);
  const level2b = await page.evaluate(() => window.__gradientCanyon.stepOnce());
  assert.ok(level2b.loss < level2a.loss);
  record('第 2 关椭圆地形下降', true, `loss ${level2a.loss.toFixed(3)} → ${level2b.loss.toFixed(3)}`);
  await page.evaluate(() => window.__gradientCanyon.solveLevel());
  await page.waitForSelector('.knowledge-header', { state: 'visible', timeout: 8000 });
  await completeKnownLevel(page, { firstTry: false });
  await waitForState(page, (state) => state.levelIndex === 2 && state.phase === 'playing', 12000);

  // 10. 第 3 关：默认学习率 1.0 过大 → 发散 → 重试
  const trapState = await page.evaluate(() => window.__gradientCanyon.state);
  assert.equal(trapState.learningRate, 1);
  await page.evaluate(() => window.__gradientCanyon.stepOnce());
  await page.evaluate(() => window.__gradientCanyon.stepOnce());
  await page.waitForSelector('.fail-title', { state: 'visible', timeout: 12000 });
  const failTitle = (await page.textContent('.fail-title')).trim();
  await page.waitForTimeout(300);
  await screenshot(page, '05-fail-diverge.png');
  assert.ok(failTitle.length > 0);
  record('第 3 关学习率过大 → 发散提示', true, `失败面板：${failTitle}`);
  await page.click('[data-action="retry"]');
  await waitForState(page, (state) => state.phase === 'playing', 8000);
  const retried = await page.evaluate(() => window.__gradientCanyon.state);
  assert.equal(retried.steps, 0);
  assert.ok(Math.abs(retried.loss - 4) < 0.05, `重试后应回到起点损失 4.0，实际 ${retried.loss}`);
  record('发散后「重置本关」重试', true, `loss=${retried.loss.toFixed(3)}，步数归零`);
  await page.evaluate(() => window.__gradientCanyon.setLearningRate(0.1));
  await page.evaluate(() => window.__gradientCanyon.solveLevel());
  await page.waitForSelector('.knowledge-header', { state: 'visible', timeout: 8000 });
  await completeKnownLevel(page, { firstTry: true });
  await waitForState(page, (state) => state.levelIndex === 3 && state.phase === 'playing', 12000);

  // 11. 第 4 关：狭长峡谷（快速通关）
  await page.evaluate(() => window.__gradientCanyon.solveLevel());
  await page.waitForSelector('.knowledge-header', { state: 'visible', timeout: 8000 });
  await completeKnownLevel(page, { firstTry: true });
  await waitForState(page, (state) => state.levelIndex === 4 && state.phase === 'playing', 12000);

  // 12. 第 5 关：小学习率会卡在局部最优 → 提示 → 重试 → 大学习率快速通关
  const stuckPhase = await stepUntilPhaseChanges(page, 45);
  assert.equal(stuckPhase, 'failed');
  await page.waitForSelector('.fail-title', { state: 'visible', timeout: 12000 });
  const stuckTitle = (await page.textContent('.fail-title')).trim();
  assert.ok(stuckTitle.includes('浅坑') || stuckTitle.includes('局部'), `第 5 关应提示局部最优，实际：${stuckTitle}`);
  await page.waitForTimeout(300);
  await screenshot(page, '06-fail-local-minimum.png');
  record('第 5 关局部最优检测与提示', true, `失败面板：${stuckTitle}`);
  await page.click('[data-action="retry"]');
  await waitForState(page, (state) => state.phase === 'playing', 8000);
  await page.evaluate(() => window.__gradientCanyon.setLearningRate(0.5));
  await page.evaluate(() => window.__gradientCanyon.solveLevel());
  await page.waitForSelector('.knowledge-header', { state: 'visible', timeout: 8000 });
  await completeKnownLevel(page, { firstTry: true });
  await waitForState(page, (state) => state.levelIndex === 5 && state.phase === 'playing', 12000);

  // 13. 第 6 关：综合挑战
  await page.evaluate(() => window.__gradientCanyon.solveLevel());
  await page.waitForSelector('.knowledge-header', { state: 'visible', timeout: 8000 });
  await completeKnownLevel(page, { firstTry: true });

  // 14. 通关结算
  await page.waitForSelector('.rank-letter', { state: 'visible', timeout: 15000 });
  await page.waitForTimeout(700);
  await screenshot(page, '07-victory.png');
  const victory = await page.evaluate(() => window.__gradientCanyon.state);
  const rank = (await page.textContent('.rank-letter')).trim();
  assert.ok(['S', 'A', 'B', 'C'].includes(rank), `评级异常：${rank}`);
  assert.equal(victory.passed.length, 6);
  assert.ok(victory.score > 0);
  record('6 关通关 + 结算评级', true, `评级 ${rank}，得分 ${victory.score}，通过 ${victory.passed.length} 关`);

  // 15. 知识档案库复习
  await page.click('[data-action="codex"]');
  await page.waitForSelector('.codex-grid', { state: 'visible', timeout: 8000 });
  await page.waitForTimeout(400);
  await screenshot(page, '08-codex.png');
  const unlocked = await page.locator('.codex-card:not(.locked)').count();
  assert.equal(unlocked, 6);
  await page.click('.codex-card:not(.locked)');
  await page.waitForSelector('.knowledge-header', { state: 'visible', timeout: 6000 });
  await page.waitForTimeout(300);
  await screenshot(page, '09-codex-review.png');
  await page.click('[data-action="close"]');
  await page.waitForTimeout(400);
  await page.waitForSelector('.rank-letter', { state: 'visible', timeout: 6000 });
  await page.click('[data-action="finish"]');
  await page.waitForTimeout(400);
  record('知识档案库解锁 6 张知识卡并复习', true);

  // 16. 帮助面板与重置本关按钮
  await page.evaluate(() => window.__gradientCanyon.gotoLevel(0));
  await page.waitForTimeout(500);
  await page.click('#btn-help');
  await page.waitForSelector('.help-grid', { state: 'visible', timeout: 5000 });
  await page.waitForTimeout(250);
  await page.click('[data-action="close"]');
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__gradientCanyon.stepOnce());
  await page.waitForTimeout(300);
  const stepsBeforeReset = await page.evaluate(() => window.__gradientCanyon.state.steps);
  await page.click('#reset-button');
  await page.waitForTimeout(400);
  const stepsAfterReset = await page.evaluate(() => window.__gradientCanyon.state.steps);
  assert.ok(stepsBeforeReset >= 1);
  assert.equal(stepsAfterReset, 0);
  record('帮助面板 + 重置本关', true, `步数 ${stepsBeforeReset} → ${stepsAfterReset}`);

  // 17. 推荐学习率下，各关能通过真实单步下降完成（第 2、4、5、6 关）
  const playPlan = [
    { index: 1, lr: 0.1 },
    { index: 3, lr: 0.4 },
    { index: 4, lr: 0.5 },
    { index: 5, lr: 0.4 },
  ];
  const playSummary = [];
  for (const item of playPlan) {
    await page.evaluate((index) => window.__gradientCanyon.gotoLevel(index), item.index);
    await page.waitForTimeout(250);
    await page.evaluate((lr) => window.__gradientCanyon.setLearningRate(lr), item.lr);
    let lastState = null;
    let steps = 0;
    for (let i = 0; i < 55; i += 1) {
      lastState = await page.evaluate(() => window.__gradientCanyon.stepOnce());
      steps += 1;
      if (lastState.phase !== 'playing') break;
    }
    assert.equal(lastState.phase, 'clearing', `第 ${item.index + 1} 关推荐学习率应能通关，实际 ${lastState && lastState.phase}`);
    assert.ok(steps <= lastState.maxSteps + 1, `第 ${item.index + 1} 关步数不应超过上限`);
    playSummary.push(`第${item.index + 1}关 ${steps}步`);
  }
  await page.waitForSelector('.knowledge-header', { state: 'visible', timeout: 12000 });
  record('推荐学习率下各关真实下降通关', true, playSummary.join('，'));

  // 18. 控制台 / 页面错误检查
  assert.deepEqual(pageErrors, [], `页面存在错误：\n${pageErrors.join('\n')}`);
  record('无控制台 / 页面运行错误', true);

  const passed = results.filter((item) => item.ok).length;
  console.log(`\n===== 验收结果：${passed}/${results.length} 项通过 =====`);
  console.log(`截图目录：${outputDir}`);
  if (passed !== results.length) process.exitCode = 1;
} catch (error) {
  console.error('\n验收失败：', error);
  console.error('页面错误：', pageErrors.join('\n'));
  process.exitCode = 1;
} finally {
  await browser.close();
}
