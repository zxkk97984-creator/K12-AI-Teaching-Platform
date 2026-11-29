import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ApiError } from "../identity/api";
import { audioBlob, installAudioFixture } from "../voice/audioTestFixture";
import { useNarration } from "./useNarration";

const prompt = { id: "explanation", text: "先观察图卡。" };
afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); });

it("loads the chosen DeepSeek voice and follows real playback events", async () => {
  const fixture = installAudioFixture(false);
  const loadAudio = vi.fn(async () => audioBlob());
  const { result } = renderHook(() => useNarration(loadAudio));
  act(() => { result.current.selectVoice("tide"); result.current.setRate(1.2); });
  await act(async () => result.current.play(prompt));
  expect(loadAudio).toHaveBeenCalledExactlyOnceWith(prompt, "tide", expect.any(AbortSignal));
  const player = fixture.players[0];
  expect(player.playbackRate).toBe(1.2);
  expect(result.current.status).toBe("loading");
  act(() => player.onplaying?.());
  expect(result.current.status).toBe("speaking");
  act(() => result.current.pause());
  expect(result.current.status).toBe("paused");
  act(() => result.current.resume());
  act(() => player.onplaying?.());
  expect(result.current.status).toBe("speaking");
  act(() => player.finish());
  expect(result.current.status).toBe("ended");
  expect(fixture.revokeUrl).toHaveBeenCalledOnce();
  expect(loadAudio).toHaveBeenCalledOnce();
});

it("aborts pending synthesis when paused and requests the same segment on resume", async () => {
  const fixture = installAudioFixture();
  let complete!: (blob: Blob) => void;
  const loadAudio = vi.fn((_prompt, _voice, _signal: AbortSignal) => new Promise<Blob>((resolve) => {
    complete = resolve;
  }));
  const { result } = renderHook(() => useNarration(loadAudio));
  act(() => { void result.current.play(prompt); });
  const firstSignal = loadAudio.mock.calls[0][2];
  act(() => result.current.pause());
  expect(firstSignal.aborted).toBe(true);
  expect(result.current.status).toBe("paused");
  await act(async () => complete(audioBlob()));
  expect(fixture.players).toHaveLength(0);
  act(() => result.current.resume());
  await act(async () => complete(audioBlob()));
  expect(loadAudio).toHaveBeenCalledTimes(2);
  expect(fixture.players).toHaveLength(1);
  expect(result.current.status).toBe("speaking");
});

it("keeps late events from a previous audio owner from changing the new owner", async () => {
  const { players } = installAudioFixture();
  const first = renderHook(() => useNarration(async () => audioBlob()));
  const second = renderHook(() => useNarration(async () => audioBlob()));
  await act(async () => first.result.current.play(prompt));
  const late = players[0].onended;
  await act(async () => second.result.current.play({ ...prompt, id: "second" }));
  expect(first.result.current.status).toBe("idle");
  expect(players[0].paused).toBe(true);
  first.unmount();
  act(() => late?.());
  expect(second.result.current.status).toBe("speaking");
  expect(players[1].paused).toBe(false);
});

it("automatic speech yields to paused or playing audio", async () => {
  installAudioFixture();
  const reader = renderHook(() => useNarration(async () => audioBlob()));
  const reply = renderHook(() => useNarration(async () => audioBlob()));
  await act(async () => reader.result.current.play(prompt));
  await act(async () => expect(await reply.result.current.play(prompt, { automatic: true })).toBe(false));
  act(() => reader.result.current.pause());
  await act(async () => expect(await reply.result.current.play(prompt, { automatic: true })).toBe(false));
  expect(reply.result.current.notice).toContain("未自动朗读");
  act(() => reader.result.current.stop());
  await act(async () => expect(await reply.result.current.play(prompt, { automatic: true })).toBe(true));
});

it("stops playback on sign-out or account changes", async () => {
  const { players } = installAudioFixture();
  const { result, rerender } = renderHook(({ key }) => useNarration(async () => audioBlob(), key), { initialProps: { key: "account-a" } });
  await act(async () => result.current.play(prompt));
  rerender({ key: "account-b" });
  expect(players[0].paused).toBe(true);
  expect(result.current.status).toBe("idle");
  await act(async () => result.current.play(prompt));
  act(() => window.dispatchEvent(new Event("identity:signed-out")));
  expect(players[1].paused).toBe(true);
  expect(result.current.prompt_id).toBeNull();
});

it("exposes unavailable synthesis and releases audio ownership for retry", async () => {
  const { players } = installAudioFixture();
  const load = vi.fn(async () => audioBlob()).mockRejectedValueOnce(new ApiError(503, "UNAVAILABLE", "语音服务尚未配置。", null));
  const { result } = renderHook(() => useNarration(load));
  await act(async () => expect(await result.current.play(prompt)).toBe(false));
  expect(result.current.status).toBe("unavailable");
  expect(result.current.notice).toContain("尚未配置");
  await act(async () => expect(await result.current.play(prompt)).toBe(true));
  expect(players).toHaveLength(1);
});
