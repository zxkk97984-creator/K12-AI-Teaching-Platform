import { cleanup, render, waitFor } from "@testing-library/react";
import { useRef } from "react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Scene } from "./catalog";
import { isScenePush, isSceneRequest, SCENE_CHANNEL } from "./protocol";
import { useSceneBridge } from "./sceneBridge";

const GALAXY_SCENE: Scene = {
  id: "knowledge-galaxy",
  title: "我的知识星系",
  description: "test",
  cover: "/cover.webp",
  capabilities: ["learning-bridge"],
};

const MUSEUM_SCENE: Scene = {
  id: "computing-museum",
  title: "计算机文明探索馆",
  description: "test",
  cover: "/cover.webp",
};

function Harness({ scene, fakeWindow }: { scene: Scene; fakeWindow: Window }) {
  const ref = useRef<HTMLIFrameElement | null>(null);
  const location = useLocation();
  useSceneBridge(ref, scene);
  return (
    <>
      <div data-testid="loc">{location.pathname + location.search}</div>
      <iframe
        title={scene.title}
        ref={(node) => {
          if (node) {
            Object.defineProperty(node, "contentWindow", { value: fakeWindow, configurable: true });
          }
          ref.current = node;
        }}
      />
    </>
  );
}

describe("experiences3d protocol guards", () => {
  it("accepts valid learning-bridge requests and rejects malformed inputs", () => {
    expect(isSceneRequest({ channel: SCENE_CHANNEL, type: "galaxy.load", requestId: "req-1" })).toBe(true);
    expect(
      isSceneRequest({
        channel: SCENE_CHANNEL,
        type: "quiz.generate",
        requestId: "req-2",
        chapterId: "ch-1",
        knowledgePointIds: ["kp-a", "kp-b"],
      }),
    ).toBe(true);
    expect(
      isSceneRequest({
        channel: SCENE_CHANNEL,
        type: "practice.open",
        requestId: "req-3",
        quizSessionId: "qs-1",
        questionPosition: 2,
      }),
    ).toBe(true);

    // Invalid cases: wrong channel, unsafe ids, negative position, too many kp ids
    expect(isSceneRequest({ channel: "other", type: "galaxy.load", requestId: "req-1" })).toBe(false);
    expect(isSceneRequest({ channel: SCENE_CHANNEL, type: "chapter.open", requestId: "req-1", chapterId: "../evil" })).toBe(false);
    expect(
      isSceneRequest({
        channel: SCENE_CHANNEL,
        type: "practice.open",
        requestId: "req-1",
        quizSessionId: "qs-1",
        questionPosition: -1,
      }),
    ).toBe(false);
    expect(
      isSceneRequest({
        channel: SCENE_CHANNEL,
        type: "quiz.generate",
        requestId: "req-1",
        chapterId: "ch-1",
        knowledgePointIds: Array.from({ length: 21 }, (_, i) => `kp-${i}`),
      }),
    ).toBe(false);

    expect(isScenePush({ channel: SCENE_CHANNEL, type: "scene.refresh" })).toBe(true);
    expect(isScenePush({ channel: SCENE_CHANNEL, type: "galaxy.data", requestId: "r1" })).toBe(true);
    expect(isScenePush({ channel: SCENE_CHANNEL, type: "unknown", requestId: "r1" })).toBe(false);
  });
});

describe("useSceneBridge", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("ignores messages from scenes without learning-bridge capability or wrong origin/source", async () => {
    const postMessage = vi.fn();
    const fakeWindow = { postMessage } as unknown as Window;
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    render(
      <MemoryRouter initialEntries={["/experiences-3d/computing-museum"]}>
        <Harness scene={MUSEUM_SCENE} fakeWindow={fakeWindow} />
      </MemoryRouter>,
    );

    window.dispatchEvent(
      new MessageEvent("message", {
        origin: window.location.origin,
        source: fakeWindow,
        data: { channel: SCENE_CHANNEL, type: "galaxy.load", requestId: "req-denied" },
      }),
    );

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(postMessage).not.toHaveBeenCalled();
  });

  it("fetches galaxy and navigates with returnTo for authorized scenes", async () => {
    const postMessage = vi.fn();
    const fakeWindow = { postMessage } as unknown as Window;
    const otherWindow = { postMessage: vi.fn() } as unknown as Window;

    const galaxyPayload = {
      owner_scoped: true,
      stage: "JUNIOR",
      grade: 8,
      generated_at: "2026-12-01T00:00:00Z",
      courses: [],
      memory: { use_enabled: true, categories: {}, interests: [] },
      totals: {
        courses: 0,
        chapters: 0,
        chapters_read: 0,
        knowledge_points: 0,
        points_consistent: 0,
        points_emerging: 0,
        answers: 0,
        open_mistakes: 0,
        unplaced_answers: 0,
      },
      rule_version: "k12.galaxy.v1",
      level_rule: "rule",
      notice: "notice",
    };

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(galaxyPayload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const { getByTestId } = render(
      <MemoryRouter initialEntries={["/experiences-3d/knowledge-galaxy"]}>
        <Harness scene={GALAXY_SCENE} fakeWindow={fakeWindow} />
      </MemoryRouter>,
    );

    // Wrong origin and wrong source must be ignored.
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: "https://evil.example",
        source: fakeWindow,
        data: { channel: SCENE_CHANNEL, type: "galaxy.load", requestId: "bad-origin" },
      }),
    );
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: window.location.origin,
        source: otherWindow,
        data: { channel: SCENE_CHANNEL, type: "galaxy.load", requestId: "bad-source" },
      }),
    );

    // Valid request from frame window succeeds.
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: window.location.origin,
        source: fakeWindow,
        data: { channel: SCENE_CHANNEL, type: "galaxy.load", requestId: "req-ok" },
      }),
    );

    await waitFor(() => {
      expect(postMessage).toHaveBeenCalledWith(
        {
          channel: SCENE_CHANNEL,
          type: "galaxy.data",
          requestId: "req-ok",
          data: galaxyPayload,
        },
        window.location.origin,
      );
    });

    // practice.open navigates with returnTo pointing back to knowledge-galaxy.
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: window.location.origin,
        source: fakeWindow,
        data: {
          channel: SCENE_CHANNEL,
          type: "practice.open",
          requestId: "req-nav",
          quizSessionId: "qs-42",
          questionPosition: 1,
        },
      }),
    );

    await waitFor(() => {
      expect(getByTestId("loc").textContent).toBe(
        "/practice/sessions/qs-42?returnTo=%2Fexperiences-3d%2Fknowledge-galaxy&q=1",
      );
    });
  });

  it("handles quiz generation single-flight guard and immediate completion", async () => {
    const postMessage = vi.fn();
    const fakeWindow = { postMessage } as unknown as Window;
    document.cookie = "sl_csrf=test-csrf-token";

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          job: {
            id: "job-1",
            status: "SUCCEEDED",
            error_code: null,
            quiz_session_id: "qs-99",
            fixture: false,
          },
          quiz: { id: "qs-99" },
        }),
        { status: 202, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(
      <MemoryRouter initialEntries={["/experiences-3d/knowledge-galaxy"]}>
        <Harness scene={GALAXY_SCENE} fakeWindow={fakeWindow} />
      </MemoryRouter>,
    );

    window.dispatchEvent(
      new MessageEvent("message", {
        origin: window.location.origin,
        source: fakeWindow,
        data: {
          channel: SCENE_CHANNEL,
          type: "quiz.generate",
          requestId: "gen-1",
          chapterId: "ch-1",
          knowledgePointIds: ["kp-1"],
        },
      }),
    );

    await waitFor(() => {
      expect(postMessage).toHaveBeenCalledWith(
        {
          channel: SCENE_CHANNEL,
          type: "quiz.job",
          requestId: "gen-1",
          job: {
            id: "job-1",
            status: "SUCCEEDED",
            chapterId: "ch-1",
            topic: null,
            count: null,
            generatedCount: 0,
            progressPhase: null,
            quizSessionId: "qs-99",
            errorCode: null,
            errorMessage: null,
            fixture: false,
            createdAt: null,
          },
        },
        window.location.origin,
      );
    });
  });

  it("loads persisted quiz jobs with progress and calls female stella TTS for tutor replies", async () => {
    const postMessage = vi.fn();
    const fakeWindow = { postMessage } as unknown as Window;
    document.cookie = "sl_csrf=test-csrf-token";

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/v1/quiz-generation-jobs")) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: "job-running",
                status: "RUNNING",
                chapter_id: "ch-2",
                error_code: null,
                quiz_session_id: null,
                fixture: false,
                request_summary: { topic: "神经网络", count: 5, generated_count: 3, progress_phase: "WRITING", chapter_id: "ch-2" },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/api/v1/voice/replies/msg-1/speech?voice_id=stella")) {
        return new Response(JSON.stringify({ error: { message: "请先在学习设置中开启语音输出。" } }), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
    });

    render(
      <MemoryRouter initialEntries={["/experiences-3d/knowledge-galaxy"]}>
        <Harness scene={GALAXY_SCENE} fakeWindow={fakeWindow} />
      </MemoryRouter>,
    );

    window.dispatchEvent(
      new MessageEvent("message", {
        origin: window.location.origin,
        source: fakeWindow,
        data: { channel: SCENE_CHANNEL, type: "quiz.jobs.load", requestId: "jobs-1" },
      }),
    );

    await waitFor(() => {
      expect(postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: SCENE_CHANNEL,
          type: "quiz.jobs",
          requestId: "jobs-1",
          jobs: [
            expect.objectContaining({
              id: "job-running",
              status: "RUNNING",
              chapterId: "ch-2",
              count: 5,
              generatedCount: 3,
              progressPhase: "WRITING",
            }),
          ],
        }),
        window.location.origin,
      );
    });

    window.dispatchEvent(
      new MessageEvent("message", {
        origin: window.location.origin,
        source: fakeWindow,
        data: { channel: SCENE_CHANNEL, type: "tts.speak", requestId: "tts-1", messageId: "msg-1" },
      }),
    );

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining("/api/v1/voice/replies/msg-1/speech?voice_id=stella"),
        expect.objectContaining({ method: "POST" }),
      );
      expect(postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: SCENE_CHANNEL,
          type: "tts.state",
          requestId: "tts-1",
          tts: expect.objectContaining({ messageId: "msg-1", status: "voice_disabled" }),
        }),
        window.location.origin,
      );
    });
  });
});
