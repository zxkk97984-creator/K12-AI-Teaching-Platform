// ============================================================================
// DOM 界面层：任务面板 / 代码编辑器 / 终端输出 / 知识手册 / 弹窗
// ============================================================================
import { highlightCode } from './highlight.js';
import { KNOWLEDGE_POINTS, LEVELS, VIDEO_META, knowledgeById, knowledgeForLevel } from './levels.js';

const $ = (selector, root = document) => root.querySelector(selector);

export class GameUI {
  constructor(handlers = {}) {
    this.handlers = handlers;
    this.currentLevel = LEVELS[0];
    this.activeLine = -1;
    this.hintIndex = 0;
    this.modalHandlers = null;
    this.typingTimer = 0;
    this.transitioning = false;
    this.muted = false;
    this._initDom();
    this._initEditor();
    this._initEvents();
    this._initLevelDots();
  }

  _initDom() {
    this.el = {
      app: $('#app'),
      startScreen: $('#start-screen'),
      startButton: $('#start-button'),
      startCodex: $('#start-codex'),
      loading: $('#loading'),
      topbar: $('#topbar'),
      levelLabel: $('#level-label'),
      levelDots: $('#level-dots'),
      mission: $('#mission'),
      missionChapter: $('#mission-chapter'),
      missionTitle: $('#mission-title'),
      missionConcept: $('#mission-concept'),
      missionTask: $('#mission-task'),
      missionTarget: $('#mission-target'),
      missionVideoTag: $('#mission-video-tag'),
      missionVideoText: $('#mission-video-text'),
      missionClose: $('#mission-close'),
      btnHint: $('#btn-hint'),
      btnKnowledge: $('#btn-knowledge'),
      codeInput: $('#code-input'),
      highlight: $('#highlight'),
      highlightCode: $('#highlight-code'),
      gutter: $('#gutter'),
      editor: $('#editor'),
      dockLevel: $('#dock-level'),
      dockStatus: $('#dock-status'),
      tokens: $('#tokens'),
      btnRun: $('#btn-run'),
      btnReset: $('#btn-reset'),
      btnClear: $('#btn-clear'),
      console: $('#console'),
      consoleOutput: $('#console-output'),
      consoleBadge: $('#console-badge'),
      varsList: $('#vars-list'),
      consoleClose: $('#console-close'),
      btnMission: $('#btn-mission'),
      btnConsole: $('#btn-console'),
      btnCodex: $('#btn-codex'),
      btnHelp: $('#btn-help'),
      btnSound: $('#btn-sound'),
      modalLayer: $('#modal-layer'),
      toastLayer: $('#toast-layer'),
      transition: $('#transition'),
      transitionText: $('#transition-text'),
      redFlash: $('#red-flash'),
    };
  }

  _initEditor() {
    const input = this.el.codeInput;
    input.value = '';
    this._syncEditor();
    input.addEventListener('input', () => {
      this._syncEditor();
      this.handlers.onCodeChange?.(input.value);
      this.typingTimer = (this.typingTimer + 1) % 3;
      if (this.typingTimer === 0) this.handlers.onTyping?.();
    });
    input.addEventListener('scroll', () => this._syncScroll());
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Tab') {
        event.preventDefault();
        const start = input.selectionStart;
        const end = input.selectionEnd;
        if (event.shiftKey) {
          const before = input.value.slice(0, start);
          const lineStart = before.lastIndexOf('\n') + 1;
          const segment = input.value.slice(lineStart, lineStart + 4);
          const remove = segment.match(/^ {1,4}/)?.[0] ?? '';
          if (remove) {
            input.value = input.value.slice(0, lineStart) + input.value.slice(lineStart + remove.length);
            const pos = Math.max(lineStart, start - remove.length);
            input.selectionStart = input.selectionEnd = pos;
          }
        } else {
          input.setRangeText('    ', start, end, 'end');
        }
        this._syncEditor();
        this.handlers.onCodeChange?.(input.value);
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        this.handlers.onRun?.();
      }
    });
    input.addEventListener('keyup', () => this._syncEditor());
    input.addEventListener('click', () => {
      const line = input.value.slice(0, input.selectionStart).split('\n').length - 1;
      this.setActiveLine(this.activeLine === line ? this.activeLine : line, { editorOnly: true });
    });
  }

  _initEvents() {
    this.el.startButton.addEventListener('click', () => this.handlers.onStart?.());
    this.el.startCodex.addEventListener('click', () => this.showCodex());
    this.el.btnRun.addEventListener('click', () => this.handlers.onRun?.());
    this.el.btnReset.addEventListener('click', () => {
      this.setCode(this.currentLevel.starter);
      this.handlers.onReset?.();
      this.setActiveLine(-1);
      this.toast('已恢复初始代码', 'warn');
    });
    this.el.btnClear.addEventListener('click', () => {
      this.setCode('');
      this.handlers.onCodeChange?.('');
      this.setActiveLine(-1);
      this.el.codeInput.focus();
    });
    this.el.btnHint.addEventListener('click', () => this._cycleHint());
    this.el.btnKnowledge.addEventListener('click', () =>
      this.showCodex({ ids: this.currentLevel.knowledge, title: '本关知识点' }),
    );
    this.el.btnCodex.addEventListener('click', () => this.showCodex());
    this.el.btnHelp.addEventListener('click', () => this.showHelp());
    this.el.btnSound.addEventListener('click', () => {
      this.muted = !this.muted;
      this.el.btnSound.classList.toggle('active', !this.muted);
      this.el.btnSound.setAttribute('aria-pressed', String(!this.muted));
      this.handlers.onToggleSound?.(this.muted);
      this.toast(this.muted ? '音效已关闭' : '音效已开启', 'warn');
    });
    this.el.btnMission.addEventListener('click', () => this.el.mission.classList.toggle('open'));
    this.el.btnConsole.addEventListener('click', () => this.el.console.classList.toggle('open'));
    this.el.missionClose.addEventListener('click', () => this.el.mission.classList.remove('open'));
    this.el.consoleClose.addEventListener('click', () => this.el.console.classList.remove('open'));
    this.el.modalLayer.addEventListener('click', (event) => {
      if (event.target === this.el.modalLayer) this.closeModal();
      const action = event.target.closest('[data-action]')?.dataset.action;
      if (action) this._handleModalAction(action);
    });
    window.addEventListener('keydown', (event) => {
      const tag = document.activeElement?.tagName;
      const typing = tag === 'TEXTAREA' || tag === 'INPUT';
      if (event.key === 'Escape') {
        if (!this.el.modalLayer.classList.contains('hidden')) this.closeModal();
        this.el.mission.classList.remove('open');
        this.el.console.classList.remove('open');
        return;
      }
      if (typing) return;
      if (event.key === 'k' || event.key === 'K') {
        event.preventDefault();
        this.showCodex();
      } else if (event.key === 'h' || event.key === 'H') {
        event.preventDefault();
        this.showHelp();
      } else if (event.key === 's' || event.key === 'S') {
        event.preventDefault();
        this.el.btnSound.click();
      }
    });
  }

  _initLevelDots() {
    this.el.levelDots.innerHTML = LEVELS.map(() => '<span class="level-dot"></span>').join('');
  }

  _syncEditor() {
    if (!this._syncScheduled) {
      this._syncScheduled = true;
      requestAnimationFrame(() => {
        this._syncScheduled = false;
        this._renderHighlight();
        this._renderGutter();
        this._syncScroll();
      });
    }
  }

  _renderHighlight() {
    const lines = this.el.codeInput.value.split('\n');
    this.el.highlightCode.innerHTML = highlightCode(lines, this.activeLine);
  }

  _renderGutter() {
    const lines = this.el.codeInput.value.split('\n');
    let html = '';
    for (let i = 1; i <= lines.length; i += 1) {
      const active = i - 1 === this.activeLine ? ' class="is-active"' : '';
      html += `<span${active}>${i}</span>`;
    }
    this.el.gutter.innerHTML = html;
    this.el.highlight.scrollTop = this.el.codeInput.scrollTop;
  }

  _syncScroll() {
    this.el.highlight.scrollTop = this.el.codeInput.scrollTop;
    this.el.highlight.scrollLeft = this.el.codeInput.scrollLeft;
    this.el.gutter.scrollTop = this.el.codeInput.scrollTop;
  }

  setActiveLine(line, { editorOnly = false } = {}) {
    this.activeLine = line;
    this._renderHighlight();
    this._renderGutter();
    if (!editorOnly && line >= 0) {
      const lineHeight = 23;
      const visibleTop = this.el.codeInput.scrollTop;
      const visibleBottom = visibleTop + this.el.editor.clientHeight - 30;
      const targetTop = line * lineHeight;
      if (targetTop < visibleTop) {
        this.el.codeInput.scrollTop = targetTop;
      } else if (targetTop > visibleBottom) {
        this.el.codeInput.scrollTop = targetTop - 60;
      }
      this._syncScroll();
    }
  }

  setLevel(level, { completed = new Set() } = {}) {
    this.currentLevel = level;
    this.hintIndex = 0;
    this.activeLine = -1;
    const chapterIndex = LEVELS.findIndex((item) => item.id === level.id);
    this.el.levelLabel.textContent = `${level.label} · ${chapterIndex + 1}/${LEVELS.length}`;
    this.el.dockLevel.textContent = `${level.label} · ${level.title}`;
    this.el.missionChapter.textContent = level.chapter;
    this.el.missionTitle.textContent = level.title;
    this.el.missionConcept.textContent = level.concept;
    this.el.missionTask.textContent = level.task;
    this.el.missionVideoTag.textContent = `原片 ${level.videoRef}`;
    this.el.missionVideoText.textContent = level.videoMoment;
    this._renderTarget();
    this._renderTokens();

    const dots = this.el.levelDots.querySelectorAll('.level-dot');
    dots.forEach((dot, index) => {
      dot.classList.remove('done', 'current');
      const target = LEVELS[index];
      if (completed.has(target.id)) dot.classList.add('done');
      if (target.id === level.id) dot.classList.add('current');
    });

    this.setCode(level.starter);
    this.clearConsole();
    this.setStatus('Ready · 写好代码后点击运行', 'idle');
    this.el.btnHint.classList.remove('warn');
    this.hintIndex = 0;
  }

  _renderTarget() {
    const goal = this.currentLevel.goal;
    if (goal.kind === 'output') {
      this.el.missionTarget.textContent = goal.target.map((line) => (line === '' ? '（空行）' : line)).join('\n');
    } else {
      this.el.missionTarget.textContent = '画出一个首尾相接的三角形';
    }
  }

  _renderTokens() {
    const tokens = this.currentLevel.tokens ?? [];
    this.el.tokens.innerHTML = tokens
      .map((token, index) => {
        const label = formatTokenLabel(token);
        const title = token.startsWith('    ') ? '插入 4 个空格的缩进代码' : '插入代码块';
        return `<button type="button" class="token-chip" data-token-index="${index}" title="${title}">${escapeHtml(label)}</button>`;
      })
      .join('');
    this.el.tokens.querySelectorAll('.token-chip').forEach((button) => {
      button.addEventListener('click', () => {
        const token = tokens[Number(button.dataset.tokenIndex)];
        this._insertToken(token);
      });
    });
  }

  _insertToken(token) {
    const input = this.el.codeInput;
    const raw = token.startsWith('+') ? token.slice(1) : token;
    const start = input.selectionStart;
    const before = input.value.slice(0, start);
    const currentLine = before.slice(before.lastIndexOf('\n') + 1);
    const lineEnd = input.value.indexOf('\n', start) === -1 ? input.value.length : input.value.indexOf('\n', start);
    const atLineEnd = start === lineEnd;
    const isIndentedSnippet = raw.startsWith('    ');
    const isStatement = /^(print\(|for |while |if |import |a = |b = |bomb = |t = |i = |t\.)/.test(raw);
    const needsNewline =
      before.length > 0 && ((isIndentedSnippet || (isStatement && atLineEnd)) && currentLine.trim() !== '');
    const insert = (needsNewline ? '\n' : '') + raw;
    input.setRangeText(insert, start, input.selectionEnd, 'end');
    this._syncEditor();
    this.handlers.onCodeChange?.(input.value);
    input.focus();
  }

  _cycleHint() {
    const hints = this.currentLevel.hint ?? [];
    if (!hints.length) return;
    this.toast(`提示 ${this.hintIndex + 1}/${hints.length}：${hints[this.hintIndex]}`, 'warn');
    this.hintIndex = (this.hintIndex + 1) % hints.length;
  }

  setCode(code) {
    this.el.codeInput.value = code;
    this.activeLine = -1;
    this._renderHighlight();
    this._renderGutter();
    this.el.codeInput.scrollTop = 0;
    this.el.codeInput.scrollLeft = 0;
    this._syncScroll();
  }

  getCode() {
    return this.el.codeInput.value;
  }

  setStatus(text, kind = 'idle') {
    const status = this.el.dockStatus;
    status.textContent = text;
    status.className = 'dock-status';
    if (kind === 'ok') status.classList.add('ok');
    if (kind === 'err') status.classList.add('err');
  }

  setConsoleBadge(text, kind = '') {
    this.el.consoleBadge.textContent = text;
    this.el.consoleBadge.className = 'console-badge';
    if (kind) this.el.consoleBadge.classList.add(kind);
  }

  clearConsole() {
    this.el.consoleOutput.innerHTML = '<p class="console-placeholder">点击“运行”执行代码</p>';
    this.el.varsList.innerHTML = '<span class="vars-empty">还没有变量</span>';
    this.setConsoleBadge('等待运行');
  }

  appendOutput(text) {
    if (this.el.consoleOutput.querySelector('.console-placeholder')) {
      this.el.consoleOutput.innerHTML = '';
    }
    const line = document.createElement('p');
    line.className = 'console-line';
    line.textContent = text === '' ? ' ' : text;
    this.el.consoleOutput.appendChild(line);
    this.el.consoleOutput.scrollTop = this.el.consoleOutput.scrollHeight;
  }

  appendError(error) {
    if (this.el.consoleOutput.querySelector('.console-placeholder')) {
      this.el.consoleOutput.innerHTML = '';
    }
    const line = document.createElement('p');
    line.className = 'console-line error';
    line.textContent = `${error.type}: ${error.message}`;
    const hint = document.createElement('small');
    hint.textContent = error.friendly ?? '';
    line.appendChild(hint);
    this.el.consoleOutput.appendChild(line);
    this.el.consoleOutput.scrollTop = this.el.consoleOutput.scrollHeight;
  }

  setVariables(variables) {
    if (!variables.length) {
      this.el.varsList.innerHTML = '<span class="vars-empty">还没有变量</span>';
      return;
    }
    this.el.varsList.innerHTML = variables
      .map(
        (item) =>
          `<span class="var-chip"><b>${escapeHtml(item.name)}</b> = <span>${escapeHtml(
            item.text.length > 30 ? `${item.text.slice(0, 29)}…` : item.text,
          )}</span></span>`,
      )
      .join('');
  }

  flashError() {
    this.el.redFlash.classList.add('on');
    window.setTimeout(() => this.el.redFlash.classList.remove('on'), 200);
  }

  toast(message, kind = '') {
    const toast = document.createElement('div');
    toast.className = `toast ${kind}`.trim();
    toast.textContent = message;
    this.el.toastLayer.appendChild(toast);
    window.setTimeout(() => {
      toast.style.transition = 'opacity .3s ease';
      toast.style.opacity = '0';
      window.setTimeout(() => toast.remove(), 320);
    }, 3600);
  }

  setLoadingVisible(visible) {
    this.el.loading.classList.toggle('hidden', !visible);
  }

  setStartVisible(visible) {
    this.el.startScreen.classList.toggle('closed', !visible);
  }

  async transitionTo(text, duration = 460) {
    this.el.transitionText.textContent = text;
    this.el.transition.classList.add('visible');
    await wait(duration);
  }

  hideTransition(duration = 320) {
    this.el.transition.classList.remove('visible');
    return wait(duration);
  }

  showModal(html, className = '') {
    this.el.modalLayer.classList.remove('hidden');
    this.el.modalLayer.innerHTML = `<div class="modal panel ${className}">${html}</div>`;
    this.modalHandlers = null;
    return this.el.modalLayer.firstElementChild;
  }

  closeModal() {
    this.el.modalLayer.classList.add('hidden');
    this.el.modalLayer.innerHTML = '';
    this.modalHandlers = null;
  }

  setModalHandlers(handlers) {
    this.modalHandlers = handlers;
  }

  _handleModalAction(action) {
    const handler = this.modalHandlers?.[action];
    if (typeof handler === 'function') handler();
  }

  showSuccess(level, verdict, handlers, { isLast = false, nextLevel = null } = {}) {
    const knowledge = knowledgeForLevel(level);
    const knowledgeHtml = knowledge
      .map(
        (item) => `
        <div class="kp-mini">
          <div class="kp-mini-head">
            <span class="kp-mini-time">${escapeHtml(item.time)}</span>
            <span class="kp-mini-title">${escapeHtml(item.title)}</span>
          </div>
          <p class="kp-mini-detail">${escapeHtml(item.detail)}</p>
        </div>`,
      )
      .join('');
    const detailHtml = verdict?.detail
      ? `<p class="success-video"><b>你的运行结果</b>${escapeHtml(verdict.detail)}</p>`
      : '';
    const primaryLabel = isLast ? '看看通关结算' : `下一关${nextLevel ? ` · ${nextLevel.title}` : ''}`;
    const modal = this.showModal(
      `
      <div class="success-modal">
        <span class="success-badge">✓ LEVEL ${String(level.id).padStart(2, '0')} CLEAR</span>
        <h2 class="success-title">${escapeHtml(level.success.title)}</h2>
        <p class="success-summary">${escapeHtml(level.success.summary)}</p>
        ${detailHtml}
        <p class="modal-kicker">这一关你掌握的知识点</p>
        <div class="success-knowledge">${knowledgeHtml}</div>
        <div class="success-video"><b>原片对照 ${escapeHtml(level.videoRef)}</b>${escapeHtml(level.videoMoment)}</div>
        <div class="modal-actions">
          <button type="button" class="btn" data-action="codex">查看完整知识手册</button>
          <button type="button" class="btn" data-action="replay">再玩一次</button>
          <button type="button" class="btn primary" data-action="next">${primaryLabel}</button>
        </div>
      </div>`,
      'success-modal-wrap',
    );
    modal.style.width = 'min(680px, 100%)';
    this.setModalHandlers({
      next: handlers.next,
      replay: handlers.replay,
      codex: () => this.showCodex({ ids: level.knowledge, title: '本关知识点' }),
    });
  }

  showVictory({ completedCount, totalLevels, knowledgeCount, timeSpent, handlers }) {
    const minutes = Math.max(1, Math.round(timeSpent / 60));
    const modal = this.showModal(
      `
      <div class="victory">
        <p class="victory-kicker">★ ALL LEVELS CLEAR ★</p>
        <h2 class="victory-title">通关成功</h2>
        <p class="victory-sub">
          火柴人已经能自己画出图形世界了。<br />
          你陪他走完了《火柴人 vs 编程》里的整条学习路线：<code>print</code> → 变量 → 字符串 → 循环 → 列表 → <code>turtle</code>。
        </p>
        <div class="victory-stats">
          <div class="stat"><b>${completedCount}/${totalLevels}</b><span>通关关卡</span></div>
          <div class="stat"><b>${knowledgeCount}</b><span>视频知识点</span></div>
          <div class="stat"><b>${minutes}</b><span>学习分钟</span></div>
        </div>
        <div class="victory-cards">
          <div class="victory-card"><b>数据与输出</b>print()、字符串、变量、算术与类型转换</div>
          <div class="victory-card"><b>流程控制</b>for 遍历、while 循环、条件与缩进</div>
          <div class="victory-card"><b>代码作画</b>列表解包、import turtle、用角度与边长画图形</div>
        </div>
        <div class="modal-actions" style="justify-content:center">
          <button type="button" class="btn" data-action="codex">打开知识手册</button>
          <button type="button" class="btn" data-action="sandbox">留在画布自由练习</button>
          <button type="button" class="btn primary" data-action="restart">重新开始</button>
        </div>
      </div>`,
      'victory-wrap',
    );
    modal.style.width = 'min(760px, 100%)';
    this.setModalHandlers({
      codex: () => this.showCodex(),
      sandbox: handlers.sandbox,
      restart: handlers.restart,
    });
  }

  showCodex({ ids = null, title = '视频知识点手册' } = {}) {
    const items = ids
      ? ids.map((id) => knowledgeById(id)).filter(Boolean)
      : KNOWLEDGE_POINTS;
    const levelOf = (knowledgeId) => LEVELS.filter((level) => level.knowledge.includes(knowledgeId));
    const cards = items
      .map((item) => {
        const taughtIn = levelOf(item.id);
        const taughtLabel = taughtIn.length ? `第 ${taughtIn.map((level) => level.id).join('、')} 关` : '全片';
        return `
        <article class="kp-card ${item.type === 'error' ? 'error-card' : ''}" id="kp-${item.id}">
          <div class="kp-head">
            <span class="kp-order">${item.order}</span>
            <span class="kp-time">${escapeHtml(item.time)}</span>
            <span class="kp-time">${escapeHtml(taughtLabel)}</span>
          </div>
          <h3 class="kp-title">${escapeHtml(item.title)}</h3>
          <p class="kp-video">${escapeHtml(item.video)}</p>
          <p class="kp-detail">${escapeHtml(item.detail)}</p>
          <pre class="kp-code">${escapeHtml(item.code)}</pre>
        </article>`;
      })
      .join('');
    const modal = this.showModal(
      `
      <div class="modal-head">
        <div>
          <p class="modal-kicker">${ids ? '本关知识点' : 'KNOWLEDGE MAP'}</p>
          <h2 class="modal-title">${escapeHtml(title)}</h2>
          <p class="modal-sub">
            ${ids ? '这些知识点都来自本关对应的原片片段，跟着时间戳可以回到动画里核对。' : `从《${VIDEO_META.title}》里逐条提取的 ${KNOWLEDGE_POINTS.length} 个知识点，按出现时间排序。`}
          </p>
        </div>
        <button type="button" class="modal-close" data-action="close" aria-label="关闭">×</button>
      </div>
      <div class="codex-grid">${cards}</div>
      <div class="modal-actions">
        <button type="button" class="btn" data-action="close">返回游戏</button>
      </div>`,
      'codex-modal',
    );
    this.setModalHandlers({ close: () => this.closeModal() });
    const firstCard = modal.querySelector('.kp-card');
    if (firstCard) firstCard.scrollIntoView({ block: 'nearest' });
    return modal;
  }

  showHelp() {
    this.showModal(
      `
      <div class="modal-head">
        <div>
          <p class="modal-kicker">HOW TO PLAY</p>
          <h2 class="modal-title">玩法说明</h2>
          <p class="modal-sub">这不是看视频，而是亲手写出动画里的每一行 Python。</p>
        </div>
        <button type="button" class="modal-close" data-action="close" aria-label="关闭">×</button>
      </div>
      <div class="help-grid">
        <div class="help-block">
          <h3>核心循环</h3>
          <ul>
            <li>读任务 → 改代码 → 点击「运行」</li>
            <li>火柴人会逐行执行，输出从笔记本里飞出来</li>
            <li>没有达到目标？看红色错误框和终端给出的提示</li>
            <li>输出和目标完全一致（或画出目标图形）→ 通关</li>
          </ul>
        </div>
        <div class="help-block">
          <h3>支持哪些 Python？</h3>
          <ul>
            <li>print / 变量 / 算术 / 字符串 / 类型转换 / len / 下标</li>
            <li>for / while / if / 列表 / 字符串方法</li>
            <li>import turtle：forward、backward、left、right、speed、penup、pendown</li>
            <li>这是教学子集，报错信息尽量与真正的 Python 一致</li>
          </ul>
        </div>
        <div class="help-block">
          <h3>快捷键</h3>
          <div class="help-keys">
            <div class="help-key-row"><span>运行代码</span><span><kbd>Ctrl</kbd> + <kbd>Enter</kbd></span></div>
            <div class="help-key-row"><span>插入缩进</span><span><kbd>Tab</kbd> / <kbd>Shift</kbd>+<kbd>Tab</kbd></span></div>
            <div class="help-key-row"><span>知识手册</span><span><kbd>K</kbd></span></div>
            <div class="help-key-row"><span>玩法说明</span><span><kbd>H</kbd></span></div>
            <div class="help-key-row"><span>关闭弹窗</span><span><kbd>Esc</kbd></span></div>
          </div>
        </div>
        <div class="help-block">
          <h3>小提示</h3>
          <p>点击编辑器下方的代码块可以快速插入常用写法；点击「提示」会按顺序给出本关的阶梯提示。</p>
          <p style="margin-top:8px">进度会自动保存在本机浏览器里，刷新页面不会丢。</p>
        </div>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn primary" data-action="close">开始写代码</button>
      </div>`,
      'help-modal',
    );
    this.setModalHandlers({ close: () => this.closeModal() });
  }

  updateLevelDots(completed) {
    const dots = this.el.levelDots.querySelectorAll('.level-dot');
    dots.forEach((dot, index) => {
      const level = LEVELS[index];
      dot.classList.toggle('done', completed.has(level.id));
      dot.classList.toggle('current', level.id === this.currentLevel.id);
    });
  }
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// 代码块按钮的显示文本：把行首缩进画成可见的空格符号，学生一眼看出"要缩进"
function formatTokenLabel(token) {
  if (token.startsWith('    ')) {
    return `${'␣'.repeat(4)}${token.trimStart()}`;
  }
  return token;
}

function wait(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}
