import * as THREE from 'three';
import type { MuseumApp } from '../app';
import {
  ERA_TIMELINE,
  MUSEUM,
  ZONES,
  zoneLocalToWorld,
  type ZoneInfo,
} from './layout';
import {
  FONT_CN,
  FONT_DISPLAY,
  FONT_MONO,
  createCanvas,
  makeFloorTexture,
  makeGlowSpriteTexture,
  makePortalSignTexture,
  makePosterTexture,
  makeBlobShadowTexture,
} from './textures';
import {
  MAT,
  addGroup,
  addMesh,
  blobShadow,
  box,
  createBench,
  createHangingSign,
  createLabelPlate,
  createLightCone,
  createLinearLight,
  createTrackLight,
  cyl,
  plane,
  sphere,
  textPlane,
} from './kit';
import {
  makeFloorZoneLabel,
  makeHallFeatureTexture,
  makeHallSignTexture,
  makeMuseumTitleSign,
  makeRotundaFloorTexture,
  makeSidePosterTexture,
  makeTimelinePlaque,
} from './museumTextures';

/* ------------------------------------------------------------------ */
/* 工具：扇形几何体                                                     */
/* ------------------------------------------------------------------ */

/** 以 +Z 为中心、张角 2*halfAngle 的扇形平面（局部 XZ 平面） */
function createSectorGeometry(rIn: number, rOut: number, halfAngle: number, segments = 40): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const a = -halfAngle + t * halfAngle * 2;
    const sx = Math.sin(a);
    const cz = Math.cos(a);
    positions.push(sx * rIn, 0, cz * rIn);
    normals.push(0, 1, 0);
    uvs.push(t, 0);
    positions.push(sx * rOut, 0, cz * rOut);
    normals.push(0, 1, 0);
    uvs.push(t, 1);
  }
  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    const b = i * 2 + 1;
    const c = i * 2 + 2;
    const d = i * 2 + 3;
    indices.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function cylinderArc(
  radius: number,
  height: number,
  thetaStart: number,
  thetaLength: number,
  mat: THREE.Material,
  y: number,
  side: THREE.Side,
): THREE.Mesh {
  const seg = Math.max(8, Math.ceil(thetaLength * 30));
  const geo = new THREE.CylinderGeometry(radius, radius, height, seg, 1, true, thetaStart, thetaLength);
  const material = mat.clone();
  material.side = side;
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = y + height / 2;
  mesh.receiveShadow = true;
  return mesh;
}

const PORTAL_HALF = Math.atan2(MUSEUM.portalWidth / 2 + 0.22, MUSEUM.rotundaRadius);
const NICHE_SPAN = Math.PI / 3 - 2 * PORTAL_HALF;

const DARK_HALLS = new Set(['electronic', 'internet', 'ai']);

/* ------------------------------------------------------------------ */
/* 场馆环境                                                             */
/* ------------------------------------------------------------------ */

export class MuseumEnvironment {
  readonly root = new THREE.Group();
  private app: MuseumApp;
  private dust: THREE.Points | null = null;
  private dustBase: Float32Array | null = null;
  private suspendedRings: THREE.Group | null = null;
  private suspendedOrbs: THREE.Object3D[] = [];
  private floorGuides: THREE.Mesh[] = [];
  private hallSpots: THREE.SpotLight[] = [];

  constructor(app: MuseumApp) {
    this.app = app;
    this.root.name = 'museum-environment';
  }

  build(progress: (label: string, ratio: number) => void = () => {}): void {
    this.app.scene.add(this.root);
    progress('铺设中央大厅地面', 0.04);
    this.buildRotundaFloor();
    progress('砌筑大厅环形墙与门洞', 0.1);
    this.buildRotundaWalls();
    progress('安装大厅穹顶与天窗', 0.18);
    this.buildRotundaCeiling();
    progress('点亮中央时间轴', 0.24);
    this.buildTimelineRing();
    progress('布置大厅展陈与家具', 0.3);
    this.buildRotundaFurniture();
    progress('建造六大历史展厅', 0.38);
    for (let i = 0; i < ZONES.length; i++) {
      this.buildHall(ZONES[i]);
      progress(`建造展厅：${ZONES[i].name}`, 0.38 + ((i + 1) / ZONES.length) * 0.42);
    }
    progress('布置场馆灯光', 0.86);
    this.buildLighting();
    progress('落下最后一束光', 0.96);
    this.buildAtmosphere();
  }

  /* --------------------------- 大厅地面 --------------------------- */

  private buildRotundaFloor(): void {
    const floorTex = makeFloorTexture(0xbdb9af, '#c9a24a');
    floorTex.wrapS = THREE.RepeatWrapping;
    floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(12, 12);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.44,
      metalness: 0.06,
      envMapIntensity: 0.55,
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(MUSEUM.rotundaRadius + 0.4, 96), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.root.add(floor);

    // 中央徽记
    const medallion = new THREE.Mesh(
      new THREE.CircleGeometry(5.4, 72),
      new THREE.MeshStandardMaterial({
        map: makeRotundaFloorTexture(),
        roughness: 0.32,
        metalness: 0.18,
        envMapIntensity: 0.65,
      }),
    );
    medallion.rotation.x = -Math.PI / 2;
    medallion.position.y = 0.006;
    medallion.receiveShadow = true;
    this.root.add(medallion);

    // 铜质嵌条
    for (const [r, width] of [
      [8.6, 0.09],
      [13.6, 0.06],
      [16.9, 0.09],
    ] as const) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(r, r + width, 96),
        MAT.brass,
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.011;
      this.root.add(ring);
    }

    // 中央到六个门洞的铜线
    for (const zone of ZONES) {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.065, 12.2),
        MAT.brassDark,
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = -zone.angle;
      const mid = 11.4;
      mesh.position.set(Math.sin(zone.angle) * mid, 0.012, Math.cos(zone.angle) * mid);
      this.root.add(mesh);
    }

    // 每个门洞前的地面展区标题
    for (const zone of ZONES) {
      const tex = makeFloorZoneLabel(zone);
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const g = new THREE.Group();
      const dir = zoneLocalToWorld(zone, 0, 13.6);
      g.position.set(dir.x, 0.02, dir.z);
      g.rotation.y = zone.angle + Math.PI;
      this.root.add(g);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.32), mat);
      mesh.rotation.x = -Math.PI / 2;
      g.add(mesh);
    }

    // 门洞门槛灯带
    for (const zone of ZONES) {
      const color = new THREE.Color(zone.accent);
      const mat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 1.3,
        roughness: 0.4,
      });
      const g = new THREE.Group();
      const p = zoneLocalToWorld(zone, 0, 17.6);
      g.position.set(p.x, 0.018, p.z);
      g.rotation.y = zone.angle;
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.1), mat);
      strip.rotation.x = -Math.PI / 2;
      g.add(strip);
      this.root.add(g);
    }
  }

  /* --------------------------- 大厅墙体 --------------------------- */

  private buildRotundaWalls(): void {
    const R = MUSEUM.rotundaRadius;
    const R_OUT = R + MUSEUM.rotundaWall;
    const wallLower = 5.9;
    const wallTop = MUSEUM.rotundaHeight;

    const wallMat = new THREE.MeshStandardMaterial({ color: 0xe6e1d7, roughness: 0.9 });
    const wallMatOuter = new THREE.MeshStandardMaterial({ color: 0xd9d3c7, roughness: 0.92 });

    for (const zone of ZONES) {
      const start = zone.angle + PORTAL_HALF;
      // 大厅内侧下段
      const inner = cylinderArc(R, wallLower, start, NICHE_SPAN, wallMat, 0, THREE.BackSide);
      inner.castShadow = true;
      this.root.add(inner);
      // 展厅侧下段
      const outer = cylinderArc(R_OUT, wallLower, start, NICHE_SPAN, wallMatOuter, 0, THREE.FrontSide);
      this.root.add(outer);
    }
    // 上部整环
    const upperInner = cylinderArc(R, wallTop - wallLower, 0, Math.PI * 2, wallMat, wallLower, THREE.BackSide);
    upperInner.castShadow = true;
    this.root.add(upperInner);
    const upperOuter = cylinderArc(
      R_OUT,
      MUSEUM.hallHeight - wallLower,
      0,
      Math.PI * 2,
      wallMatOuter,
      wallLower,
      THREE.FrontSide,
    );
    this.root.add(upperOuter);

    // 踢脚线
    const base1 = cylinderArc(R - 0.02, 0.24, 0, Math.PI * 2, MAT.charcoal, 0, THREE.BackSide);
    this.root.add(base1);
    // 顶部檐口与灯槽
    const cove = cylinderArc(R - 0.05, 0.1, 0, Math.PI * 2, MAT.charcoal, 8.0, THREE.BackSide);
    this.root.add(cove);
    const ledStripMat = new THREE.MeshBasicMaterial({ color: 0xffe7bd });
    const ledA = cylinderArc(R - 0.06, 0.045, 0, Math.PI * 2, ledStripMat, 8.14, THREE.BackSide);
    this.root.add(ledA);
    const ledB = cylinderArc(R - 0.06, 0.045, 0, Math.PI * 2, new THREE.MeshBasicMaterial({ color: 0xcfe6ff }), 12.55, THREE.BackSide);
    this.root.add(ledB);

    // 竖向墙肋
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.PI / 12;
      const g = new THREE.Group();
      g.position.set(Math.sin(a) * (R - 0.1), 0, Math.cos(a) * (R - 0.1));
      g.rotation.y = a;
      this.root.add(g);
      const rib = box(g, 0.14, 4.1, 0.18, MAT.wallWarm, [0, 11.0, 0], [0, 0, 0], 'none');
      rib.receiveShadow = true;
      box(g, 0.05, 3.4, 0.03, new THREE.MeshBasicMaterial({ color: 0x9fb6c4 }), [0.09, 11.0, 0], [0, 0, 0], 'none');
    }

    // 六个门洞：门框、门楣、侧壁、地面过渡
    for (const zone of ZONES) {
      this.buildPortal(zone, R, R_OUT, wallLower);
    }

    // 六个墙面主题海报（放在门洞之间的墙面中央）
    for (const zone of ZONES) {
      const nicheAngle = zone.angle + Math.PI / 6;
      const g = new THREE.Group();
      g.position.set(Math.sin(nicheAngle) * (R - 0.12), 0, Math.cos(nicheAngle) * (R - 0.12));
      g.rotation.y = nicheAngle + Math.PI;
      this.root.add(g);
      box(g, 3.3, 4.0, 0.1, MAT.charcoal, [0, 3.35, -0.05], [0, 0, 0], 'none');
      const tex = makeSidePosterTexture(zone);
      const poster = new THREE.Mesh(
        new THREE.PlaneGeometry(3.15, 3.85),
        new THREE.MeshStandardMaterial({
          map: tex,
          emissiveMap: tex,
          emissive: 0xffffff,
          emissiveIntensity: 0.42,
          roughness: 0.75,
        }),
      );
      poster.position.set(0, 3.35, 0.01);
      g.add(poster);
      // 海报上下洗墙灯
      box(g, 2.9, 0.035, 0.06, new THREE.MeshBasicMaterial({ color: 0xffe3b8 }), [0, 5.45, 0.08], [0, 0, 0], 'none');
      // 标题小牌
      const label = createLabelPlate(g, {
        x: 0,
        y: 1.18,
        z: 0.08,
        width: 2.4,
        title: zone.name,
        subtitle: zone.years,
        accent: zone.accentCss,
        dark: true,
        heightRatio: 0.34,
      });
      label.position.z = 0.1;
    }

    // 中央大厅上方馆名招牌（位于挑战区上方，玩家出生时正对方向）
    const titleAngle = Math.PI / 2;
    const titleGroup = new THREE.Group();
    titleGroup.position.set(Math.sin(titleAngle) * (R - 0.35), 11.1, Math.cos(titleAngle) * (R - 0.35));
    titleGroup.rotation.y = titleAngle + Math.PI;
    this.root.add(titleGroup);
    box(titleGroup, 9.4, 2.35, 0.12, MAT.blackMetal, [0, 0, -0.07], [0, 0, 0], 'none');
    const titleTex = makeMuseumTitleSign();
    const titlePlane = new THREE.Mesh(
      new THREE.PlaneGeometry(9.2, 2.2),
      new THREE.MeshBasicMaterial({ map: titleTex }),
    );
    titlePlane.position.z = 0.005;
    titleGroup.add(titlePlane);
    for (const sx of [-1, 1]) {
      box(titleGroup, 0.06, 4.2, 0.06, MAT.steelDark, [sx * 4.55, -1.15, -0.1], [0, 0, 0], 'none');
    }

    // 顶部上方装置：吊环
    this.buildSuspendedRings();
  }

  private buildPortal(zone: ZoneInfo, R: number, R_OUT: number, height: number): void {
    const portal = new THREE.Group();
    const p = zoneLocalToWorld(zone, 0, (R + R_OUT) / 2);
    portal.position.set(p.x, 0, p.z);
    portal.rotation.y = zone.angle;
    this.root.add(portal);

    const w = MUSEUM.portalWidth;
    const depth = R_OUT - R + 0.15;
    const accentMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(zone.accent),
      emissive: new THREE.Color(zone.accent),
      emissiveIntensity: 1.6,
      roughness: 0.4,
    });

    // 门洞侧壁与门楣
    const jamb = 0.36;
    for (const sx of [-1, 1]) {
      box(portal, jamb, height, depth, MAT.wallWarm, [sx * (w / 2 + jamb / 2), height / 2, 0], [0, 0, 0], 'none');
      // 金属包边
      box(portal, 0.1, height, 0.12, MAT.trim, [sx * (w / 2 - 0.02), height / 2, depth / 2 - 0.02], [0, 0, 0], 'none');
      box(portal, 0.1, height, 0.12, MAT.trim, [sx * (w / 2 - 0.02), height / 2, -depth / 2 + 0.02], [0, 0, 0], 'none');
      // 大厅一侧的深色门套
      box(portal, 0.32, height + 0.25, 0.16, MAT.trim, [sx * (w / 2 + 0.22), (height + 0.25) / 2, -depth / 2 - 0.04], [0, 0, 0], 'none');
      box(portal, 0.05, height - 0.6, 0.05, accentMat, [sx * (w / 2 + 0.08), height / 2, -depth / 2 - 0.13], [0, 0, 0], 'none');
      // 竖向灯带
      box(portal, 0.035, height - 0.5, 0.035, accentMat, [sx * (w / 2 - 0.06), height / 2, depth / 2 + 0.01], [0, 0, 0], 'none');
    }
    // 门楣
    box(portal, w + jamb * 2, 0.34, depth, MAT.wallWarm, [0, height + 0.17, 0], [0, 0, 0], 'none');
    box(portal, w, 0.12, 0.16, MAT.trim, [0, height - 0.02, depth / 2 - 0.02], [0, 0, 0], 'none');
    box(portal, w, 0.12, 0.16, MAT.trim, [0, height - 0.02, -depth / 2 + 0.02], [0, 0, 0], 'none');
    // 门楣底部灯槽
    box(portal, w - 0.2, 0.02, 0.04, accentMat, [0, height - 0.1, 0], [0, 0, 0], 'none');

    // 地面与顶面过渡
    box(portal, w, 0.03, depth, MAT.charcoal, [0, 0.015, 0], [0, 0, 0], 'none');
    box(portal, w, 0.16, depth, MAT.wallInset, [0, height + 0.34, 0], [0, 0, 0], 'none');
    // 门槛灯带
    const threshold = box(portal, w - 0.12, 0.012, 0.12, accentMat, [0, 0.035, depth / 2 - 0.25], [0, 0, 0], 'none');
    threshold.renderOrder = 1;

    // 门楣上方的展区指示牌
    const signTex = makePortalSignTexture(zone);
    const signGroup = new THREE.Group();
    signGroup.position.set(0, height + 1.02, -depth / 2 - 0.05);
    signGroup.rotation.y = Math.PI;
    portal.add(signGroup);
    box(signGroup, 5.9, 1.5, 0.1, MAT.blackMetal, [0, 0, -0.06], [0, 0, 0], 'none');
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.75, 1.42), new THREE.MeshBasicMaterial({ map: signTex }));
    sign.position.z = 0.002;
    signGroup.add(sign);

    // 门洞内壁的洗墙灯（不使用真实灯光，避免灯数过多）

    // 门框下方的地面高光
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(w - 0.4, 0.5),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(zone.accent),
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(0, 0.04, depth / 2 - 0.3);
    portal.add(glow);
  }

  private buildSuspendedRings(): void {
    const group = new THREE.Group();
    group.position.set(0, 10.35, 0);
    this.root.add(group);
    this.suspendedRings = group;

    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x9a7a3a,
      metalness: 0.9,
      roughness: 0.28,
      emissive: 0xc9a24a,
      emissiveIntensity: 0.15,
    });
    const specs = [
      { r: 3.4, y: 0.35, tilt: 0.18 },
      { r: 2.7, y: -0.15, tilt: -0.35 },
      { r: 2.05, y: -0.55, tilt: 0.5 },
    ];
    specs.forEach((spec, i) => {
      const torus = new THREE.Mesh(new THREE.TorusGeometry(spec.r, 0.035, 10, 96), ringMat);
      torus.rotation.x = Math.PI / 2 + spec.tilt;
      torus.position.y = spec.y;
      torus.userData.spin = (i % 2 === 0 ? 1 : -1) * (0.08 + i * 0.03);
      group.add(torus);
      this.suspendedOrbs.push(torus);
    });
    // 中心玻璃球与发光核心
    const glass = sphere(group, 0.5, MAT.glassTube, [0, -0.1, 0], 26, 18);
    glass.renderOrder = 3;
    const core = sphere(group, 0.19, MAT.glowWarm, [0, -0.1, 0], 18, 12);
    core.renderOrder = 4;
    // 吊索
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        cyl(group, 0.012, 0.012, 2.6, MAT.steel, [sx * 2.3, 2.2, sz * 2.3], 6);
      }
    }
    // 光晕
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: makeGlowSpriteTexture('#ffe9c4'),
        color: 0xffe6b8,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    glow.scale.set(4.6, 4.6, 1);
    glow.position.y = -0.1;
    group.add(glow);
  }

  /* --------------------------- 大厅穹顶 --------------------------- */

  private buildRotundaCeiling(): void {
    const H = MUSEUM.rotundaHeight;
    const inner = 4.7;
    const outer = MUSEUM.rotundaRadius;
    const ringGeo = new THREE.RingGeometry(inner, outer, 96, 1);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x151a1e,
      roughness: 0.95,
      side: THREE.DoubleSide,
    });
    const ceiling = new THREE.Mesh(ringGeo, ringMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = H;
    ceiling.castShadow = true;
    ceiling.receiveShadow = true;
    this.root.add(ceiling);

    // 天花环形装饰梁
    for (const r of [7.2, 11.2, 15.4]) {
      const beam = new THREE.Mesh(
        new THREE.TorusGeometry(r, 0.07, 6, 96),
        MAT.trim,
      );
      beam.rotation.x = Math.PI / 2;
      beam.position.y = H - 0.06;
      this.root.add(beam);
    }
    // 天花放射梁
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const g = new THREE.Group();
      g.position.y = H - 0.045;
      g.rotation.y = a;
      this.root.add(g);
      const len = outer - inner - 0.2;
      const beam = box(g, 0.14, 0.1, len, MAT.trim, [0, 0, inner + len / 2], [0, 0, 0], 'none');
      beam.receiveShadow = true;
    }

    // 天窗
    const rim = new THREE.Mesh(new THREE.TorusGeometry(inner, 0.16, 10, 72), MAT.steelDark);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = H - 0.02;
    this.root.add(rim);
    const glass = new THREE.Mesh(
      new THREE.CircleGeometry(inner, 56),
      new THREE.MeshBasicMaterial({
        color: 0xdcecff,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    glass.rotation.x = Math.PI / 2;
    glass.position.y = H + 0.12;
    glass.renderOrder = 2;
    this.root.add(glass);
    // 天窗亮面（略高，形成"天空"）
    const sky = new THREE.Mesh(
      new THREE.CircleGeometry(inner - 0.1, 48),
      new THREE.MeshBasicMaterial({ color: 0xa9c2d8 }),
    );
    sky.rotation.x = Math.PI / 2;
    sky.position.y = H + 1.6;
    this.root.add(sky);

    // 天光光柱
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(inner * 0.82, inner * 1.35, H - 0.4, 48, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xfff3d8,
        transparent: true,
        opacity: 0.018,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    shaft.position.y = (H - 0.4) / 2;
    shaft.renderOrder = 2;
    this.root.add(shaft);

    // 漂浮微尘
    const count = 260;
    const positions = new Float32Array(count * 3);
    const base = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * (inner - 0.4);
      const y = Math.random() * (H - 1.5) + 0.8;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = Math.sin(a) * r;
      base[i * 3] = positions[i * 3];
      base[i * 3 + 1] = positions[i * 3 + 1];
      base[i * 3 + 2] = positions[i * 3 + 2];
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffedc9,
      size: 0.035,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      map: makeGlowSpriteTexture('#fff2d8'),
    });
    this.dust = new THREE.Points(geo, mat);
    this.dust.frustumCulled = false;
    this.dustBase = base;
    this.root.add(this.dust);
  }

  /* --------------------------- 中央时间轴 --------------------------- */

  private buildTimelineRing(): void {
    // 环形轨道
    const trackMat = new THREE.MeshStandardMaterial({
      color: 0x8d7038,
      metalness: 0.85,
      roughness: 0.3,
      emissive: 0xc9a24a,
      emissiveIntensity: 0.3,
    });
    for (const y of [7.34, 8.52]) {
      const geo = new THREE.CylinderGeometry(17.92, 17.92, 0.05, 96, 1, true);
      const mesh = new THREE.Mesh(geo, trackMat);
      mesh.material.side = THREE.BackSide;
      mesh.position.y = y;
      this.root.add(mesh);
    }

    const n = ERA_TIMELINE.length;
    const radius = 17.8;
    for (let i = 0; i < n; i++) {
      const era = ERA_TIMELINE[i];
      const zone = ZONES.find((z) => z.id === era.zoneId) ?? ZONES[0];
      const angle = (i / n) * Math.PI * 2 + Math.PI / 14;
      const group = new THREE.Group();
      group.position.set(Math.sin(angle) * radius, 7.92, Math.cos(angle) * radius);
      group.rotation.y = angle + Math.PI;
      this.root.add(group);

      box(group, 1.38, 0.6, 0.05, MAT.blackMetal, [0, 0, -0.04], [0, 0, 0], 'none');
      const tex = makeTimelinePlaque(era.year, era.label, zone.accentCss);
      const plaque = new THREE.Mesh(
        new THREE.PlaneGeometry(1.3, 0.52),
        new THREE.MeshBasicMaterial({ map: tex }),
      );
      plaque.position.z = 0.015;
      group.add(plaque);
      // 年月牌上下的小刻度
      box(group, 0.025, 0.12, 0.025, trackMat, [0, 0.4, 0], [0, 0, 0], 'none');
      box(group, 0.025, 0.12, 0.025, trackMat, [0, -0.4, 0], [0, 0, 0], 'none');
    }

    // 中央雕塑上方的铜质年环（斜置）
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.6 + i * 0.55, 0.018, 6, 64),
        MAT.brass,
      );
      ring.rotation.x = Math.PI / 2 + (i - 1) * 0.16;
      ring.position.y = 6.4 + i * 0.22;
      ring.userData.spin = (i % 2 === 0 ? 1 : -1) * 0.12;
      this.suspendedOrbs.push(ring);
      this.root.add(ring);
    }
  }

  /* --------------------------- 大厅家具 --------------------------- */

  private buildRotundaFurniture(): void {
    const benchAngles = [30, 150, 210].map((deg) => (deg * Math.PI) / 180);
    for (const angle of benchAngles) {
      const r = 15.1;
      const x = Math.sin(angle) * r;
      const z = Math.cos(angle) * r;
      createBench(this.root, { x, z, ry: angle + Math.PI / 2, length: 2.6 });
      this.app.collision.addBox(x, z, 1.4, 0.4, angle + Math.PI / 2);
    }

    // 绿植
    const plantAngles = [15, 195, 345].map((deg) => (deg * Math.PI) / 180);
    for (const angle of plantAngles) {
      const r = 16.0;
      const x = Math.sin(angle) * r;
      const z = Math.cos(angle) * r;
      this.buildPlanter(x, z);
    }

    // 雕塑周围的黄铜地标圈
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(4.35, 4.42, 96),
      new THREE.MeshStandardMaterial({
        color: 0x8d7038,
        metalness: 0.9,
        roughness: 0.32,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.014;
    this.root.add(ring);

    // 入场提示脚标
    const spawnAngle = Math.PI * 1.5;
    const spawn = zoneLocalToWorld(
      { ...ZONES[0], angle: spawnAngle, id: 'origins' } as ZoneInfo,
      0,
      12.6,
    );
    const noteTex = createCanvas(1024, 512);
    noteTex.ctx.clearRect(0, 0, 1024, 512);
    noteTex.ctx.textAlign = 'center';
    noteTex.ctx.fillStyle = 'rgba(255, 238, 205, 0.72)';
    noteTex.ctx.font = `600 92px ${FONT_CN}`;
    noteTex.ctx.fillText('从这里开始', 512, 240);
    noteTex.ctx.font = `500 40px ${FONT_MONO}`;
    noteTex.ctx.fillStyle = 'rgba(255, 238, 205, 0.45)';
    noteTex.ctx.fillText('WALK FORWARD · WASD · E TO INTERACT', 512, 330);
    noteTex.texture.needsUpdate = true;
    const g = new THREE.Group();
    g.position.set(spawn.x + 3.2, 0.02, spawn.z);
    g.rotation.y = -Math.PI / 2;
    const planeMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 1.7),
      new THREE.MeshBasicMaterial({ map: noteTex.texture, transparent: true, opacity: 0.92, depthWrite: false }),
    );
    planeMesh.rotation.x = -Math.PI / 2;
    g.add(planeMesh);
    this.root.add(g);

    // 指路地灯
    for (const zone of ZONES) {
      const p = zoneLocalToWorld(zone, 0, 14.9);
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(zone.accent),
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
      });
      const light = new THREE.Mesh(new THREE.CircleGeometry(0.14, 16), mat);
      light.rotation.x = -Math.PI / 2;
      light.position.set(p.x, 0.016, p.z);
      this.floorGuides.push(light);
      this.root.add(light);
    }
  }

  private buildPlanter(x: number, z: number): void {
    const g = addGroup(this.root, [x, 0, z]);
    cyl(g, 0.42, 0.34, 0.62, MAT.charcoal, [0, 0.31, 0], 18);
    cyl(g, 0.3, 0.3, 0.04, MAT.soil, [0, 0.6, 0], 16);
    const green = new THREE.MeshStandardMaterial({ color: 0x3d5c3f, roughness: 0.9 });
    const green2 = new THREE.MeshStandardMaterial({ color: 0x527a52, roughness: 0.9 });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34 + Math.random() * 0.16, 0), i % 2 ? green : green2);
      leaf.position.set(Math.cos(a) * 0.2, 0.95 + Math.random() * 0.35, Math.sin(a) * 0.2);
      leaf.rotation.set(Math.random(), Math.random(), Math.random());
      leaf.castShadow = true;
      g.add(leaf);
    }
    this.app.collision.addCircle(x, z, 0.5);
  }

  /* --------------------------- 展厅 --------------------------- */

  private buildHall(zone: ZoneInfo): void {
    const HALF = Math.PI / 6;
    const rIn = MUSEUM.rotundaRadius + 0.9;
    const rOut = MUSEUM.hallOuterRadius;
    const H = MUSEUM.hallHeight;
    const zoneGroup = new THREE.Group();
    zoneGroup.name = `hall:${zone.id}`;
    zoneGroup.rotation.y = zone.angle;
    this.root.add(zoneGroup);

    const dark = DARK_HALLS.has(zone.id);

    // 地面
    const floorTex = makeFloorTexture(zone.floor, zone.accentCss);
    floorTex.wrapS = THREE.RepeatWrapping;
    floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(7, 3);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: dark ? 0.38 : 0.5,
      metalness: dark ? 0.18 : 0.05,
      envMapIntensity: dark ? 0.7 : 0.4,
      side: THREE.DoubleSide,
    });
    const floorGeo = createSectorGeometry(rIn, rOut + 0.2, HALF, 48);
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.receiveShadow = true;
    zoneGroup.add(floor);

    // 地面主题嵌条
    const accentMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(zone.accent),
      emissive: new THREE.Color(zone.accent),
      emissiveIntensity: dark ? 0.8 : 0.25,
      roughness: 0.4,
    });
    for (const [ri, ro] of [
      [21.6, 21.72],
      [26.2, 26.28],
    ] as const) {
      const ringGeo2 = createRingSectorGeometry(ri, ro, HALF - 0.035, 48);
      const ring = new THREE.Mesh(ringGeo2, accentMat);
      ring.position.y = 0.012;
      zoneGroup.add(ring);
    }

    // 外侧弧形墙
    const wallMat = new THREE.MeshStandardMaterial({
      color: dark ? 0x252d35 : 0xe2ddd2,
      roughness: dark ? 0.78 : 0.9,
      metalness: dark ? 0.2 : 0,
      side: THREE.BackSide,
    });
    const outerWall = new THREE.Mesh(
      new THREE.CylinderGeometry(rOut, rOut, H, 48, 1, true, -HALF, HALF * 2),
      wallMat,
    );
    outerWall.position.y = H / 2;
    outerWall.receiveShadow = true;
    zoneGroup.add(outerWall);

    // 外侧墙踢脚与顶部檐口
    for (const [y, h] of [
      [0.16, 0.32],
      [H - 0.22, 0.3],
    ] as const) {
      const bandMat = dark ? MAT.blackMetal : MAT.trim;
      const geo = new THREE.CylinderGeometry(rOut - 0.03, rOut - 0.03, h, 48, 1, true, -HALF, HALF * 2);
      const mat = bandMat.clone();
      mat.side = THREE.BackSide;
      const band = new THREE.Mesh(geo, mat);
      band.position.y = y;
      zoneGroup.add(band);
    }

    // 主题色灯带
    const ledMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(zone.accent) });
    const led = new THREE.Mesh(
      new THREE.CylinderGeometry(rOut - 0.08, rOut - 0.08, 0.045, 48, 1, true, -HALF + 0.03, HALF * 2 - 0.06),
      ledMat,
    );
    led.material.side = THREE.BackSide;
    led.position.y = 6.35;
    zoneGroup.add(led);

    // 侧墙（径向墙）
    const sideWallMat = new THREE.MeshStandardMaterial({
      color: dark ? 0x2a333b : 0xdcd6ca,
      roughness: 0.88,
    });
    const sideLen = rOut - rIn;
    for (const sign of [-1, 1]) {
      const midR = (rIn + rOut) / 2;
      const g = new THREE.Group();
      g.position.set(sign * Math.sin(HALF) * midR, H / 2, Math.cos(HALF) * midR);
      g.rotation.y = sign === 1 ? HALF : -HALF;
      // 注意：局部 x 朝内/外侧，wall 厚度沿局部 x
      const wall = box(g, 0.36, H, sideLen, sideWallMat, [0, 0, 0], [0, 0, 0], 'none');
      wall.receiveShadow = true;
      zoneGroup.add(g);
      // 侧墙竖向灯带
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, H - 1.4, 0.04),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(zone.accent) }),
      );
      const stripeZ = midR * 0.72;
      const stripeX = Math.tan(HALF) * stripeZ - 0.22;
      stripe.position.set(sign * stripeX, H / 2 - 0.3, stripeZ);
      zoneGroup.add(stripe);
    }

    // 天花板
    const ceilMat = new THREE.MeshStandardMaterial({
      color: 0x222a31,
      roughness: 0.9,
      side: THREE.DoubleSide,
    });
    const ceiling = new THREE.Mesh(createSectorGeometry(rIn, rOut + 0.1, HALF, 40), ceilMat);
    ceiling.position.y = H;
    zoneGroup.add(ceiling);

    // 天花线性灯
    for (const lx of [-8.2, 0, 8.2]) {
      createLinearLight(zoneGroup, {
        x: lx,
        y: H - 0.06,
        z: 26.8,
        length: 10.5,
        ry: Math.PI / 2,
        color: zone.light,
      });
    }
    // 轨道射灯外观
    for (const sx of [-1, 1]) {
      createTrackLight(zoneGroup, {
        x: sx * 5.2,
        y: H - 0.25,
        z: 22.4,
        ry: sx > 0 ? -0.6 : 0.6,
        color: zone.light,
      });
      createTrackLight(zoneGroup, {
        x: sx * 8.6,
        y: H - 0.25,
        z: 30.2,
        ry: sx > 0 ? -0.6 : 0.6,
        color: zone.light,
      });
    }

    // 尽头主视觉墙
    this.buildHallFeatureWall(zoneGroup, zone);
    // 侧墙海报
    this.buildHallSidePosters(zoneGroup, zone);
    // 悬挂导览牌
    this.buildHallHangingSign(zoneGroup, zone);

    // 氛围光锥
    createLightCone(zoneGroup, {
      x: 0,
      yTop: H - 0.1,
      z: 27.2,
      radiusTop: 1.2,
      radiusBottom: 5.2,
      height: H - 0.4,
      color: zone.light,
      opacity: 0.055,
    });

    // 真实聚光灯
    const localCenter = zoneLocalToWorld(zone, 0, 26.2);
    const spot = new THREE.SpotLight(
      new THREE.Color(zone.light),
      320,
      30,
      1.05,
      0.92,
      1.45,
    );
    spot.position.set(localCenter.x, H - 0.45, localCenter.z);
    spot.target.position.set(localCenter.x, 0, localCenter.z);
    this.app.scene.add(spot);
    this.app.scene.add(spot.target);
    this.hallSpots.push(spot);
  }

  private countZoneExhibits(_zone: ZoneInfo): number {
    return 4;
  }

  private buildHallFeatureWall(parent: THREE.Group, zone: ZoneInfo): void {
    const r = MUSEUM.hallOuterRadius - 0.42;
    const tex = makeHallFeatureTexture(zone);
    const g = new THREE.Group();
    g.position.set(0, 4.05, r);
    g.rotation.y = Math.PI;
    parent.add(g);
    box(g, 9.4, 3.05, 0.1, MAT.blackMetal, [0, 0, -0.06], [0, 0, 0], 'none');
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(9.2, 2.85),
      new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: 0xffffff,
        emissiveIntensity: 0.5,
        roughness: 0.72,
      }),
    );
    panel.position.z = 0.01;
    g.add(panel);
    // 顶部洗墙灯
    box(g, 9.0, 0.04, 0.2, new THREE.MeshBasicMaterial({ color: 0xfff0d2 }), [0, 1.72, 0.22], [0, 0, 0], 'none');
  }

  private buildHallSidePosters(parent: THREE.Group, zone: ZoneInfo): void {
    const r = MUSEUM.hallOuterRadius - 0.5;
    const specs: { a: number; w: number; h: number; y: number }[] = [
      { a: -0.27, w: 2.0, h: 2.7, y: 4.6 },
      { a: 0.27, w: 2.0, h: 2.7, y: 4.6 },
    ];
    for (const spec of specs) {
      const g = new THREE.Group();
      g.position.set(Math.sin(spec.a) * r, spec.y, Math.cos(spec.a) * r);
      g.rotation.y = spec.a + Math.PI;
      parent.add(g);
      box(g, spec.w + 0.14, spec.h + 0.14, 0.08, MAT.charcoal, [0, 0, -0.05], [0, 0, 0], 'none');
      const tex = makePosterTexture({
        zone,
        kicker: 'ARCHIVE',
        title: zone.subtitle.slice(0, 6) + '\n' + zone.subtitle.slice(6, 12),
        subtitle: '',
        year: String(zone.index).padStart(2, '0'),
        motif: (['abacus', 'tube', 'chip', 'computer', 'network', 'neural'] as const)[zone.index - 1],
      });
      const poster = new THREE.Mesh(
        new THREE.PlaneGeometry(spec.w, spec.h),
        new THREE.MeshStandardMaterial({
          map: tex,
          emissiveMap: tex,
          emissive: 0xffffff,
          emissiveIntensity: 0.4,
          roughness: 0.8,
        }),
      );
      poster.position.z = 0.005;
      g.add(poster);
    }
  }

  private buildHallHangingSign(parent: THREE.Group, zone: ZoneInfo): void {
    const H = MUSEUM.hallHeight;
    const tex = makeHallSignTexture(zone, this.countZoneExhibits(zone));
    const g = new THREE.Group();
    g.position.set(0, 6.4, 23.2);
    parent.add(g);
    const w = 5.0;
    const h = w * 0.2625;
    box(g, w, h, 0.06, MAT.blackMetal, [0, 0, 0], [0, 0, 0], 'none');
    const mat = new THREE.MeshBasicMaterial({ map: tex });
    for (const sz of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.04, h - 0.04), mat);
      p.position.z = sz * 0.035;
      if (sz < 0) p.rotation.y = Math.PI;
      g.add(p);
    }
    for (const sx of [-1.6, 1.6]) {
      const rodLen = H - (g.position.y + h / 2) + 0.1;
      cyl(g, 0.015, 0.015, rodLen, MAT.steelDark, [sx, h / 2 + rodLen / 2, 0], 6);
    }
    // 悬挂牌的下沿灯
    box(g, w - 0.3, 0.02, 0.03, new THREE.MeshBasicMaterial({ color: 0xffe8c2 }), [0, -h / 2 - 0.02, 0], [0, 0, 0], 'none');
  }

  /* --------------------------- 灯光 --------------------------- */

  private buildLighting(): void {
    const hemi = new THREE.HemisphereLight(0xc6d8e8, 0x3a332b, 0.4);
    this.app.scene.add(hemi);

    // 天窗方向的"阳光"，仅在大厅内投影
    const dir = new THREE.DirectionalLight(0xfff0d2, 1.2);
    dir.position.set(11, 28, 7);
    dir.target.position.set(0, 0, 0);
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    dir.shadow.camera.near = 8;
    dir.shadow.camera.far = 52;
    dir.shadow.camera.left = -23;
    dir.shadow.camera.right = 23;
    dir.shadow.camera.top = 23;
    dir.shadow.camera.bottom = -23;
    dir.shadow.bias = -0.0006;
    dir.shadow.normalBias = 0.03;
    this.app.scene.add(dir);
    this.app.scene.add(dir.target);

    // 大厅基础光
    const center = new THREE.PointLight(0xffe0b0, 14, 24, 1.7);
    center.position.set(0, 8.6, 0);
    this.app.scene.add(center);

    // 门洞内侧补光
    // （每个门洞已经在 buildPortal 中加了小 PointLight）
  }

  private buildAtmosphere(): void {
    // 展厅地面上的小标识灯
    const glowTex = makeGlowSpriteTexture('#ffd9a0');
    for (const zone of ZONES) {
      const p = zoneLocalToWorld(zone, 0, 20.2);
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: new THREE.Color(zone.light),
          transparent: true,
          opacity: 0.22,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      sprite.scale.set(2.4, 2.4, 1);
      sprite.position.set(p.x, 0.25, p.z);
      this.root.add(sprite);
    }
    // 假阴影贴图预加载
    makeBlobShadowTexture();
  }

  /* --------------------------- 每帧 --------------------------- */

  update(dt: number, elapsed: number): void {
    if (this.dust && this.dustBase) {
      const pos = this.dust.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      const base = this.dustBase;
      for (let i = 0; i < arr.length / 3; i++) {
        const idx = i * 3;
        arr[idx] = base[idx] + Math.sin(elapsed * 0.23 + i * 0.71) * 0.28;
        arr[idx + 1] = base[idx + 1] + Math.sin(elapsed * 0.18 + i * 1.37) * 0.5;
        arr[idx + 2] = base[idx + 2] + Math.cos(elapsed * 0.19 + i * 0.53) * 0.28;
      }
      pos.needsUpdate = true;
    }
    if (this.suspendedRings) {
      this.suspendedRings.rotation.y += dt * 0.04;
    }
    for (const orb of this.suspendedOrbs) {
      const spin = (orb.userData.spin as number) ?? 0.1;
      orb.rotation.z += dt * spin;
    }
    for (let i = 0; i < this.floorGuides.length; i++) {
      const mesh = this.floorGuides[i];
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.55 + 0.35 * Math.sin(elapsed * 1.6 + i);
      mat.transparent = true;
    }
  }

  dispose(): void {
    this.app.scene.remove(this.root);
    this.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
      for (const m of mats) {
        if (!m) continue;
        for (const v of Object.values(m)) {
          if (v instanceof THREE.Texture) v.dispose();
        }
        m.dispose();
      }
    });
    for (const spot of this.hallSpots) {
      this.app.scene.remove(spot);
      this.app.scene.remove(spot.target);
    }
    this.hallSpots = [];
  }
}

/** 只包含环带的扇形几何（用于地面装饰线） */
function createRingSectorGeometry(rIn: number, rOut: number, halfAngle: number, segments: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const a = -halfAngle + t * halfAngle * 2;
    const sx = Math.sin(a);
    const cz = Math.cos(a);
    positions.push(sx * rIn, 0, cz * rIn);
    positions.push(sx * rOut, 0, cz * rOut);
    uvs.push(t, 0, t, 1);
  }
  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
