import { afterEach, describe, expect, it, vi } from "vitest";
import type { MeResponse } from "../../features/identity/types";
import {
  clearReadCache,
  invalidateCache,
  peekCached,
  readCached,
  setCached,
} from "./readCache";

const makeMe = (stage: "JUNIOR" | "SENIOR", id = "u-1"): MeResponse => ({
  user: { id, username: "student", role: "student", is_active: true },
  profile: { stage, grade: stage === "JUNIOR" ? 7 : 10, revision: 1, onboarding_completed: true },
  preferences: null,
});

afterEach(() => {
  clearReadCache();
  vi.useRealTimers();
});

describe("readCache", () => {
  it("deduplicates concurrent in-flight fetches and serves fresh cache hits", async () => {
    let resolve!: (value: string) => void;
    const fetcher = vi.fn(() => new Promise<string>((r) => { resolve = r; }));

    const p1 = readCached("library:all", fetcher, { staleTimeMs: 10_000 });
    const p2 = readCached("library:all", fetcher, { staleTimeMs: 10_000 });
    expect(fetcher).toHaveBeenCalledTimes(1);
    resolve("catalog-v1");
    expect(await Promise.all([p1, p2])).toEqual(["catalog-v1", "catalog-v1"]);

    const cached = await readCached("library:all", fetcher, { staleTimeMs: 10_000 });
    expect(cached).toBe("catalog-v1");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("does not cache rejected fetches", async () => {
    const fetcher = vi.fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce("recovered");

    await expect(readCached("workbench:1", fetcher)).rejects.toThrow("offline");
    expect(peekCached("workbench:1")).toBeNull();
    expect(await readCached("workbench:1", fetcher)).toBe("recovered");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("distinguishes fresh vs stale entries and clears all data on sign-out or stage change", () => {
    vi.useFakeTimers();
    setCached("workbench:u-1", { ok: true }, { staleTimeMs: 1_000, maxAgeMs: 10_000 });
    expect(peekCached("workbench:u-1")).toEqual({ data: { ok: true }, fresh: true });

    vi.advanceTimersByTime(1_500);
    expect(peekCached("workbench:u-1")).toEqual({ data: { ok: true }, fresh: false });

    window.dispatchEvent(new CustomEvent("identity:updated", { detail: makeMe("JUNIOR") }));
    setCached("library:u-1", [1, 2, 3]);
    window.dispatchEvent(new CustomEvent("identity:updated", { detail: makeMe("SENIOR") }));
    expect(peekCached("library:u-1")).toBeNull();
    expect(peekCached<MeResponse>("identity:me")?.data.profile?.stage).toBe("SENIOR");

    window.dispatchEvent(new Event("identity:signed-out"));
    expect(peekCached("identity:me")).toBeNull();
  });

  it("invalidates by prefix without affecting unrelated entries", () => {
    setCached("library:a", 1);
    setCached("practice:a", 2);
    invalidateCache("library:");
    expect(peekCached("library:a")).toBeNull();
    expect(peekCached("practice:a")?.data).toBe(2);
  });
});
