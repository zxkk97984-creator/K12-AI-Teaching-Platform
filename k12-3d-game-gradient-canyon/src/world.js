// =============================================================================
// 3D 世界搭建与逐帧更新
// 包含：深空星空与星云、程序化损失地形（顶点着色 + 网格线 + 边缘发光线）、
//       参数球与轨迹、梯度箭头、目标信标（全局最优 / 局部最优标记）、环绕相机。
//
// 坐标约定：
//   参数坐标 (x, y) → 世界坐标 (x, worldY, -y)
//   世界高度 = BASE_Y + min(loss, heightCap) * heightScale
//   其中 loss = 原始损失函数值 − 本关全局最小值，所以谷底 loss = 0。
// =============================================================================
import * as THREE from 'three';
import { evalRawHeight } from './data.js';
import {
  createGlowTexture,
  createStarTexture,
  createGridTexture,
  createLabelTexture,
  terrainColorAt,
  mulberry32,
} from './textures.js';

/** 谷底所在的世界高度：地形整体悬浮在底座网格上方 */
const BASE_Y = 1.4;
/** 地形网格细分（越大越平滑，也越耗性能） */
const TERRAIN_SEGMENTS = 96;
/** 网格辅助线的细分 */
const GRID_SEGMENTS = 24;

// -----------------------------------------------------------------------------
// 深空背景
// -----------------------------------------------------------------------------
function createStarfield(scene) {
  const random = mulberry32(20260218);
  const count = 7200;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const palette = [
    [1.0, 1.0, 1.0],
    [0.72, 0.86, 1.0],
    [1.0, 0.94, 0.8],
    [0.8, 0.9, 1.0],
    [0.95, 0.82, 0.9],
  ];
  for (let i = 0; i < count; i += 1) {
    const radius = 900 + random() * 1500;
    const theta = random() * Math.PI * 2;
    const phi = Math.acos(2 * random() - 1);
    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = radius * Math.cos(phi) * 0.65;
    positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
    const base = palette[Math.floor(random() * palette.length)];
    const brightness = 0.5 + random() * 0.5;
    colors[i * 3] = base[0] * brightness;
    colors[i * 3 + 1] = base[1] * brightness;
    colors[i * 3 + 2] = base[2] * brightness;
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
    opacity: 0.92,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  scene.add(points);
  return points;
}

function createNebula(scene, glowTexture) {
  const random = mulberry32(778899);
  const group = new THREE.Group();
  const colors = [0x4a3f9e, 0x2a6da8, 0x8a4f7a, 0x2f7f8a, 0x5f3f9a];
  for (let i = 0; i < 7; i += 1) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture,
        color: colors[i % colors.length],
        transparent: true,
        opacity: 0.05 + random() * 0.045,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const angle = random() * Math.PI * 2;
    const radius = 700 + random() * 800;
    sprite.position.set(Math.cos(angle) * radius, (random() - 0.4) * 500, Math.sin(angle) * radius);
    const scale = 650 + random() * 750;
    sprite.scale.set(scale, scale, 1);
    group.add(sprite);
  }
  scene.add(group);
  return group;
}

// -----------------------------------------------------------------------------
// 损失 → 世界高度
// -----------------------------------------------------------------------------
function levelLoss(level, x, y) {
  return evalRawHeight(level, x, y) - level.minValue;
}

/**
 * 损失 → 世界高度。
 * 为了让峡谷细节更清楚，这里做了一次单调的非线性缩放：
 *   display = sqrt(min(loss, heightCap) / heightCap) ∈ [0, 1]
 *   世界高度 = BASE_Y + display × heightScale
 * 它不改变“损失越大、地势越高”的关系，只压缩高处、放大谷底附近的细节。
 */
function lossToWorldY(level, loss) {
  const ratio = Math.min(Math.max(loss, 0), level.heightCap) / level.heightCap;
  return BASE_Y + Math.sqrt(ratio) * level.heightScale;
}

/** 地形配色：按损失归一化后取色（同样单调） */
function colorT(level, loss) {
  return Math.pow(Math.min(1, Math.max(0, loss) / level.colorCap), 0.5);
}

// -----------------------------------------------------------------------------
// 地形
// -----------------------------------------------------------------------------
function buildTerrainGeometry(level) {
  const bounds = level.bounds;
  const geometry = new THREE.PlaneGeometry(bounds * 2, bounds * 2, TERRAIN_SEGMENTS, TERRAIN_SEGMENTS);
  geometry.rotateX(-Math.PI / 2);

  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 3);
  const color = new THREE.Color();
  const targetGlow = new THREE.Color(0.35, 1.0, 0.92);

  for (let i = 0; i < position.count; i += 1) {
    const px = position.getX(i);
    const paramY = -position.getZ(i);
    const loss = levelLoss(level, px, paramY);
    position.setY(i, lossToWorldY(level, loss));

    // 顶点着色：谷底青色 → 越高越偏紫色/橙红；接近目标阈值处额外提亮，形成“安全区”光带
    const t = colorT(level, loss);
    const rgb = terrainColorAt(t);
    const safe = Math.max(0, 1 - loss / Math.max(0.001, level.targetLoss * 2.4));
    color.setRGB(rgb[0], rgb[1], rgb[2]);
    if (safe > 0) color.lerp(targetGlow, safe * 0.5);
    // 高处略微压暗，低处保留亮度，强化“谷底发光”的观感
    const shade = 0.76 + (1 - t) * 0.26;
    colors[i * 3] = color.r * shade;
    colors[i * 3 + 1] = color.g * shade;
    colors[i * 3 + 2] = color.b * shade;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function buildCoarseGridGeometry(level) {
  // 低细分的地形，用线框材质叠在精细网格上，形成“扫描网格”的科技感
  const bounds = level.bounds;
  const geometry = new THREE.PlaneGeometry(bounds * 2, bounds * 2, GRID_SEGMENTS, GRID_SEGMENTS);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i += 1) {
    const px = position.getX(i);
    const paramY = -position.getZ(i);
    const loss = levelLoss(level, px, paramY);
    position.setY(i, lossToWorldY(level, loss) + 0.04);
  }
  position.needsUpdate = true;
  return geometry;
}

/**
 * 地形裙边：把地形四条边向下延伸成“漂浮岩块”的侧壁，
 * 避免从侧面看时地形像一张薄纸。
 */
function buildSkirtGeometry(level, terrainGeometry) {
  const n = TERRAIN_SEGMENTS;
  const position = terrainGeometry.attributes.position;
  const index = (col, row) => row * (n + 1) + col;
  const bottomY = BASE_Y - 2.4;
  const vertices = [];
  const push = (x, y, z) => vertices.push(x, y, z);

  const edgeLoops = [
    Array.from({ length: n + 1 }, (_, col) => index(col, 0)),
    Array.from({ length: n + 1 }, (_, row) => index(n, row)),
    Array.from({ length: n + 1 }, (_, col) => index(n - col, n)),
    Array.from({ length: n + 1 }, (_, row) => index(0, n - row)),
  ];

  for (const loop of edgeLoops) {
    for (let i = 0; i < loop.length - 1; i += 1) {
      const a = loop[i];
      const b = loop[i + 1];
      const ax = position.getX(a);
      const ay = position.getY(a);
      const az = position.getZ(a);
      const bx = position.getX(b);
      const by = position.getY(b);
      const bz = position.getZ(b);
      // 两个三角形组成一个四边形侧壁
      push(ax, ay, az);
      push(ax, bottomY, az);
      push(bx, bottomY, bz);
      push(ax, ay, az);
      push(bx, bottomY, bz);
      push(bx, by, bz);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function buildRimLine(level, terrainGeometry) {
  const n = TERRAIN_SEGMENTS;
  const position = terrainGeometry.attributes.position;
  const index = (col, row) => row * (n + 1) + col;
  const points = [];
  for (let col = 0; col <= n; col += 1) points.push(index(col, 0));
  for (let row = 1; row <= n; row += 1) points.push(index(n, row));
  for (let col = n - 1; col >= 0; col -= 1) points.push(index(col, n));
  for (let row = n - 1; row >= 1; row -= 1) points.push(index(0, row));
  const positions = new Float32Array(points.length * 3);
  for (let i = 0; i < points.length; i += 1) {
    const id = points[i];
    positions[i * 3] = position.getX(id);
    positions[i * 3 + 1] = position.getY(id) + 0.05;
    positions[i * 3 + 2] = position.getZ(id);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  return geometry;
}

// -----------------------------------------------------------------------------
// 参数球 / 轨迹 / 箭头
// -----------------------------------------------------------------------------
function createBall(glowTexture) {
  const group = new THREE.Group();

  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.46, 40, 28),
    new THREE.MeshStandardMaterial({
      color: 0xbafff4,
      emissive: 0x2be6c4,
      emissiveIntensity: 1.5,
      roughness: 0.22,
      metalness: 0.25,
    }),
  );
  group.add(sphere);

  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
  );
  group.add(core);

  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0x54f5dc,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  halo.scale.set(2.7, 2.7, 1);
  group.add(halo);

  const light = new THREE.PointLight(0x53f2da, 2.2, 26, 1.6);
  group.add(light);

  const surfaceRing = new THREE.Mesh(
    new THREE.RingGeometry(0.62, 0.74, 64),
    new THREE.MeshBasicMaterial({
      color: 0x7dffe9,
      transparent: true,
      opacity: 0.7,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  surfaceRing.rotation.x = -Math.PI / 2;
  surfaceRing.position.y = -0.46;
  group.add(surfaceRing);

  return { group, sphere, core, halo, surfaceRing, light };
}

function createTrail(glowTexture) {
  const maxPoints = 420;
  const positions = new Float32Array(maxPoints * 3);
  const geometry = new THREE.BufferGeometry();
  const attribute = new THREE.BufferAttribute(positions, 3);
  attribute.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', attribute);
  geometry.setDrawRange(0, 0);
  const material = new THREE.LineBasicMaterial({
    color: 0x9ffcf0,
    transparent: true,
    opacity: 0.7,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const line = new THREE.Line(geometry, material);
  line.frustumCulled = false;

  // 轨迹上再叠加一层发光点，让下降路径在亮色谷底也清晰可见
  const dotGeometry = new THREE.BufferGeometry();
  const dotAttribute = new THREE.BufferAttribute(positions.slice(), 3);
  dotAttribute.setUsage(THREE.DynamicDrawUsage);
  dotGeometry.setAttribute('position', dotAttribute);
  dotGeometry.setDrawRange(0, 0);
  const dots = new THREE.Points(
    dotGeometry,
    new THREE.PointsMaterial({
      color: 0xd8fff8,
      size: 0.34,
      map: glowTexture,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    }),
  );
  dots.frustumCulled = false;

  return {
    line,
    dots,
    positions,
    attribute,
    dotAttribute,
    dotGeometry,
    maxPoints,
    count: 0,
    push(x, y, z) {
      if (this.count >= this.maxPoints) {
        this.positions.copyWithin(0, 3);
        this.count = this.maxPoints - 1;
      }
      this.positions[this.count * 3] = x;
      this.positions[this.count * 3 + 1] = y;
      this.positions[this.count * 3 + 2] = z;
      this.count += 1;
      this.attribute.needsUpdate = true;
      this.dotAttribute.needsUpdate = true;
      geometry.setDrawRange(0, this.count);
      this.dotGeometry.setDrawRange(0, this.count);
    },
    clear() {
      this.count = 0;
      geometry.setDrawRange(0, 0);
      this.dotGeometry.setDrawRange(0, 0);
      this.attribute.needsUpdate = true;
      this.dotAttribute.needsUpdate = true;
    },
  };
}

function createArrows() {
  const gradient = new THREE.ArrowHelper(
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(),
    2.2,
    0xffc46b,
    0.55,
    0.34,
  );
  const descent = new THREE.ArrowHelper(
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(),
    2.2,
    0x5df2d6,
    0.55,
    0.34,
  );
  gradient.line.material.transparent = true;
  gradient.line.material.opacity = 0.9;
  descent.line.material.transparent = true;
  descent.line.material.opacity = 0.95;
  gradient.renderOrder = 6;
  descent.renderOrder = 6;
  return { gradient, descent };
}

// -----------------------------------------------------------------------------
// 标记（谷底信标 / 浅坑警示）
// -----------------------------------------------------------------------------
function createMarkers(level, glowTexture) {
  const group = new THREE.Group();
  const markers = [];

  const makeRing = (color, inner, outer) =>
    new THREE.Mesh(
      new THREE.RingGeometry(inner, outer, 72),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );

  const makeBeam = (color) =>
    new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.34, 5.2, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.1,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );

  const makeLabel = (text, color, border) => {
    const { texture, aspect } = createLabelTexture(text, {
      color,
      border,
      fontSize: 30,
    });
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    const height = 1.05;
    sprite.scale.set(height * aspect, height, 1);
    return sprite;
  };

  // 全局最优（谷底）信标
  const targetX = level.minX;
  const targetY = level.minY;
  const targetWorldY = lossToWorldY(level, 0);
  const ring = makeRing(0x6dffe0, 1.28, 1.5);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(targetX, targetWorldY + 0.07, -targetY);
  group.add(ring);

  const ring2 = makeRing(0xbafff2, 0.5, 0.58);
  ring2.rotation.x = -Math.PI / 2;
  ring2.position.set(targetX, targetWorldY + 0.1, -targetY);
  group.add(ring2);

  const beam = makeBeam(0x5df2d6);
  beam.position.set(targetX, targetWorldY + 2.6, -targetY);
  group.add(beam);

  const label = makeLabel('谷底 · 目标', '#bafff2', 'rgba(93, 242, 214, 0.6)');
  label.position.set(targetX, targetWorldY + 4.4, -targetY);
  group.add(label);

  markers.push({ ring, ring2, beam, label, baseY: targetWorldY });

  // 额外的地形标记（如第 5、6 关的浅坑/窄坑）
  for (const landmark of level.landmarks || []) {
    const loss = levelLoss(level, landmark.x, landmark.y);
    const worldY = lossToWorldY(level, loss);
    const trapRing = makeRing(0xffb066, 1.0, 1.16);
    trapRing.rotation.x = -Math.PI / 2;
    trapRing.position.set(landmark.x, worldY + 0.08, -landmark.y);
    group.add(trapRing);
    const trapLabel = makeLabel(landmark.label, '#ffd9a8', 'rgba(255, 196, 107, 0.55)');
    trapLabel.position.set(landmark.x, worldY + 2.1, -landmark.y);
    group.add(trapLabel);
    markers.push({ ring: trapRing, ring2: null, beam: null, label: trapLabel, baseY: worldY, trap: true });
  }

  return { group, markers };
}

// -----------------------------------------------------------------------------
// 相机环绕
// -----------------------------------------------------------------------------
export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.yaw = 0.85;
    this.pitch = 0.62;
    this.distance = 48;
    this.targetDistance = 48;
    this.minDistance = 16;
    this.maxDistance = 92;
    this.minPitch = 0.14;
    this.maxPitch = 1.36;
    this.focus = new THREE.Vector3(0, 2.2, 0);
    this.targetFocus = new THREE.Vector3(0, 2.2, 0);
    this.initialized = false;
    this._position = new THREE.Vector3();
  }

  rotate(dx, dy) {
    this.yaw -= dx * 0.0052;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.0042, this.minPitch, this.maxPitch);
  }

  zoom(deltaY) {
    this.targetDistance = THREE.MathUtils.clamp(
      this.targetDistance * Math.exp(deltaY * 0.0011),
      this.minDistance,
      this.maxDistance,
    );
  }

  setFocus(point, { instant = false } = {}) {
    this.targetFocus.copy(point);
    if (instant || !this.initialized) {
      this.focus.copy(point);
      this.initialized = true;
    }
  }

  setDistance(distance, { instant = false } = {}) {
    this.targetDistance = THREE.MathUtils.clamp(distance, this.minDistance, this.maxDistance);
    if (instant) this.distance = this.targetDistance;
  }

  setPose({ yaw, pitch, distance } = {}) {
    if (typeof yaw === 'number') this.yaw = yaw;
    if (typeof pitch === 'number') this.pitch = THREE.MathUtils.clamp(pitch, this.minPitch, this.maxPitch);
    if (typeof distance === 'number') {
      this.setDistance(distance, { instant: true });
    }
  }

  update(dt, options = {}) {
    const { cinematic = false } = options;
    if (cinematic) {
      this.yaw += dt * 0.12;
      this.pitch = 0.58;
      this.targetDistance = 52;
    }
    const smooth = 1 - Math.exp(-dt * 3.4);
    this.distance += (this.targetDistance - this.distance) * Math.min(1, smooth * 1.3);
    this.focus.lerp(this.targetFocus, Math.min(1, smooth));

    const cosPitch = Math.cos(this.pitch);
    this._position.set(
      this.focus.x + Math.sin(this.yaw) * cosPitch * this.distance,
      this.focus.y + Math.sin(this.pitch) * this.distance,
      this.focus.z + Math.cos(this.yaw) * cosPitch * this.distance,
    );
    this.camera.position.copy(this._position);
    this.camera.lookAt(this.focus);
  }
}

// -----------------------------------------------------------------------------
// 世界创建
// -----------------------------------------------------------------------------
export function createWorld(scene) {
  scene.background = new THREE.Color(0x02030a);
  scene.fog = new THREE.FogExp2(0x02030a, 0.0016);

  const glowTexture = createGlowTexture(256);
  const starfield = createStarfield(scene);
  const nebula = createNebula(scene, glowTexture);

  // 灯光：整体偏冷，山谷低处由参数球与信标提供局部亮光
  const ambient = new THREE.AmbientLight(0x6b7fae, 0.85);
  scene.add(ambient);
  const keyLight = new THREE.DirectionalLight(0xdff4ff, 1.25);
  keyLight.position.set(28, 46, 20);
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0x4f7cff, 0.55);
  fillLight.position.set(-30, 18, -26);
  scene.add(fillLight);
  const warmLight = new THREE.PointLight(0xff9a5c, 0.8, 90, 1.7);
  warmLight.position.set(-22, 16, -18);
  scene.add(warmLight);

  // 全息底座
  const baseGroup = new THREE.Group();
  const gridTexture = createGridTexture(1024);
  const basePlane = new THREE.Mesh(
    new THREE.PlaneGeometry(76, 76),
    new THREE.MeshBasicMaterial({
      map: gridTexture,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  basePlane.rotation.x = -Math.PI / 2;
  basePlane.position.y = -1.5;
  baseGroup.add(basePlane);

  const baseGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0x1f7fa8,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  baseGlow.position.set(0, -1.1, 0);
  baseGlow.scale.set(44, 44, 1);
  baseGroup.add(baseGlow);
  scene.add(baseGroup);

  // 地形容器
  const terrainGroup = new THREE.Group();
  scene.add(terrainGroup);

  const terrainMaterial = new THREE.MeshLambertMaterial({
    vertexColors: true,
    emissive: 0x0a1626,
    emissiveIntensity: 0.55,
  });
  let terrainMesh = null;
  let gridMesh = null;
  let rimLine = null;
  let skirtMesh = null;
  const skirtMaterial = new THREE.MeshLambertMaterial({
    color: 0x0a1626,
    emissive: 0x07131f,
    emissiveIntensity: 0.7,
    side: THREE.DoubleSide,
  });

  const ball = createBall(glowTexture);
  scene.add(ball.group);

  const trail = createTrail(glowTexture);
  scene.add(trail.line);
  scene.add(trail.dots);

  const arrows = createArrows();
  scene.add(arrows.gradient);
  scene.add(arrows.descent);

  let markers = null;
  let currentLevel = null;
  let startRing = null;

  const world = {
    scene,
    starfield,
    nebula,
    ball,
    trail,
    terrainMesh: null,
    pickTargets: [],
    markers: [],
    startRing: null,

    /** 本关全局最小值 */
    get globalMin() {
      return currentLevel ? { x: currentLevel.minX, y: currentLevel.minY } : { x: 0, y: 0 };
    },

    lossAt(x, y) {
      return currentLevel ? levelLoss(currentLevel, x, y) : 0;
    },

    surfaceWorldY(x, y) {
      if (!currentLevel) return BASE_Y;
      return lossToWorldY(currentLevel, levelLoss(currentLevel, x, y));
    },

    paramToWorld(x, y, target = new THREE.Vector3()) {
      return target.set(x, this.surfaceWorldY(x, y), -y);
    },

    /** 切换到某一关：重建地形、重置球与轨迹、刷新目标标记 */
    setLevel(level) {
      currentLevel = level;
      this.currentLevel = level;

      if (terrainMesh) {
        terrainGroup.remove(terrainMesh);
        terrainMesh.geometry.dispose();
        terrainMesh = null;
      }
      if (gridMesh) {
        terrainGroup.remove(gridMesh);
        gridMesh.geometry.dispose();
        gridMesh = null;
      }
      if (rimLine) {
        terrainGroup.remove(rimLine);
        rimLine.geometry.dispose();
        rimLine = null;
      }
      if (skirtMesh) {
        terrainGroup.remove(skirtMesh);
        skirtMesh.geometry.dispose();
        skirtMesh = null;
      }
      if (this.bottomLine) {
        terrainGroup.remove(this.bottomLine);
        this.bottomLine.geometry.dispose();
        this.bottomLine.material.dispose();
        this.bottomLine = null;
      }

      const geometry = buildTerrainGeometry(level);
      terrainMesh = new THREE.Mesh(geometry, terrainMaterial);
      terrainMesh.name = 'loss-terrain';
      terrainMesh.userData.pickable = true;
      terrainGroup.add(terrainMesh);
      this.terrainMesh = terrainMesh;
      this.pickTargets = [terrainMesh];

      const skirtGeometry = buildSkirtGeometry(level, geometry);
      skirtMesh = new THREE.Mesh(skirtGeometry, skirtMaterial);
      terrainGroup.add(skirtMesh);

      // 岩块底部的发光边线
      const bottomLinePoints = [];
      const half = level.bounds;
      const bottomY = BASE_Y - 2.4;
      const corners = [
        [-half, -half],
        [half, -half],
        [half, half],
        [-half, half],
      ];
      for (const [cx, cz] of corners) bottomLinePoints.push(new THREE.Vector3(cx, bottomY, cz));
      bottomLinePoints.push(new THREE.Vector3(-half, bottomY, -half));
      const bottomGeometry = new THREE.BufferGeometry().setFromPoints(bottomLinePoints);
      const bottomLine = new THREE.Line(
        bottomGeometry,
        new THREE.LineBasicMaterial({
          color: 0x3fd9c8,
          transparent: true,
          opacity: 0.4,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      terrainGroup.add(bottomLine);
      this.bottomLine = bottomLine;

      const coarseGeometry = buildCoarseGridGeometry(level);
      gridMesh = new THREE.Mesh(
        coarseGeometry,
        new THREE.MeshBasicMaterial({
          color: 0x9ffcf0,
          wireframe: true,
          transparent: true,
          opacity: 0.05,
          depthWrite: false,
        }),
      );
      terrainGroup.add(gridMesh);

      const rimGeometry = buildRimLine(level, geometry);
      rimLine = new THREE.LineLoop(
        rimGeometry,
        new THREE.LineBasicMaterial({
          color: 0x62f2dd,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      terrainGroup.add(rimLine);

      if (markers) {
        scene.remove(markers.group);
        markers.group.traverse((child) => {
          if (child.geometry) child.geometry.dispose();
          if (child.material) {
            if (child.material.map) child.material.map.dispose();
            child.material.dispose();
          }
        });
        markers = null;
        this.markers = [];
      }
      markers = createMarkers(level, glowTexture);
      scene.add(markers.group);
      this.markers = markers.markers;

      if (startRing) {
        scene.remove(startRing);
        startRing.geometry.dispose();
        startRing.material.dispose();
        startRing = null;
      }
      const startY = this.surfaceWorldY(level.start.x, level.start.y);
      startRing = new THREE.Mesh(
        new THREE.RingGeometry(0.55, 0.68, 48),
        new THREE.MeshBasicMaterial({
          color: 0x9fd9ff,
          transparent: true,
          opacity: 0.5,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      startRing.rotation.x = -Math.PI / 2;
      startRing.position.set(level.start.x, startY + 0.07, -level.start.y);
      scene.add(startRing);
      this.startRing = startRing;

      trail.clear();
      this.setBallParam(level.start.x, level.start.y);
      this.setArrowsVisible(false);
      this.setArrows(0, 0);
      return this;
    },

    /** 把参数球放到参数坐标 (x, y) 对应的地表上 */
    setBallParam(x, y) {
      const surfaceY = this.surfaceWorldY(x, y);
      ball.group.position.set(x, surfaceY + 0.5, -y);
      ball.surfaceRing.position.y = -0.5 + 0.03;
      this.ballParam = { x, y };
      return surfaceY;
    },

    addTrailPoint(x, y) {
      const surfaceY = this.surfaceWorldY(x, y);
      trail.push(x, surfaceY + 0.14, -y);
    },

    clearTrail() {
      trail.clear();
    },

    /** 设置两根箭头：橙 = 梯度（上升最快），青 = 下坡方向 */
    setArrows(gx, gy, visible = true) {
      const magnitude = Math.hypot(gx, gy);
      const show = visible && magnitude > 1e-4;
      arrows.gradient.visible = show;
      arrows.descent.visible = show;
      if (!show) return;
      const originY = this.surfaceWorldY(this.ballParam.x, this.ballParam.y) + 1.05;
      const origin = new THREE.Vector3(this.ballParam.x, originY, -this.ballParam.y);
      // 参数 (x,y) 与 世界 (x,-y) 的映射：梯度方向 (gx, gy) → 世界 (gx, 0, -gy)
      const up = new THREE.Vector3(gx, 0, -gy).normalize();
      const down = up.clone().multiplyScalar(-1);
      const length = THREE.MathUtils.clamp(1.5 + magnitude * 0.6, 1.5, 3.4);
      arrows.gradient.position.copy(origin);
      arrows.gradient.setDirection(up);
      arrows.gradient.setLength(length, length * 0.28, length * 0.17);
      arrows.descent.position.copy(origin);
      arrows.descent.setDirection(down);
      arrows.descent.setLength(length, length * 0.28, length * 0.17);
    },

    setArrowsVisible(visible) {
      arrows.gradient.visible = visible;
      arrows.descent.visible = visible;
    },

    /** 射线拾取地形，返回参数坐标与损失值 */
    pick(raycaster) {
      if (!terrainMesh) return null;
      const hits = raycaster.intersectObject(terrainMesh, false);
      if (!hits.length) return null;
      const point = hits[0].point;
      const x = point.x;
      const y = -point.z;
      return { x, y, loss: this.lossAt(x, y), point };
    },

    setTrailOpacity(opacity) {
      trail.line.material.opacity = opacity;
    },

    /** 调试用：返回两根箭头与球的位置，便于自动化验收确认箭头可见 */
    getArrowState() {
      return {
        gradient: {
          visible: arrows.gradient.visible,
          direction: arrows.gradient.getWorldDirection(new THREE.Vector3()).toArray(),
        },
        descent: { visible: arrows.descent.visible },
        ball: ball.group.position.toArray(),
      };
    },

    update(dt, elapsed) {
      starfield.rotation.y += dt * 0.0012;
      nebula.rotation.y -= dt * 0.0006;
      basePlane.rotation.z += dt * 0.006;

      // 参数球：呼吸缩放 + 光环脉动
      const pulse = 1 + Math.sin(elapsed * 2.6) * 0.05;
      ball.halo.scale.setScalar(2.7 * pulse);
      ball.surfaceRing.scale.setScalar(1 + Math.sin(elapsed * 2.2) * 0.09);
      ball.core.scale.setScalar(1 + Math.sin(elapsed * 4.1) * 0.08);
      ball.light.intensity = 1.9 + Math.sin(elapsed * 2.3) * 0.35;

      // 信标脉动
      for (const marker of this.markers) {
        if (marker.ring) {
          const ringPulse = 1 + Math.sin(elapsed * 2.1 + (marker.trap ? 1.2 : 0)) * 0.1;
          marker.ring.scale.setScalar(ringPulse);
          marker.ring.material.opacity = (marker.trap ? 0.5 : 0.62) + Math.sin(elapsed * 2.1) * 0.14;
        }
        if (marker.ring2) marker.ring2.scale.setScalar(1 + Math.sin(elapsed * 3.4) * 0.18);
        if (marker.beam) marker.beam.material.opacity = 0.1 + Math.sin(elapsed * 1.6) * 0.04;
        if (marker.label) {
          marker.label.position.y = marker.baseY + (marker.trap ? 2.1 : 4.4) + Math.sin(elapsed * 1.3) * 0.08;
        }
      }
      if (startRing) {
        startRing.material.opacity = 0.32 + Math.sin(elapsed * 2.4) * 0.14;
      }
      this.trail.line.material.opacity = 0.5 + Math.sin(elapsed * 1.7) * 0.12;
      this.trail.dots.material.opacity = 0.55 + Math.sin(elapsed * 2.3) * 0.15;
    },
  };

  return world;
}
