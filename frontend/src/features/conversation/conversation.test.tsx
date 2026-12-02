import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const navigate = vi.fn();

vi.mock("../identity/session", () => ({ navigate: (path: string) => navigate(path) }));
vi.mock("../content/api", () => ({ listCourses: vi.fn() }));
vi.mock("./api", () => ({
  listSessions: vi.fn(),
  getSession: vi.fn(),
  createSession: vi.fn(),
  createTurn: vi.fn(),
  cancelRun: vi.fn(),
  getRun: vi.fn(),
  subscribeRun: vi.fn(),
}));

import * as contentApi from "../content/api";
import * as api from "./api";
import { ConversationPage } from "./ConversationPage";
import type { CardDTO, RunDTO, SessionDetail, SessionSummary } from "./types";

const summary: SessionSummary = {
  id: "11111111-1111-1111-1111-111111111111",
  chapter_id: "22222222-2222-2222-2222-222222222222",
  chapter_title: "合成样例：谁在按规则做事",
  curriculum_revision: "rev:1",
  stage: "PRIMARY_LOWER",
  grade: 2,
  base_revision: 1,
  created_at: "2026-09-19T00:00:00Z",
  message_count: 2,
  last_message_at: "2026-09-19T00:00:01Z",
};

const card: CardDTO = {
  message_markdown: "这是合成夹具回复（非真实 Knodo）。",
  source_refs: [{ source_id: "chapter:ch01", revision: "1", locator: "chapter" }],
  evidence_refs: [],
  followup_question: null,
  action: { type: "OPEN_ANIMATION", resource_id: "synthetic-animation-001" },
  phase_suggestion: "EXPLAIN",
  warnings: ["NEEDS_HUMAN_REVIEW"],
  fixture: true,
};

const detail: SessionDetail = {
  ...summary,
  messages: [
    {
      id: "33333333-3333-3333-3333-333333333333",
      role: "USER",
      content_markdown: "老师好",
      card: null,
      created_at: "2026-09-19T00:00:00Z",
    },
    {
      id: "44444444-4444-4444-4444-444444444444",
      role: "ASSISTANT",
      content_markdown: card.message_markdown,
      card,
      created_at: "2026-09-19T00:00:01Z",
    },
  ],
};

function runWith(status: RunDTO["status"], runCard: CardDTO | null = null): RunDTO {
  return {
    id: "55555555-5555-5555-5555-555555555555",
    session_id: summary.id,
    operation: "TEACH_TURN",
    status,
    attempt: 1,
    fixture: true,
    error_category: null,
    stale_reason: null,
    card: runCard,
    created_at: "2026-09-19T00:00:00Z",
    started_at: null,
    completed_at: null,
    idempotent_replay: false,
  };
}

const detailWithUnansweredQuestion: SessionDetail = {
  ...detail,
  messages: [...detail.messages, {
    id: "77777777-7777-7777-7777-777777777777",
    run_id: "55555555-5555-5555-5555-555555555555",
    role: "USER", content_markdown: "刚才没有回答的问题", card: null,
    created_at: "2026-09-19T00:00:02Z",
  }],
};

beforeEach(() => {
  vi.mocked(contentApi.listCourses).mockResolvedValue({
    items: [
      {
        course_id: "66666666-6666-6666-6666-666666666666",
        slug: "t06-fixture-course",
        title: "T06 合成夹具课程（非教学）",
        topic: "合成测试",
        description: "",
        chapters: [
          {
            chapter_id: summary.chapter_id,
            chapter_slug: "ch01",
            title: summary.chapter_title,
            order_index: 1,
            stage: "PRIMARY_LOWER",
            revision: 1,
            is_test_fixture: true,
            content_notice: "测试内容",
          },
        ],
      },
    ],
  } as never);
  vi.mocked(api.listSessions).mockResolvedValue([summary]);
  vi.mocked(api.getSession).mockResolvedValue(detail);
  vi.mocked(api.subscribeRun).mockReturnValue({ close: vi.fn() });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.history.replaceState({}, "", "/conversations");
});

describe("ConversationPage", () => {
  it.each([
    ["VALIDATION", "回复格式未通过检查，请重新提问。"],
    ["UNKNOWN", "老师服务暂时出错，请稍后再试。"],
    ["TIMEOUT", "回复超时，请重新提问。"],
  ])("explains a failed %s run without exposing its error category", async (category, message) => {
    vi.mocked(api.getSession).mockResolvedValueOnce(detail).mockResolvedValue(detailWithUnansweredQuestion);
    vi.mocked(api.createTurn).mockResolvedValue({ run: runWith("QUEUED") });
    render(<ConversationPage search={`?session=${summary.id}`} />);

    const composer = await screen.findByLabelText("想对老师说什么");
    fireEvent.change(composer, { target: { value: "刚才没有回答的问题" } });
    fireEvent.click(screen.getByTestId("send-turn"));
    await waitFor(() => expect(api.subscribeRun).toHaveBeenCalledOnce());
    act(() => vi.mocked(api.subscribeRun).mock.calls[0][1].onUpdate({ ...runWith("FAILED"), error_category: category }));

    await waitFor(() => expect(screen.getByTestId("run-status").textContent).toContain(message));
    expect(screen.getByTestId("run-status").textContent).not.toContain(category);
  });

  it.each(["WORKER_INTERRUPTED", "WORKER_FAILED", "RECOVERED_AFTER_RESTART"])("ends waiting for an interrupted %s run and restores the question only on click", async (reason) => {
    vi.mocked(api.getSession).mockResolvedValueOnce(detail).mockResolvedValue(detailWithUnansweredQuestion);
    vi.mocked(api.createTurn).mockResolvedValue({ run: runWith("QUEUED") });
    render(<ConversationPage search={`?session=${summary.id}`} />);

    const composer = await screen.findByLabelText("想对老师说什么") as HTMLTextAreaElement;
    fireEvent.change(composer, { target: { value: "刚才没有回答的问题" } });
    fireEvent.click(screen.getByTestId("send-turn"));
    await waitFor(() => expect(api.subscribeRun).toHaveBeenCalledOnce());
    act(() => vi.mocked(api.subscribeRun).mock.calls[0][1].onUpdate({ ...runWith("STALE"), stale_reason: reason }));

    await waitFor(() => expect(screen.getByTestId("run-status").textContent).toContain("回复已中断，请重新提问。"));
    expect(screen.queryByTestId("streaming-message")).toBeNull();
    expect(screen.queryByTestId("cancel-run")).toBeNull();
    expect(screen.getByTestId("run-status").textContent).not.toContain(reason);
    fireEvent.click(await screen.findByRole("button", { name: "放回输入框" }));
    expect(composer.value).toBe("刚才没有回答的问题");
    expect(api.createTurn).toHaveBeenCalledOnce();
  });

  it("restores a failed question into an empty composer only on click, without resending it", async () => {
    vi.mocked(api.getSession).mockResolvedValueOnce(detail).mockResolvedValue(detailWithUnansweredQuestion);
    vi.mocked(api.createTurn).mockResolvedValue({ run: runWith("QUEUED") });
    render(<ConversationPage search={`?session=${summary.id}`} />);

    const composer = await screen.findByLabelText("想对老师说什么") as HTMLTextAreaElement;
    fireEvent.change(composer, { target: { value: "刚才没有回答的问题" } });
    fireEvent.click(screen.getByTestId("send-turn"));
    await waitFor(() => expect(api.subscribeRun).toHaveBeenCalledOnce());
    act(() => vi.mocked(api.subscribeRun).mock.calls[0][1].onUpdate({ ...runWith("FAILED"), error_category: "VALIDATION" }));

    const restore = await screen.findByRole("button", { name: "放回输入框" }) as HTMLButtonElement;
    expect(composer.value).toBe("");
    expect(api.createTurn).toHaveBeenCalledOnce();

    fireEvent.change(composer, { target: { value: "我正在写的新问题" } });
    expect(restore.disabled).toBe(true);
    expect(composer.value).toBe("我正在写的新问题");
    fireEvent.change(composer, { target: { value: "" } });
    fireEvent.click(restore);
    expect(composer.value).toBe("刚才没有回答的问题");
    expect(document.activeElement).toBe(composer);
    expect(api.createTurn).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: "放回输入框" })).toBeNull();
    expect(screen.queryByText(/输入框中有草稿/)).toBeNull();

    fireEvent.click(screen.getByTestId("send-turn"));
    await waitFor(() => expect(api.createTurn).toHaveBeenCalledTimes(2));
  });

  it("does not offer to restore a newer question from another run", async () => {
    vi.mocked(api.getSession).mockResolvedValueOnce(detail).mockResolvedValue({
      ...detailWithUnansweredQuestion,
      messages: [...detailWithUnansweredQuestion.messages.slice(0, -1), {
        ...detailWithUnansweredQuestion.messages.at(-1)!,
        run_id: "88888888-8888-8888-8888-888888888888",
      }],
    });
    vi.mocked(api.createTurn).mockResolvedValue({ run: runWith("QUEUED") });
    render(<ConversationPage search={`?session=${summary.id}`} />);

    const composer = await screen.findByLabelText("想对老师说什么");
    fireEvent.change(composer, { target: { value: "原来的问题" } });
    fireEvent.click(screen.getByTestId("send-turn"));
    await waitFor(() => expect(api.subscribeRun).toHaveBeenCalledOnce());
    act(() => vi.mocked(api.subscribeRun).mock.calls[0][1].onUpdate({ ...runWith("FAILED"), error_category: "UNKNOWN" }));

    await waitFor(() => expect(screen.getByTestId("run-status").textContent).toContain("老师服务暂时出错"));
    expect(screen.queryByRole("button", { name: "放回输入框" })).toBeNull();
  });

  it("waits for a linked session before accepting a draft", async () => {
    let finishSelection: ((value: SessionDetail) => void) | undefined;
    vi.mocked(api.getSession).mockReturnValue(new Promise((resolve) => { finishSelection = resolve; }));
    render(<ConversationPage search={`?session=${summary.id}`} />);

    await waitFor(() => expect(api.getSession).toHaveBeenCalledWith(summary.id));
    expect(screen.queryByLabelText("想对老师说什么")).toBeNull();
    expect(screen.getByText("正在打开对话…")).toBeTruthy();

    await act(async () => { finishSelection?.(detail); });
    const composer = await screen.findByLabelText("想对老师说什么") as HTMLTextAreaElement;
    fireEvent.change(composer, { target: { value: "这是什么？" } });
    expect(composer.value).toBe("这是什么？");
    expect((screen.getByTestId("send-turn") as HTMLButtonElement).disabled).toBe(false);
  });

  it("keeps a failed linked session closed until retry succeeds", async () => {
    vi.mocked(api.getSession)
      .mockRejectedValueOnce(new Error("暂时无法读取对话"))
      .mockResolvedValueOnce(detail);
    render(<ConversationPage search={`?session=${summary.id}`} />);

    await waitFor(() => expect(screen.getByTestId("conversation-error").textContent).toContain("暂时无法读取对话"));
    expect(screen.queryByLabelText("想对老师说什么")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "重新读取状态" }));
    await screen.findByLabelText("想对老师说什么");
    expect(api.getSession).toHaveBeenCalledTimes(2);
  });

  it("shows real history and the stored validated card", async () => {
    window.history.replaceState({}, "", `/conversations?session=${summary.id}`);
    render(<ConversationPage />);
    await waitFor(() => expect(screen.getByTestId("assistant-card")).toBeTruthy());
    expect(screen.getByText(/合成夹具回复/)).toBeTruthy();
    expect(screen.getByTestId("fixture-badge")).toBeTruthy();
    expect(screen.getByText(/合成夹具动作不可点击/)).toBeTruthy();
    expect(screen.getByTestId("history-item").textContent).toContain("2 条消息");
  });

  it("shows an honest empty state before any session exists", async () => {
    vi.mocked(api.listSessions).mockResolvedValue([]);
    render(<ConversationPage />);
    await waitFor(() => expect(screen.getByTestId("history-empty")).toBeTruthy());
    expect(screen.getByTestId("start-session")).toBeTruthy();
  });

  it("sends a turn, shows progress and renders the terminal card", async () => {
    vi.mocked(api.listSessions).mockResolvedValue([summary]);
    vi.mocked(api.createTurn).mockResolvedValue({ run: runWith("QUEUED") });
    window.history.replaceState({}, "", `/conversations?session=${summary.id}`);
    render(<ConversationPage />);
    await waitFor(() => expect(screen.getByTestId("assistant-card")).toBeTruthy());

    fireEvent.change(screen.getByLabelText("想对老师说什么"), { target: { value: "再讲讲" } });
    fireEvent.click(screen.getByTestId("send-turn"));
    await waitFor(() => expect(api.createTurn).toHaveBeenCalled());

    const handlers = vi.mocked(api.subscribeRun).mock.calls.at(-1)?.[1];
    act(() => handlers?.onUpdate({ ...runWith("RUNNING"), draft_markdown: "正在流式讲解这一章" }));
    await waitFor(() => expect(screen.getByTestId("run-status").textContent).toContain("正在生成"));
    expect(screen.getByTestId("streaming-message").textContent).toContain("正在流式讲解这一章");
    act(() => handlers?.onUpdate(runWith("SUCCEEDED", card)));
    await waitFor(() =>
      expect(vi.mocked(api.getSession).mock.calls.length).toBeGreaterThanOrEqual(2),
    );
    await waitFor(() => expect(screen.queryByTestId("run-status")).toBeNull());
    expect(screen.queryByTestId("streaming-message")).toBeNull();
    expect(screen.getByTestId("assistant-card")).toBeTruthy();
    expect(screen.queryByTestId("cancel-run")).toBeNull();
  });

  it("hides provisional prose on /practice routes and shows a single-line status instead", async () => {
    vi.mocked(api.createTurn).mockResolvedValue({ run: runWith("QUEUED") });
    const freeDetail: SessionDetail = { ...detail, chapter_id: null, chapter_title: null, conversation_type: "FREE" };
    vi.mocked(api.getSession).mockResolvedValue(freeDetail);
    window.history.replaceState({}, "", "/practice");
    render(<ConversationPage search={`?session=${summary.id}`} />);
    await screen.findByLabelText("想对老师说什么");

    fireEvent.change(screen.getByLabelText("想对老师说什么"), { target: { value: "这题怎么想" } });
    fireEvent.click(screen.getByTestId("send-turn"));
    await waitFor(() => expect(api.subscribeRun).toHaveBeenCalledOnce());
    const handlers = vi.mocked(api.subscribeRun).mock.calls[0][1];
    act(() => handlers.onUpdate({
      ...runWith("RUNNING"),
      draft_markdown: "不应提前显示的草稿",
      progress_label: "正在结合练习内容核对并整理回答…",
    }));

    expect(screen.getByTestId("streaming-message").textContent).not.toContain("不应提前显示的草稿");
    expect(screen.getByTestId("streaming-status").textContent).toContain("正在结合练习内容核对并整理回答");
  });

  it("streams replies in companion views outside /conversations", async () => {
    vi.mocked(api.createTurn).mockResolvedValue({ run: runWith("QUEUED") });
    const freeDetail: SessionDetail = { ...detail, chapter_id: null, chapter_title: null, conversation_type: "FREE" };
    vi.mocked(api.getSession).mockResolvedValue(freeDetail);
    window.history.replaceState({}, "", "/workbench");
    render(<ConversationPage search={`?session=${summary.id}`} />);
    await screen.findByLabelText("想对老师说什么");

    fireEvent.change(screen.getByLabelText("想对老师说什么"), { target: { value: "解释变量" } });
    fireEvent.click(screen.getByTestId("send-turn"));
    await waitFor(() => expect(api.subscribeRun).toHaveBeenCalledOnce());
    const handlers = vi.mocked(api.subscribeRun).mock.calls[0][1];
    act(() => handlers.onUpdate({ ...runWith("RUNNING"), progress_label: "正在为你梳理引导思路…" }));
    expect(screen.getByTestId("streaming-status").textContent).toContain("正在为你梳理引导思路");
    act(() => handlers.onUpdate({ ...runWith("RUNNING"), draft_markdown: "变量就像贴了标签的盒子。" }));
    expect(screen.getByTestId("streaming-message").textContent).toContain("变量就像贴了标签的盒子");
  });

  it("hands off a streamed answer to the final card without a blank or duplicate", async () => {
    vi.mocked(api.createTurn).mockResolvedValue({ run: runWith("QUEUED") });
    const freeDetail: SessionDetail = { ...detail, chapter_id: null, chapter_title: null, conversation_type: "FREE" };
    vi.mocked(api.getSession).mockResolvedValue(freeDetail);
    window.history.replaceState({}, "", `/conversations?session=${summary.id}`);
    render(<ConversationPage />);
    await screen.findByLabelText("想对老师说什么");

    fireEvent.change(screen.getByLabelText("想对老师说什么"), { target: { value: "请解释条件语句" } });
    fireEvent.click(screen.getByTestId("send-turn"));
    await waitFor(() => expect(api.subscribeRun).toHaveBeenCalledOnce());
    const handlers = vi.mocked(api.subscribeRun).mock.calls[0][1];
    act(() => handlers.onUpdate({ ...runWith("RUNNING"), draft_markdown: "如果条件成立，就执行这一步。" }));

    expect(screen.getByTestId("streaming-message").textContent).toContain("如果条件成立");
    expect(screen.getByTestId("streaming-message").textContent).toContain("正在回复");
    await waitFor(() => expect(api.getSession).toHaveBeenCalledTimes(2));
    let finishRefresh!: (value: SessionDetail) => void;
    const refreshed = new Promise<SessionDetail>((resolve) => { finishRefresh = resolve; });
    vi.mocked(api.getSession).mockReturnValueOnce(refreshed);
    act(() => handlers.onUpdate({ ...runWith("SUCCEEDED", card), result_message_id: "final-message" }));
    await waitFor(() => expect(screen.queryByTestId("streaming-message")).toBeNull());
    expect(screen.getAllByTestId("assistant-card")).toHaveLength(2);
    await act(async () => finishRefresh({ ...freeDetail, messages: [...freeDetail.messages, {
      id: "final-message", role: "ASSISTANT", content_markdown: card.message_markdown,
      card, created_at: "2026-09-19T00:00:02Z",
    }] }));
    expect(screen.getAllByTestId("assistant-card")).toHaveLength(2);
  });

  it("keeps the draft and explains the failure when a turn is rejected", async () => {
    // R14: the draft is the student's work. Clearing it before the request is
    // known to have succeeded would silently lose it.
    vi.mocked(api.createTurn).mockRejectedValue(new Error("网络中断"));
    window.history.replaceState({}, "", `/conversations?session=${summary.id}`);
    render(<ConversationPage />);
    await waitFor(() => expect(screen.getByTestId("assistant-card")).toBeTruthy());

    const composer = screen.getByLabelText("想对老师说什么") as HTMLTextAreaElement;
    fireEvent.change(composer, { target: { value: "别把我的草稿弄丢" } });
    fireEvent.click(screen.getByTestId("send-turn"));

    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect((screen.getByLabelText("想对老师说什么") as HTMLTextAreaElement).value).toBe(
      "别把我的草稿弄丢",
    );
    // Still sendable once the failure has been acknowledged.
    expect((screen.getByTestId("send-turn") as HTMLButtonElement).disabled).toBe(false);
  });

  it("keeps the full composer accessible without persistent labels or idle voice copy", async () => {
    window.history.replaceState({}, "", `/conversations?session=${summary.id}`);
    render(<ConversationPage />);
    const input = await screen.findByLabelText("想对老师说什么") as HTMLTextAreaElement;
    const form = input.closest("form")!;
    expect(form.querySelector(`label[for="${input.id}"]`)?.className).toBe("sr-only");
    expect(input.placeholder).toBe("输入你的问题…");
    expect(form.querySelector(".conv-composer-heading,.conv-keyboard-hint,.conv-composer-hint,.conv-composer-context")).toBeNull();
    expect(form.querySelector(".conv-voice-feedback")?.textContent).toBe("");
    expect(screen.getByTestId("voice-input").getAttribute("title")).toContain("可直接打字");
    expect(screen.getByRole("button", {name: "更多学习操作"})).toBeTruthy();
    expect(screen.getByRole("button", {name: "发送"})).toBeTruthy();
  });

  it("retains IME, Shift+Enter and busy sending behavior in the simplified composer", async () => {
    let finishSend!: (value: {run: RunDTO}) => void;
    vi.mocked(api.createTurn).mockReturnValueOnce(new Promise((resolve) => {finishSend = resolve;}));
    window.history.replaceState({}, "", `/conversations?session=${summary.id}`);
    render(<ConversationPage />);
    const input = await screen.findByLabelText("想对老师说什么");
    fireEvent.change(input, {target: {value: "请讲一讲这个问题"}});
    fireEvent.keyDown(input, {key: "Enter", shiftKey: true});
    fireEvent.keyDown(input, {key: "Enter", isComposing: true});
    fireEvent.keyDown(input, {key: "Enter", keyCode: 229});
    expect(api.createTurn).not.toHaveBeenCalled();
    fireEvent.keyDown(input, {key: "Enter"});
    await waitFor(() => expect(api.createTurn).toHaveBeenCalledOnce());
    expect((screen.getByTestId("send-turn") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(input, {key: "Enter"});
    expect(api.createTurn).toHaveBeenCalledOnce();
    await act(async () => finishSend({run: runWith("QUEUED")}));
  });

  it("remeasures the composer when the draft is cleared from outside", async () => {
    // R13: the height follows the value, so a programmatic clear (restoring a
    // draft, switching sessions) must not leave a stale tall box behind.
    vi.mocked(api.createTurn).mockResolvedValue({ run: runWith("QUEUED") });
    window.history.replaceState({}, "", `/conversations?session=${summary.id}`);
    render(<ConversationPage />);
    await waitFor(() => expect(screen.getByTestId("assistant-card")).toBeTruthy());

    const composer = screen.getByLabelText("想对老师说什么") as HTMLTextAreaElement;
    Object.defineProperty(composer, "scrollHeight", { value: 900, configurable: true });
    fireEvent.change(composer, { target: { value: "很长的草稿".repeat(40) } });
    await waitFor(() => expect(composer.style.height).not.toBe(""));

    // A successful send clears the draft; the box must shrink back.
    fireEvent.click(screen.getByTestId("send-turn"));
    await waitFor(() => expect(composer.value).toBe(""));
    expect(Number.parseInt(composer.style.height, 10)).toBeLessThanOrEqual(180);
  });

  it("cancels an in-flight run through the API", async () => {
    vi.mocked(api.createTurn).mockResolvedValue({ run: runWith("QUEUED") });
    vi.mocked(api.cancelRun).mockResolvedValue(runWith("CANCELLED"));
    window.history.replaceState({}, "", `/conversations?session=${summary.id}`);
    render(<ConversationPage />);
    await waitFor(() => expect(screen.getByTestId("assistant-card")).toBeTruthy());

    fireEvent.change(screen.getByLabelText("想对老师说什么"), { target: { value: "取消我" } });
    fireEvent.click(screen.getByTestId("send-turn"));
    await waitFor(() => expect(screen.getByTestId("cancel-run")).toBeTruthy());
    fireEvent.click(screen.getByTestId("cancel-run"));
    await waitFor(() => expect(api.cancelRun).toHaveBeenCalled());
  });
});
