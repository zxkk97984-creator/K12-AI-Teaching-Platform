// =============================================================================
// 程序化纹理生成
// 所有星球贴图、太阳光晕、土星环、星点都在浏览器里用 Canvas 实时生成，
// 因此整个游戏不依赖任何外部图片资源，可以离线单文件运行。
// =============================================================================
import * as THREE from 'three';

// -----------------------------------------------------------------------------
// 基础工具
// -----------------------------------------------------------------------------

/** 可重现的伪随机数生成器（保证每次运行星空/纹理一致） */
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
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function hexToRgb(hex) {
  const value = hex.replace('#', '');
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ];
}

function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function clamp(value, min = 0, max = 1) {
  return value < min ? min : value > max ? max : value;
}

/** 横向能量可平铺的 value noise（经度方向不会出现接缝） */
function createValueNoise(seed) {
  const SIZE = 256;
  const grid = new Float32Array(SIZE * SIZE);
  const random = mulberry32(seed);
  for (let i = 0; i < grid.length; i += 1) grid[i] = random();

  const smooth = (t) => t * t * (3 - 2 * t);
  const wrap = (v) => ((v % SIZE) + SIZE) % SIZE;

  return function noise(x, y) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const x0 = wrap(xi);
    const y0 = wrap(yi);
    const x1 = wrap(xi + 1);
    const y1 = wrap(yi + 1);
    const v00 = grid[y0 * SIZE + x0];
    const v10 = grid[y0 * SIZE + x1];
    const v01 = grid[y1 * SIZE + x0];
    const v11 = grid[y1 * SIZE + x1];
    const u = smooth(xf);
    const v = smooth(yf);
    return v00 * (1 - u) * (1 - v) + v10 * u * (1 - v) + v01 * (1 - u) * v + v11 * u * v;
  };
}

function fbm(noise, x, y, octaves = 4, lacunarity = 2, gain = 0.5) {
  let amplitude = 1;
  let frequency = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i += 1) {
    sum += amplitude * noise(x * frequency, y * frequency);
    norm += amplitude;
    amplitude *= gain;
    frequency *= lacunarity;
  }
  return sum / norm;
}

// -----------------------------------------------------------------------------
// 各类行星表面纹理
// -----------------------------------------------------------------------------

/** 岩石行星：噪声起伏 + 斑点 + 陨石坑（水星、火星基础） */
function paintRocky(canvas, params, seed) {
  const { base, dark, light, craters = 0, patches = 30, caps = false } = params;
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const noise = createValueNoise(seed);
  const baseRgb = hexToRgb(base);
  const darkRgb = hexToRgb(dark);
  const lightRgb = hexToRgb(light);
  const random = mulberry32(seed + 17);

  const image = ctx.createImageData(width, height);
  const data = image.data;
  for (let py = 0; py < height; py += 1) {
    const v = py / height;
    const lat = v * 128;
    for (let px = 0; px < width; px += 1) {
      const lon = (px / width) * 256;
      const n = fbm(noise, lon, lat, 4, 2.05, 0.52);
      const broad = fbm(noise, lon * 0.25 + 40, lat * 0.25, 2, 2, 0.5);
      let t = clamp(n * 0.75 + broad * 0.55 - 0.1);
      let color = t < 0.5 ? mix(darkRgb, baseRgb, t * 2) : mix(baseRgb, lightRgb, (t - 0.5) * 2);

      if (caps) {
        const pole = Math.max(0, Math.abs(v - 0.5) - 0.42) / 0.08;
        color = mix(color, [236, 240, 245], clamp(pole) * 0.9);
      }

      const index = (py * width + px) * 4;
      data[index] = color[0];
      data[index + 1] = color[1];
      data[index + 2] = color[2];
      data[index + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  // 大块深色/浅色斑（模拟反照率差异）
  for (let i = 0; i < patches; i += 1) {
    const x = random() * width;
    const y = random() * height;
    const rx = 12 + random() * 70;
    const ry = 8 + random() * 46;
    const isDark = random() > 0.5;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, Math.max(rx, ry));
    gradient.addColorStop(0, isDark ? 'rgba(60,52,44,0.24)' : 'rgba(220,210,194,0.20)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    drawWrappedEllipse(ctx, x, y, rx, ry, gradient, width);
  }

  // 陨石坑：外圈高光、内部阴影
  for (let i = 0; i < craters; i += 1) {
    const x = random() * width;
    const y = height * (0.06 + random() * 0.88);
    const radius = 1.2 + Math.pow(random(), 2.2) * 16;
    const gradient = ctx.createRadialGradient(x, y, radius * 0.15, x, y, radius);
    gradient.addColorStop(0, 'rgba(28,24,20,0.42)');
    gradient.addColorStop(0.72, 'rgba(52,46,40,0.24)');
    gradient.addColorStop(0.86, 'rgba(232,226,214,0.20)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    drawWrappedEllipse(ctx, x, y, radius, radius * 0.92, gradient, width);
  }
  ctx.globalAlpha = 1;
}

function drawWrappedEllipse(ctx, x, y, rx, ry, fill, canvasWidth) {
  const draw = (cx) => {
    ctx.save();
    ctx.translate(cx, y);
    ctx.scale(rx, ry);
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.restore();
  };
  draw(x);
  if (x - rx < 0) draw(x + canvasWidth);
  if (x + rx > canvasWidth) draw(x - canvasWidth);
}

/** 金星：浓厚云层，强烈的水平条带与漩涡 */
function paintCloudy(canvas, params, seed) {
  const { base, dark, light, bands = 24, swirls = 80 } = params;
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const noise = createValueNoise(seed);
  const baseRgb = hexToRgb(base);
  const darkRgb = hexToRgb(dark);
  const lightRgb = hexToRgb(light);
  const random = mulberry32(seed + 31);

  const image = ctx.createImageData(width, height);
  const data = image.data;
  for (let py = 0; py < height; py += 1) {
    const v = py / height;
    const lat = v * 100;
    const bandPhase = v * Math.PI * bands;
    for (let px = 0; px < width; px += 1) {
      const lon = (px / width) * 256;
      const wave = fbm(noise, lon * 1.2, lat * 2.6, 3, 2, 0.55) - 0.5;
      const band = Math.sin(bandPhase + wave * 7 + Math.sin((lon / 256) * Math.PI * 5) * 0.9);
      const detail = fbm(noise, lon * 3.0, lat * 5.5, 3, 2.1, 0.5) - 0.5;
      const t = clamp(0.5 + band * 0.42 + detail * 1.2 + wave * 0.5);
      let color = t < 0.5 ? mix(darkRgb, baseRgb, t * 2) : mix(baseRgb, lightRgb, (t - 0.5) * 2);
      const pole = Math.max(0, Math.abs(v - 0.5) - 0.46) / 0.04;
      color = mix(color, mix(darkRgb, baseRgb, 0.5), clamp(pole) * 0.5);
      const index = (py * width + px) * 4;
      data[index] = color[0];
      data[index + 1] = color[1];
      data[index + 2] = color[2];
      data[index + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  // 云层漩涡
  for (let i = 0; i < swirls; i += 1) {
    const x = random() * width;
    const y = random() * height;
    const rx = 18 + random() * 90;
    const ry = 4 + random() * 14;
    const lightSwirl = random() > 0.45;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, rx);
    gradient.addColorStop(0, lightSwirl ? 'rgba(255,240,196,0.24)' : 'rgba(120,84,36,0.20)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    drawWrappedEllipse(ctx, x, y, rx, ry, gradient, width);
  }
}

/** 地球：海洋 + 大陆 + 极冠 */
function paintEarth(canvas, seed) {
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const noise = createValueNoise(seed);
  const random = mulberry32(seed + 7);
  const deepOcean = hexToRgb('#061a3a');
  const shallowOcean = hexToRgb('#1e63b0');
  const beach = hexToRgb('#c9b071');
  const grass = hexToRgb('#3f7a3a');
  const forest = hexToRgb('#1c4525');
  const mountain = hexToRgb('#8a7a5c');

  // 用若干"大陆核心"生成明确的陆地轮廓，而不是让噪声直接决定海陆，
  // 这样球面上会呈现完整的大陆而不是满屏碎斑。
  const continents = [];
  for (let i = 0; i < 9; i += 1) {
    continents.push({
      x: random() * width,
      y: height * (0.16 + random() * 0.66),
      rx: 62 + random() * 130,
      ry: 38 + random() * 82,
      strength: 0.9 + random() * 0.25,
    });
  }

  const image = ctx.createImageData(width, height);
  const data = image.data;
  for (let py = 0; py < height; py += 1) {
    const v = py / height;
    const lat = v * 128;
    for (let px = 0; px < width; px += 1) {
      const lon = (px / width) * 256;
      let land = 0;
      for (const continent of continents) {
        let dx = px - continent.x;
        if (dx > width / 2) dx -= width;
        else if (dx < -width / 2) dx += width;
        const dy = py - continent.y;
        const normalized = Math.sqrt((dx / continent.rx) ** 2 + (dy / continent.ry) ** 2);
        const value = Math.max(0, 1 - normalized) * continent.strength;
        if (value > land) land = value;
      }
      // 噪声扰动海岸线，让大陆边缘自然曲折
      const coastNoise = fbm(noise, lon * 0.9, lat * 1.3, 4, 2.1, 0.55) - 0.5;
      const fineNoise = fbm(noise, lon * 3.2, lat * 4.2, 3, 2, 0.5) - 0.5;
      const h = land + coastNoise * 0.5 + fineNoise * 0.1;

      let color;
      if (h < 0.3) {
        color = mix(deepOcean, shallowOcean, clamp(h / 0.3));
      } else if (h < 0.34) {
        color = mix(beach, grass, clamp((h - 0.3) / 0.04));
      } else if (h < 0.52) {
        color = mix(grass, forest, clamp((h - 0.34) / 0.18));
      } else {
        color = mix(forest, mountain, clamp((h - 0.52) / 0.22));
      }
      // 极冠
      const pole = Math.max(0, Math.abs(v - 0.5) - 0.425) / 0.075;
      color = mix(color, [236, 244, 250], clamp(pole) * 0.96);
      const index = (py * width + px) * 4;
      data[index] = color[0];
      data[index + 1] = color[1];
      data[index + 2] = color[2];
      data[index + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  // 少量云团，让大陆边缘更自然
  for (let i = 0; i < 20; i += 1) {
    const x = random() * width;
    const y = random() * height;
    const rx = 30 + random() * 130;
    const ry = 7 + random() * 20;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, rx);
    gradient.addColorStop(0, 'rgba(255,255,255,0.22)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    drawWrappedEllipse(ctx, x, y, rx, ry, gradient, width);
  }
}

/** 气态巨行星：水平色带 + 湍流 + 可选大红斑 */
function paintBanded(canvas, params, seed) {
  const { base, dark, light, bands = 12, spot = false, jupiter = false } = params;
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const noise = createValueNoise(seed);
  const baseRgb = hexToRgb(base);
  const darkRgb = hexToRgb(dark);
  const lightRgb = hexToRgb(light);
  const random = mulberry32(seed + 11);

  const image = ctx.createImageData(width, height);
  const data = image.data;
  for (let py = 0; py < height; py += 1) {
    const v = py / height;
    const lat = v * 120;
    const bandPhase = v * Math.PI * bands;
    for (let px = 0; px < width; px += 1) {
      const lon = (px / width) * 256;
      const turbulence = fbm(noise, lon * 0.9, lat * 2.6, 3, 2.05, 0.55) - 0.5;
      const fine = fbm(noise, lon * 4.2, lat * 8.5, 3, 2, 0.5) - 0.5;
      const bandPattern =
        Math.sin(bandPhase + turbulence * 9) * 0.7 +
        Math.sin(bandPhase * 1.9 + turbulence * 5) * 0.3;
      const t = clamp(0.5 + bandPattern * 0.72 + fine * 0.7);
      let color = t < 0.5 ? mix(darkRgb, baseRgb, t * 2) : mix(baseRgb, lightRgb, (t - 0.5) * 2);
      const pole = Math.max(0, Math.abs(v - 0.5) - 0.4) / 0.1;
      const poleColor = jupiter ? mix(darkRgb, baseRgb, 0.35) : mix(baseRgb, lightRgb, 0.4);
      color = mix(color, poleColor, clamp(pole) * 0.6);

      const index = (py * width + px) * 4;
      data[index] = color[0];
      data[index + 1] = color[1];
      data[index + 2] = color[2];
      data[index + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  // 局部的涡旋与斑块
  for (let i = 0; i < 24; i += 1) {
    const x = random() * width;
    const y = height * (0.1 + random() * 0.8);
    const rx = 30 + random() * 90;
    const ry = 5 + random() * 16;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, rx);
    gradient.addColorStop(0, random() > 0.5 ? 'rgba(255,246,222,0.26)' : 'rgba(90,56,34,0.22)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    drawWrappedEllipse(ctx, x, y, rx, ry, gradient, width);
  }

  if (spot) {
    // 大红斑 / 大暗斑
    const cx = width * 0.62;
    const cy = height * 0.62;
    const rx = width * 0.075;
    const ry = height * 0.075;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(rx, ry);
    const gradient = ctx.createRadialGradient(0, 0, 0.1, 0, 0, 1);
    gradient.addColorStop(0, 'rgba(214,86,48,0.95)');
    gradient.addColorStop(0.55, 'rgba(180,62,36,0.85)');
    gradient.addColorStop(0.82, 'rgba(238,178,132,0.55)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // 斑内部的小涟漪
    for (let i = 0; i < 22; i += 1) {
      const a = random() * Math.PI * 2;
      const r = Math.pow(random(), 0.6) * 0.75;
      const x = cx + Math.cos(a) * rx * 0.35 * r;
      const y = cy + Math.sin(a) * ry * 0.35 * r;
      const gradient2 = ctx.createRadialGradient(x, y, 0, x, y, rx * 0.28);
      gradient2.addColorStop(0, 'rgba(250,206,166,0.35)');
      gradient2.addColorStop(1, 'rgba(0,0,0,0)');
      drawWrappedEllipse(ctx, x, y, rx * 0.3, ry * 0.22, gradient2, width);
    }
  }
}

/** 冰巨星：平滑色带 + 细微纹理 */
function paintIce(canvas, params, seed) {
  const { base, dark, light, bands = 6, spot = false } = params;
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const noise = createValueNoise(seed);
  const baseRgb = hexToRgb(base);
  const darkRgb = hexToRgb(dark);
  const lightRgb = hexToRgb(light);
  const random = mulberry32(seed + 23);

  const image = ctx.createImageData(width, height);
  const data = image.data;
  for (let py = 0; py < height; py += 1) {
    const v = py / height;
    const lat = v * 90;
    const bandPhase = v * Math.PI * bands;
    for (let px = 0; px < width; px += 1) {
      const lon = (px / width) * 256;
      const texture = fbm(noise, lon * 1.2, lat * 2.4, 3, 2, 0.5);
      const band = Math.sin(bandPhase + texture * 6.5);
      const t = clamp(0.5 + band * 0.22 + (texture - 0.5) * 1.3);
      let color = t < 0.5 ? mix(darkRgb, baseRgb, t * 2) : mix(baseRgb, lightRgb, (t - 0.5) * 2);
      const pole = Math.max(0, Math.abs(v - 0.5) - 0.42) / 0.08;
      color = mix(color, mix(baseRgb, lightRgb, 0.25), clamp(pole) * 0.5);
      const index = (py * width + px) * 4;
      data[index] = color[0];
      data[index + 1] = color[1];
      data[index + 2] = color[2];
      data[index + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  // 极区淡光
  for (let i = 0; i < 18; i += 1) {
    const x = random() * width;
    const y = height * (0.08 + random() * 0.84);
    const rx = 40 + random() * 120;
    const ry = 8 + random() * 20;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, rx);
    gradient.addColorStop(0, 'rgba(255,255,255,0.10)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    drawWrappedEllipse(ctx, x, y, rx, ry, gradient, width);
  }

  if (spot) {
    const cx = width * 0.42;
    const cy = height * 0.6;
    const rx = width * 0.062;
    const ry = height * 0.055;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(rx, ry);
    const gradient = ctx.createRadialGradient(0, 0, 0.1, 0, 0, 1);
    gradient.addColorStop(0, 'rgba(22,38,120,0.85)');
    gradient.addColorStop(0.75, 'rgba(38,62,160,0.5)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/** 太阳表面：明亮的米粒组织与暗斑 */
export function createSunTexture() {
  const canvas = makeCanvas(1024, 512);
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const noise = createValueNoise(991);
  const image = ctx.createImageData(width, height);
  const data = image.data;
  const hot = hexToRgb('#fff6d0');
  const mid = hexToRgb('#ffcf6b');
  const cool = hexToRgb('#ff8f2e');

  for (let py = 0; py < height; py += 1) {
    const lat = (py / height) * 110;
    for (let px = 0; px < width; px += 1) {
      const lon = (px / width) * 256;
      const n = fbm(noise, lon * 2.2, lat * 2.2, 4, 2, 0.55);
      const cells = fbm(noise, lon * 6.4, lat * 6.4, 3, 2, 0.5);
      const t = clamp(n * 0.7 + cells * 0.45 - 0.05);
      let color = t > 0.62 ? mix(mid, hot, (t - 0.62) / 0.38) : mix(cool, mid, t / 0.62);
      const index = (py * width + px) * 4;
      data[index] = color[0];
      data[index + 1] = color[1];
      data[index + 2] = color[2];
      data[index + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return toTexture(canvas);
}

/** 地球云层（带透明通道） */
export function createCloudTexture() {
  const canvas = makeCanvas(1024, 512);
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const noise = createValueNoise(321);
  const image = ctx.createImageData(width, height);
  const data = image.data;
  for (let py = 0; py < height; py += 1) {
    const v = py / height;
    const lat = v * 110;
    for (let px = 0; px < width; px += 1) {
      const lon = (px / width) * 256;
      const n = fbm(noise, lon * 0.9, lat * 1.5, 4, 2.1, 0.55);
      const spread = fbm(noise, lon * 0.3 + 90, lat * 0.35, 2, 2, 0.5);
      // 只保留较强的高值区域，形成分散的云团而不是满屏白雾
      const alpha = clamp((n - 0.56) * 4.2 * (0.5 + spread * 1.1)) * 235;
      const index = (py * width + px) * 4;
      data[index] = 250;
      data[index + 1] = 252;
      data[index + 2] = 255;
      data[index + 3] = alpha;
    }
  }
  ctx.putImageData(image, 0, 0);
  return toTexture(canvas);
}

/** 根据行星数据生成表面贴图 */
export function createPlanetTexture(planet) {
  const params = planet.texture;
  const canvas = makeCanvas(1024, 512);
  const seed = 1000 + planet.order * 97;
  switch (params.kind) {
    case 'rocky':
      paintRocky(canvas, params, seed);
      break;
    case 'mars':
      paintRocky(canvas, params, seed);
      break;
    case 'cloudy':
      paintCloudy(canvas, params, seed);
      break;
    case 'earth':
      paintEarth(canvas, seed);
      break;
    case 'jupiter':
      paintBanded(canvas, { ...params, jupiter: true }, seed);
      break;
    case 'saturn':
      paintBanded(canvas, params, seed);
      break;
    case 'ice':
      paintIce(canvas, params, seed);
      break;
    default:
      paintRocky(canvas, { base: '#888888', dark: '#555555', light: '#bbbbbb' }, seed);
  }
  return toTexture(canvas);
}

/** 土星光环：径向色带，含卡西尼缝 */
export function createRingTexture() {
  const width = 1024;
  const height = 8;
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d');
  const noise = createValueNoise(777);
  const image = ctx.createImageData(width, height);
  const data = image.data;
  const inner = hexToRgb('#8e7b58');
  const outer = hexToRgb('#f4e6c6');
  for (let px = 0; px < width; px += 1) {
    const u = px / width;
    const grain = fbm(noise, u * 120, 3.1, 3, 2, 0.5);
    let alpha = 0.35 + grain * 0.65;
    if (u < 0.05 || u > 0.96) alpha *= 0.15;
    if (u > 0.16 && u < 0.21) alpha *= 0.3; // 内侧缝隙
    if (u > 0.56 && u < 0.64) alpha *= 0.16; // 卡西尼缝
    if (u > 0.78 && u < 0.8) alpha *= 0.4;
    const color = mix(inner, outer, u);
    const value = Math.round(alpha * 255);
    for (let py = 0; py < height; py += 1) {
      const index = (py * width + px) * 4;
      data[index] = color[0];
      data[index + 1] = color[1];
      data[index + 2] = color[2];
      data[index + 3] = value;
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = toTexture(canvas);
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

/** 径向渐变光晕（用于太阳光晕、星云、星点） */
export function createGlowTexture(size = 256) {
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.18, 'rgba(255,255,255,0.85)');
  gradient.addColorStop(0.42, 'rgba(255,255,255,0.35)');
  gradient.addColorStop(0.72, 'rgba(255,255,255,0.08)');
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

/** 大气边缘辉光使用的着色器材质 */
export function createAtmosphereMaterial(color) {
  return new THREE.ShaderMaterial({
    uniforms: {
      glowColor: { value: new THREE.Color(color) },
      intensity: { value: 0.9 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 glowColor;
      uniform float intensity;
      varying vec3 vNormal;
      void main() {
        float rim = pow(clamp(0.72 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 0.0, 1.0), 3.0);
        gl_FragColor = vec4(glowColor, 1.0) * rim * intensity;
      }
    `,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}
