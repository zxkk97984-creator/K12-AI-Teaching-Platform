import { ApiError, ensureCsrfToken } from "../identity/api";
import type { NarrationVoice } from "../interactive/narrationVoices";
import type { AccessScope } from "../study/libraryNavigation";

type SpeechError = { error?: { code?: string; message?: string; request_id?: string } };

async function requestSpeech(
  path: string,
  voiceId: NarrationVoice,
  signal: AbortSignal,
  options: { scope?: AccessScope; stage?: string; body?: object } = {},
): Promise<Blob> {
  const query = new URLSearchParams({ voice_id: voiceId });
  if (options.scope) query.set("scope", options.scope);
  if (options.stage) query.set("stage", options.stage);
  const csrf = await ensureCsrfToken();
  const headers = new Headers({ Accept: "audio/wav", "X-CSRF-Token": csrf });
  if (options.body) headers.set("Content-Type", "application/json");
  const response = await fetch(`/api/v1${path}?${query}`, {
    method: "POST",
    credentials: "same-origin",
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
    signal,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as SpeechError | null;
    const error = new ApiError(
      response.status,
      body?.error?.code ?? `HTTP_${response.status}`,
      body?.error?.message ?? "暂时无法准备语音，请重试。",
      body?.error?.request_id ?? null,
    );
    if (response.status === 401) {
      window.dispatchEvent(new CustomEvent("identity:unauthorized", { detail: error }));
    }
    throw error;
  }
  if (!response.headers.get("Content-Type")?.startsWith("audio/wav")) {
    throw new Error("语音服务暂未返回可播放的音频。");
  }
  return response.blob();
}

export function loadReplySpeech(messageId: string, voiceId: NarrationVoice, signal: AbortSignal) {
  return requestSpeech(`/voice/replies/${encodeURIComponent(messageId)}/speech`, voiceId, signal);
}

export type ChapterSpeechSource = {
  chapterId: string;
  revision: number;
  scope?: AccessScope;
  stage?: string;
};

export function loadChapterSpeech(
  source: ChapterSpeechSource,
  passage: { text: string; blockId?: string | null; questionId?: string },
  voiceId: NarrationVoice,
  signal: AbortSignal,
) {
  return requestSpeech(`/chapters/${encodeURIComponent(source.chapterId)}/speech`, voiceId, signal, {
    scope: source.scope,
    stage: source.stage,
    body: {
      revision: source.revision,
      block_id: passage.blockId,
      question_id: passage.questionId,
      text: passage.text,
    },
  });
}

export function loadActivitySpeech(
  sessionId: string, promptId: string, voiceId: NarrationVoice, signal: AbortSignal,
  scope?: AccessScope, stage?: string,
) {
  return requestSpeech(
    `/interactive/sessions/${encodeURIComponent(sessionId)}/speech/${encodeURIComponent(promptId)}`,
    voiceId, signal, { scope, stage },
  );
}

export function loadPreviewSpeech(
  resourceId: string, revisionId: string, promptId: string, voiceId: NarrationVoice, signal: AbortSignal,
) {
  const path = `/admin/resources/${encodeURIComponent(resourceId)}/interactive-revisions/${encodeURIComponent(revisionId)}/speech/${encodeURIComponent(promptId)}`;
  return requestSpeech(path, voiceId, signal);
}
