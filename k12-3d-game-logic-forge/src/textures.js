// =============================================================================
// 程序化纹理生成（不依赖任何外部图片）
// 电路板、逻辑门符号、文字标签、数值显示屏、光晕、星点。
// =============================================================================
import * as THREE from 'three';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function toTexture(canvas, { repeat = false } = {}) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
  }
  texture.needsUpdate = true;
  return texture;
}

/** 径向渐变光晕（太阳 / 灯泡 / 端口使用） */
export function createGlowTexture(size = 256) {
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.2, 'rgba(255,255,255,0.85)');
  gradient.addColorStop(0.5, 'rgba(255,255,255,0.28)');
  gradient.addColorStop(0.8, 'rgba(255,255,255,0.06)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return toTexture(canvas);
}

/** 圆形柔边星点贴图 */
export function createStarTexture(size = 64) {
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.4, 'rgba(255,255,255,0.85)');
  gradient.addColorStop(0.75, 'rgba(255,255,255,0.16)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return toTexture(canvas);
}

// -----------------------------------------------------------------------------
// 电路板纹理
// -----------------------------------------------------------------------------
export function createCircuitBoardTexture() {
  const canvas = makeCanvas(1024, 1024);
  const ctx = canvas.getContext('2d');
  const random = mulberry32(20260126);

  // 深色底 + 中心径向渐变
  const background = ctx.createRadialGradient(512, 512, 60, 512, 512, 560);
  background.addColorStop(0, '#0d2438');
  background.addColorStop(0.55, '#071729');
  background.addColorStop(1, '#030a14');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 1024, 1024);

  // 网格
  ctx.strokeStyle = 'rgba(80, 200, 255, 0.07)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 1024; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 1024);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(1024, i);
    ctx.stroke();
  }

  // 电路走线：随机折线，带发光
  for (let i = 0; i < 46; i += 1) {
    const startX = Math.floor(random() * 32) * 32;
    const startY = Math.floor(random() * 32) * 32;
    let x = startX;
    let y = startY;
    const points = [[x, y]];
    const segments = 2 + Math.floor(random() * 5);
    for (let s = 0; s < segments; s += 1) {
      const horizontal = s % 2 === 0;
      const length = (1 + Math.floor(random() * 6)) * 32;
      const sign = random() > 0.5 ? 1 : -1;
      if (horizontal) x = Math.max(32, Math.min(992, x + length * sign));
      else y = Math.max(32, Math.min(992, y + length * sign));
      points.push([x, y]);
    }
    const glow = random() > 0.7;
    ctx.strokeStyle = glow ? 'rgba(95, 242, 214, 0.28)' : 'rgba(70, 150, 200, 0.22)';
    ctx.lineWidth = glow ? 3 : 2;
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (let p = 1; p < points.length; p += 1) ctx.lineTo(points[p][0], points[p][1]);
    ctx.stroke();

    // 焊盘
    for (const point of points) {
      ctx.fillStyle = glow ? 'rgba(120, 255, 230, 0.55)' : 'rgba(90, 170, 220, 0.4)';
      ctx.beginPath();
      ctx.arc(point[0], point[1], 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 中心芯片插座区域
  ctx.strokeStyle = 'rgba(95, 242, 214, 0.18)';
  ctx.lineWidth = 2;
  ctx.strokeRect(352, 352, 320, 320);
  for (let i = 0; i < 8; i += 1) {
    const offset = 372 + i * 36;
    ctx.fillStyle = 'rgba(95, 242, 214, 0.3)';
    ctx.fillRect(offset, 344, 18, 8);
    ctx.fillRect(offset, 672, 18, 8);
    ctx.fillRect(344, offset, 8, 18);
    ctx.fillRect(672, offset, 8, 18);
  }

  return toTexture(canvas);
}

// -----------------------------------------------------------------------------
// 逻辑门符号纹理（贴在门立方体的六个面上）
// -----------------------------------------------------------------------------
export function createGateTexture(type) {
  const canvas = makeCanvas(512, 512);
  const ctx = canvas.getContext('2d');
  const configs = {
    AND: { symbol: '&', cn: '与门', en: 'AND', color: '#53e6b0', table: '00→0  01→0  10→0  11→1' },
    OR: { symbol: '≥1', cn: '或门', en: 'OR', color: '#62b8ff', table: '00→0  01→1  10→1  11→1' },
    NOT: { symbol: '¬', cn: '非门', en: 'NOT', color: '#ffc46b', table: '0→1   1→0' },
    XOR: { symbol: '⊕', cn: '异或门', en: 'XOR', color: '#c58cff', table: '00→0  01→1  10→1  11→0' },
    NAND: { symbol: '⊼', cn: '与非门', en: 'NAND', color: '#ff8f6b', table: '00→1  01→1  10→1  11→0' },
  };
  const config = configs[type] || configs.AND;

  // 面板底
  const gradient = ctx.createLinearGradient(0, 0, 0, 512);
  gradient.addColorStop(0, '#0e2436');
  gradient.addColorStop(1, '#061220');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 512, 512);

  // 边框
  ctx.strokeStyle = config.color;
  ctx.lineWidth = 6;
  ctx.strokeRect(18, 18, 476, 476);
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 2;
  ctx.strokeRect(36, 36, 440, 440);

  // 顶部小字
  ctx.fillStyle = 'rgba(180, 220, 245, 0.6)';
  ctx.font = 'bold 22px "Microsoft YaHei", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('LOGIC GATE', 256, 76);

  // 大符号
  ctx.fillStyle = config.color;
  ctx.font = 'bold 190px "Segoe UI Symbol", "Microsoft YaHei", sans-serif';
  ctx.fillText(config.symbol, 256, 270);

  // 中文名 + 英文
  ctx.fillStyle = '#eaf8ff';
  ctx.font = 'bold 44px "Microsoft YaHei", "Segoe UI", sans-serif';
  ctx.fillText(config.cn, 256, 360);
  ctx.fillStyle = config.color;
  ctx.font = 'bold 26px "Segoe UI", sans-serif';
  ctx.fillText(config.en, 256, 398);

  // 真值表
  ctx.fillStyle = 'rgba(200, 235, 255, 0.72)';
  ctx.font = '20px "Cascadia Code", Consolas, monospace';
  ctx.fillText(config.table, 256, 452);

  return toTexture(canvas);
}

// -----------------------------------------------------------------------------
// 文字标签 Sprite 纹理
// -----------------------------------------------------------------------------
export function createLabelTexture(text, options = {}) {
  const {
    color = '#eaf8ff',
    accent = '#5df2d6',
    background = 'rgba(6, 20, 36, 0.78)',
    border = 'rgba(95, 242, 214, 0.45)',
    fontSize = 66,
    width = 512,
    height = 144,
    monospace = false,
  } = options;

  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d');

  // 圆角背景
  const radius = height * 0.28;
  ctx.beginPath();
  ctx.moveTo(radius, 4);
  ctx.lineTo(width - radius, 4);
  ctx.quadraticCurveTo(width - 4, 4, width - 4, radius);
  ctx.lineTo(width - 4, height - radius);
  ctx.quadraticCurveTo(width - 4, height - 4, width - radius, height - 4);
  ctx.lineTo(radius, height - 4);
  ctx.quadraticCurveTo(4, height - 4, 4, height - radius);
  ctx.lineTo(4, radius);
  ctx.quadraticCurveTo(4, 4, radius, 4);
  ctx.closePath();
  ctx.fillStyle = background;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 3;
  ctx.stroke();

  // 左侧强调条
  ctx.fillStyle = accent;
  ctx.fillRect(14, height * 0.24, 6, height * 0.52);

  ctx.font = `${monospace ? '' : 'bold '}${fontSize}px ${monospace ? '"Cascadia Code", Consolas, monospace' : '"Microsoft YaHei", "Segoe UI", sans-serif'}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, width / 2 + 6, height / 2 + 2);

  return toTexture(canvas);
}

// -----------------------------------------------------------------------------
// 第 7 关：二进制数值显示屏（动态重绘）
// -----------------------------------------------------------------------------
export function createMonitorTexture() {
  const canvas = makeCanvas(640, 320);
  const ctx = canvas.getContext('2d');
  const texture = toTexture(canvas);
  let lastKey = '';

  function draw(binary, decimal) {
    const key = `${binary}-${decimal}`;
    if (key === lastKey) return;
    lastKey = key;

    ctx.clearRect(0, 0, 640, 320);
    // 屏幕底
    const gradient = ctx.createLinearGradient(0, 0, 0, 320);
    gradient.addColorStop(0, '#04121f');
    gradient.addColorStop(1, '#020a12');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 640, 320);

    // 外框
    ctx.strokeStyle = 'rgba(95, 242, 214, 0.75)';
    ctx.lineWidth = 5;
    ctx.strokeRect(12, 12, 616, 296);
    ctx.strokeStyle = 'rgba(95, 242, 214, 0.18)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 12; i += 1) {
      ctx.beginPath();
      ctx.moveTo(20, 24 + i * 26);
      ctx.lineTo(48, 24 + i * 26);
      ctx.stroke();
    }

    // 二进制
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(160, 215, 245, 0.7)';
    ctx.font = '22px "Microsoft YaHei", sans-serif';
    ctx.fillText('BINARY · 二进制', 330, 66);

    ctx.fillStyle = '#7df7e6';
    ctx.font = 'bold 118px "Cascadia Code", Consolas, monospace';
    ctx.fillText(binary, 330, 178);

    // 十进制
    ctx.fillStyle = 'rgba(255, 196, 107, 0.95)';
    ctx.font = 'bold 62px "Cascadia Code", Consolas, monospace';
    ctx.fillText(`= ${decimal}`, 330, 268);

    texture.needsUpdate = true;
  }

  draw('0000', 0);
  return { texture, draw };
}

// -----------------------------------------------------------------------------
// 星空（复用基准的点云做法）
// -----------------------------------------------------------------------------
export function createStarfield(scene) {
  const random = mulberry32(8241);
  const count = 7000;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const palette = [
    [1.0, 1.0, 1.0],
    [0.76, 0.86, 1.0],
    [1.0, 0.94, 0.82],
    [0.82, 0.92, 1.0],
  ];
  for (let i = 0; i < count; i += 1) {
    const radius = 240 + random() * 420;
    const theta = random() * Math.PI * 2;
    const phi = Math.acos(2 * random() - 1);
    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = radius * Math.cos(phi) * 0.75 + 30;
    positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
    const color = palette[Math.floor(random() * palette.length)];
    const brightness = 0.55 + random() * 0.45;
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
