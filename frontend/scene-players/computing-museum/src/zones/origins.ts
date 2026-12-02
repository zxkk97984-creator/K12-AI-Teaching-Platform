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
} from '../world/textures';
import {
  MAT,
  addGroup,
  box,
  cyl,
  createBench,
  createInfoStand,
  createPlinth,
  createStanchions,
  createVitrine,
  gearGeometry,
  makeTextTexture,
  plane,
  roundedBoxGeometry,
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
  type ReadoutHandle,
} from './common';

const ACCENT = '#c9a24a';

/* ====================================================================== */
/* 1. 中国算盘                                                             */
/* ====================================================================== */

interface Bead {
  mesh: THREE.Mesh;
  col: number;
  kind: 'upper' | 'lower';
  index: number;
  targetZ: number;
}

class AbacusExhibit extends Exhibit {
  readonly id = 'abacus';
  readonly knowledgeId = 'abacus';
  readonly zone: ExhibitZone;
  readonly name = '中国算盘';
  readonly years = '约公元前 3000 年起源 · 宋代成熟';
  guideAction = '拖动或点击算珠，把算盘读数拨到 365。每一档分别代表个、十、百、千。';
  guideInput = 'drag' as const;

  private columns: { upper: boolean; lower: number }[] = [];
  private beads: Bead[] = [];
  private drag: {
    col: number;
    kind: 'upper' | 'lower';
    startY: number;
    baseLower: number;
    baseUpper: boolean;
  } | null = null;
  private targets = [365, 579];
  private targetIndex = 0;
  private stepDone = [false, false];
  private completed = false;
  private readout: ReadoutHandle | null = null;
  private display = createScreenCanvas(640, 320);
  private displayMesh: THREE.Mesh | null = null;
  private statusEl: HTMLElement | null = null;

  constructor(zone: ExhibitZone) {
    super();
    this.zone = zone;
    this.promptVerb = '按 E 走近算盘，亲手拨珠';
    this.focusHint = '拖动算珠或点击算珠 · 滚轮缩放 · Esc 结束互动';
    this.interactRadius = 5.4;
  }

  protected build(_ctx: ExhibitContext): void {
    this.columns = Array.from({ length: 9 }, () => ({ upper: false, lower: 0 }));

    createPlinth(this.group, {
      w: 3.0,
      d: 1.5,
      h: 0.92,
      x: 0,
      z: 0,
      accent: ACCENT,
      title: '中国算盘',
      subtitle: '算珠一颗，自有章法',
      labelWidth: 1.55,
    });

    const abacus = addGroup(this.group, [0, 1.15, -0.02], [0.24, 0, 0]);
    const wood = new THREE.MeshStandardMaterial({
      color: 0x5b3a21,
      roughness: 0.42,
      metalness: 0.12,
    });
    const woodDark = new THREE.MeshStandardMaterial({
      color: 0x352112,
      roughness: 0.5,
      metalness: 0.08,
    });
    const brass = new THREE.MeshStandardMaterial({
      color: 0xb08a4a,
      roughness: 0.32,
      metalness: 0.85,
    });
    // 展台后部木质斜托（承托微微向观众倾斜的算盘框）
    box(this.group, 2.48, 0.34, 0.09, woodDark, [0, 1.09, -0.64]);
    box(this.group, 2.48, 0.06, 0.14, woodDark, [0, 0.95, 0.66]);

    // 外框（按真实二五珠算盘比例：上梁二珠区 + 宽裕下五珠区）
    box(abacus, 2.74, 0.095, 0.1, wood, [0, 0.02, -0.74]);
    box(abacus, 2.74, 0.095, 0.12, wood, [0, 0.02, 0.74]);
    box(abacus, 0.095, 0.095, 1.56, wood, [-1.32, 0.02, 0]);
    box(abacus, 0.095, 0.095, 1.56, wood, [1.32, 0.02, 0]);
    // 底板衬托（让杆与算珠边界更清晰）
    box(abacus, 2.56, 0.016, 1.4, woodDark, [0, -0.02, 0], [0, 0, 0], 'none');
    // 横梁（位于 z = -0.18，占 [-0.225, -0.135]）
    box(abacus, 2.6, 0.065, 0.09, woodDark, [0, 0.068, -0.18]);
    box(abacus, 2.56, 0.012, 0.095, brass, [0, 0.104, -0.18], [0, 0, 0], 'none');

    // 算杆与宽扁算珠（沿杆方向 Z 扁平，拨珠与静止珠之间留出明显空隙）
    const beadGeo = new THREE.SphereGeometry(0.082, 16, 12);
    const upperMat = new THREE.MeshStandardMaterial({
      color: 0x3b2413,
      roughness: 0.32,
      metalness: 0.18,
    });
    const lowerMat = new THREE.MeshStandardMaterial({
      color: 0x9b6530,
      roughness: 0.34,
      metalness: 0.12,
    });
    for (let col = 0; col < 9; col++) {
      const x = -1.0 + col * 0.25;
      cyl(abacus, 0.011, 0.011, 1.42, brass, [x, 0.072, 0], 8, [Math.PI / 2, 0, 0], 'none');
      // 横梁定档铜点（个、千、百万）
      if (col === 2 || col === 5 || col === 8) {
        cyl(abacus, 0.018, 0.018, 0.008, brass, [x, 0.112, -0.18], 12, [0, 0, 0], 'none');
      }
      for (let idx = 0; idx < 2; idx++) {
        const bead = new THREE.Mesh(beadGeo, upperMat);
        bead.scale.set(1.06, 0.72, 0.56);
        const z = this.upperBeadZ(col, idx);
        bead.position.set(x, 0.078, z);
        bead.castShadow = true;
        abacus.add(bead);
        this.beads.push({ mesh: bead, col, kind: 'upper', index: idx, targetZ: z });
        this.pick(bead);
      }
      for (let idx = 0; idx < 5; idx++) {
        const bead = new THREE.Mesh(beadGeo, lowerMat);
        bead.scale.set(1.06, 0.72, 0.56);
        const z = this.lowerBeadZ(col, idx);
        bead.position.set(x, 0.078, z);
        bead.castShadow = true;
        abacus.add(bead);
        this.beads.push({ mesh: bead, col, kind: 'lower', index: idx, targetZ: z });
        this.pick(bead);
      }
    }

    // 数位标签（贴在前框顶面，与 9 根算杆像素级对齐，百/十/个金色高亮）
    const labelScreen = createScreenCanvas(1600, 140);
    const lctx = labelScreen.ctx;
    lctx.clearRect(0, 0, 1600, 140);
    const units = ['亿', '千万', '百万', '十万', '万', '千', '百', '十', '个'];
    lctx.textAlign = 'center';
    lctx.textBaseline = 'middle';
    for (let i = 0; i < 9; i++) {
      const highlight = i >= 6;
      const px = 1600 * (0.1 + i * 0.1);
      lctx.fillStyle = highlight ? '#ffe39c' : 'rgba(244,236,217,0.62)';
      lctx.font = `${highlight ? '700 62px' : '500 44px'} ${FONT_CN}`;
      lctx.fillText(units[i], px, 72);
    }
    labelScreen.markDirty();
    textPlane(
      abacus,
      labelScreen.texture,
      2.5,
      0.13,
      [0, 0.072, 0.742],
      [-Math.PI / 2, 0, 0],
      true,
    );

    // 动态读数屏（微调位置与朝向，与新算盘机位自然同框）
    const displayGroup = addGroup(this.group, [-1.62, 1.48, 0.08], [-0.22, 0.24, 0]);
    box(displayGroup, 1.02, 0.58, 0.06, MAT.charcoal, [0, 0, -0.03]);
    this.displayMesh = plane(
      displayGroup,
      0.94,
      0.5,
      new THREE.MeshBasicMaterial({ map: this.display.texture }),
      [0, 0, 0.012],
      [0, 0, 0],
      'none',
    );
    cyl(displayGroup, 0.025, 0.025, 0.54, MAT.steelDark, [0, -0.52, 0], 8);
    this.drawDisplay();
  }

  onFocus(): void {
    const ui = this.ctx.app.ui;
    ui.beginExperiment({
      title: '拨动算珠，做一次十进制计算',
      objective:
        '算盘的上珠一颗代表 5，下珠一颗代表 1，每一档逢十进一。拖动算珠，或直接点击算珠，在算盘上表示出指定的数字。',
      steps: ['在算盘上拨出 365', '拨出 123 + 456 的结果：579'],
      hint: '从右往左依次是个位、十位、百位。要表示 5，就把该档的一颗上珠向下拨；要表示 3，就拨起三颗下珠。',
    });
    this.readout = readoutGrid([]);
    this.statusEl = hintBox(
      '拖动珠子上下移动，或点击珠子把它拨到位。读数屏会实时显示算盘的数值。',
    );
    ui.setMissionReadout(null);
    ui.getMissionControlsHost().appendChild(this.readout.el);
    ui.getMissionControlsHost().appendChild(this.statusEl);
    ui.getMissionControlsHost().appendChild(
      buttonRow([
        miniButton('百位 +1', () => this.addColumnDigit(6, 1)),
        miniButton('十位 +1', () => this.addColumnDigit(7, 1)),
        miniButton('个位 +1', () => this.addColumnDigit(8, 1)),
        miniButton('个位 +5', () => this.addColumnDigit(8, 5)),
      ]),
    );
    ui.getMissionControlsHost().appendChild(
      buttonRow([
        miniButton('重置算盘', () => this.resetAbacus()),
        miniButton('提示：如何拨出 365', () => {
          ui.setMissionStatus(
            '百位拨起 3 颗下珠，十位拨下 1 颗上珠再拨起 1 颗下珠，个位拨下 1 颗上珠。',
            'warn',
          );
        }),
      ]),
    );
    ui.setMissionReset(() => this.resetAbacus());
    this.completed = this.ctx.app.progress.isZoneCompleted('origins');
    ui.setMissionStatus('当前目标：在算盘上拨出 365。', 'info');
    this.updateUI();
    this.ctx.app.audio.open();
  }

  onBlur(): void {
    this.drag = null;
    this.readout = null;
    this.statusEl = null;
    try {
      this.ctx.app.canvas.releasePointerCapture(0);
    } catch {
      /* ignore */
    }
  }

  private addColumnDigit(col: number, delta: number): void {
    const target = this.columns[col];
    if (!target) return;
    const current = (target.upper ? 5 : 0) + target.lower;
    const digit = Math.max(0, Math.min(9, current + delta));
    target.upper = digit >= 5;
    target.lower = digit >= 5 ? digit - 5 : digit;
    this.syncBeads();
    this.ctx.app.audio.click();
    this.checkTargets();
  }

  private resetAbacus(): void {
    for (const col of this.columns) {
      col.upper = false;
      col.lower = 0;
    }
    this.syncBeads();
    this.updateUI();
    this.drawDisplay();
    this.ctx.app.audio.click();
  }

  private currentValue(): number {
    let value = 0;
    for (const col of this.columns) {
      const digit = (col.upper ? 5 : 0) + col.lower;
      value = value * 10 + digit;
    }
    return value;
  }

  /**
   * 真实二五珠算盘下珠定位：
   * - 横梁下沿 z = -0.135，下框内沿 z = +0.680，珠厚 0.092、珠距 0.096；
   * - 拨起的 n 颗珠（idx < n）紧靠横梁向下排列；
   * - 未拨起的珠（idx >= n）锚定在底框向上排列，与拨起珠之间留出约 3.5 倍珠厚空隙。
   */
  private lowerBeadZ(col: number, idx: number): number {
    const n = this.columns[col].lower;
    if (idx < n) return -0.088 + idx * 0.096;
    return 0.632 - (4 - idx) * 0.096;
  }

  /**
   * 真实二五珠算盘上珠定位：
   * - 横梁上沿 z = -0.225，上框内沿 z = -0.690；
   * - 仅靠梁的第 1 颗上珠（idx = 0）拨下靠梁表示 5；
   * - 第 2 颗上珠（idx = 1）始终停靠顶框，不再随第 1 颗一起落下。
   */
  private upperBeadZ(col: number, idx: number): number {
    if (idx === 1) return -0.642;
    return this.columns[col].upper ? -0.273 : -0.546;
  }

  async demonstrate(demo: ExhibitDemonstration): Promise<void> {
    const columns = this.columns;
    demo.restore(() => {
      this.columns = columns;
      this.syncBeads();
      this.updateUI();
    });
    this.columns = columns.map(() => ({ upper: false, lower: 0 }));
    this.syncBeads();
    this.updateUI();
    for (const [index, digit] of [3, 6, 5].entries()) {
      const column = this.columns[this.columns.length - 3 + index];
      column.upper = digit >= 5;
      column.lower = digit % 5;
      this.syncBeads();
      this.updateUI();
      this.ctx.app.audio.click();
      await demo.narrate(CINEMA_VOICE.abacus[index]);
    }
  }

  private syncBeads(): void {
    for (const bead of this.beads) {
      bead.targetZ =
        bead.kind === 'upper'
          ? this.upperBeadZ(bead.col, bead.index)
          : this.lowerBeadZ(bead.col, bead.index);
    }
  }

  private updateUI(): void {
    if (!this.readout) return;
    const value = this.currentValue();
    const target = this.targets[Math.min(this.targetIndex, this.targets.length - 1)];
    this.readout.update([
      { label: '算盘当前值', value: String(value), accent: true },
      { label: '目标数值', value: String(target) },
      { label: '已完成步骤', value: `${this.stepDone.filter(Boolean).length}/2` },
    ]);
    if (this.statusEl) {
      this.statusEl.innerHTML = this.stepDone.every(Boolean)
        ? '两个任务都完成了。你已经在算盘上走过了十进制与「五升十进」的完整运算。'
        : this.stepDone[0]
          ? '很好，365 已经拨出来了。接下来试着用算盘得出 123 + 456 的结果。'
          : '提示：拖动或点击算珠都可以。左侧读数屏会显示当前数值。';
    }
    this.ctx.app.ui.setMissionSteps([...this.stepDone]);
    this.drawDisplay();
  }

  private drawDisplay(): void {
    const { ctx, canvas } = this.display;
    fillScreen(this.display, '#0b1114', true);
    drawPanelFrame(ctx, canvas.width, canvas.height, ACCENT, '算盘读数 / ABACUS READER');
    const value = this.currentValue();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f4ecd9';
    ctx.font = `700 92px ${FONT_DISPLAY}`;
    ctx.fillText(String(value), 34, 178);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.font = `500 24px ${FONT_MONO}`;
    ctx.fillText('CURRENT VALUE', 36, 212);
    const target = this.targets[Math.min(this.targetIndex, this.targets.length - 1)];
    ctx.textAlign = 'right';
    ctx.fillStyle = ACCENT;
    ctx.font = `600 34px ${FONT_CN}`;
    ctx.fillText(`目标 ${target}`, canvas.width - 34, 168);
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = `400 22px ${FONT_CN}`;
    ctx.fillText('上珠 = 5 · 下珠 = 1 · 满十进一', canvas.width - 34, 210);
    ctx.textAlign = 'left';
    ctx.fillStyle = this.stepDone[0] ? '#8ff0b5' : 'rgba(255,255,255,0.4)';
    ctx.font = `500 22px ${FONT_CN}`;
    ctx.fillText(this.stepDone[0] ? '✓ 365 已完成' : '○ 365', 36, 274);
    ctx.fillStyle = this.stepDone[1] ? '#8ff0b5' : 'rgba(255,255,255,0.4)';
    ctx.fillText(this.stepDone[1] ? '✓ 579 已完成' : '○ 579', 220, 274);
    this.display.markDirty();
    void this.displayMesh;
  }

  private checkTargets(): void {
    const value = this.currentValue();
    while (this.targetIndex < this.targets.length && value === this.targets[this.targetIndex]) {
      this.stepDone[this.targetIndex] = true;
      this.targetIndex += 1;
      this.ctx.app.audio.step();
    }
    if (this.stepDone[0] && !this.stepDone[1]) {
      this.ctx.app.ui.setMissionStatus('很好！365 已经完成。下一目标：579。', 'good');
    }
    if (this.stepDone.every(Boolean) && !this.completed) {
      this.completed = true;
      this.ctx.app.audio.success();
      this.ctx.app.ui.setMissionFeedback(
        '<b>算盘任务完成</b>你已经用算盘完成了十进制表示与加法验证。算盘用珠子存储数位，用人的动作执行运算——这正是计算的两个基本要素。',
        'good',
      );
      this.ctx.app.ui.setMissionStatus('任务完成，已获得算珠先驱徽章。', 'good');
      this.ctx.app.progress.completeZoneExperiment('origins');
    }
    this.updateUI();
  }

  onPointerDown(e: PointerEvent, info: PointerInfo): boolean {
    if (!info.hit) return false;
    const bead = this.beads.find((b) => b.mesh === info.hit?.object);
    if (!bead) return false;
    this.drag = {
      col: bead.col,
      kind: bead.kind,
      startY: e.clientY,
      baseLower: this.columns[bead.col].lower,
      baseUpper: this.columns[bead.col].upper,
    };
    try {
      this.ctx.app.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    return true;
  }

  onPointerMove(e: PointerEvent, _info: PointerInfo): void {
    if (!this.drag) return;
    const delta = this.drag.startY - e.clientY;
    if (Math.abs(delta) < 4) return;
    if (this.drag.kind === 'lower') {
      const next = clamp(
        this.drag.baseLower + Math.round(delta / 24),
        0,
        4,
      );
      if (next !== this.columns[this.drag.col].lower) {
        this.columns[this.drag.col].lower = next;
        this.syncBeads();
        this.drawDisplay();
        this.updateReadoutOnly();
      }
    } else if (Math.abs(delta) > 10) {
      const active = delta < 0;
      if (active !== this.columns[this.drag.col].upper) {
        this.columns[this.drag.col].upper = active;
        this.syncBeads();
        this.drawDisplay();
        this.updateReadoutOnly();
      }
    }
  }

  private updateReadoutOnly(): void {
    if (!this.readout) return;
    const target = this.targets[Math.min(this.targetIndex, this.targets.length - 1)];
    this.readout.update([
      { label: '算盘当前值', value: String(this.currentValue()), accent: true },
      { label: '目标数值', value: String(target) },
      { label: '已完成步骤', value: `${this.stepDone.filter(Boolean).length}/2` },
    ]);
  }

  onPointerUp(e: PointerEvent, info: PointerInfo): void {
    if (!this.drag) return;
    const moved = Math.abs(this.drag.startY - e.clientY) >= 4;
    const { col, kind, baseLower, baseUpper } = this.drag;
    this.drag = null;
    try {
      this.ctx.app.canvas.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (!moved) {
      if (kind === 'upper') {
        this.columns[col].upper = !baseUpper;
      } else if (info.hit) {
        const bead = this.beads.find((b) => b.mesh === info.hit?.object);
        if (bead) {
          if (bead.index < baseLower) this.columns[col].lower = bead.index;
          else this.columns[col].lower = Math.min(4, bead.index + 1);
        }
      }
      this.syncBeads();
      this.ctx.app.audio.click();
    }
    this.checkTargets();
  }

  update(dt: number): void {
    for (const bead of this.beads) {
      bead.mesh.position.z += (bead.targetZ - bead.mesh.position.z) * (1 - Math.exp(-16 * dt));
    }
  }

  debugSolve(): void {
    const setNumber = (num: number) => {
      const digits = String(num).padStart(9, '0').split('').map(Number);
      this.columns.forEach((col, i) => {
        const d = digits[i];
        col.upper = d >= 5;
        col.lower = d % 5;
      });
      this.syncBeads();
    };
    setNumber(365);
    this.checkTargets();
    setNumber(579);
    this.checkTargets();
    for (const bead of this.beads) bead.mesh.position.z = bead.targetZ;
    this.drawDisplay();
  }
}

/* ====================================================================== */
/* 2. 帕斯卡加法器                                                         */
/* ====================================================================== */

class PascalineExhibit extends Exhibit {
  readonly id = 'pascaline';
  readonly knowledgeId = 'pascaline';
  readonly zone: ExhibitZone;
  readonly name = '帕斯卡加法器';
  readonly years = '1642 年';

  private result = 386;
  private addend = [0, 0, 0];
  private startResult = 386;
  private target = 433;
  private stepAddend = false;
  private stepResult = false;
  private completed = false;
  private readout: ReadoutHandle | null = null;
  private display = createScreenCanvas(768, 384);
  private dialTextures: THREE.CanvasTexture[] = [];
  private dialDisplays: THREE.Mesh[] = [];
  private gears: THREE.Mesh[] = [];
  private lever: THREE.Group | null = null;
  private leverTime = 0;
  private gearTime = 0;
  private addTimer = 0;
  private busy = false;

  constructor(zone: ExhibitZone) {
    super();
    this.zone = zone;
    this.promptVerb = '按 E 观察齿轮如何进位';
    this.focusHint = '点击顶部数字轮改变加数 · 点击右侧手柄执行加法 · 拖动环绕观察齿轮';
    this.interactRadius = 5.2;
  }

  protected build(_ctx: ExhibitContext): void {
    createPlinth(this.group, {
      w: 2.9,
      d: 1.7,
      h: 0.92,
      x: 0,
      z: 0,
      accent: ACCENT,
      title: '帕斯卡加法器',
      subtitle: '1642 · 会进位的齿轮',
      labelWidth: 1.45,
    });

    const machine = addGroup(this.group, [0, 0.96, 0]);
    const brass = new THREE.MeshStandardMaterial({ color: 0xa87c36, roughness: 0.28, metalness: 0.9 });
    const brassDark = new THREE.MeshStandardMaterial({ color: 0x6b4d20, roughness: 0.4, metalness: 0.85 });
    const velvet = new THREE.MeshStandardMaterial({ color: 0x4a241a, roughness: 0.95 });

    // 底座与外壳
    box(machine, 2.1, 0.16, 1.2, brassDark, [0, 0.08, 0]);
    box(machine, 2.0, 0.3, 1.1, brass, [0, 0.31, 0]);
    box(machine, 1.94, 0.06, 1.04, new THREE.MeshStandardMaterial({ color: 0xd4af62, roughness: 0.25, metalness: 0.95 }), [0, 0.49, 0]);
    box(machine, 1.4, 0.02, 0.6, velvet, [0, 0.52, 0.1]);
    // 花纹装饰
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const dot = sphere(machine, 0.025, MAT.gold, [Math.cos(a) * 0.88, 0.52, Math.sin(a) * 0.45], 8, 6);
      dot.castShadow = false;
    }

    // 结果观察窗（放在机器后上方，不遮挡数字轮）
    const screenGroup = addGroup(machine, [0, 0.98, -0.62], [-0.12, 0, 0]);
    box(screenGroup, 1.55, 0.62, 0.07, MAT.charcoal, [0, 0, -0.03]);
    textPlane(
      screenGroup,
      this.display.texture,
      1.46,
      0.54,
      [0, 0, 0.012],
      [0, 0, 0],
    );
    for (const sx of [-0.62, 0.62]) {
      box(machine, 0.04, 0.55, 0.04, MAT.brass, [sx, 0.79, -0.62], [0, 0, 0], 'none');
    }
    this.drawDisplay();

    // 顶部三个加数轮
    const dialGroup = addGroup(machine, [0, 0.55, -0.16]);
    for (let i = 0; i < 3; i++) {
      const x = -0.5 + i * 0.5;
      const base = cyl(dialGroup, 0.23, 0.25, 0.12, brassDark, [x, 0.04, 0], 24);
      base.castShadow = true;
      cyl(dialGroup, 0.22, 0.22, 0.02, brass, [x, 0.115, 0], 24, [0, 0, 0], 'none');
      // 数字贴图
      const { canvas, ctx, texture } = createCanvas(256, 256);
      ctx.fillStyle = '#f0e4c8';
      ctx.beginPath();
      ctx.arc(128, 128, 118, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3c2c14';
      ctx.font = `700 150px ${FONT_DISPLAY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('0', 128, 136);
      texture.needsUpdate = true;
      this.dialTextures.push(texture);
      const label = new THREE.Mesh(
        new THREE.CircleGeometry(0.18, 24),
        new THREE.MeshBasicMaterial({ map: texture, transparent: true }),
      );
      label.rotation.x = -Math.PI / 2 + 0.55;
      label.position.set(x, 0.17, 0.04);
      dialGroup.add(label);
      this.dialDisplays.push(label);
      // 档位标记
      ctx.clearRect(0, 0, 256, 256);
      const marker = new THREE.Mesh(
        new THREE.CircleGeometry(0.03, 12),
        new THREE.MeshBasicMaterial({ color: 0x0d1217 }),
      );
      marker.rotation.x = -Math.PI / 2;
      marker.position.set(x + Math.cos((i - 1) * 0.6) * 0.16, 0.132, 0.07);
      dialGroup.add(marker);
      // 拨轮柄
      box(dialGroup, 0.03, 0.025, 0.14, brass, [x, 0.13, 0.16]);
      // 拾取一个更大的隐形球，方便点击
      const hitDisc = new THREE.Mesh(
        new THREE.SphereGeometry(0.3, 10, 8),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hitDisc.position.set(x, 0.2, 0.04);
      dialGroup.add(hitDisc);
      this.pick(hitDisc);
      hitDisc.userData.dialIndex = i;
    }

    // 侧面的进位手柄
    this.lever = addGroup(machine, [1.12, 0.35, 0.25]);
    box(this.lever, 0.06, 0.62, 0.06, brass, [0, 0.2, 0]);
    sphere(this.lever, 0.07, MAT.gold, [0, 0.53, 0], 12, 8);
    const leverHit = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.16, 0.5, 12),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    leverHit.position.y = 0.3;
    this.lever.add(leverHit);
    this.pick(leverHit);
    leverHit.userData.lever = true;

    // 前侧齿轮窗口
    const gearWindow = addGroup(machine, [0.72, 0.35, 0.53]);
    box(gearWindow, 0.55, 0.36, 0.03, MAT.charcoal, [0, 0, -0.02]);
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xcfe3ef,
      transparent: true,
      opacity: 0.2,
      roughness: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.3), glassMat);
    glass.position.z = 0.03;
    gearWindow.add(glass);
    for (let i = 0; i < 3; i++) {
      const gear = new THREE.Mesh(
        gearGeometry(12, 0.1 - i * 0.018, 0.025, 0.07 - i * 0.014, 0.018),
        brass,
      );
      gear.position.set(-0.13 + i * 0.13, 0.02 + i * 0.035, 0.005);
      gearWindow.add(gear);
      this.gears.push(gear);
    }

    // （说明信息由聚焦面板与知识卡呈现）
  }

  onFocus(): void {
    const ui = this.ctx.app.ui;
    ui.beginExperiment({
      title: '用齿轮完成 386 + 47',
      objective:
        '机器当前显示 386。先在顶部三个数字轮上拨出加数 47，然后拉下右侧手柄。低位齿轮转满一圈，会把进位传给高位齿轮。',
      steps: ['把加数拨成 47', '拉下手柄，让结果变成 433'],
      hint: '百位保持 0，十位拨到 4，个位拨到 7。拉动手柄后，观察个位 6+7 产生进位，十位 8+4+1 又产生一次进位。',
    });
    this.readout = readoutGrid([]);
    ui.setMissionReadout(null);
    ui.getMissionControlsHost().appendChild(this.readout.el);
    const dialRow = document.createElement('div');
    dialRow.className = 'readout-grid';
    for (let i = 0; i < 3; i++) {
      const cell = document.createElement('div');
      cell.className = 'readout-cell';
      const label = document.createElement('span');
      label.className = 'rc-label';
      label.textContent = ['百位', '十位', '个位'][i];
      const row = document.createElement('div');
      row.style.display = 'flex';
      row.style.justifyContent = 'center';
      row.style.gap = '4px';
      row.style.marginTop = '4px';
      const minus = miniButton('−', () => this.adjustDigit(i, -1), { className: 'compact' });
      const value = document.createElement('b');
      value.style.fontFamily = 'var(--font-mono)';
      value.style.fontSize = '18px';
      value.style.minWidth = '20px';
      value.style.textAlign = 'center';
      const plus = miniButton('+', () => this.adjustDigit(i, 1), { className: 'compact' });
      row.appendChild(minus);
      row.appendChild(value);
      row.appendChild(plus);
      cell.appendChild(label);
      cell.appendChild(row);
      dialRow.appendChild(cell);
    }
    ui.getMissionControlsHost().appendChild(dialRow);
    ui.getMissionControlsHost().appendChild(
      buttonRow([
        miniButton('拉下手柄（执行加法）', () => this.pullLever()),
        miniButton('重置为 386', () => this.resetMachine()),
      ]),
    );
    // 让数字轮按钮显示实时数值
    const values = dialRow.querySelectorAll('b');
    const syncDigits = () => {
      values.forEach((v, i) => {
        v.textContent = String(this.addend[i]);
      });
    };
    this.syncDigitsHook = syncDigits;
    syncDigits();
    ui.setMissionReset(() => this.resetMachine());
    this.completed = this.ctx.app.progress.isZoneCompleted('origins');
    this.updateUI();
    this.ctx.app.audio.open();
  }

  private syncDigitsHook: (() => void) | null = null;

  onBlur(): void {
    this.readout = null;
    this.syncDigitsHook = null;
    this.busy = false;
    this.addTimer = 0;
  }

  private adjustDigit(index: number, delta: number): void {
    if (this.busy) return;
    this.addend[index] = (this.addend[index] + delta + 10) % 10;
    this.updateDialTexture(index);
    this.syncDigitsHook?.();
    this.ctx.app.audio.click();
    this.checkAddend();
    this.updateUI();
  }

  private updateDialTexture(index: number): void {
    const texture = this.dialTextures[index];
    if (!texture) return;
    const canvas = texture.image as HTMLCanvasElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 256, 256);
    ctx.fillStyle = '#efe2c3';
    ctx.beginPath();
    ctx.arc(128, 128, 118, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3c2c14';
    ctx.font = `700 150px ${FONT_DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(this.addend[index]), 128, 136);
    texture.needsUpdate = true;
  }

  private addendValue(): number {
    return this.addend[0] * 100 + this.addend[1] * 10 + this.addend[2];
  }

  private resetMachine(): void {
    if (this.busy) return;
    this.result = this.startResult;
    this.addend = [0, 0, 0];
    this.updateAllDialTextures();
    this.syncDigitsHook?.();
    this.drawDisplay();
    this.updateUI();
    this.ctx.app.audio.click();
  }

  private updateAllDialTextures(): void {
    for (let i = 0; i < 3; i++) this.updateDialTexture(i);
  }

  private checkAddend(): void {
    if (this.stepAddend) return;
    if (this.addendValue() === 47) {
      this.stepAddend = true;
      this.ctx.app.audio.step();
      this.ctx.app.ui.setMissionStatus('加数 47 已拨好，拉下右侧手柄执行加法。', 'good');
    }
  }

  private pullLever(): void {
    if (this.busy) return;
    if (this.stepResult) {
      this.ctx.app.ui.setMissionStatus('这台机器已经完成过 386 + 47 = 433 了，可以重置后再试。', 'info');
      return;
    }
    this.busy = true;
    this.leverTime = 0.001;
    this.gearTime = 0.001;
    this.checkAddend();
    this.addTimer = 0.55;
    this.ctx.app.audio.click();
    this.ctx.app.ui.setMissionStatus('齿轮正在转动，进位正在传播……', 'info');
  }

  private finishAddition(): void {
    const addend = this.addendValue();
    if (addend === 0) {
      this.ctx.app.ui.setMissionStatus('加数是 0，结果没有变化。先拨出 47 再拉手柄。', 'warn');
    } else {
      this.result += addend;
      if (this.stepAddend && this.result === this.target && !this.stepResult) {
        this.stepResult = true;
        this.ctx.app.audio.success();
        this.ctx.app.ui.setMissionFeedback(
          '<b>帕斯卡加法器任务完成</b>个位 6 + 7 = 13，向十位进 1；十位 8 + 4 + 1 = 13，再向百位进 1，最终得到 433。进位机构正是这台机器最关键的发明。',
          'good',
        );
        this.ctx.app.ui.setMissionStatus('386 + 47 = 433，进位传播完成。', 'good');
        if (!this.completed) {
          this.completed = true;
          this.ctx.app.progress.completeZoneExperiment('origins');
        }
      } else {
        this.ctx.app.ui.setMissionStatus(
          `结果是 ${this.result}。${this.stepAddend ? '需要得到 433。' : '先把加数拨成 47。'}`,
          this.result === this.target ? 'good' : 'info',
        );
      }
    }
    this.drawDisplay();
    this.updateUI();
    this.busy = false;
  }

  private updateUI(): void {
    if (!this.readout) return;
    this.readout.update([
      { label: '加数', value: String(this.addendValue()) },
      { label: '结果', value: String(this.result), accent: true },
      { label: '目标', value: String(this.target) },
    ]);
    this.ctx.app.ui.setMissionSteps([this.stepAddend, this.stepResult]);
    this.drawDisplay();
  }

  private drawDisplay(): void {
    const { ctx, canvas } = this.display;
    fillScreen(this.display, '#0a0f13', true);
    drawPanelFrame(ctx, canvas.width, canvas.height, ACCENT, 'PASCALINE · 加法器');
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = `500 24px ${FONT_CN}`;
    ctx.fillText('当前结果', canvas.width / 2, 90);
    ctx.fillStyle = '#f4ecd9';
    ctx.font = `700 116px ${FONT_DISPLAY}`;
    ctx.fillText(String(this.result).padStart(4, '0'), canvas.width / 2, 200);
    ctx.fillStyle = ACCENT;
    ctx.font = `600 30px ${FONT_CN}`;
    ctx.fillText(`+ ${String(this.addendValue()).padStart(2, '0')}`, canvas.width / 2, 258);
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.font = `400 20px ${FONT_CN}`;
    ctx.fillText('低位满十 → 高位进一', canvas.width / 2, 316);
    this.display.markDirty();
  }

  onPointerDown(e: PointerEvent, info: PointerInfo): boolean {
    if (!info.hit) return false;
    const obj = info.hit.object;
    if (obj.userData.lever) {
      this.pullLever();
      return true;
    }
    const col = obj.userData.dialIndex;
    if (typeof col === 'number') {
      this.adjustDigit(col, 1);
      return true;
    }
    void e;
    return false;
  }

  update(dt: number): void {
    if (this.addTimer > 0) {
      this.addTimer -= dt;
      if (this.addTimer <= 0) this.finishAddition();
    }
    if (this.leverTime > 0) {
      this.leverTime += dt;
      const p = Math.min(1, this.leverTime / 0.55);
      if (this.lever) this.lever.rotation.z = -Math.sin(p * Math.PI) * 0.9;
      if (p >= 1) this.leverTime = 0;
    }
    if (this.gearTime > 0) {
      this.gearTime += dt;
      const p = Math.min(1, this.gearTime / 0.9);
      this.gears.forEach((gear, i) => {
        gear.rotation.z += dt * (8 - i * 2) * (1 - p);
      });
      if (p >= 1) this.gearTime = 0;
    }
    // 空闲时轻微转动齿轮，像机械钟表
    if (this.gearTime <= 0) {
      this.gears.forEach((gear, i) => {
        gear.rotation.z += dt * 0.05 * (i % 2 === 0 ? 1 : -1);
      });
    }
    void this.dialDisplays;
  }

  debugSolve(): void {
    this.addend = [0, 4, 7];
    this.updateAllDialTextures();
    this.syncDigitsHook?.();
    this.checkAddend();
    this.result += this.addendValue();
    this.stepResult = this.stepAddend && this.result === this.target;
    this.drawDisplay();
    this.updateUI();
    if (this.stepResult && !this.completed) {
      this.completed = true;
      this.ctx.app.progress.completeZoneExperiment('origins');
    }
  }
}

/* ====================================================================== */
/* 3. 巴贝奇差分机                                                         */
/* ====================================================================== */

class DifferenceEngineExhibit extends Exhibit {
  readonly id = 'difference-engine';
  readonly knowledgeId = 'difference-engine';
  readonly zone: ExhibitZone;
  readonly name = '差分机';
  readonly years = '1822 年设计';

  private value = 0;
  private d1 = 1;
  private d2 = 2;
  private history: number[] = [0];
  private stepCount = 0;
  private stepObserved = false;
  private stepDone = false;
  private completed = false;
  private readout: ReadoutHandle | null = null;
  private display = createScreenCanvas(1024, 640);
  private wheelMeshes: THREE.Mesh[] = [];
  private digitTextures: THREE.CanvasTexture[] = [];
  private crankWheel: THREE.Group | null = null;
  private crankAnim = 0;
  private gearMeshes: THREE.Mesh[] = [];

  constructor(zone: ExhibitZone) {
    super();
    this.zone = zone;
    this.promptVerb = '按 E 转动差分机曲柄';
    this.focusHint = '点击曲柄或使用右侧按钮 · 观察差分列的变化 · 拖动环绕观察机器';
    this.interactRadius = 6.4;
  }

  protected build(_ctx: ExhibitContext): void {
    createPlinth(this.group, {
      w: 3.8,
      d: 1.9,
      h: 0.5,
      x: 0,
      z: 0,
      accent: ACCENT,
      title: '差分机',
      subtitle: '1822 · 用齿轮计算数表',
      labelWidth: 1.5,
    });

    const machine = addGroup(this.group, [0, 0.5, 0]);
    const brass = new THREE.MeshStandardMaterial({ color: 0xa87c36, roughness: 0.3, metalness: 0.88 });
    const brassDark = new THREE.MeshStandardMaterial({ color: 0x5e431d, roughness: 0.42, metalness: 0.82 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x4a2f1b, roughness: 0.7, metalness: 0.05 });
    const iron = new THREE.MeshStandardMaterial({ color: 0x3b4148, roughness: 0.55, metalness: 0.7 });

    // 木底座
    box(machine, 3.2, 0.22, 1.5, wood, [0, 0.11, 0]);
    box(machine, 3.25, 0.05, 1.55, brassDark, [0, 0.24, 0]);

    // 三组数字轮塔
    const columnX = [-0.85, 0, 0.85];
    const labels = ['VALUE', 'Δ1', 'Δ2'];
    columnX.forEach((x, col) => {
      // 立柱
      box(machine, 0.09, 2.35, 0.42, brassDark, [x - 0.41, 1.42, 0]);
      box(machine, 0.09, 2.35, 0.42, brassDark, [x + 0.41, 1.42, 0]);
      for (let row = 0; row < 8; row++) {
        const y = 0.5 + row * 0.245;
        const wheel = cyl(machine, 0.28, 0.28, 0.08, brass, [x, y, 0], 20, [Math.PI / 2, 0, 0]);
        wheel.castShadow = true;
        this.wheelMeshes.push(wheel);
        // 数字轮上的刻度齿
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          const tooth = box(
            machine,
            0.03,
            0.03,
            0.03,
            brassDark,
            [x + Math.cos(a) * 0.23, y + Math.sin(a) * 0.23, 0.045],
            [0, 0, 0],
            'none',
          );
          void tooth;
        }
      }
      // 列顶装饰
      box(machine, 0.7, 0.08, 0.36, brass, [x, 2.55, 0]);
      // 数字轮前方的透明数字片（8 位）
      const digitCanvas = createCanvas(192, 1024);
      const digitTex = digitCanvas.texture;
      const digitPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(0.44, 2.05),
        new THREE.MeshBasicMaterial({
          map: digitTex,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      digitPlane.position.set(x, 1.55, 0.33);
      digitPlane.renderOrder = 4;
      machine.add(digitPlane);
      this.digitTextures.push(digitTex);
      // 名牌
      const plate = createCanvas(256, 96);
      plate.ctx.fillStyle = 'rgba(9,13,17,0.85)';
      plate.ctx.fillRect(0, 0, 256, 96);
      plate.ctx.strokeStyle = ACCENT;
      plate.ctx.strokeRect(3, 3, 250, 90);
      plate.ctx.fillStyle = '#efe5ca';
      plate.ctx.textAlign = 'center';
      plate.ctx.font = `600 34px ${FONT_MONO}`;
      plate.ctx.fillText(labels[col], 128, 58);
      plate.texture.needsUpdate = true;
      textPlane(machine, plate.texture, 0.55, 0.2, [x, 2.74, 0.19], [0, 0, 0], true);
    });

    // 前侧操作台（显示输出与差分列）
    const screenGroup = addGroup(machine, [0, 0.86, 0.82], [-0.24, 0, 0]);
    box(screenGroup, 2.15, 0.95, 0.08, MAT.blackMetal, [0, 0, -0.03]);
    textPlane(screenGroup, this.display.texture, 2.04, 0.86, [0, 0, 0.02], [0, 0, 0], false);
    for (const sx of [-0.72, 0.72]) {
      box(screenGroup, 0.05, 0.55, 0.05, MAT.steelDark, [sx, -0.72, -0.16], [0, 0, 0], 'none');
    }
    // 机器框架上的金色标题条
    const frameTitle = makeTextTexture(1024, 128, (ctx, w, h) => {
      ctx.fillStyle = '#12100b';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = ACCENT;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#e9dbb7';
      ctx.textAlign = 'center';
      ctx.font = `600 56px ${FONT_DISPLAY}`;
      ctx.fillText('BABBAGE DIFFERENCE ENGINE · 1822', w / 2, 84);
    });
    textPlane(machine, frameTitle, 2.0, 0.25, [0, 2.48, 0.23], [0, 0, 0], true);
    this.drawDisplay();

    // 顶部打印机构
    box(machine, 2.2, 0.14, 0.55, iron, [0, 2.66, 0]);
    box(machine, 0.5, 0.26, 0.4, brassDark, [0.65, 2.86, 0]);
    const paper = box(machine, 0.72, 0.012, 0.45, MAT.paper, [0.65, 2.99, 0.05], [0, 0, 0], 'none');
    void paper;

    // 曲柄
    const crank = addGroup(machine, [1.65, 1.35, 0.1]);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.045, 10, 36), brass);
    crank.add(wheel);
    for (let i = 0; i < 4; i++) {
      const spoke = box(crank, 0.05, 0.74, 0.05, brass, [0, 0, 0], [0, 0, (i / 4) * Math.PI]);
      spoke.castShadow = true;
    }
    cyl(crank, 0.1, 0.1, 0.12, iron, [0, 0, 0], 16, [Math.PI / 2, 0, 0]);
    const handle = box(crank, 0.07, 0.28, 0.07, wood, [0, 0.44, 0.1]);
    handle.castShadow = true;
    const crankHit = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.55, 0.3, 16),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    crankHit.rotation.x = Math.PI / 2;
    crank.add(crankHit);
    this.pick(crankHit);
    crankHit.userData.crank = true;
    this.crankWheel = crank;

    // 侧面齿轮
    for (let i = 0; i < 3; i++) {
      const gear = new THREE.Mesh(
        gearGeometry(14, 0.3 - i * 0.06, 0.05, 0.22 - i * 0.04, 0.05),
        brass,
      );
      gear.position.set(-1.35 + i * 0.28, 1.45 + i * 0.28, 0.6);
      machine.add(gear);
      this.gearMeshes.push(gear);
    }

    // （说明信息由聚焦面板与知识卡呈现，避免遮挡机械结构）
  }

  onFocus(): void {
    const ui = this.ctx.app.ui;
    ui.beginExperiment({
      title: '转动曲柄，让差分机算出平方数',
      objective:
        '差分机不直接做乘法，而是靠"差分"：每一步只做加法。当前输出为 0，第一差分为 1，第二差分为 2。转动曲柄，观察输出如何变成 1、4、9、16、25。',
      steps: ['转动一次曲柄，观察三列数字一起变化', '继续转动，让输出值达到 25'],
      hint: '每转一格：输出加上第一差分；第一差分再加上第二差分。第二差分保持为 2 不变，这就是平方数之间的规律。',
    });
    this.readout = readoutGrid([]);
    ui.setMissionReadout(null);
    ui.getMissionControlsHost().appendChild(this.readout.el);
    ui.getMissionControlsHost().appendChild(
      buttonRow([
        miniButton('转动曲柄一格', () => this.turnCrank()),
        miniButton('快速转到 25', () => this.fastForward()),
        miniButton('重置机器', () => this.resetMachine()),
      ]),
    );
    ui.setMissionReset(() => this.resetMachine());
    this.completed = this.ctx.app.progress.isZoneCompleted('origins');
    this.updateUI();
    this.ctx.app.audio.open();
  }

  onBlur(): void {
    this.readout = null;
  }

  private resetMachine(): void {
    this.value = 0;
    this.d1 = 1;
    this.d2 = 2;
    this.history = [0];
    this.stepCount = 0;
    this.stepObserved = false;
    this.stepDone = false;
    this.drawDisplay();
    this.updateUI();
    this.ctx.app.audio.click();
  }

  private turnCrank(): void {
    this.value += this.d1;
    this.d1 += this.d2;
    this.stepCount += 1;
    this.history.push(this.value);
    this.crankAnim = 0.001;
    this.ctx.app.audio.step();
    if (!this.stepObserved) {
      this.stepObserved = true;
      this.ctx.app.ui.setMissionStatus('第一次转动完成。注意三列数字都在同步变化。', 'good');
    }
    this.checkTask();
    this.drawDisplay();
    this.updateUI();
  }

  private checkTask(): void {
    if (this.value >= 25 && !this.stepDone) {
      this.stepDone = true;
      this.ctx.app.audio.success();
      this.ctx.app.ui.setMissionFeedback(
        '<b>差分机任务完成</b>平方数序列 0、1、4、9、16、25……相邻两项的差是奇数，而这些差值的差恒为 2。巴贝奇用有限差分把多项式计算拆成一连串加法，让机器自动生成数表。',
        'good',
      );
      this.ctx.app.ui.setMissionStatus('输出达到 25，平方数表计算完成。', 'good');
      if (!this.completed) {
        this.completed = true;
        this.ctx.app.progress.completeZoneExperiment('origins');
      }
    }
  }

  private updateDigitPlates(): void {
    const values = [this.value, this.d1, this.d2];
    const colors = ['#fff1cf', '#ffd27a', '#a9d4f2'];
    this.digitTextures.forEach((texture, col) => {
      if (col >= values.length) return;
      const canvas = texture.image as HTMLCanvasElement;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const text = String(Math.max(0, values[col])).padStart(8, '0').slice(-8);
      for (let i = 0; i < 8; i++) {
        const y = 34 + i * 124;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `700 82px ${FONT_MONO}`;
        ctx.fillStyle = 'rgba(20,14,6,0.72)';
        ctx.fillText(text[i], canvas.width / 2 + 3, y + 3);
        ctx.fillStyle = colors[col] ?? '#fff1cf';
        ctx.fillText(text[i], canvas.width / 2, y);
        if (i < 7) {
          ctx.strokeStyle = 'rgba(255,220,150,0.22)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(26, y + 62);
          ctx.lineTo(canvas.width - 26, y + 62);
          ctx.stroke();
        }
      }
      texture.needsUpdate = true;
    });
  }

  private fastForward(): void {
    if (this.stepDone) {
      this.ctx.app.ui.setMissionStatus('这台差分机已经完成计算，可以重置后再看一次。', 'info');
      return;
    }
    let guard = 0;
    while (this.value < 25 && guard < 10) {
      this.turnCrank();
      guard += 1;
    }
  }

  private updateUI(): void {
    if (!this.readout) return;
    this.readout.update([
      { label: '输出', value: String(this.value), accent: true },
      { label: '第一差分', value: String(this.d1) },
      { label: '第二差分', value: String(this.d2) },
      { label: '转动次数', value: String(this.stepCount) },
    ]);
    this.ctx.app.ui.setMissionSteps([this.stepObserved, this.stepDone]);
    this.drawDisplay();
  }

  private drawDisplay(): void {
    this.updateDigitPlates();
    const { ctx, canvas } = this.display;
    fillScreen(this.display, '#0a0e12', true);
    drawPanelFrame(ctx, canvas.width, canvas.height, ACCENT, 'DIFFERENCE ENGINE · 差分机构');
    const cols = [
      { label: '输出 VALUE', value: this.value, color: '#f4ecd9' },
      { label: '第一差分 Δ1', value: this.d1, color: '#e2bf74' },
      { label: '第二差分 Δ2', value: this.d2, color: '#8fb8d8' },
    ];
    const cw = canvas.width / 3;
    cols.forEach((col, i) => {
      const cx = cw * i + cw / 2;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,0.42)';
      ctx.font = `500 26px ${FONT_CN}`;
      ctx.fillText(col.label, cx, 178);
      ctx.fillStyle = col.color;
      ctx.font = `700 112px ${FONT_DISPLAY}`;
      ctx.fillText(String(col.value).padStart(4, '0'), cx, 300);
    });
    // 历史表格
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.font = `500 22px ${FONT_MONO}`;
    ctx.fillText('OUTPUT TABLE  /  平方数序列', 46, 386);
    const vals = this.history.slice(-9);
    vals.forEach((v, i) => {
      const x = 60 + i * 108;
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(x - 18, 416, 92, 76);
      ctx.fillStyle = i === vals.length - 1 ? ACCENT : 'rgba(255,255,255,0.68)';
      ctx.font = `600 ${i === vals.length - 1 ? 40 : 32}px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText(String(v), x + 28, 466);
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.font = `400 16px ${FONT_MONO}`;
      ctx.fillText(`n=${this.stepCount - (vals.length - 1 - i)}`, x + 28, 486);
    });
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.32)';
    ctx.font = `400 22px ${FONT_CN}`;
    ctx.fillText('第二差分恒为 2 → 每一步只要做加法，就能得到下一个平方数', 46, 582);
    this.display.markDirty();
  }

  onPointerDown(_e: PointerEvent, info: PointerInfo): boolean {
    if (!info.hit) return false;
    if (info.hit.object.userData.crank) {
      this.turnCrank();
      return true;
    }
    return false;
  }

  update(dt: number): void {
    if (this.crankAnim > 0) {
      this.crankAnim += dt;
      const p = Math.min(1, this.crankAnim / 0.55);
      if (this.crankWheel) this.crankWheel.rotation.z = -p * Math.PI * 0.75;
      if (p >= 1) {
        this.crankAnim = 0;
        if (this.crankWheel) this.crankWheel.rotation.z = 0;
      }
    }
    this.gearMeshes.forEach((gear, i) => {
      if (this.crankAnim > 0) gear.rotation.z += dt * (6 - i) * 0.8;
      else gear.rotation.z += dt * 0.04 * (i % 2 === 0 ? 1 : -1);
    });
    this.wheelMeshes.forEach((wheel, i) => {
      if (this.crankAnim > 0) wheel.rotation.z += dt * (i % 3 === 0 ? 3.4 : 1.2);
    });
  }

  debugSolve(): void {
    let guard = 0;
    while (this.value < 25 && guard < 12) {
      this.turnCrank();
      guard += 1;
    }
  }
}

/* ====================================================================== */
/* 4. 早期机械计算工具                                                     */
/* ====================================================================== */

interface ToolItem {
  name: string;
  years: string;
  desc: string;
  group: THREE.Group;
  baseY: number;
  visited: boolean;
}

class MechanicalToolsExhibit extends Exhibit {
  readonly id = 'mechanical-tools';
  readonly knowledgeId = 'mechanical-tools';
  readonly zone: ExhibitZone;
  readonly name = '早期机械计算工具';
  readonly years = '1614 — 1694 年';

  private tools: ToolItem[] = [];
  private readout: ReadoutHandle | null = null;
  private statusEl: HTMLElement | null = null;
  private visitedCount = 0;

  constructor(zone: ExhibitZone) {
    super();
    this.zone = zone;
    this.promptVerb = '按 E 靠近展柜观察计算工具';
    this.focusHint = '点击展柜里的工具查看说明 · Esc 结束互动';
    this.interactRadius = 5.2;
  }

  protected build(_ctx: ExhibitContext): void {
    const vitrine = createVitrine(this.group, {
      w: 3.2,
      d: 1.15,
      baseH: 0.9,
      glassH: 0.72,
      x: 0,
      z: 0,
      accent: ACCENT,
      title: '早期机械计算工具',
      subtitle: '计算尺 · 纳皮尔骨 · 莱布尼茨轮',
    });

    // 内衬
    box(vitrine.content, 3.0, 0.03, 0.98, new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.95 }), [0, 0.015, 0]);

    // 计算尺
    const rule = addGroup(vitrine.content, [-0.9, 0.16, 0.06], [0, 0.08, 0]);
    box(rule, 1.45, 0.04, 0.17, MAT.woodLight, [0, 0, 0]);
    box(rule, 1.4, 0.015, 0.06, new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.6 }), [0, 0.028, -0.02]);
    const scaleTex = createCanvas(1024, 128);
    const sctx = scaleTex.ctx;
    sctx.fillStyle = '#eadfc6';
    sctx.fillRect(0, 0, 1024, 128);
    sctx.strokeStyle = '#3d3323';
    sctx.fillStyle = '#3d3323';
    sctx.font = `500 22px ${FONT_MONO}`;
    for (let i = 0; i < 64; i++) {
      const x = 12 + i * 15.6;
      sctx.beginPath();
      sctx.moveTo(x, 0);
      sctx.lineTo(x, i % 5 === 0 ? 34 : 20);
      sctx.stroke();
      if (i % 5 === 0) sctx.fillText(String(i), x - 6, 58);
    }
    scaleTex.texture.needsUpdate = true;
    textPlane(rule, scaleTex.texture, 1.36, 0.08, [0, 0.043, 0.02], [-Math.PI / 2, 0, 0], false);
    box(rule, 0.3, 0.035, 0.02, MAT.brass, [0.18, 0.05, 0.1]);
    this.tools.push({
      name: '计算尺',
      years: '约 1620 年代',
      desc: '利用对数刻度把乘法变成加法，工程师一直用到 20 世纪 70 年代。',
      group: rule,
      baseY: 0.16,
      visited: false,
    });
    this.pick(rule);

    // 纳皮尔骨
    const bones = addGroup(vitrine.content, [0.2, 0.16, 0.18], [0, -0.1, 0]);
    for (let i = 0; i < 5; i++) {
      const rod = box(bones, 0.075, 0.02, 0.42, MAT.woodPale, [i * 0.095, 0, 0], [0, 0, 0]);
      rod.castShadow = true;
      const numTex = createCanvas(64, 320);
      const nctx = numTex.ctx;
      nctx.fillStyle = '#e3d2ac';
      nctx.fillRect(0, 0, 64, 320);
      nctx.fillStyle = '#3b2c17';
      nctx.font = `600 26px ${FONT_DISPLAY}`;
      nctx.textAlign = 'center';
      for (let d = 0; d < 9; d++) {
        nctx.fillText(String((i + d) % 10), 32, 46 + d * 32);
      }
      numTex.texture.needsUpdate = true;
      textPlane(rod, numTex.texture, 0.066, 0.38, [0, 0.012, 0], [-Math.PI / 2, 0, 0], false);
    }
    this.tools.push({
      name: '纳皮尔骨',
      years: '1617 年',
      desc: '刻着乘法表的骨片，把乘法拆成查表与加法；它的发明者纳皮尔还发明了对数。',
      group: bones,
      baseY: 0.16,
      visited: false,
    });
    this.pick(bones);

    // 莱布尼茨步进计算器（模型）
    const leibniz = addGroup(vitrine.content, [0.95, 0.2, -0.1]);
    box(leibniz, 0.62, 0.16, 0.4, MAT.woodDark, [0, 0, 0]);
    for (let i = 0; i < 5; i++) {
      const drum = cyl(leibniz, 0.09, 0.09, 0.055, MAT.brass, [-0.21 + i * 0.105, 0.14, 0], 20, [0, 0, Math.PI / 2]);
      drum.castShadow = true;
    }
    box(leibniz, 0.5, 0.014, 0.04, MAT.brass, [0, 0.24, 0.16]);
    const crank = box(leibniz, 0.03, 0.16, 0.03, MAT.brass, [0.3, 0.26, 0.1]);
    crank.castShadow = true;
    this.tools.push({
      name: '莱布尼茨步进计算器',
      years: '1673 年',
      desc: '用"莱布尼茨轮"实现乘除法，齿轮的逐步位移让同一套机构可以反复加同一个数。',
      group: leibniz,
      baseY: 0.2,
      visited: false,
    });
    this.pick(leibniz);

    // （说明信息由聚焦面板与知识卡呈现，避免遮挡展柜）
    void vitrine;
  }

  onFocus(): void {
    const ui = this.ctx.app.ui;
    ui.beginExperiment({
      title: '观察三件早期计算工具',
      objective:
        '计算尺、纳皮尔骨和莱布尼茨轮分别代表了不同的计算思路：查表、拆解乘法、机械化重复加法。点击展柜里的每一件工具，了解它们的秘密。',
      steps: ['观察计算尺', '观察纳皮尔骨', '观察莱布尼茨步进计算器'],
      hint: '这三件工具所处的年代相差不到一百年，但它们都在回答同一个问题：怎样让复杂计算变得更快、更少出错。',
    });
    this.readout = readoutGrid([
      { label: '已观察', value: `${this.visitedCount}/3` },
      { label: '展柜', value: '机械计算' },
    ]);
    this.statusEl = hintBox('点击柜中的任意一件工具。');
    ui.setMissionReadout(null);
    ui.getMissionControlsHost().appendChild(this.readout.el);
    ui.getMissionControlsHost().appendChild(this.statusEl);
    ui.getMissionControlsHost().appendChild(
      buttonRow([miniButton('重置观察记录', () => this.resetVisit())]),
    );
    ui.setMissionReset(() => this.resetVisit());
    this.visitedCount = this.tools.filter((t) => t.visited).length;
    this.updateUI();
    this.ctx.app.audio.open();
  }

  onBlur(): void {
    this.readout = null;
    this.statusEl = null;
  }

  private resetVisit(): void {
    this.tools.forEach((tool) => {
      tool.visited = false;
      tool.group.scale.setScalar(1);
    });
    this.visitedCount = 0;
    this.updateUI();
    this.ctx.app.ui.setMissionSteps([false, false, false]);
    this.ctx.app.audio.click();
  }

  private updateUI(): void {
    if (!this.readout) return;
    this.readout.update([
      { label: '已观察', value: `${this.visitedCount}/3`, accent: this.visitedCount >= 3 },
      { label: '展柜', value: '机械计算' },
    ]);
    this.ctx.app.ui.setMissionSteps(this.tools.map((t) => t.visited));
    if (this.visitedCount > 0 && this.visitedCount < 3 && this.statusEl) {
      this.statusEl.innerHTML = `已观察 ${this.visitedCount} 件工具，继续点击其余展品。`;
    }
  }

  onPointerDown(_e: PointerEvent, info: PointerInfo): boolean {
    if (!info.hit) return false;
    let obj: THREE.Object3D | null = info.hit.object;
    while (obj && !this.tools.some((t) => t.group === obj)) obj = obj.parent;
    const tool = this.tools.find((t) => t.group === obj);
    if (!tool) return false;
    if (!tool.visited) {
      tool.visited = true;
      this.visitedCount += 1;
      this.ctx.app.audio.step();
      this.ctx.app.ui.setMissionStatus(`${tool.name}（${tool.years}）：${tool.desc}`, 'good');
      this.ctx.app.ui.setMissionFeedback(
        `<b>${escapeHtml(tool.name)}</b>${escapeHtml(tool.desc)}`,
        'good',
      );
      if (this.visitedCount >= 3) {
        this.ctx.app.ui.setMissionStatus('三件工具都观察完了。它们共同指向了机械计算时代的到来。', 'good');
        this.ctx.app.ui.setMissionFeedback(
          '<b>机械计算的共同思路</b>人类先把计算步骤固定下来，再寻找能自动执行这些步骤的机构。计算尺把乘法变成加法，纳皮尔骨把乘法变成查表，莱布尼茨轮把重复加法变成齿轮位移。',
          'good',
        );
        this.ctx.app.audio.success();
      }
    } else {
      this.ctx.app.ui.setMissionStatus(`${tool.name}：${tool.desc}`, 'info');
    }
    this.updateUI();
    return true;
  }

  update(dt: number): void {
    for (const tool of this.tools) {
      const target = tool.visited ? 1.06 : 1;
      const s = tool.group.scale.x + (target - tool.group.scale.x) * (1 - Math.exp(-10 * dt));
      tool.group.scale.setScalar(s);
      tool.group.position.y = tool.baseY + (tool.visited ? 0.02 : 0);
    }
  }

  debugSolve(): void {
    for (const tool of this.tools) {
      if (!tool.visited) {
        tool.visited = true;
        this.visitedCount += 1;
      }
    }
    this.updateUI();
  }
}

/* ====================================================================== */
/* 展区搭建                                                               */
/* ====================================================================== */

export function buildZoneOrigins(app: MuseumApp): void {
  const zone = ZONE_BY_ID.origins;
  const b = new ZoneBuilder(app, zone);

  const abacus = new AbacusExhibit(zone);
  b.addExhibit(abacus, {
    pos: [-5.6, 26.6],
    ry: Math.PI,
    focusPos: [-5.34, 3.28, 23.82],
    focusTarget: [-5.34, 1.12, 26.52],
    fov: 52,
    orbit: true,
    interactRadius: 5.4,
  });
  b.addCollider(-5.6, 26.6, 1.55, 0.8);

  const pascaline = new PascalineExhibit(zone);
  b.addExhibit(pascaline, {
    pos: [5.7, 26.6],
    ry: Math.PI,
    focusPos: [5.7, 2.35, 23.2],
    focusTarget: [5.7, 1.25, 26.4],
    fov: 50,
    orbit: true,
    interactRadius: 5.2,
  });
  b.addCollider(5.7, 26.6, 1.55, 0.9);

  const difference = new DifferenceEngineExhibit(zone);
  b.addExhibit(difference, {
    pos: [0, 30.4],
    ry: Math.PI,
    focusPos: [0, 2.35, 25.4],
    focusTarget: [0, 1.4, 30.2],
    fov: 52,
    orbit: true,
    interactRadius: 6.6,
  });
  b.addCollider(0, 30.4, 2.05, 1.05);

  const tools = new MechanicalToolsExhibit(zone);
  b.addExhibit(tools, {
    pos: [10.4, 29.6],
    ry: Math.PI,
    focusPos: [10.4, 2.45, 26.4],
    focusTarget: [10.4, 1.25, 29.55],
    fov: 52,
    interactRadius: 5.0,
  });
  b.addCollider(10.4, 29.6, 1.75, 0.75);

  // 展柜保护栏杆
  createStanchions(b.group, [
    { x: 7.3, z: 27.7 },
    { x: 13.5, z: 27.7 },
    { x: 13.5, z: 31.5 },
  ], 0xc9a24a);

  // 长凳
  createBench(b.group, { x: 11.5, z: 22.2, ry: 0, length: 2.4 });
  b.addCollider(11.5, 22.2, 1.3, 0.42);

  // 入口说明牌
  createInfoStand(b.group, {
    x: -9.3,
    z: 21.9,
    ry: Math.PI + 0.35,
    width: 1.05,
    title: '计算的起源',
    body: '人类先学会用珠子、骨头和齿轮记录数量，再学会让齿轮代替手指。计算工具的历史，就是人类把算法交给机器的历史。',
    accent: '#c9a24a',
  });
  b.addCircleCollider(-9.3, 21.9, 0.5);

  // 地面重点提示圈
  for (const [x, z, r] of [
    [-5.6, 26.6, 2.3],
    [5.7, 26.6, 2.3],
    [0, 30.4, 2.7],
    [10.4, 29.6, 2.1],
  ] as const) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(r, r + 0.05, 64),
      new THREE.MeshBasicMaterial({
        color: 0xc9a24a,
        transparent: true,
        opacity: 0.25,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.018, z);
    b.group.add(ring);
  }

  // 墙上的年代标语
  const wallText = createCanvas(1536, 320);
  const wctx = wallText.ctx;
  wctx.clearRect(0, 0, 1536, 320);
  wctx.textAlign = 'center';
  wctx.fillStyle = 'rgba(226,191,116,0.9)';
  wctx.font = `600 120px ${FONT_MONO}`;
  wctx.fillText('3000 BCE — 1822', 768, 168);
  wctx.fillStyle = 'rgba(255,255,255,0.45)';
  wctx.font = `400 42px ${FONT_CN}`;
  wctx.fillText('在电力之前，人类已经开始"编程"计算步骤', 768, 250);
  wallText.texture.needsUpdate = true;
  const wallLabel = new THREE.Mesh(
    new THREE.PlaneGeometry(5.0, 1.04),
    new THREE.MeshBasicMaterial({ map: wallText.texture, transparent: true, depthWrite: false }),
  );
  wallLabel.position.set(0, 5.4, 33.0);
  wallLabel.rotation.y = Math.PI;
  b.group.add(wallLabel);
}

/* 防止未使用的导入被某些构建配置剔除（保留说明） */
void FONT_DISPLAY;
void tubeBetween;
void plane;
void roundedBoxGeometry;
void hintBox;
