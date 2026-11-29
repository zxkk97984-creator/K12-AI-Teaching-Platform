// =============================================================================
// 程序化纹理与贴图生成
// 整个游戏不加载任何外部图片：星点、光晕、全息底座网格、3D 场景中的文字标签
// 全部用 Canvas 在浏览器里实时绘制，保证单文件离线可运行。
// =============================================================================
import * as THREE from 'three';

/** 可复现的伪随机数生成器（保证每次运行的星空/纹理一致） */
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

function toTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** 径向光晕贴图：用于星云、参数球辉光、目标信标 */
export function createGlowTexture(size = 256) {
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const center = size / 2;
  const gradient = ctx.createRadialGradient(center, center, 0, center, center, center);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
  gradient.addColorStop(0.18, 'rgba(255, 255, 255, 0.82)');
  gradient.addColorStop(0.42, 'rgba(255, 255, 255, 0.28)');
  gradient.addColorStop(0.72, 'rgba(255, 255, 255, 0.06)');
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return toTexture(canvas);
}

/** 星点贴图：中心亮、边缘柔和的小圆点 */
export function createStarTexture(size = 64) {
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const center = size / 2;
  const gradient = ctx.createRadialGradient(center, center, 0, center, center, center);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
  gradient.addColorStop(0.25, 'rgba(230, 250, 255, 0.9)');
  gradient.addColorStop(0.55, 'rgba(170, 220, 255, 0.28)');
  gradient.addColorStop(1, 'rgba(140, 200, 255, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return toTexture(canvas);
}

/** 全息底座网格：透明背景 + 青色刻度网格 + 中心微光 */
export function createGridTexture(size = 1024) {
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const glow = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  glow.addColorStop(0, 'rgba(60, 220, 220, 0.16)');
  glow.addColorStop(0.6, 'rgba(40, 140, 190, 0.06)');
  glow.addColorStop(1, 'rgba(20, 80, 140, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  const step = size / 16;
  ctx.lineWidth = 1;
  for (let i = 0; i <= 16; i += 1) {
    const pos = Math.round(i * step) + 0.5;
    ctx.strokeStyle = i % 4 === 0 ? 'rgba(93, 242, 214, 0.34)' : 'rgba(93, 210, 235, 0.14)';
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, size);
    ctx.moveTo(0, pos);
    ctx.lineTo(size, pos);
    ctx.stroke();
  }

  // 四角装饰刻度
  ctx.strokeStyle = 'rgba(93, 242, 214, 0.55)';
  ctx.lineWidth = 2;
  const bracket = size * 0.06;
  const inset = size * 0.035;
  for (const [sx, sy] of [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ]) {
    const x = sx === 1 ? inset : size - inset;
    const y = sy === 1 ? inset : size - inset;
    ctx.beginPath();
    ctx.moveTo(x, y + sy * bracket);
    ctx.lineTo(x, y);
    ctx.lineTo(x + sx * bracket, y);
    ctx.stroke();
  }

  return toTexture(canvas);
}

/**
 * 3D 场景里的文字标签贴图（用于「谷底 / 浅坑」等标记）。
 * @param {string} text 文字内容
 * @param {{ color?: string, bg?: string, size?: number, font?: string }} options
 */
export function createLabelTexture(text, options = {}) {
  const {
    color = '#bafff2',
    border = 'rgba(93, 242, 214, 0.55)',
    bg = 'rgba(4, 20, 32, 0.82)',
    fontSize = 30,
    font = '"Microsoft YaHei", "PingFang SC", "Segoe UI", sans-serif',
    paddingX = 22,
    height = 72,
  } = options;

  const probe = makeCanvas(8, 8).getContext('2d');
  probe.font = `600 ${fontSize}px ${font}`;
  const textWidth = Math.ceil(probe.measureText(text).width);
  const width = textWidth + paddingX * 2;
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d');

  const radius = height / 2;
  ctx.beginPath();
  ctx.moveTo(radius, 1);
  ctx.lineTo(width - radius, 1);
  ctx.arc(width - radius, width === height ? radius : radius, radius - 1, -Math.PI / 2, Math.PI / 2);
  ctx.lineTo(radius, height - 1);
  ctx.arc(radius, radius, radius - 1, Math.PI / 2, (Math.PI * 3) / 2);
  ctx.closePath();
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.font = `600 ${fontSize}px ${font}`;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, width / 2, height / 2 + 1);

  const texture = toTexture(canvas);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return { texture, aspect: width / height };
}

/**
 * 颜色渐变工具：把 t∈[0,1] 映射到「谷底青色 → 深蓝 → 紫 → 橙红」的地形色。
 * 返回 [r, g, b]（线性空间）。
 */
export function terrainColorAt(t) {
  const stops = [
    [0.0, [0.2, 1.0, 0.94]],
    [0.2, [0.05, 0.74, 0.9]],
    [0.4, [0.05, 0.32, 0.7]],
    [0.6, [0.26, 0.14, 0.56]],
    [0.78, [0.52, 0.1, 0.32]],
    [1.0, [0.72, 0.2, 0.08]],
  ];
  const value = Math.max(0, Math.min(1, t));
  for (let i = 1; i < stops.length; i += 1) {
    const [p1, c1] = stops[i];
    if (value <= p1) {
      const [p0, c0] = stops[i - 1];
      const ratio = p1 === p0 ? 0 : (value - p0) / (p1 - p0);
      const smooth = ratio * ratio * (3 - 2 * ratio);
      return [
        c0[0] + (c1[0] - c0[0]) * smooth,
        c0[1] + (c1[1] - c0[1]) * smooth,
        c0[2] + (c1[2] - c0[2]) * smooth,
      ];
    }
  }
  return stops[stops.length - 1][1].slice();
}
