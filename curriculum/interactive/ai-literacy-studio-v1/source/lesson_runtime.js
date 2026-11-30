/* Bounded scene player for AI literacy animated explanations.
 *
 * The page receives a list of scenes with text and a small, declarative
 * visual. It never evaluates code and never loads external assets. Scene
 * narration is owned by the host player; this runtime only reports scenes
 * and participates in the host's autoplay steps.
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

  let context = { preview: false };
  let state = { scene: 0, visited: [] };
  try {
    if (host) context = await host.ready();
  } catch (reason) {
    $('error').textContent = reason instanceof Error ? reason.message : String(reason);
    return;
  }
  if (context.gameState?.content_key === C.key) {
    state.scene = Math.max(0, Math.min(C.scenes.length - 1, Number(context.gameState.scene) || 0));
    state.visited = Array.isArray(context.gameState.visited) ? context.gameState.visited.slice(0, 64) : [];
  }
  const contextScene = C.scenes.findIndex((scene) => scene.id === context.currentScene);
  if (contextScene >= 0) state.scene = contextScene;

  function visualHtml(visual) {
    if (!visual || visual.kind === 'none') return '';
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
    if (visual.kind === 'grid') {
      return `<div class="pixel-grid" style="--cols:${visual.cols}">${visual.cells
        .map(
          (cell) =>
            `<span class="pixel-cell" style="background:${cell.color || '#dbe7f2'}">${e(
              cell.label || '',
            )}</span>`,
        )
        .join('')}</div>${visual.note ? `<p class="hint">${e(visual.note)}</p>` : ''}`;
    }
    if (visual.kind === 'bars') {
      const max = Math.max(1, ...visual.items.map((item) => Number(item.value) || 0));
      return `<div class="bar-chart">${visual.items
        .map(
          (item) =>
            `<div class="bar-row"><span>${e(item.label)}</span><div class="bar-track"><i style="width:${
              (100 * (Number(item.value) || 0)) / max
            }%;background:${item.color || 'var(--accent)'}"></i></div><strong>${e(item.value)}</strong></div>`,
        )
        .join('')}</div>${visual.note ? `<p class="hint">${e(visual.note)}</p>` : ''}`;
    }
    if (visual.kind === 'tokens') {
      return `<div class="tokens">${visual.tokens
        .map(
          (token, index) =>
            `<span class="badge ${visual.highlight?.includes(index) ? 'token-hot' : ''}">${e(token)}</span>`,
        )
        .join('')}</div>${visual.note ? `<p class="hint">${e(visual.note)}</p>` : ''}`;
    }
    if (visual.kind === 'network') {
      return `<div class="network-view">${visual.layers
        .map(
          (layer, index) =>
            `<div class="network-layer">${layer
              .map(
                (node) =>
                  `<span class="network-node${node.hot ? ' flow-hot' : ''}">${e(node.label)}</span>`,
              )
              .join('')}</div>${
              index < visual.layers.length - 1 ? '<span class="network-arrow">→</span>' : ''
            }`,
        )
        .join('')}</div>${visual.note ? `<p class="hint">${e(visual.note)}</p>` : ''}`;
    }
    if (visual.kind === 'retrieval') {
      return `<div class="retrieval-view"><p class="board-intro">问题：${e(
        visual.query,
      )}</p>${visual.chunks
        .map(
          (chunk) =>
            `<div class="data-card${chunk.selected ? ' flow-hot' : ''}"><strong>${e(
              chunk.title || '资料片段',
            )}</strong><p>${e(chunk.text)}</p><small>匹配度 ${e(chunk.score)}</small></div>`,
        )
        .join('')}</div>`;
    }
    if (visual.kind === 'chat') {
      return `<div class="chat-view">${visual.messages
        .map(
          (message) =>
            `<div class="chat-bubble ${message.role === 'user' ? 'chat-user' : message.role === 'tool' ? 'chat-tool' : 'chat-ai'}"><strong>${
              message.role === 'user' ? '学生' : message.role === 'tool' ? '工具' : 'AI'
            }</strong><p>${e(message.text)}</p></div>`,
        )
        .join('')}</div>`;
    }
    if (visual.kind === 'timeline') {
      return `<ol class="flow-list timeline">${visual.steps
        .map(
          (step, index) =>
            `<li${visual.highlight === index ? ' class="flow-hot"' : ''}><strong>${index + 1}. ${e(
              step.title,
            )}</strong><span>${e(step.text)}</span></li>`,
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
    return '';
  }

  function render() {
    const scene = C.scenes[state.scene];
    $('scene-title').textContent = scene.title;
    $('task-copy').textContent = scene.text;
    $('progress').textContent = `${state.scene + 1} / ${C.scenes.length}`;
    $('scenes').innerHTML = C.scenes
      .map(
        (item, index) =>
          `<button type="button" data-action="scene:${index}" aria-current="${
            index === state.scene ? 'step' : 'false'
          }">${index + 1}. ${e(item.title)}</button>`,
      )
      .join('');
    $('board').innerHTML = `<div class="lesson-visual">${
      scene.visual ? visualHtml(scene.visual) : ''
    }</div><div class="controls">${
      state.scene > 0 ? '<button type="button" data-action="prev">← 上一幕</button>' : ''
    }${
      state.scene < C.scenes.length - 1
        ? '<button type="button" data-action="next" class="primary">下一幕 →</button>'
        : '<span class="badge">讲解看完后，可回到顶部点“自动播放”再听一遍</span>'
    }</div>`;
    document.querySelectorAll('[data-action]').forEach((element) => {
      element.onclick = () => void action(element.dataset.action).catch((reason) => {
        $('error').textContent = reason instanceof Error ? reason.message : String(reason);
      });
    });
  }

  async function go(index) {
    if (!Number.isInteger(index) || index < 0 || index >= C.scenes.length) return;
    if (host) await host.scene.enter(C.scenes[index].id);
    state.scene = index;
    if (!state.visited.includes(index)) state.visited = [...state.visited, index].slice(-32);
    render();
    if (host) {
      void host.checkpoint
        .save({ state_version: 1, content_key: C.key, scene: state.scene, visited: state.visited })
        .catch(() => {});
    }
  }

  async function action(key) {
    const [kind, id] = key.split(':');
    if (kind === 'scene') return go(Number(id));
    if (kind === 'next') return go(state.scene + 1);
    if (kind === 'prev') return go(state.scene - 1);
  }

  $('read').onclick = () => {
    if (host) void host.narration.play(C.scenes[state.scene].id + '-read').catch((reason) => {
      $('error').textContent = reason instanceof Error ? reason.message : String(reason);
    });
    else $('save-status').textContent = '独立模式可阅读字幕；平台内由宿主朗读。';
  };
  $('ask').onclick = () => {
    if (host) void host.askTeacher().catch(() => {});
    else $('save-status').textContent = '独立模式没有 AI 连接；平台内可使用问老师入口。';
  };
  const finishButton = $('finish');
  if (finishButton) finishButton.hidden = true;
  $('save-status').textContent = host
    ? context.preview
      ? '管理预览：不写学生记录'
      : '讲解页面 · 可用顶部“自动播放”连续观看'
    : '独立模式：可手动切换每一幕';
  render();

  if (host?.workspace) {
    host.workspace.onSession((value) => {
      const index = C.scenes.findIndex((scene) => scene.id === value.scene_id);
      if (index >= 0 && index !== state.scene) {
        state.scene = index;
        render();
      }
    });
    try {
      const receipt = await host.workspace.register(
        ['scene', 'pause', 'reset', 'complete', 'demonstrate'],
        async (command) => {
          if (command.command === 'scene') {
            const index = C.scenes.findIndex((scene) => scene.id === command.scene_id);
            if (index >= 0) {
              state.scene = index;
              render();
            }
          } else if (command.command === 'demonstrate') {
            if (typeof command.prompt_id === 'string') {
              const sceneId = command.prompt_id.replace(/-read$/, '');
              const index = C.scenes.findIndex((scene) => scene.id === sceneId);
              if (index >= 0) state.scene = index;
            }
            render();
          } else if (command.command === 'reset') {
            state.scene = 0;
            state.visited = [];
            render();
          }
        },
        {
          playback_steps: C.scenes.map((scene) => ({
            scene_id: scene.id,
            prompt_id: scene.id + '-read',
          })),
        },
      );
      if (receipt.embedded === true) document.body.classList.add('embedded');
    } catch (reason) {
      $('error').textContent = reason instanceof Error ? reason.message : String(reason);
    }
  }
})();
