import * as THREE from 'three';
import { Engine, type QualityPreference } from './core/Engine';
import { CollisionWorld } from './core/Collision';
import { ProgressManager, type ProgressEvent } from './core/ProgressManager';
import { AudioManager } from './core/AudioManager';
import { Narrator } from './core/Narrator';
import { GuideManager } from './core/GuideManager';
import { CinematicTour } from './core/CinematicTour';
import { PlayerController } from './core/PlayerController';
import { FocusController } from './core/FocusController';
import { InteractionManager } from './core/InteractionManager';
import { TweenManager } from './core/tween';
import type { Exhibit } from './core/Exhibit';
import { MuseumEnvironment } from './world/museum';
import {
  ZONES,
  ZONE_BY_ID,
  zoneAtPosition,
  zoneLocalToWorld,
  type ZoneInfo,
} from './world/layout';
import type { TierLevel, ZoneId } from './content/types';
import { KNOWLEDGE } from './content/exhibits';
import { UIManager, type RewardPayload } from './ui/UIManager';
import { buildCentral } from './zones/central';
import { buildZoneOrigins } from './zones/origins';
import { buildZoneElectronic } from './zones/electronic';
import { buildZoneTransistor } from './zones/transistor';
import { buildZonePersonal } from './zones/personal';
import { buildZoneInternet } from './zones/internet';
import { buildZoneAI } from './zones/ai';

export type AppMode =
  | 'boot'
  | 'transitioning'
  | 'intro'
  | 'explore'
  | 'focus'
  | 'closing'
  | 'overlay'
  | 'finale';

const SPAWN = { x: -15.2, z: 0, yaw: -Math.PI / 2 };

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/**
 * 博物馆主程序：负责所有系统的装配、状态机与生命周期。
 *
 * 状态机：
 *   boot -> intro -> explore <-> focus -> closing -> explore
 *                      \-> overlay (地图/档案/帮助/挑战/奖励) -> 返回上一模式
 *                      \-> finale
 */
export class MuseumApp {
  readonly canvas: HTMLCanvasElement;
  readonly engine: Engine;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly collision = new CollisionWorld();
  readonly progress: ProgressManager;
  readonly audio = new AudioManager();
  readonly narrator = new Narrator();
  readonly player: PlayerController;
  readonly focusController: FocusController;
  readonly interaction: InteractionManager;
  readonly ui: UIManager;
  readonly environment: MuseumEnvironment;
  readonly guide: GuideManager;
  readonly cinema: CinematicTour;
  readonly tweens = new TweenManager();
  readonly registry: Exhibit[] = [];

  mode: AppMode = 'boot';
  currentZoneInfo: ZoneInfo | null = null;
  onLoadingProgress?: (label: string, ratio: number) => void;

  private lastZoneId: ZoneId | null = null;
  private overlayReturnMode: AppMode = 'explore';
  private pendingTitleFinale = false;
  private titleFinaleShown = false;
  private zoneCheckTimer = 0;
  private titleTimer = 0;
  private errors: string[] = [];
  private started = false;
  private disposed = false;
  private preparingExhibit = false;
  private targetFogColor = new THREE.Color(0x070b12);
  private targetBgColor = new THREE.Color(0x070b12);
  private targetFogNear = 17;
  private targetFogFar = 88;
  private readonly exhibitBounds = new Map<Exhibit, THREE.Sphere>();
  private readonly viewFrustum = new THREE.Frustum();
  private readonly viewProjection = new THREE.Matrix4();

  constructor(canvas: HTMLCanvasElement, readonly defaultTier: TierLevel, storageKey: string) {
    this.canvas = canvas;
    this.engine = new Engine(canvas);
    this.scene = this.engine.scene;
    this.camera = this.engine.camera;
    this.progress = new ProgressManager(storageKey);
    this.player = new PlayerController(this.camera, canvas, this.collision);
    this.focusController = new FocusController(this.camera);
    this.ui = new UIManager(this);
    this.interaction = new InteractionManager(this);
    this.environment = new MuseumEnvironment(this);
    this.guide = new GuideManager(this);
    this.cinema = new CinematicTour(this);

    this.captureErrors();
    this.bindEvents();
    this.progress.on((e) => this.handleProgress(e));
    this.focusController.onExited = () => this.finishCloseFocus();
    this.ui.syncAudioControls();
    this.engine.addUpdate(this.update);
    this.engine.onContextLost = () => {
      if (this.cinema.isActive) this.cinema.stop();
    };
    if (import.meta.env.DEV) this.exposeDebugApi();
  }

  /* ====================================================================== */
  /* 启动                                                                   */
  /* ====================================================================== */

  private reportLoading(label: string, ratio: number): void {
    const clamped = Math.max(0, Math.min(1, ratio));
    this.ui.setLoading(label, clamped);
    this.onLoadingProgress?.(label, clamped);
  }

  async boot(): Promise<void> {
    const marks = ((window as unknown as { __bootLog?: unknown[] }).__bootLog ??= []) as [number, string][];
    const mark = (label: string) => {
      const entry: [number, string] = [Math.round(performance.now()), label];
      marks.push(entry);
      console.info('[boot]', label, entry[0]);
    };
    mark('boot:start');
    try {
      this.reportLoading('正在打开展馆大门…', 0.04);
      const narratorReady = this.narrator.loadManifest();
      await nextFrame();
      mark('frame:env');
      this.environment.build((label, ratio) => this.reportLoading(label, 0.06 + ratio * 0.44));
      mark('env:done');
      await nextFrame();
      mark('frame:zones');

      this.reportLoading('正在布置六大历史展区…', 0.52);
      await nextFrame();
      this.buildZones();
      if (this.engine.tablet) this.prepareExhibitBounds();
      mark('zones:done');

      this.reportLoading('最后的检查：互动装置与灯光…', 0.94);
      await nextFrame();
      mark('frame:markers');
      this.interaction.buildMarkers();
      // 提前将相机停到开场机位并预热着色器，点击进入后首帧立即可见、不出现黑屏卡顿
      this.camera.fov = 62;
      this.camera.updateProjectionMatrix();
      this.player.teleport(SPAWN.x, SPAWN.z, SPAWN.yaw, 0);
      this.player.syncCamera();
      this.setAtmosphereTarget(null);
      this.environment.setViewLighting();
      this.engine.warmUp();
      this.reportLoading('请进，探索者。', 1);
      await narratorReady;
      this.ui.syncAudioControls();
      await nextFrame();
      mark('frame:final');

      // 封面使用静态图片，进入展区后才启动 3D 主循环。
      this.mode = 'intro';
      this.ui.hideLoading();
      this.ui.showIntro();
      mark('intro:shown');
      this.started = true;
      console.info('[app] 场馆构建完成，展品数量：', this.registry.length);
    } catch (err) {
      console.error('[app] 启动失败', err);
      this.errors.push(`boot: ${err instanceof Error ? err.message : String(err)}`);
      this.ui.setLoading('启动失败：' + (err instanceof Error ? err.message : String(err)), 1);
      throw err;
    }
  }

  dispose(): void {
    this.disposed = true;
    window.removeEventListener('resize', this.resizeFocusView);
    this.cinema.dispose();
    this.ui.dispose();
    this.progress.flush();
    this.narrator.cancel();
    this.player.dispose();
    this.audio.dispose();
    this.engine.dispose();
  }

  private buildZones(): void {
    buildZoneOrigins(this);
    this.reportLoading('正在布置「电子计算机的诞生」…', 0.6);
    buildZoneElectronic(this);
    this.reportLoading('正在布置「晶体管与集成电路」…', 0.68);
    buildZoneTransistor(this);
    this.reportLoading('正在布置「个人计算机时代」…', 0.76);
    buildZonePersonal(this);
    this.reportLoading('正在布置「互联网与移动计算」…', 0.84);
    buildZoneInternet(this);
    this.reportLoading('正在布置「人工智能时代」…', 0.9);
    buildZoneAI(this);
    buildCentral(this);
  }

  /* ====================================================================== */
  /* 注册与查询                                                             */
  /* ====================================================================== */

  registerExhibit(exhibit: Exhibit): void {
    if (this.registry.some((e) => e.id === exhibit.id)) {
      console.warn('[app] 重复注册展品：', exhibit.id);
      return;
    }
    exhibit.init({
      app: this,
      zone: exhibit.zone,
      scene: this.scene,
      camera: this.camera,
    });
    this.registry.push(exhibit);
    this.interaction.register(exhibit);
  }

  getExhibit(id: string): Exhibit | undefined {
    return this.registry.find((e) => e.id === id);
  }

  /* ====================================================================== */
  /* 开场到探索                                                             */
  /* ====================================================================== */

  async startExperience(entry: 'guide' | 'free' | 'cinema' = 'guide'): Promise<void> {
    if (this.mode === 'explore' || this.mode === 'focus' || this.mode === 'transitioning') return;
    const cinema = entry === 'cinema';
    this.mode = 'transitioning';
    this.audio.init();
    this.audio.setZone(null);
    if (!cinema) this.progress.setGuideEnabled(entry === 'guide');
    // 指针锁定必须发生在用户手势的同步调用栈里
    if (entry === 'free') this.player.requestLock();
    try {
      if (cinema) {
        this.ui.hideFinale();
        this.camera.fov = 62;
        this.camera.updateProjectionMatrix();
        this.player.teleport(SPAWN.x, SPAWN.z, SPAWN.yaw, 0);
        this.player.syncCamera();
        this.player.setEnabled(false);
        this.resetFocusViewOffset();
        this.mode = 'explore';
        this.lastZoneId = null;
        this.currentZoneInfo = null;
        this.ui.setZone(null);
        this.setAtmosphereTarget(null);
        this.ui.updateProgressHUD();
        this.engine.renderOnce();
        this.engine.start();
        await this.ui.crossfadeIntroOut();
        if (this.disposed) return;
      } else {
        await this.ui.fadeOut(260);
        if (this.disposed) return;
        this.ui.hideIntro();
        this.ui.hideFinale();
        this.camera.fov = 62;
        this.camera.updateProjectionMatrix();
        this.player.teleport(SPAWN.x, SPAWN.z, SPAWN.yaw, 0);
        this.player.setEnabled(true);
        this.resetFocusViewOffset();
        this.mode = 'explore';
        this.lastZoneId = null;
        this.currentZoneInfo = null;
        this.ui.setZone(null);
        this.ui.showHud();
        this.ui.showLockHint(!this.player.locked);
        this.ui.setCrosshair(this.player.locked, false);
        this.setAtmosphereTarget(null);
        this.ui.updateProgressHUD();
        if (entry === 'guide') this.guide.start();
        this.engine.renderOnce();
        this.engine.start();
        await this.ui.fadeIn(260);
        if (!this.disposed) this.ui.toast(this.player.touch.active
          ? '左手拖摇杆移动，右手划动画面转向。靠近展品后点「进入互动」。'
          : '使用 W A S D 移动，靠近展品按 E 互动', 'info', '欢迎来到计算机文明探索馆');
      }
    } catch (err) {
      console.error('[app] 进入场馆失败', err);
      this.engine.stop();
      this.mode = 'intro';
      this.ui.showIntro();
      await this.ui.fadeIn(240);
    }
  }

  endCinema(): void {
    if (this.disposed) return;
    if (this.mode === 'focus') this.closeFocus();
    if (this.mode === 'explore') {
      this.player.setEnabled(true);
      this.ui.showHud();
      this.ui.showLockHint(!this.player.locked);
    } else if (this.mode === 'intro') {
      document.getElementById('btn-start-cinema')?.focus();
    }
  }

  requestExploreLock(): void {
    if (this.mode !== 'explore' || this.cinema.isActive) return;
    this.player.requestLock();
  }

  /* ====================================================================== */
  /* 展品聚焦                                                               */
  /* ====================================================================== */

  focusExhibit(exhibit: Exhibit): void {
    if (this.mode !== 'explore') return;
    if (this.focusController.isBusy || this.focusController.active) return;
    const zone = ZONES.find((item) => item.id === exhibit.zone.id);
    if (zone && !this.cinema.isActive) this.progress.visitZone(zone.id);
    if (!exhibit.focusPose) {
      this.ui.toast('这件展品的观察视角还没有准备好', 'warn');
      return;
    }
    this.mode = 'focus';
    this.player.setEnabled(false);
    this.player.releaseLock();
    this.ui.showLockHint(false);
    exhibit.active = true;
    this.ui.enterFocus(exhibit);
    this.applyFocusViewOffset();
    this.focusController.focus(exhibit);
    this.interaction.onFocusChanged(exhibit);
    this.audio.open();
    this.setAtmosphereTarget(this.currentZoneInfo);
    this.preparingExhibit = true;
    try {
      exhibit.onFocus();
    } catch (err) {
      console.error('[app] 展品聚焦回调失败：', exhibit.id, err);
      this.errors.push(`focus(${exhibit.id}): ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      this.preparingExhibit = false;
    }
    if (!this.cinema.isActive) this.guide.onExhibitFocus(exhibit);
  }

  canAutoPlayExperimentStory(exhibit: Exhibit): boolean {
    return !this.preparingExhibit && !this.cinema.isActive && this.mode === 'focus' &&
      this.focusController.active === exhibit && !!KNOWLEDGE[exhibit.knowledgeId];
  }

  closeFocus(): void {
    if (this.mode !== 'focus') return;
    const exhibit = this.focusController.active;
    if (!exhibit) return;
    this.mode = 'closing';
    try {
      exhibit.onBlur();
    } catch (err) {
      console.error('[app] 展品退出回调失败：', exhibit.id, err);
    }
    exhibit.active = false;
    this.ui.exitFocus();
    this.interaction.onFocusChanged(null);
    this.audio.close();
    this.focusController.blur();
  }

  private finishCloseFocus(): void {
    if (this.mode !== 'closing') return;
    this.mode = 'explore';
    this.player.setEnabled(!this.cinema.isActive);
    this.player.syncCamera();
    this.clearFocusViewOffset();
    this.ui.setZone(this.currentZoneInfo);
    this.engine.camera.fov = 62;
    this.engine.camera.updateProjectionMatrix();
    if (this.cinema.isActive) return;
    this.ui.showHud();
    this.ui.showLockHint(!this.player.locked);
    this.ui.setCrosshair(this.player.locked, !!this.interaction.getNearest());
    this.ui.updateMinimap(true);
    this.guide.onFocusClosed();
    this.maybeShowTitleFinale();
  }

  /* ====================================================================== */
  /* 覆盖层                                                                 */
  /* ====================================================================== */

  /** 桌面聚焦机位以实验栏左边的净宽为准，保留展台和两侧的操作部件。 */
  private applyFocusViewOffset(): void {
    const w = window.innerWidth;
    this.viewOffsetTarget = this.cinema.isActive || w <= 900 ? 0 : (w - this.ui.getFocusSceneWidth()) / 2;
  }

  private resizeFocusView = (): void => {
    if (!this.focusController.active) return;
    this.applyFocusViewOffset();
    this.viewOffsetCurrent = this.viewOffsetTarget;
    this.setFocusProjection();
  };

  /** 退出聚焦时平滑恢复完整画面 */
  private clearFocusViewOffset(): void {
    this.viewOffsetTarget = 0;
  }

  /** 每帧平滑过渡投影偏移，避免进出聚焦时画面横向跳动 */
  private updateFocusViewOffset(dt: number): void {
    if (this.viewOffsetCurrent === this.viewOffsetTarget) return;
    this.viewOffsetCurrent = THREE.MathUtils.damp(this.viewOffsetCurrent, this.viewOffsetTarget, 10, dt);
    if (Math.abs(this.viewOffsetCurrent - this.viewOffsetTarget) < 0.1) this.viewOffsetCurrent = this.viewOffsetTarget;
    this.setFocusProjection();
  }

  private setFocusProjection(): void {
    if (this.viewOffsetCurrent === 0) {
      this.camera.zoom = 1;
      this.camera.clearViewOffset();
      return;
    }
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    // The exhibit poses are composed for a landscape view. Fit the same
    // framing inside a narrower work area without moving the camera into a wall.
    const sceneWidth = Math.max(1, w - this.viewOffsetCurrent * 2);
    this.camera.zoom = Math.min(1, sceneWidth / Math.min(w, h * 4 / 3));
    this.camera.setViewOffset(w, h, this.viewOffsetCurrent, 0, w, h);
  }

  private resetFocusViewOffset(): void {
    this.viewOffsetCurrent = 0;
    this.viewOffsetTarget = 0;
    this.setFocusProjection();
  }

  private openOverlay(
    name: 'quiz' | 'challenge' | 'progress' | 'map' | 'help' | 'reward',
    render: () => void,
  ): void {
    if (this.cinema.isActive || this.mode === 'boot' || this.mode === 'transitioning') return;
    if (this.mode !== 'overlay') {
      this.overlayReturnMode = this.mode;
    }
    this.mode = 'overlay';
    this.player.setEnabled(false);
    this.player.releaseLock();
    this.ui.pauseStory();
    this.narrator.cancel();
    this.ui.showLockHint(false);
    this.ui.setCrosshair(false);
    this.ui.hidePrompt();
    this.ui.showModal(name);
    render();
  }

  openProgress(): void {
    this.openOverlay('progress', () => this.ui.renderProgress());
  }

  openMap(): void {
    this.openOverlay('map', () => this.ui.renderMap());
  }

  openHelp(): void {
    this.openOverlay('help', () => this.ui.renderHelp());
  }

  openChallengeMenu(): void {
    this.openOverlay('challenge', () => this.ui.renderChallengeMenu());
  }

  openQuiz(zoneId: ZoneId | 'final'): void {
    if (this.mode === 'overlay') {
      this.ui.showModal('quiz');
      this.ui.openQuizView(zoneId);
      return;
    }
    this.openOverlay('quiz', () => this.ui.openQuizView(zoneId));
  }

  closeOverlay(): void {
    if (this.mode !== 'overlay') return;
    this.ui.hideModal();
    const ret = this.overlayReturnMode;
    if (ret === 'finale') {
      this.mode = 'finale';
      this.ui.showFinale();
      return;
    }
    if (ret === 'focus' && this.focusController.active) {
      this.mode = 'focus';
      this.player.setEnabled(false);
      return;
    }
    if (ret === 'intro') {
      this.mode = 'intro';
      this.ui.showIntro();
      return;
    }
    this.mode = 'explore';
    this.player.setEnabled(true);
    this.ui.showHud();
    this.ui.showLockHint(!this.player.locked);
    this.ui.setCrosshair(this.player.locked, !!this.interaction.getNearest());
    this.ui.setZone(this.currentZoneInfo);
    this.ui.updateProgressHUD();
    this.ui.updateMinimap(true);
    this.maybeShowTitleFinale();
  }

  /* ====================================================================== */
  /* 奖励与通关                                                             */
  /* ====================================================================== */

  private handleProgress(e: ProgressEvent): void {
    if (this.cinema.isActive) return;
    switch (e.type) {
      case 'zone-visited': {
        const zone = ZONE_BY_ID[e.zoneId];
        this.ui.updateProgressHUD();
        this.ui.showZoneBanner(zone);
        this.ui.toast(`发现展区：${zone.name}`, 'info');
        break;
      }
      case 'zone-completed': {
        const zone = ZONE_BY_ID[e.zoneId];
        this.ui.updateProgressHUD();
        const exhibit = this.focusController.active;
        if (exhibit?.zone.id === zone.id && this.canAutoPlayExperimentStory(exhibit)) {
          this.ui.toast(`已点亮「${zone.badgeName}」徽章`, 'good');
          this.audio.badge();
        } else window.setTimeout(() => this.presentZoneReward(zone), 700);
        break;
      }
      case 'task-step': {
        this.ui.updateProgressHUD();
        if (e.count < e.total) {
          this.ui.toast(`任务步骤完成 ${e.count}/${e.total}`, 'good');
        }
        break;
      }
      case 'title-earned': {
        this.pendingTitleFinale = true;
        break;
      }
      case 'ai-history': {
        this.ui.updateProgressHUD();
        this.pendingTitleFinale = true;
        this.maybeShowTitleFinale();
        break;
      }
      case 'story': {
        this.ui.updateProgressHUD();
        break;
      }
      case 'guide-step': {
        break;
      }
      case 'knowledge': {
        this.ui.updateProgressHUD();
        break;
      }
      case 'quiz': {
        this.ui.updateProgressHUD();
        if (this.ui.getOpenModal() === 'challenge') this.ui.renderChallengeMenu();
        break;
      }
      case 'change': {
        this.ui.updateProgressHUD();
        if (this.ui.getOpenModal() === 'progress') this.ui.renderProgress();
        if (this.ui.getOpenModal() === 'challenge') this.ui.renderChallengeMenu();
        break;
      }
    }
  }

  private presentZoneReward(zone: ZoneInfo): void {
    if (this.ui.getOpenModal() === 'reward') return;
    if (this.mode !== 'focus' && this.mode !== 'explore') return;
    this.overlayReturnMode = this.mode;
    this.mode = 'overlay';
    this.player.setEnabled(false);
    this.player.releaseLock();
    this.ui.pauseStory();
    this.narrator.cancel();
    this.ui.showLockHint(false);
    this.ui.setCrosshair(false);
    const payload: RewardPayload = {
      kicker: `SECTOR ${String(zone.index).padStart(2, '0')} · 互动实验完成`,
      title: `点亮「${zone.badgeName}」徽章`,
      body: `你完成了「${zone.name}」展区的互动实验。${zone.badgeDesc}`,
      tips: `<b>探索建议</b><br/>切换到「知识讲解」，把小学、初中、高中三个学段都读一遍，看看同一件展品在不同深度的讲述。馆藏知识挑战也已在中央大厅解锁。`,
      iconKind: zone.badgeIcon,
      accent: zone.accentCss,
      primaryLabel: '继续探索 →',
      secondaryLabel: '查看知识讲解',
    };
    this.ui.showReward(payload);
    this.audio.badge();
  }

  onRewardPrimary(): void {
    if (this.mode !== 'overlay') return;
    const ret = this.overlayReturnMode;
    this.ui.hideModal();
    if (ret === 'focus' && this.focusController.active) {
      this.mode = 'focus';
      this.player.setEnabled(false);
      this.closeFocus();
    } else {
      this.mode = 'explore';
      this.player.setEnabled(true);
      this.ui.showHud();
      this.ui.showLockHint(!this.player.locked);
      this.ui.setCrosshair(this.player.locked, !!this.interaction.getNearest());
      this.ui.setZone(this.currentZoneInfo);
    }
    this.maybeShowTitleFinale();
  }

  onRewardSecondary(): void {
    if (this.mode !== 'overlay') return;
    const hadFocus = !!this.focusController.active;
    this.ui.hideModal();
    if (hadFocus) {
      this.mode = 'focus';
      this.player.setEnabled(false);
      this.ui.setDockTab('knowledge');
    } else {
      this.mode = 'explore';
      this.player.setEnabled(true);
      this.ui.showHud();
      this.ui.showLockHint(!this.player.locked);
    }
    this.ui.updateProgressHUD();
  }

  private maybeShowTitleFinale(): void {
    if (this.titleFinaleShown) return;
    if (!this.progress.readyForFinale) return;
    if (!this.pendingTitleFinale) return;
    this.titleFinaleShown = true;
    this.pendingTitleFinale = false;
    window.clearTimeout(this.titleTimer);
    this.titleTimer = window.setTimeout(() => {
      if (this.mode === 'focus') this.closeFocus();
      window.setTimeout(() => this.enterFinale(), 1500);
    }, 600);
  }

  /** 供小智在 AI 简史完成后调用 */
  showTitleFinaleIfReady(): void {
    if (this.cinema.isActive) return;
    this.pendingTitleFinale = true;
    this.maybeShowTitleFinale();
  }

  private enterFinale(): void {
    if (this.mode === 'overlay') {
      this.ui.hideModal();
      this.overlayReturnMode = 'explore';
    }
    if (this.mode === 'focus') this.closeFocus();
    this.mode = 'finale';
    this.player.setEnabled(false);
    this.player.releaseLock();
    this.ui.hideLoading();
    this.ui.hideIntro();
    this.ui.hideModal();
    this.ui.showFinale();
  }

  closeFinale(): void {
    if (this.mode !== 'finale') return;
    this.ui.hideFinale();
    this.mode = 'explore';
    this.player.setEnabled(true);
    this.ui.showHud();
    this.ui.showLockHint(!this.player.locked);
    this.ui.setCrosshair(this.player.locked, !!this.interaction.getNearest());
    this.ui.setZone(this.currentZoneInfo);
    this.ui.updateMinimap(true);
  }

  openArchiveFromFinale(): void {
    if (this.mode !== 'finale') return;
    this.ui.hideFinale();
    this.overlayReturnMode = 'finale';
    this.mode = 'overlay';
    this.ui.showModal('progress');
    this.ui.renderProgress();
  }

  /* ====================================================================== */
  /* 音效 / 画质 / 重置                                                     */
  /* ====================================================================== */

  toggleAudio(): void {
    this.audio.init();
    const muted = this.audio.toggleMuted();
    this.narrator.setEnabled(!muted && this.audio.getSettings().voice > 0.01);
    if (muted) this.narrator.cancel();
    this.ui.syncAudioControls();
    if (!muted) this.audio.click();
  }

  setQuality(level: QualityPreference): void {
    this.engine.setQuality(level);
    this.ui.toast(
      level === 'auto' ? '已开启自动画质' :
        level === 'high' ? '已切换到高质量渲染' :
          level === 'balanced' ? '已切换到均衡画质' : '已切换到流畅画质',
      'info',
    );
    try {
      localStorage.setItem('ccm.museum.quality', level);
    } catch {
      /* ignore */
    }
  }

  resetProgress(): void {
    this.progress.reset();
    this.narrator.cancel();
    this.ui.hideModal();
    if (this.mode === 'overlay') {
      this.overlayReturnMode = 'explore';
      this.mode = 'explore';
      this.player.setEnabled(true);
      this.ui.showHud();
      this.ui.showLockHint(!this.player.locked);
    }
    this.ui.updateProgressHUD();
    this.ui.toast('探索进度已清空，可以从头开始参观', 'warn', '进度重置');
    this.titleFinaleShown = false;
    this.pendingTitleFinale = false;
    if (this.mode === 'explore') this.guide.restart();
  }

  toast(text: string, tone: 'info' | 'good' | 'bad' | 'warn' = 'info', title?: string): void {
    this.ui.toast(text, tone, title);
  }

  getErrorList(): string[] {
    return [...this.errors];
  }

  /* ====================================================================== */
  /* 输入与事件                                                             */
  /* ====================================================================== */

  private bindEvents(): void {
    window.addEventListener('resize', this.resizeFocusView);
    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('keyup', this.onKeyUp);
    this.canvas.addEventListener('click', this.onCanvasClick);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.player.onLockChange((locked) => {
      if (this.mode === 'explore') {
        this.ui.showLockHint(!locked);
        this.ui.setCrosshair(locked, !!this.interaction.getNearest());
        if (!locked) {
          this.ui.hidePrompt();
          this.ui.setFacing(null);
        }
      }
    });
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (this.cinema.isActive) {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.cinema.stop();
      } else if (e.code === 'Space' && !e.repeat && !target?.closest('button, a, input, textarea, select, [contenteditable]')) {
        e.preventDefault();
        this.cinema.togglePause();
      }
      return;
    }
    const editable =
      !!target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable);
    if (e.code === 'Escape' || e.key === 'Escape') {
      this.handleEscape();
      return;
    }
    if (editable) return;
    if (e.code === 'KeyV') {
      if (!e.repeat) this.ui.toggleAudioMixer();
      return;
    }
    if (this.mode === 'focus') {
      try {
        if (this.interaction.handleKeyDown(e)) {
          e.preventDefault();
        }
      } catch (err) {
        console.error('[app] 展品键盘事件失败', err);
      }
      return;
    }
    if (this.mode === 'explore') {
      switch (e.code) {
        case 'KeyE':
          if (!e.repeat) this.interaction.tryInteract();
          break;
        case 'KeyT':
          if (!e.repeat) void this.guide.teleport();
          break;
        case 'KeyG':
          if (!e.repeat) this.guide.hint();
          break;
        case 'KeyK':
          if (!e.repeat) this.guide.skip();
          break;
        case 'KeyV':
          if (!e.repeat) this.ui.toggleAudioMixer();
          break;
        case 'KeyJ':
          if (!e.repeat) this.guide.toggle();
          break;
        case 'KeyM':
          if (!e.repeat) this.openMap();
          break;
        case 'KeyP':
          if (!e.repeat) this.openProgress();
          break;
        case 'KeyH':
        case 'F1':
          if (!e.repeat) this.openHelp();
          e.preventDefault();
          break;
        default:
          break;
      }
    } else if (this.mode === 'overlay') {
      // 覆盖层中按任何键都不触发场馆移动，键盘事件交给表单/按钮处理
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (this.mode === 'focus' && !this.cinema.isActive) this.interaction.handleKeyUp(e);
  };

  private onCanvasClick = (): void => {
    if (this.mode === 'explore' && this.player.locked) {
      this.interaction.handleClick();
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (this.mode === 'focus' && !this.cinema.isActive && !this.ui.isStoryExpanded()) this.interaction.handlePointerDown(e);
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.mode === 'focus' && !this.cinema.isActive && !this.ui.isStoryExpanded()) this.interaction.handlePointerMove(e);
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.mode === 'focus' && !this.cinema.isActive && !this.ui.isStoryExpanded()) this.interaction.handlePointerUp(e);
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.mode !== 'focus' || this.cinema.isActive || this.ui.isStoryExpanded()) return;
    if (this.interaction.handleWheel(e)) e.preventDefault();
  };

  private handleEscape(): void {
    if (this.ui.isStoryExpanded()) {
      this.ui.collapseStory();
      return;
    }
    if (this.ui.isAudioMixerOpen()) {
      this.ui.toggleAudioMixer(false);
      return;
    }
    if (this.mode === 'overlay') {
      this.closeOverlay();
      return;
    }
    if (this.ui.isScreenOverlayOpen()) {
      this.ui.closeScreenOverlay();
      return;
    }
    if (this.mode === 'focus') {
      this.closeFocus();
      return;
    }
    if (this.mode === 'finale') {
      this.closeFinale();
      return;
    }
    if (this.mode === 'explore' && this.player.locked) {
      this.player.releaseLock();
    }
  }

  /* ====================================================================== */
  /* 主循环                                                                 */
  /* ====================================================================== */

  private viewOffsetCurrent = 0;
  private viewOffsetTarget = 0;

  private prepareExhibitBounds(): void {
    for (const exhibit of this.registry) {
      const box = new THREE.Box3().setFromObject(exhibit.group);
      if (box.isEmpty()) continue;
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      sphere.radius += 2; // Include the model's local animation and recent camera motion.
      this.exhibitBounds.set(exhibit, sphere);
    }
  }

  private update = (dt: number, elapsed: number, frameSeconds: number): void => {
    if (this.cinema.isPaused) return;
    if (this.cinema.isActive) dt = Math.min(frameSeconds, 0.35);
    this.updateFocusViewOffset(dt);
    this.focusController.update(dt);
    this.player.update(dt);
    if (this.exhibitBounds.size > 0) {
      this.camera.updateMatrixWorld();
      this.viewProjection.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
      this.viewFrustum.setFromProjectionMatrix(this.viewProjection);
    }
    for (const exhibit of this.registry) {
      const bounds = this.exhibitBounds.get(exhibit);
      if (bounds) {
        exhibit.group.visible = exhibit.active || this.viewFrustum.intersectsSphere(bounds);
        if (!exhibit.group.visible) continue;
      }
      try {
        exhibit.update(dt, elapsed);
      } catch (err) {
        console.error('[app] 展品更新失败：', exhibit.id, err);
      }
    }
    this.interaction.update(dt, elapsed);
    if (this.cinema.isActive) this.cinema.update(frameSeconds);
    else {
      this.guide.update(dt);
    }
    this.environment.update(dt, elapsed);
    this.updateAtmosphere(dt);

    this.zoneCheckTimer += dt;
    if (this.mode === 'explore' && this.zoneCheckTimer > 0.16) {
      this.zoneCheckTimer = 0;
      this.checkZone();
      if (!this.cinema.isActive) this.ui.updateMinimap();
    }
    if (!this.cinema.isActive && (this.mode === 'focus' || this.mode === 'overlay')) {
      this.ui.updateMinimap();
    }
  };

  private checkZone(): void {
    const zone = zoneAtPosition(this.player.x, this.player.z);
    if ((zone?.id ?? null) === this.lastZoneId) return;
    this.lastZoneId = zone?.id ?? null;
    this.currentZoneInfo = zone;
    this.ui.setZone(zone);
    this.audio.setZone(zone);
    this.setAtmosphereTarget(zone);
    if (zone && !this.cinema.isActive) {
      this.progress.visitZone(zone.id);
    }
  }

  private setAtmosphereTarget(zone: ZoneInfo | null): void {
    if (zone) {
      this.targetFogColor.setHex(zone.ambient);
      this.targetBgColor.setHex(zone.ambient);
      this.targetFogNear = 9;
      this.targetFogFar = 62;
    } else {
      this.targetFogColor.setHex(0x070b12);
      this.targetBgColor.setHex(0x070b12);
      this.targetFogNear = 18;
      this.targetFogFar = 88;
    }
  }

  private updateAtmosphere(dt: number): void {
    const fog = this.scene.fog as THREE.Fog | null;
    if (!fog) return;
    const k = 1 - Math.exp(-dt * 1.8);
    fog.color.lerp(this.targetFogColor, k);
    fog.near += (this.targetFogNear - fog.near) * k;
    fog.far += (this.targetFogFar - fog.far) * k;
    const bg = this.scene.background;
    if (bg instanceof THREE.Color) bg.lerp(this.targetBgColor, k);
  }

  /* ====================================================================== */
  /* 错误与调试                                                             */
  /* ====================================================================== */

  private captureErrors(): void {
    window.addEventListener('error', (e) => {
      const msg = `${e.message} @ ${e.filename}:${e.lineno}`;
      this.errors.push(msg);
      if (this.errors.length > 40) this.errors.shift();
    });
    window.addEventListener('unhandledrejection', (e) => {
      const reason = e.reason instanceof Error ? e.reason.message : String(e.reason);
      this.errors.push(`promise: ${reason}`);
      if (this.errors.length > 40) this.errors.shift();
    });
  }

  private exposeDebugApi(): void {
    if (this.started) return;
    const app = this;
    const api = {
      app,
      getState: () => ({
        mode: app.mode,
        started: app.started,
        player: app.player.getState(),
        zone: app.currentZoneInfo?.id ?? null,
        progress: {
          percent: app.progress.percent,
          visited: [...app.progress.visitedZones],
          completed: [...app.progress.completedZones],
          badges: [...app.progress.badges],
          learned: app.progress.learnedCount,
          title: app.progress.titleEarned,
          zoneQuizzes: app.progress.zoneQuizPassedCount,
          finalQuiz: app.progress.finalQuizPassed,
        },
        exhibits: app.registry.map((e) => ({
          id: e.id,
          zone: e.zone.id,
          active: e.active,
          hasFocus: !!e.focusPose,
        })),
        stats: app.engine.getStats(),
        errors: [...app.errors],
        modal: app.ui.getOpenModal(),
        screenOverlay: app.ui.isScreenOverlayOpen(),
        guide: {
          active: app.guide.isActive,
          step: app.guide.currentStep?.id ?? null,
          title: app.guide.currentStep?.title ?? null,
          teleporting: app.guide.isTeleporting,
        },
      }),
      start: () => app.startExperience(),
      teleport: (x: number, z: number, yaw?: number) => app.player.teleport(x, z, yaw),
      teleportToZone: (zoneId: ZoneId, localZ = 21) => {
        const zone = ZONE_BY_ID[zoneId];
        const p = zoneLocalToWorld(zone, 0, localZ);
        app.player.teleport(p.x, p.z, Math.atan2(p.x, p.z));
      },
      /** 传送到展厅内并面向展厅深处（便于截图/测试） */
      teleportToZoneView: (zoneId: ZoneId, localZ = 22, localX = 0) => {
        const zone = ZONE_BY_ID[zoneId];
        const p = zoneLocalToWorld(zone, localX, localZ);
        app.player.teleport(p.x, p.z, zone.angle + Math.PI);
        return { x: p.x, z: p.z };
      },
      /** 把展品的某个可拾取部件的世界位置投影到屏幕坐标（用于自动化点击测试） */
      screenPoint: (exhibitId: string, partIndex = 0) => {
        const e = app.getExhibit(exhibitId);
        if (!e) return null;
        const obj = e.pickables[partIndex] ?? e.group;
        obj.updateWorldMatrix(true, true);
        const box = new THREE.Box3().setFromObject(obj);
        const center = box.getCenter(new THREE.Vector3());
        const projected = center.clone().project(app.camera);
        return {
          x: (projected.x * 0.5 + 0.5) * window.innerWidth,
          y: (-projected.y * 0.5 + 0.5) * window.innerHeight,
          z: projected.z,
          world: { x: center.x, y: center.y, z: center.z },
        };
      },
      /** 列出展品所有可拾取部件及其 userData 中的语义标记与屏幕坐标 */
      pickablePoints: (exhibitId: string) => {
        const e = app.getExhibit(exhibitId);
        if (!e) return [];
        e.group.updateWorldMatrix(true, true);
        return e.pickables.map((obj, i) => {
          obj.updateWorldMatrix(true, true);
          const box = new THREE.Box3().setFromObject(obj);
          const center = box.getCenter(new THREE.Vector3());
          const projected = center.clone().project(app.camera);
          const data: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(obj.userData)) {
            if (['string', 'number', 'boolean'].includes(typeof v)) data[k] = v;
          }
          return {
            index: i,
            userData: data,
            x: (projected.x * 0.5 + 0.5) * window.innerWidth,
            y: (-projected.y * 0.5 + 0.5) * window.innerHeight,
            visible: projected.z > -1 && projected.z < 1,
          };
        });
      },
      /** 获取展品列表及其中文名（便于测试遍历） */
      listExhibits: () =>
        app.registry.map((e) => ({
          id: e.id,
          zone: e.zone.id,
          name: e.name,
          active: e.active,
          knowledge: e.knowledgeId,
        })),
      focusExhibit: (id: string) => {
        const e = app.getExhibit(id);
        if (e) app.focusExhibit(e);
        return !!e;
      },
      closeFocus: () => app.closeFocus(),
      getNearest: () => app.interaction.getNearest()?.id ?? null,
      interactNearest: () => app.interaction.tryInteract(),
      openKnowledge: () => app.ui.setDockTab('knowledge'),
      openExperiment: () => app.ui.setDockTab('experiment'),
      learnCurrent: () => {
        const ex = app.focusController.active;
        if (!ex) return false;
        app.progress.markKnowledge(ex.knowledgeId, 'middle');
        return true;
      },
      solve: async (id: string) => {
        const e = app.getExhibit(id);
        if (!e?.debugSolve) return false;
        // 聚焦后等待相机就位
        app.focusExhibit(e);
        await sleep(1150);
        await e.debugSolve();
        return true;
      },
      completeZone: (zoneId: ZoneId) => app.progress.completeZoneExperiment(zoneId),
      openQuiz: (zoneId: ZoneId | 'final') => app.openQuiz(zoneId),
      openProgress: () => app.openProgress(),
      openMap: () => app.openMap(),
      openHelp: () => app.openHelp(),
      openChallenge: () => app.openChallengeMenu(),
      closeOverlay: () => app.closeOverlay(),
      closeReward: () => app.onRewardPrimary(),
      getExhibits: () => app.registry.map((e) => ({ id: e.id, zone: e.zone.id, name: e.name, active: e.active })),
      getStats: () => app.engine.getStats(),
      getErrors: () => [...app.errors],
      guide: {
        state: () => ({
          active: app.guide.isActive,
          step: app.guide.currentStep?.id ?? null,
          title: app.guide.currentStep?.title ?? null,
          enabled: app.progress.guideEnabled,
          teleporting: app.guide.isTeleporting,
        }),
        next: () => app.guide.next(),
        skip: () => app.guide.skip(),
        hint: () => app.guide.hint(),
        teleport: () => app.guide.teleport(),
        restart: () => app.guide.restart(),
        setEnabled: (enabled: boolean) => app.guide.setEnabled(enabled),
      },
      story: {
        state: () => app.ui.getStoryInfo(),
        expand: () => app.ui.expandStory(),
        collapse: () => app.ui.collapseStory(),
      },
      voice: {
        state: () => ({
          available: app.narrator.available,
          ready: app.narrator.ready,
          enabled: app.narrator.isEnabled,
          volume: app.narrator.getVolume(),
          speaking: app.narrator.isSpeaking,
          time: app.narrator.currentTime,
          duration: app.narrator.currentDuration,
        }),
        has: (text: string) => app.narrator.hasVoice(text),
        duration: (text: string) => app.narrator.getDuration(text),
      },
      resetProgress: () => app.resetProgress(),
      ui: {
        click: (selector: string) => {
          const el = document.querySelector<HTMLElement>(selector);
          el?.click();
          return !!el;
        },
        text: (selector: string) => document.querySelector(selector)?.textContent ?? null,
        hasClass: (selector: string, cls: string) =>
          !!document.querySelector(selector)?.classList.contains(cls),
        state: () => ({
          modal: app.ui.getOpenModal(),
          knowledgeTitle: document.getElementById('kn-title')?.textContent ?? '',
          focusName: document.getElementById('focus-name')?.textContent ?? '',
          missionTitle: document.getElementById('mission-title')?.textContent ?? '',
          screenOverlay: app.ui.isScreenOverlayOpen(),
          finale: app.ui.isFinaleVisible(),
          intro: app.ui.isIntroVisible(),
        }),
      },
      selfTest: () => runSelfTest(app),
    };
    (window as unknown as { __museum?: typeof api }).__museum = api;
  }
}

/* ====================================================================== */
/* 自测：在浏览器里跑一遍关键流程（开发/验收用）                          */
/* ====================================================================== */

interface TestResult {
  name: string;
  ok: boolean;
  info?: string;
}

async function runSelfTest(app: MuseumApp): Promise<{ passed: number; failed: number; results: TestResult[] }> {
  const results: TestResult[] = [];
  const add = (name: string, ok: boolean, info?: string) => results.push({ name, ok, info });
  const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

  try {
    add('场景已构建', app.registry.length === 27, `展品数 ${app.registry.length}`);
    add('六大展区展品完整', new Set(app.registry.map((e) => e.zone.id)).size >= 7, '含中央展项');

    // 进入探索模式
    if (app.mode !== 'explore') {
      await app.startExperience();
      await wait(900);
    }
    add('进入探索模式', app.mode === 'explore', app.mode);

    // 逐展区验证：传送、展品存在、聚焦、知识面板、任务调试通关
    for (const zone of ZONES) {
      const p = zoneLocalToWorld(zone, 0, 22);
      app.player.teleport(p.x, p.z, zone.angle + Math.PI);
      await wait(260);
      const zoneExhibits = app.registry.filter((e) => e.zone.id === zone.id);
      add(`${zone.name}：展品注册`, zoneExhibits.length >= 4, `${zoneExhibits.length} 件`);

      for (const ex of zoneExhibits) {
        app.focusExhibit(ex);
        await wait(1050);
        const focused = app.focusController.active?.id === ex.id;
        add(`聚焦：${ex.name}`, focused, app.mode);
        app.ui.setDockTab('knowledge');
        const knTitle = document.getElementById('kn-title')?.textContent ?? '';
        add(`知识讲解：${ex.name}`, knTitle.length > 0, knTitle);
        const storyState = app.ui.getStoryInfo();
        add(`动画舞台：${ex.name}`, storyState.hasStory, app.ui.getStoryInfo().playing ? '播放中' : '已加载');
        app.progress.markKnowledge(ex.knowledgeId, 'middle');
        app.ui.setDockTab('experiment');
        app.closeFocus();
        await wait(760);
        add(`退出互动：${ex.name}`, app.mode === 'explore', app.mode);
      }
    }

    // 通过调试 API 完成六个展区的任务（每件实验的 debugSolve）
    for (const zone of ZONES) {
      const experiments = app.registry.filter((e) => e.zone.id === zone.id);
      for (const ex of experiments) {
        if (!ex.debugSolve) continue;
        app.focusExhibit(ex);
        await wait(1100);
        try {
          await ex.debugSolve();
        } catch (err) {
          add(`自动通关：${ex.id}`, false, err instanceof Error ? err.message : String(err));
        }
        await wait(500);
        if (app.mode === 'overlay') app.onRewardPrimary();
        if (app.mode === 'focus') {
          app.closeFocus();
          await wait(800);
        }
      }
    }
    add('六大展区实验完成', app.progress.completedZones.length === 6, `${app.progress.completedZones.length}/6`);
    add('六枚徽章', app.progress.badges.length === 6, `${app.progress.badges.length} 枚`);

    // AI 年轮特别展项：中央 AI 发展史
    const history = app.getExhibit('ai-history');
    add('AI 年轮注册', !!history, history?.name ?? 'missing');
    if (history) {
      app.player.teleport(-9.5, -16.5, 0.53);
      await wait(250);
      app.focusExhibit(history);
      await wait(1050);
      add('AI 年轮可聚焦', app.focusController.active?.id === 'ai-history', app.mode);
      app.ui.setDockTab('knowledge');
      await wait(350);
      const aiStory = app.ui.getStoryInfo();
      add('AI 简史动画可播放', aiStory.hasStory, aiStory.playing ? '播放中' : '已加载');
      app.progress.markAIHistoryDone();
      app.ui.setDockTab('experiment');
      app.closeFocus();
      await wait(760);
    }
    add('AI 简史完成', app.progress.aiHistoryDone, '已记录');
    add('结业条件', app.progress.readyForFinale, `badges=${app.progress.badges.length}, ai=${app.progress.aiHistoryDone}`);

    // 挑战
    app.openQuiz('origins');
    await wait(300);
    add('展区挑战可打开', app.ui.getOpenModal() === 'quiz', app.ui.getOpenModal() ?? 'null');
    app.closeOverlay();
    await wait(200);

    add('无运行时错误', app.getErrorList().length === 0, app.getErrorList().slice(0, 3).join(' | '));
  } catch (err) {
    add('自测异常', false, err instanceof Error ? err.message : String(err));
  }
  const passed = results.filter((r) => r.ok).length;
  (window as unknown as { __museumLastTest?: TestResult[] }).__museumLastTest = results;
  console.table(results);
  return { passed, failed: results.length - passed, results };
}
