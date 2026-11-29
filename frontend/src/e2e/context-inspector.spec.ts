import { expect, test } from "@playwright/test";
import { fixture, session } from "./ui-reuse-fixtures";

const TRACE = {
  run_id: "run-ctx-ui",
  session_id: session.id,
  operation: "TEACH_TURN",
  conversation_type: "FREE",
  builder_version: "k12.context.builder.v1",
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
    { name: "current_input", priority: "P1_CURRENT_INPUT", items: 1, chars: 8, est_tokens: 8, truncated: false },
    { name: "recent_history", priority: "P3_RECENT_HISTORY", items: 2, chars: 420, est_tokens: 400, truncated: false },
    { name: "knowledge", priority: "P5_KNOWLEDGE", items: 1, chars: 120, est_tokens: 120, truncated: true },
  ],
  decision: {
    builder_mode: "shadow",
    history_mode: "RECENT",
    retrieval_result_count: 1,
    memory_use_enabled: true,
    dropped_total: 2,
  },
  usage: { model: "deepseek-v4.1-flash", input_tokens: 900, output_tokens: 120 },
  duration_ms: 3,
  created_at: "2026-11-24T00:00:00Z",
  notice: "只记录统计与来源 ID，不记录学生原话、Prompt 或模型回复。",
  // Fields a future backend must never expose through the panel.
  student_text: "请讲一下函数单调性",
  prompt: "只记录统计与来源 ID",
  reply: "先比较前两个数的大小。",
};

test("context inspector shows statistics without student text", async ({ page }) => {
  const state = await fixture(page);
  state.messages.push({
    id: "message-ctx-ui",
    run_id: "run-ctx-ui",
    role: "ASSISTANT",
    content_markdown: "先比较前两个数的大小。",
    card: null,
    source_label: null,
    created_at: "2026-11-24T00:00:00Z",
  });
  await page.route("**/api/v1/agent-runs/*/context", (route) => route.fulfill({ json: TRACE }));

  await page.goto(`/conversations?session=${session.id}`);
  const inspector = page.getByTestId("context-inspector");
  await expect(inspector).toBeVisible();
  const summary = inspector.locator("summary");
  await expect(summary).toContainText("估算 1200 tokens");
  await expect(summary).toContainText("丢弃 2 段");

  await summary.click();
  await expect(inspector).toContainText("当前消息");
  await expect(inspector).toContainText("最近对话");
  await expect(inspector).toContainText("教材知识");
  await expect(inspector).toContainText("已截断");
  await expect(inspector).toContainText("构建模式 影子对照");
  await expect(inspector).toContainText("实际用量：输入 900 / 输出 120 tokens");
  await expect(inspector).toContainText("不记录学生原话");
  const inspectorText = (await inspector.textContent()) ?? "";
  for (const leaked of ["先比较前两个数的大小", "请讲一下函数单调性", "reply"]) {
    expect(inspectorText).not.toContain(leaked);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 820 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await expect(page.locator(".conversation-content--full textarea").first()).toBeVisible();
    await expect(inspector).toBeVisible();
  }
});

test("context inspector stays hidden when a run has no trace", async ({ page }) => {
  const state = await fixture(page);
  state.messages.push({
    id: "message-ctx-ui-2",
    run_id: "run-ctx-missing",
    role: "ASSISTANT",
    content_markdown: "没有轨迹的一轮。",
    card: null,
    source_label: null,
    created_at: "2026-11-24T00:00:00Z",
  });
  await page.route("**/api/v1/agent-runs/*/context", (route) =>
    route.fulfill({ status: 404, json: { detail: "本次请求没有上下文记录" } }),
  );
  const requested = page.waitForRequest("**/api/v1/agent-runs/*/context");

  await page.goto(`/conversations?session=${session.id}`);
  const request = await requested;
  expect(request.url()).toContain("/run-ctx-missing/context");
  await expect(page.getByText("没有轨迹的一轮。")).toBeVisible();
  await expect(page.getByTestId("context-inspector")).toHaveCount(0);
});
