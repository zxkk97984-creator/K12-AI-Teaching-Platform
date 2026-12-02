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
  createBench,
  createInfoStand,
  createPlinth,
  createVitrine,
  cyl,
  makeTextTexture,
  plane,
  sphere,
  textPlane,
} from '../world/kit';
import {
  buttonRow,
  createScreenCanvas,
  drawPanelFrame,
  escapeHtml,
  fillScreen,
  hintBox,
  miniButton,
  readoutGrid,
  type ReadoutHandle,
} from './common';
import type { DesktopHandle, TerminalHandle } from '../ui/RetroScreen';

const ACCENT = '#c4693f';
const PC_GREEN = '#7dffa2';

/* ====================================================================== */
/* 1. IBM PC 5150                                                          */
/* ====================================================================== */

class IBMPCExhibit extends Exhibit {
  readonly id = 'ibm-pc';
  readonly knowledgeId = 'ibm-pc';
  readonly zone: ExhibitZone;
  readonly name = 'IBM PC 5150';
  readonly years = '1981 年';
  guideAction = '点击屏幕下方的命令按钮，依次运行 DIR、TYPE README.TXT、RUN DEMO；也可以自己输入命令。';
  guideInput = 'type' as const;

  private screen = createScreenCanvas(768, 576);
  private readout: ReadoutHandle | null = null;
  private statusEl: HTMLElement | null = null;
  private term: TerminalHandle | null = null;
  private power = false;
  private booting = false;
  private bootTime = 0;
  private bootStage = -1;
  private screenLines: string[] = [];
  private readmeSeen = false;
  private demoRun = false;
  private cliDone = false;
  private screenMesh: THREE.Mesh | null = null;
  private powerLight: THREE.Mesh | null = null;
  private terminalAutoOpened = false;

  constructor(zone: ExhibitZone) {
    super();
    this.zone = zone;
    this.promptVerb = '按 E 开启这台 1981 年的个人电脑';
    this.focusHint = '点击机箱电源开关或右侧按钮开机 · 在终端输入命令 · 按 Esc 结束互动';
    this.interactRadius = 5.6;
  }

  protected build(_ctx: ExhibitContext): void {
    // 办公桌
    const desk = addGroup(this.group, [0, 0, 0]);
    box(desk, 2.6, 0.08, 1.25, MAT.woodPale, [0, 0.8, 0]);
    for (const sx of [-1.15, 1.15]) {
      for (const sz of [-0.5, 0.5]) {
        box(desk, 0.08, 0.78, 0.08, MAT.woodDark, [sx, 0.4, sz]);
      }
    }
    // 办公椅
    const chair = addGroup(this.group, [0.8, 0, 1.55], [0, 0.2, 0]);
    box(chair, 0.5, 0.08, 0.5, MAT.charcoal, [0, 0.46, 0]);
    box(chair, 0.5, 0.6, 0.08, MAT.charcoal, [0, 0.82, 0.24]);
    cyl(chair, 0.06, 0.06, 0.4, MAT.steelDark, [0, 0.24, 0], 10);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      box(chair, 0.45, 0.04, 0.06, MAT.steelDark, [Math.cos(a) * 0.25, 0.05, Math.sin(a) * 0.25], [0, -a, 0]);
    }

    // 系统主机箱
    const unit = addGroup(desk, [0, 0.84, -0.15]);
    box(unit, 1.38, 0.28, 0.62, MAT.beige, [0, 0.14, 0]);
    box(unit, 1.3, 0.24, 0.02, MAT.beigeDark, [0, 0.14, 0.32]);
    // 软驱
    for (let i = 0; i < 2; i++) {
      box(unit, 0.42, 0.07, 0.02, MAT.charcoal, [-0.4, 0.2 - i * 0.1, 0.335], [0, 0, 0], 'none');
      box(unit, 0.3, 0.015, 0.01, MAT.blackMetal, [-0.4, 0.2 - i * 0.1, 0.345], [0, 0, 0], 'none');
    }
    // 电源开关
    const powerBtn = box(unit, 0.11, 0.08, 0.03, MAT.plasticRed, [0.52, 0.18, 0.34], [0, 0, 0], 'none');
    powerBtn.userData.power = true;
    this.pick(powerBtn);
    this.powerLight = sphere(unit, 0.022, MAT.ledGreen, [0.37, 0.18, 0.345], 8, 6);
    // 铭牌
    const badge = makeTextTexture(512, 128, (ctx, w, h) => {
      ctx.fillStyle = '#2a2f33';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#d8d2c4';
      ctx.font = `700 52px ${FONT_DISPLAY}`;
      ctx.textAlign = 'center';
      ctx.fillText('IBM', w / 2, 74);
      ctx.fillStyle = ACCENT;
      ctx.font = `500 22px ${FONT_MONO}`;
      ctx.fillText('PERSONAL COMPUTER 5150', w / 2, 108);
    });
    textPlane(unit, badge, 0.42, 0.11, [0.05, 0.1, 0.335], [0, 0, 0], true);

    // 显示器
    const monitor = addGroup(desk, [0, 1.12, -0.22]);
    box(monitor, 0.98, 0.62, 0.6, MAT.beige, [0, 0.31, 0]);
    box(monitor, 0.9, 0.55, 0.04, MAT.beigeDark, [0, 0.31, 0.3]);
    // 屏幕内容
    this.screenMesh = plane(
      monitor,
      0.76,
      0.46,
      new THREE.MeshBasicMaterial({ map: this.screen.texture }),
      [0, 0.31, 0.325],
      [0, 0, 0],
      'none',
    );
    // 屏幕弧度（边框）
    for (const sx of [-1, 1]) {
      box(monitor, 0.05, 0.52, 0.05, MAT.beigeDark, [sx * 0.45, 0.31, 0.31]);
    }
    // 显示器底座
    box(monitor, 0.55, 0.06, 0.4, MAT.beigeDark, [0, 0.03, 0]);
    // 屏幕下方调节旋钮
    cyl(monitor, 0.025, 0.025, 0.02, MAT.charcoal, [0.32, 0.05, 0.305], 10, [Math.PI / 2, 0, 0], 'none');
    // CRT 光
    glowFromScreen(monitor, PC_GREEN, [0, 0.31, 0.4]);

    // 键盘
    const kb = addGroup(desk, [0, 0.87, 0.42], [0, 0, 0]);
    box(kb, 1.15, 0.05, 0.36, MAT.beige, [0, 0, 0]);
    const kbTex = makeTextTexture(1024, 320, (ctx, w, h) => {
      ctx.fillStyle = '#d6ccb8';
      ctx.fillRect(0, 0, w, h);
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 16; c++) {
          const wide = r === 4 && c > 3 && c < 7;
          if (wide && c === 4) continue;
          ctx.fillStyle = '#c3b89f';
          ctx.fillRect(18 + c * 61 + (r === 4 && c > 6 ? 50 : 0), 16 + r * 58, (wide ? 112 : 50), 44);
          ctx.strokeStyle = '#a99d84';
          ctx.strokeRect(18 + c * 61 + (r === 4 && c > 6 ? 50 : 0), 16 + r * 58, (wide ? 112 : 50), 44);
        }
      }
    });
    textPlane(kb, kbTex, 1.08, 0.32, [0, 0.03, 0], [-Math.PI / 2, 0, 0], false);
    // 用鼠标点击键盘？不需要
    void kb;

    // 软盘盒与说明
    box(desk, 0.38, 0.05, 0.38, MAT.blackPlastic, [1.02, 0.86, 0.1]);
    const floppy = makeTextTexture(512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#1a1e22';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#c9a24a';
      ctx.fillRect(40, 54, 300, 70);
      ctx.fillStyle = '#d8d2c4';
      ctx.font = `600 44px ${FONT_MONO}`;
      ctx.fillText('MS-DOS', 56, 104);
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.font = `400 24px ${FONT_CN}`;
      ctx.fillText('5.25 英寸软盘', 56, 176);
      ctx.fillText('360 KB', 56, 214);
    });
    textPlane(desk, floppy, 0.32, 0.32, [1.02, 0.889, 0.1], [-Math.PI / 2, 0, 0], true);

    // 桌下说明牌
    const namePlate = makeTextTexture(1024, 320, (ctx, w, h) => {
      ctx.fillStyle = '#f4f0e6';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = ACCENT;
      ctx.fillRect(0, 0, w, 12);
      ctx.fillStyle = '#1a2127';
      ctx.font = `700 72px ${FONT_CN}`;
      ctx.fillText('IBM PC 5150', 44, 124);
      ctx.fillStyle = '#586169';
      ctx.font = `400 30px ${FONT_CN}`;
      ctx.fillText('1981 年 · 开放架构让个人电脑成为行业标准', 44, 186);
      ctx.fillStyle = '#8a6d2e';
      ctx.font = `500 24px ${FONT_MONO}`;
      ctx.fillText('INTEL 8088 · PC-DOS · 16 KB RAM', 44, 246);
    });
    // 展品信息由聚焦面板与展台铭牌呈现

    this.drawScreen();
    this.updatePowerLight();
  }

  onFocus(): void {
    const ui = this.ctx.app.ui;
    ui.beginExperiment({
      title: '在 1981 年的 PC 上工作',
      objective:
        '这台电脑没有鼠标，也没有图标。开机后你会看到命令行提示符。输入 DIR 查看文件，输入 TYPE README.TXT 阅读说明，再输入 RUN DEMO 运行演示——完成一次真正的命令行操作。',
      steps: ['用命令行打开 README.TXT 并运行 DEMO'],
      hint: '可用命令：HELP、DIR、TYPE README.TXT、RUN DEMO、CLS、VER。输入后按回车。',
    });
    this.readout = readoutGrid([]);
    this.statusEl = hintBox('看到「C:\\>」提示符后，输入命令并按回车。这就是 1980 年代的电脑日常。');
    ui.setMissionReadout(null);
    ui.getMissionControlsHost().appendChild(this.readout.el);
    ui.getMissionControlsHost().appendChild(this.statusEl);
    ui.getMissionControlsHost().appendChild(
      buttonRow([
        miniButton(this.power ? '进入命令行终端' : '按下电源开关', () => this.togglePower()),
      ]),
    );
    ui.setMissionReset(() => this.powerOff());
    this.readmeSeen = this.ctx.app.progress.hasTaskStep('personal', 'cli');
    this.demoRun = this.readmeSeen;
    this.cliDone = this.readmeSeen;
    this.updateUI();
    if (this.power && !this.term) this.openTerminal();
    this.ctx.app.audio.open();
  }

  onBlur(): void {
    this.readout = null;
    this.statusEl = null;
    this.term = null;
    this.terminalAutoOpened = false;
  }

  async demonstrate(demo: ExhibitDemonstration): Promise<void> {
    const { power, booting, bootTime, bootStage, screenLines, readmeSeen, demoRun, cliDone } = this;
    const ui = this.ctx.app.ui;
    demo.restore(() => {
      ui.closeScreenOverlay();
      Object.assign(this, { power, booting, bootTime, bootStage, screenLines, readmeSeen, demoRun, cliDone });
      this.updatePowerLight();
      this.drawScreen();
      this.updateUI();
    });
    ui.closeScreenOverlay();
    this.power = false;
    this.screenLines = [];
    this.readmeSeen = this.demoRun = this.cliDone = false;
    this.terminalAutoOpened = false;
    this.togglePower();
    await demo.narrate(CINEMA_VOICE.pc.power, 2);
    await demo.waitUntil(() => !this.booting);
    this.openTerminal();
    const terminal = this.term;
    if (!terminal) throw new Error('未能打开 IBM PC 终端');
    for (const [command, narration] of [
      ['DIR', CINEMA_VOICE.pc.directory],
      ['TYPE README.TXT', CINEMA_VOICE.pc.readme],
      ['RUN DEMO', CINEMA_VOICE.pc.run],
    ]) {
      terminal.print(`C:\\>${command}`, 'accent');
      this.handleCommand(command, terminal);
      await demo.narrate(narration);
    }
    ui.closeScreenOverlay();
  }

  private togglePower(): void {
    if (this.power) {
      this.openTerminal();
      return;
    }
    this.power = true;
    this.booting = true;
    this.bootTime = 0;
    this.bootStage = -1;
    this.ctx.app.audio.click();
    this.updatePowerLight();
    this.updateUI();
  }

  private powerOff(): void {
    this.power = false;
    this.booting = false;
    this.screenLines = [];
    this.drawScreen();
    this.updatePowerLight();
    this.updateUI();
    this.ctx.app.audio.click();
  }

  private updatePowerLight(): void {
    if (!this.powerLight) return;
    const mat = this.powerLight.material as THREE.MeshStandardMaterial;
    mat.emissiveIntensity = this.power ? 2.6 : 0.05;
    mat.color.setHex(this.power ? 0x39ff88 : 0x2a3338);
  }

  private openTerminal(): void {
    if (!this.power) {
      this.ctx.app.ui.setMissionStatus('先按下机箱上的电源开关。', 'warn');
      return;
    }
    if (this.term) {
      this.term.focusInput();
      return;
    }
    this.term = this.ctx.app.ui.openTerminalScreen({
      tag: 'IBM PC 5150 · PC-DOS 命令行',
      note: '屏幕与声音为历史机型交互模拟',
      welcome: [
        'IBM Personal Computer DOS Version 1.10',
        '(C) Copyright IBM Corp 1981, 1982',
        '',
        '已启动。输入 HELP 查看可用命令。',
        '',
      ],
      prompt: 'C:\\>',
      hint: 'HELP 命令列表 · DIR 查看文件 · TYPE README.TXT 阅读 · RUN DEMO 运行 · Esc 返回展品',
      onCommand: (input, term) => this.handleCommand(input, term),
      onClose: () => {
        this.term = null;
        if (this.screenLines.length > 0) this.drawScreen();
        this.updateUI();
      },
    });
    this.terminalAutoOpened = true;
  }

  private handleCommand(raw: string, term: TerminalHandle): void {
    const input = raw.trim();
    const lower = input.toLowerCase();
    if (!input) return;
    this.screenLines.push(`C:\\>${input}`);
    this.drawScreen();
    if (lower === 'help' || lower === '?') {
      const lines = [
        '可用命令：',
        '  DIR            列出当前目录文件',
        '  TYPE README.TXT 显示 README 内容',
        '  RUN DEMO       运行演示程序',
        '  CLS            清屏',
        '  VER            显示 DOS 版本',
        '  DATE           显示日期',
      ];
      lines.forEach((l) => this.printLines(term, l, 'muted'));
    } else if (lower === 'dir') {
      const lines = [
        ' Volume in drive C has no label',
        ' Directory of C:\\',
        '',
        'COMMAND  COM     17664   03-08-82',
        'README   TXT      1024   01-20-82',
        'DEMO     EXE      8192   01-20-82',
        'AUTOEXEC BAT        64   01-20-82',
        '        4 File(s)    26944 bytes free',
      ];
      lines.forEach((l) => this.printLines(term, l, 'normal'));
      this.ctx.app.ui.setMissionStatus('看到 README.TXT 了吗？输入 TYPE README.TXT 查看内容。', 'info');
    } else if (lower === 'type readme.txt' || lower === 'type readme') {
      const lines = [
        'README.TXT',
        '--------------------------------',
        '欢迎使用 IBM Personal Computer！',
        '这台机器使用 Intel 8088 处理器，',
        '操作系统是 PC-DOS。',
        '输入 RUN DEMO 看看它能做什么。',
        '--------------------------------',
      ];
      lines.forEach((l) => this.printLines(term, l, 'normal'));
      if (!this.readmeSeen) {
        this.readmeSeen = true;
        this.ctx.app.audio.step();
        this.ctx.app.ui.setMissionStatus('已经打开 README.TXT。现在输入 RUN DEMO 运行演示。', 'good');
        this.checkCLIComplete(term);
      }
    } else if (lower === 'run demo' || lower === 'demo') {
      this.printLines(term, '正在加载 DEMO.EXE ...', 'muted');
      this.printLines(term, ' ', 'normal');
      this.printLines(term, '  *** 个人计算机演示 ***', 'accent');
      this.printLines(term, '   1. 文字处理', 'normal');
      this.printLines(term, '   2. 电子表格', 'normal');
      this.printLines(term, '   3. 简单游戏', 'normal');
      this.printLines(term, ' ', 'normal');
      if (!this.demoRun) {
        this.demoRun = true;
        this.ctx.app.audio.success();
        this.ctx.app.ui.setMissionFeedback(
          '<b>命令行任务完成</b>你刚刚用文字命令完成了"看文件、运行程序"的操作。1981 年的个人电脑需要用户记住命令与文件名——直到图形界面出现，电脑才真正走进普通人的书桌。',
          'good',
        );
        this.ctx.app.ui.setMissionStatus('命令行任务完成！接下来去 Macintosh 展台试试图形界面。', 'good');
        this.checkCLIComplete(term);
      }
    } else if (lower === 'cls') {
      term.clear();
      this.screenLines = [];
      this.drawScreen();
    } else if (lower === 'ver') {
      this.printLines(term, 'IBM Personal Computer DOS Version 1.10', 'normal');
    } else if (lower === 'date') {
      this.printLines(term, 'Current date is Tue 01-01-1980', 'normal');
    } else {
      this.printLines(term, `Bad command or file name: ${input.toUpperCase()}`, 'error');
      this.printLines(term, '输入 HELP 查看可用命令。', 'muted');
      this.ctx.app.audio.error();
    }
    this.drawScreen();
  }

  private printLines(term: TerminalHandle, text: string, kind: 'normal' | 'accent' | 'muted' | 'error'): void {
    term.print(text, kind);
    if (kind !== 'error') {
      if (this.screenLines.length > 15) this.screenLines.shift();
      this.screenLines.push(text);
    } else {
      if (this.screenLines.length > 15) this.screenLines.shift();
      this.screenLines.push(text);
    }
    this.drawScreen();
  }

  private checkCLIComplete(term: TerminalHandle): void {
    if (this.cliDone) return;
    if (this.readmeSeen && this.demoRun) {
      this.cliDone = true;
      this.ctx.app.progress.completeTaskStep('personal', 'cli', 2);
      this.printLines(term, '> 命令行任务完成：README.TXT 已阅读，DEMO 已运行。', 'accent');
      this.updateUI();
    }
  }

  private updateUI(): void {
    if (!this.readout) return;
    const cli = this.ctx.app.progress.hasTaskStep('personal', 'cli');
    const gui = this.ctx.app.progress.hasTaskStep('personal', 'gui');
    this.readout.update([
      { label: '电源', value: this.power ? '开' : '关', accent: this.power },
      { label: '命令行任务', value: cli ? '✓ 完成' : this.readmeSeen ? '半完成' : '未开始' },
      { label: '图形界面任务', value: gui ? '✓ 完成' : '未开始' },
    ]);
    this.ctx.app.ui.setMissionSteps([cli]);
    if (this.ctx.app.ui) {
      const buttons = this.ctx.app.ui.getMissionControlsHost().querySelectorAll<HTMLButtonElement>('button');
      if (buttons[0]) buttons[0].textContent = this.power ? '进入命令行终端' : '按下电源开关';
    }
    if (this.statusEl) {
      this.statusEl.innerHTML = this.readmeSeen
        ? 'README.TXT 已打开。继续输入 <b>RUN DEMO</b> 运行演示。'
        : '提示：先输入 <b>DIR</b> 查看文件，再输入 <b>TYPE README.TXT</b>。';
    }
  }

  private drawScreen(): void {
    const { ctx, canvas } = this.screen;
    ctx.fillStyle = '#04120a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // 扫描线
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (let y = 0; y < canvas.height; y += 4) ctx.fillRect(0, y, canvas.width, 1);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = PC_GREEN;
    ctx.font = `500 22px ${FONT_MONO}`;
    if (!this.power) {
      ctx.fillStyle = 'rgba(125,255,162,0.25)';
      ctx.font = `400 22px ${FONT_MONO}`;
      ctx.fillText('POWER OFF', 30, 30);
      this.screen.markDirty();
      return;
    }
    let y = 26;
    const lines = this.screenLines.slice(-18);
    lines.forEach((line) => {
      ctx.fillText(line.slice(0, 58), 26, y);
      y += 28;
    });
    if (this.bootStage >= 0 && this.booting) {
      ctx.fillStyle = PC_GREEN;
      ctx.font = `400 20px ${FONT_MONO}`;
      ctx.fillText('BIOS (C) 1981 IBM PC', 26, 26);
      ctx.fillText('Memory test: 640K OK', 26, 56);
      ctx.fillText('Loading PC-DOS...', 26, 86);
    }
    if (this.power && this.screenLines.length === 0) {
      ctx.fillStyle = PC_GREEN;
      ctx.fillText('IBM Personal Computer DOS Version 1.10', 26, 26);
      ctx.fillText('C:\\> _', 26, 66);
    }
    this.screen.markDirty();
    void this.screenMesh;
  }

  update(dt: number): void {
    if (!this.booting) return;
    this.bootTime += dt;
    const stage = this.bootTime < 0.6 ? 0 : this.bootTime < 0.9 ? 1 : 2;
    if (stage !== this.bootStage) {
      this.bootStage = stage;
      this.drawScreen();
    }
    if (this.bootTime > 1.5) {
      this.booting = false;
      this.screenLines = [];
      this.drawScreen();
      if (!this.terminalAutoOpened && this.active) {
        this.openTerminal();
      }
      this.updateUI();
    }
  }

  onPointerDown(_e: PointerEvent, info: PointerInfo): boolean {
    if (!info.hit) return false;
    if (info.hit.object.userData.power) {
      if (!this.power) this.togglePower();
      else this.openTerminal();
      return true;
    }
    return false;
  }

  debugSolve(): void {
    this.power = true;
    this.readmeSeen = true;
    this.demoRun = true;
    this.cliDone = true;
    this.screenLines = ['C:\\>TYPE README.TXT', 'README.TXT', 'C:\\>RUN DEMO', '*** DEMO ***'];
    this.drawScreen();
    this.ctx.app.progress.completeTaskStep('personal', 'cli', 2);
    this.updateUI();
  }
}

function glowFromScreen(parent: THREE.Object3D, color: string, pos: [number, number, number]): THREE.Sprite {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: makeGlowTexture(color),
      color: new THREE.Color(color),
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  sprite.scale.set(2.2, 1.5, 1);
  sprite.position.set(pos[0], pos[1], pos[2]);
  parent.add(sprite);
  return sprite;
}

function makeGlowTexture(color: string): THREE.CanvasTexture {
  const { canvas, ctx, texture } = createCanvas(256, 256);
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, color);
  g.addColorStop(0.4, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  texture.needsUpdate = true;
  void canvas;
  return texture;
}

/* ====================================================================== */
/* 2. Macintosh 128K                                                       */
/* ====================================================================== */

class MacintoshExhibit extends Exhibit {
  readonly id = 'macintosh';
  readonly knowledgeId = 'macintosh';
  readonly zone: ExhibitZone;
  readonly name = 'Macintosh 128K';
  readonly years = '1984 年';
  guideAction = '点桌面上的图标，打开 README 和 MacPaint，按提示画三笔。';
  guideInput = 'click' as const;

  private screen = createScreenCanvas(768, 576);
  private readout: ReadoutHandle | null = null;
  private statusEl: HTMLElement | null = null;
  private desktop: DesktopHandle | null = null;
  private power = false;
  private booting = false;
  private bootTime = 0;
  private readmeSeen = false;
  private paintSeen = false;
  private guiDone = false;

  constructor(zone: ExhibitZone) {
    super();
    this.zone = zone;
    this.promptVerb = '按 E 试试 1984 年的图形界面';
    this.focusHint = '点击电源开关开机 · 在桌面里双击图标、拖动窗口 · 按 Esc 结束互动';
    this.interactRadius = 5.6;
  }

  protected build(_ctx: ExhibitContext): void {
    // 书桌
    const desk = addGroup(this.group, [0, 0, 0]);
    box(desk, 2.5, 0.08, 1.2, MAT.woodPale, [0, 0.8, 0]);
    for (const sx of [-1.05, 1.05]) {
      for (const sz of [-0.45, 0.45]) {
        box(desk, 0.08, 0.78, 0.08, MAT.woodDark, [sx, 0.4, sz]);
      }
    }
    // 主机一体机
    const body = addGroup(desk, [0, 0.83, -0.15], [0, 0.08, 0]);
    box(body, 0.98, 0.66, 0.52, MAT.beige, [0, 0.33, 0]);
    box(body, 0.94, 0.05, 0.52, MAT.beigeDark, [0, 0.68, 0]);
    // 屏幕
    box(body, 0.62, 0.45, 0.03, MAT.charcoal, [0, 0.38, 0.27]);
    const screenMesh = plane(
      body,
      0.55,
      0.39,
      new THREE.MeshBasicMaterial({ map: this.screen.texture }),
      [0, 0.38, 0.29],
      [0, 0, 0],
      'none',
    );
    void screenMesh;
    // 软驱缝
    box(body, 0.28, 0.035, 0.02, MAT.charcoal, [0, 0.11, 0.27], [0, 0, 0], 'none');
    // 苹果标
    const logo = makeTextTexture(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#c4693f';
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 32, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6cd67a';
      ctx.beginPath();
      ctx.ellipse(w / 2 + 18, h / 2 - 32, 10, 5, -0.5, 0, Math.PI * 2);
      ctx.fill();
    });
    textPlane(body, logo, 0.09, 0.09, [0, 0.55, 0.275], [0, 0, 0], true);
    // 电源
    const powerBtn = box(body, 0.08, 0.06, 0.02, MAT.plasticGreen, [0.38, 0.14, 0.27], [0, 0, 0], 'none');
    powerBtn.userData.power = true;
    this.pick(powerBtn);
    // 键盘
    box(desk, 1.0, 0.04, 0.32, MAT.beige, [0, 0.86, 0.36]);
    const kbTex = makeTextTexture(1024, 320, (ctx, w, h) => {
      ctx.fillStyle = '#d6ccb8';
      ctx.fillRect(0, 0, w, h);
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 15; c++) {
          ctx.fillStyle = '#c3b89f';
          const wide = r === 4 && c > 3 && c < 7;
          if (wide && c === 4) continue;
          ctx.fillRect(20 + c * 66, 18 + r * 58, wide ? 120 : 54, 44);
        }
      }
    });
    textPlane(desk, kbTex, 0.94, 0.29, [0, 0.885, 0.36], [-Math.PI / 2, 0, 0], false);
    // 鼠标
    const mouse = addGroup(desk, [0.72, 0.87, 0.44]);
    box(mouse, 0.14, 0.05, 0.2, MAT.beige, [0, 0, 0]);
    box(mouse, 0.14, 0.02, 0.18, MAT.beigeDark, [0, 0.03, -0.01]);
    // 鼠标线
    const wireMat = MAT.beigeDark;
    for (let i = 0; i < 8; i++) {
      const t = i / 7;
      sphere(mouse, 0.012, wireMat, [0, 0.02, 0.1 - t * 0.6 - Math.sin(t * Math.PI) * 0.2], 5, 4);
    }
    void wireMat;

    // 旁边的小软盘
    box(desk, 0.28, 0.03, 0.28, MAT.blackPlastic, [-1.0, 0.86, 0.3]);
    const diskLabel = makeTextTexture(512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#1a1e22';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#c4693f';
      ctx.fillRect(40, 54, 300, 64);
      ctx.fillStyle = '#e8dfcb';
      ctx.font = `600 36px ${FONT_MONO}`;
      ctx.fillText('MACINTOSH', 56, 98);
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.font = `400 24px ${FONT_CN}`;
      ctx.fillText('系统盘 · 1984', 56, 168);
    });
    textPlane(desk, diskLabel, 0.24, 0.24, [-1.0, 0.876, 0.3], [-Math.PI / 2, 0, 0], true);

    // 说明牌
    const name = makeTextTexture(1024, 320, (ctx, w, h) => {
      ctx.fillStyle = '#f4f0e6';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = ACCENT;
      ctx.fillRect(0, 0, w, 12);
      ctx.fillStyle = '#1a2127';
      ctx.font = `700 64px ${FONT_CN}`;
      ctx.fillText('Macintosh 128K', 44, 120);
      ctx.fillStyle = '#586169';
      ctx.font = `400 30px ${FONT_CN}`;
      ctx.fillText('1984 · 第一台大规模量产的图形界面电脑', 44, 184);
      ctx.fillStyle = '#8a6d2e';
      ctx.font = `500 24px ${FONT_MONO}`;
      ctx.fillText('MOTOROLA 68000 · 128 KB · 9" 512×342', 44, 242);
    });
    // 展品信息由聚焦面板与展台铭牌呈现

    this.drawScreen();
  }

  onFocus(): void {
    const ui = this.ctx.app.ui;
    ui.beginExperiment({
      title: '用鼠标和窗口操作电脑',
      objective:
        'Macintosh 让普通人不必记住命令。开机后双击「导览」阅读介绍，再打开「画图」用鼠标画几笔——你正在体验图形用户界面（GUI）。',
      steps: ['在 Mac 上打开导览并画图'],
      hint: '图形界面的核心是"直接操作"：移动鼠标、点击图标、拖动窗口。和命令行对比一下，哪种方式更直观？',
    });
    this.readout = readoutGrid([]);
    this.statusEl = hintBox('开机后，双击桌面上的「导览」与「画图」图标。');
    ui.setMissionReadout(null);
    ui.getMissionControlsHost().appendChild(this.readout.el);
    ui.getMissionControlsHost().appendChild(this.statusEl);
    ui.getMissionControlsHost().appendChild(
      buttonRow([
        miniButton(this.power ? '打开 Mac 桌面' : '按下电源开关', () => this.togglePower()),
        miniButton('重新开始桌面演示', () => {
          if (!this.power) return;
          this.desktop?.close();
          this.openDesktop();
        }),
      ]),
    );
    ui.setMissionReset(() => {
      this.desktop?.close();
      this.power = false;
      this.drawScreen();
      this.updateUI();
    });
    this.readmeSeen = this.ctx.app.progress.hasTaskStep('personal', 'gui');
    this.paintSeen = this.readmeSeen;
    this.guiDone = this.readmeSeen;
    this.updateUI();
    this.ctx.app.audio.open();
  }

  onBlur(): void {
    this.readout = null;
    this.statusEl = null;
    this.desktop = null;
  }

  private togglePower(): void {
    if (this.power) {
      this.openDesktop();
      return;
    }
    this.power = true;
    this.booting = true;
    this.bootTime = 0;
    this.ctx.app.audio.click();
    this.updateUI();
  }

  private openDesktop(): void {
    if (!this.power) {
      this.ctx.app.ui.setMissionStatus('先按下 Macintosh 的电源开关。', 'warn');
      return;
    }
    if (this.desktop) {
      this.desktop.close();
      this.desktop = null;
    }
    this.desktop = this.ctx.app.ui.openDesktopScreen({
      tag: 'Macintosh 128K · 图形界面',
      note: '桌面与窗口为 1984 年图形界面的交互模拟',
      onEvent: (evt) => {
        if (evt === 'readme') {
          if (!this.readmeSeen) {
            this.readmeSeen = true;
            this.ctx.app.audio.step();
            this.ctx.app.ui.setMissionStatus('导览窗口打开。现在打开「画图」，用鼠标画几笔。', 'good');
          }
        } else if (evt === 'paint') {
          if (!this.paintSeen) {
            this.paintSeen = true;
            this.ctx.app.audio.step();
            this.ctx.app.ui.setMissionStatus('画图完成。图形界面和命令行都可以完成工作，但操作方式完全不同。', 'good');
          }
          this.checkGUIComplete();
        }
        this.updateUI();
      },
      onClose: () => {
        this.desktop = null;
        this.drawScreen();
        this.updateUI();
      },
    });
  }

  private checkGUIComplete(): void {
    if (this.guiDone) return;
    if (this.readmeSeen && this.paintSeen) {
      this.guiDone = true;
      this.ctx.app.audio.success();
      this.ctx.app.ui.setMissionFeedback(
        '<b>图形界面任务完成</b>你刚刚用鼠标和窗口完成了"看文档、画图"的操作，没有输入一行命令。1984 年的 Macintosh 用桌面、图标、窗口和指针（WIMP）降低了使用门槛，让计算机真正走向普通人。',
        'good',
      );
      this.ctx.app.ui.setMissionStatus('图形界面任务完成：双击、拖拽、点击——无需背命令。', 'good');
      this.ctx.app.progress.completeTaskStep('personal', 'gui', 2);
      this.updateUI();
    }
  }

  private updateUI(): void {
    if (!this.readout) return;
    const cli = this.ctx.app.progress.hasTaskStep('personal', 'cli');
    const gui = this.ctx.app.progress.hasTaskStep('personal', 'gui');
    this.readout.update([
      { label: '电源', value: this.power ? '开' : '关', accent: this.power },
      { label: '导览窗口', value: this.readmeSeen ? '已打开' : '未打开' },
      { label: '画图', value: this.paintSeen ? '已完成' : '未完成' },
      { label: '命令行任务', value: cli ? '✓ 完成' : '未完成' },
    ]);
    this.ctx.app.ui.setMissionSteps([gui]);
    if (this.ctx.app.ui) {
      const buttons = this.ctx.app.ui.getMissionControlsHost().querySelectorAll<HTMLButtonElement>('button');
      if (buttons[0]) buttons[0].textContent = this.power ? '打开 Mac 桌面' : '按下电源开关';
    }
    if (this.statusEl) {
      this.statusEl.innerHTML = this.guiDone
        ? '图形界面任务已完成。你已经体验了 1980 年代两种截然不同的操作方式。'
        : '提示：双击「导览」阅读介绍，再双击「画图」，用鼠标在画布上拖动。';
    }
    this.drawScreen();
  }

  private drawScreen(): void {
    const { ctx, canvas } = this.screen;
    ctx.fillStyle = '#bfc8c5';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (!this.power) {
      ctx.fillStyle = '#1a1a1a';
      ctx.font = `500 24px ${FONT_MONO}`;
      ctx.fillText('OFF', 30, 40);
      this.screen.markDirty();
      return;
    }
    // 菜单栏
    ctx.fillStyle = '#f0f0e8';
    ctx.fillRect(0, 0, canvas.width, 44);
    ctx.fillStyle = '#1a1a1a';
    ctx.font = `600 24px ${FONT_MONO}`;
    ctx.fillText('◈  Finder   文件   编辑   显示   特殊', 20, 30);
    ctx.textAlign = 'right';
    ctx.font = `500 22px ${FONT_MONO}`;
    ctx.fillText('1984', canvas.width - 24, 30);
    ctx.textAlign = 'left';
    // 桌面图标
    const icons = [
      { label: '导览', y: 100, color: '#ffffff' },
      { label: '画图', y: 240, color: '#ffffff' },
      { label: '系统', y: 380, color: '#ffffff' },
    ];
    icons.forEach((icon) => {
      ctx.fillStyle = '#f6f6f0';
      ctx.fillRect(40, icon.y, 88, 74);
      ctx.strokeStyle = '#555';
      ctx.strokeRect(40, icon.y, 88, 74);
      ctx.fillStyle = '#222';
      ctx.font = `500 22px ${FONT_CN}`;
      ctx.textAlign = 'center';
      ctx.fillText(icon.label, 84, icon.y + 108);
    });
    // 打开的窗口（导览 + 画图）
    if (this.readmeSeen) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(190, 90, 420, 230);
      ctx.strokeStyle = '#444';
      ctx.strokeRect(190, 90, 420, 230);
      ctx.fillStyle = '#e6e6df';
      ctx.fillRect(190, 90, 420, 34);
      ctx.fillStyle = '#222';
      ctx.font = `600 20px ${FONT_CN}`;
      ctx.fillText('Macintosh 导览', 202, 114);
      ctx.font = `400 20px ${FONT_CN}`;
      ctx.fillText('1984 年，图形界面与鼠标来到普通人面前。', 208, 160);
      ctx.fillText('你不需要记住命令，只要看着屏幕操作。', 208, 192);
      // 简单图形
      ctx.strokeStyle = '#888';
      ctx.strokeRect(208, 216, 100, 76);
      ctx.beginPath();
      ctx.arc(258, 254, 26, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (this.paintSeen) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(360, 340, 330, 180);
      ctx.strokeStyle = '#444';
      ctx.strokeRect(360, 340, 330, 180);
      ctx.fillStyle = '#e6e6df';
      ctx.fillRect(360, 340, 330, 28);
      ctx.fillStyle = '#222';
      ctx.font = `600 18px ${FONT_CN}`;
      ctx.fillText('画图', 372, 361);
      // 涂鸦
      ctx.strokeStyle = '#b5493b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(390, 430);
      ctx.bezierCurveTo(430, 380, 480, 480, 520, 420);
      ctx.bezierCurveTo(550, 380, 600, 460, 650, 410);
      ctx.stroke();
      ctx.strokeStyle = '#2f6fb5';
      ctx.beginPath();
      ctx.moveTo(390, 470);
      ctx.lineTo(650, 470);
      ctx.stroke();
    }
    // 指针
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.moveTo(680, 350);
    ctx.lineTo(700, 388);
    ctx.lineTo(688, 388);
    ctx.lineTo(700, 412);
    ctx.lineTo(690, 418);
    ctx.lineTo(678, 394);
    ctx.lineTo(668, 404);
    ctx.closePath();
    ctx.fill();
    this.screen.markDirty();
    void this.bootTime;
  }

  update(dt: number): void {
    if (!this.booting) return;
    this.bootTime += dt;
    this.drawScreen();
    if (this.bootTime > 1.4) {
      this.booting = false;
      if (!this.desktop && this.active) this.openDesktop();
    }
  }

  onPointerDown(_e: PointerEvent, info: PointerInfo): boolean {
    if (!info.hit) return false;
    if (info.hit.object.userData.power) {
      this.togglePower();
      return true;
    }
    return false;
  }

  debugSolve(): void {
    this.power = true;
    this.readmeSeen = true;
    this.paintSeen = true;
    this.guiDone = true;
    this.drawScreen();
    this.ctx.app.progress.completeTaskStep('personal', 'gui', 2);
    this.updateUI();
  }
}

/* ====================================================================== */
/* 3. 图形界面历史墙                                                       */
/* ====================================================================== */

function drawGuiScreenshot(kind: 'alto' | 'lisa' | 'win1' | 'osx', ctx: CanvasRenderingContext2D, w: number, h: number): void {
  if (kind === 'osx') {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#2c6c9f');
    g.addColorStop(1, '#78b7d8');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.roundRect(70, 80, w - 140, h - 160, 12);
    ctx.fill();
    ctx.fillStyle = '#e8e8e8';
    ctx.fillRect(70, 80, w - 140, 34);
    ctx.fillStyle = '#333';
    ctx.font = `600 18px ${FONT_CN}`;
    ctx.fillText('Finder', 90, 103);
    ctx.fillStyle = '#1b1b1b';
    ctx.font = `500 16px ${FONT_MONO}`;
    ctx.fillText('Mac OS X 2001', 100, 160);
    return;
  }
  ctx.fillStyle = kind === 'alto' ? '#d8d8d0' : kind === 'lisa' ? '#c8c8c0' : '#007878';
  ctx.fillRect(0, 0, w, h);
  // 菜单栏
  ctx.fillStyle = '#f2f2ea';
  ctx.fillRect(0, 0, w, 32);
  ctx.fillStyle = '#222';
  ctx.font = `500 15px ${FONT_MONO}`;
  ctx.fillText(kind === 'alto' ? 'Alto Executive' : kind === 'lisa' ? 'Lisa 系统' : 'MS-DOS Executive', 12, 22);
  // 窗口
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#444';
  ctx.lineWidth = 2;
  const wx = kind === 'win1' ? 40 : 90;
  const wy = 58;
  ctx.fillRect(wx, wy, w - wx * 2, h - wy * 2 - 20);
  ctx.strokeRect(wx, wy, w - wx * 2, h - wy * 2 - 20);
  ctx.fillStyle = kind === 'win1' ? '#007878' : '#deded6';
  ctx.fillRect(wx, wy, w - wx * 2, 28);
  ctx.fillStyle = kind === 'win1' ? '#fff' : '#222';
  ctx.font = `600 15px ${FONT_CN}`;
  ctx.fillText('文件窗口', wx + 10, wy + 20);
  // 内容
  ctx.fillStyle = '#333';
  ctx.font = `400 14px ${FONT_MONO}`;
  const lines = ['README.TXT', 'PICTURE', 'REPORT.DOC', 'SYSTEM'];
  lines.forEach((l, i) => {
    ctx.fillText(l, wx + 30, wy + 68 + i * 34);
    ctx.strokeStyle = '#888';
    ctx.strokeRect(wx + 16, wy + 52 + i * 34, 14, 12);
  });
  // 侧边图标
  ctx.fillStyle = '#deded6';
  ctx.fillRect(12, 58, 58, 78);
  ctx.fillStyle = '#555';
  ctx.fillRect(20, 66, 42, 42);
  ctx.fillStyle = kind === 'alto' ? '#dbc27a' : '#8a9ba8';
  ctx.fillRect(20, 66, 42, 42);
  ctx.fillStyle = '#222';
  ctx.font = `500 13px ${FONT_MONO}`;
  ctx.fillText('磁盘', 20, 126);
  // 指针
  ctx.fillStyle = '#111';
  ctx.beginPath();
  ctx.moveTo(w - 80, h - 90);
  ctx.lineTo(w - 62, h - 46);
  ctx.lineTo(w - 76, h - 48);
  ctx.lineTo(w - 48, h - 20);
  ctx.closePath();
  ctx.fill();
}

class GuiGalleryExhibit extends Exhibit {
  readonly id = 'gui-gallery';
  readonly knowledgeId = 'gui-gallery';
  readonly zone: ExhibitZone;
  readonly name = '图形界面的历史';
  readonly years = '1973 — 2001 年';

  private panels: { mesh: THREE.Mesh; year: string; title: string; desc: string }[] = [];
  private readout: ReadoutHandle | null = null;
  private statusEl: HTMLElement | null = null;
  private selected = -1;

  constructor(zone: ExhibitZone) {
    super();
    this.zone = zone;
    this.promptVerb = '按 E 看看图形界面是怎样诞生的';
    this.focusHint = '点击四块屏幕 · 观察图形界面的演变 · Esc 结束互动';
    this.interactRadius = 6.2;
  }

  protected build(_ctx: ExhibitContext): void {
    const defs: { kind: 'alto' | 'lisa' | 'win1' | 'osx'; year: string; title: string; desc: string }[] = [
      { kind: 'alto', year: '1973', title: 'Xerox Alto', desc: '施乐 PARC 的 Alto 首次使用窗口、图标和鼠标。它没有量产，却启发了后来所有的图形界面。' },
      { kind: 'lisa', year: '1983', title: 'Apple Lisa', desc: '第一款面向办公用户的图形界面电脑，虽然价格昂贵、销量有限，但把 GUI 带进了商业世界。' },
      { kind: 'win1', year: '1985', title: 'Windows 1.0', desc: '微软为 PC 兼容机带来窗口系统，用层叠窗口与图标，让 DOS 电脑也有了图形界面。' },
      { kind: 'osx', year: '2001', title: 'Mac OS X', desc: '图形界面进入新阶段：更精致的视觉效果、更稳定的系统与更丰富的交互方式。' },
    ];
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x252c32, roughness: 0.6, metalness: 0.3 });
    defs.forEach((def, i) => {
      const x = -4.25 + i * 2.83;
      const g = addGroup(this.group, [x, 3.15, 0]);
      box(g, 2.45, 1.85, 0.12, frameMat, [0, 0, 0]);
      const { canvas, ctx, texture } = createCanvas(768, 512);
      drawGuiScreenshot(def.kind, ctx, canvas.width, canvas.height);
      // 标签
      ctx.fillStyle = 'rgba(0,0,0,0.64)';
      ctx.fillRect(0, canvas.height - 96, canvas.width, 96);
      ctx.fillStyle = '#f2ead8';
      ctx.font = `600 40px ${FONT_DISPLAY}`;
      ctx.fillText(def.year, 24, canvas.height - 48);
      ctx.fillStyle = ACCENT;
      ctx.font = `500 30px ${FONT_CN}`;
      ctx.fillText(def.title, 150, canvas.height - 46);
      texture.needsUpdate = true;
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(2.3, 1.55),
        new THREE.MeshStandardMaterial({
          color: 0xc2c8d2,
          map: texture,
          emissiveMap: texture,
          emissive: 0xffffff,
          emissiveIntensity: 0.06,
          roughness: 0.88,
          metalness: 0.04,
        }),
      );
      mesh.position.set(0, 0, 0.075);
      g.add(mesh);
      mesh.userData.panel = i;
      this.pick(mesh);
      this.panels.push({ mesh, year: def.year, title: def.title, desc: def.desc });
      // 展柜底座
      box(this.group, 2.2, 0.55, 0.65, MAT.charcoal, [x, 0.32, 0.1]);
      const label = makeTextTexture(768, 256, (ctx2, w, h) => {
        ctx2.fillStyle = '#121923';
        ctx2.fillRect(0, 0, w, h);
        ctx2.fillStyle = ACCENT;
        ctx2.fillRect(0, 0, 10, h);
        ctx2.fillStyle = '#f4f0e6';
        ctx2.font = `700 54px ${FONT_DISPLAY}`;
        ctx2.fillText(def.year, 34, 76);
        ctx2.font = `500 32px ${FONT_CN}`;
        ctx2.fillText(def.title, 34, 126);
        ctx2.fillStyle = '#92a8be';
        ctx2.font = `400 20px ${FONT_CN}`;
        ctx2.fillText('图形界面里程碑', 34, 178);
      });
      textPlane(this.group, label, 1.2, 0.4, [x, 0.68, 0.44], [0, 0, 0], true);
    });

    // 标题牌
    const title = makeTextTexture(1536, 256, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.textAlign = 'center';
      ctx.font = `600 76px ${FONT_CN}`;
      ctx.fillText('图形用户界面：让计算机学会"好相处"', w / 2, 114);
      ctx.fillStyle = 'rgba(196,105,63,0.85)';
      ctx.font = `500 32px ${FONT_MONO}`;
      ctx.fillText('WIMP · WINDOW / ICON / MENU / POINTER', w / 2, 174);
    });
    textPlane(this.group, title, 6.2, 1.03, [0, 5.2, -0.2], [0, 0, 0], true);
  }

  onFocus(): void {
    const ui = this.ctx.app.ui;
    ui.beginExperiment({
      title: '图形界面的四个里程碑',
      objective:
        '从 Xerox Alto 到 Mac OS X，图形界面用窗口、图标、菜单和指针（WIMP）改变了人机关系。依次点击四块屏幕，看看每一代界面的特点。',
      steps: ['观察 Alto 与 Lisa', '观察 Windows 1.0 与 Mac OS X'],
      hint: '图形界面的核心不是"更漂亮"，而是"更直接"：你看到什么，就可以点什么，不必记住命令。',
    });
    this.readout = readoutGrid([]);
    this.statusEl = hintBox('点击墙上任意一块屏幕，右侧会显示它的年代与关键特点。');
    ui.setMissionReadout(null);
    ui.getMissionControlsHost().appendChild(this.readout.el);
    ui.getMissionControlsHost().appendChild(this.statusEl);
    ui.getMissionControlsHost().appendChild(
      buttonRow(this.panels.map((p, i) => miniButton(p.year, () => this.highlight(i), { active: i === this.selected }))),
    );
    this.updateUI();
    this.ctx.app.audio.open();
  }

  onBlur(): void {
    this.readout = null;
    this.statusEl = null;
  }

  private highlight(index: number): void {
    this.selected = index;
    this.panels.forEach((p, i) => {
      const mat = p.mesh.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = i === index ? 1.0 : 0.35;
      p.mesh.scale.setScalar(i === index ? 1.03 : 1);
    });
    const panel = this.panels[index];
    if (panel) {
      this.ctx.app.audio.step();
      this.ctx.app.ui.setMissionStatus(`${panel.year} · ${panel.title}：${panel.desc}`, 'info');
      if (this.statusEl) this.statusEl.innerHTML = `<b>${escapeHtml(panel.year)} ${escapeHtml(panel.title)}</b><br/>${escapeHtml(panel.desc)}`;
    }
    this.updateUI();
  }

  private updateUI(): void {
    if (!this.readout) return;
    const count = this.selected >= 0 ? 1 : 0;
    this.readout.update([
      { label: '已查看', value: `${count}/4` },
      { label: '当前', value: this.panels[this.selected]?.year ?? '—' },
      { label: '核心概念', value: 'WIMP' },
    ]);
    this.ctx.app.ui.setMissionSteps([this.selected >= 1, this.selected >= 3]);
  }

  onPointerDown(_e: PointerEvent, info: PointerInfo): boolean {
    if (!info.hit) return false;
    const idx = info.hit.object.userData.panel;
    if (typeof idx === 'number') {
      this.highlight(idx);
      return true;
    }
    return false;
  }

  debugSolve(): void {
    this.highlight(3);
  }
}

/* ====================================================================== */
/* 4. 键盘、鼠标与显示器                                                   */
/* ====================================================================== */

class PeripheralsExhibit extends Exhibit {
  readonly id = 'peripherals';
  readonly knowledgeId = 'peripherals';
  readonly zone: ExhibitZone;
  readonly name = '键盘、鼠标与显示器';
  readonly years = '1964 年 — 今天';

  private readout: ReadoutHandle | null = null;
  private statusEl: HTMLElement | null = null;
  private items: { key: string; group: THREE.Group; title: string; desc: string; visited: boolean }[] = [];
  private visited = 0;

  constructor(zone: ExhibitZone) {
    super();
    this.zone = zone;
    this.promptVerb = '按 E 观察输入输出设备的变化';
    this.focusHint = '点击展柜里的鼠标、键盘和显示器 · Esc 结束互动';
    this.interactRadius = 5.2;
  }

  protected build(_ctx: ExhibitContext): void {
    const vitrine = createVitrine(this.group, {
      w: 3.4,
      d: 1.2,
      baseH: 0.88,
      glassH: 0.72,
      x: 0,
      z: 0,
      accent: ACCENT,
      title: '输入与输出',
      subtitle: '键盘 · 鼠标 · 显示器',
    });
    box(vitrine.content, 3.2, 0.03, 1.02, new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.95 }), [0, 0.015, 0]);

    // Engelbart 木制鼠标
    const mouse = addGroup(vitrine.content, [-1.05, 0.12, 0.05], [0.1, 0.3, 0]);
    box(mouse, 0.26, 0.1, 0.36, MAT.woodPale, [0, 0.05, 0]);
    box(mouse, 0.06, 0.03, 0.2, MAT.woodDark, [0, 0.11, 0]);
    for (const sz of [-0.1, 0.1]) {
      cyl(mouse, 0.04, 0.04, 0.04, MAT.steel, [0, -0.02, sz], 12);
    }
    // 简化的线缆
    for (let i = 0; i < 7; i++) {
      sphere(mouse, 0.008, MAT.cable, [0.16 + i * 0.04, 0.03, -0.1 - i * 0.02], 5, 4);
    }
    this.registerItem('mouse', mouse, '木制鼠标原型', '1964 年，道格拉斯·恩格尔巴特团队展示了第一只鼠标：外壳是木头，内部两个金属轮分别感知水平与垂直移动。');

    // 键盘演进
    const kbData = [
      { x: 0.35, z: 0.22, color: 0xd6ccb8, label: '机械键盘' },
      { x: 1.15, z: 0.22, color: 0xcfc6b2, label: '薄膜键盘' },
      { x: 0.35, z: -0.25, color: 0x23262a, label: '现代键盘' },
    ];
    kbData.forEach((data, i) => {
      const kb = addGroup(vitrine.content, [data.x, 0.1, data.z], [0, i * 0.1, 0]);
      box(kb, 0.62, 0.05, 0.24, new THREE.MeshStandardMaterial({ color: data.color, roughness: 0.6 }), [0, 0.02, 0]);
      const keyTex = makeTextTexture(512, 256, (ctx, w, h) => {
        ctx.fillStyle = '#c5bca7';
        ctx.fillRect(0, 0, w, h);
        for (let r = 0; r < 5; r++) {
          for (let c = 0; c < 14; c++) {
            ctx.fillStyle = r === 4 && c > 3 && c < 7 ? '#b5ac97' : '#d9d0bc';
            ctx.fillRect(8 + c * 35 + (r === 4 && c > 6 ? 30 : 0), 8 + r * 48, 31, 38);
          }
        }
      });
      textPlane(kb, keyTex, 0.58, 0.2, [0, 0.055, 0], [-Math.PI / 2, 0, 0], false);
      this.pick(kb);
      kb.userData.item = `keyboard-${i}`;
    });
    this.items.push({
      key: 'keyboard',
      group: new THREE.Group(),
      title: '键盘的演变',
      desc: 'QWERTY 布局源自 1870 年代打字机。机械键盘手感扎实，薄膜键盘轻薄，人体工学键盘尝试改变手腕角度。',
      visited: false,
    });

    // 显示器
    const crt = addGroup(vitrine.content, [-0.55, 0.25, -0.3]);
    box(crt, 0.62, 0.46, 0.5, MAT.beigeDark, [0, 0.22, 0]);
    box(crt, 0.5, 0.38, 0.03, MAT.screenOff, [0, 0.22, 0.26]);
    this.registerItem('crt', crt, 'CRT 显示器', '阴极射线管用电子束逐行扫描屏幕，体积大、发热高，但曾经统治了显示技术几十年。');
    const lcd = addGroup(vitrine.content, [1.5, 0.25, -0.3]);
    box(lcd, 0.06, 0.5, 0.06, MAT.steelDark, [0, 0.12, 0]);
    box(lcd, 0.62, 0.38, 0.03, MAT.blackPlastic, [0.28, 0.38, 0]);
    box(lcd, 0.56, 0.32, 0.01, new THREE.MeshStandardMaterial({
      color: 0x9fd8ff,
      emissive: 0x5fadd8,
      emissiveIntensity: 0.8,
    }), [0.28, 0.4, 0.02], [0, 0, 0], 'none');
    this.registerItem('lcd', lcd, 'LCD 显示器', '液晶显示器用电场控制液晶分子透光，更薄、更省电。今天的手机和电视几乎都使用液晶或 OLED 屏幕。');

    // 小说明
    const info = makeTextTexture(1024, 512, (ctx, w, h) => {
      ctx.fillStyle = '#0b1114';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = ACCENT;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#f2e8d1';
      ctx.textAlign = 'center';
      ctx.font = `600 48px ${FONT_CN}`;
      ctx.fillText('人机对话的三件工具', w / 2, 110);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.font = `400 26px ${FONT_CN}`;
      ctx.fillText('键盘输入字符 · 鼠标指示位置 · 显示器呈现结果', w / 2, 174);
      ctx.fillStyle = ACCENT;
      ctx.font = `500 22px ${FONT_MONO}`;
      ctx.fillText('INPUT → COMPUTER → OUTPUT', w / 2, 238);
    });
    // 说明信息由聚焦面板呈现
    void vitrine;
  }

  private registerItem(key: string, group: THREE.Group, title: string, desc: string): void {
    group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.userData.item = key;
      }
    });
    this.pick(group);
    this.items.push({ key, group, title, desc, visited: false });
  }

  onFocus(): void {
    const ui = this.ctx.app.ui;
    ui.beginExperiment({
      title: '观察人机对话的桥梁',
      objective:
        '键盘、鼠标和显示器是人机对话的桥梁。点击展柜里的三件工具，看看输入与输出设备如何塑造了我们使用计算机的方式。',
      steps: ['观察木制鼠标原型', '观察键盘与两种显示器'],
      hint: '1964 年的鼠标是木头的；今天的触摸屏把输入和输出合为一体。交互设备的变化，也在改变人和计算机的关系。',
    });
    this.readout = readoutGrid([]);
    this.statusEl = hintBox('点击展柜中的任意设备。');
    ui.setMissionReadout(null);
    ui.getMissionControlsHost().appendChild(this.readout.el);
    ui.getMissionControlsHost().appendChild(this.statusEl);
    ui.getMissionControlsHost().appendChild(
      buttonRow([
        miniButton('重置观察', () => {
          this.items.forEach((i) => (i.visited = false));
          this.visited = 0;
          this.updateUI();
        }),
      ]),
    );
    this.updateUI();
    this.ctx.app.audio.open();
  }

  onBlur(): void {
    this.readout = null;
    this.statusEl = null;
  }

  private updateUI(): void {
    this.visited = this.items.filter((i) => i.visited).length;
    if (this.readout) {
      this.readout.update([
        { label: '已观察', value: `${this.visited}/${this.items.length}` },
        { label: '输入设备', value: '键盘/鼠标' },
        { label: '输出设备', value: '显示器' },
      ]);
    }
    this.ctx.app.ui.setMissionSteps([this.items[0]?.visited ?? false, this.visited >= 2]);
    if (this.statusEl) {
      this.statusEl.innerHTML = this.visited >= 3
        ? '三件工具都观察完了。输入输出设备让人类与计算机真正开始"对话"。'
        : '提示：点击木制鼠标、键盘或显示器。';
    }
  }

  onPointerDown(_e: PointerEvent, info: PointerInfo): boolean {
    if (!info.hit) return false;
    let obj: THREE.Object3D | null = info.hit.object;
    while (obj && typeof obj.userData.item !== 'string') obj = obj.parent;
    const key = obj?.userData.item as string | undefined;
    if (!key) return false;
    const item = this.items.find((i) => i.key === key || (key.startsWith('keyboard') && i.key === 'keyboard'));
    if (!item) return false;
    if (!item.visited) {
      item.visited = true;
      this.ctx.app.audio.step();
    }
    this.ctx.app.ui.setMissionStatus(`${item.title}：${item.desc}`, 'info');
    if (this.statusEl) this.statusEl.innerHTML = `<b>${escapeHtml(item.title)}</b><br/>${escapeHtml(item.desc)}`;
    this.updateUI();
    return true;
  }

  update(dt: number): void {
    // 鼠标到键盘的微光，静止即可
    void dt;
  }

  debugSolve(): void {
    this.items.forEach((i) => (i.visited = true));
    this.updateUI();
  }
}

/* ====================================================================== */
/* 展区搭建                                                               */
/* ====================================================================== */

export function buildZonePersonal(app: MuseumApp): void {
  const zone = ZONE_BY_ID.personal;
  const b = new ZoneBuilder(app, zone);

  const ibm = new IBMPCExhibit(zone);
  b.addExhibit(ibm, {
    pos: [-8.6, 26.6],
    ry: Math.PI,
    focusPos: [-8.6, 1.95, 23.9],
    focusTarget: [-8.6, 1.35, 26.5],
    fov: 50,
    interactRadius: 5.4,
  });
  b.addCollider(-8.6, 26.6, 1.5, 0.8);

  const mac = new MacintoshExhibit(zone);
  b.addExhibit(mac, {
    pos: [8.6, 26.6],
    ry: Math.PI,
    focusPos: [8.6, 1.95, 23.9],
    focusTarget: [8.6, 1.35, 26.5],
    fov: 50,
    interactRadius: 5.4,
  });
  b.addCollider(8.6, 26.6, 1.4, 0.8);

  const gallery = new GuiGalleryExhibit(zone);
  b.addExhibit(gallery, {
    pos: [0, 30.0],
    ry: Math.PI,
    focusPos: [0, 2.9, 21.9],
    focusTarget: [0, 3.0, 30.0],
    fov: 60,
    interactRadius: 6.4,
  });

  const peripherals = new PeripheralsExhibit(zone);
  b.addExhibit(peripherals, {
    pos: [10.6, 30.9],
    ry: Math.PI,
    focusPos: [10.6, 2.25, 27.7],
    focusTarget: [10.6, 1.0, 30.85],
    fov: 52,
    interactRadius: 5.0,
  });
  b.addCollider(10.6, 30.9, 1.8, 0.75);

  createBench(b.group, { x: -2.2, z: 22.2, ry: 0, length: 2.6 });
  b.addCollider(-2.2, 22.2, 1.4, 0.42);

  createInfoStand(b.group, {
    x: 1.4,
    z: 21.6,
    ry: Math.PI + 0.35,
    width: 1.05,
    title: '个人计算机时代',
    body: '1981 年，IBM PC 让个人电脑成为标准；1984 年，Macintosh 用图形界面降低了门槛。计算机从此走上了普通人的书桌。',
    accent: '#c4693f',
  });
  b.addCircleCollider(1.4, 21.6, 0.5);

  // 深炭质感展区地毯（替换原亮褐地毯，融入暗色赛博展厅）
  const carpet = box(b.group, 10.5, 0.012, 8.2, new THREE.MeshStandardMaterial({
    color: 0x181c24,
    roughness: 0.96,
    metalness: 0.06,
  }), [0, 0.008, 27.0], [0, 0, 0], 'receive');
  carpet.receiveShadow = true;

  // 地面圈
  for (const [x, z, r] of [
    [-8.6, 26.6, 2.0],
    [8.6, 26.6, 2.0],
    [0, 30.0, 3.6],
    [10.6, 30.9, 2.0],
  ] as const) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(r, r + 0.045, 64),
      new THREE.MeshBasicMaterial({
        color: 0xc4693f,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.019, z);
    b.group.add(ring);
  }

  // 墙面主视觉文案
  const wallText = makeTextTexture(2048, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(196,105,63,0.8)';
    ctx.textAlign = 'center';
    ctx.font = `700 150px ${FONT_DISPLAY}`;
    ctx.fillText('1981 · 1984', w / 2, 190);
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.font = `500 38px ${FONT_CN}`;
    ctx.fillText('计算机走出机房，坐上每一个人的书桌', w / 2, 268);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.font = `400 70px ${FONT_MONO}`;
    ctx.fillText('PERSONAL COMPUTING', w / 2, 380);
  });
  const wallPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(6.0, 1.5),
    new THREE.MeshBasicMaterial({ map: wallText, transparent: true, depthWrite: false }),
  );
  wallPlane.position.set(0, 6.65, 32.95);
  wallPlane.rotation.y = Math.PI;
  b.group.add(wallPlane);

  // 墙上挂钟（趣味装饰）
  const clock = addGroup(b.group, [-11.0, 5.2, 32.6], [0, Math.PI, 0]);
  const clockFace = makeTextTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#f2ecdf';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 230, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2a333b';
    ctx.lineWidth = 8;
    ctx.stroke();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(w / 2 + Math.cos(a) * 190, h / 2 + Math.sin(a) * 190);
      ctx.lineTo(w / 2 + Math.cos(a) * 215, h / 2 + Math.sin(a) * 215);
      ctx.stroke();
    }
    ctx.strokeStyle = '#2a333b';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(w / 2, h / 2);
    ctx.lineTo(w / 2 + 100, h / 2 - 70);
    ctx.moveTo(w / 2, h / 2);
    ctx.lineTo(w / 2 - 40, h / 2 + 150);
    ctx.stroke();
    ctx.fillStyle = '#c4693f';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 18, 0, Math.PI * 2);
    ctx.fill();
  });
  textPlane(clock, clockFace, 0.85, 0.85, [0, 0, 0.02], [0, 0, 0], true);
  cyl(clock, 0.45, 0.45, 0.08, MAT.woodDark, [0, 0, 0], 32, [Math.PI / 2, 0, 0]);

  void cylinderPlane;
  void plane;
  void createPlinth;
}

function cylinderPlane(): void {
  /* noop */
}
