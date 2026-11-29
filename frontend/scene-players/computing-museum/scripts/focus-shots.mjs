/** 快速聚焦截图巡检：进入场景后逐个聚焦并截图，不解谜、不完成展区。 */
import fs from 'node:fs';
import path from 'node:path';

const PORT = 9222;
const URL = 'http://127.0.0.1:5173/';
const OUT = path.resolve('artifacts/focus2');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

const evalJs = async (expression) => {
  const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result?.value;
};
const shot = async (name) => {
  const r = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(OUT, name), Buffer.from(r.data, 'base64'));
};
const waitMode = async (wanted, timeout = 30000) => {
  const t0 = Date.now();
  let mode = null;
  while (Date.now() - t0 < timeout) {
    try {
      mode = await evalJs('window.__museum?.getState?.().mode ?? null');
    } catch {}
    if (mode === wanted) return mode;
    await sleep(300);
  }
  return mode;
};

await cdp.send('Page.navigate', { url: URL });
await waitMode('intro', 120000);
await evalJs("document.getElementById('btn-start').click(); true");
await waitMode('explore', 20000);
await evalJs('window.__museum.app.ui.showLockHint(false); window.__museum.app.ui.setFacing(null); window.__museum.resetProgress?.(); window.__museum.app.ui.updateProgressHUD(); true');
await sleep(500);

const ids = [
  'abacus', 'pascaline', 'difference-engine', 'mechanical-tools',
  'eniac', 'vacuum-tube', 'punch-card', 'machine-room',
  'transistor', 'integrated-circuit', 'scale-compare', 'logic-lab',
  'ibm-pc', 'macintosh', 'gui-gallery', 'peripherals',
  'network-topology', 'packet', 'server-fiber', 'mobile',
  'neural-network', 'gpu', 'ml-pipeline', 'generative-ai',
];
const zoneOf = {
  abacus: 'origins', pascaline: 'origins', 'difference-engine': 'origins', 'mechanical-tools': 'origins',
  eniac: 'electronic', 'vacuum-tube': 'electronic', 'punch-card': 'electronic', 'machine-room': 'electronic',
  transistor: 'transistor', 'integrated-circuit': 'transistor', 'scale-compare': 'transistor', 'logic-lab': 'transistor',
  'ibm-pc': 'personal', macintosh: 'personal', 'gui-gallery': 'personal', peripherals: 'personal',
  'network-topology': 'internet', packet: 'internet', 'server-fiber': 'internet', mobile: 'internet',
  'neural-network': 'ai', gpu: 'ai', 'ml-pipeline': 'ai', 'generative-ai': 'ai',
};
for (const id of ids) {
  try {
    const zone = zoneOf[id];
    await evalJs(`window.__museum.teleportToZoneView('${zone}', 22.5); window.__museum.app.player.syncCamera(); window.__museum.focusExhibit('${id}'); true`);
    await waitMode('focus', 8000);
    await sleep(1100);
    await shot(`${id}.png`);
    const cam = await evalJs("(()=>{const a=window.__museum.app;const e=a.getExhibit('" + id + "');return JSON.stringify({cam:a.camera.position.toArray().map(v=>+v.toFixed(2)),pose:e?.focusPose?{pos:e.focusPose.pos.toArray().map(v=>+v.toFixed(2)),target:e.focusPose.target.toArray().map(v=>+v.toFixed(2))}:null})})()");
    console.log(id, cam);
    await evalJs('window.__museum.closeFocus(); true');
    await waitMode('explore', 8000);
    await sleep(250);
  } catch (e) {
    console.log('ERROR', id, e.message);
    await evalJs('window.__museum.closeOverlay?.(); window.__museum.closeFocus?.(); true').catch(() => {});
    await waitMode('explore', 5000).catch(() => {});
  }
}
const errors = await evalJs('JSON.stringify(window.__museum.getState().errors)');
console.log('ERRORS', errors);
ws.close();
setTimeout(() => process.exit(0), 200);
