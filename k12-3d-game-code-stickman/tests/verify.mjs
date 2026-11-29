// =============================================================================
// 自动化验收（Playwright）
// 覆盖：开始页 → 第一关 NameError → 输出动画 → 通关弹窗 → 8 个输出关 →
//       海龟绘图终章 → 通关结算 → 知识手册（16 条视频知识点）→ 玩法说明 →
//       目标不符反馈 → 移动端布局 → 控制台零错误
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
const GAME_URL = process.env.GAME_URL || 'http://127.0.0.1:5198/';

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

const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
});

try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  page.on('pageerror', (error) => pageErrors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') pageErrors.push(`console.error: ${message.text()}`);
  });
  await page.addInitScript(() => localStorage.clear());

  // 1. 加载 + 开始页
  await page.goto(GAME_URL, { waitUntil: 'load' });
  await page.waitForFunction(() => Boolean(window.__codeStickman) && window.__codeStickman.ready, null, { timeout: 30000 });
  await page.waitForTimeout(1600);
  const startState = await page.evaluate(() => ({
    startVisible: !document.querySelector('#start-screen').classList.contains('closed'),
    preStart: document.querySelector('#app').classList.contains('pre-start'),
    levelCount: window.__codeStickman.levels.length,
    knowledgeCount: window.__codeStickman.knowledge.length,
    modalHidden: document.querySelector('#modal-layer').classList.contains('hidden'),
  }));
  assert.equal(startState.startVisible, true);
  assert.equal(startState.preStart, true);
  assert.equal(startState.levelCount, 9);
  assert.equal(startState.knowledgeCount, 16);
  await screenshot(page, '01-start.png');
  record('开始页加载，HUD 收起，9 关 / 16 条知识点', true);

  // 2. 开始游戏
  await page.click('#start-button');
  await page.waitForSelector('#start-screen.closed', { state: 'attached', timeout: 8000 });
  await page.waitForFunction(() => window.__codeStickman.state.phase === 'idle', null, { timeout: 8000 });
  await page.waitForTimeout(1200);
  const level1 = await page.evaluate(() => ({
    label: document.querySelector('#level-label').textContent,
    title: document.querySelector('#mission-title').textContent,
    code: document.querySelector('#code-input').value,
    preStart: document.querySelector('#app').classList.contains('pre-start'),
    runEnabled: !document.querySelector('#btn-run').disabled,
  }));
  assert.equal(level1.preStart, false);
  assert.equal(level1.code, 'print(hi)');
  assert.equal(level1.runEnabled, true);
  await screenshot(page, '02-level1.png');
  record('进入第 1 关，任务与初始代码就位', true, level1.title);

  // 3. 运行初始代码 → NameError
  await page.click('#btn-run');
  await page.waitForFunction(() => window.__codeStickman.state.phase === 'error', null, { timeout: 20000 });
  await page.waitForTimeout(900);
  const errorState = await page.evaluate(() => ({
    consoleText: document.querySelector('#console-output').innerText,
    sceneError: Boolean(window.__codeStickman.scene.errorGroup),
    badge: document.querySelector('#console-badge').textContent,
    runEnabled: !document.querySelector('#btn-run').disabled,
  }));
  assert.match(errorState.consoleText, /NameError/);
  assert.equal(errorState.sceneError, true);
  assert.match(errorState.badge, /报错/);
  assert.equal(errorState.runEnabled, true);
  await screenshot(page, '03-nameerror.png');
  record('NameError：3D 红色错误框 + 终端报错 + 提示', true);

  // 4. 写出正确代码 → 输出动画
  await page.fill('#code-input', 'print("hi")');
  await page.click('#btn-run');
  await page.waitForTimeout(520);
  await screenshot(page, '04-outputs.png');
  await page.waitForFunction(() => window.__codeStickman.state.phase === 'success', null, { timeout: 20000 });
  await page.waitForSelector('#modal-layer:not(.hidden)', { state: 'visible', timeout: 8000 });
  await page.waitForTimeout(500);
  const success1 = await page.evaluate(() => ({
    completed: [...window.__codeStickman.state.completed],
    modalTitle: document.querySelector('.success-title')?.textContent ?? '',
    dots: document.querySelectorAll('.level-dot.done').length,
  }));
  assert.deepEqual(success1.completed, [1]);
  assert.equal(success1.dots, 1);
  await screenshot(page, '05-success.png');
  record('输出动画播放，输出与目标一致后通关', true, success1.modalTitle);

  // 5. 第 2–8 关：逐关写答案通关
  const maxLevel = 9;
  let turtleShotDone = false;
  for (let id = 2; id <= maxLevel; id += 1) {
    // 关闭上一关的弹窗，进入下一关
    await page.click('#modal-layer [data-action="next"]');
    await page.waitForFunction(
      (expected) => window.__codeStickman.state.phase === 'idle'
        && window.__codeStickman.currentLevel.id === expected
        && document.querySelector('#modal-layer').classList.contains('hidden'),
      id,
      { timeout: 12000 },
    );
    await page.waitForTimeout(900);
    const level = await page.evaluate(() => {
      const item = window.__codeStickman.currentLevel;
      return {
        id: item.id,
        title: item.title,
        starter: item.starter,
        solution: item.solution,
        scene: item.scene,
        label: document.querySelector('#level-label').textContent,
      };
    });
    assert.equal(level.id, id);
    await page.fill('#code-input', level.solution);
    await page.click('#btn-run');

    if (id === 3) {
      await page.waitForTimeout(700);
      await screenshot(page, '06-typing.png');
      await page.waitForFunction(() => window.__codeStickman.state.phase === 'success', null, { timeout: 20000 });
    } else if (id === 9) {
      await page.waitForTimeout(1250);
      await screenshot(page, '07-turtle-drawing.png');
      turtleShotDone = true;
      await page.waitForFunction(() => window.__codeStickman.state.phase === 'success', null, { timeout: 20000 });
    } else {
      await page.waitForFunction(() => window.__codeStickman.state.phase === 'success', null, { timeout: 20000 });
    }

    await page.waitForSelector('#modal-layer:not(.hidden)', { state: 'visible', timeout: 8000 });
    await page.waitForTimeout(420);
    const state = await page.evaluate(() => ({
      completed: window.__codeStickman.state.completed.size,
      phase: window.__codeStickman.state.phase,
    }));
    assert.equal(state.completed, id);
    if (id === 4) await screenshot(page, '08-level4-success.png');
    if (id === 9) await screenshot(page, '09-turtle-clear.png');
  }
  assert.equal(turtleShotDone, true);
  record('第 2–9 关逐关通过（含海龟绘图）', true, '9/9 关完成');

  // 6. 通关结算
  await page.click('#modal-layer [data-action="next"]');
  await page.waitForFunction(() => window.__codeStickman.state.phase === 'victory', null, { timeout: 12000 });
  await page.waitForSelector('.victory-title', { state: 'visible', timeout: 8000 });
  await page.waitForTimeout(700);
  const victory = await page.evaluate(() => ({
    title: document.querySelector('.victory-title')?.textContent ?? '',
    stats: [...document.querySelectorAll('.stat b')].map((node) => node.textContent),
  }));
  assert.match(victory.title, /通关/);
  assert.equal(victory.stats[0], '9/9');
  assert.equal(victory.stats[1], '16');
  await screenshot(page, '10-victory.png');
  record('通关结算：9/9 关 · 16 条知识点', true);

  // 7. 知识手册（从结算页打开）
  await page.click('#modal-layer [data-action="codex"]');
  await page.waitForSelector('.codex-grid', { state: 'visible', timeout: 6000 });
  await page.waitForTimeout(600);
  const codex = await page.evaluate(() => ({
    cards: document.querySelectorAll('.kp-card').length,
    errors: document.querySelectorAll('.kp-card.error-card').length,
  }));
  assert.equal(codex.cards, 16);
  assert.ok(codex.errors >= 2);
  await screenshot(page, '11-codex.png');
  await page.click('#modal-layer [data-action="close"]');
  await page.waitForTimeout(400);
  record('视频知识点手册渲染 16 条', true, `其中 ${codex.errors} 条报错知识点`);

  // 8. 玩法说明
  await page.click('#btn-help');
  await page.waitForSelector('.help-grid', { state: 'visible', timeout: 6000 });
  await page.waitForTimeout(400);
  await screenshot(page, '12-help.png');
  await page.click('#modal-layer [data-action="close"]');
  await page.waitForTimeout(300);
  record('玩法说明面板', true);

  // 9. 自由练习 + 目标不符反馈
  await page.evaluate(() => window.__codeStickman.skipToLevel(2));
  await page.waitForTimeout(800);
  await page.fill('#code-input', 'print("hi")');
  await page.click('#btn-run');
  await page.waitForFunction(() => window.__codeStickman.state.phase === 'idle', null, { timeout: 20000 });
  const mismatch = await page.evaluate(() => document.querySelector('#dock-status').textContent);
  assert.match(mismatch, /还差|目标是/);
  await page.waitForTimeout(400);
  await screenshot(page, '13-goal-mismatch.png');
  record('输出不符目标时给出具体差异提示', true, mismatch.slice(0, 40));

  // 10. 编辑器交互：代码块插入 / 提示 / 重置
  await page.click('.token-chip:nth-child(1)');
  const afterToken = await page.inputValue('#code-input');
  assert.ok(afterToken.length > 0);
  await page.click('#btn-hint');
  await page.waitForSelector('.toast', { state: 'visible', timeout: 5000 });
  await page.click('#btn-reset');
  await page.waitForTimeout(300);
  const resetCode = await page.inputValue('#code-input');
  assert.equal(resetCode, 'a = 1\nprint(a)');
  record('代码块插入 / 阶梯提示 / 重置代码', true);

  // 11. 移动端
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const mobileErrors = [];
  mobile.on('pageerror', (error) => mobileErrors.push(error.message));
  await mobile.addInitScript(() => localStorage.clear());
  await mobile.goto(GAME_URL, { waitUntil: 'load' });
  await mobile.waitForFunction(() => Boolean(window.__codeStickman) && window.__codeStickman.ready, null, { timeout: 30000 });
  await mobile.waitForTimeout(1800);
  await screenshot(mobile, '14-mobile-start.png');
  await mobile.click('#start-button');
  await mobile.waitForTimeout(1800);
  const mobileLayout = await mobile.evaluate(() => {
    const dock = document.querySelector('#dock').getBoundingClientRect();
    const missionButton = document.querySelector('#btn-mission');
    return {
      dockVisible: dock.width > 300 && dock.bottom <= window.innerHeight,
      missionButtonVisible: getComputedStyle(missionButton).display !== 'none',
      runVisible: document.querySelector('#btn-run').getBoundingClientRect().width > 0,
    };
  });
  assert.equal(mobileLayout.dockVisible, true);
  assert.equal(mobileLayout.missionButtonVisible, true);
  assert.equal(mobileLayout.runVisible, true);
  await screenshot(mobile, '15-mobile-game.png');
  await mobile.click('#btn-mission');
  await mobile.waitForTimeout(400);
  await screenshot(mobile, '16-mobile-mission.png');
  await mobile.close();
  record('移动端布局可用（编辑器 / 任务抽屉）', true, mobileErrors.length ? mobileErrors.join(';') : '');

  // 12. 控制台零错误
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
