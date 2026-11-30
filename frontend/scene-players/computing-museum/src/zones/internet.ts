import * as THREE from 'three';
import type { ExhibitContext, ExhibitDemonstration, PointerInfo } from '../core/Exhibit';
import { Exhibit } from '../core/Exhibit';
import { CINEMA_VOICE } from '../content/cinemaVoice';
import { ZoneBuilder } from '../core/ZoneBuilder';
import type { MuseumApp } from '../app';
import { ZONE_BY_ID, type ExhibitZone } from '../world/layout';
import {
  FONT_CN, FONT_DISPLAY, FONT_MONO, createCanvas, drawWrappedText,
  makeCircuitTexture, makeRaisedFloorTexture, roundRect,
} from '../world/textures';
import {
  MAT, addGroup, box, cyl, createBench, createInfoStand, createPlinth,
  glowSprite, plane, roundedBoxGeometry, sphere, textPlane,
} from '../world/kit';
import {
  approach, buttonRow, clamp, createScreenCanvas, drawPanelFrame, easeInOutCubic,
  fillScreen, hintBox, miniButton, readoutGrid, type ReadoutHandle,
} from './common';

/** 展区主题色：深蓝 + 冷白/青色发光 */
const ACCENT = '#3f6fb8';
const CYAN_CSS = '#8fd6ff';

/* ====================================================================== */
/* 通用小工具                                                              */
/* ====================================================================== */

/** 深色半透明 + 主题色边框的展签贴图（节点名牌、小标牌） */
function tagTexture(title: string, sub: string, accent: string): THREE.CanvasTexture {
  const w = 512;
  const h = 176;
  const { ctx, texture } = createCanvas(w, h);
  ctx.clearRect(0, 0, w, h);
  roundRect(ctx, 10, 10, w - 20, h - 20, 30);
  ctx.fillStyle = 'rgba(5, 12, 24, 0.88)';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = accent;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#eef6ff';
  ctx.font = `600 52px ${FONT_CN}`;
  ctx.fillText(title, w / 2, h * 0.37, w - 54);
  ctx.fillStyle = accent;
  ctx.font = `500 32px ${FONT_MONO}`;
  ctx.fillText(sub, w / 2, h * 0.68, w - 54);
  texture.needsUpdate = true;
  return texture;
}

/** 屏幕右上角的小色块标签 */
function screenBadge(ctx: CanvasRenderingContext2D, text: string, right: number, y: number, color: string): void {
  ctx.font = `600 22px ${FONT_CN}`;
  const w = ctx.measureText(text).width + 34;
  roundRect(ctx, right - w, y - 24, w, 36, 8);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.fillStyle = '#06101c';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, right - w / 2, y - 6);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
}

/* ====================================================================== */
/* 1. 3D 网络拓扑与路由实验（展区主任务）                                   */
/* ====================================================================== */

interface NetNodeSpec {
  kind: 'pc' | 'router' | 'dns' | 'isp' | 'server' | 'phone';
  name: string;
  short: string;
  ip: string;
  color: number;
  css: string;
  pos: [number, number, number];
}

interface NetNode {
  name: string;
  short: string;
  color: number;
  pos: THREE.Vector3;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  ring2: THREE.Mesh;
  glow: THREE.Sprite;
  coreMat: THREE.MeshStandardMaterial;
  iconMat: THREE.MeshStandardMaterial;
  flash: number;
}

interface NetLink {
  a: number;
  b: number;
  curve: THREE.CatmullRomCurve3;
  tubeMat: THREE.MeshBasicMaterial;
  dots: THREE.Mesh[];
}

const NODE_SPECS: NetNodeSpec[] = [
  { kind: 'pc', name: '你的电脑', short: '电脑', ip: '192.168.1.8', color: 0x7fd4ff, css: '#7fd4ff', pos: [-2.1, 1.95, 0.5] },
  { kind: 'router', name: '家用路由器', short: '路由器', ip: '192.168.1.1', color: 0x8fb9ff, css: '#8fb9ff', pos: [-0.45, 2.7, 0.95] },
  { kind: 'dns', name: 'DNS 服务器', short: 'DNS', ip: '8.8.8.8', color: 0x6fe0c8, css: '#6fe0c8', pos: [-2.6, 3.3, -0.2] },
  { kind: 'isp', name: 'ISP 骨干网', short: 'ISP', ip: '203.0.113.9', color: 0x4d84e8, css: '#6f9cff', pos: [1.45, 3.5, -0.55] },
  { kind: 'server', name: '网站服务器', short: '服务器', ip: '198.51.100.24', color: 0xe8b45c, css: '#f0c274', pos: [2.3, 2.35, 0.3] },
  { kind: 'phone', name: '你的手机', short: '手机', ip: '192.168.1.12', color: 0x9fa9ff, css: '#b4bcff', pos: [0.7, 1.62, 1.35] },
];

/** 5 跳合法路径（主任务） */
const HOPS: { to: number; step: string }[] = [
  { to: 1, step: '离开电脑，把数据包交给家庭网络' },
  { to: 2, step: '查清网站域名对应的 IP 地址' },
  { to: 1, step: '把查到的 IP 地址带回路由器' },
  { to: 3, step: '把数据包送出家庭局域网' },
  { to: 4, step: '让数据包抵达网站服务器' },
];

const LINK_PAIRS: [number, number][] = [[0, 1], [1, 2], [1, 3], [3, 4], [5, 1]];
const PACKET_OFFSET = new THREE.Vector3(0, 0.12, 0.2);

/** 非法点击的具体解释（key: 当前节点-被点节点） */
const INVALID_REASONS: Record<string, string> = {
  '0-2': '你的电脑不能直接和 DNS 服务器对话。数据包必须先交给管理家庭网络的路由器。',
  '0-3': 'ISP 骨干网在家庭网络之外，你的电脑不能一步连上去。先把数据包交给路由器。',
  '0-4': '网站服务器在互联网的另一端，数据包必须经过家庭网络和路由器，不可能一步到达。',
  '0-5': '手机和电脑一样只是家庭网络里的设备。这条路的目的地是网站服务器，不是手机。',
  '1-0': '数据包已经离开电脑了。路由器应该把它送去查地址，而不是原路退回。',
  '1-4': '路由器还不知道网站服务器的 IP 地址，不能直接转发。先向 DNS 服务器查询。',
  '1-5': '手机虽然也连着路由器，但这次我们要去的是网站服务器。',
  '2-0': 'DNS 查到的答案要交回路由器，再由路由器转交给电脑，不能直接跳到电脑。',
  '2-3': 'DNS 服务器只负责查地址，它不会把数据包直接送进 ISP 骨干网。数据包要先回到路由器。',
  '2-4': '在数据包里，不能从 DNS 直接跳到网站服务器，数据必须先回到路由器。',
  '3-0': '数据包已经在骨干网上，不会再回到家里的电脑。它的目标在远方。',
  '3-1': '数据包已经进入 ISP 骨干网，不必再折返回家用路由器。想一想谁才是最后一站。',
  '3-2': 'IP 地址已经拿到了，不需要再去 DNS 查询。最后一跳应该是网站服务器。',
  '3-5': '手机不是目的地。数据包要去的是网站服务器。',
};

function buildNodeIcon(kind: NetNodeSpec['kind'], glow: THREE.MeshStandardMaterial): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'pc') {
    box(g, 0.34, 0.22, 0.05, MAT.blackPlastic, [0, 0.05, 0]);
    plane(g, 0.28, 0.16, new THREE.MeshBasicMaterial({ color: 0x8fd6ff }), [0, 0.05, 0.028], [0, 0, 0], 'none');
    box(g, 0.05, 0.1, 0.05, MAT.charcoal, [0, -0.09, 0]);
    box(g, 0.22, 0.02, 0.12, MAT.charcoal, [0, -0.15, 0.03]);
    box(g, 0.2, 0.012, 0.07, MAT.steelDark, [0, -0.14, 0.12]);
  } else if (kind === 'router') {
    box(g, 0.38, 0.06, 0.22, MAT.blackPlastic, [0, -0.02, 0]);
    box(g, 0.32, 0.02, 0.18, MAT.steelDark, [0, 0.015, 0]);
    for (const sx of [-1, 1]) cyl(g, 0.008, 0.008, 0.26, MAT.steelDark, [sx * 0.13, 0.14, -0.06], 6, [0.2, 0, sx * 0.35], 'none');
    for (let i = 0; i < 4; i++) box(g, 0.026, 0.014, 0.012, glow, [-0.12 + i * 0.055, 0.01, 0.115], [0, 0, 0], 'none');
  } else if (kind === 'dns') {
    for (let i = 0; i < 3; i++) {
      cyl(g, 0.14, 0.14, 0.05, MAT.steelDark, [0, -0.08 + i * 0.075, 0], 22, [0, 0, 0], 'none');
      cyl(g, 0.142, 0.142, 0.008, glow, [0, -0.055 + i * 0.075, 0], 22, [0, 0, 0], 'none');
    }
  } else if (kind === 'isp') {
    g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 0), MAT.steel));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.012, 6, 34), glow);
    ring.rotation.x = 0.7;
    g.add(ring);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      sphere(g, 0.035, glow, [Math.cos(a) * 0.25, Math.sin(a) * 0.08, Math.sin(a) * 0.2], 10, 8);
    }
  } else if (kind === 'server') {
    box(g, 0.24, 0.44, 0.2, MAT.blackPlastic, [0, 0, 0]);
    for (let i = 0; i < 3; i++) box(g, 0.2, 0.012, 0.01, glow, [0, 0.13 - i * 0.09, 0.104], [0, 0, 0], 'none');
    box(g, 0.22, 0.012, 0.02, MAT.steel, [0, 0.19, 0.1], [0, 0, 0], 'none');
  } else {
    box(g, 0.14, 0.28, 0.032, MAT.blackPlastic, [0, 0, 0]);
    plane(g, 0.11, 0.22, new THREE.MeshBasicMaterial({ color: 0x9fe4ff }), [0, 0.01, 0.018], [0, 0, 0], 'none');
  }
  g.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) mesh.castShadow = false;
  });
  return g;
}

class NetworkTopologyExhibit extends Exhibit {
  readonly id = 'network-topology';
  readonly knowledgeId = 'network-topology';
  readonly zone: ExhibitZone;
  readonly name = '3D 网络拓扑与路由实验';
  readonly years = '1969 年 — 1983 年';
  guideAction = '从电脑节点开始，依次点击发光的下一跳，把数据包送到服务器；点错节点会告诉你原因。';
  guideInput = 'click' as const;

  private nodes: NetNode[] = [];
  private links: NetLink[] = [];
  private packet!: THREE.Mesh;
  private packetMat!: THREE.MeshStandardMaterial;
  private path: number[] = [0];
  private hop = 0;
  private busy = false;
  private completed = false;
  private anim: { link: NetLink; reverse: boolean; t: number; to: number } | null = null;
  private hoverIndex = -1;
  private readout: ReadoutHandle | null = null;
  private statusEl: HTMLElement | null = null;
  private display = createScreenCanvas(1024, 420);

  constructor(zone: ExhibitZone) {
    super();
    this.zone = zone;
    this.promptVerb = '按 E 走进 3D 网络，亲手转发数据包';
    this.focusHint = '点击网络节点选择下一跳 · 拖动可环绕观察 · 滚轮缩放 · Esc 结束互动';
    this.interactRadius = 6.8;
    this.markerHeight = 2.0;
    this.markerLocalOffset.set(0, 0, 1.7);
  }

  protected build(_ctx: ExhibitContext): void {
    createPlinth(this.group, {
      w: 3.9, d: 1.6, h: 0.78, x: 0, z: 0,
      accent: ACCENT, title: '互联网与路由', subtitle: '让数据包自己找到远方的路', labelWidth: 1.7,
    });

    // 台面电路板
    const circuit = makeCircuitTexture('#081426', '#6fc4ff');
    plane(this.group, 3.74, 1.44, new THREE.MeshStandardMaterial({
      map: circuit, emissive: 0x2a6fb8, emissiveMap: circuit, emissiveIntensity: 0.5, roughness: 0.55, metalness: 0.25,
    }), [0, 0.795, 0], [-Math.PI / 2, 0, 0], 'receive');
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0x2f6fb8 });
    box(this.group, 3.76, 0.018, 0.025, edgeMat, [0, 0.797, 0.735], [0, 0, 0], 'none');
    box(this.group, 3.76, 0.018, 0.025, edgeMat, [0, 0.797, -0.735], [0, 0, 0], 'none');

    // 前侧倾斜屏
    const screenGroup = addGroup(this.group, [0, 1.3, 0.68], [-0.5, 0, 0]);
    box(screenGroup, 2.06, 0.86, 0.06, MAT.charcoal, [0, 0, -0.05]);
    box(screenGroup, 1.9, 0.77, 0.015, MAT.screenOff, [0, 0, -0.008], [0, 0, 0], 'none');
    textPlane(screenGroup, this.display.texture, 1.78, 0.73, [0, 0, 0.012], [0, 0, 0], false);
    box(screenGroup, 2.08, 0.014, 0.02, new THREE.MeshBasicMaterial({ color: 0x7fc4ff }), [0, -0.445, 0.02], [0, 0, 0], 'none');
    for (const sx of [-0.85, 0.85]) box(this.group, 0.05, 0.46, 0.05, MAT.steelDark, [sx, 0.95, 0.55], [-0.16, 0, 0], 'none');

    // 网络节点
    NODE_SPECS.forEach((spec, i) => {
      const group = addGroup(this.group, spec.pos);
      const color = new THREE.Color(spec.color);
      const coreMat = new THREE.MeshStandardMaterial({
        color: 0x08131f, emissive: color, emissiveIntensity: 0.55, roughness: 0.32, metalness: 0.2,
      });
      sphere(group, 0.16, coreMat, [0, 0, -0.05], 18, 12);
      const iconMat = new THREE.MeshStandardMaterial({
        color: 0x0c1c2e, emissive: color, emissiveIntensity: 0.55, roughness: 0.3, metalness: 0.35,
      });
      group.add(buildNodeIcon(spec.kind, iconMat));
      const ringMat = new THREE.MeshBasicMaterial({
        color: spec.color, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.011, 8, 44), ringMat);
      group.add(ring);
      const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.006, 6, 40), new THREE.MeshBasicMaterial({
        color: spec.color, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      ring2.rotation.set(1.15, 0.2, 0.35);
      group.add(ring2);
      const glow = glowSprite(group, spec.css, 1.0, [0, 0, -0.06], 0.5);

      textPlane(this.group, tagTexture(spec.name, spec.ip, spec.css), 0.98, 0.338,
        [spec.pos[0], spec.pos[1] + 0.53, spec.pos[2]], [0, 0, 0], true);
      box(this.group, 0.008, 0.1, 0.008, MAT.steelDark, [spec.pos[0], spec.pos[1] + 0.34, spec.pos[2]], [0, 0, 0], 'none');

      // 只有命中球进入拾取列表，标签与管线不会挡住点击
      const hit = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
      hit.userData.node = i;
      this.group.add(hit);
      this.pick(hit);

      this.nodes.push({
        name: spec.name, short: spec.short, color: spec.color,
        pos: new THREE.Vector3(spec.pos[0], spec.pos[1], spec.pos[2]),
        ring, ringMat, ring2, glow, coreMat, iconMat, flash: 0,
      });
    });

    // 链路 + 流动光点
    const dotMat = new THREE.MeshBasicMaterial({
      color: 0xa8e4ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const dotGeo = new THREE.SphereGeometry(0.026, 6, 4);
    LINK_PAIRS.forEach(([a, b]) => {
      const pa = this.nodes[a].pos.clone().add(PACKET_OFFSET);
      const pb = this.nodes[b].pos.clone().add(PACKET_OFFSET);
      const mid = pa.clone().add(pb).multiplyScalar(0.5);
      mid.z += 0.3;
      mid.y += 0.1;
      const curve = new THREE.CatmullRomCurve3([pa, mid, pb]);
      const tubeMat = new THREE.MeshBasicMaterial({
        color: 0x4a86c8, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false,
      });
      this.group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.011, 6, false), tubeMat));
      const dots: THREE.Mesh[] = [];
      for (let d = 0; d < 2; d++) {
        const dot = new THREE.Mesh(dotGeo, dotMat);
        this.group.add(dot);
        dots.push(dot);
      }
      this.links.push({ a, b, curve, tubeMat, dots });
    });

    // 数据包
    this.packetMat = new THREE.MeshStandardMaterial({
      color: 0x0d2a44, emissive: 0x9fe4ff, emissiveIntensity: 2.4, roughness: 0.2, metalness: 0.4,
    });
    this.packet = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.115, 0.115), this.packetMat);
    this.packet.castShadow = false;
    this.group.add(this.packet);
    glowSprite(this.packet, '#bfeaff', 0.44, [0, 0, 0], 0.9);
    this.packet.position.copy(this.nodes[0].pos).add(PACKET_OFFSET);

    // 悬吊灯轨（营造悬空布置的感觉）
    const railY = 4.95;
    box(this.group, 3.8, 0.06, 0.16, MAT.blackMetal, [0, railY, -0.25], [0, 0, 0], 'none');
    box(this.group, 3.5, 0.018, 0.04, new THREE.MeshBasicMaterial({ color: 0x7fc4ff }), [0, railY - 0.045, -0.25], [0, 0, 0], 'none');
    for (const sx of [-1.7, 1.7]) cyl(this.group, 0.012, 0.012, 3.4, MAT.steelDark, [sx, railY + 1.7, -0.25], 6, [0, 0, 0], 'none');

    this.completed = this.ctx.app.progress.isZoneCompleted('internet');
    this.drawDisplay();
  }

  /* ------------------------------ UI ------------------------------ */

  onFocus(): void {
    const app = this.ctx.app;
    const ui = app.ui;
    ui.beginExperiment({
      title: '把数据包送到网站服务器',
      objective:
        '互联网把数据拆成小包，路由器一站一站为它选择下一跳。从「你的电脑」出发，把数据包送到「网站服务器」，一共 5 跳。每一步都要自己判断：下一台应该接住数据包的是谁？',
      steps: HOPS.map((h) => h.step),
      hint: '网址是给人看的名字，网络传输靠 IP 地址。数据包只能沿着相邻链路一跳一跳前进，不能跳过中间的设备。',
    });
    this.readout = readoutGrid([]);
    this.statusEl = hintBox('点击发光的网络节点来选择下一跳。选错了也没关系，面板会告诉你原因。');
    ui.setMissionReadout(null);
    const host = ui.getMissionControlsHost();
    host.appendChild(this.readout.el);
    host.appendChild(this.statusEl);
    host.appendChild(buttonRow([
      miniButton('重置路由', () => this.resetRoute()),
      miniButton('提示：下一步找谁', () => this.showHint()),
    ]));
    ui.setMissionReset(() => this.resetRoute());
    this.completed = app.progress.isZoneCompleted('internet');
    this.resetRoute();
    app.audio.open();
  }

  onBlur(): void {
    this.readout = null;
    this.statusEl = null;
    this.anim = null;
    this.busy = false;
    this.hoverIndex = -1;
    for (const node of this.nodes) node.flash = 0;
  }

  async demonstrate(demo: ExhibitDemonstration): Promise<void> {
    const completed = this.completed;
    demo.restore(() => {
      this.completed = completed;
      this.resetRoute();
    });
    for (const [index, hop] of HOPS.entries()) {
      this.choose(hop.to);
      await demo.narrate(CINEMA_VOICE.network[index], 1.1);
      await demo.waitUntil(() => !this.busy);
    }
  }

  private resetRoute(): void {
    this.path = [0];
    this.hop = 0;
    this.busy = false;
    this.anim = null;
    this.hoverIndex = -1;
    this.packet.position.copy(this.nodes[0].pos).add(PACKET_OFFSET);
    if (this.statusEl) this.statusEl.innerHTML = '数据包现在在你的电脑里。它需要一个设备，把它带进家庭网络。';
    const ui = this.ctx.app.ui;
    if (this.completed) ui.setMissionStatus('这个实验你已经完成过。再走一次，看看能不能一次不错。', 'good');
    else ui.setMissionStatus('从「你的电脑」出发。点击你认为应该接收数据包的设备。', 'info');
    this.updateUI();
    this.ctx.app.audio.click();
  }

  private showHint(): void {
    const hints = [
      '先找一找：家里所有设备上网时，都要经过哪台设备？',
      '域名只是给人看的名字，网络需要 IP 地址。谁的脑子里装着一张「域名 → IP」的表？',
      'DNS 只负责查地址。查完以后，数据包应该回到能把它继续送出去的那台设备。',
      '数据包要离开家里的局域网，得先进入运营商（ISP）的网络。',
      '已经到骨干网了，网站的服务器就在这条路的另一头。',
    ];
    this.ctx.app.ui.setMissionStatus(hints[Math.min(this.hop, hints.length - 1)], 'warn');
    this.ctx.app.audio.click();
  }

  private updateUI(): void {
    if (!this.readout) return;
    const ui = this.ctx.app.ui;
    this.readout.update([
      { label: '当前节点', value: this.nodes[this.path[this.path.length - 1]].short, accent: true },
      { label: '数据包状态', value: this.completed && this.hop >= 5 ? '已到达' : this.busy ? '传输中' : '等待下一跳' },
      { label: '已跳数', value: `${this.hop}/5` },
      { label: '目的地', value: '网站服务器' },
    ]);
    ui.setMissionSteps([this.hop >= 1, this.hop >= 2, this.hop >= 3, this.hop >= 4, this.hop >= 5]);
    this.drawDisplay();
  }

  /* ------------------------------ 逻辑 ------------------------------ */

  private expectedNext(): number {
    return HOPS[Math.min(this.hop, HOPS.length - 1)].to;
  }

  private choose(target: number): void {
    const ui = this.ctx.app.ui;
    const current = this.path[this.path.length - 1];
    if (this.hop >= 5) {
      ui.setMissionStatus('数据包已经到达网站服务器了。想再走一次，请点「重置路由」。', 'info');
      return;
    }
    if (target === current) {
      ui.setMissionStatus(`数据包正在「${this.nodes[current].short}」上。请选择下一台接收它的设备。`, 'warn');
      this.ctx.app.audio.error();
      return;
    }
    if (target === this.expectedNext()) {
      this.startHop(target);
      return;
    }
    const reason = INVALID_REASONS[`${current}-${target}`] ??
      `数据包现在在「${this.nodes[current].short}」。每一跳只能交给相邻的设备，不能直接跳到「${this.nodes[target].short}」。`;
    this.nodes[target].flash = 0.6;
    this.ctx.app.audio.error();
    ui.setMissionStatus(reason, 'bad');
  }

  private findLink(from: number, to: number): NetLink | undefined {
    return this.links.find((link) => (link.a === from && link.b === to) || (link.a === to && link.b === from));
  }

  private startHop(to: number): void {
    const from = this.path[this.path.length - 1];
    const link = this.findLink(from, to);
    if (!link || this.busy) return;
    this.anim = { link, reverse: link.a !== from, t: 0, to };
    this.busy = true;
    this.ctx.app.audio.click();
    this.ctx.app.ui.setMissionStatus(`数据包正在从「${this.nodes[from].short}」飞向「${this.nodes[to].short}」……`, 'info');
    if (this.statusEl) this.statusEl.innerHTML = '传输中：数据包正在链路上移动，到达后会自动更新任务。';
    this.updateUI();
  }

  private finishHop(): void {
    const anim = this.anim;
    if (!anim) return;
    this.anim = null;
    this.busy = false;
    this.path.push(anim.to);
    this.hop = this.path.length - 1;
    this.packet.position.copy(this.nodes[anim.to].pos).add(PACKET_OFFSET);
    this.ctx.app.audio.step();
    if (this.hop >= HOPS.length) {
      this.succeed();
    } else {
      const guidance = [
        '数据包抵达家用路由器。路由器知道该往哪儿转发，可它还不知道网站的 IP 地址。',
        'DNS 服务器查到了 IP 地址。它只负责查地址，数据包要回到能把数据送出去的路由器。',
        '路由器拿到了 IP 地址，接下来要把数据包送出家里的局域网。谁在替你连接外面的网络？',
        '数据包进入 ISP 骨干网，离网站只差最后一跳。',
      ][this.hop - 1] ?? '继续选择下一跳。';
      this.ctx.app.ui.setMissionStatus(guidance, 'good');
      if (this.statusEl) this.statusEl.innerHTML = guidance;
    }
    this.updateUI();
  }

  private succeed(): void {
    const app = this.ctx.app;
    app.audio.success();
    app.ui.setMissionSteps([true, true, true, true, true]);
    app.ui.setMissionStatus('数据包安全抵达网站服务器，全部 5 跳完成！', 'good');
    app.ui.setMissionFeedback(
      '<b>路由完成了</b>IP 地址是每台设备在网络里的门牌号；路由器查看路由表，为数据包选择下一跳；分组交换把数据拆成小包分别传输，中途某条线路断了，还能改走别的路。这就是互联网能连接全世界的秘密。',
      'good',
    );
    if (this.statusEl) this.statusEl.innerHTML = '数据包抵达终点。按下 Esc 退出后，可以去看看「数据包与协议分层」展台。';
    this.completed = true;
    if (!app.progress.isZoneCompleted('internet')) app.progress.completeZoneExperiment('internet');
    this.updateUI();
  }

  /* ------------------------------ 指针 ------------------------------ */

  onPointerDown(_e: PointerEvent, info: PointerInfo): boolean {
    if (!info.hit) return false;
    const idx = info.hit.object.userData.node;
    if (typeof idx !== 'number') return false;
    if (this.busy) {
      this.ctx.app.ui.setMissionStatus('数据包还在传输中，等它到达下一站再选。', 'warn');
      return true;
    }
    this.choose(idx);
    return true;
  }

  onHover(hit: THREE.Intersection | null): void {
    const raw = hit ? hit.object.userData.node : undefined;
    const next = typeof raw === 'number' ? raw : -1;
    if (next === this.hoverIndex) return;
    this.hoverIndex = next;
    if (next >= 0) this.ctx.app.audio.hover();
  }

  /* ------------------------------ 每帧 ------------------------------ */

  update(dt: number, elapsed: number): void {
    const expected = this.expectedNext();
    this.nodes.forEach((node, i) => {
      const isCurrent = i === this.path[this.path.length - 1];
      const isHover = i === this.hoverIndex;
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 2.6 + i * 1.3);
      let glow = 0.55;
      if (isCurrent) glow = 1.55 + pulse * 0.45;
      if (isHover) glow = Math.max(glow, 2.3);
      if (node.flash > 0) node.flash = Math.max(0, node.flash - dt);
      node.coreMat.emissiveIntensity = approach(node.coreMat.emissiveIntensity, glow, 9, dt);
      node.iconMat.emissiveIntensity = approach(node.iconMat.emissiveIntensity, glow * 0.9, 9, dt);
      const targetScale = node.flash > 0 ? 1.25 : isHover ? 1.16 : isCurrent ? 1.1 + pulse * 0.05 : 1;
      node.ring.scale.setScalar(approach(node.ring.scale.x, targetScale, 11, dt));
      node.ringMat.color.setHex(node.flash > 0 ? 0xff5d5d : node.color);
      node.ringMat.opacity = node.flash > 0 ? 0.95 : isCurrent || isHover ? 0.85 : 0.38;
      node.ring2.rotation.z += dt * (i % 2 === 0 ? 0.3 : -0.3);
      node.glow.scale.setScalar(approach(node.glow.scale.x, isHover ? 1.35 : isCurrent ? 1.15 : 0.95, 8, dt));
    });

    this.links.forEach((link, li) => {
      const inPath = this.path.some((nodeIndex, i) => {
        if (i === 0) return false;
        const prev = this.path[i - 1];
        return (link.a === prev && link.b === nodeIndex) || (link.a === nodeIndex && link.b === prev);
      });
      const current = this.path[this.path.length - 1];
      const isNext = (link.a === current && link.b === expected) || (link.b === current && link.a === expected);
      let opacity = inPath ? 0.5 : 0.16;
      if (isNext) opacity = 0.8 + Math.sin(elapsed * 4) * 0.18;
      if (this.anim && this.anim.link === link) opacity = 1;
      link.tubeMat.opacity = approach(link.tubeMat.opacity, opacity, 8, dt);
      link.tubeMat.color.setHex(opacity > 0.7 ? 0xb8e8ff : 0x4a86c8);
      const speed = this.busy && this.anim && this.anim.link === link ? 1.5 : 0.3;
      link.dots.forEach((dot, di) => {
        link.curve.getPointAt((elapsed * speed + di * 0.5 + li * 0.17) % 1, dot.position);
      });
    });

    if (this.anim) {
      const anim = this.anim;
      anim.t = Math.min(1, anim.t + dt / 0.72);
      const eased = easeInOutCubic(anim.t);
      anim.link.curve.getPointAt(anim.reverse ? 1 - eased : eased, this.packet.position);
      this.packet.rotation.y += dt * 7;
      this.packet.rotation.x += dt * 4.5;
      if (anim.t >= 1) this.finishHop();
    } else {
      const base = this.nodes[this.path[this.path.length - 1]].pos;
      this.packet.position.set(base.x, base.y + 0.12 + Math.sin(elapsed * 2.4) * 0.035, base.z + 0.2);
      this.packet.rotation.y += dt * 1.4;
    }
    this.packetMat.emissiveIntensity = 1.9 + Math.sin(elapsed * 5) * 0.6;
  }

  /* ------------------------------ 屏幕 ------------------------------ */

  private screenStatus(): string {
    if (this.completed && this.hop >= 5) return '数据包安全抵达网站服务器。路由器逐跳转发，它终于走完了全程。';
    if (this.anim) {
      return `数据包正在从「${this.nodes[this.path[this.path.length - 1]].short}」飞向「${this.nodes[this.anim.to].short}」……`;
    }
    switch (this.hop) {
      case 0: return '数据包在电脑里等待出发。它需要一个能把它带进网络的设备。';
      case 1: return '路由器收到了数据包，可它还不知道网站的 IP 地址。网络里有一台专门查地址的服务器。';
      case 2: return 'DNS 查到了网址对应的 IP 地址。数据包应该回到刚才那台路由器，再由它继续转发。';
      case 3: return '路由器拿到了 IP 地址。数据包要离开局域网，得先进入运营商（ISP）的骨干网。';
      default: return '数据包进入 ISP 骨干网，网站服务器就在这条路的最后一段。';
    }
  }

  private drawDisplay(): void {
    const display = this.display;
    const ctx = fillScreen(display, '#040b16', true);
    const W = display.canvas.width;
    const H = display.canvas.height;
    drawPanelFrame(ctx, W, H, ACCENT, '数据包旅程 / PACKET JOURNEY');

    const labels = this.path.map((i) => this.nodes[i].short);
    ctx.font = `600 27px ${FONT_CN}`;
    const widths = labels.map((text) => Math.max(64, ctx.measureText(text).width + 34));
    const total = widths.reduce((a, b) => a + b, 0) + (labels.length - 1) * 34;
    let x = Math.max(28, (W - total) / 2);
    const chipY = 88;
    labels.forEach((label, i) => {
      const w = widths[i];
      const active = i === labels.length - 1;
      roundRect(ctx, x, chipY, w, 50, 14);
      ctx.fillStyle = active ? 'rgba(46, 118, 214, 0.92)' : 'rgba(18, 40, 72, 0.9)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = active ? '#bfe4ff' : 'rgba(120, 170, 235, 0.45)';
      ctx.stroke();
      ctx.fillStyle = active ? '#ffffff' : '#c7dcf5';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `600 27px ${FONT_CN}`;
      ctx.fillText(label, x + w / 2, chipY + 26);
      x += w;
      if (i < labels.length - 1) {
        ctx.fillStyle = 'rgba(150, 195, 245, 0.75)';
        ctx.font = `500 26px ${FONT_MONO}`;
        ctx.fillText('→', x + 17, chipY + 26);
        x += 34;
      }
    });

    ctx.fillStyle = 'rgba(120, 170, 235, 0.25)';
    ctx.fillRect(26, 160, W - 52, 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#eaf4ff';
    ctx.font = `600 30px ${FONT_CN}`;
    ctx.fillText(this.completed && this.hop >= 5 ? '旅程完成' : '数据包正在路上', 30, 202);
    ctx.textAlign = 'right';
    ctx.fillStyle = CYAN_CSS;
    ctx.font = `600 28px ${FONT_MONO}`;
    ctx.fillText(`HOPS ${this.hop} / 5`, W - 30, 202);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(186, 214, 246, 0.92)';
    ctx.font = `400 26px ${FONT_CN}`;
    drawWrappedText(ctx, this.screenStatus(), 30, 250, W - 60, 38);
    ctx.fillStyle = 'rgba(130, 180, 240, 0.5)';
    ctx.font = `400 21px ${FONT_CN}`;
    ctx.fillText('路由 = 为数据包选择下一跳 · 分组交换 = 数据拆成小包分别传输', 30, H - 42);
    if (this.hop >= 2) {
      ctx.fillStyle = '#e8b45c';
      ctx.textAlign = 'right';
      ctx.font = `500 22px ${FONT_MONO}`;
      ctx.fillText('DNS: www.example.com → 198.51.100.24', W - 30, H - 42);
      ctx.textAlign = 'left';
    }
    display.markDirty();
  }

  debugSolve(): void {
    let guard = 0;
    while (this.hop < HOPS.length && guard < 10) {
      this.startHop(this.expectedNext());
      if (!this.anim) break;
      this.anim.t = 1;
      this.finishHop();
      guard += 1;
    }
    this.anim = null;
    this.busy = false;
    this.packet.position.copy(this.nodes[this.path[this.path.length - 1]].pos).add(PACKET_OFFSET);
    this.drawDisplay();
  }
}

/* ====================================================================== */
/* 2. 数据包与协议分层                                                      */
/* ====================================================================== */

interface PacketLayerSpec {
  name: string;
  tag: string;
  color: number;
  css: string;
  desc: string;
  fields: string[];
}

const PACKET_LAYERS: PacketLayerSpec[] = [
  {
    name: '应用层数据', tag: 'HTTP 请求 · 网页内容', color: 0x46c2a8, css: '#5fe0c2',
    desc: '应用层的数据才是真正要送过去的内容：一次网页请求、一段消息、一张照片。它并不知道网络是怎么把它送到的。',
    fields: ['内容：GET /index.html', '属于应用层协议（HTTP、SMTP）', '这一层只关心「发什么」'],
  },
  {
    name: 'TCP 头', tag: '可靠传输 · 端口 · 序号', color: 0x5b8ff0, css: '#7aa8ff',
    desc: 'TCP 头让数据变得可靠：它记录端口与序号，对方收到后要回确认，丢了就重传，乱序了也能重新排好。',
    fields: ['源端口 51234 → 目的端口 443', '序号：这是第几个数据包', '确认号与窗口：保证不丢、不乱序'],
  },
  {
    name: 'IP 头', tag: '源地址 · 目的地址 · TTL', color: 0x7b7fe8, css: '#9c9ff5',
    desc: 'IP 头写着从哪里来、到哪里去。路由器只看 IP 头，就能为数据包选择下一跳。',
    fields: ['源 IP：192.168.1.8', '目的 IP：198.51.100.24', 'TTL：每经过一台路由器减 1'],
  },
  {
    name: '链路层帧头', tag: '相邻设备的 MAC 地址', color: 0x8fa4b8, css: '#a8bccf',
    desc: '在一段网线或一段无线连接里，数据要装进「帧」中，用 MAC 地址找到相邻的下一台设备。',
    fields: ['源 MAC → 下一跳 MAC', '只在相邻设备之间有效', '每经过一跳会重新封装'],
  },
  {
    name: '校验尾部', tag: 'CRC 循环冗余校验', color: 0xe8b45c, css: '#f0c274',
    desc: '帧的末尾带着校验码。接收方重新算一遍，如果对不上，说明传输中出了错，这一帧就要丢掉重发。',
    fields: ['CRC 校验码', '用来发现传输错误', '出错时丢弃并请求重传'],
  },
];

interface PacketLayer {
  spec: PacketLayerSpec;
  group: THREE.Group;
  mat: THREE.MeshStandardMaterial;
  board: THREE.Mesh;
  targetExplodedY: number;
}

class PacketExhibit extends Exhibit {
  readonly id = 'packet';
  readonly knowledgeId = 'packet';
  readonly zone: ExhibitZone;
  readonly name = '数据包与协议分层';
  readonly years = '1970 年代 — 今天';

  private layers: PacketLayer[] = [];
  private selected = 0;
  private exploded = true;
  private toggled = false;
  private visited = new Set<number>();
  private readout: ReadoutHandle | null = null;
  private statusEl: HTMLElement | null = null;
  private screen = createScreenCanvas(960, 600);

  constructor(zone: ExhibitZone) {
    super();
    this.zone = zone;
    this.promptVerb = '按 E 拆开一个数据包，看看里面有什么';
    this.focusHint = '点击任意一层查看它的职责 · 拖动可环绕观察 · Esc 结束互动';
    this.interactRadius = 5.2;
    this.markerHeight = 1.9;
    this.markerLocalOffset.set(0, 0, 1.35);
  }

  protected build(_ctx: ExhibitContext): void {
    createPlinth(this.group, {
      w: 3.6, d: 1.5, h: 0.9, x: 0, z: 0,
      accent: ACCENT, title: '数据包与协议分层', subtitle: '每个包裹都带着地址和编号', labelWidth: 1.55,
    });
    plane(this.group, 3.35, 1.3, new THREE.MeshStandardMaterial({ color: 0x0b1420, roughness: 0.5, metalness: 0.3 }),
      [0, 0.915, 0], [-Math.PI / 2, 0, 0], 'receive');

    const boardGeo = roundedBoxGeometry(1.28, 0.7, 0.05, 0.06);
    PACKET_LAYERS.forEach((spec, i) => {
      const g = addGroup(this.group, [-0.05, 1.06 + i * 0.17, 0]);
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(spec.color).multiplyScalar(0.28), emissive: new THREE.Color(spec.color),
        emissiveIntensity: 0.14, roughness: 0.42, metalness: 0.35,
      });
      const board = new THREE.Mesh(boardGeo, mat);
      board.rotation.x = -Math.PI / 2;
      board.castShadow = true;
      board.userData.layer = i;
      g.add(board);
      this.pick(board);
      box(g, 1.2, 0.016, 0.016, new THREE.MeshBasicMaterial({ color: spec.color }), [0, 0.036, 0.352], [0, 0, 0], 'none');
      textPlane(this.group, tagTexture(spec.name, spec.tag, spec.css), 0.82, 0.28,
        [-1.02, 1.02 + i * 0.195, 0.12], [0, 0, 0], true);
      this.layers.push({ spec, group: g, mat, board, targetExplodedY: 1.06 + i * 0.185 });
    });

    // 右侧信息屏
    const stand = addGroup(this.group, [1.18, 0, -0.06]);
    box(stand, 0.55, 0.24, 0.36, MAT.blackMetal, [0, 1.02, 0]);
    const screenGroup = addGroup(stand, [0, 1.44, 0.02], [-0.2, -0.4, 0]);
    box(screenGroup, 1.08, 0.72, 0.06, MAT.charcoal, [0, 0, -0.04]);
    box(screenGroup, 0.98, 0.62, 0.012, MAT.screenOff, [0, 0, 0], [0, 0, 0], 'none');
    textPlane(screenGroup, this.screen.texture, 1.04, 0.65, [0, 0, 0.02], [0, 0, 0], false);
    box(screenGroup, 1.1, 0.012, 0.02, new THREE.MeshBasicMaterial({ color: 0x7fc4ff }), [0, -0.37, 0.03], [0, 0, 0], 'none');
    this.drawScreen();
  }

  onFocus(): void {
    const app = this.ctx.app;
    const ui = app.ui;
    ui.beginExperiment({
      title: '拆开一个数据包',
      objective:
        '网络把要发送的内容一层层「打包」：应用层数据外面套上 TCP 头，再套上 IP 头，最后装进链路层的帧里，末尾还有校验码。逐层点开看看每一层负责什么。',
      steps: ['逐层查看 5 个分层', '把数据包拆开，再合拢回去'],
      hint: '发送时从上往下逐层加头部，接收时再一层层拆开。每一层只关心自己的职责，这就是协议分层。',
    });
    this.readout = readoutGrid([]);
    this.statusEl = hintBox('点击展台上的任意一层，或者用下面的按钮切换。');
    ui.setMissionReadout(null);
    const host = ui.getMissionControlsHost();
    host.appendChild(this.readout.el);
    host.appendChild(this.statusEl);
    const layerRow = document.createElement('div');
    layerRow.className = 'control-btn-row';
    PACKET_LAYERS.forEach((spec, i) => layerRow.appendChild(miniButton(spec.name, () => this.select(i), { className: 'compact' })));
    host.appendChild(layerRow);
    host.appendChild(buttonRow([miniButton('拆开数据包 / 合拢', () => this.toggleExplode()), miniButton('重置', () => this.resetLayers())]));
    ui.setMissionReset(() => this.resetLayers());
    this.select(this.selected, true);
    app.audio.open();
  }

  onBlur(): void {
    this.readout = null;
    this.statusEl = null;
  }

  private resetLayers(): void {
    this.selected = 0;
    this.exploded = true;
    this.toggled = false;
    this.visited.clear();
    this.ctx.app.audio.click();
    this.syncAll();
  }

  private select(index: number, silent = false): void {
    const layer = this.layers[index];
    if (!layer) return;
    this.selected = index;
    this.visited.add(index);
    if (!silent) {
      this.ctx.app.audio.click();
      this.ctx.app.ui.setMissionStatus(`${layer.spec.name}：${layer.spec.desc}`, 'info');
    }
    this.syncAll();
  }

  private toggleExplode(): void {
    this.exploded = !this.exploded;
    this.toggled = true;
    this.ctx.app.audio.click();
    this.ctx.app.ui.setMissionStatus(
      this.exploded ? '数据包被拆开了：每一层的头部都露了出来。' : '数据包重新封装好了，数据又变成完整的一串。', 'info');
    this.syncAll();
  }

  private syncAll(): void {
    const layer = this.layers[this.selected];
    if (this.readout) {
      this.readout.update([
        { label: '当前查看', value: layer.spec.name, accent: true },
        { label: '分层', value: `${this.selected + 1} / 5` },
        { label: '数据包', value: this.exploded ? '已拆开' : '已封装' },
        { label: '已查看', value: `${this.visited.size}/5` },
      ]);
      this.ctx.app.ui.setMissionSteps([this.visited.size >= 5, this.toggled]);
    }
    if (!this.statusEl) return;
    if (this.visited.size >= 5 && this.toggled) {
      this.statusEl.innerHTML = '拆包与合包都完成了。记住：发送时逐层封装，接收时逐层解封装。';
    } else if (this.visited.size >= 5) {
      this.statusEl.innerHTML = '五层都看过了。接下来点「拆开数据包」，看看各层是怎样散开的。';
    }
    this.drawScreen();
  }

  onPointerDown(_e: PointerEvent, info: PointerInfo): boolean {
    if (!info.hit) return false;
    const idx = info.hit.object.userData.layer;
    if (typeof idx !== 'number') return false;
    this.select(idx);
    return true;
  }

  update(dt: number): void {
    this.layers.forEach((layer, i) => {
      const base = this.exploded ? layer.targetExplodedY : 1.06 + i * 0.075;
      const targetY = base + (i === this.selected ? 0.02 : 0);
      layer.group.position.y = approach(layer.group.position.y, targetY, 7, dt);
      layer.group.position.z = approach(layer.group.position.z, i === this.selected ? 0.14 : 0, 7, dt);
      layer.mat.emissiveIntensity = approach(layer.mat.emissiveIntensity, i === this.selected ? 0.5 : 0.13, 8, dt);
      layer.group.scale.setScalar(approach(layer.group.scale.x, i === this.selected ? 1.03 : 1, 8, dt));
    });
  }

  private drawScreen(): void {
    const screen = this.screen;
    const ctx = fillScreen(screen, '#040b18', true);
    const W = screen.canvas.width;
    const H = screen.canvas.height;
    drawPanelFrame(ctx, W, H, ACCENT, '协议分层 / PACKET LAYERS');
    const layer = this.layers[this.selected];
    if (!layer) return;
    const spec = layer.spec;
    screenBadge(ctx, this.exploded ? '已拆开' : '已封装', W - 24, 52, spec.css);
    ctx.textAlign = 'left';
    ctx.fillStyle = spec.css;
    ctx.font = `700 44px ${FONT_CN}`;
    ctx.fillText(spec.name, 34, 132);
    ctx.fillStyle = 'rgba(190, 214, 244, 0.72)';
    ctx.font = `500 24px ${FONT_MONO}`;
    ctx.fillText(spec.tag, 34, 168);
    ctx.fillStyle = 'rgba(186, 214, 246, 0.92)';
    ctx.font = `400 26px ${FONT_CN}`;
    drawWrappedText(ctx, spec.desc, 34, 224, W - 68, 40);
    ctx.font = `600 24px ${FONT_CN}`;
    ctx.fillStyle = '#e8b45c';
    ctx.fillText('这一层的关键信息', 34, 352);
    ctx.font = `400 25px ${FONT_CN}`;
    spec.fields.forEach((field, i) => {
      const y = 392 + i * 42;
      ctx.fillStyle = spec.css;
      ctx.beginPath();
      ctx.arc(42, y - 8, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(220, 234, 250, 0.92)';
      ctx.fillText(field, 62, y);
    });
    const barW = (W - 80) / 5;
    PACKET_LAYERS.forEach((item, i) => {
      const x = 40 + i * barW;
      ctx.fillStyle = i === this.selected ? item.css : 'rgba(90, 120, 160, 0.25)';
      ctx.fillRect(x + 3, H - 62, barW - 6, 10);
      ctx.fillStyle = i === this.selected ? '#f2f8ff' : 'rgba(170, 200, 235, 0.55)';
      ctx.font = `500 18px ${FONT_CN}`;
      ctx.textAlign = 'center';
      ctx.fillText(item.name, x + barW / 2, H - 26);
      ctx.textAlign = 'left';
    });
    screen.markDirty();
  }

  debugSolve(): void {
    for (let i = 0; i < this.layers.length; i++) this.visited.add(i);
    this.selected = 2;
    this.exploded = false;
    this.toggled = true;
    this.syncAll();
    this.layers.forEach((layer) => {
      layer.group.position.y = this.exploded ? layer.targetExplodedY : 1.06;
    });
    this.drawScreen();
  }
}

/* ====================================================================== */
/* 3. 服务器与光纤                                                          */
/* ====================================================================== */

interface RackSpec {
  name: string;
  tag: string;
  role: string;
  status: string;
  details: string[];
  load: number;
  temp: number;
}

const RACKS: RackSpec[] = [
  {
    name: 'Web 服务器', tag: 'WEB SERVER · ONLINE', role: '把网页和处理结果交给用户', status: '在线 · 正在响应 128 个请求',
    details: ['接收浏览器发来的 HTTP 请求', '把网页内容切成数据包发出', '通过光纤连回互联网'], load: 0.46, temp: 41,
  },
  {
    name: '存储服务器', tag: 'STORAGE · ONLINE', role: '保存照片、视频与网页文件', status: '在线 · 磁盘占用 63%',
    details: ['硬盘阵列保存全站数据', '多副本备份，坏一块盘也不丢数据', '为服务器集群提供统一存储'], load: 0.33, temp: 38,
  },
  {
    name: '网络与冷却', tag: 'NETWORK · COOLING', role: '交换机与空调，保障机柜稳定运行', status: '在线 · 进风温度 21℃',
    details: ['交换机把机柜接入骨干网络', '空调把热量带走，防止过热', '双路供电，一路故障仍能工作'], load: 0.21, temp: 21,
  },
];

/** 机柜正面贴图：散热孔阵列 + 顶牌 + 提手 */
function rackFaceTexture(name: string, tag: string, accent: string): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const { ctx, texture } = createCanvas(w, h);
  const bg = ctx.createLinearGradient(0, 0, w, 0);
  bg.addColorStop(0, '#151d25');
  bg.addColorStop(0.5, '#202a35');
  bg.addColorStop(1, '#131a21');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
  for (let y = 84; y < h - 40; y += 86) ctx.fillRect(12, y, w - 24, 2);
  for (let y = 96; y < h - 56; y += 13) {
    for (let x = 28; x < w - 28; x += 15) {
      ctx.fillStyle = 'rgba(4, 8, 12, 0.65)';
      ctx.beginPath();
      ctx.arc(x, y, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = 'rgba(7, 13, 20, 0.92)';
  ctx.fillRect(16, 16, w - 32, 44);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.strokeRect(16, 16, w - 32, 44);
  ctx.fillStyle = '#dcecff';
  ctx.font = `600 21px ${FONT_CN}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, w / 2, 38);
  ctx.fillStyle = 'rgba(70, 86, 104, 0.85)';
  ctx.fillRect(8, 88, 7, 300);
  ctx.fillRect(w - 15, 88, 7, 300);
  ctx.fillStyle = 'rgba(140, 170, 200, 0.5)';
  ctx.font = `400 13px ${FONT_MONO}`;
  ctx.fillText(tag, w / 2, h - 22);
  texture.needsUpdate = true;
  return texture;
}

interface RackView {
  spec: RackSpec;
  ledA: THREE.MeshStandardMaterial;
  ledB: THREE.MeshStandardMaterial;
  phase: number;
}

interface FiberRun {
  curve: THREE.CatmullRomCurve3;
  dots: THREE.Mesh[];
  speed: number;
  offsets: number[];
}

class ServerFiberExhibit extends Exhibit {
  readonly id = 'server-fiber';
  readonly knowledgeId = 'server-fiber';
  readonly zone: ExhibitZone;
  readonly name = '服务器与光纤';
  readonly years = '1990 年代 — 今天';

  private racks: RackView[] = [];
  private selected = 0;
  private mode: 'rack' | 'map' | 'request' = 'rack';
  private visited = new Set<number>();
  private readout: ReadoutHandle | null = null;
  private statusEl: HTMLElement | null = null;
  private screen = createScreenCanvas(1024, 512);
  private fibers: FiberRun[] = [];
  private requestT = 0;
  private requestStage = -1;
  private requestDone = false;
  private requestDot: THREE.Mesh | null = null;
  private userCurve: THREE.CatmullRomCurve3 | null = null;
  private ledClock = 0;

  constructor(zone: ExhibitZone) {
    super();
    this.zone = zone;
    this.promptVerb = '按 E 走近数据中心，看看服务器与光纤';
    this.focusHint = '点击机柜或地图查看细节 · 可发送一次网页请求 · 拖动环绕观察';
    this.interactRadius = 6.4;
    this.markerHeight = 2.5;
    this.markerLocalOffset.set(0, 0, 1.55);
  }

  protected build(_ctx: ExhibitContext): void {
    box(this.group, 3.9, 0.16, 1.9, MAT.blackMetal, [0, 0.08, 0.05]);
    plane(this.group, 3.74, 1.76,
      new THREE.MeshStandardMaterial({ map: makeRaisedFloorTexture(), roughness: 0.55, metalness: 0.2 }),
      [0, 0.163, 0.05], [-Math.PI / 2, 0, 0], 'receive');
    box(this.group, 3.94, 0.02, 0.03, new THREE.MeshBasicMaterial({ color: 0x3f6fb8 }), [0, 0.17, 0.99], [0, 0, 0], 'none');

    // 三座机柜
    RACKS.forEach((spec, i) => {
      const x = -1.1 + i * 1.1;
      const g = addGroup(this.group, [x, 0.16, -0.3]);
      box(g, 0.98, 2.12, 0.82, MAT.blackMetal, [0, 1.06, 0]);
      box(g, 0.9, 2.04, 0.78, MAT.blackPlastic, [0, 1.04, 0]);
      box(g, 0.9, 1.94, 0.02, MAT.screenOff, [0, 1.02, 0.395], [0, 0, 0], 'none');
      plane(g, 0.86, 1.9, new THREE.MeshBasicMaterial({ map: rackFaceTexture(spec.name, spec.tag, ACCENT) }),
        [0, 1.02, 0.41], [0, 0, 0], 'none');
      box(g, 0.94, 0.05, 0.8, MAT.steelDark, [0, 2.12, 0]);
      for (const sx of [-1, 1]) cyl(g, 0.15, 0.15, 0.02, MAT.blackMetal, [sx * 0.22, 2.15, 0], 18, [0, 0, 0], 'none');

      const ledA = new THREE.MeshStandardMaterial({ color: 0x9fe4ff, emissive: 0x6fd0ff, emissiveIntensity: 1.6, roughness: 0.4 });
      const ledB = new THREE.MeshStandardMaterial({ color: 0x9fffc0, emissive: 0x39e18a, emissiveIntensity: 1.2, roughness: 0.4 });
      const ledGeo = new THREE.BoxGeometry(0.022, 0.014, 0.012);
      for (let k = 0; k < 8; k++) {
        const led = new THREE.Mesh(ledGeo, k % 3 === 0 ? ledB : ledA);
        led.position.set(-0.28 + (k % 4) * 0.06, 1.66 - Math.floor(k / 4) * 0.05, 0.42);
        g.add(led);
      }
      for (let k = 0; k < 5; k++) {
        box(g, 0.62, 0.055, 0.02, MAT.steelDark, [0, 0.52 + k * 0.1, 0.42], [0, 0, 0], 'none');
        const diskLed = new THREE.Mesh(ledGeo, k % 2 === 0 ? ledB : ledA);
        diskLed.position.set(0.25, 0.535 + k * 0.1, 0.435);
        g.add(diskLed);
      }
      // LCD 状态屏
      const lcd = createCanvas(256, 128);
      lcd.ctx.fillStyle = '#07131c';
      lcd.ctx.fillRect(0, 0, 256, 128);
      lcd.ctx.strokeStyle = ACCENT;
      lcd.ctx.lineWidth = 2;
      lcd.ctx.strokeRect(4, 4, 248, 120);
      lcd.ctx.fillStyle = '#8fd6ff';
      lcd.ctx.font = `600 22px ${FONT_CN}`;
      lcd.ctx.textAlign = 'center';
      lcd.ctx.fillText(spec.name, 128, 42);
      lcd.ctx.fillStyle = '#7cf7a8';
      lcd.ctx.font = `500 18px ${FONT_MONO}`;
      lcd.ctx.fillText('ONLINE', 128, 70);
      lcd.ctx.fillStyle = 'rgba(255,255,255,0.5)';
      lcd.ctx.font = `400 15px ${FONT_MONO}`;
      lcd.ctx.fillText(`CPU ${Math.round(spec.load * 100)}%`, 128, 96);
      lcd.ctx.fillText(`TEMP ${spec.temp}°C`, 128, 116);
      lcd.texture.needsUpdate = true;
      box(g, 0.44, 0.24, 0.01, MAT.charcoal, [0, 1.86, 0.412], [0, 0, 0], 'none');
      plane(g, 0.4, 0.2, new THREE.MeshBasicMaterial({ map: lcd.texture }), [0, 1.86, 0.42], [0, 0, 0], 'none');

      const pick = new THREE.Mesh(new THREE.BoxGeometry(0.96, 2.12, 0.86), new THREE.MeshBasicMaterial({ visible: false }));
      pick.position.set(x, 1.22, -0.3);
      pick.userData.rack = i;
      this.group.add(pick);
      this.pick(pick);
      this.racks.push({ spec, ledA, ledB, phase: i * 1.7 });
    });

    // 监控墙：全球互联网地图
    const mapGroup = addGroup(this.group, [0, 3.02, -0.74]);
    box(mapGroup, 3.5, 1.78, 0.08, MAT.blackMetal, [0, 0, -0.05], [0, 0, 0], 'none');
    plane(mapGroup, 3.3, 1.62, new THREE.MeshBasicMaterial({ map: makeWorldMapTexture() }), [0, 0, 0], [0, 0, 0], 'none');
    box(mapGroup, 3.4, 0.02, 0.05, new THREE.MeshBasicMaterial({ color: 0x3f6fb8 }), [0, -0.84, 0.04], [0, 0, 0], 'none');
    for (const sx of [-1, 1]) cyl(this.group, 0.02, 0.02, 1.6, MAT.steelDark, [sx * 1.6, 2.2, -0.74], 6, [0, 0, 0], 'none');
    const mapPick = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 1.62), new THREE.MeshBasicMaterial({ visible: false }));
    mapPick.position.set(0, 3.02, -0.68);
    mapPick.userData.map = true;
    this.group.add(mapPick);
    this.pick(mapPick);

    // 控制台与屏幕
    box(this.group, 1.55, 0.72, 0.5, MAT.blackMetal, [-0.35, 0.52, 0.62]);
    box(this.group, 1.6, 0.04, 0.54, MAT.steelDark, [-0.35, 0.89, 0.62]);
    const consoleScreen = addGroup(this.group, [-0.35, 1.0, 0.68], [-0.5, 0, 0]);
    box(consoleScreen, 1.36, 0.72, 0.06, MAT.charcoal, [0, 0, -0.04]);
    box(consoleScreen, 1.26, 0.62, 0.012, MAT.screenOff, [0, 0, 0], [0, 0, 0], 'none');
    textPlane(consoleScreen, this.screen.texture, 1.32, 0.66, [0, 0, 0.02], [0, 0, 0], false);
    box(consoleScreen, 1.38, 0.012, 0.02, new THREE.MeshBasicMaterial({ color: 0x7fc4ff }), [0, -0.37, 0.03], [0, 0, 0], 'none');

    // 用户终端
    const terminal = addGroup(this.group, [1.3, 0.16, 0.55]);
    box(terminal, 0.38, 0.24, 0.3, MAT.blackPlastic, [0, 0.12, 0]);
    const termLcd = createCanvas(192, 96);
    termLcd.ctx.fillStyle = '#07131c';
    termLcd.ctx.fillRect(0, 0, 192, 96);
    termLcd.ctx.fillStyle = '#8fd6ff';
    termLcd.ctx.font = `600 20px ${FONT_CN}`;
    termLcd.ctx.textAlign = 'center';
    termLcd.ctx.fillText('用户端', 96, 40);
    termLcd.ctx.fillStyle = '#7cf7a8';
    termLcd.ctx.font = `400 16px ${FONT_MONO}`;
    termLcd.ctx.fillText('192.168.1.8', 96, 70);
    termLcd.texture.needsUpdate = true;
    plane(terminal, 0.3, 0.15, new THREE.MeshBasicMaterial({ map: termLcd.texture }), [0, 0.14, 0.157], [0, 0, 0], 'none');
    cyl(terminal, 0.008, 0.008, 0.2, MAT.steelDark, [0.13, 0.3, -0.06], 6, [0, 0, 0], 'none');
    textPlane(this.group, tagTexture('用户端', 'USER · 192.168.1.8', CYAN_CSS), 0.62, 0.21, [1.3, 0.62, 0.55], [0, 0, 0], true);

    // 光纤 + 流动光脉冲
    const fiberMat = new THREE.MeshStandardMaterial({
      color: 0x2c4c78, emissive: 0x2f7fc4, emissiveIntensity: 0.7,
      roughness: 0.4, metalness: 0.3, transparent: true, opacity: 0.9,
    });
    const dotMat = new THREE.MeshBasicMaterial({
      color: 0xb8f2ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const buildFiber = (points: THREE.Vector3[], radius: number, dotCount: number, speed: number): FiberRun => {
      const curve = new THREE.CatmullRomCurve3(points);
      this.group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 48, radius, 6, false), fiberMat));
      const dots: THREE.Mesh[] = [];
      const offsets: number[] = [];
      for (let d = 0; d < dotCount; d++) {
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), dotMat);
        this.group.add(dot);
        dots.push(dot);
        offsets.push(d / dotCount);
      }
      const run: FiberRun = { curve, dots, speed, offsets };
      this.fibers.push(run);
      return run;
    };
    this.userCurve = buildFiber([
      new THREE.Vector3(1.3, 0.34, 0.55),
      new THREE.Vector3(1.05, 0.24, 0.2),
      new THREE.Vector3(0.55, 0.22, -0.05),
      new THREE.Vector3(0, 0.28, -0.3),
    ], 0.022, 3, 0.16).curve;
    buildFiber([
      new THREE.Vector3(-1.1, 2.2, -0.3),
      new THREE.Vector3(-0.7, 2.5, -0.55),
      new THREE.Vector3(0.2, 2.75, -0.66),
      new THREE.Vector3(0.9, 2.55, -0.72),
    ], 0.018, 2, 0.1);
    this.requestDot = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), new THREE.MeshBasicMaterial({
      color: 0xeaffff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    this.requestDot.visible = false;
    this.group.add(this.requestDot);
    // 光纤命中点（点击光纤可查看全反射知识）
    const fiberPick = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshBasicMaterial({ visible: false }));
    fiberPick.position.set(0.7, 0.27, 0.05);
    fiberPick.userData.fiber = true;
    this.group.add(fiberPick);
    this.pick(fiberPick);
    this.drawScreen();
  }

  onFocus(): void {
    const app = this.ctx.app;
    const ui = app.ui;
    ui.beginExperiment({
      title: '走进数据中心，看服务器如何回应',
      objective:
        '你打开的网页，都存在数据中心里成排的机柜中。点击机柜了解它们的分工，再点「发送网页请求」，看一个请求怎样穿过光纤、抵达服务器又返回。',
      steps: ['查看三座机柜的分工', '发送一次网页请求，看到往返延迟'],
      hint: '服务器是长期开机的计算机；数据中心要解决供电、散热与网络；光纤靠全反射把光限制在玻璃纤芯里长距离传输。',
    });
    this.readout = readoutGrid([]);
    this.statusEl = hintBox('点击机柜、地图面板或用户终端都可以查看对应的知识。');
    ui.setMissionReadout(null);
    const host = ui.getMissionControlsHost();
    host.appendChild(this.readout.el);
    host.appendChild(this.statusEl);
    host.appendChild(buttonRow([
      miniButton('发送网页请求', () => this.startRequest()),
      miniButton('查看海底光缆', () => this.showMap()),
      miniButton('重置', () => this.resetRackView()),
    ]));
    ui.setMissionReset(() => this.resetRackView());
    this.mode = 'rack';
    this.selectRack(0, true);
    app.audio.open();
  }

  onBlur(): void {
    this.readout = null;
    this.statusEl = null;
    this.requestT = 0;
    this.requestStage = -1;
    if (this.requestDot) this.requestDot.visible = false;
  }

  private resetRackView(): void {
    this.mode = 'rack';
    this.requestT = 0;
    this.requestStage = -1;
    this.requestDone = false;
    this.selectRack(0, false);
    this.ctx.app.audio.click();
  }

  private showMap(): void {
    this.mode = 'map';
    this.ctx.app.ui.setMissionStatus(
      '海底光缆把各大洲连在一起：光在细细的玻璃纤芯里不断全反射，速度快、损耗小、容量大。', 'info');
    this.syncAll();
  }

  private selectRack(index: number, silent: boolean): void {
    this.selected = index;
    this.mode = 'rack';
    this.visited.add(index);
    if (!silent) {
      this.ctx.app.audio.click();
      this.ctx.app.ui.setMissionStatus(`${this.racks[index].spec.name}：${this.racks[index].spec.role}`, 'info');
    }
    this.syncAll();
  }

  private startRequest(): void {
    if (this.requestT > 0) return;
    this.requestT = 0.0001;
    this.requestStage = -1;
    this.mode = 'request';
    this.ctx.app.audio.click();
    this.ctx.app.ui.setMissionStatus('请求已发出：数据正沿着光纤奔向数据中心……', 'info');
    this.syncAll();
  }

  private syncAll(): void {
    const ui = this.ctx.app.ui;
    const rack = this.racks[this.selected];
    if (this.readout) {
      this.readout.update([
        { label: '当前机柜', value: rack.spec.name, accent: true },
        { label: '运行状态', value: this.requestT > 0 ? '处理请求中' : '稳定在线' },
        { label: '请求延迟', value: this.requestDone ? '42 ms' : '—' },
        { label: '已查看机柜', value: `${this.visited.size}/3` },
      ]);
      ui.setMissionSteps([this.visited.size >= 3, this.requestDone]);
    }
    if (this.statusEl) {
      this.statusEl.innerHTML = this.mode === 'request'
        ? '请求正在数据中心的各台设备之间传递，屏幕会实时显示进度。'
        : '服务器昼夜不停地等待请求；光纤让数据以光速在大陆之间穿行。';
    }
    this.drawScreen();
  }

  onPointerDown(_e: PointerEvent, info: PointerInfo): boolean {
    if (!info.hit) return false;
    const rack = info.hit.object.userData.rack;
    if (typeof rack === 'number') {
      this.selectRack(rack, false);
      return true;
    }
    if (info.hit.object.userData.map === true) {
      this.showMap();
      return true;
    }
    if (info.hit.object.userData.fiber === true) {
      this.ctx.app.audio.click();
      this.ctx.app.ui.setMissionStatus(
        '光纤靠全反射传播光信号：纤芯的折射率比包层高，光在界面上不断反射，被牢牢限制在纤芯里前进。', 'info');
      return true;
    }
    return false;
  }

  update(dt: number, elapsed: number): void {
    this.ledClock += dt;
    const boost = this.requestT > 0 ? 2.4 : 1;
    for (const rack of this.racks) {
      rack.ledA.emissiveIntensity = 1.1 + Math.sin(this.ledClock * 5 * boost + rack.phase) * 0.9;
      rack.ledB.emissiveIntensity = 0.9 + Math.sin(this.ledClock * 1.7 * boost + rack.phase + 1) * 0.55;
    }
    const speedBoost = this.requestT > 0 ? 2.6 : 1;
    for (const fiber of this.fibers) {
      fiber.dots.forEach((dot, i) => {
        fiber.curve.getPointAt((elapsed * fiber.speed * speedBoost + fiber.offsets[i]) % 1, dot.position);
      });
    }
    if (this.requestT > 0) {
      this.requestT += dt;
      const t = this.requestT;
      const stage = t < 0.9 ? 0 : t < 1.9 ? 1 : t < 2.6 ? 2 : t < 3.2 ? 3 : 4;
      if (stage !== this.requestStage) {
        this.requestStage = stage;
        const messages = [
          '用户端把请求交给家庭路由器……',
          '光脉冲沿着光纤，飞向数据中心……',
          '服务器正在处理请求，把网页切成数据包……',
          '数据包沿原路返回用户端……',
        ];
        if (stage > 0 && stage < 4) {
          this.ctx.app.audio.step();
          this.ctx.app.ui.setMissionStatus(messages[stage - 1], 'info');
        }
        if (stage === 4) {
          this.requestDone = true;
          this.ctx.app.audio.step();
          this.ctx.app.ui.setMissionStatus('网页加载完成：一次普通请求往返约 42 毫秒。', 'good');
          this.ctx.app.ui.setMissionFeedback(
            '<b>网页是这样来的</b>请求穿过光纤抵达数据中心，服务器取出网页内容，切成数据包再送回你的手机。数据中心用冗余供电与散热保证服务器不停机，光纤则让数据以光速跨越大洲。',
            'good',
          );
          this.syncAll();
        }
        this.drawScreen();
      }
      if (this.requestDot && this.userCurve) {
        const visible = t > 0.55 && t < 3.3;
        this.requestDot.visible = visible;
        if (visible) {
          const outbound = t < 2.2;
          const u = outbound ? clamp((t - 0.55) / 1.2, 0, 1) : clamp(1 - (t - 2.4) / 0.8, 0, 1);
          this.userCurve.getPointAt(u, this.requestDot.position);
        }
      }
      if (this.requestT > 4.4) {
        this.requestT = 0;
        this.requestStage = -1;
        if (this.requestDot) this.requestDot.visible = false;
      }
    } else if (this.requestDot) {
      this.requestDot.visible = false;
    }
  }

  private drawScreen(): void {
    const screen = this.screen;
    const ctx = fillScreen(screen, '#040b18', true);
    const W = screen.canvas.width;
    const H = screen.canvas.height;
    const rack = this.racks[this.selected];
    if (this.mode === 'rack') {
      drawPanelFrame(ctx, W, H, ACCENT, '数据中心 / DATA CENTER');
      screenBadge(ctx, '在线', W - 24, 54, '#5fe0c2');
      ctx.textAlign = 'left';
      ctx.fillStyle = '#eaf4ff';
      ctx.font = `700 46px ${FONT_CN}`;
      ctx.fillText(rack.spec.name, 34, 132);
      ctx.fillStyle = CYAN_CSS;
      ctx.font = `500 24px ${FONT_MONO}`;
      ctx.fillText(rack.spec.tag, 34, 168);
      ctx.fillStyle = 'rgba(186, 214, 246, 0.92)';
      ctx.font = `400 28px ${FONT_CN}`;
      drawWrappedText(ctx, `${rack.spec.role}。${rack.spec.status}。`, 34, 224, W - 68, 42);
      rack.spec.details.forEach((detail, i) => {
        const y = 306 + i * 44;
        ctx.fillStyle = ACCENT;
        ctx.beginPath();
        ctx.arc(44, y - 9, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(220, 234, 250, 0.92)';
        ctx.font = `400 26px ${FONT_CN}`;
        ctx.fillText(detail, 66, y);
      });
      const barY = H - 96;
      ctx.fillStyle = 'rgba(140, 170, 210, 0.5)';
      ctx.font = `400 20px ${FONT_CN}`;
      ctx.fillText('负载', 34, barY);
      ctx.fillStyle = 'rgba(60, 90, 130, 0.5)';
      ctx.fillRect(92, barY - 16, 250, 14);
      ctx.fillStyle = '#5fe0c2';
      ctx.fillRect(92, barY - 16, 250 * rack.spec.load, 14);
      ctx.fillText(`温度 ${rack.spec.temp}°C`, 380, barY);
      ctx.fillStyle = 'rgba(130, 180, 240, 0.5)';
      ctx.fillText('点击其它机柜 · 点击上方地图查看海底光缆 · 可发送网页请求', 34, H - 30);
    } else if (this.mode === 'map') {
      drawPanelFrame(ctx, W, H, ACCENT, '全球网络 / GLOBAL FIBER');
      screenBadge(ctx, '海底光缆', W - 24, 54, '#f0c274');
      ctx.textAlign = 'left';
      ctx.fillStyle = '#eaf4ff';
      ctx.font = `700 44px ${FONT_CN}`;
      ctx.fillText('海底光缆：洲际互联网的主干道', 34, 132);
      ctx.fillStyle = 'rgba(186, 214, 246, 0.92)';
      ctx.font = `400 27px ${FONT_CN}`;
      drawWrappedText(ctx,
        '光在细细的玻璃纤芯里前进，遇到纤芯与包层的分界面就发生全反射，被牢牢限制在纤芯中。这样光信号可以低损耗地跑过整个大洋。',
        34, 194, W - 68, 42);
      [
        '光纤直径只有头发丝粗细，一束光纤能同时承载多个波长。',
        '海底光缆铺在几千米深的海底，是各大洲之间数据的主要通道。',
        '数据中心依靠冗余供电与制冷，让服务器可以昼夜不停机。',
      ].forEach((point, i) => {
        const y = 330 + i * 44;
        ctx.fillStyle = '#f0c274';
        ctx.beginPath();
        ctx.arc(44, y - 9, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(220, 234, 250, 0.92)';
        ctx.font = `400 25px ${FONT_CN}`;
        ctx.fillText(point, 66, y);
      });
      ctx.fillStyle = 'rgba(130, 180, 240, 0.5)';
      ctx.font = `400 20px ${FONT_CN}`;
      ctx.fillText('点击机柜可以查看服务器分工', 34, H - 30);
    } else {
      drawPanelFrame(ctx, W, H, ACCENT, '网页请求 / HTTP REQUEST');
      screenBadge(ctx, '进行中', W - 24, 54, '#8fd6ff');
      ctx.textAlign = 'left';
      ctx.fillStyle = '#eaf4ff';
      ctx.font = `700 40px ${FONT_CN}`;
      ctx.fillText('一次网页请求的旅程', 34, 126);
      ['用户端发出请求', '家庭路由器转发', '光纤传送至数据中心', '服务器处理并打包', '数据沿原路返回'].forEach((stage, i) => {
        const done = this.requestStage > i || this.requestDone;
        const active = this.requestStage === i;
        const y = 190 + i * 46;
        ctx.fillStyle = done ? '#5fe0c2' : active ? '#8fd6ff' : 'rgba(120, 150, 190, 0.4)';
        ctx.beginPath();
        ctx.arc(46, y - 9, 9, 0, Math.PI * 2);
        ctx.fill();
        if (done) {
          ctx.fillStyle = '#062016';
          ctx.font = `700 17px ${FONT_MONO}`;
          ctx.textAlign = 'center';
          ctx.fillText('✓', 46, y - 3);
          ctx.textAlign = 'left';
        }
        ctx.fillStyle = active || done ? '#eaf4ff' : 'rgba(170, 195, 225, 0.55)';
        ctx.font = `500 25px ${FONT_CN}`;
        ctx.fillText(stage, 72, y);
      });
      ctx.textAlign = 'right';
      ctx.fillStyle = this.requestDone ? '#5fe0c2' : 'rgba(200, 224, 250, 0.7)';
      ctx.font = `700 64px ${FONT_DISPLAY}`;
      ctx.fillText(this.requestDone ? '42 ms' : '···', W - 40, 330);
      ctx.fillStyle = 'rgba(140, 170, 210, 0.6)';
      ctx.font = `400 20px ${FONT_CN}`;
      ctx.fillText('往返延迟', W - 40, 362);
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(130, 180, 240, 0.5)';
      ctx.font = `400 20px ${FONT_CN}`;
      ctx.fillText('实际网络中的延迟受距离、线路与拥堵影响', 34, H - 30);
    }
    screen.markDirty();
  }

  debugSolve(): void {
    for (let i = 0; i < this.racks.length; i++) this.visited.add(i);
    this.selected = 0;
    this.mode = 'request';
    this.requestT = 0;
    this.requestStage = 4;
    this.requestDone = true;
    this.syncAll();
    this.drawScreen();
  }
}

/* ====================================================================== */
/* 4. 从 1G 到智能手机                                                      */
/* ====================================================================== */

interface PhoneSpec {
  name: string;
  years: string;
  genIndex: number;
  genLabel: string;
  pixels: string;
  net: string;
  can: string;
}

const PHONES: PhoneSpec[] = [
  { name: '砖头机', years: '1983 年', genIndex: 0, genLabel: '1G', pixels: '单色字符屏', net: '模拟语音网络', can: '只能打电话，机身重约 1 公斤，通话约 30 分钟。' },
  { name: '翻盖功能机', years: '1996 年', genIndex: 1, genLabel: '2G', pixels: '96 × 64 像素', net: 'GSM 数字网络', can: '打电话、发短信，还能玩贪吃蛇这样的小游戏。' },
  { name: '智能手机', years: '2007 年', genIndex: 2, genLabel: '3G / 4G / 5G', pixels: '320 × 480 起', net: '移动互联网', can: '整块多点触控屏，能拍照、上网、安装各种应用。' },
];

const GENS: { label: string; years: string; phone: number; title: string; net: string; desc: string }[] = [
  { label: '1G', years: '1980s', phone: 0, title: '1G · 模拟语音', net: '模拟信号', desc: '只能打电话。声音被转换成模拟电波传输，设备又大又重，通话时间很短。' },
  { label: '2G', years: '1991', phone: 1, title: '2G · 数字通信', net: 'GSM 数字网络', desc: '语音变成数字信号，手机第一次可以发短信，机身也小到能装进口袋。' },
  { label: '3G', years: '2001', phone: 2, title: '3G · 开始上网', net: '移动数据', desc: '手机可以浏览网页、收发邮件，移动互联网从此出现。' },
  { label: '4G', years: '2009', phone: 2, title: '4G · 移动宽带', net: '高速数据', desc: '网速大幅提升，看视频、直播、移动支付变成了日常。' },
  { label: '5G', years: '2019', phone: 2, title: '5G · 万物互联', net: '高速低延迟', desc: '更快的速度、更低的延迟，让自动驾驶与物联网成为可能。' },
];

/* 三台手机的屏幕绘制（画在 Canvas 上作为自发光贴图） */
function paintBrickFace(ctx: CanvasRenderingContext2D, active: boolean, sms: boolean): void {
  const w = 224;
  const h = 400;
  ctx.fillStyle = '#20262b';
  ctx.fillRect(0, 0, w, h);
  if (active) {
    ctx.strokeStyle = '#8fd6ff';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);
  }
  ctx.fillStyle = '#0c2016';
  ctx.fillRect(24, 30, w - 48, 104);
  ctx.fillStyle = '#7cf7a8';
  ctx.font = `600 20px ${FONT_MONO}`;
  ctx.textAlign = 'left';
  ctx.fillText(sms ? '短信 1 条' : '通话 00:07', 38, 72);
  ctx.font = `400 16px ${FONT_MONO}`;
  ctx.fillText(sms ? '来自：博物馆' : '信号 ▮▮▮', 38, 106);
  ctx.fillStyle = '#151a1e';
  ctx.fillRect(66, 14, w - 132, 10);
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];
  for (let i = 0; i < 12; i++) {
    const x = 30 + (i % 3) * 58;
    const y = 166 + Math.floor(i / 3) * 52;
    roundRect(ctx, x, y, 48, 40, 8);
    ctx.fillStyle = '#343c44';
    ctx.fill();
    ctx.strokeStyle = '#4a545e';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#e6eef5';
    ctx.font = `600 19px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(keys[i], x + 24, y + 21);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.font = `500 13px ${FONT_MONO}`;
  ctx.fillText('MOBILE 1983', w / 2, h - 14);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

function paintFlipKeypad(ctx: CanvasRenderingContext2D, active: boolean): void {
  const w = 176;
  const h = 224;
  ctx.fillStyle = '#20262b';
  ctx.fillRect(0, 0, w, h);
  if (active) {
    ctx.strokeStyle = '#8fd6ff';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);
  }
  for (let i = 0; i < 12; i++) {
    const x = 16 + (i % 3) * 48;
    const y = 56 + Math.floor(i / 3) * 38;
    roundRect(ctx, x, y, 42, 28, 8);
    ctx.fillStyle = '#3a424a';
    ctx.fill();
    ctx.fillStyle = '#dfe8f0';
    ctx.font = `600 14px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'][i], x + 21, y + 15);
  }
  roundRect(ctx, 52, 14, 72, 24, 12);
  ctx.fillStyle = '#59636d';
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  ctx.font = `500 11px ${FONT_MONO}`;
  ctx.fillText('MENU', 88, 26);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

function paintFlipScreen(ctx: CanvasRenderingContext2D, active: boolean, sms: boolean): void {
  const w = 176;
  const h = 208;
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#123a5c');
  bg.addColorStop(1, '#0b2238');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  if (active) {
    ctx.strokeStyle = '#8fd6ff';
    ctx.lineWidth = 5;
    ctx.strokeRect(2, 2, w - 4, h - 4);
  }
  ctx.fillStyle = '#8fd6ff';
  ctx.font = `500 15px ${FONT_MONO}`;
  ctx.textAlign = 'left';
  ctx.fillText('08:30', 16, 32);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.fillText('▮▮▮', w - 16, 32);
  if (sms) {
    roundRect(ctx, 20, 62, 110, 44, 12);
    ctx.fillStyle = '#eaf6ff';
    ctx.fill();
    ctx.fillStyle = '#16324a';
    ctx.font = `500 15px ${FONT_CN}`;
    ctx.textAlign = 'left';
    ctx.fillText('你好！我在博物馆', 30, 90);
    roundRect(ctx, 76, 118, 80, 40, 12);
    ctx.fillStyle = '#7cf7a8';
    ctx.fill();
    ctx.fillStyle = '#0b2218';
    ctx.fillText('收到啦！', 86, 143);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = `500 18px ${FONT_CN}`;
    ctx.textAlign = 'center';
    ctx.fillText('博物馆', w / 2, 100);
    ctx.font = `400 14px ${FONT_CN}`;
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.fillText('按 MENU 打开短信', w / 2, 128);
  }
  ctx.textAlign = 'left';
}

function paintSmartScreen(ctx: CanvasRenderingContext2D, active: boolean, sms: boolean): void {
  const w = 192;
  const h = 384;
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#0b2a4a');
  bg.addColorStop(0.55, '#135a86');
  bg.addColorStop(1, '#0a3d3a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  if (active) {
    ctx.strokeStyle = '#8fd6ff';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = `500 13px ${FONT_MONO}`;
  ctx.textAlign = 'left';
  ctx.fillText('09:41', 14, 26);
  ctx.textAlign = 'right';
  ctx.fillText('5G ▮', w - 14, 26);
  if (sms) {
    roundRect(ctx, 18, 60, 120, 40, 12);
    ctx.fillStyle = '#eaf6ff';
    ctx.fill();
    ctx.fillStyle = '#12324a';
    ctx.font = `500 14px ${FONT_CN}`;
    ctx.textAlign = 'left';
    ctx.fillText('你好！我在博物馆', 28, 85);
    roundRect(ctx, 74, 112, 100, 38, 12);
    ctx.fillStyle = '#7cf7a8';
    ctx.fill();
    ctx.fillStyle = '#0b2218';
    ctx.fillText('收到，马上到！', 84, 136);
    roundRect(ctx, 24, 176, 144, 30, 10);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fill();
    ctx.fillStyle = '#16324a';
    ctx.font = `500 12px ${FONT_CN}`;
    ctx.fillText('发一条消息…', 36, 196);
    return;
  }
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = `700 30px ${FONT_DISPLAY}`;
  ctx.textAlign = 'left';
  ctx.fillText('09:41', 16, 82);
  const colors = ['#5fe0c2', '#f0c274', '#7aa8ff', '#f58c8c', '#c8a6ff', '#8fd6ff', '#9fffc0', '#ffd28a', '#9fb8ff'];
  const icons = ['☎', '✉', '☀', '♪', '◎', '⚙', '▣', '✎', '⌂'];
  for (let i = 0; i < 9; i++) {
    const x = 18 + (i % 3) * 56;
    const y = 112 + Math.floor(i / 3) * 62;
    roundRect(ctx, x, y, 44, 44, 11);
    ctx.fillStyle = colors[i];
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.font = `600 18px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(icons[i], x + 22, y + 23);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  roundRect(ctx, 26, 316, 140, 44, 14);
  ctx.fill();
  for (let i = 0; i < 4; i++) {
    roundRect(ctx, 36 + i * 34, 326, 26, 26, 8);
    ctx.fillStyle = colors[i + 3];
    ctx.fill();
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

interface PhoneView {
  spec: PhoneSpec;
  group: THREE.Group;
  ringMat: THREE.MeshBasicMaterial;
  displays: { texture: THREE.CanvasTexture; draw: (active: boolean, sms: boolean) => void }[];
}

class MobileExhibit extends Exhibit {
  readonly id = 'mobile';
  readonly knowledgeId = 'mobile';
  readonly zone: ExhibitZone;
  readonly name = '从 1G 到智能手机';
  readonly years = '1973 年 — 今天';

  private phones: PhoneView[] = [];
  private selected = 0;
  private genIndex = 0;
  private mode: 'phone' | 'gen' = 'phone';
  private visited = new Set<number>();
  private smsSent = false;
  private smsT = 0;
  private readout: ReadoutHandle | null = null;
  private statusEl: HTMLElement | null = null;
  private screen = createScreenCanvas(1024, 520);
  private timeline = createCanvas(1400, 500);
  private bubble: THREE.Mesh | null = null;
  private bubbleMat: THREE.MeshBasicMaterial | null = null;

  constructor(zone: ExhibitZone) {
    super();
    this.zone = zone;
    this.promptVerb = '按 E 比较三代移动电话，看看 1G 怎么走到 5G';
    this.focusHint = '点击手机或时间轴查看细节 · 可以发一条短信 · 拖动环绕观察';
    this.interactRadius = 5.6;
    this.markerHeight = 2.1;
    this.markerLocalOffset.set(0, 0, 1.4);
  }

  protected build(_ctx: ExhibitContext): void {
    createPlinth(this.group, {
      w: 4.4, d: 1.5, h: 0.88, x: 0, z: 0,
      accent: ACCENT, title: '从 1G 到智能手机', subtitle: '把计算机装进口袋', labelWidth: 1.6,
    });

    // 信息墙：左侧是 1G→5G 时间轴，右侧是当前展品的信息屏
    const board = addGroup(this.group, [0, 2.24, -0.64]);
    box(board, 4.3, 1.42, 0.08, MAT.blackMetal, [0, 0, -0.05], [0, 0, 0], 'none');
    plane(board, 2.86, 1.02, new THREE.MeshBasicMaterial({ map: this.timeline.texture }), [-0.65, 0.02, 0], [0, 0, 0], 'none');
    const infoGroup = addGroup(board, [1.52, 0.02, 0.01], [0, -0.16, 0]);
    box(infoGroup, 1.14, 0.74, 0.05, MAT.charcoal, [0, 0, -0.03], [0, 0, 0], 'none');
    box(infoGroup, 1.04, 0.62, 0.012, MAT.screenOff, [0, 0, 0], [0, 0, 0], 'none');
    textPlane(infoGroup, this.screen.texture, 0.98, 0.5, [0, 0, 0.014], [0, 0, 0], false);
    box(board, 4.2, 0.018, 0.04, new THREE.MeshBasicMaterial({ color: 0x3f6fb8 }), [0, -0.7, 0.03], [0, 0, 0], 'none');
    for (const sx of [-1.95, 1.95]) box(this.group, 0.06, 0.7, 0.06, MAT.steelDark, [sx, 1.2, -0.64], [0, 0, 0], 'none');
    const timelinePick = new THREE.Mesh(new THREE.PlaneGeometry(2.86, 1.02), new THREE.MeshBasicMaterial({ visible: false }));
    timelinePick.position.set(-0.65, 2.26, -0.58);
    timelinePick.userData.timeline = true;
    this.group.add(timelinePick);
    this.pick(timelinePick);

    // 三台手机
    PHONES.forEach((spec, i) => {
      const x = -1.4 + i * 1.4;
      const base = addGroup(this.group, [x, 0.9, 0]);
      box(base, 0.4, 0.06, 0.32, MAT.blackMetal, [0, 0.03, 0]);
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.52), new THREE.MeshPhysicalMaterial({
        color: 0xcfe3ef, transparent: true, opacity: 0.12, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false,
      }));
      glass.position.set(0, 0.3, -0.13);
      base.add(glass);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x8fd6ff, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.01, 8, 40), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.005;
      base.add(ring);

      const group = addGroup(this.group, [x, 1.2, 0.02]);
      const displays: PhoneView['displays'] = [];
      const addDisplay = (
        width: number, height: number,
        paint: (c: CanvasRenderingContext2D, active: boolean, sms: boolean) => void,
      ): THREE.CanvasTexture => {
        const cv = createCanvas(width, height);
        const draw = (active: boolean, sms: boolean) => {
          paint(cv.ctx, active, sms);
          cv.texture.needsUpdate = true;
        };
        draw(false, false);
        displays.push({ texture: cv.texture, draw });
        return cv.texture;
      };
      if (i === 0) {
        group.rotation.x = -0.18;
        box(group, 0.32, 0.56, 0.11, MAT.blackPlastic, [0, 0, 0]);
        box(group, 0.3, 0.05, 0.05, MAT.charcoal, [0, 0.26, -0.02]);
        cyl(group, 0.011, 0.011, 0.3, MAT.steelDark, [0.12, 0.44, 0], 6, [0, 0, 0], 'none');
        const tex = addDisplay(224, 400, paintBrickFace);
        plane(group, 0.28, 0.5, new THREE.MeshBasicMaterial({ map: tex }), [0, 0, 0.057], [0, 0, 0], 'none');
        group.position.y = 1.24;
      } else if (i === 1) {
        group.position.y = 1.16;
        box(group, 0.22, 0.26, 0.1, MAT.blackPlastic, [0, -0.13, 0]);
        cyl(group, 0.026, 0.026, 0.2, MAT.steelDark, [0, 0.01, 0], 10, [0, 0, Math.PI / 2], 'none');
        const keypadTex = addDisplay(176, 224, paintFlipKeypad);
        plane(group, 0.2, 0.24, new THREE.MeshBasicMaterial({ map: keypadTex }), [0, -0.13, 0.052], [0, 0, 0], 'none');
        const upper = addGroup(group, [0, 0.02, -0.04], [-0.28, 0, 0]);
        box(upper, 0.22, 0.26, 0.05, MAT.blackPlastic, [0, 0.13, 0]);
        const innerTex = addDisplay(176, 208, paintFlipScreen);
        plane(upper, 0.19, 0.22, new THREE.MeshBasicMaterial({ map: innerTex }), [0, 0.13, 0.027], [0, 0, 0], 'none');
      } else {
        group.rotation.x = -0.12;
        group.add(new THREE.Mesh(roundedBoxGeometry(0.3, 0.6, 0.035, 0.035), MAT.blackMetal));
        const tex = addDisplay(192, 384, paintSmartScreen);
        plane(group, 0.26, 0.52, new THREE.MeshBasicMaterial({ map: tex }), [0, 0.02, 0.019], [0, 0, 0], 'none');
        const home = new THREE.Mesh(new THREE.CircleGeometry(0.016, 16), MAT.steel);
        home.position.set(0, -0.265, 0.019);
        group.add(home);
        cyl(group, 0.008, 0.008, 0.03, MAT.blackMetal, [-0.1, 0.27, 0], 8, [0, 0, Math.PI / 2], 'none');
      }
      textPlane(this.group, tagTexture(spec.name, `${spec.years} · ${spec.genLabel}`, CYAN_CSS), 0.66, 0.228,
        [x, 0.9, 0.44], [-Math.PI / 2, 0, 0], true);
      // 不可见命中盒：手机是 3D 点击目标
      const hit = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.72, 0.3), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.set(x, 1.2, 0.02);
      hit.userData.phone = i;
      this.group.add(hit);
      this.pick(hit);
      this.phones.push({ spec, group, ringMat, displays });
    });

    // 短信气泡
    const bubbleCv = createCanvas(256, 128);
    bubbleCv.ctx.clearRect(0, 0, 256, 128);
    roundRect(bubbleCv.ctx, 8, 8, 240, 84, 18);
    bubbleCv.ctx.fillStyle = 'rgba(10, 26, 44, 0.94)';
    bubbleCv.ctx.fill();
    bubbleCv.ctx.strokeStyle = CYAN_CSS;
    bubbleCv.ctx.lineWidth = 3;
    bubbleCv.ctx.stroke();
    bubbleCv.ctx.fillStyle = '#eaf6ff';
    bubbleCv.ctx.font = `500 26px ${FONT_CN}`;
    bubbleCv.ctx.textAlign = 'center';
    bubbleCv.ctx.textBaseline = 'middle';
    bubbleCv.ctx.fillText('你好！我在博物馆', 128, 50);
    bubbleCv.ctx.beginPath();
    bubbleCv.ctx.moveTo(96, 92);
    bubbleCv.ctx.lineTo(112, 116);
    bubbleCv.ctx.lineTo(128, 92);
    bubbleCv.ctx.closePath();
    bubbleCv.ctx.fillStyle = 'rgba(10, 26, 44, 0.94)';
    bubbleCv.ctx.fill();
    bubbleCv.texture.needsUpdate = true;
    this.bubbleMat = new THREE.MeshBasicMaterial({ map: bubbleCv.texture, transparent: true, opacity: 0, depthWrite: false });
    this.bubble = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.23), this.bubbleMat);
    this.bubble.visible = false;
    this.group.add(this.bubble);

    this.drawTimeline();
    this.drawScreen();
  }

  onFocus(): void {
    const app = this.ctx.app;
    const ui = app.ui;
    ui.beginExperiment({
      title: '从 1G 到 5G：移动电话进化史',
      objective:
        '移动电话把通信和计算装进了口袋。依次点击三台手机，看看它们的年代、屏幕与能做的事情；再在时间轴上切换 1G 到 5G，比较移动网络的变化。',
      steps: ['观察 1983 年的砖头机', '观察 1996 年的翻盖功能机', '观察 2007 年后的智能手机'],
      hint: '注意观察三台手机的屏幕：从只能显示数字，到能看彩色图标；再看网络制式，从只能打电话到可以高速上网。',
    });
    this.readout = readoutGrid([]);
    this.statusEl = hintBox('点击任意一台手机，或在下面切换 1G 到 5G 世代。');
    ui.setMissionReadout(null);
    const host = ui.getMissionControlsHost();
    host.appendChild(this.readout.el);
    host.appendChild(this.statusEl);
    const genRow = document.createElement('div');
    genRow.className = 'control-btn-row';
    GENS.forEach((gen, i) => genRow.appendChild(miniButton(gen.label, () => this.selectGen(i))));
    host.appendChild(genRow);
    host.appendChild(buttonRow([
      miniButton('给手机发一条短信', () => this.sendSms()),
      miniButton('重置', () => this.resetMobile()),
    ]));
    ui.setMissionReset(() => this.resetMobile());
    this.selectPhone(0, true);
    app.audio.open();
  }

  onBlur(): void {
    this.readout = null;
    this.statusEl = null;
    this.smsT = 0;
    if (this.bubble) this.bubble.visible = false;
    if (this.bubbleMat) this.bubbleMat.opacity = 0;
  }

  private resetMobile(): void {
    this.visited.clear();
    this.genIndex = 0;
    this.mode = 'phone';
    this.smsSent = false;
    this.smsT = 0;
    this.selected = 0;
    if (this.bubble) this.bubble.visible = false;
    this.ctx.app.audio.click();
    this.repaintPhones();
    this.syncAll();
  }

  private selectPhone(index: number, silent = false): void {
    this.selected = index;
    this.mode = 'phone';
    this.genIndex = PHONES[index].genIndex;
    this.visited.add(index);
    if (!silent) {
      this.ctx.app.audio.click();
      this.ctx.app.ui.setMissionStatus(
        `${PHONES[index].name}（${PHONES[index].years}）：${PHONES[index].net}，${PHONES[index].can}`, 'info');
    }
    this.repaintPhones();
    this.drawTimeline();
    this.syncAll();
  }

  private selectGen(index: number): void {
    this.genIndex = index;
    this.mode = 'gen';
    const gen = GENS[index];
    this.selected = gen.phone;
    this.ctx.app.audio.click();
    this.ctx.app.ui.setMissionStatus(`${gen.title}：${gen.desc}`, 'info');
    this.repaintPhones();
    this.drawTimeline();
    this.syncAll();
  }

  private sendSms(): void {
    this.smsSent = true;
    this.smsT = 0.001;
    this.ctx.app.audio.step();
    this.ctx.app.ui.setMissionStatus('短信已发出：看手机屏幕上弹出的气泡，再把它发回去试试。', 'good');
    this.repaintPhones();
    if (this.bubble && this.bubbleMat) {
      this.bubble.visible = true;
      this.bubble.position.set(this.phones[this.selected].group.position.x, 1.75, 0.35);
      this.bubbleMat.opacity = 1;
    }
  }

  private repaintPhones(): void {
    this.phones.forEach((phone, i) => {
      for (const display of phone.displays) display.draw(i === this.selected, this.smsSent);
    });
  }

  private syncAll(): void {
    const ui = this.ctx.app.ui;
    const phone = this.phones[this.selected];
    if (this.readout) {
      this.readout.update([
        { label: '当前展品', value: this.mode === 'phone' ? phone.spec.name : GENS[this.genIndex].label, accent: true },
        { label: '屏幕', value: phone.spec.pixels },
        { label: '网络制式', value: phone.spec.net },
        { label: '已观察', value: `${this.visited.size}/3` },
      ]);
      ui.setMissionSteps([this.visited.has(0), this.visited.has(1), this.visited.has(2)]);
    }
    if (this.statusEl) {
      this.statusEl.innerHTML = this.smsSent
        ? '短信气泡出现在手机屏幕上。移动网络的每一代升级，都会带来新的使用方式。'
        : '手机是一台能装进口袋的计算机：它靠无线电波连接附近的基站，再接入更大的网络。';
    }
    this.drawScreen();
  }

  private drawTimeline(): void {
    const { ctx, canvas, texture } = this.timeline;
    const w = canvas.width;
    const h = canvas.height;
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, 'rgba(63, 111, 184, 0.12)');
    grad.addColorStop(1, 'rgba(63, 111, 184, 0.02)');
    ctx.fillStyle = '#050d1a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#8fd6ff';
    ctx.font = `600 34px ${FONT_CN}`;
    ctx.textAlign = 'left';
    ctx.fillText('移动通信世代 · 1G → 5G', 40, 58);
    ctx.fillStyle = 'rgba(150, 190, 240, 0.55)';
    ctx.font = `400 20px ${FONT_MONO}`;
    ctx.fillText('MOBILE GENERATIONS', 40, 92);
    const left = 80;
    const right = w - 80;
    const y = 230;
    ctx.strokeStyle = 'rgba(120, 170, 235, 0.35)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();
    GENS.forEach((gen, i) => {
      const x = left + ((right - left) * i) / (GENS.length - 1);
      const active = i === this.genIndex;
      ctx.beginPath();
      ctx.arc(x, y, active ? 26 : 14, 0, Math.PI * 2);
      ctx.fillStyle = active ? '#8fd6ff' : 'rgba(80, 120, 170, 0.8)';
      ctx.fill();
      if (active) {
        ctx.beginPath();
        ctx.arc(x, y, 36, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(143, 214, 255, 0.55)';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.textAlign = 'center';
      ctx.fillStyle = active ? '#ffffff' : 'rgba(210, 230, 250, 0.8)';
      ctx.font = `700 34px ${FONT_DISPLAY}`;
      ctx.fillText(gen.label, x, y - 58);
      ctx.fillStyle = active ? '#f0c274' : 'rgba(160, 190, 225, 0.6)';
      ctx.font = `500 22px ${FONT_MONO}`;
      ctx.fillText(gen.years, x, y + 74);
      ctx.fillStyle = 'rgba(190, 214, 244, 0.62)';
      ctx.font = `400 20px ${FONT_CN}`;
      ctx.fillText(gen.title.split(' · ')[1] ?? '', x, y + 108);
      if (i < GENS.length - 1) {
        ctx.fillStyle = 'rgba(120, 170, 235, 0.3)';
        ctx.font = `500 20px ${FONT_MONO}`;
        ctx.textAlign = 'left';
        ctx.fillText('→', x + 20, y + 7);
      }
    });
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(140, 170, 210, 0.55)';
    ctx.font = `400 18px ${FONT_CN}`;
    ctx.fillText('点击时间轴上的世代，或点击下方手机，查看每个时代能做什么', 40, h - 26);
    texture.needsUpdate = true;
  }

  private drawScreen(): void {
    const screen = this.screen;
    const ctx = fillScreen(screen, '#040b18', true);
    const W = screen.canvas.width;
    const H = screen.canvas.height;
    drawPanelFrame(ctx, W, H, ACCENT, '移动计算 / MOBILE COMPUTING');
    ctx.textAlign = 'left';
    if (this.mode === 'phone') {
      const phone = PHONES[this.selected];
      screenBadge(ctx, phone.genLabel, W - 24, 54, '#8fd6ff');
      ctx.fillStyle = '#eaf4ff';
      ctx.font = `700 48px ${FONT_CN}`;
      ctx.fillText(phone.name, 34, 136);
      ctx.fillStyle = '#f0c274';
      ctx.font = `600 30px ${FONT_DISPLAY}`;
      ctx.fillText(phone.years, 34, 180);
      [['网络制式', phone.net], ['屏幕', phone.pixels], ['能做什么', phone.can]].forEach((row, i) => {
        const y = 250 + i * 70;
        ctx.fillStyle = 'rgba(150, 185, 230, 0.55)';
        ctx.font = `500 24px ${FONT_CN}`;
        ctx.fillText(row[0], 34, y);
        ctx.fillStyle = 'rgba(226, 238, 252, 0.92)';
        ctx.font = `400 27px ${FONT_CN}`;
        if (i === 2) drawWrappedText(ctx, row[1], 170, y, W - 210, 36);
        else ctx.fillText(row[1], 170, y);
      });
      ctx.fillStyle = 'rgba(140, 175, 220, 0.55)';
      ctx.font = `400 21px ${FONT_CN}`;
      ctx.fillText('手机 = 计算 + 通信 + 屏幕 + 电池，全都装进口袋', 34, H - 34);
    } else {
      const gen = GENS[this.genIndex];
      screenBadge(ctx, gen.label, W - 24, 54, '#f0c274');
      ctx.fillStyle = '#eaf4ff';
      ctx.font = `700 46px ${FONT_CN}`;
      ctx.fillText(gen.title, 34, 136);
      ctx.fillStyle = '#f0c274';
      ctx.font = `600 28px ${FONT_DISPLAY}`;
      ctx.fillText(`${gen.years} · ${gen.net}`, 34, 178);
      ctx.fillStyle = 'rgba(208, 226, 246, 0.92)';
      ctx.font = `400 28px ${FONT_CN}`;
      drawWrappedText(ctx, gen.desc, 34, 238, W - 68, 44);
      ctx.fillStyle = '#8fd6ff';
      ctx.font = `600 24px ${FONT_CN}`;
      ctx.fillText('这个世代的代表手机', 34, 372);
      ctx.fillStyle = 'rgba(226, 238, 252, 0.92)';
      ctx.font = `400 26px ${FONT_CN}`;
      ctx.fillText(`${PHONES[gen.phone].name}（${PHONES[gen.phone].years}）`, 34, 410);
      ctx.fillStyle = 'rgba(140, 175, 220, 0.55)';
      ctx.font = `400 21px ${FONT_CN}`;
      ctx.fillText('每一代移动网络，都让「随身计算」多做一件事', 34, H - 34);
    }
    screen.markDirty();
  }

  onPointerDown(_e: PointerEvent, info: PointerInfo): boolean {
    if (!info.hit) return false;
    const obj = info.hit.object;
    const phoneIdx = obj.userData.phone;
    if (typeof phoneIdx === 'number') {
      this.selectPhone(phoneIdx);
      return true;
    }
    if (obj.userData.timeline === true) {
      const uv = info.hit.uv;
      this.selectGen(uv ? clamp(Math.floor(uv.x * GENS.length), 0, GENS.length - 1) : 0);
      return true;
    }
    let target: THREE.Object3D | null = obj;
    while (target && !this.phones.some((p) => p.group === target)) target = target.parent;
    const idx = this.phones.findIndex((p) => p.group === target);
    if (idx >= 0) {
      this.selectPhone(idx);
      return true;
    }
    return false;
  }

  update(dt: number): void {
    this.phones.forEach((phone, i) => {
      const active = i === this.selected;
      phone.group.scale.setScalar(approach(phone.group.scale.x, active ? 1.06 : 1, 8, dt));
      phone.ringMat.opacity = approach(phone.ringMat.opacity, active ? 0.8 : 0.2, 8, dt);
    });
    if (this.bubble && this.bubbleMat && this.bubble.visible) {
      this.smsT += dt;
      const p = clamp(this.smsT / 1.8, 0, 1);
      this.bubble.position.y = 1.75 + p * 0.4;
      this.bubbleMat.opacity = 1 - p;
      if (p >= 1) this.bubble.visible = false;
    }
  }

  debugSolve(): void {
    for (let i = 0; i < this.phones.length; i++) this.visited.add(i);
    this.selected = 2;
    this.mode = 'gen';
    this.genIndex = 4;
    this.repaintPhones();
    this.drawTimeline();
    this.syncAll();
  }
}

/* ====================================================================== */
/* 全球互联网地图贴图（服务器与光纤展区的监控墙）                            */
/* ====================================================================== */

function makeWorldMapTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const { ctx, texture } = createCanvas(w, h);
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#06101f');
  bg.addColorStop(1, '#040a14');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(80, 130, 200, 0.14)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= w; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y <= h; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  const px = (nx: number) => nx * w;
  const py = (ny: number) => 92 + ny * 330;
  const continents: number[][][] = [
    [[0.06, 0.2], [0.14, 0.1], [0.24, 0.14], [0.29, 0.24], [0.25, 0.36], [0.18, 0.4], [0.1, 0.32]],
    [[0.24, 0.46], [0.31, 0.44], [0.34, 0.56], [0.3, 0.7], [0.25, 0.8], [0.21, 0.64], [0.2, 0.52]],
    [[0.44, 0.16], [0.5, 0.1], [0.57, 0.14], [0.56, 0.22], [0.5, 0.28], [0.44, 0.26], [0.41, 0.2]],
    [[0.44, 0.32], [0.52, 0.3], [0.57, 0.4], [0.54, 0.54], [0.48, 0.66], [0.43, 0.54], [0.4, 0.4]],
    [[0.56, 0.1], [0.72, 0.06], [0.84, 0.14], [0.88, 0.26], [0.82, 0.36], [0.7, 0.38], [0.62, 0.3], [0.55, 0.2]],
    [[0.8, 0.62], [0.88, 0.58], [0.93, 0.66], [0.88, 0.76], [0.8, 0.74], [0.76, 0.66]],
  ];
  for (const poly of continents) {
    ctx.beginPath();
    poly.forEach(([nx, ny], i) => {
      if (i === 0) ctx.moveTo(px(nx), py(ny));
      else ctx.lineTo(px(nx), py(ny));
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(54, 104, 168, 0.28)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(120, 190, 255, 0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  const arcs: [number, number, number, number][] = [
    [0.18, 0.3, 0.47, 0.2], [0.47, 0.2, 0.76, 0.28], [0.76, 0.28, 0.86, 0.66],
    [0.3, 0.56, 0.47, 0.3], [0.47, 0.3, 0.52, 0.58], [0.52, 0.58, 0.82, 0.5],
  ];
  ctx.strokeStyle = 'rgba(143, 214, 255, 0.7)';
  ctx.lineWidth = 2.4;
  for (const [x1, y1, x2, y2] of arcs) {
    const ax = px(x1);
    const ay = py(y1);
    const bx = px(x2);
    const by = py(y2);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 - 38, bx, by);
    ctx.stroke();
  }

  const cities: [string, number, number][] = [
    ['纽约', 0.2, 0.28], ['伦敦', 0.47, 0.19], ['上海', 0.75, 0.31], ['新加坡', 0.72, 0.5],
    ['悉尼', 0.85, 0.7], ['洛杉矶', 0.12, 0.3], ['孟买', 0.62, 0.44], ['开普敦', 0.51, 0.68],
  ];
  cities.forEach(([name, nx, ny]) => {
    const x = px(nx);
    const y = py(ny);
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#f0c274';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(240, 194, 116, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(214, 232, 250, 0.8)';
    ctx.font = `500 17px ${FONT_CN}`;
    ctx.textAlign = 'center';
    ctx.fillText(name, x, y - 16);
  });

  ctx.textAlign = 'left';
  ctx.fillStyle = '#8fd6ff';
  ctx.font = `600 26px ${FONT_CN}`;
  ctx.fillText('全球互联网地图', 26, 40);
  ctx.fillStyle = 'rgba(143, 214, 255, 0.6)';
  ctx.font = `400 16px ${FONT_MONO}`;
  ctx.fillText('GLOBAL INTERNET · SUBMARINE CABLES', 26, 64);
  ctx.fillStyle = 'rgba(160, 190, 225, 0.5)';
  ctx.font = `400 17px ${FONT_CN}`;
  ctx.textAlign = 'right';
  ctx.fillText('光在玻璃纤芯中反复全反射，跨越大洋把数据中心连在一起', w - 26, h - 22);
  ctx.textAlign = 'left';
  texture.needsUpdate = true;
  return texture;
}

/* ====================================================================== */
/* 展区搭建                                                               */
/* ====================================================================== */

export function buildZoneInternet(app: MuseumApp): void {
  const zone = ZONE_BY_ID.internet;
  const b = new ZoneBuilder(app, zone);

  // 1. 主展项：3D 网络拓扑（悬空节点 + 数据包转发任务）
  const network = new NetworkTopologyExhibit(zone);
  b.addExhibit(network, {
    pos: [0, 30.4], ry: Math.PI,
    focusPos: [0, 3.05, 25.6], focusTarget: [0, 2.5, 30.2],
    fov: 60, orbit: true, interactRadius: 6.8, markerHeight: 2.0,
  });
  b.addCollider(0, 30.4, 2.0, 1.0);

  // 2. 数据包与协议分层
  const packet = new PacketExhibit(zone);
  b.addExhibit(packet, {
    pos: [-8.3, 27.2], ry: Math.PI,
    focusPos: [-5.8, 2.3, 25.6], focusTarget: [-8.1, 1.45, 27.1],
    fov: 54, orbit: true, interactRadius: 5.2, markerHeight: 1.9,
  });
  b.addCollider(-8.3, 27.2, 1.9, 0.85);

  // 3. 服务器与光纤
  const server = new ServerFiberExhibit(zone);
  b.addExhibit(server, {
    pos: [8.6, 27.7], ry: Math.PI,
    focusPos: [8.6, 2.62, 24.6], focusTarget: [8.6, 2.25, 27.6],
    fov: 58, orbit: true, interactRadius: 6.4, markerHeight: 2.6,
  });
  b.addCollider(8.6, 27.7, 2.0, 1.05);

  // 4. 从 1G 到智能手机
  const mobile = new MobileExhibit(zone);
  b.addExhibit(mobile, {
    pos: [-8.2, 23.2], ry: Math.PI,
    focusPos: [-8.2, 2.35, 19.2], focusTarget: [-8.2, 1.55, 23.15],
    fov: 58, orbit: true, interactRadius: 5.6, markerHeight: 2.1,
  });
  b.addCollider(-8.6, 23.2, 2.65, 0.85);

  // ---------------- 展区装饰 ----------------

  createInfoStand(b.group, {
    x: -4.6, z: 20.8, ry: Math.PI + 0.3, width: 1.05,
    title: '互联网与移动计算',
    body: '你发出的每条消息都会被拆成小小的数据包，在路由器与光纤之间穿梭。先把数据包送出你的电脑，再看看它是怎样被拆包、封装，最后装进一台智能手机。',
    accent: ACCENT,
  });
  b.addCircleCollider(-4.6, 20.8, 0.5);

  createBench(b.group, { x: 4.8, z: 21.6, ry: 0.15, length: 2.4 });
  b.addCollider(4.8, 21.6, 1.3, 0.42);

  // 地面重点圆环
  ([
    [0, 30.4, 2.65],
    [-8.3, 27.2, 2.05],
    [8.6, 27.7, 2.35],
    [-8.2, 23.2, 2.55],
  ] as [number, number, number][]).forEach(([x, z, r]) => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.05, 64), new THREE.MeshBasicMaterial({
      color: 0x7fb8ff, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false,
    }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.018, z);
    b.group.add(ring);
  });

  // 地面数据像素装饰（入口走廊）
  const pixelGeo = new THREE.PlaneGeometry(0.16, 0.16);
  const pixelMat = new THREE.MeshBasicMaterial({
    color: 0x5fb4ff, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide,
  });
  for (let i = 0; i < 22; i++) {
    const a = i * 2.3999632;
    const r = 0.7 + (i % 6) * 0.62;
    const pixel = new THREE.Mesh(pixelGeo, pixelMat);
    pixel.rotation.x = -Math.PI / 2;
    pixel.rotation.z = a;
    pixel.position.set(Math.cos(a) * r, 0.014, 22.2 + Math.sin(a) * r * 0.9);
    pixel.scale.setScalar(0.55 + (i % 4) * 0.22);
    b.group.add(pixel);
  }

  // 后墙年份字幅
  const banner = createCanvas(1536, 320);
  const bctx = banner.ctx;
  bctx.clearRect(0, 0, 1536, 320);
  bctx.textAlign = 'center';
  bctx.fillStyle = 'rgba(143, 214, 255, 0.88)';
  bctx.font = `600 118px ${FONT_MONO}`;
  bctx.fillText('1969 — 2025', 768, 158);
  bctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
  bctx.font = `400 40px ${FONT_CN}`;
  bctx.fillText('从四个节点的 ARPANET，到装进口袋的移动互联网', 768, 232);
  bctx.fillStyle = 'rgba(143, 214, 255, 0.35)';
  bctx.font = `500 30px ${FONT_MONO}`;
  bctx.fillText('ROUTER · PACKET · FIBER · 5G', 768, 284);
  banner.texture.needsUpdate = true;
  const wallLabel = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 1.08), new THREE.MeshBasicMaterial({
    map: banner.texture, transparent: true, depthWrite: false,
  }));
  wallLabel.position.set(0, 6.75, 33.05);
  wallLabel.rotation.y = Math.PI;
  b.group.add(wallLabel);
}
