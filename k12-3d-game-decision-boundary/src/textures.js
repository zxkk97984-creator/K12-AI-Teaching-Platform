// =============================================================================
// 程序化纹理生成
// 全部纹理由 Canvas 在浏览器里实时绘制，不依赖任何外部图片，
// 因此游戏可以离线以单个 HTML 文件运行。
// =============================================================================
import * as THREE from 'three';

// -----------------------------------------------------------------------------
// 基础工具
// -----------------------------------------------------------------------------

/** 可重现的伪随机数生成器（保证每次运行纹理/星点一致） */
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

function toTexture(canvas, { repeatX = 1, repeatY = 1 } = {}) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

// -----------------------------------------------------------------------------
// 光晕 / 星点
// -----------------------------------------------------------------------------

/** 径向渐变光晕（星云、样本光晕、光柱等） */
export function createGlowTexture(size = 256) {
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.18, 'rgba(255,255,255,0.85)');
  gradient.addColorStop(0.42, 'rgba(255,255,255,0.32)');
  gradient.addColorStop(0.72, 'rgba(255,255,255,0.07)');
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
  gradient.addColorStop(0.35, 'rgba(255,255,255,0.9)');
  gradient.addColorStop(0.7, 'rgba(255,255,255,0.18)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return toTexture(canvas);
}

/** 细环贴图：用于标记"被正确分类"的样本 */
export function createRingTexture(size = 128) {
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const center = size / 2;
  const outer = size * 0.46;
  const inner = outer * 0.8;
  const gradient = ctx.createRadialGradient(center, center, inner, center, center, outer);
  gradient.addColorStop(0, 'rgba(120, 255, 232, 0)');
  gradient.addColorStop(0.55, 'rgba(120, 255, 232, 0.9)');
  gradient.addColorStop(0.8, 'rgba(93, 242, 214, 0.5)');
  gradient.addColorStop(1, 'rgba(93, 242, 214, 0)');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(center, center, outer, 0, Math.PI * 2);
  ctx.fill();
  return toTexture(canvas);
}

/** 错误样本标记贴图：一个发光的 ✕ */
export function createCrossTexture(size = 128) {
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const center = size / 2;
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(255, 70, 96, 0.95)';
  ctx.shadowBlur = 18;
  ctx.strokeStyle = 'rgba(255, 90, 110, 0.98)';
  ctx.lineWidth = size * 0.1;
  const r = size * 0.27;
  ctx.beginPath();
  ctx.moveTo(center - r, center - r);
  ctx.lineTo(center + r, center + r);
  ctx.moveTo(center + r, center - r);
  ctx.lineTo(center - r, center + r);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255, 220, 225, 0.95)';
  ctx.lineWidth = size * 0.035;
  ctx.stroke();
  return toTexture(canvas);
}

/** 决策平面网格纹理：16 × 6 格，格子在 36 × 12 的平面上接近正方形 */
export function createPlaneGridTexture() {
  const cols = 16;
  const rows = 6;
  const cell = 64;
  const width = cols * cell;
  const height = rows * cell;
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, width, height);

  ctx.strokeStyle = 'rgba(120, 245, 225, 0.34)';
  ctx.lineWidth = 1.4;
  for (let i = 1; i < cols; i += 1) {
    const p = Math.round(i * cell) + 0.5;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, height);
    ctx.stroke();
  }
  for (let j = 1; j < rows; j += 1) {
    const p = Math.round(j * cell) + 0.5;
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(width, p);
    ctx.stroke();
  }

  // 每格中心的小十字，增强"全息网格"感觉
  ctx.strokeStyle = 'rgba(180, 255, 245, 0.15)';
  ctx.lineWidth = 1;
  for (let i = 0; i < cols; i += 1) {
    for (let j = 0; j < rows; j += 1) {
      const cx = (i + 0.5) * cell;
      const cy = (j + 0.5) * cell;
      ctx.beginPath();
      ctx.moveTo(cx - 3, cy);
      ctx.lineTo(cx + 3, cy);
      ctx.moveTo(cx, cy - 3);
      ctx.lineTo(cx, cy + 3);
      ctx.stroke();
    }
  }

  // 四条边加亮
  ctx.strokeStyle = 'rgba(150, 255, 240, 0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, width - 3, height - 3);

  const texture = toTexture(canvas);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

/**
 * 文本精灵贴图：地面坐标轴标签、法线标注等。
 * 深色半透明底 + 文字发光，保证在明亮的全息平面上也清晰可读。
 * @param {string} text 文本
 * @param {{color?:string, font?:string, padding?:number, glow?:string}} options
 */
export function createLabelTexture(text, options = {}) {
  const {
    color = 'rgba(180, 250, 255, 0.92)',
    font = '600 44px "Microsoft YaHei", "PingFang SC", sans-serif',
    padding = 26,
    glow = 'rgba(93, 242, 214, 0.55)',
  } = options;
  const fontSize = Number((font.match(/(\d+(?:\.\d+)?)px/) || [])[1]) || 44;
  const measureCanvas = makeCanvas(8, 8);
  const measureCtx = measureCanvas.getContext('2d');
  measureCtx.font = font;
  const textWidth = Math.ceil(measureCtx.measureText(text).width);
  const width = Math.max(64, textWidth + padding * 2);
  const height = Math.ceil(fontSize * 1.9 + padding * 0.8);
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d');

  // 深色圆角底板
  const radius = height * 0.34;
  const inset = 6;
  ctx.beginPath();
  ctx.moveTo(inset + radius, inset);
  ctx.lineTo(width - inset - radius, inset);
  ctx.quadraticCurveTo(width - inset, inset, width - inset, inset + radius);
  ctx.lineTo(width - inset, height - inset - radius);
  ctx.quadraticCurveTo(width - inset, height - inset, width - inset - radius, height - inset);
  ctx.lineTo(inset + radius, height - inset);
  ctx.quadraticCurveTo(inset, height - inset, inset, height - inset - radius);
  ctx.lineTo(inset, inset + radius);
  ctx.quadraticCurveTo(inset, inset, inset + radius, inset);
  ctx.closePath();
  ctx.fillStyle = 'rgba(3, 12, 24, 0.62)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(110, 220, 255, 0.22)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = glow;
  ctx.shadowBlur = 18;
  ctx.fillStyle = color;
  ctx.fillText(text, width / 2, height / 2 + 2);
  ctx.shadowBlur = 0;

  const texture = toTexture(canvas);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

/** 数据空间地面的六边形/方形网格纹理（半透明，铺在地面平面上） */
export function createGroundGridTexture(size = 1024) {
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const cell = size / 16;
  ctx.strokeStyle = 'rgba(70, 150, 200, 0.24)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i <= 16; i += 1) {
    const p = Math.round(i * cell) + 0.5;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }
  // 每 4 格一条稍亮的主网格线
  ctx.strokeStyle = 'rgba(93, 242, 214, 0.18)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 16; i += 4) {
    const p = Math.round(i * cell) + 0.5;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }
  const texture = toTexture(canvas);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}
