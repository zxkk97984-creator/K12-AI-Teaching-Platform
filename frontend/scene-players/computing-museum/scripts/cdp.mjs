/**
 * 轻量 CDP 自动化工具：启动/复用无头 Chrome，提供 eval / shot / click / key / nav 等命令。
 * 用法示例：
 *   node scripts/cdp.mjs eval "window.innerWidth"
 *   node scripts/cdp.mjs shot artifacts/home.png
 *   node scripts/cdp.mjs click 193 345
 *   node scripts/cdp.mjs nav http://127.0.0.1:5173/
 *   node scripts/cdp.mjs logs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CHROME =
  process.env.CHROME_PATH ??
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9222;
const PROFILE_DIR = path.join(process.env.TEMP ?? '.', 'dsh-ccm-chrome');
const DEFAULT_URL = 'http://127.0.0.1:5173/';
const ARTIFACTS = path.resolve('artifacts');

const LOGS = [];

async function waitForVersion(timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (res.ok) return await res.json();
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Chrome CDP 未就绪');
}

async function ensureChrome() {
  try {
    await waitForVersion(800);
    return;
  } catch {
    /* launch */
  }
  fs.mkdirSync(PROFILE_DIR, { recursive: true });
  const args = [
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${PROFILE_DIR}`,
    '--headless=new',
    '--window-size=1680,1050',
    '--hide-scrollbars',
    '--mute-audio',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-extensions',
    '--enable-gpu',
    '--use-angle=d3d11',
    '--enable-unsafe-swiftshader',
    'about:blank',
  ];
  const child = spawn(CHROME, args, { detached: true, stdio: 'ignore' });
  child.unref();
  await waitForVersion(20000);
}

async function listTargets() {
  const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
  return res.json();
}

async function getPageTarget() {
  let targets = await listTargets();
  let page = targets.find((t) => t.type === 'page' && t.url.includes('127.0.0.1:5173'));
  if (!page) page = targets.find((t) => t.type === 'page');
  if (!page) {
    const res = await fetch(`http://127.0.0.1:${PORT}/json/new?${DEFAULT_URL}`, {
      method: 'PUT',
    });
    return res.json();
  }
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
        const text = (msg.params.args ?? [])
          .map((a) => a.value ?? a.description ?? '')
          .join(' ');
        LOGS.push(`[${msg.params.type}] ${text}`);
        if (process.env.CDP_VERBOSE) console.log(`[console:${msg.params.type}]`, text);
      } else if (msg.method === 'Log.entryAdded') {
        LOGS.push(`[log:${msg.params.entry.level}] ${msg.params.entry.text}`);
        if (process.env.CDP_VERBOSE) console.log('[log]', msg.params.entry);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails;
        LOGS.push(`[exception] ${d.text} ${d.exception?.description ?? ''}`);
        if (process.env.CDP_VERBOSE) console.error('[exception]', d.text, d.exception?.description ?? '');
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
      }, 300000);
    });
  }
}

async function connect() {
  await ensureChrome();
  const target = await getPageTarget();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  const cdp = new CDP(ws);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  return { cdp, target };
}

async function waitForLoad(cdp, timeout = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      const r = await cdp.send('Runtime.evaluate', {
        expression: 'document.readyState',
        returnByValue: true,
      });
      if (r.result?.value === 'complete') return;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
}

function ensureArtifacts() {
  fs.mkdirSync(ARTIFACTS, { recursive: true });
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  const { cdp } = await connect();
  if (cmd === 'nav') {
    const url = args[0] ?? DEFAULT_URL;
    await cdp.send('Page.navigate', { url });
    await waitForLoad(cdp);
    await new Promise((r) => setTimeout(r, 800));
    console.log('navigated', url);
  } else if (cmd === 'eval') {
    const expression = args.join(' ');
    const r = await cdp.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    console.log(JSON.stringify(r.result?.value ?? r, null, 2));
  } else if (cmd === 'shot') {
    ensureArtifacts();
    const file = args[0] ? path.resolve(args[0]) : path.join(ARTIFACTS, `shot-${Date.now()}.png`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const r = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
    console.log(file);
  } else if (cmd === 'click') {
    const x = Number(args[0]);
    const y = Number(args[1]);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x,
      y,
      button: 'left',
      clickCount: 1,
    });
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x,
      y,
      button: 'left',
      clickCount: 1,
    });
    console.log('clicked', x, y);
  } else if (cmd === 'move') {
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: Number(args[0]),
      y: Number(args[1]),
    });
    console.log('moved');
  } else if (cmd === 'key') {
    const code = args[0];
    const keyMap = {
      KeyW: { key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87 },
      KeyA: { key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 },
      KeyS: { key: 's', code: 'KeyS', windowsVirtualKeyCode: 83 },
      KeyD: { key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 },
      KeyE: { key: 'e', code: 'KeyE', windowsVirtualKeyCode: 69 },
      KeyM: { key: 'm', code: 'KeyM', windowsVirtualKeyCode: 77 },
      KeyP: { key: 'p', code: 'KeyP', windowsVirtualKeyCode: 80 },
      KeyH: { key: 'h', code: 'KeyH', windowsVirtualKeyCode: 72 },
      Escape: { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 },
      Enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 },
      ShiftLeft: { key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 },
    };
    const info = keyMap[code] ?? { key: code, code };
    await cdp.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: info.key,
      code: info.code,
      windowsVirtualKeyCode: info.windowsVirtualKeyCode,
      nativeVirtualKeyCode: info.windowsVirtualKeyCode,
    });
    await cdp.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: info.key,
      code: info.code,
      windowsVirtualKeyCode: info.windowsVirtualKeyCode,
      nativeVirtualKeyCode: info.windowsVirtualKeyCode,
    });
    console.log('key', code);
  } else if (cmd === 'logs') {
    console.log(LOGS.join('\n') || '(no logs)');
  } else if (cmd === 'resize') {
    const width = Number(args[0] ?? 1680);
    const height = Number(args[1] ?? 1050);
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    console.log('resized', width, height);
  } else {
    console.log('unknown command', cmd);
  }
  cdp.ws.close();
  await new Promise((r) => setTimeout(r, 120));
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
