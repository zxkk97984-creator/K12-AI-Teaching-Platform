import { useCallback, useEffect, useRef, useState } from "react";
import { useNarration, type NarrationPrompt } from "../interactive/useNarration";
import { loadChapterSpeech, type ChapterSpeechSource } from "../voice/api";
import type { ReadingSegment } from "./chapterNarration";
import { narrationVoiceStorageKey } from "../interactive/useNarrationVoice";

type QueuedSegment = ReadingSegment & { prompt: NarrationPrompt };

export function useChapterNarration(chapterKey: string, userId?: string, source?: ChapterSpeechSource) {
  const narrator = useNarration((prompt, voiceId, signal) => {
    if (!source) return Promise.reject(new Error("课文还未准备好。"));
    return loadChapterSpeech(source, prompt, voiceId, signal);
  }, narrationVoiceStorageKey(userId));
  const [queue, setQueue] = useState<QueuedSegment[]>([]);
  const [position, setPosition] = useState(0);
  const [scope, setScope] = useState<"chapter" | "selection">("chapter");
  const [message, setMessage] = useState("");
  const sequence = useRef(0);
  const { play, stop: stopNarration, status, prompt_id } = narrator;

  const stop = useCallback(() => {
    stopNarration();
    setQueue([]);
    setPosition(0);
    setMessage("");
  }, [stopNarration]);

  useEffect(() => () => stop(), [chapterKey, userId, stop]);

  const start = useCallback((segments: ReadingSegment[], nextScope: "chapter" | "selection" = "chapter", questionId?: string) => {
    stop();
    const request = ++sequence.current;
    const next = segments.filter((segment) => segment.text.trim()).map((segment, index) => ({
      ...segment,
      prompt: { id: `reader-${request}-${index}`, text: segment.text, blockId: segment.blockId, questionId },
    }));
    if (!next.length) {
      setMessage("正文仍在排版或没有可朗读的文字，请稍后重试。");
      return;
    }
    setScope(nextScope);
    setQueue(next);
    void play(next[0].prompt);
  }, [play, stop]);

  useEffect(() => {
    if (status !== "ended" || prompt_id !== queue[position]?.prompt.id) return;
    const next = queue[position + 1];
    if (!next) return;
    setPosition(position + 1);
    void play(next.prompt);
  }, [status, prompt_id, queue, position, play]);

  const active = status === "speaking" || status === "paused" || status === "loading";
  return {
    ...narrator, stop, start, scope, message,
    segment: queue[position], position, total: queue.length,
    activeBlockId: active ? queue[position]?.blockId ?? null : null,
    activeRange: active ? queue[position]?.range ?? null : null,
    active,
  };
}
