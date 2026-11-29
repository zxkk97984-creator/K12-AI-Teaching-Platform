import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MemoryLayers } from "./MemoryLayers";

const PAYLOAD = {
  layers: [
    { id: "WORKING", name: "工作记忆", count: 1, unit: "个进行中的会话", summary: "当前章节与阶段。", items: [] },
    { id: "EPISODIC", name: "情景记忆", count: 12, unit: "条对话记录", summary: "原始对话。", items: [] },
    { id: "SEMANTIC", name: "语义记忆", count: 3, unit: "条个人记忆", summary: "长期信息。", items: [] },
    { id: "LEARNING", name: "学习记忆", count: 8, unit: "条学习证据", summary: "真实答题。", items: [] },
    { id: "KNOWLEDGE", name: "知识记忆", count: 2, unit: "条本轮知识来源", summary: "教材来源。", items: [] },
  ],
  totals: { semantic: { confirmed: 1, stated: 1, inferred: 0, unknown: 1, documents: 1 } },
  notice: "五层记忆只是逻辑分层。",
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

it("renders five layers with real counts, documents and credibility totals", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(PAYLOAD)));
  render(<MemoryLayers />);
  const card = await screen.findByTestId("memory-layers");
  const text = card.textContent ?? "";
  for (const name of ["工作记忆", "情景记忆", "语义记忆", "学习记忆", "知识记忆"]) {
    expect(text).toContain(name);
  }
  expect(text).toContain("12 条对话记录");
  expect(text).toContain("已确认 1 · 学生明说 1 · 系统推断 0 · 来源未确认 1 · 手写文档 1");
  expect(text).not.toContain("%");
});

it("refreshes its counts after a memory edit event", async () => {
  let semanticCount = 3;
  vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({
    ...PAYLOAD,
    layers: PAYLOAD.layers.map((layer) =>
      layer.id === "SEMANTIC" ? { ...layer, count: semanticCount } : layer,
    ),
  })));
  render(<MemoryLayers />);
  await screen.findByText("3 条个人记忆");
  semanticCount = 4;
  window.dispatchEvent(new Event("growth:memory-updated"));
  expect(await screen.findByText("4 条个人记忆")).toBeTruthy();
});

it("stays hidden without data", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({}, 503)));
  const { container } = render(<MemoryLayers />);
  await waitFor(() => expect(container.textContent).toBe(""));
  expect(container.querySelector('[data-testid="memory-layers"]')).toBeNull();
});
