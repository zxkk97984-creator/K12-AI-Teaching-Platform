/** 关键真实交互巡检（非 debugSolve）：算盘拾取、逻辑实验室、IBM 终端、Mac 桌面、题库界面。 */
import fs from 'node:fs';
import path from 'node:path';

const PORT = 9222;
const URL = 'http://127.0.0.1:5173/';
const OUT = path.resolve('artifacts/interactions');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const logs = [];

async function getTarget() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  return list.find((t) => t.type === 'page');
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
          msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result);
        }
      } else if (msg.method === 'Runtime.consoleAPICalled') {
        const text = (msg.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ');
        logs.push(`[${msg.params.type}] ${text}`);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails;
        logs.push(`[exception] ${d.text} ${d.exception?.description ?? ''}`);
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
          reject(new Error(`timeout ${method}`));
        }
      }, 45000);
    });
  }
}

const target = await getTarget();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => {
  ws.addEventListener('open', res, { once: true });
  ws.addEventListener('error', rej, { once: true });
});
const cdp = new CDP(ws);
await cdp.send('Page.enable');
await cdp.send('Runtime.enable');
await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

async function evalJs(expression) {
  const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result?.value;
}
async function shot(name) {
  const r = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(OUT, name), Buffer.from(r.data, 'base64'));
}
async function waitMode(wanted, timeout = 25000) {
  const t0 = Date.now();
  let mode = null;
  while (Date.now() - t0 < timeout) {
    mode = await evalJs('window.__museum?.getState?.().mode ?? null').catch(() => null);
    if (mode === wanted) return mode;
    await sleep(250);
  }
  return mode;
}
async function clickText(selector, text) {
  return evalJs(`(()=>{const els=[...document.querySelectorAll(${JSON.stringify(selector)})];const el=els.find(e=>e.textContent.includes(${JSON.stringify(text)})&&!e.disabled);if(!el)return {ok:false,count:els.length};el.click();return {ok:true,text:el.textContent.trim()}})()`);
}

// 1. 重置并进入
await cdp.send('Page.navigate', { url: URL });
await waitMode('intro', 120000);
await evalJs("localStorage.removeItem('ccm.museum.progress.v1'); location.reload(); true").catch(() => {});
await waitMode('intro', 120000);
await evalJs("document.getElementById('btn-start').click(); true");
await waitMode('explore', 20000);
await evalJs('window.__museum.app.ui.showLockHint(false); window.__museum.app.ui.setFacing(null); true');
await sleep(500);

// 2. 算盘：真实 3D 拾取
await evalJs("window.__museum.teleportToZoneView('origins', 21.5); window.__museum.app.player.syncCamera(); window.__museum.focusExhibit('abacus'); true");
await waitMode('focus');
await sleep(1100);
const abacusPoint = await evalJs("window.__museum.screenPoint('abacus', 24)");
await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: abacusPoint.x, y: abacusPoint.y });
await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: abacusPoint.x, y: abacusPoint.y, button: 'left', clickCount: 1 });
await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: abacusPoint.x, y: abacusPoint.y, button: 'left', clickCount: 1 });
await sleep(600);
const abacusState = await evalJs("JSON.stringify({status:document.querySelector('#dock-status')?.textContent, errors:window.__museum.getState().errors})");
results.push({ test: 'abacus-click', point: abacusPoint, state: abacusState });
await shot('abacus-click.png');
await evalJs('window.__museum.closeFocus(); true');
await waitMode('explore');

// 3. 逻辑实验室：真实 DOM 操作完成两项挑战
await evalJs("window.__museum.teleportToZoneView('transistor', 22); window.__museum.app.player.syncCamera(); window.__museum.focusExhibit('logic-lab'); true");
await waitMode('focus');
await sleep(1100);
const gateClick = await clickText('#dock-experiment button', 'AND 与门');
await clickText('#dock-experiment button', '输入 A=B=1');
await clickText('#dock-experiment button', '验证答案');
await sleep(500);
const logicStep = await evalJs("window.__museum.app.progress.hasTaskStep('transistor','logic')");
for (const bit of ['8 位', '2 位', '1 位']) await clickText('#dock-experiment button', bit);
await clickText('#dock-experiment button', '验证答案');
await sleep(1500);
let modeAfter = await evalJs('window.__museum.getState().mode');
if (modeAfter === 'overlay') {
  await shot('logic-reward.png');
  await evalJs('window.__museum.closeReward(); true');
  await sleep(900);
}
const logicState = await evalJs("JSON.stringify({logic:window.__museum.app.progress.hasTaskStep('transistor','logic'),binary:window.__museum.app.progress.hasTaskStep('transistor','binary'),completed:window.__museum.app.progress.getState().completed,badge:window.__museum.app.progress.getState().badges,errors:window.__museum.getState().errors})");
results.push({ test: 'logic-lab', gateClick, logicStep, state: logicState });
await shot('logic-lab-completed.png');
if ((await evalJs('window.__museum.getState().mode')) === 'focus') {
  await evalJs('window.__museum.closeFocus(); true');
  await waitMode('explore');
}

// 4. IBM PC：终端命令
await evalJs("window.__museum.teleportToZoneView('personal', 21.5); window.__museum.app.player.syncCamera(); window.__museum.focusExhibit('ibm-pc'); true");
await waitMode('focus');
await sleep(1100);
const powerClick = await clickText('#dock-experiment button', '按下电源开关');
await sleep(2600);
const termOpen = await evalJs('window.__museum.getState().screenOverlay');
const termCommands = [];
for (const cmd of ['DIR', 'TYPE README.TXT', 'RUN DEMO']) {
  termCommands.push(await evalJs(`(()=>{const i=document.querySelector('.crt-input');if(!i)return 'no-input';i.value=${JSON.stringify(cmd)};i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));return 'sent:'+i.value})()`));
  await sleep(350);
}
await shot('ibm-terminal.png');
const ibmState = await evalJs("JSON.stringify({cli:window.__museum.app.progress.hasTaskStep('personal','cli'),errors:window.__museum.getState().errors,terminalText:document.querySelector('.crt-term-lines')?.innerText.slice(-300)})");
results.push({ test: 'ibm-terminal', powerClick, termOpen, termCommands, state: ibmState });
await evalJs('window.__museum.app.ui.closeScreenOverlay(); true');
await sleep(600);
await evalJs('window.__museum.closeFocus(); true');
await waitMode('explore');

// 5. Macintosh：桌面、导览、画图
await evalJs("window.__museum.teleportToZoneView('personal', 21.5); window.__museum.app.player.syncCamera(); window.__museum.focusExhibit('macintosh'); true");
await waitMode('focus');
await sleep(1100);
await clickText('#dock-experiment button', '按下电源开关');
await sleep(2300);
let desktopOpen = await evalJs('window.__museum.getState().screenOverlay');
await shot('mac-desktop.png');
// 双击导览
await evalJs("(()=>{const el=[...document.querySelectorAll('.gui-icon')].find(e=>e.textContent.includes('导览'));if(!el)return false;el.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));return true})()");
await sleep(300);
// 双击画图
await evalJs("(()=>{const el=[...document.querySelectorAll('.gui-icon')].find(e=>e.textContent.includes('画图'));if(!el)return false;el.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));return true})()");
await sleep(400);
const paintResult = await evalJs(`(()=>{const g=document.querySelector('#mac-paint');if(!g)return 'no-grid';const r=g.getBoundingClientRect();let n=0;for(let row=0;row<3;row++){for(let col=0;col<4;col++){const x=r.left+20+col*34,y=r.top+20+row*34;const el=document.elementFromPoint(x,y);if(el&&el.tagName==='I'){el.dispatchEvent(new PointerEvent('pointerdown',{clientX:x,clientY:y,bubbles:true,pointerId:1}));n++;}}}return n})()`);
await sleep(500);
await shot('mac-paint.png');
const guiDone = await evalJs("window.__museum.app.progress.hasTaskStep('personal','gui')");
modeAfter = await evalJs('window.__museum.getState().mode');
if (modeAfter === 'overlay') {
  await shot('personal-reward.png');
  await evalJs('window.__museum.closeReward(); true');
  await sleep(900);
}
results.push({ test: 'mac', desktopOpen, paintResult, guiDone, state: await evalJs("JSON.stringify({completed:window.__museum.app.progress.getState().completed,badges:window.__museum.app.progress.getState().badges,errors:window.__museum.getState().errors})") });
await evalJs('window.__museum.app.ui.closeScreenOverlay(); true').catch(() => {});
await sleep(700);
if ((await evalJs('window.__museum.getState().mode')) === 'focus') {
  await evalJs('window.__museum.closeFocus(); true');
  await waitMode('explore');
}

// 6. 题库 UI 全流程（逐题点击第一个选项，验证界面不会崩溃）
await evalJs("window.__museum.teleportToZoneView('origins', 21.5); window.__museum.app.player.syncCamera(); true");
await sleep(400);
await evalJs("window.__museum.openQuiz('origins'); true");
await sleep(600);
const quizInfo = [];
for (let q = 0; q < 3; q++) {
  const qstate = await evalJs("JSON.stringify({q:document.querySelector('#quiz-q')?.textContent?.slice(0,80),options:[...document.querySelectorAll('.quiz-option')].map(b=>b.textContent.slice(0,40))})");
  quizInfo.push(qstate);
  await evalJs("(()=>{const b=document.querySelector('.quiz-option:not([disabled])');if(b)b.click();return true})()");
  await sleep(350);
  await evalJs("(()=>{const b=document.querySelector('#quiz-next');if(b)b.click();return true})()");
  await sleep(450);
}
await shot('quiz-result.png');
const quizState = await evalJs("JSON.stringify({body:document.querySelector('#quiz-body')?.innerText.slice(-300),screen:window.__museum.getState().modal})");
results.push({ test: 'quiz', quizInfo, state: quizState });
await evalJs('window.__museum.closeOverlay(); true');

// 7. 其他覆盖层截图
for (const [name, fn] of [
  ['progress', 'window.__museum.openProgress()'],
  ['map', 'window.__museum.openMap()'],
  ['help', 'window.__museum.openHelp()'],
  ['challenge', 'window.__museum.openChallenge()'],
]) {
  await evalJs(fn + '; true').catch(() => {});
  await sleep(500);
  await shot(`ui-${name}.png`);
  const state = await evalJs("JSON.stringify({modal:window.__museum.getState().modal,hidden:document.querySelector('#modal')?.classList.contains('hidden'),text:document.querySelector('#modal-body')?.innerText.slice(0,80)})");
  results.push({ test: `overlay-${name}`, state });
  await evalJs('window.__museum.closeOverlay(); true');
  await sleep(450);
}

const finalState = await evalJs('JSON.stringify(window.__museum.getState())');
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ results, finalState: JSON.parse(finalState), logs: logs.slice(-80) }, null, 2));
console.log(JSON.stringify({ results, finalState: JSON.parse(finalState) }, null, 2));
if (logs.length) console.log('LOGS', logs.slice(-20).join('\n'));
ws.close();
setTimeout(() => process.exit(0), 200);
