import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const navigate = vi.fn();

vi.mock("../identity/session", () => ({ navigate: (path: string) => navigate(path) }));
vi.mock("../identity/api", async () => {
  const actual = await vi.importActual<typeof import("../identity/api")>("../identity/api");
  return { ...actual, getMe: vi.fn() };
});
vi.mock("../content/api", () => ({ getChapter: vi.fn() }));
vi.mock("./api", () => ({
  createQuizSession: vi.fn(),
  repeatQuizSession: vi.fn(),
  getQuizSession: vi.fn(),
  submitQuizAnswer: vi.fn(),
  requestQuizHint: vi.fn(),
  saveQuizDraft: vi.fn().mockResolvedValue({ draft: { question_id: "q1", answer: "A", revision: 1, updated_at: "" }, last_submitted_answer: null }),
  saveQuizPosition: vi.fn().mockResolvedValue({ position: 0 }),
  getQuizReview: vi.fn(),
  getQuizResult: vi.fn(),
  listQuizSessions: vi.fn().mockResolvedValue({ items: [], total: 0 }),
  listStudentQuizJobs: vi.fn().mockResolvedValue({ items: [] }),
  getQuizGenerationJob: vi.fn(),
  generateQuiz: vi.fn(),
  retryQuizGeneration: vi.fn(),
  setQuizFavorite: vi.fn(),
}));

import * as contentApi from "../content/api";
import { ApiError } from "../identity/api";
import * as identityApi from "../identity/api";
import type { ChapterDetailDTO } from "../content/types";
import type { MeResponse } from "../identity/types";
import { PracticePage } from "../../pages/practice/PracticePage";
import * as api from "./api";
import type { QuizQuestionDTO, QuizSessionDTO } from "./types";

const USER_A = "11111111-1111-1111-1111-111111111111";
const USER_B = "22222222-2222-2222-2222-222222222222";
const CHAPTER = "33333333-3333-3333-3333-333333333333";
const LESSON = "44444444-4444-4444-4444-444444444444";
const QUIZ = "55555555-5555-5555-5555-555555555555";
const Q1 = "66666666-6666-6666-6666-666666666666";
const Q2 = "77777777-7777-7777-7777-777777777777";
const Q3 = "88888888-8888-8888-8888-888888888888";
const CACHE_KEY = `k12.quiz.cache.v1.${USER_A}`;

function me(userId: string): MeResponse {
  return {
    user: { id: userId, username: "e2e.student.a", role: "student", is_active: true },
    profile: { stage: "PRIMARY_LOWER", grade: 2, revision: 1, onboarding_completed: true },
    preferences: {
      preferred_style: "AUTO",
      teacher_style: "AUTO",
      companion_pet_id: "shuangling",
      interests: [],
      proactive_guidance_enabled: true,
      voice_preference: "DISABLED", auto_read_replies: false,
      profile_revision: 1,
    },
  };
}

const chapter = {
  chapter_id: CHAPTER,
  course_id: "99999999-9999-9999-9999-999999999999",
  course_slug: "t06-fixture-course",
  course_title: "合成课程",
  chapter_slug: "ch01",
  title: "合成章节",
  order_index: 0,
  stage: "PRIMARY_LOWER",
  grade_min: 1,
  grade_max: 3,
  revision: 1,
  revision_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
} as unknown as ChapterDetailDTO;

function question(overrides: Partial<QuizQuestionDTO> = {}): QuizQuestionDTO {
  return {
    id: Q1,
    question_key: "q1",
    position: 0,
    type: "SINGLE_CHOICE",
    stem: "哪一个是正确做法？",
    source_refs: [{ source_id: "chapter:ch01", revision: "1", locator: "block:0" }],
    hint_limit: 3,
    hints_used: 0,
    hints: [],
    attempts_used: 0,
    max_attempts: 2,
    options: [
      { key: "A", text: "先看再判断" },
      { key: "B", text: "直接猜" },
    ],
    ...overrides,
  };
}

function session(overrides: Partial<QuizSessionDTO> = {}): QuizSessionDTO {
  return {
    id: QUIZ,
    chapter_id: CHAPTER,
    revision_id: chapter.revision_id,
    curriculum_revision: "fixture-r1",
    stage: "PRIMARY_LOWER",
    status: "ACTIVE",
    source_kind: "AI_DRAFT",
    source_label: "AI 生成草稿（未人工审校），仅用于私人随堂练习",
    difficulty: "EASY",
    question_count: 1,
    max_attempts: 2,
    max_hints: 3,
    scoring_version: "k12.quiz.scoring.v1",
    thresholds_version: "k12.quiz.review-thresholds.v1",
    base_revision: 0,
    created_at: "2026-09-19T00:00:00Z",
    completed_at: null,
    progress: { answered: 0, correct: 0, total: 1 },
    questions: [question()],
    notices: ["题目来自 AI 生成草稿（未人工审校），仅用于私人随堂练习。"],
    ...overrides,
  };
}

function renderPractice(query: string) {
  window.history.replaceState(null, "", `/practice${query}`);
  return render(<PracticePage />);
}

function cacheQuiz(userId: string, quizSessionId = QUIZ) {
  window.localStorage.setItem(
    `k12.quiz.cache.v1.${userId}`,
    JSON.stringify({ [CHAPTER]: { quizSessionId, lessonSessionId: LESSON, updatedAt: "now" } }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  vi.mocked(api.listQuizSessions).mockResolvedValue({ items: [], total: 0 });
  vi.mocked(api.listStudentQuizJobs).mockResolvedValue({ items: [] });
  vi.mocked(identityApi.getMe).mockResolvedValue(me(USER_A));
  vi.mocked(contentApi.getChapter).mockResolvedValue(chapter);
  vi.mocked(api.getQuizReview).mockResolvedValue({
    session_id: QUIZ,
    thresholds_version: "k12.quiz.review-thresholds.v1",
    scoring_version: "k12.quiz.scoring.v1",
    items: [],
    notice: "复习建议依据本地真实作答证据；未经过教学效果官方验证。",
  });
  vi.mocked(api.getQuizResult).mockResolvedValue({
    session_id: QUIZ,
    status: "COMPLETED",
    scoring_version: "k12.quiz.scoring.v1",
    correct: 0,
    first_correct: 0,
    total: 1,
    score_percent: 0,
    completed_at: "2026-09-19T01:00:00Z",
    questions: [{
      id: Q1, position: 0, type: "SINGLE_CHOICE", stem: "哪一个是正确做法？",
      first_answer: "B", last_answer: "B", first_correct: false, is_correct: false,
      attempts_used: 2, hints_used: 1, correct_answer: "A", explanation: "先看再判断才是对的。",
      source_refs: [], code_result: null,
    }],
  });
  vi.mocked(api.setQuizFavorite).mockResolvedValue({ is_favorite: true });
});

afterEach(() => {
  cleanup();
});

describe("practice entry (T17 J1/J8)", () => {
  it("stores favorites for the actual record through the owner-scoped API", async () => {
    cacheQuiz(USER_A);
    vi.mocked(api.getQuizSession).mockResolvedValue(session());
    renderPractice(`?chapter=${CHAPTER}`);
    const button = await screen.findByRole("button", { name: "收藏这次记录" });
    fireEvent.click(button);
    await waitFor(() => expect(api.setQuizFavorite).toHaveBeenCalledWith(QUIZ, true));
    expect(await screen.findByRole("button", { name: "已收藏 · 取消" })).toBeTruthy();
  });

  it("saves draft revisions sequentially and waits before leaving", async () => {
    cacheQuiz(USER_A);
    vi.mocked(api.getQuizSession).mockResolvedValue(session({
      drafts: { [Q1]: { answer: "A", revision: 3, updated_at: "2026-09-19T00:00:00Z" } },
    }));
    vi.mocked(api.saveQuizDraft).mockResolvedValueOnce({ draft: { question_id: Q1, answer: "B", revision: 4, updated_at: "" }, last_submitted_answer: null })
      .mockResolvedValueOnce({ draft: { question_id: Q1, answer: "A", revision: 5, updated_at: "" }, last_submitted_answer: null });
    renderPractice(`?session=${LESSON}&chapter=${CHAPTER}`);
    await screen.findByTestId("practice-session");
    fireEvent.click(screen.getByText("直接猜"));
    await waitFor(() => expect(api.saveQuizDraft).toHaveBeenCalledWith(QUIZ, Q1, "B", 3));
    fireEvent.click(screen.getByText("先看再判断"));
    await waitFor(() => expect(api.saveQuizDraft).toHaveBeenCalledWith(QUIZ, Q1, "A", 4));
    fireEvent.click(screen.getByTestId("quiz-save-exit"));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/history"));
  });
  it("offers a stable catalogue fallback without creating a session", async () => {
    renderPractice("");
    expect(await screen.findByTestId("practice-starter")).toBeTruthy();
    expect(screen.getByRole("link", { name: "去找练习 →" }).getAttribute("href")).toBe("/practice");
    expect(api.createQuizSession).not.toHaveBeenCalled();
  });
  it("does not create anything on a plain visit", async () => {
    renderPractice(`?session=${LESSON}&chapter=${CHAPTER}`);
    await screen.findByTestId("practice-starter");
    expect(api.createQuizSession).not.toHaveBeenCalled();
    expect(screen.getByTestId("start-quiz")).toBeTruthy();
  });

  it("one explicit click creates exactly one quiz and clears the start flag", async () => {
    vi.mocked(api.createQuizSession).mockResolvedValue(session());
    renderPractice(`?session=${LESSON}&chapter=${CHAPTER}`);
    const start = await screen.findByTestId("start-quiz");
    fireEvent.click(start);
    fireEvent.click(start);
    await screen.findByTestId("practice-session");
    expect(api.createQuizSession).toHaveBeenCalledTimes(1);
    expect(window.location.search).not.toContain("start=1");
  });

  it("start=1 (a lesson-page click) creates once and strips the parameter", async () => {
    vi.mocked(api.createQuizSession).mockResolvedValue(session());
    renderPractice(`?session=${LESSON}&chapter=${CHAPTER}&start=1`);
    await screen.findByTestId("practice-session");
    expect(api.createQuizSession).toHaveBeenCalledTimes(1);
    expect(window.location.search).not.toContain("start");
  });

  it("caches the created session id for the signed-in student", async () => {
    vi.mocked(api.createQuizSession).mockResolvedValue(session());
    renderPractice(`?session=${LESSON}&chapter=${CHAPTER}&start=1`);
    await screen.findByTestId("practice-session");
    const stored = JSON.parse(window.localStorage.getItem(CACHE_KEY) ?? "{}");
    expect(stored[CHAPTER].quizSessionId).toBe(QUIZ);
    expect(stored[CHAPTER].lessonSessionId).toBe(LESSON);
  });
});

describe("restore and account isolation (T17 J5/J10)", () => {
  it("restores a cached quiz from the server without creating a new one", async () => {
    cacheQuiz(USER_A);
    vi.mocked(api.getQuizSession).mockResolvedValue(session());
    renderPractice(`?session=${LESSON}&chapter=${CHAPTER}`);
    expect(await screen.findByTestId("practice-session")).toBeTruthy();
    expect(api.getQuizSession).toHaveBeenCalledWith(QUIZ);
    expect(api.createQuizSession).not.toHaveBeenCalled();
    expect(screen.getByTestId("quiz-stem").textContent).toContain("哪一个是正确做法");
  });

  it("drops a cached quiz that the server no longer serves (404)", async () => {
    cacheQuiz(USER_A);
    vi.mocked(api.getQuizSession).mockRejectedValue(
      new ApiError(404, "NOT_FOUND", "测验不存在", null),
    );
    renderPractice(`?session=${LESSON}&chapter=${CHAPTER}`);
    await screen.findByTestId("start-quiz");
    expect(window.localStorage.getItem(CACHE_KEY)).toBe("{}");
    expect(screen.getByTestId("practice-error").textContent).toContain("重新开一组");
  });

  it("purges the previous account's cache when another student signs in", async () => {
    cacheQuiz(USER_A);
    vi.mocked(identityApi.getMe).mockResolvedValue(me(USER_B));
    renderPractice(`?session=${LESSON}&chapter=${CHAPTER}`);
    await screen.findByTestId("practice-starter");
    expect(window.localStorage.getItem(CACHE_KEY)).toBeNull();
    expect(window.localStorage.getItem(`k12.quiz.cache.v1.${USER_B}`)).toBeNull();
    expect(api.getQuizSession).not.toHaveBeenCalled();
  });
});

describe("server-driven answers (T17 J2/J3/J6)", () => {
  it("sends the chosen option key and renders the verdict from the server", async () => {
    vi.mocked(api.createQuizSession).mockResolvedValue(session());
    vi.mocked(api.submitQuizAnswer).mockResolvedValue({
      outcome: "INCORRECT",
      is_correct: false,
      attempts_used: 1,
      max_attempts: 2,
      correct_answer: "A",
      explanation: "先看再判断才是对的。",
      idempotent_replay: false,
      session_status: "ACTIVE",
      progress: { answered: 1, total: 1 },
    });
    const scored = session({
      progress: { answered: 1, correct: 0, total: 1 },
      questions: [
        question({
          attempts_used: 1,
          feedback: {
            outcome: "INCORRECT",
            is_correct: false,
            correct_answer: "A",
            explanation: "先看再判断才是对的。",
            attempts_used: 1,
            max_attempts: 2,
          },
        }),
      ],
    });
    vi.mocked(api.getQuizSession).mockResolvedValue(scored);

    renderPractice(`?session=${LESSON}&chapter=${CHAPTER}&start=1`);
    await screen.findByTestId("practice-session");
    fireEvent.click(screen.getByTestId("choice-B"));
    fireEvent.click(screen.getByTestId("quiz-submit"));

    const feedback = await screen.findByTestId("quiz-feedback");
    expect(api.submitQuizAnswer).toHaveBeenCalledWith(QUIZ, Q1, "B", expect.any(String));
    expect(feedback.dataset.outcome).toBe("INCORRECT");
    expect(screen.getByTestId("quiz-verdict").textContent).toContain("没答对");
    expect(screen.getByTestId("quiz-correct-answer").textContent).toContain("先看再判断");
    expect(screen.getByTestId("quiz-explanation").textContent).toContain("先看再判断才是对的");
  });

  it("never judges locally: without server feedback no verdict is rendered", async () => {
    vi.mocked(api.createQuizSession).mockResolvedValue(session());
    vi.mocked(api.submitQuizAnswer).mockResolvedValue({
      outcome: "CORRECT",
      is_correct: true,
      attempts_used: 1,
      max_attempts: 2,
      correct_answer: "A",
      explanation: "对。",
      idempotent_replay: false,
      session_status: "ACTIVE",
      progress: { answered: 1, total: 1 },
    });
    // The refreshed snapshot still has no feedback: the UI must stay silent.
    vi.mocked(api.getQuizSession).mockResolvedValue(session());

    renderPractice(`?session=${LESSON}&chapter=${CHAPTER}&start=1`);
    await screen.findByTestId("practice-session");
    fireEvent.click(screen.getByTestId("choice-A"));
    fireEvent.click(screen.getByTestId("quiz-submit"));
    await waitFor(() => expect(api.submitQuizAnswer).toHaveBeenCalled());
    expect(screen.queryByTestId("quiz-feedback")).toBeNull();
    expect(screen.queryByText(/答对了/)).toBeNull();
  });

  it("true/false submits a JSON boolean and ordering submits the full key array", async () => {
    const tf = question({
      id: Q2,
      question_key: "q2",
      type: "TRUE_FALSE",
      stem: "这句话对吗？",
      options: [
        { key: "TRUE", text: "对" },
        { key: "FALSE", text: "错" },
      ],
      items: undefined,
    });
    const ordering = question({
      id: Q3,
      question_key: "q3",
      type: "ORDERING",
      stem: "按正确顺序排列。",
      options: undefined,
      items: [
        { key: "C", text: "第三步" },
        { key: "A", text: "第一步" },
        { key: "B", text: "第二步" },
      ],
    });
    vi.mocked(api.createQuizSession).mockResolvedValue(
      session({
        question_count: 2,
        progress: { answered: 0, correct: 0, total: 2 },
        questions: [tf, ordering],
      }),
    );
    vi.mocked(api.submitQuizAnswer).mockResolvedValue({
      outcome: "CORRECT",
      is_correct: true,
      attempts_used: 1,
      max_attempts: 2,
      correct_answer: true,
      explanation: "对。",
      idempotent_replay: false,
      session_status: "ACTIVE",
      progress: { answered: 1, total: 2 },
    });
    vi.mocked(api.getQuizSession).mockResolvedValue(
      session({
        question_count: 2,
        progress: { answered: 1, correct: 1, total: 2 },
        questions: [tf, ordering],
      }),
    );

    renderPractice(`?session=${LESSON}&chapter=${CHAPTER}&start=1`);
    await screen.findByTestId("practice-session");

    fireEvent.click(screen.getByTestId("choice-TRUE"));
    fireEvent.click(screen.getByTestId("quiz-submit"));
    await waitFor(() => expect(api.submitQuizAnswer).toHaveBeenCalledTimes(1));
    expect(api.submitQuizAnswer).toHaveBeenLastCalledWith(QUIZ, Q2, true, expect.any(String));

    // Move to the ordering question and sort A,B,C with the keyboard only.
    fireEvent.click(screen.getByTestId("goto-question-1"));
    await screen.findByTestId("quiz-ordering");
    fireEvent.keyDown(screen.getByTestId("order-up-A"), { key: "ArrowUp" });
    fireEvent.keyDown(screen.getByTestId("order-up-B"), { key: "ArrowUp" });
    const keys = screen.getAllByTestId("order-item").map((row) => row.dataset.key);
    expect(keys).toEqual(["A", "B", "C"]);

    fireEvent.click(screen.getByTestId("quiz-submit"));
    await waitFor(() => expect(api.submitQuizAnswer).toHaveBeenCalledTimes(2));
    expect(api.submitQuizAnswer).toHaveBeenLastCalledWith(QUIZ, Q3, ["A", "B", "C"], expect.any(String));
  });

  it("keeps the single-choice radios in one native group for arrow-key navigation", async () => {
    // R29 does not apply here: the reference used radios without roving
    // tabindex, but this app renders a native same-name group, so the browser
    // supplies arrow-key movement and a single tab stop. Lock that down so a
    // future refactor cannot silently drop it.
    const first = question({});
    vi.mocked(api.createQuizSession).mockResolvedValue(session({ questions: [first] }));
    renderPractice(`?session=${LESSON}&chapter=${CHAPTER}&start=1`);
    await screen.findByTestId("practice-session");

    const radios = document.querySelectorAll<HTMLInputElement>("input[type=radio]");
    expect(radios.length).toBeGreaterThan(1);
    const names = new Set([...radios].map((radio) => radio.name));
    // One shared name is what gives the group its native arrow-key behaviour.
    expect(names.size).toBe(1);
    expect([...names][0]).toBeTruthy();
    // No explicit tabindex: the browser manages the single tab stop.
    for (const radio of radios) expect(radio.getAttribute("tabindex")).toBeNull();
  });

  it("drives the hint button from the server counters and posts the next level", async () => {
    const first = question({ hints_used: 1, hints: ["先读题干"] });
    vi.mocked(api.createQuizSession).mockResolvedValue(session({ questions: [first] }));
    vi.mocked(api.requestQuizHint).mockResolvedValue({
      level: 2,
      text: "再找关键词",
      hints_used: 2,
      hint_limit: 3,
      idempotent_replay: false,
    });
    vi.mocked(api.getQuizSession).mockResolvedValue(
      session({ questions: [question({ hints_used: 2, hints: ["先读题干", "再找关键词"] })] }),
    );

    renderPractice(`?session=${LESSON}&chapter=${CHAPTER}&start=1`);
    await screen.findByTestId("practice-session");
    expect(screen.getByTestId("quiz-hint").textContent).toContain("剩余 2 次");
    fireEvent.click(screen.getByTestId("quiz-hint"));
    await waitFor(() => expect(api.requestQuizHint).toHaveBeenCalledTimes(1));
    expect(api.requestQuizHint).toHaveBeenCalledWith(QUIZ, Q1, 2, expect.any(String));
    await waitFor(() =>
      expect(screen.getByTestId("quiz-hints").textContent).toContain("再找关键词"),
    );
    expect(screen.getByTestId("quiz-attempts").textContent).toContain("已作答 0 次");
  });

  it("disables the hint button once the server says the limit is used", async () => {
    vi.mocked(api.createQuizSession).mockResolvedValue(
      session({ questions: [question({ hints_used: 3, hints: ["a", "b", "c"] })] }),
    );
    renderPractice(`?session=${LESSON}&chapter=${CHAPTER}&start=1`);
    await screen.findByTestId("practice-session");
    const button = screen.getByTestId("quiz-hint") as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.textContent).toContain("提示已用完");
  });

  it("keeps the draft, shows the real error and replays the same key on retry", async () => {
    vi.mocked(api.createQuizSession).mockResolvedValue(session());
    vi.mocked(api.submitQuizAnswer)
      .mockRejectedValueOnce(
        new ApiError(503, "SCORING_UNAVAILABLE", "判分服务暂时不可用，本次不计为答错", null),
      )
      .mockResolvedValueOnce({
        outcome: "CORRECT",
        is_correct: true,
        attempts_used: 1,
        max_attempts: 2,
        correct_answer: "A",
        explanation: "对。",
        idempotent_replay: false,
        session_status: "ACTIVE",
        progress: { answered: 1, total: 1 },
      });
    vi.mocked(api.getQuizSession).mockResolvedValue(session());

    renderPractice(`?session=${LESSON}&chapter=${CHAPTER}&start=1`);
    await screen.findByTestId("practice-session");
    fireEvent.click(screen.getByTestId("choice-A"));
    fireEvent.click(screen.getByTestId("quiz-submit"));
    const error = await screen.findByTestId("quiz-error");
    expect(error.textContent).toContain("判分服务暂时不可用");
    expect((screen.getByTestId("choice-A").querySelector("input") as HTMLInputElement).checked).toBe(
      true,
    );
    fireEvent.click(screen.getByTestId("quiz-submit"));
    await waitFor(() => expect(api.submitQuizAnswer).toHaveBeenCalledTimes(2));
    const firstKey = vi.mocked(api.submitQuizAnswer).mock.calls[0][3];
    const secondKey = vi.mocked(api.submitQuizAnswer).mock.calls[1][3];
    expect(secondKey).toBe(firstKey);
  });
});

describe("results and review (T17 J4/J11)", () => {
  function completed(): QuizSessionDTO {
    return session({
      status: "COMPLETED",
      completed_at: "2026-09-19T01:00:00Z",
      progress: { answered: 1, correct: 0, total: 1 },
      questions: [
        question({
          attempts_used: 2,
          feedback: {
            outcome: "INCORRECT",
            is_correct: false,
            correct_answer: "A",
            explanation: "先看再判断才是对的。",
            attempts_used: 2,
            max_attempts: 2,
          },
        }),
      ],
    });
  }

  it("shows saved facts, links review and returns to the same lesson session", async () => {
    cacheQuiz(USER_A);
    vi.mocked(api.getQuizSession).mockResolvedValue(completed());
    vi.mocked(api.getQuizReview).mockResolvedValue({
      session_id: QUIZ,
      thresholds_version: "k12.quiz.review-thresholds.v1",
      scoring_version: "k12.quiz.scoring.v1",
      items: [
        {
          question_id: Q1,
          objective_id: "obj-1",
          reason: "INCORRECT",
          similar_source: { draft_id: "d2", question_key: "q-other", label: "AI 草稿（同目标，未审校）" },
          next_action: "REVIEW_SIMILAR_QUESTION",
          thresholds_version: "k12.quiz.review-thresholds.v1",
          effect_verified: false,
        },
      ],
      notice: "复习建议依据本地真实作答证据；未经过教学效果官方验证。",
    });

    const view = renderPractice(`?session=${LESSON}&chapter=${CHAPTER}`);
    const result = await screen.findByTestId("quiz-result");
    expect(result.textContent).toContain("答对 0 题");
    expect(screen.getByTestId("quiz-result-summary").textContent).toContain("本次完成 1 题");
    expect(screen.queryByTestId("quiz-result-stats")).toBeNull();
    await screen.findByText("先看再判断才是对的。");
    expect(screen.queryByTestId("quiz-question")).toBeNull();
    expect(result.textContent).toContain("先看再判断才是对的");

    const body = document.body.textContent ?? "";
    for (const forbidden of ["排行榜", "正确率", "掌握度", "积分"]) {
      expect(body).not.toContain(forbidden);
    }

    const item = await screen.findByTestId("quiz-review-item");
    expect(item.textContent).toContain("第 1 题");
    expect(item.textContent).toContain("同知识点");
    expect(screen.getByTestId("quiz-back-lesson").getAttribute("href")).toBe(`/conversations?session=${LESSON}`);
    // Changing from the legacy chapter entry to the saved result URL must
    // reload its review, rather than retaining a stale "already loaded" flag.
    view.rerender(<PracticePage pathname={`/practice/sessions/${QUIZ}`} search={`?view=result&session=${LESSON}&q=0`} />);
    await waitFor(() => expect(api.getQuizReview).toHaveBeenCalledTimes(2));
    expect((await screen.findByTestId("quiz-review-item")).textContent).toContain("同知识点");
    fireEvent.click(screen.getByRole("button", { name: "收藏这次记录" }));
    await screen.findByRole("button", { name: "已收藏 · 取消" });
    expect(api.getQuizReview).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("quiz-review-item")).toBeTruthy();

  });

  it("does not promise another try when the finished session used one attempt", async () => {
    // Regression: a one-question session completes on its single scored
    // attempt (found in the browser chain), so attempts_left > 0 must not turn
    // into a retry promise the server will refuse.
    cacheQuiz(USER_A);
    vi.mocked(api.getQuizSession).mockResolvedValue(
      session({
        status: "COMPLETED",
        completed_at: "2026-09-19T01:00:00Z",
        progress: { answered: 1, correct: 0, total: 1 },
        questions: [
          question({
            attempts_used: 1,
            feedback: {
              outcome: "INCORRECT",
              is_correct: false,
              correct_answer: "A",
              explanation: "先看再判断才是对的。",
              attempts_used: 1,
              max_attempts: 2,
            },
          }),
        ],
      }),
    );

    renderPractice(`?session=${LESSON}&chapter=${CHAPTER}`);
    await screen.findByTestId("quiz-result");
    expect(screen.queryByTestId("quiz-submit")).toBeNull();
    expect(screen.queryByTestId("quiz-feedback")).toBeNull();
    expect(screen.queryByTestId("quiz-hint")).toBeNull();
    expect(screen.getByTestId("quiz-again")).toBeTruthy();
  });

  it("starts another set only after an explicit click", async () => {
    cacheQuiz(USER_A);
    vi.mocked(api.getQuizSession).mockResolvedValue(completed());
    vi.mocked(api.repeatQuizSession).mockResolvedValue(
      session({ id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb" }),
    );

    renderPractice(`?session=${LESSON}&chapter=${CHAPTER}`);
    await screen.findByTestId("quiz-result");
    expect(api.createQuizSession).not.toHaveBeenCalled();

    expect(api.repeatQuizSession).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("quiz-again"));
    await waitFor(() => expect(api.repeatQuizSession).toHaveBeenCalledWith(QUIZ));
    expect(api.createQuizSession).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith("/practice/sessions/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");
  });

  it("resumes an in-flight chapter quiz generation job and displays live progress", async () => {
    vi.mocked(api.listStudentQuizJobs).mockResolvedValue({
      items: [
        {
          id: "job-resume-1",
          status: "RUNNING",
          chapter_id: CHAPTER,
          request_summary: { chapter_id: CHAPTER, topic: "合成章节", count: 3, generated_count: 2 },
          quiz_session_id: null,
          error_code: null,
        },
      ],
    });
    vi.mocked(api.getQuizGenerationJob)
      .mockResolvedValueOnce({
        job: {
          id: "job-resume-1",
          status: "RUNNING",
          chapter_id: CHAPTER,
          request_summary: { chapter_id: CHAPTER, topic: "合成章节", count: 3, generated_count: 2 },
          quiz_session_id: null,
          error_code: null,
        },
      })
      .mockResolvedValueOnce({
        job: {
          id: "job-resume-1",
          status: "SUCCEEDED",
          chapter_id: CHAPTER,
          request_summary: { chapter_id: CHAPTER, topic: "合成章节", count: 3, generated_count: 3 },
          quiz_session_id: QUIZ,
          error_code: null,
        },
      });
    vi.mocked(api.getQuizSession).mockResolvedValue(session());

    renderPractice(`?chapter=${CHAPTER}`);
    await screen.findByTestId("quiz-pending");
    expect(screen.getByTestId("quiz-generation-progress").textContent).toContain("2／3");
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(`/practice/sessions/${QUIZ}`),
      { timeout: 3000 },
    );
    expect(api.createQuizSession).not.toHaveBeenCalled();
    expect(api.generateQuiz).not.toHaveBeenCalled();
  });
});
