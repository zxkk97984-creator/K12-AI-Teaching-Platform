// =============================================================================
// 数据空间场景搭建与逐帧更新
// 包含：星空、星云、数据尘埃、全息网格地面、坐标轴标签、
//       红蓝样本球、全息决策平面（网格 / 法线箭头 / 拖拽手柄 / 地面边界线）、
//       分类结果标记与特效，以及轨道相机。
// 所有尺寸都经过压缩，便于在一个屏幕内观察整个数据空间。
// =============================================================================
import * as THREE from 'three';
import { classifySamples, normalizeAngle } from './data.js';
import {
  createGlowTexture,
  createStarTexture,
  createRingTexture,
  createCrossTexture,
  createPlaneGridTexture,
  createGroundGridTexture,
  createLabelTexture,
  mulberry32,
} from './textures.js';

const DEG = Math.PI / 180;

export const SPACE = {
  gridRadius: 18,
  planeWidth: 36,
  planeHeight: 12,
  offsetMin: -9,
  offsetMax: 9,
  sampleRadius: 0.34,
};

function damp(current, target, lambda, dt) {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

/** 角度插值（角度制）：自动走最短路径 */
function dampAngleDegrees(current, target, lambda, dt) {
  let delta = ((target - current + 540) % 360) - 180;
  return current + delta * (1 - Math.exp(-lambda * dt));
}

// -----------------------------------------------------------------------------
// 星空 / 星云 / 数据尘埃
// -----------------------------------------------------------------------------
function createStarfield(scene) {
  const random = mulberry32(20261126);
  const count = 7000;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const palette = [
    [1.0, 1.0, 1.0],
    [0.78, 0.86, 1.0],
    [1.0, 0.94, 0.82],
    [0.86, 0.9, 1.0],
    [0.82, 1.0, 0.96],
  ];
  for (let i = 0; i < count; i += 1) {
    const radius = 950 + random() * 1200;
    const theta = random() * Math.PI * 2;
    const phi = Math.acos(2 * random() - 1);
    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = radius * Math.cos(phi) * 0.72;
    positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
    const color = palette[Math.floor(random() * palette.length)];
    const brightness = 0.5 + random() * 0.5;
    colors[i * 3] = color[0] * brightness;
    colors[i * 3 + 1] = color[1] * brightness;
    colors[i * 3 + 2] = color[2] * brightness;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({
    size: 2.2,
    sizeAttenuation: false,
    map: createStarTexture(),
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.95,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  scene.add(points);
  return points;
}

function createNebula(scene) {
  const glow = createGlowTexture(256);
  const random = mulberry32(424242);
  const colors = [0x4b3fa8, 0x2e6fa8, 0x8a4f9a, 0x3f8a8a, 0x2a5f9e];
  const group = new THREE.Group();
  for (let i = 0; i < 6; i += 1) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glow,
        color: colors[i % colors.length],
        transparent: true,
        opacity: 0.05 + random() * 0.05,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const angle = random() * Math.PI * 2;
    const radius = 700 + random() * 700;
    sprite.position.set(Math.cos(angle) * radius, (random() - 0.5) * 520, Math.sin(angle) * radius);
    const scale = 620 + random() * 760;
    sprite.scale.set(scale, scale, 1);
    group.add(sprite);
  }
  scene.add(group);
  return group;
}

/** 悬浮在数据空间里的细小光点，增强"数据空间"的空间感 */
function createDataDust(scene) {
  const random = mulberry32(13579);
  const count = 640;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const radius = 3 + random() * 22;
    const angle = random() * Math.PI * 2;
    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = 0.4 + random() * 15;
    positions[i * 3 + 2] = Math.sin(angle) * radius;
    const warm = random() > 0.82;
    colors[i * 3] = warm ? 1.0 : 0.45;
    colors[i * 3 + 1] = warm ? 0.82 : 0.8;
    colors[i * 3 + 2] = warm ? 0.62 : 1.0;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({
    size: 0.16,
    map: createGlowTexture(64),
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.7,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geometry, material);
  scene.add(points);
  return points;
}

// -----------------------------------------------------------------------------
// 地面 / 坐标轴
// -----------------------------------------------------------------------------
function createGround(scene) {
  const group = new THREE.Group();

  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(SPACE.gridRadius + 1.4, 96),
    new THREE.MeshBasicMaterial({ color: 0x04101f, transparent: true, opacity: 0.94 }),
  );
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = -0.03;
  group.add(disc);

  const grid = new THREE.Mesh(
    new THREE.PlaneGeometry((SPACE.gridRadius + 0.6) * 2, (SPACE.gridRadius + 0.6) * 2),
    new THREE.MeshBasicMaterial({
      map: createGroundGridTexture(),
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  grid.rotation.x = -Math.PI / 2;
  grid.position.y = 0.005;
  group.add(grid);

  // 外圈光环
  const outerRing = new THREE.Mesh(
    new THREE.RingGeometry(SPACE.gridRadius + 0.9, SPACE.gridRadius + 1.25, 128),
    new THREE.MeshBasicMaterial({
      color: 0x5df2d6,
      transparent: true,
      opacity: 0.4,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  outerRing.rotation.x = -Math.PI / 2;
  outerRing.position.y = 0.02;
  group.add(outerRing);

  // 内部装饰环
  const innerRing = new THREE.Mesh(
    new THREE.RingGeometry(SPACE.gridRadius * 0.52, SPACE.gridRadius * 0.52 + 0.06, 128),
    new THREE.MeshBasicMaterial({
      color: 0x2f8fb8,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  innerRing.rotation.x = -Math.PI / 2;
  innerRing.position.y = 0.02;
  group.add(innerRing);

  // 8 条淡淡的放射刻度线
  const spokePositions = [];
  for (let i = 0; i < 12; i += 1) {
    const angle = (i / 12) * Math.PI * 2;
    const r0 = SPACE.gridRadius * 0.54;
    const r1 = SPACE.gridRadius + 0.8;
    spokePositions.push(Math.cos(angle) * r0, 0.015, Math.sin(angle) * r0);
    spokePositions.push(Math.cos(angle) * r1, 0.015, Math.sin(angle) * r1);
  }
  const spokeGeometry = new THREE.BufferGeometry();
  spokeGeometry.setAttribute('position', new THREE.Float32BufferAttribute(spokePositions, 3));
  const spokes = new THREE.LineSegments(
    spokeGeometry,
    new THREE.LineBasicMaterial({ color: 0x2f7fa8, transparent: true, opacity: 0.22 }),
  );
  group.add(spokes);

  scene.add(group);

  // 两个特征轴（特征 1 沿 x，特征 2 沿 z）
  const axisGroup = new THREE.Group();
  const axisLength = SPACE.gridRadius - 0.6;
  const makeAxis = (color, axis) => {
    const positions =
      axis === 'x'
        ? [-axisLength, 0.035, 0, axisLength, 0.035, 0]
        : [0, 0.035, -axisLength, 0, 0.035, axisLength];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    const line = new THREE.Line(
      geometry,
      new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.5 }),
    );
    axisGroup.add(line);
  };
  makeAxis(0x5df2d6, 'x');
  makeAxis(0x4ea8ff, 'z');
  scene.add(axisGroup);

  const label1 = makeLabelSprite('特征 1', { height: 2.15, color: 'rgba(190, 255, 246, 0.95)' });
  label1.position.set(SPACE.gridRadius + 1.8, 1.7, 0);
  scene.add(label1);
  const label2 = makeLabelSprite('特征 2', { height: 2.15, color: 'rgba(178, 218, 255, 0.95)' });
  label2.position.set(0, 1.7, SPACE.gridRadius + 1.8);
  scene.add(label2);

  return { group, grid, outerRing, innerRing, spokes, label1, label2 };
}

/** 生成一个文字精灵（自动按纹理宽高比设置缩放） */
function makeLabelSprite(text, options = {}) {
  const { height = 1.2 } = options;
  const texture = createLabelTexture(text, options);
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(material);
  const aspect = texture.image ? texture.image.width / texture.image.height : 4;
  sprite.scale.set(height * aspect, height, 1);
  return sprite;
}

// -----------------------------------------------------------------------------
// 决策平面
// -----------------------------------------------------------------------------
function createDecisionPlane(scene) {
  const group = new THREE.Group();
  const planeWidth = SPACE.planeWidth;
  const planeHeight = SPACE.planeHeight;

  // 半透明主体
  const bodyMaterial = new THREE.MeshBasicMaterial({
    color: 0x1fa8bd,
    transparent: true,
    opacity: 0.13,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const body = new THREE.Mesh(new THREE.PlaneGeometry(planeWidth, planeHeight), bodyMaterial);
  body.position.y = planeHeight / 2;
  group.add(body);

  // 全息网格
  const gridTexture = createPlaneGridTexture();
  const gridMaterial = new THREE.MeshBasicMaterial({
    map: gridTexture,
    transparent: true,
    opacity: 0.52,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const grid = new THREE.Mesh(new THREE.PlaneGeometry(planeWidth, planeHeight), gridMaterial);
  grid.position.y = planeHeight / 2;
  group.add(grid);

  // 边框
  const borderGeometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(planeWidth, planeHeight, 0.03));
  const border = new THREE.LineSegments(
    borderGeometry,
    new THREE.LineBasicMaterial({ color: 0x7df7e6, transparent: true, opacity: 0.86 }),
  );
  border.position.y = planeHeight / 2;
  group.add(border);

  // 顶部与底部发光横条
  const barMaterial = new THREE.MeshBasicMaterial({
    color: 0x9ffff0,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(planeWidth, 0.07, 0.07), barMaterial);
  topBar.position.y = planeHeight;
  group.add(topBar);
  const bottomBar = new THREE.Mesh(new THREE.BoxGeometry(planeWidth, 0.07, 0.07), barMaterial);
  bottomBar.position.y = 0.02;
  group.add(bottomBar);

  // 法线箭头（指向正侧 = 红类一侧）
  const arrow = new THREE.Group();
  arrow.position.set(0, planeHeight * 0.68, 0);
  const arrowMaterial = new THREE.MeshBasicMaterial({
    color: 0xffc46b,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 4.4, 8), arrowMaterial);
  shaft.rotation.x = Math.PI / 2;
  shaft.position.z = 2.2;
  arrow.add(shaft);
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.7, 12), arrowMaterial);
  head.rotation.x = Math.PI / 2;
  head.position.z = 4.7;
  arrow.add(head);
  group.add(arrow);

  const normalLabel = makeLabelSprite('正侧 → 红类', {
    height: 1.75,
    color: 'rgba(255, 226, 172, 0.98)',
    glow: 'rgba(255, 196, 107, 0.6)',
  });
  normalLabel.position.set(0, planeHeight * 0.68 + 1.3, 6.2);
  group.add(normalLabel);

  const planeLabel = makeLabelSprite('决策平面', {
    height: 1.8,
    color: 'rgba(196, 255, 246, 0.95)',
  });
  planeLabel.position.set(-planeWidth / 2 + 4.2, planeHeight - 0.7, 0);
  group.add(planeLabel);

  // 拖拽手柄（中央圆环 + 光点）
  const handle = new THREE.Group();
  handle.position.set(0, planeHeight * 0.42, 0);
  const handleRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.62, 0.055, 10, 40),
    new THREE.MeshBasicMaterial({
      color: 0xffd479,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  handle.add(handleRing);
  const handleCore = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 12, 10),
    new THREE.MeshBasicMaterial({
      color: 0xfff3cf,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  handle.add(handleCore);
  group.add(handle);

  group.position.set(0, 0, 0);
  scene.add(group);

  // 地面上的决策边界投影线（跟随平面）
  const boundaryGroup = new THREE.Group();
  const lineLength = planeWidth;
  const linePositions = [];
  const segments = 120;
  for (let i = 0; i < segments; i += 1) {
    const x0 = -lineLength / 2 + (i / segments) * lineLength;
    const x1 = -lineLength / 2 + ((i + 0.55) / segments) * lineLength;
    linePositions.push(x0, 0, 0, x1, 0, 0);
  }
  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
  const boundaryLine = new THREE.LineSegments(
    lineGeometry,
    new THREE.LineBasicMaterial({ color: 0x8efff2, transparent: true, opacity: 0.85 }),
  );
  boundaryGroup.add(boundaryLine);

  const glowStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(lineLength, 0.5),
    new THREE.MeshBasicMaterial({
      color: 0x5df2d6,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }),
  );
  glowStrip.rotation.x = -Math.PI / 2;
  glowStrip.position.y = 0.025;
  boundaryGroup.add(glowStrip);

  // 地面上的正侧指示箭头
  const groundArrow = new THREE.Group();
  const gArrowMat = new THREE.MeshBasicMaterial({
    color: 0xffc46b,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const gShaft = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.09), gArrowMat);
  gShaft.rotation.x = -Math.PI / 2;
  gShaft.position.set(0, 0.04, 1.2);
  groundArrow.add(gShaft);
  const gHead = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.55, 4), gArrowMat);
  gHead.rotation.x = Math.PI / 2;
  gHead.position.set(0, 0.04, 2.5);
  groundArrow.add(gHead);
  boundaryGroup.add(groundArrow);

  boundaryGroup.position.y = 0.03;
  scene.add(boundaryGroup);

  return {
    group,
    body,
    grid,
    gridMaterial,
    border,
    topBar,
    bottomBar,
    arrow,
    normalLabel,
    planeLabel,
    handle,
    handleRing,
    boundaryGroup,
    boundaryLine,
    glowStrip,
    targetAngle: 0,
    targetOffset: 0,
    currentAngle: 0,
    currentOffset: 0,
    scanning: false,
  };
}

// -----------------------------------------------------------------------------
// 样本球
// -----------------------------------------------------------------------------
function createSampleVisual(sample, textures, scene) {
  const isRed = sample.classId === 'red';
  const color = isRed ? 0xff5a6e : 0x4ea8ff;
  const group = new THREE.Group();
  group.position.set(sample.x, sample.y, sample.z);

  const sphereMaterial = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 1.05,
    roughness: 0.34,
    metalness: 0.12,
    transparent: true,
    opacity: 0.97,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(SPACE.sampleRadius, 24, 18), sphereMaterial);
  mesh.userData = { kind: 'sample', sampleId: sample.id };
  group.add(mesh);

  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.glow,
      color,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  glow.scale.set(1.9, 1.9, 1);
  group.add(glow);

  // 正确分类的细环
  const markerRing = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.ring,
      color: 0x9dffe9,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  markerRing.scale.set(1.55, 1.55, 1);
  group.add(markerRing);

  // 错误分类的 ✕
  const cross = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.cross,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );
  cross.scale.set(1.3, 1.3, 1);
  cross.position.set(0, 0.82, 0);
  group.add(cross);

  scene.add(group);

  // 地面光斑（固定在 y≈0 的地面，不随样本浮动）
  const footprint = new THREE.Mesh(
    new THREE.CircleGeometry(0.22, 20),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  footprint.rotation.x = -Math.PI / 2;
  footprint.position.set(sample.x, 0.035, sample.z);
  scene.add(footprint);

  // 从地面连到样本的细光线
  const stemGeometry = new THREE.BufferGeometry();
  stemGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([sample.x, 0.04, sample.z, sample.x, sample.y, sample.z], 3),
  );
  const stem = new THREE.Line(
    stemGeometry,
    new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.16 }),
  );
  scene.add(stem);

  return {
    data: sample,
    group,
    mesh,
    sphereMaterial,
    glow,
    markerRing,
    cross,
    footprint,
    stem,
    baseY: sample.y,
    bobPhase: sample.bobPhase,
    bobSpeed: sample.bobSpeed,
    hover: 0,
    hoverTarget: 0,
    correct: null,
    evaluated: false,
    spawnDelay: 0,
    spawnScale: 0,
  };
}

// -----------------------------------------------------------------------------
// 相机
// -----------------------------------------------------------------------------
export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.yaw = 0.62;
    this.pitch = 0.58;
    this.distance = 46;
    this.targetDistance = 46;
    this.target = new THREE.Vector3(0, 4.2, 0);
    this.initialized = false;
    this.set({ yaw: this.yaw, pitch: this.pitch, distance: this.distance }, true);
  }

  set({ yaw, pitch, distance } = {}, immediate = false) {
    if (typeof yaw === 'number') this.yaw = yaw;
    if (typeof pitch === 'number') this.pitch = THREE.MathUtils.clamp(pitch, 0.16, 1.24);
    if (typeof distance === 'number') {
      this.targetDistance = THREE.MathUtils.clamp(distance, 24, 86);
      this.distance = this.targetDistance;
    }
    if (immediate) this.update(0, true);
  }

  rotate(dx, dy) {
    this.yaw -= dx * 0.0045;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.0034, 0.16, 1.24);
  }

  zoom(deltaY) {
    this.targetDistance = THREE.MathUtils.clamp(
      this.targetDistance * (1 + deltaY * 0.0011),
      24,
      86,
    );
  }

  update(dt, immediate = false) {
    this.distance = damp(this.distance, this.targetDistance, 6, dt);
    const offset = new THREE.Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch),
    ).multiplyScalar(this.distance);
    const desired = this.target.clone().add(offset);
    if (immediate || !this.initialized) {
      this.camera.position.copy(desired);
      this.initialized = true;
    } else {
      this.camera.position.lerp(desired, 1 - Math.exp(-4.5 * dt));
    }
    this.camera.lookAt(this.target);
  }

  /** 开场时缓慢环绕数据空间 */
  cinematic(dt, elapsed) {
    const angle = elapsed * 0.075 + 0.9;
    const radius = 56;
    this.camera.position.set(
      Math.cos(angle) * radius,
      24 + Math.sin(elapsed * 0.13) * 5,
      Math.sin(angle) * radius,
    );
    this.camera.lookAt(0, 4, 0);
  }
}

// -----------------------------------------------------------------------------
// 世界
// -----------------------------------------------------------------------------
export function createWorld(scene) {
  if (!scene) scene = new THREE.Scene();
  scene.background = new THREE.Color(0x02040c);

  // 光照：样本主要靠自发光，这里补充少量环境光让地面与平面有层次
  const ambient = new THREE.AmbientLight(0x5a7fb0, 1.5);
  scene.add(ambient);
  const hemi = new THREE.HemisphereLight(0x9ac8ff, 0x061020, 1.1);
  scene.add(hemi);
  const keyLight = new THREE.DirectionalLight(0xaed4ff, 1.6);
  keyLight.position.set(14, 30, 12);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x2f6fa8, 0.9);
  rimLight.position.set(-18, 10, -16);
  scene.add(rimLight);
  const coreLight = new THREE.PointLight(0x4fe0ff, 60, 70, 2);
  coreLight.position.set(0, 13, 0);
  scene.add(coreLight);

  const starfield = createStarfield(scene);
  const nebula = createNebula(scene);
  const dust = createDataDust(scene);
  const ground = createGround(scene);
  const plane = createDecisionPlane(scene);

  const textures = {
    glow: createGlowTexture(256),
    ring: createRingTexture(128),
    cross: createCrossTexture(128),
  };

  const sampleGroup = new THREE.Group();
  scene.add(sampleGroup);

  const effects = [];
  let elapsed = 0;
  let currentLevel = null;
  let samples = [];
  let hoveredId = null;

  const samplesById = new Map();

  function applyPlaneTransform() {
    const theta = plane.currentAngle * DEG;
    const nx = Math.cos(theta);
    const nz = Math.sin(theta);
    plane.group.position.set(nx * plane.currentOffset, 0, nz * plane.currentOffset);
    plane.group.rotation.y = Math.PI / 2 - theta;
    plane.boundaryGroup.position.set(nx * plane.currentOffset, 0.03, nz * plane.currentOffset);
    plane.boundaryGroup.rotation.y = plane.group.rotation.y;
  }

  function disposeSamples() {
    for (const sample of samples) {
      sampleGroup.remove(sample.group);
      scene.remove(sample.footprint);
      scene.remove(sample.stem);
      sample.group.traverse((child) => {
        if (child.isMesh || child.isSprite || child.isLine) {
          child.geometry?.dispose?.();
          if (child.material) {
            if (Array.isArray(child.material)) child.material.forEach((item) => item.dispose());
            else child.material.dispose();
          }
        }
      });
      sample.footprint.geometry.dispose();
      sample.footprint.material.dispose();
      sample.stem.geometry.dispose();
      sample.stem.material.dispose();
    }
    samples = [];
    samplesById.clear();
  }

  function setHoveredSample(id) {
    hoveredId = id;
  }

  /** 开场画面里隐藏 3D 文字标注，避免与标题文字抢视觉焦点 */
  function setAnnotationsVisible(visible) {
    ground.label1.visible = visible;
    ground.label2.visible = visible;
    plane.normalLabel.visible = visible;
    plane.planeLabel.visible = visible;
  }

  function loadLevel(level) {
    currentLevel = level;
    disposeSamples();
    clearEvaluation();
    const list = level.samples.map((sample, index) => {
      const visual = createSampleVisual(sample, textures, scene);
      sampleGroup.add(visual.group);
      visual.spawnDelay = index * 0.022;
      visual.spawnScale = 0;
      visual.group.scale.setScalar(0.01);
      samples.push(visual);
      samplesById.set(sample.id, visual);
      return visual;
    });
    void list.length;
    // 重置平面到本关初始姿态
    plane.targetAngle = level.defaultPlane.angle;
    plane.targetOffset = level.defaultPlane.offset;
    plane.currentAngle = level.defaultPlane.angle;
    plane.currentOffset = level.defaultPlane.offset;
    applyPlaneTransform();
    sampleGroup.scale.setScalar(1);
    return world;
  }

  function classify() {
    if (!currentLevel) return null;
    return classifySamples(currentLevel.samples, plane.targetAngle, plane.targetOffset);
  }

  function evaluate() {
    if (!currentLevel) return null;
    const result = classifySamples(currentLevel.samples, plane.targetAngle, plane.targetOffset);
    for (const visual of samples) {
      const item = result.results.find((entry) => entry.id === visual.data.id);
      visual.evaluated = true;
      visual.correct = item ? item.correct : false;
      visual.markerRing.material.opacity = visual.correct ? 0.62 : 0;
      visual.cross.material.opacity = visual.correct ? 0 : 1;
      visual.footprint.material.opacity = visual.correct ? 0.55 : 0.85;
    }
    // 平面冲击波
    const theta = plane.currentAngle * DEG;
    spawnGroundShockwave(
      new THREE.Vector3(
        Math.cos(theta) * plane.currentOffset,
        0.06,
        Math.sin(theta) * plane.currentOffset,
      ),
      0x7df7e6,
    );
    // 错误样本处的小型红色涟漪（最多 10 个，避免视觉过载）
    let spawned = 0;
    for (const visual of samples) {
      if (!visual.correct && spawned < 10) {
        spawnSampleRing(visual.data);
        spawned += 1;
      }
    }
    return result;
  }

  function clearEvaluation() {
    for (const visual of samples) {
      visual.evaluated = false;
      visual.correct = null;
      visual.markerRing.material.opacity = 0;
      visual.cross.material.opacity = 0;
      visual.footprint.material.opacity = 0.4;
    }
  }

  function setPlane(pose, { immediate = false } = {}) {
    if (!pose) return getPlanePose();
    if (typeof pose.angle === 'number') {
      plane.targetAngle = normalizeAngle(pose.angle);
      if (immediate) plane.currentAngle = plane.targetAngle;
    }
    if (typeof pose.offset === 'number') {
      plane.targetOffset = THREE.MathUtils.clamp(pose.offset, SPACE.offsetMin, SPACE.offsetMax);
      if (immediate) plane.currentOffset = plane.targetOffset;
    }
    applyPlaneTransform();
    return getPlanePose();
  }

  function getPlanePose() {
    return {
      angle: plane.targetAngle,
      offset: plane.targetOffset,
      currentAngle: plane.currentAngle,
      currentOffset: plane.currentOffset,
    };
  }

  function spawnGroundShockwave(position, color) {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.02, 72),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.copy(position);
    scene.add(mesh);
    effects.push({ mesh, kind: 'shock', life: 0, duration: 1.25 });
  }

  function spawnSampleRing(sample) {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.34, 0.4, 32),
      new THREE.MeshBasicMaterial({
        color: 0xff6b7e,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(sample.x, 0.05, sample.z);
    scene.add(mesh);
    effects.push({ mesh, kind: 'sampleRing', life: 0, duration: 0.95 });
  }

  function spawnPassBurst() {
    const position = new THREE.Vector3(
      Math.cos(plane.currentAngle * DEG) * plane.currentOffset,
      0.06,
      Math.sin(plane.currentAngle * DEG) * plane.currentOffset,
    );
    spawnGroundShockwave(position, 0x43e6a0);
    window.setTimeout(() => spawnGroundShockwave(position, 0x7df7e6), 220);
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
      if (effect.kind === 'shock') {
        effect.mesh.scale.setScalar(1 + progress * 16);
        effect.mesh.material.opacity = 0.82 * (1 - progress);
      } else if (effect.kind === 'sampleRing') {
        effect.mesh.scale.setScalar(1 + progress * 3.2);
        effect.mesh.material.opacity = 0.85 * (1 - progress);
      }
    }
  }

  function updateSamples(dt) {
    for (const visual of samples) {
      // 出场动画
      if (visual.spawnScale < 1) {
        const timer = Math.max(0, elapsed - visual.spawnDelay);
        visual.spawnScale = Math.min(1, 0.02 + timer * 4.2);
        const scale = visual.spawnScale;
        visual.group.scale.setScalar(scale);
      }
      // 上下浮动
      visual.group.position.y =
        visual.baseY + Math.sin(elapsed * visual.bobSpeed + visual.bobPhase) * 0.14;
      visual.group.rotation.y += dt * 0.35;
      // 悬停放大
      const scale = 1 + visual.hover * 0.28;
      visual.mesh.scale.setScalar(scale);
      visual.glow.scale.setScalar(1.9 + visual.hover * 0.7);
      // 结果反馈动画
      if (visual.evaluated) {
        if (visual.correct) {
          visual.sphereMaterial.emissiveIntensity = 1.18 + Math.sin(elapsed * 3.2) * 0.1;
          visual.markerRing.material.opacity = 0.5 + Math.sin(elapsed * 2.4) * 0.14;
          visual.markerRing.scale.setScalar(1.5 + Math.sin(elapsed * 2.1) * 0.08);
        } else {
          visual.sphereMaterial.emissiveIntensity = 1.5 + Math.sin(elapsed * 9.5) * 0.7;
          visual.cross.material.opacity = 0.75 + Math.sin(elapsed * 7.5) * 0.25;
          visual.cross.position.y = 0.72 + Math.sin(elapsed * 4.2) * 0.08;
        }
      } else {
        visual.sphereMaterial.emissiveIntensity = 1.0 + Math.sin(elapsed * 2 + visual.bobPhase) * 0.12;
      }
    }
  }

  function updateHoverVisual(dt) {
    for (const visual of samples) {
      visual.hoverTarget = visual.data.id === hoveredId ? 1 : 0;
      visual.hover = damp(visual.hover, visual.hoverTarget, 10, dt);
    }
  }

  function update(dt, totalElapsed) {
    if (typeof totalElapsed === 'number') elapsed = totalElapsed;
    else elapsed += dt;

    starfield.rotation.y += dt * 0.0018;
    nebula.rotation.y -= dt * 0.0009;
    dust.rotation.y += dt * 0.006;
    ground.outerRing.material.opacity = 0.34 + Math.sin(elapsed * 1.4) * 0.07;
    ground.innerRing.rotation.z += dt * 0.02;

    // 决策平面平滑跟随目标姿态
    plane.currentAngle = dampAngleDegrees(plane.currentAngle, plane.targetAngle, 16, dt);
    plane.currentOffset = damp(plane.currentOffset, plane.targetOffset, 16, dt);
    applyPlaneTransform();
    // 网格缓慢流动 + 手柄呼吸
    plane.gridMaterial.map.offset.y = (plane.gridMaterial.map.offset.y - dt * 0.045) % 1;
    const handlePulse = 1 + Math.sin(elapsed * 2.4) * 0.06;
    plane.handle.scale.setScalar(handlePulse);
    plane.handleRing.material.opacity = 0.65 + Math.sin(elapsed * 2.4) * 0.22;

    updateSamples(dt);
    updateHoverVisual(dt);
    updateEffects(dt);
  }

  const world = {
    scene,
    starfield,
    nebula,
    dust,
    ground,
    plane,
    sampleGroup,
    get samples() {
      return samples;
    },
    get samplesById() {
      return samplesById;
    },
    get elapsed() {
      return elapsed;
    },
    get level() {
      return currentLevel;
    },
    loadLevel,
    setPlane,
    getPlanePose,
    applyPlaneTransform,
    evaluate,
    clearEvaluation,
    classify,
    setHoveredSample,
    getHoveredSample() {
      return hoveredId;
    },
    setAnnotationsVisible,
    get pickTargets() {
      return [plane.body, ...samples.map((sample) => sample.mesh)];
    },
    spawnPassBurst,
    update,
    updateEffects,
  };

  world.update(0, 0);
  return world;
}
