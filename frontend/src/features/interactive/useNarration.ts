import { useCallback, useEffect, useRef, useState } from "react";
import { acquireAudio, ownsAudio, releaseAudio } from "../voice/audioOwnership";
import { useAccount } from "../identity/AccountContext";
import { ApiError } from "../identity/api";
import { NARRATION_VOICES, type NarrationVoice } from "./narrationVoices";
import { narrationVoiceStorageKey, useNarrationVoice } from "./useNarrationVoice";

export type NarrationStatus = "idle" | "loading" | "speaking" | "paused" | "ended" | "unavailable" | "error";
export type NarrationSnapshot = { status: NarrationStatus; prompt_id: string | null; subtitle: string };
export type NarrationPrompt = { id: string; text: string; blockId?: string | null; questionId?: string };
type LoadAudio = (prompt: NarrationPrompt, voice: NarrationVoice, signal: AbortSignal) => Promise<Blob>;

/** Keep the animation and lesson timeline synchronized with actual audio playback. */
export function useNarration(loadAudio: LoadAudio, voiceStorageKey?: string) {
  const [snapshot, setSnapshot] = useState<NarrationSnapshot>({ status: "idle", prompt_id: null, subtitle: "" });
  const account = useAccount();
  const storageKey = voiceStorageKey ?? narrationVoiceStorageKey(account?.user.id);
  const outputEnabled = !account || account.user.role === "admin"
    || ["OUTPUT_ONLY", "INPUT_AND_OUTPUT"].includes(account.preferences?.voice_preference ?? "DISABLED");
  const owner = useRef(Symbol("narration"));
  const [notice, setNotice] = useState("");
  const [muted, setMuted] = useState(false);
  const { voiceId, selectVoice, rate, setRate } = useNarrationVoice(storageKey);
  const audio = useRef<HTMLAudioElement | null>(null);
  const audioRequest = useRef<AbortController | null>(null);
  const objectUrl = useRef<string | null>(null);
  const current = useRef<NarrationPrompt | null>(null);
  const generation = useRef(0);
  const loadAudioRef = useRef(loadAudio);
  loadAudioRef.current = loadAudio;

  const change = useCallback((status: NarrationStatus, prompt: NarrationPrompt | null = null) => {
    const next = { status, prompt_id: prompt?.id ?? null, subtitle: prompt?.text ?? "" };
    setSnapshot(next);
    if (ownsAudio(owner.current)) window.dispatchEvent(new CustomEvent("companion:narration", {
      detail: { ...next, speaking: status === "speaking" },
    }));
  }, []);

  const clearMedia = useCallback(() => {
    audioRequest.current?.abort();
    audioRequest.current = null;
    const element = audio.current;
    if (element) {
      audio.current = null;
      element.onplaying = null;
      element.onpause = null;
      element.onended = null;
      element.onerror = null;
      element.pause();
      element.src = "";
    }
    if (objectUrl.current) {
      URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    generation.current += 1;
    clearMedia();
    change("idle");
    releaseAudio(owner.current);
  }, [change, clearMedia]);

  useEffect(() => { stop(); current.current = null; setNotice(""); return stop; }, [storageKey, account?.user.id, outputEnabled, stop]);
  useEffect(() => {
    const onHidden = () => { if (document.hidden) stop(); };
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("pagehide", stop);
    window.addEventListener("identity:signed-out", stop);
    return () => {
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("identity:signed-out", stop);
    };
  }, [stop]);

  const settle = useCallback((status: NarrationStatus, prompt: NarrationPrompt | null) => {
    change(status, prompt);
    generation.current += 1;
    clearMedia();
    releaseAudio(owner.current);
  }, [change, clearMedia]);

  const play = useCallback(async (prompt: NarrationPrompt, options?: { automatic?: boolean }): Promise<boolean> => {
    if (options?.automatic && !acquireAudio(owner.current, stop, true)) {
      setNotice("当前正在播放或录音，未自动朗读。");
      return false;
    }
    stop();
    setNotice("");
    if (!outputEnabled) {
      setNotice("语音输出已关闭，可在学习设置中开启。");
      change("unavailable", prompt);
      return false;
    }
    if (muted) return false;

    acquireAudio(owner.current, stop);
    current.current = prompt;
    const token = generation.current;
    const valid = () => token === generation.current && ownsAudio(owner.current);
    change("loading", prompt);
    const request = new AbortController();
    audioRequest.current = request;
    try {
      const blob = await loadAudioRef.current(prompt, voiceId, request.signal);
      if (!valid()) return false;
      audioRequest.current = null;
      const source = URL.createObjectURL(blob);
      objectUrl.current = source;
      const element = new Audio(source);
      audio.current = element;
      element.playbackRate = rate;
      element.onplaying = () => { if (valid()) change("speaking", prompt); };
      element.onpause = () => { if (valid() && !element.ended) change("paused", prompt); };
      element.onended = () => { if (valid()) settle("ended", prompt); };
      element.onerror = () => { if (valid()) settle("error", prompt); };
      await element.play();
      return valid();
    } catch (error) {
      if (valid()) {
        setNotice(error instanceof ApiError ? error.message : "语音准备或播放失败，请重试。");
        settle(error instanceof ApiError && error.status === 503 ? "unavailable" : "error", prompt);
      }
      return false;
    }
  }, [change, muted, outputEnabled, rate, settle, stop, voiceId]);

  const pause = useCallback(() => {
    if (!ownsAudio(owner.current)) return;
    if (snapshot.status === "loading") {
      generation.current += 1;
      clearMedia();
      change("paused", current.current);
    } else {
      audio.current?.pause();
    }
  }, [change, clearMedia, snapshot.status]);

  const resume = useCallback(() => {
    if (!ownsAudio(owner.current) || snapshot.status !== "paused") return;
    const element = audio.current;
    const token = generation.current;
    if (element) {
      void element.play().catch(() => {
        if (token === generation.current && audio.current === element) settle("error", current.current);
      });
    } else if (current.current) {
      void play(current.current);
    }
  }, [play, settle, snapshot.status]);

  return {
    ...snapshot, notice, outputEnabled, rate, setRate, muted, setMuted, voiceId, selectVoice,
    voiceNotice: `当前音色：${NARRATION_VOICES[voiceId]}`, play, pause, resume, stop,
  };
}
