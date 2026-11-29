// =============================================================================
// 界面控制
// HUD、决策平面控制台、分类结果、样本提示、知识档案卡、知识测验、
// 档案库、帮助、线性不可分确认框与通关结算。
// =============================================================================
import { SUMMARY_LINES } from './data.js';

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

const CLASS_META = {
  red: { name: '红类', color: '#ff5a6e' },
  blue: { name: '蓝类', color: '#4ea8ff' },
};

export class UI {
  constructor(audio) {
    this.audio = audio;
    this.modalHandlers = {};
    this.onStart = null;
    this.onEvaluate = null;
    this.onInseparable = null;
    this.onOpenArchive = null;
    this.onOpenHelp = null;
    this.onPlaneInput = null;
    this.onModalClosed = null;
    this.toastCount = 0;
    this.lastTickAt = 0;

    const byId = (id) => document.getElementById(id);
    this.el = {
      loadingScreen: byId('loading-screen'),
      startScreen: byId('start-screen'),
      startButton: byId('start-button'),
      gameTitle: byId('game-title'),
      gameSubtitle: byId('game-subtitle'),
      gameIntro: byId('game-intro'),
      hud: byId('hud'),
      levelIndex: byId('level-index'),
      levelName: byId('level-name'),
      levelState: byId('level-state'),
      levelGoal: byId('level-goal'),
      levelBrief: byId('level-brief'),
      levelProgress: byId('level-progress'),
      legendSampleCount: byId('legend-sample-count'),
      btnArchive: byId('btn-archive'),
      btnHelp: byId('btn-help'),
      btnSound: byId('btn-sound'),
      soundLabel: byId('sound-label'),
      sliderAngle: byId('slider-angle'),
      angleValue: byId('angle-value'),
      sliderOffset: byId('slider-offset'),
      offsetValue: byId('offset-value'),
      btnEvaluate: byId('btn-evaluate'),
      btnInseparable: byId('btn-inseparable'),
      accuracyValue: byId('accuracy-value'),
      resultTarget: byId('result-target'),
      resultCounts: byId('result-counts'),
      accuracyFill: byId('accuracy-fill'),
      resultPanel: byId('result-panel'),
      resultNote: byId('result-note'),
      sampleTooltip: byId('sample-tooltip'),
      hintBubble: byId('hint-bubble'),
      modalLayer: byId('modal-layer'),
      toastLayer: byId('toast-layer'),
    };

    this.bindEvents();
  }

  bindEvents() {
    const { el } = this;

    el.startButton.addEventListener('click', () => {
      this.audio.ensure();
      this.audio.click();
      if (this.onStart) this.onStart();
    });

    el.btnEvaluate.addEventListener('click', () => {
      this.audio.click();
      if (this.onEvaluate) this.onEvaluate();
    });
    el.btnInseparable.addEventListener('click', () => {
      this.audio.click();
      if (this.onInseparable) this.onInseparable();
    });
    el.btnArchive.addEventListener('click', () => {
      this.audio.click();
      if (this.onOpenArchive) this.onOpenArchive();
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

    // 滑块：等价于拖拽决策平面，便于精确调整
    const emitPlane = () => {
      const pose = {
        angle: Number(el.sliderAngle.value),
        offset: Number(el.sliderOffset.value),
      };
      this.updatePlaneControl(pose);
      const now = performance.now();
      if (now - this.lastTickAt > 90) {
        this.lastTickAt = now;
        this.audio.planeTick();
      }
      if (this.onPlaneInput) this.onPlaneInput(pose);
    };
    el.sliderAngle.addEventListener('input', emitPlane);
    el.sliderOffset.addEventListener('input', emitPlane);

    // 弹窗内统一事件委托
    el.modalLayer.addEventListener('click', (event) => {
      const button = event.target.closest('[data-action]');
      if (!button || button.disabled) return;
      const action = button.dataset.action;
      const handler = this.modalHandlers[action];
      if (!handler) return;
      this.audio.click();
      handler(button, event);
    });

    // 鼠标悬停音效（按钮）
    document.addEventListener('pointerover', (event) => {
      const target = event.target.closest(
        '.hud-btn, .quiz-option, .primary-btn, .accent-btn, .ghost-btn, .archive-card:not(.locked)',
      );
      if (target && !target.dataset.hovered) {
        target.dataset.hovered = '1';
        this.audio.hover();
        window.setTimeout(() => {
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

  buildProgressDots(total) {
    const container = this.el.levelProgress;
    container.innerHTML = '';
    for (let i = 0; i < total; i += 1) {
      const dot = document.createElement('span');
      dot.className = 'progress-dot';
      container.appendChild(dot);
    }
  }

  // ------------------------------- HUD -----------------------------------
  updateLevel({ level, clearedCount = 0, total }) {
    const { el } = this;
    el.levelIndex.textContent = `实验 ${level.buffer} / ${String(total).padStart(2, '0')}`;
    el.levelName.textContent = level.name;
    el.levelState.textContent = '调整决策边界';
    el.levelGoal.textContent =
      level.goalType === 'infeasible'
        ? `目标：${level.goalText}`
        : `目标：${level.goalText}`;
    el.levelBrief.textContent = level.brief;
    const summary = level.sampleSummary || { total: level.samples.length };
    el.legendSampleCount.textContent =
      level.goalType === 'infeasible'
        ? `共 ${summary.total} 个样本 · 观察能否分开`
        : `共 ${summary.total} 个样本${summary.noise ? `（含 ${summary.noise} 个噪声）` : ''}`;
    const dots = el.levelProgress.children;
    for (let i = 0; i < dots.length; i += 1) {
      dots[i].classList.toggle('done', i < clearedCount);
      dots[i].classList.toggle('active', i === level.index);
    }
    el.resultTarget.textContent =
      level.goalType === 'infeasible' ? '目标：判断数据是否线性不可分' : `本关目标 ≥ ${level.targetPercent}%`;
    el.resultPanel.classList.remove('pass', 'fail');
  }

  setLevelState(text) {
    this.el.levelState.textContent = text;
  }

  /** 只更新进度条（通关后调用，不重写关卡文案） */
  setClearedCount(clearedCount, activeIndex) {
    const dots = this.el.levelProgress.children;
    for (let i = 0; i < dots.length; i += 1) {
      dots[i].classList.toggle('done', i < clearedCount);
      dots[i].classList.toggle('active', i === activeIndex);
    }
  }

  updatePlaneControl({ angle, offset }) {
    const { el } = this;
    const angleValue = Math.round(angle * 10) / 10;
    const offsetValue = Math.round(offset * 10) / 10;
    if (Math.abs(Number(el.sliderAngle.value) - angleValue) > 0.001) {
      el.sliderAngle.value = String(angleValue);
    }
    if (Math.abs(Number(el.sliderOffset.value) - offsetValue) > 0.001) {
      el.sliderOffset.value = String(offsetValue);
    }
    el.angleValue.textContent = `${angleValue.toFixed(1)}°`;
    el.offsetValue.textContent = offsetValue.toFixed(1);
  }

  setEvaluateEnabled(enabled) {
    this.el.btnEvaluate.disabled = !enabled;
  }

  showInseparable(visible) {
    this.el.btnInseparable.classList.toggle('hidden', !visible);
  }

  // ------------------------------- 结果面板 ---------------------------------
  resetResult(note = '调整决策平面后执行分类，看看准确率。') {
    const { el } = this;
    el.accuracyValue.textContent = '—';
    el.resultCounts.textContent = '正确 0 · 错误 0';
    el.accuracyFill.style.width = '0%';
    el.accuracyFill.classList.remove('low', 'pass');
    el.resultNote.textContent = note;
    el.resultPanel.classList.remove('pass', 'fail');
  }

  updateResult({ percent, correct, wrong, total, targetPercent, goalType, passed, note }) {
    const { el } = this;
    el.accuracyValue.textContent = `${percent}%`;
    el.resultCounts.textContent = `正确 ${correct} · 错误 ${wrong}（共 ${total}）`;
    el.accuracyFill.style.width = `${Math.max(0, Math.min(100, percent))}%`;
    const isPass = Boolean(passed);
    el.accuracyFill.classList.toggle('pass', isPass);
    el.accuracyFill.classList.toggle('low', !isPass && goalType !== 'infeasible');
    el.resultPanel.classList.toggle('pass', isPass);
    el.resultPanel.classList.toggle('fail', !isPass && goalType !== 'infeasible');
    el.resultTarget.textContent =
      goalType === 'infeasible' ? '目标：判断数据是否线性不可分' : `本关目标 ≥ ${targetPercent}%`;
    if (note) el.resultNote.textContent = note;
  }

  markResultStale(note = '平面已调整。重新执行分类，查看新的准确率。') {
    const { el } = this;
    el.accuracyValue.textContent = '—';
    el.resultCounts.textContent = '正确 0 · 错误 0';
    el.accuracyFill.style.width = '0%';
    el.accuracyFill.classList.remove('low', 'pass');
    el.resultPanel.classList.remove('pass', 'fail');
    el.resultNote.textContent = note;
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

  showHintBubble(text) {
    this.el.hintBubble.textContent = text;
    this.el.hintBubble.classList.remove('hidden');
  }

  hideHintBubble() {
    this.el.hintBubble.classList.add('hidden');
  }

  showSampleTooltip(sample, info, screenX, screenY) {
    const meta = CLASS_META[sample.classId];
    const tooltip = this.el.sampleTooltip;
    let resultHtml = '';
    if (info) {
      const predictedName = info.prediction === 1 ? '红类' : '蓝类';
      if (info.correct) {
        resultHtml = `<div class="tt-result ok">预测：${predictedName} ✓ 分类正确</div>`;
      } else {
        resultHtml = `<div class="tt-result bad">预测：${predictedName} ✕ 分类错误</div>`;
      }
    }
    tooltip.innerHTML = `
      <div class="tt-name" style="color:${meta.color}">${meta.name}样本 · ${escapeHtml(sample.id)}</div>
      <div class="tt-meta">特征 1 = ${sample.x.toFixed(2)} · 特征 2 = ${sample.z.toFixed(2)}</div>
      <div class="tt-meta">标签：${meta.name}${info ? ` · 预测：${info.prediction === 1 ? '红类' : '蓝类'}` : ''}</div>
      ${resultHtml}
    `;
    const width = 220;
    const x = screenX + width + 28 > window.innerWidth ? screenX - width - 20 : screenX + 20;
    const y = screenY + 120 > window.innerHeight ? screenY - 100 : screenY + 18;
    tooltip.style.left = `${Math.max(10, x)}px`;
    tooltip.style.top = `${Math.max(10, y)}px`;
    tooltip.classList.remove('hidden');
  }

  hideSampleTooltip() {
    this.el.sampleTooltip.classList.add('hidden');
  }

  // ------------------------------- 弹窗基础 ---------------------------------
  isModalOpen() {
    return Boolean(this.el.modalLayer && !this.el.modalLayer.classList.contains('hidden'));
  }

  mountModal(html, handlers = {}, { wide = false } = {}) {
    const layer = this.el.modalLayer;
    layer.innerHTML = `<div class="modal${wide ? ' wide' : ''}">${html}</div>`;
    layer.classList.remove('hidden');
    this.modalHandlers = handlers;
    const modal = layer.querySelector('.modal');
    if (modal) modal.scrollTop = 0;
  }

  closeModal() {
    this.el.modalLayer.classList.add('hidden');
    this.el.modalLayer.innerHTML = '';
    this.modalHandlers = {};
    if (this.onModalClosed) this.onModalClosed();
  }

  // ------------------------------- 迷你散点图 -------------------------------
  drawScatter(canvas, level) {
    if (!canvas) return;
    const size = 236;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const scale = size / 30; // 世界坐标 ±15 → 画布
    const cx = size / 2;
    const cy = size / 2;
    const toX = (x) => cx + x * scale;
    const toY = (z) => cy + z * scale;

    ctx.clearRect(0, 0, size, size);
    // 网格
    ctx.strokeStyle = 'rgba(93, 242, 214, 0.10)';
    ctx.lineWidth = 1;
    for (let i = -3; i <= 3; i += 1) {
      const p = cx + i * 5 * scale;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      const q = cy + i * 5 * scale;
      ctx.beginPath();
      ctx.moveTo(0, q);
      ctx.lineTo(size, q);
      ctx.stroke();
    }

    // 参考边界（若关卡有解）
    if (level.solution) {
      const theta = (level.solution.angle * Math.PI) / 180;
      const nx = Math.cos(theta);
      const nz = Math.sin(theta);
      const tx = -Math.sin(theta);
      const tz = Math.cos(theta);
      const ox = nx * level.solution.offset;
      const oz = nz * level.solution.offset;
      ctx.strokeStyle = 'rgba(255, 196, 107, 0.65)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(toX(ox - tx * 15), toY(oz - tz * 15));
      ctx.lineTo(toX(ox + tx * 15), toY(oz + tz * 15));
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      // 线性不可分：画一个虚线圆表示"需要封闭边界"
      ctx.strokeStyle = 'rgba(255, 196, 107, 0.5)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(cx, cy, 5.2 * scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 样本点
    for (const sample of level.samples) {
      const meta = CLASS_META[sample.classId];
      ctx.fillStyle = meta.color;
      ctx.shadowColor = meta.color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(toX(sample.x), toY(sample.z), sample.isNoise ? 4.2 : 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }

  // ------------------------------- 知识档案 --------------------------------
  showKnowledgeCard(level, options = {}) {
    const {
      mode = 'clear',
      accuracy = null,
      onPrimary,
      primaryLabel = '进入知识校验',
      onClose,
    } = options;
    const knowledge = level.knowledge;
    const facts = knowledge.facts
      .map((fact) => `<li class="fact-item"><span>${escapeHtml(fact)}</span></li>`)
      .join('');
    const concepts = knowledge.concepts
      .map(
        (concept) => `
        <div class="concept-item">
          <b>${escapeHtml(concept.term)}</b>
          <span class="en">${escapeHtml(concept.en)}</span>
          <p>${escapeHtml(concept.desc)}</p>
        </div>`,
      )
      .join('');
    const kicker =
      mode === 'clear' ? `LEVEL CLEAR · ${level.tag}通过` : 'KNOWLEDGE ARCHIVE · 知识档案';
    const metaParts = [
      `样本 ${level.samples.length} 个`,
      accuracy === null || accuracy === undefined
        ? '结论：线性不可分'
        : `本关准确率 ${accuracy}%`,
    ];
    if (level.sampleSummary.noise > 0) metaParts.push(`含噪声 ${level.sampleSummary.noise} 个`);
    const meta = metaParts.map((item) => `<span>${escapeHtml(item)}</span>`).join('');
    const html = `
      <p class="modal-kicker">${kicker}</p>
      <div class="knowledge-header">
        <div class="level-badge"><canvas id="knowledge-scatter"></canvas></div>
        <div class="knowledge-titles">
          <span class="knowledge-tag">${escapeHtml(knowledge.tag)}</span>
          <h2 class="knowledge-title">${escapeHtml(knowledge.title)}</h2>
          <div class="knowledge-en">${escapeHtml(knowledge.en)}</div>
          <p class="knowledge-epithet">${escapeHtml(knowledge.summary)}</p>
        </div>
      </div>
      <ul class="fact-list">${facts}</ul>
      <div class="concept-grid">${concepts}</div>
      <div class="knowledge-meta">${meta}</div>
      <div class="modal-actions">
        ${
          mode === 'clear'
            ? `<button type="button" class="accent-btn" data-action="primary">${escapeHtml(primaryLabel)}</button>`
            : '<button type="button" class="ghost-btn" data-action="close">关闭档案</button>'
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
    const modal = this.el.modalLayer.querySelector('.modal');
    const canvas = modal ? modal.querySelector('#knowledge-scatter') : null;
    this.drawScatter(canvas, level);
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
      <h2 class="modal-title">${escapeHtml(level.tag)} · 小测验</h2>
      <p class="modal-subtitle">答案就藏在刚才的知识档案里。答对才能继续下一关。</p>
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
        '<button type="button" class="accent-btn" data-action="finish">继续下一关</button>';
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
        '<button type="button" class="ghost-btn" data-action="finish">我记住了，继续下一关</button>';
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

  // ------------------------------- 线性不可分确认 -----------------------------
  showInseparableConfirm(level, { onConfirm, onCancel } = {}) {
    const html = `
      <div class="confirm-box">
        <div class="confirm-icon">?</div>
        <p class="modal-kicker">CONCLUSION · 下结论</p>
        <h2 class="confirm-title">确认你的判断</h2>
        <p class="confirm-message">
          你要提交的结论是：<b style="color:#ffc46b">这组红蓝样本线性不可分</b>——无论怎样旋转或平移决策平面，
          都不可能把所有样本都分到正确的一侧。<br/><br/>
          在第 5 关，内圈是红类、外圈是蓝类，任何一块平面都会把一部分样本切错。确认后，实验会记录你的结论并进入知识档案。
        </p>
        <div class="confirm-actions">
          <button type="button" class="ghost-btn" data-action="cancel">再想想</button>
          <button type="button" class="accent-btn" data-action="confirm">确认结论</button>
        </div>
      </div>
    `;
    this.mountModal(html, {
      cancel: () => {
        this.closeModal();
        if (onCancel) onCancel();
      },
      confirm: () => {
        if (onConfirm) onConfirm();
      },
    });
    this.audio.click();
    void level;
  }

  // ------------------------------- 档案库 ----------------------------------
  showArchive({ levels, clearedIds = [], bestAccuracies = {}, onView }) {
    const cards = levels
      .map((level) => {
        const cleared = clearedIds.includes(level.id);
        const best = bestAccuracies[level.id];
        const accuracyText =
          level.goalType === 'infeasible'
            ? cleared
              ? '结论正确'
              : '未解锁'
            : cleared && typeof best === 'number'
              ? `最佳 ${best}%`
              : '未解锁';
        return `
          <button type="button" class="archive-card ${cleared ? '' : 'locked'}" data-level="${level.id}" ${
            cleared ? '' : 'disabled'
          }>
            <div class="archive-chip">
              <span class="chip-phase">${level.levelTag}</span>
              ${cleared ? '' : '<span class="chip-lock">🔒</span>'}
            </div>
            <div class="archive-title">
              <span>${cleared ? escapeHtml(level.knowledge.title) : '？？？'}</span>
              <span class="order">${level.buffer}</span>
            </div>
            <div class="archive-meta">${cleared ? escapeHtml(level.name) : '完成关卡后解锁'}</div>
            <div class="archive-accuracy">${accuracyText}</div>
          </button>`;
      })
      .join('');
    const html = `
      <p class="modal-kicker">DATABASE · 知识档案库</p>
      <h2 class="modal-title">知识档案库</h2>
      <p class="modal-subtitle">
        每通过一关，对应的知识档案就会收录到这里。点击已解锁的档案，可以随时复习知识点与参考边界。
      </p>
      <div class="archive-grid">${cards}</div>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-action="close">关闭档案库</button>
      </div>
    `;
    this.mountModal(html, {
      close: () => this.closeModal(),
    });
    const modal = this.el.modalLayer.querySelector('.modal');
    modal.addEventListener('click', (event) => {
      const card = event.target.closest('.archive-card');
      if (!card || card.disabled) return;
      const level = levels.find((item) => item.id === card.dataset.level);
      if (level && onView) onView(level);
    });
  }

  // ------------------------------- 帮助 -----------------------------------
  showHelp() {
    const rows = [
      ['鼠标拖拽空白处', '环绕数据空间旋转视角'],
      ['滚轮', '拉近 / 拉远视角'],
      ['拖拽平面 · 左右', '旋转平面，改变边界角度'],
      ['拖拽平面 · 上下', '沿法线平移平面，改变偏置'],
      ['角度 / 偏移滑块', '精确调整平面姿态'],
      ['<kbd>Enter</kbd> / 执行分类', '让模型按当前边界分类全部样本'],
      ['第 5 关按钮', '执行一次分类后再判断数据是否线性不可分'],
      ['<kbd>Tab</kbd>', '打开知识档案库'],
      ['<kbd>H</kbd>', '打开本帮助'],
      ['<kbd>R</kbd>', '把平面重置到本关初始姿态'],
      ['<kbd>Esc</kbd>', '关闭当前面板'],
    ]
      .map(
        ([keys, text]) =>
          `<div class="help-row"><span>${text}</span><span class="keys">${keys}</span></div>`,
      )
      .join('');
    const html = `
      <p class="modal-kicker">GUIDE · 操作说明</p>
      <h2 class="modal-title">如何调整决策边界</h2>
      <p class="modal-subtitle">
        每一个发光小球都是一条数据样本。转动 / 平移中间的决策平面，然后点击「执行分类」，
        看看有多少样本被分到了正确的一侧。
      </p>
      <div class="help-grid">${rows}</div>
      <p class="help-note">
        关于本实验的呈现：数据空间用地面上的两个方向表示两个特征，样本被抬高并轻微浮动只是为了 3D 观感，
        高度不代表第三个特征。准确率 = 分类正确的样本数 ÷ 样本总数 × 100%。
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
  showVictory({
    rank,
    rankLabel,
    score,
    timeMs,
    clearedCount,
    total,
    avgAccuracy,
    mistakes,
    firstTryCount,
  }) {
    const summary = SUMMARY_LINES.map((line) => `<div class="summary-item">${escapeHtml(line)}</div>`).join('');
    const html = `
      <div class="victory-header">
        <p class="victory-kicker">EXPERIMENT COMPLETE</p>
        <h2 class="victory-title">边界实验完成</h2>
        <p class="victory-desc">
          六个数据空间实验全部完成，你已经亲手调整过分类模型的决策边界。<br/>
          下面是这次实验的成绩单与知识清单。
        </p>
      </div>
      <div class="rank-badge">
        <div class="rank-letter">${escapeHtml(rank)}</div>
        <div class="rank-info">
          <b>${escapeHtml(rankLabel)}</b>
          <span>星能 ${Math.round(score)} · 完成关卡 ${clearedCount} / ${total}</span>
        </div>
      </div>
      <div class="result-grid">
        <div class="result-item"><div class="result-value">${formatTime(timeMs)}</div><div class="result-label">实验用时</div></div>
        <div class="result-item"><div class="result-value">${avgAccuracy}%</div><div class="result-label">平均准确率</div></div>
        <div class="result-item"><div class="result-value">${firstTryCount} / ${total}</div><div class="result-label">首次答对</div></div>
        <div class="result-item"><div class="result-value">${mistakes}</div><div class="result-label">失误次数</div></div>
      </div>
      <h3 class="summary-title">你学到的知识点</h3>
      <div class="summary-list">${summary}</div>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-action="restart">再挑战一次</button>
        <button type="button" class="accent-btn" data-action="finish">完成实验，查看档案</button>
      </div>
    `;
    this.mountModal(html, {
      restart: () => {
        window.location.reload();
      },
      finish: () => {
        this.closeModal();
      },
    });
    this.audio.victory();
  }
}
