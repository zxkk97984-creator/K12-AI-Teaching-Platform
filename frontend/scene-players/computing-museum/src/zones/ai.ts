import * as THREE from 'three';
import type { ExhibitContext, ExhibitDemonstration, PointerInfo } from '../core/Exhibit';
import { Exhibit } from '../core/Exhibit';
import { CINEMA_VOICE } from '../content/cinemaVoice';
import { ZoneBuilder } from '../core/ZoneBuilder';
import type { MuseumApp } from '../app';
import { ZONE_BY_ID, type ExhibitZone } from '../world/layout';
import { FONT_CN, FONT_MONO, createCanvas, drawWrappedText } from '../world/textures';
import {
  MAT,
  addGroup,
  box,
  createBench,
  createInfoStand,
  createPlinth,
  cyl,
  emissiveMat,
  gearGeometry,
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
  fillScreen,
  hintBox,
  miniButton,
  monoNote,
  readoutGrid,
  slider,
  type ReadoutHandle,
  type SliderHandle,
} from './common';

/* ====================================================================== */
/* 通用：配色、画布与程序化贴图小工具                                       */
/* ====================================================================== */

const ACCENT = '#5566c9';
const ACCENT_HEX = 0x5566c9;
const COOL = '#8fd8ff';
const GOOD = '#7fffc0';
const MONO = FONT_MONO;
type C2D = CanvasRenderingContext2D;
type V3 = [number, number, number];

/** 画布贴图：自动 clear + needsUpdate */
function tex(w: number, h: number, draw: (ctx: C2D) => void): THREE.CanvasTexture {
  const { ctx, texture } = createCanvas(w, h);
  ctx.clearRect(0, 0, w, h);
  draw(ctx);
  texture.needsUpdate = true;
  return texture;
}

/** 一次设置字体、颜色、对齐并绘制文字 */
function txt(
  ctx: C2D,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  o: { mono?: boolean; weight?: number; align?: CanvasTextAlign; max?: number } = {},
): void {
  ctx.fillStyle = color;
  ctx.font = `${o.weight ?? 500} ${size}px ${o.mono ? FONT_MONO : FONT_CN}`;
  ctx.textAlign = o.align ?? 'left';
  ctx.fillText(text, x, y, o.max);
}

function rect(ctx: C2D, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function bar(ctx: C2D, x: number, y: number, w: number, h: number, pct: number, color: string): void {
  rect(ctx, x, y, w, h, 'rgba(255,255,255,0.1)');
  rect(ctx, x, y, w * clamp(pct, 0, 1), h, color);
}

/** 小文字牌（贴图宽高比与平面一致，文字不被拉伸） */
function plate(
  parent: THREE.Object3D,
  text: string,
  w: number,
  h: number,
  pos: V3,
  o: { color?: string; bg?: string; rot?: V3; size?: number } = {},
): THREE.Mesh {
  const tw = 512;
  const th = Math.max(48, Math.round(tw * (h / w)));
  const map = tex(tw, th, (ctx) => {
    if (o.bg) rect(ctx, 0, 0, tw, th, o.bg);
    ctx.fillStyle = o.color ?? '#e8ecff';
    ctx.font = `600 ${Math.round(th * (o.size ?? 0.5))}px ${FONT_CN}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, tw / 2, th / 2 + 2, tw * 0.92);
  });
  return textPlane(parent, map, w, h, pos, o.rot ?? [0, 0, 0], !o.bg);
}

/** 带边框与冷光背板的显示屏 */
function screen(
  parent: THREE.Object3D,
  map: THREE.Texture,
  w: number,
  h: number,
  pos: V3,
  rot: V3 = [0, 0, 0],
): void {
  const g = addGroup(parent, pos, rot);
  box(g, w + 0.14, h + 0.14, 0.07, MAT.screenFrame, [0, 0, -0.045], [0, 0, 0], 'none');
  plane(g, w, h, new THREE.MeshBasicMaterial({ map }), [0, 0, 0.001], [0, 0, 0], 'none');
  const glow = plane(
    g, w + 0.55, h + 0.55,
    new THREE.MeshBasicMaterial({ color: ACCENT_HEX, transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false }),
    [0, 0, -0.06], [0, 0, 0], 'none',
  );
  glow.renderOrder = 4;
}

/** 展区悬浮数据尘埃（低成本 Points） */
function dust(parent: THREE.Object3D): THREE.Points {
  const count = 120;
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 17;
    pos[i * 3 + 1] = 2.1 + Math.random() * 4.4;
    pos[i * 3 + 2] = 21.4 + Math.random() * 11.2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({
    color: 0x9fb6ff, size: 0.055, transparent: true, opacity: 0.42,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  }));
  parent.add(points);
  return points;
}

/* ====================================================================== */
/* 1. 3D 神经网络分类实验（本展区主任务）                                   */
/* ====================================================================== */

interface NetNode { group: THREE.Group; core: THREE.MeshStandardMaterial; ring: THREE.MeshStandardMaterial; baseY: number; phase: number; }
interface NetLink { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; a: THREE.Vector3; b: THREE.Vector3; kind: 'w1' | 'w2' | 'unit' | 'bias'; }
interface NetPulse { mesh: THREE.Mesh; link: NetLink; t: number; active: boolean; }

const COMBOS: readonly (readonly [number, number])[] = [[0, 0], [1, 0], [0, 1], [1, 1]];
const TARGETS: readonly number[] = [0, 1, 1, 1];

class NeuralNetworkExhibit extends Exhibit {
  readonly id = 'neural-network';
  readonly knowledgeId = 'neural-network';
  readonly zone: ExhibitZone;
  readonly name = '3D 神经网络分类实验';
  readonly years = '1943 年至今天';
  guideAction = '拖动右侧的权重和偏置滑块，让四组输入都得到正确结果；也可以先点「演示 OR」再微调。';
  guideInput = 'slider' as const;

  private w1 = 0.5; private w2 = 0.5; private bias = -0.8;
  private inputs: [number, number] = [1, 0];
  private stepSeen = false; private stepPass = false; private completed = false;
  private mute = false; private glow = 0;
  private nodes: NetNode[] = []; private links: NetLink[] = []; private pulses: NetPulse[] = [];
  private ambient: THREE.Points | null = null;
  private display = createScreenCanvas(1024, 560);
  private readout: ReadoutHandle | null = null; private statusEl: HTMLElement | null = null;
  private comboEl: HTMLElement | null = null;
  private w1Slider: SliderHandle | null = null; private w2Slider: SliderHandle | null = null;
  private biasSlider: SliderHandle | null = null; private inputBtns: HTMLButtonElement[] = [];

  constructor(zone: ExhibitZone) {
    super();
    this.zone = zone;
    this.promptVerb = '按 E 调整权重，训练一个神经元';
    this.focusHint = '拖动滑杆调整权重与偏置 · 点击 3D 输入节点切换 0/1 · 拖动可环绕观察';
    this.interactRadius = 6.2;
    this.markerHeight = 3.5;
  }

  attachAmbient(points: THREE.Points): void { this.ambient = points; }

  protected build(_ctx: ExhibitContext): void {
    createPlinth(this.group, { w: 3.9, d: 1.9, h: 0.8, x: 0, z: 0, accent: ACCENT, title: '神经网络', subtitle: '加权求和 · 阈值判断', labelWidth: 1.5 });
    const machine = addGroup(this.group, [0, 0.8, 0]);
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x2a3142, roughness: 0.36, metalness: 0.74 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x10141f, roughness: 0.55, metalness: 0.4 });
    // 底座、灯带、支架与倾斜大屏
    box(machine, 2.95, 0.05, 0.98, darkMat, [0, 0.025, 0.02]);
    box(machine, 2.9, 0.012, 0.02, emissiveMat(0x2b3b66, ACCENT_HEX, 2.2), [0, 0.048, 0.5], [0, 0, 0], 'none');
    for (const sx of [-1.49, 1.49]) {
      box(machine, 0.07, 2.55, 0.07, frameMat, [sx, 1.275, -0.42]);
      box(machine, 0.24, 0.05, 0.12, frameMat, [sx * 0.93, 1.52, -0.16]);
    }
    box(machine, 3.02, 0.06, 0.09, frameMat, [0, 2.53, -0.42]);
    screen(machine, this.display.texture, 2.62, 1.43, [0, 1.85, -0.2], [-0.3, 0, 0]);

    // 神经元：输入 2 · 隐藏 3（含偏置）· 输出 1
    const root = addGroup(machine, [0, 0, 0.34]);
    const defs: { x: number; y: number; z: number; r: number; kind: 'input' | 'hidden' | 'bias' | 'output' }[] = [
      { x: -1.05, y: 0.92, z: 0.1, r: 0.13, kind: 'input' },
      { x: -1.05, y: 0.34, z: 0.1, r: 0.13, kind: 'input' },
      { x: 0.02, y: 1.02, z: 0, r: 0.12, kind: 'hidden' },
      { x: 0.02, y: 0.5, z: 0, r: 0.12, kind: 'hidden' },
      { x: 0.02, y: 0.06, z: 0, r: 0.075, kind: 'bias' },
      { x: 1.12, y: 0.55, z: -0.1, r: 0.17, kind: 'output' },
    ];
    const coreGeo = new THREE.SphereGeometry(1, 18, 14);
    defs.forEach((d, i) => {
      const hex = d.kind === 'input' ? 0x9fd8ff : d.kind === 'hidden' ? 0x7f9cff : d.kind === 'bias' ? 0xe0b06a : 0x7fffc0;
      const g = addGroup(root, [d.x, d.y, d.z]);
      const core = new THREE.Mesh(coreGeo, new THREE.MeshStandardMaterial({
        color: 0x161c2b, emissive: new THREE.Color(hex), emissiveIntensity: 0.3, roughness: 0.26, metalness: 0.15,
      }));
      core.scale.setScalar(d.r);
      core.castShadow = true;
      g.add(core);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(d.r + 0.075, 0.011, 8, 30),
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(hex), emissive: new THREE.Color(hex), emissiveIntensity: 0.5,
          roughness: 0.3, metalness: 0.6, transparent: true, opacity: 0.85,
        }),
      );
      g.add(ring);
      this.nodes.push({
        group: g, core: core.material as THREE.MeshStandardMaterial,
        ring: ring.material as THREE.MeshStandardMaterial, baseY: d.y, phase: i * 1.3,
      });
      if (d.kind === 'input') {
        const hit = new THREE.Mesh(new THREE.SphereGeometry(0.31, 10, 8), new THREE.MeshBasicMaterial({ visible: false }));
        hit.userData.inputIndex = i;
        g.add(hit);
        this.pick(hit);
      }
    });

    // 连接线：线宽与亮度跟随权重
    const linkDefs: { from: number; to: number; kind: NetLink['kind'] }[] = [
      { from: 0, to: 2, kind: 'w1' }, { from: 1, to: 3, kind: 'w2' },
      { from: 2, to: 5, kind: 'unit' }, { from: 3, to: 5, kind: 'unit' }, { from: 4, to: 5, kind: 'bias' },
    ];
    for (const ld of linkDefs) {
      const a = new THREE.Vector3(defs[ld.from].x, defs[ld.from].y, defs[ld.from].z);
      const b = new THREE.Vector3(defs[ld.to].x, defs[ld.to].y, defs[ld.to].z);
      const mat = new THREE.MeshStandardMaterial({ color: 0x232f45, emissive: 0x5a8fd8, emissiveIntensity: 0.5, roughness: 0.4, metalness: 0.2 });
      const mesh = tubeBetween(root, a, b, 1, mat, 7);
      mesh.castShadow = false;
      mesh.scale.set(0.02, 1, 0.02);
      this.links.push({ mesh, mat, a, b, kind: ld.kind });
    }
    const pulseGeo = new THREE.SphereGeometry(0.05, 10, 8);
    const pulseMat = new THREE.MeshBasicMaterial({ color: 0xd9efff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    for (const link of this.links) {
      const mesh = new THREE.Mesh(pulseGeo, pulseMat);
      mesh.visible = false;
      root.add(mesh);
      this.pulses.push({ mesh, link, t: Math.random(), active: false });
    }
    // 少量装饰数据点
    const dataMat = new THREE.MeshStandardMaterial({ color: 0x394b7a, emissive: 0x2a3f77, emissiveIntensity: 0.9, roughness: 0.4 });
    for (let i = 0; i < 3; i++) {
      box(root, 0.07, 0.07, 0.07, dataMat, [-1.68, 0.14 + i * 0.12, 0.16 + (i % 2) * 0.16], [0.32, 0.45, 0.2], 'none');
    }
    this.refresh();
  }

  onFocus(): void {
    const ui = this.ctx.app.ui;
    ui.beginExperiment({
      title: '调权重、改偏置，让神经网络学会 OR 逻辑',
      objective: '这个神经元只有两个输入：先把输入按权重相加，加上偏置，再看加权和是否大于等于 0。目标是让四组输入 (0,0)、(1,0)、(0,1)、(1,1) 的输出分别为 0、1、1、1。',
      steps: ['拖动滑杆，观察权重 w1、w2 与偏置 b 如何改变输出', '让 OR 逻辑的四组测试全部通过'],
      hint: '偏置 b 就是激活门槛：b 必须小于 0，否则 (0,0) 也会输出 1。让 (1,0) 和 (0,1) 能越过门槛，再点「验证全部 4 组」。可以试试 w1 = 0.5、w2 = 0.5、b = -0.2。',
    });
    this.readout = readoutGrid([]);
    this.statusEl = hintBox('点击 3D 输入节点可以切换 0 / 1；拖动滑杆改变权重与偏置，屏幕与连线会同步变化。');
    ui.setMissionReadout(null);
    const host = ui.getMissionControlsHost();
    host.appendChild(this.readout.el);
    const mk = (label: string, min: number, max: number, value: number, onChange: (v: number) => void): SliderHandle =>
      slider({ label, min, max, step: 0.1, value, format: (v) => v.toFixed(1), onChange });
    this.w1Slider = mk('权重 w1', -1, 1, this.w1, (v) => { this.w1 = v; this.onParamChange(); });
    this.w2Slider = mk('权重 w2', -1, 1, this.w2, (v) => { this.w2 = v; this.onParamChange(); });
    this.biasSlider = mk('偏置 b（激活门槛）', -2, 2, this.bias, (v) => { this.bias = v; this.onParamChange(); });
    for (const s of [this.w1Slider, this.w2Slider, this.biasSlider]) host.appendChild(s.el);
    this.comboEl = monoNote('');
    host.appendChild(this.comboEl);
    this.inputBtns = [0, 1].map((i) => miniButton(`输入 x${i + 1} = ${this.inputs[i]}`, () => this.toggleInput(i)));
    host.appendChild(buttonRow(this.inputBtns));
    host.appendChild(this.statusEl);
    host.appendChild(buttonRow([
      miniButton('演示 OR', () => {
        this.applyWeights(1, 1, -0.5);
        this.ctx.app.audio.step();
        if (this.statusEl) {
          this.statusEl.innerHTML =
            '小智已填入一组能实现 OR 的参数：w1 = 1、w2 = 1、b = -0.5。点「验证全部 4 组」看看结果，再试着拖一拖滑块，观察输出怎样变化。';
        }
      }),
      miniButton('验证全部 4 组', () => this.verify()),
      miniButton('恢复初始权重', () => this.resetWeights()),
    ]));
    ui.setMissionReset(() => this.resetWeights());
    this.completed = this.ctx.app.progress.isZoneCompleted('ai');
    if (this.completed) this.stepPass = true;
    this.refresh();
    this.syncUI();
    this.ctx.app.audio.open();
  }

  onBlur(): void {
    this.readout = null; this.statusEl = null; this.comboEl = null;
    this.w1Slider = null; this.w2Slider = null; this.biasSlider = null;
    this.inputBtns = [];
    this.mute = false;
  }

  /* ---------- 判定与状态 ---------- */

  async demonstrate(demo: ExhibitDemonstration): Promise<void> {
    const { inputs, w1, w2, bias, stepSeen } = this;
    demo.restore(() => {
      this.inputs = inputs;
      this.applyWeights(w1, w2, bias);
      this.stepSeen = stepSeen;
      this.syncUI();
    });
    this.inputs = [0, 0];
    this.applyWeights(1, 1, -0.5);
    await demo.narrate(CINEMA_VOICE.neuron[0]);
    this.toggleInput(0);
    await demo.narrate(CINEMA_VOICE.neuron[1]);
    this.toggleInput(0);
    this.toggleInput(1);
    await demo.narrate(CINEMA_VOICE.neuron[2]);
  }

  private act(x1: number, x2: number): number { return this.w1 * x1 + this.w2 * x2 + this.bias >= 0 ? 1 : 0; }

  private passCount(): number {
    let n = 0;
    COMBOS.forEach((c, i) => { if (this.act(c[0], c[1]) === TARGETS[i]) n += 1; });
    return n;
  }

  private onParamChange(): void {
    if (this.mute) return;
    this.stepSeen = true;
    this.refresh();
    this.syncUI();
  }

  private applyWeights(w1: number, w2: number, b: number): void {
    this.mute = true;
    this.w1 = w1; this.w2 = w2; this.bias = b;
    this.w1Slider?.set(w1); this.w2Slider?.set(w2); this.biasSlider?.set(b);
    this.mute = false;
    this.stepSeen = true;
    this.refresh();
    this.syncUI();
  }

  private resetWeights(): void {
    this.inputs = [1, 0];
    this.applyWeights(0.5, 0.5, -0.8);
    if (this.statusEl) this.statusEl.innerHTML = '已恢复初始权重：w1 = 0.5、w2 = 0.5、b = -0.8，这时 OR 逻辑还不成立。';
    this.ctx.app.audio.click();
  }

  private toggleInput(i: number): void {
    this.inputs[i] = this.inputs[i] === 1 ? 0 : 1;
    this.stepSeen = true;
    this.ctx.app.audio.click();
    this.refresh();
    this.syncUI();
  }

  private verify(): void {
    const bad: string[] = [];
    COMBOS.forEach((c, i) => {
      const z = this.w1 * c[0] + this.w2 * c[1] + this.bias;
      const out = z >= 0 ? 1 : 0;
      if (out !== TARGETS[i]) bad.push(`(${c[0]},${c[1]}) 应为 ${TARGETS[i]}，实际为 ${out}（z = ${z.toFixed(1)}）`);
    });
    this.stepSeen = true;
    if (bad.length === 0) {
      this.stepPass = true;
      this.glow = 1;
      this.ctx.app.audio.success();
      this.ctx.app.ui.setMissionFeedback('<b>OR 分类完成</b>四组测试全部通过。权重 w1、w2 决定每个输入有多重要；偏置 b 决定激活的门槛。加权和达到门槛，神经元才输出 1 —— 这正是神经网络学习的最小单元。', 'good');
      this.ctx.app.ui.setMissionStatus('四组测试全部通过，主实验完成。', 'good');
      this.refresh();
      this.syncUI();
      if (!this.completed) {
        this.completed = true;
        this.ctx.app.progress.completeZoneExperiment('ai');
      }
    } else {
      this.ctx.app.audio.error();
      this.ctx.app.ui.setMissionFeedback(`<b>还有 ${bad.length} 组不正确</b>${bad.slice(0, 2).join('；')}。提示：先把 b 调到小于 0，让 (0,0) 输出 0；再让 (1,0)、(0,1) 的加权和越过 0。`, 'bad');
      this.ctx.app.ui.setMissionStatus(`验证未通过：有 ${bad.length} 组不符合 OR 真值表。`, 'bad');
      this.refresh();
      this.syncUI();
    }
  }

  private setNode(i: number, intensity: number): void {
    const n = this.nodes[i];
    if (!n) return;
    n.core.emissiveIntensity = intensity;
    n.ring.emissiveIntensity = 0.35 + intensity * 0.35;
    n.ring.opacity = 0.5 + Math.min(0.5, intensity * 0.2);
  }

  private setHidden(i: number, value: number): void {
    const n = this.nodes[i];
    if (!n) return;
    const mag = clamp(Math.abs(value) / 1.2, 0, 1);
    const hex = value >= 0 ? 0x6fb6ff : 0xe0a860;
    n.core.emissive.setHex(hex);
    n.core.emissiveIntensity = 0.15 + mag * 2.1;
    n.ring.emissive.setHex(hex);
    n.ring.emissiveIntensity = 0.3 + mag * 1.4;
  }

  private linkWeight(link: NetLink): number {
    return link.kind === 'w1' ? this.w1 : link.kind === 'w2' ? this.w2 : link.kind === 'bias' ? this.bias : 1;
  }

  /** 同步 3D 视觉与屏幕 */
  private refresh(): void {
    const h1 = this.w1 * this.inputs[0]; const h2 = this.w2 * this.inputs[1];
    const z = h1 + h2 + this.bias; const out = z >= 0 ? 1 : 0;
    this.setNode(0, this.inputs[0] ? 2.5 : 0.16);
    this.setNode(1, this.inputs[1] ? 2.5 : 0.16);
    this.setHidden(2, h1);
    this.setHidden(3, h2);
    this.setNode(4, 1.6);
    const o = this.nodes[5];
    if (o) {
      o.core.emissive.setHex(out === 1 ? 0x7fffc0 : 0x2a3346);
      o.core.emissiveIntensity = out === 1 ? 2.6 : 0.18;
      o.ring.emissiveIntensity = out === 1 ? 1.9 : 0.25;
      o.ring.opacity = out === 1 ? 1 : 0.45;
    }
    for (const link of this.links) {
      const w = this.linkWeight(link);
      const mag = clamp(Math.abs(w) / (link.kind === 'bias' ? 2 : 1), 0, 1);
      const t = 0.008 + mag * 0.026;
      link.mesh.scale.set(t, 1, t);
      if (mag < 0.05) { link.mat.emissive.setHex(0x33404f); link.mat.emissiveIntensity = 0.22; }
      else if (w >= 0) { link.mat.emissive.setHex(0x6fb6ff); link.mat.emissiveIntensity = 0.35 + mag * 1.45; }
      else { link.mat.emissive.setHex(0xe0a860); link.mat.emissiveIntensity = 0.35 + mag * 1.45; }
    }
    const active = [this.inputs[0] === 1, this.inputs[1] === 1, Math.abs(h1) > 0.01, Math.abs(h2) > 0.01, Math.abs(this.bias) > 0.01];
    this.pulses.forEach((p, i) => { p.active = active[i] === true; });
    this.draw();
  }

  private syncUI(): void {
    if (!this.readout) return;
    const z = this.w1 * this.inputs[0] + this.w2 * this.inputs[1] + this.bias;
    const out = z >= 0 ? 1 : 0;
    this.readout.update([
      { label: '当前输出 y', value: out === 1 ? '1' : '0', accent: true },
      { label: '加权和 z', value: z.toFixed(2) },
      { label: '四组通过', value: `${this.passCount()}/4` },
      { label: '目标逻辑', value: 'OR' },
    ]);
    this.ctx.app.ui.setMissionSteps([this.stepSeen, this.stepPass]);
    this.inputBtns.forEach((btn, i) => { btn.textContent = `输入 x${i + 1} = ${this.inputs[i]}`; });
    if (this.comboEl) {
      const combos = COMBOS.map((c, i) => {
        const pred = this.act(c[0], c[1]);
        return `${c[0]}${c[1]}→${pred}${pred === TARGETS[i] ? '✓' : '✗'}`;
      }).join('  ');
      this.comboEl.textContent = `四组预测：${combos}（目标 00→0，10/01/11→1）`;
    }
    if (this.statusEl) {
      this.statusEl.innerHTML = this.stepPass
        ? 'OR 逻辑已经学会：权重决定每个输入有多重要，偏置决定激活的门槛。'
        : `当前一组输入是 x1 = ${this.inputs[0]}、x2 = ${this.inputs[1]}。拖动滑杆，观察加权和与输出的变化。`;
    }
  }

  private draw(): void {
    const { ctx, canvas } = this.display;
    const W = canvas.width; const H = canvas.height;
    fillScreen(this.display, '#060912', true);
    drawPanelFrame(ctx, W, H, ACCENT, 'NEURAL NET · OR 分类实验');
    const z = this.w1 * this.inputs[0] + this.w2 * this.inputs[1] + this.bias;
    const out = z >= 0 ? 1 : 0;
    const passed = this.passCount();
    // 决策平面
    const px = 34; const py = 86; const pw = 372; const ph = 372;
    rect(ctx, px, py, pw, ph, 'rgba(255,255,255,0.04)');
    const N = 24;
    ctx.fillStyle = 'rgba(85,102,201,0.3)';
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const u = (i + 0.5) / N; const v = (j + 0.5) / N;
        if (this.w1 * u + this.w2 * v + this.bias >= 0) {
          ctx.fillRect(px + (i * pw) / N, py + ph - ((j + 1) * ph) / N, pw / N + 0.5, ph / N + 0.5);
        }
      }
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.09)'; ctx.lineWidth = 1;
    for (let k = 0; k <= 4; k++) {
      ctx.beginPath(); ctx.moveTo(px + (k * pw) / 4, py); ctx.lineTo(px + (k * pw) / 4, py + ph); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(px, py + (k * ph) / 4); ctx.lineTo(px + pw, py + (k * ph) / 4); ctx.stroke();
    }
    ctx.strokeStyle = COOL; ctx.lineWidth = 3;
    ctx.beginPath();
    let on = false;
    if (Math.abs(this.w2) > 1e-4) {
      for (let k = 0; k <= 64; k++) {
        const u = k / 64; const v = -(this.w1 * u + this.bias) / this.w2;
        if (v < 0 || v > 1) { on = false; continue; }
        if (!on) { ctx.moveTo(px + u * pw, py + ph - v * ph); on = true; } else ctx.lineTo(px + u * pw, py + ph - v * ph);
      }
    } else if (Math.abs(this.w1) > 1e-4) {
      const u = clamp(-this.bias / this.w1, 0, 1);
      ctx.moveTo(px + u * pw, py); ctx.lineTo(px + u * pw, py + ph);
    }
    ctx.stroke();
    COMBOS.forEach((c, i) => {
      const pred = this.act(c[0], c[1]);
      const ok = pred === TARGETS[i];
      const gx = px + c[0] * pw; const gy = py + ph - c[1] * ph;
      ctx.beginPath(); ctx.arc(gx, gy, 9, 0, Math.PI * 2);
      ctx.fillStyle = ok ? GOOD : '#ff8a7a'; ctx.fill();
      ctx.strokeStyle = 'rgba(6,9,18,0.9)'; ctx.lineWidth = 2; ctx.stroke();
      if (this.inputs[0] === c[0] && this.inputs[1] === c[1]) {
        ctx.beginPath(); ctx.arc(gx, gy, 16, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.stroke();
      }
      txt(ctx, `(${c[0]},${c[1]})→${pred}`, gx + (c[0] === 1 ? -14 : 14), gy + (c[1] === 1 ? 28 : -14), 17, 'rgba(255,255,255,0.72)', { mono: true, align: c[0] === 1 ? 'right' : 'left' });
    });
    txt(ctx, 'x1', px + pw - 12, py + ph - 14, 20, 'rgba(255,255,255,0.5)', { mono: true, align: 'right' });
    txt(ctx, 'x2', px + 12, py + 26, 20, 'rgba(255,255,255,0.5)', { mono: true });
    txt(ctx, '蓝色区域：网络输出 1', px, py - 14, 17, 'rgba(255,255,255,0.35)');
    // 右侧读数
    const rx = 444;
    txt(ctx, '当前输入', rx, 108, 20, 'rgba(255,255,255,0.42)');
    txt(ctx, `x1 = ${this.inputs[0]}    x2 = ${this.inputs[1]}`, rx, 150, 32, '#e8ecff', { mono: true, weight: 600 });
    txt(ctx, String(out), rx, 238, 72, out === 1 ? GOOD : 'rgba(255,255,255,0.45)', { mono: true, weight: 700 });
    txt(ctx, '输出 y', rx + 54, 234, 20, 'rgba(255,255,255,0.42)');
    txt(ctx, `z = ${this.w1.toFixed(1)}×${this.inputs[0]} + ${this.w2.toFixed(1)}×${this.inputs[1]} + (${this.bias.toFixed(1)}) = ${z.toFixed(2)}`, rx, 276, 18, 'rgba(255,255,255,0.66)', { mono: true, max: 552 });
    txt(ctx, '阈值 0：加权和 ≥ 0 时神经元激活', rx, 302, 17, 'rgba(255,255,255,0.35)');
    const rows: { label: string; v: number; max: number }[] = [
      { label: 'w1', v: this.w1, max: 1 }, { label: 'w2', v: this.w2, max: 1 }, { label: 'b', v: this.bias, max: 2 },
    ];
    rows.forEach((row, i) => {
      const y = 344 + i * 38;
      txt(ctx, row.label, rx, y + 6, 20, 'rgba(255,255,255,0.5)', { mono: true });
      const bx = rx + 50; const bw = 300; const mid = bx + bw / 2;
      rect(ctx, bx, y - 9, bw, 17, 'rgba(255,255,255,0.08)');
      const len = (row.v / row.max) * (bw / 2);
      rect(ctx, Math.min(mid, mid + len), y - 9, Math.abs(len), 17, row.v >= 0 ? 'rgba(111,182,255,0.85)' : 'rgba(224,168,96,0.85)');
      rect(ctx, mid - 1, y - 12, 2, 23, 'rgba(255,255,255,0.22)');
      txt(ctx, row.v.toFixed(1), rx + 548, y + 7, 21, '#e8ecff', { mono: true, weight: 600, align: 'right' });
    });
    txt(ctx, '四组测试', rx, 474, 18, 'rgba(255,255,255,0.4)');
    COMBOS.forEach((c, i) => {
      const pred = this.act(c[0], c[1]);
      const ok = pred === TARGETS[i];
      txt(ctx, `${ok ? '✓' : '✗'} (${c[0]},${c[1]}) → ${pred}`, rx + (i % 2) * 272, 506 + Math.floor(i / 2) * 30, 20, ok ? GOOD : '#ff8a7a', { mono: true });
    });
    if (passed === 4) {
      rect(ctx, px, 484, pw, 54, 'rgba(127,255,192,0.12)');
      ctx.strokeStyle = 'rgba(127,255,192,0.6)'; ctx.lineWidth = 2; ctx.strokeRect(px, 484, pw, 54);
      txt(ctx, '✓ 四组全部正确 · OR 逻辑已学会', px + pw / 2, 518, 23, GOOD, { weight: 600, align: 'center' });
    } else {
      txt(ctx, `已通过 ${passed}/4 组 · 目标：00→0，10→1，01→1，11→1`, px, 518, 17, 'rgba(255,255,255,0.3)', { max: pw });
    }
    this.display.markDirty();
  }

  update(dt: number, elapsed: number): void {
    for (const n of this.nodes) {
      n.group.position.y = n.baseY + Math.sin(elapsed * 1.3 + n.phase) * 0.018;
      n.group.rotation.z = Math.sin(elapsed * 0.6 + n.phase) * 0.05;
    }
    for (const p of this.pulses) {
      if (p.active) {
        p.mesh.visible = true;
        p.t = p.t + dt * 1.15 > 1 ? p.t + dt * 1.15 - 1 : p.t + dt * 1.15;
        p.mesh.position.lerpVectors(p.link.a, p.link.b, p.t);
        p.mesh.scale.setScalar(0.7 + 0.45 * Math.sin(p.t * Math.PI));
      } else p.mesh.visible = false;
    }
    if (this.ambient) {
      this.ambient.position.y = Math.sin(elapsed * 0.4) * 0.22;
      (this.ambient.material as THREE.PointsMaterial).opacity = 0.32 + 0.16 * (0.5 + 0.5 * Math.sin(elapsed * 0.9));
    }
    if (this.glow > 0) {
      this.glow = Math.max(0, this.glow - dt * 0.35);
      const o = this.nodes[5];
      if (o) o.ring.emissiveIntensity = 1.6 + this.glow * 2.4;
    }
  }

  onPointerDown(_e: PointerEvent, info: PointerInfo): boolean {
    if (!info.hit) return false;
    const index = info.hit.object.userData.inputIndex;
    if (typeof index !== 'number') return false;
    this.toggleInput(index);
    return true;
  }

  debugSolve(): void {
    this.inputs = [1, 0];
    this.applyWeights(0.5, 0.5, -0.2);
    this.verify();
  }
}

/* ====================================================================== */
/* 2. GPU 与并行计算                                                       */
/* ====================================================================== */

const RACE_CPU = 1.2;
const RACE_GPU = 0.3;

class GPUExhibit extends Exhibit {
  readonly id = 'gpu';
  readonly knowledgeId = 'gpu';
  readonly zone: ExhibitZone;
  readonly name = 'GPU 与并行计算';
  readonly years = '1999 年至今天';

  private spinning = true; private mode: 'ai' | 'game' = 'ai'; private fanSpeed = 0.8;
  private fans: THREE.Group[] = [];
  private cpuDots: THREE.Mesh[] = []; private gpuDots: THREE.Mesh[] = [];
  private raceTime = 0; private raceRunning = false; private raceFinished = false;
  private cpuDone = 0; private gpuDone = 0; private redraw = 0;
  private spec: 'gpu' | 'chip' | 'fan' = 'gpu';
  private stepSeen = false; private stepRace = false;
  private display = createScreenCanvas(1024, 448);
  private readout: ReadoutHandle | null = null; private statusEl: HTMLElement | null = null;
  private startBtn: HTMLButtonElement | null = null; private modeBtn: HTMLButtonElement | null = null;

  constructor(zone: ExhibitZone) {
    super();
    this.zone = zone;
    this.promptVerb = '按 E 靠近显卡，看看它怎样并行计算';
    this.focusHint = '点击风扇切换旋转 · 点击芯片查看参数 · 使用右侧按钮做并行计算对比';
    this.interactRadius = 5.0;
    this.markerHeight = 3.2;
  }

  protected build(_ctx: ExhibitContext): void {
    createPlinth(this.group, { w: 3.3, d: 1.8, h: 0.72, x: 0, z: 0, accent: ACCENT, title: 'GPU 与并行计算', subtitle: '成千上万个小核心同时开工', labelWidth: 1.4 });
    const root = addGroup(this.group, [0, 0.78, 0]);
    const standMat = new THREE.MeshStandardMaterial({ color: 0x222a36, roughness: 0.4, metalness: 0.7 });
    const pcbMat = new THREE.MeshStandardMaterial({ color: 0x121620, roughness: 0.52, metalness: 0.3 });
    const shroudMat = new THREE.MeshStandardMaterial({ color: 0x1b2028, roughness: 0.42, metalness: 0.55 });
    const finMat = new THREE.MeshStandardMaterial({ color: 0x8d98a5, roughness: 0.28, metalness: 0.88 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.24, metalness: 0.95 });
    const siliconMat = new THREE.MeshStandardMaterial({ color: 0xaab6c2, roughness: 0.16, metalness: 0.92 });
    // 屏幕支架与屏幕
    for (const sx of [-1.42, 1.42]) box(root, 0.07, 2.5, 0.07, standMat, [sx, 1.24, -0.32]);
    box(root, 2.94, 0.05, 0.08, standMat, [0, 2.47, -0.32]);
    screen(root, this.display.texture, 2.35, 1.03, [0, 1.98, -0.3], [-0.22, 0, 0]);

    // 显卡：黑色 PCB + 鳍片 + 双风扇 + 外露芯片 + 金手指 + 供电
    const card = addGroup(root, [0, 0.9, 0], [-0.22, 0, 0]);
    box(card, 2.5, 1.15, 0.05, pcbMat);
    for (let i = 0; i < 11; i++) box(card, 0.035, 1.32, 0.16, finMat, [-1 + i * 0.2, 0, -0.08], [0, 0, 0], 'none');
    box(card, 2.56, 0.18, 0.12, shroudMat, [0, 0.49, 0.03]);
    box(card, 2.56, 0.14, 0.12, shroudMat, [0, -0.49, 0.03]);
    for (const sx of [-1, 1]) box(card, 0.16, 1.08, 0.12, shroudMat, [sx * 1.2, 0, 0.03]);
    for (const fx of [-0.68, 0.68]) {
      const fan = addGroup(card, [fx, 0.02, 0.1]);
      fan.add(new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.045, 10, 34), shroudMat));
      const blades = new THREE.Group();
      fan.add(blades);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        box(blades, 0.05, 0.2, 0.016, shroudMat, [Math.cos(a) * 0.15, Math.sin(a) * 0.15, 0], [0, 0, a - Math.PI / 2], 'none');
      }
      cyl(fan, 0.05, 0.05, 0.06, siliconMat, [0, 0, 0.02], 14, [Math.PI / 2, 0, 0], 'none');
      const cap = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.012, 8, 22), emissiveMat(0x2b3b66, ACCENT_HEX, 2.4));
      cap.position.z = 0.035;
      fan.add(cap);
      const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.12, 14), new THREE.MeshBasicMaterial({ visible: false }));
      hit.rotation.x = Math.PI / 2;
      hit.position.z = 0.06;
      hit.userData.fan = true;
      fan.add(hit);
      this.pick(hit);
      this.fans.push(blades);
    }
    box(card, 0.36, 0.32, 0.06, siliconMat, [0, 0.06, 0.075]);
    for (let i = 0; i < 4; i++) {
      box(card, 0.05, 0.05, 0.05, goldMat, [(i < 2 ? -1 : 1) * 0.12, 0.06 + (i % 2 === 0 ? 0.12 : -0.12), 0.105], [0, 0, 0], 'none');
    }
    const vramMat = new THREE.MeshStandardMaterial({ color: 0x1d2430, roughness: 0.5, metalness: 0.4 });
    for (const [vx, vy] of [[-0.2, 0.4], [0, 0.4], [0.2, 0.4], [-0.2, -0.3], [0, -0.3], [0.2, -0.3], [-0.27, 0.06], [0.27, 0.06]] as const) {
      box(card, 0.14, 0.1, 0.03, vramMat, [vx, vy, 0.065], [0, 0, 0], 'none');
    }
    const chipHit = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.9, 0.16), new THREE.MeshBasicMaterial({ visible: false }));
    chipHit.position.z = 0.09;
    chipHit.userData.chip = true;
    card.add(chipHit);
    this.pick(chipHit);
    box(card, 1.5, 0.07, 0.1, goldMat, [0, -0.6, 0], [0, 0, 0], 'none');
    box(card, 0.2, 0.02, 0.11, pcbMat, [-0.3, -0.6, 0.005], [0, 0, 0], 'none');
    box(card, 0.05, 1.05, 0.18, MAT.steel, [-1.28, -0.02, 0]);
    box(card, 0.34, 0.12, 0.16, MAT.blackMetal, [0.62, 0.62, 0]);
    for (let i = 0; i < 4; i++) box(card, 0.03, 0.04, 0.17, goldMat, [0.52 + i * 0.06, 0.66, 0], [0, 0, 0], 'none');
    plate(card, 'AI COMPUTE · 24GB', 0.92, 0.13, [0.1, 0.49, 0.095], { bg: '#0c1220', color: COOL });
    for (const sx of [-0.9, 0.9]) box(root, 0.08, 0.5, 0.08, standMat, [sx, 0.2, -0.08], [0.35, 0, 0]);
    box(root, 2.3, 0.05, 0.5, standMat, [0, 0.02, 0.02]);

    // 底部 CPU / GPU 核心指示灯
    box(root, 2.95, 0.02, 0.26, MAT.blackMetal, [0, -0.045, 0.62], [0, 0, 0], 'none');
    const dotGeo = new THREE.SphereGeometry(0.032, 8, 6);
    const addDot = (hex: number, x: number, z: number): THREE.Mesh => {
      const dot = new THREE.Mesh(dotGeo, new THREE.MeshStandardMaterial({ color: 0x1a2230, emissive: new THREE.Color(hex), emissiveIntensity: 0.12, roughness: 0.4 }));
      dot.position.set(x, -0.005, z);
      root.add(dot);
      return dot;
    };
    for (let i = 0; i < 4; i++) this.cpuDots.push(addDot(0x6fb6ff, -1.05 + i * 0.14, 0.58));
    for (let i = 0; i < 16; i++) this.gpuDots.push(addDot(0x7fffc0, -0.45 + (i % 8) * 0.13, 0.56 + Math.floor(i / 8) * 0.09));
    this.syncCores();
    this.draw();
  }

  onFocus(): void {
    const ui = this.ctx.app.ui;
    ui.beginExperiment({
      title: '让 16 个任务同时开工',
      objective: 'CPU 只有 4 个核心，16 个任务要分 4 轮做完；GPU 有 16 个核心，可以让所有任务同时开始。点击「开始计算」，比较两者的耗时。',
      steps: ['点击风扇、芯片或按钮，认识显卡的结构', '点击「开始计算」，比较 CPU 与 GPU 的耗时'],
      hint: 'CPU 像少数几位全能专家，GPU 像一大群各做一件小事的工人。面对大量重复的简单运算，人多的一方更快。',
    });
    this.readout = readoutGrid([]);
    this.statusEl = hintBox('点击 3D 风扇可以切换旋转与停止；点击中央的 GPU 芯片可以查看参数。');
    ui.setMissionReadout(null);
    const host = ui.getMissionControlsHost();
    host.appendChild(this.readout.el);
    this.startBtn = miniButton('开始计算', () => this.startRace());
    this.modeBtn = miniButton(this.modeLabel(), () => this.toggleMode());
    host.appendChild(buttonRow([this.startBtn, this.modeBtn, miniButton('停止风扇', () => this.toggleFan()), miniButton('重置', () => this.resetRace())]));
    host.appendChild(this.statusEl);
    ui.setMissionReset(() => this.resetRace());
    this.modeBtn.textContent = this.modeLabel();
    this.syncUI();
    this.draw();
    this.ctx.app.audio.open();
  }

  onBlur(): void { this.readout = null; this.statusEl = null; this.startBtn = null; this.modeBtn = null; }

  private modeLabel(): string { return this.mode === 'ai' ? '切换到游戏模式' : '切换到深度学习模式'; }

  private toggleFan(): void {
    this.spinning = !this.spinning;
    this.spec = 'fan';
    this.stepSeen = true;
    this.ctx.app.audio.click();
    this.ctx.app.ui.setMissionStatus(this.spinning ? '风扇开始旋转：高负载时转速加快，把热量带走。' : '风扇已停止：没有散热，芯片会迅速升温。', 'info');
    this.syncUI();
    this.draw();
  }

  private toggleMode(): void {
    this.mode = this.mode === 'ai' ? 'game' : 'ai';
    this.spinning = true;
    this.stepSeen = true;
    this.ctx.app.audio.click();
    this.ctx.app.ui.setMissionStatus(this.mode === 'ai' ? '深度学习模式：风扇提速，显存与核心持续满负载。' : '游戏模式：重点变成画面渲染，风扇更欢快地转动。', 'info');
    this.syncUI();
    this.draw();
  }

  private startRace(): void {
    if (this.raceRunning) return;
    this.raceRunning = true; this.raceFinished = false; this.raceTime = 0;
    this.cpuDone = 0; this.gpuDone = 0; this.spinning = true; this.stepSeen = true;
    this.ctx.app.audio.step();
    this.ctx.app.ui.setMissionStatus('CPU 与 GPU 同时开始处理 16 个任务……', 'info');
    this.syncCores();
    this.syncUI();
    this.draw();
  }

  private finishRace(): void {
    this.cpuDone = 16; this.gpuDone = 16;
    this.raceRunning = false; this.raceFinished = true; this.stepRace = true;
    this.syncCores();
    this.draw();
    this.syncUI();
    this.ctx.app.audio.success();
    this.ctx.app.ui.setMissionFeedback('<b>并行计算实验完成</b>16 个任务：CPU 的 4 个核心要分 4 轮做完，用时约 1.20 秒；GPU 的 16 个核心同时开工，只用 0.30 秒。核心数量多、又适合重复的简单运算，这就是 GPU 训练人工智能的秘密。', 'good');
    this.ctx.app.ui.setMissionStatus('GPU 0.30 秒完成，CPU 1.20 秒完成。', 'good');
  }

  private resetRace(): void {
    this.raceTime = 0; this.raceRunning = false; this.raceFinished = false;
    this.cpuDone = 0; this.gpuDone = 0; this.spec = 'gpu';
    this.syncCores();
    this.syncUI();
    this.draw();
    this.ctx.app.audio.click();
    this.ctx.app.ui.setMissionStatus('并行计算对比已重置。', 'info');
  }

  private syncCores(): void {
    this.cpuDots.forEach((d, i) => { (d.material as THREE.MeshStandardMaterial).emissiveIntensity = i < this.cpuDone ? 2.4 : 0.12; });
    this.gpuDots.forEach((d, i) => { (d.material as THREE.MeshStandardMaterial).emissiveIntensity = i < this.gpuDone ? 2.4 : 0.12; });
  }

  private syncUI(): void {
    if (!this.readout) return;
    const t = this.raceFinished ? null : this.raceTime;
    this.readout.update([
      { label: '风扇', value: this.spinning ? '旋转中' : '已停止' },
      { label: '模式', value: this.mode === 'ai' ? '深度学习' : '游戏' },
      { label: 'CPU 用时', value: t === null ? '1.20 s' : `${Math.min(RACE_CPU, t).toFixed(2)} s` },
      { label: 'GPU 用时', value: t === null ? '0.30 s' : `${Math.min(RACE_GPU, t).toFixed(2)} s`, accent: true },
    ]);
    this.ctx.app.ui.setMissionSteps([this.stepSeen, this.stepRace]);
    if (this.startBtn) this.startBtn.disabled = this.raceRunning;
    if (this.modeBtn) this.modeBtn.textContent = this.modeLabel();
    if (this.statusEl) {
      this.statusEl.innerHTML = this.raceFinished
        ? '16 个任务：CPU 4 核分了 4 轮，GPU 16 核同时完成。可以再运行一次观察过程。'
        : '任务相同、每个任务耗时相同，区别只在「同时能开几个工位」。';
    }
  }

  private draw(): void {
    const { ctx, canvas } = this.display;
    const W = canvas.width; const H = canvas.height;
    fillScreen(this.display, '#060a12', true);
    drawPanelFrame(ctx, W, H, ACCENT, 'PARALLEL COMPUTE · CPU vs GPU');
    // CPU：4 核 × 4 轮
    txt(ctx, 'CPU · 4 个核心，每轮只能做 4 个任务', 32, 94, 19, 'rgba(255,255,255,0.55)');
    for (let i = 0; i < 16; i++) {
      rect(ctx, 34 + (i % 4) * 54, 108 + Math.floor(i / 4) * 42, 44, 30, i < this.cpuDone ? '#6fb6ff' : 'rgba(255,255,255,0.09)');
    }
    txt(ctx, `${Math.min(RACE_CPU, this.raceFinished ? RACE_CPU : this.raceTime).toFixed(2)} s`, 34, 322, 26, '#e8ecff', { mono: true, weight: 600 });
    txt(ctx, `${this.cpuDone}/16 个任务`, 34, 344, 17, 'rgba(255,255,255,0.35)');
    ctx.strokeStyle = 'rgba(255,255,255,0.1)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(496, 80); ctx.lineTo(496, 350); ctx.stroke();
    // GPU：16 核同时开工
    txt(ctx, 'GPU · 16 个核心，16 个任务同时开工', 522, 94, 19, 'rgba(255,255,255,0.55)');
    for (let i = 0; i < 16; i++) {
      rect(ctx, 524 + (i % 8) * 50, 108 + Math.floor(i / 8) * 42, 40, 30, i < this.gpuDone ? GOOD : 'rgba(255,255,255,0.09)');
    }
    txt(ctx, `${Math.min(RACE_GPU, this.raceFinished ? RACE_GPU : this.raceTime).toFixed(2)} s`, 524, 322, 26, '#e8ecff', { mono: true, weight: 600 });
    txt(ctx, `${this.gpuDone}/16 个任务`, 524, 344, 17, 'rgba(255,255,255,0.35)');
    txt(ctx, this.raceFinished ? '同样 16 个任务：GPU 只用 0.30 秒，比 CPU 快 4 倍' : this.raceRunning ? '计算中：注意两边的任务格点亮速度……' : '等待开始：点击「开始计算」，让 CPU 与 GPU 同时开工', 32, 382, 22, this.raceFinished ? GOOD : 'rgba(255,255,255,0.42)', { weight: 600, max: W - 64 });
    // 参数说明
    rect(ctx, 32, 398, W - 64, 38, 'rgba(255,255,255,0.09)');
    const info = this.spec === 'chip'
      ? 'GPU 芯片：上万个计算核心，显存 24 GB，专做并行乘加运算。'
      : this.spec === 'fan'
        ? `散热风扇${this.spinning ? '正在旋转' : '已经停转'}：高负载时自动提速，把热量带走。`
        : '显卡（GPU）：大量简单核心 + 高带宽显存，擅长矩阵运算。（原理示意）';
    txt(ctx, info, 44, 422, 18, 'rgba(255,255,255,0.72)', { max: W - 96 });
    this.display.markDirty();
  }

  update(dt: number): void {
    const target = this.spinning ? (this.mode === 'ai' ? 1.15 : 1.7) : 0;
    this.fanSpeed += (target - this.fanSpeed) * (1 - Math.exp(-3.2 * dt));
    if (this.fanSpeed > 0.004) {
      this.fans.forEach((fan, i) => { fan.rotation.z += dt * this.fanSpeed * 8 * (i === 0 ? 1 : -1); });
    }
    if (!this.raceRunning) return;
    this.raceTime += dt;
    this.cpuDone = Math.min(16, Math.floor(this.raceTime / 0.3) * 4);
    this.gpuDone = Math.min(16, Math.floor((this.raceTime / RACE_GPU) * 16));
    this.syncCores();
    this.redraw += dt;
    if (this.redraw > 0.06) { this.redraw = 0; this.draw(); }
    if (this.raceTime >= RACE_CPU + 0.12) this.finishRace();
  }

  onPointerDown(_e: PointerEvent, info: PointerInfo): boolean {
    if (!info.hit) return false;
    if (info.hit.object.userData.fan) { this.toggleFan(); return true; }
    if (!info.hit.object.userData.chip) return false;
    this.spec = 'chip';
    this.stepSeen = true;
    this.ctx.app.audio.step();
    this.ctx.app.ui.setMissionStatus('GPU 芯片：一颗芯片里有上万个计算核心，周围是显存颗粒。显存 24 GB，带宽约 1 TB/s。', 'good');
    this.syncUI();
    this.draw();
    return true;
  }

  debugSolve(): void {
    this.stepSeen = true;
    this.startRace();
    this.raceTime = RACE_CPU + 0.12;
    this.finishRace();
  }
}

/* ====================================================================== */
/* 3. 机器学习流水线                                                       */
/* ====================================================================== */

interface Station { group: THREE.Group; light: THREE.MeshStandardMaterial; }
const STAGES = ['数据', '训练', '模型', '预测'];
const STAGE_DESC = [
  '数据：没有好数据，再强的模型也学不到规律。样本要整理、清洗，还要分清训练集与测试集。',
  '训练：把数据喂给模型，比较预测与答案的差距，再一点点调整参数。损失曲线会随训练逐步下降。',
  '模型：训练好的模型其实就是一大堆参数。它把数据中的规律压缩在自己的权重里。',
  '预测：把没见过的新数据交给模型，让它给出判断。准确率再高，也需要人来检查结果。',
];

class MLPipelineExhibit extends Exhibit {
  readonly id = 'ml-pipeline';
  readonly knowledgeId = 'ml-pipeline';
  readonly zone: ExhibitZone;
  readonly name = '机器学习流水线';
  readonly years = '1950 年代至今天';

  private stations: Station[] = [];
  private packets: THREE.Mesh[] = [];
  private model: THREE.Mesh | null = null; private modelRing: THREE.Mesh | null = null;
  private gear: THREE.Mesh | null = null; private bars: THREE.Mesh[] = [];
  private activeStage = 0;
  private visited = [false, false, false, false];
  private stepVisit = false; private stepTrain = false;
  private training = false; private finished = false;
  private trainT = 0; private accuracy = 0.2; private stage = 0;
  private losses: number[] = []; private lossTimer = 0; private redraw = 0;
  private display = createScreenCanvas(1024, 448);
  private predDisplay = createScreenCanvas(256, 160);
  private readout: ReadoutHandle | null = null; private statusEl: HTMLElement | null = null;
  private trainBtn: HTMLButtonElement | null = null;

  constructor(zone: ExhibitZone) {
    super();
    this.zone = zone;
    this.promptVerb = '按 E 走近流水线，看机器学习怎样训练';
    this.focusHint = '点击任意工位查看该阶段 · 点击「开始训练」观察损失曲线下降';
    this.interactRadius = 6.0;
    this.markerHeight = 3.0;
  }

  protected build(_ctx: ExhibitContext): void {
    createPlinth(this.group, { w: 5.4, d: 1.7, h: 0.55, x: 0, z: 0, accent: ACCENT, title: '机器学习流水线', subtitle: '数据 → 训练 → 模型 → 预测', labelWidth: 1.75 });
    const deck = addGroup(this.group, [0, 0.55, 0]);
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x1d2430, roughness: 0.5, metalness: 0.35 });
    const unitMat = new THREE.MeshStandardMaterial({ color: 0x2b3550, roughness: 0.45, metalness: 0.3 });
    const accentGlow = emissiveMat(0x2b3b66, ACCENT_HEX, 1.8);
    const barMat = emissiveMat(0x202a44, 0x6fb6ff, 1.6);
    // 屏幕支架与大屏
    for (const sx of [-1.42, 1.42]) box(deck, 0.07, 2.64, 0.07, MAT.steelDark, [sx, 1.37, -0.4]);
    box(deck, 2.96, 0.05, 0.08, MAT.steelDark, [0, 2.68, -0.4]);
    screen(deck, this.display.texture, 2.7, 1.18, [0, 2.1, -0.34], [-0.24, 0, 0]);

    // 传送带与数据包
    box(deck, 4.95, 0.06, 0.28, deckMat, [0, 0.09, 0.62], [0, 0, 0], 'none');
    for (const sz of [-1, 1]) box(deck, 4.95, 0.015, 0.02, accentGlow, [0, 0.125, 0.62 + sz * 0.13], [0, 0, 0], 'none');
    const packetMat = new THREE.MeshStandardMaterial({ color: 0xcfe0ff, emissive: 0x6fb6ff, emissiveIntensity: 2.2, roughness: 0.3 });
    for (let i = 0; i < 4; i++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.05, 0.075), packetMat);
      p.position.set(-2.2 + i * 1.2, 0.15, 0.62);
      deck.add(p);
      this.packets.push(p);
    }

    [-2.05, -0.68, 0.68, 2.05].forEach((x, i) => {
      const st = addGroup(deck, [x, 0, 0.02]);
      box(st, 0.95, 0.06, 0.95, MAT.steelDark, [0, 0.03, 0]);
      box(st, 0.86, 0.02, 0.86, MAT.blackMetal, [0, 0.07, 0], [0, 0, 0], 'none');
      plate(st, STAGES[i], 0.46, 0.13, [0, 0.084, 0.34], { bg: '#0d1420', color: '#dbe4ff', rot: [-Math.PI / 2, 0, 0] });
      const lightMat = new THREE.MeshStandardMaterial({ color: 0x223044, emissive: new THREE.Color(ACCENT_HEX), emissiveIntensity: 0.2, roughness: 0.35 });
      sphere(st, 0.05, lightMat, [0, 0.92, 0], 12, 10);
      if (i === 0) {
        for (let k = 0; k < 4; k++) box(st, 0.5, 0.045, 0.34, unitMat, [0, 0.13 + k * 0.07, 0.08], [0, 0.07 * k, 0], 'none');
      } else if (i === 1) {
        box(st, 0.72, 0.48, 0.48, MAT.blackMetal, [0, 0.33, 0]);
        box(st, 0.6, 0.03, 0.3, MAT.steel, [0, 0.58, 0]);
        for (let k = 0; k < 4; k++) this.bars.push(box(st, 0.07, 0.28, 0.03, barMat, [-0.2 + k * 0.13, 0.4, 0.25], [0, 0, 0], 'none'));
        this.gear = new THREE.Mesh(gearGeometry(12, 0.13, 0.04, 0.1, 0.03), MAT.steel);
        this.gear.position.set(0.44, 0.4, 0.02);
        st.add(this.gear);
      } else if (i === 2) {
        const modelMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(ACCENT_HEX), emissive: new THREE.Color(ACCENT_HEX), emissiveIntensity: 1.4, roughness: 0.3, metalness: 0.2, transparent: true, opacity: 0.92 });
        this.model = box(st, 0.34, 0.34, 0.34, modelMat, [0, 0.42, 0.02], [0, 0, 0], 'none');
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.48, 0.48, 0.48)), new THREE.LineBasicMaterial({ color: 0x9fb4ff, transparent: true, opacity: 0.7 }));
        edges.position.set(0, 0.42, 0.02);
        st.add(edges);
        this.modelRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.011, 8, 40), new THREE.MeshBasicMaterial({ color: 0x9fb4ff, transparent: true, opacity: 0.55 }));
        this.modelRing.rotation.x = Math.PI / 2;
        this.modelRing.position.set(0, 0.42, 0.02);
        st.add(this.modelRing);
      } else {
        box(st, 0.62, 0.44, 0.06, MAT.screenFrame, [0, 0.4, 0.06], [0, 0, 0], 'none');
        plane(st, 0.56, 0.38, new THREE.MeshBasicMaterial({ map: this.predDisplay.texture }), [0, 0.4, 0.1], [0, 0, 0], 'none');
        box(st, 0.1, 0.28, 0.08, MAT.steelDark, [0, 0.2, 0.02]);
      }
      this.stations.push({ group: st, light: lightMat });
      this.pick(st);
    });
    this.drawPred();
    this.draw();
  }

  onFocus(): void {
    const ui = this.ctx.app.ui;
    ui.beginExperiment({
      title: '走一遍机器学习的流水线',
      objective: '一条完整的机器学习流水线是：数据 → 训练 → 模型 → 预测。点击四个工位了解每个阶段，然后运行一次训练，观察损失曲线怎样下降、准确率怎样提高。',
      steps: ['点击四个工位，了解机器学习的流程', '运行一次训练，看损失曲线下降'],
      hint: '损失代表模型预测与正确答案的差距。训练的目标，就是让损失越来越小；但训练集上的损失很低，不代表面对新数据一定可靠。',
    });
    this.readout = readoutGrid([]);
    this.statusEl = hintBox('点击任意一个工位，看它在这个流程里负责什么。');
    ui.setMissionReadout(null);
    const host = ui.getMissionControlsHost();
    host.appendChild(this.readout.el);
    this.trainBtn = miniButton('开始训练', () => this.startTraining());
    host.appendChild(buttonRow([this.trainBtn, miniButton('运行下一阶段', () => this.select((this.activeStage + 1) % 4)), miniButton('重置流水线', () => this.reset())]));
    host.appendChild(this.statusEl);
    ui.setMissionReset(() => this.reset());
    this.syncUI();
    this.draw();
    this.ctx.app.audio.open();
  }

  onBlur(): void { this.readout = null; this.statusEl = null; this.trainBtn = null; }

  private select(i: number): void {
    if (this.training) return;
    this.activeStage = i;
    this.visited[i] = true;
    this.stepVisit = this.visited.every(Boolean);
    this.ctx.app.audio.click();
    this.ctx.app.ui.setMissionStatus(`第 ${i + 1} 站 · ${STAGES[i]}：${STAGE_DESC[i]}`, 'info');
    if (this.statusEl && i === 3) this.statusEl.innerHTML = '四个阶段环环相扣：数据决定上限，训练决定效果，模型承载参数，预测接受检验。';
    this.syncStations();
    this.draw();
    this.syncUI();
  }

  private startTraining(): void {
    if (this.training) return;
    this.training = true;
    this.finished = false;
    this.trainT = 0;
    this.accuracy = 0.2;
    this.stage = 0;
    this.activeStage = 0;
    this.losses = [];
    this.lossTimer = 0;
    this.bars.forEach((b, i) => { b.scale.y = 0.25 + i * 0.12; });
    this.ctx.app.audio.step();
    this.ctx.app.ui.setMissionStatus('训练开始：流水线依次点亮，损失曲线正在下降……', 'info');
    this.drawPred();
    this.draw();
    this.syncUI();
  }

  private curLoss(): number { return this.losses.length > 0 ? this.losses[this.losses.length - 1] : 0.95; }

  private finishTraining(): void {
    this.training = false;
    this.finished = true;
    this.accuracy = 0.96;
    this.stage = 3;
    this.activeStage = 3;
    this.trainT = 3.4;
    this.stepVisit = true;
    this.stepTrain = true;
    this.visited = [true, true, true, true];
    let guard = 0;
    while (this.losses.length < 22 && guard < 40) {
      const p = this.losses.length / 22;
      this.losses.push(0.92 * Math.pow(1 - p, 1.6) + 0.05);
      guard += 1;
    }
    if (this.losses.length === 0) this.losses.push(0.04);
    this.losses[this.losses.length - 1] = 0.04;
    this.drawPred();
    this.draw();
    this.syncStations();
    this.syncUI();
    this.ctx.app.audio.success();
    this.ctx.app.ui.setMissionFeedback('<b>训练完成</b>损失曲线一路下降，说明模型在训练数据上越学越好；最后用没见过的测试数据检验，准确率为 96%。要记住：训练集上学得好，不代表面对新数据一定可靠。', 'good');
    this.ctx.app.ui.setMissionStatus('训练完成，准确率 96%。可以再运行一次观察曲线。', 'good');
  }

  private reset(): void {
    this.training = false;
    this.finished = false;
    this.trainT = 0;
    this.accuracy = 0.2;
    this.stage = 0;
    this.activeStage = 0;
    this.losses = [];
    this.visited = [false, false, false, false];
    this.stepVisit = false;
    this.stepTrain = false;
    this.bars.forEach((b) => { b.scale.y = 1; });
    this.ctx.app.audio.click();
    this.ctx.app.ui.setMissionStatus('流水线已重置，可以重新开始训练。', 'info');
    this.drawPred();
    this.draw();
    this.syncStations();
    this.syncUI();
  }

  private syncStations(): void {
    this.stations.forEach((st, i) => {
      const on = this.training ? i <= this.stage : i === this.activeStage;
      st.light.emissiveIntensity = on ? 2.2 : 0.18;
      st.group.scale.setScalar(on ? 1.045 : 1);
    });
  }

  private syncUI(): void {
    if (!this.readout) return;
    this.readout.update([
      { label: '当前阶段', value: STAGES[this.activeStage] },
      { label: '损失', value: this.losses.length > 0 ? this.curLoss().toFixed(2) : '—' },
      { label: '准确率', value: this.finished ? '96%' : this.training ? `${Math.round(this.accuracy * 100)}%` : '—', accent: this.finished },
      { label: '已参观工位', value: `${this.visited.filter(Boolean).length}/4` },
    ]);
    this.ctx.app.ui.setMissionSteps([this.stepVisit, this.stepTrain]);
    if (this.trainBtn) this.trainBtn.disabled = this.training;
    if (this.statusEl) {
      this.statusEl.innerHTML = this.finished
        ? '训练完成：损失从 0.92 降到 0.04，测试准确率 96%。'
        : this.training
          ? '流水线正在依次点亮：数据 → 训练 → 模型 → 预测。'
          : '点击工位了解阶段，点击「开始训练」运行整条流水线。';
    }
  }

  private drawPred(): void {
    const { ctx, canvas } = this.predDisplay;
    rect(ctx, 0, 0, canvas.width, canvas.height, '#060b14');
    ctx.strokeStyle = 'rgba(143,216,255,0.35)'; ctx.lineWidth = 2; ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (this.finished) {
      txt(ctx, '96%', 128, 68, 56, GOOD, { mono: true, weight: 700, align: 'center' });
      txt(ctx, '识别准确率', 128, 118, 21, 'rgba(255,255,255,0.6)', { align: 'center' });
    } else {
      txt(ctx, '等待模型', 128, 66, 22, 'rgba(255,255,255,0.42)', { align: 'center' });
      txt(ctx, '训练完成', 128, 100, 22, 'rgba(255,255,255,0.42)', { align: 'center' });
    }
    ctx.textBaseline = 'alphabetic';
    this.predDisplay.markDirty();
  }

  private draw(): void {
    const { ctx, canvas } = this.display;
    const W = canvas.width; const H = canvas.height;
    fillScreen(this.display, '#060a12', true);
    drawPanelFrame(ctx, W, H, ACCENT, 'ML PIPELINE · 机器学习流水线');
    // 损失曲线
    const gx = 40; const gy = 92; const gw = 520; const gh = 230;
    rect(ctx, gx, gy, gw, gh, 'rgba(255,255,255,0.035)');
    ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath(); ctx.moveTo(gx, gy + (i * gh) / 4); ctx.lineTo(gx + gw, gy + (i * gh) / 4); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(143,216,255,0.28)'; ctx.strokeRect(gx, gy, gw, gh);
    if (this.losses.length > 1) {
      ctx.strokeStyle = GOOD; ctx.lineWidth = 3;
      ctx.beginPath();
      this.losses.forEach((v, i) => {
        const x = gx + (i / Math.max(1, this.losses.length - 1)) * gw;
        const y = gy + (1 - clamp(v, 0, 1)) * gh;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.beginPath(); ctx.arc(gx + gw, gy + (1 - clamp(this.curLoss(), 0, 1)) * gh, 6, 0, Math.PI * 2);
      ctx.fillStyle = GOOD; ctx.fill();
    } else {
      txt(ctx, '点击「开始训练」，损失曲线会实时绘制', gx + gw / 2, gy + gh / 2, 21, 'rgba(255,255,255,0.32)', { align: 'center' });
    }
    txt(ctx, '损失 LOSS', gx + 10, gy - 12, 17, 'rgba(255,255,255,0.42)');
    txt(ctx, '训练步数 →', gx + gw - 84, gy + gh + 22, 15, 'rgba(255,255,255,0.28)');
    txt(ctx, '当前损失', 40, 362, 18, 'rgba(255,255,255,0.42)');
    txt(ctx, this.curLoss().toFixed(2), 40, 408, 44, this.finished ? GOOD : '#e8ecff', { mono: true, weight: 700 });
    txt(ctx, this.training ? '正在训练……' : this.finished ? '训练完成 · 准确率 96%' : '等待开始训练', 160, 402, 20, 'rgba(255,255,255,0.62)');
    // 右侧阶段列表与说明
    STAGES.forEach((name, i) => {
      const y = 92 + i * 42;
      const on = i === this.activeStage;
      rect(ctx, 592, y, 392, 34, on ? 'rgba(85,102,201,0.5)' : 'rgba(255,255,255,0.05)');
      txt(ctx, `${i + 1}  ${name}`, 606, y + 23, 19, on ? '#dbe6ff' : 'rgba(255,255,255,0.45)', { weight: 600 });
      if (this.visited[i] || (this.training && i <= this.stage)) txt(ctx, '✓', 952, y + 23, 16, GOOD, { mono: true, weight: 600 });
    });
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.font = `400 19px ${FONT_CN}`;
    drawWrappedText(ctx, STAGE_DESC[this.activeStage], 592, 286, 392, 28);
    txt(ctx, '测试准确率', 592, 404, 17, 'rgba(255,255,255,0.4)');
    bar(ctx, 700, 390, 210, 15, this.accuracy, this.finished ? GOOD : 'rgba(143,216,255,0.65)');
    txt(ctx, `${Math.round(this.accuracy * 100)}%`, 984, 404, 19, '#e8ecff', { mono: true, weight: 600, align: 'right' });
    this.display.markDirty();
  }

  update(dt: number, elapsed: number): void {
    if (this.model) this.model.rotation.y += dt * 0.7;
    if (this.modelRing) this.modelRing.rotation.z += dt * 0.9;
    if (this.gear) this.gear.rotation.z += dt * (this.training ? 5 : 0.5);
    const speed = this.training ? 2.6 : 0.7;
    this.packets.forEach((p, i) => {
      p.position.x = -2.4 + ((elapsed * speed + i * 1.25) % 4.9);
      p.position.y = 0.15 + Math.sin(elapsed * 3 + i) * 0.008;
    });
    this.syncStations();
    if (!this.training) return;
    this.trainT += dt;
    const p = Math.min(1, this.trainT / 3.4);
    this.accuracy = 0.2 + 0.76 * p;
    this.stage = Math.min(3, Math.floor(p * 4));
    this.bars.forEach((b, i) => {
      const target = 0.25 + 0.75 * Math.min(1, p + i * 0.08);
      b.scale.y += (target - b.scale.y) * (1 - Math.exp(-8 * dt));
    });
    this.lossTimer += dt;
    if (this.lossTimer > 0.12) {
      this.lossTimer = 0;
      this.losses.push(clamp(0.92 * Math.pow(1 - p, 1.6) + 0.05 + 0.02 * Math.sin(p * 18), 0.03, 1));
    }
    this.redraw += dt;
    if (this.redraw > 0.1) { this.redraw = 0; this.draw(); }
    if (p >= 1) this.finishTraining();
  }

  onPointerDown(_e: PointerEvent, info: PointerInfo): boolean {
    if (!info.hit) return false;
    let obj: THREE.Object3D | null = info.hit.object;
    while (obj && !this.stations.some((st) => st.group === obj)) obj = obj.parent;
    const i = this.stations.findIndex((st) => st.group === obj);
    if (i < 0) return false;
    this.select(i);
    return true;
  }

  debugSolve(): void {
    this.visited = [true, true, true, true];
    this.stepVisit = true;
    this.startTraining();
    this.finishTraining();
  }
}

/* ====================================================================== */
/* 4. 生成式 AI：预测下一个词                                               */
/* ====================================================================== */

interface Cand { word: string; p: number; good: boolean; }
interface Round { prompt: string; cands: Cand[]; }

const ROUNDS: readonly Round[] = [
  {
    prompt: '计算机是一种能够处理____的机器。',
    cands: [{ word: '信息', p: 0.72, good: true }, { word: '金属', p: 0.15, good: false }, { word: '天气', p: 0.04, good: false }],
  },
  {
    prompt: '它可以帮助人们更快地____。',
    cands: [{ word: '解决问题', p: 0.81, good: true }, { word: '制造天气', p: 0.09, good: false }, { word: '咀嚼食物', p: 0.02, good: false }],
  },
];

class GenerativeAIExhibit extends Exhibit {
  readonly id = 'generative-ai';
  readonly knowledgeId = 'generative-ai';
  readonly zone: ExhibitZone;
  readonly name = '生成式 AI：预测下一个词';
  readonly years = '2017 年至今天';

  private round = 0;
  private choices: number[] = [];
  private stepFirst = false; private stepDone = false;
  private blocks: THREE.Group[] = [];
  private blockMats: THREE.MeshStandardMaterial[] = [];
  private labels: { ctx: C2D; texture: THREE.CanvasTexture }[] = [];
  private display = createScreenCanvas(1024, 560);
  private readout: ReadoutHandle | null = null; private statusEl: HTMLElement | null = null;

  constructor(zone: ExhibitZone) {
    super();
    this.zone = zone;
    this.promptVerb = '按 E 猜一猜：下一个词是什么？';
    this.focusHint = '点击前方的发光词块，替模型选下一个词 · 也可以按最高概率自动生成';
    this.interactRadius = 5.2;
    this.markerHeight = 3.0;
  }

  protected build(_ctx: ExhibitContext): void {
    createPlinth(this.group, { w: 3.6, d: 1.5, h: 0.6, x: 0, z: 0, accent: ACCENT, title: '生成式 AI', subtitle: '预测下一个词', labelWidth: 1.4 });
    const root = addGroup(this.group, [0, 0.6, 0]);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x2a3142, roughness: 0.38, metalness: 0.7 });
    const consoleMat = new THREE.MeshStandardMaterial({ color: 0x1a2029, roughness: 0.45, metalness: 0.5 });
    for (const sx of [-1.36, 1.36]) box(root, 0.07, 2.3, 0.07, postMat, [sx, 1.13, -0.34]);
    box(root, 3.02, 0.06, 0.1, postMat, [0, 2.28, -0.34]);
    screen(root, this.display.texture, 2.8, 1.53, [0, 1.42, -0.2], [-0.16, 0, 0]);
    box(root, 3, 0.12, 0.9, consoleMat, [0, 0.06, 0.12]);
    box(root, 2.9, 0.015, 0.03, emissiveMat(0x2b3b66, ACCENT_HEX, 2), [0, 0.13, 0.55], [0, 0, 0], 'none');
    for (let i = 0; i < 3; i++) {
      const g = addGroup(root, [-0.9 + i * 0.9, 0.31, 0.16]);
      const mat = new THREE.MeshStandardMaterial({ color: 0x223055, emissive: new THREE.Color(ACCENT_HEX), emissiveIntensity: 0.6, roughness: 0.32, metalness: 0.25, transparent: true });
      box(g, 0.52, 0.38, 0.26, mat, [0, 0, 0], [0, 0, 0], 'none');
      box(g, 0.46, 0.018, 0.02, emissiveMat(0x2b3b66, ACCENT_HEX, 2.4), [0, 0.19, 0.12], [0, 0, 0], 'none');
      const { ctx, texture } = createCanvas(256, 128);
      plane(g, 0.46, 0.24, new THREE.MeshBasicMaterial({ map: texture }), [0, 0, 0.132], [0, 0, 0], 'none');
      this.labels.push({ ctx, texture });
      const hit = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.48, 0.36), new THREE.MeshBasicMaterial({ visible: false }));
      hit.userData.blockIndex = i;
      g.add(hit);
      this.pick(hit);
      this.blocks.push(g);
      this.blockMats.push(mat);
    }
    this.refreshAll();
  }

  onFocus(): void {
    const ui = this.ctx.app.ui;
    ui.beginExperiment({
      title: '替大语言模型选下一个词',
      objective: '大语言模型写作时，其实是在一步一步地预测「下一个词」。屏幕上给出提示句和三个候选词的概率，点击前方的词块，看看句子会怎样被拼出来。',
      steps: ['为第一处空缺选一个词', '继续生成，完成一整句话'],
      hint: '概率越高的候选词，越容易被模型选中；但模型也可能选中低概率词，这就是同样的提示会生成不同结果的原因。注意：本展品是原理模拟，不连接真实 AI。',
    });
    this.readout = readoutGrid([]);
    this.statusEl = hintBox('这是「原理模拟」：真实大模型会在每一步计算所有候选词的概率，再按概率挑选。');
    ui.setMissionReadout(null);
    const host = ui.getMissionControlsHost();
    host.appendChild(this.readout.el);
    host.appendChild(this.statusEl);
    host.appendChild(buttonRow([miniButton('重新生成', () => this.resetGen()), miniButton('按最高概率生成', () => this.autoGen())]));
    ui.setMissionReset(() => this.resetGen());
    this.stepDone = this.round >= ROUNDS.length;
    this.syncUI();
    this.draw();
    this.ctx.app.audio.open();
  }

  onBlur(): void { this.readout = null; this.statusEl = null; }

  private data(): Round | null { return this.round < ROUNDS.length ? ROUNDS[this.round] : null; }

  private words(): string[] {
    return this.choices.map((idx, r) => ROUNDS[r]?.cands[idx]?.word ?? '');
  }

  private sentence(r: number): string {
    const d = ROUNDS[r];
    const c = this.choices[r];
    if (!d) return '';
    return c === undefined ? d.prompt : d.prompt.replace('____', `「${d.cands[c]?.word ?? ''}」`);
  }

  private choose(index: number): void {
    if (this.round >= ROUNDS.length) return;
    const d = ROUNDS[this.round];
    const cand = d.cands[index];
    if (!cand) return;
    this.choices.push(index);
    this.round += 1;
    this.stepFirst = true;
    this.ctx.app.audio.click();
    if (this.round >= ROUNDS.length) {
      this.stepDone = true;
      this.ctx.app.audio.success();
      this.ctx.app.ui.setMissionFeedback('<b>生成完成</b>大语言模型每写一个词，都会先算出所有候选词的概率，再按概率挑选，把选中的词接到句子后面，继续预测下一个词。它并不真正理解句子，所以也可能一本正经地写错。本展品是原理模拟，不连接任何真实 AI。', 'good');
      this.ctx.app.ui.setMissionStatus('两轮都生成完成了。记住：生成内容可能出错，需要核实。', 'good');
    } else {
      this.ctx.app.ui.setMissionStatus(`选择了「${cand.word}」：模型给出的概率是 ${Math.round(cand.p * 100)}%。${cand.good ? '这个搭配很自然。' : '这个搭配有点奇怪——模型只是按概率挑词，并不理解含义。'}`, cand.good ? 'good' : 'warn');
    }
    this.refreshAll();
  }

  private autoGen(): void {
    let guard = 0;
    while (this.round < ROUNDS.length && guard < 4) {
      const d = ROUNDS[this.round];
      let best = 0;
      d.cands.forEach((c, i) => { if (c.p > d.cands[best].p) best = i; });
      this.choose(best);
      guard += 1;
    }
  }

  private resetGen(): void {
    this.round = 0;
    this.choices = [];
    this.stepFirst = false;
    this.stepDone = false;
    this.ctx.app.audio.click();
    this.ctx.app.ui.setMissionStatus('已重新开始。提示句一样，模型仍可能选出不同的词。', 'info');
    this.refreshAll();
  }

  private refreshAll(): void {
    this.drawLabels();
    const d = this.data();
    this.blockMats.forEach((mat, i) => {
      const c = d?.cands[i];
      mat.emissiveIntensity = c ? 0.4 + c.p * 2.2 : 0.12;
      mat.opacity = c ? 1 : 0.5;
    });
    this.draw();
    this.syncUI();
  }

  private drawLabels(): void {
    const d = this.data();
    this.labels.forEach((entry, i) => {
      const { ctx, texture } = entry;
      const c = d?.cands[i];
      rect(ctx, 0, 0, 256, 128, '#081020');
      ctx.strokeStyle = d ? 'rgba(143,216,255,0.4)' : 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 3;
      ctx.strokeRect(4, 4, 248, 120);
      if (c) {
        txt(ctx, c.word, 128, 56, c.word.length > 3 ? 34 : 44, '#e8ecff', { weight: 600, align: 'center' });
        txt(ctx, `${Math.round(c.p * 100)}%`, 128, 98, 24, 'rgba(143,216,255,0.85)', { mono: true, weight: 600, align: 'center' });
      } else {
        txt(ctx, '生成完成', 128, 66, 30, 'rgba(255,255,255,0.28)', { align: 'center' });
      }
      texture.needsUpdate = true;
    });
  }

  private syncUI(): void {
    if (!this.readout) return;
    const words = this.words();
    this.readout.update([
      { label: '生成进度', value: `${this.round}/2 轮`, accent: this.round >= 2 },
      { label: '已选词', value: words.length > 0 ? words.join(' · ') : '—' },
      { label: '方式', value: '概率模拟' },
    ]);
    this.ctx.app.ui.setMissionSteps([this.stepFirst, this.stepDone]);
    if (this.statusEl) {
      this.statusEl.innerHTML = this.stepDone
        ? '这一句话是「按概率一个词一个词选出来」的。真实大模型还会考虑上下文，但同样可能出错。'
        : '三个词块上的百分比，就是模型认为它们该出现的概率。点一个试试。';
    }
  }

  private draw(): void {
    const { ctx, canvas } = this.display;
    const W = canvas.width; const H = canvas.height;
    fillScreen(this.display, '#060a13', true);
    drawPanelFrame(ctx, W, H, ACCENT, 'GENERATIVE AI · 预测下一个词');
    txt(ctx, '原理模拟 · 非真实 AI', W - 26, 42, 20, 'rgba(143,216,255,0.85)', { weight: 600, align: 'right' });
    const d = this.data();
    // 提示句面板
    rect(ctx, 36, 84, 952, 138, 'rgba(255,255,255,0.045)');
    ctx.strokeStyle = 'rgba(143,216,255,0.28)'; ctx.lineWidth = 2; ctx.strokeRect(36, 84, 952, 138);
    txt(ctx, d ? `第 ${this.round + 1} 轮：给空格填一个词` : '生成结果 · 两轮全部完成', 52, 112, 18, 'rgba(143,216,255,0.8)');
    if (d) {
      const parts = d.prompt.split('____');
      const head = parts[0] ?? '';
      ctx.font = `600 38px ${FONT_CN}`;
      const hw = ctx.measureText(head).width;
      txt(ctx, head, 52, 186, 38, '#e8ecff', { weight: 600 });
      const bx = 52 + hw + 10;
      const bw = 158;
      rect(ctx, bx - 6, 150, bw, 48, 'rgba(85,102,201,0.4)');
      ctx.strokeStyle = COOL; ctx.lineWidth = 2; ctx.strokeRect(bx - 6, 150, bw, 48);
      txt(ctx, '?', bx + bw / 2 - 10, 186, 32, COOL, { mono: true, weight: 600 });
      txt(ctx, parts[1] ?? '', bx + bw + 10, 186, 38, '#e8ecff', { weight: 600 });
    } else {
      txt(ctx, this.sentence(0), 52, 162, 29, '#c8f7dd', { weight: 600 });
      txt(ctx, this.sentence(1), 52, 202, 29, '#c8f7dd', { weight: 600 });
    }
    // 已生成句子（逐步变长）
    if (this.round > 0 && this.round < ROUNDS.length) {
      txt(ctx, `已生成：${this.sentence(0)}`, 52, 244, 20, 'rgba(255,255,255,0.5)', { max: 930 });
    }
    // 候选词与概率条
    if (d) {
      let maxIndex = 0;
      d.cands.forEach((c, i) => { if (c.p > d.cands[maxIndex].p) maxIndex = i; });
      d.cands.forEach((c, i) => {
        const y = 262 + i * 64;
        rect(ctx, 36, y, 952, 52, i === maxIndex ? 'rgba(85,102,201,0.22)' : 'rgba(255,255,255,0.04)');
        txt(ctx, String(i + 1), 54, y + 34, 22, 'rgba(143,216,255,0.9)', { mono: true, weight: 600 });
        txt(ctx, c.word, 92, y + 35, 30, '#e8ecff', { weight: 600 });
        bar(ctx, 420, y + 17, 360, 18, c.p, c.p >= 0.5 ? GOOD : 'rgba(143,216,255,0.6)');
        txt(ctx, `${Math.round(c.p * 100)}%`, 984, y + 36, 24, '#e8ecff', { mono: true, weight: 600, align: 'right' });
      });
    } else {
      rect(ctx, 36, 262, 952, 186, 'rgba(127,255,192,0.12)');
      ctx.strokeStyle = 'rgba(127,255,192,0.5)'; ctx.lineWidth = 2; ctx.strokeRect(36, 262, 952, 186);
      txt(ctx, '✓ 两轮生成完成', 60, 316, 34, GOOD, { weight: 600 });
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.font = `400 22px ${FONT_CN}`;
      drawWrappedText(ctx, '同样的提示，换一个随机种子，模型可能选出不同的词。概率最高的词不一定就是「唯一正确」的词。', 60, 356, 900, 32);
    }
    txt(ctx, '模型把句子切成词元，每步计算「下一个词」的概率，再按概率挑选。', 36, 488, 20, 'rgba(255,255,255,0.55)', { max: 950 });
    txt(ctx, '⚠ 生成内容可能出错，需要核实 · 本展品是原理模拟，不连接任何真实 AI', 36, 528, 20, '#f0c368', { max: 950 });
    this.display.markDirty();
  }

  update(_dt: number, elapsed: number): void {
    this.blocks.forEach((g, i) => { g.position.y = 0.31 + Math.sin(elapsed * 1.2 + i * 0.8) * 0.012; });
  }

  onPointerDown(_e: PointerEvent, info: PointerInfo): boolean {
    if (!info.hit || this.round >= ROUNDS.length) return false;
    const index = info.hit.object.userData.blockIndex;
    if (typeof index !== 'number') return false;
    this.choose(index);
    return true;
  }

  debugSolve(): void { this.autoGen(); }
}

/* ====================================================================== */
/* 展区搭建                                                               */
/* ====================================================================== */

export function buildZoneAI(app: MuseumApp): void {
  const zone = ZONE_BY_ID.ai;
  const b = new ZoneBuilder(app, zone);

  // 主展品：3D 神经网络
  const neural = new NeuralNetworkExhibit(zone);
  b.addExhibit(neural, {
    pos: [0, 30.9], ry: Math.PI,
    focusPos: [0, 2.35, 26.4], focusTarget: [0, 1.72, 30.9],
    fov: 52, orbit: true, interactRadius: 6.2, markerHeight: 3.5,
  });
  b.addCollider(0, 30.9, 2.0, 1.05);

  // GPU
  const gpu = new GPUExhibit(zone);
  b.addExhibit(gpu, {
    pos: [-7.1, 24.6], ry: Math.PI - 0.28,
    focusPos: [-6.2, 2.5, 21.0], focusTarget: [-7.1, 1.5, 24.6],
    fov: 60, orbit: true, interactRadius: 5.0, markerHeight: 3.2,
  });
  b.addCollider(-7.1, 24.6, 1.7, 1.05, -0.28);

  // 机器学习流水线
  const pipeline = new MLPipelineExhibit(zone);
  b.addExhibit(pipeline, {
    pos: [7.6, 28.8], ry: Math.PI + 0.18,
    focusPos: [6.83, 2.05, 24.7], focusTarget: [7.6, 1.45, 28.8],
    fov: 60, orbit: true, interactRadius: 6.0, markerHeight: 3.0,
  });
  b.addCollider(7.6, 28.8, 2.9, 1.05, 0.18);

  // 生成式 AI
  const gen = new GenerativeAIExhibit(zone);
  b.addExhibit(gen, {
    pos: [-8.2, 30.3], ry: Math.PI - 0.2,
    focusPos: [-7.55, 2.15, 27.1], focusTarget: [-8.2, 1.55, 30.3],
    fov: 56, orbit: true, interactRadius: 5.2, markerHeight: 3.0,
  });
  b.addCollider(-8.2, 30.3, 1.9, 1.0, -0.2);

  // 入口说明牌
  createInfoStand(b.group, {
    x: -4.6, z: 20.9, ry: Math.PI - 0.2, width: 1.1,
    title: '人工智能时代',
    body: '机器不再只按人写好的规则执行，而是从大量数据中自己找规律。调一调权重，看它怎样学会判断。',
    accent: ACCENT,
  });
  b.addCircleCollider(-4.6, 20.9, 0.55);

  // 长凳
  createBench(b.group, { x: 5.3, z: 21.4, ry: Math.PI, length: 2.4 });
  b.addCollider(5.3, 21.4, 1.3, 0.42);

  // 地面重点提示圈
  for (const [x, z, r] of [[0, 30.9, 2.7], [-7.1, 24.6, 2.3], [7.6, 28.8, 3.2], [-8.2, 30.3, 2.3]] as const) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(r, r + 0.05, 64),
      new THREE.MeshBasicMaterial({ color: ACCENT_HEX, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.018, z);
    b.group.add(ring);
  }

  // 悬浮数据尘埃
  neural.attachAmbient(dust(b.group));

  // 墙面年代字幅
  const wallTex = tex(1536, 300, (ctx) => {
    txt(ctx, '1956 — 今天', 768, 148, 108, 'rgba(143,216,255,0.9)', { mono: true, weight: 600, align: 'center' });
    txt(ctx, '机器学习 · 神经网络 · 生成式 AI：计算走向智能', 768, 238, 40, 'rgba(255,255,255,0.5)', { align: 'center' });
  });
  const wallLabel = new THREE.Mesh(
    new THREE.PlaneGeometry(6.2, 1.21),
    new THREE.MeshBasicMaterial({ map: wallTex, transparent: true, depthWrite: false }),
  );
  wallLabel.position.set(0, 6.4, 33.1);
  wallLabel.rotation.y = Math.PI;
  b.group.add(wallLabel);
}
