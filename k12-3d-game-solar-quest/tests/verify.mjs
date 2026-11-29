// =============================================================================
// 自动化验收脚本（Playwright）
// 覆盖：加载 → 开场 → 拖拽视角 → WASD 飞行 → 帮助 / 星图面板 →
//       错误扫描反馈 → 完整 8 关「传送 → 扫描 → 知识卡 → 答题」→ 通关结算 → 图鉴
// 运行前先启动开发服务器：npm run dev，然后 node tests/verify.mjs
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
const GAME_URL = process.env.GAME_URL || 'http://127.0.0.1:5188/';
const PLANET_COUNT = 8;

const results = [];
const pageErrors = [];

mkdir(outputDir, { recursive: true });

function record(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
}

async function screenshot(page, name) {
  await page.screenshot({ path: path.join(outputDir, name) });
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
  await page.waitForFunction(() => Boolean(window.__solarQuest), null, { timeout: 30000 });
  await page.waitForSelector('#start-screen:not(.closed)', { state: 'visible', timeout: 10000 });
  await page.waitForTimeout(600);
  await screenshot(page, '01-start.png');
  record('页面加载 + 开场界面', true);

  // 2. 开始游戏
  await page.click('#start-button');
  await page.waitForSelector('#hud:not(.hidden)', { state: 'visible', timeout: 8000 });
  await page.waitForTimeout(800);
  await screenshot(page, '02-explore.png');
  const missionIndex = await page.evaluate(() => window.__solarQuest.game.missionIndex);
  const phase = await page.evaluate(() => window.__solarQuest.game.phase);
  assert.equal(missionIndex, 0);
  assert.equal(phase, 'explore');
  record('启动任务 + HUD 显示', true, `phase=${phase}`);

  // 3. 鼠标拖拽旋转视角
  const yawBefore = await page.evaluate(() => window.__solarQuest.cameraYaw);
  await page.mouse.move(820, 480);
  await page.mouse.down();
  await page.mouse.move(1010, 520, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  const yawAfter = await page.evaluate(() => window.__solarQuest.cameraYaw);
  assert.ok(Math.abs(yawAfter - yawBefore) > 0.05, '拖拽应改变相机 yaw');
  record('鼠标拖拽旋转视角', true, `yaw ${yawBefore.toFixed(3)} → ${yawAfter.toFixed(3)}`);

  // 4. 滚轮缩放
  const distanceBefore = await page.evaluate(() => window.__solarQuest.cameraDistance);
  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(400);
  const distanceAfter = await page.evaluate(() => window.__solarQuest.cameraDistance);
  assert.ok(distanceAfter < distanceBefore, `滚轮应拉近相机：${distanceBefore} → ${distanceAfter}`);
  record('滚轮缩放视角', true, `距离 ${distanceBefore.toFixed(1)} → ${distanceAfter.toFixed(1)}`);

  // 5. WASD 飞行
  const positionBefore = await page.evaluate(() => window.__solarQuest.shipPosition);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(900);
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(200);
  const positionAfter = await page.evaluate(() => window.__solarQuest.shipPosition);
  const moved = Math.hypot(
    positionAfter[0] - positionBefore[0],
    positionAfter[2] - positionBefore[2],
  );
  assert.ok(moved > 5, `W 键应让探测器移动，实际移动 ${moved.toFixed(2)}`);
  record('WASD 驾驶移动', true, `移动 ${moved.toFixed(1)} 单位`);

  // 6. 帮助面板
  await page.click('#btn-help');
  await page.waitForSelector('.help-grid', { state: 'visible', timeout: 5000 });
  await page.waitForTimeout(250);
  await screenshot(page, '03-help.png');
  await page.click('[data-action="close"]');
  await page.waitForTimeout(300);
  record('帮助面板打开 / 关闭', true);

  // 7. 星图面板
  await page.click('#btn-map');
  await page.waitForSelector('#map-canvas', { state: 'visible', timeout: 5000 });
  await page.waitForTimeout(500);
  await screenshot(page, '04-map.png');
  const mapItems = await page.locator('.map-item').count();
  assert.equal(mapItems, PLANET_COUNT);
  await page.click('[data-action="close"]');
  await page.waitForTimeout(300);
  record('太阳系星图渲染 8 颗行星', true);

  // 8. 错误扫描反馈（当前任务是水星，传送到地球扫描）
  await page.evaluate(() => window.__solarQuest.teleportNearPlanet('earth'));
  await page.waitForTimeout(350);
  await page.keyboard.press('KeyE');
  await page.waitForSelector('.toast.error', { state: 'visible', timeout: 5000 });
  const wrongToast = await page.textContent('.toast.error');
  assert.ok(wrongToast.includes('不符'), `错误扫描提示异常: ${wrongToast}`);
  await screenshot(page, '05-wrong-scan.png');
  const wrongScans = await page.evaluate(() => window.__solarQuest.game.wrongScans);
  assert.ok(wrongScans >= 1);
  record('错误扫描给出知识性反馈', true);

  // 9. 完整 8 关
  let quizScreenshotDone = false;
  let knowledgeScreenshotDone = false;
  for (let index = 0; index < PLANET_COUNT; index += 1) {
    const target = await page.evaluate(() => {
      const state = window.__solarQuest.game;
      return state.targetId;
    });
    await page.evaluate((id) => window.__solarQuest.teleportNearPlanet(id), target);
    await page.waitForTimeout(350);
    const distance = await page.evaluate((id) => window.__solarQuest.getPlanetDistance(id), target);
    assert.ok(distance > 0);

    await page.keyboard.press('KeyE');
    await page.waitForSelector('.scan-overlay:not(.hidden)', { state: 'visible', timeout: 6000 });
    if (index === 0) await screenshot(page, '06-scanning.png');
    await page.waitForSelector('.knowledge-header', { state: 'visible', timeout: 15000 });
    if (index === 0 && !knowledgeScreenshotDone) {
      await screenshot(page, '07-knowledge.png');
      knowledgeScreenshotDone = true;
    }

    const quiz = await page.evaluate(() => ({
      answer: window.__solarQuest.targetQuizAnswer,
      id: window.__solarQuest.game.targetId,
    }));
    await page.click('[data-action="primary"]');
    await page.waitForSelector('.quiz-option', { state: 'visible', timeout: 5000 });
    if (index === 0) {
      await page.waitForTimeout(500);
      await screenshot(page, '08-quiz.png');
    }
    const options = await page.locator('.quiz-option').count();
    assert.equal(options, 3);

    await page.click(`.quiz-option[data-index="${quiz.answer}"]`);
    await page.waitForSelector('.quiz-feedback.success', { state: 'visible', timeout: 5000 });
    await page.click('[data-action="finish"]');
    await page.waitForTimeout(500);

    const state = await page.evaluate(() => ({
      missionIndex: window.__solarQuest.game.missionIndex,
      sealed: [...window.__solarQuest.game.sealed],
      score: window.__solarQuest.game.score,
      phase: window.__solarQuest.game.phase,
    }));
    assert.equal(state.missionIndex, index + 1);
    assert.equal(state.sealed.length, index + 1);
    assert.equal(state.score, (index + 1) * 100);
    void quizScreenshotDone;
  }
  record('8 关扫描 + 档案知识测验全部完成', true, '每关首次答对 +100 星能');

  // 10. 通关结算
  await page.waitForSelector('.rank-letter', { state: 'visible', timeout: 10000 });
  await page.waitForTimeout(700);
  await screenshot(page, '09-victory.png');
  const rank = (await page.textContent('.rank-letter')).trim();
  const victoryStats = await page.evaluate(() => window.__solarQuest.game.score);
  assert.ok(['S', 'A', 'B', 'C'].includes(rank));
  assert.equal(victoryStats, 800);
  record('通关结算与评级', true, `评级 ${rank} · 星能 ${victoryStats}`);

  // 11. 图鉴（通关后关闭结算面板，再打开档案库）
  await page.click('[data-action="finish"]');
  await page.waitForTimeout(500);
  await page.click('#btn-codex');
  await page.waitForSelector('.codex-grid', { state: 'visible', timeout: 5000 });
  await page.waitForTimeout(500);
  await screenshot(page, '10-codex.png');
  const unlocked = await page.locator('.codex-card:not(.locked)').count();
  assert.equal(unlocked, PLANET_COUNT);
  await page.click('[data-action="close"]');
  await page.waitForTimeout(300);
  record('行星档案库收录 8 份档案', true);

  // 12. 控制台错误检查
  assert.deepEqual(pageErrors, [], `页面存在错误：\n${pageErrors.join('\n')}`);
  record('无控制台 / 页面运行错误', true);

  // 汇总
  const passed = results.filter((item) => item.ok).length;
  console.log(`\n===== 验收结果：${passed}/${results.length} 通过 =====`);
  console.log(`截图目录：${outputDir}`);

  if (pageErrors.length > 0) process.exitCode = 1;
} catch (error) {
  console.error('\n验收失败：', error);
  console.error('页面错误：', pageErrors.join('\n'));
  process.exitCode = 1;
} finally {
  await browser.close();
}
