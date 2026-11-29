import type { ZoneInfo } from '../world/layout';

type OscKind = OscillatorType;

export interface AudioSettings {
  muted: boolean;
  music: number;
  sfx: number;
  voice: number;
}

const STORAGE_KEY = 'ccm.museum.audio.v1';
const DEFAULT_SETTINGS: AudioSettings = { muted: false, music: 0.35, sfx: 0.8, voice: 1 };
const ZONE_SCALES: Record<string, number[]> = {
  origins: [130.81, 146.83, 164.81, 196.0, 220.0],
  electronic: [110.0, 123.47, 146.83, 164.81, 196.0],
  transistor: [130.81, 164.81, 196.0, 220.0, 261.63],
  personal: [130.81, 164.81, 174.61, 196.0, 220.0],
  internet: [98.0, 110.0, 130.81, 146.83, 164.81],
  ai: [123.47, 146.83, 174.61, 196.0, 220.0],
};

/**
 * 程序化声音系统：环境音乐、音效、语音音量统一管理。
 * - 全部由 WebAudio 实时合成，不依赖音频文件。
 * - 需要用户手势后初始化（浏览器自动播放策略）。
 * - 音乐/音效/语音三个音量分别保存，并支持静音。
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private oscillators: OscillatorNode[] = [];
  private noiseSource: AudioBufferSourceNode | null = null;
  private muted = false;
  private initialized = false;
  private currentZone: ZoneInfo | null = null;
  private settings: AudioSettings = { ...DEFAULT_SETTINGS };
  private ducked = false;
  private musicTimer: number | null = null;
  private nextNoteTime = 0;
  private noteIndex = 0;

  constructor() {
    this.loadSettings();
    this.muted = this.settings.muted;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  get ready(): boolean {
    return this.initialized;
  }

  getSettings(): AudioSettings {
    return { ...this.settings };
  }

  private loadSettings(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<AudioSettings>;
      const clamp = (v: unknown, fallback: number) =>
        typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback;
      this.settings = {
        muted: !!parsed.muted,
        music: clamp(parsed.music, DEFAULT_SETTINGS.music),
        sfx: clamp(parsed.sfx, DEFAULT_SETTINGS.sfx),
        voice: clamp(parsed.voice, DEFAULT_SETTINGS.voice),
      };
    } catch {
      this.settings = { ...DEFAULT_SETTINGS };
    }
  }

  private saveSettings(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      /* ignore */
    }
  }

  init(): void {
    if (this.initialized) {
      void this.ctx?.resume();
      return;
    }
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.settings.music * 0.72;
      this.musicGain.connect(this.master);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.settings.sfx;
      this.sfxGain.connect(this.master);

      this.initialized = true;
      this.startAmbient();
      this.startMusicLoop();
      this.applyMusicGain();
    } catch (err) {
      console.warn('[audio] 初始化失败', err);
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.settings.muted = muted;
    this.saveSettings();
    if (this.master && this.ctx) {
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.linearRampToValueAtTime(muted ? 0 : 0.9, this.ctx.currentTime + 0.15);
    }
  }

  toggleMuted(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setBusVolume(bus: 'music' | 'sfx' | 'voice', value: number): void {
    const v = Math.max(0, Math.min(1, value));
    this.settings[bus] = v;
    this.saveSettings();
    if (bus === 'music') this.applyMusicGain();
    if (bus === 'sfx' && this.sfxGain && this.ctx) {
      this.sfxGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.sfxGain.gain.linearRampToValueAtTime(v, this.ctx.currentTime + 0.12);
    }
  }

  /** 语音讲解时压低背景音乐 */
  duckMusic(ducked: boolean): void {
    this.ducked = ducked;
    this.applyMusicGain();
  }

  private applyMusicGain(): void {
    if (!this.musicGain || !this.ctx) return;
    const base = this.settings.music * 0.72;
    const target = this.ducked ? base * 0.3 : base;
    this.musicGain.gain.cancelScheduledValues(this.ctx.currentTime);
    this.musicGain.gain.linearRampToValueAtTime(Math.max(0.0001, target), this.ctx.currentTime + 0.25);
  }

  private startAmbient(): void {
    if (!this.ctx || !this.musicGain) return;
    const ctx = this.ctx;
    this.ambientGain = ctx.createGain();
    this.ambientGain.gain.value = 0.0001;
    this.ambientFilter = ctx.createBiquadFilter();
    this.ambientFilter.type = 'lowpass';
    this.ambientFilter.frequency.value = 520;
    this.ambientFilter.Q.value = 0.6;
    this.ambientGain.connect(this.ambientFilter);
    this.ambientFilter.connect(this.musicGain);

    const freqs = [55, 82.5, 110];
    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = i === 2 ? 'triangle' : 'sine';
      osc.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = i === 2 ? 0.012 : 0.02;
      osc.connect(g);
      g.connect(this.ambientGain!);
      osc.start();
      this.oscillators.push(osc);
    });

    const bufferSize = Math.floor(ctx.sampleRate * 2);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * 0.35;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.04;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 380;
    noiseFilter.Q.value = 0.4;
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(this.ambientGain);
    noise.start();
    this.noiseSource = noise;

    this.ambientGain.gain.linearRampToValueAtTime(0.5, ctx.currentTime + 3.5);
    void ctx.resume();
  }

  /** 极简生成式背景旋律：每个展厅一套五声音阶，慢速、低音量。 */
  private startMusicLoop(): void {
    if (!this.ctx) return;
    this.nextNoteTime = this.ctx.currentTime + 2;
    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || this.muted) return;
      const horizon = this.ctx.currentTime + 0.6;
      while (this.nextNoteTime < horizon) {
        const scale = ZONE_SCALES[this.currentZone?.id ?? 'default'] ?? [130.81, 146.83, 164.81, 196, 220];
        const step = this.noteIndex++;
        const note = scale[(step * 2 + Math.floor(step / 7)) % scale.length];
        this.musicNote(note, this.nextNoteTime, 2.6);
        if (step % 4 === 2) this.musicNote(note * 1.5, this.nextNoteTime + 0.7, 2.0, 0.55);
        this.nextNoteTime += 2.35 + (step % 3) * 0.22;
      }
    }, 240);
  }

  private musicNote(freq: number, when: number, duration: number, gainScale = 1): void {
    if (!this.ctx || !this.musicGain) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(0.055 * gainScale, when + 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(when);
    osc.stop(when + duration + 0.05);
  }

  /** 进入不同展区时，环境音与旋律音阶平滑变化 */
  setZone(zone: ZoneInfo | null): void {
    this.currentZone = zone;
    if (!this.ctx || !this.initialized) return;
    const ctx = this.ctx;
    const bases: Record<string, number[]> = {
      origins: [55, 82.5, 123.5],
      electronic: [49, 73.5, 98],
      transistor: [65.5, 98, 131],
      personal: [58, 87, 116],
      internet: [46, 69, 92],
      ai: [61, 91.5, 122],
    };
    const key = zone?.id ?? 'default';
    const freqs = bases[key] ?? [55, 82.5, 110];
    this.oscillators.forEach((osc, i) => {
      const target = freqs[i] ?? freqs[0];
      osc.frequency.cancelScheduledValues(ctx.currentTime);
      osc.frequency.linearRampToValueAtTime(target, ctx.currentTime + 1.6);
    });
    if (this.ambientFilter) {
      const target = zone ? 420 + zone.index * 55 : 560;
      this.ambientFilter.frequency.cancelScheduledValues(ctx.currentTime);
      this.ambientFilter.frequency.linearRampToValueAtTime(target, ctx.currentTime + 1.4);
    }
  }

  private blip(
    freq: number,
    duration: number,
    opts: { type?: OscKind; gain?: number; slideTo?: number; delay?: number } = {},
  ): void {
    if (!this.ctx || !this.sfxGain) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(freq, start);
    if (opts.slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.slideTo), start + duration);
    const peak = opts.gain ?? 0.08;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(start);
    osc.stop(start + duration + 0.03);
  }

  click(): void {
    this.blip(660, 0.055, { type: 'triangle', gain: 0.035, slideTo: 520 });
  }

  hover(): void {
    this.blip(880, 0.03, { type: 'sine', gain: 0.012 });
  }

  open(): void {
    this.blip(392, 0.12, { type: 'sine', gain: 0.045, slideTo: 523 });
  }

  close(): void {
    this.blip(523, 0.12, { type: 'sine', gain: 0.04, slideTo: 349 });
  }

  error(): void {
    this.blip(196, 0.18, { type: 'square', gain: 0.035 });
    this.blip(147, 0.24, { type: 'square', gain: 0.03, delay: 0.08 });
  }

  step(): void {
    this.blip(523, 0.09, { type: 'triangle', gain: 0.05 });
    this.blip(784, 0.14, { type: 'triangle', gain: 0.045, delay: 0.07 });
  }

  success(): void {
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((f, i) => this.blip(f, 0.32, { type: 'triangle', gain: 0.055, delay: i * 0.09 }));
    this.blip(1046.5, 0.5, { type: 'sine', gain: 0.04, delay: 0.32 });
  }

  badge(): void {
    const notes = [392, 523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => this.blip(f, 0.45, { type: 'sine', gain: 0.06, delay: i * 0.11 }));
  }

  title(): void {
    const notes = [261.63, 329.63, 392, 523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => this.blip(f, 0.9, { type: 'sine', gain: 0.055, delay: i * 0.14 }));
  }

  /** 引导与动画使用的提示音 */
  cue(name: 'newObjective' | 'arrive' | 'wrongWay' | 'page' | 'whoosh' | 'electric' | 'gear' | 'packet' | 'neuron' | 'unlock' | 'listen'): void {
    switch (name) {
      case 'newObjective':
        this.blip(587.33, 0.14, { type: 'triangle', gain: 0.05 });
        this.blip(880, 0.3, { type: 'triangle', gain: 0.045, delay: 0.11 });
        break;
      case 'arrive':
        this.blip(523.25, 0.16, { type: 'sine', gain: 0.045 });
        this.blip(1046.5, 0.38, { type: 'sine', gain: 0.035, delay: 0.12 });
        break;
      case 'wrongWay':
        this.blip(311.13, 0.22, { type: 'sine', gain: 0.035, slideTo: 233.08 });
        break;
      case 'page':
        this.blip(740, 0.07, { type: 'triangle', gain: 0.025, slideTo: 620 });
        break;
      case 'whoosh':
        this.blip(220, 0.32, { type: 'sine', gain: 0.03, slideTo: 880 });
        break;
      case 'electric':
        this.blip(1046.5, 0.05, { type: 'square', gain: 0.02 });
        this.blip(1318.5, 0.05, { type: 'square', gain: 0.018, delay: 0.06 });
        break;
      case 'gear':
        this.blip(150, 0.08, { type: 'triangle', gain: 0.045, slideTo: 90 });
        this.blip(180, 0.08, { type: 'triangle', gain: 0.03, delay: 0.1 });
        break;
      case 'packet':
        this.blip(880, 0.06, { type: 'sine', gain: 0.03 });
        this.blip(1174.66, 0.12, { type: 'sine', gain: 0.025, delay: 0.07 });
        break;
      case 'neuron':
        this.blip(392, 0.18, { type: 'sine', gain: 0.03, slideTo: 784 });
        break;
      case 'unlock':
        this.blip(523.25, 0.12, { type: 'triangle', gain: 0.05 });
        this.blip(659.25, 0.12, { type: 'triangle', gain: 0.045, delay: 0.1 });
        this.blip(1046.5, 0.4, { type: 'sine', gain: 0.04, delay: 0.2 });
        break;
      case 'listen':
        this.blip(660, 0.08, { type: 'sine', gain: 0.02 });
        break;
    }
  }

  dispose(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    try {
      this.oscillators.forEach((o) => o.stop());
      this.noiseSource?.stop();
      void this.ctx?.close();
    } catch {
      /* ignore */
    }
    this.oscillators = [];
    this.noiseSource = null;
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.ambientGain = null;
    this.ambientFilter = null;
    this.initialized = false;
  }
}
