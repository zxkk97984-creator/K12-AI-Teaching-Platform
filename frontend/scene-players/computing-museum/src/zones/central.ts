import * as THREE from 'three';
import type { ExhibitContext, PointerInfo } from '../core/Exhibit';
import { Exhibit } from '../core/Exhibit';
import type { MuseumApp } from '../app';
import { CENTRAL_ZONE, ERA_TIMELINE, ZONES } from '../world/layout';
import { FONT_CN, FONT_DISPLAY, FONT_MONO, createCanvas } from '../world/textures';
import {
  MAT,
  addGroup,
  box,
  cyl,
  glowSprite,
  makeTextTexture,
  sphere,
  textPlane,
} from '../world/kit';
import {
  buttonRow,
  createScreenCanvas,
  drawPanelFrame,
  fillScreen,
  miniButton,
  readoutGrid,
  type ReadoutHandle,
} from './common';

const GOLD = 0xc9a24a;
const GOLD_CSS = '#c9a24a';

/* ====================================================================== */
/* 中央时间轴                                                             */
/* ====================================================================== */

class TimelineExhibit extends Exhibit {
  readonly id = 'timeline-core';
  readonly knowledgeId = 'timeline';
  readonly zone = CENTRAL_ZONE;
  readonly name = '中央时间轴';
  readonly years = '约公元前 3000 年 — 今天';

  private selected = -1;
  private viewed = new Set<number>();
  private readout: ReadoutHandle | null = null;
  private statusEl: HTMLElement | null = null;
  private arrow: THREE.Group | null = null;
  private plaques: THREE.Mesh[] = [];
  private spinGroup: THREE.Group | null = null;
  private helix: THREE.Mesh | null = null;
  private counterHelix: THREE.Mesh | null = null;
  private orbitDots: THREE.Object3D[] = [];

  constructor() {
    super();
    this.promptVerb = '按 E 查看中央时间轴，找到展区方向';
    this.focusHint = '点击时间轴上的年份铭牌 · 金色箭头会指向前往的展区 · Esc 结束互动';
    this.interactRadius = 7.2;
    this.markerHeight = 5.6;
    this.customKnowledge = {
      title: '中央时间轴',
      lead: '中央大厅是整座场馆的入口与枢纽。环绕大厅的六个展厅，按照计算文明的时间顺序展开；地面上的金色引导线与中央的年份铭牌，会帮你找到每一个时代。',
      points: [
        '01 计算的起源 → 算盘、帕斯卡加法器、差分机',
        '02 电子计算机的诞生 → 真空管、ENIAC、打孔卡片',
        '03 晶体管与集成电路 → 芯片如何越来越小',
        '04 个人计算机时代 → 命令行、图形界面走进生活',
        '05 互联网与移动计算 → 数据包、路由器与智能手机',
        '06 人工智能时代 → 神经网络、GPU 与生成式 AI',
      ],
    };
  }

  protected build(_ctx: ExhibitContext): void {
    // 中央基座
    cyl(this.group, 3.4, 3.6, 0.16, MAT.blackMetal, [0, 0.08, 0], 64);
    cyl(this.group, 3.1, 3.3, 0.2, new THREE.MeshStandardMaterial({
      color: 0x2a3036,
      roughness: 0.5,
      metalness: 0.4,
    }), [0, 0.26, 0], 64);
    const brassRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.28, 0.04, 10, 96),
      new THREE.MeshStandardMaterial({ color: 0xe6be68, metalness: 0.9, roughness: 0.22, emissive: 0xd89d38, emissiveIntensity: 1.45 }),
    );
    brassRing.rotation.x = Math.PI / 2;
    brassRing.position.y = 0.36;
    this.group.add(brassRing);
    const cyanBaseRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.54, 0.024, 8, 96),
      new THREE.MeshStandardMaterial({ color: 0x8ce2ff, metalness: 0.5, roughness: 0.25, emissive: 0x4cc8ff, emissiveIntensity: 2.1 }),
    );
    cyanBaseRing.rotation.x = Math.PI / 2;
    cyanBaseRing.position.y = 0.16;
    this.group.add(cyanBaseRing);
    cyl(this.group, 0.85, 1.1, 0.4, MAT.charcoal, [0, 0.56, 0], 32);

    // 玻璃柱与双螺旋能量光核
    const glass = cyl(this.group, 0.44, 0.44, 3.25, MAT.glassTube, [0, 2.3, 0], 32, [0, 0, 0], 'none');
    glass.renderOrder = 3;
    // 主螺旋光带（暖金）与副螺旋光带（赛博青）
    const points: THREE.Vector3[] = [];
    const points2: THREE.Vector3[] = [];
    for (let i = 0; i <= 220; i++) {
      const t = i / 220;
      const a = t * Math.PI * 2 * 4.5;
      points.push(new THREE.Vector3(Math.cos(a) * 0.25, 0.85 + t * 3.0, Math.sin(a) * 0.25));
      points2.push(new THREE.Vector3(Math.cos(a + Math.PI) * 0.25, 0.85 + t * 3.0, Math.sin(a + Math.PI) * 0.25));
    }
    const curve = new THREE.CatmullRomCurve3(points);
    this.helix = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 220, 0.026, 6, false),
      new THREE.MeshStandardMaterial({ color: 0xffe9bc, emissive: 0xffc664, emissiveIntensity: 2.2, roughness: 0.2 }),
    );
    this.group.add(this.helix);
    const curve2 = new THREE.CatmullRomCurve3(points2);
    this.counterHelix = new THREE.Mesh(
      new THREE.TubeGeometry(curve2, 220, 0.018, 6, false),
      new THREE.MeshStandardMaterial({ color: 0xa4ecff, emissive: 0x4ccbff, emissiveIntensity: 2.3, roughness: 0.2 }),
    );
    this.group.add(this.counterHelix);
    const core = sphere(this.group, 0.31, new THREE.MeshStandardMaterial({
      color: 0xfff3d4,
      emissive: 0xffc96e,
      emissiveIntensity: 2.8,
      roughness: 0.25,
      transparent: true,
      opacity: 0.84,
    }), [0, 2.25, 0], 24, 18);
    core.renderOrder = 4;
    glowSprite(this.group, '#ffe6b8', 3.6, [0, 2.3, 0], 0.48);
    glowSprite(this.group, '#6cd8ff', 2.4, [0, 2.25, 0], 0.26);

    // 旋转铜环与青光环
    this.spinGroup = addGroup(this.group, [0, 2.4, 0]);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0xd4ac5a,
      emissive: 0x9b6e22,
      emissiveIntensity: 0.85,
      metalness: 0.92,
      roughness: 0.22,
    });
    const cyanRingMat = new THREE.MeshStandardMaterial({
      color: 0x96e6ff,
      emissive: 0x4bc8ff,
      emissiveIntensity: 1.9,
      metalness: 0.4,
      roughness: 0.25,
    });
    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.75 + i * 0.22, i === 2 ? 0.012 : 0.015, 8, 64),
        i === 2 ? cyanRingMat : ringMat,
      );
      ring.rotation.x = Math.PI / 2 + i * 0.37;
      ring.rotation.z = i * 0.7;
      ring.position.y = (i - 1.5) * 0.18;
      this.spinGroup.add(ring);
    }

    // 六个年代的铭牌，围绕时间轴
    ZONES.forEach((zone, i) => {
      const angle = zone.angle;
      const height = 2.35 + (i % 2) * 0.3;
      const radius = 5.25;
      const g = addGroup(this.group, [Math.sin(angle) * radius, height, Math.cos(angle) * radius], [0, angle, 0]);
      // 支撑柱与底座
      cyl(g, 0.038, 0.048, height, MAT.brassDark, [0, -height / 2, 0], 8);
      cyl(g, 0.2, 0.26, 0.055, MAT.blackMetal, [0, -height + 0.028, 0], 16);
      box(g, 1.92, 1.16, 0.065, MAT.blackMetal, [0, 0, -0.045]);
      const tex = makeTextTexture(768, 512, (ctx, w, h) => {
        const grd = ctx.createLinearGradient(0, 0, 0, h);
        grd.addColorStop(0, '#171e25');
        grd.addColorStop(1, '#0a0f14');
        ctx.fillStyle = grd;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = zone.accentCss;
        ctx.fillRect(0, 0, w, 10);
        ctx.fillStyle = zone.accentCss;
        ctx.font = `700 100px ${FONT_DISPLAY}`;
        ctx.textAlign = 'left';
        ctx.fillText(String(zone.index).padStart(2, '0'), 34, 136);
        ctx.fillStyle = '#f2ead8';
        ctx.font = `600 62px ${FONT_CN}`;
        ctx.fillText(zone.name, 34, 254, w - 68);
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.font = `400 30px ${FONT_CN}`;
        ctx.fillText(zone.era, 34, 326, w - 68);
        ctx.fillStyle = zone.accentCss;
        ctx.font = `500 24px ${FONT_MONO}`;
        ctx.fillText(zone.years, 34, 400);
      });
      const plaque = textPlane(g, tex, 1.86, 1.1, [0, 0, 0.01], [0, 0, 0], true);
      // 背面也做一块可读的说明，避免环绕参观时只看到黑板
      const backTex = tex.clone();
      backTex.needsUpdate = true;
      const back = textPlane(g, backTex, 1.86, 1.1, [0, 0, -0.1], [0, Math.PI, 0], true);
      back.renderOrder = plaque.renderOrder;
      plaque.userData.zoneIndex = i;
      back.userData.zoneIndex = i;
      this.pick(plaque);
      this.pick(back);
      this.plaques.push(plaque);
    });

    // 中央基座前方（出生点方向）的标题牌
    const baseLabel = makeTextTexture(1024, 320, (ctx, w, h) => {
      ctx.fillStyle = 'rgba(9,13,17,0.7)';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = GOLD_CSS;
      ctx.lineWidth = 3;
      ctx.strokeRect(6, 6, w - 12, h - 12);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f2ead8';
      ctx.font = `600 58px ${FONT_CN}`;
      ctx.fillText('中央时间轴', w / 2, 116);
      ctx.fillStyle = GOLD_CSS;
      ctx.font = `500 30px ${FONT_DISPLAY}`;
      ctx.fillText('CENTRAL CHRONOLOGY', w / 2, 172);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.font = `400 24px ${FONT_CN}`;
      ctx.fillText('环绕六厅 · 从算盘到人工智能', w / 2, 236);
    });
    textPlane(
      this.group,
      baseLabel,
      1.8,
      0.56,
      [-2.55 * Math.sin(Math.PI * 0.75), 0.8, -2.55 * Math.cos(Math.PI * 0.75)],
      [0, Math.PI * 0.75, 0],
      true,
    );

    // 引导箭头（地面）
    const arrow = new THREE.Group();
    const shape = new THREE.Shape();
    shape.moveTo(-0.34, 3.3);
    shape.lineTo(0.34, 3.3);
    shape.lineTo(0.34, 6.5);
    shape.lineTo(0.9, 6.5);
    shape.lineTo(0, 7.65);
    shape.lineTo(-0.9, 6.5);
    shape.lineTo(-0.34, 6.5);
    shape.closePath();
    const arrowGeo = new THREE.ShapeGeometry(shape);
    const arrowMat = new THREE.MeshBasicMaterial({
      color: GOLD,
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const arrowMesh = new THREE.Mesh(arrowGeo, arrowMat);
    arrowMesh.rotation.x = -Math.PI / 2;
    arrow.add(arrowMesh);
    arrow.position.y = 0.02;
    arrow.visible = false;
    this.group.add(arrow);
    this.arrow = arrow;

    // 轨道光点
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const dot = glowSprite(this.group, '#ffe0a0', 0.34, [
        Math.cos(a) * 2.75,
        0.45 + (i % 3) * 0.05,
        Math.sin(a) * 2.75,
      ], 0.55);
      dot.userData.angle = a;
      dot.userData.radius = 2.75;
      this.orbitDots.push(dot);
    }
  }

  onFocus(): void {
    const ui = this.ctx.app.ui;
    ui.beginExperiment({
      title: '从时间轴出发，找到你的时代',
      objective:
        '中央时间轴串起了计算文明的六个阶段。点击年份铭牌或右侧按钮，了解每个展区，并让地面上的金色箭头指向它。',
      steps: ['浏览六个历史时代的简介', '选择感兴趣的展区，按箭头方向前往'],
      hint: '每个金色箭头都指向对应展区的入口门洞。你也可以按 M 打开场馆地图查看方位。',
    });
    this.readout = readoutGrid([]);
    this.statusEl = document.createElement('div');
    this.statusEl.className = 'hint-box';
    ui.setMissionReadout(null);
    ui.getMissionControlsHost().appendChild(this.readout.el);
    ui.getMissionControlsHost().appendChild(
      buttonRow(ZONES.map((zone) => miniButton(`${String(zone.index).padStart(2, '0')} ${zone.name}`, () => this.selectZone(zone.index - 1)))),
    );
    ui.getMissionControlsHost().appendChild(this.statusEl);
    ui.getMissionControlsHost().appendChild(
      buttonRow([
        miniButton('打开场馆地图', () => this.ctx.app.openMap()),
        miniButton('知识挑战台', () => this.ctx.app.openChallengeMenu()),
        miniButton('收回箭头', () => this.clearArrow()),
      ]),
    );
    this.updateUI();
    this.ctx.app.audio.open();
  }

  onBlur(): void {
    this.readout = null;
    this.statusEl = null;
    this.clearArrow();
  }

  private clearArrow(): void {
    if (this.arrow) this.arrow.visible = false;
    this.selected = -1;
    this.plaques.forEach((p) => p.scale.setScalar(1));
    this.updateUI();
  }

  private selectZone(index: number): void {
    if (index < 0 || index >= ZONES.length) return;
    this.selected = index;
    this.viewed.add(index);
    const zone = ZONES[index];
    if (this.arrow) {
      this.arrow.visible = true;
      this.arrow.rotation.y = zone.angle + Math.PI;
    }
    this.plaques.forEach((p, i) => p.scale.setScalar(i === index ? 1.08 : 1));
    this.ctx.app.audio.step();
    this.ctx.app.ui.setMissionStatus(
      `箭头指向 SECTOR ${String(zone.index).padStart(2, '0')}「${zone.name}」：${zone.era}。${zone.intro}`,
      'good',
    );
    if (this.statusEl) {
      this.statusEl.innerHTML = `<b>${String(zone.index).padStart(2, '0')} · ${escapeText(zone.name)}</b><br/>${escapeText(zone.era)}<br/>${escapeText(zone.intro)}`;
    }
    this.updateUI();
  }

  private updateUI(): void {
    if (!this.readout) return;
    const zone = this.selected >= 0 ? ZONES[this.selected] : null;
    this.readout.update([
      { label: '已浏览', value: `${this.viewed.size}/6` },
      { label: '当前选择', value: zone ? zone.name : '—', accent: !!zone },
      { label: '时间跨度', value: zone ? zone.era.split('—')[0].trim() : '公元前 3000 年' },
    ]);
    this.ctx.app.ui.setMissionSteps([this.viewed.size >= 3, this.viewed.size >= 6]);
  }

  onPointerDown(_e: PointerEvent, info: PointerInfo): boolean {
    if (!info.hit) return false;
    const idx = info.hit.object.userData.zoneIndex;
    if (typeof idx === 'number') {
      this.selectZone(idx);
      return true;
    }
    if (info.hit.object === this.plaques.find((p) => p === info.hit?.object)) {
      return true;
    }
    // 点击时间轴主体时，指向当前的第一个已浏览展区
    this.selectZone((this.selected + 1) % ZONES.length);
    return true;
  }

  update(dt: number, elapsed: number): void {
    if (this.spinGroup) {
      this.spinGroup.rotation.y += dt * 0.18;
      this.spinGroup.rotation.z = Math.sin(elapsed * 0.22) * 0.1;
    }
    if (this.helix) this.helix.rotation.y += dt * 0.35;
    if (this.counterHelix) this.counterHelix.rotation.y -= dt * 0.28;
    if (this.arrow) {
      const mat = (this.arrow.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial;
      mat.opacity = 0.32 + 0.22 * (0.5 + 0.5 * Math.sin(elapsed * 2.6));
    }
    this.orbitDots.forEach((dot, i) => {
      const a = (dot.userData.angle as number) + elapsed * (0.18 + (i % 3) * 0.03);
      const r = dot.userData.radius as number;
      dot.position.set(Math.cos(a) * r, 0.45 + (i % 3) * 0.06 + Math.sin(elapsed + i) * 0.02, Math.sin(a) * r);
    });
  }

  debugSolve(): void {
    for (const zone of ZONES) {
      this.viewed.add(zone.index - 1);
      this.selectZone(zone.index - 1);
    }
  }
}

function escapeText(text: string): string {
  return text.replace(/[&<>"]/g, (c) =>
    c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;',
  );
}

/* ====================================================================== */
/* 知识挑战台                                                             */
/* ====================================================================== */

class ChallengeKioskExhibit extends Exhibit {
  readonly id = 'challenge-kiosk';
  readonly knowledgeId = 'challenge';
  readonly zone = CENTRAL_ZONE;
  readonly name = '知识挑战台';
  readonly years = '中央大厅';

  private screen = createScreenCanvas(768, 432);
  private readout: ReadoutHandle | null = null;
  private statusEl: HTMLElement | null = null;
  private badgeOrbs: THREE.Object3D[] = [];
  private screenMesh: THREE.Mesh | null = null;

  constructor() {
    super();
    this.promptVerb = '按 E 开始知识挑战';
    this.focusHint = '点击屏幕或启动按钮 · 查看已解锁的知识挑战 · Esc 结束互动';
    this.interactRadius = 4.8;
    this.markerHeight = 3.2;
    this.customKnowledge = {
      title: '知识挑战台',
      lead: '闯关不是目的，检验理解才是。完成一个展区的互动实验后，对应展区的知识题库就会在这里解锁。',
      points: [
        '展区挑战：每个展区 3 道题，学完该展区后解锁。',
        '终极挑战：集齐六枚展区徽章后解锁，共 12 道综合题。',
        '通关不额外授予徽章，但会记录你的最佳成绩。',
      ],
    };
  }

  protected build(_ctx: ExhibitContext): void {
    // 底座
    cyl(this.group, 0.95, 1.15, 0.14, MAT.blackMetal, [0, 0.07, 0], 40);
    cyl(this.group, 0.72, 0.85, 1.0, new THREE.MeshStandardMaterial({
      color: 0x232c33,
      roughness: 0.45,
      metalness: 0.5,
    }), [0, 0.6, 0], 32);
    cyl(this.group, 0.18, 0.24, 0.5, MAT.brass, [0, 1.3, 0], 16);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.62, 0.018, 6, 64),
      new THREE.MeshStandardMaterial({
        color: 0xc9a24a,
        emissive: 0xc9a24a,
        emissiveIntensity: 1.6,
        roughness: 0.3,
        metalness: 0.6,
      }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 1.14;
    this.group.add(ring);

    // 屏幕
    const screenGroup = addGroup(this.group, [0, 1.72, 0.04], [-0.18, 0, 0]);
    box(screenGroup, 1.5, 0.9, 0.08, MAT.charcoal, [0, 0, -0.03]);
    this.screenMesh = textPlane(screenGroup, this.screen.texture, 1.42, 0.82, [0, 0, 0.02], [0, 0, 0], false);
    this.screenMesh.userData.kioskAction = 'open';
    this.pick(this.screenMesh);
    // 侧边装饰屏
    for (const sx of [-0.82, 0.82]) {
      const strip = box(this.group, 0.06, 0.9, 0.5, new THREE.MeshBasicMaterial({
        color: 0x15232c,
      }), [sx, 1.45, 0.02], [0, 0, 0], 'none');
      void strip;
    }

    // 启动按钮
    const button = cyl(this.group, 0.14, 0.16, 0.08, new THREE.MeshStandardMaterial({
      color: 0xc9a24a,
      emissive: 0xc9a24a,
      emissiveIntensity: 1.2,
      metalness: 0.6,
      roughness: 0.3,
    }), [0, 1.22, 0.52], 24);
    button.rotation.x = Math.PI / 2;
    button.userData.kioskAction = 'open';
    this.pick(button);

    // 悬浮徽章
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const orb = addGroup(this.group, [Math.cos(a) * 0.9, 2.65 + (i % 2) * 0.14, Math.sin(a) * 0.9]);
      const orbMesh = new THREE.Mesh(
        new THREE.TorusGeometry(0.1, 0.025, 6, 20),
        new THREE.MeshStandardMaterial({
          color: ZONES[i].accent,
          emissive: ZONES[i].accent,
          emissiveIntensity: 0.5,
          roughness: 0.4,
        }),
      );
      orb.add(orbMesh);
      glowSprite(orb, ZONES[i].accentCss, 0.42, [0, 0, 0], 0.35);
      orb.userData.baseY = orb.position.y;
      orb.userData.index = i;
      this.badgeOrbs.push(orb);
    }

    // 铭牌
    const namePlate = makeTextTexture(1024, 256, (ctx, w, h) => {
      ctx.fillStyle = 'rgba(9,14,19,0.85)';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = GOLD_CSS;
      ctx.lineWidth = 3;
      ctx.strokeRect(6, 6, w - 12, h - 12);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f2ead8';
      ctx.font = `600 56px ${FONT_CN}`;
      ctx.fillText('知识挑战台', w / 2, 100);
      ctx.fillStyle = GOLD_CSS;
      ctx.font = `500 30px ${FONT_DISPLAY}`;
      ctx.fillText('KNOWLEDGE CHALLENGE', w / 2, 158);
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.font = `400 24px ${FONT_CN}`;
      ctx.fillText('完成展区实验，解锁题库', w / 2, 208);
    });
    // 铭牌信息由聚焦面板与屏幕呈现

    this.drawScreen();
  }

  onFocus(): void {
    const ui = this.ctx.app.ui;
    ui.beginExperiment({
      title: '用挑战检验你的理解',
      objective:
        '完成展区互动实验会解锁对应题库。挑战成绩会记录在探索档案中；集齐六枚徽章后，终极挑战也会开启。',
      steps: ['进入一次知识挑战', '通过一次知识挑战'],
      hint: '知识挑战不会额外给徽章，但能帮你发现自己没完全理解的地方。',
    });
    this.readout = readoutGrid([]);
    this.statusEl = document.createElement('div');
    this.statusEl.className = 'hint-box';
    ui.setMissionReadout(null);
    ui.getMissionControlsHost().appendChild(this.readout.el);
    ui.getMissionControlsHost().appendChild(
      buttonRow([
        miniButton('打开知识挑战列表', () => this.ctx.app.openChallengeMenu()),
        miniButton('查看探索档案', () => this.ctx.app.openProgress()),
        miniButton('查看场馆地图', () => this.ctx.app.openMap()),
      ]),
    );
    ui.getMissionControlsHost().appendChild(this.statusEl);
    this.drawScreen();
    this.updateUI();
    this.ctx.app.audio.open();
  }

  onBlur(): void {
    this.readout = null;
    this.statusEl = null;
  }

  private updateUI(): void {
    if (!this.readout) return;
    const p = this.ctx.app.progress;
    const unlocked = p.completedZones.length;
    const passed = p.zoneQuizPassedCount;
    this.readout.update([
      { label: '已解锁题库', value: `${unlocked}/6`, accent: unlocked > 0 },
      { label: '已通过挑战', value: `${passed}/6` },
      { label: '终极挑战', value: p.allZoneExperimentsDone ? '已解锁' : '未解锁' },
    ]);
    this.ctx.app.ui.setMissionSteps([unlocked > 0, passed > 0]);
    if (this.statusEl) {
      this.statusEl.innerHTML = p.titleEarned
        ? '你已获得「计算机文明探索者」称号。知识挑战仍然可以继续刷新最佳成绩。'
        : unlocked >= 6
          ? '六枚徽章已经集齐：终极挑战已解锁，去检验你的整体理解吧。'
          : `还有 ${6 - unlocked} 个展区的题库等待解锁。先在展区完成互动实验。`;
    }
    this.badgeOrbs.forEach((orb) => {
      const i = orb.userData.index as number;
      const zone = ZONES[i];
      const earned = p.isZoneCompleted(zone.id);
      const mesh = orb.children[0] as THREE.Mesh;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = earned ? 2.2 : 0.15;
      mat.color.setHex(earned ? zone.accent : 0x3a4148);
    });
    this.drawScreen();
  }

  private drawScreen(): void {
    const p = this.ctx.app.progress;
    const { ctx, canvas } = this.screen;
    fillScreen(this.screen, '#081016', true);
    drawPanelFrame(ctx, canvas.width, canvas.height, GOLD_CSS, 'KNOWLEDGE CHALLENGE');
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f2ead8';
    ctx.font = `700 54px ${FONT_CN}`;
    ctx.fillText('知识挑战', canvas.width / 2, 102);
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.font = `400 22px ${FONT_MONO}`;
    ctx.fillText('CHECK WHAT YOU HAVE LEARNED', canvas.width / 2, 138);
    const stats = [
      { label: '完成实验', value: `${p.completedZones.length}/6` },
      { label: '通过挑战', value: `${p.zoneQuizPassedCount}/6` },
      { label: '探索进度', value: `${p.percent}%` },
    ];
    stats.forEach((s, i) => {
      const x = canvas.width * (0.2 + i * 0.3);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(x - 96, 186, 192, 108);
      ctx.fillStyle = GOLD_CSS;
      ctx.font = `700 40px ${FONT_DISPLAY}`;
      ctx.fillText(s.value, x, 246);
      ctx.fillStyle = 'rgba(255,255,255,0.42)';
      ctx.font = `400 20px ${FONT_CN}`;
      ctx.fillText(s.label, x, 278);
    });
    ctx.fillStyle = p.allZoneExperimentsDone ? '#8ff0b5' : 'rgba(255,255,255,0.35)';
    ctx.font = `500 24px ${FONT_CN}`;
    ctx.fillText(
      p.allZoneExperimentsDone ? '终极挑战已解锁 · 点击屏幕或按钮开始' : '集齐六枚徽章后解锁终极挑战',
      canvas.width / 2,
      354,
    );
    ctx.fillStyle = GOLD_CSS;
    ctx.font = `500 20px ${FONT_MONO}`;
    ctx.fillText(p.titleEarned ? 'TITLE: COMPUTER CIVILIZATION EXPLORER' : 'EXPLORER TITLE: LOCKED', canvas.width / 2, 392);
    this.screen.markDirty();
  }

  update(dt: number, elapsed: number): void {
    this.badgeOrbs.forEach((orb, i) => {
      orb.position.y = (orb.userData.baseY as number) + Math.sin(elapsed * 1.2 + i) * 0.045;
      orb.rotation.y += dt * 0.4;
    });
  }

  onPointerDown(_e: PointerEvent, info: PointerInfo): boolean {
    if (!info.hit) return false;
    if (info.hit.object.userData.kioskAction === 'open' || info.hit.object === this.screenMesh) {
      this.ctx.app.openChallengeMenu();
      return true;
    }
    return false;
  }

  debugSolve(): void {
    this.ctx.app.openChallengeMenu();
  }
}

/* ====================================================================== */
/* AI 年轮：中央大厅的 AI 发展史特别展项                                   */
/* ====================================================================== */

const AI_MILESTONES = [
  { year: '1956', title: '达特茅斯会议', desc: '人工智能正式得名' },
  { year: '1980s', title: '专家系统', desc: '规则繁荣与两次寒冬' },
  { year: '1997', title: '深蓝', desc: '机器战胜国际象棋棋王' },
  { year: '2012', title: '深度学习', desc: 'GPU 与大数据带来突破' },
  { year: '2022', title: '生成式 AI', desc: '大模型走进每个人的生活' },
];

class AIHistoryExhibit extends Exhibit {
  readonly id = 'ai-history';
  readonly knowledgeId = 'ai-history';
  readonly zone = CENTRAL_ZONE;
  readonly name = 'AI 年轮';
  readonly years = '1956 年 — 今天';
  guideAction = '看这块 AI 发展史大屏。点一下屏幕，或切到「知识讲解」，就能观看 AI 简史动画。';
  guideInput = 'click' as const;
  customKnowledge = {
    title: 'AI 简史',
    lead: 'AI 不是突然出现的魔法。它从一次会议开始，经过两次寒冬、一次棋王之战和一次深度学习爆发，才走到今天。',
    points: [
      '1956 达特茅斯会议提出“人工智能”，研究者相信机器可以模拟学习与推理。',
      '1980 年代专家系统进入企业，但知识整理成本太高，AI 经历两次寒冬。',
      '1997 深蓝战胜卡斯帕罗夫；2012 AlexNet 引爆深度学习；2022 生成式 AI 走向大众。',
      '算法、算力、数据、互联网，是这条路上四个关键的推动力。',
    ],
  };
  private screenMesh!: THREE.Mesh;
  private frameMesh!: THREE.Mesh;
  private orb!: THREE.Mesh;
  private rings: THREE.Mesh[] = [];

  protected build(ctx: ExhibitContext): void {
    // 底座与地面光环
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(3.6, 3.8, 0.2, 48),
      new THREE.MeshStandardMaterial({ color: 0x1a1c24, roughness: 0.7, metalness: 0.5 }),
    );
    base.position.set(0, 0.1, 0.4);
    this.group.add(base);
    for (const r of [2.45, 3.15]) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(r, r + 0.025, 64),
        new THREE.MeshBasicMaterial({ color: 0x7d8dff, transparent: true, opacity: 0.28, side: THREE.DoubleSide }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.22;
      this.group.add(ring);
      this.rings.push(ring);
    }

    // 一块大屏把五次关键节点放在同一条时间线上，知识讲解再展开动画
    const pair = createCanvas(1600, 800);
    const c = pair.ctx;
    c.fillStyle = '#0b1120';
    c.fillRect(0, 0, 1600, 800);
    const bg = c.createLinearGradient(0, 0, 0, 800);
    bg.addColorStop(0, 'rgba(85,102,201,0.32)');
    bg.addColorStop(0.55, 'rgba(16,24,46,0.25)');
    bg.addColorStop(1, 'rgba(0,0,0,0.5)');
    c.fillStyle = bg;
    c.fillRect(0, 0, 1600, 800);
    c.strokeStyle = 'rgba(160,180,255,0.35)';
    c.lineWidth = 4;
    c.strokeRect(10, 10, 1580, 780);
    c.fillStyle = '#f4f0e6';
    c.font = `700 54px ${FONT_CN}`;
    c.fillText('AI 简史 · 从一次会议到每个人身边', 62, 102);
    c.fillStyle = 'rgba(160,180,255,0.7)';
    c.font = `500 22px ${FONT_MONO}`;
    c.fillText('A SHORT HISTORY OF ARTIFICIAL INTELLIGENCE', 64, 140);

    c.strokeStyle = 'rgba(147,166,255,0.55)';
    c.lineWidth = 3;
    c.setLineDash([8, 8]);
    c.beginPath();
    c.moveTo(150, 430);
    c.lineTo(1450, 430);
    c.stroke();
    c.setLineDash([]);
    AI_MILESTONES.forEach((item, i) => {
      const x = 170 + i * 315;
      c.fillStyle = '#93a6ff';
      c.font = `700 66px ${FONT_DISPLAY}`;
      c.fillText(item.year, x - 50, 290);
      c.beginPath();
      c.arc(x, 430, 20, 0, Math.PI * 2);
      c.fillStyle = '#0b1120';
      c.fill();
      c.strokeStyle = '#93a6ff';
      c.lineWidth = 4;
      c.stroke();
      c.beginPath();
      c.arc(x, 430, 8, 0, Math.PI * 2);
      c.fillStyle = i === 4 ? '#f2d48f' : '#93a6ff';
      c.fill();
      c.fillStyle = '#f4f0e6';
      c.font = `700 34px ${FONT_CN}`;
      c.fillText(item.title, x - 72, 520);
      c.fillStyle = 'rgba(220,226,255,0.62)';
      c.font = `400 22px ${FONT_CN}`;
      c.fillText(item.desc, x - 92, 560);
      c.fillStyle = 'rgba(147,166,255,0.5)';
      c.font = `500 18px ${FONT_MONO}`;
      c.fillText(`MILESTONE 0${i + 1}`, x - 64, 612);
    });
    c.fillStyle = 'rgba(220,226,255,0.5)';
    c.font = `400 22px ${FONT_CN}`;
    c.fillText('算法 · 算力 · 数据 · 交互 —— AI 是几十年技术积累的结果', 470, 710);
    pair.texture.needsUpdate = true;

    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(4.6, 2.3),
      new THREE.MeshBasicMaterial({ map: pair.texture }),
    );
    screen.position.set(0, 2.45, 0);
    screen.userData.aiPanel = 0;
    this.group.add(screen);
    this.screenMesh = screen;
    this.pick(screen);

    // 整块深色背板，既像展墙，也能遮住大厅里原有的装饰牌
    const backing = new THREE.Mesh(
      new THREE.BoxGeometry(5.5, 3.4, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x0d1220, roughness: 0.78, metalness: 0.25 }),
    );
    backing.position.set(0, 2.45, -0.22);
    this.group.add(backing);
    for (const sx of [-2.66, 2.66]) {
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 3.4, 0.2),
        new THREE.MeshBasicMaterial({ color: 0x5566c9, transparent: true, opacity: 0.65 }),
      );
      strip.position.set(sx, 2.45, -0.1);
      this.group.add(strip);
    }

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(4.76, 2.46, 0.12),
      new THREE.MeshStandardMaterial({
        color: 0x11131c,
        emissive: 0x1b2350,
        emissiveIntensity: 0.6,
        roughness: 0.5,
        metalness: 0.4,
      }),
    );
    frame.position.set(0, 2.45, -0.08);
    this.group.add(frame);
    this.frameMesh = frame;

    for (const sx of [-2.05, 2.05]) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.06, 1.3, 8),
        new THREE.MeshStandardMaterial({ color: 0x2b3042, roughness: 0.5, metalness: 0.7 }),
      );
      post.position.set(sx, 1.2, -0.06);
      this.group.add(post);
    }

    this.orb = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.3, 1),
      new THREE.MeshBasicMaterial({ color: 0x93a6ff, wireframe: true, transparent: true, opacity: 0.85 }),
    );
    this.orb.position.set(0, 4.35, 0.35);
    this.group.add(this.orb);
    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.12, 1),
      new THREE.MeshBasicMaterial({ color: 0xe7ecff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending }),
    );
    core.position.copy(this.orb.position);
    this.group.add(core);
    const halo = glowSprite(this.group, '#93a6ff', 1.0, [0, 4.35, 0.35], 0.25);
    halo.scale.set(2, 2, 1);
  }

  update(dt: number, elapsed: number): void {
    if (!this.orb) return;
    this.orb.rotation.y += dt * 0.3;
    this.orb.rotation.x += dt * 0.08;
    this.orb.position.y = 4.35 + Math.sin(elapsed * 1.2) * 0.07;
    this.rings.forEach((ring, i) => {
      ring.rotation.z += dt * (i % 2 === 0 ? 0.08 : -0.06);
    });
    const mat = this.frameMesh.material as THREE.MeshStandardMaterial;
    mat.emissiveIntensity = 0.45 + Math.sin(elapsed * 1.4) * 0.15;
  }

  onFocus(): void {
    const ui = this.ctx.app.ui;
    ui.beginExperiment({
      title: 'AI 年轮 · 完整简史',
      objective: '从 1956 年走到今天，看看 AI 怎样从一次会议变成每个人都能使用的工具。点下面的按钮，或直接点一下大屏。',
      steps: [],
      hint: '动画可以暂停、重播；语音由预生成的自然人声讲解，也可以只看字幕。',
    });
    const host = ui.getMissionControlsHost();
    host.appendChild(
      buttonRow([
        miniButton('▶ 观看 AI 简史', () => ui.setDockTab('knowledge')),
        miniButton('知道了', () => ui.setDockTab('knowledge')),
      ]),
    );
    this.ctx.app.audio.cue('unlock');
  }

  onPointerDown(_e: PointerEvent, info: PointerInfo): boolean {
    if (!info.hit) return false;
    const panel = info.hit.object;
    if (typeof panel.userData.aiPanel === 'number') {
      this.ctx.app.ui.setDockTab('knowledge');
      return true;
    }
    return false;
  }

  debugSolve(): void {
    this.ctx.app.progress.markAIHistoryDone();
    this.ctx.app.ui.toast('已记录：AI 简史完成。可以随时回到 AI 年轮重播。', 'info', 'AI 年轮');
  }

  assist(): void {
    this.ctx.app.progress.markAIHistoryDone();
    this.ctx.app.ui.setDockTab('knowledge');
  }
}

/* ====================================================================== */
/* 中央展项搭建                                                           */
/* ====================================================================== */

export function buildCentral(app: MuseumApp): void {
  const timeline = new TimelineExhibit();
  app.scene.add(timeline.group);
  app.registerExhibit(timeline);
  timeline.focusPose = {
    pos: new THREE.Vector3(5.9, 3.55, 6.7),
    target: new THREE.Vector3(0, 1.9, 0),
    fov: 56,
    orbit: true,
    orbitYawLimit: 1.2,
    orbitPitchMin: -0.2,
    orbitPitchMax: 0.55,
    minDistance: 7,
    maxDistance: 15,
  };
  app.collision.addCircle(0, 0, 3.35);
  // 六块时间轴铭牌的支撑柱碰撞
  for (const zone of ZONES) {
    const p = { x: Math.sin(zone.angle) * 5.25, z: Math.cos(zone.angle) * 5.25 };
    app.collision.addCircle(p.x, p.z, 0.25);
  }

  const kiosk = new ChallengeKioskExhibit();
  kiosk.group.position.set(12.6, 0, 0);
  kiosk.group.rotation.y = -Math.PI / 2;
  app.scene.add(kiosk.group);
  app.registerExhibit(kiosk);
  kiosk.focusPose = {
    pos: new THREE.Vector3(6.6, 2.3, 0),
    target: new THREE.Vector3(12.4, 1.6, 0),
    fov: 50,
    orbit: false,
    minDistance: 2,
    maxDistance: 6,
  };
  app.collision.addCircle(12.6, 0, 1.1);

  // AI 年轮：中央大厅另一侧，六枚徽章之后的最后一站
  const aiHistory = new AIHistoryExhibit();
  const historyAngle = (210 * Math.PI) / 180;
  const historyRadius = 15.0;
  aiHistory.group.position.set(Math.sin(historyAngle) * historyRadius, 0, Math.cos(historyAngle) * historyRadius);
  aiHistory.group.rotation.y = historyAngle + Math.PI;
  app.scene.add(aiHistory.group);
  app.registerExhibit(aiHistory);
  aiHistory.markerHeight = 4.35;
  aiHistory.markerLocalOffset.set(0, 0, 0.35);
  aiHistory.interactRadius = 10.5;
  aiHistory.focusPose = {
    pos: new THREE.Vector3(
      Math.sin(historyAngle) * historyRadius + Math.sin(historyAngle + Math.PI) * 8.4,
      2.65,
      Math.cos(historyAngle) * historyRadius + Math.cos(historyAngle + Math.PI) * 8.4,
    ),
    target: new THREE.Vector3(
      Math.sin(historyAngle) * historyRadius + Math.sin(historyAngle + Math.PI) * 0.1,
      2.4,
      Math.cos(historyAngle) * historyRadius + Math.cos(historyAngle + Math.PI) * 0.1,
    ),
    fov: 58,
    orbit: true,
    orbitYawLimit: 0.7,
    orbitPitchMin: -0.2,
    orbitPitchMax: 0.35,
    minDistance: 4,
    maxDistance: 10,
  };
  app.collision.addCircle(Math.sin(historyAngle) * historyRadius, Math.cos(historyAngle) * historyRadius, 2.2);

  // 时间轴周围的地面引导环
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xc9a24a,
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  for (const r of [5.2, 6.9]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.035, 96), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    app.scene.add(ring);
  }

  // 中央大厅的悬浮微光
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const r = 7.5 + (i % 3) * 1.2;
    const sprite = glowSprite(app.scene, '#d9c28a', 0.45, [
      Math.cos(a) * r,
      0.6 + (i % 4) * 0.9,
      Math.sin(a) * r,
    ], 0.16);
    sprite.userData.float = i;
  }
  void ERA_TIMELINE;
  void createCanvas;
  void MAT;
  void cyl;
}
