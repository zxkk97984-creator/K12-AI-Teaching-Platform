/** 移动端/窄屏布局截图检查。 */
import fs from 'node:fs';
import path from 'node:path';

const PORT = 9222;
const URL = 'http://127.0.0.1:5173/';
const OUT = path.resolve('artifacts/mobile');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const target = list.find((t) => t.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => {
  ws.addEventListener('open', res, { once: true });
  ws.addEventListener('error', rej, { once: true });
});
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
          reject(new Error('timeout ' + method));
        }
      }, 45000);
    });
  }
}
const cdp = new CDP(ws);
await cdp.send('Page.enable');
await cdp.send('Runtime.enable');
async function evalJs(expression) {
  const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result?.value;
}
async function shot(name) {
  const r = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(OUT, name), Buffer.from(r.data, 'base64'));
}
async function waitMode(wanted, timeout = 120000) {
  const t0 = Date.now();
  let mode = null;
  while (Date.now() - t0 < timeout) {
    mode = await evalJs('window.__museum?.getState?.().mode ?? null').catch(() => null);
    if (mode === wanted) return mode;
    await sleep(300);
  }
  return mode;
}

await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await cdp.send('Page.navigate', { url: URL });
await waitMode('intro', 150000);
await shot('intro-390.png');
await evalJs("document.getElementById('btn-start').click(); true");
await waitMode('explore', 15000);
await evalJs('window.__museum.app.ui.showLockHint(false); window.__museum.app.ui.setFacing(null); true');
await sleep(700);
await shot('explore-390.png');
await evalJs("window.__museum.focusExhibit('abacus'); true");
await waitMode('focus', 10000);
await sleep(1300);
await shot('focus-390.png');
await evalJs('window.__museum.openProgress(); true');
await sleep(600);
await shot('progress-390.png');
await cdp.send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
await sleep(600);
await shot('progress-landscape.png');
console.log('done');
ws.close();
setTimeout(() => process.exit(0), 200);
