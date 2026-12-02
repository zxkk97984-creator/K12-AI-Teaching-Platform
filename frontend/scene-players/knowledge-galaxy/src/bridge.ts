import {
  isScenePush,
  SCENE_CHANNEL,
  type GalaxyData,
  type GalaxyNextStep,
  type QuizJobUpdate,
  type SceneEvent,
  type ScenePush,
  type SceneRequest,
  type TtsStateUpdate,
  type TutorRunUpdate,
} from "../../../src/features/experiences3d/protocol";

type PendingEntry = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: number;
};

const REQUEST_TIMEOUT_MS = 20_000;

export class GalaxyBridge {
  private readonly origin = window.location.origin;
  private readonly pending = new Map<string, PendingEntry>();
  private quizJobListeners: Array<(job: QuizJobUpdate) => void> = [];
  private quizErrorHandlers = new Map<string, (message: string) => void>();
  private tutorRequestId: string | null = null;
  private tutorHandler: ((run: TutorRunUpdate) => void) | null = null;
  private tutorErrorHandler: ((message: string) => void) | null = null;
  private ttsHandler: ((tts: TtsStateUpdate) => void) | null = null;
  private refreshHandler: (() => void) | null = null;
  private seq = 0;
  private readonly listener: (event: MessageEvent<unknown>) => void;

  constructor(private readonly embedded: boolean) {
    this.listener = (event) => this.onMessage(event);
    if (this.embedded) {
      window.addEventListener("message", this.listener);
    }
  }

  sendEvent(message: SceneEvent): void {
    if (!this.embedded) return;
    window.parent.postMessage(message, this.origin);
  }

  onRefresh(handler: () => void): void {
    this.refreshHandler = handler;
  }

  onQuizJob(handler: (job: QuizJobUpdate) => void): void {
    this.quizJobListeners.push(handler);
  }

  onTtsState(handler: (tts: TtsStateUpdate) => void): void {
    this.ttsHandler = handler;
  }

  private nextId(prefix: string): string {
    this.seq += 1;
    return `${prefix}-${Date.now().toString(36)}-${this.seq}`;
  }

  private postRequest(request: SceneRequest): void {
    if (!this.embedded) return;
    window.parent.postMessage(request, this.origin);
  }

  loadGalaxy(refresh = false): Promise<GalaxyData> {
    if (!this.embedded) return Promise.reject(new Error("STANDALONE"));
    return this.request<GalaxyData>({
      channel: SCENE_CHANNEL,
      type: "galaxy.load",
      requestId: this.nextId("gal"),
      refresh,
    });
  }

  loadNextStep(refresh = false): Promise<GalaxyNextStep> {
    if (!this.embedded) return Promise.reject(new Error("STANDALONE"));
    return this.request<GalaxyNextStep>({
      channel: SCENE_CHANNEL,
      type: "nextstep.load",
      requestId: this.nextId("nxt"),
      refresh,
    });
  }

  loadQuizJobs(): Promise<QuizJobUpdate[]> {
    if (!this.embedded) return Promise.resolve([]);
    return this.request<QuizJobUpdate[]>({
      channel: SCENE_CHANNEL,
      type: "quiz.jobs.load",
      requestId: this.nextId("qlist"),
    });
  }

  startQuizGeneration(
    chapterId: string,
    knowledgePointIds: string[] | undefined,
    onError: (message: string) => void,
  ): void {
    if (!this.embedded) {
      onError("独立预览模式下不支持连接后端出题。");
      return;
    }
    const requestId = this.nextId("qgen");
    this.quizErrorHandlers.set(requestId, onError);
    this.postRequest({
      channel: SCENE_CHANNEL,
      type: "quiz.generate",
      requestId,
      chapterId,
      ...(knowledgePointIds?.length ? { knowledgePointIds } : {}),
    });
  }

  retryQuizJob(jobId: string, onError: (message: string) => void): void {
    if (!this.embedded) {
      onError("独立预览模式下不支持重试后端出题。");
      return;
    }
    const requestId = this.nextId("qret");
    this.quizErrorHandlers.set(requestId, onError);
    this.postRequest({
      channel: SCENE_CHANNEL,
      type: "quiz.retry",
      requestId,
      jobId,
    });
  }

  cancelQuizPolling(): void {
    this.quizErrorHandlers.clear();
    if (!this.embedded) return;
    this.postRequest({
      channel: SCENE_CHANNEL,
      type: "quiz.cancel",
      requestId: this.nextId("qcan"),
    });
  }

  askTutor(
    input: {
      text: string;
      chapterId?: string | null;
      chapterTitle?: string | null;
      knowledgePoints?: string[];
    },
    onUpdate: (run: TutorRunUpdate) => void,
    onError: (message: string) => void,
  ): void {
    if (!this.embedded) {
      onError("当前处于独立预览模式，请登录后在真实星系中向霜铃提问。");
      return;
    }
    const requestId = this.nextId("tut");
    this.tutorRequestId = requestId;
    this.tutorHandler = onUpdate;
    this.tutorErrorHandler = onError;
    this.postRequest({
      channel: SCENE_CHANNEL,
      type: "tutor.ask",
      requestId,
      text: input.text,
      chapterId: input.chapterId ?? null,
      chapterTitle: input.chapterTitle ?? null,
      knowledgePoints: input.knowledgePoints ?? [],
    });
  }

  cancelTutor(): void {
    this.tutorRequestId = null;
    this.tutorHandler = null;
    this.tutorErrorHandler = null;
    if (!this.embedded) return;
    this.postRequest({
      channel: SCENE_CHANNEL,
      type: "tutor.cancel",
      requestId: this.nextId("tcan"),
    });
  }

  speakReply(messageId: string): void {
    if (!this.embedded) return;
    this.postRequest({
      channel: SCENE_CHANNEL,
      type: "tts.speak",
      requestId: this.nextId("tts"),
      messageId,
    });
  }

  stopSpeech(): void {
    if (!this.embedded) return;
    this.postRequest({
      channel: SCENE_CHANNEL,
      type: "tts.stop",
      requestId: this.nextId("ttss"),
    });
  }

  openPractice(quizSessionId: string, questionPosition?: number | null): void {
    this.postRequest({
      channel: SCENE_CHANNEL,
      type: "practice.open",
      requestId: this.nextId("prac"),
      quizSessionId,
      questionPosition: questionPosition ?? null,
    });
  }

  openChapter(chapterId: string): void {
    this.postRequest({
      channel: SCENE_CHANNEL,
      type: "chapter.open",
      requestId: this.nextId("chap"),
      chapterId,
    });
  }

  openSettings(): void {
    this.postRequest({
      channel: SCENE_CHANNEL,
      type: "settings.open",
      requestId: this.nextId("set"),
    });
  }

  private request<T>(msg: SceneRequest): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(msg.requestId);
        reject(new Error("请求超时，请检查网络连接。"));
      }, REQUEST_TIMEOUT_MS);
      this.pending.set(msg.requestId, {
        resolve: (value) => resolve(value as T),
        reject,
        timer,
      });
      this.postRequest(msg);
    });
  }

  private onMessage(event: MessageEvent<unknown>): void {
    if (event.source !== window.parent || event.origin !== this.origin || !isScenePush(event.data)) {
      return;
    }
    const push: ScenePush = event.data;
    if (push.type === "scene.refresh") {
      this.refreshHandler?.();
      return;
    }
    if (push.type === "quiz.job") {
      for (const listener of this.quizJobListeners) listener(push.job);
      if (["SUCCEEDED", "FAILED", "REJECTED"].includes(push.job.status)) {
        this.quizErrorHandlers.delete(push.requestId);
      }
      return;
    }
    if (push.type === "tutor.run") {
      if (push.requestId === this.tutorRequestId) {
        this.tutorHandler?.(push.run);
        if (["SUCCEEDED", "FAILED", "CANCELLED", "STALE"].includes(push.run.status)) {
          this.tutorRequestId = null;
          this.tutorHandler = null;
          this.tutorErrorHandler = null;
        }
      }
      return;
    }
    if (push.type === "tts.state") {
      this.ttsHandler?.(push.tts);
      return;
    }
    if (push.type === "bridge.error") {
      const quizErr = this.quizErrorHandlers.get(push.requestId);
      if (quizErr) {
        this.quizErrorHandlers.delete(push.requestId);
        quizErr(push.message || push.code);
        return;
      }
      if (push.requestId === this.tutorRequestId) {
        const handler = this.tutorErrorHandler;
        this.tutorRequestId = null;
        this.tutorHandler = null;
        this.tutorErrorHandler = null;
        handler?.(push.message || push.code);
        return;
      }
    }

    const entry = this.pending.get(push.requestId);
    if (!entry) return;
    window.clearTimeout(entry.timer);
    this.pending.delete(push.requestId);

    if (push.type === "bridge.error") {
      entry.reject(new Error(push.message || push.code));
      return;
    }
    if (push.type === "galaxy.data") {
      entry.resolve(push.data);
      return;
    }
    if (push.type === "nextstep.data") {
      entry.resolve(push.data);
      return;
    }
    if (push.type === "quiz.jobs") {
      entry.resolve(push.jobs);
    }
  }

  dispose(): void {
    if (this.embedded) {
      window.removeEventListener("message", this.listener);
    }
    for (const entry of this.pending.values()) {
      window.clearTimeout(entry.timer);
    }
    this.pending.clear();
    this.quizJobListeners = [];
    this.quizErrorHandlers.clear();
    this.tutorRequestId = null;
    this.tutorHandler = null;
    this.tutorErrorHandler = null;
    this.ttsHandler = null;
  }
}
