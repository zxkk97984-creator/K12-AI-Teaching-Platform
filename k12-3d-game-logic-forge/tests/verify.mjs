// =============================================================================
// 《逻辑工坊 · Logic Forge》自动化验收（Playwright）
// 覆盖：加载 → 开场 → 拖拽视角 → 滚轮缩放 → 未完成电路提示 → 连线 →
//       开关切换 → 通电测试 → 知识卡 → 测验 → 8 关全流程 → 通关结算 → 档案库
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
const GAME_URL = process.env.GAME_URL || 'http://127.0.0.1:5190/';
const LEVEL_COUNT = 8;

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

  // 1. 加载 + 开场
  await page.goto(GAME_URL, { waitUntil: 'load' });
  await page.waitForFunction(() => Boolean(window.__logicForge), null, { timeout: 30000 });
  await page.waitForSelector('#start-screen:not(.closed)', { state: 'visible', timeout: 10000 });
  await page.waitForTimeout(700);
  await screenshot(page, '01-start.png');
  record('页面加载 + 开场界面', true);

  // 2. 开始游戏
  await page.click('#start-button');
  await page.waitForSelector('#hud:not(.hidden)', { state: 'visible', timeout: 8000 });
  await page.waitForTimeout(900);
  await screenshot(page, '02-workshop.png');
  const initial = await page.evaluate(() => window.__logicForge.state);
  assert.equal(initial.levelIndex, 0);
  assert.equal(initial.phase, 'play');
  record('启动任务 + HUD 显示', true, `关卡：${initial.title}`);

  // 3. 拖拽旋转视角
  const yawBefore = await page.evaluate(() => window.__logicForge.cameraYaw);
  await page.mouse.move(820, 520);
  await page.mouse.down();
  await page.mouse.move(1040, 560, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  const yawAfter = await page.evaluate(() => window.__logicForge.cameraYaw);
  assert.ok(Math.abs(yawAfter - yawBefore) > 0.05, `拖拽应改变相机 yaw：${yawBefore} → ${yawAfter}`);
  record('鼠标拖拽旋转视角', true, `yaw ${yawBefore.toFixed(3)} → ${yawAfter.toFixed(3)}`);

  // 4. 滚轮缩放
  const distanceBefore = await page.evaluate(() => window.__logicForge.cameraDistance);
  await page.mouse.wheel(0, -420);
  await page.waitForTimeout(450);
  const distanceAfter = await page.evaluate(() => window.__logicForge.cameraDistance);
  assert.ok(distanceAfter < distanceBefore, `滚轮应拉近相机：${distanceBefore} → ${distanceAfter}`);
  record('滚轮缩放视角', true, `距离 ${distanceBefore.toFixed(1)} → ${distanceAfter.toFixed(1)}`);

  // 5. 未完成电路时的提示
  await page.click('#btn-test');
  await page.waitForSelector('.toast.warn', { state: 'visible', timeout: 5000 });
  const warnText = await page.textContent('.toast.warn');
  assert.ok(warnText.includes('还没接完'), `未完成提示异常：${warnText}`);
  record('未完成电路时给出提示', true);

  // 6. 点击端口连线 + 开关切换（通过调试接口模拟点击结果）
  const connect = await page.evaluate(() => window.__logicForge.connect('A', 'bulb:in'));
  assert.equal(connect.ok, true);
  await page.evaluate(() => window.__logicForge.setInput('A', 1));
  await page.waitForTimeout(300);
  const wired = await page.evaluate(() => window.__logicForge.state);
  assert.equal(wired.bulbs.bulb, 1, 'A=1 时灯泡应该亮起');
  assert.equal(wired.wires.length, 1);
  await screenshot(page, '03-wired.png');
  record('端口连线 + 开关切换（灯泡亮起）', true, `已连接 ${wired.wires.length} 条线`);

  // 7. 通电测试 → 知识卡
  await page.click('#btn-test');
  await page.waitForSelector('.knowledge-header', { state: 'visible', timeout: 15000 });
  await page.waitForTimeout(600);
  await screenshot(page, '04-knowledge.png');
  record('通电测试通过 + 知识卡弹出', true);

  // 8. 知识测验
  await page.click('[data-action="primary"]');
  await page.waitForSelector('.quiz-option', { state: 'visible', timeout: 5000 });
  await page.waitForTimeout(450);
  await screenshot(page, '05-quiz.png');
  const answer = await page.evaluate(() => window.__logicForge.quizAnswer);
  await page.click(`.quiz-option[data-index="${answer}"]`);
  await page.waitForSelector('.quiz-feedback.success', { state: 'visible', timeout: 5000 });
  await page.click('[data-action="finish"]');
  await page.waitForTimeout(600);
  let state = await page.evaluate(() => window.__logicForge.state);
  assert.equal(state.levelIndex, 1);
  assert.equal(state.score, 100);
  await screenshot(page, '06-and-gate.png');
  record('知识测验答对 + 进入下一关', true, `分数 ${state.score}，下一关：${state.title}`);

  // 9. 完成第 2 ~ 8 关
  for (let index = 1; index < LEVEL_COUNT; index += 1) {
    const solve = await page.evaluate(() => window.__logicForge.solveLevel());
    assert.equal(solve.ok, true, `第 ${index + 1} 关标准答案校验失败`);
    await page.waitForSelector('.knowledge-header', { state: 'visible', timeout: 8000 });
    if (index === 5) {
      await page.waitForTimeout(400);
      await screenshot(page, '07-half-adder.png');
    }
    if (index === 6) {
      await page.waitForTimeout(400);
      await screenshot(page, '08-binary.png');
    }
    await page.click('[data-action="primary"]');
    await page.waitForSelector('.quiz-option', { state: 'visible', timeout: 5000 });
    const answerHere = await page.evaluate(() => window.__logicForge.quizAnswer);
    await page.click(`.quiz-option[data-index="${answerHere}"]`);
    await page.waitForSelector('.quiz-feedback.success', { state: 'visible', timeout: 5000 });
    await page.click('[data-action="finish"]');
    await page.waitForTimeout(600);
    if (index < LEVEL_COUNT - 1) {
      const nextState = await page.evaluate(() => window.__logicForge.state);
      assert.equal(nextState.levelIndex, index + 1);
    }
  }
  record('完成 8 关电路修复', true, '每关均通过知识测验');

  // 10. 通关结算
  await page.waitForSelector('.rank-letter', { state: 'visible', timeout: 12000 });
  await page.waitForTimeout(700);
  await screenshot(page, '09-victory.png');
  const rank = (await page.textContent('.rank-letter')).trim();
  const finalScore = await page.evaluate(() => window.__logicForge.state.score);
  assert.ok(['S', 'A', 'B', 'C'].includes(rank), `评级异常：${rank}`);
  assert.equal(finalScore, 800);
  record('通关结算与评级', true, `评级 ${rank} · 星能 ${finalScore}`);

  // 11. 档案库
  await page.click('[data-action="finish"]');
  await page.waitForTimeout(700);
  await page.click('#btn-codex');
  await page.waitForSelector('.codex-grid', { state: 'visible', timeout: 5000 });
  await page.waitForTimeout(600);
  await screenshot(page, '10-codex.png');
  const unlocked = await page.locator('.codex-card:not(.locked)').count();
  assert.equal(unlocked, LEVEL_COUNT);
  await page.click('[data-action="close"]');
  await page.waitForTimeout(400);
  record('电路档案库收录 8 份档案', true);

  // 12. 控制台错误检查
  assert.deepEqual(pageErrors, [], `页面存在错误：\n${pageErrors.join('\n')}`);
  record('无控制台 / 页面运行错误', true);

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
