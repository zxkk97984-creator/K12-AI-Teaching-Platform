import * as THREE from "three";

export function createGlowTexture(size = 128): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, "rgba(255,255,255,1.0)");
  grad.addColorStop(0.14, "rgba(255,255,255,0.88)");
  grad.addColorStop(0.32, "rgba(255,255,255,0.40)");
  grad.addColorStop(0.62, "rgba(255,255,255,0.10)");
  grad.addColorStop(1.0, "rgba(255,255,255,0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Crisp circular pinpoint star sprite with silky exponential halo (eliminates square WebGL points). */
export function createStarDotTexture(size = 128): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, "rgba(255,255,255,1.0)");
  grad.addColorStop(0.18, "rgba(255,255,255,0.95)");
  grad.addColorStop(0.38, "rgba(235,246,255,0.36)");
  grad.addColorStop(0.70, "rgba(190,224,255,0.07)");
  grad.addColorStop(1.0, "rgba(255,255,255,0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Delicate 4-point star sparkle for stardust wakes, nebula star clusters, and supernova sparks. */
export function createSparkleTexture(size = 128): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const c = size / 2;

  const core = ctx.createRadialGradient(c, c, 0, c, c, c * 0.46);
  core.addColorStop(0.0, "rgba(255,255,255,1.0)");
  core.addColorStop(0.24, "rgba(255,252,240,0.72)");
  core.addColorStop(0.62, "rgba(220,242,255,0.16)");
  core.addColorStop(1.0, "rgba(255,255,255,0.0)");
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);

  for (const angle of [0, Math.PI / 2]) {
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(angle);
    const len = c * 0.92;
    const w = size * 0.032;
    const g = ctx.createLinearGradient(-len, 0, len, 0);
    g.addColorStop(0.0, "rgba(255,255,255,0)");
    g.addColorStop(0.36, "rgba(255,255,255,0.28)");
    g.addColorStop(0.5, "rgba(255,255,255,0.98)");
    g.addColorStop(0.64, "rgba(255,255,255,0.28)");
    g.addColorStop(1.0, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, len, w, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createFlareTexture(size = 256): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const c = size / 2;

  // Soft optical star core bloom
  const core = ctx.createRadialGradient(c, c, 0, c, c, c * 0.44);
  core.addColorStop(0, "rgba(255,255,255,0.96)");
  core.addColorStop(0.22, "rgba(255,248,225,0.52)");
  core.addColorStop(0.55, "rgba(220,242,255,0.12)");
  core.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);

  // Refined tapered optical diffraction spikes (primary cross + delicate diagonals)
  const spikes: Array<[number, number, number, number]> = [
    [0, c * 0.96, size * 0.017, 0.95],
    [Math.PI / 2, c * 0.92, size * 0.015, 0.9],
    [Math.PI / 4, c * 0.48, size * 0.009, 0.45],
    [-Math.PI / 4, c * 0.48, size * 0.009, 0.45],
  ];
  for (const [angle, len, width, peak] of spikes) {
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(angle);
    const grad = ctx.createLinearGradient(-len, 0, len, 0);
    grad.addColorStop(0, "rgba(255,255,255,0)");
    grad.addColorStop(0.32, `rgba(255,250,235,${(peak * 0.25).toFixed(2)})`);
    grad.addColorStop(0.5, `rgba(255,255,255,${peak.toFixed(2)})`);
    grad.addColorStop(0.68, `rgba(255,250,235,${(peak * 0.25).toFixed(2)})`);
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, len, width, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createStarSurfaceTexture(size = 256): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#b8c6d8";
  ctx.fillRect(0, 0, size, size);

  // Deterministic pseudo-random solar granulation cells
  let s = 1337;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let i = 0; i < 160; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 8 + rand() * 28;
    const bright = rand() > 0.42;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, bright ? "rgba(255,255,255,0.42)" : "rgba(50,65,90,0.34)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createStarquakeTexture(size = 256): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#2d1118";
  ctx.fillRect(0, 0, size, size);

  let s = 4099;
  const rand = () => {
    s = (s * 48271) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let i = 0; i < 70; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 10 + rand() * 24;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(18, 6, 12, 0.7)");
    g.addColorStop(1, "rgba(18, 6, 12, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.lineCap = "round";
  for (let i = 0; i < 24; i++) {
    let x = rand() * size;
    let y = rand() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let seg = 0; seg < 6; seg++) {
      x += (rand() - 0.5) * 44;
      y += (rand() - 0.5) * 44;
      ctx.lineTo(x, y);
    }
    ctx.strokeStyle = "rgba(255, 86, 62, 0.85)";
    ctx.lineWidth = 4.5;
    ctx.stroke();
    ctx.strokeStyle = "rgba(255, 224, 152, 0.95)";
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Multi-layered wispy swirling nebula cloud texture with asymmetric gas filaments
 * and a soft radial zero-mask so sprite boundaries are completely invisible.
 */
export function createNebulaTexture(size = 512): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const half = size / 2;

  let s = 9187;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  // 1. Broad organic swirling gaseous body (stretched rotated ellipses along curved arcs)
  for (let i = 0; i < 34; i++) {
    const t = i / 34;
    const swirlAngle = t * Math.PI * 2.6 + (rand() - 0.5) * 0.9;
    const dist = half * (0.04 + Math.pow(rand(), 1.25) * 0.42);
    const x = half + Math.cos(swirlAngle) * dist;
    const y = half + Math.sin(swirlAngle) * dist;
    const rx = half * (0.16 + rand() * 0.28);
    const ry = rx * (0.38 + rand() * 0.42);

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(swirlAngle + 0.6 + (rand() - 0.5) * 0.8);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0.0, "rgba(255,255,255,0.22)");
    g.addColorStop(0.45, "rgba(255,255,255,0.09)");
    g.addColorStop(1.0, "rgba(255,255,255,0.0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 2. Luminous filamentary ridges & knots inside the nebula core
  for (let i = 0; i < 18; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = rand() * half * 0.26;
    const x = half + Math.cos(angle) * dist;
    const y = half + Math.sin(angle) * dist;
    const rx = half * (0.08 + rand() * 0.14);
    const ry = rx * (0.22 + rand() * 0.25);

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle + 1.1);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0.0, "rgba(255,255,255,0.26)");
    g.addColorStop(0.55, "rgba(255,255,255,0.08)");
    g.addColorStop(1.0, "rgba(255,255,255,0.0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 3. Soft radial outer mask so clouds never hit the square canvas edge
  ctx.globalCompositeOperation = "destination-in";
  const mask = ctx.createRadialGradient(half, half, half * 0.15, half, half, half * 0.98);
  mask.addColorStop(0.0, "rgba(255,255,255,1.0)");
  mask.addColorStop(0.58, "rgba(255,255,255,0.88)");
  mask.addColorStop(0.84, "rgba(255,255,255,0.26)");
  mask.addColorStop(1.0, "rgba(255,255,255,0.0)");
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = "source-over";

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createLabelTexture(options: {
  title: string;
  dotColor: string;
  badgeText?: string;
  badgeColor?: string;
  borderColor?: string;
  fontScale?: number;
}): { texture: THREE.CanvasTexture; aspect: number } {
  const scale = 2;
  const fontSize = Math.round(16 * (options.fontScale ?? 1));
  const badgeFontSize = Math.round(13 * (options.fontScale ?? 1));
  const title = options.title.length > 14 ? `${options.title.slice(0, 13)}…` : options.title;

  const measureCanvas = document.createElement("canvas");
  const mctx = measureCanvas.getContext("2d")!;
  mctx.font = `600 ${fontSize}px "Microsoft YaHei", "PingFang SC", system-ui, sans-serif`;
  const titleWidth = mctx.measureText(title).width;
  let badgeWidth = 0;
  if (options.badgeText) {
    mctx.font = `700 ${badgeFontSize}px "Microsoft YaHei", "PingFang SC", system-ui, sans-serif`;
    badgeWidth = mctx.measureText(options.badgeText).width + 18;
  }

  const padX = 14;
  const dotSpace = 16;
  const gap = options.badgeText ? 8 : 0;
  const width = Math.ceil(padX * 2 + dotSpace + titleWidth + gap + badgeWidth);
  const height = Math.ceil(fontSize + 20);

  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);

  const r = height / 2;
  ctx.beginPath();
  ctx.roundRect(1, 1, width - 2, height - 2, r);
  ctx.fillStyle = "rgba(8, 14, 28, 0.84)";
  ctx.fill();
  ctx.strokeStyle = options.borderColor ?? "rgba(140, 210, 255, 0.45)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Status dot
  ctx.beginPath();
  ctx.arc(padX + 4, height / 2, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = options.dotColor;
  ctx.fill();

  // Title text
  ctx.font = `600 ${fontSize}px "Microsoft YaHei", "PingFang SC", system-ui, sans-serif`;
  ctx.fillStyle = "#f4f7fb";
  ctx.textBaseline = "middle";
  ctx.fillText(title, padX + dotSpace, height / 2 + 0.5);

  if (options.badgeText) {
    const bx = padX + dotSpace + titleWidth + gap;
    const bh = height - 10;
    ctx.beginPath();
    ctx.roundRect(bx, 5, badgeWidth, bh, bh / 2);
    ctx.fillStyle = options.badgeColor ?? "rgba(255, 92, 92, 0.9)";
    ctx.fill();
    ctx.font = `700 ${badgeFontSize}px "Microsoft YaHei", "PingFang SC", system-ui, sans-serif`;
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.fillText(options.badgeText, bx + badgeWidth / 2, height / 2 + 0.5);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  return { texture, aspect: width / height };
}
