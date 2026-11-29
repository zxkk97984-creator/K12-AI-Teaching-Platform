// =============================================================================
// 《逻辑工坊 · Logic Forge》游戏主逻辑
// 状态机：intro（开场）→ play（连线）→ testing（通电测试）→
//        knowledge（知识卡）→ quiz（测验）→ … → victory（通关）
// 核心交互：点击输出端口 → 点击输入端口建立数据线；点击开关切换 0/1。
// =============================================================================
import * as THREE from 'three';
import './style.css';
import { LEVELS, GATE_TYPES } from './data.js';
import { Circuit } from './logic.js';
import { WorkshopWorld } from './world.js';
import { CameraRig } from './world.js';
import { UI } from './ui.js';
import { AudioManager } from './audio.js';

const audio = new AudioManager();
const ui = new UI(audio);

let renderer = null;
let scene = null;
let camera = null;
let world = null;
let circuit = null;
let raycaster = null;
const pointerNdc = new THREE.Vector2();

const game = {
  phase: 'intro',
  levelIndex: 0,
  selectedPort: null,
  hoveredPortId: null,
  hoveredInfo: null,
  mistakes: 0,
  score: 0,
  startTime: 0,
  elapsed: 0,
  tested: false,
  checkResult: null,
  testTimer: 0,
  testRows: [],
  testResult: null,
  pointer: { x: window.innerWidth / 2, y: window.innerHeight / 2, active: false },
  drag: { active: false, moved: 0, startX: 0, startY: 0, lastX: 0, lastY: 0, startTime: 0 },
  hoverTimer: 0,
  toastGuard: 0,
};

const KEY_TOGGLE = new Set(['Space', 'Enter']);

// -----------------------------------------------------------------------------
// 初始化
// -----------------------------------------------------------------------------
function setupRenderer() {
  const container = document.getElementById('scene-container');
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.domElement.setAttribute('aria-label', '逻辑电路 3D 场景');
  container.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x02040a);
  camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.5, 1400);
  raycaster = new THREE.Raycaster();
}

function setupWorld() {
  world = new WorkshopWorld(scene);
  world.setCamera(camera);
  cameraRig = new CameraRig(camera);
  // 让世界使用同一个相机控制
  world.cameraRig = cameraRig;
  cameraRig.update(0, true);
}

let cameraRig = null;

function boot() {
  ui.bootText();
  setupRenderer();
  setupWorld();
  bindEvents();
  exposeDebugApi();
  ui.hideLoading();
  ui.showStart();
  requestAnimationFrame(animate);
}

// -----------------------------------------------------------------------------
// 关卡加载
// -----------------------------------------------------------------------------
function currentLevel() {
  return LEVELS[game.levelIndex];
}

function loadLevel(index) {
  game.levelIndex = index;
  const level = currentLevel();
  circuit = new Circuit(level);
  world.buildLevel(level);
  world.clearWires();
  game.selectedPort = null;
  game.hoveredPortId = null;
  game.tested = false;
  game.checkResult = null;
  game.testTimer = 0;
  game.testRows = [];

  ui.updateMission(level, index, LEVELS.length);
  ui.showConnectionHint(level.kind === 'binary' ? '点击位开关，组成目标二进制数' : '先点击青色输出端口，再点击琥珀色输入端口');
  refreshCircuitVisuals();
}

/** 根据当前电路状态刷新 3D 与 HUD */
function refreshCircuitVisuals(override = null) {
  if (!circuit) return;
  const level = currentLevel();
  const result = circuit.evaluate(override);
  for (const [gateId, value] of Object.entries(result.gateValues)) {
    world.setGateOutput(gateId, value === 1);
  }
  for (const [bulbId, value] of Object.entries(result.bulbValues)) {
    world.setBulbState(bulbId, value === 1);
  }
  for (const [switchId, value] of Object.entries(result.inputs)) {
    world.setSwitchState(switchId, value === 1);
  }
  if (level.kind === 'binary') {
    world.updateMonitor(circuit.binaryString(), circuit.binaryValue());
  }

  ui.updateSwitches(level, result.inputs);
  ui.updateTruthTable(level, game.checkResult, game.tested, result.inputs);

  const bulbList = Object.entries(result.bulbValues).map(([id, value]) => ({ id, on: value === 1 }));
  const selected = game.selectedPort ? world.getPort(game.selectedPort) : null;
  ui.updateWorkshopStatus({ wires: circuit.wireCount(), bulbs: bulbList, selected });
  if (!game.selectedPort) ui.hideConnectionHint();
  world.setHoveredPort(game.hoveredPortId);
  world.setSelection(game.selectedPort);
}

/** 只更新灯泡/门的视觉（测试动画用，不刷新 HUD 真值表） */
function applyCircuitVisuals(result) {
  for (const [gateId, value] of Object.entries(result.gateValues)) {
    world.setGateOutput(gateId, value === 1);
  }
  for (const [bulbId, value] of Object.entries(result.bulbValues)) {
    world.setBulbState(bulbId, value === 1);
  }
}

// -----------------------------------------------------------------------------
// 事件绑定
// -----------------------------------------------------------------------------
function bindEvents() {
  const dom = renderer.domElement;

  window.addEventListener('keydown', (event) => {
    audio.ensure();
    if (game.phase === 'intro') {
      if (event.code === 'Enter' || event.code === 'Space') {
        event.preventDefault();
        startGame();
      }
      return;
    }
    if (event.code === 'Space') {
      event.preventDefault();
      runTest();
      return;
    }
    switch (event.code) {
      case 'KeyR':
        event.preventDefault();
        resetWires();
        break;
      case 'Tab':
        event.preventDefault();
        openCodex();
        break;
      case 'KeyH':
        event.preventDefault();
        openHelp();
        break;
      case 'Escape':
        if (ui.isModalOpen() && game.phase !== 'knowledge' && game.phase !== 'quiz') ui.closeModal();
        break;
      default:
        break;
    }
  });

  dom.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    audio.ensure();
    game.drag.active = true;
    game.drag.moved = 0;
    game.drag.startX = event.clientX;
    game.drag.startY = event.clientY;
    game.drag.lastX = event.clientX;
    game.drag.lastY = event.clientY;
    game.drag.startTime = performance.now();
    if (dom.setPointerCapture) {
      try {
        dom.setPointerCapture(event.pointerId);
      } catch (error) {
        /* ignore */
      }
    }
  });

  window.addEventListener('pointermove', (event) => {
    game.pointer.x = event.clientX;
    game.pointer.y = event.clientY;
    game.pointer.active = true;
    if (!game.drag.active) return;
    const dx = event.clientX - game.drag.lastX;
    const dy = event.clientY - game.drag.lastY;
    game.drag.lastX = event.clientX;
    game.drag.lastY = event.clientY;
    game.drag.moved += Math.abs(dx) + Math.abs(dy);
    if (game.phase === 'play' || game.phase === 'intro') cameraRig.rotate(dx, dy);
  });

  window.addEventListener('pointerup', (event) => {
    if (!game.drag.active) return;
    game.drag.active = false;
    const distance = Math.abs(event.clientX - game.drag.startX) + Math.abs(event.clientY - game.drag.startY);
    const duration = performance.now() - game.drag.startTime;
    if (distance < 6 && duration < 600 && game.phase === 'play') {
      handleClick(event.clientX, event.clientY);
    }
  });

  dom.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      if (game.phase === 'play' || game.phase === 'intro') cameraRig.zoom(event.deltaY);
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

  ui.onStart = () => startGame();
  ui.onOpenCodex = () => openCodex();
  ui.onOpenHelp = () => openHelp();
  ui.onTest = () => runTest();
  ui.onReset = () => resetWires();
  ui.onTip = () => showTip();
  ui.onToggleSwitch = (id) => toggleSwitch(id);
  ui.onModalClosed = () => {
    if (game.phase === 'modal' || game.phase === 'victory') game.phase = 'play';
  };
}

// -----------------------------------------------------------------------------
// 拾取与点击
// -----------------------------------------------------------------------------
function pickAt(clientX, clientY) {
  if (!renderer || !world) return null;
  const rect = renderer.domElement.getBoundingClientRect();
  pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointerNdc, camera);
  const hits = raycaster.intersectObjects(world.pickables, false);
  return hits.length ? hits[0].object : null;
}

function handleClick(clientX, clientY) {
  const object = pickAt(clientX, clientY);
  if (!object) {
    clearSelection();
    return;
  }
  const data = object.userData || {};
  if (data.kind === 'port') {
    handlePortClick(data.portId);
  } else if (data.kind === 'switch') {
    toggleSwitch(data.switchId);
  } else if (data.kind === 'wire') {
    disconnectWire(data.targetPort);
  } else if (data.kind === 'bulb') {
    audio.click();
    const level = currentLevel();
    const bulb = (level.bulbs || []).find((item) => item.id === data.bulbId);
    const value = circuit.evaluate().bulbValues[data.bulbId] || 0;
    ui.toast(`${bulb ? bulb.label : '灯泡'} 当前收到信号 ${value}：${value ? '通电，灯亮' : '没有信号，灯灭'}。输入为 1 时灯泡就会亮起。`, 'info', 4200);
  } else if (data.kind === 'gate') {
    audio.click();
    const level = currentLevel();
    const gate = (level.gates || []).find((item) => item.id === data.gateId);
    if (gate) {
      const type = GATE_TYPES[gate.type];
      ui.toast(`${type.name}（${type.key}）：${describeGate(type.key)}`, 'info', 4600);
    }
  }
}

function describeGate(key) {
  switch (key) {
    case 'AND':
      return '只有两个输入都是 1，输出才是 1。';
    case 'OR':
      return '只要有一个输入是 1，输出就是 1。';
    case 'NOT':
      return '输出与输入相反：1 变 0，0 变 1。';
    case 'XOR':
      return '两个输入不同时输出 1，相同时输出 0。';
    case 'NAND':
      return '先做与运算再取反：两个输入都为 1 时输出 0，否则输出 1。';
    default:
      return '';
  }
}

function clearSelection() {
  if (!game.selectedPort) return;
  game.selectedPort = null;
  audio.click();
  refreshCircuitVisuals();
}

function handlePortClick(portId) {
  const port = world.getPort(portId);
  if (!port) return;

  if (port.kind === 'output') {
    if (game.selectedPort === portId) {
      game.selectedPort = null;
      audio.click();
    } else {
      game.selectedPort = portId;
      audio.blip();
      ui.showConnectionHint(`已选择「${port.label}」输出，请点击目标输入端口`, false);
    }
    world.setSelection(game.selectedPort);
    return;
  }

  // 输入端口
  if (!game.selectedPort) {
    if (circuit.hasWire(portId)) {
      disconnectWire(portId);
      return;
    }
    audio.warn();
    ui.toast('请先点击左侧的青色输出端口，再点击这个输入端口。', 'warn', 3200);
    return;
  }

  const source = game.selectedPort;
  const result = circuit.connect(source, portId);
  if (!result.ok) {
    audio.wrong();
    ui.toast(result.error, 'warn', 3200);
    return;
  }
  game.selectedPort = null;
  game.tested = false;
  game.checkResult = null;
  world.syncWires(circuit);
  audio.connect();
  refreshCircuitVisuals();
  ui.showConnectionHint('数据线已连接 ✓');
  window.setTimeout(() => {
    if (game.phase === 'play' && !game.selectedPort) ui.hideConnectionHint();
  }, 1400);
}

function disconnectWire(targetPort) {
  if (!circuit.disconnect(targetPort)) return;
  world.syncWires(circuit);
  game.tested = false;
  game.checkResult = null;
  audio.click();
  refreshCircuitVisuals();
  ui.toast('已断开这根数据线。', 'info', 2000);
}

function toggleSwitch(id) {
  if (game.phase !== 'play') return;
  circuit.toggleInput(id);
  game.tested = false;
  game.checkResult = null;
  audio.click();
  refreshCircuitVisuals();
}

// -----------------------------------------------------------------------------
// 悬停提示
// -----------------------------------------------------------------------------
function updateHover() {
  if (game.phase !== 'play') {
    ui.hideTooltip();
    return;
  }
  if (!game.pointer.active) return;
  const object = pickAt(game.pointer.x, game.pointer.y);
  if (!object) {
    game.hoveredPortId = null;
    world.setHoveredPort(null);
    world.setSelection(game.selectedPort);
    ui.hideTooltip();
    return;
  }
  const data = object.userData || {};
  if (data.kind === 'port') {
    const port = world.getPort(data.portId);
    if (!port) return;
    game.hoveredPortId = data.portId;
    world.setHoveredPort(data.portId);
    world.setSelection(game.selectedPort);
    ui.showTooltip(
      [port.label, port.kind === 'output' ? '输出端口 · 点击开始连线' : '输入端口 · 点击接收数据', portValue(port.id) === null ? '尚未接线' : `当前信号：${portValue(port.id)}`],
      game.pointer.x,
      game.pointer.y,
    );
  } else if (data.kind === 'switch') {
    game.hoveredPortId = null;
    world.setHoveredPort(null);
    world.setSelection(game.selectedPort);
    const level = currentLevel();
    const sw = (level.switches || []).find((item) => item.id === data.switchId);
    ui.showTooltip([`开关 ${sw ? sw.label : ''}`, `当前值：${circuit.getInput(data.switchId)}`, '点击切换 0 / 1'], game.pointer.x, game.pointer.y);
  } else if (data.kind === 'wire') {
    game.hoveredPortId = null;
    world.setSelection(game.selectedPort);
    ui.showTooltip(['数据线', '点击可断开'], game.pointer.x, game.pointer.y);
  } else {
    game.hoveredPortId = null;
    world.setHoveredPort(null);
    world.setSelection(game.selectedPort);
    ui.hideTooltip();
  }
}

function portValue(portId) {
  const result = circuit.evaluate();
  if (portId.endsWith(':out')) {
    const gateId = portId.split(':')[0];
    return result.gateValues[gateId] || 0;
  }
  if (Object.prototype.hasOwnProperty.call(result.inputs, portId)) {
    return result.inputs[portId] || 0;
  }
  if (portId.endsWith(':in')) {
    const owner = portId.split(':')[0];
    if (Object.prototype.hasOwnProperty.call(result.bulbValues, owner)) {
      return result.bulbValues[owner];
    }
  }
  return null;
}

// -----------------------------------------------------------------------------
// 通电测试
// -----------------------------------------------------------------------------
function testRowsForLevel() {
  const level = currentLevel();
  if (level.kind === 'binary') {
    return [{ label: '二进制数值', actual: [circuit.binaryValue()], expected: [level.targetValue], ok: circuit.binaryValue() === level.targetValue }];
  }
  return (level.targetTruth || []).map((row) => ({ A: row.A, B: row.B, out: row.out }));
}

function runTest() {
  if (game.phase !== 'play') return;
  const level = currentLevel();

  if (level.kind === 'logic') {
    const missing = circuit.missingInputs();
    if (missing.length > 0) {
      audio.warn();
      ui.toast(
        `电路还没接完：还有 ${missing.length} 个输入端口空着（${missing.map((port) => circuit.portLabel(port)).join('、')}）。`,
        'warn',
        4600,
      );
      return;
    }
  }

  game.testResult = circuit.checkTarget();
  game.testRows = testRowsForLevel();
  game.testStartedAt = performance.now();
  game.phase = 'testing';
  game.selectedPort = null;
  world.setSelection(null);
  ui.hideConnectionHint();
  ui.showTestOverlay('正在为电路通电…', level.kind === 'binary' ? '检查二进制数值' : '逐组检查真值表');
  audio.scan();
  world.startCurrentPulse(Math.max(1.4, game.testRows.length * 0.42));
}

function updateTestTimeline(dt) {
  if (game.phase !== 'testing') return;
  const level = currentLevel();
  // 用真实时间推进测试动画：即使设备帧率较低，通电测试也能按时完成
  const testTime = (performance.now() - (game.testStartedAt || performance.now())) / 1000;
  const perRow = 0.42;
  const total = game.testRows.length * perRow + 0.45;
  const progress = Math.min(1, testTime / total);
  const rowIndex = Math.min(game.testRows.length - 1, Math.floor(testTime / perRow));

  if (level.kind === 'logic') {
    const row = game.testRows[rowIndex];
    if (row) {
      const result = circuit.evaluate({ A: row.A, B: row.B });
      applyCircuitVisuals(result);
      ui.updateTestOverlay(progress, '正在为电路通电…', `检查第 ${rowIndex + 1} / ${game.testRows.length} 组输入：A=${row.A} B=${row.B}`);
    }
  } else {
    ui.updateTestOverlay(progress, '正在检查二进制数值…', `当前二进制 ${circuit.binaryString()} = ${circuit.binaryValue()}`);
  }

  if (testTime >= total) finishTest();
}

function finishTest() {
  const level = currentLevel();
  ui.hideTestOverlay();
  game.tested = true;
  game.checkResult = game.testResult;

  const failedRows = game.testResult.rows.filter((row) => !row.ok);
  if (game.testResult.passed) {
    game.score += 100;
    game.phase = 'knowledge';
    audio.seal();
    // 通电成功：灯泡全亮一下
    for (const bulb of level.bulbs || []) world.setBulbState(bulb.id, true);
    ui.updateTruthTable(level, game.checkResult, true, circuit.getInputs());
    setTimeout(() => {
      ui.showKnowledgeCard(level, {
        mode: 'scan',
        onPrimary: () => showQuiz(level),
      });
    }, 500);
    return;
  }

  // 失败
  game.mistakes += 1;
  game.score = Math.max(0, game.score - 15);
  game.phase = 'play';
  audio.wrong();
  refreshCircuitVisuals();
  if (level.kind === 'binary') {
    ui.toast(
      `二进制 ${circuit.binaryString()} = ${circuit.binaryValue()}，还不是目标 ${level.targetValue}。试试位权 8、4、2、1 的组合。`,
      'error',
      5000,
    );
  } else {
    const firstFail = failedRows[0];
    const label = firstFail
      ? `A=${firstFail.A}、B=${firstFail.B} 时目标是 ${firstFail.expected.join('/')}，实际是 ${firstFail.actual.join('/')}。`
      : '';
    ui.toast(`真值表有 ${failedRows.length} 组不正确。${label}检查一下逻辑门的输入是否接对了。`, 'error', 5600);
  }
  ui.updateTruthTable(level, game.checkResult, true, circuit.getInputs());
  window.setTimeout(() => refreshCircuitVisuals(), 2200);
}

function resetWires() {
  if (game.phase !== 'play') return;
  circuit.resetWires();
  world.syncWires(circuit);
  game.selectedPort = null;
  game.tested = false;
  game.checkResult = null;
  refreshCircuitVisuals();
  audio.click();
  ui.toast('已清空本关连线，重新开始吧。', 'info', 2400);
}

function showTip() {
  if (game.phase !== 'play') return;
  const level = currentLevel();
  audio.click();
  ui.toast(level.hint, 'info', 6400);
}

// -----------------------------------------------------------------------------
// 弹窗与关卡流程
// -----------------------------------------------------------------------------
function openCodex() {
  if (game.phase !== 'play') return;
  game.phase = 'modal';
  audio.click();
  const sealed = game.levelIndex > 0 ? LEVELS.slice(0, game.levelIndex).map((level) => level.id) : [];
  ui.showCodex(LEVELS, sealed, (level) => {
    ui.showKnowledgeCard(level, { mode: 'codex', onClose: () => ui.closeModal() });
  });
}

function openHelp() {
  if (game.phase !== 'play') return;
  game.phase = 'modal';
  audio.click();
  ui.showHelp();
}

function showQuiz(level) {
  game.phase = 'quiz';
  ui.showQuiz(level, {
    onSolved: (firstTry) => completeLevel(level, firstTry),
  });
}

function completeLevel(level, firstTry) {
  if (!firstTry) {
    game.mistakes += 1;
    game.score = Math.max(0, game.score - 10);
  }
  ui.closeModal();
  game.levelIndex += 1;
  if (game.levelIndex >= LEVELS.length) {
    showVictory();
    return;
  }
  const nextLevel = LEVELS[game.levelIndex];
  game.phase = 'play';
  loadLevel(game.levelIndex);
  ui.toast(`电路修复成功：${level.title}。新的任务已送达：${nextLevel.title}。`, 'success', 5000);
}

function showVictory() {
  game.phase = 'victory';
  const elapsed = performance.now() - game.startTime;
  let rank = 'C';
  let rankLabel = '见习工程师';
  if (game.score >= 760) {
    rank = 'S';
    rankLabel = '芯片大师';
  } else if (game.score >= 680) {
    rank = 'A';
    rankLabel = '资深工程师';
  } else if (game.score >= 560) {
    rank = 'B';
    rankLabel = '合格工程师';
  }
  audio.victory();
  ui.showVictory({
    rank,
    rankLabel,
    score: game.score,
    timeMs: elapsed,
    mistakes: game.mistakes,
    totalSteps: LEVELS.length,
  });
}

function startGame() {
  if (game.phase !== 'intro') return;
  audio.ensure();
  audio.seal();
  document.activeElement?.blur?.();
  game.phase = 'play';
  game.levelIndex = 0;
  game.score = 0;
  game.mistakes = 0;
  game.startTime = performance.now();
  ui.hideStart();
  ui.showHud();
  ui.setSoundEnabled(audio.enabled);
  loadLevel(0);
  cameraRig.yaw = 0.32;
  cameraRig.pitch = 0.62;
  cameraRig.distance = 46;
  cameraRig.targetDistance = 46;
  cameraRig.update(0, true);
  ui.toast('任务开始：阅读电路任务与真值表，点击端口连线，再按「通电测试」检查电路。', 'info', 6000);
}

// -----------------------------------------------------------------------------
// 渲染循环
// -----------------------------------------------------------------------------
let lastFrame = performance.now();
let fpsAccum = 0;
let fpsFrames = 0;
let lowFpsCount = 0;

/** 低帧率时自动降低渲染分辨率，保证弱设备上的可玩性 */
function adaptResolution(dt) {
  fpsAccum += dt;
  fpsFrames += 1;
  if (fpsAccum < 1) return;
  const fps = fpsFrames / fpsAccum;
  fpsAccum = 0;
  fpsFrames = 0;
  if (fps < 28) {
    lowFpsCount += 1;
    if (lowFpsCount >= 2) {
      const ratio = renderer.getPixelRatio();
      if (ratio > 0.75) {
        renderer.setPixelRatio(Math.max(0.75, ratio * 0.8));
        lowFpsCount = 0;
      }
    }
  } else {
    lowFpsCount = 0;
  }
}

function animate(now) {
  requestAnimationFrame(animate);
  if (!renderer || !world) return;
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  game.elapsed += dt;

  if (game.phase === 'intro') {
    cameraRig.yaw += dt * 0.045;
    cameraRig.update(dt);
  }

  world.update(dt);
  updateTestTimeline(dt);
  adaptResolution(dt);

  game.hoverTimer += dt;
  if (game.hoverTimer > 0.1) {
    game.hoverTimer = 0;
    updateHover();
  }

  renderer.render(scene, camera);
}

// -----------------------------------------------------------------------------
// 调试 / 自动化验收接口
// -----------------------------------------------------------------------------
function exposeDebugApi() {
  window.__logicForge = {
    get game() {
      return game;
    },
    get level() {
      return LEVELS[game.levelIndex] || null;
    },
    get levelCount() {
      return LEVELS.length;
    },
    get quizAnswer() {
      const level = LEVELS[game.levelIndex];
      return level ? level.quiz.answer : -1;
    },
    get cameraYaw() {
      return cameraRig ? cameraRig.yaw : 0;
    },
    get cameraDistance() {
      return cameraRig ? cameraRig.distance : 0;
    },
    get state() {
      const level = LEVELS[game.levelIndex] || LEVELS[LEVELS.length - 1];
      return {
        phase: game.phase,
        levelIndex: game.levelIndex,
        title: level ? level.title : '',
        inputs: circuit ? circuit.getInputs() : {},
        wires: circuit ? [...circuit.wires.entries()] : [],
        bulbs: circuit ? circuit.evaluate().bulbValues : {},
        score: game.score,
        mistakes: game.mistakes,
      };
    },
    goToLevel(index) {
      if (typeof index !== 'number' || index < 0 || index >= LEVELS.length) return false;
      game.phase = 'play';
      loadLevel(index);
      return true;
    },
    connect(source, target) {
      const result = circuit.connect(source, target);
      if (result.ok) {
        world.syncWires(circuit);
        refreshCircuitVisuals();
      }
      return result;
    },
    disconnect(target) {
      const ok = circuit.disconnect(target);
      world.syncWires(circuit);
      refreshCircuitVisuals();
      return ok;
    },
    resetWires() {
      resetWires();
    },
    setInput(id, value) {
      circuit.setInput(id, value);
      refreshCircuitVisuals();
      return circuit.getInput(id);
    },
    toggleInput(id) {
      circuit.toggleInput(id);
      refreshCircuitVisuals();
      return circuit.getInput(id);
    },
    runTest() {
      runTest();
    },
    solveLevel() {
      const level = currentLevel();
      circuit.resetWires();
      for (const [source, target] of level.solution || []) circuit.connect(source, target);
      if (level.kind === 'binary') {
        const bits = (level.switches || []).filter((sw) => sw.bit).sort((a, b) => b.bit - a.bit);
        let remaining = level.targetValue;
        for (const sw of bits) {
          const on = remaining >= sw.bit ? 1 : 0;
          if (on) remaining -= sw.bit;
          circuit.setInput(sw.id, on);
        }
      }
      world.syncWires(circuit);
      refreshCircuitVisuals();
      const result = circuit.checkTarget();
      if (!result.passed) return { ok: false, result };
      // 直接完成本关（跳过动画）
      game.testResult = result;
      game.tested = true;
      game.checkResult = result;
      game.score += 100;
      ui.updateTruthTable(level, result, true, circuit.getInputs());
      game.phase = 'knowledge';
      audio.seal();
      ui.showKnowledgeCard(level, {
        mode: 'scan',
        onPrimary: () => showQuiz(level),
      });
      return { ok: true, result };
    },
    skipQuiz() {
      const level = currentLevel();
      completeLevel(level, true);
    },
    selectPort(id) {
      game.selectedPort = id;
      world.setSelection(id);
    },
  };
}

// -----------------------------------------------------------------------------
// 启动
// -----------------------------------------------------------------------------
function startBoot() {
  ui.showLoading();
  requestAnimationFrame(() => {
    window.setTimeout(boot, 60);
  });
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', startBoot);
} else {
  startBoot();
}
