/** 轻量缓动与补间工具（不依赖任何动画库） */

export type EasingFn = (t: number) => number;

export const Easings = {
  linear: (t: number) => t,
  inQuad: (t: number) => t * t,
  outQuad: (t: number) => 1 - (1 - t) * (1 - t),
  inOutQuad: (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  inCubic: (t: number) => t * t * t,
  outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outQuint: (t: number) => 1 - Math.pow(1 - t, 5),
  inOutSine: (t: number) => -(Math.cos(Math.PI * t) - 1) / 2,
  outBack: (t: number) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  outElastic: (t: number) => {
    const c4 = (2 * Math.PI) / 3;
    return t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
  },
} satisfies Record<string, EasingFn>;

export interface TweenHandle {
  cancel(): void;
  readonly finished: boolean;
  readonly progress: number;
}

interface TweenItem {
  elapsed: number;
  duration: number;
  delay: number;
  easing: EasingFn;
  onUpdate: (t: number) => void;
  onComplete?: () => void;
  finished: boolean;
  cancelled: boolean;
}

export class TweenManager {
  private items = new Set<TweenItem>();

  /** 添加一个补间；返回可取消的句柄 */
  to(
    duration: number,
    easing: EasingFn,
    onUpdate: (t: number) => void,
    onComplete?: () => void,
    delay = 0,
  ): TweenHandle {
    const item: TweenItem = {
      elapsed: 0,
      duration: Math.max(0.0001, duration),
      delay: Math.max(0, delay),
      easing,
      onUpdate,
      onComplete,
      finished: false,
      cancelled: false,
    };
    this.items.add(item);
    onUpdate(easing(0));
    const self = this;
    return {
      cancel() {
        item.cancelled = true;
        item.finished = true;
        self.items.delete(item);
      },
      get finished() {
        return item.finished;
      },
      get progress() {
        return Math.min(1, item.elapsed / item.duration);
      },
    };
  }

  update(dt: number): void {
    if (this.items.size === 0) return;
    const done: TweenItem[] = [];
    for (const item of this.items) {
      if (item.cancelled) continue;
      if (item.delay > 0) {
        item.delay -= dt;
        continue;
      }
      item.elapsed += dt;
      const raw = Math.min(1, item.elapsed / item.duration);
      item.onUpdate(item.easing(raw));
      if (raw >= 1) {
        item.finished = true;
        done.push(item);
      }
    }
    for (const item of done) {
      this.items.delete(item);
      if (!item.cancelled) item.onComplete?.();
    }
  }

  clear(): void {
    for (const item of this.items) item.cancelled = true;
    this.items.clear();
  }
}

/** 数值插值 */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
