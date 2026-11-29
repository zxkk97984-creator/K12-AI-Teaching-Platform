// =============================================================================
// 《边界实验室 · Boundary Lab》自动化验收脚本（Playwright）
//
// 覆盖流程：
//   加载 → 开场 → 开始实验 → 拖拽旋转视角 → 滚轮缩放 →
//   拖拽决策平面（旋转 / 平移）→ 滑块调整 → 执行分类（准确率变化）→
//   第 1 关达标 → 知识卡 → 测验 → 第 2~6 关（含第 5 关"线性不可分"结论判定）→
//   通关结算 → 档案库复习 → 帮助面板 → 控制台零报错
//
// 运行：
//   1. 先启动开发服务器：npm run dev（http://127.0.0.1:5192）
//   2. node tests/verify.mjs
//   单文件版验收：
//   $env:GAME_URL="file:///E:/K12/k12-3d-game-decision-boundary/standalone/decision-boundary.html"; node tests/verify.mjs
//
// 可用环境变量：
//   GAME_URL  游戏地址（默认 http://127.0.0.1:5192/）
//   OUT_DIR   截图输出目录（默认 test-results/）
// =============================================================================
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.OUT_DIR
  ? path.resolve(process.env.OUT_DIR)
  : path.resolve(here, '..', 'test-results');
const GAME_URL = process.env.GAME_URL || 'http://127.0.0.1:5192/';
const LEVEL_COUNT = 6;

const results = [];
const pageErrors = [];

await mkdir(outputDir, { recursive: true });

function record(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
}

async function screenshot(page, name) {
  await page.screenshot({ path: path.join(outputDir, name) });
  console.log(`  📸 ${name}`);
}

async function getState(page) {
  return page.evaluate(() => window.__boundaryLab.getState());
}

async function waitLevel(page, index) {
  await page.waitForFunction(
    (expected) => {
      const state = window.__boundaryLab?.getState();
      return state && state.levelIndex === expected && state.phase === 'play';
    },
    index,
    { timeout: 15000 },
  );
}

async function answerQuiz(page) {
  await page.waitForSelector('.quiz-option', { state: 'visible', timeout: 8000 });
  const count = await page.locator('.quiz-option').count();
  assert.equal(count, 3, '测验应有 3 个选项');
  const answer = await page.evaluate(() => window.__boundaryLab.getQuizAnswer());
  assert.ok(answer >= 0 && answer < 3, '测验答案下标应有效');
  await page.click(`.quiz-option[data-index="${answer}"]`);
  await page.waitForSelector('.quiz-feedback.success', { state: 'visible', timeout: 8000 });
  await page.click('[data-action="finish"]');
  return { count, answer };
}

const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'],
});

try {
  const page = await browser.newPage({
    viewport: { width: 1600, height: 900 },
    deviceScaleFactor: 1,
  });
  page.on('pageerror', (error) => pageErrors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') pageErrors.push(`console.error: ${message.text()}`);
  });

  // 1. 加载 + 开场界面
  await page.goto(GAME_URL, { waitUntil: 'load' });
  await page.waitForFunction(() => Boolean(window.__boundaryLab), null, { timeout: 40000 });
  await page.waitForSelector('#start-screen:not(.closed)', { state: 'visible', timeout: 15000 });
  await page.waitForTimeout(900);
  await screenshot(page, '01-start.png');
  const hasCanvas = await page.locator('#scene-container canvas').count();
  assert.equal(hasCanvas, 1, '3D 画布应已创建');
  record('页面加载 + 开场界面 + 3D 画布', true);

  // 2. 开始实验
  await page.click('#start-button');
  await page.waitForSelector('#hud:not(.hidden)', { state: 'visible', timeout: 10000 });
  await page.waitForTimeout(1400);
  const startState = await getState(page);
  assert.equal(startState.phase, 'play');
  assert.equal(startState.levelIndex, 0);
  await screenshot(page, '02-data-space.png');
  record('启动实验 + HUD 与数据空间显示', true, `phase=${startState.phase} level=${startState.levelIndex + 1}`);

  // 3. 悬停样本 → 显示特征 / 标签提示（射线拾取）
  const hoverCandidates = await page.evaluate(() => {
    const list = window.__boundaryLab.getSamples().filter((sample) => sample.x > 3);
    return list
      .map((sample) => {
        const point = window.__boundaryLab.worldToScreen({
          x: sample.x,
          y: sample.y,
          z: sample.z,
        });
        return point ? { id: sample.id, x: point.x, y: point.y, visible: point.visible } : null;
      })
      .filter(
        (point) =>
          point &&
          point.visible &&
          point.x > 220 &&
          point.x < 1180 &&
          point.y > 250 &&
          point.y < 690,
      );
  });
  assert.ok(hoverCandidates.length > 0, '应能找到位于画面内的样本');
  let tooltipText = '';
  for (const candidate of hoverCandidates.slice(0, 10)) {
    await page.mouse.move(candidate.x, candidate.y);
    await page.waitForTimeout(180);
    if ((await page.locator('#sample-tooltip:not(.hidden)').count()) > 0) {
      tooltipText = (await page.textContent('#sample-tooltip')).replace(/\s+/g, ' ').trim();
      break;
    }
  }
  assert.ok(tooltipText.length > 0, '悬停样本应显示特征 / 标签提示');
  assert.ok(tooltipText.includes('特征 1'), `样本提示应展示特征，实际 "${tooltipText}"`);
  record('悬停样本显示特征与标签（射线拾取）', true, tooltipText.slice(0, 60));

  // 4. 鼠标拖拽旋转视角（在画布上方空白处）
  const yawBefore = await page.evaluate(() => window.__boundaryLab.camera.yaw);
  await page.mouse.move(900, 100);
  await page.mouse.down();
  await page.mouse.move(1080, 150, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const yawAfter = await page.evaluate(() => window.__boundaryLab.camera.yaw);
  assert.ok(Math.abs(yawAfter - yawBefore) > 0.05, `拖拽应改变相机 yaw：${yawBefore} → ${yawAfter}`);
  record('鼠标拖拽旋转视角', true, `yaw ${yawBefore.toFixed(3)} → ${yawAfter.toFixed(3)}`);

  // 4. 滚轮缩放
  const distanceBefore = await page.evaluate(() => window.__boundaryLab.camera.targetDistance);
  await page.mouse.move(800, 450);
  await page.mouse.wheel(0, -420);
  await page.waitForTimeout(450);
  const distanceAfter = await page.evaluate(() => window.__boundaryLab.camera.targetDistance);
  assert.ok(distanceAfter < distanceBefore, `滚轮应拉近相机：${distanceBefore} → ${distanceAfter}`);
  record('滚轮缩放视角', true, `距离 ${distanceBefore.toFixed(1)} → ${distanceAfter.toFixed(1)}`);

  // 5. 拖拽决策平面（旋转 + 平移）
  await page.evaluate(() => window.__boundaryLab.setCamera({ yaw: 0.62, pitch: 0.58, distance: 46 }));
  await page.waitForTimeout(500);
  const planePoint = await page.evaluate(() => window.__boundaryLab.worldToScreen({ x: 0, y: 6, z: 0 }));
  assert.ok(planePoint && planePoint.visible, '决策平面中心应可投影到屏幕');
  const angleBeforeDrag = (await getState(page)).plane.angle;
  await page.mouse.move(planePoint.x, planePoint.y);
  await page.mouse.down();
  await page.mouse.move(planePoint.x + 150, planePoint.y, { steps: 14 });
  await page.mouse.up();
  await page.waitForTimeout(350);
  const angleAfterDrag = (await getState(page)).plane.angle;
  assert.ok(
    Math.abs(angleAfterDrag - angleBeforeDrag) > 5,
    `水平拖拽平面应改变角度：${angleBeforeDrag} → ${angleAfterDrag}`,
  );
  record('拖拽平面旋转角度', true, `角度 ${angleBeforeDrag.toFixed(1)}° → ${angleAfterDrag.toFixed(1)}°`);

  const offsetBeforeDrag = (await getState(page)).plane.offset;
  const planePoint2 = await page.evaluate(() => window.__boundaryLab.worldToScreen({ x: 0, y: 6, z: 0 }));
  await page.mouse.move(planePoint2.x, planePoint2.y);
  await page.mouse.down();
  await page.mouse.move(planePoint2.x, planePoint2.y + 90, { steps: 14 });
  await page.mouse.up();
  await page.waitForTimeout(350);
  const offsetAfterDrag = (await getState(page)).plane.offset;
  assert.ok(
    Math.abs(offsetAfterDrag - offsetBeforeDrag) > 0.5,
    `垂直拖拽平面应改变偏移：${offsetBeforeDrag} → ${offsetAfterDrag}`,
  );
  record('拖拽平面平移偏移（偏置）', true, `偏移 ${offsetBeforeDrag.toFixed(1)} → ${offsetAfterDrag.toFixed(1)}`);

  // 7. 滑块精确调整
  await page.evaluate(() => {
    const angle = document.getElementById('slider-angle');
    angle.value = '75';
    angle.dispatchEvent(new Event('input', { bubbles: true }));
    const offset = document.getElementById('slider-offset');
    offset.value = '0';
    offset.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(350);
  const sliderState = await getState(page);
  assert.ok(Math.abs(sliderState.plane.angle - 75) < 0.6, `滑块应设置角度为 75°，实际 ${sliderState.plane.angle}`);
  assert.ok(Math.abs(sliderState.plane.offset) < 0.11, `滑块应设置偏移约 0，实际 ${sliderState.plane.offset}`);
  const angleLabel = (await page.textContent('#angle-value')).trim();
  assert.ok(angleLabel.includes('75.0'), `角度读数应更新，实际 "${angleLabel}"`);
  record('滑块精确调整平面姿态', true, `角度 ${sliderState.plane.angle}° · 偏移 ${sliderState.plane.offset}`);

  // 8. 点击「执行分类」，观察准确率
  await page.click('#btn-evaluate');
  await page.waitForTimeout(700);
  const firstResult = await getState(page);
  assert.ok(firstResult.accuracy !== null && firstResult.accuracy >= 0 && firstResult.accuracy < 100, '首次分类应得到未满分的准确率');
  const accuracyText = (await page.textContent('#accuracy-value')).trim();
  assert.ok(accuracyText.endsWith('%'), `HUD 应显示准确率百分比，实际 "${accuracyText}"`);
  await screenshot(page, '03-classify.png');
  record(
    '执行分类 + 准确率与错误样本反馈',
    true,
    `准确率 ${firstResult.accuracy}% · 正确 ${firstResult.correct} · 错误 ${firstResult.wrong}`,
  );

  // 8. 使用滑块把平面调到本关参考解，准确率应变为 100% 并通关
  const target = await page.evaluate(() => window.__boundaryLab.getTarget());
  const solution = target.bestSolution;
  assert.ok(solution, '第 1 关应有参考解');
  await page.evaluate((pose) => {
    const angle = document.getElementById('slider-angle');
    angle.value = String(pose.angle);
    angle.dispatchEvent(new Event('input', { bubbles: true }));
    const offset = document.getElementById('slider-offset');
    offset.value = String(pose.offset);
    offset.dispatchEvent(new Event('input', { bubbles: true }));
  }, solution);
  await page.waitForTimeout(400);
  await page.click('#btn-evaluate');
  await page.waitForSelector('.knowledge-header', { state: 'visible', timeout: 8000 });
  await page.waitForTimeout(400);
  const passedState = await getState(page);
  assert.equal(passedState.accuracy, 100, `第 1 关应达到 100% 准确率，实际 ${passedState.accuracy}`);
  assert.equal(passedState.passed, true);
  const factCount = await page.locator('.fact-item').count();
  assert.equal(factCount, 3, '知识卡应有 3 条核心事实');
  await screenshot(page, '04-knowledge.png');
  record('第 1 关达标 → 知识卡（3 条核心事实）', true, `准确率 ${passedState.accuracy}% · 准确率反馈正确`);

  // 9. 知识卡 → 测验 → 第 2 关
  await page.click('[data-action="primary"]');
  await page.waitForSelector('.quiz-option', { state: 'visible', timeout: 8000 });
  await page.waitForTimeout(400);
  await screenshot(page, '05-quiz.png');
  const quizInfo = await answerQuiz(page);
  await waitLevel(page, 1);
  record('知识测验（3 选项，答对进入下一关）', true, `选项 ${quizInfo.count} 个 · 正确选项 ${'ABC'[quizInfo.answer]}`);

  // 10. 第 2~6 关：知识卡 + 测验（第 5 关用真实"线性不可分"结论流程）
  let knowledgeShot = false;
  for (let index = 1; index < LEVEL_COUNT; index += 1) {
    await waitLevel(page, index);
    const state = await getState(page);
    const levelTarget = await page.evaluate(() => window.__boundaryLab.getTarget());

    if (state.goalType === 'infeasible') {
      // 第 5 关：先真实执行一次分类，再用「判断：线性不可分」按钮下结论
      const infeasibleButtonVisible = await page.locator('#btn-inseparable:not(.hidden)').count();
      assert.equal(infeasibleButtonVisible, 1, '第 5 关应显示"判断：线性不可分"按钮');
      await page.evaluate(() => window.__boundaryLab.setPlane({ angle: 0, offset: 0 }));
      await page.click('#btn-evaluate');
      await page.waitForTimeout(700);
      const infeasibleState = await getState(page);
      assert.ok(infeasibleState.accuracy !== null && infeasibleState.accuracy < 100, '环形数据不应被单块平面完全分开');
      await page.click('#btn-inseparable');
      await page.waitForSelector('.confirm-title', { state: 'visible', timeout: 6000 });
      await page.waitForTimeout(300);
      await screenshot(page, '06-inseparable-confirm.png');
      await page.click('[data-action="confirm"]');
      await page.waitForSelector('.knowledge-header', { state: 'visible', timeout: 8000 });
      const afterConfirm = await getState(page);
      assert.equal(afterConfirm.passed, true, '确认结论后第 5 关应通过');
      record(
        '第 5 关：线性不可分结论判定',
        true,
        `任意平面准确率上限 ${infeasibleState.accuracy}% → 结论确认通过`,
      );
    } else {
      const solverAccuracy = await page.evaluate(() => window.__boundaryLab.solveLevel());
      assert.ok(solverAccuracy >= levelTarget.targetPercent, `参考解准确率应达标：${solverAccuracy} < ${levelTarget.targetPercent}`);
      await page.waitForSelector('.knowledge-header', { state: 'visible', timeout: 8000 });
      record(
        `第 ${index + 1} 关：调整边界并达标`,
        true,
        `准确率 ${solverAccuracy}% ≥ 目标 ${levelTarget.targetPercent}%`,
      );
    }

    if (!knowledgeShot && index === 4) {
      await page.waitForTimeout(400);
      await screenshot(page, '07-knowledge-linear.png');
      knowledgeShot = true;
    }
    const facts = await page.locator('.fact-item').count();
    assert.equal(facts, 3, `第 ${index + 1} 关知识卡应有 3 条核心事实`);

    await page.click('[data-action="primary"]');
    await answerQuiz(page);
    if (index < LEVEL_COUNT - 1) {
      await waitLevel(page, index + 1);
    }
  }
  record('第 2~6 关全部完成（每关知识卡 + 测验）', true, '6 / 6 关通过');

  // 11. 通关结算
  await page.waitForSelector('.victory-header', { state: 'visible', timeout: 12000 });
  await page.waitForTimeout(900);
  await screenshot(page, '08-victory.png');
  const rank = (await page.textContent('.rank-letter')).trim();
  const victoryState = await getState(page);
  assert.ok(['S', 'A', 'B', 'C'].includes(rank), `评级应为 S/A/B/C，实际 ${rank}`);
  assert.equal(victoryState.cleared.length, LEVEL_COUNT, '通关时应已通过全部 6 关');
  assert.ok(victoryState.score > 0, '星能应大于 0');
  assert.equal(victoryState.phase, 'victory');
  record('通关结算与评级', true, `评级 ${rank} · 星能 ${victoryState.score} · 档案 ${victoryState.cleared.length}/6`);

  // 12. 关闭结算 → 档案库复习
  await page.click('[data-action="finish"]');
  await page.waitForSelector('#modal-layer.hidden', { state: 'attached', timeout: 6000 });
  await page.waitForTimeout(400);
  await page.click('#btn-archive');
  await page.waitForSelector('.archive-grid', { state: 'visible', timeout: 6000 });
  await page.waitForTimeout(500);
  await screenshot(page, '09-archive.png');
  const unlocked = await page.locator('.archive-card:not(.locked)').count();
  assert.equal(unlocked, LEVEL_COUNT, `档案库应解锁 ${LEVEL_COUNT} 份档案，实际 ${unlocked}`);
  await page.locator('.archive-card:not(.locked)').first().click();
  await page.waitForSelector('.knowledge-header', { state: 'visible', timeout: 6000 });
  await page.waitForTimeout(400);
  await screenshot(page, '10-archive-detail.png');
  const detailFacts = await page.locator('.fact-item').count();
  assert.equal(detailFacts, 3, '档案复习应显示 3 条核心事实');
  await page.click('[data-action="close"]');
  await page.waitForTimeout(400);
  record('知识档案库收录 6 份档案并支持复习', true, `解锁 ${unlocked} / 6`);

  // 13. 帮助面板
  await page.click('#btn-help');
  await page.waitForSelector('.help-grid', { state: 'visible', timeout: 6000 });
  await page.waitForTimeout(300);
  await screenshot(page, '11-help.png');
  const helpRows = await page.locator('.help-row').count();
  assert.ok(helpRows >= 8, `帮助面板应有完整操作说明，实际 ${helpRows} 行`);
  await page.click('[data-action="close"]');
  await page.waitForTimeout(300);
  record('帮助面板打开 / 关闭', true, `${helpRows} 条操作说明`);

  // 14. 控制台零报错
  assert.deepEqual(pageErrors, [], `页面存在错误：\n${pageErrors.join('\n')}`);
  record('无控制台 / 页面运行错误', true);

  const passed = results.filter((item) => item.ok).length;
  const total = results.length;
  console.log(`\n===== 验收结果：${passed}/${total} 项通过 =====`);
  console.log(`游戏地址：${GAME_URL}`);
  console.log(`截图目录：${outputDir}`);
  if (passed !== total) process.exitCode = 1;
} catch (error) {
  console.error('\n验收失败：', error);
  console.error('页面错误：', pageErrors.join('\n'));
  process.exitCode = 1;
} finally {
  await browser.close();
}
