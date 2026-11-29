// =============================================================================
// 星图修复者 · Solar Quest —— 游戏主逻辑
// 状态机：intro（开场）→ explore（驾驶探索）→ scanning（扫描动画）→
//        knowledge（知识档案）→ quiz（知识测验）→ … → victory（通关）
// =============================================================================
import * as THREE from 'three';
import './style.css';
import {
  GAME_TITLE,
  GAME_SUBTITLE,
  GAME_INTRO,
  MISSION_ORDER,
  SUN,
} from './data.js';
import { createWorld } from './world.js';
import { Ship, CameraRig } from './ship.js';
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
let ship = null;
let cameraRig = null;
let raycaster = null;
const pointerNdc = new THREE.Vector2();

const effects = [];

const game = {
  phase: 'intro',
  missionIndex: 0,
  targetId: MISSION_ORDER[0].id,
  sealed: new Set(),
  score: 0,
  energy: 100,
  mistakes: 0,
  wrongScans: 0,
  startTime: 0,
  elapsed: 0,
  scanTimer: 0,
  scanDuration: 1.9,
  scanningPlanet: null,
  selectedId: null,
  hoveredId: null,
  hudTimer: 0,
  sunCooldown: 0,
  introToastShown: false,
};

const input = {
  forward: false,
  back: false,
  left: false,
  right: false,
  boost: false,
};

const NO_INPUT = { forward: false, back: false, left: false, right: false, boost: false };
const pointer = { x: window.innerWidth / 2, y: window.innerHeight / 2, active: false };
const drag = { active: false, moved: 0, startX: 0, startY: 0, lastX: 0, lastY: 0, startTime: 0 };

const KEY_MAP = {
  KeyW: 'forward',
  ArrowUp: 'forward',
  KeyS: 'back',
  ArrowDown: 'back',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  ShiftLeft: 'boost',
  ShiftRight: 'boost',
};

let lastFrame = performance.now();
let hoverAccumulator = 0;
let touchDevice = false;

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
  renderer.toneMappingExposure = 1.15;
  renderer.domElement.setAttribute('aria-label', '太阳系 3D 场景');
  container.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.5, 7000);
  camera.position.set(0, 180, 420);
  raycaster = new THREE.Raycaster();
}

function setupGameObjects() {
  world = createWorld(scene);
  ship = new Ship(scene);
  cameraRig = new CameraRig(camera);

  // 出生点：地球附近
  const earth = world.getPlanet('earth');
  const earthPosition = earth.worldPosition.clone();
  const spawn = earthPosition.clone().add(new THREE.Vector3(0, 0, 32));
  ship.reset(spawn);
  const toEarth = earthPosition.clone().sub(spawn);
  ship.group.rotation.y = Math.atan2(-toEarth.x, -toEarth.z);

  cameraRig.update(0, ship.position, true);
  cameraRig.lookAtPosition.copy(ship.position);
}

/**
 * 调试 / 自动化验收接口：不影响正常玩法，供 Playwright 测试与课堂演示使用。
 * 例如在控制台执行 __solarQuest.teleportNearPlanet('jupiter')。
 */
function exposeDebugApi() {
  window.__solarQuest = {
    get game() {
      return game;
    },
    get shipPosition() {
      return ship.position.toArray();
    },
    get cameraYaw() {
      return cameraRig.yaw;
    },
    teleportNearPlanet(id, distance = null) {
      const planet = world.getPlanet(id);
      if (!planet) return false;
      const offset = distance === null ? planet.data.radius * 2.2 + 10 : distance;
      const direction = new THREE.Vector3(Math.cos(planet.angle + 0.8), 0, Math.sin(planet.angle + 0.8));
      const position = planet.worldPosition.clone().addScaledVector(direction, offset);
      ship.reset(position);
      const toPlanet = planet.worldPosition.clone().sub(position);
      ship.group.rotation.y = Math.atan2(-toPlanet.x, -toPlanet.z);
      cameraRig.clearFocus();
      cameraRig.yaw = ship.group.rotation.y;
      cameraRig.initialized = false;
      cameraRig.update(0, ship.position, true);
      return true;
    },
    getPlanetDistance(id) {
      const planet = world.getPlanet(id);
      return planet ? ship.position.distanceTo(planet.worldPosition) : -1;
    },
  };
}

/**
 * 调试 / 自动化验收接口：不影响正常玩法，供 Playwright 测试与课堂演示使用。
 * 例如在控制台执行 __solarQuest.teleportNearPlanet('jupiter')。
 */
function exposeDebugApi() {
  window.__solarQuest = {
    get game() {
      return game;
    },
    get shipPosition() {
      return ship.position.toArray();
    },
    get cameraYaw() {
      return cameraRig.yaw;
    },
    get cameraDistance() {
      return cameraRig.distance;
    },
    get targetQuizAnswer() {
      const target = MISSION_ORDER[game.missionIndex];
      return target ? target.quiz.answer : -1;
    },
    get planetSummary() {
      return MISSION_ORDER.map((planet) => ({
        id: planet.id,
        name: planet.name,
        order: planet.order,
        scanned: game.sealed.has(planet.id),
      }));
    },
    teleportNearPlanet(id, distance = null) {
      const planet = world.getPlanet(id);
      if (!planet) return false;
      const offset = distance === null ? planet.data.radius * 2.2 + 10 : distance;
      // 停在行星朝向太阳的一侧，让玩家 / 截图能看到被照亮的星球表面
      const radial = planet.worldPosition.clone().normalize();
      const position = planet.worldPosition.clone().addScaledVector(radial, -offset);
      ship.reset(position);
      const toPlanet = planet.worldPosition.clone().sub(position);
      ship.group.rotation.y = Math.atan2(-toPlanet.x, -toPlanet.z);
      cameraRig.clearFocus();
      cameraRig.yaw = ship.group.rotation.y;
      cameraRig.initialized = false;
      cameraRig.update(0, ship.position, true);
      return true;
    },
    setCamera({ distance, pitch, yaw } = {}) {
      if (typeof distance === 'number') {
        cameraRig.distance = distance;
        cameraRig.targetDistance = distance;
      }
      if (typeof pitch === 'number') cameraRig.pitch = pitch;
      if (typeof yaw === 'number') cameraRig.yaw = yaw;
      cameraRig.update(0, ship.position, true);
    },
    getPlanetDistance(id) {
      const planet = world.getPlanet(id);
      return planet ? ship.position.distanceTo(planet.worldPosition) : -1;
    },
  };
}

function boot() {
  ui.bootText(GAME_TITLE, GAME_SUBTITLE, GAME_INTRO);
  setupRenderer();
  setupGameObjects();
  exposeDebugApi();
  bindEvents();
  ui.hideLoading();
  ui.showStart();
  ui.updateStatus({ energy: game.energy, speed: 0, nearestText: '最近天体：地球' });
  requestAnimationFrame(animate);
}

// -----------------------------------------------------------------------------
// 输入事件
// -----------------------------------------------------------------------------
function bindEvents() {
  const dom = renderer.domElement;

  window.addEventListener('keydown', (event) => {
    audio.ensure();
    if (event.repeat) {
      if (KEY_MAP[event.code]) event.preventDefault();
      return;
    }
    if (KEY_MAP[event.code]) {
      input[KEY_MAP[event.code]] = true;
      event.preventDefault();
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
      case 'KeyE':
        event.preventDefault();
        tryScan();
        break;
      case 'Space':
        event.preventDefault();
        tryScan();
        break;
      case 'KeyM':
        event.preventDefault();
        openMap();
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
        handleEscape();
        break;
      default:
        break;
    }
  });

  window.addEventListener('keyup', (event) => {
    if (KEY_MAP[event.code]) {
      input[KEY_MAP[event.code]] = false;
      event.preventDefault();
    }
  });

  window.addEventListener('blur', () => {
    resetInput();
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
    if (game.phase === 'explore') cameraRig.rotate(dx, dy);
  });

  window.addEventListener('pointerup', (event) => {
    if (!drag.active) return;
    drag.active = false;
    const distance = Math.abs(event.clientX - drag.startX) + Math.abs(event.clientY - drag.startY);
    const duration = performance.now() - drag.startTime;
    if (distance < 6 && duration < 600 && game.phase === 'explore') {
      handleClick(event.clientX, event.clientY);
    }
  });

  dom.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      if (game.phase === 'explore') cameraRig.zoom(event.deltaY);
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
  ui.onOpenMap = () => openMap();
  ui.onOpenCodex = () => openCodex();
  ui.onOpenHelp = () => openHelp();
  ui.onModalClosed = () => {
    if (game.phase === 'modal' || game.phase === 'victory') {
      game.phase = 'explore';
      game.selectedId = null;
      game.hoveredId = null;
      cameraRig.clearFocus();
      resetInput();
    }
  };

  bindTouchControls();
}

function resetInput() {
  input.forward = false;
  input.back = false;
  input.left = false;
  input.right = false;
  input.boost = false;
}

/** 触屏设备：显示虚拟方向键与动作按钮 */
function bindTouchControls() {
  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches;
  const noHover = window.matchMedia?.('(hover: none)').matches;
  if (!coarsePointer && !noHover) return;
  document.body.classList.add('touch-device');

  const container = document.getElementById('touch-controls');
  if (!container) return;

  for (const button of container.querySelectorAll('[data-move]')) {
    const key = button.dataset.move;
    const press = (event) => {
      event.preventDefault();
      audio.ensure();
      input[key] = true;
    };
    const release = (event) => {
      event.preventDefault();
      input[key] = false;
    };
    button.addEventListener('pointerdown', press);
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('pointerleave', release);
  }

  const boostButton = document.getElementById('touch-boost');
  if (boostButton) {
    const press = (event) => {
      event.preventDefault();
      audio.ensure();
      input.boost = true;
    };
    const release = (event) => {
      event.preventDefault();
      input.boost = false;
    };
    boostButton.addEventListener('pointerdown', press);
    boostButton.addEventListener('pointerup', release);
    boostButton.addEventListener('pointercancel', release);
    boostButton.addEventListener('pointerleave', release);
  }

  const scanButton = document.getElementById('touch-scan');
  if (scanButton) {
    scanButton.addEventListener('click', () => {
      audio.ensure();
      tryScan();
    });
  }
}

/** 触屏设备：显示虚拟方向键与动作按钮 */
function bindTouchControls() {
  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches;
  const noHover = window.matchMedia?.('(hover: none)').matches;
  if (!coarsePointer && !noHover) return;
  touchDevice = true;
  document.body.classList.add('touch-device');

  const container = document.getElementById('touch-controls');
  if (!container) return;

  for (const button of container.querySelectorAll('[data-move]')) {
    const key = button.dataset.move;
    const press = (event) => {
      event.preventDefault();
      audio.ensure();
      input[key] = true;
    };
    const release = (event) => {
      event.preventDefault();
      input[key] = false;
    };
    button.addEventListener('pointerdown', press);
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('pointerleave', release);
  }

  const boostButton = document.getElementById('touch-boost');
  if (boostButton) {
    const press = (event) => {
      event.preventDefault();
      audio.ensure();
      input.boost = true;
    };
    const release = (event) => {
      event.preventDefault();
      input.boost = false;
    };
    boostButton.addEventListener('pointerdown', press);
    boostButton.addEventListener('pointerup', release);
    boostButton.addEventListener('pointercancel', release);
    boostButton.addEventListener('pointerleave', release);
  }

  const scanButton = document.getElementById('touch-scan');
  if (scanButton) {
    scanButton.addEventListener('click', () => {
      audio.ensure();
      tryScan();
    });
  }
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
  if (object.userData.isSun) return { type: 'sun' };
  const planet = world.getPlanet(object.userData.planetId);
  return planet ? { type: 'planet', planet } : null;
}

function handleClick(clientX, clientY) {
  const hit = pickAt(clientX, clientY);
  if (!hit) {
    game.selectedId = null;
    return;
  }
  if (hit.type === 'sun') {
    audio.click();
    openSunInfo();
    return;
  }
  const planet = hit.planet;
  const distance = ship.position.distanceTo(planet.worldPosition);
  game.selectedId = planet.data.id;
  if (distance <= planet.data.scanRange) {
    audio.click();
    tryScan(planet);
    return;
  }
  audio.click();
  ui.toast(
    `已锁定 ${planet.data.name}，距离 ${distance.toFixed(1)} 单位。飞近到 ${planet.data.scanRange} 单位内即可按 E 扫描。`,
    'info',
    3200,
  );
}

// -----------------------------------------------------------------------------
// 任务与扫描
// -----------------------------------------------------------------------------
function currentTargetPlanet() {
  const data = MISSION_ORDER[game.missionIndex];
  return data ? world.getPlanet(data.id) : null;
}

function findNearbyPlanet() {
  let best = null;
  for (const planet of world.planets) {
    const distance = ship.position.distanceTo(planet.worldPosition);
    if (distance <= planet.data.scanRange && (!best || distance < best.distance)) {
      best = { planet, distance };
    }
  }
  return best;
}

function tryScan(preferredPlanet = null) {
  if (game.phase !== 'explore') return;
  const nearby = findNearbyPlanet();
  const planet = preferredPlanet || (nearby ? nearby.planet : null);
  if (!planet) {
    ui.toast('扫描范围内没有天体和探测器。先飞到一颗行星附近再扫描。', 'warn', 3000);
    audio.warn();
    return;
  }
  const distance = ship.position.distanceTo(planet.worldPosition);
  if (distance > planet.data.scanRange) {
    ui.toast(`距离 ${planet.data.name} 太远（${distance.toFixed(1)} 单位），再靠近一些。`, 'warn', 2800);
    audio.warn();
    return;
  }
  if (planet.data.id !== game.targetId) {
    game.wrongScans += 1;
    game.score = Math.max(0, game.score - 10);
    game.energy = Math.max(0, game.energy - 6);
    audio.wrong();
    ui.toast(
      `扫描结果与线索不符！这是「${planet.data.name}」——${planet.data.epithet}。再读一遍线索，找找关键词。`,
      'error',
      5200,
    );
    return;
  }
  startScan(planet);
}

function startScan(planet) {
  game.phase = 'scanning';
  game.scanningPlanet = planet;
  game.scanTimer = 0;
  game.scanDuration = 1.9;
  game.energy = Math.max(0, game.energy - 6);
  resetInput();
  audio.scan();
  world.setPlanetSelected(planet.data.id);
  cameraRig.focusOn(planet.worldPosition, planet.data.radius);
  ui.showScanProgress('正在扫描行星信号…', '锁定轨道 · 解析表面特征');
  spawnScanBeam(ship.position.clone(), planet.worldPosition.clone());
  ui.showScanHint(null);
}

function updateScanning(dt) {
  if (game.phase !== 'scanning') return;
  const planet = game.scanningPlanet;
  if (!planet) return;
  game.scanTimer += dt;
  const ratio = game.scanTimer / game.scanDuration;
  ui.updateScanProgress(ratio);
  if (ratio >= 0.55) {
    ui.setScanProgressTitle(`目标确认：${planet.data.name}`, '读取行星档案…');
  }
  if (game.scanTimer >= game.scanDuration) {
    ui.hideScanProgress();
    flashScreen('rgba(93, 242, 214, 0.35)', 520);
    showKnowledge(planet);
  }
}

function showKnowledge(planet) {
  game.phase = 'knowledge';
  ui.showKnowledgeCard(planet.data, {
    mode: 'scan',
    onPrimary: () => showQuiz(planet),
  });
}

function showQuiz(planet) {
  game.phase = 'quiz';
  ui.showQuiz(planet.data, {
    onSolved: (firstTry) => completePlanet(planet, firstTry),
  });
}

function completePlanet(planet, firstTry) {
  const gain = firstTry ? 100 : 60;
  if (!firstTry) game.mistakes += 1;
  game.score += gain;
  game.sealed.add(planet.data.id);
  world.setPlanetSealed(planet.data.id);
  game.energy = Math.min(100, game.energy + 18);
  game.selectedId = null;
  game.scanningPlanet = null;
  game.phase = 'explore';
  cameraRig.clearFocus();
  ui.closeModal();
  ui.hideScanProgress();
  audio.seal();

  game.missionIndex += 1;
  if (game.missionIndex >= MISSION_ORDER.length) {
    window.setTimeout(() => showVictory(), 420);
    return;
  }

  game.targetId = MISSION_ORDER[game.missionIndex].id;
  updateMissionHud();
  ui.toast(`档案已修复：${planet.data.name}。星能 +${gain}。新的星尘线索已送达。`, 'success', 5000);
}

function updateMissionHud() {
  const target = MISSION_ORDER[game.missionIndex];
  if (!target) return;
  ui.updateMission({
    index: game.missionIndex,
    total: MISSION_ORDER.length,
    clue: target.clue,
    sealedCount: game.sealed.size,
  });
}

// -----------------------------------------------------------------------------
// 弹窗动作
// -----------------------------------------------------------------------------
function openMap() {
  if (game.phase !== 'explore') return;
  game.phase = 'modal';
  resetInput();
  ui.showMap({
    currentTargetId: game.targetId,
    getSnapshot: () => ({
      sealedIds: [...game.sealed],
      positions: Object.fromEntries(
        world.planets.map((planet) => [
          planet.data.id,
          { x: planet.worldPosition.x, z: planet.worldPosition.z },
        ]),
      ),
      ship: { x: ship.position.x, z: ship.position.z },
    }),
    onLocate: (planetId) => {
      game.selectedId = planetId;
      const data = MISSION_ORDER.find((planet) => planet.id === planetId);
      ui.toast(`已在星图中定位 ${data ? data.name : '行星'}。飞到它附近后按 E 扫描。`, 'info', 3600);
    },
  });
}

function openCodex() {
  if (game.phase !== 'explore') return;
  game.phase = 'modal';
  resetInput();
  ui.showCodex({
    sealedIds: [...game.sealed],
    onView: (planet) => {
      ui.showKnowledgeCard(planet, {
        mode: 'codex',
        onClose: () => ui.closeModal(),
      });
    },
  });
}

function openHelp() {
  if (game.phase !== 'explore') return;
  game.phase = 'modal';
  resetInput();
  ui.showHelp();
}

function openSunInfo() {
  if (game.phase !== 'explore') return;
  game.phase = 'modal';
  resetInput();
  ui.showSunInfo();
}

function handleEscape() {
  if (!ui.isModalOpen()) return;
  if (game.phase === 'knowledge' || game.phase === 'quiz' || game.phase === 'scanning') {
    ui.toast('先完成这次扫描，才能继续探索。', 'warn', 2200);
    return;
  }
  ui.closeModal();
}

// -----------------------------------------------------------------------------
// 胜利
// -----------------------------------------------------------------------------
function showVictory() {
  game.phase = 'victory';
  const elapsed = performance.now() - game.startTime;
  const correctRate = Math.round(((MISSION_ORDER.length - game.mistakes) / MISSION_ORDER.length) * 100);
  let rank = 'C';
  let rankLabel = '见习修复员';
  if (game.score >= 740) {
    rank = 'S';
    rankLabel = '星图大师';
  } else if (game.score >= 620) {
    rank = 'A';
    rankLabel = '资深修复员';
  } else if (game.score >= 480) {
    rank = 'B';
    rankLabel = '合格修复员';
  }
  audio.victory();
  spawnSolarBurst();
  cameraRig.focusOn(new THREE.Vector3(0, 0, 0), SUN.radius * 1.6);
  flashScreen('rgba(255, 224, 150, 0.5)', 1100);
  ui.setMissionState('星图修复完成');
  ui.showVictory({
    rank,
    rankLabel,
    score: game.score,
    timeMs: elapsed,
    mistakes: game.mistakes,
    wrongScans: game.wrongScans,
    correctRate,
    sealedCount: game.sealed.size,
  });
}

// -----------------------------------------------------------------------------
// 特效
// -----------------------------------------------------------------------------
function spawnScanBeam(from, to) {
  const distance = from.distanceTo(to);
  const beamMaterial = new THREE.MeshBasicMaterial({
    color: 0x7df7e6,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.55, 1, 8, 1, true), beamMaterial);
  beam.position.copy(from).lerp(to, 0.5);
  beam.scale.set(1, distance, 1);
  const direction = to.clone().sub(from).normalize();
  beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
  scene.add(beam);

  const ringMaterial = new THREE.MeshBasicMaterial({
    color: 0x7df7e6,
    transparent: true,
    opacity: 0.8,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(1, 1.12, 64), ringMaterial);
  ring.position.copy(to);
  ring.lookAt(camera.position);
  scene.add(ring);

  effects.push({ mesh: beam, kind: 'beam', life: 0, duration: 2.2 });
  effects.push({ mesh: ring, kind: 'ring', life: 0, duration: 1.8 });
}

function spawnSolarBurst() {
  const material = new THREE.MeshBasicMaterial({
    color: 0xffd479,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  for (let i = 0; i < 3; i += 1) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(SUN.radius * 1.2, SUN.radius * 1.28, 96), material.clone());
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0, 0);
    scene.add(ring);
    effects.push({ mesh: ring, kind: 'burst', life: -i * 0.35, duration: 3.2 });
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
    'opacity:0.85',
    'transition:opacity .5s ease',
  ].join(';');
  document.body.appendChild(overlay);
  requestAnimationFrame(() => {
    overlay.style.opacity = '0';
  });
  window.setTimeout(() => overlay.remove(), duration + 200);
}

function updateEffects(dt) {
  for (let i = effects.length - 1; i >= 0; i -= 1) {
    const effect = effects[i];
    effect.life += dt;
    if (effect.life < 0) continue;
    const progress = effect.life / effect.duration;
    if (progress >= 1) {
      scene.remove(effect.mesh);
      effect.mesh.geometry.dispose();
      effect.mesh.material.dispose();
      effects.splice(i, 1);
      continue;
    }
    if (effect.kind === 'beam') {
      effect.mesh.material.opacity = 0.8 * (1 - progress);
      effect.mesh.scale.x = 1 - progress * 0.6;
      effect.mesh.scale.z = 1 - progress * 0.6;
    } else if (effect.kind === 'ring') {
      const scale = 1 + progress * 14;
      effect.mesh.scale.setScalar(scale);
      effect.mesh.material.opacity = 0.75 * (1 - progress);
      effect.mesh.lookAt(camera.position);
    } else if (effect.kind === 'burst') {
      const scale = 1 + progress * 7;
      effect.mesh.scale.setScalar(scale);
      effect.mesh.material.opacity = 0.85 * (1 - progress);
    }
  }
}

// -----------------------------------------------------------------------------
// 更新循环
// -----------------------------------------------------------------------------
function updateEnergy(dt) {
  if (game.phase !== 'explore') return;
  if (ship.isBoosting) {
    game.energy = Math.max(0, game.energy - 18 * dt);
  } else {
    game.energy = Math.min(100, game.energy + 3.2 * dt);
  }
  ship.boostAllowed = game.energy > 1.5;
}

function updateHover(dt) {
  if (game.phase !== 'explore') {
    ui.hideTooltip();
    game.hoveredId = null;
    return;
  }
  hoverAccumulator += dt;
  if (hoverAccumulator < 0.09) return;
  hoverAccumulator = 0;

  if (!pointer.active) return;
  const hit = pickAt(pointer.x, pointer.y);
  if (!hit) {
    game.hoveredId = null;
    ui.hideTooltip();
    world.setPlanetSelected(game.selectedId);
    return;
  }
  if (hit.type === 'sun') {
    game.hoveredId = null;
    world.setPlanetSelected(game.selectedId);
    ui.showTooltip({ data: { name: '太阳', en: 'Sun' }, sealed: true }, ship.position.length(), pointer.x, pointer.y);
    return;
  }
  const planet = hit.planet;
  const distance = ship.position.distanceTo(planet.worldPosition);
  game.hoveredId = planet.data.id;
  world.setPlanetSelected(planet.data.id);
  ui.showTooltip(planet, distance, pointer.x, pointer.y);
}

function updateNearestText() {
  let nearest = null;
  let nearestDistance = Infinity;
  for (const planet of world.planets) {
    const distance = ship.position.distanceTo(planet.worldPosition);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = planet;
    }
  }
  for (const planet of world.planets) {
    if (planet.data.id === game.selectedId) {
      nearest = planet;
      nearestDistance = ship.position.distanceTo(planet.worldPosition);
    }
  }
  if (!nearest) return '最近天体：—';
  return `最近天体：${nearest.data.name} · ${nearestDistance.toFixed(1)}`;
}

function updateHud(dt) {
  game.hudTimer += dt;
  if (game.hudTimer < 0.12) return;
  game.hudTimer = 0;
  ui.updateStatus({
    energy: game.energy,
    speed: ship.velocity.length(),
    nearestText: updateNearestText(),
  });

  if (game.phase === 'explore') {
    const nearby = findNearbyPlanet();
    if (nearby) {
      ui.showScanHint(touchDevice ? '已进入扫描范围 · 点击「扫描」' : '已进入扫描范围 · 按 E 扫描');
    } else {
      const target = currentTargetPlanet();
      if (target) {
        const distance = ship.position.distanceTo(target.worldPosition);
        if (distance < 90) ui.showScanHint('目标行星就在附近，继续靠近');
        else ui.showScanHint(null);
      } else {
        ui.showScanHint(null);
      }
    }
  } else if (!ui.isModalOpen()) {
    ui.showScanHint(null);
  }
}

function updateSun(dt) {
  if (game.phase !== 'explore') return;
  game.sunCooldown = Math.max(0, game.sunCooldown - dt);
  const distanceToSun = ship.position.length();
  if (distanceToSun < 42 && game.sunCooldown <= 0) {
    audio.warn();
    ui.toast('警告：正在接近太阳。太阳表面温度约 5,500℃，请立即转向。', 'warn', 3200);
    game.sunCooldown = 6;
  }
  if (distanceToSun < 29) {
    const direction = ship.position.clone().normalize();
    ship.group.position.copy(direction.multiplyScalar(52));
    ship.group.position.y = ship.baseY;
    ship.velocity.set(0, 0, 0);
    game.energy = Math.max(0, game.energy - 20);
    game.selectedId = null;
    audio.alarm();
    flashScreen('rgba(255, 96, 72, 0.55)', 700);
    ui.toast('探测器外壳过热，紧急撤退！太阳是一颗恒星，表面温度约 5,500℃，核心可达约 1,500 万℃。', 'error', 5200);
    game.sunCooldown = 6;
  }
}

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  game.elapsed += dt;

  if (game.phase === 'intro' || !world) {
    if (world) {
      world.update(dt, game.elapsed);
      cameraRig.cinematic(dt, game.elapsed);
      updateEffects(dt);
      renderer.render(scene, camera);
    }
    return;
  }

  const exploring = game.phase === 'explore';
  ship.update(dt, exploring ? input : NO_INPUT, cameraRig);
  updateEnergy(dt);
  world.update(dt, game.elapsed);
  updateScanning(dt);
  updateSun(dt);
  updateHover(dt);
  updateHud(dt);
  cameraRig.update(dt, ship.position);
  updateEffects(dt);
  renderer.render(scene, camera);

  if (game.phase === 'explore' && game.selectedId) {
    world.setPlanetSelected(game.hoveredId || game.selectedId);
  }
}

// -----------------------------------------------------------------------------
// 开始游戏
// -----------------------------------------------------------------------------
function startGame() {
  if (game.phase !== 'intro') return;
  audio.ensure();
  audio.seal();
  document.activeElement?.blur?.();
  game.phase = 'explore';
  game.startTime = performance.now();
  game.missionIndex = 0;
  game.targetId = MISSION_ORDER[0].id;
  game.energy = 100;
  game.score = 0;
  game.sealed.clear();
  game.selectedId = null;
  cameraRig.clearFocus();
  cameraRig.initialized = false;
  cameraRig.yaw = ship.group.rotation.y;
  cameraRig.pitch = 0.34;
  cameraRig.distance = 66;
  cameraRig.targetDistance = 66;
  cameraRig.update(0, ship.position, true);
  ui.hideStart();
  ui.showHud();
  ui.setSoundEnabled(audio.enabled);
  updateMissionHud();
  ui.showScanHint(null);
  ui.toast(
    '任务开始：阅读星尘线索，判断它描述的是哪颗行星。按 M 打开星图查看行星顺序，飞近后按 E 扫描。',
    'info',
    6500,
  );
}

// -----------------------------------------------------------------------------
// 启动
// -----------------------------------------------------------------------------
function startBoot() {
  ui.showLoading();
  // 让加载界面先绘制出来，再进行较重的贴图生成
  requestAnimationFrame(() => {
    window.setTimeout(boot, 60);
  });
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', startBoot);
} else {
  startBoot();
}
