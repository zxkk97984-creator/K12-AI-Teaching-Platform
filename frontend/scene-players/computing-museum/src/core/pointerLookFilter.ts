export interface LookDelta {
  dx: number;
  dy: number;
}

export interface PointerLookFilterOptions {
  /** Post-lock warm-up window (ms) where large synthetic re-centering deltas are dropped. */
  settleMs?: number;
  /** Number of initial events after lock subject to the settle threshold. */
  settleEvents?: number;
  /** Maximum accepted delta during the post-lock settle window. */
  settleMaxDelta?: number;
  /** Hard per-event horizontal delta cap (px) to drop Chromium/Windows cursor-warp spikes. */
  maxEventDx?: number;
  /** Hard per-event vertical delta cap (px) to drop Chromium/Windows cursor-warp spikes. */
  maxEventDy?: number;
}

/**
 * Filters abnormal Chromium/Edge Pointer Lock `movementX`/`movementY` spikes
 * caused by OS cursor re-centering or iframe coordinate desync on Windows.
 */
export class PointerLookFilter {
  private readonly settleMs: number;
  private readonly settleEvents: number;
  private readonly settleMaxDelta: number;
  private readonly maxEventDx: number;
  private readonly maxEventDy: number;

  private lockedAt = 0;
  private postLockEvents = 0;
  private lastAcceptedTime = 0;
  private lastDx = 0;
  private lastDy = 0;
  private recentMag = 0;
  private consecutiveSoftDrops = 0;

  constructor(options: PointerLookFilterOptions = {}) {
    this.settleMs = options.settleMs ?? 100;
    this.settleEvents = options.settleEvents ?? 2;
    this.settleMaxDelta = options.settleMaxDelta ?? 40;
    this.maxEventDx = options.maxEventDx ?? 160;
    this.maxEventDy = options.maxEventDy ?? 120;
  }

  reset(now = 0): void {
    this.lockedAt = now;
    this.postLockEvents = 0;
    this.lastAcceptedTime = 0;
    this.lastDx = 0;
    this.lastDy = 0;
    this.recentMag = 0;
    this.consecutiveSoftDrops = 0;
  }

  filter(rawDx: number, rawDy: number, now: number): LookDelta | null {
    if (!Number.isFinite(rawDx) || !Number.isFinite(rawDy)) return null;
    if (rawDx === 0 && rawDy === 0) return null;

    this.postLockEvents += 1;
    const sinceLock = now - this.lockedAt;
    const inSettleWindow = this.postLockEvents === 1 || (sinceLock < this.settleMs && this.postLockEvents <= this.settleEvents);
    if (inSettleWindow && (Math.abs(rawDx) > this.settleMaxDelta || Math.abs(rawDy) > this.settleMaxDelta)) {
      return null;
    }

    if (Math.abs(rawDx) > this.maxEventDx || Math.abs(rawDy) > this.maxEventDy) {
      return null;
    }

    const dt = this.lastAcceptedTime > 0 ? now - this.lastAcceptedTime : Infinity;
    const mag = Math.hypot(rawDx, rawDy);
    if (dt < 120 && this.consecutiveSoftDrops === 0) {
      const reverseY =
        this.lastDy !== 0 &&
        this.lastDy * rawDy < 0 &&
        Math.abs(rawDy) > 50 &&
        Math.abs(rawDy) > Math.max(Math.abs(this.lastDy), this.recentMag) * 3.5;
      const reverseX =
        this.lastDx !== 0 &&
        this.lastDx * rawDx < 0 &&
        Math.abs(rawDx) > 65 &&
        Math.abs(rawDx) > Math.max(Math.abs(this.lastDx), this.recentMag) * 3.5;
      const suddenSpike =
        dt < 50 &&
        this.recentMag > 0 &&
        this.recentMag < 14 &&
        mag > 90;

      if (reverseY || reverseX || suddenSpike) {
        this.consecutiveSoftDrops += 1;
        return null;
      }
    }

    this.consecutiveSoftDrops = 0;
    this.lastAcceptedTime = now;
    this.lastDx = rawDx;
    this.lastDy = rawDy;
    this.recentMag = this.recentMag === 0 || dt > 150 ? mag : this.recentMag * 0.65 + mag * 0.35;
    return { dx: rawDx, dy: rawDy };
  }
}
