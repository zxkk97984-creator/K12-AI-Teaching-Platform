import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ContextInspector, decisionText, selectInspectorRunId, usageText } from "./ContextInspector";

const STUDENT_TEXT = "请讲一下函数单调性";
const MODEL_REPLY = "单调性描述函数值随自变量增加的变化趋势。";

const TRACE = {
  run_id: "22222222-2222-2222-2222-222222222222",
  builder_mode: "shadow",
  status: "COMPLETED",
  budget: {
    char_limit: 8000,
    chars: 640,
    payload_tokens: 1200,
    payload_bytes: 4200,
    student_input_est_tokens: 620,
  },
  sections: [
    { name: "current_input", items: 1, chars: 8, est_tokens: 8, truncated: false },
    { name: "recent_history", items: 2, chars: 420, est_tokens: 400, truncated: false },
    { name: "knowledge", items: 1, chars: 120, est_tokens: 120, truncated: true },
    { name: "private_field", items: 1, chars: 5, est_tokens: 5, truncated: false },
  ],
  decision: {
    builder_mode: "shadow",
    history_mode: "RECENT",
    retrieval_result_count: 1,
    memory_use_enabled: true,
    dropped_total: 2,
  },
  usage: { model: "deepseek-v4.1-flash", input_tokens: 900, output_tokens: 120 },
  created_at: "2026-11-24T00:00:00Z",
  // Fields that must never be rendered even if a future backend leaks them.
  student_text: STUDENT_TEXT,
  prompt: STUDENT_TEXT,
  reply: MODEL_REPLY,
  retrieval_term: "单调性",
  notice: "只记录统计，不记录学生原话、Prompt 或模型回复。",
};

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(TRACE), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  })));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("renders statistics only and never any student text", async () => {
  const { container } = render(<ContextInspector runId={TRACE.run_id} />);
  const panel = await screen.findByTestId("context-inspector");
  const text = panel.textContent ?? "";
  expect(text).toContain("估算 1200 tokens");
  expect(text).toContain("丢弃 2 段");
  expect(text).toContain("当前消息");
  expect(text).toContain("最近对话");
  expect(text).toContain("教材知识");
  expect(text).toContain("已截断");
  expect(text).toContain("实际用量：输入 900 / 输出 120 tokens");
  expect(text).toContain("不记录学生原话");
  expect(text).toContain("其他分区");
  expect(text).not.toContain("private_field");
  const everything = container.textContent ?? "";
  for (const leaked of [STUDENT_TEXT, MODEL_REPLY, "单调性描述", "retrieval_term"]) {
    expect(everything).not.toContain(leaked);
  }
});

it("requests the owner-scoped endpoint with same-origin credentials", async () => {
  render(<ContextInspector runId="run id/with space" />);
  await screen.findByTestId("context-inspector");
  const fetchMock = vi.mocked(fetch);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe("/api/v1/agent-runs/run%20id%2Fwith%20space/context");
  expect(init.credentials).toBe("same-origin");
});

it("hides itself when the run has no trace or the request fails", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  const missing = render(<ContextInspector runId="missing" />);
  await waitFor(() =>
    expect(missing.container.querySelector('[data-testid="context-inspector"]')).toBeNull(),
  );
  expect(missing.container.textContent).toBe("");

  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
  const failed = render(<ContextInspector runId="failed" />);
  await waitFor(() =>
    expect(failed.container.querySelector('[data-testid="context-inspector"]')).toBeNull(),
  );
});

it("builds readable decision and usage lines", () => {
  expect(decisionText({ builder_mode: "shadow", history_mode: "RECENT", retrieval_result_count: 1 })).toBe(
    "构建模式 影子对照 · 历史 最近对话 · 召回 1 条 · 记忆已启用",
  );
  expect(decisionText({ builder_mode: "on", history_mode: "OFF", memory_use_enabled: false })).toBe(
    "构建模式 已启用 · 历史 不注入 · 召回 0 条 · 记忆未启用",
  );
  expect(usageText({ input_tokens: 5, output_tokens: 1 })).toBe("实际用量：输入 5 / 输出 1 tokens");
  expect(usageText(null)).toBe("");
});

it("selects only a terminal run from this session", () => {
  const messages = [
    { role: "USER", run_id: "run-question" },
    { role: "ASSISTANT", run_id: "run-stored" },
  ];
  const terminal = () => true;
  const running = () => false;

  // A queued/running run has no trace yet: show the last completed turn instead.
  expect(
    selectInspectorRunId({ id: "run-new", session_id: "s1", status: "RUNNING" }, "s1", messages, running),
  ).toBe("run-stored");
  // A terminal run in this session is the freshest trace.
  expect(
    selectInspectorRunId({ id: "run-new", session_id: "s1", status: "SUCCEEDED" }, "s1", messages, terminal),
  ).toBe("run-new");
  // Another session's run must never leak into this session's panel.
  expect(
    selectInspectorRunId({ id: "run-other", session_id: "s2", status: "SUCCEEDED" }, "s1", messages, terminal),
  ).toBe("run-stored");
  expect(selectInspectorRunId(null, "s1", [], terminal)).toBeNull();
});
