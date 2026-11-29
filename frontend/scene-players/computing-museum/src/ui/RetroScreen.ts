/**
 * 复古电脑屏幕模拟：IBM PC 命令行终端与 Macintosh 图形桌面。
 * 这些内容渲染在 3D 展品的"放大屏幕"覆盖层里，并与展品任务联动。
 */

export interface TerminalConfig {
  tag: string;
  note?: string;
  welcome: string[];
  prompt?: string;
  hint?: string;
  onCommand: (input: string, term: TerminalHandle) => void;
}

export interface TerminalHandle {
  print(text: string, kind?: 'normal' | 'accent' | 'muted' | 'error'): void;
  clear(): void;
  setPrompt(prompt: string): void;
  setHint(hint: string): void;
  close(): void;
  focusInput(): void;
}

export interface DesktopHandlers {
  tag: string;
  note?: string;
  onEvent: (evt: 'readme' | 'paint' | 'info') => void;
}

export interface DesktopHandle {
  close(): void;
  toast(msg: string): void;
}

type Chrome = { tag: HTMLElement; note: HTMLElement };

export class RetroScreen {
  private host: HTMLElement;
  private chrome: Chrome;
  private active: { kind: 'terminal' | 'desktop'; close: () => void } | null = null;
  private onRequestClose: (() => void) | null = null;

  constructor(host: HTMLElement, chrome: Chrome) {
    this.host = host;
    this.chrome = chrome;
  }

  get isOpen(): boolean {
    return this.active !== null;
  }

  private setChrome(tag: string, note?: string): void {
    this.chrome.tag.textContent = tag;
    this.chrome.note.textContent = note ?? '屏幕内容为历史机型交互模拟';
  }

  openTerminal(config: TerminalConfig, onRequestClose: () => void): TerminalHandle {
    this.close();
    this.onRequestClose = onRequestClose;
    this.setChrome(config.tag, config.note);
    this.host.innerHTML = '';

    const root = document.createElement('div');
    root.className = 'crt-term';
    const lines = document.createElement('div');
    lines.className = 'crt-term-lines';
    const inputRow = document.createElement('div');
    inputRow.className = 'crt-term-input-row';
    const promptEl = document.createElement('span');
    promptEl.className = 'crt-prompt';
    promptEl.textContent = config.prompt ?? 'C:\\>';
    const input = document.createElement('input');
    input.className = 'crt-input';
    input.type = 'text';
    input.spellcheck = false;
    input.autocomplete = 'off';
    input.autocapitalize = 'off';
    input.setAttribute('aria-label', '命令行输入');
    const hintEl = document.createElement('div');
    hintEl.className = 'crt-term-hint';
    hintEl.textContent = config.hint ?? '输入 HELP 查看可用命令 · 按 Esc 返回展品';
    inputRow.appendChild(promptEl);
    inputRow.appendChild(input);
    root.appendChild(lines);
    root.appendChild(inputRow);
    root.appendChild(hintEl);
    this.host.appendChild(root);

    const scroll = () => {
      lines.scrollTop = lines.scrollHeight;
    };

    const print = (text: string, kind: 'normal' | 'accent' | 'muted' | 'error' = 'normal') => {
      const parts = text.split('\n');
      for (const part of parts) {
        const line = document.createElement('div');
        line.textContent = part.length > 0 ? part : '\u00a0';
        if (kind === 'accent') line.style.color = '#c8ffd9';
        if (kind === 'muted') line.style.color = 'rgba(125,255,162,0.55)';
        if (kind === 'error') line.style.color = '#ffb3a7';
        lines.appendChild(line);
      }
      scroll();
    };

    for (const line of config.welcome) print(line);

    const history: string[] = [];
    let historyIndex = -1;

    const submit = () => {
      const value = input.value.trim();
      input.value = '';
      print(`${promptEl.textContent}${value}`);
      if (value) {
        history.push(value);
        historyIndex = -1;
      }
      config.onCommand(value, handle);
      scroll();
    };

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submit();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (history.length === 0) return;
        historyIndex = historyIndex < 0 ? history.length - 1 : Math.max(0, historyIndex - 1);
        input.value = history[historyIndex] ?? '';
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (historyIndex < 0) return;
        historyIndex += 1;
        if (historyIndex >= history.length) {
          historyIndex = -1;
          input.value = '';
        } else {
          input.value = history[historyIndex] ?? '';
        }
      }
    });

    root.addEventListener('pointerdown', (e) => {
      if (e.target === input) return;
      window.setTimeout(() => input.focus(), 0);
    });

    const handle: TerminalHandle = {
      print,
      clear: () => {
        lines.innerHTML = '';
      },
      setPrompt: (p) => {
        promptEl.textContent = p;
      },
      setHint: (t) => {
        hintEl.textContent = t;
      },
      close: () => this.close(),
      focusInput: () => input.focus(),
    };

    this.active = { kind: 'terminal', close: () => this.close() };
    window.setTimeout(() => input.focus(), 120);
    return handle;
  }

  openDesktop(handlers: DesktopHandlers, onRequestClose: () => void): DesktopHandle {
    this.close();
    this.onRequestClose = onRequestClose;
    this.setChrome(handlers.tag, handlers.note);
    this.host.innerHTML = '';

    const desktop = document.createElement('div');
    desktop.className = 'gui-desktop';
    const menubar = document.createElement('div');
    menubar.className = 'gui-menubar';
    menubar.innerHTML = `
      <span class="gui-apple">◈</span>
      <span>Finder</span><span>文件</span><span>编辑</span><span>显示</span><span>特殊</span>
      <span class="gui-clock">1984</span>`;
    desktop.appendChild(menubar);

    const iconWrap = document.createElement('div');
    iconWrap.className = 'gui-icons';
    desktop.appendChild(iconWrap);

    const tip = document.createElement('div');
    tip.className = 'gui-desktop-tip';
    tip.innerHTML = '双击图标打开窗口<br />拖动窗口标题栏可移动窗口';
    desktop.appendChild(tip);

    const desktopArea = document.createElement('div');
    desktopArea.style.position = 'absolute';
    desktopArea.style.inset = '26px 0 0 0';
    desktopArea.style.zIndex = '5';
    desktop.appendChild(desktopArea);

    let zTop = 10;
    const windows: HTMLElement[] = [];

    const icons = [
      { id: 'readme', label: '导览' },
      { id: 'paint', label: '画图' },
      { id: 'info', label: '系统信息' },
    ] as const;

    const makeWindow = (title: string, bodyHtml: string, width = 330, height = 200): HTMLElement => {
      const win = document.createElement('div');
      win.className = 'gui-window active';
      win.style.width = `${width}px`;
      win.style.minHeight = `${height}px`;
      win.style.left = `${42 + windows.length * 26}px`;
      win.style.top = `${34 + windows.length * 22}px`;
      win.style.zIndex = String(++zTop);
      const bar = document.createElement('div');
      bar.className = 'gui-titlebar';
      const closeBtn = document.createElement('button');
      closeBtn.className = 'gui-close';
      closeBtn.textContent = '×';
      closeBtn.title = '关闭';
      const titleEl = document.createElement('span');
      titleEl.textContent = title;
      titleEl.style.flex = '1';
      bar.appendChild(closeBtn);
      bar.appendChild(titleEl);
      win.appendChild(bar);
      const body = document.createElement('div');
      body.className = 'gui-window-body';
      body.innerHTML = bodyHtml;
      win.appendChild(body);
      desktopArea.appendChild(win);
      windows.push(win);

      closeBtn.addEventListener('click', () => {
        win.remove();
        const idx = windows.indexOf(win);
        if (idx >= 0) windows.splice(idx, 1);
      });

      let dragging = false;
      let offsetX = 0;
      let offsetY = 0;
      bar.addEventListener('pointerdown', (e) => {
        if (e.target === closeBtn) return;
        dragging = true;
        offsetX = e.clientX - win.offsetLeft;
        offsetY = e.clientY - win.offsetTop;
        win.style.zIndex = String(++zTop);
        bar.setPointerCapture(e.pointerId);
      });
      bar.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const maxX = desktopArea.clientWidth - (win.offsetWidth - 20);
        const maxY = desktopArea.clientHeight - 40;
        win.style.left = `${Math.max(0, Math.min(maxX, e.clientX - offsetX))}px`;
        win.style.top = `${Math.max(0, Math.min(maxY, e.clientY - offsetY))}px`;
      });
      const stop = () => {
        dragging = false;
      };
      bar.addEventListener('pointerup', stop);
      bar.addEventListener('pointercancel', stop);
      return win;
    };

    let paintCells = 0;
    const openPaint = () => {
      const win = makeWindow(
        '画图',
        `<div class="gui-toolbar">画笔颜色：
          <button class="gui-swatch" data-color="#222" style="background:#222"></button>
          <button class="gui-swatch" data-color="#b5493b" style="background:#b5493b"></button>
          <button class="gui-swatch" data-color="#2f6fb5" style="background:#2f6fb5"></button>
          <button class="gui-swatch" data-color="#2f8f62" style="background:#2f8f62"></button>
        </div>
        <div class="gui-paint" id="mac-paint"></div>
        <div class="gui-note">在这个模拟的桌面应用里，用鼠标点击或拖动来画画。图形界面让操作变得直观。</div>`,
        300,
        300,
      );
      const grid = win.querySelector('#mac-paint') as HTMLElement;
      let currentColor = '#222';
      win.querySelectorAll<HTMLButtonElement>('.gui-swatch').forEach((btn) => {
        btn.addEventListener('click', () => {
          currentColor = btn.dataset.color ?? '#222';
          win.querySelectorAll('.gui-swatch').forEach((b) => ((b as HTMLElement).style.outline = 'none'));
          btn.style.outline = '2px solid #000';
        });
      });
      const cells: string[] = [];
      for (let i = 0; i < 16 * 26; i++) {
        const cell = document.createElement('i');
        grid.appendChild(cell);
        cells.push('');
      }
      grid.style.height = '208px';
      let painting = false;
      let reported = false;
      const paintAt = (e: PointerEvent) => {
        const target = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
        if (!target || target.tagName !== 'I' || !grid.contains(target)) return;
        if (target.dataset.painted === '1') return;
        target.dataset.painted = '1';
        target.style.background = currentColor;
        paintCells++;
        if (paintCells >= 12 && !reported) {
          reported = true;
          handlers.onEvent('paint');
        }
      };
      grid.addEventListener('pointerdown', (e) => {
        painting = true;
        grid.setPointerCapture(e.pointerId);
        paintAt(e);
      });
      grid.addEventListener('pointermove', (e) => {
        if (painting) paintAt(e);
      });
      const stopPaint = () => {
        painting = false;
      };
      grid.addEventListener('pointerup', stopPaint);
      grid.addEventListener('pointercancel', stopPaint);
      void cells;
    };

    const openReadme = () => {
      makeWindow(
        'Macintosh 导览',
        `<h4>你好，我是 Macintosh。</h4>
         <p>1984 年，我第一次把图形界面、鼠标和图标带给了普通人。你不需要背命令，只要看着屏幕、移动鼠标、点击图标。</p>
         <p>和左边 IBM PC 的命令行相比，图形界面用"直接操作"代替了"记住命令"。</p>
         <p><b>任务：</b>打开「画图」图标，用鼠标画几笔，然后回到展品界面完成任务。</p>`,
        330,
        250,
      );
      handlers.onEvent('readme');
    };

    const openInfo = () => {
      makeWindow(
        '关于本机',
        `<h4>Macintosh 128K</h4>
         <p>处理器：Motorola 68000 @ 7.8336 MHz<br />
         内存：128 KB<br />
         显示器：9 英寸黑白，512 × 342 像素<br />
         接口：鼠标、键盘、软驱<br />
         发布：1984 年 1 月 24 日</p>
         <p class="gui-note">图形界面让计算机第一次成为"普通人也能用"的工具。</p>`,
        300,
        240,
      );
      handlers.onEvent('info');
    };

    for (const icon of icons) {
      const btn = document.createElement('button');
      btn.className = 'gui-icon';
      btn.innerHTML = `${iconSvg(icon.id)}<span>${icon.label}</span>`;
      btn.addEventListener('click', () => {
        iconWrap.querySelectorAll('.gui-icon').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
      });
      btn.addEventListener('dblclick', () => {
        if (icon.id === 'readme') openReadme();
        else if (icon.id === 'paint') openPaint();
        else openInfo();
      });
      iconWrap.appendChild(btn);
    }

    this.host.appendChild(desktop);
    const handle: DesktopHandle = {
      close: () => this.close(),
      toast: (msg: string) => {
        const t = document.createElement('div');
        t.className = 'gui-toast';
        t.textContent = msg;
        desktop.appendChild(t);
        window.setTimeout(() => t.remove(), 2400);
      },
    };
    this.active = { kind: 'desktop', close: () => this.close() };
    return handle;
  }

  close(): void {
    if (!this.active) return;
    this.active = null;
    this.host.innerHTML = '';
    if (this.onRequestClose) {
      const cb = this.onRequestClose;
      this.onRequestClose = null;
      cb();
    }
  }
}

function iconSvg(id: string): string {
  const open = '<svg viewBox="0 0 40 40" fill="none" stroke="#2a2a2a" stroke-width="1.6">';
  if (id === 'readme') {
    return `${open}<rect x="8" y="5" width="24" height="30" fill="#fff"/><path d="M12 12h16M12 17h16M12 22h10M12 27h12"/></svg>`;
  }
  if (id === 'paint') {
    return `${open}<rect x="6" y="7" width="28" height="22" fill="#fff"/><path d="M6 7h28M12 29v4h16v-4"/><circle cx="15" cy="16" r="3" fill="#b5493b"/></svg>`;
  }
  return `${open}<rect x="8" y="10" width="24" height="18" fill="#fff"/><path d="M13 15h14M13 19h14M13 23h8"/><path d="M11 33h18"/></svg>`;
}
