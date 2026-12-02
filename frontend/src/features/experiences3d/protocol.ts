import type { components } from "../../shared/types/generated/learning";
import type { RunStatus } from "../conversation/types";
import type { NextStepItem } from "../learning-next/types";

export const SCENE_CHANNEL = "k12-3d-scene";

export type SceneAudience = "primary" | "middle" | "high";

export type GalaxyData = components["schemas"]["GalaxyDTO"];
export type GalaxyCourse = components["schemas"]["GalaxyCourseDTO"];
export type GalaxyChapter = components["schemas"]["GalaxyChapterDTO"];
export type GalaxyKnowledgePoint = components["schemas"]["GalaxyKnowledgePointDTO"];
export type GalaxyInterest = components["schemas"]["GalaxyInterestDTO"];
export type GalaxyLevel = GalaxyKnowledgePoint["level"];

export type GalaxyNextStepItem = Pick<
  NextStepItem,
  "kind" | "subject_key" | "title" | "reason" | "source" | "evidence_ids" | "action"
>;

export type GalaxyNextStep = {
  primary: GalaxyNextStepItem;
  alternatives: GalaxyNextStepItem[];
  cold_start: boolean;
  needs_refresh: boolean;
  rule_version: string;
  honest_notes: string[];
};

export type QuizJobUpdate = {
  id: string;
  status: string;
  chapterId: string | null;
  topic: string | null;
  count: number | null;
  generatedCount: number;
  progressPhase?: "THINKING" | "WRITING" | "VALIDATING" | "RETRYING" | null;
  quizSessionId: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  fixture: boolean;
  createdAt: string | null;
};

export type TutorRunUpdate = {
  runId: string;
  status: RunStatus;
  draft: string | null;
  replyText: string | null;
  followupQuestion: string | null;
  messageId: string | null;
  fixture: boolean;
  errorMessage: string | null;
};

export type TtsStateUpdate = {
  messageId: string;
  status: "loading" | "playing" | "ready" | "ended" | "stopped" | "voice_disabled" | "error";
  message?: string;
};

export type SceneInit = {
  channel: typeof SCENE_CHANNEL;
  type: "init";
  audience: SceneAudience;
  storageKey: string;
};

export type SceneEvent =
  | { channel: typeof SCENE_CHANNEL; type: "ready" | "exit" }
  | { channel: typeof SCENE_CHANNEL; type: "progress"; label: string; progress?: number }
  | { channel: typeof SCENE_CHANNEL; type: "error"; message: string };

export type SceneRequest =
  | { channel: typeof SCENE_CHANNEL; type: "galaxy.load"; requestId: string; refresh?: boolean }
  | { channel: typeof SCENE_CHANNEL; type: "nextstep.load"; requestId: string; refresh?: boolean }
  | { channel: typeof SCENE_CHANNEL; type: "quiz.jobs.load"; requestId: string }
  | {
      channel: typeof SCENE_CHANNEL;
      type: "quiz.generate";
      requestId: string;
      chapterId: string;
      knowledgePointIds?: string[];
    }
  | { channel: typeof SCENE_CHANNEL; type: "quiz.retry"; requestId: string; jobId: string }
  | { channel: typeof SCENE_CHANNEL; type: "quiz.cancel"; requestId: string }
  | {
      channel: typeof SCENE_CHANNEL;
      type: "tutor.ask";
      requestId: string;
      text: string;
      chapterId?: string | null;
      chapterTitle?: string | null;
      knowledgePoints?: string[];
    }
  | { channel: typeof SCENE_CHANNEL; type: "tutor.cancel"; requestId: string }
  | { channel: typeof SCENE_CHANNEL; type: "tts.speak"; requestId: string; messageId: string }
  | { channel: typeof SCENE_CHANNEL; type: "tts.stop"; requestId: string }
  | {
      channel: typeof SCENE_CHANNEL;
      type: "practice.open";
      requestId: string;
      quizSessionId: string;
      questionPosition?: number | null;
    }
  | { channel: typeof SCENE_CHANNEL; type: "chapter.open"; requestId: string; chapterId: string }
  | { channel: typeof SCENE_CHANNEL; type: "settings.open"; requestId: string };

export type ScenePush =
  | { channel: typeof SCENE_CHANNEL; type: "galaxy.data"; requestId: string; data: GalaxyData }
  | { channel: typeof SCENE_CHANNEL; type: "nextstep.data"; requestId: string; data: GalaxyNextStep }
  | { channel: typeof SCENE_CHANNEL; type: "quiz.jobs"; requestId: string; jobs: QuizJobUpdate[] }
  | { channel: typeof SCENE_CHANNEL; type: "quiz.job"; requestId: string; job: QuizJobUpdate }
  | { channel: typeof SCENE_CHANNEL; type: "tutor.run"; requestId: string; run: TutorRunUpdate }
  | { channel: typeof SCENE_CHANNEL; type: "tts.state"; requestId: string; tts: TtsStateUpdate }
  | { channel: typeof SCENE_CHANNEL; type: "bridge.error"; requestId: string; code: string; message: string }
  | { channel: typeof SCENE_CHANNEL; type: "scene.refresh" };

const SAFE_ID = /^[A-Za-z0-9._:-]{1,120}$/;

function isSafeId(value: unknown): value is string {
  return typeof value === "string" && SAFE_ID.test(value);
}

export function isSceneInit(data: unknown): data is SceneInit {
  if (!data || typeof data !== "object") return false;
  const message = data as Partial<SceneInit>;
  return (
    message.channel === SCENE_CHANNEL &&
    message.type === "init" &&
    (message.audience === "primary" || message.audience === "middle" || message.audience === "high") &&
    typeof message.storageKey === "string" &&
    message.storageKey.startsWith("k12.3d:")
  );
}

export function isSceneRequest(data: unknown): data is SceneRequest {
  if (!data || typeof data !== "object") return false;
  const msg = data as Record<string, unknown>;
  if (msg.channel !== SCENE_CHANNEL || !isSafeId(msg.requestId)) return false;
  switch (msg.type) {
    case "galaxy.load":
    case "nextstep.load":
      return msg.refresh === undefined || typeof msg.refresh === "boolean";
    case "quiz.jobs.load":
    case "quiz.cancel":
    case "tutor.cancel":
    case "tts.stop":
    case "settings.open":
      return true;
    case "quiz.generate": {
      if (!isSafeId(msg.chapterId)) return false;
      if (msg.knowledgePointIds !== undefined) {
        if (!Array.isArray(msg.knowledgePointIds) || msg.knowledgePointIds.length > 20) return false;
        if (!msg.knowledgePointIds.every((item) => isSafeId(item))) return false;
      }
      return true;
    }
    case "quiz.retry":
      return isSafeId(msg.jobId);
    case "tutor.ask": {
      if (typeof msg.text !== "string" || msg.text.trim().length < 1 || msg.text.length > 1000) {
        return false;
      }
      if (msg.chapterId !== undefined && msg.chapterId !== null && !isSafeId(msg.chapterId)) {
        return false;
      }
      if (
        msg.chapterTitle !== undefined &&
        msg.chapterTitle !== null &&
        (typeof msg.chapterTitle !== "string" || msg.chapterTitle.length > 200)
      ) {
        return false;
      }
      if (msg.knowledgePoints !== undefined) {
        if (
          !Array.isArray(msg.knowledgePoints) ||
          msg.knowledgePoints.length > 12 ||
          !msg.knowledgePoints.every((item) => typeof item === "string" && item.length <= 120)
        ) {
          return false;
        }
      }
      return true;
    }
    case "tts.speak":
      return isSafeId(msg.messageId);
    case "practice.open": {
      if (!isSafeId(msg.quizSessionId)) return false;
      if (msg.questionPosition !== undefined && msg.questionPosition !== null) {
        if (
          typeof msg.questionPosition !== "number" ||
          !Number.isInteger(msg.questionPosition) ||
          msg.questionPosition < 0 ||
          msg.questionPosition > 200
        ) {
          return false;
        }
      }
      return true;
    }
    case "chapter.open":
      return isSafeId(msg.chapterId);
    default:
      return false;
  }
}

export function isScenePush(data: unknown): data is ScenePush {
  if (!data || typeof data !== "object") return false;
  const msg = data as Record<string, unknown>;
  if (msg.channel !== SCENE_CHANNEL || typeof msg.type !== "string") return false;
  if (msg.type === "scene.refresh") return true;
  if (!isSafeId(msg.requestId)) return false;
  return (
    msg.type === "galaxy.data" ||
    msg.type === "nextstep.data" ||
    msg.type === "quiz.jobs" ||
    msg.type === "quiz.job" ||
    msg.type === "tutor.run" ||
    msg.type === "tts.state" ||
    msg.type === "bridge.error"
  );
}
