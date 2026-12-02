import { describe, expect, it } from "vitest";
import { PointerLookFilter } from "./pointerLookFilter";

describe("PointerLookFilter", () => {
  it("passes normal smooth upward, downward, and horizontal mouse movement", () => {
    const filter = new PointerLookFilter();
    filter.reset(0);

    expect(filter.filter(4, -6, 120)).toEqual({ dx: 4, dy: -6 });
    expect(filter.filter(5, -8, 136)).toEqual({ dx: 5, dy: -8 });
    expect(filter.filter(3, -7, 152)).toEqual({ dx: 3, dy: -7 });
    expect(filter.filter(-4, 6, 168)).toEqual({ dx: -4, dy: 6 });
    expect(filter.filter(-6, 9, 184)).toEqual({ dx: -6, dy: 9 });
  });

  it("drops large initial cursor-centering jump immediately after pointer lock", () => {
    const filter = new PointerLookFilter();
    filter.reset(1000);

    expect(filter.filter(-260, 140, 1016)).toBeNull();
    expect(filter.filter(0, 65, 1032)).toBeNull();
    // Normal small move after settle is accepted.
    expect(filter.filter(6, -5, 1120)).toEqual({ dx: 6, dy: -5 });
  });

  it("drops huge Chromium/Edge vertical and horizontal cursor-warp spikes", () => {
    const filter = new PointerLookFilter();
    filter.reset(0);

    expect(filter.filter(2, -9, 200)).toEqual({ dx: 2, dy: -9 });
    expect(filter.filter(1, -10, 216)).toEqual({ dx: 1, dy: -10 });
    // Simulated cursor warp spike when looking up or down.
    expect(filter.filter(0, 380, 232)).toBeNull();
    expect(filter.filter(-420, -240, 248)).toBeNull();
    // Subsequent smooth movement resumes cleanly.
    expect(filter.filter(2, -8, 264)).toEqual({ dx: 2, dy: -8 });
  });

  it("drops single-frame opposite-direction vertical snap during continuous pitch movement", () => {
    const filter = new PointerLookFilter();
    filter.reset(0);

    expect(filter.filter(0, -7, 200)).toEqual({ dx: 0, dy: -7 });
    expect(filter.filter(0, -8, 216)).toEqual({ dx: 0, dy: -8 });
    expect(filter.filter(0, -9, 232)).toEqual({ dx: 0, dy: -9 });
    // Synthetic mid-size opposite snap-back from cursor recentering.
    expect(filter.filter(0, 82, 248)).toBeNull();
    // Next real upward movement passes without jump.
    expect(filter.filter(0, -8, 264)).toEqual({ dx: 0, dy: -8 });
  });

  it("allows intentional rapid sweeps and recovers if a sharp reversal is sustained", () => {
    const filter = new PointerLookFilter();
    filter.reset(0);

    expect(filter.filter(0, -12, 200)).toEqual({ dx: 0, dy: -12 });
    expect(filter.filter(0, -32, 216)).toEqual({ dx: 0, dy: -32 });
    expect(filter.filter(0, -68, 232)).toEqual({ dx: 0, dy: -68 });
    expect(filter.filter(0, -95, 248)).toEqual({ dx: 0, dy: -95 });

    // Even if a user somehow snaps immediately in reverse across two consecutive frames,
    // the second frame is accepted so controls never lock up.
    filter.reset(500);
    expect(filter.filter(0, -6, 700)).toEqual({ dx: 0, dy: -6 });
    expect(filter.filter(0, 70, 716)).toBeNull();
    expect(filter.filter(0, 70, 732)).toEqual({ dx: 0, dy: 70 });
  });

  it("ignores NaN, Infinity, and zero deltas", () => {
    const filter = new PointerLookFilter();
    filter.reset(0);

    expect(filter.filter(0, 0, 200)).toBeNull();
    expect(filter.filter(Number.NaN, 5, 216)).toBeNull();
    expect(filter.filter(5, Number.POSITIVE_INFINITY, 232)).toBeNull();
  });
});
