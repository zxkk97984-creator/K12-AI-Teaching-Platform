"""Shared shell, K12 SDK bridge wrapper, Web Audio sound effects, and flat CSS for lower-stage games.

Design constraints enforced here:
- Flat CSS only (no CSS nesting) so backend tinycss2 stylesheet validation passes with zero errors.
- No <form>, <iframe>, <object>, <embed>, <script src>, or external network calls (CSP connect-src 'none').
- Minimum 46x46px touch targets, clear :focus-visible rings, aria-live announcements, and reduced-motion support.
"""

from __future__ import annotations

import html
import json

ROBOT_BADGE_SVG = (
    '<svg class="badge-medal" viewBox="0 0 150 160" role="img" aria-label="AI 探索小达人奖章">'
    '<path d="m40 84-13 61 32-13 16 21 7-64m15-5 25 61-31-12-14 20-16-67" fill="#6aa688"/>'
    '<circle cx="75" cy="64" r="54" fill="#f7cf63" stroke="#b58322" stroke-width="4"/>'
    '<circle cx="75" cy="64" r="43" fill="#fff2c2" stroke="#d4aa48" stroke-width="2"/>'
    '<path d="m75 30 9 20 22 3-16 15 4 22-19-10-19 10 4-22-16-15 22-3Z" fill="#c98d1f"/>'
    '<text x="75" y="116" text-anchor="middle" fill="#2c4f3e" font-size="15" font-weight="bold">AI</text>'
    "</svg>"
)


SHARED_CSS = """
:root {
  color-scheme: light;
  --ink: #22303c;
  --muted: #526372;
  --line: #d6e1ea;
  --paper: #f7fafc;
  --surface: #ffffff;
  --soft: #eef5fb;
  --accent: #2167b3;
  --accent-dark: #184e8a;
  --warm: #fff5db;
  --good: #1f7a4c;
  --good-bg: #e7f6ee;
  --good-line: #9cd4b5;
  --bad: #a8372e;
  --bad-bg: #fff0ee;
  --bad-line: #f0b5af;
  --radius: 18px;
}
* { box-sizing: border-box; min-width: 0; }
body {
  margin: 0;
  color: var(--ink);
  background: var(--paper);
  font-family: "PingFang SC", "Microsoft YaHei", "Hiragino Sans GB", system-ui, sans-serif;
  font-size: 16px;
  line-height: 1.6;
  overflow-wrap: break-word;
}
button, input, select { font: inherit; color: inherit; }
button {
  min-block-size: 46px;
  min-inline-size: 46px;
  padding: 10px 16px;
  border: 2px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  cursor: pointer;
  touch-action: manipulation;
  transition: background-color 0.16s ease, border-color 0.16s ease, transform 0.16s ease;
}
button:hover:not(:disabled) {
  background: var(--soft);
  border-color: var(--accent);
  transform: translateY(-1px);
}
button:active:not(:disabled) {
  transform: translateY(0);
}
button[aria-pressed="true"],
button[aria-current="step"] {
  background: var(--soft);
  border-color: var(--accent);
  font-weight: 700;
}
button:disabled {
  opacity: 0.55;
  cursor: not-allowed;
  transform: none;
}
:where(button, input, select, [tabindex="0"]):focus-visible {
  outline: 3px solid #d96b27;
  outline-offset: 2px;
}
.primary {
  background: var(--accent);
  color: #ffffff;
  border-color: var(--accent);
  font-weight: 700;
}
.primary:hover:not(:disabled) {
  background: var(--accent-dark);
  border-color: var(--accent-dark);
  color: #ffffff;
}
.ghost-btn {
  background: transparent;
  border-style: dashed;
}
h1, h2, h3, h4, p { margin: 0; }
h1 { font-size: clamp(22px, 3vw, 30px); line-height: 1.35; text-wrap: balance; }
h2 { font-size: clamp(18px, 2.2vw, 23px); line-height: 1.4; text-wrap: balance; }
h3 { font-size: 17px; line-height: 1.4; }
p { text-wrap: pretty; }
.game-shell {
  max-width: 1080px;
  margin: 0 auto;
  padding: clamp(14px, 2.6vw, 26px);
}
.page-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 22px;
  background: var(--surface);
  border: 2px solid var(--line);
  border-radius: var(--radius);
  margin-bottom: 16px;
}
.header-info { flex: 1 1 280px; }
.eyebrow {
  display: inline-block;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: var(--accent);
  background: var(--soft);
  padding: 3px 10px;
  border-radius: 999px;
  margin-bottom: 6px;
}
.subtitle { font-size: 14px; color: var(--muted); margin-top: 6px; }
.header-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.scene-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 16px;
}
.scene-tabs button {
  flex: 1 1 150px;
  font-size: 14px;
  text-align: center;
}
.mission-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 16px 20px;
  background: var(--surface);
  border: 2px solid var(--line);
  border-radius: var(--radius);
  margin-bottom: 16px;
}
.mission-copy { flex: 1 1 260px; }
.mission-copy p { font-size: 14px; color: var(--muted); margin-top: 4px; }
.mission-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
}
.pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 12px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 700;
  background: var(--soft);
  color: var(--accent);
  white-space: nowrap;
}
.progress-dots { display: flex; gap: 6px; }
.progress-dots i {
  display: block;
  width: 26px;
  height: 8px;
  border-radius: 999px;
  background: var(--line);
}
.progress-dots i.done { background: var(--good); }
.progress-dots i.current { background: var(--accent); }
.arena {
  background: var(--surface);
  border: 2px solid var(--line);
  border-radius: var(--radius);
  padding: clamp(16px, 2.5vw, 24px);
}
.play-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
  gap: 18px;
  align-items: start;
}
.panel {
  background: var(--paper);
  border: 2px solid var(--line);
  border-radius: 16px;
  padding: 16px;
}
.mascot-row {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}
.mascot-svg {
  width: 78px;
  height: 78px;
  flex: 0 0 auto;
  animation: mascot-bob 3.4s ease-in-out infinite;
}
.speech-bubble {
  flex: 1;
  background: #ffffff;
  border: 2px solid var(--line);
  border-radius: 14px;
  padding: 11px 14px;
  font-size: 14px;
  line-height: 1.55;
}
.feedback-banner {
  margin-top: 16px;
  padding: 13px 16px;
  border-radius: 14px;
  border: 2px solid var(--line);
  background: var(--warm);
  font-size: 14px;
  font-weight: 600;
}
.feedback-banner.good {
  background: var(--good-bg);
  border-color: var(--good-line);
  color: var(--good);
}
.feedback-banner.bad {
  background: var(--bad-bg);
  border-color: var(--bad-line);
  color: var(--bad);
}
.feedback-banner:empty { display: none; }
.action-bar {
  margin-top: 16px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.cluster {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.celebration-card {
  text-align: center;
  padding: 28px 20px;
  background: var(--surface);
  border: 2px solid var(--line);
  border-radius: var(--radius);
}
.badge-medal {
  width: 126px;
  height: 134px;
  margin: 0 auto 10px;
  display: block;
}
.takeaway-list {
  max-width: 620px;
  margin: 18px auto;
  display: grid;
  gap: 10px;
  text-align: left;
}
.takeaway-item {
  padding: 12px 16px;
  border-radius: 12px;
  background: var(--soft);
  border: 1px solid var(--line);
}
.takeaway-item strong { display: block; font-size: 15px; margin-bottom: 2px; }
.takeaway-item span { font-size: 14px; color: var(--muted); }
.celebration-checks {
  max-width: 620px;
  margin: 14px auto 0;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}
.check-chip {
  padding: 6px 12px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 600;
  border: 1px solid var(--line);
  background: var(--paper);
  color: var(--muted);
}
.check-chip.done {
  background: var(--good-bg);
  border-color: var(--good-line);
  color: var(--good);
}
.footer-bar {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 13px;
  color: var(--muted);
}
.error-text {
  color: var(--bad);
  background: var(--bad-bg);
  padding: 8px 12px;
  border-radius: 10px;
  font-size: 13px;
  margin-top: 10px;
}
.error-text:empty { display: none; }
.source-note {
  margin-top: 14px;
  font-size: 12px;
  color: var(--muted);
  line-height: 1.7;
}
.embedded .page-header,
.embedded .scene-tabs {
  display: none;
}
.embedded .game-shell {
  padding: 12px 14px;
  max-width: none;
}
.embedded-tools {
  display: none;
  justify-content: flex-end;
  gap: 8px;
  margin-bottom: 10px;
}
.embedded .embedded-tools {
  display: flex;
}
[hidden] { display: none !important; }
@keyframes mascot-bob {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-4px); }
}
@media (max-width: 780px) {
  .play-grid { grid-template-columns: minmax(0, 1fr); }
  .mission-meta { align-items: flex-start; }
}
@media (max-width: 440px) {
  .game-shell { padding: 10px; }
  .page-header, .mission-bar, .arena { padding: 14px; }
  .mascot-svg { width: 62px; height: 62px; }
  .scene-tabs button { flex: 1 1 42%; font-size: 13px; }
}
@media (prefers-reduced-motion: reduce) {
  .mascot-svg { animation: none; }
  button { transition: background-color 0.01ms, border-color 0.01ms; }
  button:hover:not(:disabled) { transform: none; }
}
"""


AUDIO_JS = """
const Sfx = (() => {
  let ctx = null;
  let muted = false;
  function ensure() {
    if (muted) return null;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!ctx) ctx = new AC();
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
      return ctx;
    } catch { return null; }
  }
  function tone(freq, dur, type = 'sine', delay = 0, vol = 0.08) {
    const c = ensure();
    if (!c) return;
    try {
      const t = c.currentTime + delay;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(vol, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    } catch {}
  }
  return {
    isMuted: () => muted,
    setMuted: (v) => { muted = Boolean(v); },
    pop: () => tone(520, 0.07, 'triangle', 0, 0.06),
    good: () => { tone(523.25, 0.1, 'triangle', 0, 0.08); tone(659.25, 0.12, 'triangle', 0.09, 0.08); tone(783.99, 0.18, 'sine', 0.18, 0.08); },
    bad: () => { tone(240, 0.12, 'sawtooth', 0, 0.04); tone(190, 0.16, 'sawtooth', 0.11, 0.04); },
    fanfare: () => {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.22, 'triangle', i * 0.1, 0.09));
    },
    tone
  };
})();
"""


HOST_JS = """
const K12Host = (() => {
  const host = window.K12;
  let context = { preview: false };
  let desired = 0;
  let saved = 0;
  let saveLoop = null;
  let submitted = false;
  let finishing = false;

  function setStatus(text) {
    const el = document.getElementById('save-status');
    if (el) el.textContent = text;
  }
  function setError(msg) {
    const el = document.getElementById('error');
    if (el) el.textContent = msg ? String(msg) : '';
  }

  return {
    isConnected: () => Boolean(host),
    isSubmitted: () => submitted,
    isFinishing: () => finishing,
    isPreview: () => Boolean(context.preview),
    async init(onRestore, onCommand, onSessionScene) {
      if (host) {
        try {
          context = await host.ready();
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
          return context;
        }
      }
      onRestore(context);
      setStatus(
        host
          ? (context.preview ? '管理预览：操作不写入学生记录' : '已连接平台，进度会自动保存')
          : '独立模式：进度保存在当前页面'
      );
      if (host && host.workspace) {
        host.workspace.onSession((val) => {
          if (onSessionScene && val && val.scene_id) onSessionScene(val.scene_id);
        });
        try {
          const receipt = await host.workspace.register(['scene', 'reset', 'complete'], onCommand);
          if (receipt && receipt.embedded === true) {
            document.body.classList.add('embedded');
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
        }
      }
      return context;
    },
    async enterScene(sceneId) {
      if (host) await host.scene.enter(sceneId);
    },
    report(sceneId, state, hint) {
      if (host && host.workspace) {
        void host.workspace.report({
          scene_id: sceneId,
          game_state: JSON.parse(JSON.stringify(state)),
          hint: String(hint || '').slice(0, 200),
        }).catch(() => {});
      }
    },
    async persist(state) {
      const retryBtn = document.getElementById('retry-save');
      if (submitted) {
        setStatus('本次探索已完成；后续查看不改变记录');
        return;
      }
      desired += 1;
      setError('');
      if (retryBtn) retryBtn.hidden = true;
      if (!host) {
        saved = desired;
        setStatus('独立模式：进度保存在当前页面');
        return;
      }
      if (saveLoop) return saveLoop;
      setStatus('正在保存游戏进度…');
      saveLoop = (async () => {
        while (saved < desired) {
          const ver = desired;
          const receipt = await host.checkpoint.save(JSON.parse(JSON.stringify(state)));
          saved = ver;
          setStatus(receipt && receipt.persisted === false ? '管理预览：未写入学生记录' : '游戏进度已保存');
        }
      })();
      try {
        await saveLoop;
      } catch (err) {
        setStatus('操作仍在当前页面，尚未保存');
        if (retryBtn) retryBtn.hidden = false;
        setError(err instanceof Error ? err.message : '暂时没有保存成功，请重试');
        throw err;
      } finally {
        saveLoop = null;
      }
    },
    async complete(state, result) {
      if (finishing || submitted) return false;
      finishing = true;
      try {
        await this.persist(state);
        if (host) await host.complete(result);
        submitted = true;
        setStatus(
          host
            ? (context.preview ? '预览已结束：未写入学生记录' : '徽章已领取，本次探索已完成')
            : '独立模式已完成本次挑战'
        );
        return true;
      } finally {
        finishing = false;
      }
    },
    playNarration(promptId) {
      if (host) void host.narration.play(promptId).catch((err) => setError(err instanceof Error ? err.message : String(err)));
      else setStatus('独立模式可阅读任务提示；平台内可朗读预设讲解');
    },
    askTeacher() {
      if (host) void host.askTeacher().catch((err) => setError(err instanceof Error ? err.message : String(err)));
      else setStatus('独立模式未连接老师；在学习平台内可随时提问');
    },
    resetSubmitted() {
      submitted = false;
    },
  };
})();
"""


SHELL_JS = """
function createGameRunner(cfg) {
  let state = cfg.freshState();
  let feedback = { text: '', kind: '' };
  let navBusy = false;

  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  function setFeedback(text, kind = '') {
    feedback = { text, kind };
    const el = $('feedback');
    if (el) {
      el.textContent = text;
      el.className = 'feedback-banner' + (kind ? ' ' + kind : '');
    }
  }

  function syncMuteButtons() {
    const m = Sfx.isMuted();
    ['mute-btn', 'mute-btn-embed'].forEach((id) => {
      const btn = $(id);
      if (!btn) return;
      btn.setAttribute('aria-pressed', String(m));
      btn.textContent = m ? '🔇 音效：关' : '🔊 音效：开';
    });
  }

  function renderChrome() {
    const complete = state.scene === 3;
    const doneCount = state.solved.filter(Boolean).length;
    $('play-area').hidden = complete;
    $('celebration').hidden = !complete;
    $('scenes').innerHTML = cfg.scenes.map((sc, idx) => {
      const done = idx < 3 && state.solved[idx];
      const prefix = idx < 3 ? (done ? '✓ ' : (idx + 1) + '. ') : '★ ';
      return '<button type="button" data-scene-idx="' + idx + '"'
        + (idx === state.scene ? ' aria-current="step"' : '')
        + '>' + prefix + esc(sc.title) + '</button>';
    }).join('');
    document.querySelectorAll('[data-scene-idx]').forEach((btn) => {
      btn.onclick = () => void goScene(Number(btn.dataset.sceneIdx));
    });
    if (!complete) {
      const sc = cfg.scenes[state.scene];
      $('scene-title').textContent = sc.title;
      $('scene-desc').textContent = sc.summary;
      $('progress-pill').textContent = '已完成 ' + doneCount + ' / 3 关';
      $('progress-dots').innerHTML = [0, 1, 2].map((i) =>
        '<i class="' + (state.solved[i] ? 'done' : i === state.scene ? 'current' : '') + '"></i>'
      ).join('');
      const nextBtn = $('next-btn');
      const solvedNow = Boolean(state.solved[state.scene]);
      nextBtn.hidden = !solvedNow;
      nextBtn.textContent = state.scene === 2 ? '去领取发现徽章 →' : '去下一关 →';
    } else {
      const allDone = state.solved.every(Boolean);
      const listEl = $('celebration-checks');
      if (listEl) {
        listEl.innerHTML = [0, 1, 2].map((i) =>
          '<div class="check-chip' + (state.solved[i] ? ' done' : '') + '">'
          + (state.solved[i] ? '✓ ' : '○ ') + esc(cfg.scenes[i].title)
          + '</div>'
        ).join('');
      }
      const finishBtn = $('finish');
      finishBtn.disabled = !allDone || K12Host.isSubmitted() || K12Host.isFinishing();
      finishBtn.textContent = K12Host.isSubmitted()
        ? '徽章已领取 ✓'
        : allDone
          ? '领取发现徽章'
          : '请先完成前 3 关（还差 ' + (3 - doneCount) + ' 关）';
    }
    const fbEl = $('feedback');
    if (fbEl) {
      fbEl.textContent = feedback.text;
      fbEl.className = 'feedback-banner' + (feedback.kind ? ' ' + feedback.kind : '');
    }
    syncMuteButtons();
  }

  function renderAll() {
    const activeFid = document.activeElement?.dataset?.fid;
    renderChrome();
    if (state.scene < 3) {
      cfg.renderBoard($('board'), state, {
        esc,
        setFeedback,
        markSolved(idx, msg) {
          const already = state.solved[idx];
          state.solved[idx] = true;
          if (!already) Sfx.good();
          if (msg) setFeedback(msg, 'good');
          renderAll();
          saveAndReport();
        },
        saveAndReport,
        rerender: renderAll,
      });
    }
    if (activeFid) {
      const target = document.querySelector('[data-fid="' + activeFid + '"]');
      if (target && !target.disabled) target.focus();
    }
  }

  function saveAndReport() {
    const sc = cfg.scenes[state.scene];
    const hint = cfg.describeHint ? cfg.describeHint(state) : sc.title;
    K12Host.report(sc.id, state, hint);
    void K12Host.persist(state).catch(() => {});
  }

  async function goScene(idx) {
    if (!Number.isInteger(idx) || idx < 0 || idx > 3 || navBusy || K12Host.isFinishing()) return;
    navBusy = true;
    try {
      await K12Host.enterScene(cfg.scenes[idx].id);
      state.scene = idx;
      setFeedback('');
      renderAll();
      if (idx === 3 && state.solved.every(Boolean)) Sfx.fanfare();
      await K12Host.persist(state);
      K12Host.report(cfg.scenes[idx].id, state, cfg.scenes[idx].title);
    } catch (err) {
      const el = $('error');
      if (el) el.textContent = err instanceof Error ? err.message : String(err);
    } finally {
      navBusy = false;
    }
  }

  async function finishGame() {
    if (!state.solved.every(Boolean)) {
      setFeedback('先完成全部 3 关挑战，再来领取徽章哦！', 'bad');
      return;
    }
    const ok = await K12Host.complete(state, {
      score: state.solved.filter(Boolean).length,
      maxScore: 3,
      content_key: window.GAME_META.key,
    });
    if (ok) {
      Sfx.fanfare();
      renderChrome();
    }
  }

  $('mute-btn').onclick = () => { Sfx.setMuted(!Sfx.isMuted()); Sfx.pop(); syncMuteButtons(); };
  $('mute-btn-embed').onclick = () => { Sfx.setMuted(!Sfx.isMuted()); Sfx.pop(); syncMuteButtons(); };
  $('read-btn').onclick = () => K12Host.playNarration(cfg.scenes[state.scene].id + '-read');
  $('ask-btn').onclick = () => K12Host.askTeacher();
  $('retry-save').onclick = () => void K12Host.persist(state).catch(() => {});
  $('next-btn').onclick = () => { Sfx.pop(); void goScene(Math.min(3, state.scene + 1)); };
  $('finish').onclick = () => void finishGame().catch(() => {});
  $('reset-round-btn').onclick = () => {
    Sfx.pop();
    cfg.resetRound(state, state.scene);
    state.solved[state.scene] = false;
    setFeedback('本关已重置，可以再试一次！');
    renderAll();
    saveAndReport();
  };
  $('replay-all-btn').onclick = () => {
    if (K12Host.isConnected() && K12Host.isSubmitted()) {
      setFeedback('本轮记录已完成，可在学习页面点「重新开始学习」开启全新一轮。');
      return;
    }
    Sfx.pop();
    state = cfg.freshState();
    setFeedback('');
    void goScene(0);
  };

  void K12Host.init(
    (context) => {
      state = cfg.cleanState(context.gameState);
      if (context.currentScene) {
        const idx = cfg.scenes.findIndex((s) => s.id === context.currentScene);
        if (idx >= 0) state.scene = idx;
      }
      renderAll();
    },
    async (cmd) => {
      if (cmd.command === 'scene') {
        const idx = cfg.scenes.findIndex((s) => s.id === cmd.scene_id);
        if (idx < 0) throw new Error('关卡不存在');
        await goScene(idx);
      } else if (cmd.command === 'complete') {
        if (!state.solved.every(Boolean)) throw new Error('请先完成全部 3 关，再确认完成。');
        await finishGame();
      } else if (cmd.command === 'reset') {
        if (K12Host.isFinishing()) throw new Error('正在确认完成，请稍候。');
        if (state.scene < 3) {
          cfg.resetRound(state, state.scene);
          state.solved[state.scene] = false;
        }
        setFeedback('当前关卡已重置。');
        renderAll();
        await K12Host.persist(state);
      }
    },
    (sceneId) => {
      const idx = cfg.scenes.findIndex((s) => s.id === sceneId);
      if (idx >= 0 && idx !== state.scene) {
        state.scene = idx;
        setFeedback('');
        renderAll();
      }
    }
  );
}
"""


def build_manifest(
    *,
    key: str,
    title: str,
    summary: str,
    knowledge: list[str],
    scenes: list[dict[str, str]],
) -> dict:
    return {
        "schema_version": "k12-interactive-v1",
        "content_key": key,
        "title": title,
        "purpose": "GAME",
        "stage": "PRIMARY_LOWER",
        "subject": "人工智能通识",
        "entry": "index.html",
        "cover": "assets/cover.svg",
        "summary": summary,
        "knowledge_points": knowledge,
        "capabilities": ["SCENES", "CHECKPOINTS", "COMPLETION"],
        "scenes": scenes,
        "prompts": [
            {
                "id": f"{scene['id']}-read",
                "scene_id": scene["id"],
                "text": scene["summary"],
                "trigger": "SCENE_ENTER",
            }
            for scene in scenes
        ],
    }


def build_html_document(
    *,
    key: str,
    title: str,
    eyebrow: str,
    subtitle: str,
    extra_css: str,
    takeaways: list[tuple[str, str]],
    game_script: str,
    theme_vars: dict[str, str] | None = None,
) -> str:
    vars_css = ""
    if theme_vars:
        pairs = ";".join(f"{k}:{v}" for k, v in theme_vars.items())
        vars_css = f"\n:root{{{pairs}}}"
    css = SHARED_CSS + vars_css + "\n" + extra_css
    takeaway_html = "".join(
        f'<div class="takeaway-item"><strong>{html.escape(head)}</strong><span>{html.escape(body)}</span></div>'
        for head, body in takeaways
    )
    safe_script = (
        f"{AUDIO_JS}\n{HOST_JS}\n{SHELL_JS}\n{game_script}"
        .replace("</script", "<\\/script")
        .replace("</SCRIPT", "<\\/SCRIPT")
    )
    return f"""<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{html.escape(title)}</title>
<style>{css}</style>
</head>
<body>
<main class="game-shell" id="game-root">
  <header class="page-header">
    <div class="header-info">
      <span class="eyebrow">{html.escape(eyebrow)}</span>
      <h1>{html.escape(title)}</h1>
      <p class="subtitle">{html.escape(subtitle)}</p>
    </div>
    <div class="header-actions">
      <button type="button" id="mute-btn" aria-pressed="false">🔊 音效：开</button>
      <button type="button" id="read-btn">🔈 朗读讲解</button>
      <button type="button" id="ask-btn">💬 问问老师</button>
    </div>
  </header>

  <div class="embedded-tools">
    <button type="button" id="mute-btn-embed" aria-pressed="false">🔊 音效：开</button>
  </div>

  <nav id="scenes" class="scene-tabs" aria-label="游戏关卡"></nav>

  <section id="play-area">
    <div class="mission-bar">
      <div class="mission-copy">
        <h2 id="scene-title"></h2>
        <p id="scene-desc"></p>
      </div>
      <div class="mission-meta">
        <span class="pill" id="progress-pill"></span>
        <div class="progress-dots" id="progress-dots" aria-hidden="true"></div>
      </div>
    </div>

    <section id="board" class="arena" aria-label="游戏操作区"></section>
    <p id="feedback" class="feedback-banner" role="status" aria-live="polite" aria-atomic="true"></p>

    <div class="action-bar">
      <div class="cluster">
        <button type="button" id="reset-round-btn" class="ghost-btn">↻ 重玩本关</button>
      </div>
      <div class="cluster">
        <button type="button" id="next-btn" class="primary" hidden>去下一关 →</button>
      </div>
    </div>
  </section>

  <section id="celebration" class="celebration-card" hidden>
    {ROBOT_BADGE_SVG}
    <span class="eyebrow">三关挑战全部完成！</span>
    <h2>恭喜获得「{html.escape(title.split("：", 1)[0])}」徽章</h2>
    <p class="subtitle">你用自己的动手尝试，发现了人工智能背后有趣的小秘密。</p>
    <div id="celebration-checks" class="celebration-checks"></div>
    <div class="takeaway-list">{takeaway_html}</div>
    <div class="cluster" style="justify-content:center;margin-top:16px">
      <button type="button" id="finish" class="primary">领取发现徽章</button>
      <button type="button" id="replay-all-btn">再玩一次</button>
    </div>
  </section>

  <p id="error" class="error-text" role="alert"></p>

  <footer class="footer-bar">
    <small id="save-status" role="status">正在准备游戏…</small>
    <div class="cluster">
      <button type="button" id="retry-save" hidden>重试保存</button>
    </div>
  </footer>

  <p class="source-note">霜铃原创 · AI 辅助编写 · 合成教学数据 · 本地演示内容，未经人工教学审校。画布内模拟结果只属于本趣味练习，不计入正式题目成绩；问老师由平台教师服务提供。</p>
</main>
<script>
window.GAME_META = {json.dumps({"key": key}, ensure_ascii=False)};
{safe_script}
</script>
</body>
</html>
"""
