/**
 * 打开/等待场景就绪并进入探索模式（无头测试用）。
 * 用法：node scripts/ready.mjs [url]
 */
import fs from 'node:fs';
import path from 'node:path';

const PORT = 9222;
const URL = process.argv[2] ?? 'http://127.0.0.1:5173/';
const LOGS = [];

async function getTarget() {
  const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
  const list = await res.json();
  const page = list.find((t) => t.type === 'page');
  if (!page) throw new Error('没有 Chrome 页面，请先运行 cdp.mjs nav');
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
        LOGS.push(`[${msg.params.type}] ${(msg.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ')}`);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails;
        LOGS.push(`[exception] ${d.text} ${d.exception?.description ?? ''}`);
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

async function evalValue(cdp, expression) {
  const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description ?? ''));
  return r.result?.value;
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
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 810,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await cdp.send('Page.navigate', { url: URL });
  const start = Date.now();
  let mode = null;
  while (Date.now() - start < 90000) {
    try {
      mode = await evalValue(cdp, 'window.__museum?.getState?.().mode ?? null');
      if (mode === 'intro' || mode === 'explore') break;
    } catch {
      /* page loading */
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  if (mode === 'intro') {
    await evalValue(cdp, "document.getElementById('btn-start').click(); true");
    const t2 = Date.now();
    while (Date.now() - t2 < 20000) {
      mode = await evalValue(cdp, 'window.__museum?.getState?.().mode ?? null');
      if (mode === 'explore') break;
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  await evalValue(cdp, "window.__museum.app.ui.showLockHint(false); window.__museum.app.ui.setCrosshair(false); true");
  const state = await evalValue(cdp, 'JSON.stringify(window.__museum.getState())');
  console.log(state);
  fs.mkdirSync(path.resolve('artifacts'), { recursive: true });
  fs.writeFileSync(path.resolve('artifacts', 'last-console.txt'), LOGS.join('\n'));
  if (LOGS.length) console.log('--- console ---\n' + LOGS.slice(-30).join('\n'));
  ws.close();
  setTimeout(() => process.exit(0), 150);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
