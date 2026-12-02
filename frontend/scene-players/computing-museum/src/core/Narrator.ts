/**
 * 预生成自然人声播放器。
 *
 * 声音文件由 scripts/generate_voice.py 提前合成到 public/audio/voice/，
 * 运行时按台词哈希查找本地 mp3，不使用浏览器自带的机械朗读。
 * 找不到音频时静默降级：字幕照常显示，绝不回退到 TTS。
 */
export type NarratorPriority = 'guide' | 'cinema' | 'story';

const PRIORITY: Record<NarratorPriority, number> = {
  guide: 1,
  cinema: 2,
  story: 3,
};

/** 更换语音包时递增，避免浏览器继续播放同名的旧音频缓存 */
const VOICE_VERSION = 'deepseek-stella-4';
const voiceDirectory = new URL('./audio/voice/', document.baseURI);

interface ClipInfo {
  file: string;
  duration: number;
}

export class Narrator {
  private manifest: Record<string, ClipInfo> = {};
  private loaded = false;
  private loadPromise: Promise<void> | null = null;
  private enabled = true;
  private volume = 1;
  private activePriority = 0;
  private audio: HTMLAudioElement | null = null;
  private token = 0;

  /** 说话开始/结束回调，用于自动压低背景音乐 */
  onSpeakingChange: ((speaking: boolean) => void) | null = null;

  /** 与生成脚本一致的 FNV-1a 32 位哈希 */
  static hashText(text: string): string {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
  }

  constructor() {
    // 启动即预加载清单；音频本身按需加载
    void this.loadManifest();
  }

  loadManifest(): Promise<void> {
    if (this.loadPromise) return this.loadPromise;
    this.loadPromise = (async () => {
      try {
        const res = await fetch(new URL(`manifest.json?v=${VOICE_VERSION}`, voiceDirectory), { cache: 'no-cache' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as Record<string, ClipInfo>;
        this.manifest = data && typeof data === 'object' ? data : {};
        this.loaded = true;
      } catch (err) {
        console.warn('[narrator] 语音清单加载失败，将只显示字幕', err);
        this.loaded = false;
      }
    })();
    return this.loadPromise;
  }

  get available(): boolean {
    return this.loaded && Object.keys(this.manifest).length > 0;
  }

  get isSpeaking(): boolean {
    return !!this.audio && !this.audio.paused;
  }

  hasActiveClip(priority: NarratorPriority): boolean {
    return this.audio !== null && this.activePriority === PRIORITY[priority];
  }

  get currentTime(): number {
    return this.audio?.currentTime ?? 0;
  }

  get currentDuration(): number {
    return this.audio?.duration ?? 0;
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.cancel();
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.audio) this.audio.volume = this.volume;
    if (this.volume <= 0.01) this.cancel();
  }

  getVolume(): number {
    return this.volume;
  }

  hasVoice(text: string): boolean {
    return !!this.manifest[Narrator.hashText(text)];
  }

  getDuration(text: string): number {
    return this.manifest[Narrator.hashText(text.trim())]?.duration ?? 0;
  }

  /** 朗读一段话。priority 更高者会打断低优先级语音。 */
  speak(text: string, priority: NarratorPriority = 'guide', offset = 0): boolean {
    if (!this.enabled || this.volume <= 0.01 || !this.loaded) return false;
    const clean = text.trim();
    if (!clean) return false;
    const clip = this.manifest[Narrator.hashText(clean)];
    if (!clip) return false;
    const wanted = PRIORITY[priority];
    if (this.audio && wanted < this.activePriority) return false;
    this.cancel();
    const audio = new Audio(new URL(`${clip.file}?v=${VOICE_VERSION}`, voiceDirectory).href);
    audio.preload = 'auto';
    audio.volume = this.volume;
    this.audio = audio;
    this.activePriority = wanted;
    const myToken = ++this.token;
    if (offset > 0.05) {
      const seek = () => {
        if (myToken !== this.token || this.audio !== audio) return;
        try {
          const maxTime = Number.isFinite(audio.duration) ? Math.max(0, audio.duration - 0.05) : offset;
          audio.currentTime = Math.min(offset, maxTime);
        } catch {
          /* ignore */
        }
      };
      if (audio.readyState >= 1) seek();
      else audio.addEventListener('loadedmetadata', seek, { once: true });
    }
    audio.onplaying = () => {
      if (myToken === this.token) this.onSpeakingChange?.(true);
    };
    audio.onended = () => {
      if (myToken === this.token) {
        this.audio = null;
        this.activePriority = 0;
        this.onSpeakingChange?.(false);
      }
    };
    audio.onerror = () => {
      if (myToken === this.token) {
        this.audio = null;
        this.activePriority = 0;
        this.onSpeakingChange?.(false);
        console.warn('[narrator] 音频播放失败', clip.file);
      }
    };
    void audio.play().catch((err) => {
      if (myToken === this.token) {
        this.audio = null;
        this.activePriority = 0;
        this.onSpeakingChange?.(false);
        console.warn('[narrator] 音频被浏览器拦截或无法播放', err);
      }
    });
    return true;
  }

  cancel(priority?: NarratorPriority): void {
    if (priority && this.activePriority !== PRIORITY[priority]) return;
    this.token += 1;
    if (this.audio) {
      this.audio.onplaying = null;
      this.audio.onended = null;
      this.audio.onerror = null;
      try {
        this.audio.pause();
        this.audio.src = '';
      } catch {
        /* ignore */
      }
      this.audio = null;
    }
    this.activePriority = 0;
    this.onSpeakingChange?.(false);
  }

  get ready(): boolean {
    return this.loaded;
  }
}
