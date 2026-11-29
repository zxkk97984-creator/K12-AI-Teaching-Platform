// =============================================================================
// 界面控制
// HUD、任务面板、知识档案卡、知识测验、太阳系星图、行星图鉴、帮助与结算。
// =============================================================================
import { PLANETS, SUMMARY_LINES, SUN } from './data.js';

const ORDERED = PLANETS.slice().sort((a, b) => a.order - b.order);

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function hexToCss(hex) {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

function shade(hex, factor) {
  const r = Math.min(255, Math.max(0, Math.round(((hex >> 16) & 255) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(((hex >> 8) & 255) * factor)));
  const b = Math.min(255, Math.max(0, Math.round((hex & 255) * factor)));
  return (r << 16) | (g << 8) | b;
}

function chipStyle(planet) {
  return [
    `--planet-base:${hexToCss(planet.baseColor)}`,
    `--planet-light:${hexToCss(shade(planet.baseColor, 1.45))}`,
    `--planet-dark:${hexToCss(shade(planet.baseColor, 0.42))}`,
  ].join(';');
}

function chipHtml(planet, size = '') {
  const ring = planet.ring ? 'has-ring' : '';
  return `<div class="planet-chip ${size} ${ring}" style="${chipStyle(planet)}"></div>`;
}

function formatTime(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export class UI {
  constructor(audio) {
    this.audio = audio;
    this.modalHandlers = {};
    this.mapTimer = null;
    this.mapSnapshot = null;
    this.onStart = null;
    this.onOpenMap = null;
    this.onOpenCodex = null;
    this.onOpenHelp = null;
    this.onModalClosed = null;
    this.toastCount = 0;

    const byId = (id) => document.getElementById(id);
    this.el = {
      loadingScreen: byId('loading-screen'),
      startScreen: byId('start-screen'),
      startButton: byId('start-button'),
      gameTitle: byId('game-title'),
      gameSubtitle: byId('game-subtitle'),
      gameIntro: byId('game-intro'),
      hud: byId('hud'),
      missionIndex: byId('mission-index'),
      missionState: byId('mission-state'),
      missionClue: byId('mission-clue'),
      missionProgress: byId('mission-progress'),
      energyFill: byId('energy-fill'),
      energyValue: byId('energy-value'),
      speedValue: byId('speed-value'),
      nearestValue: byId('nearest-value'),
      scanHint: byId('scan-hint'),
      scanHintText: byId('scan-hint-text'),
      scanOverlay: byId('scan-overlay'),
      scanTitle: byId('scan-title'),
      scanSub: byId('scan-sub'),
      scanBarFill: byId('scan-bar-fill'),
      planetTooltip: byId('planet-tooltip'),
      modalLayer: byId('modal-layer'),
      toastLayer: byId('toast-layer'),
      btnMap: byId('btn-map'),
      btnCodex: byId('btn-codex'),
      btnHelp: byId('btn-help'),
      btnSound: byId('btn-sound'),
      soundLabel: byId('sound-label'),
      miniTip: byId('mini-tip'),
    };

    this.bindEvents();
    this.buildProgressDots();
  }

  bindEvents() {
    const { el } = this;

    el.startButton.addEventListener('click', () => {
      this.audio.ensure();
      this.audio.click();
      if (this.onStart) this.onStart();
    });

    el.btnMap.addEventListener('click', () => {
      this.audio.click();
      if (this.onOpenMap) this.onOpenMap();
    });
    el.btnCodex.addEventListener('click', () => {
      this.audio.click();
      if (this.onOpenCodex) this.onOpenCodex();
    });
    el.btnHelp.addEventListener('click', () => {
      this.audio.click();
      if (this.onOpenHelp) this.onOpenHelp();
    });
    el.btnSound.addEventListener('click', () => {
      const enabled = !this.audio.enabled;
      this.audio.setEnabled(enabled);
      this.setSoundEnabled(enabled);
      if (enabled) this.audio.click();
    });

    // 弹窗内统一事件委托
    el.modalLayer.addEventListener('click', (event) => {
      const button = event.target.closest('[data-action]');
      if (!button || button.disabled) return;
      const action = button.dataset.action;
      this.audio.click();
      const handler = this.modalHandlers[action];
      if (handler) handler(button, event);
    });

    // 鼠标悬停音效（按钮）
    document.addEventListener('pointerover', (event) => {
      const target = event.target.closest('.hud-btn, .codex-card:not(.locked), .map-item, .quiz-option, .primary-btn, .accent-btn');
      if (target && !target.dataset.hovered) {
        target.dataset.hovered = '1';
        this.audio.hover();
        setTimeout(() => {
          delete target.dataset.hovered;
        }, 400);
      }
    });

    // 首次交互解锁音频
    const unlock = () => this.audio.ensure();
    document.addEventListener('pointerdown', unlock, { once: true });
    document.addEventListener('keydown', unlock, { once: true });
  }

  bootText(title, subtitle, intro) {
    this.el.gameTitle.textContent = title;
    this.el.gameSubtitle.textContent = subtitle;
    this.el.gameIntro.textContent = intro;
  }

  buildProgressDots() {
    const container = this.el.missionProgress;
    container.innerHTML = '';
    for (let i = 0; i < ORDERED.length; i += 1) {
      const dot = document.createElement('span');
      dot.className = 'progress-dot';
      container.appendChild(dot);
    }
  }

  // ------------------------------- 页面状态 -------------------------------
  showLoading() {
    this.el.loadingScreen.classList.remove('hidden');
  }

  hideLoading() {
    this.el.loadingScreen.classList.add('hidden');
  }

  showStart() {
    this.el.startScreen.classList.remove('closed');
  }

  hideStart() {
    this.el.startScreen.classList.add('closed');
  }

  showHud() {
    this.el.hud.classList.remove('hidden');
  }

  hideHud() {
    this.el.hud.classList.add('hidden');
  }

  setSoundEnabled(enabled) {
    this.el.soundLabel.textContent = enabled ? '音效开' : '音效关';
    this.el.btnSound.setAttribute('aria-pressed', String(enabled));
  }

  // ------------------------------- HUD -----------------------------------
  updateMission({ index, total, clue, sealedCount }) {
    this.el.missionIndex.textContent = `任务 ${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
    this.el.missionState.textContent = '解析星尘线索';
    this.el.missionClue.textContent = clue;
    const dots = this.el.missionProgress.children;
    for (let i = 0; i < dots.length; i += 1) {
      dots[i].classList.toggle('done', i < sealedCount);
      dots[i].classList.toggle('active', i === index);
    }
  }

  setMissionState(text) {
    this.el.missionState.textContent = text;
  }

  updateStatus({ energy, speed, nearestText }) {
    const percent = Math.max(0, Math.min(100, energy));
    this.el.energyFill.style.width = `${percent}%`;
    this.el.energyFill.classList.toggle('low', percent < 30);
    this.el.energyValue.textContent = String(Math.round(percent));
    this.el.speedValue.textContent = `航速 ${Math.round(speed)}`;
    if (nearestText !== undefined) this.el.nearestValue.textContent = nearestText;
  }

  showScanHint(text) {
    if (!text) {
      this.el.scanHint.classList.add('hidden');
      return;
    }
    this.el.scanHintText.textContent = text;
    this.el.scanHint.classList.remove('hidden');
  }

  showScanProgress(title, sub) {
    this.el.scanTitle.textContent = title;
    this.el.scanSub.textContent = sub;
    this.el.scanBarFill.style.width = '0%';
    this.el.scanOverlay.classList.remove('hidden');
  }

  updateScanProgress(ratio) {
    this.el.scanBarFill.style.width = `${Math.round(Math.min(1, ratio) * 100)}%`;
  }

  hideScanProgress() {
    this.el.scanOverlay.classList.add('hidden');
  }

  setScanProgressTitle(title, sub) {
    if (title) this.el.scanTitle.textContent = title;
    if (sub) this.el.scanSub.textContent = sub;
  }

  // ------------------------------- 提示 -----------------------------------
  toast(message, type = 'info', duration = 3400) {
    const node = document.createElement('div');
    node.className = `toast ${type}`;
    node.textContent = message;
    this.el.toastLayer.appendChild(node);
    this.toastCount += 1;
    if (this.toastCount > 3) {
      const first = this.el.toastLayer.firstElementChild;
      if (first) first.remove();
      this.toastCount -= 1;
    }
    window.setTimeout(() => {
      node.style.transition = 'opacity .3s ease, transform .3s ease';
      node.style.opacity = '0';
      node.style.transform = 'translateY(-6px)';
      window.setTimeout(() => {
        node.remove();
        this.toastCount = Math.max(0, this.toastCount - 1);
      }, 320);
    }, duration);
  }

  showTooltip(planet, distance, screenX, screenY) {
    const tooltip = this.el.planetTooltip;
    const isSealed = Boolean(planet.sealed);
    tooltip.innerHTML = `
      <div class="tt-name">${escapeHtml(planet.data.name)} <span style="opacity:.5;font-size:11px">${escapeHtml(planet.data.en)}</span></div>
      <div class="tt-meta">距离 ${distance.toFixed(1)} 单位</div>
      <div class="tt-state ${isSealed ? 'done' : ''}">${isSealed ? '档案已修复' : '未扫描天体'}</div>
    `;
    const width = 190;
    const x = screenX + 220 > window.innerWidth ? screenX - width - 24 : screenX + 18;
    const y = screenY + 150 > window.innerHeight ? screenY - 100 : screenY + 18;
    tooltip.style.left = `${x}px`;
    tooltip.style.top = `${y}px`;
    tooltip.classList.remove('hidden');
  }

  hideTooltip() {
    this.el.planetTooltip.classList.add('hidden');
  }

  // ------------------------------- 弹窗 -----------------------------------
  isModalOpen() {
    return Boolean(this.el.modalLayer && !this.el.modalLayer.classList.contains('hidden'));
  }

  mountModal(html, handlers = {}) {
    const layer = this.el.modalLayer;
    layer.innerHTML = `<div class="modal">${html}</div>`;
    layer.classList.remove('hidden');
    this.modalHandlers = handlers;
    const modal = layer.querySelector('.modal');
    if (modal) modal.scrollTop = 0;
  }

  closeModal() {
    this.stopMapLoop();
    this.el.modalLayer.classList.add('hidden');
    this.el.modalLayer.innerHTML = '';
    this.modalHandlers = {};
    if (this.onModalClosed) this.onModalClosed();
  }

  // ------------------------------- 知识档案 --------------------------------
  showKnowledgeCard(planet, options = {}) {
    const { mode = 'scan', onPrimary, primaryLabel = '准备知识校验', onClose } = options;
    const facts = planet.facts
      .map((fact) => `<li class="fact-item"><span>${escapeHtml(fact)}</span></li>`)
      .join('');
    const stats = planet.stats
      .map(
        ([label, value]) =>
          `<div class="stat-item"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`,
      )
      .join('');
    const kicker = mode === 'scan' ? 'ARCHIVE REPAIRED · 档案修复成功' : 'PLANET ARCHIVE · 行星档案';
    const html = `
      <p class="modal-kicker">${kicker}</p>
      <div class="knowledge-header">
        ${chipHtml(planet)}
        <div class="knowledge-titles">
          <span class="knowledge-tag">第 ${planet.order} 颗行星 · 距太阳${planet.order <= 4 ? '较近' : '较远'}</span>
          <h2 class="knowledge-title">${escapeHtml(planet.name)}</h2>
          <div class="knowledge-en">${escapeHtml(planet.en)}</div>
          <p class="knowledge-epithet">${escapeHtml(planet.epithet)}</p>
        </div>
      </div>
      <ul class="fact-list">${facts}</ul>
      <div class="stat-grid">${stats}</div>
      <div class="modal-actions">
        ${
          mode === 'scan'
            ? `<button type="button" class="accent-btn" data-action="primary">${escapeHtml(primaryLabel)}</button>`
            : `<button type="button" class="ghost-btn" data-action="close">关闭档案</button>`
        }
      </div>
    `;
    this.mountModal(html, {
      primary: () => {
        this.audio.click();
        if (onPrimary) onPrimary();
      },
      close: () => {
        if (onClose) onClose();
        else this.closeModal();
      },
    });
  }

  // ------------------------------- 知识测验 --------------------------------
  showQuiz(planet, { onSolved } = {}) {
    const quiz = planet.quiz;
    const options = quiz.options
      .map(
        (option, index) => `
        <button type="button" class="quiz-option" data-index="${index}">
          <span class="option-index">${'ABC'[index]}</span>
          <span>${escapeHtml(option)}</span>
        </button>`,
      )
      .join('');
    const html = `
      <p class="modal-kicker">KNOWLEDGE CHECK · 知识校验</p>
      <h2 class="modal-title">${escapeHtml(planet.name)}档案 · 小测验</h2>
      <p class="modal-subtitle">刚才的档案里藏着答案。答对就能把这份档案正式写入星图。</p>
      <p class="quiz-question">${escapeHtml(quiz.question)}</p>
      <div class="quiz-options" id="quiz-options">${options}</div>
      <div class="quiz-feedback" id="quiz-feedback"></div>
      <div class="modal-actions" id="quiz-actions"></div>
    `;
    this.mountModal(html, {});

    const modal = this.el.modalLayer.querySelector('.modal');
    const optionsEl = modal.querySelector('#quiz-options');
    const feedbackEl = modal.querySelector('#quiz-feedback');
    const actionsEl = modal.querySelector('#quiz-actions');
    const buttons = Array.from(optionsEl.querySelectorAll('.quiz-option'));
    let attempts = 0;
    let solved = false;

    const lockOptions = () => {
      for (const button of buttons) button.disabled = true;
    };

    const showFeedback = (type, html) => {
      feedbackEl.className = `quiz-feedback show ${type}`;
      feedbackEl.innerHTML = html;
    };

    const solve = (firstTry) => {
      if (solved) return;
      solved = true;
      if (onSolved) onSolved(firstTry);
    };

    const onCorrect = (selectedButton) => {
      selectedButton.classList.add('correct');
      lockOptions();
      showFeedback(
        'success',
        `<b>回答正确！</b><br/>${escapeHtml(quiz.explain)}`,
      );
      actionsEl.innerHTML =
        '<button type="button" class="accent-btn" data-action="finish">接收档案，继续探索</button>';
      this.modalHandlers = {
        finish: () => solve(attempts === 1),
      };
      this.audio.correct();
    };

    const onWrong = (selectedButton) => {
      selectedButton.classList.add('wrong');
      buttons[quiz.answer].classList.add('correct');
      lockOptions();
      showFeedback(
        'error',
        `<b>这次的答案不对。</b>正确答案是「${escapeHtml(quiz.options[quiz.answer])}」。<br/>${escapeHtml(quiz.explain)}`,
      );
      actionsEl.innerHTML =
        '<button type="button" class="ghost-btn" data-action="finish">我记住了，继续探索</button>';
      this.modalHandlers = {
        finish: () => solve(false),
      };
      this.audio.wrong();
    };

    optionsEl.addEventListener('click', (event) => {
      const button = event.target.closest('.quiz-option');
      if (!button || button.disabled) return;
      attempts += 1;
      const index = Number(button.dataset.index);
      if (index === quiz.answer) onCorrect(button);
      else onWrong(button);
    });
  }

  // ------------------------------- 星图 -----------------------------------
  showMap({ getSnapshot, currentTargetId, onLocate }) {
    const firstSnapshot = getSnapshot();
    const sealedIds = firstSnapshot.sealedIds || [];
    const items = ORDERED.map((planet, index) => {
      const sealed = sealedIds.includes(planet.id);
      return `
        <button type="button" class="map-item ${sealed ? 'sealed' : ''}" data-planet="${planet.id}" data-index="${index}">
          <span class="order">${String(planet.order).padStart(2, '0')}</span>
          <span class="name">${escapeHtml(planet.name)}</span>
          <span class="meta">${sealed ? '档案已修复' : '未扫描'}</span>
        </button>`;
    }).join('');

    const html = `
      <p class="modal-kicker">NAVIGATION · 太阳系星图</p>
      <h2 class="modal-title">太阳系星图</h2>
      <p class="modal-subtitle">行星按离太阳由近到远排列。把线索里的关键词和星图上的行星对应起来，再飞过去扫描。</p>
      <div class="map-layout">
        <div>
          <div class="map-canvas-wrap"><canvas id="map-canvas" width="520" height="520"></canvas></div>
          <div class="map-legend">
            <span><i style="background:#ffd479"></i>太阳</span>
            <span><i style="background:#5df2d6"></i>档案已修复</span>
            <span><i style="background:#7f93a8"></i>未扫描</span>
            <span><i style="background:#fff"></i>逐光号</span>
          </div>
        </div>
        <div class="map-list">${items}</div>
      </div>
      <p class="map-note">提示：点击列表中的行星，可以回到驾驶视角并高亮它；扫描需要让探测器飞到行星附近。</p>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-action="close">关闭星图</button>
      </div>
    `;

    this.mapSnapshot = getSnapshot;
    this.mountModal(html, {
      close: () => this.closeModal(),
    });

    const modal = this.el.modalLayer.querySelector('.modal');
    const canvas = modal.querySelector('#map-canvas');
    this.mapCanvas = canvas;
    this.drawMap();
    this.mapTimer = window.setInterval(() => this.drawMap(), 220);
    modal.addEventListener('click', (event) => {
      const item = event.target.closest('.map-item');
      if (!item) return;
      this.audio.click();
      const planetId = item.dataset.planet;
      this.closeModal();
      if (onLocate) onLocate(planetId);
    });
  }

  stopMapLoop() {
    if (this.mapTimer) {
      window.clearInterval(this.mapTimer);
      this.mapTimer = null;
    }
  }

  drawMap() {
    if (!this.mapCanvas || !this.mapSnapshot) return;
    const snapshot = this.mapSnapshot();
    const canvas = this.mapCanvas;
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = 520;
    if (canvas.width !== size * dpr) {
      canvas.width = size * dpr;
      canvas.height = size * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2;
    const maxOrbit = 406;
    const scale = (size * 0.46) / maxOrbit;

    // 背景网格
    ctx.save();
    ctx.strokeStyle = 'rgba(110, 220, 255, 0.06)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 4; i += 1) {
      ctx.beginPath();
      ctx.arc(cx, cy, (size * 0.46 * i) / 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(110, 220, 255, 0.09)';
    ctx.beginPath();
    ctx.moveTo(cx, 8);
    ctx.lineTo(cx, size - 8);
    ctx.moveTo(8, cy);
    ctx.lineTo(size - 8, cy);
    ctx.stroke();
    ctx.restore();

    // 太阳
    const sunGlow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 34);
    sunGlow.addColorStop(0, 'rgba(255, 236, 170, 0.95)');
    sunGlow.addColorStop(0.35, 'rgba(255, 196, 90, 0.55)');
    sunGlow.addColorStop(1, 'rgba(255, 150, 40, 0)');
    ctx.fillStyle = sunGlow;
    ctx.beginPath();
    ctx.arc(cx, cy, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe08a';
    ctx.beginPath();
    ctx.arc(cx, cy, 7, 0, Math.PI * 2);
    ctx.fill();

    // 轨道与行星
    const sealedIds = snapshot.sealedIds || [];
    ctx.font = '10px "Microsoft YaHei", "Segoe UI", sans-serif';
    for (const planet of ORDERED) {
      const radius = planet.orbitRadius * scale;
      ctx.strokeStyle = 'rgba(90, 140, 190, 0.24)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();

      const position = snapshot.positions[planet.id];
      if (!position) continue;
      const x = cx + position.x * scale;
      const y = cy + position.z * scale;
      const sealed = sealedIds.includes(planet.id);
      const dotColor = sealed ? '#5df2d6' : '#7f93a8';
      ctx.fillStyle = dotColor;
      ctx.shadowColor = sealed ? 'rgba(93, 242, 214, 0.9)' : 'rgba(0,0,0,0)';
      ctx.shadowBlur = sealed ? 10 : 0;
      ctx.beginPath();
      ctx.arc(x, y, sealed ? 3.6 : 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.fillStyle = sealed ? 'rgba(180, 255, 244, 0.95)' : 'rgba(160, 185, 205, 0.85)';
      ctx.fillText(planet.name, x + 7, y + 3);
    }

    // 探测器位置
    const ship = snapshot.ship;
    if (ship) {
      const sx = cx + ship.x * scale;
      const sy = cy + ship.z * scale;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = 'rgba(140, 240, 255, 0.95)';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(4.5, 5);
      ctx.lineTo(0, 2.4);
      ctx.lineTo(-4.5, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(230, 250, 255, 0.9)';
      ctx.fillText('逐光号', sx + 8, sy + 12);
    }
  }

  // ------------------------------- 图鉴 -----------------------------------
  showCodex({ sealedIds, onView }) {
    const cards = ORDERED.map((planet) => {
      const sealed = sealedIds.includes(planet.id);
      return `
        <button type="button" class="codex-card ${sealed ? '' : 'locked'}" data-planet="${planet.id}" ${sealed ? '' : 'disabled'}>
          ${sealed ? chipHtml(planet, 'small') : '<div class="planet-chip small locked"></div>'}
          <span class="codex-name">${sealed ? escapeHtml(planet.name) : '？？？'}</span>
          <span class="codex-sub">${sealed ? escapeHtml(planet.en) : `第 ${planet.order} 颗行星`}</span>
        </button>`;
    }).join('');
    const html = `
      <p class="modal-kicker">DATABASE · 行星档案库</p>
      <h2 class="modal-title">行星档案库</h2>
      <p class="modal-subtitle">每修复一颗行星的档案，它就会被收录到这里。点击已修复的档案可以随时复习。</p>
      <div class="codex-grid">${cards}</div>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-action="close">关闭档案库</button>
      </div>
    `;
    this.mountModal(html, {
      close: () => this.closeModal(),
    });
    const modal = this.el.modalLayer.querySelector('.modal');
    modal.addEventListener('click', (event) => {
      const card = event.target.closest('.codex-card');
      if (!card || card.disabled) return;
      this.audio.click();
      const planet = ORDERED.find((item) => item.id === card.dataset.planet);
      if (planet && onView) onView(planet);
    });
  }

  // ------------------------------- 帮助 -----------------------------------
  showHelp() {
    const rows = [
      ['<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / 方向键', '驾驶探测器移动'],
      ['<kbd>Shift</kbd>', '脉冲加速（消耗能量）'],
      ['鼠标左键拖拽', '环绕探测器旋转视角'],
      ['鼠标滚轮', '拉近 / 拉远视角'],
      ['<kbd>E</kbd>', '扫描附近行星'],
      ['鼠标点击行星', '查看行星名称与距离'],
      ['<kbd>M</kbd>', '打开太阳系星图'],
      ['<kbd>Tab</kbd>', '打开行星档案库'],
      ['<kbd>H</kbd>', '打开本帮助'],
      ['<kbd>Esc</kbd>', '关闭当前面板'],
    ]
      .map(
        ([keys, text]) =>
          `<div class="help-row"><span>${text}</span><span class="keys">${keys}</span></div>`,
      )
      .join('');
    const html = `
      <p class="modal-kicker">GUIDE · 操作说明</p>
      <h2 class="modal-title">如何修复星图</h2>
      <p class="modal-subtitle">
        阅读左上角的星尘线索，判断它描述的是哪一颗行星，飞过去按 <kbd>E</kbd> 扫描。扫描成功后完成一道知识小测验，档案就会点亮。
      </p>
      <div class="help-grid">${rows}</div>
      <p class="help-note">
        场景说明：为了能在一屏内看到整个太阳系，行星的大小与轨道距离做了压缩处理；行星的直径、与太阳的距离、公转周期等数据均为真实数值。太阳表面温度约 5,500℃，探测器不要靠得太近。
      </p>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-action="close">知道了</button>
      </div>
    `;
    this.mountModal(html, {
      close: () => this.closeModal(),
    });
  }

  // ------------------------------- 通关结算 --------------------------------
  showVictory({ rank, rankLabel, score, timeMs, mistakes, wrongScans, correctRate, sealedCount }) {
    const summary = SUMMARY_LINES.map((line) => `<div class="summary-item">${escapeHtml(line)}</div>`).join('');
    const html = `
      <div class="victory-header">
        <p class="victory-kicker">MISSION COMPLETE</p>
        <h2 class="victory-title">星图修复完成</h2>
        <p class="victory-desc">八颗行星的观测档案已全部恢复，太阳系的星图重新亮起。<br/>下面是这次探索的成绩单。</p>
      </div>
      <div class="rank-badge">
        <div class="rank-letter">${escapeHtml(rank)}</div>
        <div class="rank-info">
          <b>${escapeHtml(rankLabel)}</b>
          <span>星能 ${Math.round(score)} / 800 · 修复档案 ${sealedCount} 颗</span>
        </div>
      </div>
      <div class="result-grid">
        <div class="result-item"><div class="result-value">${formatTime(timeMs)}</div><div class="result-label">探索用时</div></div>
        <div class="result-item"><div class="result-value">${Math.round(score)}</div><div class="result-label">星能</div></div>
        <div class="result-item"><div class="result-value">${correctRate}%</div><div class="result-label">一答正确率</div></div>
        <div class="result-item"><div class="result-value">${mistakes + wrongScans}</div><div class="result-label">失误次数</div></div>
      </div>
      <h3 class="summary-title">你学到的知识点</h3>
      <div class="summary-list">${summary}</div>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-action="restart">再探索一次</button>
        <button type="button" class="accent-btn" data-action="finish">带着星图离开</button>
      </div>
    `;
    this.mountModal(html, {
      restart: () => {
        window.location.reload();
      },
      finish: () => {
        this.closeModal();
        this.toast('感谢你修复星图！可以继续在太阳系自由探索，或刷新页面重新挑战。', 'success', 6000);
      },
    });
  }

  // ------------------------------- 太阳提示 --------------------------------
  showSunInfo() {
    const facts = SUN.facts.map((fact) => `<li class="fact-item"><span>${escapeHtml(fact)}</span></li>`).join('');
    const stats = SUN.stats
      .map(
        ([label, value]) =>
          `<div class="stat-item"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`,
      )
      .join('');
    const html = `
      <p class="modal-kicker">STELLAR DATA · 恒星资料</p>
      <h2 class="modal-title">太阳</h2>
      <p class="modal-subtitle">太阳是太阳系唯一的恒星，也是所有行星能量的来源。探测器靠近太阳会被高温损坏。</p>
      <ul class="fact-list">${facts}</ul>
      <div class="stat-grid">${stats}</div>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-action="close">返回驾驶</button>
      </div>
    `;
    this.mountModal(html, {
      close: () => this.closeModal(),
    });
  }
}
