import * as THREE from 'three';
import type { MuseumApp } from '../app';
import type { Exhibit } from './Exhibit';
import type { ZoneId } from '../content/types';
import { ZONES, ZONE_BY_ID, zoneLocalToWorld, type ZoneInfo } from '../world/layout';
import { GuideVisuals } from '../world/GuideVisuals';
import { EXHIBIT_GUIDE, GUIDE_VOICE, type GuideVoiceKey } from '../content/voiceLines';

export type GuideKind = 'intro' | 'travel' | 'main' | 'story' | 'ai-history' | 'finale';

export interface GuideStep {
  id: string;
  kind: GuideKind;
  zoneId?: ZoneId;
  exhibitId?: string;
  taskStep?: string;
  title: string;
  text: string;
  spoken: string;
  hint: string;
  voiceKey?: GuideVoiceKey;
}

interface RouteMain {
  exhibitId: string;
  taskStep?: string;
}

const ZONE_MAIN: Record<ZoneId, RouteMain[]> = {
  origins: [{ exhibitId: 'abacus' }],
  electronic: [{ exhibitId: 'eniac' }],
  transistor: [{ exhibitId: 'logic-lab' }],
  personal: [
    { exhibitId: 'ibm-pc', taskStep: 'cli' },
    { exhibitId: 'macintosh', taskStep: 'gui' },
  ],
  internet: [{ exhibitId: 'network-topology' }],
  ai: [{ exhibitId: 'neural-network' }],
};

const ZONE_STORY = {
  origins: 'abacus',
  electronic: 'eniac',
  transistor: 'logic-lab',
  personal: 'ibm-pc',
  internet: 'network-topology',
  ai: 'neural-network',
} as const satisfies Record<ZoneId, string>;

export const GUIDE_STORY_ROUTE = [
  ...ZONES.map((zone) => ZONE_STORY[zone.id]),
  'ai-history',
] as const;

const PORTAL_LOCAL_Z = 17.0;

/**
 * 小智导览：把“去哪、做什么、听什么”统一调度起来。
 * 导览只提供建议，不限制自由探索；任何一步都能跳过或传送。
 */
export class GuideManager {
  private app: MuseumApp;
  private visuals: GuideVisuals;
  private steps: GuideStep[] = [];
  private index = 0;
  private active = false;
  private lastStepId = '';
  private lastSpokenAt = 0;
  private lastIdleAt = 0;
  private lastPos = new THREE.Vector2();
  private idleSeconds = 0;
  private uiTimer = 0;
  private arrived = false;
  private teleporting = false;
  private hintLevel = 0;
  private routeDirty = true;
  private advanceTimer: number | null = null;
  private advancingStepId = '';

  constructor(app: MuseumApp) {
    this.app = app;
    this.visuals = new GuideVisuals(app);
    app.progress.on((e) => {
      if (!this.active) return;
      if (e.type === 'zone-completed' || e.type === 'task-step' || e.type === 'story' || e.type === 'ai-history') {
        this.routeDirty = true;
        window.setTimeout(() => this.advanceIfDone(), 600);
      }
    });
    app.narrator.onSpeakingChange = (speaking) => app.audio.duckMusic(speaking);
  }

  get isActive(): boolean {
    return this.active;
  }

  get isTeleporting(): boolean {
    return this.teleporting;
  }

  get currentStep(): GuideStep | null {
    return this.steps[this.index] ?? null;
  }

  /** 给小地图/测试使用：当前目标的世界坐标（无目标时为 null） */
  getTargetWorld(): { x: number; z: number } | null {
    const target = this.targetPosition();
    return target ? { x: target.x, z: target.z } : null;
  }

  get enabled(): boolean {
    return this.app.progress.guideEnabled;
  }

  start(): void {
    if (!this.app.progress.guideEnabled) return;
    this.rebuild();
    this.active = this.steps.length > 0;
    if (!this.active) return;
    const saved = this.app.progress.guideStepId;
    const savedIndex = saved ? this.steps.findIndex((s) => s.id === saved) : -1;
    this.index = savedIndex >= 0 ? savedIndex : 0;
    while (this.index < this.steps.length && this.stepDone(this.steps[this.index])) this.index += 1;
    if (this.index >= this.steps.length) {
      this.finish();
      return;
    }
    this.enterStep(true);
  }

  /** 重新开始完整导览（从第一个未完成目标开始） */
  restart(): void {
    this.app.progress.setGuideEnabled(true);
    this.active = true;
    this.rebuild();
    this.index = 0;
    this.enterStep(true);
  }

  setEnabled(enabled: boolean): void {
    this.app.progress.setGuideEnabled(enabled);
    this.active = enabled;
    if (enabled) {
      this.rebuild();
      if (this.steps.length === 0) {
        this.active = false;
        this.app.ui.hideGuide();
        this.app.ui.toast('导览已经全部完成，可以自由探索或从帮助里重新开始。', 'info');
        return;
      }
      this.index = Math.min(this.index, this.steps.length - 1);
      this.enterStep(true);
    } else {
      this.visuals.hide();
      this.app.ui.hideGuide();
      this.app.ui.toast('已进入自由探索，点击右上角「导览」可以重新召唤小智。', 'info');
    }
  }

  toggle(): void {
    this.setEnabled(!this.active);
  }

  private rebuild(): void {
    const p = this.app.progress;
    const steps: GuideStep[] = [];
    steps.push({
      id: 'intro',
      kind: 'intro',
      title: '认识中央时间轴',
      text: '我是指引你参观的小智。中间发光的时间轴，是整座场馆的起点。',
      spoken: GUIDE_VOICE['guide.intro'],
      voiceKey: 'guide.intro',
      hint: '跟着地面上的金色箭头，走到中央时间轴附近。',
    });
    for (const zone of ZONES) {
      const completed = p.isZoneCompleted(zone.id);
      const storyId = ZONE_STORY[zone.id];
      const storyHandled = p.hasStorySeen(storyId) || p.hasStorySkipped(storyId);
      if (completed && storyHandled) continue;
      const zoneLabel = `${String(zone.index).padStart(2, '0')} 号展厅「${zone.name}」`;
      const travelKey = `guide.travel.${zone.id}` as GuideVoiceKey;
      steps.push({
        id: `travel-${zone.id}`,
        kind: 'travel',
        zoneId: zone.id,
        title: `前往 ${zoneLabel}`,
        text: `下一站是${zoneLabel}。跟着金色箭头，穿过对应的门洞。`,
        spoken: GUIDE_VOICE[travelKey],
        voiceKey: travelKey,
        hint: `门洞上方有「${String(zone.index).padStart(2, '0')} ${zone.name}」的标牌，地面也有金色引导线。`,
      });
      if (!completed) {
        for (const main of ZONE_MAIN[zone.id]) {
          const ex = this.app.getExhibit(main.exhibitId);
          const name = ex?.name ?? main.exhibitId;
          const mainKey = `guide.main.${main.exhibitId}` as GuideVoiceKey;
          steps.push({
            id: `main-${main.exhibitId}`,
            kind: 'main',
            zoneId: zone.id,
            exhibitId: main.exhibitId,
            taskStep: main.taskStep,
            title: `体验「${name}」`,
            text: `找到「${name}」，靠近后按 E 或直接点击它；跟着右侧步骤做，遇到困难随时点「提示」或「帮我完成」。`,
            spoken: GUIDE_VOICE[mainKey],
            voiceKey: mainKey,
            hint: ex?.focusHint ?? '靠近发光的展品，按 E 或点击进入互动。',
          });
        }
      }
      if (!storyHandled) {
        const ex = this.app.getExhibit(storyId);
        const name = ex?.name ?? '展品';
        const storyKey = `guide.story.${storyId}` as GuideVoiceKey;
        steps.push({
          id: `story-${storyId}`,
          kind: 'story',
          zoneId: zone.id,
          exhibitId: storyId,
          title: `看动画：${name}的原理`,
          text: `进入「${name}」后切到「知识讲解」，动画会自动播放。可以选小学、初中或高中版本。`,
          spoken: GUIDE_VOICE[storyKey],
          voiceKey: storyKey,
          hint: '如果动画没有自动播放，点一下画面中央的播放按钮。',
        });
      }
    }
    if (!p.aiHistoryDone) {
      steps.push({
        id: 'ai-history',
        kind: 'ai-history',
        exhibitId: 'ai-history',
        title: '最后的拼图：AI 简史',
        text: '回到中央大厅的「AI 年轮」，看看 AI 是怎样从一次会议走到今天的。',
        spoken: GUIDE_VOICE['guide.aiHistory'],
        voiceKey: 'guide.aiHistory',
        hint: 'AI 年轮在中央大厅的另一侧，金色光柱会为你指路。',
      });
    }
    steps.push({
      id: 'finale',
      kind: 'finale',
      title: '准备结业',
      text: '六枚徽章和 AI 简史都完成了。回到中央大厅，领取「计算机文明探索者」称号。',
      spoken: GUIDE_VOICE['guide.finale'],
      voiceKey: 'guide.finale',
      hint: '回到中央大厅中央的时间轴附近。',
    });
    this.steps = steps;
    this.routeDirty = false;
  }

  private enterStep(first = false): void {
    this.arrived = false;
    this.hintLevel = 0;
    this.idleSeconds = 0;
    this.lastPos.set(this.app.player.x, this.app.player.z);
    if (this.advanceTimer !== null) {
      window.clearTimeout(this.advanceTimer);
      this.advanceTimer = null;
    }
    this.advancingStepId = '';
    const step = this.currentStep;
    if (!step) {
      this.active = false;
      this.visuals.hide();
      this.app.ui.hideGuide();
      return;
    }
    this.app.progress.setGuideStep(step.id);
    this.lastStepId = step.id;
    this.visuals.setTarget(this.targetPosition(), this.targetAccent(), true);
    this.app.ui.clearGuideCaption();
    this.app.ui.showGuide(this.stepView());
    this.speak(step.spoken);
    this.app.audio.cue('newObjective');
    this.uiTimer = 0;
    if (first) this.lastSpokenAt = performance.now();
  }

  private stepView() {
    const step = this.currentStep;
    const target = this.targetPosition();
    const dist = target ? this.distanceTo(target) : 0;
    let arrow = 0;
    if (target) {
      const camForward = new THREE.Vector3();
      this.app.camera.getWorldDirection(camForward);
      const camAngle = Math.atan2(camForward.x, camForward.z);
      const targetAngle = Math.atan2(target.x - this.app.player.x, target.z - this.app.player.z);
      let rel = targetAngle - camAngle;
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      arrow = rel;
    }
    const activeEx = this.currentStep?.exhibitId
      ? this.app.getExhibit(this.currentStep.exhibitId)
      : null;
    let text = step?.text ?? '';
    if (this.arrived && activeEx) {
      text = `就是这里！按 E 或点击「${activeEx.name}」开始。${this.app.mode === 'focus' ? '' : ''}`;
    }
    return {
      visible: this.active && this.app.mode === 'explore',
      step: `${this.index + 1}/${this.steps.length}`,
      title: step?.title ?? '',
      text,
      distance: dist,
      arrow,
      canTeleport: !!target,
      mode: step?.kind ?? 'travel',
    };
  }

  private targetPosition(): THREE.Vector3 | null {
    const step = this.currentStep;
    if (!step) return null;
    if (step.exhibitId) {
      const ex = this.app.getExhibit(step.exhibitId);
      if (ex) return this.exhibitViewAnchor(ex);
    }
    if (step.zoneId) {
      const zone = ZONE_BY_ID[step.zoneId];
      const p = zoneLocalToWorld(zone, 0, PORTAL_LOCAL_Z);
      return new THREE.Vector3(p.x, 0, p.z);
    }
    // 中央时间轴/结业：站在展台前方的安全观看点，不要把目标放进中央展台碰撞体
    return new THREE.Vector3(0, 0, 4.4);
  }

  /**
   * 展品的引导目标要落在展台前方的“观看位”，而不是展品几何中心。
   * 展品中心通常被展台/柜体碰撞体占据，若把光柱放在中心，玩家跟着箭头走会
   * 顶在展台上、来回抖动。这里沿展区朝向取展台前 3.2 米，既在交互半径内，
   * 又不会踩进碰撞体；只有该点不可行走时才退回聚焦相机位。
   */
  exhibitViewAnchor(ex: Exhibit): THREE.Vector3 {
    const zone = ZONE_BY_ID[ex.zone.id as ZoneId];
    if (zone && zone.index > 0) {
      const local = ex.group.position;
      const localZ = Math.max(20.6, local.z - 3.2);
      const p = zoneLocalToWorld(zone, local.x, localZ);
      if (this.app.collision.isWalkable(p.x, p.z)) return new THREE.Vector3(p.x, 0, p.z);
    } else {
      const w = ex.worldPosition();
      const radius = Math.hypot(w.x, w.z) || 1;
      const inward = Math.max(0, radius - 3.2);
      const p = new THREE.Vector3((w.x / radius) * inward, 0, (w.z / radius) * inward);
      if (this.app.collision.isWalkable(p.x, p.z)) return p;
    }
    const pose = ex.focusPose?.pos;
    if (pose) {
      const fallback = new THREE.Vector3(pose.x, 0, pose.z);
      if (this.app.collision.isWalkable(fallback.x, fallback.z)) return fallback;
    }
    const raw = ex.markerLocalOffset.clone();
    ex.group.localToWorld(raw);
    raw.y = 0;
    const dx = raw.x;
    const dz = raw.z;
    const len = Math.hypot(dx, dz) || 1;
    return new THREE.Vector3(raw.x - (dx / len) * 3.2, 0, raw.z - (dz / len) * 3.2);
  }

  private targetAccent(): string {
    const step = this.currentStep;
    if (step?.zoneId) return ZONE_BY_ID[step.zoneId].accentCss;
    if (step?.exhibitId) {
      const ex = this.app.getExhibit(step.exhibitId);
      if (ex) return ex.zone.accentCss;
    }
    return '#c9a24a';
  }

  private distanceTo(target: THREE.Vector3): number {
    return Math.hypot(target.x - this.app.player.x, target.z - this.app.player.z);
  }

  private speak(text: string): void {
    const ok = this.app.narrator.speak(text, 'guide');
    if (ok) {
      this.lastSpokenAt = performance.now();
      this.app.ui.showGuideCaption(text);
    }
  }
  private advanceIfDone(): void {
    if (!this.active) return;
    if (this.app.mode === 'overlay' || this.app.mode === 'focus') return;
    if (this.routeDirty) {
      // 进度变化后把已经完成的目标跳过去
      const step = this.currentStep;
      if (!step) return;
      let guard = 0;
      while (guard++ < this.steps.length) {
        const s = this.steps[this.index];
        if (!s || !this.stepDone(s)) break;
        this.index += 1;
      }
      if (this.index >= this.steps.length) {
        this.finish();
        return;
      }
      const next = this.currentStep;
      if (next && next.id !== this.lastStepId) this.enterStep();
      this.routeDirty = false;
    }
  }

  private stepDone(step: GuideStep): boolean {
    const p = this.app.progress;
    if (step.kind === 'travel' && step.zoneId) {
      const storyId = ZONE_STORY[step.zoneId];
      return p.isZoneCompleted(step.zoneId) && (p.hasStorySeen(storyId) || p.hasStorySkipped(storyId) || p.allZoneExperimentsDone);
    }
    if (step.kind === 'main') {
      if (step.exhibitId === 'neural-network' && p.isZoneCompleted('ai')) return true;
      if (step.zoneId && !step.taskStep && p.isZoneCompleted(step.zoneId)) return true;
      if (step.zoneId && step.taskStep && p.hasTaskStep(step.zoneId, step.taskStep)) return true;
    }
    if (step.kind === 'story' && step.exhibitId) {
      return p.hasStorySeen(step.exhibitId) || p.hasStorySkipped(step.exhibitId) || p.allZoneExperimentsDone;
    }
    if (step.kind === 'ai-history') return p.aiHistoryDone;
    if (step.kind === 'finale') return p.readyForFinale && this.app.mode === 'finale';
    return false;
  }

  next(): void {
    if (!this.active) return;
    if (this.advanceTimer !== null) {
      window.clearTimeout(this.advanceTimer);
      this.advanceTimer = null;
    }
    this.advancingStepId = '';
    const current = this.currentStep;
    if (current?.kind === 'finale') {
      this.app.ui.hideGuide();
      this.active = false;
      this.visuals.hide();
      return;
    }
    this.index += 1;
    let guard = 0;
    while (this.index < this.steps.length && guard++ < this.steps.length && this.stepDone(this.steps[this.index])) {
      this.index += 1;
    }
    if (this.index >= this.steps.length) {
      this.finish();
      return;
    }
    this.enterStep();
  }

  skip(): void {
    const step = this.currentStep;
    if (!step) return;
    if (step.kind === 'main' && step.exhibitId) {
      const ex = this.app.getExhibit(step.exhibitId);
      if (ex?.debugSolve) {
        const run = async () => {
          try {
            await ex.debugSolve?.();
            this.app.ui.toast('小智已经帮你完成这个实验，相关原理可以在知识讲解里回看。', 'info', '已跳过');
          } catch (err) {
            console.error('[guide] 跳过实验失败', err);
          }
          window.setTimeout(() => this.advanceIfDone(), 900);
        };
        void run();
        return;
      }
    }
    if (step.kind === 'story' && step.exhibitId) {
      this.app.progress.markStorySkipped(step.exhibitId);
      this.app.ui.toast('已跳过动画，之后可以在知识讲解里重播。', 'info');
    }
    if (step.kind === 'ai-history') {
      this.app.progress.markAIHistoryDone(true);
      this.app.ui.toast('已跳过 AI 简史，之后可以回到 AI 年轮重播。', 'info');
    }
    this.next();
  }

  hint(): void {
    const step = this.currentStep;
    if (!step) return;
    this.hintLevel = Math.min(3, this.hintLevel + 1);
    const extra =
      this.hintLevel === 1
        ? step.hint
        : this.hintLevel === 2
          ? `${step.hint} 如果还是找不到，点「带我过去」，我会直接把你送到目标旁边。`
          : `${step.hint} 也可以直接点「跳过这一步」，后面随时能回来看。`;
    this.app.ui.setGuideHint(extra);
    this.app.ui.showGuideCaption(extra);
    this.speak(GUIDE_VOICE['guide.hint']);
    this.app.audio.cue('listen');
    if (this.hintLevel >= 3) this.app.ui.toast('别担心，小智会一直陪着你。', 'info', '小智');
  }

  async teleport(): Promise<void> {
    if (this.teleporting) return;
    const current = this.currentStep;
    if (!current) return;
    // T is the direct-experiment shortcut: skip the introduction and hall
    // travel steps, then open the first actionable exhibit.
    if (!current.exhibitId) {
      const nextMain = this.steps.findIndex((step, index) => index > this.index && step.kind === 'main');
      if (nextMain >= 0) {
        this.index = nextMain;
        this.enterStep(true);
      }
    }
    const target = this.targetPosition();
    if (!target) return;
    this.teleporting = true;
    const step = this.currentStep;
    this.app.narrator.speak(GUIDE_VOICE['guide.teleport'], 'guide');
    this.app.ui.showGuideCaption(GUIDE_VOICE['guide.teleport']);
    try {
      await this.app.ui.fadeOut();
      let spot: { x: number; z: number };
      let aim: THREE.Vector3 = target.clone();
      if (step?.exhibitId) {
        // 展品：落在展台前方的观看位，并面向展品（不是面向观看位自身）
        const ex = this.app.getExhibit(step.exhibitId);
        spot = { x: target.x, z: target.z };
        if (ex) {
          const anchor = ex.worldPosition();
          aim = new THREE.Vector3(anchor.x, 0, anchor.z);
        }
      } else if (step?.zoneId) {
        // 前往展厅：落在展厅入口，面朝展厅深处
        const zone = ZONE_BY_ID[step.zoneId];
        const entry = zoneLocalToWorld(zone, 0, 20.6);
        spot = { x: entry.x, z: entry.z };
        const inside = zoneLocalToWorld(zone, 0, 30.0);
        aim = new THREE.Vector3(inside.x, 0, inside.z);
      } else {
        // 中央时间轴/结业：落在展台前方，面向中央时间轴
        spot = { x: target.x, z: target.z };
        aim = new THREE.Vector3(0, 0, 0);
      }
      const yaw = Math.atan2(-(aim.x - spot.x), -(aim.z - spot.z));
      this.app.player.teleport(spot.x, spot.z, yaw);
      this.app.player.syncCamera();
      this.app.audio.cue('whoosh');
      await this.app.ui.fadeIn();
      if (step?.exhibitId && this.app.mode === 'explore') {
        const exhibit = this.app.getExhibit(step.exhibitId);
        if (exhibit) this.app.focusExhibit(exhibit);
      }
    } finally {
      this.teleporting = false;
    }
  }

  private scheduleNext(delay = 1200): void {
    const step = this.currentStep;
    if (!step || this.advancingStepId === step.id) return;
    this.advancingStepId = step.id;
    if (this.advanceTimer !== null) window.clearTimeout(this.advanceTimer);
    this.advanceTimer = window.setTimeout(() => {
      this.advanceTimer = null;
      if (!this.active) return;
      if (this.currentStep?.id === step.id) this.next();
    }, delay);
  }

  private finish(): void {
    this.active = false;
    this.visuals.hide();
    this.app.ui.hideGuide();
    this.app.progress.setGuideStep(null);
    this.index = 0;
    this.steps = [];
    if (this.app.progress.readyForFinale) {
      this.app.showTitleFinaleIfReady();
    } else if (this.steps.length > 0) {
      this.app.ui.toast('小智的引导暂时结束，你可以自由探索，或点击右上角「导览」重新开始。', 'info');
    }
  }

  /** 聚焦展品时给出一句具体操作提示 */
  onExhibitFocus(ex: Exhibit): void {
    if (!this.active) return;
    const exhibitVoice = EXHIBIT_GUIDE[ex.id];
    const line = exhibitVoice?.line || ex.guideAction || ex.focusHint || '看看右侧的步骤，跟着提示操作。';
    this.app.ui.setGuideFocusLine(ex.guideAction || line);
    const key = `guide.focus.${ex.guideInput}` as GuideVoiceKey;
    const spoken = exhibitVoice?.line ?? GUIDE_VOICE[key] ?? GUIDE_VOICE['guide.focus.try'];
    this.app.narrator.speak(spoken, 'guide');
    this.app.ui.showGuideCaption(line);
    this.visuals.hide();
  }

  onFocusClosed(): void {
    this.app.ui.clearGuideCaption();
    this.routeDirty = true;
    this.visuals.setTarget(this.targetPosition(), this.targetAccent(), this.app.mode === 'explore');
  }

  update(dt: number): void {
    if (!this.active) {
      this.visuals.hide();
      return;
    }
    if (this.app.mode === 'finale') {
      this.finish();
      return;
    }
    const step = this.currentStep;
    if (!step) {
      this.finish();
      return;
    }
    if (this.routeDirty) this.advanceIfDone();
    if (!this.active) return;

    const target = this.targetPosition();
    const visible = this.app.mode === 'explore';
    this.visuals.setTarget(target, this.targetAccent(), visible);
    this.visuals.update(dt);

    if (this.app.mode === 'explore' && target) {
      const dist = this.distanceTo(target);
      if (step.kind === 'intro' && dist < 7) {
        if (!this.arrived) {
          this.arrived = true;
          this.app.audio.cue('arrive');
          this.app.ui.showGuideCaption('中央时间轴到了。接下来，我带你去 01 号展厅。');
          this.scheduleNext(1800);
        }
      }
      if (step.kind === 'travel' && step.zoneId && this.app.currentZoneInfo?.id === step.zoneId) {
        if (!this.arrived) {
          this.arrived = true;
          this.app.audio.cue('arrive');
          this.app.ui.showGuideCaption(`到${ZONE_BY_ID[step.zoneId].name}了，继续往里走。`);
          this.scheduleNext(1300);
        }
      }
      if (step.kind === 'finale' && this.app.progress.readyForFinale && dist < 9) {
        this.app.showTitleFinaleIfReady();
      }
      const arriveDist = step.exhibitId ? 4.8 : 2.6;
      if (dist < arriveDist && !this.arrived) {
        this.arrived = true;
        this.app.audio.cue('arrive');
        this.app.ui.showGuideCaption('到了！按 E 或直接点击展品开始。');
      } else if (dist > arriveDist + 2.2 && this.arrived) {
        this.arrived = false;
      }
      if (this.app.currentZoneInfo && step.zoneId && this.app.currentZoneInfo.id !== step.zoneId) {
        const other = this.app.currentZoneInfo;
        if (performance.now() - this.lastIdleAt > 24000) {
          this.lastIdleAt = performance.now();
          this.app.audio.cue('wrongWay');
          this.app.ui.showGuideCaption(`这里是${other.name}。我们要先去${ZONE_BY_ID[step.zoneId].name}，跟着金色箭头走。`);
          this.app.narrator.speak(GUIDE_VOICE['guide.hint'], 'guide');
        }
      }
    }

    // 原地发呆时重复一句短提示（有冷却）
    const px = this.app.player.x;
    const pz = this.app.player.z;
    const moved = Math.hypot(px - this.lastPos.x, pz - this.lastPos.y) > 0.35;
    this.lastPos.set(px, pz);
    if (moved) {
      this.idleSeconds = 0;
    } else if (this.app.mode === 'explore' && !this.teleporting) {
      this.idleSeconds += dt;
      if (this.idleSeconds > 11 && performance.now() - this.lastIdleAt > 17000) {
        this.lastIdleAt = performance.now();
        this.idleSeconds = 0;
        this.app.ui.showGuideCaption(step.hint);
        this.app.narrator.speak(GUIDE_VOICE['guide.hint'], 'guide');
        this.app.audio.cue('listen');
      }
    }

    this.uiTimer += dt;
    if (this.uiTimer > 0.12) {
      this.uiTimer = 0;
      this.app.ui.updateGuide(this.stepView());
    }
  }

  get completionReady(): boolean {
    return this.index >= this.steps.length;
  }
}
