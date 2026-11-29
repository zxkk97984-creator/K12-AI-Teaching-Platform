import * as THREE from 'three';
import { createCanvas } from '../world/textures';

/* ------------------------------------------------------------------ */
/* 展区通用的 DOM 控件                                                  */
/* ------------------------------------------------------------------ */

export function miniButton(
  label: string,
  onClick: () => void,
  opts: { active?: boolean; disabled?: boolean; className?: string } = {},
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.className = `mini-btn${opts.active ? ' active' : ''}${opts.className ? ` ${opts.className}` : ''}`;
  btn.textContent = label;
  btn.type = 'button';
  btn.disabled = !!opts.disabled;
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!btn.disabled) onClick();
  });
  return btn;
}

export function buttonRow(buttons: HTMLElement[]): HTMLElement {
  const row = document.createElement('div');
  row.className = 'control-btn-row';
  buttons.forEach((b) => row.appendChild(b));
  return row;
}

export function hintBox(html: string): HTMLElement {
  const el = document.createElement('div');
  el.className = 'hint-box';
  el.innerHTML = html;
  return el;
}

export function monoNote(text: string): HTMLElement {
  const el = document.createElement('div');
  el.className = 'mono-note';
  el.textContent = text;
  return el;
}

export interface SliderHandle {
  el: HTMLElement;
  get(): number;
  set(value: number): void;
}

export function slider(opts: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  format?: (v: number) => string;
  onChange: (v: number) => void;
}): SliderHandle {
  const block = document.createElement('div');
  block.className = 'control-block';
  const label = document.createElement('div');
  label.className = 'control-label';
  const name = document.createElement('span');
  name.textContent = opts.label;
  const valueEl = document.createElement('b');
  const input = document.createElement('input');
  input.type = 'range';
  input.min = String(opts.min);
  input.max = String(opts.max);
  input.step = String(opts.step);
  input.value = String(opts.value);
  const format = opts.format ?? ((v: number) => String(v));
  valueEl.textContent = format(opts.value);
  label.appendChild(name);
  label.appendChild(valueEl);
  block.appendChild(label);
  block.appendChild(input);
  input.addEventListener('input', () => {
    const v = Number(input.value);
    valueEl.textContent = format(v);
    opts.onChange(v);
  });
  return {
    el: block,
    get: () => Number(input.value),
    set: (v: number) => {
      input.value = String(v);
      valueEl.textContent = format(v);
      opts.onChange(v);
    },
  };
}

export interface ReadoutItem {
  label: string;
  value: string;
  accent?: boolean;
}

export interface ReadoutHandle {
  el: HTMLElement;
  update(items: ReadoutItem[]): void;
}

export function readoutGrid(items: ReadoutItem[]): ReadoutHandle {
  const el = document.createElement('div');
  el.className = 'readout-grid';
  const render = (list: ReadoutItem[]) => {
    el.innerHTML = list
      .map(
        (item) =>
          `<div class="readout-cell${item.accent ? ' accent' : ''}">
            <span class="rc-label">${escapeHtml(item.label)}</span>
            <span class="rc-value">${escapeHtml(item.value)}</span>
          </div>`,
      )
      .join('');
  };
  render(items);
  return {
    el,
    update: (next) => render(next),
  };
}

export function segmented(
  options: { label: string; value: string }[],
  initial: string,
  onSelect: (value: string) => void,
): { el: HTMLElement; set(value: string): void } {
  const row = document.createElement('div');
  row.className = 'control-btn-row';
  const buttons = options.map((opt) => {
    const btn = miniButton(opt.label, () => {
      set(opt.value);
      onSelect(opt.value);
    }, { active: opt.value === initial });
    row.appendChild(btn);
    return { btn, value: opt.value };
  });
  const set = (value: string) => {
    buttons.forEach((b) => b.btn.classList.toggle('active', b.value === value));
  };
  return { el: row, set };
}

export function escapeHtml(text: string): string {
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

/* ------------------------------------------------------------------ */
/* 屏幕画布                                                             */
/* ------------------------------------------------------------------ */

export interface ScreenCanvas {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  markDirty(): void;
}

export function createScreenCanvas(width = 512, height = 320): ScreenCanvas {
  const { canvas, ctx, texture } = createCanvas(width, height);
  return {
    canvas,
    ctx,
    texture,
    markDirty: () => {
      texture.needsUpdate = true;
    },
  };
}

export function fillScreen(
  screen: ScreenCanvas,
  bg = '#07120c',
  scan = true,
): CanvasRenderingContext2D {
  const { ctx, canvas } = screen;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (scan) {
    ctx.fillStyle = 'rgba(255,255,255,0.018)';
    for (let y = 0; y < canvas.height; y += 2) ctx.fillRect(0, y, canvas.width, 1);
  }
  return ctx;
}

export function drawPanelFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  accent: string,
  title?: string,
): void {
  ctx.fillStyle = 'rgba(8, 13, 17, 0.94)';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.strokeRect(8, 8, w - 16, h - 16);
  ctx.fillStyle = accent;
  ctx.fillRect(8, 8, w - 16, 4);
  if (title) {
    ctx.fillStyle = accent;
    ctx.font = `600 ${Math.round(h * 0.065)}px "Microsoft YaHei", sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(title, 22, 22);
  }
  ctx.textBaseline = 'alphabetic';
}

/* ------------------------------------------------------------------ */
/* 动画 / 数学小工具                                                     */
/* ------------------------------------------------------------------ */

export function approach(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** 简易脉冲动画进度：设定持续时间，返回 0~1 */
export class Pulse {
  private t = 0;
  private duration = 0;
  active = false;
  start(duration = 0.6): void {
    this.t = 0;
    this.duration = duration;
    this.active = true;
  }
  update(dt: number): number {
    if (!this.active) return 1;
    this.t += dt;
    const p = clamp(this.t / this.duration, 0, 1);
    if (p >= 1) this.active = false;
    return easeInOutCubic(p);
  }
}

/** 循环闪烁小灯（材料颜色/自发光强度） */
export function blink(
  mesh: THREE.Mesh,
  elapsed: number,
  phase = 0,
  speed = 1.6,
  base = 0.6,
  amp = 0.4,
): void {
  const mat = mesh.material as THREE.MeshStandardMaterial;
  if (!mat || !('emissiveIntensity' in mat)) return;
  mat.emissiveIntensity = base + amp * (0.5 + 0.5 * Math.sin(elapsed * speed + phase));
}
