// =============================================================================
// WebAudio 合成音效
// 不加载任何音频文件，全部用振荡器 / 噪声实时合成，保证离线单文件可用。
// =============================================================================
export class AudioManager {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = true;
    this.volume = 0.4;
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
    if (to) oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + duration);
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
    this.tone({ freq: 760, to: 980, duration: 0.07, type: 'triangle', gain: 0.06 });
  }

  hover() {
    this.tone({ freq: 1180, duration: 0.04, type: 'sine', gain: 0.022 });
  }

  /** 下降一步：向下的滑音 + 轻微风声，像沿山坡滚下去 */
  step({ magnitude = 1 } = {}) {
    const gain = 0.05 + Math.min(0.06, magnitude * 0.015);
    this.tone({ freq: 620, to: 190, duration: 0.34, type: 'sine', gain });
    this.tone({ freq: 310, to: 120, duration: 0.3, type: 'triangle', gain: gain * 0.75, delay: 0.03 });
    this.noise({ duration: 0.26, gain: 0.028, from: 900, to: 260, q: 1.1 });
  }

  /** 球震动/被震回 */
  bounce() {
    this.tone({ freq: 240, to: 120, duration: 0.18, type: 'square', gain: 0.045 });
  }

  /** 到达谷底 */
  success() {
    const notes = [659.25, 830.61, 987.77, 1318.51];
    notes.forEach((freq, index) => {
      this.tone({ freq, duration: 0.4, type: 'sine', gain: 0.085, delay: index * 0.09 });
    });
    this.noise({ duration: 0.8, gain: 0.026, from: 1600, to: 5400, q: 3 });
  }

  correct() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, index) => {
      this.tone({ freq, duration: 0.26, type: 'triangle', gain: 0.09, delay: index * 0.085 });
    });
  }

  wrong() {
    this.tone({ freq: 320, to: 190, duration: 0.34, type: 'sawtooth', gain: 0.055 });
    this.tone({ freq: 240, to: 140, duration: 0.4, type: 'sine', gain: 0.055, delay: 0.08 });
  }

  warn() {
    this.tone({ freq: 180, to: 150, duration: 0.25, type: 'square', gain: 0.045 });
    this.tone({ freq: 140, duration: 0.22, type: 'square', gain: 0.038, delay: 0.3 });
  }

  alarm() {
    for (let i = 0; i < 3; i += 1) {
      this.tone({ freq: 880, to: 620, duration: 0.13, type: 'square', gain: 0.05, delay: i * 0.17 });
    }
  }

  victory() {
    const melody = [
      [523.25, 0],
      [659.25, 0.14],
      [783.99, 0.28],
      [1046.5, 0.42],
      [987.77, 0.62],
      [1046.5, 0.76],
      [1318.5, 0.9],
      [1567.98, 1.12],
    ];
    for (const [freq, delay] of melody) {
      this.tone({ freq, duration: 0.5, type: 'triangle', gain: 0.085, delay });
      this.tone({ freq: freq / 2, duration: 0.6, type: 'sine', gain: 0.04, delay });
    }
    this.noise({ duration: 1.6, gain: 0.03, from: 900, to: 6200, q: 1.6 });
  }
}
