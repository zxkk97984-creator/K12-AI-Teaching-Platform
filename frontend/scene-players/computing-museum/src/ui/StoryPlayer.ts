import type { MuseumApp } from '../app';
import type { LoadedStory, StoryBeat } from './storyData';
import './story-player.css';

/**
 * 科普动画舞台：把知识卡示意图变成配有字幕、语音和音效的动画讲解。
 * - 与右侧知识面板整合，也可以放大为全屏剧场。
 * - 语音不可用/被静音时字幕照常播放。
 */
export class StoryPlayer {
  private app: MuseumApp;
  private root: HTMLElement;
  private screen: HTMLElement;
  private captionEl: HTMLElement;
  private progressEl: HTMLElement;
  private playBtn: HTMLButtonElement;
  private voiceBtn: HTMLButtonElement;
  private expandBtn: HTMLButtonElement;
  private timeEl: HTMLElement;
  private backdrop: HTMLElement | null = null;
  private heading: HTMLElement;
  private story: LoadedStory | null = null;
  private beats: StoryBeat[] = [];
  private starts: number[] = [];
  private total = 0;
  private elapsed = 0;
  private beatIndex = -1;
  private playing = false;
  private resumeOnVisible = false;
  private raf = 0;
  private lastTs = 0;
  private expanded = false;
  private onDone: ((story: LoadedStory, skipped: boolean) => void) | null = null;
  private onExpand: ((expanded: boolean) => void) | null = null;
  private homeParent: HTMLElement | null = null;
  private homeNext: ChildNode | null = null;

  constructor(root: HTMLElement, app: MuseumApp) {
    this.app = app;
    this.root = root;
    root.innerHTML = `
      <h3 class="story-heading"></h3>
      <div class="story-screen">
        <div class="story-visual"></div>
        <div class="story-caption-overlay"><p class="story-caption" aria-live="polite"></p></div>
        <div class="story-progress"><i></i></div>
      </div>
      <div class="story-controls">
        <button class="story-play" type="button" aria-label="播放或暂停">▶ 播放</button>
        <button class="story-replay" type="button" aria-label="重播">↻ 重播</button>
        <button class="story-voice" type="button" aria-label="语音开关">🔊 语音</button>
        <button class="story-skip" type="button" aria-label="跳过讲解">跳过讲解</button>
        <span class="story-time">0:00 / 0:00</span>
        <button class="story-expand" type="button" aria-label="全屏观看">⛶ 全屏</button>
      </div>`;
    this.heading = root.querySelector('.story-heading') as HTMLElement;
    this.screen = root.querySelector('.story-screen') as HTMLElement;
    this.captionEl = root.querySelector('.story-caption') as HTMLElement;
    this.progressEl = root.querySelector('.story-progress i') as HTMLElement;
    this.timeEl = root.querySelector('.story-time') as HTMLElement;
    this.playBtn = root.querySelector('.story-play') as HTMLButtonElement;
    this.voiceBtn = root.querySelector('.story-voice') as HTMLButtonElement;
    this.expandBtn = root.querySelector('.story-expand') as HTMLButtonElement;
    this.bind();
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  get isExpanded(): boolean {
    return this.expanded;
  }

  get hasStory(): boolean {
    return !!this.story;
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  get hasEnded(): boolean {
    return this.story !== null && this.elapsed >= this.total;
  }

  private onVisibility = (): void => {
    if (this.app.cinema.isActive) return;
    if (document.hidden) {
      this.resumeOnVisible = this.playing;
      this.pause();
    } else if (this.resumeOnVisible) {
      this.resumeOnVisible = false;
      this.play();
    }
  };

  dispose(): void {
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.clear();
  }

  private bind(): void {
    this.playBtn.addEventListener('click', () => {
      this.app.audio.click();
      if (this.playing) this.pause();
      else this.play();
    });
    (this.root.querySelector('.story-replay') as HTMLButtonElement).addEventListener('click', () => {
      this.app.audio.click();
      this.replay();
    });
    this.voiceBtn.addEventListener('click', () => {
      if (this.app.audio.isMuted) {
        this.app.ui.toast('声音已全部静音，请先在右上角声音设置里恢复。', 'info');
        return;
      }
      const enabled = !this.app.narrator.isEnabled;
      this.app.narrator.setEnabled(enabled);
      this.voiceBtn.textContent = enabled ? '🔊 语音' : '🔇 静音';
      this.app.audio.cue(enabled ? 'listen' : 'page');
    });
    this.expandBtn.addEventListener('click', () => this.setExpanded(!this.expanded));
    (this.root.querySelector('.story-skip') as HTMLButtonElement).addEventListener('click', () => {
      if (!this.story) return;
      this.app.audio.click();
      this.finishStory(true);
    });
    this.screen.addEventListener('click', (e) => {
      if (this.app.cinema.isActive) return;
      if ((e.target as HTMLElement).closest('button')) return;
      if (this.playing) this.pause();
      else if (this.story) this.play();
    });
  }

  load(story: LoadedStory, onDone?: (story: LoadedStory, skipped: boolean) => void, autoPlay = true): void {
    this.stop();
    this.story = story;
    this.onDone = onDone ?? null;
    this.beats = story.beats;
    this.starts = [];
    let acc = 0;
    for (const beat of this.beats) {
      this.starts.push(acc);
      const recorded = this.app.narrator.getDuration(beat.text);
      const duration = Math.max(1800, beat.duration, recorded > 0 ? recorded * 1000 + 420 : 0);
      acc += duration;
    }
    this.total = acc;
    this.elapsed = 0;
    this.beatIndex = -1;
    this.root.classList.remove('hidden');
    this.root.dataset.story = story.id;
    this.heading.textContent = story.title;
    this.screen.classList.remove('started');
    const visual = this.root.querySelector('.story-visual') as HTMLElement;
    visual.innerHTML = story.svg;
    this.screen.style.setProperty('--story-accent', story.accent);
    this.captionEl.textContent = this.beats[0]?.text ?? '';
    this.updateProgress(0);
    this.voiceBtn.textContent = this.app.narrator.isEnabled ? '🔊 语音' : '🔇 静音';
    this.root.classList.toggle('is-history', story.tier === 'history');
    if (autoPlay) {
      this.app.audio.cue('listen');
      this.play();
    } else {
      this.setPlayingClass(false);
      this.playBtn.textContent = '▶ 播放';
    }
  }

  play(): void {
    if (!this.story || this.playing) return;
    if (this.hasEnded) {
      this.elapsed = 0;
      this.beatIndex = -1;
      this.updateProgress(0);
    }
    this.playing = true;
    this.lastTs = 0;
    this.screen.classList.add('started');
    this.app.audio.duckMusic(true);
    this.setPlayingClass(true);
    this.playBtn.textContent = '❚❚ 暂停';
    this.emitBeat(true);
    this.raf = requestAnimationFrame((ts) => this.tick(ts));
  }

  pause(): void {
    if (!this.playing) return;
    this.playing = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.app.narrator.cancel('story');
    this.app.audio.duckMusic(false);
    this.setPlayingClass(false);
    this.playBtn.textContent = '▶ 继续';
  }

  replay(): void {
    if (!this.story) return;
    this.stop();
    this.elapsed = 0;
    this.beatIndex = -1;
    this.updateProgress(0);
    this.play();
  }

  stop(): void {
    this.resumeOnVisible = false;
    this.playing = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.app.narrator.cancel('story');
    this.app.audio.duckMusic(false);
    this.setPlayingClass(false);
    this.playBtn.textContent = '▶ 播放';
  }

  finishStory(skipped = false): void {
    if (!this.story) return;
    this.stop();
    this.elapsed = this.total;
    this.updateProgress(this.total);
    this.playBtn.textContent = '↻ 重播';
    this.onDone?.(this.story, skipped);
  }

  /** 切换展品/离开知识页时调用：停止声音，保留画面 */
  clear(): void {
    this.stop();
    this.story = null;
    this.beats = [];
    this.root.classList.add('hidden');
    this.setExpanded(false);
  }

  private tick = (ts: number): void => {
    if (!this.playing) return;
    if (!this.lastTs) this.lastTs = ts;
    const dt = ts - this.lastTs;
    this.lastTs = ts;
    this.elapsed += dt;
    if (this.elapsed >= this.total) {
      this.finishStory();
      this.app.audio.success();
      return;
    }
    this.updateProgress(this.elapsed);
    this.emitBeat(false);
    this.raf = requestAnimationFrame(this.tick);
  };

  private emitBeat(force: boolean): void {
    if (this.beats.length === 0) return;
    let idx = 0;
    for (let i = 0; i < this.starts.length; i++) {
      if (this.elapsed >= this.starts[i]) idx = i;
    }
    if (!force && idx === this.beatIndex) return;
    const beat = this.beats[idx];
    if (!beat) return;
    if (idx !== this.beatIndex) {
      this.captionEl.textContent = beat.text;
      this.captionEl.classList.remove('beat-in');
      void this.captionEl.offsetWidth;
      this.captionEl.classList.add('beat-in');
      if (beat.sfx) this.app.audio.cue(beat.sfx);
      this.screen.querySelectorAll<SVGGElement>('.ai-milestone').forEach((milestone, index) => {
        milestone.classList.toggle('is-introduced', index <= idx);
        milestone.classList.toggle('is-current', index === idx);
      });
    }
    this.beatIndex = idx;
    const offset = (this.elapsed - this.starts[idx]) / 1000;
    if (offset < this.app.narrator.getDuration(beat.text)) {
      this.app.narrator.speak(beat.text, 'story', offset);
    }
    this.root.dataset.beat = String(idx);
  }

  private updateProgress(value: number): void {
    const ratio = this.total > 0 ? Math.min(1, value / this.total) : 0;
    this.progressEl.style.width = `${(ratio * 100).toFixed(2)}%`;
    this.timeEl.textContent = `${formatTime(value / 1000)} / ${formatTime(this.total / 1000)}`;
  }

  private setPlayingClass(on: boolean): void {
    this.screen.classList.toggle('playing', on);
    this.root.classList.toggle('playing', on);
    for (const el of Array.from(this.screen.querySelectorAll<SVGElement>('.ai-milestone'))) {
      el.style.animationPlayState = on ? 'running' : 'paused';
    }
  }

  setExpanded(expanded: boolean): void {
    if (expanded === this.expanded) return;
    const restoreFocus = !expanded && this.root.contains(document.activeElement);
    this.expanded = expanded;
    this.root.classList.toggle('expanded', expanded);
    this.expandBtn.textContent = expanded ? '✕ 收起' : '⛶ 全屏';
    this.expandBtn.setAttribute('aria-label', expanded ? '收起全屏讲解' : '全屏观看');
    if (expanded) {
      this.homeParent = this.root.parentElement;
      this.homeNext = this.root.nextSibling;
      this.backdrop = document.createElement('div');
      this.backdrop.className = 'story-backdrop';
      this.backdrop.addEventListener('click', () => {
        if (!this.app.cinema.isActive) this.setExpanded(false);
      });
      document.body.appendChild(this.backdrop);
      document.body.appendChild(this.root);
      document.body.classList.add('story-open');
      if (!this.app.cinema.isActive) this.expandBtn.focus();
    } else {
      this.backdrop?.remove();
      this.backdrop = null;
      if (this.homeParent) {
        this.homeParent.insertBefore(this.root, this.homeNext);
        this.homeParent = null;
        this.homeNext = null;
      }
      document.body.classList.remove('story-open');
    }
    this.onExpand?.(expanded);
    if (restoreFocus && !this.root.classList.contains('hidden')) this.expandBtn.focus();
    this.app.audio.click();
  }

  setExpandListener(fn: (expanded: boolean) => void): void {
    this.onExpand = fn;
  }
}

function formatTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
