/**
 * 有界面 Chrome 的真实操作巡检：
 * 点击、按住 W 行走、移动鼠标转视角、按 E、点按钮、播放动画、Esc 层级。
 * 用法：node scripts/headed-user-test.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const CHROME = process.env.CHROME_PATH ?? (fs.existsSync(EDGE) ? EDGE : 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const PORT = 9333;
const PROFILE = path.join(process.env.TEMP ?? '.', `dsh-ccm-headed-${Date.now()}`);
const ARTIFACTS = path.join(ROOT, 'artifacts', 'user-test');
fs.mkdirSync(ARTIFACTS, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.errors = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
        return;
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        this.errors.push(`[exception] ${msg.params.exceptionDetails?.text ?? ''} ${msg.params.exceptionDetails?.exception?.description ?? ''}`);
      }
      if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        const text = msg.params.args?.map((a) => a.value ?? a.description ?? '').join(' ');
        if (text && !text.includes('favicon')) this.errors.push(`[console] ${text}`);
      }
      if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
        if (!msg.params.entry.text.includes('favicon')) this.errors.push(`[log] ${msg.params.entry.text}`);
      }
    });
  }

  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP timeout: ${method}`));
        }
      }, 60000);
    });
  }

  async eval(expression) {
    const r = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result?.value;
  }

  async clickSelector(selector) {
    await this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (el) el.scrollIntoView({block:'center', inline:'nearest'});
      return !!el;
    })()`);
    await sleep(120);
    const rect = await this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {x:r.left+r.width/2, y:r.top+r.height/2, w:r.width, h:r.height, top:r.top, bottom:r.bottom};
    })()`);
    if (!rect) throw new Error(`找不到元素: ${selector}`);
    // 点击点稍微往按钮内部收 4px，避免边框/布局微动导致命中父容器
    const y = Math.min(rect.bottom - 4, Math.max(rect.top + 4, rect.y + 4));
    await this.mouseClick(rect.x, y);
    return rect;
  }

  async mouseClick(x, y) {
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }

  async keyDown(code) {
    const map = {
      KeyW: ['w', 87], KeyA: ['a', 65], KeyS: ['s', 83], KeyD: ['d', 68],
      KeyE: ['e', 69], ShiftLeft: ['Shift', 16], Escape: ['Escape', 27], Tab: ['Tab', 9],
    };
    const [key, vk] = map[code] ?? [code, 0];
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  }

  async keyUp(code) {
    const map = {
      KeyW: ['w', 87], KeyA: ['a', 65], KeyS: ['s', 83], KeyD: ['d', 68],
      KeyE: ['e', 69], ShiftLeft: ['Shift', 16], Escape: ['Escape', 27], Tab: ['Tab', 9],
    };
    const [key, vk] = map[code] ?? [code, 0];
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  }

  async shot(name) {
    const r = await this.send('Page.captureScreenshot', { format: 'png' });
    const file = path.join(ARTIFACTS, `${name}.png`);
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
    return file;
  }
}

async function waitForVersion(timeout = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (res.ok) return await res.json();
    } catch {
      /* retry */
    }
    await sleep(250);
  }
  throw new Error('headed Chrome CDP 未启动');
}

async function main() {
  fs.mkdirSync(PROFILE, { recursive: true });
  const args = [
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${PROFILE}`,
    '--window-size=1280,820',
    '--window-position=40,40',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-extensions',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--disable-background-timer-throttling',
    '--disable-features=CalculateNativeWinOcclusion,IntensiveWakeUpThrottling',
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    '--autoplay-policy=no-user-gesture-required',
    'http://127.0.0.1:5173/',
  ];
  const child = spawn(CHROME, args, { detached: true, stdio: 'ignore' });
  child.unref();
  await waitForVersion();
  await sleep(1800);
  const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = targets.find((t) => t.type === 'page' && t.url.includes('5173')) ?? targets.find((t) => t.type === 'page');
  if (!page) throw new Error('没有页面目标');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  const cdp = new CDP(ws);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  await cdp.send('Page.bringToFront').catch(() => {});
  const report = { steps: [], errors: [], screenshots: [] };
  const step = (name, ok, info) => {
    report.steps.push({ name, ok, info });
    console.log(`${ok ? '✓' : '✗'} ${name}${info ? ' — ' + info : ''}`);
  };
  const waitUntil = async (expr, timeout = 12000, interval = 300) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      try {
        if (await cdp.eval(expr)) return true;
      } catch {
        /* retry */
      }
      await sleep(interval);
    }
    return false;
  };

  try {
    await cdp.eval(`localStorage.clear(); 'cleared'`);
    await cdp.send('Page.navigate', { url: 'http://127.0.0.1:5173/' });
    // 等待 3D 场馆真正构建完成（带 GPU 的有界面 Chrome 可能比无头慢）
    let ready = false;
    for (let i = 0; i < 120; i++) {
      await sleep(500);
      try {
        ready = await cdp.eval(`!!window.__museum && window.__museum.getState().mode === 'intro'`);
        if (ready) break;
      } catch {
        /* context 可能正在重建 */
      }
    }
    if (!ready) {
      const diag = await cdp.eval(`({boot:window.__bootLog?.slice(-6), vis:document.visibilityState, hidden:document.hidden, mode:window.__museum?.getState?.().mode, text:document.body.innerText.slice(0,200)})`);
      throw new Error(`等待场馆启动超时: ${JSON.stringify(diag)}`);
    }
    await sleep(500);
    step('开场界面', await cdp.eval(`!document.querySelector('#intro').classList.contains('hidden')`), '');
    await cdp.shot('01-intro').then((f) => report.screenshots.push(f));

    // 有界面浏览器启动后可能被其他窗口遮挡；先激活，避免 pointer lock 因失焦被拒绝
    await cdp.send('Page.bringToFront').catch(() => {});
    await sleep(400);
    await cdp.clickSelector('#btn-start');
    await waitUntil(`window.__museum.getState().mode === 'explore' && window.__museum.guide.state().active && !!window.__museum.guide.state().step`, 20000);    await sleep(500);
    const started = await cdp.eval(`({
      mode: window.__museum.getState().mode,
      locked: !!document.pointerLockElement,
      guide: window.__museum.guide.state(),
      voice: window.__museum.voice.state(),
      lockHint: !document.querySelector('#lock-hint').classList.contains('hidden')
    })`);
    step('点击进入场馆', started.mode === 'explore', JSON.stringify(started));
    if (!started.locked) {
      // 浏览器有时会拒绝第一次指针锁定，像用户一样再点一次画面
      await cdp.mouseClick(640, 420);
      await waitUntil(`!!document.pointerLockElement`, 4000);
      started.locked = await cdp.eval(`!!document.pointerLockElement`);
    }
    step('指针锁定', started.locked, started.locked ? 'locked' : '未锁定（可点击画面重试）');
    await cdp.send('Page.bringToFront').catch(() => {});
    step('小智开始引导', started.guide.active, started.guide.title ?? '');
    step('自然人声开始播放', started.voice.speaking, `duration=${started.voice.duration}`);
    await cdp.eval(`window.__museum.app.setQuality('performance'); 'perf'`);
    await sleep(400);
    await cdp.shot('02-start').then((f) => report.screenshots.push(f));

    const before = await cdp.eval(`({x:window.__museum.getState().player.x, z:window.__museum.getState().player.z, yaw:window.__museum.getState().player.yaw})`);
    await cdp.keyDown('KeyW');
    await sleep(3000);
    await cdp.keyUp('KeyW');
    await sleep(300);
    const after = await cdp.eval(`({x:window.__museum.getState().player.x, z:window.__museum.getState().player.z, yaw:window.__museum.getState().player.yaw, fps:window.__museum.getState().stats.fps})`);
    const moved = Math.hypot(after.x - before.x, after.z - before.z);
    step('按住 W 可以行走', moved > 0.5, `移动 ${moved.toFixed(2)} 米，fps≈${after.fps}`);

    for (let i = 0; i < 5; i++) {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700 + i * 40, y: 460 + i * 8, movementX: 40, movementY: 8 });
      await sleep(40);
    }
    const yawAfter = await cdp.eval(`window.__museum.getState().player.yaw`);
    step('移动鼠标可以转视角', Math.abs(yawAfter - after.yaw) > 0.002, `△yaw=${(yawAfter - after.yaw).toFixed(3)}`);
    await cdp.shot('03-walk').then((f) => report.screenshots.push(f));

    // 指针锁定时的键盘引导快捷键
    if (!(await cdp.eval(`!!document.pointerLockElement`))) {
      await cdp.send('Page.bringToFront').catch(() => {});
      await cdp.mouseClick(640, 420);
      await waitUntil(`!!document.pointerLockElement`, 4000);
    }
    await cdp.send('Page.bringToFront').catch(() => {});
    await sleep(500);
    const lockTip = await cdp.eval(`({visible:!document.querySelector('#guide-lock-tip').classList.contains('hidden'), text:document.querySelector('#guide-lock-tip').textContent.trim()})`);
    step('锁定鼠标时显示快捷键提示', lockTip.visible, lockTip.text.slice(0, 50));
    await cdp.keyDown('KeyT');
    await cdp.keyUp('KeyT');
    await sleep(2600);
    let guide = await cdp.eval(`window.__museum.guide.state()`);
    step('按 T 可“带我过去”', !!guide.active, JSON.stringify(guide));
    // 到中央后会切到下一个目标，再带一次去 01 号展厅
    await waitUntil(`window.__museum.guide.state().step === 'travel-origins'`, 12000);
    await cdp.keyDown('KeyT');
    await cdp.keyUp('KeyT');
    await waitUntil(`window.__museum.getState().zone === 'origins' && !window.__museum.guide.state().teleporting`, 12000);
    guide = await cdp.eval(`window.__museum.guide.state()`);
    const zone = await cdp.eval(`window.__museum.getState().zone`);
    step('引导到达展区', !!zone, `zone=${zone}, step=${guide.step}`);
    await waitUntil(`window.__museum.guide.state().step === 'main-abacus'`, 12000);
    await cdp.keyDown('KeyT');
    await cdp.keyUp('KeyT');
    await waitUntil(`!window.__museum.guide.state().teleporting`, 12000);
    // 如果第一次带路因帧率/时序没到展品，再按一次 T 重试
    if (!(await cdp.eval(`!!window.__museum.getNearest()`))) {
      await cdp.keyDown('KeyT');
      await cdp.keyUp('KeyT');
      await waitUntil(`!window.__museum.guide.state().teleporting`, 12000);
    }
    guide = await cdp.eval(`window.__museum.guide.state()`);
    step('引导到达主展品', guide.step === 'main-abacus' || guide.step === 'story-abacus', guide.step ?? '');
    const preInteract = await cdp.eval(`({mode:window.__museum.getState().mode, locked:!!document.pointerLockElement, player:window.__museum.getState().player, nearest:window.__museum.getNearest(), prompt:document.querySelector('#prompt')?.className, promptTitle:document.querySelector('#prompt-title')?.textContent, guide:window.__museum.guide.state()})`);
    console.log('按 E 前诊断：', JSON.stringify(preInteract));
    await cdp.keyDown('KeyE');
    await cdp.keyUp('KeyE');
    await waitUntil(`window.__museum.getState().mode === 'focus'`, 5000);
    await sleep(600);
    const focused = await cdp.eval(`({mode:window.__museum.getState().mode, name:document.querySelector('#focus-name')?.textContent, op:document.querySelector('#op-guide-text')?.textContent})`);
    step('按 E 进入展品', focused.mode === 'focus', focused.name ?? '');
    step('展品内显示显眼操作提示', !!focused.op, focused.op ?? '');
    await cdp.shot('04-focus').then((f) => report.screenshots.push(f));

    await cdp.clickSelector('#mission-assist');
    await sleep(1600);
    const reward = await cdp.eval(`({modal:window.__museum.getState().modal, progress:window.__museum.getState().progress})`);
    step('「帮我完成」完成实验', reward.modal === 'reward' || reward.progress.completed.length > 0, JSON.stringify(reward.progress));
    if (reward.modal === 'reward') {
      await cdp.clickSelector('#reward-primary');
      await sleep(1500);
    }
    guide = await cdp.eval(`window.__museum.guide.state()`);
    step('完成后引导切到动画目标', String(guide.step).startsWith('story-'), guide.step ?? '');

    await cdp.clickSelector('#guide-teleport');
    await waitUntil(`window.__museum.getState().mode === 'explore' && !window.__museum.guide.state().teleporting`, 8000);
    await cdp.keyDown('KeyE');
    await cdp.keyUp('KeyE');
    const secondFocus = await waitUntil(`window.__museum.getState().mode === 'focus'`, 5000);
    if (!secondFocus) {
      const dbg = await cdp.eval(`({mode:window.__museum.getState().mode, nearest:window.__museum.getNearest(), guide:window.__museum.guide.state(), modal:window.__museum.getState().modal, player:window.__museum.getState().player})`);
      console.log('第二次聚焦失败诊断：', JSON.stringify(dbg));
      await cdp.keyDown('KeyE');
      await cdp.keyUp('KeyE');
      await waitUntil(`window.__museum.getState().mode === 'focus'`, 4000);
    }
    await sleep(700);
    step('可再次进入展品看动画', await cdp.eval(`window.__museum.getState().mode === 'focus'`), '');
    await cdp.eval(`window.__clickLog=[];
      ['pointerdown','mousedown','mouseup','click'].forEach(t=>document.addEventListener(t,(e)=>{window.__clickLog.push({t, target:e.target?.id||e.target?.className||e.target?.tagName, x:e.clientX, y:e.clientY});},true)); 'log'`);
    await cdp.clickSelector('#focus-tab-knowledge');
    await sleep(600);
    console.log('点击日志：', JSON.stringify(await cdp.eval(`window.__clickLog`)));
    await sleep(1900);
    const storyDiag = await cdp.eval(`({
      mode: window.__museum.getState().mode,
      locked: !!document.pointerLockElement,
      dockKn: document.querySelector('#dock-knowledge')?.className,
      tabKn: document.querySelector('#focus-tab-knowledge')?.className,
      tabRect: (()=>{const r=document.querySelector('#focus-tab-knowledge')?.getBoundingClientRect(); return r?{x:r.x,y:r.y,w:r.width,h:r.height}:null})(),
      atPoint: (()=>{const r=document.querySelector('#focus-tab-knowledge')?.getBoundingClientRect(); if(!r) return null; const e=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2); return e?{tag:e.tagName,id:e.id,cls:e.className}:null})(),
      story: window.__museum.story.state(),
      root: document.querySelector('#story-player')?.className,
      win: {w: innerWidth, h: innerHeight},
      caption: document.querySelector('.story-caption')?.textContent?.slice(0,30)
    })`);
    console.log('故事诊断：', JSON.stringify(storyDiag));
    const story = await cdp.eval(`({story:window.__museum.story.state(), voice:window.__museum.voice.state(), caption:document.querySelector('.story-caption')?.textContent, controls:document.querySelectorAll('.story-controls button').length})`);
    step('知识动画自动播放', story.story.playing, story.caption?.slice(0, 40) ?? '');
    step('自然人声与字幕同步', story.voice.speaking, `time=${story.voice.time?.toFixed(1)} / ${story.voice.duration}`);
    step('播放控件齐全', story.controls >= 5, `${story.controls} 个按钮`);
    await cdp.shot('05-story').then((f) => report.screenshots.push(f));

    await cdp.clickSelector('.story-expand');
    await sleep(700);
    const expanded = await cdp.eval(`({expanded:document.querySelector('#story-player').classList.contains('expanded'), root:document.querySelector('#story-player').className, mode:window.__museum.getState().mode})`);
    step('动画可全屏', expanded.expanded, JSON.stringify(expanded));
    await cdp.keyDown('Escape');
    await cdp.keyUp('Escape');
    await sleep(600);
    const collapsed = await cdp.eval(`({expanded:document.querySelector('#story-player').classList.contains('expanded'), mode:window.__museum.getState().mode})`);
    step('Esc 只收起全屏、不退出展品', !collapsed.expanded && collapsed.mode === 'focus', JSON.stringify(collapsed));
    await cdp.shot('05-story-full').then((f) => report.screenshots.push(f));

    await cdp.clickSelector('.story-skip');
    await sleep(1200);
    await cdp.keyDown('Escape');
    await cdp.keyUp('Escape');
    await cdp.send('Page.bringToFront').catch(() => {});
    await waitUntil(`window.__museum.getState().mode === 'explore'`, 12000);
    await waitUntil(`window.__museum.guide.state().active && String(window.__museum.guide.state().step).startsWith('travel-')`, 8000);
    await sleep(500);
    const afterStory = await cdp.eval(`({mode:window.__museum.getState().mode, progress:window.__museum.getState().progress, guide:window.__museum.guide.state()})`);
    step('跳过讲解会记录学习进度', afterStory.progress.learned >= 1, JSON.stringify(afterStory.progress));
    step('退出展品后引导继续', afterStory.mode === 'explore' && afterStory.guide.active, JSON.stringify({mode: afterStory.mode, guide: afterStory.guide}));

    // 声音设置（V 快捷键，锁定鼠标时也能用）
    await cdp.keyDown('KeyV');
    await cdp.keyUp('KeyV');
    await sleep(600);
    const mixer = await cdp.eval(`({open:!document.querySelector('#audio-mixer').classList.contains('hidden'), voice:document.querySelector('#mixer-voice-state')?.textContent})`);
    step('按 V 打开声音设置面板', mixer.open, mixer.voice ?? '');
    await cdp.eval(`(() => { const m=document.querySelector('#vol-music'); m.value='18'; m.dispatchEvent(new Event('input',{bubbles:true})); const v=document.querySelector('#vol-voice'); v.value='65'; v.dispatchEvent(new Event('input',{bubbles:true})); return 'ok'; })()`);
    await sleep(300);
    const vols = await cdp.eval(`window.__museum.app.audio.getSettings()`);
    step('音乐/讲解音量可分别调节', Math.abs(vols.music - 0.18) < 0.02 && Math.abs(vols.voice - 0.65) < 0.02, JSON.stringify(vols));
    await cdp.keyDown('KeyV');
    await cdp.keyUp('KeyV');
    await sleep(300);

    // Esc 层级 / 指针锁定恢复
    await cdp.keyDown('Escape');
    await cdp.keyUp('Escape');
    await waitUntil(`!document.pointerLockElement`, 4000);
    const lockHintVisible = await cdp.eval(`!document.querySelector('#lock-hint').classList.contains('hidden')`);
    step('Esc 释放鼠标', !(await cdp.eval(`!!document.pointerLockElement`)), `lockHint=${lockHintVisible}`);
    await cdp.send('Page.bringToFront').catch(() => {});
    await cdp.mouseClick(640, 420);
    await waitUntil(`!!document.pointerLockElement`, 5000);
    const relocked = await cdp.eval(`!!document.pointerLockElement`);
    step('点击后恢复指针锁定', relocked, relocked ? 'locked' : '浏览器未授予，可手动点击');
    await cdp.shot('06-guide').then((f) => report.screenshots.push(f));
  } catch (err) {
    step('测试流程异常', false, err.message);
    console.error(err);
    try {
      const dbg = await cdp.eval(`({url:location.href, title:document.title, ready:document.readyState, hasApp:!!window.__museum, text:document.body.innerText.slice(0,300), mode:window.__museum?.getState?.().mode})`);
      console.log('页面诊断：', JSON.stringify(dbg));
      report.screenshots.push(await cdp.shot('99-error'));
    } catch (e) {
      console.error('诊断失败', e);
    }
  } finally {
    report.errors = cdp.errors;
    report.passed = report.steps.filter((s) => s.ok).length;
    report.failed = report.steps.filter((s) => !s.ok).length;
    fs.writeFileSync(path.join(ARTIFACTS, 'report.json'), JSON.stringify(report, null, 2), 'utf8');
    console.log(`\n结果：${report.passed} 通过 / ${report.failed} 失败；控制台错误 ${report.errors.length} 条`);
    if (report.errors.length) console.log(report.errors.slice(0, 10).join('\n'));
    try {
      await cdp.send('Browser.close');
    } catch {
      /* ignore */
    }
    ws.close();
    setTimeout(() => process.exit(report.failed > 0 || report.errors.length > 0 ? 1 : 0), 400);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
