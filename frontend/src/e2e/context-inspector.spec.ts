import { expect, test } from "@playwright/test";
import { fixture, session } from "./ui-reuse-fixtures";

test("student conversations never expose or request the context inspector", async ({ page }) => {
  const state = await fixture(page);
  state.messages.push({
    id: "message-context-hidden",
    run_id: "run-context-hidden",
    role: "ASSISTANT",
    content_markdown: "先比较前两个数的大小。",
    card: null,
    source_label: null,
    created_at: "2026-11-24T00:00:00Z",
  });
  let contextRequests = 0;
  page.on("request", request => {
    if (request.url().includes("/api/v1/agent-runs/") && request.url().endsWith("/context")) contextRequests += 1;
  });
  await page.route("**/api/v1/agent-runs/*/context", route => {
    contextRequests += 1;
    return route.fulfill({ json: { detail: "学生端不应请求上下文诊断" } });
  });

  await page.goto(`/conversations?session=${session.id}`);
  await expect(page.getByText("先比较前两个数的大小。")).toBeVisible();
  await expect(page.getByTestId("context-inspector")).toHaveCount(0);
  await expect(page.getByText("本轮的上下文", { exact: false })).toHaveCount(0);
  expect(contextRequests).toBe(0);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 820 });
    await expect(page.getByTestId("context-inspector")).toHaveCount(0);
    await expect(page.locator(".conversation-content--full textarea").first()).toBeVisible();
  }
});
