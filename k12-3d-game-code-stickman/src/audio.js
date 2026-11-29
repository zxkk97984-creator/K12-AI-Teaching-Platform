// WebAudio 实时合成音效：不依赖任何外部音频文件
export class GameAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.noiseBuffer = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.32;
    this.master.connect(this.ctx.destination);
    this.noiseBuffer = this._makeNoise();
    return this.ctx;
  }

  _makeNoise() {
    const ctx = this.ctx;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 1.2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) {
      this.master.gain.value = muted ? 0 : 0.32;
    }
  }

  _tone({ freq = 440, type = 'sine', duration = 0.12, gain = 0.25, slide = 0, delay = 0 }) {
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slide !== 0) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), start + duration);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(gain, start + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(env);
    env.connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  _noise({ duration = 0.22, gain = 0.16, filter = 1200, delay = 0, sweep = 0 }) {
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx || !this.noiseBuffer) return;
    const start = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filterNode = ctx.createBiquadFilter();
    filterNode.type = 'bandpass';
    filterNode.frequency.setValueAtTime(filter, start);
    if (sweep !== 0) filterNode.frequency.exponentialRampToValueAtTime(Math.max(80, filter + sweep), start + duration);
    filterNode.Q.value = 0.9;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(gain, start + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filterNode);
    filterNode.connect(env);
    env.connect(this.master);
    source.start(start);
    source.stop(start + duration + 0.02);
  }

  key() {
    this._tone({ freq: 1500 + Math.random() * 600, type: 'square', duration: 0.035, gain: 0.07 });
  }

  run() {
    this._noise({ duration: 0.22, gain: 0.1, filter: 500, sweep: 2400 });
    this._tone({ freq: 220, type: 'triangle', duration: 0.18, gain: 0.1, slide: 320 });
  }

  output(index = 0) {
    const scale = [523.25, 587.33, 659.25, 783.99, 880];
    this._tone({ freq: scale[index % scale.length], type: 'sine', duration: 0.14, gain: 0.15 });
  }

  error() {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    this._tone({ freq: 190, type: 'sawtooth', duration: 0.38, gain: 0.2, slide: -110 });
    this._tone({ freq: 160, type: 'square', duration: 0.3, gain: 0.1, slide: -70, delay: 0.05 });
    this._noise({ duration: 0.25, gain: 0.1, filter: 420, sweep: -200, delay: 0.02 });
  }

  tick() {
    this._tone({ freq: 900, type: 'sine', duration: 0.05, gain: 0.05 });
  }

  success() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, index) => {
      this._tone({ freq, type: 'triangle', duration: 0.34, gain: 0.16, delay: index * 0.09 });
    });
    this._noise({ duration: 0.5, gain: 0.06, filter: 2000, sweep: 1600, delay: 0.1 });
  }

  levelUp() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((freq, index) => {
      this._tone({ freq, type: 'sine', duration: 0.5, gain: 0.15, delay: index * 0.08 });
    });
  }

  start() {
    this._noise({ duration: 0.6, gain: 0.08, filter: 300, sweep: 2600 });
    [392, 523.25, 659.25].forEach((freq, index) => {
      this._tone({ freq, type: 'triangle', duration: 0.4, gain: 0.12, delay: 0.1 + index * 0.11 });
    });
  }

  turtle(index = 0) {
    this._tone({ freq: 660 + (index % 6) * 45, type: 'sine', duration: 0.08, gain: 0.08 });
  }
}
