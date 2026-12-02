/* Bounded interaction runtime for the AI literacy studio.
 *
 * The page receives data only (activity definition, bounded rounds, slider
 * tables). All calculations are deterministic lookups or simple comparisons;
 * no network, no eval and no generated HTML from student input.
 */
(async function () {
  'use strict';
  const C = window.ACTIVITY;
  const host = window.K12;
  const $ = (id) => document.getElementById(id);
  const e = (value) =>
    String(value).replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[char]));
  const num = (value, low, high, fallback) =>
    Number.isFinite(value) ? Math.max(low, Math.min(high, value)) : fallback;
  const button = (text, action, selected = null, cls = '') =>
    `<button type="button" class="${cls}" data-action="${action}"${
      typeof selected === 'boolean' ? ` aria-pressed="${selected}"` : ''
    }>${text}</button>`;

  const isLab = C.purpose === 'EXPERIMENT';
  const rounds = isLab ? [C.lab] : C.rounds;
  const sceneCount = 4;
  const lastScene = sceneCount - 1;

  function freshInput(index) {
    const round = rounds[Math.min(index, rounds.length - 1)];
    if (isLab) return null;
    if (round.mode === 'multi' || round.mode === 'order') return [];
    if (round.mode === 'match') return {};
    if (round.mode === 'grid') {
      return Array.from(
        { length: round.rows * round.cols },
        (_, index) => round.initial?.[index] || round.palette[0].id,
      );
    }
    if (round.mode === 'number') return '';
    return null;
  }

  function freshState() {
    return {
      state_version: 1,
      content_key: C.key,
      scene: 0,
      solved: Array.from({ length: isLab ? 0 : rounds.length }, () => false),
      inputs: Array.from({ length: isLab ? 0 : rounds.length }, (_, index) => freshInput(index)),
      brush: C.rounds?.[0]?.palette?.[0]?.id ?? C.lab?.palette?.[0]?.id ?? null,
      value: isLab ? C.lab.param.default : null,
      history: [],
    };
  }

  function cleanInput(index, raw) {
    const round = rounds[Math.min(index, rounds.length - 1)];
    if (!round) return null;
    if (round.mode === 'multi' || round.mode === 'order') {
      const allowed = new Set((round.options || round.items).map((item) => item.id));
      return Array.isArray(raw)
        ? raw.filter((id) => allowed.has(id)).slice(0, (round.options || round.items).length)
        : [];
    }
    if (round.mode === 'match') {
      const itemIds = new Set(round.items.map((item) => item.id));
      const labelIds = new Set(round.labels.map((item) => item.id));
      const output = {};
      if (raw && typeof raw === 'object') {
        for (const [item, label] of Object.entries(raw)) {
          if (itemIds.has(item) && labelIds.has(label)) output[item] = label;
        }
      }
      return output;
    }
    if (round.mode === 'grid') {
      const palette = new Set(round.palette.map((item) => item.id));
      const expected = Array.from(
        { length: round.rows * round.cols },
        (_, index) => round.initial?.[index] || round.palette[0].id,
      );
      if (!Array.isArray(raw)) return expected;
      return expected.map((fallback, index) =>
        palette.has(raw[index]) ? raw[index] : fallback,
      );
    }
    if (round.mode === 'number') {
      return typeof raw === 'number' || typeof raw === 'string' ? String(raw) : '';
    }
    return typeof raw === 'string' ? raw : null;
  }

  function cleanState(raw) {
    const fresh = freshState();
    if (!raw || raw.content_key !== C.key || raw.state_version !== 1) return fresh;
    fresh.scene = Math.round(num(raw.scene, 0, lastScene, 0));
    fresh.solved = fresh.solved.map((_, index) => raw.solved?.[index] === true);
    fresh.inputs = fresh.inputs.map((_, index) => cleanInput(index, raw.inputs?.[index]));
    fresh.brush = typeof raw.brush === 'string' ? raw.brush : fresh.brush;
    fresh.value = isLab
      ? Number(
          (
            Math.round(
              num(raw.value, C.lab.param.min, C.lab.param.max, C.lab.param.default) /
                C.lab.param.step,
            ) * C.lab.param.step
          ).toFixed(2),
        )
      : null;
    fresh.history = Array.isArray(raw.history)
      ? raw.history
          .slice(-12)
          .filter((item) => item && typeof item === 'object')
          .map((item) => ({
            value: num(item.value, C.lab?.param.min ?? 0, C.lab?.param.max ?? 0, 0),
            output: typeof item.output === 'string' ? item.output : '',
          }))
      : [];
    return fresh;
  }

  let context = { preview: false };
  let state = freshState();
  let submitted = false;
  let finishing = false;
  let navigationBusy = false;
  let feedback = '';
  let desired = 0;
  let saved = 0;
  let saveLoop = null;

  function fail(reason) {
    $('error').textContent = reason instanceof Error ? reason.message : String(reason);
  }

  try {
    if (host) context = await host.ready();
  } catch (reason) {
    fail(reason);
    return;
  }
  state = cleanState(context.gameState);
  const contextScene = C.scenes.findIndex((scene) => scene.id === context.currentScene);
  if (contextScene >= 0) state.scene = Math.min(contextScene, lastScene);

  const snapshot = () => JSON.parse(JSON.stringify(state));
  const currentRound = () => rounds[Math.min(state.scene, rounds.length - 1)];
  const currentInput = () => {
    if (isLab) return state.value;
    return state.inputs[Math.min(state.scene, rounds.length - 1)];
  };

  async function persist() {
    if (submitted) {
      $('save-status').textContent = '本次已完成；后续查看不改变记录';
      return;
    }
    desired += 1;
    $('error').textContent = '';
    $('retry').hidden = true;
    if (!host) {
      saved = desired;
      $('save-status').textContent = '独立模式：进度只保留在当前页面';
      return;
    }
    if (saveLoop) return saveLoop;
    saveLoop = (async () => {
      while (saved < desired) {
        const version = desired;
        const receipt = await host.checkpoint.save(snapshot());
        saved = version;
        $('save-status').textContent =
          receipt.persisted === false ? '管理预览：没有写入学生记录' : '操作已保存';
      }
    })();
    try {
      await saveLoop;
    } catch (reason) {
      $('save-status').textContent = '操作仍在当前页面，尚未保存';
      $('retry').hidden = false;
      fail(reason);
      throw reason;
    } finally {
      saveLoop = null;
    }
  }

  function changed() {
    void persist().catch(() => {});
  }

  async function go(index) {
    if (!Number.isInteger(index) || index < 0 || index >= C.scenes.length) {
      throw new Error('活动环节不存在');
    }
    if (navigationBusy || finishing) return;
    navigationBusy = true;
    try {
      if (host) await host.scene.enter(C.scenes[index].id);
      state.scene = index;
      feedback = '';
      render();
      await persist();
    } catch (reason) {
      fail(reason);
    } finally {
      navigationBusy = false;
    }
  }

  function optionList(round) {
    return round.options || round.items || [];
  }

  function renderVisual(visual) {
    if (!visual || visual.kind === 'none') return '';
    if (visual.kind === 'tokens') {
      return `<div class="tokens">${visual.tokens
        .map(
          (token, index) =>
            `<span class="badge ${visual.highlight?.includes(index) ? 'token-hot' : ''}">${e(token)}</span>`,
        )
        .join('')}</div>${visual.note ? `<p class="hint">${e(visual.note)}</p>` : ''}`;
    }
    if (visual.kind === 'grid') {
      return `<div class="pixel-grid" style="--cols:${visual.cols}">${visual.cells
        .map(
          (cell) =>
            `<span class="pixel-cell" style="background:${cell.color || '#dbe7f2'}" title="${e(
              cell.label || '',
            )}">${cell.label ? e(cell.label) : ''}</span>`,
        )
        .join('')}</div>${visual.note ? `<p class="hint">${e(visual.note)}</p>` : ''}`;
    }
    if (visual.kind === 'bars') {
      const max = Math.max(1, ...visual.items.map((item) => Number(item.value) || 0));
      return `<div class="bar-chart" role="img" aria-label="${e(visual.note || '数值对比图')}">${visual.items
        .map(
          (item) =>
            `<div class="bar-row"><span>${e(item.label)}</span><div class="bar-track"><i style="width:${
              (100 * (Number(item.value) || 0)) / max
            }%;background:${item.color || 'var(--accent)'}"></i></div><strong>${e(item.value)}</strong></div>`,
        )
        .join('')}</div>${visual.note ? `<p class="hint">${e(visual.note)}</p>` : ''}`;
    }
    if (visual.kind === 'flow') {
      return `<ol class="flow-list">${visual.steps
        .map(
          (step, index) =>
            `<li${visual.highlight === index ? ' class="flow-hot"' : ''}><strong>${e(
              step.label,
            )}</strong>${step.detail ? `<span>${e(step.detail)}</span>` : ''}</li>`,
        )
        .join('')}</ol>`;
    }
    if (visual.kind === 'compare') {
      return `<div class="two-col"><div class="compare-card"><h4>${e(
        visual.left.title,
      )}</h4><ul>${visual.left.items.map((item) => `<li>${e(item)}</li>`).join('')}</ul></div><div class="compare-card"><h4>${e(
        visual.right.title,
      )}</h4><ul>${visual.right.items.map((item) => `<li>${e(item)}</li>`).join('')}</ul></div></div>`;
    }
    if (visual.kind === 'plot') {
      const points = visual.points || [];
      const xs = points.map((point) => point[0]);
      const ys = points.map((point) => point[1]);
      const minX = Math.min(...xs, 0);
      const maxX = Math.max(...xs, 1);
      const minY = Math.min(...ys, 0);
      const maxY = Math.max(...ys, 1);
      const x = (value) => 34 + ((value - minX) / Math.max(1, maxX - minX)) * 280;
      const y = (value) => 240 - ((value - minY) / Math.max(1, maxY - minY)) * 200;
      return `<svg class="plot" viewBox="0 0 340 270" role="img" aria-label="${e(
        visual.note || '数据点分布图',
      )}"><path d="M34 20V240H320" fill="none" stroke="#637687"/>${
        visual.line
          ? `<path d="${visual.line
              .map((point, index) => `${index ? 'L' : 'M'}${x(point[0])} ${y(point[1])}`)
              .join(' ')}" fill="none" stroke="var(--accent)" stroke-width="2"/>`
          : ''
      }${points
        .map(
          (point) =>
            `<circle cx="${x(point[0])}" cy="${y(point[1])}" r="5" fill="${
              point[2] || 'var(--accent)'
            }"/>`,
        )
        .join('')}</svg>${visual.note ? `<p class="hint">${e(visual.note)}</p>` : ''}`;
    }
    if (visual.kind === 'network') {
      return `<div class="network-view">${visual.layers
        .map(
          (layer, layerIndex) =>
            `<div class="network-layer">${layer
              .map(
                (node) =>
                  `<span class="network-node${node.hot ? ' flow-hot' : ''}">${e(node.label)}</span>`,
              )
              .join('')}</div>${layerIndex < visual.layers.length - 1 ? '<span class="network-arrow">→</span>' : ''}`,
        )
        .join('')}</div>${visual.note ? `<p class="hint">${e(visual.note)}</p>` : ''}`;
    }
    return '';
  }

  function roundReady() {
    const round = currentRound();
    const value = currentInput();
    if (round.mode === 'multi' || round.mode === 'order') return value.length > 0;
    if (round.mode === 'match') return Object.keys(value).length === round.items.length;
    if (round.mode === 'number') return String(value).trim() !== '';
    if (round.mode === 'grid') return true;
    return value !== null && value !== undefined && value !== '';
  }

  function isCorrect() {
    const round = currentRound();
    const value = currentInput();
    if (round.mode === 'choice') return value === round.answer;
    if (round.mode === 'multi') {
      const expected = [...round.answer].sort().join(',');
      return [...value].sort().join(',') === expected;
    }
    if (round.mode === 'order') return value.join(',') === round.answer.join(',');
    if (round.mode === 'match') {
      return round.items.every((item) => value[item.id] === round.answer[item.id]);
    }
    if (round.mode === 'grid') {
      return round.target.flat().every((cell, index) => value[index] === cell);
    }
    if (round.mode === 'number') return String(value).trim() === String(round.answer);
    return false;
  }

  function renderBoard() {
    if (state.scene === lastScene) return renderSummary();
    const round = currentRound();
    const value = currentInput();
    const visual = round.visual ? renderVisual(round.visual) : '';
    let html = visual;

    if (isLab) {
      const param = C.lab.param;
      const row = currentRow();
      html += `<p class="board-intro">${e(C.lab.prompt)}</p>
        <label for="lab-slider" class="lab-slider">${e(param.label)}：<output id="lab-value">${e(
          state.value,
        )}</output><input id="lab-slider" data-field="lab" type="range" min="${param.min}" max="${
          param.max
        }" step="${param.step}" value="${state.value}" /></label>
        <div class="lab-output" id="lab-output">${row ? renderRow(row) : ''}</div>
        <div class="controls">${button('记录这次观察', 'record', null, 'primary')}${
          state.history.length >= 2 ? button('比较记录放在下方', 'noop') : ''
        }</div>
        <h3>这个实验的对照表</h3>${renderTable()}
        <h3>我的比较记录</h3>${renderHistory()}
        <p class="feedback" role="status">${e(feedback)}</p>`;
      return html;
    }

    html += `<p class="board-intro">${e(round.prompt)}</p>`;
    if (round.mode === 'choice') {
      html += `<div class="choices">${round.options
        .map((option) =>
          button(
            `${e(option.label)}${option.detail ? `<small>${e(option.detail)}</small>` : ''}`,
            `choice:${option.id}`,
            value === option.id,
          ),
        )
        .join('')}</div>`;
    } else if (round.mode === 'multi') {
      html += `<p class="hint">可以选多个；选好后点击“检查这关”。</p><div class="choices">${round.options
        .map((option) =>
          button(e(option.label), `multi:${option.id}`, value.includes(option.id)),
        )
        .join('')}</div>`;
    } else if (round.mode === 'order') {
      html += `<p class="hint">按正确顺序点击；再点一次可以取消。</p><div class="choices">${round.items
        .map((item) =>
          button(e(item.label), `order:${item.id}`, value.includes(item.id)),
        )
        .join('')}</div><div class="command-strip">${
        value.length
          ? value
              .map((id, index) => {
                const item = round.items.find((entry) => entry.id === id);
                return `<span>${index + 1}. ${e(item ? item.label : id)}</span>`;
              })
              .join('')
          : '还没有排序'
      }</div>`;
    } else if (round.mode === 'match') {
      html += `<div class="match-grid">${round.items
        .map(
          (item) =>
            `<div class="data-card"><strong>${e(item.label)}</strong><div class="cluster">${round.labels
              .map((label) =>
                button(
                  e(label.label),
                  `match:${item.id}:${label.id}`,
                  value[item.id] === label.id,
                ),
              )
              .join('')}</div></div>`,
        )
        .join('')}</div>`;
    } else if (round.mode === 'grid') {
      html += `<div class="palette">${round.palette
        .map((entry) =>
          button(
            `<span class="swatch" style="background:${entry.color}"></span>${e(entry.label)}`,
            `paint:${entry.id}`,
            state.brush === entry.id,
          ),
        )
        .join('')}</div><p class="hint">先选颜色，再点下面的格子。目标图会用文字说明。</p><div class="pixel-grid" style="--cols:${
          round.cols
        }">${round.target
          .flat()
          .map((_, index) => {
            const colour =
              round.palette.find((entry) => entry.id === value[index]) || round.palette[0];
            return `<button type="button" class="pixel-cell paint-cell" data-action="cell:${index}" style="background:${
              colour.color
            }" aria-label="第 ${index + 1} 格">${e(colour.label)}</button>`;
          })
          .join('')}</div>
        <p class="hint">当前用「${e(
          (round.palette.find((entry) => entry.id === state.brush) || round.palette[0]).label,
        )}」作画；目标：${e(round.targetHint || '按提示完成图案')}。</p>`;
    } else if (round.mode === 'number') {
      html += `<label class="number-input">你的答案：<input id="number-answer" data-field="number" type="number" min="${
        round.min
      }" max="${round.max}" value="${e(value)}" /></label>`;
    }

    html += `<div class="controls">${button('检查这关', 'check', null, 'primary')}${
      state.solved[state.scene] && state.scene < lastScene
        ? button('下一关 →', `scene:${state.scene + 1}`)
        : ''
    }</div><p class="feedback" role="status">${e(feedback)}</p>`;
    return html;
  }

  function currentRow() {
    const rows = C.lab.table || [];
    if (!rows.length) return null;
    return rows.reduce((best, row) =>
      Math.abs(row.value - state.value) < Math.abs(best.value - state.value) ? row : best,
    );
  }

  function renderRow(row) {
    return `<div class="stats"><div class="stat"><strong>${e(row.value)}</strong><span>${e(
      C.lab.param.label,
    )}</span></div><div class="stat"><strong>${e(row.output)}</strong><span>当前结果</span></div></div>${
      row.note ? `<p class="hint">${e(row.note)}</p>` : ''
    }${row.visual ? renderVisual(row.visual) : ''}`;
  }

  function renderTable() {
    return `<div class="table-wrap"><table><caption>由课件预设的教学模型计算；每一行对应一个设置。</caption><thead><tr><th>${e(
      C.lab.param.label,
    )}</th><th>结果</th><th>说明</th></tr></thead><tbody>${(C.lab.table || [])
      .map(
        (row) =>
          `<tr${row === currentRow() ? ' class="row-hot"' : ''}><td>${e(row.value)}</td><td>${e(
            row.output,
          )}</td><td>${e(row.note || '')}</td></tr>`,
      )
      .join('')}</tbody></table></div>`;
  }

  function renderHistory() {
    if (!state.history.length) {
      return '<p class="hint">还没有比较记录。改变设置，点击“记录这次观察”；至少记录两次不同设置。</p>';
    }
    return `<div class="table-wrap"><table><thead><tr><th>观察</th><th>设置</th><th>结果</th></tr></thead><tbody>${state.history
      .map(
        (item, index) =>
          `<tr><td>${index + 1}</td><td>${e(item.value)}</td><td>${e(item.output)}</td></tr>`,
      )
      .join('')}</tbody></table></div>`;
  }

  function renderSummary() {
    const done = state.solved.filter(Boolean).length;
    const eligible = isLab ? state.history.length >= 2 : state.solved.every(Boolean);
    return `<div class="summary"><h3>${isLab ? '实验回顾' : '发现徽章'}</h3><p>${e(
      C.discovery,
    )}</p><ul class="checks">${
      isLab
        ? `<li>${state.history.length ? '✓' : '○'} 已记录 ${state.history.length} 次观察，至少需要 2 次</li>`
        : state.solved
            .map(
              (ok, index) => `<li>${ok ? '✓' : '○'} 第 ${index + 1} 关${ok ? '已完成' : '还可以继续尝试'}</li>`,
            )
            .join('')
    }</ul><div class="controls">${button(
      isLab ? '确认完成实验' : '领取发现徽章',
      'finish',
      null,
      'primary',
    )}${
      !eligible
        ? '<span class="hint">完成前请先满足上面的条件。</span>'
        : ''
    }</div><p class="note">完成需要你明确点击。活动结果只属于本课件，不是平台正式题目成绩，也不代表学习效果已验证。</p></div>`;
  }

  function render() {
    const focus = document.activeElement?.dataset?.action;
    const activeRound = currentRound();
    if (activeRound.mode === 'grid' && !activeRound.palette.some((entry) => entry.id === state.brush)) {
      state.brush = activeRound.palette[0].id;
    }
    $('scene-title').textContent = C.scenes[state.scene].title;
    $('task-copy').textContent =
      state.scene === lastScene
        ? isLab
          ? '回顾自己的比较记录，再明确确认完成。'
          : '回顾三关的发现，再领取徽章。'
        : C.scenes[state.scene].summary;
    $('progress').textContent = isLab
      ? `${state.history.length} 次观察`
      : `${state.solved.filter(Boolean).length} / ${rounds.length} 关`;
    $('scenes').innerHTML = C.scenes
      .map(
        (scene, index) =>
          `<button type="button" data-action="scene:${index}" aria-current="${
            index === state.scene ? 'step' : 'false'
          }">${index + 1}. ${e(scene.title)}</button>`,
      )
      .join('');
    $('board').innerHTML = renderBoard();
    document.querySelectorAll('[data-action]').forEach((element) => {
      element.onclick = () => void action(element.dataset.action).catch(fail);
    });
    const slider = $('lab-slider');
    if (slider) {
      slider.oninput = () => {
        const param = C.lab.param;
        state.value = Number(
          (
            Math.round(
              num(slider.valueAsNumber, param.min, param.max, param.default) / param.step,
            ) * param.step
          ).toFixed(2),
        );
        $('lab-value').textContent = String(state.value);
        $('lab-output').innerHTML = renderRow(currentRow());
      };
      slider.onchange = changed;
    }
    const numberInput = $('number-answer');
    if (numberInput) {
      numberInput.oninput = () => {
        state.inputs[Math.min(state.scene, rounds.length - 1)] = numberInput.value;
      };
      numberInput.onchange = changed;
    }
    if (focus) document.querySelector(`[data-action="${focus}"]`)?.focus();
    $('board').inert = finishing;
    const finish = $('finish');
    if (finish) finish.disabled = finishing || submitted;
  }

  async function finish() {
    if (finishing || submitted) return;
    const eligible = isLab ? state.history.length >= 2 : state.solved.every(Boolean);
    if (!eligible) {
      throw new Error(isLab ? '请先记录至少两次不同设置的观察。' : '请先完成三关，再领取徽章。');
    }
    finishing = true;
    $('board').inert = true;
    try {
      await persist();
      if (host) {
        await host.complete(
          isLab
            ? { observations: state.history.length, content_key: C.key }
            : { score: state.solved.filter(Boolean).length, maxScore: rounds.length, content_key: C.key },
        );
      }
      submitted = true;
      $('save-status').textContent = host
        ? context.preview
          ? '预览已结束：未写学生完成记录'
          : '本次活动已完成'
        : '本次独立体验已完成';
      feedback = '本次探索已确认完成。';
      render();
    } finally {
      finishing = false;
      $('board').inert = false;
      const finishButton = $('finish');
      if (finishButton) finishButton.disabled = submitted;
    }
  }

  function recordObservation() {
    const row = currentRow();
    if (!row) return;
    if (state.history.some((item) => item.value === row.value)) {
      feedback = '这组设置已经记录过。改变一个设置再比较。';
      return;
    }
    state.history = [...state.history, { value: row.value, output: row.output }].slice(-12);
    feedback = '观察已记录。改变一个设置，再比较计算结果。';
  }

  async function action(key) {
    if (finishing) return;
    const [kind, id, extra] = key.split(':');
    const round = currentRound();
    const value = currentInput();
    feedback = '';
    $('error').textContent = '';
    if (kind === 'scene') return go(Number(id));
    if (kind === 'finish') return finish();
    if (kind === 'noop') return;
    if (kind === 'choice') {
      state.inputs[state.scene] = id;
    } else if (kind === 'multi') {
      state.inputs[state.scene] = value.includes(id)
        ? value.filter((entry) => entry !== id)
        : [...value, id];
    } else if (kind === 'order') {
      state.inputs[state.scene] = value.includes(id)
        ? value.filter((entry) => entry !== id)
        : [...value, id];
    } else if (kind === 'match') {
      state.inputs[state.scene] = { ...value, [id]: extra };
    } else if (kind === 'paint') {
      state.brush = id;
    } else if (kind === 'cell') {
      state.inputs[state.scene][Number(id)] = state.brush;
    } else if (kind === 'record') {
      recordObservation();
    } else if (kind === 'check') {
      if (!roundReady()) {
        feedback = '先完成当前操作，再检查。';
      } else if (isCorrect()) {
        state.solved[state.scene] = true;
        feedback = '这一关完成了！';
      } else {
        feedback = round.hint || '还没达到目标，看看提示再试一次。';
      }
    }
    if (!isLab && !['scene', 'finish', 'noop', 'check'].includes(kind)) {
      // Clear stale "wrong" feedback as soon as the student edits the answer.
      feedback = '';
    }
    render();
    changed();
  }

  $('retry').onclick = () => void persist().catch(() => {});
  $('read').onclick = () => {
    if (host) void host.narration.play(C.scenes[state.scene].id + '-read').catch(fail);
    else $('save-status').textContent = '独立模式可阅读任务文字；平台内可朗读预设讲解。';
  };
  $('ask').onclick = () => {
    if (host) void host.askTeacher().catch(fail);
    else $('save-status').textContent = '独立模式没有 AI 连接；平台内可使用问老师入口。';
  };
  $('finish').onclick = () => void finish().catch(fail);
  $('save-status').textContent = host
    ? context.preview
      ? '管理预览：操作不写学生记录'
      : '已恢复该账号的活动进度'
    : '独立模式：进度只保留在当前页面';
  render();

  if (host?.workspace) {
    host.workspace.onSession((value) => {
      const index = C.scenes.findIndex((scene) => scene.id === value.scene_id);
      if (index >= 0 && index !== state.scene) {
        state.scene = index;
        feedback = '';
        render();
      }
    });
    try {
      const receipt = await host.workspace.register(
        ['scene', 'reset', 'complete'],
        async (command) => {
          if (command.command === 'scene') {
            await go(C.scenes.findIndex((scene) => scene.id === command.scene_id));
          } else if (command.command === 'complete') {
            await finish();
          } else if (command.command === 'reset') {
            if (finishing) throw new Error('正在确认完成，请稍候。');
            if (isLab) {
              state.value = C.lab.param.default;
              state.history = [];
            } else {
              state.inputs[Math.min(state.scene, rounds.length - 1)] = freshInput(state.scene);
              if (state.scene < rounds.length) state.solved[state.scene] = false;
            }
            feedback = '当前环节已重置，其他环节保留。';
            render();
            await persist();
          }
        },
      );
      if (receipt.embedded === true) document.body.classList.add('embedded');
    } catch (reason) {
      fail(reason);
    }
  }
})();
