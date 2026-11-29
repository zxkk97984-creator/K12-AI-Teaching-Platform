// =============================================================================
// 界面控制
// HUD 读数、学习率滑块、损失曲线、知识卡、测验、失败重试、档案库、帮助与结算。
// =============================================================================
import {
  LEVELS,
  TOTAL_LEVELS,
  SUMMARY_LINES,
  FAIL_REASONS,
  HELP_ROWS,
  HELP_NOTES,
  GAME_TITLE,
  GAME_SUBTITLE,
  GAME_KICKER,
  GAME_INTRO,
  GAME_GOALS,
  START_CONTROLS,
} from './data.js';

const LEVEL_COUNT = LEVELS.length;

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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
    this.onStart = null;
    this.onStep = null;
    this.onLearningRate = null;
    this.onReset = null;
    this.onOpenCodex = null;
    this.onOpenHelp = null;
    this.onModalClosed = null;
    this.toastCount = 0;
    this.chartData = null;
    this.chartDpr = 0;

    const byId = (id) => document.getElementById(id);
    this.el = {
      loadingScreen: byId('loading-screen'),
      startScreen: byId('start-screen'),
      startButton: byId('start-button'),
      startKicker: byId('start-kicker'),
      gameTitle: byId('game-title'),
      gameSubtitle: byId('game-subtitle'),
      gameIntro: byId('game-intro'),
      startGoals: byId('start-goals'),
      startControls: byId('start-controls'),
      hud: byId('hud'),
      missionIndex: byId('mission-index'),
      missionState: byId('mission-state'),
      missionTitle: byId('mission-title'),
      missionClue: byId('mission-clue'),
      missionGoal: byId('mission-goal'),
      missionFormula: byId('mission-formula'),
      missionProgress: byId('mission-progress'),
      lossValue: byId('loss-value'),
      lossDelta: byId('loss-delta'),
      stepsValue: byId('steps-value'),
      stepsMax: byId('steps-max'),
      gradValue: byId('grad-value'),
      targetValue: byId('target-value'),
      lrValue: byId('lr-value'),
      lrSlider: byId('lr-slider'),
      stepButton: byId('step-button'),
      stepButtonLabel: byId('step-button-label'),
      resetButton: byId('reset-button'),
      chartCanvas: byId('loss-chart'),
      terrainTooltip: byId('terrain-tooltip'),
      modalLayer: byId('modal-layer'),
      toastLayer: byId('toast-layer'),
      btnCodex: byId('btn-codex'),
      btnHelp: byId('btn-help'),
      btnSound: byId('btn-sound'),
      soundLabel: byId('sound-label'),
      miniTip: byId('mini-tip'),
    };

    this.bindEvents();
    this.buildProgressDots();
    this.buildStartScreen();
  }

  bindEvents() {
    const { el } = this;

    el.startButton.addEventListener('click', () => {
      this.audio.ensure();
      this.audio.click();
      if (this.onStart) this.onStart();
    });

    el.btnCodex.addEventListener('click', () => {
      if (el.btnCodex.disabled) return;
      this.audio.click();
      if (this.onOpenCodex) this.onOpenCodex();
    });

    el.btnHelp.addEventListener('click', () => {
      if (el.btnHelp.disabled) return;
      this.audio.click();
      if (this.onOpenHelp) this.onOpenHelp();
    });

    el.btnSound.addEventListener('click', () => {
      const enabled = !this.audio.enabled;
      this.audio.setEnabled(enabled);
      this.setSoundEnabled(enabled);
      if (enabled) this.audio.click();
    });

    el.stepButton.addEventListener('click', () => {
      this.audio.ensure();
      if (this.onStep) this.onStep();
    });

    el.resetButton.addEventListener('click', () => {
      this.audio.click();
      if (this.onReset) this.onReset();
    });

    el.lrSlider.addEventListener('input', () => {
      const value = Number(el.lrSlider.value);
      el.lrValue.textContent = value.toFixed(2);
      if (this.onLearningRate) this.onLearningRate(value);
    });

    // 弹窗内统一事件委托
    el.modalLayer.addEventListener('click', (event) => {
      const button = event.target.closest('[data-action]');
      if (!button || button.disabled) return;
      this.audio.click();
      const handler = this.modalHandlers[button.dataset.action];
      if (handler) handler(button, event);
    });

    // 按钮悬停音效
    document.addEventListener('pointerover', (event) => {
      const target = event.target.closest('.hud-btn, .step-btn, .quiz-option, .primary-btn, .accent-btn, .codex-card');
      if (target && !target.dataset.hovered && !target.disabled) {
        target.dataset.hovered = '1';
        this.audio.hover();
        window.setTimeout(() => {
          delete target.dataset.hovered;
        }, 400);
      }
    });

    const unlock = () => this.audio.ensure();
    document.addEventListener('pointerdown', unlock, { once: true });
    document.addEventListener('keydown', unlock, { once: true });
  }

  buildProgressDots() {
    this.el.missionProgress.innerHTML = '';
    for (let i = 0; i < LEVEL_COUNT; i += 1) {
      const dot = document.createElement('span');
      dot.className = 'progress-dot';
      this.el.missionProgress.appendChild(dot);
    }
  }

  buildStartScreen() {
    this.el.startKicker.textContent = GAME_KICKER;
    this.el.gameTitle.textContent = GAME_TITLE;
    this.el.gameSubtitle.textContent = GAME_SUBTITLE;
    this.el.gameIntro.textContent = GAME_INTRO;
    this.el.startGoals.innerHTML = GAME_GOALS.map(
      ([title, desc]) => `<div class="goal"><b>${escapeHtml(title)}</b><span>${escapeHtml(desc)}</span></div>`,
    ).join('');
    this.el.startControls.textContent = START_CONTROLS;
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

  setSoundEnabled(enabled) {
    this.el.soundLabel.textContent = enabled ? '音效开' : '音效关';
    this.el.btnSound.setAttribute('aria-pressed', String(enabled));
  }

  setNavEnabled(enabled) {
    this.el.btnCodex.disabled = !enabled;
    this.el.btnHelp.disabled = !enabled;
  }

  // ------------------------------- HUD -----------------------------------
  updateMission({ level, index, passedCount }) {
    this.el.missionIndex.textContent = `关卡 ${String(index + 1).padStart(2, '0')} / ${String(LEVEL_COUNT).padStart(2, '0')}`;
    this.el.missionState.textContent = level.stateLabel;
    this.el.missionTitle.textContent = level.name;
    this.el.missionClue.textContent = level.clue;
    this.el.missionGoal.textContent = `目标：${level.goalText}`;
    this.el.missionFormula.textContent = level.formulaText;
    const dots = this.el.missionProgress.children;
    for (let i = 0; i < dots.length; i += 1) {
      dots[i].classList.toggle('done', i < passedCount);
      dots[i].classList.toggle('active', i === index);
    }
  }

  setMissionState(text) {
    this.el.missionState.textContent = text;
  }

  updateReadout({ loss, delta = null, steps, maxSteps, gradientMagnitude, targetLoss, learningRate }) {
    this.el.lossValue.textContent = Number(loss).toFixed(3);
    this.el.stepsValue.textContent = String(steps);
    this.el.stepsMax.textContent = String(maxSteps);
    this.el.gradValue.textContent = Number(gradientMagnitude).toFixed(3);
    this.el.targetValue.textContent = Number(targetLoss).toFixed(2);
    this.el.lrValue.textContent = Number(learningRate).toFixed(2);
    if (this.el.lrSlider.value !== String(learningRate)) {
      // 仅在外部（例如换关重置）修改时同步，避免打断正在拖动的滑块
      if (document.activeElement !== this.el.lrSlider) {
        this.el.lrSlider.value = String(learningRate);
      }
    }
    if (delta === null || !Number.isFinite(delta)) {
      this.el.lossDelta.textContent = '';
      this.el.lossDelta.className = 'loss-delta';
    } else if (Math.abs(delta) < 1e-6) {
      this.el.lossDelta.textContent = 'Δ 0';
      this.el.lossDelta.className = 'loss-delta';
    } else if (delta < 0) {
      this.el.lossDelta.textContent = `Δ ${delta.toFixed(3)}`;
      this.el.lossDelta.className = 'loss-delta down';
    } else {
      this.el.lossDelta.textContent = `Δ +${delta.toFixed(3)}`;
      this.el.lossDelta.className = 'loss-delta up';
    }
  }

  setLearningRate(value) {
    const clamped = Math.max(0.01, Math.min(1, Number(value)));
    this.el.lrSlider.value = String(clamped);
    this.el.lrValue.textContent = clamped.toFixed(2);
  }

  setStepping(stepping) {
    this.el.stepButton.disabled = stepping;
    this.el.stepButtonLabel.textContent = stepping ? '下降中…' : '下降一步';
  }

  setStepEnabled(enabled) {
    this.el.stepButton.disabled = !enabled;
  }

  // ------------------------------- 损失曲线 -------------------------------
  drawChart({ history, targetLoss, maxSteps, startLoss }) {
    this.chartData = { history, targetLoss, maxSteps, startLoss };
    const canvas = this.el.chartCanvas;
    if (!canvas) return;
    const cssWidth = canvas.clientWidth || 380;
    const cssHeight = canvas.clientHeight || 180;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(cssWidth * dpr) || canvas.height !== Math.round(cssHeight * dpr)) {
      canvas.width = Math.round(cssWidth * dpr);
      canvas.height = Math.round(cssHeight * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    const pad = { left: 38, right: 14, top: 12, bottom: 22 };
    const plotW = Math.max(10, cssWidth - pad.left - pad.right);
    const plotH = Math.max(10, cssHeight - pad.top - pad.bottom);

    const points = history && history.length ? history : [{ step: 0, loss: startLoss || 0 }];
    const maxLossInData = Math.max(targetLoss * 2.4, ...points.map((point) => point.loss));
    const yMax = Math.max(0.05, maxLossInData * 1.12);
    const xMax = Math.max(8, Math.min(maxSteps, Math.max(points[points.length - 1].step + 3, 8)));
    const mapX = (step) => pad.left + (Math.min(step, xMax) / xMax) * plotW;
    const mapY = (loss) => pad.top + plotH - (Math.min(loss, yMax) / yMax) * plotH;

    // 网格与坐标刻度
    ctx.font = '9.5px "Cascadia Code", Consolas, monospace';
    ctx.textBaseline = 'middle';
    for (let i = 0; i <= 4; i += 1) {
      const y = pad.top + (plotH * i) / 4;
      ctx.strokeStyle = i === 4 ? 'rgba(120, 190, 220, 0.28)' : 'rgba(120, 190, 220, 0.11)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + plotW, y);
      ctx.stroke();
      const value = yMax * (1 - i / 4);
      ctx.fillStyle = 'rgba(150, 180, 205, 0.72)';
      ctx.textAlign = 'right';
      ctx.fillText(value >= 1 ? value.toFixed(1) : value.toFixed(2), pad.left - 6, y);
    }
    ctx.textAlign = 'center';
    for (let i = 0; i <= 4; i += 1) {
      const x = pad.left + (plotW * i) / 4;
      ctx.fillStyle = 'rgba(150, 180, 205, 0.72)';
      ctx.fillText(String(Math.round((xMax * i) / 4)), x, pad.top + plotH + 11);
    }
    ctx.fillStyle = 'rgba(150, 180, 205, 0.55)';
    ctx.textAlign = 'left';
    ctx.fillText('步数 →', pad.left, pad.top + plotH + 17 > cssHeight ? cssHeight - 4 : pad.top + plotH + 17);

    // 目标阈值虚线
    const targetY = mapY(targetLoss);
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = 'rgba(255, 196, 107, 0.85)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(pad.left, targetY);
    ctx.lineTo(pad.left + plotW, targetY);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = 'rgba(255, 196, 107, 0.9)';
    ctx.textAlign = 'right';
    ctx.fillText(`目标 ${Number(targetLoss).toFixed(2)}`, pad.left + plotW, Math.max(pad.top + 6, targetY - 8));

    if (!history || history.length === 0) {
      ctx.fillStyle = 'rgba(160, 190, 210, 0.6)';
      ctx.textAlign = 'center';
      ctx.font = '11px "Microsoft YaHei", "Segoe UI", sans-serif';
      ctx.fillText('点击「下降一步」，曲线会记录每一步的损失', pad.left + plotW / 2, pad.top + plotH / 2);
      return;
    }

    // 折线 + 渐变填充
    const gradient = ctx.createLinearGradient(0, pad.top, 0, pad.top + plotH);
    gradient.addColorStop(0, 'rgba(93, 242, 214, 0.26)');
    gradient.addColorStop(1, 'rgba(93, 242, 214, 0.01)');
    ctx.beginPath();
    ctx.moveTo(mapX(points[0].step), mapY(points[0].loss));
    for (let i = 1; i < points.length; i += 1) {
      ctx.lineTo(mapX(points[i].step), mapY(points[i].loss));
    }
    const lastPoint = points[points.length - 1];
    ctx.lineTo(mapX(lastPoint.step), pad.top + plotH);
    ctx.lineTo(mapX(points[0].step), pad.top + plotH);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(mapX(points[0].step), mapY(points[0].loss));
    for (let i = 1; i < points.length; i += 1) {
      ctx.lineTo(mapX(points[i].step), mapY(points[i].loss));
    }
    ctx.strokeStyle = '#5df2d6';
    ctx.lineWidth = 2;
    ctx.shadowColor = 'rgba(93, 242, 214, 0.85)';
    ctx.shadowBlur = 8;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // 数据点
    for (let i = 0; i < points.length; i += 1) {
      const x = mapX(points[i].step);
      const y = mapY(points[i].loss);
      ctx.beginPath();
      ctx.arc(x, y, i === points.length - 1 ? 3.4 : 1.9, 0, Math.PI * 2);
      ctx.fillStyle = i === points.length - 1 ? '#ffffff' : 'rgba(157, 252, 240, 0.9)';
      ctx.fill();
    }

    // 当前值标注
    const label = `L=${lastPoint.loss.toFixed(2)}`;
    ctx.font = '10px "Cascadia Code", Consolas, monospace';
    const labelX = Math.min(pad.left + plotW - 42, Math.max(pad.left + 4, mapX(lastPoint.step) + 9));
    const labelY = Math.max(pad.top + 10, mapY(lastPoint.loss) - 10);
    ctx.fillStyle = 'rgba(2, 12, 22, 0.72)';
    const textWidth = ctx.measureText(label).width;
    ctx.fillRect(labelX - 3, labelY - 8, textWidth + 6, 14);
    ctx.fillStyle = '#bafff2';
    ctx.textAlign = 'left';
    ctx.fillText(label, labelX, labelY);
  }

  // ------------------------------- 提示 -----------------------------------
  toast(message, type = 'info', duration = 3600) {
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

  showTooltip({ paramX, paramY, loss, isSafe, screenX, screenY }) {
    const tooltip = this.el.terrainTooltip;
    tooltip.innerHTML = `
      <div class="tt-title">地形采样</div>
      <div class="tt-meta">参数 (${paramX.toFixed(1)}, ${paramY.toFixed(1)})</div>
      <div class="tt-loss ${isSafe ? 'safe' : ''}">损失 L = ${loss.toFixed(3)}${isSafe ? ' · 已达目标' : ''}</div>
    `;
    const width = 180;
    const x = screenX + width + 30 > window.innerWidth ? screenX - width - 22 : screenX + 18;
    const y = screenY + 110 > window.innerHeight ? screenY - 82 : screenY + 16;
    tooltip.style.left = `${x}px`;
    tooltip.style.top = `${y}px`;
    tooltip.classList.remove('hidden');
  }

  hideTooltip() {
    this.el.terrainTooltip.classList.add('hidden');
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
    this.hideTooltip();
    this.el.modalLayer.classList.add('hidden');
    this.el.modalLayer.innerHTML = '';
    this.modalHandlers = {};
    if (this.onModalClosed) this.onModalClosed();
  }

  // ------------------------------- 知识卡 --------------------------------
  showKnowledge(level, { mode = 'level', extraStats = [], onPrimary, primaryLabel = '开始知识测验', onClose } = {}) {
    const knowledge = level.knowledge;
    const facts = knowledge.facts
      .map((fact) => `<li class="fact-item"><span>${escapeHtml(fact)}</span></li>`)
      .join('');
    const stats = [...knowledge.stats, ...extraStats]
      .map(
        ([label, value]) =>
          `<div class="stat-item"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`,
      )
      .join('');
    const kicker = mode === 'level' ? 'CONCEPT UNLOCKED · 知识点解锁' : knowledge.kicker;
    const html = `
      <p class="modal-kicker">${escapeHtml(kicker)}</p>
      <div class="knowledge-header">
        <div class="concept-icon">${String(level.index).padStart(2, '0')}</div>
        <div class="knowledge-titles">
          <span class="knowledge-tag">${escapeHtml(knowledge.tag)}</span>
          <h2 class="knowledge-title">${escapeHtml(knowledge.title)}</h2>
          <div class="knowledge-en">${escapeHtml(level.conceptEn)}</div>
        </div>
      </div>
      <p class="knowledge-lead">${escapeHtml(knowledge.lead)}</p>
      <ul class="fact-list">${facts}</ul>
      <div class="stat-grid">${stats}</div>
      <div class="formula-box"><span class="formula-label">本关损失函数</span>${escapeHtml(level.formulaText)}</div>
      <div class="note-box">${escapeHtml(knowledge.note)}</div>
      <div class="modal-actions">
        ${
          mode === 'level'
            ? `<button type="button" class="accent-btn" data-action="primary">${escapeHtml(primaryLabel)}</button>`
            : `<button type="button" class="ghost-btn" data-action="close">关闭知识卡</button>`
        }
      </div>
    `;
    this.mountModal(html, {
      primary: () => {
        if (onPrimary) onPrimary();
      },
      close: () => {
        if (onClose) onClose();
        else this.closeModal();
      },
    });
  }

  // ------------------------------- 知识测验 --------------------------------
  showQuiz(level, { onSolved } = {}) {
    const quiz = level.quiz;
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
      <h2 class="modal-title">${escapeHtml(level.name)} · 小测验</h2>
      <p class="modal-subtitle">答案就藏在这张知识卡里。答对后，这份知识会正式收进你的档案库。</p>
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

    const showFeedback = (type, content) => {
      feedbackEl.className = `quiz-feedback show ${type}`;
      feedbackEl.innerHTML = content;
    };

    const solve = (firstTry) => {
      if (solved) return;
      solved = true;
      if (onSolved) onSolved(firstTry);
    };

    const onCorrect = (selectedButton) => {
      selectedButton.classList.add('correct');
      lockOptions();
      showFeedback('success', `<b>回答正确！</b><br/>${escapeHtml(quiz.explain)}`);
      actionsEl.innerHTML =
        '<button type="button" class="accent-btn" data-action="finish">收下知识卡，继续</button>';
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
        '<button type="button" class="ghost-btn" data-action="finish">我记住了，继续</button>';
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

  // ------------------------------- 失败重试 --------------------------------
  showLevelFail({ reasonKey, level, steps, maxSteps, loss, learningRate, attempt, onRetry }) {
    const reason = FAIL_REASONS[reasonKey] || FAIL_REASONS.slow;
    const html = `
      <p class="modal-kicker">${escapeHtml(reason.kicker)}</p>
      <div class="fail-header">
        <div class="fail-icon">${reasonKey === 'diverge' ? '↯' : reasonKey === 'stuck' ? '◉' : '↻'}</div>
        <div>
          <h2 class="fail-title">${escapeHtml(reason.title)}</h2>
          <p class="fail-body">${escapeHtml(reason.body)}</p>
        </div>
      </div>
      <div class="advice-box">${escapeHtml(reason.advice)}</div>
      <div class="attempt-meta">
        <span>本关 <b>${escapeHtml(level.name)}</b></span>
        <span>已用步数 <b>${steps} / ${maxSteps}</b></span>
        <span>当前损失 <b>${loss.toFixed(3)}</b></span>
        <span>学习率 <b>${learningRate.toFixed(2)}</b></span>
        <span>重试次数 <b>${attempt}</b></span>
      </div>
      <div class="modal-actions">
        <button type="button" class="accent-btn" data-action="retry">重置本关，再试一次</button>
      </div>
    `;
    this.mountModal(html, {
      retry: () => {
        if (onRetry) onRetry();
      },
    });
  }

  // ------------------------------- 档案库 ---------------------------------
  showCodex({ passedIds, onView }) {
    const cards = LEVELS.map((level) => {
      const passed = passedIds.includes(level.id);
      return `
        <button type="button" class="codex-card ${passed ? '' : 'locked'}" data-level="${level.id}" ${passed ? '' : 'disabled'}>
          <span class="codex-index">LEVEL ${String(level.index).padStart(2, '0')}</span>
          <span class="codex-name">${passed ? escapeHtml(level.concept) : '？？？'}</span>
          <span class="codex-en">${passed ? escapeHtml(level.conceptEn) : 'LOCKED'}</span>
          <span class="codex-sub">${passed ? escapeHtml(level.knowledge.title) : '通过该关后解锁'}</span>
          <span class="codex-status">${passed ? '✓ 已解锁 · 点击复习' : '未解锁'}</span>
        </button>`;
    }).join('');
    const html = `
      <p class="modal-kicker">KNOWLEDGE BASE · 知识档案库</p>
      <h2 class="modal-title">梯度下降知识档案库</h2>
      <p class="modal-subtitle">每通过一关，就会解锁一张知识卡。点击已解锁的卡片可以随时复习。</p>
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
      const level = LEVELS.find((item) => item.id === card.dataset.level);
      if (level && onView) onView(level);
    });
  }

  // ------------------------------- 帮助 -----------------------------------
  showHelp({ level }) {
    const rows = HELP_ROWS.map(
      ([keys, text]) => `<div class="help-row"><span>${text}</span><span class="keys">${keys}</span></div>`,
    ).join('');
    const notes = HELP_NOTES.map((note) => `<p class="help-note">${escapeHtml(note)}</p>`).join('');
    const html = `
      <p class="modal-kicker">GUIDE · 操作说明</p>
      <h2 class="modal-title">如何把损失降到谷底</h2>
      <p class="modal-subtitle">
        当前关卡：${escapeHtml(level ? level.name : '')}。操作参数球沿梯度的反方向下降，
        把损失降到目标阈值以下即可通关；每关通过后会解锁知识卡与小测验。
      </p>
      <div class="help-grid">${rows}</div>
      ${notes}
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-action="close">知道了</button>
      </div>
    `;
    this.mountModal(html, {
      close: () => this.closeModal(),
    });
  }

  // ------------------------------- 通关结算 --------------------------------
  showVictory({ rank, rankLabel, score, maxScore, timeMs, totalSteps, averageSteps, firstTryCount, retries, passedCount, onCodex, onRestart }) {
    const summary = SUMMARY_LINES.map(
      (line, index) =>
        `<div class="summary-item"><i>${String(index + 1).padStart(2, '0')}</i><span>${escapeHtml(line)}</span></div>`,
    ).join('');
    const html = `
      <div class="victory-header">
        <p class="victory-kicker">TRAINING COMPLETE</p>
        <h2 class="victory-title">梯度峡谷 · 通关</h2>
        <p class="victory-desc">你带着参数球走完了 6 张损失曲面，也走完了机器学习中最核心的一课。<br/>下面是这次训练的成绩单。</p>
      </div>
      <div class="rank-badge">
        <div class="rank-letter">${escapeHtml(rank)}</div>
        <div class="rank-info">
          <b>${escapeHtml(rankLabel)}</b>
          <span>训练得分 ${Math.round(score)} / ${maxScore} · 通过 ${passedCount} / ${LEVEL_COUNT} 关</span>
        </div>
      </div>
      <div class="result-grid">
        <div class="result-item"><div class="result-value">${formatTime(timeMs)}</div><div class="result-label">训练用时</div></div>
        <div class="result-item"><div class="result-value">${totalSteps}</div><div class="result-label">总下降步数</div></div>
        <div class="result-item"><div class="result-value">${averageSteps.toFixed(1)}</div><div class="result-label">平均每关步数</div></div>
        <div class="result-item"><div class="result-value">${firstTryCount} / ${LEVEL_COUNT}</div><div class="result-label">测验一次答对</div></div>
      </div>
      <h3 class="summary-title">你掌握的知识点</h3>
      <div class="summary-list">${summary}</div>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-action="restart">再训练一次</button>
        <button type="button" class="accent-btn" data-action="codex">查看知识档案库</button>
        <button type="button" class="accent-btn" data-action="finish">完成</button>
      </div>
    `;
    this.mountModal(html, {
      restart: () => {
        if (onRestart) onRestart();
        else window.location.reload();
      },
      codex: () => {
        if (onCodex) onCodex();
      },
      finish: () => {
        this.closeModal();
        this.toast(`训练完成！重试 ${retries} 次，可以去档案库复习 6 张知识卡。`, 'success', 6000);
      },
    });
  }
}

export { formatTime, LEVEL_COUNT };
