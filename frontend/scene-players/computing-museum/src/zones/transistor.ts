import * as THREE from 'three';
import type { ExhibitContext, ExhibitDemonstration, PointerInfo } from '../core/Exhibit';
import { Exhibit } from '../core/Exhibit';
import { CINEMA_VOICE } from '../content/cinemaVoice';
import { ZoneBuilder } from '../core/ZoneBuilder';
import type { MuseumApp } from '../app';
import { ZONE_BY_ID, type ExhibitZone } from '../world/layout';
import {
  FONT_CN,
  FONT_DISPLAY,
  FONT_MONO,
  createCanvas,
  makeCircuitTexture,
  makeGlowSpriteTexture,
} from '../world/textures';
import {
  MAT,
  addGroup,
  box,
  createBench,
  createInfoStand,
  createPlinth,
  cyl,
  gearGeometry,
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
  segmented,
  slider,
  type ReadoutHandle,
  type SliderHandle,
} from './common';

const ACCENT = '#3d9bd1';
const GOOD = '#2f8f62';

/* ====================================================================== */
/* 1. 晶体管                                                               */
/* ====================================================================== */

class TransistorExhibit extends Exhibit {
  readonly id = 'transistor';
  readonly knowledgeId = 'transistor';
  readonly zone: ExhibitZone;
  readonly name = '晶体管';
  readonly years = '1947 年';

  private baseCurrent = 0;
  private slider: SliderHandle | null = null;
  private readout: ReadoutHandle | null = null;
  private particles: THREE.Mesh[] = [];
  private lamp: THREE.Mesh | null = null;
  private bitScreen = createScreenCanvas(384, 256);
  private channelMat: THREE.MeshStandardMaterial | null = null;
  private stepOn = false;
  private stepOff = false;
  private gateGlow: THREE.Mesh | null = null;

  constructor(zone: ExhibitZone) {
    super();
    this.zone = zone;
    this.promptVerb = '按 E 观察电流在晶体管中的放大';
    this.focusHint = '拖动滑块调整基极电流 · 观察电子流与灯泡 · 拖动环绕观察结构';
    this.interactRadius = 5.2;
  }

  protected build(_ctx: ExhibitContext): void {
    createPlinth(this.group, {
      w: 2.8,
      d: 1.8,
      h: 0.9,
      x: 0,
      z: 0,
      accent: ACCENT,
      title: '晶体管',
      subtitle: '1947 · 用小电流控制大电流',
      labelWidth: 1.4,
    });

    const base = addGroup(this.group, [0, 0.98, 0]);
    // 电路板
    box(base, 2.4, 0.08, 1.5, new THREE.MeshStandardMaterial({
      color: 0x14382b,
      roughness: 0.6,
      metalness: 0.1,
      map: makeCircuitTexture('#12352a', '#71e0a8'),
    }), [0, 0.04, 0]);
    // 电池与电阻
    box(base, 0.34, 0.16, 0.2, MAT.blackPlastic, [-0.95, 0.16, 0.5]);
    box(base, 0.34, 0.04, 0.2, MAT.plasticRed, [-0.95, 0.25, 0.5]);
    for (let i = 0; i < 3; i++) {
      box(base, 0.22, 0.06, 0.09, MAT.beige, [-0.5 + i * 0.27, 0.13, 0.5]);
    }
    // 导线
    tubeBetween(base, new THREE.Vector3(-0.8, 0.2, 0.5), new THREE.Vector3(-0.25, 0.2, 0.5), 0.012, MAT.cable);
    tubeBetween(base, new THREE.Vector3(0.4, 0.2, 0.5), new THREE.Vector3(0.95, 0.2, 0.5), 0.012, MAT.cable);

    // 灯泡
    const lampGroup = addGroup(base, [0.93, 0.2, 0.5]);
    cyl(lampGroup, 0.06, 0.08, 0.08, MAT.steelDark, [0, 0.04, 0], 12);
    this.lamp = sphere(lampGroup, 0.11, new THREE.MeshStandardMaterial({
      color: 0xffe7b0,
      emissive: 0xffc040,
      emissiveIntensity: 0.05,
      roughness: 0.25,
      transparent: true,
      opacity: 0.9,
    }), [0, 0.2, 0], 16, 12);

    // 放大的晶体管截面（三层半导体）
    const model = addGroup(base, [0, 0.78, -0.15], [0, 0.25, 0]);
    box(model, 1.9, 0.16, 1.0, new THREE.MeshStandardMaterial({ color: 0x8aa3b8, roughness: 0.42, metalness: 0.2 }), [0, 0.1, 0]);
    box(model, 0.46, 0.46, 0.86, new THREE.MeshStandardMaterial({ color: 0x4f7da6, roughness: 0.4, metalness: 0.25 }), [-0.7, 0.4, 0]);
    box(model, 0.46, 0.46, 0.86, new THREE.MeshStandardMaterial({ color: 0x4f7da6, roughness: 0.4, metalness: 0.25 }), [0.7, 0.4, 0]);
    const channel = box(model, 0.5, 0.06, 0.7, new THREE.MeshStandardMaterial({
      color: 0x5fa8d8,
      emissive: 0x2c7ab8,
      emissiveIntensity: 0.12,
      roughness: 0.35,
      metalness: 0.3,
      transparent: true,
      opacity: 0.8,
    }), [0, 0.2, 0]);
    this.channelMat = channel.material as THREE.MeshStandardMaterial;
    // 端子
    for (const spec of [
      { x: -0.7, label: 'E 发射极' },
      { x: 0.7, label: 'C 集电极' },
      { x: 0, label: 'B 基极' },
    ]) {
      const term = cyl(model, 0.04, 0.04, 0.55, MAT.brass, [spec.x, 0.75, 0], 10);
      term.castShadow = true;
      box(model, 0.16, 0.06, 0.16, MAT.steel, [spec.x, 0.5, 0]);
      const labelTex = makeTextTexture(512, 160, (ctx, w, h) => {
        ctx.fillStyle = '#0c1218';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = ACCENT;
        ctx.strokeRect(4, 4, w - 8, h - 8);
        ctx.fillStyle = '#eef4fa';
        ctx.font = `600 64px ${FONT_CN}`;
        ctx.textAlign = 'center';
        ctx.fillText(spec.label, w / 2, h / 2 + 22);
      });
      textPlane(model, labelTex, 0.8, 0.25, [spec.x, 1.1, 0], [0, 0, 0], true);
      this.pick(term);
      term.userData.terminal = spec.label;
    }

    // 电子流粒子
    const eMat = new THREE.MeshBasicMaterial({ color: 0x9fe3ff });
    for (let i = 0; i < 28; i++) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 5), eMat);
      p.userData.offset = Math.random();
      p.userData.side = (Math.random() - 0.5) * 0.5;
      p.position.set(-0.65, 0.3 + Math.random() * 0.1, -0.2 + Math.random() * 0.4);
      model.add(p);
      this.particles.push(p);
    }

    // 状态屏
    const screen = addGroup(this.group, [1.35, 1.72, 0.42], [0.08, -0.18, 0]);
    box(screen, 0.98, 0.56, 0.06, MAT.charcoal, [0, 0, -0.03]);
    textPlane(screen, this.bitScreen.texture, 0.9, 0.48, [0, 0, 0.01], [0, 0, 0], false);
    const label = makeTextTexture(768, 256, (ctx, w, h) => {
      ctx.fillStyle = '#0b1116';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = ACCENT;
      ctx.strokeRect(6, 6, w - 12, h - 12);
      ctx.fillStyle = '#f0e8d5';
      ctx.textAlign = 'center';
      ctx.font = `600 48px ${FONT_CN}`;
      ctx.fillText('晶体管 = 电子开关', w / 2, 96);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.font = `400 26px ${FONT_CN}`;
      ctx.fillText('基极的小电流，控制集电极的大电流', w / 2, 154);
      ctx.fillStyle = ACCENT;
      ctx.font = `500 22px ${FONT_MONO}`;
      ctx.fillText('1947 · BELL LABS', w / 2, 204);
    });
    // 说明信息由聚焦面板与知识卡呈现

    void this.gateGlow;
    this.drawScreen();
  }

  onFocus(): void {
    const ui = this.ctx.app.ui;
    ui.beginExperiment({
      title: '用基极电流打开电子开关',
      objective:
        '把晶体管想象成一个由小电流控制的阀门：基极电流很小时，发射极与集电极之间几乎不导电（0）；基极电流超过门槛后，电流可以通过，灯泡亮起（1）。',
      steps: ['调大基极电流，让晶体管导通（灯泡亮起）', '把基极电流调小，让晶体管截止（灯泡熄灭）'],
      hint: '滑块超过约 30μA 时，电子流会突然增大。这个"门槛"正是数字电路中 0 与 1 的来源。',
    });
    this.readout = readoutGrid([]);
    ui.setMissionReadout(null);
    this.slider = slider({
      label: '基极电流',
      min: 0,
      max: 100,
      step: 1,
      value: this.baseCurrent,
      format: (v) => `${v} μA`,
      onChange: (v) => {
        this.baseCurrent = v;
        this.checkSteps();
        this.updateUI();
      },
    });
    ui.getMissionControlsHost().appendChild(this.readout.el);
    ui.getMissionControlsHost().appendChild(this.slider.el);
    ui.getMissionControlsHost().appendChild(
      buttonRow([
        miniButton('把电流调到 80μA', () => this.slider?.set(80)),
        miniButton('把电流调回 0', () => this.slider?.set(0)),
      ]),
    );
    this.updateUI();
    this.ctx.app.audio.open();
  }

  onBlur(): void {
    this.readout = null;
    this.slider = null;
  }

  private conducting(): boolean {
    return this.baseCurrent >= 30;
  }

  private checkSteps(): void {
    if (this.conducting() && !this.stepOn) {
      this.stepOn = true;
      this.ctx.app.audio.step();
      this.ctx.app.ui.setMissionStatus('晶体管导通了：基极小电流放大了集电极电流，灯泡亮起。', 'good');
    }
    if (!this.conducting() && this.currentOnAnytime) {
      if (this.stepOn && !this.stepOff) {
        this.stepOff = true;
        this.ctx.app.audio.step();
        this.ctx.app.ui.setMissionStatus('晶体管又回到截止状态：这就是一个完整的电子开关。', 'good');
      }
    }
    if (this.stepOn && this.stepOff) {
      this.ctx.app.ui.setMissionFeedback(
        '<b>晶体管的核心：用小电流控制大电流</b>你刚刚完成了一个由电信号控制的开关。把数以亿计的晶体管集成到一块芯片上，就得到了现代处理器——这也解释了计算机为什么能越来越小、越来越快。',
        'good',
      );
      this.ctx.app.ui.setMissionStatus('导通与截止都已观察：晶体管就是数字世界的开关。', 'good');
    }
  }

  private currentOnAnytime = false;

  private updateUI(): void {
    const on = this.conducting();
    if (on) this.currentOnAnytime = true;
    if (this.readout) {
      this.readout.update([
        { label: '基极电流', value: `${this.baseCurrent}μA` },
        { label: '集电极电流', value: on ? `${(this.baseCurrent * 0.65).toFixed(0)}mA` : '≈0mA', accent: on },
        { label: '状态', value: on ? '导通 1' : '截止 0' },
      ]);
    }
    this.ctx.app.ui.setMissionSteps([this.stepOn, this.stepOff]);
    if (this.lamp) {
      const mat = this.lamp.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = on ? 3.2 : 0.04;
      mat.opacity = on ? 1 : 0.55;
    }
    if (this.channelMat) {
      this.channelMat.emissiveIntensity = on ? 2.2 : 0.1;
      this.channelMat.color.setHex(on ? 0x8fe0ff : 0x5a7488);
    }
    this.particles.forEach((p) => {
      p.visible = on;
    });
    this.drawScreen();
  }

  private drawScreen(): void {
    const { ctx, canvas } = this.bitScreen;
    fillScreen(this.bitScreen, '#051019', true);
    drawPanelFrame(ctx, canvas.width, canvas.height, ACCENT, 'TRANSISTOR · SWITCH');
    ctx.textAlign = 'center';
    ctx.fillStyle = this.conducting() ? '#8ff0b5' : 'rgba(255,255,255,0.4)';
    ctx.font = `700 150px ${FONT_DISPLAY}`;
    ctx.fillText(this.conducting() ? '1' : '0', canvas.width / 2, 170);
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = `500 24px ${FONT_CN}`;
    ctx.fillText(this.conducting() ? '导通 · 灯泡亮起' : '截止 · 灯泡熄灭', canvas.width / 2, 218);
    this.bitScreen.markDirty();
  }

  update(dt: number, elapsed: number): void {
    const on = this.conducting();
    if (!on) return;
    this.particles.forEach((p, i) => {
      const t = (elapsed * 0.45 + (p.userData.offset as number)) % 1;
      p.position.x = -0.7 + t * 1.4;
      p.position.y = 0.28 + Math.sin(t * Math.PI) * 0.12;
      p.position.z = (p.userData.side as number) * 0.6;
    });
    void i0();
    void dt;
  }

  onPointerDown(_e: PointerEvent, info: PointerInfo): boolean {
    if (!info.hit) return false;
    const label = info.hit.object.userData.terminal;
    if (typeof label === 'string') {
      this.ctx.app.ui.setMissionStatus(
        `${label}：晶体管有三个端子。发射极发射电子，基极用很小的电流控制，集电极收集并输出放大的电流。`,
        'info',
      );
      return true;
    }
    return false;
  }

  debugSolve(): void {
    this.baseCurrent = 80;
    this.updateUI();
    this.checkSteps();
    this.baseCurrent = 0;
    this.updateUI();
    this.checkSteps();
  }
}

function i0(): void {
  /* noop */
}

/* ====================================================================== */
/* 2. 集成电路                                                             */
/* ====================================================================== */

class ICExhibit extends Exhibit {
  readonly id = 'integrated-circuit';
  readonly knowledgeId = 'integrated-circuit';
  readonly zone: ExhibitZone;
  readonly name = '集成电路';
  readonly years = '1958 — 1971 年';

  private readout: ReadoutHandle | null = null;
  private display = createScreenCanvas(640, 512);
  private visited = new Set<string>();
  private stages = [
    { key: 'ic', year: '1958', label: '第一块集成电路', count: 6, text: '基尔比在一块锗片上做出几个元件，证明"整块电路"可行。' },
    { key: 'cpu', year: '1971', label: 'Intel 4004', count: 2300, text: '第一颗商用微处理器，把运算与控制电路装进一颗芯片。' },
    { key: 'modern', year: '今天', label: '现代芯片', count: 20000000000, text: '指甲盖大小的芯片集成数百亿个晶体管。' },
  ];
  private stageIndex = 0;
  private blocks: { key: string; label: string; desc: string; mesh: THREE.Mesh }[] = [];
  private barScreen: THREE.Mesh | null = null;

  constructor(zone: ExhibitZone) {
    super();
    this.zone = zone;
    this.promptVerb = '按 E 看看芯片里有什么';
    this.focusHint = '点击芯片上的功能区域 · 点击按钮切换集成度阶段 · 拖动环绕观察';
    this.interactRadius = 5.0;
  }

  protected build(_ctx: ExhibitContext): void {
    createPlinth(this.group, {
      w: 2.7,
      d: 1.9,
      h: 0.9,
      x: 0,
      z: 0,
      accent: ACCENT,
      title: '集成电路',
      subtitle: '1958 · 把电路装进硅片',
      labelWidth: 1.35,
    });

    const board = addGroup(this.group, [0, 0.98, 0]);
    // 封装
    box(board, 1.6, 0.16, 1.6, new THREE.MeshStandardMaterial({ color: 0x1b2228, roughness: 0.7 }), [0, 0.08, 0]);
    box(board, 1.3, 0.05, 1.3, new THREE.MeshStandardMaterial({ color: 0x2d3a44, roughness: 0.5, metalness: 0.35 }), [0, 0.18, 0]);
    // 引脚
    for (let i = 0; i < 8; i++) {
      const z = -0.6 + i * 0.17;
      box(board, 0.28, 0.03, 0.06, MAT.gold, [-0.92, 0.08, z], [0, 0, 0], 'none');
      box(board, 0.28, 0.03, 0.06, MAT.gold, [0.92, 0.08, z], [0, 0, 0], 'none');
      box(board, 0.06, 0.03, 0.28, MAT.gold, [z, 0.08, -0.92], [0, 0, 0], 'none');
      box(board, 0.06, 0.03, 0.28, MAT.gold, [z, 0.08, 0.92], [0, 0, 0], 'none');
    }
    // 硅片
    const dieTex = makeCircuitTexture('#1b3f2c', '#79e0ae');
    dieTex.repeat.set(2, 2);
    const die = box(board, 1.06, 0.07, 1.06, new THREE.MeshStandardMaterial({
      color: 0x8fa6b8,
      map: dieTex,
      roughness: 0.28,
      metalness: 0.65,
      emissive: 0x173e2b,
      emissiveIntensity: 0.35,
    }), [0, 0.24, 0]);
    die.castShadow = true;
    // 键合金线
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const start = new THREE.Vector3(Math.cos(a) * 0.42, 0.28, Math.sin(a) * 0.42);
      const end = new THREE.Vector3(Math.cos(a) * 0.72, 0.23, Math.sin(a) * 0.72);
      tubeBetween(board, start, end, 0.006, MAT.gold, 4);
    }

    // 芯片功能区
    const regions = [
      { key: 'logic', label: '逻辑运算区', desc: '由无数晶体管组成的逻辑门，负责加减、比较与判断。', x: -0.3, z: -0.28, color: 0x5fa8d8 },
      { key: 'memory', label: '存储区', desc: '高速缓存把常用数据放在离运算单元最近的地方。', x: 0.3, z: -0.28, color: 0xd1a85a },
      { key: 'io', label: '输入输出区', desc: '把芯片内部的结果送到外部设备，把外部数据读进来。', x: -0.3, z: 0.3, color: 0x8f7ed1 },
      { key: 'control', label: '控制区', desc: '时钟和控制信号让所有单元按节拍协同工作。', x: 0.3, z: 0.3, color: 0x7ad19a },
    ];
    for (const r of regions) {
      const mesh = box(board, 0.42, 0.03, 0.3, new THREE.MeshStandardMaterial({
        color: r.color,
        emissive: r.color,
        emissiveIntensity: 0.3,
        roughness: 0.4,
        metalness: 0.4,
      }), [r.x, 0.285, r.z], [0, 0, 0], 'none');
      mesh.userData.region = r.key;
      this.pick(mesh);
      this.blocks.push({ key: r.key, label: r.label, desc: r.desc, mesh });
    }
    // 芯片标志
    const logo = makeTextTexture(512, 128, (ctx, w, h) => {
      ctx.fillStyle = 'rgba(226,191,116,0.9)';
      ctx.font = `600 40px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText('CIVILIZATION CHIP', w / 2, h / 2 + 14);
    });
    textPlane(board, logo, 0.7, 0.17, [0, 0.29, 0.62], [-Math.PI / 2, 0, Math.PI / 2], true);

    // 大屏幕：集成度示意
    const screen = addGroup(this.group, [0, 1.95, 0.35], [0.1, 0, 0]);
    box(screen, 2.35, 1.5, 0.08, MAT.blackMetal, [0, 0, -0.03]);
    this.barScreen = textPlane(screen, this.display.texture, 2.2, 1.35, [0, 0, 0.02], [0, 0, 0], false);
    for (const sx of [-1, 1]) {
      box(screen, 0.05, 1.6, 0.05, MAT.steelDark, [sx * 1.0, -1.0, -0.1], [0, 0, 0], 'none');
    }
    this.drawDisplay();

    // 说明牌
    const info = makeTextTexture(1024, 512, (ctx, w, h) => {
      ctx.fillStyle = '#0b1114';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 3;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#f2e8d1';
      ctx.font = `600 56px ${FONT_CN}`;
      ctx.textAlign = 'center';
      ctx.fillText('集成电路', w / 2, 110);
      ctx.fillStyle = ACCENT;
      ctx.font = `500 28px ${FONT_MONO}`;
      ctx.fillText('1958 · JACK KILBY / ROBERT NOYCE', w / 2, 168);
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.font = `400 26px ${FONT_CN}`;
      ctx.fillText('把电阻、电容和晶体管做在同一块硅片上', w / 2, 234);
      ctx.fillStyle = 'rgba(255,255,255,0.36)';
      ctx.font = `400 22px ${FONT_CN}`;
      ctx.fillText('点击芯片上的发光区域，看看各个功能区在做什么', w / 2, 292);
    });
    // 说明信息由聚焦面板呈现
  }

  onFocus(): void {
    const ui = this.ctx.app.ui;
    ui.beginExperiment({
      title: '拆解一颗芯片',
      objective:
        '芯片不是一个"黑盒子"。点击芯片上的四个功能区域，看看逻辑运算、存储、输入输出和控制单元分别在做什么；再切换三个年代，观察集成度如何增长。',
      steps: ['观察芯片的四个功能区', '切换三个集成度阶段'],
      hint: '1958 年第一块集成电路只有几个元件，1971 年的 4004 有约 2300 个晶体管，今天的芯片已经有数百亿个。',
    });
    this.readout = readoutGrid([]);
    ui.setMissionReadout(null);
    ui.getMissionControlsHost().appendChild(this.readout.el);
    ui.getMissionControlsHost().appendChild(
      buttonRow(this.stages.map((stage, i) =>
        miniButton(stage.year, () => this.selectStage(i), { active: i === this.stageIndex }),
      )),
    );
    ui.getMissionControlsHost().appendChild(
      buttonRow([
        miniButton('看所有功能区', () => {
          this.blocks.forEach((b) => this.visitBlock(b.key, false));
          this.updateUI();
        }),
        miniButton('重置观察', () => {
          this.visited.clear();
          this.blocks.forEach((b) => {
            const mat = b.mesh.material as THREE.MeshStandardMaterial;
            mat.emissiveIntensity = 0.3;
          });
          this.updateUI();
        }),
      ]),
    );
    this.updateUI();
    this.ctx.app.audio.open();
  }

  onBlur(): void {
    this.readout = null;
  }

  private visitBlock(key: string, announce = true): void {
    const block = this.blocks.find((b) => b.key === key);
    if (!block) return;
    const first = !this.visited.has(key);
    this.visited.add(key);
    this.blocks.forEach((b) => {
      const mat = b.mesh.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = b === block ? 2.6 : 0.3;
    });
    if (first && announce) {
      this.ctx.app.audio.step();
      this.ctx.app.ui.setMissionStatus(`${block.label}：${block.desc}`, 'info');
    }
    this.updateUI();
  }

  private selectStage(index: number): void {
    this.stageIndex = index;
    this.ctx.app.audio.click();
    this.drawDisplay();
    this.updateUI();
  }

  private updateUI(): void {
    if (!this.readout) return;
    const stage = this.stages[this.stageIndex];
    this.readout.update([
      { label: '已观察功能区', value: `${this.visited.size}/4`, accent: this.visited.size >= 4 },
      { label: '当前阶段', value: stage.year },
      { label: '晶体管数量', value: stage.count >= 1e8 ? '数百亿' : stage.count.toLocaleString() },
    ]);
    this.ctx.app.ui.setMissionSteps([this.visited.size >= 4, this.stageIndex !== 0]);
    if (this.visited.size >= 4) {
      this.ctx.app.ui.setMissionStatus('四个功能区都观察到了：一颗芯片就是一座微缩的计算城市。', 'good');
    }
  }

  private drawDisplay(): void {
    const { ctx, canvas } = this.display;
    fillScreen(this.display, '#081116', true);
    drawPanelFrame(ctx, canvas.width, canvas.height, ACCENT, 'INTEGRATION · 集成度');
    const stage = this.stages[this.stageIndex];
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f2ead8';
    ctx.font = `700 72px ${FONT_DISPLAY}`;
    ctx.fillText(stage.year, 34, 132);
    ctx.fillStyle = ACCENT;
    ctx.font = `600 34px ${FONT_CN}`;
    ctx.fillText(stage.label, 34, 184);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = `400 22px ${FONT_CN}`;
    ctx.fillText('晶体管数量', 34, 250);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f2ead8';
    ctx.font = `700 46px ${FONT_MONO}`;
    ctx.fillText(stage.count >= 1e8 ? '数百亿' : stage.count.toLocaleString(), canvas.width - 34, 258);
    // 对数柱
    const bars = this.stages;
    const maxLog = Math.log10(2e10);
    const baseY = 430;
    const bw = 88;
    ctx.textAlign = 'center';
    bars.forEach((b, i) => {
      const x = 64 + i * 150;
      const h = clamp((Math.log10(b.count) / maxLog) * 200, 4, 200);
      ctx.fillStyle = i === this.stageIndex ? ACCENT : 'rgba(255,255,255,0.18)';
      ctx.fillRect(x, baseY - h, bw, h);
      ctx.fillStyle = i === this.stageIndex ? '#f2ead8' : 'rgba(255,255,255,0.4)';
      ctx.font = `500 20px ${FONT_MONO}`;
      ctx.fillText(b.year, x + bw / 2, baseY + 26);
    });
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.font = `400 18px ${FONT_CN}`;
    ctx.textAlign = 'left';
    ctx.fillText('对数刻度：每一格都意味着数量级的变化', 34, 500);
    this.display.markDirty();
    void this.barScreen;
  }

  onPointerDown(_e: PointerEvent, info: PointerInfo): boolean {
    if (!info.hit) return false;
    const key = info.hit.object.userData.region;
    if (typeof key === 'string') {
      this.visitBlock(key);
      return true;
    }
    return false;
  }

  debugSolve(): void {
    this.blocks.forEach((b) => this.visitBlock(b.key, false));
    this.stageIndex = 2;
    this.drawDisplay();
    this.updateUI();
  }
}

/* ====================================================================== */
/* 3. 尺寸对比                                                             */
/* ====================================================================== */

class ScaleCompareExhibit extends Exhibit {
  readonly id = 'scale-compare';
  readonly knowledgeId = 'scale-compare';
  readonly zone: ExhibitZone;
  readonly name = '尺度的故事';
  readonly years = '1946 — 今天';

  private readout: ReadoutHandle | null = null;
  private display = createScreenCanvas(768, 384);
  private stageIndex = 0;
  private ring: THREE.Mesh | null = null;
  private smoothX = -1.6;
  private targets = [-1.6, -0.53, 0.53, 1.6];
  private models: THREE.Group[] = [];

  constructor(zone: ExhibitZone) {
    super();
    this.zone = zone;
    this.promptVerb = '按 E 比较电子管、晶体管和芯片的大小';
    this.focusHint = '点击设备或下方按钮 · 放大镜会移到对应展台 · Esc 结束互动';
    this.interactRadius = 5.8;
  }

  protected build(_ctx: ExhibitContext): void {
    // 长展台
    box(this.group, 4.6, 0.12, 1.5, MAT.ivory, [0, 0.55, 0]);
    box(this.group, 4.7, 0.08, 1.6, MAT.charcoal, [0, 0.1, 0]);
    box(this.group, 4.5, 0.05, 1.4, MAT.charcoal, [0, 0.86, 0]);
    box(this.group, 4.5, 0.72, 1.4, MAT.ivory, [0, 0.46, 0]);

    const stages = [
      { name: '真空电子管', year: '1904', size: '约 5 厘米', scale: 'mm', color: '#ffb066' },
      { name: '晶体管', year: '1947', size: '约 1 厘米', scale: 'mm', color: '#9fd8ff' },
      { name: '集成电路', year: '1958', size: '约 1 厘米', scale: 'μm', color: '#8ff0b5' },
      { name: '微处理器', year: '1971', size: '约 3 厘米', scale: 'μm', color: '#e2bf74' },
    ];

    stages.forEach((stage, i) => {
      const x = -1.6 + i * 1.06;
      const g = addGroup(this.group, [x, 0.9, 0]);
      box(g, 0.7, 0.08, 0.7, MAT.steelDark, [0, 0.02, 0]);
      // 模型
      const model = addGroup(g, [0, 0.06, 0]);
      if (i === 0) {
        const glass = new THREE.Mesh(
          new THREE.CylinderGeometry(0.13, 0.16, 0.46, 20, 1, true),
          new THREE.MeshPhysicalMaterial({ color: 0xdfeef7, transparent: true, opacity: 0.3, roughness: 0.08, side: THREE.DoubleSide, depthWrite: false }),
        );
        glass.position.y = 0.26;
        model.add(glass);
        cyl(model, 0.13, 0.13, 0.1, MAT.blackPlastic, [0, 0.05, 0], 16);
        cyl(model, 0.04, 0.04, 0.3, new THREE.MeshBasicMaterial({ color: 0xff9a4a }), [0, 0.26, 0], 8);
      } else if (i === 1) {
        cyl(model, 0.13, 0.13, 0.16, new THREE.MeshStandardMaterial({ color: 0x9aa4aa, metalness: 0.9, roughness: 0.3 }), [0, 0.11, 0], 18);
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2;
          cyl(model, 0.008, 0.008, 0.14, MAT.steel, [Math.cos(a) * 0.09, -0.02, Math.sin(a) * 0.09], 6);
        }
      } else if (i === 2) {
        const die = box(model, 0.3, 0.05, 0.3, new THREE.MeshStandardMaterial({
          color: 0x20352b,
          roughness: 0.4,
          metalness: 0.4,
          emissive: 0x1d5c3c,
          emissiveIntensity: 0.4,
        }), [0, 0.03, 0], [0, 0, 0], 'none');
        for (let k = 0; k < 10; k++) {
          box(model, 0.055, 0.015, 0.03, MAT.gold, [-0.17 + (k % 5) * 0.085, 0.02, k < 5 ? -0.18 : 0.18], [0, 0, 0], 'none');
        }
        void die;
      } else {
        box(model, 0.34, 0.04, 0.34, new THREE.MeshStandardMaterial({ color: 0x1a2228, roughness: 0.5, metalness: 0.5 }), [0, 0.03, 0]);
        box(model, 0.18, 0.02, 0.18, MAT.steel, [0, 0.06, 0]);
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2;
          box(model, 0.04, 0.012, 0.02, MAT.gold, [Math.cos(a) * 0.19, 0.02, Math.sin(a) * 0.19], [0, -a, 0], 'none');
        }
      }
      model.traverse((o) => {
        if (o instanceof THREE.Mesh) o.castShadow = false;
      });
      const hit = new THREE.Mesh(
        new THREE.CylinderGeometry(0.5, 0.5, 0.7, 12),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hit.position.y = 0.35;
      hit.userData.stage = i;
      g.add(hit);
      this.pick(hit);
      this.models.push(g);

      // 展台标签
      const label = makeTextTexture(512, 256, (ctx, w, h) => {
        ctx.fillStyle = '#f3efe3';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#1a2127';
        ctx.textAlign = 'center';
        ctx.font = `600 40px ${FONT_CN}`;
        ctx.fillText(stage.name, w / 2, 88);
        ctx.fillStyle = '#8a6d2e';
        ctx.font = `600 30px ${FONT_MONO}`;
        ctx.fillText(stage.year, w / 2, 136);
        ctx.fillStyle = '#59636b';
        ctx.font = `400 24px ${FONT_CN}`;
        ctx.fillText(stage.size, w / 2, 182);
      });
      textPlane(this.group, label, 0.62, 0.31, [x, 0.77, 0.62], [0, 0, 0], true);
    });

    // 放大镜环
    this.ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.46, 0.025, 8, 48),
      new THREE.MeshStandardMaterial({
        color: 0x9fd8ff,
        emissive: 0x4aa6d8,
        emissiveIntensity: 1.8,
        roughness: 0.3,
        metalness: 0.5,
      }),
    );
    this.ring.rotation.x = Math.PI / 2;
    this.ring.position.set(-1.6, 1.18, 0);
    this.group.add(this.ring);

    // 大屏幕
    const screen = addGroup(this.group, [0, 2.15, -0.75]);
    box(screen, 3.7, 1.25, 0.08, MAT.blackMetal, [0, 0, 0]);
    textPlane(screen, this.display.texture, 3.55, 1.12, [0, 0, 0.045], [0, 0, 0], false);
    this.drawDisplay();

    // 墙上的尺度刻度带
    const ruler = makeTextTexture(2048, 320, (ctx, w, h) => {
      ctx.fillStyle = '#0c1217';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(255,255,255,0.2)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 64; i++) {
        const x = (i / 64) * w;
        ctx.beginPath();
        ctx.moveTo(x, 40);
        ctx.lineTo(x, i % 8 === 0 ? 120 : 78);
        ctx.stroke();
      }
      ctx.fillStyle = ACCENT;
      ctx.font = `600 34px ${FONT_CN}`;
      ctx.fillText('5 cm  →  5 mm  →  50 μm  →  5 nm', 64, 220);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.font = `400 26px ${FONT_MONO}`;
      ctx.fillText('THE SCALE OF COMPUTING', 64, 274);
    });
    textPlane(this.group, ruler, 5.6, 0.9, [0, 3.1, -0.92], [0, 0, 0], true);
  }

  onFocus(): void {
    const ui = this.ctx.app.ui;
    ui.beginExperiment({
      title: '从 5 厘米到 5 纳米',
      objective:
        '电子管有手指那么大，晶体管只有米粒大小，而现代芯片把数百亿个晶体管装进指甲盖大小的硅片。点击四件设备，让放大镜移到对应展台，看看尺度如何缩小。',
      steps: ['观察电子管与晶体管', '观察集成电路与微处理器', '对比四个年代的尺寸'],
      hint: '尺寸缩小带来的不仅是体积变化，还有速度更快、耗电更少、成本更低。摩尔定律描述的就是这种指数级进步。',
    });
    this.readout = readoutGrid([]);
    ui.setMissionReadout(null);
    ui.getMissionControlsHost().appendChild(this.readout.el);
    ui.getMissionControlsHost().appendChild(
      buttonRow(
        ['电子管', '晶体管', '集成电路', '微处理器'].map((label, i) =>
          miniButton(label, () => this.selectStage(i), { active: i === this.stageIndex }),
        ),
      ),
    );
    this.updateUI();
    this.ctx.app.audio.open();
  }

  onBlur(): void {
    this.readout = null;
  }

  private selectStage(index: number): void {
    this.stageIndex = index;
    this.ctx.app.audio.step();
    this.drawDisplay();
    this.updateUI();
  }

  private updateUI(): void {
    if (!this.readout) return;
    const info = [
      { label: '尺寸', value: '5 cm' },
      { label: '尺寸', value: '1 cm' },
      { label: '尺寸', value: '1 cm' },
      { label: '尺寸', value: '3 cm' },
    ][this.stageIndex];
    const name = ['真空电子管', '晶体管', '集成电路', '微处理器'][this.stageIndex];
    this.readout.update([
      { label: '当前设备', value: name, accent: true },
      { label: info.label, value: info.value },
      { label: '年代', value: ['1904', '1947', '1958', '1971'][this.stageIndex] },
    ]);
    const steps = [this.stageIndex >= 1, this.stageIndex >= 3, this.stageIndex === 3];
    this.ctx.app.ui.setMissionSteps(steps);
    this.ctx.app.ui.setMissionStatus(
      this.stageIndex === 3
        ? '从真空管到微处理器，尺度缩小了成千上万倍，算力却提升了好几个数量级。'
        : '放大镜正在对准：' + name,
      this.stageIndex === 3 ? 'good' : 'info',
    );
  }

  private drawDisplay(): void {
    const { ctx, canvas } = this.display;
    fillScreen(this.display, '#081116', true);
    drawPanelFrame(ctx, canvas.width, canvas.height, ACCENT, 'SCALE COMPARISON · 尺度对比');
    const names = ['真空电子管', '晶体管', '集成电路', '微处理器'];
    const sizes = ['5 厘米', '1 厘米', '1 厘米', '3 厘米'];
    const years = ['1904', '1947', '1958', '1971'];
    const features = ['毫米级', '毫米级', '微米级', '纳米级'];
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    ctx.font = `500 24px ${FONT_CN}`;
    ctx.fillText('此刻放大的设备', 34, 90);
    ctx.fillStyle = '#f2ead8';
    ctx.font = `700 78px ${FONT_CN}`;
    ctx.fillText(names[this.stageIndex], 32, 178);
    ctx.fillStyle = ACCENT;
    ctx.font = `600 34px ${FONT_MONO}`;
    ctx.fillText(`${years[this.stageIndex]} · ${sizes[this.stageIndex]} · 特征尺寸${features[this.stageIndex]}`, 34, 226);
    // 尺度对数轴
    const baseY = 291;
    const x0 = 50;
    const x1 = canvas.width - 50;
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x0, baseY);
    ctx.lineTo(x1, baseY);
    ctx.stroke();
    const marks = [
      { label: '5 cm', pos: 0.05 },
      { label: '5 mm', pos: 0.33 },
      { label: '50 μm', pos: 0.63 },
      { label: '5 nm', pos: 0.92 },
    ];
    marks.forEach((m) => {
      const x = x0 + (x1 - x0) * m.pos;
      ctx.beginPath();
      ctx.moveTo(x, baseY - 8);
      ctx.lineTo(x, baseY + 8);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = `500 20px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText(m.label, x, baseY + 32);
    });
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.font = `400 18px ${FONT_CN}`;
    ctx.fillText('尺度轴（对数）：每一次缩小，都让更多晶体管能放进同一块硅片', 34, 360);
    this.display.markDirty();
  }

  update(dt: number): void {
    this.smoothX += (this.targets[this.stageIndex] - this.smoothX) * (1 - Math.exp(-6 * dt));
    if (this.ring) {
      this.ring.position.x = this.smoothX;
      this.ring.position.y = 1.15 + Math.sin(performance.now() * 0.002) * 0.02;
    }
  }

  onPointerDown(_e: PointerEvent, info: PointerInfo): boolean {
    if (!info.hit) return false;
    const idx = info.hit.object.userData.stage;
    if (typeof idx === 'number') {
      this.selectStage(idx);
      return true;
    }
    return false;
  }

  debugSolve(): void {
    this.selectStage(1);
    this.selectStage(3);
    this.stageIndex = 3;
    this.smoothX = this.targets[3];
    this.updateUI();
  }
}

/* ====================================================================== */
/* 4. 逻辑实验室（主任务）                                                 */
/* ====================================================================== */

type GateType = 'AND' | 'OR' | 'NOT';

class LogicLabExhibit extends Exhibit {
  readonly id = 'logic-lab';
  readonly knowledgeId = 'logic-lab';
  readonly zone: ExhibitZone;
  readonly name = '逻辑实验室';
  readonly years = '1854 年 — 今天';
  guideAction = '先选「与门」，再按提示把四个二进制开关拨到 1 和 1，观察输出灯亮起。';
  guideInput = 'buttons' as const;

  private inputA = false;
  private inputB = false;
  private gate: GateType = 'OR';
  private bits = [false, false, false, false];
  private stepLogic = false;
  private stepBinary = false;
  private completed = false;
  private readout: ReadoutHandle | null = null;
  private gateControl: { el: HTMLElement; set(value: string): void } | null = null;
  private btnA: HTMLButtonElement | null = null;
  private btnB: HTMLButtonElement | null = null;
  private bitBtns: HTMLButtonElement[] = [];
  private display = createScreenCanvas(768, 448);
  private leverA: THREE.Group | null = null;
  private leverB: THREE.Group | null = null;
  private bitLevers: THREE.Group[] = [];
  private outputLamp: THREE.Mesh | null = null;
  private bitLamps: THREE.Mesh[] = [];
  private gateButtons: { gate: GateType; mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial }[] = [];
  private verifyButton: THREE.Mesh | null = null;

  constructor(zone: ExhibitZone) {
    super();
    this.zone = zone;
    this.promptVerb = '按 E 进入逻辑实验室，拼出正确电路';
    this.focusHint = '点击 3D 拨杆、门按钮和二进制开关 · 也可以使用右侧面板 · Esc 结束互动';
    this.interactRadius = 6.0;
  }

  protected build(_ctx: ExhibitContext): void {
    createPlinth(this.group, { w: 4.6, d: 1.2, h: 0.7, x: 0, z: 0, accent: ACCENT });
    // 两根立柱把实验板稳固架在底座上方，确保底部输出灯与逻辑监视屏完整露出
    box(this.group, 0.16, 0.22, 0.16, MAT.steelDark, [-1.55, 0.76, 0]);
    box(this.group, 0.16, 0.22, 0.16, MAT.steelDark, [1.55, 0.76, 0]);

    const board = addGroup(this.group, [0, 1.98, 0], [-0.1, 0, 0]);
    box(board, 4.3, 2.4, 0.12, new THREE.MeshStandardMaterial({ color: 0x1b252c, roughness: 0.7, metalness: 0.2 }), [0, 0, 0]);
    box(board, 4.0, 2.1, 0.04, new THREE.MeshStandardMaterial({ color: 0x27343f, roughness: 0.8 }), [0, 0, 0.08]);

    // 标题
    const title = makeTextTexture(1024, 256, (ctx, w, h) => {
      ctx.fillStyle = 'rgba(0,0,0,0)';
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#f1ead9';
      ctx.textAlign = 'left';
      ctx.font = `700 76px ${FONT_CN}`;
      ctx.fillText('逻辑实验室', 40, 100);
      ctx.fillStyle = ACCENT;
      ctx.font = `500 32px ${FONT_MONO}`;
      ctx.fillText('LOGIC LAB · BUILD THE MACHINE', 42, 158);
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.font = `400 26px ${FONT_CN}`;
      ctx.fillText('用逻辑门和二进制开关，完成两项挑战。', 42, 210);
    });
    textPlane(board, title, 3.8, 0.95, [0, 0.85, 0.12], [0, 0, 0], true);

    // 左半：逻辑门挑战
    const left = addGroup(board, [-1.06, -0.33, 0.12]);
    const leftLabel = makeTextTexture(640, 64, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = ACCENT;
      ctx.font = `600 30px ${FONT_CN}`;
      ctx.fillText('挑战一 · 逻辑门', 20, 42);
    });
    textPlane(left, leftLabel, 1.7, 0.18, [0, 0.6, 0], [0, 0, 0], true);

    const makeLever = (x: number, labelText: string, key: string): THREE.Group => {
      const g = addGroup(left, [x, 0.25, 0]);
      box(g, 0.24, 0.38, 0.1, MAT.charcoal, [0, 0, 0]);
      const lever = box(g, 0.06, 0.2, 0.06, MAT.plasticRed, [0, 0.2, 0.08], [0.45, 0, 0]);
      lever.userData.lever = key;
      this.pick(lever);
      const l = makeTextTexture(256, 128, (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = '#f2ead8';
        ctx.font = `600 54px ${FONT_MONO}`;
        ctx.textAlign = 'center';
        ctx.fillText(labelText, w / 2, 88);
      });
      textPlane(g, l, 0.2, 0.1, [0, 0.36, 0.12], [0, 0, 0], true);
      const lamp = sphere(g, 0.045, new THREE.MeshStandardMaterial({
        color: 0x333a3e,
        emissive: 0x39ff88,
        emissiveIntensity: 0.06,
        roughness: 0.4,
      }), [0, -0.16, 0.1], 10, 8);
      lamp.userData.inputLamp = key;
      if (key === 'a') this.leverA = g;
      if (key === 'b') this.leverB = g;
      return g;
    };
    makeLever(-0.62, 'A', 'a');
    makeLever(-0.26, 'B', 'b');

    // 逻辑门按钮
    (['AND', 'OR', 'NOT'] as GateType[]).forEach((gate, i) => {
      const mesh = box(left, 0.34, 0.16, 0.08, new THREE.MeshStandardMaterial({
        color: 0x33424c,
        emissive: 0x2f6f8f,
        emissiveIntensity: 0.05,
        roughness: 0.5,
      }), [0.05 + i * 0.38, -0.02, 0.1]);
      mesh.userData.gate = gate;
      this.pick(mesh);
      this.gateButtons.push({ gate, mesh, mat: mesh.material as THREE.MeshStandardMaterial });
      const l = makeTextTexture(256, 128, (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = '#f0e8d5';
        ctx.font = `600 48px ${FONT_MONO}`;
        ctx.textAlign = 'center';
        ctx.fillText(gate, w / 2, 82);
      });
      textPlane(left, l, 0.3, 0.15, [0.05 + i * 0.38, -0.02, 0.16], [0, 0, 0], true);
    });

    // 输出灯（位于逻辑门正下方左侧，与右侧监视器保持清晰间距）
    const outputGroup = addGroup(left, [-0.24, -0.46, 0.12]);
    this.outputLamp = sphere(outputGroup, 0.12, new THREE.MeshStandardMaterial({
      color: 0xffe6b0,
      emissive: 0xffc040,
      emissiveIntensity: 0.06,
      roughness: 0.3,
    }), [0, 0, 0.1], 16, 12);
    const outLabel = makeTextTexture(256, 96, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = ACCENT;
      ctx.font = `500 28px ${FONT_CN}`;
      ctx.textAlign = 'center';
      ctx.fillText('输出灯', w / 2, 60);
    });
    textPlane(left, outLabel, 0.45, 0.17, [-0.24, -0.22, 0.2], [0, 0, 0], true);

    // 右半：二进制挑战
    const right = addGroup(board, [0.98, -0.33, 0.12]);
    const rightLabel = makeTextTexture(640, 64, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = ACCENT;
      ctx.font = `600 30px ${FONT_CN}`;
      ctx.fillText('挑战二 · 二进制', 20, 42);
    });
    textPlane(right, rightLabel, 1.8, 0.18, [0, 0.6, 0], [0, 0, 0], true);

    const weights = [8, 4, 2, 1];
    weights.forEach((weight, i) => {
      const x = -0.42 + i * 0.3;
      const g = addGroup(right, [x, 0.2, 0]);
      box(g, 0.2, 0.32, 0.09, MAT.charcoal, [0, 0, 0]);
      const lever = box(g, 0.05, 0.16, 0.05, MAT.plasticBlue, [0, 0.15, 0.07], [0.4, 0, 0]);
      lever.userData.bit = i;
      this.pick(lever);
      const lamp = sphere(g, 0.035, new THREE.MeshStandardMaterial({
        color: 0x333a3e,
        emissive: 0xffb347,
        emissiveIntensity: 0.06,
        roughness: 0.4,
      }), [0, -0.13, 0.09], 8, 6);
      this.bitLamps.push(lamp);
      const l = makeTextTexture(192, 96, (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = '#f0e8d5';
        ctx.font = `600 44px ${FONT_MONO}`;
        ctx.textAlign = 'center';
        ctx.fillText(String(weight), w / 2, 62);
      });
      textPlane(g, l, 0.15, 0.08, [0, 0.34, 0.1], [0, 0, 0], true);
      this.bitLevers.push(g);
    });

    // 屏幕（位于展板中下部偏右，与左侧输出灯错开）
    const screen = addGroup(board, [0.32, -0.82, 0.13]);
    box(screen, 1.88, 0.52, 0.05, MAT.blackMetal, [0, 0, 0]);
    textPlane(screen, this.display.texture, 1.8, 0.47, [0, 0, 0.03], [0, 0, 0], false);
    this.drawDisplay();

    // 验证按钮
    const verify = cyl(board, 0.09, 0.1, 0.08, MAT.plasticGreen, [1.78, -0.36, 0.14], 16);
    verify.rotation.x = Math.PI / 2;
    verify.userData.verify = true;
    this.verifyButton = verify;
    this.pick(verify);
    const verifyLabel = makeTextTexture(256, 96, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#2f8f62';
      ctx.font = `600 30px ${FONT_CN}`;
      ctx.textAlign = 'center';
      ctx.fillText('验证答案', w / 2, 58);
    });
    textPlane(board, verifyLabel, 0.42, 0.16, [1.78, -0.52, 0.16], [0, 0, 0], true);

    // 铭牌
    const info = makeTextTexture(768, 384, (ctx, w, h) => {
      ctx.fillStyle = '#0b1217';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 3;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#f1ead9';
      ctx.textAlign = 'center';
      ctx.font = `600 44px ${FONT_CN}`;
      ctx.fillText('逻辑门与二进制', w / 2, 94);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.font = `400 25px ${FONT_CN}`;
      ctx.fillText('计算机的所有运算，最终都化为 0 与 1 的逻辑判断', w / 2, 146);
      ctx.fillStyle = ACCENT;
      ctx.font = `500 22px ${FONT_MONO}`;
      ctx.fillText('AND · OR · NOT', w / 2, 206);
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.font = `400 20px ${FONT_CN}`;
      ctx.fillText('点击开关和门，再点验证按钮', w / 2, 252);
    });
    // 说明信息由聚焦面板呈现
  }

  onFocus(): void {
    const ui = this.ctx.app.ui;
    ui.beginExperiment({
      title: '拼出正确的逻辑电路',
      objective:
        '挑战一：选择正确的逻辑门，让输出灯只在 A、B 都为 1 时亮起。挑战二：用四个二进制开关（权值 8、4、2、1）表示数字 11。',
      steps: ['挑战一：选出正确的逻辑门', '挑战二：用二进制表示 11'],
      hint: '与门 AND：两个输入都为 1 时输出才为 1。二进制 11 = 8 + 2 + 1，所以开关应为 1 0 1 1。',
    });
    this.readout = readoutGrid([]);
    ui.setMissionReadout(null);
    ui.getMissionControlsHost().appendChild(this.readout.el);
    const gateSeg = segmented(
      [
        { label: 'AND 与门', value: 'AND' },
        { label: 'OR 或门', value: 'OR' },
        { label: 'NOT 非门', value: 'NOT' },
      ],
      this.gate,
      (v) => this.setGate(v as GateType),
    );
    this.gateControl = gateSeg;
    ui.getMissionControlsHost().appendChild(gateSeg.el);
    this.btnA = miniButton(`A: ${this.inputA ? 1 : 0}`, () => this.toggleA(), { active: this.inputA });
    this.btnB = miniButton(`B: ${this.inputB ? 1 : 0}`, () => this.toggleB(), { active: this.inputB });
    ui.getMissionControlsHost().appendChild(
      buttonRow([
        this.btnA,
        this.btnB,
        miniButton('输入 A=B=1', () => {
          this.inputA = true;
          this.inputB = true;
          this.updateVisuals();
          this.updateUI();
        }),
      ]),
    );
    this.bitBtns = this.bits.map((on, i) =>
      miniButton(`${[8, 4, 2, 1][i]} 位`, () => this.toggleBit(i), { active: on }),
    );
    ui.getMissionControlsHost().appendChild(buttonRow(this.bitBtns));
    ui.getMissionControlsHost().appendChild(
      buttonRow([
        miniButton('验证答案', () => this.verify()),
        miniButton('重置实验', () => this.resetLab()),
      ]),
    );
    ui.setMissionReset(() => this.resetLab());
    this.stepLogic = this.ctx.app.progress.hasTaskStep('transistor', 'logic');
    this.stepBinary = this.ctx.app.progress.hasTaskStep('transistor', 'binary');
    this.completed = this.ctx.app.progress.isZoneCompleted('transistor');
    this.refreshGateButtons();
    this.updateVisuals();
    this.updateUI();
    this.ctx.app.audio.open();
  }

  onBlur(): void {
    this.readout = null;
    this.gateControl = null;
    this.btnA = null;
    this.btnB = null;
    this.bitBtns = [];
  }

  private output(gate: GateType, a: boolean, b: boolean): boolean {
    if (gate === 'AND') return a && b;
    if (gate === 'OR') return a || b;
    return !a;
  }

  private currentOutput(): boolean {
    return this.output(this.gate, this.inputA, this.inputB);
  }

  private binaryValue(): number {
    return (this.bits[0] ? 8 : 0) + (this.bits[1] ? 4 : 0) + (this.bits[2] ? 2 : 0) + (this.bits[3] ? 1 : 0);
  }

  private toggleA(): void {
    this.inputA = !this.inputA;
    this.ctx.app.audio.click();
    this.updateVisuals();
    this.updateUI();
  }

  private toggleB(): void {
    this.inputB = !this.inputB;
    this.ctx.app.audio.click();
    this.updateVisuals();
    this.updateUI();
  }

  async demonstrate(demo: ExhibitDemonstration): Promise<void> {
    const { gate, inputA, inputB, bits } = this;
    demo.restore(() => {
      Object.assign(this, { gate, inputA, inputB, bits });
      this.refreshGateButtons();
      this.updateVisuals();
      this.updateUI();
    });
    this.inputA = this.inputB = false;
    this.bits = [false, false, false, false];
    this.setGate('AND');
    await demo.narrate(CINEMA_VOICE.logic.neither);
    this.toggleA();
    await demo.narrate(CINEMA_VOICE.logic.first);
    this.toggleB();
    await demo.narrate(CINEMA_VOICE.logic.both);
    this.toggleBit(0);
    await demo.wait(0.45);
    this.toggleBit(2);
    await demo.wait(0.45);
    this.toggleBit(3);
    await demo.narrate(CINEMA_VOICE.logic.bits);
    await demo.narrate(CINEMA_VOICE.logic.result);
  }

  private toggleBit(index: number): void {
    this.bits[index] = !this.bits[index];
    this.ctx.app.audio.click();
    this.updateVisuals();
    this.updateUI();
  }

  private setGate(gate: GateType): void {
    this.gate = gate;
    this.ctx.app.audio.click();
    this.refreshGateButtons();
    this.updateVisuals();
    this.updateUI();
  }

  private refreshGateButtons(): void {
    this.gateButtons.forEach((b) => {
      const active = b.gate === this.gate;
      b.mat.emissiveIntensity = active ? 1.8 : 0.05;
      b.mat.color.setHex(active ? 0x3d9bd1 : 0x33424c);
    });
  }

  private updateVisuals(): void {
    if (this.leverA) this.leverA.children[1].rotation.x = this.inputA ? -0.45 : 0.45;
    if (this.leverB) this.leverB.children[1].rotation.x = this.inputB ? -0.45 : 0.45;
    if (this.outputLamp) {
      const mat = this.outputLamp.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = this.currentOutput() ? 3 : 0.04;
      mat.color.setHex(this.currentOutput() ? 0xffe6b0 : 0x333a3e);
    }
    this.bitLevers.forEach((g, i) => {
      const lever = g.children[1];
      if (lever) lever.rotation.x = this.bits[i] ? -0.4 : 0.4;
      const lamp = this.bitLamps[i];
      if (lamp) {
        const mat = lamp.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = this.bits[i] ? 2.6 : 0.06;
        mat.color.setHex(this.bits[i] ? 0xffcf7a : 0x333a3e);
      }
    });
    this.drawDisplay();
  }

  private updateUI(): void {
    if (!this.readout) return;
    this.readout.update([
      { label: '输入 A', value: this.inputA ? '1' : '0' },
      { label: '输入 B', value: this.inputB ? '1' : '0' },
      { label: '逻辑门', value: this.gate },
      { label: '二进制值', value: String(this.binaryValue()), accent: this.binaryValue() === 11 },
    ]);
    this.gateControl?.set(this.gate);
    if (this.btnA) {
      this.btnA.textContent = `A: ${this.inputA ? 1 : 0}`;
      this.btnA.classList.toggle('active', this.inputA);
    }
    if (this.btnB) {
      this.btnB.textContent = `B: ${this.inputB ? 1 : 0}`;
      this.btnB.classList.toggle('active', this.inputB);
    }
    this.bitBtns.forEach((btn, i) => btn.classList.toggle('active', !!this.bits[i]));
    this.ctx.app.ui.setMissionSteps([this.stepLogic, this.stepBinary]);
    this.drawDisplay();
  }

  private drawDisplay(): void {
    const { ctx, canvas } = this.display;
    fillScreen(this.display, '#081116', true);
    drawPanelFrame(ctx, canvas.width, canvas.height, ACCENT, 'LOGIC MONITOR · 逻辑监视器');
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.font = `500 22px ${FONT_CN}`;
    ctx.fillText(`门：${this.gate}   A=${this.inputA ? 1 : 0}   B=${this.inputB ? 1 : 0}`, 30, 96);
    ctx.fillStyle = this.currentOutput() ? '#8ff0b5' : 'rgba(255,255,255,0.3)';
    ctx.font = `700 64px ${FONT_DISPLAY}`;
    ctx.fillText(`OUTPUT ${this.currentOutput() ? '1' : '0'}`, 30, 164);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.font = `500 20px ${FONT_CN}`;
    ctx.fillText('目标：A 和 B 都为 1 时输出 1', 30, 204);
    ctx.fillStyle = ACCENT;
    ctx.font = `600 24px ${FONT_MONO}`;
    ctx.fillText(`BIN  ${this.bits.map((b) => (b ? '1' : '0')).join(' ')}  = ${this.binaryValue()}`, 30, 274);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.font = `400 20px ${FONT_CN}`;
    ctx.fillText('目标：11 = 8 + 2 + 1 → 1 0 1 1', 30, 310);
    ctx.fillStyle = this.stepLogic || this.stepBinary ? '#8ff0b5' : 'rgba(255,255,255,0.3)';
    ctx.font = `500 20px ${FONT_CN}`;
    ctx.fillText(`挑战进度：逻辑门 ${this.stepLogic ? '✓' : '○'}   二进制 ${this.stepBinary ? '✓' : '○'}`, 30, 368);
    this.display.markDirty();
  }

  private verify(): void {
    this.updateVisuals();
    if (!this.stepLogic) {
      const target = [false, false, false, false];
      const combos: [boolean, boolean][] = [
        [false, false],
        [true, false],
        [false, true],
        [true, true],
      ];
      combos.forEach(([a, b]) => {
        if (this.output(this.gate, a, b)) target[combos.indexOf([a, b])] = true;
      });
      const mismatched = combos.find(([a, b]) => this.output(this.gate, a, b) !== (a && b));
      if (!mismatched) {
        this.stepLogic = true;
        this.ctx.app.audio.success();
        this.ctx.app.ui.setMissionFeedback(
          '<b>挑战一通过：AND 与门</b>只有 A、B 都为 1 时，与门才输出 1。布尔代数把这种关系写成 A AND B。把成千上万个逻辑门连起来，就能做加法、比较和存储。',
          'good',
        );
        this.ctx.app.ui.setMissionStatus('逻辑门正确：AND 表示"同时满足"。', 'good');
        this.ctx.app.progress.completeTaskStep('transistor', 'logic', 2);
      } else {
        const [a, b] = mismatched;
        this.ctx.app.audio.error();
        this.ctx.app.ui.setMissionStatus(
          `还不对：当 A=${a ? 1 : 0}、B=${b ? 1 : 0} 时，目标输出应该是 ${a && b ? 1 : 0}，但当前门输出 ${this.output(this.gate, a, b) ? 1 : 0}。换一个逻辑门试试。`,
          'bad',
        );
      }
    }
    if (!this.stepBinary) {
      if (this.binaryValue() === 11) {
        this.stepBinary = true;
        this.ctx.app.audio.success();
        this.ctx.app.ui.setMissionStatus('二进制 11 表示成功：8 + 2 + 1 = 11。', 'good');
        this.ctx.app.ui.setMissionFeedback(
          '<b>挑战二通过：二进制</b>四个开关的权值分别是 8、4、2、1。1011 表示 8 + 0 + 2 + 1 = 11。计算机用高低电平表示 0 和 1，用一组位表示数字，再用逻辑门对这些位做运算。',
          'good',
        );
        this.ctx.app.progress.completeTaskStep('transistor', 'binary', 2);
      } else {
        this.ctx.app.audio.error();
        this.ctx.app.ui.setMissionStatus(
          `二进制值是 ${this.binaryValue()}，目标是 11。11 = 8 + 2 + 1，所以需要打开权值为 8、2、1 的三个开关。`,
          'bad',
        );
      }
    }
    this.updateUI();
  }

  private resetLab(): void {
    this.inputA = false;
    this.inputB = false;
    this.gate = 'OR';
    this.bits = [false, false, false, false];
    this.refreshGateButtons();
    this.updateVisuals();
    this.updateUI();
    this.ctx.app.audio.click();
    this.ctx.app.ui.setMissionStatus('实验已重置：已完成的挑战步骤会保留在进度里。', 'info');
  }

  onPointerDown(_e: PointerEvent, info: PointerInfo): boolean {
    if (!info.hit) return false;
    const obj = info.hit.object;
    if (obj.userData.lever === 'a') {
      this.toggleA();
      return true;
    }
    if (obj.userData.lever === 'b') {
      this.toggleB();
      return true;
    }
    if (typeof obj.userData.bit === 'number') {
      this.toggleBit(obj.userData.bit as number);
      return true;
    }
    if (typeof obj.userData.gate === 'string') {
      this.setGate(obj.userData.gate as GateType);
      return true;
    }
    if (obj.userData.verify) {
      this.verify();
      return true;
    }
    return false;
  }

  debugSolve(): void {
    this.stepLogic = true;
    this.stepBinary = true;
    this.bits = [true, false, true, true];
    this.gate = 'AND';
    this.inputA = true;
    this.inputB = true;
    this.refreshGateButtons();
    this.updateVisuals();
    this.updateUI();
    if (!this.completed) {
      this.completed = true;
      this.ctx.app.progress.completeZoneExperiment('transistor');
    }
  }
}

/* ====================================================================== */
/* 展区搭建                                                               */
/* ====================================================================== */

export function buildZoneTransistor(app: MuseumApp): void {
  const zone = ZONE_BY_ID.transistor;
  const b = new ZoneBuilder(app, zone);

  const transistor = new TransistorExhibit(zone);
  b.addExhibit(transistor, {
    pos: [-8.0, 25.5],
    ry: Math.PI,
    focusPos: [-8.0, 2.55, 21.5],
    focusTarget: [-8.0, 1.45, 25.4],
    fov: 54,
    orbit: true,
    interactRadius: 5.2,
  });
  b.addCollider(-8.0, 25.5, 1.55, 1.0);

  const ic = new ICExhibit(zone);
  b.addExhibit(ic, {
    pos: [8.0, 25.5],
    ry: Math.PI,
    focusPos: [8.0, 2.7, 21.8],
    focusTarget: [8.0, 1.3, 25.5],
    fov: 54,
    orbit: true,
    interactRadius: 5.0,
  });
  b.addCollider(8.0, 25.5, 1.5, 1.1);

  const scale = new ScaleCompareExhibit(zone);
  b.addExhibit(scale, {
    pos: [0, 30.7],
    ry: Math.PI,
    focusPos: [0, 2.55, 26.7],
    focusTarget: [0, 1.1, 30.7],
    fov: 55,
    interactRadius: 5.8,
  });
  b.addCollider(0, 30.7, 2.4, 0.9);

  const logic = new LogicLabExhibit(zone);
  b.addExhibit(logic, {
    pos: [-9.6, 30.5],
    ry: Math.PI,
    focusPos: [-9.6, 2.25, 25.5],
    focusTarget: [-9.6, 1.92, 30.5],
    fov: 52,
    interactRadius: 5.6,
  });
  b.addCollider(-9.6, 30.5, 2.4, 0.8);

  createBench(b.group, { x: 8.6, z: 21.6, ry: 0, length: 2.4 });
  b.addCollider(8.6, 21.6, 1.3, 0.42);

  createInfoStand(b.group, {
    x: 2.5,
    z: 21.5,
    ry: Math.PI + 0.4,
    width: 1.05,
    title: '晶体管与集成电路',
    body: '1947 年，晶体管取代了真空管；1958 年，集成电路把许多元件装进一块硅片。计算机变小、变快、变便宜的秘密，就藏在这条微缩之路上。',
    accent: '#3d9bd1',
  });
  b.addCircleCollider(2.5, 21.5, 0.5);

  // 地面圈
  for (const [x, z, r] of [
    [-8.0, 25.5, 2.0],
    [8.0, 25.5, 2.0],
    [0, 30.7, 3.0],
    [-9.6, 30.5, 2.6],
  ] as const) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(r, r + 0.04, 64),
      new THREE.MeshBasicMaterial({
        color: 0x3d9bd1,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.018, z);
    b.group.add(ring);
  }

  // 墙面：摩尔定律图
  const moore = makeTextTexture(2048, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#0b1218';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(61,155,209,0.25)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 10; i++) {
      ctx.beginPath();
      ctx.moveTo(80 + i * 190, 120);
      ctx.lineTo(80 + i * 190, h - 120);
      ctx.stroke();
    }
    ctx.strokeStyle = '#3d9bd1';
    ctx.lineWidth = 5;
    ctx.beginPath();
    const points = [
      [180, 820],
      [420, 700],
      [700, 540],
      [1050, 360],
      [1450, 220],
      [1800, 140],
    ];
    points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();
    points.forEach(([x, y]) => {
      ctx.fillStyle = '#e2bf74';
      ctx.beginPath();
      ctx.arc(x, y, 12, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.fillStyle = '#f2ead8';
    ctx.font = `700 74px ${FONT_CN}`;
    ctx.textAlign = 'left';
    ctx.fillText('摩尔定律', 130, 170);
    ctx.fillStyle = 'rgba(255,255,255,0.48)';
    ctx.font = `400 32px ${FONT_CN}`;
    ctx.fillText('集成电路上的晶体管数量，约每两年翻一番', 132, 230);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.font = `500 26px ${FONT_MONO}`;
    ctx.fillText('1971 → 2300 TRANSISTORS      2020s → 数十亿', 132, 940);
  });
  const moorePlane = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 2.8),
    new THREE.MeshStandardMaterial({
      map: moore,
      emissiveMap: moore,
      emissive: 0xffffff,
      emissiveIntensity: 0.45,
      roughness: 0.8,
    }),
  );
  moorePlane.position.set(-2.5, 5.0, 33.0);
  moorePlane.rotation.y = Math.PI;
  b.group.add(moorePlane);

  // 年份墙字
  const yearTex = makeTextTexture(1024, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(61,155,209,0.7)';
    ctx.textAlign = 'center';
    ctx.font = `700 108px ${FONT_DISPLAY}`;
    ctx.fillText('1947 · 1958 · 1971', w / 2, 150, w - 80);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.font = `500 30px ${FONT_CN}`;
    ctx.fillText('从晶体管到微处理器，计算机开始变小', w / 2, 224);
  });
  const yearPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 1.3),
    new THREE.MeshBasicMaterial({ map: yearTex, transparent: true, depthWrite: false }),
  );
  yearPlane.position.set(8.0, 6.1, 32.9);
  yearPlane.rotation.y = Math.PI;
  b.group.add(yearPlane);

  void sphere;
  void gearGeometry;
  void makeGlowSpriteTexture;
  void GOOD;
  void escapeHtml;
}
