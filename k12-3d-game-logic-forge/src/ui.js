// =============================================================================
// 《逻辑工坊》界面控制
// HUD（任务、真值表、开关状态）、悬停提示、知识卡、知识测验、档案库、帮助与结算。
// =============================================================================
import { SUMMARY_LINES, GATE_TYPES, GAME_TITLE, GAME_SUBTITLE, GAME_INTRO } from './data.js';

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatTime(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export class UI {
  constructor(audio) {
    this.audio = audio;
    this.modalHandlers = {};
    this.toastCount = 0;
    this.onStart = null;
    this.onOpenCodex = null;
    this.onOpenHelp = null;
    this.onTest = null;
    this.onReset = null;
    this.onTip = null;
    this.onToggleSwitch = null;
    this.onModalClosed = null;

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
      missionTitle: byId('mission-title'),
      missionGoal: byId('mission-goal'),
      truthTable: byId('truth-table'),
      switchChips: byId('switch-chips'),
      wireStatus: byId('wire-status'),
      bulbStatus: byId('bulb-status'),
      connectionHint: byId('connection-hint'),
      btnCodex: byId('btn-codex'),
      btnHelp: byId('btn-help'),
      btnSound: byId('btn-sound'),
      soundLabel: byId('sound-label'),
      btnTest: byId('btn-test'),
      btnReset: byId('btn-reset'),
      btnTip: byId('btn-tip'),
      tooltip: byId('planet-tooltip'),
      testOverlay: byId('test-overlay'),
      testTitle: byId('test-title'),
      testSub: byId('test-sub'),
      testBar: byId('test-bar-fill'),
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
    el.btnTest.addEventListener('click', () => {
      this.audio.click();
      if (this.onTest) this.onTest();
    });
    el.btnReset.addEventListener('click', () => {
      this.audio.click();
      if (this.onReset) this.onReset();
    });
    el.btnTip.addEventListener('click', () => {
      this.audio.click();
      if (this.onTip) this.onTip();
    });

    // 底部开关快捷切换
    el.switchChips.addEventListener('click', (event) => {
      const chip = event.target.closest('[data-switch]');
      if (!chip) return;
      this.audio.click();
      if (this.onToggleSwitch) this.onToggleSwitch(chip.dataset.switch);
    });

    el.modalLayer.addEventListener('click', (event) => {
      const button = event.target.closest('[data-action]');
      if (!button || button.disabled) return;
      this.audio.click();
      const handler = this.modalHandlers[button.dataset.action];
      if (handler) handler(button, event);
    });

    document.addEventListener('pointerover', (event) => {
      const target = event.target.closest('.hud-btn, .switch-chip, .accent-btn, .ghost-btn, .codex-card:not(.locked)');
      if (target && !target.dataset.hovered) {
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

  bootText() {
    this.el.gameTitle.textContent = GAME_TITLE;
    this.el.gameSubtitle.textContent = GAME_SUBTITLE;
    this.el.gameIntro.textContent = GAME_INTRO;
  }

  // --------------------------------- 状态切换 --------------------------------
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

  // --------------------------------- 任务与真值表 -----------------------------
  updateMission(level, index, total) {
    this.el.missionIndex.textContent = `关卡 ${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
    this.el.missionState.textContent = level.subtitle || '芯片电路修复';
    this.el.missionTitle.textContent = level.title;
    this.el.missionGoal.textContent = level.goal;
    this.el.btnTest.disabled = false;
    this.el.btnReset.disabled = false;
  }

  updateSwitches(level, inputs) {
    const switches = level.switches || [];
    this.el.switchChips.innerHTML = switches
      .map((sw) => {
        const on = inputs[sw.id] ? 1 : 0;
        return `<button type="button" class="switch-chip ${on ? 'on' : ''}" data-switch="${sw.id}" title="点击切换 ${escapeHtml(sw.label)}">
          <span class="dot"></span>${escapeHtml(sw.label)} = ${on}
        </button>`;
      })
      .join('');
  }

  /**
   * 渲染真值表 / 位权表。
   * @param {object} level 关卡
   * @param {{rows: Array}|null} checkResult checkTarget() 的结果（测试后传入，用于显示实际值）
   * @param {boolean} tested 是否已测试
   */
  updateTruthTable(level, checkResult, tested = false, inputs = {}) {
    if (level.kind === 'binary') {
      const bits = (level.switches || []).filter((sw) => sw.bit).sort((a, b) => b.bit - a.bit);
      const binary = bits.map((sw) => String(inputs[sw.id] || 0)).join('');
      const decimal = bits.reduce((sum, sw) => sum + sw.bit * (inputs[sw.id] || 0), 0);
      const passed = decimal === level.targetValue;
      this.el.truthTable.innerHTML = `
        <div class="binary-readout">
          <span class="bits">${binary}</span>
          <span class="dec">= ${decimal}</span>
        </div>
        <table>
          <thead><tr>${bits.map((sw) => `<th>${sw.bit}</th>`).join('')}</tr></thead>
          <tbody>
            <tr>${bits.map((sw) => `<td class="${inputs[sw.id] ? 'bit-head on' : ''}">${inputs[sw.id] || 0}</td>`).join('')}</tr>
          </tbody>
        </table>
        <table>
          <tbody>
            <tr>
              <td style="text-align:left;color:#8fb0c8">目标</td>
              <td class="goal-cell">${level.targetValue}（二进制 ${level.targetValue.toString(2)}）</td>
            </tr>
            <tr class="${tested ? (passed ? 'pass' : 'fail') : ''}">
              <td style="text-align:left;color:#8fb0c8">当前</td>
              <td class="actual-cell ${tested && !passed ? 'bad' : ''}">${decimal} ${tested ? (passed ? '✓' : '✗') : ''}</td>
            </tr>
          </tbody>
        </table>
      `;
      return;
    }

    const bulbs = level.bulbs || [];
    const rows = level.targetTruth || [];
    let html = '<table><thead><tr><th>A</th><th>B</th>';
    for (const bulb of bulbs) html += `<th>${escapeHtml(bulb.label)}</th>`;
    html += '</tr></thead><tbody>';

    rows.forEach((row, rowIndex) => {
      const result = checkResult && checkResult.rows ? checkResult.rows[rowIndex] : null;
      const rowClass = tested && result ? (result.ok ? 'pass' : 'fail') : '';
      html += `<tr class="${rowClass}">`;
      html += `<td>${row.A}</td><td>${row.B}</td>`;
      bulbs.forEach((bulb, bulbIndex) => {
        const expected = row.out[bulbIndex];
        if (tested && result) {
          const actual = result.actual[bulbIndex];
          html += `<td class="actual-cell ${actual !== expected ? 'bad' : ''}">${expected} → ${actual} ${actual === expected ? '✓' : '✗'}</td>`;
        } else {
          html += `<td class="goal-cell">${expected}</td>`;
        }
      });
      html += '</tr>';
    });
    html += '</tbody></table>';
    this.el.truthTable.innerHTML = html;
  }

  updateWorkshopStatus({ wires, bulbs, selected }) {
    this.el.wireStatus.textContent = `已连接 ${wires} 条数据线`;
    if (bulbs && bulbs.length) {
      const onCount = bulbs.filter((bulb) => bulb.on).length;
      this.el.bulbStatus.textContent = `灯泡：${onCount} / ${bulbs.length} 亮`;
    } else {
      this.el.bulbStatus.textContent = '';
    }
    if (selected) {
      this.showConnectionHint(`已选择「${selected.label}」输出，请点击目标输入端口`, false);
    }
  }

  showConnectionHint(text, warn = false) {
    const hint = this.el.connectionHint;
    if (!text) {
      hint.classList.add('hidden');
      return;
    }
    hint.textContent = text;
    hint.classList.toggle('warn', warn);
    hint.classList.remove('hidden');
  }

  hideConnectionHint() {
    this.el.connectionHint.classList.add('hidden');
  }

  // --------------------------------- 提示 ------------------------------------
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

  showTooltip(lines, screenX, screenY) {
    const tooltip = this.el.tooltip;
    tooltip.innerHTML = lines
      .map((line, index) => (index === 0 ? `<div class="tt-name">${escapeHtml(line)}</div>` : `<div class="tt-meta">${escapeHtml(line)}</div>`))
      .join('');
    const width = 200;
    const x = screenX + width + 40 > window.innerWidth ? screenX - width - 24 : screenX + 18;
    const y = screenY + 120 > window.innerHeight ? screenY - 80 : screenY + 18;
    tooltip.style.left = `${x}px`;
    tooltip.style.top = `${y}px`;
    tooltip.classList.remove('hidden');
  }

  hideTooltip() {
    this.el.tooltip.classList.add('hidden');
  }

  // --------------------------------- 测试动画 --------------------------------
  showTestOverlay(title, sub) {
    this.el.testTitle.textContent = title;
    this.el.testSub.textContent = sub;
    this.el.testBar.style.width = '0%';
    this.el.testOverlay.classList.remove('hidden');
    this.el.btnTest.disabled = true;
    this.el.btnReset.disabled = true;
    this.el.btnTip.disabled = true;
  }

  updateTestOverlay(progress, title, sub) {
    this.el.testBar.style.width = `${Math.round(Math.min(1, progress) * 100)}%`;
    if (title) this.el.testTitle.textContent = title;
    if (sub) this.el.testSub.textContent = sub;
  }

  hideTestOverlay() {
    this.el.testOverlay.classList.add('hidden');
    this.el.btnTest.disabled = false;
    this.el.btnReset.disabled = false;
    this.el.btnTip.disabled = false;
  }

  // --------------------------------- 弹窗 ------------------------------------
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
    this.el.modalLayer.classList.add('hidden');
    this.el.modalLayer.innerHTML = '';
    this.modalHandlers = {};
    if (this.onModalClosed) this.onModalClosed();
  }

  // --------------------------------- 知识卡 ----------------------------------
  showKnowledgeCard(level, options = {}) {
    const { mode = 'scan', onPrimary, onClose } = options;
    const knowledge = level.knowledge;
    const facts = knowledge.facts.map((fact) => `<li class="fact-item"><span>${escapeHtml(fact)}</span></li>`).join('');
    const gateInfo = (level.gates || [])
      .map((gate) => `${GATE_TYPES[gate.type].name} ${gate.type}`)
      .join(' · ');
    const kicker = mode === 'scan' ? 'CIRCUIT REPAIRED · 电路修复成功' : 'CIRCUIT ARCHIVE · 电路档案';
    const html = `
      <p class="modal-kicker">${kicker}</p>
      <div class="knowledge-header">
        <div class="gate-chip">${escapeHtml(level.title)}</div>
        <div class="knowledge-titles">
          <span class="knowledge-tag">第 ${level.order} 关</span>
          <h2 class="knowledge-title">${escapeHtml(knowledge.title)}</h2>
          <div class="knowledge-en">${escapeHtml(knowledge.tag)}</div>
          <p class="knowledge-epithet">${escapeHtml(level.subtitle)}${gateInfo ? ` · ${escapeHtml(gateInfo)}` : ''}</p>
        </div>
      </div>
      <ul class="fact-list">${facts}</ul>
      <div class="stat-grid">
        <div class="stat-item"><dt>本关电路</dt><dd>${escapeHtml(level.kind === 'binary' ? '位权开关' : `${(level.gates || []).length} 个逻辑门`)}</dd></div>
        <div class="stat-item"><dt>目标</dt><dd>${escapeHtml(level.goal)}</dd></div>
      </div>
      <div class="modal-actions">
        ${
          mode === 'scan'
            ? '<button type="button" class="accent-btn" data-action="primary">准备知识校验</button>'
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
  }

  // --------------------------------- 知识测验 --------------------------------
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
      <h2 class="modal-title">${escapeHtml(level.title)} · 小测验</h2>
      <p class="modal-subtitle">刚才的电路档案里藏着答案。答对就能把这台电路正式接入工坊。</p>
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

    const lock = () => {
      for (const button of buttons) button.disabled = true;
    };
    const finish = (firstTry) => {
      if (solved) return;
      solved = true;
      if (onSolved) onSolved(firstTry);
    };

    optionsEl.addEventListener('click', (event) => {
      const button = event.target.closest('.quiz-option');
      if (!button || button.disabled) return;
      attempts += 1;
      const index = Number(button.dataset.index);
      if (index === quiz.answer) {
        button.classList.add('correct');
        lock();
        feedbackEl.className = 'quiz-feedback show success';
        feedbackEl.innerHTML = `<b>回答正确！</b><br/>${escapeHtml(quiz.explain)}`;
        actionsEl.innerHTML = '<button type="button" class="accent-btn" data-action="finish">接收电路档案，继续</button>';
        this.modalHandlers = { finish: () => finish(attempts === 1) };
        this.audio.correct();
      } else {
        button.classList.add('wrong');
        buttons[quiz.answer].classList.add('correct');
        lock();
        feedbackEl.className = 'quiz-feedback show error';
        feedbackEl.innerHTML = `<b>这次的答案不对。</b>正确答案是「${escapeHtml(quiz.options[quiz.answer])}」。<br/>${escapeHtml(quiz.explain)}`;
        actionsEl.innerHTML = '<button type="button" class="ghost-btn" data-action="finish">我记住了，继续</button>';
        this.modalHandlers = { finish: () => finish(false) };
        this.audio.wrong();
      }
    });
  }

  // --------------------------------- 档案库 ----------------------------------
  showCodex(levelList, sealedIds, onView) {
    const cards = levelList
      .map((level) => {
        const sealed = sealedIds.includes(level.id);
        const gates = (level.gates || []).map((gate) => GATE_TYPES[gate.type].key).join(' + ');
        return `
          <button type="button" class="codex-card ${sealed ? '' : 'locked'}" data-level="${level.id}" ${sealed ? '' : 'disabled'}>
            <div class="gate-chip small ${sealed ? '' : 'locked'}">${sealed ? escapeHtml(level.kind === 'binary' ? '1011' : gates || '0/1') : '?'}</div>
            <span class="codex-name">${sealed ? escapeHtml(level.title) : '？？？'}</span>
            <span class="codex-sub">${sealed ? escapeHtml(level.subtitle) : `第 ${level.order} 关`}</span>
          </button>`;
      })
      .join('');
    const html = `
      <p class="modal-kicker">DATABASE · 电路档案库</p>
      <h2 class="modal-title">电路档案库</h2>
      <p class="modal-subtitle">每修复一条电路，它的知识档案就会收录在这里。点击已修复的档案可以随时复习。</p>
      <div class="codex-grid">${cards}</div>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-action="close">关闭档案库</button>
      </div>
    `;
    this.mountModal(html, { close: () => this.closeModal() });
    const modal = this.el.modalLayer.querySelector('.modal');
    modal.addEventListener('click', (event) => {
      const card = event.target.closest('.codex-card');
      if (!card || card.disabled) return;
      this.audio.click();
      const level = levelList.find((item) => item.id === card.dataset.level);
      if (level && onView) onView(level);
    });
  }

  // --------------------------------- 帮助 ------------------------------------
  showHelp() {
    const rows = [
      ['鼠标左键拖拽', '旋转视角'],
      ['鼠标滚轮', '拉近 / 拉远'],
      ['点击输出端口 → 点击输入端口', '连出一根数据线'],
      ['点击已有数据线', '删除这根线'],
      ['点击输入开关', '切换 0 / 1'],
      ['<kbd>空格</kbd> / 通电测试', '让电路运行并检查真值表'],
      ['<kbd>R</kbd>', '重置本关连线'],
      ['<kbd>Tab</kbd>', '打开电路档案库'],
      ['<kbd>H</kbd>', '打开本帮助'],
      ['<kbd>Esc</kbd>', '关闭当前面板'],
    ]
      .map(([keys, text]) => `<div class="help-row"><span>${text}</span><span class="keys">${keys}</span></div>`)
      .join('');
    const html = `
      <p class="modal-kicker">GUIDE · 操作说明</p>
      <h2 class="modal-title">如何修复电路</h2>
      <p class="modal-subtitle">
        阅读左上角的电路任务和真值表，点击端口把输入、逻辑门和输出灯连起来，再按「通电测试」检查每一组输入的结果。
      </p>
      <div class="help-grid">${rows}</div>
      <p class="help-note">
        电路规则：一根输入端口只能接一条数据线，一个输出端口可以分叉连接多处；未接线的输入按 0 处理。逻辑门会按照真值表计算输出，灯泡收到 1 就会亮起。
      </p>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-action="close">知道了</button>
      </div>
    `;
    this.mountModal(html, { close: () => this.closeModal() });
  }

  // --------------------------------- 结算 ------------------------------------
  showVictory({ rank, rankLabel, score, timeMs, mistakes, totalSteps }) {
    const summary = SUMMARY_LINES.map((line) => `<div class="summary-item">${escapeHtml(line)}</div>`).join('');
    const html = `
      <div class="victory-header">
        <p class="victory-kicker">MISSION COMPLETE</p>
        <h2 class="victory-title">工坊全部电路修复完成</h2>
        <p class="victory-desc">八条核心电路已经恢复工作，从 0 和 1 到逻辑门、加法器与通用门，<br/>你已经走进了计算机芯片的内部世界。</p>
      </div>
      <div class="rank-badge">
        <div class="rank-letter">${escapeHtml(rank)}</div>
        <div class="rank-info">
          <b>${escapeHtml(rankLabel)}</b>
          <span>星能 ${Math.round(score)} / 800 · 电路 ${totalSteps} 条</span>
        </div>
      </div>
      <div class="result-grid">
        <div class="result-item"><div class="result-value">${formatTime(timeMs)}</div><div class="result-label">探索用时</div></div>
        <div class="result-item"><div class="result-value">${Math.round(score)}</div><div class="result-label">星能</div></div>
        <div class="result-item"><div class="result-value">${mistakes}</div><div class="result-label">测试失误</div></div>
        <div class="result-item"><div class="result-value">${totalSteps}</div><div class="result-label">修复电路</div></div>
      </div>
      <h3 class="summary-title">你学到的知识点</h3>
      <div class="summary-list">${summary}</div>
      <div class="modal-actions">
        <button type="button" class="ghost-btn" data-action="restart">再挑战一次</button>
        <button type="button" class="accent-btn" data-action="finish">回到工坊</button>
      </div>
    `;
    this.mountModal(html, {
      restart: () => window.location.reload(),
      finish: () => {
        this.closeModal();
        this.toast('感谢你修复工坊！可以继续自由参观，或刷新页面重新挑战。', 'success', 5000);
      },
    });
  }
}
