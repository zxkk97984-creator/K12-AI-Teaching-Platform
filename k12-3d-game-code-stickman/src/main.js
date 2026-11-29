// ============================================================================
// 入口：把「代码编辑器 → 迷你 Python 解释器 → 3D 火柴人演出」串起来
// ============================================================================
import './style.css';
import { GameScene } from './scene.js';
import { GameUI } from './ui.js';
import { GameAudio } from './audio.js';
import { runPython, formatValue } from './python.js';
import { checkGoal } from './goal.js';
import { LEVELS, KNOWLEDGE_POINTS } from './levels.js';

const STORAGE_KEY = 'code-stickman-progress-v1';
const TYPE_DELAY = 235;
const TURTLE_DELAY = 90;
const LINE_DELAY = 80;

const state = {
  started: false,
  playing: false,
  phase: 'boot',
  levelIndex: 0,
  completed: new Set(),
  sessionStart: Date.now(),
  attempts: 0,
  runToken: 0,
};

let scene;
let ui;
let audio;
let saveTimer = 0;

function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (Array.isArray(data.completed)) state.completed = new Set(data.completed.filter((id) => LEVELS.some((level) => level.id === id)));
    if (Number.isInteger(data.levelIndex) && data.levelIndex >= 0 && data.levelIndex < LEVELS.length) {
      state.levelIndex = data.levelIndex;
    }
  } catch (error) {
    console.warn('读取存档失败，忽略。', error);
  }
}

function saveProgress() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          completed: [...state.completed],
          levelIndex: state.levelIndex,
        }),
      );
    } catch (error) {
      console.warn('保存存档失败。', error);
    }
  }, 120);
}

function currentLevel() {
  return LEVELS[Math.min(state.levelIndex, LEVELS.length - 1)];
}

function firstUnfinishedIndex() {
  const index = LEVELS.findIndex((level) => !state.completed.has(level.id));
  return index === -1 ? 0 : index;
}

// ---------------------------------------------------------------------------
// 启动
// ---------------------------------------------------------------------------
function boot() {
  loadProgress();
  document.getElementById('app').classList.add('pre-start');

  scene = new GameScene(document.getElementById('scene-container'));
  audio = new GameAudio();
  ui = new GameUI({
    onRun: startRun,
    onCodeChange: (code) => {
      if (!state.started) return;
      const lines = code.split('\n');
      scene.currentCodeLines = lines;
      scene.setCode(lines, -1);
    },
    onTyping: () => audio.key(),
    onStart: startGame,
    onReset: () => {
      scene.clearError();
      scene.setPose('idle');
      scene.setCode(scene.currentCodeLines ?? [''], -1);
    },
    onToggleSound: (muted) => audio.setMuted(muted),
  });
  scene.currentCodeLines = [currentLevel().starter];
  scene.setCodeVisible(false);

  // 开始按钮文案：有存档时显示"继续"
  const continueIndex = firstUnfinishedIndex();
  if (state.completed.size > 0 && continueIndex > 0) {
    const level = LEVELS[continueIndex];
    ui.el.startButton.textContent = `继续 · ${level.label} ${level.title}`;
  }

  window.setTimeout(() => {
    ui.setLoadingVisible(false);
    state.phase = 'start';
  }, 550);

  // 调试 / 自动化测试接口
  window.__codeStickman = {
    get ready() {
      return state.phase !== 'boot';
    },
    state,
    levels: LEVELS,
    knowledge: KNOWLEDGE_POINTS,
    get scene() {
      return scene;
    },
    get ui() {
      return ui;
    },
    get currentLevel() {
      return currentLevel();
    },
    setCode,
    run: startRun,
    loadLevel,
    skipToLevel(id) {
      const index = LEVELS.findIndex((level) => level.id === id);
      if (index >= 0) {
        ui.closeModal();
        state.levelIndex = index;
        loadLevel(index, { skipStart: true });
        state.started = true;
        ui.setStartVisible(false);
        document.getElementById('app').classList.remove('pre-start');
      }
    },
  };
}

function startGame() {
  if (state.started) return;
  audio.ensure();
  audio.start();
  document.getElementById('app').classList.remove('pre-start');
  ui.setStartVisible(false);
  state.started = true;
  state.phase = 'idle';
  const index = firstUnfinishedIndex();
  loadLevel(index, { intro: true });
  window.setTimeout(() => {
    ui.toast('任务已出现：读懂任务 → 修改代码 → 点击「运行」', 'warn');
  }, 1400);
}

async function loadLevel(index, { intro = false, skipStart = false } = {}) {
  state.levelIndex = Math.max(0, Math.min(LEVELS.length - 1, index));
  const level = currentLevel();
  if (intro) {
    await ui.transitionTo(`${level.label} · ${level.title}`, 500);
  }
  state.runToken += 1;
  state.playing = false;
  state.phase = 'idle';
  document.getElementById('app').classList.toggle('turtle-mode', level.scene === 'turtle');
  scene.setMode(level.scene);
  scene.setCodeVisible(level.scene !== 'turtle');
  scene.setPose(level.scene === 'turtle' ? 'watch' : 'idle');
  scene.clearError();
  scene.clearTurtleLines();
  scene.celebrateTime = -1;
  scene.celebrateParticles.visible = false;
  scene.setCode(level.starter.split('\n'), -1);
  scene.currentCodeLines = level.starter.split('\n');
  ui.setLevel(level, { completed: state.completed });
  ui.setVariables([]);
  saveProgress();
  if (intro) {
    await ui.hideTransition();
  } else if (!skipStart) {
    ui.setStartVisible(false);
  }
}

function setCode(code) {
  ui.setCode(code);
  const lines = code.split('\n');
  scene.currentCodeLines = lines;
  scene.setCode(lines, -1);
  ui.setActiveLine(-1);
}

// ---------------------------------------------------------------------------
// 运行 + 逐行动画
// ---------------------------------------------------------------------------
async function startRun() {
  if (!state.started || state.playing) return;
  const level = currentLevel();
  const code = ui.getCode();
  if (!code.trim()) {
    ui.toast('代码还是空的，先写一行 print("hi") 试试', 'warn');
    return;
  }
  if (!ui.el.modalLayer.classList.contains('hidden')) ui.closeModal();

  const token = ++state.runToken;
  state.playing = true;
  state.attempts += 1;
  state.phase = 'running';
  ui.el.btnRun.disabled = true;
  ui.setStatus('Running · 火柴人正在执行…', 'idle');
  ui.setConsoleBadge('运行中', 'running');
  ui.clearConsole();
  ui.setActiveLine(-1);
  scene.clearError();
  scene.setPose(level.scene === 'turtle' ? 'watch' : 'typing');
  scene.setCode(code.split('\n'), -1);

  const result = runPython(code);
  const codeLines = code.split('\n');
  const variableMap = new Map();
  let outputCount = 0;
  let turtleCount = 0;

  if (level.scene === 'turtle') {
    scene.planTurtle(result.segments);
    scene.clearTurtleLines();
  }

  audio.run();

  const cancelled = () => token !== state.runToken;

  for (const event of result.trace) {
    if (cancelled()) return;
    if (event.type === 'line') {
      ui.setActiveLine(event.line - 1);
      scene.setCode(codeLines, event.line - 1);
      await wait(LINE_DELAY);
      if (cancelled()) return;
    } else if (event.type === 'assign') {
      variableMap.set(event.name, { name: event.name, text: formatValue(event.value) });
      ui.setVariables([...variableMap.values()]);
      await wait(60);
    } else if (event.type === 'print') {
      ui.appendOutput(event.text);
      scene.spawnOutput(event.text, outputCount);
      audio.output(outputCount);
      outputCount += 1;
      await wait(TYPE_DELAY);
      if (cancelled()) return;
    } else if (event.type === 'turtle' && event.kind === 'move') {
      scene.revealTurtleSegment(event.segment);
      audio.turtle(turtleCount);
      turtleCount += 1;
      await wait(TURTLE_DELAY);
      if (cancelled()) return;
    } else if (event.type === 'error') {
      ui.appendError(result.error);
      ui.setConsoleBadge('报错', 'err');
      ui.setStatus(`${result.error.type} · 读一读红色错误框里的提示`, 'err');
      scene.showError(result.error);
      scene.flashError();
      ui.flashError();
      audio.error();
      await wait(900);
      if (cancelled()) return;
    }
  }

  ui.setVariables(result.variables);
  scene.setCode(codeLines, -1);
  ui.setActiveLine(-1);

  if (result.error) {
    state.playing = false;
    state.phase = 'error';
    ui.el.btnRun.disabled = false;
    window.setTimeout(() => {
      if (token === state.runToken) scene.setPose(level.scene === 'turtle' ? 'watch' : 'idle');
    }, 1400);
    ui.toast(`${result.error.type}：${result.error.friendly}`, 'err');
    return;
  }

  if (level.scene === 'turtle') {
    scene.showTurtle(result.segments);
  }

  const verdict = checkGoal(level, result);
  if (!verdict.ok) {
    state.playing = false;
    state.phase = 'idle';
    ui.el.btnRun.disabled = false;
    ui.setStatus(verdict.reason, 'err');
    scene.setPose(level.scene === 'turtle' ? 'watch' : 'idle');
    ui.toast(`还差一点：${verdict.reason}`, 'warn');
    return;
  }

  // 通关
  state.playing = false;
  state.completed.add(level.id);
  state.phase = 'success';
  ui.el.btnRun.disabled = false;
  ui.setConsoleBadge('通过', 'ok');
  ui.setStatus('Success · 输出与目标一致', 'ok');
  ui.updateLevelDots(state.completed);
  saveProgress();
  scene.setPose('celebrate');
  scene.celebrate();
  audio.success();
  await wait(1050);
  if (cancelled()) return;
  audio.levelUp();

  const isLast = level.id === LEVELS[LEVELS.length - 1].id;
  const nextLevel = LEVELS[state.levelIndex + 1] ?? null;
  ui.showSuccess(level, verdict, {
    next: () => {
      ui.closeModal();
      if (isLast) {
        showVictory();
      } else {
        loadLevel(state.levelIndex + 1, { intro: true });
      }
    },
    replay: () => {
      ui.closeModal();
      loadLevel(state.levelIndex, { intro: true });
    },
  }, { isLast, nextLevel });
}

function showVictory() {
  state.phase = 'victory';
  scene.setPose('celebrate');
  scene.celebrate();
  audio.levelUp();
  ui.showVictory({
    completedCount: state.completed.size,
    totalLevels: LEVELS.length,
    knowledgeCount: KNOWLEDGE_POINTS.length,
    timeSpent: (Date.now() - state.sessionStart) / 1000,
    handlers: {
      sandbox: () => {
        ui.closeModal();
        loadLevel(LEVELS.length - 1);
        ui.toast('自由练习模式：随便改代码，画出你自己的图形吧', 'ok');
      },
      restart: () => {
        ui.closeModal();
        state.completed = new Set();
        state.sessionStart = Date.now();
        ui.updateLevelDots(state.completed);
        saveProgress();
        loadLevel(0, { intro: true });
      },
    },
  });
}

function wait(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

// 启动
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
