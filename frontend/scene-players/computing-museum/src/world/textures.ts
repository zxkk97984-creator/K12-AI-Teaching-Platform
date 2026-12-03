import * as THREE from 'three';
import type { ZoneInfo } from './layout';

export const FONT_CN =
  '"Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", "Noto Sans SC", sans-serif';
export const FONT_DISPLAY =
  '"Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
export const FONT_MONO =
  '"Cascadia Mono", "Consolas", "SF Mono", "Courier New", monospace';

const textureCache = new Map<string, THREE.Texture>();
const canvasCache = new Map<string, HTMLCanvasElement>();

export interface CanvasPair {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
}

export function createCanvas(width: number, height: number): CanvasPair {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建 2D 画布上下文');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return { canvas, ctx, texture };
}

export function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
): number {
  const chars = Array.from(text);
  let line = '';
  let cursorY = y;
  for (const ch of chars) {
    if (ch === '\n') {
      ctx.fillText(line, x, cursorY);
      line = '';
      cursorY += lineHeight;
      continue;
    }
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line.length > 0) {
      ctx.fillText(line, x, cursorY);
      line = ch.trim() === '' ? '' : ch;
      cursorY += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) {
    ctx.fillText(line, x, cursorY);
    cursorY += lineHeight;
  }
  return cursorY;
}

export function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export interface LabelTextureOptions {
  title: string;
  subtitle?: string;
  footer?: string;
  accent?: string;
  background?: string;
  textColor?: string;
  subColor?: string;
  width?: number;
  height?: number;
  align?: 'left' | 'center';
  titleSize?: number;
  subtitleSize?: number;
  footerSize?: number;
  border?: boolean;
  vertical?: boolean;
}

/** 生成博物馆展签风格的光面标签纹理（米白底 + 深色字 + 主题色细线） */
export function makeLabelTexture(opts: LabelTextureOptions): THREE.CanvasTexture {
  const width = opts.width ?? 1024;
  const height = opts.height ?? 512;
  const key = `label:${JSON.stringify(opts)}`;
  const cached = textureCache.get(key);
  if (cached) return cached as THREE.CanvasTexture;

  const { ctx, texture } = createCanvas(width, height);
  const bg = opts.background ?? '#f4f1ea';
  const accent = opts.accent ?? '#c9a24a';
  const align = opts.align ?? 'left';
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // 纸张质感：细微噪点
  const image = ctx.getImageData(0, 0, width, height);
  for (let i = 0; i < image.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 7;
    image.data[i] = Math.min(255, Math.max(0, image.data[i] + n));
    image.data[i + 1] = Math.min(255, Math.max(0, image.data[i + 1] + n));
    image.data[i + 2] = Math.min(255, Math.max(0, image.data[i + 2] + n));
  }
  ctx.putImageData(image, 0, 0);

  const pad = opts.vertical ? width * 0.12 : width * 0.055;
  const textLeft = align === 'center' ? width / 2 : pad;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';

  // 顶部主题色线条
  ctx.fillStyle = accent;
  if (opts.vertical) {
    ctx.fillRect(pad * 0.45, height * 0.06, width - pad * 0.9, 6);
  } else {
    ctx.fillRect(pad, height * 0.1, width - pad * 2, 8);
  }

  const titleSize = opts.titleSize ?? Math.floor(height * 0.2);
  ctx.fillStyle = opts.textColor ?? '#1d2328';
  ctx.font = `700 ${titleSize}px ${FONT_CN}`;
  const titleY = height * 0.38;
  ctx.fillText(opts.title, textLeft, titleY, width - pad * 2);

  if (opts.subtitle) {
    const subSize = opts.subtitleSize ?? Math.floor(height * 0.105);
    ctx.fillStyle = opts.subColor ?? '#5c6066';
    ctx.font = `400 ${subSize}px ${FONT_CN}`;
    ctx.fillText(opts.subtitle, textLeft, titleY + titleSize * 0.95, width - pad * 2);
  }

  if (opts.footer) {
    const footSize = opts.footerSize ?? Math.floor(height * 0.085);
    ctx.fillStyle = accent;
    ctx.font = `600 ${footSize}px ${FONT_MONO}`;
    ctx.fillText(opts.footer, textLeft, height * 0.88, width - pad * 2);
  }

  if (opts.border !== false) {
    ctx.strokeStyle = 'rgba(30, 36, 42, 0.18)';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, width - 4, height - 4);
  }

  texture.needsUpdate = true;
  textureCache.set(key, texture);
  return texture;
}

/** 展区入口上方的深色门楣指示牌 */
export function makePortalSignTexture(zone: ZoneInfo): THREE.CanvasTexture {
  const key = `portal:${zone.id}`;
  const cached = textureCache.get(key);
  if (cached) return cached as THREE.CanvasTexture;

  const width = 2048;
  const height = 512;
  const { ctx, texture } = createCanvas(width, height);
  const bg = ctx.createLinearGradient(0, 0, width, 0);
  bg.addColorStop(0, '#10151a');
  bg.addColorStop(0.55, '#171d23');
  bg.addColorStop(1, '#0d1216');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // 主题色块与编号
  ctx.fillStyle = zone.accentCss;
  ctx.fillRect(0, 0, 26, height);
  ctx.fillRect(0, height - 18, width, 18);

  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.font = `700 300px ${FONT_DISPLAY}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(zone.index).padStart(2, '0'), width - 70, height * 0.5);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 150px ${FONT_CN}`;
  ctx.fillText(zone.name, 92, 235, width - 520);

  ctx.fillStyle = 'rgba(255,255,255,0.62)';
  ctx.font = `500 56px ${FONT_DISPLAY}`;
  ctx.fillText(zone.enName, 96, 330, width - 560);

  ctx.fillStyle = zone.accentCss;
  ctx.font = `600 58px ${FONT_CN}`;
  ctx.fillText(zone.era, 96, 430, width - 300);

  texture.needsUpdate = true;
  textureCache.set(key, texture);
  return texture;
}

/** 展区主题海报（大墙面视觉） */
export interface PosterSpec {
  zone: ZoneInfo;
  kicker: string;
  title: string;
  subtitle: string;
  year: string;
}

export function makePosterTexture(spec: PosterSpec): THREE.CanvasTexture {
  const key = `poster:${spec.zone.id}:${spec.kicker}:${spec.title}`;
  const cached = textureCache.get(key);
  if (cached) return cached as THREE.CanvasTexture;

  const width = 1024;
  const height = 1280;
  const { ctx, texture } = createCanvas(width, height);
  const zone = spec.zone;

  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#11161b');
  bg.addColorStop(1, zone.darkCss);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // 网格
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= width; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y <= height; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  drawZoneMotif(ctx, zone, width * 0.54, height * 0.54, width * 0.4);

  ctx.textAlign = 'left';
  ctx.fillStyle = zone.accentCss;
  ctx.font = `700 34px ${FONT_MONO}`;
  ctx.fillText(spec.kicker, 72, 120);

  ctx.fillStyle = '#f4f6f8';
  ctx.font = `700 88px ${FONT_CN}`;
  const titleLines = spec.title.split('\n');
  let titleBottomY = 250;
  titleLines.forEach((line, i) => {
    titleBottomY = 250 + i * 106;
    ctx.fillText(line, 72, titleBottomY, width - 144);
  });

  if (spec.subtitle) {
    ctx.fillStyle = 'rgba(232,240,248,0.82)';
    ctx.font = `400 44px ${FONT_CN}`;
    let sy = titleBottomY + 88;
    for (const para of spec.subtitle.split('\n')) {
      sy = drawWrappedText(ctx, para, 72, sy, width - 144, 66);
    }
  }

  ctx.fillStyle = zone.accentCss;
  ctx.font = `700 178px ${FONT_DISPLAY}`;
  ctx.textAlign = 'right';
  ctx.fillText(spec.year, width - 70, height - 140, width - 144);

  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.fillRect(72, height - 106, width - 144, 2);
  ctx.fillStyle = '#c2cdd6';
  ctx.font = `500 30px ${FONT_MONO}`;
  ctx.fillText(zone.enName, 72, height - 48, width - 144);

  texture.needsUpdate = true;
  textureCache.set(key, texture);
  return texture;
}

export function drawZoneMotif(
  ctx: CanvasRenderingContext2D,
  zone: ZoneInfo,
  cx: number,
  cy: number,
  size: number,
): void {
  const motif = zone.badgeIcon;
  const color = zone.accentCss;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  ctx.globalAlpha = 0.85;
  const r = size / 2;
  if (motif === 'abacus') {
    for (let i = 0; i < 5; i++) {
      const x = -r + (i * size) / 4;
      ctx.beginPath();
      ctx.moveTo(x, -r);
      ctx.lineTo(x, r);
      ctx.stroke();
      for (let j = 0; j < 3; j++) {
        ctx.beginPath();
        ctx.arc(x, -r * 0.55 + j * r * 0.5, 10, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
      }
    }
    ctx.strokeRect(-r, -r, size, size);
  } else if (motif === 'tube') {
    ctx.beginPath();
    ctx.moveTo(-r * 0.45, -r);
    ctx.lineTo(r * 0.45, -r);
    ctx.lineTo(r * 0.45, r * 0.6);
    ctx.bezierCurveTo(r * 0.45, r, -r * 0.45, r, -r * 0.45, r * 0.6);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r * 0.25, -r);
    ctx.lineTo(-r * 0.25, r * 0.75);
    ctx.moveTo(r * 0.25, -r);
    ctx.lineTo(r * 0.25, r * 0.75);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillRect(-r * 0.16, -r + 10, r * 0.32, r * 1.4);
  } else if (motif === 'chip') {
    ctx.strokeRect(-r * 0.7, -r * 0.7, r * 1.4, r * 1.4);
    ctx.strokeRect(-r * 0.42, -r * 0.42, r * 0.84, r * 0.84);
    for (let i = 0; i < 7; i++) {
      const p = -r * 0.7 + (i * r * 1.4) / 6;
      ctx.beginPath();
      ctx.moveTo(p, -r * 0.7);
      ctx.lineTo(p, -r);
      ctx.moveTo(p, r * 0.7);
      ctx.lineTo(p, r);
      ctx.moveTo(-r * 0.7, p);
      ctx.lineTo(-r, p);
      ctx.moveTo(r * 0.7, p);
      ctx.lineTo(r, p);
      ctx.stroke();
    }
  } else if (motif === 'pc') {
    ctx.strokeRect(-r, -r * 0.7, size, r * 1.05);
    ctx.strokeRect(-r * 0.7, r * 0.4, r * 1.4, r * 0.5);
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(-r * 0.7, r * 0.52 + i * r * 0.05);
      ctx.lineTo(r * 0.7, r * 0.52 + i * r * 0.05);
      ctx.globalAlpha = 0.45;
      ctx.stroke();
    }
    ctx.globalAlpha = 0.85;
  } else if (motif === 'network') {
    const nodes: [number, number][] = [
      [-r * 0.7, -r * 0.4],
      [0, -r * 0.75],
      [r * 0.7, -r * 0.3],
      [-r * 0.4, r * 0.55],
      [r * 0.5, r * 0.6],
      [0, 0],
    ];
    nodes.forEach(([x, y], i) => {
      ctx.beginPath();
      ctx.arc(x, y, i === 5 ? 20 : 12, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      if (i !== 5) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(nodes[5][0], nodes[5][1]);
        ctx.stroke();
      }
    });
  } else {
    // neural
    const layers = [3, 4, 2];
    const pts: [number, number][][] = [];
    layers.forEach((count, li) => {
      const col: [number, number][] = [];
      for (let i = 0; i < count; i++) {
        col.push([-r * 0.8 + (li * r * 1.6) / 2, -r * 0.6 + (i * r * 1.2) / (count - 1)]);
      }
      pts.push(col);
    });
    for (let li = 0; li < pts.length - 1; li++) {
      for (const a of pts[li]) {
        for (const b of pts[li + 1]) {
          ctx.beginPath();
          ctx.moveTo(a[0], a[1]);
          ctx.lineTo(b[0], b[1]);
          ctx.globalAlpha = 0.25;
          ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 0.9;
    for (const col of pts) {
      for (const [x, y] of col) {
        ctx.beginPath();
        ctx.arc(x, y, 13, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

/** 展厅地面纹理：深邃建筑岩板水磨石 + 赛博主题色嵌线 */
export function makeFloorTexture(baseHex: number, accentCss: string): THREE.CanvasTexture {
  const key = `floor:${baseHex}:${accentCss}`;
  const cached = textureCache.get(key);
  if (cached) return cached as THREE.CanvasTexture;
  const size = 512;
  const { ctx, texture } = createCanvas(size, size);
  const base = '#' + baseHex.toString(16).padStart(6, '0');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  const img = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 18;
    img.data[i] = Math.min(255, Math.max(0, img.data[i] + n));
    img.data[i + 1] = Math.min(255, Math.max(0, img.data[i + 1] + n));
    img.data[i + 2] = Math.min(255, Math.max(0, img.data[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);
  // 细微矿物反光颗粒
  for (let i = 0; i < 620; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = Math.random() * 2.4 + 0.6;
    ctx.fillStyle = Math.random() > 0.45 ? 'rgba(220,238,255,0.12)' : 'rgba(6,10,16,0.22)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // 建筑分格缝（暗槽 + 极细亮边）
  ctx.strokeStyle = 'rgba(4,8,14,0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, size - 3, size - 3);
  ctx.strokeStyle = 'rgba(200,225,255,0.08)';
  ctx.lineWidth = 1;
  ctx.strokeRect(4, 4, size - 8, size - 8);
  // 主题色微光嵌条
  ctx.strokeStyle = accentCss;
  ctx.globalAlpha = 0.24;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.84);
  ctx.lineTo(size, size * 0.84);
  ctx.stroke();
  ctx.globalAlpha = 1;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  textureCache.set(key, texture);
  return texture;
}

/** 地面粗糙度贴图：抛光砖面低粗糙度反射霓虹，拼缝与微孔呈哑光 */
export function makeFloorRoughnessTexture(): THREE.CanvasTexture {
  const key = 'floor-roughness';
  const cached = textureCache.get(key);
  if (cached) return cached as THREE.CanvasTexture;
  const size = 512;
  const { ctx, texture } = createCanvas(size, size);
  texture.colorSpace = THREE.NoColorSpace;
  ctx.fillStyle = '#989898';
  ctx.fillRect(0, 0, size, size);
  // 细微缎面抛光差异，保留石材柔和光泽并避免镜面过曝
  for (let i = 0; i < 42; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 40 + Math.random() * 90;
    const g = ctx.createRadialGradient(x, y, 4, x, y, r);
    const v = Math.random() > 0.5 ? 'rgba(180,180,180,0.16)' : 'rgba(110,110,110,0.16)';
    g.addColorStop(0, v);
    g.addColorStop(1, 'rgba(152,152,152,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // 接缝哑光
  ctx.strokeStyle = '#e0e0e0';
  ctx.lineWidth = 7;
  ctx.strokeRect(2, 2, size - 4, size - 4);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  textureCache.set(key, texture);
  return texture;
}

/** 赛博科技馆建筑墙面：纵向细拉丝/吸音沟槽 + 板块接缝 */
export function makeWallPanelTexture(baseHex: number, accentCss = '#7cc4e8'): THREE.CanvasTexture {
  const key = `wall-panel:${baseHex}:${accentCss}`;
  const cached = textureCache.get(key);
  if (cached) return cached as THREE.CanvasTexture;
  const size = 512;
  const { ctx, texture } = createCanvas(size, size);
  const base = '#' + baseHex.toString(16).padStart(6, '0');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  // 纵向微吸音肋纹
  for (let x = 0; x < size; x += 16) {
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(x, 0, 2, size);
    ctx.fillStyle = 'rgba(220,240,255,0.035)';
    ctx.fillRect(x + 2, 0, 2, size);
  }
  // 板块横向拼接缝
  for (const y of [128, 256, 384]) {
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(0, y, size, 3);
    ctx.fillStyle = 'rgba(210,232,255,0.05)';
    ctx.fillRect(0, y + 3, size, 1);
  }
  // 极细科技色隐线
  ctx.fillStyle = accentCss;
  ctx.globalAlpha = 0.09;
  ctx.fillRect(0, 255, size, 2);
  ctx.globalAlpha = 1;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  textureCache.set(key, texture);
  return texture;
}

/** 中央大厅深空能量穹顶天窗贴图 */
export function makeSkylightTexture(): THREE.CanvasTexture {
  const key = 'cyber-skylight';
  const cached = textureCache.get(key);
  if (cached) return cached as THREE.CanvasTexture;
  const size = 1024;
  const { ctx, texture } = createCanvas(size, size);
  const c = size / 2;
  const bg = ctx.createRadialGradient(c, c, size * 0.03, c, c, size * 0.5);
  bg.addColorStop(0, '#eef7ff');
  bg.addColorStop(0.18, '#7cc6f0');
  bg.addColorStop(0.42, '#224568');
  bg.addColorStop(0.75, '#0d192a');
  bg.addColorStop(1, '#060a12');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);
  // 精细星穹同心环与刻度
  ctx.save();
  ctx.translate(c, c);
  for (const [r, w, color] of [
    [c * 0.92, 4, 'rgba(124,196,232,0.55)'],
    [c * 0.72, 2.5, 'rgba(226,191,116,0.48)'],
    [c * 0.48, 2, 'rgba(124,196,232,0.42)'],
    [c * 0.25, 3, 'rgba(255,232,184,0.65)'],
  ] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(226,191,116,0.45)' : 'rgba(124,196,232,0.22)';
    ctx.lineWidth = i % 3 === 0 ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * c * 0.48, Math.sin(a) * c * 0.48);
    ctx.lineTo(Math.cos(a) * c * 0.92, Math.sin(a) * c * 0.92);
    ctx.stroke();
  }
  // 细微星点
  for (let i = 0; i < 90; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = (0.28 + Math.random() * 0.65) * c;
    ctx.fillStyle = Math.random() > 0.35 ? 'rgba(220,242,255,0.75)' : 'rgba(255,222,155,0.8)';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 1.2 + Math.random() * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  texture.needsUpdate = true;
  textureCache.set(key, texture);
  return texture;
}

/** 木材纹理（展台、算盘、桌柜） */
export function makeWoodTexture(tint = '#7a5230'): THREE.CanvasTexture {
  const key = `wood:${tint}`;
  const cached = textureCache.get(key);
  if (cached) return cached as THREE.CanvasTexture;
  const w = 512;
  const h = 512;
  const { ctx, texture } = createCanvas(w, h);
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 46; i++) {
    const y = Math.random() * h;
    ctx.strokeStyle = `rgba(40,24,12,${0.08 + Math.random() * 0.15})`;
    ctx.lineWidth = 1 + Math.random() * 3;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 16) {
      const yy = y + Math.sin(x * 0.03 + i) * 6 + Math.sin(x * 0.11) * 2;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = 'rgba(30,18,8,0.18)';
    ctx.beginPath();
    ctx.ellipse(Math.random() * w, Math.random() * h, 10 + Math.random() * 20, 4 + Math.random() * 7, Math.random(), 0, Math.PI * 2);
    ctx.fill();
  }
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  textureCache.set(key, texture);
  return texture;
}

/** 软阴影贴图（径向渐变），用于展台接地投影 */
export function makeBlobShadowTexture(): THREE.CanvasTexture {
  const key = 'blob-shadow';
  const cached = textureCache.get(key);
  if (cached) return cached as THREE.CanvasTexture;
  const size = 256;
  const { ctx, texture } = createCanvas(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.05, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(0.45, 'rgba(0,0,0,0.30)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  texture.needsUpdate = true;
  textureCache.set(key, texture);
  return texture;
}

/** 光锥渐变贴图（顶部柔化、底部自然渐隐） */
export function makeConeGradientTexture(): THREE.CanvasTexture {
  const key = 'cone-gradient';
  const cached = textureCache.get(key);
  if (cached) return cached as THREE.CanvasTexture;
  const w = 256;
  const h = 256;
  const { ctx, texture } = createCanvas(w, h);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(220,240,255,0)');
  g.addColorStop(0.12, 'rgba(235,244,255,0.45)');
  g.addColorStop(0.5, 'rgba(255,240,210,0.16)');
  g.addColorStop(1, 'rgba(255,240,210,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  texture.needsUpdate = true;
  textureCache.set(key, texture);
  return texture;
}

/** 发光圆点贴图（粒子/光晕） */
export function makeGlowSpriteTexture(color = '#bfe8ff'): THREE.CanvasTexture {
  const key = `glow:${color}`;
  const cached = textureCache.get(key);
  if (cached) return cached as THREE.CanvasTexture;
  const size = 128;
  const { ctx, texture } = createCanvas(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, color);
  g.addColorStop(0.25, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.globalAlpha = 0.9;
  ctx.fillRect(0, 0, size, size);
  texture.needsUpdate = true;
  textureCache.set(key, texture);
  return texture;
}

/** 地面年份/标题大字贴图 */
export function makeFloorTextTexture(text: string, sub: string, color: string): THREE.CanvasTexture {
  const key = `floor-text:${text}:${sub}:${color}`;
  const cached = textureCache.get(key);
  if (cached) return cached as THREE.CanvasTexture;
  const w = 1024;
  const h = 512;
  const { ctx, texture } = createCanvas(w, h);
  ctx.clearRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.55;
  ctx.font = `700 220px ${FONT_CN}`;
  ctx.fillText(text, w / 2, h * 0.55, w * 0.9);
  ctx.globalAlpha = 0.42;
  ctx.font = `600 52px ${FONT_MONO}`;
  ctx.fillText(sub, w / 2, h * 0.78, w * 0.9);
  texture.needsUpdate = true;
  textureCache.set(key, texture);
  return texture;
}

/** 生成一张持续更新的屏幕画布 */
export function makeScreenCanvas(width = 512, height = 384): CanvasPair {
  const pair = createCanvas(width, height);
  return pair;
}

/** 芯片/电路板纹理 */
export function makeCircuitTexture(base = '#1a3b2a', line = '#6fe0a8'): THREE.CanvasTexture {
  const key = `circuit:${base}:${line}`;
  const cached = textureCache.get(key);
  if (cached) return cached as THREE.CanvasTexture;
  const size = 512;
  const { ctx, texture } = createCanvas(size, size);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = line;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 2;
  for (let i = 0; i < 60; i++) {
    let x = Math.floor(Math.random() * 32) * 16;
    let y = Math.floor(Math.random() * 32) * 16;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 4; s++) {
      if (Math.random() > 0.5) x = Math.max(0, Math.min(size, x + (Math.random() > 0.5 ? 32 : -32)));
      else y = Math.max(0, Math.min(size, y + (Math.random() > 0.5 ? 32 : -32)));
      ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.fillStyle = line;
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(0, i * 64, size, 20);
  }
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  textureCache.set(key, texture);
  return texture;
}

/** 机房架空地板格栅纹理 */
export function makeRaisedFloorTexture(): THREE.CanvasTexture {
  const key = 'raised-floor';
  const cached = textureCache.get(key);
  if (cached) return cached as THREE.CanvasTexture;
  const size = 512;
  const { ctx, texture } = createCanvas(size, size);
  ctx.fillStyle = '#2b3338';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(150,170,180,0.35)';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, size - 8, size - 8);
  ctx.strokeStyle = 'rgba(120,140,150,0.22)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo((i * size) / 4, 12);
    ctx.lineTo((i * size) / 4, size - 12);
    ctx.moveTo(12, (i * size) / 4);
    ctx.lineTo(size - 12, (i * size) / 4);
    ctx.stroke();
  }
  for (let x = 20; x < size - 20; x += 18) {
    for (let y = 20; y < size - 20; y += 18) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  textureCache.set(key, texture);
  return texture;
}

/** 屏幕内容（DOS / GUI）使用的等宽字体设置 */
export function setMono(ctx: CanvasRenderingContext2D, px: number, weight = 400): void {
  ctx.font = `${weight} ${px}px ${FONT_MONO}`;
}

export function setCJK(ctx: CanvasRenderingContext2D, px: number, weight = 400): void {
  ctx.font = `${weight} ${px}px ${FONT_CN}`;
}

/** 清空纹理缓存（重新构建场景时用） */
export function clearTextureCache(): void {
  for (const tex of textureCache.values()) tex.dispose();
  textureCache.clear();
  canvasCache.clear();
}

export function getCachedCanvas(key: string): HTMLCanvasElement | undefined {
  return canvasCache.get(key);
}

export function putCachedCanvas(key: string, canvas: HTMLCanvasElement): void {
  canvasCache.set(key, canvas);
}
