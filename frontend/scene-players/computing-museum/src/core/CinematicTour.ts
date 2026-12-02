import * as THREE from 'three';
import type { MuseumApp } from '../app';
import type { Exhibit } from './Exhibit';
import { GUIDE_STORY_ROUTE } from './GuideManager';
import { ZONES, zoneLocalToWorld, type ZoneInfo } from '../world/layout';
import { CINEMA_VOICE } from '../content/cinemaVoice';

interface CinemaNarration {
  text: string;
  duration: number;
  resumeAt: number | null;
}

/** 在同一展馆中播放可暂停的第一人称路线。 */
export class CinematicTour {
  private controller: AbortController | null = null;
  private advanceFrame: ((dt: number) => void) | null = null;
  private wake: (() => void) | null = null;
  private restoreExhibit: (() => void) | null = null;
  private paused = false;
  private pausedForVisibility = false;
  private playingChapter = false;
  private narration: CinemaNarration | null = null;

  constructor(private readonly app: MuseumApp) {
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  private onVisibility = (): void => {
    if (!this.isActive) return;
    if (document.hidden && !this.paused) {
      this.pausedForVisibility = true;
      this.setPaused(true);
    } else if (!document.hidden && this.pausedForVisibility) {
      this.pausedForVisibility = false;
      this.setPaused(false);
    }
  };

  get isActive(): boolean { return this.controller !== null; }
  get isPaused(): boolean { return this.paused; }

  async start(): Promise<void> {
    if (this.isActive || this.app.mode !== 'intro') return;
    const controller = new AbortController();
    this.controller = controller;
    this.app.progress.beginPreview();
    this.app.ui.setCinema(true);
    // 在用户点击手势内立即开播开场语音与字幕，避免黑帧沉默和占位文案
    this.startNarration('讲解模式', CINEMA_VOICE.opening);
    try {
      await this.app.startExperience('cinema');
      this.ensureRunning();
      if (!this.isExploring()) throw new Error('展馆未能载入');
      const player = this.app.player;
      await this.walkTo(player.x + 2.6, player.z, 0.95);
      await this.waitForNarration(2.5);
      for (const [index, id] of GUIDE_STORY_ROUTE.entries()) {
        const exhibit = this.app.getExhibit(id);
        if (!exhibit) throw new Error(`缺少导览展品：${id}`);
        await this.visit(exhibit, index, CINEMA_VOICE.transitions[id]);
      }
      this.startNarration('讲解结束', CINEMA_VOICE.closing);
      await this.waitForNarration(2.5);
      this.app.ui.toast('七站讲解已播完，可以继续自由探索。', 'good', '讲解结束');
    } catch (error) {
      if (!controller.signal.aborted) {
        console.error('[cinema] 播放失败', error);
        this.app.ui.toast('讲解暂时中断，已返回自由探索。', 'warn');
      }
    } finally {
      this.clearNarration();
      try {
        this.restoreDemo();
      } catch (error) {
        console.error('[cinema] 无法恢复展台状态', error);
      } finally {
        this.playingChapter = false;
        this.paused = false;
        this.pausedForVisibility = false;
        this.controller = null;
        this.app.progress.endPreview();
        this.app.ui.setCinema(false);
        this.app.endCinema();
      }
    }
  }

  stop(): void {
    if (!this.controller) return;
    this.controller.abort();
    this.app.ui.pauseStory();
    this.clearNarration();
    this.wake?.();
  }

  dispose(): void {
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.stop();
  }

  togglePause(): void {
    this.pausedForVisibility = false;
    this.setPaused(!this.paused);
  }

  private setPaused(paused: boolean): void {
    if (!this.isActive || this.controller?.signal.aborted || paused === this.paused) return;
    this.paused = paused;
    this.app.ui.setCinemaPaused(this.paused);
    const narration = this.narration;
    if (this.paused) {
      this.app.ui.pauseStory();
      if (narration && this.app.narrator.hasActiveClip('cinema')) {
        narration.resumeAt = this.app.narrator.currentTime;
        this.app.narrator.cancel('cinema');
      }
    } else if (this.playingChapter && !this.app.ui.hasStoryEnded()) {
      this.app.ui.resumeStory();
    } else if (narration && narration.resumeAt !== null) {
      this.playNarration(narration);
    }
  }

  update(dt: number): void {
    if (!this.paused) this.advanceFrame?.(dt);
  }

  private async visit(exhibit: Exhibit, index: number, transition: string): Promise<void> {
    const chapter = `第 ${index + 1} / ${GUIDE_STORY_ROUTE.length} 站 · ${exhibit.name}`;
    this.app.ui.setCinemaChapter(chapter, '');
    const target = this.app.guide.exhibitViewAnchor(exhibit);
    const zone = ZONES.find((entry) => entry.id === exhibit.zone.id);
    await this.app.ui.fadeOut(200);
    try {
      this.ensureRunning();
      if (zone) this.positionAtPortal(zone);
      else {
        const world = exhibit.worldPosition();
        const start = target.clone().multiplyScalar(0.72);
        this.app.player.teleport(start.x, start.z, Math.atan2(start.x - world.x, start.z - world.z));
      }
    } finally {
      const fadeIn = this.app.ui.fadeIn(240);
      if (!this.controller?.signal.aborted) {
        this.startNarration(chapter, transition);
      }
      await fadeIn;
    }
    this.ensureRunning();
    await this.wait(0.25);
    if (zone) {
      const door = zoneLocalToWorld(zone, 0, 21);
      await this.walkTo(door.x, door.z, 1.7);
    }
    await this.walkTo(target.x, target.z, 1.6);
    const player = this.app.player;
    const world = exhibit.worldPosition();
    player.teleport(player.x, player.z, Math.atan2(player.x - world.x, player.z - world.z));
    this.app.focusExhibit(exhibit);
    if (this.app.focusController.active !== exhibit) throw new Error(`无法进入展台：${exhibit.name}`);
    await this.until(() => !this.app.focusController.isBusy);
    await this.waitForNarration();
    if (exhibit.demonstrate) {
      await exhibit.demonstrate({
        wait: (seconds) => this.wait(seconds),
        waitUntil: (condition) => this.until(condition),
        narrate: (text, minimumSeconds = 0) => {
          this.startNarration(chapter, text);
          const readingTime = Math.min(4.5, text.length / 9);
          return this.waitForNarration(Math.max(minimumSeconds, readingTime));
        },
        restore: (action) => { this.restoreExhibit = action; },
      });
    }

    this.app.ui.setCinemaChapter(chapter, '');
    this.playingChapter = true;
    if (!this.app.ui.playStoryFullscreen()) throw new Error(`没有可播放的讲解：${exhibit.name}`);
    await this.until(() => this.app.ui.hasStoryEnded());
    this.playingChapter = false;
    await this.wait(0.85);
    this.app.ui.collapseStory();
    this.restoreDemo();
    this.app.closeFocus();
    await this.until(() => this.isExploring());
  }

  private startNarration(chapter: string, text = ''): void {
    this.app.ui.setCinemaChapter(chapter, text);
    if (!text) return;
    const narration = { text, duration: this.app.narrator.getDuration(text), resumeAt: 0 };
    this.narration = narration;
    if (!this.paused) this.playNarration(narration);
  }

  private playNarration(narration: CinemaNarration): void {
    const offset = narration.resumeAt ?? 0;
    narration.resumeAt = null;
    if (narration.duration > 0 && offset >= narration.duration) return;
    this.app.narrator.speak(narration.text, 'cinema', offset);
  }

  private async waitForNarration(minimumSeconds = 0): Promise<void> {
    const deadline = Math.max(minimumSeconds, this.narration?.duration ?? 0) + 4;
    let elapsed = 0;
    await this.frames((dt) => {
      elapsed += dt;
      return elapsed >= minimumSeconds &&
        (!this.app.narrator.hasActiveClip('cinema') || elapsed >= deadline);
    });
    this.clearNarration();
  }

  private clearNarration(): void {
    if (!this.narration) return;
    this.narration = null;
    this.app.narrator.cancel('cinema');
  }

  private restoreDemo(): void {
    const restore = this.restoreExhibit;
    this.restoreExhibit = null;
    restore?.();
  }

  private isExploring(): boolean { return this.app.mode === 'explore'; }

  private positionAtPortal(zone: ZoneInfo): void {
    const entry = zoneLocalToWorld(zone, 0, 15.7);
    this.app.player.teleport(entry.x, entry.z, zone.angle + Math.PI);
  }

  private async walkTo(x: number, z: number, seconds: number): Promise<void> {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      if (this.app.collision.isWalkable(x, z)) this.app.player.teleport(x, z);
      return;
    }
    const player = this.app.player;
    const dx = (x - player.x) / seconds;
    const dz = (z - player.z) / seconds;
    if (Math.hypot(dx, dz) < 0.02) return;
    const yaw = Math.atan2(-dx, -dz);
    const startYaw = player.yaw;
    const yawDelta = Math.atan2(Math.sin(yaw - startYaw), Math.cos(yaw - startYaw));
    let elapsed = 0;
    await this.frames((dt) => {
      const step = Math.min(dt, seconds - elapsed);
      elapsed += step;
      const turn = THREE.MathUtils.smoothstep(elapsed, 0, 0.55);
      const subdivisions = Math.max(1, Math.ceil(Math.hypot(dx, dz) * step / 0.3));
      for (let index = 0; index < subdivisions; index++) {
        const point = this.app.collision.move(player.x, player.z, dx * step / subdivisions, dz * step / subdivisions);
        player.teleport(point.x, point.z, startYaw + yawDelta * turn);
      }
      return elapsed >= seconds;
    });
  }

  private wait(seconds: number): Promise<void> {
    let elapsed = 0;
    return this.frames((dt) => (elapsed += dt) >= seconds);
  }

  private until(condition: () => boolean): Promise<void> {
    return this.frames(condition);
  }

  private async frames(update: (dt: number) => boolean): Promise<void> {
    this.ensureRunning();
    await new Promise<void>((resolve) => {
      this.wake = () => {
        this.advanceFrame = null;
        this.wake = null;
        resolve();
      };
      this.advanceFrame = (dt) => { if (update(dt)) this.wake?.(); };
    });
    this.ensureRunning();
  }

  private ensureRunning(): void {
    this.controller?.signal.throwIfAborted();
  }
}
