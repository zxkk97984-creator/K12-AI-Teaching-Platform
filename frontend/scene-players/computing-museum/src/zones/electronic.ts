import * as THREE from 'three';
import type { ExhibitContext, ExhibitDemonstration, PointerInfo } from '../core/Exhibit';
import { Exhibit } from '../core/Exhibit';
import { CINEMA_VOICE } from '../content/cinemaVoice';
import { ZoneBuilder } from '../core/ZoneBuilder';
import type { MuseumApp } from '../app';
import { ZONE_BY_ID, type ExhibitZone } from '../world/layout';
import { createCanvas, FONT_CN, FONT_DISPLAY, FONT_MONO } from '../world/textures';
import {
  MAT,
  addGroup,
  box,
  cableBetween,
  createBench,
  createInfoStand,
  createLabelPlate,
  createPlinth,
  cyl,
  glowSprite,
  makeTextTexture,
  plane,
  sphere,
  textPlane,
  tubeBetween,
} from '../world/kit';
import {
  buttonRow,
  clamp,
  createScreenCanvas,
  drawPanelFrame,
  escapeHtml,
  fillScreen,
  hintBox,
  miniButton,
  readoutGrid,
  slider,
  type ReadoutHandle,
  type SliderHandle,
} from './common';

const ACCENT = '#4fa3a5';
const TUBE_GLOW = 0xffb066;

/* ====================================================================== */
/* 1. ENIAC 与插线任务                                                     */
/* ====================================================================== */

interface SocketDef {
  id: string;
  label: string;
  pair: string;
  x: number;
  y: number;
  mesh: THREE.Mesh | null;
  connected: boolean;
}

const SOCKET_DEFS: Omit<SocketDef, 'mesh' | 'connected'>[] = [
  { id: 'p0', label: '程序脉冲 P0', pair: 'p0-a1i', x: -0.62, y: 0.18 },
  { id: 'a1o', label: '累加器 1 输出', pair: 'a1o-a2i', x: -0.62, y: -0.04 },
  { id: 'clk', label: '时钟脉冲 CLK', pair: 'clk-pci', x: -0.62, y: -0.26 },
  { id: 'a1i', label: '累加器 1 输入', pair: 'p0-a1i', x: 0.62, y: 0.18 },
  { id: 'a2i', label: '累加器 2 输入', pair: 'a1o-a2i', x: 0.62, y: -0.04 },
  { id: 'pci', label: '程序控制输入', pair: 'clk-pci', x: 0.62, y: -0.26 },
];

class ENIACExhibit extends Exhibit {
  readonly id = 'eniac';
  readonly knowledgeId = 'eniac';
  readonly zone: ExhibitZone;
  readonly name = 'ENIAC';
  readonly years = '1946 年';
  guideAction = '先点一个插孔，再点同色的另一个插孔，把三组线连起来。所有线接好后点「运行」。';
  guideInput = 'click' as const;

  private sockets: SocketDef[] = [];
  private selectedSocket: string | null = null;
  private connectedCount = 0;
  private stepWired = false;
  private stepRun = false;
  private completed = false;
  private running = false;
  private runTime = 0;
  private result = 0;
  private display = createScreenCanvas(768, 320);
  private socketsPanel: THREE.Group | null = null;
  private connections = new Map<string, THREE.Mesh>();
  private heroTubes: { mesh: THREE.Mesh; glow: THREE.Mesh; on: boolean }[] = [];
  private statusLights: THREE.InstancedMesh | null = null;
  private statusColors: THREE.Color[] = [];
  private readout: ReadoutHandle | null = null;
  private nixieTextures: THREE.CanvasTexture[] = [];
  private nixiePlanes: THREE.Mesh[] = [];
  private runButton: THREE.Mesh | null = null;
  private runButtonLight: THREE.Mesh | null = null;
  private flickerTimer = 0;

  constructor(zone: ExhibitZone) {
    super();
    this.zone = zone;
    this.promptVerb = '按 E 靠近 ENIAC，接通程序插线';
    this.focusHint = '先点一个插孔，再点与它配对的插孔 · 点击真空管可以开关灯丝 · Esc 结束互动';
    this.interactRadius = 6.8;
  }

  protected build(_ctx: ExhibitContext): void {
    const rackMetal = new THREE.MeshStandardMaterial({ color: 0x3d4a4e, roughness: 0.58, metalness: 0.55 });
    const panelMetal = new THREE.MeshStandardMaterial({ color: 0x59666a, roughness: 0.5, metalness: 0.6 });
    const brass = new THREE.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 0.5, metalness: 0.7 });

    // 展区地面的架空地板平台
    box(this.group, 11.2, 0.06, 4.6, new THREE.MeshStandardMaterial({ color: 0x2b3337, roughness: 0.8 }), [0, 0.03, 0]);

    // 主机柜主墙
    const bank = addGroup(this.group, [0, 0, -0.8]);
    box(bank, 7.6, 2.9, 0.9, rackMetal, [0, 1.45, 0]);
    box(bank, 7.8, 0.12, 1.0, MAT.steelDark, [0, 2.95, 0]);

    const panelTex = createCanvas(512, 1024);
    const pctx = panelTex.ctx;
    pctx.fillStyle = '#222a2d';
    pctx.fillRect(0, 0, 512, 1024);
    pctx.strokeStyle = '#6c7a7d';
    pctx.lineWidth = 3;
    pctx.strokeRect(14, 14, 484, 996);
    pctx.fillStyle = '#d7d2c4';
    pctx.font = `600 34px ${FONT_MONO}`;
    pctx.fillText('ACCUMULATOR', 34, 72);
    pctx.fillStyle = 'rgba(255,255,255,0.38)';
    pctx.font = `400 22px ${FONT_MONO}`;
    for (let i = 0; i < 8; i++) {
      pctx.fillText(`PROGRAM ${String(i + 1).padStart(2, '0')}`, 34, 130 + i * 94);
      pctx.strokeStyle = 'rgba(255,255,255,0.15)';
      pctx.strokeRect(34, 146 + i * 94, 444, 2);
    }
    for (let i = 0; i < 6; i++) {
      pctx.strokeStyle = 'rgba(255,255,255,0.22)';
      pctx.beginPath();
      pctx.arc(120 + i * 56, 930, 18, 0, Math.PI * 2);
      pctx.stroke();
    }
    panelTex.texture.needsUpdate = true;

    for (let i = 0; i < 6; i++) {
      const x = -3.0 + i * 1.2;
      const panel = addGroup(bank, [x, 1.4, 0.47]);
      box(panel, 1.14, 2.6, 0.1, panelMetal, [0, 0, 0]);
      const face = new THREE.Mesh(
        new THREE.PlaneGeometry(1.05, 2.45),
        new THREE.MeshStandardMaterial({
          map: panelTex.texture,
          roughness: 0.62,
          metalness: 0.3,
        }),
      );
      face.position.z = 0.06;
      panel.add(face);
      // 面板上的旋钮与开关
      for (let k = 0; k < 5; k++) {
        const knob = cyl(panel, 0.045, 0.045, 0.06, brass, [-0.34 + k * 0.17, 0.95, 0.11], 12, [Math.PI / 2, 0, 0], 'none');
        knob.castShadow = false;
      }
      for (let k = 0; k < 7; k++) {
        box(panel, 0.05, 0.09, 0.03, k % 2 ? MAT.plasticRed : MAT.blackPlastic, [-0.38 + k * 0.13, 0.55, 0.12], [0, 0, 0], 'none');
      }
      // 指示灯
      for (let k = 0; k < 4; k++) {
        const lamp = new THREE.Mesh(
          new THREE.SphereGeometry(0.03, 10, 8),
          new THREE.MeshStandardMaterial({
            color: 0xffcf9a,
            emissive: 0xff9c4a,
            emissiveIntensity: 1.4 + (k % 3) * 0.5,
            roughness: 0.4,
          }),
        );
        lamp.position.set(-0.3 + k * 0.2, 2.25, 0.1);
        panel.add(lamp);
      }
    }

    // 侧翼机柜
    for (const side of [-1, 1]) {
      const wing = addGroup(bank, [side * 4.35, 0, 0.1], [0, side * -0.55, 0]);
      box(wing, 1.1, 2.6, 0.85, rackMetal, [0, 1.3, 0]);
      box(wing, 0.95, 2.3, 0.05, panelMetal, [0, 1.3, 0.44]);
    }

    // 柜顶的真空管阵列（装饰性实例化）
    const tubeGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.16, 6);
    const tubeMat = new THREE.MeshStandardMaterial({
      color: 0xffc27a,
      emissive: 0xff9a3c,
      emissiveIntensity: 1.6,
      roughness: 0.35,
      metalness: 0.1,
    });
    const COUNT = 96;
    const glassMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.055, 0.055, 0.2, 6), MAT.glassTube, COUNT);
    const glowMesh = new THREE.InstancedMesh(tubeGeo, tubeMat, COUNT);
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (let p = 0; p < 6 && idx < COUNT; p++) {
      for (let r = 0; r < 4 && idx < COUNT; r++) {
        for (let c = 0; c < 4 && idx < COUNT; c++) {
          const x = -3.0 + p * 1.2 - 0.36 + c * 0.24;
          const y = 0.55 + r * 0.42;
          dummy.position.set(x, y, -0.25);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          glassMesh.setMatrixAt(idx, dummy.matrix);
          glowMesh.setMatrixAt(idx, dummy.matrix);
          idx++;
        }
      }
    }
    glassMesh.instanceMatrix.needsUpdate = true;
    glowMesh.instanceMatrix.needsUpdate = true;
    glassMesh.renderOrder = 2;
    bank.add(glassMesh);
    bank.add(glowMesh);

    // 顶部灯管与线槽
    box(bank, 7.8, 0.16, 0.3, MAT.blackMetal, [0, 2.8, 0.55]);
    for (let i = 0; i < 6; i++) {
      const x = -3.4 + i * 1.36;
      cableBetween(bank, new THREE.Vector3(x, 2.8, 0.5), new THREE.Vector3(x, 2.72, 0.4), 0.25, 0.018, MAT.cable, 8);
    }

    // ENIAC 大招牌
    const signTex = createCanvas(1024, 256);
    const sctx = signTex.ctx;
    sctx.fillStyle = '#0d1316';
    sctx.fillRect(0, 0, 1024, 256);
    sctx.strokeStyle = ACCENT;
    sctx.lineWidth = 4;
    sctx.strokeRect(10, 10, 1004, 236);
    sctx.fillStyle = '#f0e6cf';
    sctx.font = `700 110px ${FONT_DISPLAY}`;
    sctx.textAlign = 'center';
    sctx.fillText('ENIAC', 512, 154);
    sctx.fillStyle = ACCENT;
    sctx.font = `500 34px ${FONT_MONO}`;
    sctx.fillText('1946 · ELECTRONIC NUMERICAL INTEGRATOR', 512, 210);
    signTex.texture.needsUpdate = true;
    textPlane(bank, signTex.texture, 4.6, 1.15, [0, 3.75, 0.08], [0, 0, 0], true);

    // 前部交互灯架（6 支可点击的真空管）
    const heroRack = addGroup(this.group, [0, 0, 0.8]);
    box(heroRack, 2.8, 0.14, 0.8, MAT.blackMetal, [0, 0.8, 0]);
    for (const sx of [-1.3, 1.3]) {
      box(heroRack, 0.08, 1.6, 0.08, MAT.steelDark, [sx, 1.6, -0.3]);
    }
    box(heroRack, 2.8, 0.06, 0.5, MAT.steelDark, [0, 1.47, -0.3]);
    const tubeGroup = new THREE.Group();
    heroRack.add(tubeGroup);
    for (let i = 0; i < 6; i++) {
      const x = -1.05 + i * 0.42;
      const base = cyl(tubeGroup, 0.11, 0.12, 0.12, MAT.blackPlastic, [x, 0.93, 0], 14);
      const glass = cyl(tubeGroup, 0.12, 0.12, 0.62, MAT.glassTube, [x, 1.3, 0], 16, [0, 0, 0], 'none');
      const glow = cyl(
        tubeGroup,
        0.06,
        0.06,
        0.5,
        new THREE.MeshStandardMaterial({
          color: 0xffcf9a,
          emissive: 0xff8f3c,
          emissiveIntensity: 2.2,
          roughness: 0.4,
        }),
        [x, 1.3, 0],
        12,
        [0, 0, 0],
        'none',
      );
      glow.material = Array.isArray(glow.material)
        ? glow.material
        : Object.assign(glow.material as THREE.MeshStandardMaterial, {
            transparent: true,
            opacity: 0.95,
          });
      const top = sphere(tubeGroup, 0.12, MAT.glassTube, [x, 1.62, 0], 14, 10);
      top.renderOrder = 3;
      this.pick(glass);
      this.pick(glow);
      glass.userData.tubeIndex = i;
      glow.userData.tubeIndex = i;
      this.heroTubes.push({ mesh: glass, glow, on: true });
    }

    // 操作台
    const consoleGrp = addGroup(this.group, [0, 0, 2.35]);
    box(consoleGrp, 3.0, 0.12, 1.2, MAT.charcoal, [0, 0.88, 0]);
    box(consoleGrp, 2.8, 0.08, 1.05, MAT.steelDark, [0, 0.94, 0]);
    for (const sx of [-1.3, 1.3]) {
      for (const sz of [-0.45, 0.45]) {
        box(consoleGrp, 0.08, 0.88, 0.08, MAT.steelDark, [sx, 0.44, sz]);
      }
    }
    // 倾斜的插线板（适当抬高避免底行插孔与线缆切入控制台桌面）
    const panelGroup = addGroup(consoleGrp, [0, 1.32, 0.02], [-0.58, 0, 0]);
    box(panelGroup, 2.25, 1.0, 0.08, MAT.blackMetal, [0, 0, -0.03]);
    const panelFace = makeTextTexture(1024, 480, (ctx, w, h) => {
      ctx.fillStyle = '#182126';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 3;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.fillStyle = '#d8d2c2';
      ctx.font = `600 34px ${FONT_CN}`;
      ctx.textAlign = 'center';
      ctx.fillText('程 序 插 线 板 / PROGRAM PATCH PANEL', w / 2, 58);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.font = `400 22px ${FONT_CN}`;
      ctx.fillText('程序输出', 168, 112);
      ctx.fillText('输入通道', w - 168, 112);
      ctx.fillStyle = ACCENT;
      ctx.font = `500 18px ${FONT_MONO}`;
      ctx.fillText('PLUG PROGRAM → SET SWITCHES → RUN', w / 2, h - 30);
    });
    textPlane(panelGroup, panelFace, 2.1, 0.95, [0, 0, 0.02], [0, 0, 0]);
    this.socketsPanel = panelGroup;

    // 插孔
    this.sockets = SOCKET_DEFS.map((def) => ({ ...def, mesh: null, connected: false }));
    for (const def of this.sockets) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.075, 0.018, 6, 18),
        new THREE.MeshStandardMaterial({
          color: 0xc9b98d,
          emissive: 0x7a6230,
          emissiveIntensity: 0.4,
          metalness: 0.8,
          roughness: 0.3,
        }),
      );
      ring.position.set(def.x, def.y, 0.06);
      panelGroup.add(ring);
      const hole = new THREE.Mesh(
        new THREE.CircleGeometry(0.055, 16),
        new THREE.MeshBasicMaterial({ color: 0x05080a }),
      );
      hole.position.set(def.x, def.y, 0.055);
      panelGroup.add(hole);
      const hit = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.16, 0.05, 12),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hit.rotation.x = Math.PI / 2;
      hit.position.set(def.x, def.y, 0.07);
      hit.userData.socketId = def.id;
      panelGroup.add(hit);
      this.pick(hit);
      def.mesh = hit;
    }

    // 控制台的 Nixie 数码管屏幕（配合抬高后的插线板留出呼吸间距）
    const nixieGroup = addGroup(consoleGrp, [0, 2.08, 0.18], [-0.12, 0, 0]);
    box(nixieGroup, 2.1, 0.5, 0.05, MAT.charcoal, [0, 0, -0.03]);
    for (let i = 0; i < 3; i++) {
      const { texture, ctx, canvas } = createCanvas(256, 320);
      ctx.fillStyle = '#070d0e';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#ffb45c';
      ctx.font = `700 220px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('0', canvas.width / 2, canvas.height / 2 + 10);
      texture.needsUpdate = true;
      this.nixieTextures.push(texture);
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.55, 0.42),
        new THREE.MeshBasicMaterial({ map: texture }),
      );
      mesh.position.set(-0.62 + i * 0.62, 0, 0.01);
      nixieGroup.add(mesh);
      this.nixiePlanes.push(mesh);
    }

    // 启动按钮
    const btnBase = cyl(consoleGrp, 0.11, 0.13, 0.08, MAT.charcoal, [0.98, 1.04, 0.62], 18);
    btnBase.castShadow = true;
    this.runButton = cyl(consoleGrp, 0.08, 0.09, 0.1, MAT.plasticRed, [0.98, 1.14, 0.62], 18);
    this.runButton.userData.run = true;
    this.runButtonLight = sphere(consoleGrp, 0.04, MAT.ledGreen, [0.98, 1.2, 0.62], 10, 8);
    this.pick(this.runButton);
    this.pick(btnBase);
    // 标签
    const btnLabel = makeTextTexture(512, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#f0e8d5';
      ctx.font = `600 42px ${FONT_CN}`;
      ctx.textAlign = 'center';
      ctx.fillText('启动计算 / RUN', w / 2, h / 2 + 12);
    });
    textPlane(consoleGrp, btnLabel, 1.05, 0.26, [0.98, 1.2, 0.74], [0, 0, 0], true);

    // 主机顶部状态灯带
    const lightCount = 48;
    const lightGeo = new THREE.SphereGeometry(0.035, 8, 6);
    const lightMat = new THREE.MeshStandardMaterial({
      color: 0xffc98a,
      emissive: 0xff8c3a,
      emissiveIntensity: 1.6,
      roughness: 0.4,
    });
    const lights = new THREE.InstancedMesh(lightGeo, lightMat, lightCount);
    const d2 = new THREE.Object3D();
    for (let i = 0; i < lightCount; i++) {
      d2.position.set(-3.5 + (i % 16) * 0.47, 2.55 - Math.floor(i / 16) * 0.28, 0.46);
      d2.updateMatrix();
      lights.setMatrixAt(i, d2.matrix);
      this.statusColors.push(new THREE.Color().setHSL(0.07, 0.8, 0.55 + Math.random() * 0.2));
      lights.setColorAt(i, this.statusColors[i]);
    }
    lights.instanceMatrix.needsUpdate = true;
    if (lights.instanceColor) lights.instanceColor.needsUpdate = true;
    this.statusLights = lights;
    bank.add(lights);

    // 线缆桥架
    for (let i = 0; i < 4; i++) {
      cableBetween(
        this.group,
        new THREE.Vector3(-4.4 + i * 2.9, 3.4, 0.6),
        new THREE.Vector3(-4.4 + i * 2.9, 2.9, -0.6),
        0.45,
        0.02,
        MAT.cable,
        12,
      );
    }

    // 计算状态大屏
    const statusScreen = addGroup(this.group, [0, 2.2, 2.15], [0.08, 0, 0]);
    box(statusScreen, 2.6, 0.95, 0.08, MAT.blackMetal, [0, 0, -0.03]);
    textPlane(statusScreen, this.display.texture, 2.44, 0.84, [0, 0, 0.025], [0, 0, 0], false);
    for (const sx of [-1.05, 1.05]) {
      box(statusScreen, 0.06, 1.3, 0.06, MAT.steelDark, [sx, -1.0, -0.1], [0, 0, 0], 'none');
    }

    // 地面警示条
    box(this.group, 9.0, 0.008, 0.12, new THREE.MeshStandardMaterial({
      color: 0xc9a24a,
      emissive: 0xc9a24a,
      emissiveIntensity: 0.5,
    }), [0, 0.075, 1.55], [0, 0, 0], 'none');

    this.drawDisplay();
  }

  onFocus(): void {
    const ui = this.ctx.app.ui;
    ui.beginExperiment({
      title: '给 ENIAC 接上程序，再按下启动',
      objective:
        'ENIAC 通过插线板和开关"编程"。请按照面板上的通道，把三组程序脉冲接好，然后启动计算，观察真空管和数码管的结果。',
      steps: ['接通三组程序插线（共 3 根）', '启动 ENIAC 计算并读取结果'],
      hint: '先点左边的输出插孔，再点右边的输入插孔。程序脉冲 P0 要送到「累加器 1 输入」，累加器 1 的输出再送到累加器 2，时钟脉冲送到程序控制。',
    });
    this.readout = readoutGrid([]);
    ui.setMissionReadout(null);
    ui.getMissionControlsHost().appendChild(this.readout.el);
    ui.getMissionControlsHost().appendChild(
      buttonRow([
        miniButton('启动计算', () => this.startRun(), { disabled: this.connectedCount < 3 }),
        miniButton('重置插线', () => this.resetWiring()),
        miniButton('拆开/合上 ENIAC 说明', () => {
          ui.setMissionStatus(
            'ENIAC 使用约 18000 支真空管，每秒可完成约 5000 次加法。它靠重新插线来"编程"——改变线的连接方式，就是改变计算步骤。',
            'info',
          );
        }),
      ]),
    );
    this.setupRunButtonState();
    ui.setMissionReset(() => this.resetWiring());
    this.completed = this.ctx.app.progress.isZoneCompleted('electronic');
    if (this.completed && !this.stepRun) {
      this.stepWired = true;
      this.connectedCount = 3;
      this.stepRun = true;
      this.result = 55;
    }
    this.updateUI();
    ui.setMissionStatus(
      this.connectedCount >= 3 ? '程序插线已完成，可以启动计算。' : '等待接线：点击插孔完成三组连接。',
      this.connectedCount >= 3 ? 'good' : 'info',
    );
    this.drawDisplay();
    this.ctx.app.audio.open();
  }

  onBlur(): void {
    this.readout = null;
    this.running = false;
    this.runTime = 0;
  }

  private setupRunButtonState(): void {
    if (!this.runButtonLight) return;
    const mat = this.runButtonLight.material as THREE.MeshStandardMaterial;
    mat.emissiveIntensity = this.connectedCount >= 3 ? 2.6 : 0.2;
    mat.color.setHex(this.connectedCount >= 3 ? 0x39ff88 : 0x333333);
    if (this.runButton) {
      const m = this.runButton.material as THREE.MeshStandardMaterial;
      m.emissiveIntensity = this.connectedCount >= 3 ? 0.6 : 0.05;
      m.emissive.setHex(this.connectedCount >= 3 ? 0xff5544 : 0x000000);
    }
  }

  async demonstrate(demo: ExhibitDemonstration): Promise<void> {
    const { connections, selectedSocket, connectedCount, stepWired, stepRun, result, completed } = this;
    const connected = this.sockets.map((socket) => socket.connected);
    demo.restore(() => {
      for (const wire of this.connections.values()) {
        wire.removeFromParent();
        wire.geometry.dispose();
        (wire.material as THREE.Material).dispose();
      }
      this.sockets.forEach((socket, index) => { socket.connected = connected[index]; });
      for (const wire of connections.values()) this.socketsPanel?.add(wire);
      Object.assign(this, { connections, selectedSocket, connectedCount, stepWired, stepRun, result, completed, running: false });
      this.setNixie(result);
      this.setupRunButtonState();
      this.drawDisplay();
      this.updateUI();
    });
    for (const wire of connections.values()) wire.removeFromParent();
    this.connections = new Map();
    this.resetWiring();
    for (const [pair, narration] of Object.entries(CINEMA_VOICE.eniacWiring)) {
      const source = this.sockets.find((socket) => socket.x < 0 && socket.pair === pair);
      const target = this.sockets.find((socket) => socket.x > 0 && socket.pair === pair);
      if (!source || !target) throw new Error(`讲解缺少 ENIAC 插孔组：${pair}`);
      this.makeConnection(source, target);
      await demo.narrate(narration);
    }
    this.startRun();
    await demo.narrate(CINEMA_VOICE.eniacRun, 4.0);
    await demo.waitUntil(() => !this.running);
    await demo.narrate(CINEMA_VOICE.eniacResult);
  }

  private resetWiring(): void {
    if (this.running) return;
    this.connectedCount = 0;
    this.selectedSocket = null;
    this.connections.forEach((mesh) => mesh.parent?.remove(mesh));
    this.connections.clear();
    for (const s of this.sockets) {
      s.connected = false;
      const mesh = s.mesh;
      if (mesh) {
        const ring = mesh.parent?.children.find(
          (o) => (o as THREE.Mesh).geometry instanceof THREE.TorusGeometry && o !== mesh,
        );
        void ring;
      }
    }
    this.stepWired = false;
    this.stepRun = false;
    this.result = 0;
    this.setNixie(0);
    this.updateUI();
    this.setupRunButtonState();
    this.ctx.app.ui.setMissionStatus('插线已清空，请重新连接三组程序脉冲。', 'info');
    this.ctx.app.audio.click();
  }

  private setNixie(value: number): void {
    const text = String(Math.abs(Math.round(value))).padStart(3, '0').slice(-3);
    this.nixieTextures.forEach((texture, i) => {
      const canvas = texture.image as HTMLCanvasElement;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#070d0e';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#ffb45c';
      ctx.font = `700 220px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text[i], canvas.width / 2, canvas.height / 2 + 10);
      texture.needsUpdate = true;
    });
    void this.nixiePlanes;
  }

  private handleSocketClick(id: string): void {
    if (this.running) return;
    const socket = this.sockets.find((s) => s.id === id);
    if (!socket || socket.connected) return;
    if (!this.selectedSocket) {
      this.selectedSocket = id;
      this.ctx.app.ui.setMissionStatus(`已选择「${socket.label}」，请点击与之配对的插孔。`, 'info');
      this.ctx.app.audio.click();
      return;
    }
    if (this.selectedSocket === id) {
      this.selectedSocket = null;
      this.ctx.app.ui.setMissionStatus('已取消选择。', 'info');
      return;
    }
    const first = this.sockets.find((s) => s.id === this.selectedSocket);
    if (!first) return;
    if (first.pair === socket.pair) {
      this.makeConnection(first, socket);
      this.selectedSocket = null;
    } else {
      this.ctx.app.ui.setMissionStatus(
        `接错了：${first.label} 不能直接接到 ${socket.label}。请先确认这条线的去向。`,
        'bad',
      );
      this.ctx.app.audio.error();
      this.selectedSocket = null;
      this.flashSocket(socket);
    }
  }

  private makeConnection(a: SocketDef, b: SocketDef): void {
    if (!this.socketsPanel) return;
    const midY = (a.y + b.y) / 2;
    // 插线板是向后倾的，线如果向上拱会被上方的数码管/机箱挡住。
    // 三排线分别向各自下方轻垂，既自然，也能完整露在插线板正面。
    const controlY = midY + (midY > 0.2 ? -0.12 : midY > -0.2 ? 0.02 : 0.1);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(a.x, a.y, 0.1),
      new THREE.Vector3((a.x + b.x) / 2, controlY, 0.3),
      new THREE.Vector3(b.x, b.y, 0.1),
    ]);
    const cable = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 24, 0.018, 6, false),
      new THREE.MeshStandardMaterial({ color: 0x2f9e9f, roughness: 0.55, metalness: 0.2 }),
    );
    this.socketsPanel.add(cable);
    this.connections.set(`${a.id}-${b.id}`, cable);
    a.connected = true;
    b.connected = true;
    this.connectedCount += 1;
    if (this.connectedCount >= 3) {
      this.stepWired = true;
      this.ctx.app.ui.setMissionStatus('三组程序插线全部接通，可以启动计算了。', 'good');
      this.ctx.app.audio.success();
    } else {
      this.ctx.app.ui.setMissionStatus(`连接成功。已完成 ${this.connectedCount}/3 组。`, 'good');
      this.ctx.app.audio.step();
    }
    this.setupRunButtonState();
    this.updateUI();
  }

  private flashSocket(socket: SocketDef): void {
    const mesh = socket.mesh;
    if (!mesh) return;
    const ring = mesh.parent?.children.find(
      (o) => o instanceof THREE.Mesh && o.geometry instanceof THREE.TorusGeometry,
    ) as THREE.Mesh | undefined;
    if (!ring) return;
    const mat = ring.material as THREE.MeshStandardMaterial;
    const old = mat.emissiveIntensity;
    mat.emissiveIntensity = 3;
    mat.emissive.setHex(0xff3b2f);
    window.setTimeout(() => {
      mat.emissiveIntensity = old;
      mat.emissive.setHex(0x7a6230);
    }, 500);
  }

  private startRun(): void {
    if (this.running) return;
    if (this.connectedCount < 3) {
      this.ctx.app.ui.setMissionStatus('还有程序插线没有接好，先把三组线路接通。', 'warn');
      this.ctx.app.audio.error();
      return;
    }
    if (this.stepRun) {
      this.ctx.app.ui.setMissionStatus('ENIAC 已经完成过一次计算。可以重置插线，再体验一次。', 'info');
      return;
    }
    this.running = true;
    this.runTime = 0;
    this.ctx.app.audio.click();
    this.ctx.app.ui.setMissionStatus('程序已载入：真空管阵列开始工作……', 'info');
    this.setNixie(0);
  }

  private finishRun(): void {
    this.running = false;
    this.result = 55;
    this.setNixie(55);
    this.stepRun = true;
    this.drawDisplay();
    this.updateUI();
    this.ctx.app.audio.success();
    this.ctx.app.ui.setMissionFeedback(
      '<b>ENIAC 运行完成：21 + 34 = 55</b>你刚才亲手接通了程序线路，并启动了一次电子计算。真实的 ENIAC 使用约 18000 支真空管，通过插线和开关设置程序，每秒可完成约 5000 次加法。它让人们第一次看到：电子可以比齿轮和机械快得多地执行计算。',
      'good',
    );
    this.ctx.app.ui.setMissionStatus('计算完成，数码管显示 55。电子计算机的时代开始了。', 'good');
    if (!this.completed) {
      this.completed = true;
      this.ctx.app.progress.completeZoneExperiment('electronic');
    }
  }

  private updateUI(): void {
    if (!this.readout) return;
    this.readout.update([
      { label: '程序插线', value: `${this.connectedCount}/3`, accent: this.connectedCount >= 3 },
      { label: '运行状态', value: this.running ? '计算中…' : this.stepRun ? '已完成' : this.connectedCount >= 3 ? '就绪' : '待接线' },
      { label: '结果', value: this.stepRun ? String(this.result) : '—' },
    ]);
    this.ctx.app.ui.setMissionSteps([this.stepWired, this.stepRun]);
    this.setupRunButtonState();
    if (this.ctx.app.ui) {
      const buttons = this.ctx.app.ui.getMissionControlsHost().querySelectorAll<HTMLButtonElement>('button');
      if (buttons[0]) buttons[0].disabled = this.connectedCount < 3 || this.running || this.stepRun;
    }
  }

  private drawDisplay(): void {
    const { ctx, canvas } = this.display;
    fillScreen(this.display, '#08100f', true);
    drawPanelFrame(ctx, canvas.width, canvas.height, ACCENT, 'ENIAC · 1946');
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = `500 26px ${FONT_CN}`;
    ctx.fillText('当前计算', 40, 178);
    ctx.fillStyle = this.stepRun ? '#ffcf8a' : 'rgba(255,180,92,0.28)';
    ctx.font = `700 110px ${FONT_MONO}`;
    ctx.fillText(this.stepRun ? String(this.result) : '---', 38, 286);
    ctx.textAlign = 'right';
    ctx.fillStyle = this.stepRun ? '#8ff0b5' : ACCENT;
    ctx.font = `600 28px ${FONT_CN}`;
    ctx.fillText(this.stepRun ? '✓ 计算完成' : this.connectedCount >= 3 ? '● 可以启动' : '○ 等待程序接线', canvas.width - 40, 180);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.font = `400 22px ${FONT_CN}`;
    ctx.fillText('21 + 34', canvas.width - 40, 230);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.60)';
    ctx.font = `400 18px ${FONT_MONO}`;
    ctx.fillText('18000 TUBES · 150 kW · 5000 ADD/S', 40, 306);
    this.display.markDirty();
    if (this.result > 0) this.setNixie(this.result);
  }

  onPointerDown(_e: PointerEvent, info: PointerInfo): boolean {
    if (!info.hit) return false;
    const obj = info.hit.object;
    if (typeof obj.userData.socketId === 'string') {
      this.handleSocketClick(obj.userData.socketId);
      return true;
    }
    if (obj.userData.run) {
      this.startRun();
      return true;
    }
    if (typeof obj.userData.tubeIndex === 'number') {
      const tube = this.heroTubes[obj.userData.tubeIndex as number];
      if (tube) {
        tube.on = !tube.on;
        (tube.glow.material as THREE.MeshStandardMaterial).emissiveIntensity = tube.on ? 2.2 : 0.15;
        (tube.glow.material as THREE.MeshStandardMaterial).color.setHex(tube.on ? 0xffcf9a : 0x333a3e);
        this.ctx.app.audio.click();
        this.ctx.app.ui.setMissionStatus(
          tube.on
            ? '这支真空管灯丝点亮，电子从阴极发射出来。点击可以把它关掉。'
            : '灯丝熄灭，这支真空管停止了工作。早期计算机平均每天都有电子管损坏。',
          tube.on ? 'good' : 'warn',
        );
      }
      return true;
    }
    return false;
  }

  update(dt: number, elapsed: number): void {
    // 状态灯随机闪烁
    this.flickerTimer += dt;
    if (this.flickerTimer > 0.18 && this.statusLights) {
      this.flickerTimer = 0;
      for (let i = 0; i < this.statusColors.length; i++) {
        const active = this.running || Math.random() > 0.55;
        const color = active ? new THREE.Color().setHSL(0.07, 0.9, 0.55 + Math.random() * 0.2) : new THREE.Color(0x1a2424);
        this.statusLights.setColorAt(i, color);
      }
      if (this.statusLights.instanceColor) this.statusLights.instanceColor.needsUpdate = true;
    }
    // 计算运行时：灯管脉冲 + 数码管滚动
    if (this.running) {
      this.runTime += dt;
      const t = this.runTime;
      this.heroTubes.forEach((tube, i) => {
        const mat = tube.glow.material as THREE.MeshStandardMaterial;
        const pulse = 0.6 + 2.0 * (0.5 + 0.5 * Math.sin(t * (7 + i) + i));
        mat.emissiveIntensity = tube.on ? pulse : 0.1;
      });
      if (Math.floor(t * 9) % 2 === 0) {
        const temp = Math.floor(Math.random() * 100);
        const text = String(temp).padStart(3, '0');
        this.nixieTextures.forEach((texture, i) => {
          const canvas = texture.image as HTMLCanvasElement;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          ctx.fillStyle = '#070d0e';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.fillStyle = '#ffb45c';
          ctx.font = `700 220px ${FONT_MONO}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(text[i], canvas.width / 2, canvas.height / 2 + 10);
          texture.needsUpdate = true;
        });
      }
      if (t > 3.4) this.finishRun();
    } else {
      this.heroTubes.forEach((tube, i) => {
        if (!tube.on) return;
        const mat = tube.glow.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = 1.6 + Math.sin(elapsed * 2.2 + i) * 0.35;
      });
    }
  }

  debugSolve(): void {
    for (const def of SOCKET_DEFS) {
      const a = this.sockets.find((s) => s.id === def.id);
      const b = this.sockets.find((s) => s.pair === def.pair && s.id !== def.id);
      if (a && b && !a.connected && !b.connected) this.makeConnection(a, b);
    }
    this.stepWired = this.connectedCount >= 3;
    this.stepRun = true;
    this.result = 55;
    this.setNixie(55);
    this.drawDisplay();
    this.updateUI();
    if (!this.completed) {
      this.completed = true;
      this.ctx.app.progress.completeZoneExperiment('electronic');
    }
  }
}

/* ====================================================================== */
/* 2. 真空电子管                                                           */
/* ====================================================================== */

class VacuumTubeExhibit extends Exhibit {
  readonly id = 'vacuum-tube';
  readonly knowledgeId = 'vacuum-tube';
  readonly zone: ExhibitZone;
  readonly name = '真空电子管';
  readonly years = '1904 — 1906 年';

  private electrons: THREE.Mesh[] = [];
  private gridSlider: SliderHandle | null = null;
  private readout: ReadoutHandle | null = null;
  private gridVoltage = 0.5;
  private heaterOn = true;
  private needle: THREE.Mesh | null = null;
  private lamp: THREE.Mesh | null = null;
  private stepConduct = false;
  private stepCutoff = false;
  private glowCore: THREE.Mesh | null = null;
  private current = 0;

  constructor(zone: ExhibitZone) {
    super();
    this.zone = zone;
    this.promptVerb = '按 E 观察电子管内部的电子流';
    this.focusHint = '拖动右侧滑块改变栅极电压 · 观察电子流与板流表 · Esc 结束互动';
    this.interactRadius = 5.0;
  }

  protected build(_ctx: ExhibitContext): void {
    createPlinth(this.group, {
      w: 2.4,
      d: 1.6,
      h: 0.9,
      x: 0,
      z: 0,
      accent: ACCENT,
      title: '真空电子管',
      subtitle: '用一支管，把电流变成开关',
      labelWidth: 1.25,
    });

    const tube = addGroup(this.group, [0, 1.05, 0]);
    // 管座
    cyl(tube, 0.34, 0.4, 0.28, MAT.blackPlastic, [0, 0.14, 0], 24);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      cyl(tube, 0.035, 0.035, 0.16, MAT.steel, [Math.cos(a) * 0.2, 0.02, Math.sin(a) * 0.2], 8);
    }
    // 玻璃外壳
    const glass = cyl(tube, 0.3, 0.32, 1.15, MAT.glassTube, [0, 0.95, 0], 28, [0, 0, 0], 'none');
    glass.renderOrder = 3;
    sphere(tube, 0.3, MAT.glassTube, [0, 1.52, 0], 24, 16).renderOrder = 3;
    // 内部结构
    cyl(tube, 0.06, 0.06, 0.8, new THREE.MeshStandardMaterial({
      color: 0xff8a4a,
      emissive: 0xff5a1f,
      emissiveIntensity: 0.9,
      roughness: 0.5,
    }), [0, 0.85, 0], 12).name = 'heater';
    // 阴极
    const cathode = cyl(tube, 0.105, 0.105, 0.72, MAT.brassDark, [0, 0.82, 0], 16);
    this.glowCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.55, 16, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0xffc487,
        emissive: 0xff7a2e,
        emissiveIntensity: 1.6,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      }),
    );
    this.glowCore.position.y = 0.82;
    tube.add(this.glowCore);
    // 栅极（螺旋）
    for (let i = 0; i < 5; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.145, 0.008, 5, 24),
        new THREE.MeshStandardMaterial({ color: 0xa9b6bc, metalness: 0.9, roughness: 0.3 }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.62 + i * 0.1;
      tube.add(ring);
    }
    // 阳极板
    const anodeMat = new THREE.MeshStandardMaterial({
      color: 0x4a5054,
      metalness: 0.85,
      roughness: 0.42,
    });
    cyl(tube, 0.2, 0.2, 0.62, anodeMat, [0, 0.94, 0], 20, [0, 0, 0], 'none');
    // 电子粒子
    const eMat = new THREE.MeshBasicMaterial({ color: 0x9fe3ff });
    for (let i = 0; i < 34; i++) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 5), eMat);
      const angle = Math.random() * Math.PI * 2;
      const radius = 0.09 + Math.random() * 0.05;
      e.userData.angle = angle;
      e.userData.radius = radius;
      e.userData.y = 0.45 + Math.random() * 0.35;
      e.userData.speed = 0.5 + Math.random() * 0.8;
      e.position.set(Math.cos(angle) * radius, e.userData.y as number, Math.sin(angle) * radius);
      tube.add(e);
      this.electrons.push(e);
    }

    // 板流表
    const meter = addGroup(this.group, [0.95, 1.55, 0.2], [0, 0, 0]);
    box(meter, 0.5, 0.32, 0.08, MAT.charcoal, [0, 0, 0]);
    const meterFace = makeTextTexture(512, 320, (ctx, w, h) => {
      ctx.fillStyle = '#e9e2d1';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#2a333b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(w / 2, h * 0.9, w * 0.36, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.fillStyle = '#2a333b';
      ctx.font = `600 28px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText('0', w * 0.2, h * 0.82);
      ctx.fillText('20', w * 0.8, h * 0.82);
      ctx.font = `500 18px ${FONT_CN}`;
      ctx.fillText('板流 mA', w / 2, h * 0.55);
    });
    textPlane(meter, meterFace, 0.42, 0.26, [0, 0, 0.05], [0, 0, 0], true);
    this.needle = box(meter, 0.012, 0.14, 0.012, MAT.plasticRed, [0, 0.02, 0.07], [0, 0, 0], 'none');
    this.needle.geometry.translate(0, 0.07, 0);
    this.needle.position.y = -0.02;
    // 指示灯
    this.lamp = sphere(this.group, 0.09, new THREE.MeshStandardMaterial({
      color: 0xffe6b0,
      emissive: 0xffb347,
      emissiveIntensity: 1.5,
      roughness: 0.3,
    }), [0.95, 1.25, 0.55], 12, 10);

    // 铭牌
    const plate = makeTextTexture(1024, 512, (ctx, w, h) => {
      ctx.fillStyle = '#0b1114';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 3;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#f2e8d1';
      ctx.font = `600 58px ${FONT_CN}`;
      ctx.textAlign = 'center';
      ctx.fillText('真空电子管', w / 2, 120);
      ctx.fillStyle = 'rgba(255,255,255,0.48)';
      ctx.font = `400 30px ${FONT_CN}`;
      ctx.fillText('VACUUM TUBE · 1904—1906', w / 2, 172);
      ctx.fillStyle = ACCENT;
      ctx.font = `500 25px ${FONT_CN}`;
      ctx.fillText('加热阴极发射电子，栅极像阀门一样控制电子流', w / 2, 246);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.font = `400 22px ${FONT_CN}`;
      ctx.fillText('体积大 · 发热多 · 寿命短 —— 也正因此，晶体管才显得重要', w / 2, 300);
    });
    // 展板信息由聚焦面板与知识卡呈现，3D 展台保持干净
  }

  onFocus(): void {
    const ui = this.ctx.app.ui;
    ui.beginExperiment({
      title: '让电子流通过，再把它挡住',
      objective:
        '电子管内部，加热的阴极会发射电子。栅极像一个阀门：改变栅极电压，就能控制有多少电子飞向阳极。拖动滑块，观察电子流和板流表的指针。',
      steps: ['把电子流完全挡住（板流=0）', '重新让电子流通过（板流>5mA）'],
      hint: '把栅极电压调到 3.5V 以上，电子会被栅极排斥回去，板流变成 0；再把电压降下来，电子流就会恢复。',
    });
    this.readout = readoutGrid([]);
    ui.setMissionReadout(null);
    this.gridSlider = slider({
      label: '栅极电压',
      min: 0,
      max: 6,
      step: 0.1,
      value: this.gridVoltage,
      format: (v) => `${v.toFixed(1)} V`,
      onChange: (v) => {
        this.gridVoltage = v;
        this.checkSteps();
        this.updateUI();
      },
    });
    ui.getMissionControlsHost().appendChild(this.readout.el);
    ui.getMissionControlsHost().appendChild(this.gridSlider.el);
    ui.getMissionControlsHost().appendChild(
      buttonRow([
        miniButton('开/关灯丝', () => {
          this.heaterOn = !this.heaterOn;
          this.ctx.app.audio.click();
          this.updateUI();
        }),
        miniButton('恢复导通', () => {
          this.gridSlider?.set(0.5);
        }),
      ]),
    );
    ui.setMissionHint('栅极电压超过约 3.5V 时，电子会被挡住。');
    this.updateUI();
    this.ctx.app.audio.open();
  }

  onBlur(): void {
    this.readout = null;
    this.gridSlider = null;
  }

  private checkSteps(): void {
    const conducting = this.heaterOn && this.gridVoltage < 3.5;
    const current = conducting ? Math.max(0, (3.5 - this.gridVoltage) * 6.2) : 0;
    if (!this.stepCutoff && current <= 0) {
      this.stepCutoff = true;
      this.ctx.app.audio.step();
      this.ctx.app.ui.setMissionStatus('栅极把电子挡了回去，板流归零。电子管处于截止状态。', 'good');
    }
    if (!this.stepConduct && current > 5) {
      this.stepConduct = true;
      this.ctx.app.audio.step();
      this.ctx.app.ui.setMissionStatus('电子流恢复，板流表有了读数。电子管处于导通状态。', 'good');
    }
    if (this.stepCutoff && this.stepConduct) {
      this.ctx.app.ui.setMissionFeedback(
        '<b>你已经掌握了电子管的开关原理</b>栅极电压改变电场，控制从阴极飞向阳极的电子数量。这个"用电场控制电流"的思想，正是后来晶体管的基础。不过，电子管需要加热灯丝、体积大、耗电高，因此早期计算机才会如此庞大。',
        'good',
      );
      this.ctx.app.ui.setMissionStatus('导通与截止都观察到了：这就是电子开关。', 'good');
    }
  }

  private updateUI(): void {
    const conducting = this.heaterOn && this.gridVoltage < 3.5;
    this.current = conducting ? Math.max(0, (3.5 - this.gridVoltage) * 6.2) : 0;
    if (this.readout) {
      this.readout.update([
        { label: '栅极电压', value: `${this.gridVoltage.toFixed(1)}V` },
        { label: '板流', value: `${this.current.toFixed(1)}mA`, accent: this.current > 0 },
        { label: '状态', value: this.heaterOn ? (conducting ? '导通 1' : '截止 0') : '灯丝关闭' },
      ]);
    }
    this.ctx.app.ui.setMissionSteps([this.stepCutoff, this.stepConduct]);
    if (this.glowCore) {
      const mat = this.glowCore.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = this.heaterOn ? (conducting ? 2.2 : 0.7) : 0.02;
    }
    if (this.needle) {
      this.needle.rotation.z = -Math.PI * 0.32 + (this.current / 22) * Math.PI * 0.64;
    }
    if (this.lamp) {
      const mat = this.lamp.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = this.current > 0 ? 2.4 : 0.08;
      mat.color.setHex(this.current > 0 ? 0xffe6b0 : 0x333a3e);
    }
    void this.heaterOn;
  }

  update(dt: number, elapsed: number): void {
    const conducting = this.heaterOn && this.gridVoltage < 3.5;
    for (let i = 0; i < this.electrons.length; i++) {
      const e = this.electrons[i];
      if (!conducting) {
        e.visible = false;
        continue;
      }
      e.visible = true;
      e.position.y = 0.4 + ((elapsed * (e.userData.speed as number) * 0.3 + i * 0.05) % 0.62);
      const angle = (e.userData.angle as number) + elapsed * 0.35;
      const radius = e.userData.radius as number;
      e.position.x = Math.cos(angle) * radius;
      e.position.z = Math.sin(angle) * radius;
    }
  }

  debugSolve(): void {
    this.gridVoltage = 5;
    this.checkSteps();
    this.gridVoltage = 0.5;
    this.checkSteps();
    this.updateUI();
  }
}

/* ====================================================================== */
/* 3. 打孔卡片                                                             */
/* ====================================================================== */

class PunchCardExhibit extends Exhibit {
  readonly id = 'punch-card';
  readonly knowledgeId = 'punch-card';
  readonly zone: ExhibitZone;
  readonly name = '打孔卡片';
  readonly years = '1890 年';

  private holes: boolean[][] = [];
  private cells: { mesh: THREE.Mesh; col: number; row: number }[] = [];
  private paperMat = new THREE.MeshStandardMaterial({ color: 0xead9b6, roughness: 0.9 });
  private holeMat = new THREE.MeshStandardMaterial({ color: 0x0a0d10, roughness: 0.6 });
  private readout: ReadoutHandle | null = null;
  private display = createScreenCanvas(512, 256);
  private readerLight: THREE.Mesh | null = null;
  private stepHoles = false;
  private stepRead = false;
  private readerScreen: THREE.Mesh | null = null;

  constructor(zone: ExhibitZone) {
    super();
    this.zone = zone;
    this.promptVerb = '按 E 亲手打一张 80 列卡片';
    this.focusHint = '点击卡片上的格子打孔或补齐 · 点击读取机读取卡片 · Esc 结束互动';
    this.interactRadius = 5.2;
  }

  protected build(_ctx: ExhibitContext): void {
    createPlinth(this.group, {
      w: 2.9,
      d: 1.8,
      h: 0.9,
      x: 0,
      z: 0,
      accent: ACCENT,
      title: '打孔卡片',
      subtitle: '1890 · 有孔为 1，无孔为 0',
      labelWidth: 1.3,
    });

    // 倾斜的大卡片
    const cardGroup = addGroup(this.group, [-0.55, 1.22, 0.15], [-0.55, 0.18, 0]);
    box(cardGroup, 2.25, 1.25, 0.05, MAT.blackMetal, [0, 0, -0.03]);
    const cardTex = makeTextTexture(1024, 576, (ctx, w, h) => {
      ctx.fillStyle = '#e7d6b0';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#b9a57c';
      ctx.lineWidth = 2;
      for (let c = 0; c <= 4; c++) {
        ctx.beginPath();
        ctx.moveTo(40 + c * 236, 16);
        ctx.lineTo(40 + c * 236, h - 16);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(90,70,40,0.22)';
      for (let r = 0; r <= 10; r++) {
        ctx.beginPath();
        ctx.moveTo(20, 40 + r * 49);
        ctx.lineTo(w - 20, 40 + r * 49);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(65,50,30,0.55)';
      ctx.font = `500 22px ${FONT_MONO}`;
      for (let i = 0; i < 4; i++) {
        ctx.fillText(`COL ${i + 1}`, 52 + i * 236, h - 34);
      }
      ctx.textAlign = 'right';
      ctx.fillText('HOLerITH CARD · 1890', w - 26, 32);
    });
    textPlane(cardGroup, cardTex, 2.15, 1.15, [0, 0, 0.01], [0, 0, 0]);
    this.pick(cardGroup);

    this.holes = Array.from({ length: 4 }, () => Array.from({ length: 10 }, () => false));
    for (let col = 0; col < 4; col++) {
      for (let row = 0; row < 10; row++) {
        const x = -0.81 + col * 0.54;
        const y = 0.43 - row * 0.095;
        const cell = new THREE.Mesh(
          new THREE.CircleGeometry(0.034, 16),
          this.paperMat,
        );
        cell.position.set(x, y, 0.04);
        cell.userData.col = col;
        cell.userData.row = row;
        cardGroup.add(cell);
        this.cells.push({ mesh: cell, col, row });
        this.pick(cell);
      }
    }

    // 读取机
    const reader = addGroup(this.group, [1.2, 0.9, 0.1]);
    box(reader, 1.05, 1.2, 0.9, new THREE.MeshStandardMaterial({ color: 0x3c4a50, roughness: 0.6, metalness: 0.4 }), [0, 0.6, 0]);
    box(reader, 0.95, 0.16, 0.02, MAT.blackMetal, [0, 0.9, 0.46]);
    box(reader, 0.82, 0.05, 0.04, new THREE.MeshStandardMaterial({ color: 0x9fb0b6, metalness: 0.7, roughness: 0.4 }), [0, 0.82, 0.46]);
    this.readerLight = sphere(reader, 0.05, MAT.ledAmber, [0.38, 1.14, 0.46], 10, 8);
    const readerScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.78, 0.38),
      new THREE.MeshBasicMaterial({ map: this.display.texture }),
    );
    readerScreen.position.set(0, 0.45, 0.46);
    reader.add(readerScreen);
    this.readerScreen = readerScreen;
    const readBtn = cyl(reader, 0.08, 0.09, 0.08, MAT.plasticGreen, [0, 1.18, 0.3], 16);
    readBtn.userData.read = true;
    this.pick(readBtn);
    const readPlate = makeTextTexture(512, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#f0e8d5';
      ctx.font = `600 44px ${FONT_CN}`;
      ctx.textAlign = 'center';
      ctx.fillText('读取卡片', w / 2, h / 2 + 14);
    });
    textPlane(reader, readPlate, 0.7, 0.18, [0, 0.92, 0.48], [0, 0, 0], true);
    this.drawDisplay([]);
    void this.readerScreen;
  }

  onFocus(): void {
    const ui = this.ctx.app.ui;
    ui.beginExperiment({
      title: '把数字打到卡片上',
      objective:
        '在 4 列卡片上分别打一个孔，每一列的孔位代表一个数字（0~9）。打完后把卡片送进读取机，看看机器读出了什么。',
      steps: ['在 4 列中各打一个孔', '读取卡片并查看解码结果'],
      hint: '有孔代表 1，无孔代表 0。每一列中，孔所在的行号就是这一列记录的十进制数字。',
    });
    this.readout = readoutGrid([]);
    ui.setMissionReadout(null);
    ui.getMissionControlsHost().appendChild(this.readout.el);
    ui.getMissionControlsHost().appendChild(
      buttonRow([
        miniButton('读取卡片', () => this.readCard(), { disabled: !this.anyHole() }),
        miniButton('清空卡片', () => this.clearCard()),
      ]),
    );
    ui.setMissionReset(() => this.clearCard());
    this.updateUI();
    this.ctx.app.audio.open();
  }

  onBlur(): void {
    this.readout = null;
  }

  private anyHole(): boolean {
    return this.holes.some((col) => col.some(Boolean));
  }

  private clearCard(): void {
    this.holes.forEach((col) => col.fill(false));
    this.paintCells();
    this.stepRead = false;
    this.stepHoles = false;
    this.drawDisplay([]);
    this.updateUI();
    this.ctx.app.audio.click();
  }

  private paintCells(): void {
    for (const cell of this.cells) {
      const punched = this.holes[cell.col][cell.row];
      cell.mesh.material = punched ? this.holeMat : this.paperMat;
      cell.mesh.position.z = punched ? 0.035 : 0.04;
    }
  }

  private toggleCell(col: number, row: number): void {
    this.holes[col][row] = !this.holes[col][row];
    this.paintCells();
    this.ctx.app.audio.click();
    if (this.holes.every((c) => c.some(Boolean))) {
      if (!this.stepHoles) {
        this.stepHoles = true;
        this.ctx.app.audio.step();
        this.ctx.app.ui.setMissionStatus('每一列都有孔了，现在把卡片送进读取机。', 'good');
      }
    } else {
      this.stepHoles = false;
    }
    this.updateUI();
  }

  private decode(): number[] {
    return this.holes.map((col) => {
      const idx = col.findIndex(Boolean);
      return idx;
    });
  }

  private readCard(): void {
    if (!this.anyHole()) return;
    this.stepRead = true;
    const digits = this.decode();
    this.drawDisplay(digits);
    this.ctx.app.audio.step();
    if (this.readerLight) {
      const mat = this.readerLight.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 3;
      window.setTimeout(() => {
        mat.emissiveIntensity = 0.8;
      }, 600);
    }
    this.ctx.app.ui.setMissionStatus('读取机正在逐行读取打孔卡片……', 'info');
    window.setTimeout(() => {
      const text = digits.every((d) => d >= 0) ? digits.join('') : '—';
      this.ctx.app.ui.setMissionFeedback(
        `<b>读取结果：${text}</b>打孔卡片把数据变成了一排"有孔 / 无孔"的图案，机器用探针或光电元件识别孔位。对早期计算机来说，一张卡片就是一条数据，一叠卡片就是一个程序。`,
        'good',
      );
      this.ctx.app.ui.setMissionStatus(`读取完成：${text}`, 'good');
      this.ctx.app.audio.success();
      this.drawDisplay(digits);
    }, 700);
    this.updateUI();
  }

  private updateUI(): void {
    if (!this.readout) return;
    const digits = this.decode();
    this.readout.update([
      { label: '卡片列', value: '4 列' },
      { label: '已打孔', value: `${this.cells.filter((c) => this.holes[c.col][c.row]).length} 个` },
      { label: '解码', value: digits.every((d) => d >= 0) ? digits.join('') : '——' },
    ]);
    this.ctx.app.ui.setMissionSteps([this.stepHoles, this.stepRead]);
    if (this.ctx.app.ui) {
      const buttons = this.ctx.app.ui.getMissionControlsHost().querySelectorAll<HTMLButtonElement>('button');
      if (buttons[0]) buttons[0].disabled = !this.anyHole() || !this.stepHoles;
    }
  }

  private drawDisplay(digits: number[]): void {
    const { ctx, canvas } = this.display;
    fillScreen(this.display, '#0c1114', true);
    drawPanelFrame(ctx, canvas.width, canvas.height, ACCENT, 'CARD READER · 读取机');
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.font = `500 22px ${FONT_CN}`;
    ctx.fillText('读出数字', 30, 94);
    ctx.fillStyle = '#f0e6d0';
    ctx.font = `700 92px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    const text = digits.length > 0 && digits.every((d) => d >= 0) ? digits.join(' ') : '— — — —';
    ctx.fillText(text, canvas.width / 2, 190);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.font = `400 18px ${FONT_CN}`;
    ctx.fillText('有孔 = 1 · 无孔 = 0 · 列内孔位 = 数字', canvas.width / 2, 232);
  }

  onPointerDown(_e: PointerEvent, info: PointerInfo): boolean {
    if (!info.hit) return false;
    const obj = info.hit.object;
    if (typeof obj.userData.col === 'number' && typeof obj.userData.row === 'number') {
      this.toggleCell(obj.userData.col, obj.userData.row);
      return true;
    }
    if (obj.userData.read) {
      this.readCard();
      return true;
    }
    return false;
  }

  debugSolve(): void {
    for (let col = 0; col < 4; col++) {
      this.holes[col][(col + 3) % 10] = true;
    }
    this.paintCells();
    this.stepHoles = true;
    this.readCard();
    this.stepRead = true;
    this.updateUI();
  }
}

/* ====================================================================== */
/* 4. 早期计算机机房                                                       */
/* ====================================================================== */

class MachineRoomExhibit extends Exhibit {
  readonly id = 'machine-room';
  readonly knowledgeId = 'machine-room';
  readonly zone: ExhibitZone;
  readonly name = '早期计算机机房';
  readonly years = '1951 年';

  private reels: THREE.Group[] = [];
  private loading = false;
  private loadTime = 0;
  private readout: ReadoutHandle | null = null;
  private oscilloscope = createScreenCanvas(512, 320);
  private scopeTime = 0;
  private statusLights: THREE.Mesh[] = [];
  private stepObserved = false;
  private stepLoaded = false;

  constructor(zone: ExhibitZone) {
    super();
    this.zone = zone;
    this.promptVerb = '按 E 走进早期机房，启动磁带机';
    this.focusHint = '观察磁带机、示波器与控制台 · 点击「装载程序」启动演示 · Esc 结束';
    this.interactRadius = 6.6;
  }

  protected build(_ctx: ExhibitContext): void {
    // 架空地板
    const floorTex = makeTextTexture(512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#2a3135';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(160,180,190,0.25)';
      ctx.lineWidth = 3;
      for (let i = 0; i <= 4; i++) {
        ctx.beginPath();
        ctx.moveTo((i * w) / 4, 0);
        ctx.lineTo((i * w) / 4, h);
        ctx.moveTo(0, (i * h) / 4);
        ctx.lineTo(w, (i * h) / 4);
        ctx.stroke();
      }
      for (let i = 0; i < 220; i++) {
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.beginPath();
        ctx.arc(Math.random() * w, Math.random() * h, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 3.4),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.82, metalness: 0.12 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0.055, 0.4);
    floor.receiveShadow = true;
    this.group.add(floor);

    // 两台磁带机
    for (let i = 0; i < 2; i++) {
      const drive = addGroup(this.group, [-1.2 + i * 1.35, 0, 0.3], [0, -0.15, 0]);
      box(drive, 1.15, 1.75, 0.75, new THREE.MeshStandardMaterial({
        color: 0x44545a,
        roughness: 0.55,
        metalness: 0.35,
      }), [0, 0.9, 0]);
      box(drive, 1.0, 0.55, 0.05, MAT.blackMetal, [0, 1.2, 0.39]);
      const reelGroup = addGroup(drive, [0, 1.2, 0.45]);
      for (let r = 0; r < 2; r++) {
        const reel = addGroup(reelGroup, [r === 0 ? -0.24 : 0.24, 0, 0]);
        const disc = cyl(reel, 0.2, 0.2, 0.05, MAT.steelDark, [0, 0, 0], 24, [Math.PI / 2, 0, 0]);
        disc.castShadow = true;
        for (let s = 0; s < 3; s++) {
          const spoke = box(reel, 0.36, 0.02, 0.02, MAT.steel, [0, 0, 0.03], [0, 0, (s / 3) * Math.PI]);
          spoke.castShadow = true;
        }
        cyl(reel, 0.07, 0.07, 0.08, MAT.brass, [0, 0, 0], 14, [Math.PI / 2, 0, 0]);
        this.reels.push(reel);
      }
      for (let k = 0; k < 3; k++) {
        const lamp = sphere(drive, 0.025, new THREE.MeshStandardMaterial({
          color: 0xffd0a0,
          emissive: 0xff8a3a,
          emissiveIntensity: 1,
          roughness: 0.4,
        }), [-0.3 + k * 0.3, 0.7, 0.4], 8, 6);
        this.statusLights.push(lamp);
      }
      // 画面板
      const label = makeTextTexture(512, 192, (ctx, w, h) => {
        ctx.fillStyle = '#121a1e';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = 'rgba(255,255,255,0.25)';
        ctx.strokeRect(4, 4, w - 8, h - 8);
        ctx.fillStyle = '#d8d2c2';
        ctx.font = `600 34px ${FONT_MONO}`;
        ctx.textAlign = 'center';
        ctx.fillText(`UNIVAC TAPE ${i + 1}`, w / 2, 82);
        ctx.fillStyle = ACCENT;
        ctx.font = `400 24px ${FONT_CN}`;
        ctx.fillText('磁带机 · 1951', w / 2, 132);
      });
      textPlane(drive, label, 0.85, 0.32, [0, 0.25, 0.4], [0, 0, 0], true);
    }

    // 控制台
    const consoleGrp = addGroup(this.group, [0.5, 0, 2.0], [0, 0.3, 0]);
    box(consoleGrp, 2.5, 0.9, 0.9, MAT.charcoal, [0, 0.45, 0]);
    const top = box(consoleGrp, 2.6, 0.08, 1.0, MAT.blackMetal, [0, 0.92, 0]);
    top.rotation.x = 0.14;
    // 示波器屏幕
    const scopeGroup = addGroup(consoleGrp, [-0.6, 1.25, 0.0], [-0.2, 0.1, 0]);
    box(scopeGroup, 0.95, 0.62, 0.08, MAT.blackMetal, [0, 0, 0]);
    textPlane(scopeGroup, this.oscilloscope.texture, 0.86, 0.54, [0, 0, 0.045], [0, 0, 0], false);
    // 按钮与灯
    for (let i = 0; i < 6; i++) {
      const x = 0.2 + (i % 3) * 0.3;
      const z = -0.2 + Math.floor(i / 3) * 0.35;
      const btn = cyl(consoleGrp, 0.045, 0.045, 0.06, i === 0 ? MAT.plasticGreen : MAT.blackPlastic, [x, 1.02, z], 12, [0, 0, 0], 'none');
      btn.userData.load = i === 0;
      this.pick(btn);
    }
    for (let i = 0; i < 8; i++) {
      sphere(consoleGrp, 0.022, i % 3 === 0 ? MAT.ledGreen : i % 3 === 1 ? MAT.ledAmber : MAT.ledRed, [0.2 + (i % 4) * 0.16, 0.99, 0.26 + Math.floor(i / 4) * 0.1], 7, 5);
    }
    const consoleLabel = makeTextTexture(768, 192, (ctx, w, h) => {
      ctx.fillStyle = '#10171b';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = ACCENT;
      ctx.strokeRect(6, 6, w - 12, h - 12);
      ctx.fillStyle = '#e8dfcc';
      ctx.font = `600 40px ${FONT_CN}`;
      ctx.textAlign = 'center';
      ctx.fillText('UNIVAC 操作控制台', w / 2, 78);
      ctx.fillStyle = 'rgba(255,255,255,0.42)';
      ctx.font = `400 24px ${FONT_CN}`;
      ctx.fillText('装载程序 · 监控运算 · 检查磁带', w / 2, 128);
    });
    textPlane(consoleGrp, consoleLabel, 1.6, 0.4, [0, 1.18, 0.52], [0.14, 0, 0], true);

    // 机械说明牌
    const info = makeTextTexture(1024, 512, (ctx, w, h) => {
      ctx.fillStyle = '#0b1114';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 3;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#f2e8d1';
      ctx.font = `600 56px ${FONT_CN}`;
      ctx.textAlign = 'center';
      ctx.fillText('第一代计算机机房', w / 2, 110);
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.font = `400 28px ${FONT_CN}`;
      ctx.fillText('1951 · UNIVAC I · 存储程序思想', w / 2, 168);
      ctx.fillStyle = ACCENT;
      ctx.font = `500 24px ${FONT_CN}`;
      ctx.fillText('磁带机存储数据，控制台监控运算', w / 2, 236);
      ctx.fillStyle = 'rgba(255,255,255,0.36)';
      ctx.font = `400 22px ${FONT_CN}`;
      ctx.fillText('机房需要恒温、防尘与专职操作员', w / 2, 288);
    });
    // 说明信息由聚焦面板呈现

    this.drawScope(0);
  }

  onFocus(): void {
    const ui = this.ctx.app.ui;
    ui.beginExperiment({
      title: '启动 1950 年代的机房',
      objective:
        '这是第一代电子计算机的机房：成排的磁带机、示波器、控制台与架空地板。观察设备，然后点击「装载程序」，让磁带机运转起来。',
      steps: ['观察磁带机与控制台', '装载一次程序，观察机房运转'],
      hint: '磁带机用磁带来存储数据与程序；存储程序思想让计算机可以自动执行指令，而不必每次重新接线。',
    });
    this.readout = readoutGrid([]);
    ui.setMissionReadout(null);
    ui.getMissionControlsHost().appendChild(this.readout.el);
    ui.getMissionControlsHost().appendChild(
      buttonRow([
        miniButton('装载程序', () => this.loadProgram()),
        miniButton('停止', () => {
          this.loading = false;
          this.ctx.app.audio.click();
          this.updateUI();
        }),
      ]),
    );
    ui.setMissionReset(() => {
      this.loading = false;
      this.loadTime = 0;
      this.updateUI();
    });
    this.updateUI();
    this.ctx.app.audio.open();
  }

  onBlur(): void {
    this.readout = null;
    this.loading = false;
  }

  private loadProgram(): void {
    this.loading = true;
    this.loadTime = 0;
    this.stepObserved = true;
    this.ctx.app.audio.step();
    this.ctx.app.ui.setMissionStatus('程序已装入磁带机，开始读取……观察指示灯与示波器。', 'info');
  }

  private updateUI(): void {
    if (!this.readout) return;
    this.readout.update([
      { label: '机房状态', value: this.loading ? '运转中' : '待机', accent: this.loading },
      { label: '存储方式', value: '磁带' },
      { label: '架构', value: '存储程序' },
    ]);
    this.ctx.app.ui.setMissionSteps([this.stepObserved, this.stepLoaded]);
  }

  private drawScope(t: number): void {
    const { ctx, canvas } = this.oscilloscope;
    fillScreen(this.oscilloscope, '#04110a', true);
    ctx.strokeStyle = 'rgba(126,255,160,0.18)';
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(0, (i * canvas.height) / 8);
      ctx.lineTo(canvas.width, (i * canvas.height) / 8);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo((i * canvas.width) / 8, 0);
      ctx.lineTo((i * canvas.width) / 8, canvas.height);
      ctx.stroke();
    }
    ctx.strokeStyle = '#7dffa2';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    const amp = this.loading ? 46 : 14;
    const freq = this.loading ? 0.09 : 0.03;
    for (let x = 0; x < canvas.width; x += 2) {
      const y =
        canvas.height / 2 +
        Math.sin(x * freq + t * 2.4) * amp +
        Math.sin(x * freq * 3.7 + t * 3.1) * amp * 0.25;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.fillStyle = 'rgba(125,255,162,0.7)';
    ctx.font = `500 18px ${FONT_MONO}`;
    ctx.fillText(this.loading ? 'EXECUTING PROGRAM' : 'READY', 20, 28);
    this.oscilloscope.markDirty();
  }

  update(dt: number, elapsed: number): void {
    const speed = this.loading ? 7 : 0.5;
    this.reels.forEach((reel, i) => {
      reel.rotation.z += dt * speed * (i % 2 === 0 ? 1 : -1);
    });
    this.statusLights.forEach((lamp, i) => {
      const mat = lamp.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = this.loading
        ? 1.8 + Math.sin(elapsed * 12 + i * 1.7) * 1.4
        : 0.6 + Math.sin(elapsed * 2 + i) * 0.3;
    });
    this.scopeTime += dt;
    if (this.scopeTime > 0.1) {
      this.scopeTime = 0;
      this.drawScope(elapsed);
    }
    if (this.loading) {
      this.loadTime += dt;
      if (this.loadTime > 3.2) {
        this.loading = false;
        this.stepLoaded = true;
        this.updateUI();
        this.ctx.app.audio.success();
        this.ctx.app.ui.setMissionFeedback(
          '<b>程序装载完成</b>磁带转动、指示灯闪烁、示波器显示波形——这就是 1950 年代机房的日常。EDVAC 报告提出的「存储程序」思想，让指令和数据都存放在机器里，计算机可以自动按顺序执行。',
          'good',
        );
        this.ctx.app.ui.setMissionStatus('程序装载完成，机房恢复待机。', 'good');
      }
    }
  }

  onPointerDown(_e: PointerEvent, info: PointerInfo): boolean {
    if (!info.hit) return false;
    if (info.hit.object.userData.load) {
      this.loadProgram();
      return true;
    }
    return false;
  }

  debugSolve(): void {
    this.stepObserved = true;
    this.stepLoaded = true;
    this.loading = false;
    this.updateUI();
  }
}

/* ====================================================================== */
/* 展区搭建                                                               */
/* ====================================================================== */

export function buildZoneElectronic(app: MuseumApp): void {
  const zone = ZONE_BY_ID.electronic;
  const b = new ZoneBuilder(app, zone);

  const eniac = new ENIACExhibit(zone);
  b.addExhibit(eniac, {
    pos: [0, 31.0],
    ry: Math.PI,
    focusPos: [0, 2.18, 24.9],
    focusTarget: [0, 1.56, 29.0],
    fov: 54,
    interactRadius: 6.8,
  });
  eniac.markerLocalOffset.set(0, 0, 2.6);
  b.addCollider(0, 31.0, 4.2, 1.0);
  b.addCollider(0, 28.9, 1.6, 0.7);

  const tube = new VacuumTubeExhibit(zone);
  b.addExhibit(tube, {
    pos: [-8.6, 24.4],
    ry: Math.PI,
    focusPos: [-8.6, 2.35, 21.4],
    focusTarget: [-8.6, 1.35, 24.5],
    fov: 52,
    orbit: true,
    interactRadius: 5.0,
  });
  b.addCollider(-8.6, 24.4, 1.3, 0.9);

  const card = new PunchCardExhibit(zone);
  b.addExhibit(card, {
    pos: [8.6, 24.4],
    ry: Math.PI,
    focusPos: [8.6, 2.4, 21.5],
    focusTarget: [8.6, 1.15, 24.4],
    fov: 54,
    interactRadius: 5.2,
  });
  b.addCollider(8.6, 24.4, 1.55, 0.95);

  const room = new MachineRoomExhibit(zone);
  b.addExhibit(room, {
    pos: [-9.5, 30.6],
    ry: Math.PI + 0.4,
    focusPos: [-6.6, 2.0, 26.6],
    focusTarget: [-9.2, 1.2, 30.4],
    fov: 54,
    orbit: true,
    interactRadius: 6.2,
  });
  room.markerLocalOffset.set(1.2, 0, 1.2);
  b.addCollider(-9.5, 30.6, 2.9, 1.9);

  // 长凳与说明牌：长凳放到侧边，别挡住进入展厅后的中央参观动线
  createBench(b.group, { x: -4.8, z: 21.9, ry: 0, length: 3.0 });
  b.addCollider(-4.8, 21.9, 1.6, 0.45);
  createInfoStand(b.group, {
    x: 5.4,
    z: 21.5,
    ry: Math.PI + 0.4,
    width: 1.05,
    title: '电子计算机的诞生',
    body: '1946 年，ENIAC 用一万八千支真空管点亮了电子计算的时代。插线、开关、磁带和成排的机柜，构成了计算机最初的模样。',
    accent: '#4fa3a5',
  });
  b.addCircleCollider(5.4, 21.5, 0.5);

  // 地面标识
  for (const [x, z, r] of [
    [0, 29.5, 3.4],
    [-8.6, 24.4, 2.0],
    [8.6, 24.4, 2.0],
    [-9.5, 30.6, 2.6],
  ] as const) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(r, r + 0.05, 64),
      new THREE.MeshBasicMaterial({
        color: 0x4fa3a5,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.018, z);
    b.group.add(ring);
  }

  // 顶部斜拉线缆装饰
  for (let i = 0; i < 5; i++) {
    cableBetween(
      b.group,
      new THREE.Vector3(-5.5 + i * 2.6, 8.1, 21.5),
      new THREE.Vector3(-4.5 + i * 2.2, 6.8, 24.0),
      1.2,
      0.02,
      MAT.cable,
      16,
    );
  }

  // 大写的 1946 墙面字
  const yearTex = createCanvas(1024, 320);
  const yctx = yearTex.ctx;
  yctx.clearRect(0, 0, 1024, 320);
  yctx.textAlign = 'center';
  yctx.fillStyle = 'rgba(255,180,92,0.55)';
  yctx.font = `700 190px ${FONT_DISPLAY}`;
  yctx.fillText('1946', 512, 218);
  yctx.fillStyle = 'rgba(255,255,255,0.32)';
  yctx.font = `500 34px ${FONT_CN}`;
  yctx.fillText('第一台通用电子数字计算机 ENIAC 诞生', 512, 282);
  yearTex.texture.needsUpdate = true;
  const yearPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(5.4, 1.7),
    new THREE.MeshBasicMaterial({ map: yearTex.texture, transparent: true, depthWrite: false }),
  );
  yearPlane.position.set(0, 6.0, 33.1);
  yearPlane.rotation.y = Math.PI;
  b.group.add(yearPlane);

  // 帮助提示（低矮的标牌）
  createLabelPlate(b.group, {
    x: 0,
    y: 6.9,
    z: 22.0,
    width: 3.4,
    title: '机房重地 · 请勿触碰',
    subtitle: '点击展品进入互动视角',
    accent: '#4fa3a5',
    dark: true,
    heightRatio: 0.28,
  });

  // 防止未使用 import 被误删
  void TUBE_GLOW;
  void plane;
  void tubeBetween;
  void glowSprite;
  void escapeHtml;
  void clamp;
  void hintBox;
}
