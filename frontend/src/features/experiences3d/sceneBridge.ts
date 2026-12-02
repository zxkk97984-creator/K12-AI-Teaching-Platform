import { useEffect, useRef, type RefObject } from "react";
import { useNavigate } from "react-router-dom";
import {
  cancelRun,
  createSession,
  createTurn,
  subscribeRun,
  updateSession,
  type RunSubscription,
} from "../conversation/api";
import type { RunDTO } from "../conversation/types";
import { ApiError } from "../identity/api";
import { getNextStep, refreshNextStep } from "../learning-next/api";
import type { NextStepDTO, NextStepItem } from "../learning-next/types";
import {
  generateQuiz,
  getQuizGenerationJob,
  listStudentQuizJobs,
  retryQuizGeneration,
  type StudentGenerationJob,
} from "../quiz/api";
import { loadReplySpeech } from "../voice/api";
import { SCENE_CATALOG_PATH, type Scene } from "./catalog";
import {
  isSceneRequest,
  SCENE_CHANNEL,
  type GalaxyData,
  type GalaxyNextStep,
  type GalaxyNextStepItem,
  type QuizJobUpdate,
  type ScenePush,
  type SceneRequest,
  type TutorRunUpdate,
} from "./protocol";

const POLL_INTERVAL_MS = 1_500;
const POLL_TIMEOUT_MS = 180_000;
const TERMINAL_JOB_STATUSES = new Set(["SUCCEEDED", "FAILED", "REJECTED"]);
const TERMINAL_RUN_STATUSES = new Set(["SUCCEEDED", "FAILED", "CANCELLED", "STALE"]);
/** Shuangling always uses DeepSeek official female voice (`stella` · 海星女声). */
const SHUANGLING_VOICE = "stella" as const;

function trimNextStepItem(item: NextStepItem): GalaxyNextStepItem {
  return {
    kind: item.kind,
    subject_key: item.subject_key,
    title: item.title,
    reason: item.reason,
    source: item.source ?? {},
    evidence_ids: Array.isArray(item.evidence_ids) ? item.evidence_ids.slice(0, 10) : [],
    action: item.action ?? {},
  };
}

export function trimNextStep(dto: NextStepDTO): GalaxyNextStep {
  return {
    primary: trimNextStepItem(dto.primary),
    alternatives: Array.isArray(dto.alternatives)
      ? dto.alternatives.slice(0, 6).map(trimNextStepItem)
      : [],
    cold_start: Boolean(dto.cold_start),
    needs_refresh: Boolean(dto.needs_refresh),
    rule_version: dto.rule_version,
    honest_notes: Array.isArray(dto.honest_notes) ? dto.honest_notes.slice(0, 4) : [],
  };
}

function toQuizJobUpdate(
  job: Partial<StudentGenerationJob> & { id: string; status: string },
  fallbackChapterId: string | null = null,
  overrideQuizSessionId: string | null = null,
): QuizJobUpdate {
  const summary = job.request_summary;
  const count = typeof summary?.count === "number" ? summary.count : null;
  const generatedCount = typeof summary?.generated_count === "number" ? summary.generated_count : 0;
  return {
    id: job.id,
    status: job.status,
    chapterId: job.chapter_id ?? summary?.chapter_id ?? fallbackChapterId,
    topic: summary?.topic ?? null,
    count,
    generatedCount: job.status === "SUCCEEDED" && count !== null ? Math.max(generatedCount, count) : generatedCount,
    progressPhase: summary?.progress_phase ?? null,
    quizSessionId: overrideQuizSessionId ?? job.quiz_session_id ?? null,
    errorCode: job.error_code ?? null,
    errorMessage: job.error_detail ?? null,
    fixture: Boolean(job.fixture),
    createdAt: job.created_at ?? null,
  };
}

function toTutorRunUpdate(run: RunDTO): TutorRunUpdate {
  const replyText = run.card?.message_markdown ?? null;
  return {
    runId: run.id,
    status: run.status,
    draft: run.draft_markdown ?? null,
    replyText,
    followupQuestion: run.card?.followup_question ?? null,
    messageId: run.result_message_id ?? null,
    fixture: Boolean(run.fixture),
    errorMessage:
      run.status === "FAILED"
        ? run.error_category || "霜铃暂时无法回复，请稍后再试。"
        : run.status === "STALE"
          ? run.stale_reason || "本次回复已过期，请重新提问。"
          : null,
  };
}

async function fetchGalaxy(): Promise<GalaxyData> {
  const response = await fetch("/api/v1/learning/galaxy", {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const detail =
      typeof body?.error?.message === "string"
        ? body.error.message
        : typeof body?.detail === "string"
          ? body.detail
          : "暂时无法读取学习星系数据";
    throw new ApiError(
      response.status,
      body?.error?.code ?? `HTTP_${response.status}`,
      detail,
      body?.error?.request_id ?? null,
    );
  }
  return body as GalaxyData;
}

function errorOf(caught: unknown, fallback: string): { code: string; message: string } {
  if (caught instanceof ApiError) {
    return { code: caught.code || `HTTP_${caught.status}`, message: caught.message || fallback };
  }
  if (caught instanceof Error && caught.message) {
    return { code: "BRIDGE_ERROR", message: caught.message };
  }
  return { code: "BRIDGE_ERROR", message: fallback };
}

function makeIdempotencyKey(prefix: string): string {
  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 16)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}-${Date.now().toString(36)}-${random}`;
}

type JobPoller = {
  jobId: string;
  requestId: string;
  chapterId: string | null;
  cancelled: boolean;
  timer: number | null;
};

/**
 * Parent-side HTTP, SSE, TTS & navigation bridge for 3D scenes declaring
 * `learning-bridge`. Reuses cookie auth, CSRF, owner scoping, local DSH Tutor,
 * Designer batch job persistence, and DeepSeek official female TTS (`stella`).
 */
export function useSceneBridge(frame: RefObject<HTMLIFrameElement | null>, scene: Scene): void {
  const navigate = useNavigate();
  const pollersRef = useRef<Map<string, JobPoller>>(new Map());
  const tutorSessionRef = useRef<string | null>(null);
  const activeRunRef = useRef<{ runId: string; sub: RunSubscription } | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const ttsAudioRef = useRef<{ audio: HTMLAudioElement; url: string } | null>(null);
  const ttsCacheRef = useRef<Map<string, Blob>>(new Map());
  const enabled = Boolean(scene.capabilities?.includes("learning-bridge"));

  useEffect(() => {
    if (!enabled) return;
    let unmounted = false;

    const push = (message: ScenePush) => {
      if (unmounted) return;
      frame.current?.contentWindow?.postMessage(message, window.location.origin);
    };

    const stopAllPollers = () => {
      for (const poller of pollersRef.current.values()) {
        poller.cancelled = true;
        if (poller.timer !== null) window.clearTimeout(poller.timer);
      }
      pollersRef.current.clear();
    };

    const stopTutorRun = (sendCancel: boolean) => {
      const active = activeRunRef.current;
      if (!active) return;
      active.sub.close();
      activeRunRef.current = null;
      if (sendCancel) {
        void cancelRun(active.runId).catch(() => {});
      }
    };

    const stopTts = (notify?: { requestId: string; messageId: string }) => {
      if (ttsAbortRef.current) {
        ttsAbortRef.current.abort();
        ttsAbortRef.current = null;
      }
      if (ttsAudioRef.current) {
        ttsAudioRef.current.audio.pause();
        ttsAudioRef.current.audio.src = "";
        URL.revokeObjectURL(ttsAudioRef.current.url);
        ttsAudioRef.current = null;
      }
      if (notify) {
        push({
          channel: SCENE_CHANNEL,
          type: "tts.state",
          requestId: notify.requestId,
          tts: { messageId: notify.messageId, status: "stopped" },
        });
      }
    };

    const startPollingJob = (jobId: string, requestId: string, chapterId: string | null) => {
      if (pollersRef.current.has(jobId)) {
        // Keep single poller per jobId; update requestId for UI routing.
        pollersRef.current.get(jobId)!.requestId = requestId;
        return;
      }
      const poller: JobPoller = { jobId, requestId, chapterId, cancelled: false, timer: null };
      pollersRef.current.set(jobId, poller);
      const deadline = Date.now() + POLL_TIMEOUT_MS;

      const poll = async () => {
        if (poller.cancelled || unmounted) return;
        if (Date.now() > deadline) {
          pollersRef.current.delete(jobId);
          push({
            channel: SCENE_CHANNEL,
            type: "bridge.error",
            requestId: poller.requestId,
            code: "QUIZ_TIMEOUT",
            message: "后台仍在继续出题，已为你保留当前进度，可稍后在「历史记录」或星卡中继续查看。",
          });
          return;
        }
        try {
          const { job } = await getQuizGenerationJob(jobId);
          if (poller.cancelled || unmounted) return;
          const update = toQuizJobUpdate(job, poller.chapterId);
          push({ channel: SCENE_CHANNEL, type: "quiz.job", requestId: poller.requestId, job: update });
          if (TERMINAL_JOB_STATUSES.has(job.status)) {
            pollersRef.current.delete(jobId);
            return;
          }
        } catch (caught) {
          if (poller.cancelled || unmounted) return;
          pollersRef.current.delete(jobId);
          const err = errorOf(caught, "查询出题进度失败");
          push({
            channel: SCENE_CHANNEL,
            type: "bridge.error",
            requestId: poller.requestId,
            code: err.code,
            message: err.message,
          });
          return;
        }
        poller.timer = window.setTimeout(() => void poll(), POLL_INTERVAL_MS);
      };

      poller.timer = window.setTimeout(() => void poll(), POLL_INTERVAL_MS);
    };

    const handleLoadJobs = async (requestId: string) => {
      try {
        const res = await listStudentQuizJobs();
        if (unmounted) return;
        const updates = res.items.map((item) => toQuizJobUpdate(item));
        push({ channel: SCENE_CHANNEL, type: "quiz.jobs", requestId, jobs: updates });
        // Automatically resume live progress polling for any in-flight jobs!
        for (const item of updates) {
          if (item.status === "QUEUED" || item.status === "RUNNING") {
            startPollingJob(item.id, requestId, item.chapterId);
          }
        }
      } catch {
        // Non-fatal: older mock servers may not expose GET /quiz-generation-jobs.
        push({ channel: SCENE_CHANNEL, type: "quiz.jobs", requestId, jobs: [] });
      }
    };

    const handleQuizGenerate = async (
      request: Extract<SceneRequest, { type: "quiz.generate" }>,
    ) => {
      try {
        const key = makeIdempotencyKey("galaxy-quiz");
        const created = await generateQuiz(request.chapterId, key, {
          knowledgePointIds: request.knowledgePointIds,
        });
        if (unmounted) return;

        const update = toQuizJobUpdate(
          created.job,
          request.chapterId,
          created.quiz?.id ?? created.job.quiz_session_id ?? null,
        );
        if (created.quiz) update.status = "SUCCEEDED";
        push({ channel: SCENE_CHANNEL, type: "quiz.job", requestId: request.requestId, job: update });
        if (!TERMINAL_JOB_STATUSES.has(update.status)) {
          startPollingJob(update.id, request.requestId, request.chapterId);
        }
      } catch (caught) {
        if (unmounted) return;
        const err = errorOf(caught, "无法开始出题，请稍后再试");
        push({
          channel: SCENE_CHANNEL,
          type: "bridge.error",
          requestId: request.requestId,
          code: err.code,
          message: err.message,
        });
      }
    };

    const handleQuizRetry = async (request: Extract<SceneRequest, { type: "quiz.retry" }>) => {
      try {
        const { job } = await retryQuizGeneration(request.jobId);
        if (unmounted) return;
        const update = toQuizJobUpdate(job);
        push({ channel: SCENE_CHANNEL, type: "quiz.job", requestId: request.requestId, job: update });
        if (!TERMINAL_JOB_STATUSES.has(update.status)) {
          startPollingJob(update.id, request.requestId, update.chapterId);
        }
      } catch (caught) {
        if (unmounted) return;
        const err = errorOf(caught, "继续补齐出题失败");
        push({
          channel: SCENE_CHANNEL,
          type: "bridge.error",
          requestId: request.requestId,
          code: err.code,
          message: err.message,
        });
      }
    };

    const handleTutorAsk = async (request: Extract<SceneRequest, { type: "tutor.ask" }>) => {
      stopTutorRun(true);
      stopTts();
      try {
        let sessionId = tutorSessionRef.current;
        if (!sessionId) {
          const created = await createSession(undefined, makeIdempotencyKey("galaxy-chat"));
          if (unmounted) return;
          sessionId = created.id;
          tutorSessionRef.current = sessionId;
          void updateSession(sessionId, { title: "知识星系 · 霜铃讲解" }).catch(() => {});
        }

        const accepted = await createTurn(
          sessionId,
          request.text.trim(),
          makeIdempotencyKey("galaxy-turn"),
          "FREE",
          {
            route: `${SCENE_CATALOG_PATH}/${scene.id}`,
            page_type: request.chapterId ? "chapter" : "experiences-3d",
            chapter_id: request.chapterId ?? null,
            chapter_title: request.chapterTitle ?? null,
            knowledge_points: request.knowledgePoints ?? [],
          },
        );
        if (unmounted) return;

        const initial = toTutorRunUpdate(accepted.run);
        push({ channel: SCENE_CHANNEL, type: "tutor.run", requestId: request.requestId, run: initial });
        if (TERMINAL_RUN_STATUSES.has(accepted.run.status)) return;

        const sub = subscribeRun(accepted.run.id, {
          onUpdate: (run) => {
            if (unmounted) return;
            push({
              channel: SCENE_CHANNEL,
              type: "tutor.run",
              requestId: request.requestId,
              run: toTutorRunUpdate(run),
            });
            if (TERMINAL_RUN_STATUSES.has(run.status)) {
              if (activeRunRef.current?.runId === run.id) activeRunRef.current = null;
            }
          },
          onError: () => {
            if (unmounted) return;
            if (activeRunRef.current?.runId === accepted.run.id) activeRunRef.current = null;
            push({
              channel: SCENE_CHANNEL,
              type: "bridge.error",
              requestId: request.requestId,
              code: "TUTOR_STREAM_ERROR",
              message: "连接霜铃老师回复中断，请重新提问。",
            });
          },
        });
        activeRunRef.current = { runId: accepted.run.id, sub };
      } catch (caught) {
        if (unmounted) return;
        const err = errorOf(caught, "霜铃暂时无法回复，请稍后再试。");
        push({
          channel: SCENE_CHANNEL,
          type: "bridge.error",
          requestId: request.requestId,
          code: err.code,
          message: err.message,
        });
      }
    };

    const handleTtsSpeak = async (request: Extract<SceneRequest, { type: "tts.speak" }>) => {
      stopTts();
      const { messageId, requestId } = request;
      const controller = new AbortController();
      ttsAbortRef.current = controller;

      const playBlob = async (blob: Blob) => {
        if (controller.signal.aborted || unmounted) return;
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        ttsAudioRef.current = { audio, url };
        audio.onended = () => {
          if (ttsAudioRef.current?.audio === audio) {
            URL.revokeObjectURL(url);
            ttsAudioRef.current = null;
          }
          push({
            channel: SCENE_CHANNEL,
            type: "tts.state",
            requestId,
            tts: { messageId, status: "ended" },
          });
        };
        audio.onerror = () => {
          if (ttsAudioRef.current?.audio === audio) {
            URL.revokeObjectURL(url);
            ttsAudioRef.current = null;
          }
          push({
            channel: SCENE_CHANNEL,
            type: "tts.state",
            requestId,
            tts: { messageId, status: "error", message: "音频播放失败，请重试。" },
          });
        };
        try {
          await audio.play();
          if (!controller.signal.aborted && !unmounted) {
            push({
              channel: SCENE_CHANNEL,
              type: "tts.state",
              requestId,
              tts: { messageId, status: "playing" },
            });
          }
        } catch {
          // Autoplay blocked after async model reply: keep cached audio ready for 1-click play!
          if (ttsAudioRef.current?.audio === audio) {
            URL.revokeObjectURL(url);
            ttsAudioRef.current = null;
          }
          push({
            channel: SCENE_CHANNEL,
            type: "tts.state",
            requestId,
            tts: { messageId, status: "ready", message: "语音已合成，点击「朗读回复」收听霜铃讲解" },
          });
        }
      };

      const cached = ttsCacheRef.current.get(messageId);
      if (cached) {
        await playBlob(cached);
        return;
      }

      push({
        channel: SCENE_CHANNEL,
        type: "tts.state",
        requestId,
        tts: { messageId, status: "loading", message: "正在合成霜铃女声（海星）…" },
      });

      try {
        const blob = await loadReplySpeech(messageId, SHUANGLING_VOICE, controller.signal);
        if (controller.signal.aborted || unmounted) return;
        ttsCacheRef.current.set(messageId, blob);
        await playBlob(blob);
      } catch (caught) {
        if (controller.signal.aborted || unmounted) return;
        if (caught instanceof ApiError && caught.status === 403) {
          push({
            channel: SCENE_CHANNEL,
            type: "tts.state",
            requestId,
            tts: {
              messageId,
              status: "voice_disabled",
              message: caught.message || "请先在「学习设置」中开启语音输出。",
            },
          });
          return;
        }
        const err = errorOf(caught, "语音合成暂时不可用。");
        push({
          channel: SCENE_CHANNEL,
          type: "tts.state",
          requestId,
          tts: { messageId, status: "error", message: err.message },
        });
      } finally {
        if (ttsAbortRef.current === controller) ttsAbortRef.current = null;
      }
    };

    const onMessage = (event: MessageEvent<unknown>) => {
      if (
        event.origin !== window.location.origin ||
        event.source !== frame.current?.contentWindow ||
        !isSceneRequest(event.data)
      ) {
        return;
      }
      const req = event.data;
      const returnTo = `${SCENE_CATALOG_PATH}/${encodeURIComponent(scene.id)}`;

      switch (req.type) {
        case "galaxy.load":
          void fetchGalaxy()
            .then((data) =>
              push({ channel: SCENE_CHANNEL, type: "galaxy.data", requestId: req.requestId, data }),
            )
            .catch((caught) => {
              const err = errorOf(caught, "读取学习星系失败");
              push({
                channel: SCENE_CHANNEL,
                type: "bridge.error",
                requestId: req.requestId,
                code: err.code,
                message: err.message,
              });
            });
          break;
        case "nextstep.load":
          void (req.refresh ? refreshNextStep() : getNextStep())
            .then((dto) =>
              push({
                channel: SCENE_CHANNEL,
                type: "nextstep.data",
                requestId: req.requestId,
                data: trimNextStep(dto),
              }),
            )
            .catch((caught) => {
              const err = errorOf(caught, "读取学习建议失败");
              push({
                channel: SCENE_CHANNEL,
                type: "bridge.error",
                requestId: req.requestId,
                code: err.code,
                message: err.message,
              });
            });
          break;
        case "quiz.jobs.load":
          void handleLoadJobs(req.requestId);
          break;
        case "quiz.generate":
          void handleQuizGenerate(req);
          break;
        case "quiz.retry":
          void handleQuizRetry(req);
          break;
        case "quiz.cancel":
          stopAllPollers();
          break;
        case "tutor.ask":
          void handleTutorAsk(req);
          break;
        case "tutor.cancel":
          stopTutorRun(true);
          break;
        case "tts.speak":
          void handleTtsSpeak(req);
          break;
        case "tts.stop":
          stopTts({ requestId: req.requestId, messageId: "" });
          break;
        case "practice.open": {
          stopAllPollers();
          stopTutorRun(false);
          stopTts();
          const params = new URLSearchParams({ returnTo });
          if (typeof req.questionPosition === "number") {
            params.set("q", String(req.questionPosition));
          }
          void navigate(`/practice/sessions/${encodeURIComponent(req.quizSessionId)}?${params}`);
          break;
        }
        case "chapter.open": {
          stopAllPollers();
          stopTutorRun(false);
          stopTts();
          const params = new URLSearchParams({ returnTo });
          void navigate(`/chapters/${encodeURIComponent(req.chapterId)}?${params}`);
          break;
        }
        case "settings.open": {
          stopAllPollers();
          stopTutorRun(false);
          stopTts();
          void navigate("/settings");
          break;
        }
      }
    };

    window.addEventListener("message", onMessage);
    return () => {
      unmounted = true;
      stopAllPollers();
      stopTutorRun(false);
      stopTts();
      window.removeEventListener("message", onMessage);
    };
  }, [enabled, frame, navigate, scene.id]);
}
