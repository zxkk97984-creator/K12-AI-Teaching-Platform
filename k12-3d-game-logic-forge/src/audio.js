// =============================================================================
// WebAudio 合成音效
// 不加载任何音频文件，全部用振荡器/噪声实时合成，保证离线单文件可用。
// =============================================================================
export class AudioManager {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = true;
    this.volume = 0.42;
  }

  /** 必须在用户手势（点击/按键）中调用一次，浏览器才允许播放声音 */
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.enabled ? this.volume : 0;
      this.master.connect(this.ctx.destination);
    } catch (error) {
      this.ctx = null;
    }
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (this.master) {
      this.master.gain.setTargetAtTime(enabled ? this.volume : 0, this.ctx.currentTime, 0.02);
    }
    if (enabled) this.ensure();
  }

  tone({ freq = 440, to = null, duration = 0.18, type = 'sine', gain = 0.12, delay = 0 }) {
    if (!this.enabled || !this.ctx || !this.master) return;
    const start = this.ctx.currentTime + delay;
    const oscillator = this.ctx.createOscillator();
    const envelope = this.ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(freq, start);
    if (to) {
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + duration);
    }
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.linearRampToValueAtTime(gain, start + 0.014);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(envelope);
    envelope.connect(this.master);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.05);
  }

  noise({ duration = 0.35, gain = 0.06, from = 600, to = 2600, q = 1.2, delay = 0 }) {
    if (!this.enabled || !this.ctx || !this.master) return;
    const start = this.ctx.currentTime + delay;
    const length = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, Math.max(1, length), this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, to), start + duration);
    const envelope = this.ctx.createGain();
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.linearRampToValueAtTime(gain, start + 0.02);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(this.master);
    source.start(start);
    source.stop(start + duration + 0.05);
  }

  click() {
    this.tone({ freq: 720, to: 980, duration: 0.07, type: 'triangle', gain: 0.07 });
  }

  hover() {
    this.tone({ freq: 1180, duration: 0.045, type: 'sine', gain: 0.028 });
  }

  scan() {
    this.noise({ duration: 1.05, gain: 0.05, from: 320, to: 3200, q: 2.2 });
    this.tone({ freq: 220, to: 880, duration: 1.0, type: 'sine', gain: 0.06 });
    this.tone({ freq: 440, to: 1560, duration: 0.9, type: 'triangle', gain: 0.035, delay: 0.1 });
  }

  correct() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, index) => {
      this.tone({ freq, duration: 0.26, type: 'triangle', gain: 0.1, delay: index * 0.085 });
    });
  }

  wrong() {
    this.tone({ freq: 320, to: 190, duration: 0.34, type: 'sawtooth', gain: 0.06 });
    this.tone({ freq: 240, to: 140, duration: 0.4, type: 'sine', gain: 0.06, delay: 0.08 });
  }

  seal() {
    // 档案修复完成：明亮的上行琶音 +  shimmer
    const notes = [659.25, 830.6, 987.77, 1318.5];
    notes.forEach((freq, index) => {
      this.tone({ freq, duration: 0.4, type: 'sine', gain: 0.09, delay: index * 0.1 });
    });
    this.noise({ duration: 0.7, gain: 0.03, from: 1600, to: 5200, q: 3 });
  }

  warn() {
    this.tone({ freq: 180, to: 150, duration: 0.25, type: 'square', gain: 0.05 });
    this.tone({ freq: 140, duration: 0.22, type: 'square', gain: 0.04, delay: 0.3 });
  }

  alarm() {
    for (let i = 0; i < 3; i += 1) {
      this.tone({ freq: 880, to: 640, duration: 0.12, type: 'square', gain: 0.055, delay: i * 0.16 });
    }
  }

  connect() {
    this.tone({ freq: 420, to: 880, duration: 0.18, type: 'triangle', gain: 0.08 });
    this.tone({ freq: 880, duration: 0.12, type: 'sine', gain: 0.05, delay: 0.12 });
  }

  blip() {
    this.tone({ freq: 640, to: 780, duration: 0.08, type: 'triangle', gain: 0.05 });
  }

  victory() {
    const melody = [
      [523.25, 0], [659.25, 0.14], [783.99, 0.28], [1046.5, 0.42],
      [987.77, 0.62], [1046.5, 0.76], [1318.5, 0.9], [1567.98, 1.12],
    ];
    for (const [freq, delay] of melody) {
      this.tone({ freq, duration: 0.5, type: 'triangle', gain: 0.09, delay });
      this.tone({ freq: freq / 2, duration: 0.6, type: 'sine', gain: 0.045, delay });
    }
    this.noise({ duration: 1.6, gain: 0.035, from: 900, to: 6400, q: 1.6 });
  }
}
