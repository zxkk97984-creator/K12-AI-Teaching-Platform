/**
 * 整馆自动化巡检：逐个展区、逐个展品聚焦、截图、切知识页、debugSolve、处理通关弹窗。
 * 运行：node scripts/e2e.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const PORT = 9222;
const URL = 'http://127.0.0.1:5173/';
const OUT = path.resolve('artifacts/e2e');
fs.mkdirSync(OUT, { recursive: true });
const LOGS = [];
const ERRORS = [];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getTarget() {
  const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
  const list = await res.json();
  const page = list.find((t) => t.type === 'page');
  if (!page) throw new Error('没有 Chrome 页面');
  return page;
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id) {
        const p = this.pending.get(msg.id);
        if (p) {
          this.pending.delete(msg.id);
          if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
          else p.resolve(msg.result);
        }
      } else if (msg.method === 'Runtime.consoleAPICalled') {
        const text = (msg.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ');
        LOGS.push(`[${msg.params.type}] ${text}`);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails;
        ERRORS.push(`[exception] ${d.text} ${d.exception?.description ?? ''}`);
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
          reject(new Error(`CDP 超时: ${method}`));
        }
      }, 30000);
    });
  }
}

async function main() {
  const target = await getTarget();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  const cdp = new CDP(ws);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  const evalJs = async (expression) => {
    const r = await cdp.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description ?? ''));
    return r.result?.value;
  };

  const shot = async (name) => {
    const r = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(OUT, name), Buffer.from(r.data, 'base64'));
  };

  const waitMode = async (wanted, timeout = 25000) => {
    const t0 = Date.now();
    let mode = null;
    while (Date.now() - t0 < timeout) {
      try {
        mode = await evalJs('window.__museum?.getState?.().mode ?? null');
      } catch {
        mode = null;
      }
      if (Array.isArray(wanted) ? wanted.includes(mode) : mode === wanted) return mode;
      await sleep(300);
    }
    return mode;
  };

  await cdp.send('Page.navigate', { url: URL });
  await waitMode('intro', 120000);
  await evalJs("document.getElementById('btn-start').click(); true");
  await waitMode('explore', 20000);
  await evalJs('window.__museum.app.ui.showLockHint(false); window.__museum.app.ui.setFacing(null); true');
  await sleep(600);
  await shot('00-rotunda.png');

  const exhibits = await evalJs('window.__museum.listExhibits()');
  const zones = ['origins', 'electronic', 'transistor', 'personal', 'internet', 'ai'];
  const report = { zones: {}, errorsBefore: await evalJs('window.__museum.getState().errors.length') };

  for (const zone of zones) {
    await evalJs(`window.__museum.teleportToZoneView('${zone}', 22.5); window.__museum.app.player.syncCamera(); true`);
    await sleep(900);
    await shot(`zone-${zone}.png`);
    report.zones[zone] = [];
    const list = exhibits.filter((e) => e.zone === zone);
    for (const ex of list) {
      const mode = await evalJs('window.__museum.getState().mode');
      if (mode === 'overlay') {
        await evalJs('window.__museum.closeOverlay(); true');
        await waitMode(['explore', 'focus'], 8000);
      }
      if (mode === 'focus') {
        await evalJs('window.__museum.closeFocus(); true');
        await waitMode('explore', 8000);
      }
      await evalJs(`window.__museum.focusExhibit('${ex.id}'); true`);
      await waitMode('focus', 8000);
      await sleep(1100);
      await shot(`ex-${ex.id}.png`);
      await evalJs('window.__museum.openKnowledge(); true');
      await sleep(450);
      await shot(`kn-${ex.id}.png`);
      await evalJs('window.__museum.openExperiment(); true');
      await sleep(200);
      let solved = false;
      try {
        await evalJs(`(async()=>{const e=window.__museum.app.getExhibit('${ex.id}'); if(e && e.debugSolve) await e.debugSolve(); return true})()`);
        solved = true;
      } catch (err) {
        ERRORS.push(`[solve] ${ex.id}: ${err.message}`);
      }
      await sleep(1500);
      let modeAfter = await evalJs('window.__museum.getState().mode');
      if (modeAfter === 'overlay') {
        await shot(`reward-${ex.id}.png`);
        const modal = await evalJs('window.__museum.getState().modal');
        if (modal === 'reward') await evalJs('window.__museum.closeReward(); true');
        else await evalJs('window.__museum.closeOverlay(); true');
        await sleep(900);
        modeAfter = await evalJs('window.__museum.getState().mode');
      }
      const errs = await evalJs('window.__museum.getState().errors');
      report.zones[zone].push({ id: ex.id, solved, modeAfter, errors: errs.length, lastError: errs[errs.length - 1] ?? null });
      if (modeAfter === 'focus') {
        await evalJs('window.__museum.closeFocus(); true');
        await waitMode('explore', 8000);
      } else if (modeAfter === 'overlay') {
        await evalJs('window.__museum.closeOverlay(); true');
        await waitMode('explore', 8000);
      }
      await sleep(350);
    }
  }

  // 界面巡检
  await evalJs("window.__museum.teleportToZoneView('origins', 22.5); window.__museum.app.player.syncCamera(); true");
  await sleep(500);
  await evalJs('window.__museum.openProgress(); true');
  await sleep(600);
  await shot('ui-progress.png');
  await evalJs('window.__museum.closeOverlay(); true');
  await sleep(700);
  await evalJs('window.__museum.openMap(); true');
  await sleep(600);
  await shot('ui-map.png');
  await evalJs('window.__museum.closeOverlay(); true');
  await sleep(700);
  await evalJs('window.__museum.openHelp(); true');
  await sleep(500);
  await shot('ui-help.png');
  await evalJs('window.__museum.closeOverlay(); true');
  await sleep(700);
  await evalJs('window.__museum.openChallenge(); true');
  await sleep(600);
  await shot('ui-challenge.png');
  await evalJs('window.__museum.closeOverlay(); true');
  await sleep(700);
  await evalJs("window.__museum.openQuiz('origins'); true");
  await sleep(700);
  await shot('ui-quiz.png');
  await evalJs('window.__museum.closeOverlay(); true');
  await sleep(700);

  const state = await evalJs('JSON.stringify(window.__museum.getState())');
  const errors = await evalJs('JSON.stringify(window.__museum.getState().errors)');
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ state: JSON.parse(state), errors: JSON.parse(errors), zones: report.zones, console: LOGS, exceptions: ERRORS }, null, 2));
  console.log('STATE', state);
  console.log('APP_ERRORS', errors);
  if (LOGS.length) console.log('CONSOLE', LOGS.slice(-25).join('\n'));
  if (ERRORS.length) console.log('EXCEPTIONS', ERRORS.slice(-10).join('\n'));
  ws.close();
  setTimeout(() => process.exit(0), 200);
}

main().catch((e) => {
  console.error(e);
  fs.writeFileSync(path.join(OUT, 'fatal.txt'), String(e.stack ?? e));
  process.exit(1);
});
