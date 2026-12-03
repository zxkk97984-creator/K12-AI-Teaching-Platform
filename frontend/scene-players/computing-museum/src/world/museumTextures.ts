import * as THREE from 'three';
import type { ZoneInfo } from './layout';
import {
  FONT_CN,
  FONT_DISPLAY,
  FONT_MONO,
  createCanvas,
  drawZoneMotif,
  drawWrappedText,
  roundRect,
} from './textures';

/** 中央大厅地面的圆形徽记与时间刻度（深空岩板 + 霓虹金青星盘） */
export function makeRotundaFloorTexture(): THREE.CanvasTexture {
  const size = 2048;
  const { ctx, texture } = createCanvas(size, size);
  const c = size / 2;

  const bg = ctx.createRadialGradient(c, c, size * 0.04, c, c, size * 0.5);
  bg.addColorStop(0, '#1e2736');
  bg.addColorStop(0.55, '#131a25');
  bg.addColorStop(0.88, '#0d131c');
  bg.addColorStop(1, '#090e16');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // 细微矿物星尘颗粒
  for (let i = 0; i < 4200; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * c;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(180,220,255,0.1)' : 'rgba(255,220,150,0.08)';
    ctx.beginPath();
    ctx.arc(c + Math.cos(a) * r, c + Math.sin(a) * r, Math.random() * 1.9 + 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.translate(c, c);

  // 外圈金青双色能量环
  const rings = [
    { r: c * 0.96, w: 10, color: 'rgba(226, 191, 116, 0.72)' },
    { r: c * 0.88, w: 4, color: 'rgba(104, 212, 255, 0.46)' },
    { r: c * 0.58, w: 3.5, color: 'rgba(104, 212, 255, 0.36)' },
    { r: c * 0.5, w: 12, color: 'rgba(226, 191, 116, 0.76)' },
    { r: c * 0.22, w: 3, color: 'rgba(104, 212, 255, 0.55)' },
  ];
  for (const ring of rings) {
    ctx.strokeStyle = ring.color;
    ctx.lineWidth = ring.w;
    ctx.beginPath();
    ctx.arc(0, 0, ring.r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 48 根星盘刻度
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const len = i % 4 === 0 ? 28 : 13;
    ctx.strokeStyle = i % 4 === 0 ? 'rgba(226, 191, 116, 0.78)' : 'rgba(124, 196, 232, 0.4)';
    ctx.lineWidth = i % 4 === 0 ? 3.5 : 1.5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * (c * 0.955 - len), Math.sin(a) * (c * 0.955 - len));
    ctx.lineTo(Math.cos(a) * c * 0.955, Math.sin(a) * c * 0.955);
    ctx.stroke();
  }

  // 中央徽记
  ctx.save();
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = '#f5f1e6';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 86px ${FONT_CN}`;
  ctx.fillText('计算机文明探索馆', 0, -c * 0.12);
  ctx.font = `500 34px ${FONT_DISPLAY}`;
  ctx.fillStyle = 'rgba(124, 206, 244, 0.84)';
  ctx.fillText('COMPUTER CIVILIZATION MUSEUM', 0, -c * 0.055);
  ctx.font = `400 33px ${FONT_CN}`;
  ctx.fillStyle = 'rgba(235, 230, 218, 0.68)';
  ctx.fillText('从算盘到人工智能', 0, c * 0.045);
  ctx.font = `700 48px ${FONT_DISPLAY}`;
  ctx.fillStyle = 'rgba(232, 198, 122, 0.92)';
  ctx.fillText('◈', 0, c * 0.14);
  ctx.restore();

  // 六个方向标签
  const labels = ['01 计算的起源', '02 电子计算机', '03 硅基革命', '04 个人计算', '05 互联网', '06 人工智能'];
  ctx.font = `600 31px ${FONT_CN}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  labels.forEach((label, i) => {
    const a = (i / 6) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = 'rgba(236, 228, 206, 0.82)';
    ctx.fillText(label, 0, -c * 0.665);
    ctx.restore();
  });

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  texture.needsUpdate = true;
  return texture;
}

/** 展区入口地面上的大号发光展区标题 */
export function makeFloorZoneLabel(zone: ZoneInfo): THREE.CanvasTexture {
  const w = 1600;
  const h = 460;
  const { ctx, texture } = createCanvas(w, h);
  ctx.clearRect(0, 0, w, h);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  ctx.shadowColor = zone.accentCss;
  ctx.shadowBlur = 18;
  ctx.fillStyle = zone.accentCss;
  ctx.globalAlpha = 0.96;
  ctx.font = `700 210px ${FONT_DISPLAY}`;
  ctx.fillText(String(zone.index).padStart(2, '0'), 60, 245);
  ctx.shadowBlur = 0;

  ctx.fillStyle = 'rgba(244, 247, 252, 0.92)';
  ctx.font = `700 148px ${FONT_CN}`;
  ctx.fillText(zone.name, 330, 232);

  ctx.globalAlpha = 0.85;
  ctx.fillStyle = zone.accentCss;
  ctx.fillRect(62, 295, 1430, 6);

  ctx.fillStyle = 'rgba(218, 228, 240, 0.78)';
  ctx.font = `500 54px ${FONT_CN}`;
  ctx.fillText(zone.era, 64, 380);

  ctx.fillStyle = 'rgba(160, 195, 224, 0.62)';
  ctx.font = `500 28px ${FONT_MONO}`;
  ctx.textAlign = 'right';
  ctx.fillText(zone.enName, w - 64, 380);

  texture.needsUpdate = true;
  return texture;
}

/** 中央时间轴上的年份铭牌 */
export function makeTimelinePlaque(year: string, label: string, accentCss: string): THREE.CanvasTexture {
  const w = 768;
  const h = 384;
  const { ctx, texture } = createCanvas(w, h);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#151c23');
  g.addColorStop(1, '#0c1116');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = accentCss;
  ctx.fillRect(0, 0, w, 9);
  ctx.fillRect(0, h - 9, w, 9);
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2;
  ctx.strokeRect(16, 16, w - 32, h - 32);

  ctx.textAlign = 'left';
  ctx.fillStyle = accentCss;
  ctx.font = `700 78px ${FONT_DISPLAY}`;
  ctx.fillText(year, 48, 148, w - 96);

  ctx.fillStyle = '#f4efe2';
  ctx.font = `600 68px ${FONT_CN}`;
  ctx.fillText(label, 48, 250, w - 96);

  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.font = `500 28px ${FONT_MONO}`;
  ctx.fillText('CHRONOLOGY', 48, 330);

  ctx.fillStyle = 'rgba(255,255,255,0.1)';
  for (let i = 0; i < 10; i++) {
    ctx.fillRect(w - 250 + i * 20, 306, 2, 34);
  }

  texture.needsUpdate = true;
  return texture;
}

/** 中央大厅的上方馆名招牌 */
export function makeMuseumTitleSign(): THREE.CanvasTexture {
  const w = 2048;
  const h = 512;
  const { ctx, texture } = createCanvas(w, h);
  ctx.fillStyle = '#0b1116';
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, 'rgba(201,162,74,0)');
  g.addColorStop(0.5, 'rgba(201,162,74,0.9)');
  g.addColorStop(1, 'rgba(201,162,74,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, 3);
  ctx.fillRect(0, h - 3, w, 3);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#f5f0e2';
  ctx.font = `600 150px ${FONT_CN}`;
  ctx.fillText('计算机文明探索馆', w / 2, 230);
  ctx.fillStyle = 'rgba(226, 191, 116, 0.85)';
  ctx.font = `500 44px ${FONT_DISPLAY}`;
  ctx.fillText('COMPUTER CIVILIZATION MUSEUM', w / 2, 312);
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.font = `400 36px ${FONT_CN}`;
  ctx.fillText('从算盘到人工智能 · 探索人类计算文明的发展历程', w / 2, 392);
  texture.needsUpdate = true;
  return texture;
}

interface HallFeatureSpec {
  year: string;
  title: string;
  subtitle: string;
  kicker: string;
}

const HALL_FEATURES: Record<string, HallFeatureSpec> = {
  origins: {
    year: '3000 BCE',
    title: '计算的起源',
    subtitle: '在电力出现之前，人类用木、石与金属制造计算。',
    kicker: 'SECTOR 01 · MECHANICAL THINKING',
  },
  electronic: {
    year: '1946',
    title: '电子计算机的诞生',
    subtitle: '一万八千支真空管同时点亮，计算第一次快到以毫秒计。',
    kicker: 'SECTOR 02 · THE ELECTRONIC DAWN',
  },
  transistor: {
    year: '1947',
    title: '晶体管与集成电路',
    subtitle: '当电子管被缩小成芯片，算力开始指数级增长。',
    kicker: 'SECTOR 03 · THE SILICON REVOLUTION',
  },
  personal: {
    year: '1981',
    title: '个人计算机时代',
    subtitle: '计算机走出机房，来到每一个人的书桌上。',
    kicker: 'SECTOR 04 · COMPUTING FOR EVERYONE',
  },
  internet: {
    year: '1969',
    title: '互联网与移动计算',
    subtitle: '数据包穿过光纤与天空，把整个世界连接成一张网。',
    kicker: 'SECTOR 05 · A CONNECTED WORLD',
  },
  ai: {
    year: '2012',
    title: '人工智能时代',
    subtitle: '机器从数据中学习，开始理解、生成与判断。',
    kicker: 'SECTOR 06 · THE AGE OF INTELLIGENCE',
  },
};

/** 展厅尽头的主视觉墙（横向巨幅） */
export function makeHallFeatureTexture(zone: ZoneInfo): THREE.CanvasTexture {
  const spec = HALL_FEATURES[zone.id] ?? HALL_FEATURES.origins;
  const w = 2048;
  const h = 640;
  const { ctx, texture } = createCanvas(w, h);
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#0c1218');
  g.addColorStop(0.55, zone.darkCss);
  g.addColorStop(1, '#080d12');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // 网格
  ctx.strokeStyle = 'rgba(255,255,255,0.055)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= w; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y <= h; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // 右侧年轮图形
  ctx.save();
  ctx.translate(w * 0.83, h * 0.5);
  ctx.strokeStyle = zone.accentCss;
  ctx.globalAlpha = 0.35;
  for (let i = 1; i <= 7; i++) {
    ctx.lineWidth = i % 2 === 0 ? 2 : 1;
    ctx.beginPath();
    ctx.arc(0, 0, i * 36, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = zone.accentCss;
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 252, Math.sin(a) * 252);
    ctx.lineTo(Math.cos(a) * 282, Math.sin(a) * 282);
    ctx.stroke();
  }
  ctx.restore();

  ctx.textAlign = 'left';
  ctx.fillStyle = zone.accentCss;
  ctx.font = `700 30px ${FONT_MONO}`;
  ctx.fillText(spec.kicker, 80, 120);

  ctx.fillStyle = 'rgba(255,255,255,0.96)';
  ctx.font = `700 150px ${FONT_DISPLAY}`;
  ctx.fillText(spec.year, 72, 300);

  ctx.fillStyle = '#f3eee1';
  ctx.font = `600 76px ${FONT_CN}`;
  ctx.fillText(spec.title, 80, 408, w * 0.62);

  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = `400 34px ${FONT_CN}`;
  ctx.fillText(spec.subtitle, 82, 480, w * 0.6);

  ctx.fillStyle = zone.accentCss;
  ctx.fillRect(80, 530, 240, 4);
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.font = `500 24px ${FONT_MONO}`;
  ctx.fillText(zone.enName, 80, 584);

  texture.needsUpdate = true;
  return texture;
}

/** 展厅悬挂导览牌 */
export function makeHallSignTexture(zone: ZoneInfo, count: number): THREE.CanvasTexture {
  const w = 1600;
  const h = 420;
  const { ctx, texture } = createCanvas(w, h);
  ctx.fillStyle = '#11181e';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = zone.accentCss;
  ctx.fillRect(0, 0, w, 8);
  ctx.fillRect(0, h - 8, w, 8);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = `600 92px ${FONT_CN}`;
  ctx.fillText(zone.name, 60, 186);
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.font = `400 36px ${FONT_CN}`;
  ctx.fillText(zone.subtitle, 62, 260, w - 320);
  ctx.fillStyle = zone.accentCss;
  ctx.font = `600 34px ${FONT_MONO}`;
  ctx.fillText(`${zone.enName} · ${count} EXHIBITS`, 62, 335);
  ctx.textAlign = 'right';
  ctx.fillStyle = zone.accentCss;
  ctx.font = `700 150px ${FONT_DISPLAY}`;
  ctx.fillText(String(zone.index).padStart(2, '0'), w - 60, 250);
  texture.needsUpdate = true;
  return texture;
}

/** 展区墙面的竖版海报（复用于侧墙） */
export function makeSidePosterTexture(zone: ZoneInfo): THREE.CanvasTexture {
  const w = 768;
  const h = 1024;
  const { ctx, texture } = createCanvas(w, h);
  ctx.fillStyle = '#0d1319';
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, zone.darkCss);
  g.addColorStop(0.58, '#151e27');
  g.addColorStop(1, '#0c131c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = zone.accentCss;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 3;
  ctx.strokeRect(36, 36, w - 72, h - 72);
  ctx.globalAlpha = 1;

  ctx.fillStyle = zone.accentCss;
  ctx.font = `700 30px ${FONT_MONO}`;
  ctx.textAlign = 'left';
  ctx.fillText(`SECTOR ${String(zone.index).padStart(2, '0')}`, 64, 110);

  ctx.fillStyle = '#f2ecdd';
  ctx.font = `700 76px ${FONT_CN}`;
  ctx.fillText(zone.name, 64, 230, w - 128);
  ctx.fillStyle = '#c0cbd5';
  ctx.font = `500 23px ${FONT_MONO}`;
  ctx.fillText(zone.enName, 66, 292, w - 132);

  ctx.strokeStyle = 'rgba(220,234,248,0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(w / 2, 545, 187, 0, Math.PI * 2);
  ctx.stroke();
  drawZoneMotif(ctx, zone, w / 2, 545, 230);

  ctx.fillStyle = zone.accentCss;
  ctx.fillRect(64, 772, 86, 6);
  ctx.fillStyle = '#e7e8e3';
  ctx.font = `500 32px ${FONT_CN}`;
  drawWrappedText(ctx, zone.subtitle, 64, 844, w - 128, 50);

  texture.needsUpdate = true;
  return texture;
}

/** 展区介绍牌（正面入口处） */
export function makeZoneIntroTexture(zone: ZoneInfo, lines: string[]): THREE.CanvasTexture {
  const w = 1280;
  const h = 900;
  const { ctx, texture } = createCanvas(w, h);
  ctx.fillStyle = '#111822';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = zone.accentCss;
  ctx.fillRect(0, 0, w, 14);
  ctx.fillStyle = zone.accentCss;
  ctx.font = `700 26px ${FONT_MONO}`;
  ctx.textAlign = 'left';
  ctx.fillText(`SECTOR ${String(zone.index).padStart(2, '0')} · ${zone.years}`, 56, 88);
  ctx.fillStyle = '#f5f1e6';
  ctx.font = `700 90px ${FONT_CN}`;
  ctx.fillText(zone.name, 54, 190);
  ctx.fillStyle = 'rgba(206,220,236,0.74)';
  ctx.font = `400 34px ${FONT_CN}`;
  drawWrappedText(ctx, zone.subtitle, 56, 252, w - 112, 48);
  ctx.strokeStyle = 'rgba(132,194,234,0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(56, 320);
  ctx.lineTo(w - 56, 320);
  ctx.stroke();
  ctx.fillStyle = '#cad8e6';
  ctx.font = `400 32px ${FONT_CN}`;
  let y = 384;
  for (const line of lines) {
    y = drawWrappedText(ctx, line, 56, y, w - 112, 48) + 22;
  }
  ctx.fillStyle = zone.accentCss;
  ctx.font = `600 28px ${FONT_CN}`;
  ctx.fillText('计算机文明探索馆 · 请放慢脚步，观察并动手试试', 56, h - 56);
  texture.needsUpdate = true;
  return texture;
}

/** 通用小提示牌 */
export function makeNoteTexture(title: string, lines: string[], accent = '#c9a24a'): THREE.CanvasTexture {
  const w = 1024;
  const h = 640;
  const { ctx, texture } = createCanvas(w, h);
  ctx.fillStyle = '#121920';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 12, h);
  ctx.fillStyle = '#f2ecdf';
  ctx.font = `600 56px ${FONT_CN}`;
  ctx.textAlign = 'left';
  ctx.fillText(title, 56, 110, w - 112);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = `400 28px ${FONT_CN}`;
  let y = 190;
  for (const line of lines) {
    y = drawWrappedText(ctx, line, 56, y, w - 112, 42) + 18;
  }
  texture.needsUpdate = true;
  return texture;
}

/** 圆角矩形徽章素材（供 UI 徽章 SVG 使用之外的环境装饰） */
export function drawRoundedPill(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  px: number,
  fill: string,
  color: string,
): void {
  ctx.font = `600 ${px}px ${FONT_CN}`;
  const w = ctx.measureText(text).width + px * 1.3;
  const h = px * 2;
  ctx.fillStyle = fill;
  roundRect(ctx, x, y - h * 0.7, w, h, h / 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + px * 0.65, y);
}
