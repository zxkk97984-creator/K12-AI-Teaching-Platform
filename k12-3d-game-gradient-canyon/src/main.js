// =============================================================================
// 梯度峡谷 · Gradient Canyon —— 游戏主逻辑
//
// 状态机：
//   intro（开场）→ playing（寻找谷底）→ stepping（单步下降动画）
//   → clearing（到达谷底）→ knowledge（知识卡）→ quiz（知识测验）
//   → 下一关 / victory（通关结算）
//   playing → failed（发散 / 太慢 / 局部最优）→ 重试回到 playing
//
// 核心数学：每一步做一次梯度下降
//   参数 ← 参数 − 学习率 × lrScale × 梯度
//   其中梯度用中心差分数值计算，loss = 损失函数值 − 本关全局最小值。
// =============================================================================
import * as THREE from 'three';
import './style.css';
import {
  LEVELS,
  TOTAL_LEVELS,
  evalRawHeight,
  numericGradient,
  findGlobalMin,
} from './data.js';
import { createWorld, CameraRig } from './world.js';
import { UI } from './ui.js';
import { AudioManager } from './audio.js';

const audio = new AudioManager();
const ui = new UI(audio);

let renderer = null;
let scene = null;
let camera = null;
let world = null;
let cameraRig = null;
let raycaster = null;

const pointerNdc = new THREE.Vector2();
const pointer = { x: window.innerWidth / 2, y: window.innerHeight / 2, active: false, inside: false };
const drag = { active: false, moved: 0, startX: 0, startY: 0, lastX: 0, lastY: 0 };
const effects = [];
const focusTarget = new THREE.Vector3(0, 2.6, 0);
const introFocus = new THREE.Vector3(0, 2.6, 0);
const STEP_DURATION = 0.52;
const MAX_SCORE = TOTAL_LEVELS * (100 + 60 + 50);

const game = {
  phase: 'intro',
  levelIndex: 0,
  learningRate: LEVELS[0].defaultLearningRate,
  position: { x: LEVELS[0].start.x, y: LEVELS[0].start.y },
  loss: 0,
  steps: 0,
  history: [],
  passed: new Set(),
  passedIds: [],
  levelResults: [],
  retries: 0,
  levelAttempts: 0,
  quizFirstTry: 0,
  score: 0,
  startTime: 0,
  elapsed: 0,
  animating: null,
  pendingStepResolve: null,
  lastGradient: { gx: 0, gy: 0 },
  lastGradientMag: 0,
  currentLevel: null,
  codexFromVictory: false,
  victoryRendered: false,
  victoryResult: null,
  hoverAccum: 0,
  bootTime: 0,
};

let lastFrame = performance.now();
let chartRedrawAccum = 0;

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
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.domElement.setAttribute('aria-label', '梯度峡谷 3D 损失地形场景');
  container.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.2, 4000);
  camera.position.set(34, 34, 44);
  raycaster = new THREE.Raycaster();
}

/** 预计算每一关的全局最小值与起点损失（决定目标标记、损失换算） */
function prepareLevels() {
  for (const level of LEVELS) {
    const min = findGlobalMin(level);
    level.minValue = min.value;
    level.minX = min.x;
    level.minY = min.y;
    level.startLoss = evalRawHeight(level, level.start.x, level.start.y) - min.value;
    level.bestScore = 100 + 60 + 50;
  }
}

function setupGameObjects() {
  world = createWorld(scene);
  cameraRig = new CameraRig(camera);
  world.setLevel(LEVELS[0]);
  cameraRig.setFocus(introFocus, { instant: true });
  cameraRig.setDistance(54, { instant: true });
  cameraRig.pitch = 0.58;
  cameraRig.yaw = 0.9;
}

function boot() {
  game.bootTime = performance.now();
  ui.showLoading();
  requestAnimationFrame(() => {
    window.setTimeout(() => {
      setupRenderer();
      prepareLevels();
      setupGameObjects();
      exposeDebugApi();
      bindEvents();
      hideLoading();
      ui.showStart();
      lastFrame = performance.now();
      requestAnimationFrame(animate);
    }, 60);
  });
}

function hideLoading() {
  ui.hideLoading();
}

// -----------------------------------------------------------------------------
// 关卡装载
// -----------------------------------------------------------------------------
function getLevel() {
  return LEVELS[game.levelIndex];
}

function loadLevel(index, { keepLearningRate = false } = {}) {
  game.levelIndex = index;
  const level = LEVELS[index];
  game.currentLevel = level;
  game.position = { x: level.start.x, y: level.start.y };
  game.steps = 0;
  game.animating = null;
  game.lastGradient = { gx: 0, gy: 0 };
  game.lastGradientMag = 0;
  game.levelAttempts = 0;
  game.loss = level.startLoss;
  game.history = [{ step: 0, loss: level.startLoss }];
  if (!keepLearningRate) game.learningRate = level.defaultLearningRate;

  world.setLevel(level);
  world.addTrailPoint(level.start.x, level.start.y);
  world.setArrowsVisible(false);
  ballFocus(focusTarget);
  cameraRig.setFocus(focusTarget, { instant: !game.cameraStarted });
  cameraRig.setDistance(46);
  game.cameraStarted = true;

  ui.updateMission({ level, index, passedCount: game.passed.size });
  ui.setLearningRate(game.learningRate);
  refreshHud();
  ui.drawChart({ history: game.history, targetLoss: level.targetLoss, maxSteps: level.maxSteps, startLoss: level.startLoss });
  ui.setStepping(false);
  ui.setStepEnabled(true);
  ui.setNavEnabled(true);
}

function ballFocus(target = new THREE.Vector3()) {
  const ball = world.ball.group.position;
  target.set(ball.x * 0.62, Math.max(2.3, ball.y * 0.7), ball.z * 0.62);
  return target;
}

function refreshHud(delta = null) {
  const level = getLevel();
  ui.updateReadout({
    loss: game.loss,
    delta,
    steps: game.steps,
    maxSteps: level.maxSteps,
    gradientMagnitude: game.lastGradientMag,
    targetLoss: level.targetLoss,
    learningRate: game.learningRate,
  });
}

function refreshGradient() {
  const level = getLevel();
  const { gx, gy } = numericGradient(level, game.position.x, game.position.y);
  game.lastGradient = { gx, gy };
  game.lastGradientMag = Math.hypot(gx, gy);
  return game.lastGradient;
}

function refreshChart() {
  const level = getLevel();
  ui.drawChart({
    history: game.history,
    targetLoss: level.targetLoss,
    maxSteps: level.maxSteps,
    startLoss: level.startLoss,
  });
}

// -----------------------------------------------------------------------------
// 开始游戏
// -----------------------------------------------------------------------------
function startGame() {
  if (game.phase !== 'intro') return;
  audio.ensure();
  audio.success();
  document.activeElement?.blur?.();
  game.phase = 'playing';
  game.startTime = performance.now();
  game.passed.clear();
  game.passedIds = [];
  game.levelResults = [];
  game.retries = 0;
  game.quizFirstTry = 0;
  game.score = 0;
  game.cameraStarted = false;
  ui.hideStart();
  ui.showHud();
  ui.setSoundEnabled(audio.enabled);
  loadLevel(0);
  cameraRig.setDistance(44, { instant: true });
  ui.toast(
    '训练开始：参数球停在起点山坡上。点击「下降一步」或按空格，让它沿梯度的反方向滚向谷底。',
    'info',
    6000,
  );
  window.setTimeout(() => {
    if (game.phase === 'playing' && game.levelIndex === 0 && game.steps === 0) {
      ui.toast('小提示：本关没有陷阱，先把学习率保持默认值，观察损失曲线如何下降。', 'info', 5200);
    }
  }, 3200);
}

// -----------------------------------------------------------------------------
// 单步梯度下降
// -----------------------------------------------------------------------------
function requestStep() {
  if (game.phase !== 'playing' || game.animating) return false;
  const level = getLevel();
  refreshGradient();
  const { gx, gy } = game.lastGradient;
  const magnitude = game.lastGradientMag;
  const scale = game.learningRate * level.lrScale;
  const from = { x: game.position.x, y: game.position.y };
  let to = { x: from.x - scale * gx, y: from.y - scale * gy };
  if (!Number.isFinite(to.x) || !Number.isFinite(to.y)) {
    to = { x: from.x - 1, y: from.y - 1 };
  }
  const targetLoss = evalRawHeight(level, to.x, to.y) - level.minValue;
  game.phase = 'stepping';
  game.animating = {
    from,
    to,
    elapsed: 0,
    duration: STEP_DURATION,
    fromLoss: game.loss,
    targetLoss,
    gx,
    gy,
    magnitude,
    lastTrailT: 0,
  };
  ui.setStepping(true);
  audio.step({ magnitude });
  world.setArrows(gx, gy, true);
  return true;
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function updateStepAnimation(dt) {
  const anim = game.animating;
  if (!anim) return;
  anim.elapsed += dt;
  const t = Math.min(1, anim.elapsed / anim.duration);
  const eased = easeInOutCubic(t);
  const x = anim.from.x + (anim.to.x - anim.from.x) * eased;
  const y = anim.from.y + (anim.to.y - anim.from.y) * eased;
  game.position = { x, y };
  game.loss = evalRawHeight(getLevel(), x, y) - getLevel().minValue;
  world.setBallParam(x, y);
  if (t - anim.lastTrailT > 0.045) {
    anim.lastTrailT = t;
    world.addTrailPoint(x, y);
  }
  if (t >= 1) {
    world.addTrailPoint(anim.to.x, anim.to.y);
    finishStep();
  }
}

function finishStep() {
  const anim = game.animating;
  if (!anim) return;
  const level = getLevel();
  game.animating = null;
  game.phase = 'playing';
  game.position = { x: anim.to.x, y: anim.to.y };
  game.loss = evalRawHeight(level, anim.to.x, anim.to.y) - level.minValue;
  if (!Number.isFinite(game.loss)) game.loss = anim.fromLoss * 4;
  game.steps += 1;
  game.history.push({ step: game.steps, loss: Math.max(0, game.loss) });
  world.setBallParam(game.position.x, game.position.y);
  refreshGradient();
  refreshHud(game.loss - anim.fromLoss);
  refreshChart();
  ui.setStepping(false);

  const resolveStep = game.pendingStepResolve;
  game.pendingStepResolve = null;

  // 1) 到达目标
  if (game.loss <= level.targetLoss) {
    if (resolveStep) resolveStep(publicState());
    handleLevelCleared();
    return;
  }

  // 2) 发散 / 飞出地形
  const outOfBounds =
    Math.abs(game.position.x) > level.bounds * 0.98 || Math.abs(game.position.y) > level.bounds * 0.98;
  const diverged = game.loss > level.startLoss * 2.6 + 0.8;
  if (outOfBounds || diverged) {
    if (resolveStep) resolveStep(publicState());
    handleFail('diverge');
    return;
  }

  // 3) 停在局部最优（梯度接近 0 但没到目标）
  if (game.lastGradientMag < 9e-4) {
    if (resolveStep) resolveStep(publicState());
    handleFail('stuck');
    return;
  }

  // 4) 步数耗尽
  if (game.steps >= level.maxSteps) {
    if (resolveStep) resolveStep(publicState());
    const recent = game.history.slice(-6);
    let increases = 0;
    for (let i = 1; i < recent.length; i += 1) {
      if (recent[i].loss > recent[i - 1].loss + 1e-9) increases += 1;
    }
    handleFail(increases >= 3 ? 'oscillate' : 'slow');
    return;
  }

  if (resolveStep) resolveStep(publicState());

  // 过程中的教学提示
  if (game.loss > anim.fromLoss + 1e-6 && game.steps >= 2) {
    ui.toast('这一步损失反而变大了：学习率可能偏大，球冲过了谷底。试试把学习率调小。', 'warn', 3600);
  } else if (game.loss <= level.targetLoss * 2.4 && game.steps > 2) {
    ui.setMissionState('接近谷底，再走一步');
  }
}

// -----------------------------------------------------------------------------
// 关卡通过 / 失败
// -----------------------------------------------------------------------------
function handleLevelCleared({ instant = false } = {}) {
  const level = getLevel();
  game.phase = 'clearing';
  ui.setStepping(false);
  ui.setStepEnabled(false);
  world.setArrowsVisible(false);
  refreshGradient();
  refreshHud();
  audio.success();
  flashScreen('rgba(93, 242, 214, 0.28)', 620);
  spawnSuccessRings();
  ui.setMissionState('已到达谷底');

  const show = () => {
    if (game.phase !== 'clearing') return;
    game.phase = 'knowledge';
    ui.showKnowledge(level, {
      mode: 'level',
      extraStats: [
        ['本关步数', `${game.steps} / ${level.maxSteps}`],
        ['使用学习率', game.learningRate.toFixed(2)],
        ['剩余步数', String(Math.max(0, level.maxSteps - game.steps))],
        ['知识卡', '已解锁'],
      ],
      onPrimary: () => showQuiz(level),
    });
  };
  if (instant) show();
  else window.setTimeout(show, 760);
}

function showQuiz(level) {
  game.phase = 'quiz';
  ui.showQuiz(level, {
    onSolved: (firstTry) => completeLevel(level, firstTry),
  });
}

function completeLevel(level, firstTry) {
  const stepBonus = Math.max(0, Math.min(60, (level.maxSteps - game.steps) * 2));
  const quizBonus = firstTry ? 50 : 20;
  if (firstTry) game.quizFirstTry += 1;
  const gained = 100 + stepBonus + quizBonus;
  game.score += gained;
  game.passed.add(level.id);
  game.passedIds = [...game.passed];
  game.levelResults.push({
    id: level.id,
    index: level.index,
    steps: game.steps,
    learningRate: game.learningRate,
    firstTry,
    gained,
  });
  ui.closeModal();
  ui.toast(
    `「${level.name}」通过！本关获得 ${gained} 分（步数奖励 ${stepBonus}，测验 ${firstTry ? '一次答对 +50' : '答对 +20'}）。`,
    'success',
    4200,
  );

  if (game.levelIndex + 1 >= TOTAL_LEVELS) {
    window.setTimeout(() => showVictory(), 620);
    return;
  }
  window.setTimeout(() => {
    const nextIndex = game.levelIndex + 1;
    loadLevel(nextIndex);
    const next = LEVELS[nextIndex];
    game.phase = 'playing';
    ui.toast(`第 ${next.index} 关：${next.name} —— ${next.clue}`, 'info', 7200);
    audio.click();
  }, 620);
}

function handleFail(reasonKey) {
  if (game.phase === 'failed') return;
  game.phase = 'failed';
  game.retries += 1;
  game.levelAttempts += 1;
  ui.setStepping(false);
  ui.setStepEnabled(false);
  world.setArrowsVisible(false);
  ui.setMissionState('训练中断');
  if (reasonKey === 'diverge') {
    audio.alarm();
    flashScreen('rgba(255, 96, 72, 0.42)', 720);
    spawnFailRing();
  } else if (reasonKey === 'stuck') {
    audio.warn();
    flashScreen('rgba(255, 196, 107, 0.26)', 520);
  } else {
    audio.warn();
  }
  const level = getLevel();
  window.setTimeout(() => {
    ui.showLevelFail({
      reasonKey,
      level,
      steps: game.steps,
      maxSteps: level.maxSteps,
      loss: Math.max(0, game.loss),
      learningRate: game.learningRate,
      attempt: game.levelAttempts,
      onRetry: () => retryLevel(reasonKey),
    });
  }, reasonKey === 'diverge' ? 520 : 260);
}

function retryLevel(reasonKey) {
  const level = getLevel();
  game.phase = 'playing';
  game.animating = null;
  game.position = { x: level.start.x, y: level.start.y };
  game.loss = level.startLoss;
  game.steps = 0;
  game.history = [{ step: 0, loss: level.startLoss }];
  world.setLevel(level);
  world.addTrailPoint(level.start.x, level.start.y);
  ui.closeModal();
  ui.setStepping(false);
  ui.setStepEnabled(true);
  ui.setMissionState(level.stateLabel);
  ballFocus(focusTarget);
  cameraRig.setFocus(focusTarget);
  refreshGradient();
  refreshHud();
  refreshChart();
  world.setArrows(game.lastGradient.gx, game.lastGradient.gy, true);
  audio.click();
  const advice = {
    diverge: '学习率已经调小了吗？这次让球走得稳一点。',
    oscillate: '学习率再调小一点，注意损失曲线的变化。',
    slow: '学习率可以适当调大，但不要一下调太多。',
    stuck: '学习率调大后重试，让球越过浅坑。',
  }[reasonKey];
  ui.toast(`重试第 ${level.index} 关。${advice || ''}`, 'info', 4200);
}

// -----------------------------------------------------------------------------
// 通关结算
// -----------------------------------------------------------------------------
function buildVictoryResult() {
  const totalSteps = game.levelResults.reduce((sum, item) => sum + item.steps, 0);
  const averageSteps = totalSteps / Math.max(1, game.levelResults.length);
  const elapsed = performance.now() - game.startTime;
  const ratio = game.score / MAX_SCORE;
  let rank = 'C';
  let rankLabel = '初次训练者';
  if (ratio >= 0.84) {
    rank = 'S';
    rankLabel = '梯度大师';
  } else if (ratio >= 0.7) {
    rank = 'A';
    rankLabel = '调参高手';
  } else if (ratio >= 0.52) {
    rank = 'B';
    rankLabel = '合格训练员';
  }
  return {
    rank,
    rankLabel,
    score: game.score,
    maxScore: MAX_SCORE,
    timeMs: elapsed,
    totalSteps,
    averageSteps,
    firstTryCount: game.quizFirstTry,
    retries: game.retries,
    passedCount: game.passed.size,
  };
}

function renderVictoryModal() {
  const result = game.victoryResult;
  ui.showVictory({
    ...result,
    onRestart: () => window.location.reload(),
    onCodex: () => {
      game.codexFromVictory = true;
      openCodex();
    },
  });
}

function showVictory() {
  game.phase = 'victory';
  game.victoryRendered = true;
  game.victoryResult = buildVictoryResult();
  audio.victory();
  flashScreen('rgba(255, 224, 150, 0.4)', 1000);
  cameraRig.setFocus(new THREE.Vector3(0, 2.8, 0), { instant: true });
  cameraRig.setDistance(64, { instant: true });
  spawnVictoryBurst();
  ui.setMissionState('训练完成');
  renderVictoryModal();
}

// -----------------------------------------------------------------------------
// 弹窗动作
// -----------------------------------------------------------------------------
function openCodex() {
  const level = getLevel();
  if (game.phase === 'playing' || game.phase === 'stepping') {
    game.phase = 'modal';
    game.modalReturnPhase = 'playing';
  } else if (game.phase === 'victory') {
    game.codexFromVictory = true;
  } else if (game.phase !== 'modal') {
    return;
  }
  ui.showCodex({
    passedIds: game.passedIds,
    onView: (codexLevel) => {
      ui.showKnowledge(codexLevel, { mode: 'codex', onClose: () => ui.closeModal() });
    },
  });
  void level;
}

function openHelp() {
  if (game.phase !== 'playing') return;
  game.phase = 'modal';
  game.modalReturnPhase = 'playing';
  ui.showHelp({ level: getLevel() });
}

function handleModalClosed() {
  if (game.phase === 'modal') {
    game.phase = game.modalReturnPhase || 'playing';
    game.modalReturnPhase = null;
    if (game.phase === 'playing') {
      const level = getLevel();
      ui.setMissionState(level.stateLabel);
    }
  } else if (game.phase === 'victory' && game.codexFromVictory) {
    game.codexFromVictory = false;
    renderVictoryModal();
  }
}

function handleEscape() {
  if (!ui.isModalOpen()) return;
  if (game.phase === 'modal') {
    ui.closeModal();
    return;
  }
  if (game.phase === 'knowledge' || game.phase === 'quiz') {
    ui.toast('先完成这一步：看完知识卡并答对测验，就能进入下一关。', 'warn', 2600);
    return;
  }
  if (game.phase === 'failed' || game.phase === 'victory') {
    // 失败 / 结算面板需要玩家明确选择，不响应 Esc
    return;
  }
}

// -----------------------------------------------------------------------------
// 特效
// -----------------------------------------------------------------------------
function spawnRing(worldPosition, options = {}) {
  const {
    color = 0x5df2d6,
    startRadius = 0.7,
    endRadius = 4.6,
    duration = 1.0,
    opacity = 0.85,
    vertical = false,
  } = options;
  const geometry = new THREE.RingGeometry(0.86, 1, 80);
  const material = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(worldPosition);
  if (!vertical) mesh.rotation.x = -Math.PI / 2;
  else mesh.lookAt(camera.position);
  scene.add(mesh);
  effects.push({ mesh, kind: 'ring', life: 0, duration, startRadius, endRadius, baseOpacity: opacity });
}

function spawnSuccessRings() {
  const ballPos = world.ball.group.position.clone();
  const surface = ballPos.clone();
  surface.y = world.surfaceWorldY(game.position.x, game.position.y) + 0.08;
  spawnRing(surface, { color: 0x6dffe0, startRadius: 0.8, endRadius: 5.2, duration: 1.15, opacity: 0.9 });
  window.setTimeout(() => {
    spawnRing(surface, { color: 0x9ffcf0, startRadius: 0.6, endRadius: 7.0, duration: 1.2, opacity: 0.7 });
  }, 140);
  spawnRing(ballPos, { color: 0xffffff, startRadius: 0.4, endRadius: 2.6, duration: 0.8, opacity: 0.8, vertical: true });
}

function spawnFailRing() {
  const surface = new THREE.Vector3(game.position.x, world.surfaceWorldY(game.position.x, game.position.y) + 0.08, -game.position.y);
  spawnRing(surface, { color: 0xff6b6b, startRadius: 0.6, endRadius: 5.6, duration: 0.9, opacity: 0.8 });
}

function spawnVictoryBurst() {
  const center = new THREE.Vector3(0, world.surfaceWorldY(0, 0) + 0.1, 0);
  const colors = [0x5df2d6, 0xffc46b, 0x9f8bff, 0x6dffe0];
  for (let i = 0; i < 4; i += 1) {
    window.setTimeout(() => {
      spawnRing(center, {
        color: colors[i % colors.length],
        startRadius: 1 + i * 0.6,
        endRadius: 12 + i * 2,
        duration: 1.6 + i * 0.2,
        opacity: 0.65,
      });
    }, i * 160);
  }
}

function flashScreen(color, duration = 600) {
  const overlay = document.createElement('div');
  overlay.style.cssText = [
    'position:fixed',
    'inset:0',
    'pointer-events:none',
    'z-index:45',
    `background:${color}`,
    'opacity:0.9',
    'transition:opacity .45s ease',
  ].join(';');
  document.body.appendChild(overlay);
  requestAnimationFrame(() => {
    overlay.style.opacity = '0';
  });
  window.setTimeout(() => overlay.remove(), duration + 240);
}

function updateEffects(dt) {
  for (let i = effects.length - 1; i >= 0; i -= 1) {
    const effect = effects[i];
    effect.life += dt;
    const progress = effect.life / effect.duration;
    if (progress >= 1) {
      scene.remove(effect.mesh);
      effect.mesh.geometry.dispose();
      effect.mesh.material.dispose();
      effects.splice(i, 1);
      continue;
    }
    const radius = effect.startRadius + (effect.endRadius - effect.startRadius) * progress;
    effect.mesh.scale.setScalar(radius);
    effect.mesh.material.opacity = effect.baseOpacity * (1 - progress) * (1 - progress);
  }
}

// -----------------------------------------------------------------------------
// 输入事件
// -----------------------------------------------------------------------------
function bindEvents() {
  const dom = renderer.domElement;

  window.addEventListener('keydown', (event) => {
    audio.ensure();
    if (event.repeat) {
      if (event.code === 'Space') event.preventDefault();
      return;
    }
    if (event.code === 'Tab') {
      event.preventDefault();
      if (game.phase === 'intro') return;
      if (ui.isModalOpen()) {
        if (game.phase === 'modal') ui.closeModal();
        return;
      }
      if (game.phase === 'playing' || game.phase === 'victory') openCodex();
      return;
    }
    if (event.code === 'Escape') {
      handleEscape();
      return;
    }
    if (event.code === 'KeyH') {
      if (game.phase === 'playing') openHelp();
      return;
    }
    if (game.phase === 'intro') {
      if (event.code === 'Space' || event.code === 'Enter') {
        event.preventDefault();
        startGame();
      }
      return;
    }
    if (game.phase === 'playing') {
      if (event.code === 'Space') {
        event.preventDefault();
        requestStep();
        return;
      }
      if (event.code === 'KeyR') {
        event.preventDefault();
        if (game.steps > 0) retryLevel('manual');
        return;
      }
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
    if (game.phase === 'playing' || game.phase === 'stepping' || game.phase === 'knowledge') {
      cameraRig.rotate(dx, dy);
    }
  });

  window.addEventListener('pointerup', () => {
    drag.active = false;
  });

  dom.addEventListener(
    'wheel',
    (event) => {
      if (game.phase === 'intro') return;
      event.preventDefault();
      cameraRig.zoom(event.deltaY);
    },
    { passive: false },
  );

  window.addEventListener('resize', () => {
    if (!renderer || !camera) return;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    refreshChart();
  });

  dom.addEventListener('pointerleave', () => {
    pointer.inside = false;
    ui.hideTooltip();
  });
  dom.addEventListener('pointerenter', () => {
    pointer.inside = true;
  });

  ui.onStart = () => startGame();
  ui.onStep = () => requestStep();
  ui.onLearningRate = (value) => {
    game.learningRate = value;
    refreshHud();
  };
  ui.onReset = () => {
    if (game.phase === 'playing' && game.steps > 0) retryLevel('manual');
  };
  ui.onOpenCodex = () => openCodex();
  ui.onOpenHelp = () => openHelp();
  ui.onModalClosed = () => handleModalClosed();
}

// -----------------------------------------------------------------------------
// 悬停拾取
// -----------------------------------------------------------------------------
function pickTerrain(clientX, clientY) {
  if (!renderer || !world) return null;
  const rect = renderer.domElement.getBoundingClientRect();
  pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointerNdc, camera);
  return world.pick(raycaster);
}

function updateHover(dt) {
  game.hoverAccum += dt;
  if (game.hoverAccum < 0.1) return;
  game.hoverAccum = 0;
  if (game.phase !== 'playing' || drag.active || !pointer.active) {
    ui.hideTooltip();
    return;
  }
  const hit = pickTerrain(pointer.x, pointer.y);
  if (!hit) {
    ui.hideTooltip();
    return;
  }
  const level = getLevel();
  ui.showTooltip({
    paramX: hit.x,
    paramY: hit.y,
    loss: Math.max(0, hit.loss),
    isSafe: hit.loss <= level.targetLoss,
    screenX: pointer.x,
    screenY: pointer.y,
  });
}

// -----------------------------------------------------------------------------
// 主循环
// -----------------------------------------------------------------------------
function animate(now) {
  requestAnimationFrame(animate);
  const rawDt = (now - lastFrame) / 1000;
  const dt = Math.min(0.05, rawDt);
  lastFrame = now;
  game.elapsed += dt;

  if (!world) return;

  world.update(dt, game.elapsed);

  if (game.phase === 'intro') {
    cameraRig.setFocus(introFocus);
    cameraRig.update(dt, { cinematic: true });
    updateEffects(dt);
    renderer.render(scene, camera);
    return;
  }

  // 下降动画按真实时间推进（即使帧率较低，一步动画也保持在约 0.5 秒）
  if (game.animating) updateStepAnimation(Math.min(0.25, Math.max(0.001, rawDt)));

  // 相机焦点：在参数球与地形中心之间取一个偏球的位置，兼顾全局地形与小球
  if (game.phase === 'victory') {
    cameraRig.setFocus(new THREE.Vector3(0, 2.8, 0));
    cameraRig.update(dt);
  } else {
    ballFocus(focusTarget);
    cameraRig.setFocus(focusTarget);
    cameraRig.update(dt);
  }

  // 梯度箭头：只在可操作/下降动画时显示
  if (game.phase === 'playing' || game.phase === 'stepping') {
    refreshGradient();
    world.setArrows(game.lastGradient.gx, game.lastGradient.gy, true);
  } else {
    world.setArrowsVisible(false);
  }

  updateHover(dt);
  updateEffects(dt);
  void chartRedrawAccum;

  renderer.render(scene, camera);
}

// -----------------------------------------------------------------------------
// 调试 / 自动化验收接口
// -----------------------------------------------------------------------------
function publicState() {
  const level = getLevel();
  return {
    phase: game.phase,
    levelIndex: game.levelIndex,
    levelId: level.id,
    levelName: level.name,
    concept: level.concept,
    loss: Number(game.loss.toFixed(6)),
    steps: game.steps,
    maxSteps: level.maxSteps,
    targetLoss: level.targetLoss,
    learningRate: game.learningRate,
    position: { x: Number(game.position.x.toFixed(5)), y: Number(game.position.y.toFixed(5)) },
    gradient: { gx: game.lastGradient.gx, gy: game.lastGradient.gy, magnitude: game.lastGradientMag },
    passed: [...game.passed],
    score: game.score,
    retries: game.retries,
    quizFirstTry: game.quizFirstTry,
    historyLength: game.history.length,
    isAnimating: Boolean(game.animating),
  };
}

function exposeDebugApi() {
  window.__gradientCanyon = {
    get state() {
      return publicState();
    },
    get phase() {
      return game.phase;
    },
    get levelIndex() {
      return game.levelIndex;
    },
    get levelCount() {
      return TOTAL_LEVELS;
    },
    get level() {
      const level = getLevel();
      return {
        id: level.id,
        index: level.index,
        name: level.name,
        concept: level.concept,
        targetLoss: level.targetLoss,
        maxSteps: level.maxSteps,
        defaultLearningRate: level.defaultLearningRate,
        start: { ...level.start },
        formulaText: level.formulaText,
        quiz: {
          question: level.quiz.question,
          options: [...level.quiz.options],
          answer: level.quiz.answer,
        },
      };
    },
    get quizAnswer() {
      return getLevel().quiz.answer;
    },
    get quizOptions() {
      return [...getLevel().quiz.options];
    },
    get learningRate() {
      return game.learningRate;
    },
    get loss() {
      return game.loss;
    },
    get steps() {
      return game.steps;
    },
    get position() {
      return { ...game.position };
    },
    get passedIds() {
      return [...game.passed];
    },
    get score() {
      return game.score;
    },
    get cameraYaw() {
      return cameraRig ? cameraRig.yaw : 0;
    },
    get cameraDistance() {
      return cameraRig ? cameraRig.distance : 0;
    },
    get isAnimating() {
      return Boolean(game.animating);
    },
    get history() {
      return game.history.map((point) => ({ ...point }));
    },
    getAngles() {
      return { yaw: cameraRig ? cameraRig.yaw : 0, pitch: cameraRig ? cameraRig.pitch : 0 };
    },
    getCamera() {
      return {
        yaw: cameraRig ? cameraRig.yaw : 0,
        pitch: cameraRig ? cameraRig.pitch : 0,
        distance: cameraRig ? cameraRig.distance : 0,
      };
    },
    setCamera({ yaw, pitch, distance } = {}) {
      if (!cameraRig) return false;
      cameraRig.setPose({ yaw, pitch, distance });
      return true;
    },
    setLearningRate(value) {
      if (game.phase !== 'playing' && game.phase !== 'stepping') return false;
      const numeric = Number(value);
      if (!Number.isFinite(numeric)) return false;
      game.learningRate = Math.max(0.01, Math.min(1, Math.round(numeric * 100) / 100));
      ui.setLearningRate(game.learningRate);
      refreshHud();
      return game.learningRate;
    },
    stepOnce() {
      return new Promise((resolve) => {
        if (game.phase !== 'playing' || game.animating) {
          resolve(publicState());
          return;
        }
        game.pendingStepResolve = (state) => resolve(state);
        requestStep();
        // 保险：若动画因页面不可见等原因未推进，最多 6 秒后返回当前状态
        window.setTimeout(() => {
          if (game.pendingStepResolve) {
            const pending = game.pendingStepResolve;
            game.pendingStepResolve = null;
            pending(publicState());
          }
        }, 6000);
      });
    },
    solveLevel() {
      if (game.phase !== 'playing') return false;
      const level = getLevel();
      game.animating = null;
      game.position = { x: level.minX, y: level.minY };
      game.loss = 0;
      game.steps += 1;
      game.history.push({ step: game.steps, loss: 0 });
      world.setBallParam(game.position.x, game.position.y);
      world.addTrailPoint(game.position.x, game.position.y);
      refreshGradient();
      refreshHud(0);
      refreshChart();
      handleLevelCleared({ instant: true });
      return true;
    },
    resetLevel() {
      if (game.phase !== 'playing') return false;
      retryLevel('manual');
      return true;
    },
    gotoLevel(index) {
      const target = Number(index);
      if (!Number.isInteger(target) || target < 0 || target >= TOTAL_LEVELS) return false;
      if (game.phase === 'intro') {
        game.phase = 'playing';
        game.startTime = performance.now();
        ui.hideStart();
        ui.showHud();
      }
      if (ui.isModalOpen()) ui.closeModal();
      game.cameraStarted = false;
      loadLevel(target);
      game.phase = 'playing';
      return true;
    },
    getTerrainLoss(x, y) {
      const level = getLevel();
      return evalRawHeight(level, Number(x), Number(y)) - level.minValue;
    },
    getTerrainHeight(x, y) {
      return evalRawHeight(getLevel(), Number(x), Number(y));
    },
    getGlobalMin() {
      const level = getLevel();
      return { x: level.minX, y: level.minY, value: level.minValue };
    },
    getChartData() {
      return {
        history: game.history.map((point) => ({ ...point })),
        targetLoss: getLevel().targetLoss,
        maxSteps: getLevel().maxSteps,
      };
    },
    getArrowState() {
      return world ? world.getArrowState() : null;
    },
  };
}

// -----------------------------------------------------------------------------
// 启动
// -----------------------------------------------------------------------------
if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
