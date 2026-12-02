import * as THREE from 'three';
import {
  FONT_CN,
  FONT_DISPLAY,
  FONT_MONO,
  createCanvas,
  makeBlobShadowTexture,
  makeConeGradientTexture,
  makeGlowSpriteTexture,
  makeLabelTexture,
  makeWoodTexture,
  roundRect,
} from './textures';

/* ------------------------------------------------------------------ */
/* 共享材质                                                             */
/* ------------------------------------------------------------------ */

function std(
  color: number,
  roughness = 0.75,
  metalness = 0,
  extra: Partial<THREE.MeshStandardMaterialParameters> = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

function woodMat(tint: string, roughness = 0.68): THREE.MeshStandardMaterial {
  const map = makeWoodTexture(tint);
  return new THREE.MeshStandardMaterial({ map, roughness, metalness: 0.04 });
}

export const MAT = {
  wall: std(0x232c38, 0.78, 0.14),
  wallWarm: std(0x28303b, 0.76, 0.16),
  wallCool: std(0x1e2835, 0.76, 0.18),
  wallInset: std(0x18202b, 0.84, 0.12),
  wallDark: std(0x141b24, 0.72, 0.22),
  wallPanel: std(0x1f2834, 0.68, 0.24),
  ceiling: std(0x111720, 0.86, 0.12),
  ceilingLight: std(0x9aa4ad, 0.55, 0.2),
  trim: std(0x2c3643, 0.38, 0.76, { envMapIntensity: 1.3 }),
  trimLight: std(0x8d9aa6, 0.34, 0.82, { envMapIntensity: 1.35 }),
  steel: std(0xb4bec8, 0.24, 0.94, { envMapIntensity: 1.4 }),
  steelDark: std(0x5b6672, 0.34, 0.88, { envMapIntensity: 1.3 }),
  brass: std(0xd1a858, 0.25, 0.92, { envMapIntensity: 1.45 }),
  brassDark: std(0x987536, 0.36, 0.86, { envMapIntensity: 1.3 }),
  copper: std(0xb57448, 0.32, 0.84, { envMapIntensity: 1.3 }),
  gold: std(0xe5c176, 0.18, 0.96, { envMapIntensity: 1.55 }),
  iron: std(0x46505a, 0.48, 0.78, { envMapIntensity: 1.2 }),
  blackMetal: std(0x161b22, 0.34, 0.75, { envMapIntensity: 1.3 }),
  blackPlastic: std(0x22272e, 0.52, 0.08),
  charcoal: std(0x2c333c, 0.62, 0.28),
  rubber: std(0x141618, 0.9),
  wood: woodMat('#7a5230', 0.58),
  woodDark: woodMat('#452c19', 0.54),
  woodLight: woodMat('#c9a16a', 0.6),
  woodPale: woodMat('#d9bd8e', 0.62),
  beige: std(0xd6ccb8, 0.8),
  beigeDark: std(0xb9ad96, 0.82),
  cream: std(0xeae2d2, 0.9),
  ivory: std(0xf2ede2, 0.88),
  paper: std(0xf7f2e7, 0.95),
  felt: std(0x2c3238, 0.98),
  carpet: std(0x232b35, 0.96),
  soil: std(0x3c362f, 0.95),
  silicon: std(0x2d3b48, 0.26, 0.45, { envMapIntensity: 1.35 }),
  siliconBright: std(0x8fa4b5, 0.18, 0.62, { envMapIntensity: 1.4 }),
  circuitGreen: std(0x1d4b34, 0.48, 0.18),
  screenFrame: std(0x161b22, 0.42, 0.35),
  screenOff: std(0x090d12, 0.26, 0.18),
  cable: std(0x1a1d20, 0.72),
  cableBlue: std(0x2c4c78, 0.62),
  plasticRed: std(0xb23a2f, 0.48),
  plasticYellow: std(0xd9a72c, 0.48),
  plasticGreen: std(0x2f8a5a, 0.48),
  plasticBlue: std(0x2f5f9e, 0.48),
  ledWarm: std(0xffd494, 0.32, 0, { emissive: 0xffb85e, emissiveIntensity: 2.9 }),
  ledCool: std(0xc6ebff, 0.32, 0, { emissive: 0x6cd2ff, emissiveIntensity: 3.0 }),
  ledWhite: std(0xffffff, 0.32, 0, { emissive: 0xf4f9ff, emissiveIntensity: 2.4 }),
  ledGreen: std(0x96ffb8, 0.32, 0, { emissive: 0x39ff88, emissiveIntensity: 2.7 }),
  ledRed: std(0xff9c8a, 0.32, 0, { emissive: 0xff4636, emissiveIntensity: 2.6 }),
  ledAmber: std(0xffd48f, 0.32, 0, { emissive: 0xffa338, emissiveIntensity: 2.6 }),
  glass: new THREE.MeshPhysicalMaterial({
    color: 0xdaf0ff,
    transparent: true,
    opacity: 0.17,
    roughness: 0.05,
    metalness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    transmission: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    envMapIntensity: 1.85,
  }),
  glassDim: new THREE.MeshPhysicalMaterial({
    color: 0x9fb8cc,
    transparent: true,
    opacity: 0.11,
    roughness: 0.1,
    clearcoat: 0.8,
    clearcoatRoughness: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
    envMapIntensity: 1.4,
  }),
  glassTube: new THREE.MeshPhysicalMaterial({
    color: 0xe6f5ff,
    transparent: true,
    opacity: 0.24,
    roughness: 0.03,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    side: THREE.DoubleSide,
    depthWrite: false,
    envMapIntensity: 2.2,
  }),
  glowWarm: new THREE.MeshBasicMaterial({
    color: 0xffc06a,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }),
  glowCool: new THREE.MeshBasicMaterial({
    color: 0x8fd8ff,
    transparent: true,
    opacity: 0.5,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }),
  glowAccent: new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }),
} satisfies Record<string, THREE.Material>;

export const SHARED_MATERIALS = new Set<THREE.Material>(Object.values(MAT));

export function cloneMat<T extends THREE.Material>(mat: T, overrides: Partial<T> = {}): T {
  const cloned = mat.clone() as T;
  Object.assign(cloned, overrides);
  return cloned;
}

export function emissiveMat(color: number, emissive: number, intensity = 1.6): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity: intensity,
    roughness: 0.4,
    metalness: 0.05,
  });
}

/* ------------------------------------------------------------------ */
/* 基础几何快捷方法                                                     */
/* ------------------------------------------------------------------ */

export type Vec3Like = [number, number, number];

export function place(
  obj: THREE.Object3D,
  pos: Vec3Like = [0, 0, 0],
  rot: Vec3Like = [0, 0, 0],
): THREE.Object3D {
  obj.position.set(pos[0], pos[1], pos[2]);
  obj.rotation.set(rot[0], rot[1], rot[2]);
  return obj;
}

export function addMesh(
  parent: THREE.Object3D,
  geom: THREE.BufferGeometry,
  mat: THREE.Material,
  pos: Vec3Like = [0, 0, 0],
  rot: Vec3Like = [0, 0, 0],
  shadows: 'both' | 'cast' | 'receive' | 'none' = 'both',
): THREE.Mesh {
  const m = new THREE.Mesh(geom, mat);
  place(m, pos, rot);
  if (shadows === 'both' || shadows === 'cast') m.castShadow = true;
  if (shadows === 'both' || shadows === 'receive') m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function addGroup(parent: THREE.Object3D, pos: Vec3Like = [0, 0, 0], rot: Vec3Like = [0, 0, 0]): THREE.Group {
  const g = new THREE.Group();
  place(g, pos, rot);
  parent.add(g);
  return g;
}

export function box(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  pos: Vec3Like = [0, 0, 0],
  rot: Vec3Like = [0, 0, 0],
  shadows: 'both' | 'cast' | 'receive' | 'none' = 'both',
): THREE.Mesh {
  return addMesh(parent, new THREE.BoxGeometry(w, h, d), mat, pos, rot, shadows);
}

export function cyl(
  parent: THREE.Object3D,
  radiusTop: number,
  radiusBottom: number,
  height: number,
  mat: THREE.Material,
  pos: Vec3Like = [0, 0, 0],
  radialSegments = 24,
  rot: Vec3Like = [0, 0, 0],
  shadows: 'both' | 'cast' | 'receive' | 'none' = 'both',
): THREE.Mesh {
  return addMesh(
    parent,
    new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegments),
    mat,
    pos,
    rot,
    shadows,
  );
}

export function sphere(
  parent: THREE.Object3D,
  radius: number,
  mat: THREE.Material,
  pos: Vec3Like = [0, 0, 0],
  widthSeg = 20,
  heightSeg = 14,
): THREE.Mesh {
  return addMesh(parent, new THREE.SphereGeometry(radius, widthSeg, heightSeg), mat, pos);
}

export function plane(
  parent: THREE.Object3D,
  w: number,
  h: number,
  mat: THREE.Material,
  pos: Vec3Like = [0, 0, 0],
  rot: Vec3Like = [0, 0, 0],
  shadows: 'both' | 'cast' | 'receive' | 'none' = 'receive',
): THREE.Mesh {
  return addMesh(parent, new THREE.PlaneGeometry(w, h), mat, pos, rot, shadows);
}

/** 圆角矩形挤出体（屏幕、机箱、控制面板） */
export function roundedBoxGeometry(w: number, h: number, d: number, radius = 0.04): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  const r = Math.min(radius, w / 2, h / 2);
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y);
  shape.quadraticCurveTo(x + w, y, x + w, y + r);
  shape.lineTo(x + w, y + h - r);
  shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  shape.lineTo(x + r, y + h);
  shape.quadraticCurveTo(x, y + h, x, y + h - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: d,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 1,
    curveSegments: 4,
  });
  geo.translate(0, 0, -d / 2);
  return geo;
}

/** 齿轮几何体：沿 Z 挤出，中心带轴孔 */
export function gearGeometry(
  teeth: number,
  outerRadius: number,
  thickness: number,
  innerRadius = outerRadius * 0.72,
  holeRadius = outerRadius * 0.16,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const toothDepth = outerRadius - innerRadius;
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.25;
    const a2 = a0 + step * 0.5;
    const a3 = a0 + step * 0.75;
    const points: [number, number][] = [
      [Math.sin(a0) * innerRadius, Math.cos(a0) * innerRadius],
      [Math.sin(a1) * (innerRadius + toothDepth * 0.4), Math.cos(a1) * (innerRadius + toothDepth * 0.4)],
      [Math.sin(a1) * outerRadius, Math.cos(a1) * outerRadius],
      [Math.sin(a2) * outerRadius, Math.cos(a2) * outerRadius],
      [Math.sin(a2) * (innerRadius + toothDepth * 0.4), Math.cos(a2) * (innerRadius + toothDepth * 0.4)],
      [Math.sin(a3) * innerRadius, Math.cos(a3) * innerRadius],
    ];
    if (i === 0) shape.moveTo(points[0][0], points[0][1]);
    for (const [px, py] of points) shape.lineTo(px, py);
  }
  shape.closePath();
  if (holeRadius > 0) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, holeRadius, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 8,
  });
  geo.translate(0, 0, -thickness / 2);
  return geo;
}

export function textPlane(
  parent: THREE.Object3D,
  texture: THREE.Texture,
  w: number,
  h: number,
  pos: Vec3Like,
  rot: Vec3Like = [0, 0, 0],
  transparent = false,
): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent,
    side: THREE.DoubleSide,
    depthWrite: !transparent,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  place(mesh, pos, rot);
  parent.add(mesh);
  return mesh;
}

/** 用 General 渐变贴图制作的接地软阴影 */
export function blobShadow(parent: THREE.Object3D, w: number, d: number, x = 0, z = 0, opacity = 1): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: makeBlobShadowTexture(),
    transparent: true,
    opacity,
    depthWrite: false,
    color: 0x000000,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, 0.012, z);
  mesh.renderOrder = 1;
  parent.add(mesh);
  return mesh;
}

export function glowSprite(
  parent: THREE.Object3D,
  color: string,
  size: number,
  pos: Vec3Like,
  opacity = 0.8,
): THREE.Sprite {
  const mat = new THREE.SpriteMaterial({
    map: makeGlowSpriteTexture(color),
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(size, size, 1);
  sprite.position.set(pos[0], pos[1], pos[2]);
  parent.add(sprite);
  return sprite;
}

/** 两点之间的圆柱（线缆、支架） */
export function tubeBetween(
  parent: THREE.Object3D,
  a: THREE.Vector3,
  b: THREE.Vector3,
  radius: number,
  mat: THREE.Material,
  radialSegments = 8,
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(radius, radius, len, radialSegments);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  parent.add(mesh);
  return mesh;
}

/** 带自然下垂的电缆 */
export function cableBetween(
  parent: THREE.Object3D,
  a: THREE.Vector3,
  b: THREE.Vector3,
  sag: number,
  radius: number,
  mat: THREE.Material,
  tubularSegments = 24,
): THREE.Mesh {
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  mid.y -= sag;
  const curve = new THREE.CatmullRomCurve3([a, mid, b]);
  const geo = new THREE.TubeGeometry(curve, tubularSegments, radius, 6, false);
  const mesh = new THREE.Mesh(geo, mat);
  parent.add(mesh);
  return mesh;
}

/* ------------------------------------------------------------------ */
/* 展陈家具                                                             */
/* ------------------------------------------------------------------ */

export interface PlinthOptions {
  w: number;
  d: number;
  h?: number;
  x: number;
  z: number;
  ry?: number;
  accent?: string;
  title?: string;
  subtitle?: string;
  labelWidth?: number;
  glow?: boolean;
}

/** 标准展台：黑金属底托 + 深黑曜石台体 + 深炭台面 + 主题色灯带 + 暗底展签 */
export function createPlinth(
  parent: THREE.Object3D,
  opts: PlinthOptions,
): { group: THREE.Group; topY: number } {
  const h = opts.h ?? 0.95;
  const g = addGroup(parent, [opts.x, 0, opts.z], [0, opts.ry ?? 0, 0]);
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(opts.accent ?? '#c9a24a'),
    emissiveIntensity: 1.85,
    roughness: 0.35,
  });
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x18202b,
    roughness: 0.48,
    metalness: 0.32,
    envMapIntensity: 0.85,
  });
  box(g, opts.w + 0.24, 0.1, opts.d + 0.24, MAT.blackMetal, [0, 0.05, 0]);
  box(g, opts.w, h - 0.16, opts.d, bodyMat, [0, 0.1 + (h - 0.16) / 2, 0]);
  box(g, opts.w + 0.06, 0.06, opts.d + 0.06, MAT.charcoal, [0, h - 0.02, 0]);
  // 台面主题色灯带
  box(g, opts.w * 0.92, 0.015, 0.02, accentMat, [0, h - 0.12, opts.d / 2 + 0.011], [0, 0, 0], 'none');
  box(g, 0.02, 0.015, opts.d * 0.92, accentMat, [opts.w / 2 + 0.011, h - 0.12, 0], [0, 0, 0], 'none');

  if (opts.title) {
    const tex = makeLabelTexture({
      title: opts.title,
      subtitle: opts.subtitle,
      accent: opts.accent ?? '#c9a24a',
      width: 1024,
      height: 512,
      titleSize: 116,
      subtitleSize: 58,
      footer: '计算机文明探索馆',
      footerSize: 38,
      background: '#111822',
      textColor: '#f5f1e6',
      subColor: 'rgba(204, 218, 234, 0.74)',
    });
    const lw = Math.min(opts.w * 0.94, opts.labelWidth ?? opts.w * 0.94);
    textPlane(g, tex, lw, lw * 0.5, [0, h * 0.47, opts.d / 2 + 0.015]);
  }
  blobShadow(g, opts.w + 1.3, opts.d + 1.3, 0, 0, 0.7);
  return { group: g, topY: h };
}

export interface VitrineOptions {
  w: number;
  d: number;
  baseH?: number;
  glassH?: number;
  x: number;
  z: number;
  ry?: number;
  accent?: string;
  title?: string;
  subtitle?: string;
}

/** 玻璃展柜：底座 + 铝合金框 + 玻璃 + 内部灯带 */
export function createVitrine(
  parent: THREE.Object3D,
  opts: VitrineOptions,
): { group: THREE.Group; floorY: number; content: THREE.Group } {
  const baseH = opts.baseH ?? 0.92;
  const glassH = opts.glassH ?? 0.78;
  const g = addGroup(parent, [opts.x, 0, opts.z], [0, opts.ry ?? 0, 0]);
  const accent = opts.accent ?? '#c9a24a';
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x18202b,
    roughness: 0.48,
    metalness: 0.32,
    envMapIntensity: 0.85,
  });
  box(g, opts.w + 0.14, 0.08, opts.d + 0.14, MAT.blackMetal, [0, 0.04, 0]);
  box(g, opts.w, baseH - 0.1, opts.d, bodyMat, [0, 0.08 + (baseH - 0.1) / 2, 0]);
  box(g, opts.w + 0.04, 0.04, opts.d + 0.04, MAT.steelDark, [0, baseH + 0.02, 0]);
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(accent),
    emissiveIntensity: 2,
  });
  box(g, opts.w - 0.2, 0.01, 0.02, accentMat, [0, baseH + 0.05, opts.d / 2 - 0.12], [0, 0, 0], 'none');
  // 玻璃
  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(opts.w, glassH, opts.d),
    new THREE.MeshPhysicalMaterial({
      color: 0xdfeef7,
      transparent: true,
      opacity: 0.12,
      roughness: 0.04,
      metalness: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  glass.position.y = baseH + glassH / 2 + 0.04;
  glass.renderOrder = 2;
  g.add(glass);
  // 边框
  const frameY = baseH + glassH + 0.04;
  box(g, opts.w + 0.02, 0.035, 0.035, MAT.steel, [0, frameY, opts.d / 2]);
  box(g, opts.w + 0.02, 0.035, 0.035, MAT.steel, [0, frameY, -opts.d / 2]);
  box(g, 0.035, 0.035, opts.d, MAT.steel, [opts.w / 2, frameY, 0]);
  box(g, 0.035, 0.035, opts.d, MAT.steel, [-opts.w / 2, frameY, 0]);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(g, 0.03, glassH, 0.03, MAT.steel, [(sx * opts.w) / 2, baseH + glassH / 2 + 0.04, (sz * opts.d) / 2]);
    }
  }
  // 柜内顶部灯带
  const lightStrip = new THREE.Mesh(
    new THREE.BoxGeometry(opts.w - 0.3, 0.015, 0.03),
    new THREE.MeshBasicMaterial({ color: 0xfff2d8 }),
  );
  lightStrip.position.set(0, frameY - 0.03, 0);
  g.add(lightStrip);

  const content = addGroup(g, [0, baseH + 0.04, 0]);
  if (opts.title) {
    const tex = makeLabelTexture({
      title: opts.title,
      subtitle: opts.subtitle,
      accent,
      width: 1024,
      height: 512,
      titleSize: 112,
      subtitleSize: 54,
      footer: '请勿触碰 · 观察就好',
      footerSize: 32,
      background: '#111822',
      textColor: '#f5f1e6',
      subColor: 'rgba(204, 218, 234, 0.74)',
    });
    textPlane(g, tex, Math.min(opts.w * 0.82, 1.5), Math.min(opts.w * 0.82, 1.5) * 0.5, [0, baseH * 0.52, opts.d / 2 + 0.012]);
  }
  blobShadow(g, opts.w + 1.2, opts.d + 1.2, 0, 0, 0.65);
  return { group: g, floorY: baseH + 0.04, content };
}

export interface BenchOptions {
  x: number;
  z: number;
  ry?: number;
  length?: number;
}

export function createBench(parent: THREE.Object3D, opts: BenchOptions): THREE.Group {
  const len = opts.length ?? 2.4;
  const g = addGroup(parent, [opts.x, 0, opts.z], [0, opts.ry ?? 0, 0]);
  for (const sx of [-1, 1]) {
    box(g, 0.08, 0.42, 0.5, MAT.steelDark, [(sx * (len - 0.5)) / 2, 0.21, 0]);
  }
  box(g, len, 0.09, 0.52, MAT.wood, [0, 0.46, 0]);
  box(g, len - 0.1, 0.05, 0.06, MAT.steel, [0, 0.33, 0.22]);
  blobShadow(g, len + 0.8, 1.4, 0, 0, 0.5);
  return g;
}

/** 栏杆立柱 + 下垂皮带，用于保护重点展品 */
export function createStanchions(
  parent: THREE.Object3D,
  points: { x: number; z: number }[],
  accent = 0xc9a24a,
): THREE.Group {
  const g = new THREE.Group();
  parent.add(g);
  const postH = 0.86;
  const tops: THREE.Vector3[] = [];
  for (const p of points) {
    cyl(g, 0.045, 0.055, postH, MAT.steel, [p.x, postH / 2, p.z], 14);
    cyl(g, 0.12, 0.14, 0.03, MAT.blackMetal, [p.x, 0.02, p.z], 18);
    sphere(g, 0.055, MAT.steel, [p.x, postH, p.z], 14, 10);
    tops.push(new THREE.Vector3(p.x, postH - 0.06, p.z));
  }
  const beltMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accent),
    emissive: new THREE.Color(accent),
    emissiveIntensity: 0.22,
    roughness: 0.7,
  });
  for (let i = 0; i < tops.length - 1; i++) {
    const a = tops[i];
    const b = tops[i + 1];
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    mid.y -= 0.09;
    const curve = new THREE.CatmullRomCurve3([a, mid, b]);
    addMesh(g, new THREE.TubeGeometry(curve, 16, 0.014, 4, false), beltMat, [0, 0, 0], [0, 0, 0], 'none');
  }
  return g;
}

/** 斜面阅读式说明牌 */
export function createInfoStand(
  parent: THREE.Object3D,
  opts: {
    x: number;
    z: number;
    ry?: number;
    width?: number;
    title: string;
    body: string;
    accent?: string;
  },
): THREE.Group {
  const w = opts.width ?? 0.95;
  const accent = opts.accent ?? '#c9a24a';
  const g = addGroup(parent, [opts.x, 0, opts.z], [0, opts.ry ?? 0, 0]);
  const tex = makeLabelTexture({
    title: opts.title,
    subtitle: opts.body,
    accent,
    width: 1024,
    height: 768,
    titleSize: 92,
    subtitleSize: 44,
    footer: '探索提示',
    footerSize: 36,
    background: '#111822',
    textColor: '#f5f1e6',
    subColor: 'rgba(208, 222, 238, 0.78)',
  });
  const panel = new THREE.Group();
  panel.position.set(0, 1.02, 0);
  panel.rotation.x = -0.62;
  g.add(panel);
  const backing = box(panel, w, 0.7, 0.03, MAT.charcoal, [0, 0, -0.008]);
  backing.castShadow = true;
  textPlane(panel, tex, w - 0.06, (w - 0.06) * 0.75, [0, 0, 0.012]);
  box(g, 0.06, 0.8, 0.06, MAT.steelDark, [0, 0.42, 0.08]);
  box(g, 0.4, 0.02, 0.25, MAT.blackMetal, [0, 0.01, 0.06]);
  blobShadow(g, 1.4, 0.8, 0, 0, 0.45);
  return g;
}

/** 悬挂式区域导览牌 */
export function createHangingSign(
  parent: THREE.Object3D,
  opts: { x: number; y: number; z: number; ry?: number; width?: number; texture: THREE.Texture },
): THREE.Group {
  const w = opts.width ?? 3;
  const h = w * 0.28;
  const g = addGroup(parent, [opts.x, opts.y, opts.z], [0, opts.ry ?? 0, 0]);
  box(g, w, h, 0.06, MAT.blackMetal, [0, 0, 0]);
  textPlane(g, opts.texture, w, h, [0, 0, 0.033]);
  textPlane(g, opts.texture, w, h, [0, 0, -0.033], [0, Math.PI, 0]);
  for (const sx of [-1, 1]) {
    cyl(g, 0.012, 0.012, 1.0, MAT.steel, [(sx * w) / 3, h / 2 + 0.5, 0], 6);
  }
  return g;
}

/** 天花板线性灯槽（视觉灯具） */
export function createLinearLight(
  parent: THREE.Object3D,
  opts: { x: number; y: number; z: number; length: number; ry?: number; color?: number; intensity?: number },
): THREE.Group {
  const color = opts.color ?? 0xfff4e2;
  const g = addGroup(parent, [opts.x, opts.y, opts.z], [0, opts.ry ?? 0, 0]);
  box(g, opts.length + 0.1, 0.06, 0.16, MAT.blackMetal, [0, 0, 0], [0, 0, 0], 'none');
  const bar = new THREE.Mesh(
    new THREE.BoxGeometry(opts.length, 0.025, 0.09),
    new THREE.MeshBasicMaterial({ color }),
  );
  bar.position.y = -0.045;
  g.add(bar);
  return g;
}

/** 轨道射灯外观（真实灯光由环境配置） */
export function createTrackLight(
  parent: THREE.Object3D,
  opts: { x: number; y: number; z: number; ry?: number; color?: number },
): THREE.Group {
  const g = addGroup(parent, [opts.x, opts.y, opts.z], [0, opts.ry ?? 0, 0]);
  box(g, 1.2, 0.05, 0.1, MAT.blackMetal, [0, 0.1, 0], [0, 0, 0], 'none');
  cyl(g, 0.05, 0.05, 0.16, MAT.blackMetal, [0, -0.02, 0], 12);
  const head = addGroup(g, [0, -0.16, 0], [0.4, 0, 0]);
  cyl(head, 0.085, 0.11, 0.2, MAT.charcoal, [0, 0, 0], 18);
  const lens = new THREE.Mesh(
    new THREE.CircleGeometry(0.075, 18),
    new THREE.MeshBasicMaterial({ color: opts.color ?? 0xffe6b8 }),
  );
  lens.rotation.x = -Math.PI / 2;
  lens.position.y = -0.101;
  head.add(lens);
  return g;
}

/** 半透明光锥（氛围光） */
export function createLightCone(
  parent: THREE.Object3D,
  opts: {
    x: number;
    yTop: number;
    z: number;
    radiusTop: number;
    radiusBottom: number;
    height: number;
    color?: number;
    opacity?: number;
  },
): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(opts.radiusTop, opts.radiusBottom, opts.height, 24, 1, true);
  const mat = new THREE.MeshBasicMaterial({
    color: opts.color ?? 0xffe6b8,
    transparent: true,
    opacity: opts.opacity ?? 0.08,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
    alphaMap: makeConeGradientTexture(),
  });
  const cone = new THREE.Mesh(geo, mat);
  cone.position.set(opts.x, opts.yTop - opts.height / 2, opts.z);
  cone.renderOrder = 3;
  parent.add(cone);
  return cone;
}

/** 展签（墙面或台面小牌） */
export function createLabelPlate(
  parent: THREE.Object3D,
  opts: {
    x: number;
    y: number;
    z: number;
    ry?: number;
    width: number;
    title: string;
    subtitle?: string;
    accent?: string;
    dark?: boolean;
    heightRatio?: number;
  },
): THREE.Mesh {
  const tex = makeLabelTexture({
    title: opts.title,
    subtitle: opts.subtitle,
    accent: opts.accent,
    width: 1024,
    height: 512,
    titleSize: 108,
    subtitleSize: 52,
    footer: opts.dark ? undefined : '计算机文明探索馆',
    footerSize: 34,
    background: opts.dark ? '#141a1f' : undefined,
    textColor: opts.dark ? '#f4f1e9' : undefined,
    subColor: opts.dark ? 'rgba(255,255,255,0.65)' : undefined,
  });
  const h = opts.width * (opts.heightRatio ?? 0.5);
  return textPlane(parent, tex, opts.width, h, [opts.x, opts.y, opts.z], [0, opts.ry ?? 0, 0]);
}

/** 黄色警示/展区编号地面导引条 */
export function createFloorGuide(
  parent: THREE.Object3D,
  opts: { x: number; z: number; length: number; ry?: number; color: number; opacity?: number },
): THREE.Mesh {
  const mat = new THREE.MeshStandardMaterial({
    color: opts.color,
    emissive: opts.color,
    emissiveIntensity: 0.55,
    transparent: true,
    opacity: opts.opacity ?? 0.85,
    roughness: 0.6,
  });
  const g = new THREE.Group();
  g.position.set(opts.x, 0.013, opts.z);
  g.rotation.y = opts.ry ?? 0;
  parent.add(g);
  return box(g, opts.length, 0.006, 0.05, mat, [0, 0, 0], [0, 0, 0], 'none');
}

/** 金属网格天花/地面细节 */
export function createGridPanel(
  parent: THREE.Object3D,
  w: number,
  d: number,
  mat: THREE.Material,
  pos: Vec3Like,
  rot: Vec3Like = [-Math.PI / 2, 0, 0],
): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(w, d, 1, 1);
  return addMesh(parent, geo, mat, pos, rot, 'receive');
}

/** 简单的模块显示屏：黑色屏幕 + 发光内容纹理 */
export function createScreen(
  parent: THREE.Object3D,
  opts: {
    x: number;
    y: number;
    z: number;
    width: number;
    height: number;
    ry?: number;
    rx?: number;
    texture?: THREE.Texture;
    frame?: THREE.Material;
  },
): { group: THREE.Group; screen: THREE.Mesh; glow: THREE.Mesh } {
  const g = addGroup(parent, [opts.x, opts.y, opts.z], [opts.rx ?? 0, opts.ry ?? 0, 0]);
  box(g, opts.width + 0.1, opts.height + 0.1, 0.05, opts.frame ?? MAT.screenFrame, [0, 0, -0.02]);
  const mat = new THREE.MeshBasicMaterial({ color: opts.texture ? 0xffffff : 0x061014, map: opts.texture ?? null });
  const screen = addMesh(g, new THREE.PlaneGeometry(opts.width, opts.height), mat, [0, 0, 0.012], [0, 0, 0], 'none');
  const glow = addMesh(
    g,
    new THREE.PlaneGeometry(opts.width + 0.35, opts.height + 0.35),
    cloneMat(MAT.glowCool, { opacity: 0.16 }),
    [0, 0, -0.04],
    [0, 0, 0],
    'none',
  );
  glow.renderOrder = 4;
  return { group: g, screen, glow };
}

/* ------------------------------------------------------------------ */
/* 文字贴图工具（面板内容、屏幕）                                       */
/* ------------------------------------------------------------------ */

export function makeTextTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.CanvasTexture {
  const { ctx, texture } = createCanvas(width, height);
  draw(ctx, width, height);
  texture.needsUpdate = true;
  return texture;
}

export function drawPill(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  textColor = '#0e1317',
  fontPx = 26,
): number {
  ctx.font = `600 ${fontPx}px ${FONT_CN}`;
  const w = ctx.measureText(text).width + fontPx * 1.2;
  const h = fontPx * 1.9;
  ctx.fillStyle = color;
  roundRect(ctx, x, y - h * 0.72, w, h, h / 2);
  ctx.fill();
  ctx.fillStyle = textColor;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + fontPx * 0.6, y);
  return w;
}

export function drawBigNumber(
  ctx: CanvasRenderingContext2D,
  num: string,
  x: number,
  y: number,
  size: number,
  color: string,
): void {
  ctx.font = `700 ${size}px ${FONT_DISPLAY}`;
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(num, x, y);
}

export { FONT_CN, FONT_DISPLAY, FONT_MONO };

/* ------------------------------------------------------------------ */
/* 资源释放                                                             */
/* ------------------------------------------------------------------ */

const ownTextures = new Set<THREE.Texture>();

export function markOwnTexture<T extends THREE.Texture>(tex: T): T {
  ownTextures.add(tex);
  return tex;
}

/** 释放非共享的几何体/材质/贴图（场景重建时使用） */
export function disposeObject(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const mat of materials) {
      if (!mat) continue;
      if (SHARED_MATERIALS.has(mat)) continue;
      for (const value of Object.values(mat)) {
        if (value instanceof THREE.Texture && ownTextures.has(value)) {
          value.dispose();
          ownTextures.delete(value);
        }
      }
      mat.dispose();
    }
  });
  root.clear();
}

export function disposeOwnedTextures(): void {
  for (const tex of ownTextures) tex.dispose();
  ownTextures.clear();
}
