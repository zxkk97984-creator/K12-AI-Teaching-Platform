import type { MuseumApp } from '../app';
import type { Exhibit } from '../core/Exhibit';
import { KNOWLEDGE } from '../content/exhibits';
import { FINAL_QUIZ, ZONE_QUIZZES } from '../content/quizzes';
import {
  TIER_HINTS,
  TIER_LABELS,
  type QuizQuestion,
  type TierLevel,
  type ZoneId,
} from '../content/types';
import { ZONES, ZONE_BY_ID, type ZoneInfo } from '../world/layout';
import { badgeIconSvg, ZONE_ICON_LABEL } from './icons';
import { getExhibitDiagram } from './diagrams';
import { StoryPlayer } from './StoryPlayer';
import { loadAIHistoryStory, loadKnowledgeStory } from './storyData';
import {
  RetroScreen,
  type DesktopHandle,
  type DesktopHandlers,
  type TerminalConfig,
  type TerminalHandle,
} from './RetroScreen';

export type Tone = 'info' | 'good' | 'bad' | 'warn';

export interface ExperimentConfig {
  title: string;
  objective: string;
  steps: string[];
  hint?: string;
}

export interface RewardPayload {
  kicker: string;
  title: string;
  body: string;
  tips?: string;
  iconKind?: 'abacus' | 'tube' | 'chip' | 'pc' | 'network' | 'brain';
  iconHtml?: string;
  accent?: string;
  primaryLabel?: string;
  secondaryLabel?: string;
}

export interface TerminalScreenOptions extends TerminalConfig {
  onClose?: () => void;
}

export interface DesktopScreenOptions extends DesktopHandlers {
  onClose?: () => void;
}

interface QuizState {
  zoneId: ZoneId | 'final';
  questions: QuizQuestion[];
  index: number;
  correct: number;
  answered: boolean;
  selected: number | null;
  finished: boolean;
  recorded: boolean;
  eliminated: number[];
}

const TAU = Math.PI * 2;
const RING_CIRCUMFERENCE = 113.1;

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`[ui] 缺少元素 #${id}`);
  return el as T;
}

function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => {
    switch (c) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * 全部 2D 界面：加载/开场、HUD、准星与交互提示、展品聚焦工作区、
 * 知识讲解、任务面板、知识挑战、探索档案、地图、帮助、奖励与结算。
 */
export class UIManager {
  private app: MuseumApp;
  private els!: {
    loading: HTMLElement;
    loadingBar: HTMLElement;
    loadingPhase: HTMLElement;
    intro: HTMLElement;
    introEras: HTMLElement;
    introStats: HTMLElement;
    btnStart: HTMLButtonElement;
    hud: HTMLElement;
    hudZoneIndex: HTMLElement;
    hudZoneName: HTMLElement;
    hudProgress: HTMLElement;
    hudRingFg: SVGCircleElement;
    zoneBanner: HTMLElement;
    zoneBannerIndex: HTMLElement;
    zoneBannerName: HTMLElement;
    zoneBannerIntro: HTMLElement;
    crosshair: HTMLElement;
    prompt: HTMLElement;
    promptTitle: HTMLElement;
    promptAction: HTMLElement;
    facing: HTMLElement;
    controlsHint: HTMLElement;
    minimap: HTMLCanvasElement;
    minimapWrap: HTMLElement;
    minimapZone: HTMLElement;
    lockHint: HTMLElement;
    audioIco: HTMLElement;
    focusUi: HTMLElement;
    focusZone: HTMLElement;
    focusName: HTMLElement;
    focusEn: HTMLElement;
    focusYears: HTMLElement;
    focusTabExp: HTMLButtonElement;
    focusTabKn: HTMLButtonElement;
    dockExp: HTMLElement;
    dockKn: HTMLElement;
    missionTitle: HTMLElement;
    missionObjective: HTMLElement;
    opGuide: HTMLElement;
    opGuideIcon: HTMLElement;
    opGuideText: HTMLElement;
    missionSteps: HTMLElement;
    missionStatus: HTMLElement;
    missionReadout: HTMLElement;
    missionControls: HTMLElement;
    missionFeedback: HTMLElement;
    missionHint: HTMLButtonElement;
    missionAssist: HTMLButtonElement;
    missionSkip: HTMLButtonElement;
    missionReset: HTMLButtonElement;
    guidePanel: HTMLElement;
    guideStep: HTMLElement;
    guideTitle: HTMLElement;
    guideText: HTMLElement;
    guideCaption: HTMLElement;
    guideArrow: HTMLElement;
    guideDistance: HTMLElement;
    guideLockTip: HTMLElement;
    audioMixer: HTMLElement;
    volMusic: HTMLInputElement;
    volSfx: HTMLInputElement;
    volVoice: HTMLInputElement;
    mixerMute: HTMLButtonElement;
    mixerVoiceState: HTMLElement;
    storyRoot: HTMLElement;
    focusHint: HTMLElement;
    knZone: HTMLElement;
    knTitle: HTMLElement;
    knEn: HTMLElement;
    knYears: HTMLElement;
    knPlace: HTMLElement;
    knTagline: HTMLElement;
    knTiers: HTMLElement;
    knBody: HTMLElement;
    knFigure: HTMLElement;
    knSections: HTMLElement;
    knKeywords: HTMLElement;
    screenOverlay: HTMLElement;
    screenTag: HTMLElement;
    screenNote: HTMLElement;
    crtScreen: HTMLElement;
    toasts: HTMLElement;
    quizPanel: HTMLElement;
    quizKicker: HTMLElement;
    quizTitle: HTMLElement;
    quizProgressBar: HTMLElement;
    quizBody: HTMLElement;
    challengePanel: HTMLElement;
    challengeList: HTMLElement;
    progressPanel: HTMLElement;
    progressBody: HTMLElement;
    mapPanel: HTMLElement;
    mapCanvas: HTMLCanvasElement;
    mapLegend: HTMLElement;
    helpPanel: HTMLElement;
    helpBody: HTMLElement;
    rewardPanel: HTMLElement;
    rewardMedal: HTMLElement;
    rewardKicker: HTMLElement;
    rewardTitle: HTMLElement;
    rewardBody: HTMLElement;
    rewardTips: HTMLElement;
    rewardPrimary: HTMLButtonElement;
    rewardKnowledge: HTMLButtonElement;
    finalePanel: HTMLElement;
    finaleStats: HTMLElement;
    finaleBadges: HTMLElement;
    fade: HTMLElement;
  };

  private currentExhibit: Exhibit | null = null;
  private currentKnowledgeId = '';
  private knowledgeTier: TierLevel = 'middle';
  private missionSteps: string[] = [];
  private missionDone: boolean[] = [];
  private missionHintText = '';
  private missionResetHandler: (() => void) | null = null;
  private modalName: 'quiz' | 'challenge' | 'progress' | 'map' | 'help' | 'reward' | null = null;
  private zoneBannerTimer = 0;
  private toastCount = 0;
  private quiz: QuizState | null = null;
  private resetArmed = false;
  private minimapLast = 0;
  private currentZoneInfo: ZoneInfo | null = null;
  private retro: RetroScreen;
  private storyPlayer: StoryPlayer;
  private storyLoadedId = '';
  private storyLoadedTier = '';
  private autoStoryTimer = 0;
  private autoStoryExhibit: Exhibit | null = null;
  private guideFocused = false;
  private guideHintUntil = 0;
  private audioMixerOpen = false;
  private screenCloseHandler: (() => void) | null = null;
  private rewardHasSecondary = false;

  constructor(app: MuseumApp) {
    this.app = app;
    this.cacheElements();
    this.retro = new RetroScreen(this.els.crtScreen, {
      tag: this.els.screenTag,
      note: this.els.screenNote,
    });
    this.storyPlayer = new StoryPlayer(this.els.storyRoot, app);
    this.storyPlayer.setExpandListener(() => this.syncStoryOpenClass());
    this.bindEvents();
    this.bindAudioMixer();
    this.syncAudioControls();
    this.renderIntro();
  }

  private cacheElements(): void {
    this.els = {
      loading: byId('loading'),
      loadingBar: byId('loading-bar-fill'),
      loadingPhase: byId('loading-phase'),
      intro: byId('intro'),
      introEras: byId('intro-eras'),
      introStats: byId('intro-stats'),
      btnStart: byId<HTMLButtonElement>('btn-start'),
      hud: byId('hud'),
      hudZoneIndex: byId('hud-zone-index'),
      hudZoneName: byId('hud-zone-name'),
      hudProgress: byId('hud-progress'),
      hudRingFg: document.getElementById('hud-ring-fg') as unknown as SVGCircleElement,
      zoneBanner: byId('zone-banner'),
      zoneBannerIndex: byId('zone-banner-index'),
      zoneBannerName: byId('zone-banner-name'),
      zoneBannerIntro: byId('zone-banner-intro'),
      crosshair: byId('crosshair'),
      prompt: byId('prompt'),
      promptTitle: byId('prompt-title'),
      promptAction: byId('prompt-action'),
      facing: byId('facing'),
      controlsHint: byId('controls-hint'),
      minimap: byId<HTMLCanvasElement>('minimap'),
      minimapWrap: byId('minimap-wrap'),
      minimapZone: byId('minimap-zone'),
      lockHint: byId('lock-hint'),
      audioIco: byId('audio-ico'),
      focusUi: byId('focus-ui'),
      focusZone: byId('focus-zone'),
      focusName: byId('focus-name'),
      focusEn: byId('focus-en'),
      focusYears: byId('focus-years'),
      focusTabExp: byId<HTMLButtonElement>('focus-tab-experiment'),
      focusTabKn: byId<HTMLButtonElement>('focus-tab-knowledge'),
      dockExp: byId('dock-experiment'),
      dockKn: byId('dock-knowledge'),
      missionTitle: byId('mission-title'),
      missionObjective: byId('mission-objective'),
      opGuide: byId('op-guide'),
      opGuideIcon: byId('op-guide-icon'),
      opGuideText: byId('op-guide-text'),
      missionSteps: byId('mission-steps'),
      missionStatus: byId('mission-status'),
      missionReadout: byId('mission-readout'),
      missionControls: byId('mission-controls'),
      missionFeedback: byId('mission-feedback'),
      missionHint: byId<HTMLButtonElement>('mission-hint'),
      missionAssist: byId<HTMLButtonElement>('mission-assist'),
      missionSkip: byId<HTMLButtonElement>('mission-skip'),
      missionReset: byId<HTMLButtonElement>('mission-reset'),
      guidePanel: byId('guide-panel'),
      guideStep: byId('guide-step'),
      guideTitle: byId('guide-title'),
      guideText: byId('guide-text'),
      guideCaption: byId('guide-caption'),
      guideArrow: byId('guide-arrow'),
      guideDistance: byId('guide-distance'),
      guideLockTip: byId('guide-lock-tip'),
      audioMixer: byId('audio-mixer'),
      volMusic: byId<HTMLInputElement>('vol-music'),
      volSfx: byId<HTMLInputElement>('vol-sfx'),
      volVoice: byId<HTMLInputElement>('vol-voice'),
      mixerMute: byId<HTMLButtonElement>('mixer-mute'),
      mixerVoiceState: byId('mixer-voice-state'),
      storyRoot: byId('story-player'),
      focusHint: byId('focus-hint'),
      knZone: byId('kn-zone'),
      knTitle: byId('kn-title'),
      knEn: byId('kn-en'),
      knYears: byId('kn-years'),
      knPlace: byId('kn-place'),
      knTagline: byId('kn-tagline'),
      knTiers: byId('kn-tiers'),
      knBody: byId('kn-body'),
      knFigure: byId('kn-figure'),
      knSections: byId('kn-sections'),
      knKeywords: byId('kn-keywords'),
      screenOverlay: byId('screen-overlay'),
      screenTag: byId('screen-overlay-tag'),
      screenNote: byId('screen-overlay-note'),
      crtScreen: byId('crt-screen'),
      toasts: byId('toasts'),
      quizPanel: byId('quiz-panel'),
      quizKicker: byId('quiz-kicker'),
      quizTitle: byId('quiz-title'),
      quizProgressBar: byId('quiz-progress-bar'),
      quizBody: byId('quiz-body'),
      challengePanel: byId('challenge-panel'),
      challengeList: byId('challenge-list'),
      progressPanel: byId('progress-panel'),
      progressBody: byId('progress-body'),
      mapPanel: byId('map-panel'),
      mapCanvas: byId<HTMLCanvasElement>('map-canvas'),
      mapLegend: byId('map-legend'),
      helpPanel: byId('help-panel'),
      helpBody: byId('help-body'),
      rewardPanel: byId('reward-panel'),
      rewardMedal: byId('reward-medal'),
      rewardKicker: byId('reward-kicker'),
      rewardTitle: byId('reward-title'),
      rewardBody: byId('reward-body'),
      rewardTips: byId('reward-tips'),
      rewardPrimary: byId<HTMLButtonElement>('reward-primary'),
      rewardKnowledge: byId<HTMLButtonElement>('reward-knowledge'),
      finalePanel: byId('finale-panel'),
      finaleStats: byId('finale-stats'),
      finaleBadges: byId('finale-badges'),
      fade: byId('fade'),
    };
  }

  private bindEvents(): void {
    this.els.btnStart.addEventListener('click', () => void this.app.startExperience('free'));
    byId('btn-start-guided').addEventListener('click', () => void this.app.startExperience('guide'));
    byId('btn-start-cinema').addEventListener('click', () => void this.app.cinema.start());
    byId('btn-cinema-pause').addEventListener('click', () => this.app.cinema.togglePause());
    byId('btn-cinema-stop').addEventListener('click', () => this.app.cinema.stop());
    byId('btn-intro-guide').addEventListener('click', () => this.app.openHelp());
    byId('btn-progress').addEventListener('click', () => this.app.openProgress());
    byId('btn-map').addEventListener('click', () => this.app.openMap());
    byId('btn-help').addEventListener('click', () => this.app.openHelp());
    byId('btn-audio').addEventListener('click', () => this.toggleAudioMixer());
    byId('mixer-close').addEventListener('click', () => this.toggleAudioMixer(false));
    this.els.mixerMute.addEventListener('click', () => this.app.toggleAudio());
    byId('btn-guide').addEventListener('click', () => this.app.guide?.toggle());
    byId('guide-help').addEventListener('click', () => this.app.guide?.hint());
    byId('guide-teleport').addEventListener('click', () => void this.app.guide?.teleport());
    byId('guide-skip').addEventListener('click', () => this.app.guide?.skip());
    byId('guide-free').addEventListener('click', () => this.app.guide?.setEnabled(false));
    this.els.lockHint.addEventListener('click', () => this.app.requestExploreLock());
    this.els.prompt.addEventListener('click', () => {
      if (this.app.mode === 'explore' && !this.app.cinema.isActive) this.app.interaction.tryInteract();
    });
    this.els.focusTabExp.addEventListener('click', () => this.setDockTab('experiment'));
    this.els.focusTabKn.addEventListener('click', () => this.setDockTab('knowledge'));
    byId('btn-exit-focus').addEventListener('click', () => this.app.closeFocus());
    this.els.missionHint.addEventListener('click', () => {
      if (!this.missionHintText) return;
      this.setMissionStatus(this.missionHintText, 'warn');
      this.app.audio.cue('listen');
      this.app.narrator.speak('跟着右侧的步骤操作，遇到困难就点提示或帮我完成。', 'guide');
    });
    this.els.missionAssist.addEventListener('click', () => {
      this.app.audio.click();
      const ex = this.currentExhibit;
      if (!ex) return;
      this.app.ui.toast('小智正在帮你完成这一步……', 'info', '帮我完成');
      const run = ex.assist ? ex.assist() : ex.debugSolve?.();
      void Promise.resolve(run).catch((err) => console.warn('[ui] assist failed', err));
    });
    this.els.missionSkip.addEventListener('click', () => {
      this.app.audio.click();
      const ex = this.currentExhibit;
      if (!ex) return;
      if (ex.debugSolve) {
        void Promise.resolve(ex.debugSolve()).catch((err) => console.warn('[ui] skip failed', err));
        this.setMissionStatus('已跳过本环节，相关原理可以在「知识讲解」动画里回看。', 'info');
        this.app.ui.toast('已跳过本环节，不会影响后续参观。', 'info');
      }
    });
    this.els.missionReset.addEventListener('click', () => {
      if (!this.missionResetHandler) return;
      this.app.audio.click();
      try {
        this.missionResetHandler();
      } catch (err) {
        console.error('[ui] 实验重置失败', err);
      }
    });
    byId('kn-goto-task').addEventListener('click', () => this.setDockTab('experiment'));
    this.els.knTiers.querySelectorAll<HTMLButtonElement>('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tier = btn.dataset.tier as TierLevel | undefined;
        if (!tier) return;
        this.setKnowledgeTier(tier);
      });
    });
    this.els.rewardPrimary.addEventListener('click', () => this.app.onRewardPrimary());
    this.els.rewardKnowledge.addEventListener('click', () => this.app.onRewardSecondary());
    byId('finale-continue').addEventListener('click', () => this.app.closeFinale());
    byId('finale-archive').addEventListener('click', () => this.app.openArchiveFromFinale());
    document.querySelectorAll<HTMLElement>('[data-close]').forEach((el) => {
      el.addEventListener('click', () => {
        if (el.dataset.close === 'quiz') this.app.closeOverlay();
        else this.app.closeOverlay();
      });
    });
    byId('screen-close').addEventListener('click', () => this.closeScreenOverlay());
    this.els.focusUi.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  /* ====================================================================== */
  /* 加载与开场                                                             */
  /* ====================================================================== */

  setLoading(label: string, ratio: number): void {
    this.els.loadingPhase.textContent = label;
    this.els.loadingBar.style.width = `${Math.max(2, Math.min(100, ratio * 100))}%`;
  }

  hideLoading(): void {
    this.els.loading.classList.add('hidden');
  }

  showIntro(): void {
    this.hideLoading();
    this.renderIntro();
    this.els.intro.classList.remove('fading-out');
    this.els.intro.classList.remove('hidden');
  }

  hideIntro(): void {
    this.els.intro.classList.remove('fading-out');
    this.els.intro.classList.add('hidden');
  }

  /** 将开场封面直接平滑淡出露出已就绪的 3D 场景，避免先黑屏再淡入 */
  async crossfadeIntroOut(): Promise<void> {
    if (this.els.intro.classList.contains('hidden')) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.hideIntro();
      return;
    }
    this.els.intro.classList.add('fading-out');
    await delay(280);
    this.hideIntro();
  }

  isIntroVisible(): boolean {
    return !this.els.intro.classList.contains('hidden');
  }

  private renderIntro(): void {
    const p = this.app.progress;
    const known = Object.keys(KNOWLEDGE).length;
    const visited = p.visitedZones.length;
    byId('btn-start-guided').textContent = visited > 0 || p.learnedCount > 0 ? '继续导览' : '跟随小智';
    this.els.introStats.innerHTML = `
      <span><b>6</b> 大历史展区</span>
      <span><b>${known}</b> 件馆藏展品</span>
      <span><b>6</b> 枚探索徽章</span>
      <span><b>${p.percent}%</b> 探索完成度</span>
      ${p.visitedZones.length > 0 || p.learnedCount > 0 ? '<span class="save-note">已发现上次的参观记录</span>' : ''}
    `;
    this.els.introEras.innerHTML = ZONES.map((zone) => {
      const done = p.isZoneCompleted(zone.id);
      const visitedZone = p.isZoneVisited(zone.id);
      const state = done ? '已点亮徽章' : visitedZone ? '已探索' : '待探索';
      return `<div class="intro-era" style="--era-accent:${zone.accentCss}">
        <div class="num">SECTOR ${pad2(zone.index)}</div>
        <div class="era-name">${esc(zone.name)}</div>
        <div class="era-year">${esc(zone.era)}</div>
        <div class="era-state">${state}</div>
      </div>`;
    }).join('');
  }

  async fadeOut(durationMs = 420): Promise<void> {
    this.els.fade.classList.add('on');
    await delay(durationMs);
  }

  async fadeIn(durationMs = 420): Promise<void> {
    this.els.fade.classList.remove('on');
    await delay(durationMs);
  }

  /* ====================================================================== */
  /* HUD 与提示                                                             */
  /* ====================================================================== */

  showHud(): void {
    this.els.hud.classList.remove('hidden');
    this.els.controlsHint.classList.remove('hidden');
    this.els.minimapWrap.classList.remove('hidden');
    this.updateProgressHUD();
    this.updateMinimap(true);
  }

  hideHud(): void {
    this.els.hud.classList.add('hidden');
    this.els.controlsHint.classList.add('hidden');
    this.els.minimapWrap.classList.add('hidden');
    this.hidePrompt();
    this.els.crosshair.classList.add('hidden');
    this.hideZoneBanner();
  }

  hideExploreHudForFocus(): void {
    this.els.hud.classList.add('hidden');
    this.els.controlsHint.classList.add('hidden');
    this.els.minimapWrap.classList.add('hidden');
    this.hidePrompt();
    this.els.crosshair.classList.add('hidden');
    this.els.lockHint.classList.add('hidden');
    this.setFacing(null);
    this.hideZoneBanner();
  }

  setZone(zone: ZoneInfo | null): void {
    this.currentZoneInfo = zone;
    const accent = zone?.accentCss ?? '#c9a24a';
    document.documentElement.style.setProperty('--zone-accent', accent);
    document.documentElement.style.setProperty('--page-accent', accent);
    this.els.hudZoneIndex.textContent = zone ? pad2(zone.index) : '中央';
    this.els.hudZoneName.textContent = zone ? zone.name : '中央大厅 · 时间轴';
    this.els.minimapZone.textContent = zone ? zone.name : '中央大厅';
    this.updateMinimap(true);
  }

  setAccent(accentCss: string): void {
    document.documentElement.style.setProperty('--page-accent', accentCss);
  }

  showZoneBanner(zone: ZoneInfo): void {
    window.clearTimeout(this.zoneBannerTimer);
    this.els.zoneBannerIndex.textContent = pad2(zone.index);
    this.els.zoneBannerName.textContent = zone.name;
    this.els.zoneBannerIntro.textContent = zone.intro;
    this.els.zoneBanner.style.setProperty('--zone-accent', zone.accentCss);
    this.els.zoneBanner.classList.remove('hidden');
    this.zoneBannerTimer = window.setTimeout(() => this.hideZoneBanner(), 8200);
  }

  hideZoneBanner(): void {
    window.clearTimeout(this.zoneBannerTimer);
    this.els.zoneBanner.classList.add('hidden');
  }

  updateProgressHUD(): void {
    const percent = this.app.progress.percent;
    this.els.hudProgress.textContent = `${percent}%`;
    if (this.els.hudRingFg) {
      const offset = RING_CIRCUMFERENCE * (1 - percent / 100);
      this.els.hudRingFg.style.strokeDashoffset = String(offset);
    }
  }

  showPrompt(title: string, action: string, accentCss: string): void {
    this.els.promptTitle.textContent = title;
    this.els.promptAction.textContent = this.app.player.touch.active ? '进入互动' : action;
    this.els.prompt.style.setProperty('--prompt-accent', accentCss);
    this.els.prompt.classList.remove('hidden');
    this.els.crosshair.classList.add('has-target');
  }

  hidePrompt(): void {
    this.els.prompt.classList.add('hidden');
    this.els.crosshair.classList.remove('has-target');
  }

  setCrosshair(show: boolean, targeted = false): void {
    this.els.crosshair.classList.toggle('hidden', !show);
    this.els.crosshair.classList.toggle('has-target', show && targeted);
  }

  setFacing(text: string | null, _zoneName?: string | null): void {
    if (text) {
      this.els.facing.textContent = text;
      this.els.facing.classList.remove('hidden');
    } else {
      this.els.facing.classList.add('hidden');
    }
  }

  showLockHint(show: boolean): void {
    this.els.lockHint.classList.toggle('hidden', !show);
  }

  setAudioMuted(muted: boolean): void {
    this.els.audioIco.textContent = muted ? '⊘' : '♪';
    byId('btn-audio').title = muted ? '声音已关闭（打开声音设置）' : '声音设置';
    this.els.mixerMute.textContent = muted ? '恢复声音' : '全部静音';
    this.els.mixerVoiceState.textContent = this.app.narrator.available
      ? this.app.narrator.isEnabled
        ? '官方人声已就绪（海星）'
        : '语音已关闭（字幕仍显示）'
      : '人声文件未加载，将显示字幕';
  }

  /* ------------------------------ 小智导览 ------------------------------ */

  showGuide(view: {
    visible: boolean;
    step: string;
    title: string;
    text: string;
    distance: number;
    arrow: number;
    canTeleport: boolean;
    mode: string;
  }): void {
    this.guideHintUntil = 0;
    this.els.guidePanel.classList.remove('hidden');
    document.body.classList.add('guide-on');
    this.updateGuide(view);
  }

  updateGuide(view: {
    visible: boolean;
    step: string;
    title: string;
    text: string;
    distance: number;
    arrow: number;
    canTeleport: boolean;
    mode: string;
  }): void {
    this.els.guideStep.textContent = view.step;
    this.els.guideTitle.textContent = view.title;
    if (this.els.guideText.textContent !== view.text && performance.now() > this.guideHintUntil) {
      this.els.guideText.textContent = view.text;
    }
    this.els.guideDistance.textContent = view.distance > 0.5 ? `${Math.round(view.distance)} 米` : '就在附近';
    this.els.guideArrow.style.transform = `rotate(${view.arrow}rad)`;
    this.els.guidePanel.dataset.mode = view.mode;
    const teleportBtn = byId<HTMLButtonElement>('guide-teleport');
    teleportBtn.disabled = !view.canTeleport;
    this.els.guideLockTip.classList.toggle('hidden', !this.app.player.locked);
    this.els.guidePanel.classList.toggle('hidden', !view.visible);
  }

  hideGuide(): void {
    this.els.guidePanel.classList.add('hidden');
    this.els.guideCaption.classList.add('hidden');
    document.body.classList.remove('guide-on');
  }

  showGuideCaption(text: string): void {
    this.els.guideCaption.textContent = text;
    this.els.guideCaption.classList.remove('hidden');
    window.clearTimeout((this as unknown as { guideCaptionTimer?: number }).guideCaptionTimer);
    (this as unknown as { guideCaptionTimer?: number }).guideCaptionTimer = window.setTimeout(() => {
      this.els.guideCaption.classList.add('hidden');
    }, 7000);
  }

  setGuideHint(text: string): void {
    this.guideHintUntil = performance.now() + 2600;
    this.els.guideText.textContent = text;
    this.els.guidePanel.classList.add('hint');
    window.setTimeout(() => this.els.guidePanel.classList.remove('hint'), 1800);
  }

  clearGuideCaption(): void {
    this.els.guideCaption.textContent = '';
    this.els.guideCaption.classList.add('hidden');
    window.clearTimeout((this as unknown as { guideCaptionTimer?: number }).guideCaptionTimer);
  }

  setGuideFocusLine(line: string): void {
    this.setMissionStatus(`小智：${line}`, 'info');
    this.showGuideCaption(line);
  }

  /* ------------------------------ 声音设置 ------------------------------ */

  private bindAudioMixer(): void {
    const update = () => {
      const settings = this.app.audio.getSettings();
      this.app.audio.setBusVolume('music', Number(this.els.volMusic.value) / 100);
      this.app.audio.setBusVolume('sfx', Number(this.els.volSfx.value) / 100);
      this.app.audio.setBusVolume('voice', Number(this.els.volVoice.value) / 100);
      this.app.narrator.setVolume(Number(this.els.volVoice.value) / 100);
      this.app.narrator.setEnabled(Number(this.els.volVoice.value) > 0.01 && !settings.muted);
      this.els.mixerVoiceState.textContent = this.app.narrator.available ? '官方人声已就绪（海星）' : '人声文件未加载，将显示字幕';
      this.app.audio.click();
    };
    this.els.volMusic.addEventListener('input', update);
    this.els.volSfx.addEventListener('input', update);
    this.els.volVoice.addEventListener('input', update);
  }

  syncAudioControls(): void {
    const s = this.app.audio.getSettings();
    this.els.volMusic.value = String(Math.round(s.music * 100));
    this.els.volSfx.value = String(Math.round(s.sfx * 100));
    this.els.volVoice.value = String(Math.round(s.voice * 100));
    this.app.narrator.setVolume(s.voice);
    this.app.narrator.setEnabled(s.voice > 0.01 && !s.muted);
    this.setAudioMuted(s.muted);
  }

  toggleAudioMixer(force?: boolean): void {
    const open = typeof force === 'boolean' ? force : this.els.audioMixer.classList.contains('hidden');
    this.audioMixerOpen = open;
    this.els.audioMixer.classList.toggle('hidden', !open);
    if (open) {
      // 声音面板需要鼠标拖动滑杆，先释放指针锁定
      this.app.player.releaseLock();
      this.syncAudioControls();
      this.app.audio.init();
      this.app.audio.click();
    }
  }

  isAudioMixerOpen(): boolean {
    return this.audioMixerOpen;
  }

  /* ------------------------------ 动画舞台 ------------------------------ */

  private ensureStory(autoPlay = true): void {
    const ex = this.currentExhibit;
    if (!ex) {
      this.storyPlayer.clear();
      this.storyLoadedId = '';
      return;
    }
    let story;
    if (ex.id === 'ai-history') {
      story = loadAIHistoryStory();
    } else {
      story = loadKnowledgeStory(ex.knowledgeId, this.knowledgeTier);
    }
    if (!story) {
      this.storyPlayer.clear();
      this.storyLoadedId = '';
      return;
    }
    const key = `${story.id}:${story.tier}`;
    if (key === this.storyLoadedTier && this.storyPlayer.hasStory) {
      if (autoPlay && !this.storyPlayer.isPlaying) this.storyPlayer.play();
      return;
    }
    this.storyLoadedId = story.id;
    this.storyLoadedTier = key;
    this.storyPlayer.load(
      story,
      (finished, skipped) => {
        if (this.app.cinema.isActive) return;
        if (finished.id === 'ai-history') {
          this.app.progress.markAIHistoryDone(skipped);
          if (!skipped) {
            this.app.audio.badge();
            this.toast('AI 简史已看完，可以回到中央大厅准备结业。', 'good', '最后的拼图');
          }
        } else if (skipped) {
          this.app.progress.markStorySkipped(finished.id);
        } else {
          this.app.progress.markKnowledge(finished.id, finished.tier as TierLevel);
          this.app.progress.markStorySeen(finished.id);
          this.app.audio.step();
        }
        if (this.autoStoryExhibit === ex && this.storyPlayer.isExpanded) {
          window.clearTimeout(this.autoStoryTimer);
          this.autoStoryTimer = window.setTimeout(() => {
            if (this.currentExhibit === ex && this.storyPlayer.hasEnded) this.collapseStory();
          }, skipped ? 0 : 1000);
        }
      },
      autoPlay,
    );
  }

  pauseStory(): void {
    this.storyPlayer.pause();
  }

  dispose(): void {
    window.clearTimeout(this.autoStoryTimer);
    this.storyPlayer.dispose();
  }

  resumeStory(): void {
    if (this.storyPlayer.hasStory && !this.storyPlayer.hasEnded) this.storyPlayer.play();
  }

  hasStoryEnded(): boolean {
    return this.storyPlayer.hasEnded;
  }

  playStoryFullscreen(): boolean {
    this.setDockTab('knowledge', false);
    if (!this.storyPlayer.hasStory) return false;
    this.expandStory();
    this.storyPlayer.play();
    return true;
  }

  setCinema(active: boolean): void {
    document.body.classList.toggle('cinema-on', active);
    byId('cinema-controls').classList.toggle('hidden', !active);
    this.els.intro.inert = active;
    this.els.screenOverlay.inert = active;
    this.syncStoryOpenClass();
    this.setCinemaPaused(false);
    if (active) byId('cinema-chapter').focus();
  }

  setCinemaPaused(paused: boolean): void {
    const button = byId('btn-cinema-pause');
    button.textContent = paused ? '继续播放' : '暂停';
    button.setAttribute('aria-pressed', String(paused));
  }

  setCinemaChapter(title: string, caption: string): void {
    const heading = byId('cinema-chapter');
    if (heading.textContent !== title) heading.textContent = title;
    const subtitle = byId('cinema-caption');
    subtitle.textContent = caption;
    subtitle.classList.toggle('hidden', !caption);
  }

  isStoryExpanded(): boolean {
    return this.storyPlayer.isExpanded;
  }

  collapseStory(): void {
    this.storyPlayer.setExpanded(false);
  }

  expandStory(): void {
    this.storyPlayer.setExpanded(true);
  }

  private syncStoryOpenClass(): void {
    const expanded = this.storyPlayer.isExpanded;
    const cinema = this.app.cinema.isActive;
    document.body.classList.toggle('story-expanded-open', expanded);
    this.els.focusUi.inert = cinema || expanded;
    this.app.engine.setRenderingEnabled(!expanded);
  }

  getStoryInfo(): { playing: boolean; expanded: boolean; hasStory: boolean } {
    return { playing: this.storyPlayer.isPlaying, expanded: this.storyPlayer.isExpanded, hasStory: this.storyPlayer.hasStory };
  }

  toast(text: string, tone: Tone = 'info', title?: string): void {
    const icon = tone === 'good' ? '✓' : tone === 'bad' ? '!' : tone === 'warn' ? '△' : '◈';
    const color = tone === 'good' ? '#6fe0a8' : tone === 'bad' ? '#ff9c8a' : tone === 'warn' ? '#f0c368' : '#d9c28a';
    const el = document.createElement('div');
    el.className = 'toast';
    el.style.setProperty('--toast-accent', color);
    el.innerHTML = `<span class="toast-icon">${icon}</span><div>${title ? `<strong>${esc(title)}</strong><br/>` : ''}${esc(text)}</div>`;
    this.els.toasts.appendChild(el);
    this.toastCount++;
    if (this.toastCount > 5) {
      const first = this.els.toasts.firstElementChild;
      first?.remove();
      this.toastCount--;
    }
    window.setTimeout(() => {
      el.classList.add('leaving');
      window.setTimeout(() => {
        el.remove();
        this.toastCount = Math.max(0, this.toastCount - 1);
      }, 380);
    }, 3600);
  }

  /* ====================================================================== */
  /* 小地图                                                                 */
  /* ====================================================================== */

  updateMinimap(force = false): void {
    const now = performance.now();
    if (!force && now - this.minimapLast < 110) return;
    this.minimapLast = now;
    const ctx = this.els.minimap.getContext('2d');
    if (!ctx) return;
    const W = this.els.minimap.width;
    const H = this.els.minimap.height;
    ctx.clearRect(0, 0, W, H);
    const cx = W / 2;
    const cy = H / 2;
    const scale = W / 78;
    const p = this.app.progress;

    // 展区扇形
    for (const zone of ZONES) {
      const a = zone.angle;
      const start = Math.PI / 2 - a - Math.PI / 6;
      const end = Math.PI / 2 - a + Math.PI / 6;
      ctx.beginPath();
      ctx.arc(cx, cy, 34 * scale, start, end);
      ctx.arc(cx, cy, 19 * scale, end, start, true);
      ctx.closePath();
      const done = p.isZoneCompleted(zone.id);
      const visited = p.isZoneVisited(zone.id);
      ctx.fillStyle = done
        ? hexToRgba(zone.accent, 0.58)
        : visited
          ? hexToRgba(zone.accent, 0.28)
          : 'rgba(255,255,255,0.055)';
      ctx.fill();
      ctx.strokeStyle = done ? hexToRgba(zone.accent, 0.9) : 'rgba(255,255,255,0.14)';
      ctx.lineWidth = done ? 2 : 1;
      ctx.stroke();

      // 展区编号
      const nr = 26.6 * scale;
      const nx = cx + Math.sin(a) * nr;
      const ny = cy + Math.cos(a) * nr;
      ctx.fillStyle = done || visited ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.32)';
      ctx.font = `600 ${Math.round(W * 0.038)}px "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(done ? '✓' : String(zone.index), nx, ny);
    }

    // 中央大厅
    ctx.beginPath();
    ctx.arc(cx, cy, 19 * scale, 0, TAU);
    ctx.fillStyle = 'rgba(201,162,74,0.1)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(226,191,116,0.5)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 4.2 * scale, 0, TAU);
    ctx.strokeStyle = 'rgba(226,191,116,0.45)';
    ctx.stroke();

    // 挑战台
    const kx = cx + Math.sin(Math.PI / 2) * 12.5 * scale;
    const ky = cy + Math.cos(Math.PI / 2) * 12.5 * scale;
    ctx.save();
    ctx.translate(kx, ky);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = 'rgba(226,191,116,0.9)';
    ctx.fillRect(-2.5, -2.5, 5, 5);
    ctx.restore();

    // AI 年轮
    const ax = cx + Math.sin((210 * Math.PI) / 180) * 15 * scale;
    const ay = cy + Math.cos((210 * Math.PI) / 180) * 15 * scale;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = 'rgba(147,166,255,0.9)';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(-3, -3, 6, 6);
    ctx.restore();

    // 玩家
    const px = cx + this.app.player.x * scale;
    const py = cy + this.app.player.z * scale;
    const fwdX = -Math.sin(this.app.player.yaw);
    const fwdY = -Math.cos(this.app.player.yaw);
    const angle = Math.atan2(fwdY, fwdX);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle + Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fillStyle = '#fff3d0';
    ctx.shadowColor = 'rgba(255,220,150,0.9)';
    ctx.shadowBlur = 8;
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(px, py, 10, 0, TAU);
    ctx.strokeStyle = 'rgba(255,240,200,0.18)';
    ctx.stroke();

    // 小智的下一站：虚线 + 金色星标
    const target = this.app.guide?.isActive ? this.app.guide.getTargetWorld() : null;
    if (target) {
      const tx = cx + target.x * scale;
      const ty = cy + target.z * scale;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(tx, ty);
      ctx.strokeStyle = 'rgba(226,191,116,0.55)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.translate(tx, ty);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#f2d48f';
      ctx.shadowColor = 'rgba(255,220,150,0.9)';
      ctx.shadowBlur = 10;
      ctx.fillRect(-4.5, -4.5, 9, 9);
      ctx.restore();
    }
  }

  /* ====================================================================== */
  /* 展品聚焦                                                               */
  /* ====================================================================== */

  enterFocus(exhibit: Exhibit): void {
    this.currentExhibit = exhibit;
    this.currentKnowledgeId = exhibit.knowledgeId;
    this.knowledgeTier = this.app.defaultTier;
    this.storyPlayer.clear();
    this.storyLoadedId = '';
    this.storyLoadedTier = '';
    const knowledge = KNOWLEDGE[exhibit.knowledgeId];
    const zone = exhibit.zone;
    this.setAccent(zone.accentCss);
    this.els.focusZone.textContent = zone.index > 0 ? `${pad2(zone.index)} · ${zone.name}` : zone.name;
    this.els.focusName.textContent = knowledge?.name ?? exhibit.name;
    this.els.focusEn.textContent = knowledge?.enName ?? zone.enName ?? 'EXHIBIT';
    this.els.focusYears.textContent = knowledge?.years ?? exhibit.years;
    this.els.focusHint.textContent = exhibit.focusHint || '拖动可旋转观察 · 滚轮缩放 · 按 Esc 结束互动';
    this.hideExploreHudForFocus();
    this.els.focusUi.classList.remove('hidden');
    this.resetMissionUI();
    this.els.dockExp.scrollTop = 0;
    this.els.dockKn.scrollTop = 0;
    this.renderKnowledge();
    this.setDockTab('experiment');
    this.els.screenOverlay.classList.add('hidden');
  }

  exitFocus(): void {
    window.clearTimeout(this.autoStoryTimer);
    this.autoStoryExhibit = null;
    this.closeScreenOverlay();
    this.storyPlayer.clear();
    this.storyLoadedId = '';
    this.storyLoadedTier = '';
    this.els.focusUi.classList.add('hidden');
    this.els.missionControls.innerHTML = '';
    this.els.missionReadout.innerHTML = '';
    this.currentExhibit = null;
    this.currentKnowledgeId = '';
    this.missionResetHandler = null;
    this.missionHintText = '';
    this.els.focusHint.textContent = '';
    if (this.currentZoneInfo) this.setAccent(this.currentZoneInfo.accentCss);
  }

  setDockTab(tab: 'experiment' | 'knowledge', autoPlay = true): void {
    const isKnowledge = tab === 'knowledge';
    this.els.focusTabExp.classList.toggle('active', !isKnowledge);
    this.els.focusTabKn.classList.toggle('active', isKnowledge);
    this.els.dockExp.classList.toggle('hidden', isKnowledge);
    this.els.dockKn.classList.toggle('hidden', !isKnowledge);
    this.els.storyRoot.classList.toggle('hidden', !isKnowledge);
    if (isKnowledge) {
      this.renderKnowledge();
      this.ensureStory(autoPlay);
    } else {
      this.pauseStory();
    }
  }

  private setKnowledgeTier(tier: TierLevel): void {
    this.knowledgeTier = tier;
    this.renderKnowledge();
    this.ensureStory(true);
    this.app.audio.click();
  }

  private renderKnowledge(): void {
    const knowledge = KNOWLEDGE[this.currentKnowledgeId];
    const exhibit = this.currentExhibit;
    this.els.knTiers.querySelectorAll<HTMLButtonElement>('button').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tier === this.knowledgeTier);
    });
    if (!knowledge) {
      this.els.knZone.textContent = exhibit?.zone.name ?? '中央大厅';
      this.els.knTitle.textContent = exhibit?.customKnowledge?.title ?? exhibit?.name ?? '展品';
      this.els.knEn.textContent = exhibit?.zone.enName ?? 'GRAND HALL';
      this.els.knYears.textContent = exhibit?.years ?? '常设展项';
      this.els.knPlace.textContent = '计算机文明探索馆';
      this.els.knTagline.textContent =
        exhibit?.id === 'ai-history'
          ? '从达特茅斯会议到生成式 AI，一条看得见的 AI 发展线。'
          : '本展台用于导览与知识挑战，请使用互动实验面板。';
      this.els.knBody.innerHTML = exhibit?.customKnowledge
        ? `<p class="kn-lead">${esc(exhibit.customKnowledge.lead)}</p>
           <ul class="kn-points">${exhibit.customKnowledge.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>`
        : '<p class="kn-lead">请查看互动实验面板，完成这里的探索任务。</p>';
      this.els.knFigure.innerHTML = '';
      this.els.knSections.innerHTML = '';
      this.els.knKeywords.innerHTML = '';
      this.els.knTiers.classList.add('hidden');
      return;
    }
    this.els.knTiers.classList.remove('hidden');
    this.els.storyRoot.classList.remove('hidden');
    const zone = ZONE_BY_ID[knowledge.zoneId];
    this.els.knZone.textContent = `SECTOR ${pad2(zone.index)} · ${zone.name}`;
    this.els.knTitle.textContent = knowledge.name;
    this.els.knEn.textContent = knowledge.enName;
    this.els.knYears.textContent = knowledge.years;
    this.els.knPlace.textContent = knowledge.place;
    this.els.knTagline.textContent = knowledge.tagline;

    const tier = knowledge.tiers[this.knowledgeTier];
    this.els.knBody.innerHTML = `
      <div class="mono-note" style="margin-bottom:8px">${esc(TIER_LABELS[this.knowledgeTier])}段讲解 · ${esc(TIER_HINTS[this.knowledgeTier])}</div>
      <p class="kn-lead">${esc(tier.lead)}</p>
      <ul class="kn-points">${tier.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
      ${tier.analogy ? `<div class="kn-analogy"><b>打个比方</b><br/>${esc(tier.analogy)}</div>` : ''}
    `;

    this.els.knFigure.innerHTML = '';
    this.els.knFigure.classList.add('hidden');

    this.els.knSections.innerHTML = `
      <details class="kn-section" open>
        <summary>发明背景</summary>
        <div class="kn-section-body"><p>${esc(knowledge.background)}</p></div>
      </details>
      <details class="kn-section">
        <summary>核心技术原理</summary>
        <div class="kn-section-body"><ul>${knowledge.principle.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div>
      </details>
      <details class="kn-section">
        <summary>历史意义</summary>
        <div class="kn-section-body"><p>${esc(knowledge.significance)}</p></div>
      </details>
      <details class="kn-section">
        <summary>有趣的科学知识</summary>
        <div class="kn-section-body"><p>${esc(knowledge.funFact)}</p></div>
      </details>
    `;

    this.els.knKeywords.innerHTML = knowledge.keywords.map((k) => `<span>${esc(k)}</span>`).join('');
  }

  /* ====================================================================== */
  /* 互动实验面板                                                           */
  /* ====================================================================== */

  private resetMissionUI(): void {
    window.clearTimeout(this.autoStoryTimer);
    this.missionSteps = [];
    this.missionDone = [];
    this.missionHintText = '';
    this.missionResetHandler = null;
    this.els.missionTitle.textContent = '互动实验';
    this.els.missionObjective.textContent = '';
    this.els.missionSteps.innerHTML = '';
    this.els.missionStatus.classList.add('hidden');
    this.els.missionStatus.textContent = '';
    this.els.missionReadout.innerHTML = '';
    this.els.missionControls.innerHTML = '';
    this.els.missionFeedback.classList.add('hidden');
    this.els.opGuide.classList.add('hidden');
    this.els.missionFeedback.innerHTML = '';
    this.els.missionHint.classList.add('hidden');
    this.els.missionReset.classList.add('hidden');
    this.els.missionSteps.classList.remove('hidden');
  }

  beginExperiment(config: ExperimentConfig): void {
    this.resetMissionUI();
    this.missionSteps = [...config.steps];
    this.missionDone = config.steps.map(() => false);
    if (config.hint) this.setMissionHint(config.hint);
    this.els.missionTitle.textContent = config.title;
    this.els.missionObjective.textContent = config.objective;
    this.renderOperationGuide();
    this.renderMissionSteps();
    this.setDockTab('experiment');
  }

  private renderOperationGuide(): void {
    const ex = this.currentExhibit;
    if (!ex || !ex.guideAction) {
      this.els.opGuide.classList.add('hidden');
      return;
    }
    const icons: Record<string, string> = {
      click: '🖱 操作',
      drag: '✋ 操作',
      slider: '🎚 调节',
      type: '⌨ 终端',
      buttons: '🔘 操作',
      look: '👁 观察',
    };
    this.els.opGuideIcon.textContent = icons[ex.guideInput] ?? '🖱 操作';
    this.els.opGuideText.textContent = ex.guideAction;
    this.els.opGuide.classList.remove('hidden');
  }

  setMissionTitle(title: string): void {
    this.els.missionTitle.textContent = title;
  }

  setMissionObjective(text: string): void {
    this.els.missionObjective.textContent = text;
  }

  setMissionSteps(done: boolean[]): void {
    const finished = this.missionSteps.length > 0 && this.missionSteps.every((_, index) => done[index]);
    const wasFinished = this.missionSteps.every((_, index) => this.missionDone[index]);
    this.missionDone = [...done];
    this.renderMissionSteps();
    const exhibit = this.currentExhibit;
    if (!finished || wasFinished || !exhibit || this.autoStoryExhibit || !this.app.canAutoPlayExperimentStory(exhibit)) return;
    window.clearTimeout(this.autoStoryTimer);
    this.autoStoryTimer = window.setTimeout(() => {
      if (document.hidden || this.currentExhibit !== exhibit || this.els.focusTabKn.classList.contains('active') ||
        !this.app.canAutoPlayExperimentStory(exhibit) || !this.missionSteps.every((_, index) => this.missionDone[index])) return;
      this.closeScreenOverlay();
      if (this.playStoryFullscreen()) this.autoStoryExhibit = exhibit;
    }, 1300);
  }

  completeMissionStep(index: number): void {
    if (index < 0 || index >= this.missionDone.length) return;
    const done = [...this.missionDone];
    done[index] = true;
    this.setMissionSteps(done);
  }

  private renderMissionSteps(): void {
    if (this.missionSteps.length === 0) {
      this.els.missionSteps.classList.add('hidden');
      return;
    }
    this.els.missionSteps.classList.remove('hidden');
    let currentSet = false;
    this.els.missionSteps.innerHTML = this.missionSteps
      .map((label, i) => {
        const done = !!this.missionDone[i];
        let cls = 'mission-step';
        if (done) cls += ' done';
        else if (!currentSet) {
          cls += ' current';
          currentSet = true;
        }
        return `<div class="${cls}"><span class="step-idx">${done ? '✓' : i + 1}</span><span class="step-label">${esc(label)}</span></div>`;
      })
      .join('');
  }

  setMissionStatus(text: string, tone: Tone = 'info'): void {
    this.els.missionStatus.textContent = text;
    this.els.missionStatus.className = `mission-status${tone === 'info' ? '' : ` tone-${tone}`}`;
  }

  clearMissionStatus(): void {
    this.els.missionStatus.textContent = '';
    this.els.missionStatus.className = 'mission-status hidden';
  }

  setMissionReadout(content: string | HTMLElement | null): void {
    if (content === null) {
      this.els.missionReadout.innerHTML = '';
      return;
    }
    if (typeof content === 'string') this.els.missionReadout.innerHTML = content;
    else {
      this.els.missionReadout.innerHTML = '';
      this.els.missionReadout.appendChild(content);
    }
  }

  getMissionControlsHost(): HTMLElement {
    return this.els.missionControls;
  }

  setMissionControls(content: HTMLElement | HTMLElement[] | null): void {
    this.els.missionControls.innerHTML = '';
    if (!content) return;
    if (Array.isArray(content)) content.forEach((c) => this.els.missionControls.appendChild(c));
    else this.els.missionControls.appendChild(content);
  }

  clearMissionControls(): void {
    this.els.missionControls.innerHTML = '';
  }

  setMissionFeedback(html: string, tone: 'good' | 'bad' | 'info' = 'info'): void {
    this.els.missionFeedback.innerHTML = html;
    this.els.missionFeedback.className = `mission-feedback${tone === 'info' ? '' : ` ${tone}`}`;
  }

  clearMissionFeedback(): void {
    this.els.missionFeedback.innerHTML = '';
    this.els.missionFeedback.className = 'mission-feedback hidden';
  }

  setMissionHint(text: string): void {
    this.missionHintText = text;
    this.els.missionHint.classList.toggle('hidden', !text);
  }

  setMissionReset(handler: (() => void) | null): void {
    this.missionResetHandler = handler;
    this.els.missionReset.classList.toggle('hidden', !handler);
  }

  setFocusHint(text: string): void {
    this.els.focusHint.textContent = text;
  }

  /* ====================================================================== */
  /* 模态框框架                                                             */
  /* ====================================================================== */

  showModal(name: 'quiz' | 'challenge' | 'progress' | 'map' | 'help' | 'reward'): void {
    this.modalName = name;
    const map: Record<string, HTMLElement> = {
      quiz: this.els.quizPanel,
      challenge: this.els.challengePanel,
      progress: this.els.progressPanel,
      map: this.els.mapPanel,
      help: this.els.helpPanel,
      reward: this.els.rewardPanel,
    };
    for (const [key, el] of Object.entries(map)) {
      el.classList.toggle('hidden', key !== name);
    }
    this.app.audio.open();
  }

  hideModal(): void {
    this.els.quizPanel.classList.add('hidden');
    this.els.challengePanel.classList.add('hidden');
    this.els.progressPanel.classList.add('hidden');
    this.els.mapPanel.classList.add('hidden');
    this.els.helpPanel.classList.add('hidden');
    this.els.rewardPanel.classList.add('hidden');
    this.modalName = null;
  }

  getOpenModal(): string | null {
    return this.modalName;
  }

  /* ====================================================================== */
  /* 奖励                                                                   */
  /* ====================================================================== */

  showReward(payload: RewardPayload): void {
    this.els.rewardKicker.textContent = payload.kicker;
    this.els.rewardTitle.textContent = payload.title;
    this.els.rewardBody.textContent = payload.body;
    this.els.rewardTips.innerHTML = payload.tips ? payload.tips : '';
    this.els.rewardTips.style.display = payload.tips ? '' : 'none';
    this.els.rewardMedal.innerHTML = payload.iconKind
      ? badgeIconSvg(payload.iconKind, 40)
      : payload.iconHtml ?? '◈';
    this.els.rewardMedal.style.color = payload.accent ?? '#8e6d26';
    this.els.rewardPrimary.textContent = payload.primaryLabel ?? '继续探索 →';
    this.rewardHasSecondary = !!payload.secondaryLabel;
    this.els.rewardKnowledge.classList.toggle('hidden', !payload.secondaryLabel);
    if (payload.secondaryLabel) this.els.rewardKnowledge.textContent = payload.secondaryLabel;
    this.showModal('reward');
  }

  /* ====================================================================== */
  /* 知识挑战                                                               */
  /* ====================================================================== */

  openQuizView(zoneId: ZoneId | 'final'): void {
    const isFinal = zoneId === 'final';
    const questions = isFinal ? FINAL_QUIZ : (ZONE_QUIZZES[zoneId]?.questions ?? []);
    this.quiz = {
      zoneId,
      questions,
      index: 0,
      correct: 0,
      answered: false,
      selected: null,
      finished: false,
      recorded: false,
      eliminated: [],
    };
    const zone = isFinal ? null : ZONE_BY_ID[zoneId];
    this.els.quizKicker.textContent = isFinal ? 'FINAL CHALLENGE · 终极挑战' : `KNOWLEDGE CHALLENGE · SECTOR ${pad2(zone?.index ?? 0)}`;
    this.els.quizTitle.textContent = isFinal ? '终极知识挑战' : `${zone?.name ?? ''} · 知识挑战`;
    if (questions.length === 0) {
      this.els.quizBody.innerHTML = '<p style="font-size:13px;color:#6c757d">题库暂时为空，请稍后再来。</p>';
      this.els.quizProgressBar.style.width = '0%';
      return;
    }
    this.renderQuiz();
  }

  private renderQuiz(): void {
    const quiz = this.quiz;
    if (!quiz) return;
    if (quiz.finished) {
      this.renderQuizResult();
      return;
    }
    const q = quiz.questions[quiz.index];
    const total = quiz.questions.length;
    this.els.quizProgressBar.style.width = `${((quiz.index + (quiz.answered ? 1 : 0)) / total) * 100}%`;
    const letters = ['A', 'B', 'C', 'D'];
    const optionsHtml = q.options
      .map((opt, i) => {
        let cls = 'quiz-option';
        const eliminated = !quiz.answered && quiz.eliminated.includes(i);
        if (eliminated) cls += ' eliminated';
        if (quiz.answered) {
          if (i === q.answer) cls += ' correct';
          else if (i === quiz.selected) cls += ' wrong';
        }
        return `<button class="${cls}" data-index="${i}" ${quiz.answered || eliminated ? 'disabled' : ''}>
          <span class="opt-letter">${letters[i] ?? i + 1}</span><span>${esc(opt)}</span>
        </button>`;
      })
      .join('');
    const isCorrect = quiz.answered && quiz.selected === q.answer;
    const isWrong = quiz.answered && quiz.selected !== null && quiz.selected !== q.answer;
    const isSkipped = quiz.answered && quiz.selected === null;
    this.els.quizBody.innerHTML = `
      <div class="quiz-q-index"><b>第 ${quiz.index + 1} / ${total} 题</b><span>${quiz.zoneId === 'final' ? '终极挑战' : '展区知识'}</span></div>
      <h3 class="quiz-question">${esc(q.question)}</h3>
      <div class="quiz-options">${optionsHtml}</div>
      ${quiz.answered ? `<div class="quiz-explain"><b>知识点解析</b>${esc(q.explanation)}</div>` : ''}
      ${quiz.answered && isWrong ? `<div class="quiz-gentle">没关系，答错不会影响进度，也不会扣分。看看解析，再试一次就好。</div>` : ''}
      ${isSkipped ? `<div class="quiz-gentle">已跳过本题。正确答案是 <b>${letters[q.answer] ?? q.answer + 1}</b>，可以继续下一题。</div>` : ''}
      <div class="quiz-actions">
        ${
          isCorrect || isSkipped
            ? `<button class="btn-primary" id="quiz-next">${quiz.index + 1 >= total ? '查看结果' : '下一题'} →</button>`
            : ''
        }
        ${isWrong ? `<button class="btn-primary" id="quiz-retry">再试一次</button><button class="btn-ghost" id="quiz-next">下一题</button>` : ''}
        ${!quiz.answered ? `<button class="btn-ghost" id="quiz-hint">小智提示 · 排除一个错误选项</button><button class="btn-ghost" id="quiz-skip">跳过本题</button>` : ''}
        <button class="btn-ghost" id="quiz-quit">暂时离开</button>
      </div>
    `;
    this.els.quizBody.querySelectorAll<HTMLButtonElement>('.quiz-option').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.index);
        this.answerQuiz(idx);
      });
    });
    this.els.quizBody.querySelector<HTMLButtonElement>('#quiz-hint')?.addEventListener('click', () => {
      const wrong = q.options.map((_, i) => i).filter((i) => i !== q.answer && !quiz.eliminated.includes(i));
      if (wrong.length > 0) quiz.eliminated.push(wrong[0]);
      this.app.audio.cue('listen');
      this.app.toast('小智提示：先排除一个错误选项，再读一遍题干。', 'info', '小智');
      this.app.narrator.speak('小智提示：先读一遍题干，再排除一个明显错误的选项。', 'guide');
      this.renderQuiz();
    });
    this.els.quizBody.querySelector<HTMLButtonElement>('#quiz-skip')?.addEventListener('click', () => {
      quiz.answered = true;
      quiz.selected = null;
      this.app.audio.cue('page');
      this.renderQuiz();
    });
    this.els.quizBody.querySelector<HTMLButtonElement>('#quiz-retry')?.addEventListener('click', () => {
      quiz.answered = false;
      quiz.selected = null;
      this.app.audio.click();
      this.renderQuiz();
    });
    this.els.quizBody.querySelector<HTMLButtonElement>('#quiz-next')?.addEventListener('click', () => {
      quiz.index += 1;
      quiz.answered = false;
      quiz.selected = null;
      quiz.eliminated = [];
      if (quiz.index >= total) {
        quiz.finished = true;
        this.renderQuizResult();
      } else {
        this.renderQuiz();
      }
    });
    this.els.quizBody.querySelector<HTMLButtonElement>('#quiz-quit')?.addEventListener('click', () => {
      this.app.closeOverlay();
    });
  }

  private answerQuiz(index: number): void {
    const quiz = this.quiz;
    if (!quiz || quiz.answered) return;
    const q = quiz.questions[quiz.index];
    quiz.selected = index;
    quiz.answered = true;
    if (index === q.answer) {
      quiz.correct += 1;
      this.app.audio.step();
      this.app.narrator.speak('答对啦。解析就在屏幕上，我们继续下一题。', 'guide');
    } else {
      this.app.audio.cue('wrongWay');
      this.app.narrator.speak('没关系，答错不会影响进度。看看解析，再试一次就好。', 'guide');
    }
    this.renderQuiz();
  }

  private renderQuizResult(): void {
    const quiz = this.quiz;
    if (!quiz) return;
    const total = quiz.questions.length;
    const threshold = quiz.zoneId === 'final' ? Math.ceil(total * 0.75) : Math.ceil(total * (2 / 3));
    const passed = quiz.correct >= threshold;
    if (!quiz.recorded) {
      quiz.recorded = true;
      if (quiz.zoneId === 'final') this.app.progress.recordFinalQuiz(quiz.correct, total);
      else this.app.progress.recordZoneQuiz(quiz.zoneId, quiz.correct, total);
      if (passed) this.app.audio.success();
      else this.app.audio.cue('arrive');
    }
    this.els.quizProgressBar.style.width = '100%';
    const title = passed ? '挑战完成 · 表现出色' : '挑战完成';
    this.els.quizBody.innerHTML = `
      <div class="quiz-result">
        <div class="score">${quiz.correct}<small> / ${total}</small></div>
        <p><span class="${passed ? 'pass' : 'fail'}">${title}</span><br/>
        ${passed
          ? '你已经掌握了这一部分的关键知识。继续探索，把展馆里的每一件展品都变成自己的知识。'
          : `这次答对 ${quiz.correct} 题。答错不会影响进度，也不会阻挡参观；可以回到展品看动画，再回来试试。`}</p>
        <div class="quiz-actions" style="justify-content:center">
          <button class="btn-ghost" id="quiz-retry">再挑战一次</button>
          <button class="btn-primary" id="quiz-close">完成，继续参观</button>
        </div>
      </div>
    `;
    this.els.quizBody.querySelector<HTMLButtonElement>('#quiz-retry')?.addEventListener('click', () => {
      this.openQuizView(quiz.zoneId);
    });
    this.els.quizBody.querySelector<HTMLButtonElement>('#quiz-close')?.addEventListener('click', () => {
      this.app.closeOverlay();
    });
    if (passed) {
      this.app.toast(`知识挑战通过：${quiz.correct} / ${total}`, 'good', '挑战完成');
    }
  }

  renderChallengeMenu(): void {
    const p = this.app.progress;
    const items = ZONES.map((zone) => {
      const result = p.getQuizResult(zone.id);
      const unlocked = p.isZoneCompleted(zone.id);
      const passed = result?.passed;
      return `<div class="challenge-item" style="--zone-accent:${zone.accentCss}">
        <div class="challenge-num">${pad2(zone.index)}</div>
        <div class="challenge-info">
          <b>${esc(zone.name)}</b>
          <span>${unlocked ? (result ? `已完成 · 最佳 ${result.bestCorrect ?? 0}/${result.total ?? 3}` : '3 道展区知识题') : '完成展区互动实验后解锁'}</span>
        </div>
        <button class="mini-btn" data-quiz="${zone.id}" ${unlocked ? '' : 'disabled'}>${result ? '再挑战' : unlocked ? '开始挑战' : '未解锁'}</button>
      </div>`;
    }).join('');
    const finalUnlocked = p.allZoneExperimentsDone;
    const finalResult = p.data.finalQuiz;
    this.els.challengeList.innerHTML = `${items}
      <div class="challenge-item challenge-final">
        <div class="challenge-num">★</div>
        <div class="challenge-info">
          <b>终极知识挑战</b>
          <span>${finalUnlocked ? (finalResult ? `已完成 · 最佳 ${finalResult.bestCorrect}/${finalResult.total}` : '12 道综合题，检验整座场馆的学习成果') : '集齐六枚展区徽章后解锁'}</span>
        </div>
        <button class="mini-btn" data-quiz="final" ${finalUnlocked ? '' : 'disabled'}>${finalResult ? '再挑战' : finalUnlocked ? '进入终极挑战' : '未解锁'}</button>
      </div>
      <div class="challenge-item" style="grid-column:1/-1;background:transparent;border-style:dashed">
        <div class="challenge-info">
          <span>知识挑战不计入徽章条件。它是一次检验：看看自己是否真的理解了计算文明的关键节点。</span>
        </div>
      </div>`;
    this.els.challengeList.querySelectorAll<HTMLButtonElement>('[data-quiz]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.quiz;
        if (!id) return;
        this.app.openQuiz(id === 'final' ? 'final' : (id as ZoneId));
      });
    });
  }

  /* ====================================================================== */
  /* 探索档案                                                               */
  /* ====================================================================== */

  renderProgress(): void {
    const p = this.app.progress;
    const percent = p.percent;
    const circumference = 2 * Math.PI * 52;
    const offset = circumference * (1 - percent / 100);
    const badges = ZONES.map((zone) => {
      const earned = p.isZoneCompleted(zone.id);
      return `<div class="badge-item ${earned ? 'earned' : 'locked'}" style="--badge-accent:${zone.accentCss}">
        <div class="badge-medal">${badgeIconSvg(zone.badgeIcon, 24)}</div>
        <div class="badge-name">${esc(zone.badgeName)}</div>
        <div class="badge-sub">${earned ? zone.badgeIcon === 'abacus' ? '已获得' : '已获得' : '未获得'}</div>
      </div>`;
    }).join('');

    const zoneList = ZONES.map((zone) => {
      const completed = p.isZoneCompleted(zone.id);
      const visited = p.isZoneVisited(zone.id);
      const knowledgeIds = Object.values(KNOWLEDGE).filter((k) => k.zoneId === zone.id);
      const learned = knowledgeIds.filter((k) => p.isKnowledgeLearned(k.id)).length;
      const quiz = p.getQuizResult(zone.id);
      return `<div class="zone-progress-item" style="--zone-accent:${zone.accentCss}">
        <div class="zone-progress-num">${pad2(zone.index)}</div>
        <div class="zone-progress-info">
          <h4>${esc(zone.name)}</h4>
          <p>${esc(zone.era)}</p>
          <div class="zone-tags">
            <span class="zone-tag ${visited ? 'done' : ''}">${visited ? '已到访' : '未到访'}</span>
            <span class="zone-tag ${completed ? 'done' : ''}">${completed ? '实验完成' : '实验未完成'}</span>
            <span class="zone-tag ${learned > 0 ? 'done' : ''}">知识 ${learned}/${knowledgeIds.length}</span>
            <span class="zone-tag ${quiz?.passed ? 'done' : ''}">${quiz?.passed ? '挑战通过' : '挑战未过'}</span>
          </div>
        </div>
      </div>`;
    }).join('');

    const knowledgeItems = ZONES.map((zone) => {
      const ids = Object.values(KNOWLEDGE).filter((k) => k.zoneId === zone.id);
      return ids
        .map((k) => {
          const learned = p.isKnowledgeLearned(k.id);
          return `<div class="kn-archive-item ${learned ? 'learned' : ''}">
            <span class="dot"></span><span>${esc(k.name)}</span>
          </div>`;
        })
        .join('');
    }).join('');

    const quizPassed = p.zoneQuizPassedCount;
    this.els.progressBody.innerHTML = `
      <div class="archive-top">
        <div class="archive-ring">
          <svg viewBox="0 0 120 120">
            <circle class="arc-bg" cx="60" cy="60" r="52"></circle>
            <circle class="arc-fg" cx="60" cy="60" r="52"
              stroke-dasharray="${circumference.toFixed(1)}"
              stroke-dashoffset="${offset.toFixed(1)}"></circle>
          </svg>
          <div class="ring-label"><b>${percent}%</b><span>探索完成度</span></div>
        </div>
        <div class="archive-title">
          <h3>${p.titleEarned ? '计算机文明探索者' : '正在成为探索者的路上'}</h3>
          <p>${p.titleEarned
            ? '你已经完成六大展区的全部互动实验，获得「计算机文明探索者」称号。知识挑战仍在等你继续挑战。'
            : '完成每个展区的互动实验即可点亮对应徽章。徽章集齐后，你将获得「计算机文明探索者」称号。'}</p>
          ${p.titleEarned ? '<span class="title-badge">★ 计算机文明探索者</span>' : ''}
        </div>
      </div>
      <div class="archive-stats">
        <div class="archive-stat"><b>${p.visitedZones.length}<small>/6</small></b><span>已探索展区</span></div>
        <div class="archive-stat"><b>${p.completedZones.length}<small>/6</small></b><span>完成互动实验</span></div>
        <div class="archive-stat"><b>${p.learnedCount}<small>/${p.totalKnowledge}</small></b><span>学习知识点</span></div>
        <div class="archive-stat"><b>${p.badges.length}<small>/6</small></b><span>获得探索徽章</span></div>
        <div class="archive-stat"><b>${quizPassed}<small>/6</small></b><span>通过展区挑战</span></div>
      </div>
      <div class="archive-section-title">探索徽章 <small>BADGES</small></div>
      <div class="badge-grid">${badges}</div>
      <div class="archive-section-title">展区进度 <small>SECTORS</small></div>
      <div class="zone-progress-list">${zoneList}</div>
      <div class="archive-section-title">知识点档案 <small>KNOWLEDGE ARCHIVE</small></div>
      <div class="archive-knowledge">${knowledgeItems}</div>
      <div class="archive-foot">
        <span class="note">进度会自动保存在本机浏览器中。<br/>完成六大展区实验即可获得称号，知识挑战为额外挑战。</span>
        <button class="danger-btn" id="reset-progress">${this.resetArmed ? '再次点击确认清空进度' : '清空探索进度'}</button>
      </div>
    `;
    const resetBtn = this.els.progressBody.querySelector<HTMLButtonElement>('#reset-progress');
    resetBtn?.addEventListener('click', () => {
      if (!this.resetArmed) {
        this.resetArmed = true;
        resetBtn.textContent = '再次点击确认清空进度';
        window.setTimeout(() => {
          this.resetArmed = false;
          if (resetBtn.isConnected) resetBtn.textContent = '清空探索进度';
        }, 4000);
        return;
      }
      this.resetArmed = false;
      this.app.resetProgress();
    });
  }

  /* ====================================================================== */
  /* 场馆地图                                                               */
  /* ====================================================================== */

  renderMap(): void {
    const canvas = this.els.mapCanvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    const cx = W / 2;
    const cy = H / 2 + 14;
    const scale = 9.2;
    const p = this.app.progress;

    ctx.fillStyle = '#0e151b';
    ctx.fillRect(0, 0, W, H);
    // 网格
    ctx.strokeStyle = 'rgba(255,255,255,0.035)';
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 0; y < H; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // 外圈
    ctx.beginPath();
    ctx.arc(cx, cy, 34 * scale, 0, TAU);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    ctx.stroke();

    for (const zone of ZONES) {
      const start = Math.PI / 2 - zone.angle - Math.PI / 6;
      const end = Math.PI / 2 - zone.angle + Math.PI / 6;
      ctx.beginPath();
      ctx.arc(cx, cy, 34 * scale, start, end);
      ctx.arc(cx, cy, 19 * scale, end, start, true);
      ctx.closePath();
      const done = p.isZoneCompleted(zone.id);
      const visited = p.isZoneVisited(zone.id);
      ctx.fillStyle = done
        ? hexToRgba(zone.accent, 0.3)
        : visited
          ? hexToRgba(zone.accent, 0.16)
          : 'rgba(255,255,255,0.035)';
      ctx.fill();
      ctx.strokeStyle = done ? zone.accentCss : 'rgba(255,255,255,0.16)';
      ctx.lineWidth = done ? 3 : 1.4;
      ctx.stroke();

      // 扇形中线
      const mid = Math.PI / 2 - zone.angle;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(mid) * 19 * scale, cy + Math.sin(mid) * 19 * scale);
      ctx.lineTo(cx + Math.cos(mid) * 34 * scale, cy + Math.sin(mid) * 34 * scale);
      ctx.strokeStyle = hexToRgba(zone.accent, 0.2);
      ctx.lineWidth = 1;
      ctx.stroke();

      // 展区信息
      const tr = 27 * scale;
      const tx = cx + Math.sin(zone.angle) * tr;
      const ty = cy + Math.cos(zone.angle) * tr;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = done ? '#ffffff' : 'rgba(255,255,255,0.8)';
      ctx.font = '700 28px "Segoe UI", sans-serif';
      ctx.fillText(String(zone.index).padStart(2, '0'), tx, ty - 26);
      ctx.font = '600 17px "Microsoft YaHei", sans-serif';
      ctx.fillText(zone.name, tx, ty + 4);
      ctx.font = '400 11px "Segoe UI", sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.fillText(zone.years, tx, ty + 24);
      if (done) {
        ctx.fillStyle = zone.accentCss;
        ctx.font = '600 12px "Microsoft YaHei", sans-serif';
        ctx.fillText('✓ 实验已完成', tx, ty + 44);
      }
    }

    // 大厅
    ctx.beginPath();
    ctx.arc(cx, cy, 19 * scale, 0, TAU);
    ctx.fillStyle = 'rgba(201,162,74,0.07)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(226,191,116,0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(226,191,116,0.85)';
    ctx.font = '600 17px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('中央大厅', cx, cy - 12);
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.font = '400 11px "Microsoft YaHei", sans-serif';
    ctx.fillText('中央时间轴 · 知识挑战台', cx, cy + 8);
    ctx.beginPath();
    ctx.arc(cx, cy, 4.2 * scale, 0, TAU);
    ctx.strokeStyle = 'rgba(226,191,116,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 挑战台
    const kx = cx + Math.sin(Math.PI / 2) * 12.5 * scale;
    const ky = cy + Math.cos(Math.PI / 2) * 12.5 * scale;
    ctx.save();
    ctx.translate(kx, ky);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#e2bf74';
    ctx.fillRect(-6, -6, 12, 12);
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '400 11px "Microsoft YaHei", sans-serif';
    ctx.fillText('挑战台', kx, ky + 24);

    // 玩家
    const px = cx + this.app.player.x * scale;
    const py = cy + this.app.player.z * scale;
    const angle = Math.atan2(-Math.cos(this.app.player.yaw), -Math.sin(this.app.player.yaw));
    ctx.save();
    ctx.translate(px, py);
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, TAU);
    ctx.fillStyle = 'rgba(255,228,170,0.13)';
    ctx.fill();
    ctx.rotate(angle + Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(8, 9);
    ctx.lineTo(0, 4);
    ctx.lineTo(-8, 9);
    ctx.closePath();
    ctx.fillStyle = '#fff3d0';
    ctx.shadowColor = 'rgba(255,220,150,0.9)';
    ctx.shadowBlur = 14;
    ctx.fill();
    ctx.restore();

    // 标题
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '600 18px "Microsoft YaHei", sans-serif';
    ctx.fillText('计算机文明探索馆 · 场馆平面图', 28, 36);
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.font = '400 11px "Segoe UI", sans-serif';
    ctx.fillText('COMPUTER CIVILIZATION MUSEUM · FLOOR PLAN', 28, 54);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,0.32)';
    ctx.font = '400 11px "Microsoft YaHei", sans-serif';
    ctx.fillText('金色描边 = 已完成展区实验', W - 28, 36);

    // 图例
    const currentZone = this.currentZoneInfo;
    this.els.mapLegend.innerHTML =
      ZONES.map((zone) => {
        const done = p.isZoneCompleted(zone.id);
        const visited = p.isZoneVisited(zone.id);
        const status = done ? '实验已完成' : visited ? '已到访' : '未到访';
        return `<div class="map-legend-item ${currentZone?.id === zone.id ? 'current' : ''}" style="--sw:${zone.accentCss}">
          <span class="map-legend-swatch"></span>
          <div><b>${pad2(zone.index)} ${esc(zone.name)}</b><span>${status}</span></div>
        </div>`;
      }).join('') +
      `<div class="map-legend-item" style="--sw:#e2bf74">
        <span class="map-legend-swatch" style="border-radius:50%"></span>
        <div><b>中央大厅</b><span>时间轴 · 知识挑战台</span></div>
      </div>
      <div class="map-legend-item" style="--sw:#fff3d0">
        <span class="map-legend-swatch" style="border-radius:50%"></span>
        <div><b>当前位置</b><span>${currentZone ? esc(currentZone.name) : '中央大厅'}</span></div>
      </div>`;
  }

  /* ====================================================================== */
  /* 参观指南                                                               */
  /* ====================================================================== */

  renderHelp(): void {
    const quality = this.app.engine.getQualityPreference();
    const keyRows = this.app.player.touch.active ? [
      { keys: ['摇杆'], title: '移动', desc: '拖动左下角摇杆，松手停下' },
      { keys: ['滑动'], title: '转动视角', desc: '在画面空白处拖动，可以边走边看' },
      { keys: ['点按'], title: '展品互动', desc: '靠近展品后点「进入互动」，完成后点「结束互动」' },
    ] : [
      { keys: ['W', 'A', 'S', 'D'], title: '移动', desc: '向前 / 左 / 后 / 右行走' },
      { keys: ['鼠标'], title: '转动视角', desc: '锁定鼠标后环顾四周' },
      { keys: ['E'], title: '互动', desc: '靠近展品后打开实验与讲解' },
      { keys: ['Esc'], title: '退出互动 / 释放鼠标', desc: '关闭当前界面，回到场馆' },
      { keys: ['Shift'], title: '快走', desc: '按住加速移动' },
      { keys: ['M'], title: '场馆地图', desc: '查看平面图与探索状态' },
      { keys: ['P'], title: '探索档案', desc: '查看徽章、知识点与进度' },
      { keys: ['H'], title: '参观指南', desc: '再次打开本页' },
      { keys: ['T / G / K'], title: '小智快捷键', desc: '带我过去 / 提示 / 跳过当前目标' },
      { keys: ['V / J'], title: '声音 / 导览', desc: '打开声音设置 / 开关小智导览' },
    ];
    this.els.helpBody.innerHTML = `
      <div class="help-section-title">基本操作 <small>CONTROLS</small></div>
      <div class="key-grid">
        ${keyRows
          .map(
            (row) => `<div class="key-row">
              <div class="key-cap">${row.keys.map((k) => `<kbd>${k}</kbd>`).join('')}</div>
              <div class="key-desc"><b>${row.title}</b><span>${row.desc}</span></div>
            </div>`,
          )
          .join('')}
      </div>
      <div class="help-section-title">参观建议 <small>TIPS</small></div>
      <ul class="help-tips">
        <li>跟着屏幕上方小智的「当前目标」走。金色箭头指向下一站，地面光带和光柱会把你带到展品附近。</li>
        <li>不知道怎么操作时，点「提示」；还是不行就点「帮我完成」，或者「带我过去」。所有实验都可以跳过，不会失败，也不会影响结业。</li>
        <li>靠近展品后可打开互动。右侧小学/初中/高中三个层次的动画讲解都配有预生成的自然人声和字幕，可以在右上角声音设置里分别调节音乐、音效和讲解音量。</li>
        <li>动画可以暂停、重播和全屏。看完或点「跳过讲解」都会记录学习进度；每段动画结尾都有一条「AI 线索」，把这一站和人工智能连起来。</li>
        <li>完成六个展厅的主实验后会获得徽章。集齐徽章后，小智会带你回中央大厅的「AI 年轮」观看 AI 简史，然后进入结业。</li>
        <li>知识挑战可以无限重试、跳过，答错不会扣进度；它不影响徽章和结业。</li>
        <li>参观进度会自动保存在本机浏览器中；下次进入可以选择继续探索。右上角「导览」可以重新召唤小智。</li>
        <li>「自动」根据设备和实际帧率调整画质，平板可选「流畅」以保持清晰度并减少特效。</li>
      </ul>
      <div class="help-section-title">画面质量 <small>QUALITY</small></div>
      <div class="quality-row">
        <span class="quality-label">渲染质量：</span>
        <button class="quality-btn ${quality === 'auto' ? 'active' : ''}" data-quality="auto">自动（推荐）</button>
        <button class="quality-btn ${quality === 'high' ? 'active' : ''}" data-quality="high">高</button>
        <button class="quality-btn ${quality === 'balanced' ? 'active' : ''}" data-quality="balanced">均衡</button>
        <button class="quality-btn ${quality === 'performance' ? 'active' : ''}" data-quality="performance">流畅</button>
      </div>
      <p style="font-size:10.5px;color:#98a0a8;margin-top:12px;line-height:1.7">
        本馆使用 Three.js 程序化建模，全部展品与场景由代码实时生成。知识内容面向 K12 学生，
        史实与原理经过整理；如有疑问，欢迎继续查阅资料。
      </p>
    `;
    this.els.helpBody.querySelectorAll<HTMLButtonElement>('[data-quality]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const level = btn.dataset.quality;
        if (level !== 'auto' && level !== 'high' && level !== 'balanced' && level !== 'performance') return;
        this.app.setQuality(level);
        this.renderHelp();
      });
    });
  }

  /* ====================================================================== */
  /* 复古电脑屏幕                                                           */
  /* ====================================================================== */

  openTerminalScreen(options: TerminalScreenOptions): TerminalHandle {
    this.screenCloseHandler = options.onClose ?? null;
    this.els.screenOverlay.classList.remove('hidden');
    this.els.focusHint.classList.add('hidden');
    return this.retro.openTerminal(options, () => this.handleScreenClosed());
  }

  openDesktopScreen(options: DesktopScreenOptions): DesktopHandle {
    this.screenCloseHandler = options.onClose ?? null;
    this.els.screenOverlay.classList.remove('hidden');
    this.els.focusHint.classList.add('hidden');
    return this.retro.openDesktop(options, () => this.handleScreenClosed());
  }
  private handleScreenClosed(): void {
    this.els.screenOverlay.classList.add('hidden');
    this.els.focusHint.classList.remove('hidden');
    const cb = this.screenCloseHandler;
    this.screenCloseHandler = null;
    cb?.();
  }

  isScreenOverlayOpen(): boolean {
    return this.retro.isOpen;
  }

  getFocusSceneWidth(): number {
    const dock = this.els.dockExp.parentElement;
    // offsetLeft is stable during the panel's slide-in animation.
    return dock?.offsetWidth ? dock.offsetLeft : window.innerWidth;
  }

  closeScreenOverlay(): void {
    if (this.retro.isOpen) {
      this.retro.close();
    } else {
      this.els.screenOverlay.classList.add('hidden');
      this.els.focusHint.classList.remove('hidden');
    }
  }

  /* ====================================================================== */
  /* 通关结算                                                               */
  /* ====================================================================== */

  showFinale(): void {
    const p = this.app.progress;
    this.els.finaleStats.innerHTML = `
      <div class="finale-stat"><b>6<small>/6</small></b><span>展区探索</span></div>
      <div class="finale-stat"><b>${p.learnedCount}</b><span>学习知识点</span></div>
      <div class="finale-stat"><b>${p.zoneQuizPassedCount}<small>/6</small></b><span>知识挑战</span></div>
      <div class="finale-stat"><b>${p.percent}%</b><span>完成度</span></div>
    `;
    this.els.finaleBadges.innerHTML = ZONES.map(
      (zone) => `<div class="finale-badge" style="border-color:${zone.accentCss}">
        ${badgeIconSvg(zone.badgeIcon, 26)}
        <span>${esc(zone.badgeName)}</span>
      </div>`,
    ).join('');
    this.hideModal();
    this.els.hud.classList.add('hidden');
    this.els.controlsHint.classList.add('hidden');
    this.els.minimapWrap.classList.add('hidden');
    this.els.focusUi.classList.add('hidden');
    this.els.intro.classList.add('hidden');
    this.els.finalePanel.classList.remove('hidden');
    this.hidePrompt();
    this.els.crosshair.classList.add('hidden');
    this.app.audio.title();
  }

  hideFinale(): void {
    this.els.finalePanel.classList.add('hidden');
  }

  isFinaleVisible(): boolean {
    return !this.els.finalePanel.classList.contains('hidden');
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function hexToRgba(hex: number, alpha: number): string {
  const r = (hex >> 16) & 0xff;
  const g = (hex >> 8) & 0xff;
  const b = hex & 0xff;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
