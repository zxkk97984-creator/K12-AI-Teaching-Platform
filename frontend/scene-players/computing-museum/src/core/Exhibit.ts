import * as THREE from 'three';
import type { ExhibitZone } from '../world/layout';
import type { MuseumApp } from '../app';

export interface FocusPose {
  /** 世界坐标相机位置 */
  pos: THREE.Vector3;
  /** 世界坐标观察目标 */
  target: THREE.Vector3;
  fov?: number;
  /** 是否允许在聚焦模式下拖动环绕观察 */
  orbit?: boolean;
  orbitYawLimit?: number;
  orbitPitchMin?: number;
  orbitPitchMax?: number;
  minDistance?: number;
  maxDistance?: number;
}

export interface ExhibitContext {
  app: MuseumApp;
  zone: ExhibitZone;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
}

export interface PointerInfo {
  ndc: THREE.Vector2;
  raycaster: THREE.Raycaster;
  /** 当前指针命中的交互物体（可能为 null） */
  hit: THREE.Intersection | null;
}

export interface ExhibitDemonstration {
  wait(seconds: number): Promise<void>;
  waitUntil(condition: () => boolean): Promise<void>;
  narrate(text: string, minimumSeconds?: number): Promise<void>;
  restore(action: () => void): void;
}

/**
 * 3D 展品基类。
 *
 * 生命周期：
 *   init(ctx) -> build() 一次
 *   onFocus() / onBlur() 每次进入/退出互动时调用（必须可重复调用且状态干净）
 *   update(dt, elapsed) 每帧（仅在场景加载后、无论是否聚焦都会调用）
 *   onPointerDown/Move/Up 仅在聚焦互动期间收到
 */
export abstract class Exhibit {
  abstract readonly id: string;
  abstract readonly knowledgeId: string;
  abstract readonly zone: ExhibitZone;
  abstract readonly name: string;
  abstract readonly years: string;

  /** 聚焦相机位姿（世界坐标），由 ZoneBuilder 在放置时计算 */
  focusPose!: FocusPose;

  readonly group = new THREE.Group();
  /** 明确指定可被射线拾取的物体；为空时使用整个 group */
  readonly pickables: THREE.Object3D[] = [];
  /** 靠近交互半径（米） */
  interactRadius = 5.4;
  /** 交互提示文案 */
  promptVerb = '按 E 查看展品并动手实验';
  /** 交互标记悬浮高度 */
  markerHeight = 2.4;
  /** 交互标记在展品局部坐标中的锚点（用于大体量展品） */
  markerLocalOffset = new THREE.Vector3(0, 0, 0);
  /** 聚焦界面左下角的操作提示 */
  focusHint = '拖动可旋转观察 · 滚轮缩放 · 按 Esc 结束互动';
  /** 非馆藏展品（时间轴、挑战台）可自定义知识讲解内容 */
  customKnowledge: { title?: string; lead: string; points: string[] } | null = null;
  /** 进入展品时小智朗读的具体操作提示 */
  guideAction = '';
  /** 该展品的主要操作方式，用于显示操作图标 */
  guideInput: 'click' | 'drag' | 'slider' | 'type' | 'look' | 'buttons' = 'click';
  /** “帮我完成”按钮：默认退化为 debugSolve */
  assist?(): void | Promise<void>;
  demonstrate?(demo: ExhibitDemonstration): Promise<void>;

  protected ctx!: ExhibitContext;
  /** 是否处于聚焦互动状态 */
  active = false;
  /** 最近一次交互是否由点击触发（用于区分提示） */
  hovered: THREE.Intersection | null = null;
  /** 首次启动时构建完成 */
  protected built = false;
  /** 由交互管理器注入的轻量标记对象 */
  marker: THREE.Group | null = null;

  init(ctx: ExhibitContext): void {
    this.ctx = ctx;
    this.group.name = `exhibit:${this.id}`;
    this.build(ctx);
    this.group.updateMatrixWorld(true);
    this.built = true;
  }

  protected abstract build(ctx: ExhibitContext): void;

  worldPosition(): THREE.Vector3 {
    return this.group.getWorldPosition(new THREE.Vector3());
  }

  /** 把某个子物体加入拾取列表 */
  protected pick(obj: THREE.Object3D): void {
    this.pickables.push(obj);
  }

  /* ---------- 可覆盖的交互回调 ---------- */

  onFocus(): void {
    /* 默认无操作 */
  }

  onBlur(): void {
    /* 默认无操作 */
  }

  update(_dt: number, _elapsed: number): void {
    /* 默认无操作 */
  }

  onPointerDown(_e: PointerEvent, _info: PointerInfo): boolean {
    return false;
  }

  onPointerMove(_e: PointerEvent, _info: PointerInfo): void {
    /* 默认无操作 */
  }

  onPointerUp(_e: PointerEvent, _info: PointerInfo): void {
    /* 默认无操作 */
  }

  onWheel(_e: WheelEvent): boolean {
    return false;
  }

  onKeyDown(_e: KeyboardEvent): boolean {
    return false;
  }

  onKeyUp(_e: KeyboardEvent): void {
    /* 默认无操作 */
  }

  onHover(_hit: THREE.Intersection | null): void {
    /* 默认无操作 */
  }

  /** 交互结束后的资源清理（由子类覆盖） */
  dispose(): void {
    /* 默认无操作 */
  }

  /** 调试自动通关（仅自测使用） */
  debugSolve?(): void | Promise<void>;
}
