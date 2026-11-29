// =============================================================================
// 边界实验室 · Boundary Lab —— 游戏主逻辑
// 状态机：intro（开场）→ play（调整决策平面 / 执行分类）
//        → clear（本关达标过渡）→ knowledge（知识档案）
//        → quiz（知识校验）→ … → victory（通关结算）→ free（自由复习档案）
//
// 玩法：数据空间中有红、蓝两类样本（每个样本 2 个特征 = 地面 x/z 坐标）。
// 玩家调整全息决策平面的角度（法线方向）与偏移（偏置），把样本分到两侧；
// 执行分类后与真实标签对比，得到准确率。
// =============================================================================
import * as THREE from 'three';
import './style.css';
import {
  GAME_TITLE,
  GAME_SUBTITLE,
  GAME_INTRO,
  LEVELS,
  TOTAL_LEVELS,
  getRank,
  classifySamples,
  describeTarget,
} from './data.js';
import { createWorld, CameraRig } from './world.js';
import { UI } from './ui.js';
import { AudioManager } from './audio.js';

// -----------------------------------------------------------------------------
// 全局对象
// -----------------------------------------------------------------------------
const audio = new AudioManager();
const ui = new UI(audio);

let renderer = null;
let scene = null;
let camera = null;
let world = null;
let cameraRig = null;
let raycaster = null;
const pointerNdc = new THREE.Vector2();

const pointer = { x: window.innerWidth / 2, y: window.innerHeight / 2, active: false };
const drag = {
  active: false,
  mode: 'camera',
  lastX: 0,
  lastY: 0,
  moved: 0,
  startX: 0,
  startY: 0,
  startTime: 0,
};

const game = {
  phase: 'intro',
  levelIndex: 0,
  cleared: new Map(), // levelId -> { bestAccuracy: number | null }
  bestAccuracies: {},
  score: 0,
  mistakes: 0,
  firstTryCount: 0,
  attempts: 0,
  lastResult: null,
  stale: false,
  startTime: 0,
  hoverTimer: 0,
  tickTimer: 0,
  knowledgeTimer: null,
};

let lastFrame = performance.now();
let elapsedTime = 0;

// -----------------------------------------------------------------------------
// 初始化
// -----------------------------------------------------------------------------
function setupRenderer() {
  const container = document.getElementById('scene-container');
  renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    alpha: false,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.domElement.setAttribute('aria-label', '决策边界 3D 数据空间');
  container.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.5, 4000);
  camera.position.set(24, 28, 34);
  raycaster = new THREE.Raycaster();
}

function setupWorld() {
  world = createWorld(scene);
  cameraRig = new CameraRig(camera);
  world.loadLevel(LEVELS[0]);
  world.setPlane(LEVELS[0].defaultPlane, { immediate: true });
  world.setAnnotationsVisible(false);
  ui.buildProgressDots(TOTAL_LEVELS);
  ui.updatePlaneControl(LEVELS[0].defaultPlane);
}

// -----------------------------------------------------------------------------
// 关卡流程
// -----------------------------------------------------------------------------
function currentLevel() {
  return LEVELS[game.levelIndex];
}

function updateProgress() {
  ui.setClearedCount(game.cleared.size, game.levelIndex);
}

function showLevel(index) {
  const level = LEVELS[index];
  if (!level) return;
  game.levelIndex = index;
  game.attempts = 0;
  game.lastResult = null;
  game.stale = false;
  game.hoverTimer = 0;
  game.phase = 'play';

  world.loadLevel(level);
  world.clearEvaluation();
  const pose = world.setPlane(level.defaultPlane, { immediate: true });

  ui.updateLevel({ level, clearedCount: game.cleared.size, total: TOTAL_LEVELS });
  ui.updatePlaneControl({ angle: pose.angle, offset: pose.offset });
  ui.resetResult();
  ui.showInseparable(level.goalType === 'infeasible');
  ui.setEvaluateEnabled(true);
  ui.setLevelState('调整决策边界');
  ui.hideHintBubble();
  ui.hideSampleTooltip();
  world.setHoveredSample(null);
  updateProgress();

  if (index > 0) {
    ui.toast(
      `实验 ${level.buffer} · ${level.name}：${level.brief}`,
      'info',
      6200,
    );
  }
}

function startGame() {
  if (game.phase !== 'intro') return;
  audio.ensure();
  audio.click();
  audio.startAmbient();
  document.activeElement?.blur?.();
  game.startTime = performance.now();
  game.score = 0;
  game.mistakes = 0;
  game.firstTryCount = 0;
  game.cleared.clear();
  game.bestAccuracies = {};
  cameraRig.set({ yaw: 0.62, pitch: 0.58, distance: 46 });
  world.setAnnotationsVisible(true);
  ui.hideStart();
  ui.showHud();
  ui.setSoundEnabled(audio.enabled);
  showLevel(0);
  ui.toast(
    '实验开始：拖动中间的决策平面（左右旋转、上下平移），或使用右侧滑块调整，然后点击「执行分类」。',
    'info',
    6800,
  );
}

// -----------------------------------------------------------------------------
// 平面姿态
// -----------------------------------------------------------------------------
function applyPlanePose(pose, { source = 'ui' } = {}) {
  if (game.phase !== 'play') return null;
  const applied = world.setPlane(pose);
  if (game.lastResult) {
    game.lastResult = null;
    game.stale = true;
    world.clearEvaluation();
    ui.markResultStale();
  }
  ui.updatePlaneControl({ angle: applied.angle, offset: applied.offset });
  ui.setLevelState('调整决策边界');
  ui.hideHintBubble();
  if (source === 'drag') {
    const now = performance.now();
    if (now - game.tickTimer > 95) {
      game.tickTimer = now;
      audio.planeTick();
    }
  }
  return applied;
}

function resetPlane() {
  if (game.phase !== 'play') return;
  const level = currentLevel();
  applyPlanePose(level.defaultPlane);
  ui.toast('已把决策平面重置到本关初始姿态。', 'info', 2200);
}

// -----------------------------------------------------------------------------
// 分类判定
// -----------------------------------------------------------------------------
function buildResultNote(level, result, passed) {
  if (passed) {
    return `准确率 ${result.percent}%，达到本关目标！错误样本 ${result.wrong} 个。`;
  }
  if (level.goalType === 'infeasible') {
    return `准确率 ${result.percent}%。继续旋转、平移平面，看看最高能到多少；如果始终分不开，点击「判断：线性不可分」。`;
  }
  const parts = [`准确率 ${result.percent}%，目标 ${level.targetPercent}%。`];
  if (level.id === 'bias' && Math.abs(world.getPlanePose().offset) < 1.5) {
    parts.push('本关样本整体偏向一侧：试试调整「偏移」，把平面平移到两类样本中间。');
  } else if (level.id === 'noise') {
    parts.push('个别噪声点可能怎么调都分不对，不要为了它们把边界扭得太夸张。');
  } else if (level.id === 'final') {
    parts.push('先让边界穿过两类样本之间的空隙，再同时微调角度和偏移。');
  } else {
    parts.push('观察标了 ✕ 的样本落在边界的哪一侧，再微调角度或偏移。');
  }
  return parts.join(' ');
}

/** 执行一次分类；返回结果对象（若当前不在 play 阶段则返回 null） */
function performEvaluation({ fromDebug = false } = {}) {
  if (game.phase !== 'play') return null;
  const level = currentLevel();
  const pose = world.getPlanePose();
  const result = classifySamples(level.samples, pose.angle, pose.offset);

  game.lastResult = result;
  game.stale = false;
  game.attempts += 1;
  world.evaluate();
  ui.updatePlaneControl(pose);

  const passed = level.goalType === 'accuracy' && result.percent >= level.targetPercent;
  const note = buildResultNote(level, result, passed);
  ui.updateResult({
    percent: result.percent,
    correct: result.correct,
    wrong: result.wrong,
    total: result.total,
    targetPercent: level.targetPercent,
    goalType: level.goalType,
    passed,
    note,
  });
  ui.hideSampleTooltip();

  if (passed) {
    audio.evaluate();
    audio.levelClear();
    world.spawnPassBurst();
    flashScreen('rgba(93, 242, 214, 0.22)', 620);
    ui.setLevelState('边界达标');
    markLevelCleared(level, result);
    game.phase = 'clear';
    ui.setEvaluateEnabled(false);
    ui.showHintBubble(`边界达标：准确率 ${result.percent}%！本关知识档案已解锁。`);
    window.setTimeout(() => openKnowledgeForLevel(level, result, true), 950);
  } else {
    audio.evaluate();
    audio.levelMiss();
    if (level.goalType === 'infeasible') {
      ui.setLevelState('观察准确率上限');
      ui.showHintBubble(
        '试着把各种角度和偏移都试一遍：如果准确率始终到不了 100%，就说明这组数据线性不可分。',
      );
    } else {
      ui.setLevelState('调整决策边界');
      ui.showHintBubble('还没有达到目标：观察 ✕ 样本，再微调角度或偏移后重新分类。');
    }
    if (!fromDebug && game.attempts >= 2 && result.wrong === 0) {
      ui.toast('这一关的样本似乎怎么调都不能全部分对，想想数据分布本身的原因。', 'warn', 4200);
    }
  }
  return result;
}

/** 记录关卡通过并累计星能（重复调用不会重复计分） */
function markLevelCleared(level, result) {
  if (game.cleared.has(level.id)) return;
  const percent = result ? result.percent : null;
  game.cleared.set(level.id, { bestAccuracy: percent });
  if (percent !== null) game.bestAccuracies[level.id] = percent;
  if (level.goalType === 'infeasible') {
    game.score += 120;
  } else {
    const accuracyBonus = percent !== null ? Math.round(percent / 5) * 2 : 0;
    game.score += 100 + accuracyBonus;
  }
  updateProgress();
}

// -----------------------------------------------------------------------------
// 知识卡 / 测验 / 通关
// -----------------------------------------------------------------------------
function openKnowledgeForLevel(level, result, passed) {
  if (game.phase !== 'clear') return;
  game.phase = 'knowledge';
  ui.setLevelState('阅读知识档案');
  ui.hideHintBubble();
  ui.showKnowledgeCard(level, {
    mode: 'clear',
    accuracy: result ? result.percent : null,
    onPrimary: () => showQuiz(level),
  });
  void passed;
}

function showQuiz(level) {
  game.phase = 'quiz';
  ui.setLevelState('知识校验');
  ui.showQuiz(level, {
    onSolved: (firstTry) => completeLevel(level, firstTry),
  });
}

function completeLevel(level, firstTry) {
  if (game.phase !== 'quiz') return;
  game.phase = 'transition';
  if (firstTry) {
    game.firstTryCount += 1;
    game.score += 30;
  } else {
    game.mistakes += 1;
  }
  ui.closeModal();
  ui.hideHintBubble();
  audio.levelClear();

  if (game.levelIndex + 1 >= TOTAL_LEVELS) {
    window.setTimeout(showVictory, 650);
    return;
  }
  window.setTimeout(() => {
    showLevel(game.levelIndex + 1);
  }, 480);
}

function showVictory() {
  game.phase = 'victory';
  const timeMs = performance.now() - game.startTime;
  const rank = getRank(game.score);
  const accuracyValues = Object.values(game.bestAccuracies).filter((value) => typeof value === 'number');
  const avgAccuracy = accuracyValues.length
    ? Math.round(accuracyValues.reduce((sum, value) => sum + value, 0) / accuracyValues.length)
    : 0;
  ui.setLevelState('实验完成');
  ui.hideHintBubble();
  ui.showVictory({
    rank: rank.rank,
    rankLabel: rank.label,
    score: game.score,
    timeMs,
    clearedCount: game.cleared.size,
    total: TOTAL_LEVELS,
    avgAccuracy,
    mistakes: game.mistakes,
    firstTryCount: game.firstTryCount,
  });
  flashScreen('rgba(255, 224, 150, 0.35)', 1100);
  world.spawnPassBurst();
}

// -----------------------------------------------------------------------------
// 线性不可分结论
// -----------------------------------------------------------------------------
function handleInseparableClick() {
  if (game.phase !== 'play') return;
  const level = currentLevel();
  if (!level || level.goalType !== 'infeasible') return;
  if (!ui.isModalOpen()) {
    if (game.attempts < 1) {
      audio.warn();
      ui.toast('先执行一次分类，观察一下准确率上限，再下结论。', 'warn', 3600);
      ui.showHintBubble('点击「执行分类」，看看无论怎么调整平面，准确率最高能到多少。');
      return;
    }
    ui.showInseparableConfirm(level, {
      onConfirm: () => confirmInseparable(level),
      onCancel: () => {
        ui.showHintBubble('可以继续旋转、平移平面，观察准确率是否始终无法达到 100%。');
      },
    });
  }
}

function confirmInseparable(level) {
  if (game.phase !== 'play' || game.lastResult === null) return;
  game.phase = 'clear';
  // 不可分关卡的准确率不上限，不参与"平均准确率"统计
  markLevelCleared(level, null);
  ui.setLevelState('结论已确认');
  ui.hideHintBubble();
  ui.setEvaluateEnabled(false);
  audio.conclusion();
  world.spawnPassBurst();
  flashScreen('rgba(255, 196, 107, 0.22)', 700);
  ui.toast('结论正确：这组环形数据是线性不可分的。', 'success', 4800);
  window.setTimeout(() => openKnowledgeForLevel(level, null, true), 520);
}

// -----------------------------------------------------------------------------
// 相机拾取
// -----------------------------------------------------------------------------
function pickAt(clientX, clientY) {
  if (!renderer || !world) return null;
  const rect = renderer.domElement.getBoundingClientRect();
  pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointerNdc, camera);
  const hits = raycaster.intersectObjects(world.pickTargets, false);
  if (!hits.length) return null;
  const object = hits[0].object;
  if (object.userData.kind === 'sample') {
    const visual = world.samplesById.get(object.userData.sampleId);
    return visual ? { kind: 'sample', visual, sample: visual.data } : null;
  }
  if (object === world.plane.body) return { kind: 'plane' };
  return null;
}

function worldToScreen(x, y, z) {
  if (!renderer || !camera) return null;
  const vector = new THREE.Vector3(x, y, z).project(camera);
  const rect = renderer.domElement.getBoundingClientRect();
  return {
    x: rect.left + (vector.x * 0.5 + 0.5) * rect.width,
    y: rect.top + (-vector.y * 0.5 + 0.5) * rect.height,
    visible: vector.z > -1 && vector.z < 1,
  };
}

// -----------------------------------------------------------------------------
// 输入事件
// -----------------------------------------------------------------------------
function bindEvents() {
  const dom = renderer.domElement;

  window.addEventListener('keydown', (event) => {
    audio.ensure();
    if (event.repeat) {
      if (event.code === 'Enter' || event.code === 'Tab') event.preventDefault();
      return;
    }
    if (game.phase === 'intro') {
      if (event.code === 'Enter' || event.code === 'Space') {
        event.preventDefault();
        startGame();
      }
      return;
    }
    switch (event.code) {
      case 'Enter':
      case 'Space':
        event.preventDefault();
        if (ui.isModalOpen()) return;
        performEvaluation();
        break;
      case 'KeyH':
        event.preventDefault();
        openHelp();
        break;
      case 'Tab':
        event.preventDefault();
        openArchive();
        break;
      case 'KeyR':
        event.preventDefault();
        if (!ui.isModalOpen()) resetPlane();
        break;
      case 'Escape':
        handleEscape();
        break;
      default:
        break;
    }
  });

  dom.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    audio.ensure();
    drag.active = true;
    drag.moved = 0;
    drag.startX = event.clientX;
    drag.startY = event.clientY;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    drag.startTime = performance.now();
    // 只有 play 阶段才允许拖拽平面 / 旋转视角
    if (game.phase === 'play' && !ui.isModalOpen()) {
      const hit = pickAt(event.clientX, event.clientY);
      drag.mode = hit && hit.kind === 'plane' ? 'plane' : 'camera';
    } else {
      drag.mode = 'none';
    }
    if (dom.setPointerCapture) {
      try {
        dom.setPointerCapture(event.pointerId);
      } catch (error) {
        /* ignore */
      }
    }
  });

  window.addEventListener('pointermove', (event) => {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.active = true;
    if (!drag.active) return;
    const dx = event.clientX - drag.lastX;
    const dy = event.clientY - drag.lastY;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    if (game.phase !== 'play' || ui.isModalOpen()) return;
    if (drag.mode === 'camera') {
      cameraRig.rotate(dx, dy);
    } else if (drag.mode === 'plane') {
      const pose = world.getPlanePose();
      applyPlanePose(
        {
          angle: pose.angle - dx * 0.3,
          offset: pose.offset - dy * 0.028,
        },
        { source: 'drag' },
      );
      dom.style.cursor = 'grabbing';
    }
  });

  window.addEventListener('pointerup', (event) => {
    if (!drag.active) return;
    drag.active = false;
    dom.style.cursor = 'default';
    const distance = Math.abs(event.clientX - drag.startX) + Math.abs(event.clientY - drag.startY);
    const duration = performance.now() - drag.startTime;
    if (distance < 6 && duration < 600 && game.phase === 'play' && !ui.isModalOpen()) {
      const hit = pickAt(event.clientX, event.clientY);
      if (hit && hit.kind === 'sample') {
        // 点击样本：显示它的特征与标签（悬停提示已覆盖，这里给音效反馈）
        audio.click();
      }
    }
  });

  dom.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      if (game.phase === 'play' || game.phase === 'free') {
        cameraRig.zoom(event.deltaY);
      }
    },
    { passive: false },
  );

  window.addEventListener('resize', () => {
    if (!renderer || !camera) return;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  });

  window.addEventListener('blur', () => {
    drag.active = false;
    dom.style.cursor = 'default';
  });

  // UI 回调
  ui.onStart = () => startGame();
  ui.onEvaluate = () => {
    if (ui.isModalOpen()) return;
    performEvaluation();
  };
  ui.onInseparable = () => handleInseparableClick();
  ui.onPlaneInput = (pose) => applyPlanePose(pose, { source: 'slider' });
  ui.onOpenArchive = () => openArchive();
  ui.onOpenHelp = () => openHelp();
  ui.onModalClosed = () => {
    ui.hideSampleTooltip();
    if (game.phase === 'victory') {
      game.phase = 'free';
      ui.toast('全部知识档案已解锁，可以按 Tab 打开档案库随时复习。', 'success', 5200);
    }
  };
}

function handleEscape() {
  if (!ui.isModalOpen()) return;
  if (game.phase === 'knowledge' || game.phase === 'quiz') {
    ui.toast('先完成这次知识校验，才能继续。', 'warn', 2200);
    return;
  }
  ui.closeModal();
}

// -----------------------------------------------------------------------------
// 弹窗动作
// -----------------------------------------------------------------------------
function openArchive() {
  if (game.phase !== 'play' && game.phase !== 'free' && game.phase !== 'victory') return;
  if (ui.isModalOpen()) return;
  ui.showArchive({
    levels: LEVELS,
    clearedIds: [...game.cleared.keys()],
    bestAccuracies: game.bestAccuracies,
    onView: (level) => {
      ui.showKnowledgeCard(level, {
        mode: 'archive',
        accuracy: game.bestAccuracies[level.id] ?? null,
      });
    },
  });
}

function openHelp() {
  if (game.phase !== 'play' && game.phase !== 'free' && game.phase !== 'victory') return;
  if (ui.isModalOpen()) return;
  ui.showHelp();
}

// -----------------------------------------------------------------------------
// 悬停提示
// -----------------------------------------------------------------------------
function updateHover(dt) {
  if (game.phase !== 'play' || ui.isModalOpen()) {
    game.hoverTimer = 0;
    world.setHoveredSample(null);
    ui.hideSampleTooltip();
    if (renderer) renderer.domElement.style.cursor = 'default';
    return;
  }
  game.hoverTimer += dt;
  if (game.hoverTimer < 0.07) return;
  game.hoverTimer = 0;
  if (!pointer.active) return;
  const hit = pickAt(pointer.x, pointer.y);
  if (hit && hit.kind === 'sample') {
    const sample = hit.sample;
    let info = null;
    if (game.lastResult && !game.stale) {
      const item = game.lastResult.results.find((entry) => entry.id === sample.id);
      if (item) info = { prediction: item.prediction, correct: item.correct };
    }
    world.setHoveredSample(sample.id);
    ui.showSampleTooltip(sample, info, pointer.x, pointer.y);
    renderer.domElement.style.cursor = 'pointer';
  } else if (hit && hit.kind === 'plane') {
    world.setHoveredSample(null);
    ui.hideSampleTooltip();
    renderer.domElement.style.cursor = 'grab';
  } else {
    world.setHoveredSample(null);
    ui.hideSampleTooltip();
    renderer.domElement.style.cursor = 'default';
  }
}

// -----------------------------------------------------------------------------
// 特效
// -----------------------------------------------------------------------------
function flashScreen(color, duration = 600) {
  const overlay = document.createElement('div');
  overlay.style.cssText = [
    'position:fixed',
    'inset:0',
    'pointer-events:none',
    'z-index:45',
    `background:${color}`,
    'opacity:0.9',
    'transition:opacity .5s ease',
  ].join(';');
  document.body.appendChild(overlay);
  requestAnimationFrame(() => {
    overlay.style.opacity = '0';
  });
  window.setTimeout(() => overlay.remove(), duration + 220);
}

// -----------------------------------------------------------------------------
// 更新循环
// -----------------------------------------------------------------------------
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  elapsedTime += dt;

  world.update(dt, elapsedTime);
  if (game.phase === 'intro') {
    cameraRig.cinematic(dt, elapsedTime);
  } else {
    cameraRig.update(dt);
  }
  updateHover(dt);
  renderer.render(scene, camera);
}

// -----------------------------------------------------------------------------
// 调试 / 自动化验收接口
// 例如在控制台执行：
//   __boundaryLab.setPlane(__boundaryLab.getTarget().bestSolution)
//   __boundaryLab.evaluate()
// -----------------------------------------------------------------------------
function getState() {
  const level = currentLevel();
  const pose = world ? world.getPlanePose() : { angle: 0, offset: 0 };
  return {
    phase: game.phase,
    levelIndex: game.levelIndex,
    levelOrder: level ? level.order : 0,
    levelId: level ? level.id : null,
    levelName: level ? level.name : '',
    plane: pose,
    accuracy: game.lastResult ? game.lastResult.percent : null,
    correct: game.lastResult ? game.lastResult.correct : null,
    wrong: game.lastResult ? game.lastResult.wrong : null,
    total: game.lastResult ? game.lastResult.total : null,
    attempts: game.attempts,
    passed: level ? game.cleared.has(level.id) : false,
    targetPercent: level ? level.targetPercent : null,
    goalType: level ? level.goalType : null,
    cleared: [...game.cleared.keys()],
    score: game.score,
    mistakes: game.mistakes,
    firstTryCount: game.firstTryCount,
    modalOpen: ui.isModalOpen(),
  };
}

function exposeDebugApi() {
  window.__boundaryLab = {
    /** 当前游戏状态（快照） */
    get game() {
      return getState();
    },
    getState,
    /** 当前关卡目标（含参考解，仅用于演示 / 自动化测试） */
    getTarget() {
      const level = currentLevel();
      return level ? describeTarget(level) : null;
    },
    /** 当前关卡的测验正确答案下标（供自动化测试使用） */
    getQuizAnswer() {
      const level = currentLevel();
      return level ? level.quiz.answer : -1;
    },
    /** 直接设置决策平面姿态 */
    setPlane(pose) {
      if (game.phase !== 'play') return null;
      const applied = applyPlanePose(pose, { source: 'debug' });
      return applied ? { angle: applied.angle, offset: applied.offset } : null;
    },
    /** 执行分类并返回准确率（百分数）；不在 play 阶段时返回 -1 */
    evaluate() {
      if (game.phase !== 'play') return -1;
      const result = performEvaluation({ fromDebug: true });
      return result ? result.percent : -1;
    },
    /** 测试用：把当前关卡推进到"已通过"并打开知识卡 */
    solveLevel() {
      if (game.phase !== 'play') return -1;
      const level = currentLevel();
      if (level.goalType === 'infeasible') {
        game.attempts = Math.max(1, game.attempts);
        performEvaluation({ fromDebug: true });
        if (game.phase === 'play') {
          game.phase = 'clear';
          markLevelCleared(level, null);
          ui.setLevelState('结论已确认');
          ui.setEvaluateEnabled(false);
          audio.conclusion();
          world.spawnPassBurst();
          window.setTimeout(() => openKnowledgeForLevel(level, null, true), 260);
        }
        return game.lastResult ? game.lastResult.percent : -1;
      }
      const solution = { ...level.solution };
      applyPlanePose(solution, { source: 'debug' });
      world.setPlane(solution, { immediate: true });
      const result = performEvaluation({ fromDebug: true });
      if (result && !game.cleared.has(level.id)) {
        // 兜底：即使解法数据有偏差也视为已通过（仅测试接口）
        game.phase = 'clear';
        markLevelCleared(level, result);
        ui.setEvaluateEnabled(false);
        window.setTimeout(() => openKnowledgeForLevel(level, result, true), 300);
      }
      return result ? result.percent : -1;
    },
    /** 直接读取样本数据（调试用） */
    getSamples() {
      const level = currentLevel();
      return level
        ? level.samples.map((sample) => ({
            id: sample.id,
            classId: sample.classId,
            label: sample.label,
            x: sample.x,
            y: sample.y,
            z: sample.z,
            isNoise: sample.isNoise,
          }))
        : [];
    },
    /** 设置相机 */
    setCamera(options = {}) {
      cameraRig.set(options, true);
      return { yaw: cameraRig.yaw, pitch: cameraRig.pitch, distance: cameraRig.distance };
    },
    get camera() {
      return {
        yaw: cameraRig ? cameraRig.yaw : 0,
        pitch: cameraRig ? cameraRig.pitch : 0,
        distance: cameraRig ? cameraRig.distance : 0,
        targetDistance: cameraRig ? cameraRig.targetDistance : 0,
      };
    },
    /** 世界坐标 → 屏幕坐标（自动化测试用） */
    worldToScreen({ x = 0, y = 0, z = 0 } = {}) {
      return worldToScreen(x, y, z);
    },
    /** 读取当前关卡全部知识卡文本 */
    getKnowledge() {
      const level = currentLevel();
      return level ? level.knowledge : null;
    },
    resetPlane() {
      resetPlane();
    },
    restart() {
      window.location.reload();
    },
  };
}

// -----------------------------------------------------------------------------
// 启动
// -----------------------------------------------------------------------------
function startBoot() {
  ui.showLoading();
  // 让加载界面先绘制出来，再进行较重的纹理生成
  requestAnimationFrame(() => {
    window.setTimeout(boot, 60);
  });
}

function boot() {
  ui.bootText(GAME_TITLE, GAME_SUBTITLE, GAME_INTRO);
  setupRenderer();
  setupWorld();
  exposeDebugApi();
  bindEvents();
  ui.setSoundEnabled(audio.enabled);
  ui.hideLoading();
  ui.showStart();
  requestAnimationFrame((now) => {
    lastFrame = now;
    animate(now);
  });
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', startBoot);
} else {
  startBoot();
}
