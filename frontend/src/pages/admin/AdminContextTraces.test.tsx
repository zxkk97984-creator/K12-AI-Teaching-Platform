import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AdminContextTraces } from "./AdminContextTraces";

const PAGE = {
  items: [
    {
      run_id: "11111111-1111-1111-1111-111111111111",
      session_id: "22222222-2222-2222-2222-222222222222",
      operation: "TEACH_TURN",
      builder_mode: "shadow",
      status: "COMPLETED",
      budget: { payload_tokens: 1200, payload_bytes: 4200 },
      decision: { dropped_total: 2 },
      usage: { model: "deepseek-v4.1-flash", input_tokens: 900, output_tokens: 120 },
      created_at: "2026-11-24T00:00:00Z",
    },
  ],
  coverage: { runs: 3, traces: 2, missing: 1 },
  latency: { samples: 2, p50_ms: 2, p95_ms: 4 },
  notice: "只记录统计与来源 ID，不记录学生原话、Prompt 或模型回复。",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("shows coverage, timings and short session ids without identities", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(PAGE)));
  render(<AdminContextTraces />);
  const heading = await screen.findByRole("heading", { name: "上下文观测" });
  expect(heading).toBeTruthy();
  const text = document.body.textContent ?? "";
  expect(text).toContain("请求 3 次 · 轨迹 2 条 · 缺失 1 条");
  expect(text).toContain("P50 2 ms / P95 4 ms");
  expect(text).toContain("TEACH_TURN");
  expect(text).toContain("22222222");
  expect(text).toContain("900 / 120");
  expect(text).toContain("不展示学生身份或任何原文");
  expect(text).not.toContain("22222222-2222");
});

it("offers a retry when the endpoint fails", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({}, 503)));
  render(<AdminContextTraces />);
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.getByRole("button", { name: "重试读取" })).toBeTruthy();
});

it("rejects a response whose shape drifted instead of hanging", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ items: [], coverage: null })));
  render(<AdminContextTraces />);
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.queryByRole("status")).toBeNull();
});
