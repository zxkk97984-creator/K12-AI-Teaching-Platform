import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { narrationVoiceStorageKey, useNarrationVoice } from "./useNarrationVoice";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); });

it("shares a saved voice with reading while keeping other accounts separate", () => {
  const key = narrationVoiceStorageKey("student-a");
  expect(key).toBe("k12:narration:voice:student-a:v1");
  const settings = renderHook(() => useNarrationVoice(key));
  const reading = renderHook(() => useNarrationVoice(key));
  const other = renderHook(() => useNarrationVoice(narrationVoiceStorageKey("student-b")));
  act(() => settings.result.current.selectVoice("tide"));
  expect(reading.result.current.voiceId).toBe("tide");
  expect(other.result.current.voiceId).toBe("stella");
  expect(localStorage.getItem(key)).toBe("tide");
  settings.unmount();
  const reopened = renderHook(() => useNarrationVoice(key));
  expect(reopened.result.current.voiceId).toBe("tide");
  act(() => reopened.result.current.selectVoice("stella"));
  expect(reading.result.current.voiceId).toBe("stella");
  expect(localStorage.getItem(key)).toBe("stella");
});

it("updates a voice selection changed by another tab", () => {
  const key = narrationVoiceStorageKey("student-a");
  const { result } = renderHook(() => useNarrationVoice(key));
  act(() => {
    localStorage.setItem(key, "tide");
    window.dispatchEvent(new StorageEvent("storage", { key, newValue: "tide" }));
  });
  expect(result.current.voiceId).toBe("tide");
});

it("shares speed across entrances and replaces account settings immediately", () => {
  const first = renderHook(({ user }) => useNarrationVoice(narrationVoiceStorageKey(user)), { initialProps: { user: "a" } });
  const second = renderHook(() => useNarrationVoice(narrationVoiceStorageKey("a")));
  act(() => { first.result.current.selectVoice("tide"); first.result.current.setRate(1.5); });
  expect(second.result.current.rate).toBe(1.5);
  first.rerender({ user: "b" });
  expect(first.result.current.voiceId).toBe("stella");
  expect(first.result.current.rate).toBe(1);
  first.rerender({ user: "a" });
  expect(first.result.current.voiceId).toBe("tide");
  expect(first.result.current.rate).toBe(1.5);
});
